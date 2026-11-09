const BRAND = {
  50: '#f6f4fd',
  100: '#ece8fb',
  200: '#d9d1f6',
  300: '#bcaeee',
  400: '#9a85e2',
  500: '#7c63d3',
  600: '#6548c0',
  700: '#553ba3',
  800: '#463284',
  900: '#3a2b6b',
  950: '#231942',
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
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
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
