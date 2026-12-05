import { useEffect, useState } from 'react'

/* The 404 sheet. Hosting rewrites every address to index.html, so a path
   that does not exist would quietly show the homepage; main.tsx renders this
   instead. It is the page's own furniture and nothing else: the black
   sheet, numerals set the way the footer sets the name, one band of tape,
   a ruled ground line and one bracketed way back.

   The server still answers 200 for these addresses, so the view asks
   search engines not to index it. */

/** The address that was asked for, as typed. A path is not markup: React
 *  escapes it, and a long one is cut short by the stylesheet. */
function asked() {
  const { pathname } = window.location
  try {
    return decodeURIComponent(pathname)
  } catch {
    // A malformed escape: show it as it came.
    return pathname
  }
}

// Enough repeats to cross the widest screen at the tape's angle.
const TAPE = Array.from({ length: 18 }, (_, i) => i)

export function NotFound() {
  // The arrival waits for the loader in index.html to hand over; until
  // then the sheet holds its first frame underneath it.
  const [arrived, setArrived] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    if (!root.classList.contains('is-loading')) {
      setArrived(true)
      return
    }
    const watch = new MutationObserver(() => {
      if (root.classList.contains('is-loading')) return
      watch.disconnect()
      setArrived(true)
    })
    watch.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => watch.disconnect()
  }, [])

  // This view only: keep it out of search results, and name the tab for
  // what it is so it is not mistaken for the homepage.
  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.appendChild(robots)
    const title = document.title
    document.title = 'Page not found, Khaleel Azaizy'
    return () => {
      robots.remove()
      document.title = title
    }
  }, [])

  return (
    <main className={`notfound shell${arrived ? ' in' : ''}`} data-reveal>
      <header className="nf-top">
        <a className="nf-brand" href="/" aria-label="Khaleel Azaizy, home">
          khaleel azaizy
        </a>
        <h1 className="nf-title label">
          <span className="marks" aria-hidden="true" />
          Page not found
        </h1>
      </header>

      {/* The numerals are a picture of the status; the heading says it. */}
      <div className="nf-stage" aria-hidden="true">
        <div className="nf-block">
          <div className="nf-figure wipe">
            <span className="nf-line">
              <span className="nf-type">
                40<span>4</span>
              </span>
            </span>
          </div>
          <div className="nf-tape">
            <div className="nf-tape-row">
              {TAPE.map((i) => (
                <span className="nf-tape-item" key={i}>
                  <span className="marks" />
                  Nothing shipped here
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <footer className="nf-foot ruled">
        <a className="bracket" href="/">
          Back to the index
        </a>
        <p className="nf-asked label muted print">
          <span className="sr-only">Nothing shipped here. </span>
          No page at <span className="nf-path">{asked()}</span>
        </p>
      </footer>
    </main>
  )
}
