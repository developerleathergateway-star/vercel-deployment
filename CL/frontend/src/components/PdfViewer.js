import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';

// Set the worker source for pdf.js.
// The worker is served from /pdf.worker.min.js (copied into public/ at build time),
// which is more reliable than bundling the worker entry in CRA/webpack.
const PDF_WORKER_SRC = `${process.env.PUBLIC_URL || ''}/pdf.worker.min.js`;
pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;

// Google Drive files are served from drive.usercontent.google.com/download?id=...
// which supports CORS and Range requests (exactly what pdf.js needs). We normalize
// any Drive share link (/file/d/<ID>/view, /uc?export=download&id=..., /open?id=...)
// to that endpoint.
function normalizeDriveUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    const lower = rawUrl.toLowerCase();
    if (lower.includes('drive.usercontent.google.com') || lower.includes('drive.google.com')) {
        const idMatch = rawUrl.match(/[?&]id=([^&]+)/) || rawUrl.match(/\/file\/d\/([^/?#]+)/);
        if (idMatch && idMatch[1]) {
            return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(idMatch[1])}&export=download&confirm=t`;
        }
    }
    return rawUrl;
}

// Some Cloudinary raw files are stored WITHOUT a .pdf extension (older uploads).
// Those URLs are served with Content-Disposition: attachment, so pdf.js cannot
// fetch them directly — the browser would download instead. In that case we
// fetch the bytes ourselves and load the PDF from an ArrayBuffer.
async function fetchPdfBytes(url, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { credentials: 'omit', signal: controller.signal });
        if (!res.ok) {
            throw new Error(`Failed to fetch PDF (HTTP ${res.status})`);
        }
        return await res.arrayBuffer();
    } finally {
        clearTimeout(timer);
    }
}

/**
 * PdfViewer — Beautiful, full-screen PDF viewer.
 * - Renders PDF pages as <canvas> images (only content, no browser UI/controls).
 * - Vertical scroll navigation.
 * - Close button + Fullscreen toggle (the only controls shown).
 * - Mobile responsive.
 * - Supports:
 *     * Direct .pdf URLs (Cloudinary raw/image with extension, local /public files)
 *     * Cloudinary raw PDFs without a .pdf extension (fetched as bytes so they
 *       preview instead of downloading)
 *     * Google Drive share links (normalized to the download endpoint)
 */
function PdfViewer({ url, title, onClose }) {
    const [numPages, setNumPages] = useState(0);
    const [pageNum, setPageNum] = useState(1);
    const [doc, setDoc] = useState(null);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [zoom, setZoom] = useState(1); // 1 = fit whole page to frame; +/- buttons scale relative to the fit

    const containerRef = useRef(null);
    const viewerRef = useRef(null);
    const canvasRef = useRef(null);
    const renderTaskRef = useRef(null); // in-flight pdf.js render task — cancelled before a new render starts
    const renderGenRef = useRef(0);     // monotonically increasing token — stale renders are ignored

    // Load the PDF document
    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);

        let loadingTask = null;
        let timeoutId = null;

        const openTask = async () => {
            const target = normalizeDriveUrl(url);

            // Classify the URL to decide how to load it:
            const lower = (target || '').toLowerCase();
            const hasPdfExt = lower.endsWith('.pdf') || lower.includes('.pdf?') || lower.includes('.pdf#');
            const isDrive = lower.includes('drive.usercontent.google.com') || lower.includes('drive.google.com');

            let source;
            if (isDrive) {
                // drive.usercontent.google.com/download supports CORS + Range requests,
                // so pdf.js can fetch it directly (fast, page-on-demand).
                source = { url: target, withCredentials: false, disableAutoFetch: true, disableStream: false };
            } else if (hasPdfExt) {
                // Direct .pdf URL — let pdf.js fetch it (supports Range requests for speed)
                source = { url: target, withCredentials: false, disableAutoFetch: true, disableStream: false };
            } else {
                // Extensionless Cloudinary raw file (or any other URL served as
                // attachment) — fetch the bytes ourselves so the PDF previews
                // instead of downloading.
                const data = await fetchPdfBytes(target);
                source = { data, withCredentials: false, disableAutoFetch: true, disableStream: false };
            }

            if (cancelled) return;

            // Never let the load hang forever — if the worker fails silently or the
            // network stalls, surface an error instead of showing "Loading…" forever.
            const loadWithTimeout = (timeoutMs) => new Promise((resolve, reject) => {
                const t = setTimeout(() => {
                    if (loadingTask) {
                        try { loadingTask.destroy && loadingTask.destroy(); } catch (_) { /* noop */ }
                    }
                    reject(new Error('PDF load timed out'));
                }, timeoutMs);
                const attach = (task) => {
                    task.promise.then(
                        (pdf) => { clearTimeout(t); resolve(pdf); },
                        (err) => { clearTimeout(t); reject(err); }
                    );
                };

                // Try worker path first; fall back to main-thread parsing if the
                // worker handshake fails (e.g. blocked worker / CSP / CDN issue).
                try {
                    const task = pdfjsLib.getDocument({ ...source, disableWorker: false });
                    loadingTask = task;
                    attach(task);
                } catch (e) {
                    clearTimeout(t);
                    reject(e);
                }
            });

            try {
                const pdf = await loadWithTimeout(30000);
                if (cancelled) return;
                setDoc(pdf);
                setNumPages(pdf.numPages);
                setLoading(false);
            } catch (workerErr) {
                if (cancelled) return;
                // Worker path failed — retry parsing on the main thread (disableWorker).
                // This is a fallback for browsers/servers where the worker cannot start.
                try {
                    const fallbackTask = pdfjsLib.getDocument({ ...source, disableWorker: true });
                    loadingTask = fallbackTask;
                    const pdf = await Promise.race([
                        fallbackTask.promise,
                        new Promise((_, reject) => {
                            timeoutId = setTimeout(() => reject(new Error('PDF load timed out (main thread)')), 60000);
                        }),
                    ]);
                    if (cancelled) return;
                    setDoc(pdf);
                    setNumPages(pdf.numPages);
                    setLoading(false);
                } catch (mainErr) {
                    if (cancelled) return;
                    console.error('PDF load error (both paths):', workerErr, mainErr);
                    setError('Unable to load the PDF. Please try again.');
                    setLoading(false);
                }
            }
        };

        openTask();

        return () => {
            cancelled = true;
            if (timeoutId) clearTimeout(timeoutId);
            if (loadingTask) {
                try { loadingTask.destroy && loadingTask.destroy(); } catch (_) { /* noop */ }
            }
        };
    }, [url]);

    // Available content size (width & height) inside the scrollable body (minus its padding)
    const getAvailableSize = useCallback(() => {
        const el = viewerRef.current;
        const fallback = {
            width: (window.innerWidth || 1024) - 40,
            height: (window.innerHeight || 768) - 140,
        };
        if (!el) return fallback;
        const style = window.getComputedStyle(el);
        const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
        const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
        return {
            width: Math.max(120, el.clientWidth - padX),
            height: Math.max(120, el.clientHeight - padY),
        };
    }, []);

    // Render the current page to canvas, auto-fitting the WHOLE page inside the frame.
    // zoom === 1 means "fit to page" (the complete landscape/portrait page is visible —
    // scaled to fit both width AND height). The +/- buttons scale relative to that fit,
    // and the canvas is re-fitted automatically whenever the container is resized.
    const renderPage = useCallback(async (pageNumber) => {
        const canvas = canvasRef.current;
        if (!doc || !canvas) return;

        // Cancel any render still in flight. pdf.js requires this before a new
        // render() on the same canvas — otherwise the canvas state corrupts and
        // the first paint can come out upside-down / garbled.
        const prev = renderTaskRef.current;
        if (prev) {
            try { prev.cancel(); } catch (_) { /* already finished */ }
            renderTaskRef.current = null;
        }

        // Bump the generation: any render started before this call is stale.
        const gen = ++renderGenRef.current;

        try {
            const page = await doc.getPage(pageNumber);
            if (gen !== renderGenRef.current) return; // superseded while awaiting the page

            const baseViewport = page.getViewport({ scale: 1 });

            // Auto-resize: scale the page so BOTH width and height fit in the frame
            const available = getAvailableSize();
            const fitScale = Math.max(0.2, Math.min(
                available.width / baseViewport.width,
                available.height / baseViewport.height,
            ));
            const effectiveScale = fitScale * zoom;

            const viewport = page.getViewport({ scale: effectiveScale });
            const ctx = canvas.getContext('2d');

            // Use devicePixelRatio for crisp rendering on hi-dpi screens
            const dpr = window.devicePixelRatio || 1;
            const outputScale = dpr;

            canvas.width = Math.floor(viewport.width * outputScale);
            canvas.height = Math.floor(viewport.height * outputScale);
            canvas.style.width = `${Math.floor(viewport.width)}px`;
            canvas.style.height = `${Math.floor(viewport.height)}px`;

            const renderContext = {
                canvasContext: ctx,
                viewport,
                transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null,
            };

            ctx.save();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const task = page.render(renderContext);
            renderTaskRef.current = task;
            await task.promise;
            // Only clear the ref if we still own this task
            if (renderTaskRef.current === task) renderTaskRef.current = null;
            ctx.restore();
        } catch (err) {
            // RendersCancelledException is expected when we cancel a task to
            // start a newer one — not an error.
            if (!(err && err.name === 'RenderingCancelledException')) {
                console.error('Page render error:', err);
            }
        }
    }, [doc, zoom, getAvailableSize]);

    useEffect(() => {
        if (!doc || numPages <= 0) return undefined;

        let cancelled = false;
        let raf1 = null;
        let raf2 = null;

        const doRender = () => {
            if (!cancelled) renderPage(pageNum);
        };

        // Defer the first paint by two frames so the container has its final
        // size (overlay + pdfZoomIn animation settle) before we measure it and
        // render. Without this, the initial render can measure a transient size
        // and paint a corrupt/upside-down frame that only fixes after a resize.
        raf1 = requestAnimationFrame(() => {
            raf2 = requestAnimationFrame(doRender);
        });

        return () => {
            cancelled = true;
            if (raf1) cancelAnimationFrame(raf1);
            if (raf2) cancelAnimationFrame(raf2);
            // Cancel any in-flight render so a stale paint never lands on unmount
            const task = renderTaskRef.current;
            if (task) {
                try { task.cancel(); } catch (_) { /* already finished */ }
                renderTaskRef.current = null;
            }
        };
    }, [doc, pageNum, numPages, zoom, renderPage]);

    // Re-render the current page whenever the viewer/container is resized
    // (window resize, device orientation change, fullscreen toggle, layout changes).
    useEffect(() => {
        if (!doc || !viewerRef.current) return undefined;

        let raf = null;
        let cancelled = false;
        const scheduleRender = () => {
            if (raf || cancelled) return;
            raf = requestAnimationFrame(() => {
                raf = null;
                if (!cancelled) renderPage(pageNum);
            });
        };

        window.addEventListener('resize', scheduleRender);
        window.addEventListener('orientationchange', scheduleRender);

        let resizeObserver = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(scheduleRender);
            resizeObserver.observe(viewerRef.current);
        }

        return () => {
            cancelled = true;
            window.removeEventListener('resize', scheduleRender);
            window.removeEventListener('orientationchange', scheduleRender);
            if (resizeObserver) resizeObserver.disconnect();
            if (raf) cancelAnimationFrame(raf);
            // Cancel any in-flight render so a stale paint never lands on unmount
            const task = renderTaskRef.current;
            if (task) {
                try { task.cancel(); } catch (_) { /* already finished */ }
                renderTaskRef.current = null;
            }
        };
    }, [doc, pageNum, renderPage]);

    // Keyboard navigation (left/right arrows + Escape to close)
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                onClose && onClose();
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
                if (pageNum < numPages) setPageNum((p) => p + 1);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
                if (pageNum > 1) setPageNum((p) => p - 1);
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [pageNum, numPages, onClose]);

    // Lock body scroll while the viewer is open
    useEffect(() => {
        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = originalOverflow; };
    }, []);

    // Fullscreen toggle
    const toggleFullscreen = () => {
        const el = containerRef.current;
        if (!el) return;
        if (!document.fullscreenElement) {
            if (el.requestFullscreen) {
                el.requestFullscreen();
            } else if (el.webkitRequestFullscreen) {
                el.webkitRequestFullscreen();
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            } else if (document.webkitExitFullscreen) {
                document.webkitExitFullscreen();
            }
        }
    };

    useEffect(() => {
        let raf = null;
        let cancelled = false;
        const onFsChange = () => {
            setIsFullscreen(!!document.fullscreenElement || !!document.webkitFullscreenElement);
            // The container size changes when entering/leaving fullscreen — re-fit the page.
            if (doc && !cancelled) {
                if (raf) cancelAnimationFrame(raf);
                raf = requestAnimationFrame(() => {
                    raf = null;
                    if (!cancelled) renderPage(pageNum);
                });
            }
        };
        document.addEventListener('fullscreenchange', onFsChange);
        document.addEventListener('webkitfullscreenchange', onFsChange);
        return () => {
            cancelled = true;
            if (raf) cancelAnimationFrame(raf);
            document.removeEventListener('fullscreenchange', onFsChange);
            document.removeEventListener('webkitfullscreenchange', onFsChange);
        };
    }, [doc, pageNum, renderPage]);

    const zoomIn = () => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
    const zoomOut = () => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
    const resetZoom = () => setZoom(1); // 1 = fit whole page to frame

    return (
        <div className="pdf-viewer-overlay" onClick={onClose}>
            <div
                className="pdf-viewer"
                ref={containerRef}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Top bar — only navigation + fullscreen controls (no browser chrome) */}
                <div className="pdf-viewer-topbar">
                    <div className="pdf-viewer-title">
                        {title || 'PDF Document'}
                    </div>
                    <div className="pdf-viewer-controls">
                        <div className="pdf-viewer-page-indicator">
                            Page {pageNum} / {numPages || '—'}
                        </div>
                        <button
                            className="pdf-viewer-btn pdf-viewer-btn-icon"
                            onClick={zoomOut}
                            title="Zoom out"
                            aria-label="Zoom out"
                        >−</button>
                        <button
                            className="pdf-viewer-btn"
                            onClick={resetZoom}
                            title="Fit whole page to frame"
                            aria-label="Fit whole page to frame"
                        >Fit</button>
                        <button
                            className="pdf-viewer-btn pdf-viewer-btn-icon"
                            onClick={zoomIn}
                            title="Zoom in"
                            aria-label="Zoom in"
                        >+</button>
                        <button
                            className="pdf-viewer-btn pdf-viewer-btn-icon"
                            onClick={toggleFullscreen}
                            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                            aria-label="Fullscreen"
                        >
                            {isFullscreen ? '⤢' : '⛶'}
                        </button>
                        <button
                            className="pdf-viewer-btn pdf-viewer-btn-close"
                            onClick={onClose}
                            title="Close"
                            aria-label="Close"
                        >✕</button>
                    </div>
                </div>

                {/* PDF content area — only the document content, no controls */}
                <div className="pdf-viewer-body" ref={viewerRef}>
                    {loading && (
                        <div className="pdf-viewer-loading">
                            <div className="pdf-viewer-spinner"></div>
                            <p>Loading PDF…</p>
                        </div>
                    )}
                    {error && (
                        <div className="pdf-viewer-error">
                            <p>{error}</p>
                            <button className="pdf-viewer-btn" onClick={onClose}>Close</button>
                        </div>
                    )}
                    {!loading && !error && doc && (
                        <canvas
                            ref={canvasRef}
                            className="pdf-viewer-canvas"
                        />
                    )}
                </div>

                {/* Bottom navigation bar */}
                <div className="pdf-viewer-bottombar">
                    <button
                        className="pdf-viewer-btn"
                        onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                        disabled={pageNum <= 1}
                    >← Previous</button>
                    <div className="pdf-viewer-page-indicator">Page {pageNum} / {numPages}</div>
                    <button
                        className="pdf-viewer-btn"
                        onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                        disabled={pageNum >= numPages}
                    >Next →</button>
                </div>
            </div>
        </div>
    );
}

export default PdfViewer;
