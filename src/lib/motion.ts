import { useEffect, type RefObject } from 'react'

/* The motion kernel. Everything that moves on the page is built from the few
   pieces in this file, so the whole site keeps one sense of timing:

   - onScroll      one rAF-throttled scroll bus with a smoothed velocity
   - useReveal     the single IntersectionObserver behind [data-reveal]
   - useFit        sets Archivo's width axis so a line spans its measure
   - createOdometer  digits that roll instead of swapping
   - seeded        a repeatable random source for generative drawing        */

export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Seeded, so anything generated looks the same on every visit. */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ── Scroll bus ─────────────────────────────────────────────────────────
   One passive listener for the page. Subscribers are called at most once a
   frame, and for a short tail after scrolling stops so a velocity-driven
   effect can coast back to rest. Nothing runs while the page is still. */
export type ScrollState = {
  /** window.scrollY */
  y: number
  /** Smoothed velocity in px per second; negative when scrolling up. */
  v: number
}

const scrollState: ScrollState = { y: 0, v: 0 }
const scrollSubs = new Set<(state: ScrollState) => void>()
let scrollFrame = 0
let scrollLastY = 0
let scrollLastT = 0
let scrollBound = false

function scrollTick(now: number) {
  const y = window.scrollY
  const dt = clamp((now - scrollLastT) / 1000, 0.001, 0.1)
  const raw = (y - scrollLastY) / dt
  scrollState.v += (raw - scrollState.v) * (1 - Math.exp(-dt / 0.18))
  scrollState.y = y
  const moved = y !== scrollLastY
  scrollLastY = y
  scrollLastT = now
  const resting = !moved && Math.abs(scrollState.v) < 4
  if (resting) scrollState.v = 0
  scrollSubs.forEach((fn) => fn(scrollState))
  scrollFrame = resting ? 0 : requestAnimationFrame(scrollTick)
}

function scrollWake() {
  if (scrollFrame) return
  scrollLastT = performance.now()
  scrollFrame = requestAnimationFrame(scrollTick)
}

/** Subscribe to scroll. `fn` is called once straight away, then once per
 *  frame while the page is moving. Returns the unsubscribe function. */
export function onScroll(fn: (state: ScrollState) => void) {
  if (!scrollBound) {
    scrollBound = true
    scrollLastY = scrollState.y = window.scrollY
    window.addEventListener('scroll', scrollWake, { passive: true })
    window.addEventListener('resize', scrollWake)
  }
  scrollSubs.add(fn)
  fn(scrollState)
  return () => {
    scrollSubs.delete(fn)
  }
}

/* ── Reveal ─────────────────────────────────────────────────────────────
   Marks every [data-reveal] root with .in the first time it comes into
   view. All choreography is CSS in styles/reveal.css; this only flips the
   class. Call once, from App. */
export function useReveal() {
  useEffect(() => {
    const pending = () =>
      document.querySelectorAll<HTMLElement>('[data-reveal]:not(.in)')
    if (!('IntersectionObserver' in window) || reducedMotion()) {
      pending().forEach((el) => el.classList.add('in'))
      return
    }
    const seen = new WeakSet<Element>()
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('in')
          io.unobserve(entry.target)
        }),
      { rootMargin: '0px 0px -12% 0px' },
    )
    let frame = 0
    const scan = () => {
      frame = 0
      pending().forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        // Already scrolled past (restored scroll, a jump): never make the
        // visitor wait for something above them.
        if (el.getBoundingClientRect().bottom < 0) el.classList.add('in')
        else io.observe(el)
      })
    }
    scan()
    // Views swap and dialogs mount; pick up their roots as they appear.
    const mo = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(scan)
    })
    mo.observe(document.body, { childList: true, subtree: true })
    // Keyboard users must never tab into something still hidden.
    const focus = (event: FocusEvent) => {
      const target = event.target as Element | null
      target?.closest?.('[data-reveal]')?.classList.add('in')
    }
    document.addEventListener('focusin', focus)
    return () => {
      cancelAnimationFrame(frame)
      io.disconnect()
      mo.disconnect()
      document.removeEventListener('focusin', focus)
    }
  }, [])
}

/* ── Fit ────────────────────────────────────────────────────────────────
   Display lines are set to a measure by changing Archivo's width axis, not
   their size, so stroke weight stays even from line to line.

   Markup:  <span data-fit>BUILDING</span>
            data-fit="70,110"   limits for the width axis (default 62,125)
            data-fit-size       also scale font-size when the axis alone
                                cannot reach the measure
            data-fit-measure    on an ancestor: the box whose content width
                                is the measure (default: the line's parent)

   The result is written to --fit; styles/reveal.css turns it into
   font-stretch and animates the lock-up on first view. */
