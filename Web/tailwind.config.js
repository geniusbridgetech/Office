const BRAND = {
  50: '#f3f1fd',
  100: '#e7e2fb',
  200: '#cfc5f6',
  300: '#ad9bee',
  400: '#8a6fe3',
  500: '#6e4fd6',
  600: '#5a3bbd',
  700: '#4a2f9c',
  800: '#3c267e',
  900: '#2f1f63',
  950: '#1e1342',
};

// Brand colour as CSS variables, so a theme (Preferences → Look) can recolour it; the fallbacks are the house purple.
// The variables are set by applyLookTheme in src/Components/Utils/Prefs/prefs.js.
const rgbTriplet = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const BRAND_VARS = Object.fromEntries(Object.entries(BRAND).map(([k, hex]) => [k, `rgb(var(--brand-${k}, ${rgbTriplet(hex)}) / <alpha-value>)`]));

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
// Read from CSS variables so the theme (Preferences → Look) can change them; the fallbacks are the house colours
const FRAME_DEFAULT = { rail: '40 26 92', side: '50 33 112', top: '32 20 76', hover: '72 52 142', active: '98 72 184', darkRail: '23 21 31', darkSide: '27 25 36', darkTop: '18 16 25' };
const aubVar = (name, rgb) => `rgb(var(--${name}, ${rgb}) / <alpha-value>)`;
const AUB = {
  rail: aubVar('aub-rail', FRAME_DEFAULT.rail),
  side: aubVar('aub-side', FRAME_DEFAULT.side),
  top: aubVar('aub-top', FRAME_DEFAULT.top),
  hover: aubVar('aub-hover', FRAME_DEFAULT.hover),
  active: aubVar('aub-active', FRAME_DEFAULT.active),
  darkRail: aubVar('aub-dark-rail', FRAME_DEFAULT.darkRail),
  darkSide: aubVar('aub-dark-side', FRAME_DEFAULT.darkSide),
  darkTop: aubVar('aub-dark-top', FRAME_DEFAULT.darkTop),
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
        // plum: the second colour of the big cards' gradient (house: #5b1d5c; a theme sets --brand-plum)
        brand: { ...BRAND_VARS, plum: 'rgb(var(--brand-plum, 91 29 92) / <alpha-value>)' },
        aub: AUB,
        slate: NEUTRAL,
        ok: { 50: '#e8f5ee', 500: '#12a150', 600: '#007a5a', 700: '#006a4e' },
        purple: BRAND_VARS,
        violet: BRAND_VARS,
        fuchsia: BRAND_VARS,
        pink: BRAND_VARS,
        accent: {
          purple: BRAND_VARS[600],
          magenta: BRAND_VARS[600],
          violet: BRAND_VARS[600],
          cyan: '#0e7490',
          darkBg: '#0b1120',
          cardDark: '#0f172a',
          cardBorderDark: '#1e293b',
        }
      },
      fontFamily: {
        sans: ['Lato', 'Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      // Urgent alerts: the bell swings, rests, swings again
      keyframes: {
        'bell-ring': {
          '0%, 50%, 100%': { transform: 'rotate(0deg)' },
          '5%, 15%, 25%, 35%': { transform: 'rotate(16deg)' },
          '10%, 20%, 30%, 40%': { transform: 'rotate(-16deg)' },
        },
      },
      animation: {
        'bell-ring': 'bell-ring 1.6s ease-in-out infinite',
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
