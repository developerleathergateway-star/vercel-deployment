import React from 'react';
import useSettings from '../hooks/useSettings';

export default function LoadingScreen({ message = 'Loading...' }) {
    const { settings } = useSettings();
    const logoUrl = settings?.logoUrl || '/images/logo.webp';

    return (
        <div className="loading-screen">
            <div className="loading-screen-spinner">
                <img src={logoUrl} alt="Leather Gateway" onError={(e) => { e.target.style.display = 'none'; }} />
            </div>
            <p className="loading-screen-text">{message}</p>
        </div>
    );
}
