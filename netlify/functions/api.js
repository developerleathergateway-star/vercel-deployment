// Netlify Serverless Function — wraps the Express backend
// Netlify Functions use the (event, context) handler signature, so we wrap
// the Express app with `serverless-http` (unlike Vercel which auto-wraps).
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', 'CL', 'backend', '.env') });

const express = require('express');
const cors = require('cors');
const path = require('path');
const serverless = require('serverless-http');

const app = express();

// Trust the proxy so req.protocol / secure cookies behave behind Netlify's CDN
app.set('trust proxy', 1);

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// API Routes
app.use('/api/auth', require('../../CL/backend/routes/auth'));
app.use('/api/contact', require('../../CL/backend/routes/contact'));
app.use('/api/pages', require('../../CL/backend/routes/pages'));
app.use('/api/products', require('../../CL/backend/routes/products'));
app.use('/api/settings', require('../../CL/backend/routes/settings'));
app.use('/api/upload', require('../../CL/backend/routes/upload'));

// Serve uploaded images statically (for backward compatibility with existing data)
app.use('/uploads', express.static(path.join(__dirname, '..', '..', 'CL', 'backend', 'uploads')));

// 404 for any unmatched API route
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, message: 'API route not found' });
});

// Export the Netlify handler
const handler = serverless(app);
module.exports.handler = async (event, context) => {
    // Allow Lambda to reuse connections between invocations
    context.callbackWaitsForEmptyEventLoop = false;
    return handler(event, context);
};
