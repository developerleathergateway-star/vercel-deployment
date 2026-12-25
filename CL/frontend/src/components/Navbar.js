import React, { useState, Suspense, lazy } from 'react';
import { Link, NavLink } from 'react-router-dom';
import useSettings from '../hooks/useSettings';

// Lazy-load the PDF viewer (and pdf.js) only when a PDF is opened
const PdfViewer = lazy(() => import('./PdfViewer'));

function Navbar() {
    const [isOpen, setIsOpen] = useState(false);
    const { settings } = useSettings();
    const siteName = settings?.siteName || 'Leather Gateway';
    const logoUrl = settings?.logoUrl || '/images/logo.webp';

    // Catalog & Company Profile links (editable from admin)
    const catalogLabel = settings?.catalogLabel || 'Catalog';
    const catalogUrl = settings?.catalogUrl || '';
    const companyProfileLabel = settings?.companyProfileLabel || 'Company Profile';
    const companyProfileUrl = settings?.companyProfileUrl || '/Leather-Gateway-Company-Profile.pdf';

    // PDF viewer state
    const [pdfViewer, setPdfViewer] = useState(null); // { url, title } or null

    const openPdf = (url, title) => {
        if (!url) return;
        setIsOpen(false); // close mobile menu
        setPdfViewer({ url, title });
    };

    const isPdfLink = (url) => {
        if (!url) return false;
        const lower = url.toLowerCase();
        // Open in the in-page viewer when:
        //  - it's a direct .pdf URL (Cloudinary raw/image or local /public file)
        //  - it's a Cloudinary raw resource (even without a .pdf extension — the
        //    viewer fetches it as bytes so it previews instead of downloading)
        //  - it's a Google Drive share link (the viewer normalizes it and loads the PDF)
        if (lower.endsWith('.pdf') || lower.includes('.pdf?') || lower.includes('.pdf#')) return true;
        if (lower.includes('cloudinary') && lower.includes('/raw/')) return true;
        if (lower.includes('drive.google.com') || lower.includes('drive.usercontent.google.com')) return true;
        return false;
    };

    return (
        <header className="header">
            <div className="header-inner">
                <Link to="/" className="logo">
                    <img
                        src={logoUrl}
                        alt={`${siteName} Logo`}
                        className="logo-img"
                        onError={(e) => { e.target.style.display = 'none'; }}
                    />
                    <span className="site-brand-text">
                        <span className="site-title">{siteName}</span>
                        <span className="site-tagline">Buying House</span>
                    </span>
                </Link>

                <button
                    className={`menu-toggle ${isOpen ? 'open' : ''}`}
                    onClick={() => setIsOpen(!isOpen)}
                    aria-label="Toggle menu"
                >
                    <span></span>
                    <span></span>
                    <span></span>
                </button>

                <ul className={`nav-menu ${isOpen ? 'open' : ''}`}>
                    <li><NavLink to="/" onClick={() => setIsOpen(false)}>Home</NavLink></li>
                    <li><NavLink to="/about-us" onClick={() => setIsOpen(false)}>About Us</NavLink></li>
                    <li><NavLink to="/our-services" onClick={() => setIsOpen(false)}>Our Services</NavLink></li>
                    <li><NavLink to="/our-products" onClick={() => setIsOpen(false)}>Our Products</NavLink></li>
                    <li><NavLink to="/contact-us" onClick={() => setIsOpen(false)}>Contact Us</NavLink></li>
                    <li className="nav-cta-li">
                        {isPdfLink(catalogUrl) ? (
                            <button
                                type="button"
                                className="nav-cta nav-cta-catalog nav-cta-btn"
                                onClick={() => openPdf(catalogUrl, catalogLabel)}
                            >
                                {catalogLabel}
                            </button>
                        ) : (
                            <a
                                href={catalogUrl || undefined}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="nav-cta nav-cta-catalog"
                                onClick={catalogUrl ? undefined : (e) => e.preventDefault()}
                            >
                                {catalogLabel}
                            </a>
                        )}
                    </li>
                    <li className="nav-cta-li">
                        {isPdfLink(companyProfileUrl) ? (
                            <button
                                type="button"
                                className="nav-cta nav-cta-btn"
                                onClick={() => openPdf(companyProfileUrl, companyProfileLabel)}
                            >
                                {companyProfileLabel}
                            </button>
                        ) : (
                            <a
                                href={companyProfileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="nav-cta"
                            >
                                {companyProfileLabel}
                            </a>
                        )}
                    </li>
                </ul>
            </div>

            {pdfViewer && (
                <Suspense fallback={null}>
                    <PdfViewer
                        url={pdfViewer.url}
                        title={pdfViewer.title}
                        onClose={() => setPdfViewer(null)}
                    />
                </Suspense>
            )}
        </header>
    );
}

export default Navbar;
