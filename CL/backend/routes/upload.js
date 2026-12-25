const express = require('express');
const router = express.Router();
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const jwt = require('jsonwebtoken');
const pool = require('../db');

// Configure Cloudinary
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// Cloudinary storage (images / general files)
const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'leather-gateway',
        allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico', 'avif', 'pdf', 'mp4'],
        resource_type: 'auto',
        public_id: (req, file) => 'file_' + Date.now() + '_' + Math.round(Math.random() * 1e9)
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB for videos/pdfs
});

// PDF-only storage (Catalog / Company Profile) — stored in a dedicated folder.
// IMPORTANT: the public_id MUST end in ".pdf". Cloudinary treats the extension
// in a public_id as the format, so the delivery URL becomes ".../<id>.pdf" and
// is served as application/pdf. Without an extension, Cloudinary serves raw
// files as application/octet-stream with Content-Disposition: attachment,
// which forces a download instead of letting the browser preview it.
const pdfStorage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'leather-gateway/pdfs',
        allowed_formats: ['pdf'],
        resource_type: 'raw',
        format: 'pdf', // belt and suspenders: ensures ".pdf" in the delivery URL
        public_id: (req, file) => {
            // Use the document type (catalog / company-profile) so we can find & replace old ones.
            // Appending ".pdf" guarantees the Cloudinary URL ends with .pdf -> served inline.
            const type = req.body.type === 'company-profile' ? 'company-profile' : 'catalog';
            return type + '_' + Date.now() + '_' + Math.round(Math.random() * 1e9) + '.pdf';
        }
    }
});

const uploadPdf = multer({
    storage: pdfStorage,
    limits: { fileSize: 30 * 1024 * 1024 }, // 30MB for PDFs
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
            cb(null, true);
        } else {
            cb(new Error('Only PDF files are allowed'));
        }
    }
});

function authMiddleware(req, res, next) {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET || 'leathergateway_admin_secret_key_2024');
        next();
    } catch (error) {
        res.status(401).json({ success: false, message: 'Invalid token' });
    }
}

function cloudinaryConfigMiddleware(req, res, next) {
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
        return res.status(500).json({ success: false, message: 'Cloudinary is not configured on the server' });
    }
    next();
}

function uploadErrorHandler(error, req, res, next) {
    if (!error) return next();
    console.error('Upload middleware error:', error);
    return res.status(400).json({ success: false, message: error.message || 'Upload failed' });
}

// Helper: delete a Cloudinary asset by its public_id or full URL
async function deleteCloudinaryAsset(publicIdOrUrl) {
    if (!publicIdOrUrl) return;
    try {
        let publicId = publicIdOrUrl;
        // If it's a full URL, extract the public_id (strip folder + extension)
        if (publicIdOrUrl.startsWith('http')) {
            publicId = extractPublicIdFromUrl(publicIdOrUrl);
        }
        if (!publicId) {
            console.warn('Could not determine public_id from:', publicIdOrUrl);
            return;
        }
        const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'raw' });
        if (result?.result !== 'ok') {
            // Try as auto type in case it was stored differently
            await cloudinary.uploader.destroy(publicId, { resource_type: 'auto' });
        }
        console.log('Deleted Cloudinary asset:', publicId);
    } catch (error) {
        console.error('Error deleting Cloudinary asset:', publicIdOrUrl, error.message);
    }
}

// Extract a Cloudinary public_id from a delivery URL.
// Handles both raw URLs (…/raw/upload/v123/folder/file.pdf) and
// image URLs (…/image/upload/f_auto,q_auto/v123/folder/file.jpg).
function extractPublicIdFromUrl(url) {
    try {
        const parts = url.split('/');
        const uploadIdx = parts.findIndex((p) => p === 'upload');
        if (uploadIdx === -1 || uploadIdx >= parts.length - 1) return null;

        let raw = parts.slice(uploadIdx + 1).join('/');
        const segments = raw.split('/');

        // Drop a leading transformation segment (e.g. f_auto,q_auto/w_500)
        if (segments.length > 1 && /^[a-z_,0-9.]+$/.test(segments[0]) && !segments[0].startsWith('v')) {
            segments.shift();
        }
        // Drop a leading version segment (e.g. v1234567890)
        if (segments.length > 1 && /^v\d+$/.test(segments[0])) {
            segments.shift();
        }

        let publicId = segments.join('/');
        // Remove file extension
        publicId = publicId.replace(/\.[a-zA-Z0-9]+$/, '');
        return publicId || null;
    } catch (err) {
        console.error('Error extracting public_id:', err.message);
        return null;
    }
}

