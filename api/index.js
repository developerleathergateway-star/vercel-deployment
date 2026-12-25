// Vercel Serverless Function — wraps the Express backend.
// The React frontend is built into static files and served by Vercel
// (see vercel.json). Only /api/* and /uploads/* reach this function.
require('dotenv').config({ path: require('path').join(__dirname, '..', 'CL', 'backend', '.env') });

const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

// Trust Vercel's proxy so req.protocol / req.ip are correct
app.set('trust proxy', 1);

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// API Routes
app.use('/api/auth', require('../CL/backend/routes/auth'));
app.use('/api/contact', require('../CL/backend/routes/contact'));
app.use('/api/pages', require('../CL/backend/routes/pages'));
app.use('/api/products', require('../CL/backend/routes/products'));
app.use('/api/settings', require('../CL/backend/routes/settings'));
app.use('/api/upload', require('../CL/backend/routes/upload'));

// Serve uploaded images statically (legacy data; new uploads go to Cloudinary)
app.use('/uploads', express.static(path.join(__dirname, '..', 'CL', 'backend', 'uploads')));

// 404 for any unmatched API route
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, message: 'API route not found' });
});

// Export the Express app for Vercel
module.exports = app;
