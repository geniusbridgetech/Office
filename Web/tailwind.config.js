const BRAND = {
  50: '#f9f1f9',
  100: '#f2e3f2',
  200: '#e4c5e4',
  300: '#cf9ccf',
  400: '#b06bb0',
  500: '#8f458f',
  600: '#6f2b70',
  700: '#5a1e5b',
  800: '#4a154b',
  900: '#3f0e40',
  950: '#2a082b',
};

// Warm neutral greys (replace Tailwind's blue-ish slate everywhere)
const NEUTRAL = {
  50: '#f8f8f8',
  100: '#f2f2f2',
  200: '#e3e3e4',
  300: '#cfcfd1',
  400: '#9d9da1',
  500: '#6b6b70',
  600: '#55565a',
  700: '#404145',
  800: '#2c2d31',
  900: '#1d1c1d',
  950: '#141316',
};

// Workspace frame (sidebar / top bar) colours
const AUB = {
  rail: '#3f0e40',
  side: '#4a154b',
  top: '#350d36',
  hover: '#5c2a5d',
  active: '#7e3a80',
  darkRail: '#19171d',
  darkSide: '#1a1d21',
  darkTop: '#121016',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // One calm brand colour (muted GeniusBridgeTech purple). purple / violet / fuchsia / pink
        // all map to it so older gradient classes render as a single flat colour.
        brand: BRAND,
        aub: AUB,
        slate: NEUTRAL,
        ok: { 50: '#e8f5ee', 500: '#2bac76', 600: '#007a5a', 700: '#006a4e' },
        purple: BRAND,
        violet: BRAND,
        fuchsia: BRAND,
        pink: BRAND,
        accent: {
          purple: BRAND[600],
          magenta: BRAND[600],
          violet: BRAND[600],
          cyan: '#0e7490',
          darkBg: '#0b1120',
          cardDark: '#0f172a',
          cardBorderDark: '#1e293b',
        }
      },
      fontFamily: {
        sans: ['Lato', 'Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        // Subtle, neutral elevation only
        sm: '0 1px 2px 0 rgb(15 23 42 / 0.05)',
        DEFAULT: '0 1px 3px 0 rgb(15 23 42 / 0.07), 0 1px 2px -1px rgb(15 23 42 / 0.05)',
        md: '0 2px 6px -1px rgb(15 23 42 / 0.08), 0 1px 3px -1px rgb(15 23 42 / 0.05)',
        lg: '0 6px 16px -4px rgb(15 23 42 / 0.10), 0 2px 6px -2px rgb(15 23 42 / 0.05)',
        xl: '0 12px 28px -8px rgb(15 23 42 / 0.18), 0 4px 10px -4px rgb(15 23 42 / 0.06)',
        '2xl': '0 20px 40px -12px rgb(15 23 42 / 0.22)',
      },
    },
  },
  plugins: [],
}
