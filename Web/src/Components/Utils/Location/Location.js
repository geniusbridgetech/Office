import React, { useEffect, useState, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { LocalNotifications } from "@capacitor/local-notifications";

// Helper function to fetch IP-based location fallback
const getIpLocation = async () => {
    try {
        const res = await fetch("https://geolocation-db.com/json/").then(r => r.json());
        if (res && (res.latitude || res.longitude)) {
            return {
                latitude: res.latitude,
                longitude: res.longitude,
                city: res.city || "",
                country: res.country_name || "",
                timestamp: new Date().toISOString()
            };
        }
    } catch (e) { }

    try {
        const res = await fetch("http://ip-api.com/json/").then(r => r.json());
        if (res && res.status === "success" && (res.lat || res.lon)) {
            return {
                latitude: res.lat,
                longitude: res.lon,
                city: res.city || "",
                country: res.country || "",
                timestamp: new Date().toISOString()
            };
        }
    } catch (e) { }

    return null;
};

export default function Location({ children }) {
    // Default permission to 'granted' so app renders immediately without full-screen loading block
    const [permission, setPermission] = useState("granted");

    const isNative = Capacitor.isNativePlatform();

    // Request Notification Permissions (Native Android/iOS & Web)
    const requestNotificationPermissions = useCallback(async () => {
        try {
            if (isNative) {
                const permStatus = await LocalNotifications.checkPermissions();
                if (permStatus.display !== "granted") {
                    await LocalNotifications.requestPermissions();
                }
            } else if ("Notification" in window && Notification.permission === "default") {
                await Notification.requestPermission();
            }
        } catch (err) {
            console.warn("Notification permission prompt error:", err);
        }
    }, [isNative]);

    // Request Native Location (Android/iOS)
    const requestNativeLocationPermission = useCallback(async () => {
        try {
            const permStatus = await Geolocation.checkPermissions();
            let status = permStatus.location;
            if (status === "prompt" || status === "prompt-with-rationale") {
                const requestRes = await Geolocation.requestPermissions();
                status = requestRes.location;
            }

            if (status === "granted") {
                const position = await Geolocation.getCurrentPosition({
                    enableHighAccuracy: true,
                    timeout: 10000
                });
                const coords = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    timestamp: new Date().toISOString()
                };
                try {
                    localStorage.setItem("user_location", JSON.stringify(coords));
                } catch (e) { }
            }
        } catch (err) {
            console.warn("Native location request error/denied:", err);
        }
    }, []);

    // Background location fetch (HTML5 Geolocation High Accuracy -> IP Fallback)
    const fetchLocationInBackground = useCallback(async () => {
        requestNotificationPermissions();

        if (isNative) {
            await requestNativeLocationPermission();
            window.dispatchEvent(new Event("user_location_updated"));
            return;
        }

        const saveAndDispatch = (coords) => {
            try {
                localStorage.setItem("user_location", JSON.stringify(coords));
                localStorage.removeItem("location_skipped");
            } catch (e) { }
            window.dispatchEvent(new Event("user_location_updated"));
        };

        const fetchIpFallback = async () => {
            const ipCoords = await getIpLocation();
            if (ipCoords) {
                saveAndDispatch(ipCoords);
                return true;
            }
            return false;
        };

        if (!navigator.geolocation) {
            await fetchIpFallback();
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const coords = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    source: "gps",
                    timestamp: new Date().toISOString()
                };
                saveAndDispatch(coords);
            },
            async (error) => {
                console.warn("GPS Location Error, falling back to IP:", error.message);
                await fetchIpFallback();
            },
            {
                enableHighAccuracy: true,
                timeout: 12000,
                maximumAge: 0,
            }
        );
    }, [isNative, requestNotificationPermissions, requestNativeLocationPermission]);

    useEffect(() => {
        // Fetch location in background silently without blocking the UI
        fetchLocationInBackground();
    }, [fetchLocationInBackground]);

    const requestLocation = () => {
        fetchLocationInBackground();
    };

    const handleSkip = () => {
        try {
            localStorage.setItem("location_skipped", "true");
        } catch (e) { }
        setPermission("skipped");
    };

    // Render app UI immediately
    return (
        <>
            {children}
            {!isNative && permission === "denied" && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm">
                    <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
                        <div className="flex flex-col items-center px-8 pt-10 text-center">
                            <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-black text-5xl text-white shadow-lg">
                                📍
                            </div>

                            <h2 className="text-3xl font-semibold text-gray-900">
                                Location Blocked
                            </h2>

                            <p className="mt-3 text-sm leading-6 text-gray-500">
                                Location access was blocked. Please check your browser settings and try again.
                            </p>
                        </div>

                        <div className="mt-8 grid grid-cols-2 gap-3 p-6">
                            <button
                                onClick={handleSkip}
                                className="rounded-2xl border border-gray-200 bg-gray-100 px-4 py-3 text-sm font-semibold text-gray-700 transition-all duration-200 hover:bg-gray-200 active:scale-95 cursor-pointer"
                            >
                                Skip
                            </button>

                            <button
                                onClick={requestLocation}
                                className="rounded-2xl bg-black px-4 py-3 text-sm font-semibold text-white shadow-lg transition-all duration-200 hover:scale-[1.02] hover:bg-gray-900 active:scale-95 cursor-pointer"
                            >
                                Retry
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}