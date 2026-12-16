import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { sendVisit } from './lib/track'

// After a deploy, a tab opened earlier asks for code files that no longer exist. Reload once to
// get the new version; the timestamp stops a reload loop if the files are missing for another reason.
const RELOADED_AT = 'boostelo:reloaded-at'
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0)
  if (Date.now() - last < 60_000) return
  event.preventDefault()
  sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  location.reload()
})

// Every guide is a static page, so the app only sees guide addresses that don't exist: send them to
// the guides index rather than the home page.
if (location.pathname.startsWith('/guides/')) location.replace('/guides/')

sendVisit()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
