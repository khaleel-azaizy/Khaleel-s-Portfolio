import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import App from './App'
import { NotFound } from './components/NotFound'
// Order matters: later sheets may override earlier ones, and
// reduced-motion must stay last.
import './styles/base.css'
import './styles/reveal.css'
import './styles/header.css'
import './styles/hero.css'
import './styles/tapes.css'
import './styles/seam.css'
import './styles/work.css'
import './styles/work-index.css'
import './styles/vortex.css'
import './styles/about.css'
import './styles/toolkit.css'
import './styles/contact.css'
import './styles/footer.css'
import './styles/dialogs.css'
import './styles/figures.css'
import './styles/tape-cut.css'
import './styles/proof.css'
import './styles/notfound.css'
import './styles/print.css'
import './styles/reduced-motion.css'

/* The site is one page. Hosting rewrites every address to index.html
   (firebase.json), so a path that does not exist would quietly show the
   homepage; it gets the 404 sheet instead. */
const known = ['/', '/index.html'].includes(window.location.pathname)

/* Rendered now, not in a task of its own. A reload, or a step back to this
   page, puts the visitor where they were by scrolling once the page has
   loaded, and only if there is a page by then to scroll: with assets in
   the cache, load comes before a deferred first render would, the page is
   one empty screen at that moment, and every reload opened at the top. */
const root = createRoot(document.getElementById('root')!)
flushSync(() => {
  root.render(<StrictMode>{known ? <App /> : <NotFound />}</StrictMode>)
})

/* Paper has no scroll position. Before the browser lays the page out for a
   printer, whatever was still waiting to be scrolled to is marked as
   arrived, with the class useReveal would have given it, and handed back
   afterwards so it can still make its entrance on screen. The rest of the
   printed page is styles/print.css. */
const waiting: Element[] = []
window.addEventListener('beforeprint', () => {
  document.querySelectorAll('[data-reveal]:not(.in)').forEach((el) => {
    el.classList.add('in')
    waiting.push(el)
  })
})
window.addEventListener('afterprint', () => {
  waiting.splice(0).forEach((el) => el.classList.remove('in'))
})

// For whoever opens the console: one line, and it is true.
console.log(
  '%c KHALEEL AZAIZY %c The work helix is projected by hand, card by card. No 3D library, no animation library.',
  'background:#f5f4f0;color:#000;font:700 12px/2 Archivo,Arial,sans-serif;letter-spacing:.07em',
  'font:12px/2 Archivo,Arial,sans-serif',
)

// Analytics is not needed to render the page, so Firebase is split into its
// own chunk and fetched only in production, once the page has finished loading.
if (import.meta.env.PROD) {
  const loadAnalytics = () => {
    import('./firebase').catch(() => {
      // Blocked by an ad blocker or offline; the site works without it.
    })
  }
  if (document.readyState === 'complete') loadAnalytics()
  else window.addEventListener('load', loadAnalytics, { once: true })
}
