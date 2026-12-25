import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useAuth } from '../context/AuthContext';
import './admin.css';
import AdminLoading from './AdminLoading';

// Lazy-load the shared PDF viewer so pdf.js is only fetched when previewing a PDF
const PdfViewer = lazy(() => import('../components/PdfViewer'));

const API_URL = process.env.REACT_APP_API_URL || '';

function AdminSettings() {
    const { token } = useAuth();
    const [settings, setSettings] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [sidebarOpen, setSidebarOpen] = useState(false);

    // Password change state
    const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [pwSaving, setPwSaving] = useState(false);
    const [pwMessage, setPwMessage] = useState('');

    useEffect(() => {
        fetch(`${API_URL}/api/settings`, {
            headers: { Authorization: `Bearer ${token}` }
        })
            .then(res => res.json())
            .then(data => {
                if (data.success) setSettings(data.data);
                setLoading(false);
            })
            .catch(() => setLoading(false));
    }, [token]);

    const handleChange = (field, value) => {
        setSettings(prev => ({ ...prev, [field]: value }));
    };

    const handleLogoUpload = async (file) => {
        if (!file) return;
        try {
            const formData = new FormData();
            formData.append('image', file);
            const res = await fetch(`${API_URL}/api/upload`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData
            });
            const data = await res.json();
            if (data.success && data.url) {
                setSettings(prev => ({ ...prev, logoUrl: data.url }));
            }
        } catch (err) {
            setMessage('Error uploading logo');
        }
    };

    const handleSocialChange = (index, field, value) => {
        setSettings(prev => {
            const links = [...(prev.socialLinks || [])];
            links[index] = { ...links[index], [field]: value };
            return { ...prev, socialLinks: links };
        });
    };

    // ---- PDF Upload (Catalog / Company Profile) ----
    const [pdfUploading, setPdfUploading] = useState({ catalog: false, 'company-profile': false });
    const [pdfMessage, setPdfMessage] = useState('');
    const [previewPdf, setPreviewPdf] = useState(null); // { url, title }

    const handlePdfUpload = async (file, type) => {
        if (!file) return;
        const label = type === 'company-profile' ? 'Company Profile' : 'Catalog';
        setPdfMessage('');
        setPdfUploading(prev => ({ ...prev, [type]: true }));
        try {
            const formData = new FormData();
            formData.append('pdf', file);
            formData.append('type', type);
            const res = await fetch(`${API_URL}/api/upload/pdf`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData
            });
            const data = await res.json();
            if (data.success) {
                // Update local settings with the new URL + public_id (old one auto-deleted from Cloudinary)
                setSettings(prev => ({
                    ...prev,
                    ...(type === 'catalog'
                        ? { catalogUrl: data.url, catalogPublicId: data.public_id || '' }
                        : { companyProfileUrl: data.url, companyProfilePublicId: data.public_id || '' })
                }));
                setPdfMessage(`${label} PDF uploaded successfully! Old PDF was replaced.`);
            } else {
                setPdfMessage(`Error: ${data.message || 'Upload failed'}`);
            }
        } catch (err) {
            setPdfMessage(`Error uploading ${label} PDF`);
        }
        setPdfUploading(prev => ({ ...prev, [type]: false }));
    };

    const handlePdfRemove = async (type) => {
        const label = type === 'company-profile' ? 'Company Profile' : 'Catalog';
        setPdfMessage('');
        try {
            const res = await fetch(`${API_URL}/api/upload/pdf/${type}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                setSettings(prev => ({
                    ...prev,
                    ...(type === 'catalog'
                        ? { catalogUrl: '', catalogPublicId: '' }
                        : { companyProfileUrl: '', companyProfilePublicId: '' })
                }));
                setPdfMessage(`${label} PDF removed.`);
            } else {
                setPdfMessage(`Error: ${data.message || 'Remove failed'}`);
            }
        } catch (err) {
            setPdfMessage(`Error removing ${label} PDF`);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        setMessage('');
        try {
            const res = await fetch(`${API_URL}/api/settings`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(settings)
            });
            const data = await res.json();
            setMessage(data.success ? 'Settings saved!' : 'Error: ' + data.message);
        } catch (err) {
            setMessage('Error saving settings');
        }
        setSaving(false);
    };

    const handlePwChange = async () => {
        setPwMessage('');
        if (!pwForm.currentPassword || !pwForm.newPassword) {
            setPwMessage('Error: Please fill in all fields');
            return;
        }
        if (pwForm.newPassword.length < 6) {
            setPwMessage('Error: New password must be at least 6 characters');
            return;
        }
        if (pwForm.newPassword !== pwForm.confirmPassword) {
            setPwMessage('Error: New passwords do not match');
            return;
        }
        setPwSaving(true);
        try {
            const res = await fetch(`${API_URL}/api/auth/password`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword })
            });
            const data = await res.json();
            if (data.success) {
                setPwMessage('Password changed successfully!');
                setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
            } else {
                setPwMessage('Error: ' + data.message);
            }
        } catch (err) {
            setPwMessage('Error changing password');
        }
        setPwSaving(false);
    };

    if (loading) return <div className="admin-layout"><main className="admin-main"><AdminLoading message="Loading settings..." /></main></div>;

    return (
        <div className="admin-layout">
            <div
                className={`admin-sidebar-overlay ${sidebarOpen ? 'show' : ''}`}
                onClick={() => setSidebarOpen(false)}
            />
            <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
                <div className="admin-sidebar-header">
                    <h2>Leather Gateway</h2>
                    <p>Admin Panel</p>
                </div>
                <nav className="admin-nav">
                    <a href="/admin/dashboard" className="admin-nav-item" onClick={() => setSidebarOpen(false)}>← Dashboard</a>
                    <a href="/admin/pages/home" className="admin-nav-item" onClick={() => setSidebarOpen(false)}>Home Page</a>
                    <a href="/admin/pages/about" className="admin-nav-item" onClick={() => setSidebarOpen(false)}>About Page</a>
                    <a href="/admin/pages/services" className="admin-nav-item" onClick={() => setSidebarOpen(false)}>Services Page</a>
                    <a href="/admin/pages/products" className="admin-nav-item" onClick={() => setSidebarOpen(false)}>Products Page</a>
                    <a href="/admin/pages/contact" className="admin-nav-item" onClick={() => setSidebarOpen(false)}>Contact Page</a>
                    <a href="/admin/settings" className="admin-nav-item active" onClick={() => setSidebarOpen(false)}>Site Settings</a>
                </nav>
            </aside>

            <main className="admin-main">
                <div className="admin-header">
                    <button className="admin-mobile-toggle" onClick={() => setSidebarOpen(true)} aria-label="Open menu">☰</button>
                    <h1>Site Settings</h1>
                    <button onClick={handleSave} className="admin-btn admin-btn-primary" disabled={saving}>
                        {saving ? 'Saving...' : 'Save Settings'}
                    </button>
                </div>

                {message && (
                    <div className={`admin-alert ${message.includes('Error') ? 'admin-alert-error' : 'admin-alert-success'}`}>
                        {message}
                    </div>
                )}

                {settings && (
                    <div className="admin-editor">
                        <div className="admin-form-group">
                            <label>Site Name</label>
                            <input value={settings.siteName} onChange={(e) => handleChange('siteName', e.target.value)} />
                        </div>
                        <div className="admin-form-group">
                            <label>Site Tagline</label>
                            <input value={settings.siteTagline} onChange={(e) => handleChange('siteTagline', e.target.value)} />
                        </div>
                        <div className="admin-form-group">
                            <label>Primary Color</label>
                            <input type="color" value={settings.primaryColor} onChange={(e) => handleChange('primaryColor', e.target.value)} />
                        </div>
                        <div className="admin-form-group">
                            <label>Secondary Color</label>
                            <input type="color" value={settings.secondaryColor} onChange={(e) => handleChange('secondaryColor', e.target.value)} />
                        </div>
                        <div className="admin-form-group">
                            <label>Dark Color</label>
                            <input type="color" value={settings.darkColor} onChange={(e) => handleChange('darkColor', e.target.value)} />
                        </div>

                        {/* ===== WEBSITE LOGO ===== */}
                        <h3 style={{ marginTop: '30px' }}>Website Logo</h3>
                        <p style={{ color: '#888', fontSize: '14px', marginBottom: '16px' }}>
                            Upload a new logo image. It will appear in the website header.
                        </p>
                        <div className="admin-form-group">
                            <label>Current Logo</label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                                <img
                                    src={settings.logoUrl || '/images/logo.webp'}
                                    alt="Current Logo"
                                    style={{ maxWidth: '120px', maxHeight: '80px', objectFit: 'contain', border: '1px solid #ddd', padding: '4px', borderRadius: '4px' }}
                                    onError={(e) => { e.target.style.display = 'none'; }}
                                />
                                <div>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => handleLogoUpload(e.target.files[0])}
                                        style={{ marginBottom: '8px' }}
                                    />
                                    <p style={{ color: '#aaa', fontSize: '12px' }}>PNG, JPG, or WebP recommended</p>
                                </div>
                            </div>
                        </div>
                        <div className="admin-form-group">
                            <label>Logo URL (or leave blank for default)</label>
                            <input
                                value={settings.logoUrl || ''}
                                onChange={(e) => handleChange('logoUrl', e.target.value)}
                                placeholder="/images/logo.webp"
                            />
                        </div>

                        {/* ===== CATALOG & COMPANY PROFILE ===== */}
                        <h3 style={{ marginTop: '30px' }}>Catalog & Company Profile</h3>
                        <p style={{ color: '#888', fontSize: '14px', marginBottom: '16px' }}>
                            Upload a PDF for each button. PDFs are stored in Cloudinary — when you upload a new one, the old PDF is automatically removed from Cloudinary. Clicking the button on the website opens a beautiful in-page PDF viewer.
                        </p>

                        {pdfMessage && (
                            <div
                                className={`admin-alert ${pdfMessage.includes('Error') ? 'admin-alert-error' : 'admin-alert-success'}`}
                                style={{ marginBottom: '15px' }}
                            >
                                {pdfMessage}
                            </div>
                        )}

                        {/* CATALOG PDF */}
                        <div className="admin-pdf-card">
                            <h4>📄 Catalog PDF</h4>
                            <div className="admin-form-row">
                                <div className="admin-form-group">
                                    <label>Catalog Button Name</label>
                                    <input
                                        value={settings.catalogLabel || ''}
                                        onChange={(e) => handleChange('catalogLabel', e.target.value)}
                                        placeholder="Catalog"
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Current Catalog PDF</label>
                                    <div className="admin-pdf-current">
                                        {settings.catalogUrl ? (
                                            <>
                                                <span className="admin-pdf-name">
                                                    {settings.catalogUrl.split('/').pop() || 'catalog.pdf'}
                                                </span>
                                                <button
                                                    className="admin-btn admin-btn-secondary"
                                                    onClick={() => setPreviewPdf({ url: settings.catalogUrl, title: settings.catalogLabel || 'Catalog' })}
                                                >View</button>
                                                <button
                                                    className="admin-btn admin-btn-danger"
                                                    onClick={() => handlePdfRemove('catalog')}
                                                >Remove</button>
                                            </>
                                        ) : (
                                            <span style={{ color: '#aaa' }}>No catalog PDF uploaded yet</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                            <div className="admin-form-group">
                                <label>Upload New Catalog PDF</label>
                                <input
                                    type="file"
                                    accept="application/pdf"
                                    onChange={(e) => handlePdfUpload(e.target.files[0], 'catalog')}
                                    disabled={pdfUploading.catalog}
                                />
                                <p style={{ color: '#aaa', fontSize: '12px', marginTop: '6px' }}>
                                    {pdfUploading.catalog ? 'Uploading & replacing old PDF…' : 'PDF only. The old PDF will be deleted from Cloudinary automatically.'}
                                </p>
                            </div>
                            <div className="admin-form-group">
                                <label>Catalog Link (URL — optional, overrides PDF)</label>
                                <input
                                    value={settings.catalogUrl || ''}
                                    onChange={(e) => handleChange('catalogUrl', e.target.value)}
                                    placeholder="https://drive.google.com/... or Cloudinary URL"
                                />
                            </div>
                        </div>

                        {/* COMPANY PROFILE PDF */}
                        <div className="admin-pdf-card">
                            <h4>📄 Company Profile PDF</h4>
                            <div className="admin-form-row">
                                <div className="admin-form-group">
                                    <label>Company Profile Button Name</label>
                                    <input
                                        value={settings.companyProfileLabel || ''}
                                        onChange={(e) => handleChange('companyProfileLabel', e.target.value)}
                                        placeholder="Company Profile"
                                    />
                                </div>
                                <div className="admin-form-group">
                                    <label>Current Company Profile PDF</label>
                                    <div className="admin-pdf-current">
                                        {settings.companyProfileUrl ? (
                                            <>
                                                <span className="admin-pdf-name">
                                                    {settings.companyProfileUrl.split('/').pop() || 'company-profile.pdf'}
                                                </span>
                                                <button
                                                    className="admin-btn admin-btn-secondary"
                                                    onClick={() => setPreviewPdf({ url: settings.companyProfileUrl, title: settings.companyProfileLabel || 'Company Profile' })}
                                                >View</button>
                                                <button
                                                    className="admin-btn admin-btn-danger"
                                                    onClick={() => handlePdfRemove('company-profile')}
                                                >Remove</button>
                                            </>
                                        ) : (
                                            <span style={{ color: '#aaa' }}>No company profile PDF uploaded yet</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                            <div className="admin-form-group">
                                <label>Upload New Company Profile PDF</label>
                                <input
                                    type="file"
                                    accept="application/pdf"
                                    onChange={(e) => handlePdfUpload(e.target.files[0], 'company-profile')}
                                    disabled={pdfUploading['company-profile']}
                                />
                                <p style={{ color: '#aaa', fontSize: '12px', marginTop: '6px' }}>
                                    {pdfUploading['company-profile'] ? 'Uploading & replacing old PDF…' : 'PDF only. The old PDF will be deleted from Cloudinary automatically.'}
                                </p>
                            </div>
                            <div className="admin-form-group">
                                <label>Company Profile Link (URL — optional, overrides PDF)</label>
                                <input
                                    value={settings.companyProfileUrl || ''}
                                    onChange={(e) => handleChange('companyProfileUrl', e.target.value)}
                                    placeholder="https://drive.google.com/... or /Leather-Gateway-Company-Profile.pdf"
                                />
                            </div>
                        </div>

                        <p style={{ color: '#aaa', fontSize: '12px', marginBottom: '16px' }}>
                            Note: You can use a Cloudinary PDF URL, a Google Drive share link, or a direct .pdf URL. All of these open in the in-page PDF viewer. The Catalog button always appears in the header.
                        </p>

                        <div className="admin-form-group">
                            <label>Footer Text</label>
                            <input value={settings.footerText} onChange={(e) => handleChange('footerText', e.target.value)} />
                        </div>

                        <h3>Social Links</h3>
                        {settings.socialLinks?.map((link, i) => (
                            <div key={i} className="admin-form-row">
                                <div className="admin-form-group">
                                    <label>Platform</label>
                                    <input value={link.platform} onChange={(e) => handleSocialChange(i, 'platform', e.target.value)} />
                                </div>
                                <div className="admin-form-group">
                                    <label>URL</label>
                                    <input value={link.url} onChange={(e) => handleSocialChange(i, 'url', e.target.value)} />
                                </div>
                            </div>
                        ))}

                        <div style={{ marginTop: '30px' }}>
                            <button onClick={handleSave} className="admin-btn admin-btn-primary" disabled={saving}>
                                {saving ? 'Saving...' : 'Save All Settings'}
                            </button>
                        </div>

                        {/* ===== CHANGE PASSWORD ===== */}
                        <div style={{ marginTop: '50px', paddingTop: '30px', borderTop: '2px solid #e0e0e0' }}>
                            <h3 style={{ marginBottom: '8px' }}>Change Admin Password</h3>
                            <p style={{ color: '#888', fontSize: '14px', marginBottom: '16px' }}>
                                Update your admin account password. You'll need to log in again after changing.
                            </p>
                            {pwMessage && (
                                <div className={`admin-alert ${pwMessage.includes('Error') ? 'admin-alert-error' : 'admin-alert-success'}`} style={{ marginBottom: '15px' }}>
                                    {pwMessage}
                                </div>
                            )}
                            <div className="admin-form-group">
                                <label>Current Password</label>
                                <input
                                    type="password"
                                    value={pwForm.currentPassword}
                                    onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                                    placeholder="Enter current password"
                                />
                            </div>
                            <div className="admin-form-group">
                                <label>New Password</label>
                                <input
                                    type="password"
                                    value={pwForm.newPassword}
                                    onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                                    placeholder="Enter new password (min 6 characters)"
                                />
                            </div>
                            <div className="admin-form-group">
                                <label>Confirm New Password</label>
                                <input
                                    type="password"
                                    value={pwForm.confirmPassword}
                                    onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                                    placeholder="Re-enter new password"
                                />
                            </div>
                            <button onClick={handlePwChange} className="admin-btn admin-btn-primary" disabled={pwSaving}>
                                {pwSaving ? 'Changing...' : 'Change Password'}
                            </button>
                        </div>
                    </div>
                )}
            </main>

            {previewPdf && (
                <Suspense fallback={null}>
                    <PdfViewer
                        url={previewPdf.url}
                        title={previewPdf.title}
                        onClose={() => setPreviewPdf(null)}
                    />
                </Suspense>
            )}
        </div>
    );
}

export default AdminSettings;
