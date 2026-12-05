import { useEffect, useRef, type CSSProperties } from 'react'
import { FiArrowUp } from 'react-icons/fi'
import { profile } from '../data/info'
import { clamp, onScroll, reducedMotion, useFit } from '../lib/motion'
import { ProofToggle } from './Proof'

/* How the site is made. Every line is checked against the repository: the
   font request in index.html, package.json, and firebase.json. If one of
   those changes, change it here too. */
const colophon = [
  {
    term: 'Typeface',
    lines: ['Archivo, variable', 'Width 62–125, weight 300–900'],
  },
  { term: 'Build', lines: ['React, TypeScript, Vite'] },
  { term: 'Host', lines: ['Firebase Hosting'] },
]

/* The name, twice: a dark setting, and a bone one on top that is cut off
   flat at the ink level. The last stretch of scroll raises the level from
   the baseline, so the page ends on the name fully inked and scrolling back
   up drains it. */
function Wordmark() {
  const ref = useRef<HTMLDivElement>(null)
  // Sized so the K stem and the Y arm land on the page margins.
  useFit(ref)

  useEffect(() => {
    const mark = ref.current
    const footer = mark?.closest('footer')
    // Without scripts, and for anyone who asked for less motion, the name
    // simply stands inked (styles/footer.css).
    if (!mark || !footer || reducedMotion()) return
    if (!('IntersectionObserver' in window)) return

    let target = 0
    let shown = 0
    let height = 1
    let frame = 0
    let last = 0
    let unsubscribe: (() => void) | null = null

    const paint = (level: number) => {
      shown = level
      // On the way up the level sits on whole device pixels, so the top of
      // the ink is a clean edge. Empty and full are left exact.
      const rows = height * (window.devicePixelRatio || 1)
      const snapped =
        level <= 0 || level >= 1 ? level : Math.round(level * rows) / rows
      mark.style.setProperty('--ink', snapped.toFixed(4))
    }
    // The level follows the scroll a breath behind. A wheel notch or a jump
    // to the end still reads as ink rising, not as a switch.
    const settle = (now: number) => {
      frame = 0
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const next = shown + (target - shown) * (1 - Math.exp(-dt / 0.09))
      paint(Math.abs(target - next) < 0.003 ? target : next)
      if (shown !== target) frame = requestAnimationFrame(settle)
    }
    const read = (jump: boolean) => {
      height = Math.max(mark.offsetHeight, 1)
      // What is left to scroll. Under a pixel counts as the end, and past
      // the end (the rubber band on iOS) it goes negative: the name stays
      // full either way.
      const left =
        document.documentElement.scrollHeight -
        window.innerHeight -
        window.scrollY
      // The level rises over a little more than the name's own height, so
      // its dark top shows first and the ink then overtakes it.
      const run = Math.max(100, height * 1.25)
      target = left < 1 ? 1 : clamp(1 - left / run, 0, 1)
      if (jump) {
        cancelAnimationFrame(frame)
        frame = 0
        paint(target)
      } else if (!frame && shown !== target) {
        last = performance.now()
        frame = requestAnimationFrame(settle)
      }
    }

    paint(0)
    // Listen to the scroll only while the footer is on screen.
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !unsubscribe) {
        let first = true
        unsubscribe = onScroll(() => {
          read(first)
          first = false
        })
      } else if (!entry.isIntersecting && unsubscribe) {
        unsubscribe()
        unsubscribe = null
      }
    })
    io.observe(footer)
    return () => {
      io.disconnect()
      unsubscribe?.()
      cancelAnimationFrame(frame)
      mark.style.removeProperty('--ink')
    }
  }, [])

  const setting = (
    <span className="wordmark-line" data-fit-measure>
      <span className="wordmark-type" data-fit="62,62" data-fit-size>
        Khaleel Azaiz<span>y</span>
      </span>
    </span>
  )
  return (
    <div className="footer-wordmark" aria-hidden="true" ref={ref}>
      {setting}
      <span className="wordmark-ink">{setting}</span>
    </div>
  )
}

export function Footer() {
  return (
    <footer className="site-footer shell ruled" data-reveal>
      <div className="footer-bar label" data-reveal>
        <span>
          © {new Date().getFullYear()} {profile.name}
        </span>
        <div className="footer-actions">
          <ProofToggle />
          <a className="bracket" href="#home">
            Back to top
            <FiArrowUp aria-hidden="true" />
          </a>
        </div>
      </div>

      <h2 className="sr-only">Colophon</h2>
      <dl className="colophon grid-12 label" data-reveal>
        {colophon.map((entry, i) => (
          <div
            className="print"
            style={{ '--i': i } as CSSProperties}
            key={entry.term}
          >
            <dt className="muted">{entry.term}</dt>
            {entry.lines.map((line) => (
              <dd key={line}>{line}</dd>
            ))}
          </div>
        ))}
      </dl>

      <Wordmark />
    </footer>
  )
}
