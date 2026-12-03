import React, { createContext, useState, useEffect, useContext, useMemo, useCallback } from "react";
import useConfig from "../config/useConfig";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
    const config = useConfig();

    // Always default to light theme
    const getInitialTheme = () => {
        if (typeof window !== "undefined") {
            const savedTheme = localStorage.getItem("themeType");
            // If theme is saved in localStorage, use it
            if (savedTheme) {
                return savedTheme;
            }
            // Otherwise always default to light
            return "light";
        }
        return "light";
    };

    const getInitialFontSize = () => {
        if (typeof window !== "undefined") {
            const savedSize = localStorage.getItem("fontSize");
            if (savedSize && ["small", "regular", "big"].includes(savedSize)) {
                return savedSize;
            }
        }
        return "regular";
    };

    const [themeName, setThemeName] = useState(getInitialTheme);
    const [fontSize, setFontSizeState] = useState(getInitialFontSize);

    const changeFontSize = useCallback((newSize) => {
        const validSize = ["small", "regular", "big"].includes(newSize) ? newSize : "regular";
        setFontSizeState(validSize);
        if (typeof window !== "undefined") {
            localStorage.setItem("fontSize", validSize);
            document.documentElement.setAttribute("data-font-size", validSize);
            document.documentElement.classList.remove("font-size-small", "font-size-regular", "font-size-big");
            document.documentElement.classList.add(`font-size-${validSize}`);
        }
    }, []);

    useEffect(() => {
        if (typeof window !== "undefined") {
            document.documentElement.setAttribute("data-font-size", fontSize);
            document.documentElement.classList.remove("font-size-small", "font-size-regular", "font-size-big");
            document.documentElement.classList.add(`font-size-${fontSize}`);
        }
    }, [fontSize]);

    const primaryColor = config?.THEME_COLOR || window.THEME_COLOR || "#435abd";

    const themes = useMemo(() => ({
        light: {
            mode: "light",

            background: "#F2F5F9",
            surface: "#FFFFFF",
            card: "#FFFFFF",

            // Logo-Derived Colors
            primary: primaryColor,
            primaryDark: "#0035E2",
            secondary: "#FF8A00",

            text: "#0F172A",
            textPrimary: "#1a82d4",
            textSecondary: "#64748B",

            border: "#E2E8F0",
            accent: "#3B82F6",

            buy: "#10B981",
            sell: "#EF4444",

            white: "#FFFFFF",
            black: "#000000",

            shadowColor: "rgba(30,80,255,0.08)",
        },

        dark: {
            mode: "dark",

            background: "#0B0E14",
            surface: "#151921",
            card: "#1C222D",

            // Logo-Derived Colors
            primary: config?.THEME_COLOR || window.THEME_COLOR || "#1a82d4",
            primaryDark: "#1a82d4",
            secondary: "#FFA133",

            text: "#F8FAFC",
            textPrimary: "#1a82d4",
            textSecondary: "#94A3B8",

            border: "#2D3748",
            accent: "#60A5FA",

            buy: "#22C55E",
            sell: "#F43F5E",

            white: "#FFFFFF",
            black: "#000000",

            shadowColor: "rgba(0,0,0,0.4)",
        },
    }), [primaryColor, config?.THEME_COLOR]);

    // Apply theme whenever it changes instantly without frame lag
    useEffect(() => {
        if (typeof window !== "undefined") {
            // Temporarily disable CSS transitions during theme property assignment
            document.documentElement.classList.add("theme-transition-disable");

            localStorage.setItem("themeType", themeName);

            document.documentElement.classList.remove("light", "dark");
            document.documentElement.classList.add(themeName);

            const currentTheme = themes[themeName];

            Object.entries(currentTheme).forEach(([key, value]) => {
                document.documentElement.style.setProperty(`--${key}`, value);
            });

            // Set native status bar & navigation bar background to theme primary color
            if (Capacitor.isNativePlatform()) {
                try {
                    const platform = Capacitor.getPlatform();
                    if (platform === 'android') {
                        StatusBar.setBackgroundColor({ color: currentTheme.primary });
                        if (Capacitor.Plugins?.NavigationBar) {
                            Capacitor.Plugins.NavigationBar.setBackgroundColor({ color: currentTheme.primary });
                        }
                    }
                    // For iOS and Android status bar text visibility:
                    // iOS: the strip behind the clock is always the dark purple header colour, so the clock is always white
                    StatusBar.setStyle({ style: platform === 'ios' || themeName === 'dark' ? Style.Dark : Style.Light });
                } catch (err) {
                    console.warn("Failed to set native status/navigation bar styles", err);
                }
            }

            const timer = setTimeout(() => {
                document.documentElement.classList.remove("theme-transition-disable");
            }, 60);

            return () => clearTimeout(timer);
        }
    }, [themeName, themes]);

    // Smooth View Transition change handler with circular expansion animation
    const changeTheme = useCallback((newTheme, event) => {
        if (newTheme === themeName) return;

        if (typeof document !== "undefined" && document.startViewTransition) {
            const x = event?.clientX ?? (typeof window !== "undefined" ? window.innerWidth / 2 : 0);
            const y = event?.clientY ?? (typeof window !== "undefined" ? window.innerHeight / 2 : 0);

            const endRadius = Math.hypot(
                Math.max(x, window.innerWidth - x),
                Math.max(y, window.innerHeight - y)
            );

            const transition = document.startViewTransition(() => {
                setThemeName(newTheme);
            });

            transition.ready.then(() => {
                const clipPath = [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${endRadius}px at ${x}px ${y}px)`
                ];
                document.documentElement.animate(
                    {
                        clipPath: clipPath
                    },
                    {
                        duration: 400,
                        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                        pseudoElement: "::view-transition-new(root)"
                    }
                );
            });
        } else {
            setThemeName(newTheme);
        }
    }, [themeName]);

    const toggleTheme = useCallback((event) => {
        const nextTheme = themeName === "light" ? "dark" : "light";
        changeTheme(nextTheme, event);
    }, [themeName, changeTheme]);

    // Reset to light theme (useful for logout)
    const resetToLightTheme = useCallback(() => {
        setThemeName("light");
        if (typeof window !== "undefined") {
            localStorage.setItem("themeType", "light");
        }
    }, []);

    const contextValue = useMemo(() => ({
        theme: themes[themeName],
        themeName,
        toggleTheme,
        changeTheme,
        setThemeName: changeTheme,
        resetToLightTheme,
        fontSize,
        setFontSize: changeFontSize,
        changeFontSize,
        config,
    }), [themes, themeName, toggleTheme, changeTheme, resetToLightTheme, fontSize, changeFontSize, config]);

    return (
        <ThemeContext.Provider value={contextValue}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => useContext(ThemeContext);