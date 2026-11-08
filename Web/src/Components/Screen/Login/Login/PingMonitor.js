import React, { useState, useEffect } from 'react';

export default function PingMonitor() {
    const [ping, setPing] = useState(0);

    useEffect(() => {
        const checkPing = async () => {
            const ms = await calculatePing();
            setPing(ms);
        };

        // Initial check
        checkPing();

        // Check every 5 seconds
        const interval = setInterval(checkPing, 5000);

        return () => clearInterval(interval);
    }, []);

    // Determine color based on latency
    const getPingColor = (ms) => {
        if (ms < 50) return 'text-[var(--buy)]'; // Excellent
        if (ms < 150) return 'text-yellow-500'; // Average
        return 'text-[var(--sell)]'; // Poor
    };

    const calculatePing = async () => {
        const start = performance.now(); // High-resolution timestamp
        try {
            // Use a lightweight HEAD request or a small GET
            const targetUrl = window.API_BASE_URL;
            await fetch(targetUrl, { method: 'GET', cache: 'no-cache' });
            const end = performance.now();
            return Math.round(end - start); // Result in ms
        } catch (err) {
            return 0;
        }
    };

    return (
        <div className="flex items-center gap-1 text-[9px] font-semibold uppercase">
            <span>Ping:</span>
            <span className={`font-semibold ${getPingColor(ping)}`}>
                {ping > 0 ? `${ping}ms` : '---'}
            </span>
        </div>
    );
}