// @route   POST /api/upload
router.post('/', authMiddleware, cloudinaryConfigMiddleware, upload.single('image'), uploadErrorHandler, (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }
        // Cloudinary returns the URL in req.file.path
        res.json({
            success: true,
            url: req.file.path,
            filename: req.file.filename,
            public_id: req.file.filename
        });
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/upload/pdf
// @desc    Upload a Catalog or Company Profile PDF to Cloudinary.
//          If a PDF of the same type already exists, the old one is deleted from
//          Cloudinary and the new URL is stored in the settings table.
// @body    type: 'catalog' | 'company-profile'
router.post('/pdf', authMiddleware, cloudinaryConfigMiddleware, uploadPdf.single('pdf'), uploadErrorHandler, async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No PDF file uploaded' });
        }
        const type = req.body.type === 'company-profile' ? 'company-profile' : 'catalog';

        // Fetch current settings to find the old PDF for this type
        let oldPdfUrl = null;
        let oldPdfPublicId = null;
        try {
            const existing = await pool.query('SELECT data FROM settings WHERE id = 1');
            if (existing.rows.length > 0) {
                const data = existing.rows[0].data || {};
                oldPdfUrl = type === 'catalog' ? (data.catalogUrl || null) : (data.companyProfileUrl || null);
                oldPdfPublicId = type === 'catalog' ? (data.catalogPublicId || null) : (data.companyProfilePublicId || null);
            }
        } catch (err) {
            console.error('Error reading settings for old PDF:', err.message);
        }

        const newUrl = req.file.path;
        const newPublicId = req.file.filename;

        // If an old PDF existed and points to Cloudinary, delete it (only after new one uploaded successfully)
        if (oldPdfUrl && oldPdfUrl !== newUrl && oldPdfUrl.includes('cloudinary')) {
            if (oldPdfPublicId) {
                await deleteCloudinaryAsset(oldPdfPublicId);
            } else {
                await deleteCloudinaryAsset(oldPdfUrl);
            }
        }

        // Save the new PDF URL into settings
        const settingsUpdate = type === 'catalog'
            ? { catalogUrl: newUrl, catalogPublicId: newPublicId }
            : { companyProfileUrl: newUrl, companyProfilePublicId: newPublicId };

        try {
            const existing = await pool.query('SELECT * FROM settings WHERE id = 1');
            if (existing.rows.length === 0) {
                await pool.query('INSERT INTO settings (id, data) VALUES (1, $1)', [JSON.stringify(settingsUpdate)]);
            } else {
                const merged = { ...existing.rows[0].data, ...settingsUpdate };
                await pool.query('UPDATE settings SET data = $1, updated_at = CURRENT_TIMESTAMP WHERE id = 1', [JSON.stringify(merged)]);
            }
        } catch (err) {
            console.error('Error saving settings after PDF upload:', err.message);
        }

        res.json({
            success: true,
            url: newUrl,
            public_id: newPublicId,
            type,
            message: `${type === 'catalog' ? 'Catalog' : 'Company Profile'} PDF uploaded successfully`
        });
    } catch (error) {
        console.error('PDF upload error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   DELETE /api/upload/pdf/:type
// @desc    Delete the Catalog or Company Profile PDF (from Cloudinary + settings)
router.delete('/pdf/:type', authMiddleware, cloudinaryConfigMiddleware, async (req, res) => {
    try {
        const type = req.params.type === 'company-profile' ? 'company-profile' : 'catalog';
        const existing = await pool.query('SELECT data FROM settings WHERE id = 1');
        if (existing.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'No PDF found' });
        }
        const data = existing.rows[0].data || {};
        const oldUrl = type === 'catalog' ? data.catalogUrl : data.companyProfileUrl;
        if (!oldUrl) {
            return res.status(404).json({ success: false, message: 'No PDF found' });
        }

        // Prefer the stored public_id (most reliable), fall back to the URL
        const storedPublicId = type === 'catalog' ? data.catalogPublicId : data.companyProfilePublicId;
        if (storedPublicId && oldUrl.includes('cloudinary')) {
            await deleteCloudinaryAsset(storedPublicId);
        } else if (oldUrl.includes('cloudinary')) {
            await deleteCloudinaryAsset(oldUrl);
        }

        const update = type === 'catalog'
            ? { catalogUrl: '', catalogPublicId: '' }
            : { companyProfileUrl: '', companyProfilePublicId: '' };
        const merged = { ...data, ...update };
        await pool.query('UPDATE settings SET data = $1, updated_at = CURRENT_TIMESTAMP WHERE id = 1', [JSON.stringify(merged)]);

        res.json({ success: true, message: `${type === 'catalog' ? 'Catalog' : 'Company Profile'} PDF removed` });
    } catch (error) {
        console.error('PDF delete error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
