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

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary whole name="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
