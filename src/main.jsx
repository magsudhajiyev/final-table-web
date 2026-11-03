import React, { Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import LandingPage from './LandingPage'
import AboutPage from './AboutPage'
import PrivacyPage from './PrivacyPage'
import TermsPage from './TermsPage'
import DeleteAccountPage from './DeleteAccountPage'
import { BlogIndex, BlogPost } from './BlogPage'
import { I18nProvider } from './i18n'
import { ThemeProvider } from './theme'
import './index.css'

// Heavy, rarely-visited routes are separate chunks so the landing bundle stays small.
const AdminPage = React.lazy(() => import('./AdminPage'))
const PlayerApp = React.lazy(() => import('./app/PlayerApp'))
const SharedHand = React.lazy(() => import('./app/pages/SharedHand'))

// Simple path-based routing
const path = window.location.pathname
const handMatch = path.match(/^\/hand\/([a-zA-Z0-9]+)$/)
const isPlayerApp = path === '/app' || path.startsWith('/app/')
const blogPostMatch = path.match(/^\/blog\/([a-z0-9-]+)$/)

// Per-route <title> / meta description. The default in index.html covers "/".
const ROUTE_META = {
  '/about':          { title: 'About — Final Table',            description: 'Meet the team building Final Table, the live poker tracker for the table.' },
  '/privacy':        { title: 'Privacy Policy — Final Table',   description: 'How Final Table collects, uses, and protects your data.' },
  '/terms':          { title: 'Terms of Service — Final Table', description: 'The terms that govern your use of Final Table.' },
  '/delete-account': { title: 'Delete Account — Final Table',   description: 'Request deletion of your Final Table account and associated data.' },
  '/admin':          { title: 'Admin — Final Table',            description: 'Final Table admin dashboard.' },
  '/app':            { title: 'Dashboard — Final Table',        description: 'Your Final Table player dashboard.' },
}
const routeMeta = handMatch
  ? { title: 'Shared Hand — Final Table', description: 'View a poker hand shared from Final Table.' }
  : ROUTE_META[isPlayerApp ? '/app' : path]
if (routeMeta) {
  document.title = routeMeta.title
  const desc = document.querySelector('meta[name="description"]')
  if (desc) desc.setAttribute('content', routeMeta.description)
}
// Canonical for non-landing routes
if (routeMeta && !handMatch && !isPlayerApp) {
  const canonical = document.querySelector('link[rel="canonical"]')
  if (canonical) canonical.setAttribute('href', `https://www.finaltable.io${path}`)
}

function App() {
  if (handMatch) return <Suspense fallback={null}><SharedHand shareId={handMatch[1]} /></Suspense>
  if (blogPostMatch) return <ThemeProvider><I18nProvider><BlogPost slug={blogPostMatch[1]} /></I18nProvider></ThemeProvider>
  if (path === '/blog') return <ThemeProvider><I18nProvider><BlogIndex /></I18nProvider></ThemeProvider>
  if (path === '/about') return <ThemeProvider><I18nProvider><AboutPage /></I18nProvider></ThemeProvider>
  if (path === '/privacy') return <I18nProvider><PrivacyPage /></I18nProvider>
  if (path === '/terms') return <I18nProvider><TermsPage /></I18nProvider>
  if (path === '/delete-account') return <I18nProvider><DeleteAccountPage /></I18nProvider>
  if (path === '/admin') return <Suspense fallback={null}><AdminPage /></Suspense>
  if (isPlayerApp) return <Suspense fallback={null}><PlayerApp /></Suspense>
  return <ThemeProvider><I18nProvider><LandingPage /></I18nProvider></ThemeProvider>
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