function fitLine(el: HTMLElement) {
  const limits = (el.dataset.fit || '').split(',').map(Number)
  const lo = limits[0] || 62
  const hi = limits[1] || 125
  const box = el.closest<HTMLElement>('[data-fit-measure]') ?? el.parentElement
  if (!box) return
  const style = getComputedStyle(box)
  const target =
    box.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight)
  if (!(target > 0)) return

  const range = document.createRange()
  range.selectNodeContents(el)
  // Measure with transitions off, or layout reads a half-animated width.
  // The class (styles/reveal.css) stills the line's descendants as well: a
  // child that inherits a trial width through a transition of its own, even
  // the 0.01ms one reduced motion leaves everything, is measured stale.
  el.classList.add('fit-measuring')
  el.style.transition = 'none'
  el.style.fontSize = ''
  const widthAt = (stretch: number) => {
    el.style.fontStretch = `${stretch}%`
    return range.getBoundingClientRect().width
  }
  let fit = hi
  if (widthAt(hi) > target) {
    if (widthAt(lo) >= target) fit = lo
    else {
      let a = lo
      let b = hi
      for (let i = 0; i < 9; i++) {
        const mid = (a + b) / 2
        if (widthAt(mid) > target) b = mid
        else a = mid
      }
      fit = a
    }
  }
  if ('fitSize' in el.dataset) {
    const width = widthAt(fit)
    if (Math.abs(width - target) > 0.5) {
      const size = parseFloat(getComputedStyle(el).fontSize)
      el.style.fontSize = `${((size * target) / width).toFixed(2)}px`
    }
  }
  el.style.fontStretch = ''
  el.style.setProperty('--fit', fit.toFixed(2))
  // Commit the final value before transitions come back, so the line does
  // not animate from the last trial width.
  void el.offsetWidth
  el.style.transition = ''
  el.classList.remove('fit-measuring')
}

/** The properties that decide how wide a line sets or how wide its measure
 *  is. useFit fits again when a transition on one of them ends. */
const SETS_A_LINE =
  /^(font-size|font-weight|letter-spacing|word-spacing|width|(margin|padding)-(left|right))$/

/** Fit every [data-fit] line under `root` now. */
export function fitLines(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-fit]').forEach(fitLine)
  if (root.matches('[data-fit]')) fitLine(root)
}

/** Keep the [data-fit] lines under `ref` fitted through font loading and
 *  resizes. Pass `deps` when the fitted text itself changes. */
export function useFit(
  ref: RefObject<HTMLElement | null>,
  deps: unknown[] = [],
) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    let frame = 0
    let alive = true
    const run = () => {
      frame = 0
      if (alive) fitLines(root)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run)
    }
    schedule()
    // The fallback face has different widths; measure again once Archivo
    // is in.
    document.fonts?.ready.then(schedule)
    document.fonts?.load('420 1em Archivo').then(schedule, () => {})
    document.fonts?.addEventListener?.('loadingdone', schedule)
    const ro = new ResizeObserver(schedule)
    ro.observe(root)
    // A line can be re-set after the last of those has fired. Reduced motion
    // leaves every property a 0.01ms transition (styles/reduced-motion.css),
    // and an inherited value is handed down one frame late at each level:
    // when the sheet is re-set, a line's box has its new measure a frame or
    // two before its type has the new size. A fit taken in between sets the
    // old size to the new measure, comes out too wide, and nothing above
    // would ever correct it. So fit again whenever something that sets a
    // line lands. font-stretch is left out: that one is the lock-up itself.
    const landed = (event: TransitionEvent) => {
      if (SETS_A_LINE.test(event.propertyName)) schedule()
    }
    root.addEventListener('transitionend', landed)
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      ro.disconnect()
      root.removeEventListener('transitionend', landed)
      document.fonts?.removeEventListener?.('loadingdone', schedule)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/* ── Odometer ───────────────────────────────────────────────────────────
   Text whose characters roll: the old glyph leaves, the new one arrives
   from the other side. `dir` 1 rolls upward (advancing), -1 downward.
   Styles for .odo-slot live in styles/reveal.css. */
export function createOdometer(el: HTMLElement) {
  el.textContent = ''
  let shown = ''
  const still = reducedMotion()
  const glyphFor = (char: string) => {
    const glyph = document.createElement('span')
    glyph.className = 'odo-glyph'
    glyph.textContent = char
    return glyph
  }
  return (text: string, dir: 1 | -1 = 1, instant = false) => {
    if (text === shown) return
    // A different length is a different readout: set it, do not roll it.
    if (text.length !== shown.length) {
      el.textContent = ''
      for (const char of text) {
        const slot = document.createElement('span')
        slot.className = 'odo-slot'
        slot.appendChild(glyphFor(char))
        el.appendChild(slot)
      }
      shown = text
      return
    }
    const slots = Array.from(el.children) as HTMLElement[]
    for (let i = 0; i < text.length; i++) {
      if (shown[i] === text[i]) continue
      const slot = slots[i]
      // Mid-roll leftovers go at once; only the newest glyph is kept.
      const olds = Array.from(slot.children) as HTMLElement[]
      const previous = olds.pop()
      olds.forEach((old) => old.remove())
      const glyph = glyphFor(text[i])
      slot.appendChild(glyph)
      if (!previous) continue
      if (instant || still || !glyph.animate) {
        previous.remove()
        continue
      }
      const timing: KeyframeAnimationOptions = {
        duration: 420,
        easing: 'cubic-bezier(0.2, 0.7, 0.1, 1)',
      }
      // Out of flow at its own static position; the new glyph holds the width.
      previous.style.position = 'absolute'
      const done = () => previous.remove()
      previous
        .animate(
          [{ transform: 'none' }, { transform: `translateY(${-110 * dir}%)` }],
          { ...timing, fill: 'forwards' },
        )
        .finished.then(done, done)
      glyph.animate(
        [{ transform: `translateY(${110 * dir}%)` }, { transform: 'none' }],
        timing,
      )
    }
    shown = text
  }
}
