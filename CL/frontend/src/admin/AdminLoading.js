import React from 'react';
import './admin.css';
import useSettings from '../hooks/useSettings';

/**
 * AdminLoading — branded loading screen with logo + spinning circle.
 * Uses the dynamic logo from site settings (falls back to default).
 */
function AdminLoading({ message = 'Loading...' }) {
    const { settings } = useSettings();
    const logoUrl = settings?.logoUrl || '/images/logo.webp';

    return (
        <div className="admin-loading-screen">
            <div className="admin-loading-content">
                <div className="admin-loading-logo-wrap">
                    <div className="admin-loading-spinner" />
                    <img
                        src={logoUrl}
                        alt="Leather Gateway"
                        className="admin-loading-logo"
                        onError={(e) => { e.target.style.display = 'none'; }}
                    />
                </div>
                <p className="admin-loading-text">{message}</p>
            </div>
        </div>
    );
}

export default AdminLoading;
