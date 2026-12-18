import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// Company time zone first, so every date the app shows uses it
import './Components/Utils/companyTime'
import App from './App.jsx'
import ErrorBoundary from './Components/Utils/ErrorBoundary'
import { Capacitor } from '@capacitor/core'

// iPhone app: full-screen pop-ups and drawers leave room for the status bar (index.css, html.ios-app)
try { if (Capacitor.getPlatform() === 'ios') document.documentElement.classList.add('ios-app') } catch { /* web */ }
// The iPhone / Android apps draw under the status bar and home bar and leave room with safe-area padding (index.css).
// In Safari the page is NOT edge-to-edge: newer iPhone Safari reports that space in its own way, which left a big
// empty strip above the top bar and cut off the bottom tab bar.
try {
  if (Capacitor.isNativePlatform()) {
    const vp = document.getElementById('app-viewport')
    if (vp && !/viewport-fit=cover/.test(vp.content)) vp.content = `${vp.content}, viewport-fit=cover`
  }
} catch { /* web */ }

// Phone apps: the app shrinks to the space above the keyboard (capacitor.config.json, Keyboard resize "native");
// once it has, the box being typed in scrolls into view so the keyboard never hides it.
try {
  if (Capacitor.isNativePlatform()) {
    import('@capacitor/keyboard').then(({ Keyboard }) => {
      // the app shrinks a moment after the keyboard event, so look a few times and scroll only if the box is hidden
      const reveal = () => {
        const el = document.activeElement
        if (!el || !(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return
        const b = el.getBoundingClientRect()
        if (b.bottom > window.innerHeight - 8 || b.top < 0) el.scrollIntoView({ block: 'center' })
      }
      Keyboard.addListener('keyboardDidShow', () => { [120, 350, 700].forEach((ms) => setTimeout(reveal, ms)) })
    }).catch(() => { /* plugin missing in an older app build */ })
  }
} catch { /* web */ }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary whole name="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
