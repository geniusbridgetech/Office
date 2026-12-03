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

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary whole name="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
