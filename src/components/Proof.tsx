import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { clamp } from '../lib/motion'

/* Proof mode: the page shows its working, the way a printer's proof shows
   registration. The [ Proof ] bracket in the footer puts two things over
   the viewport.

   The sheet, drawn in white with mix-blend-mode: difference so the same
   lines read dark on the paper sheet and light on the black ones:
   - the twelve columns every section is set on. The overlay is itself a
     .grid-12 inside a .shell, the same two classes the sections use, so the
     lines cannot drift from the layout they claim to show;
   - crop marks at the four corners.

   The slug, a strip of the page's own tape along the bottom edge, outside
   the sheet as a printer's slug is. Every figure on it is measured from the
   page as it stands: viewport size, the section under the reading line,
   scroll position, the time between animation frames, and the commit the
   bundle was built from. It is opaque because it has to be read over
   anything, the footer's name included.

   Neither takes a click or says anything to assistive technology. */

const KEY = 'proof'
const COLUMNS = Array.from({ length: 12 }, (_, i) => i)

/* On or off is one value shared by the switch and the overlay, kept for the
   length of the tab's session so a reload does not lose it. */
let on = (() => {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    // Storage is blocked (private mode, a sandboxed frame): start off.
    return false
  }
})()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function setProof(next: boolean) {
  on = next
  try {
    if (next) sessionStorage.setItem(KEY, '1')
    else sessionStorage.removeItem(KEY)
  } catch {
    // Not remembered, but it still works for this page view.
  }
  listeners.forEach((listener) => listener())
}
const useProof = () => useSyncExternalStore(subscribe, () => on)

/** Set a readout, touching the DOM only when the figure has changed. */
const write = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text
}

/** One entry on the slug: a muted key and its figure. Each starts on a
 *  column line, as the page's own type does. */
function Cell({
  name,
  label,
  children,
}: {
  name: string
  label?: string
  children: ReactNode
}) {
  return (
    <span className={`proof-cell proof-${name}`}>
      {label && <span className="proof-key">{label}</span>}
      {children}
    </span>
  )
}

/** The [ Proof ] switch. The footer places it. */
export function ProofToggle() {
  const pressed = useProof()
  return (
    <button
      type="button"
      className="bracket proof-toggle"
      aria-pressed={pressed}
      onClick={() => setProof(!pressed)}
    >
      Proof
      <span className="sr-only">: layout grid and page measurements</span>
    </button>
  )
}

/** The overlay. Mounted once, in App; renders nothing while proof is off. */
export function Proof() {
  const shown = useProof()
  const sizeRef = useRef<HTMLSpanElement>(null)
  const placeRef = useRef<HTMLSpanElement>(null)
  const scrollRef = useRef<HTMLSpanElement>(null)
  const frameRef = useRef<HTMLSpanElement>(null)

  // html.proof is there for any stylesheet that wants to answer the mode.
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('proof', shown)
    return () => document.documentElement.classList.remove('proof')
  }, [shown])

  // The readouts. This loop exists only while proof is on: measuring the
  // time between frames needs a frame every time, and nothing else on the
  // page should pay for that.
  useEffect(() => {
    if (!shown) return
    // The places the slug can name, in document order.
    const places = Array.from(
      document.querySelectorAll<HTMLElement>(
        'main > section[id], #root > footer',
      ),
    )
    let raf = 0
    let last = 0
    let frame = 0 // smoothed ms between frames
    let framed = false // whether the frame time has been shown yet
    let told = 0 // when the slow readouts were last refreshed
    let seenY = -1
    let seenW = 0
    let seenH = 0

    const measure = (w: number, h: number, y: number) => {
      write(sizeRef.current, `${w} × ${h}`)
      const run = document.documentElement.scrollHeight - h
      const through = run > 0 ? clamp(y / run, 0, 1) : 0
      write(scrollRef.current, `${Math.round(through * 100)}%`)
      // The section under a reading line two fifths of the way down. Later
      // sheets slide over earlier ones (the hero stays pinned beneath the
      // page), so the last one to have reached the line is the one on top.
      const line = h * 0.4
      let place = ''
      for (const el of places) {
        if (el.getBoundingClientRect().top <= line)
          place = el.id ? `#${el.id}` : el.localName
      }
      write(placeRef.current, place)
    }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      // A gap this long is a hidden tab coming back, not a frame.
      const gap = now - last
      if (last && gap < 250) frame = frame ? frame + (gap - frame) * 0.1 : gap
      last = now

      const w = window.innerWidth
      const h = window.innerHeight
      const y = window.scrollY
      // Four times a second is as fast as a figure can be read. The same
      // beat catches a page that changed height without scrolling.
      const beat = now - told > 250
      if (beat) told = now
      if (frame && (beat || !framed)) {
        framed = true
        write(frameRef.current, frame.toFixed(1))
      }
      if (beat || y !== seenY || w !== seenW || h !== seenH) {
        seenY = y
        seenW = w
        seenH = h
        measure(w, h, y)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [shown])

  if (!shown) return null

  // Injected by Vite (vite.config.ts); empty when git could not be asked.
  const commit = typeof __COMMIT__ === 'string' ? __COMMIT__ : ''

  return (
    <>
      <div className="proof-sheet" aria-hidden="true">
        <div className="proof-grid grid-12 shell">
          {COLUMNS.map((i) => (
            <i key={i} style={{ '--i': i } as CSSProperties} />
          ))}
        </div>
        <div className="proof-crop frame" />
      </div>
      <p className="proof-slug label tabular-nums" aria-hidden="true">
        <span className="proof-slug-row grid-12 shell">
          <Cell name="name">
            <span className="marks" />
            Proof
          </Cell>
          <Cell name="size" label="Viewport">
            <span ref={sizeRef} />
          </Cell>
          <Cell name="place" label="Section">
            <span className="proof-as-is" ref={placeRef} />
          </Cell>
          <Cell name="scroll" label="Scroll">
            <span ref={scrollRef} />
          </Cell>
          <Cell name="frame" label="Frame">
            <span ref={frameRef} /> <span className="proof-as-is">ms</span>
          </Cell>
          {commit && (
            <Cell name="commit" label="Commit">
              <span className="proof-as-is">{commit}</span>
            </Cell>
          )}
        </span>
      </p>
    </>
  )
}
