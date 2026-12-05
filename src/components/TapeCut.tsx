import { useEffect, useRef } from 'react'
import { clamp, reducedMotion } from '../lib/motion'

/* Long in-page jumps are edited, not scrolled. A link that would travel more
   than two screens used to drag the visitor through every pinned step of the
   work vortex on the way. Instead one band of tape sweeps up the viewport
   carrying the name of the place it is going, the page jumps underneath it
   while it covers the screen, and the band carries on off the top.

   Short hops keep the browser's own smooth scroll. With reduced motion the
   long jump is instant and there is no band. */

/** What the tape calls each destination. Anything else is named after its
 *  first heading. */
const names: Record<string, string> = {
  home: 'Top',
  main: 'Top',
  projects: 'Work',
  'work-index': 'Selected work',
  about: 'About',
  skills: 'Toolkit',
  contact: 'Contact',
}

const FAR = 2 // screens; anything further than this is cut
const IN = 270 // ms for the band to cover the screen
const OUT = 320 // ms for it to clear
const LEAD = 140 // ms of a closing menu's tail the band may overlap
const TILT = 'rotate(-7deg)' // the first tape's angle

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Where the browser itself would land for this target: scroll-padding on
 *  the root and the target's own scroll-margin both count. The hero is
 *  pinned, so its rectangle says nothing about where it lives; home is
 *  simply the top of the page. */
function landing(target: HTMLElement) {
  if (target.id === 'home') return 0
  const root = document.documentElement
  const pad = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0
  const top = target.getBoundingClientRect().top + window.scrollY - pad - margin
  return clamp(top, 0, root.scrollHeight - window.innerHeight)
}

function nameOf(target: HTMLElement) {
  return (
    names[target.id] ??
    target.querySelector('h1, h2, h3')?.textContent?.trim() ??
    target.id.replace(/[-_]+/g, ' ')
  )
}

/** The element a fragment names, if the page has one. */
function named(hash: string) {
  let id = hash.slice(1)
  try {
    id = decodeURIComponent(id)
  } catch {
    // A malformed escape: look for the id as written.
  }
  return id ? document.getElementById(id) : null
}

/** A link inside a disclosure (the mobile menu) is covered by a panel that
 *  locks the page while it is open. Find the button that controls it. */
function disclosureOf(link: Element) {
  for (const toggle of document.querySelectorAll('[aria-expanded][aria-controls]')) {
    const panel = document.getElementById(
      toggle.getAttribute('aria-controls') ?? '',
    )
    if (panel?.contains(link)) return { toggle, panel }
  }
  return null
}

/** Resolves once the menu has let go of the page: marked closed, body scroll
 *  restored, and its panel all but slid shut. The band starts slowly, so it
 *  may overlap the last moments of that slide. */
function menuShut({ toggle, panel }: { toggle: Element; panel: HTMLElement }) {
  return new Promise<void>((resolve) => {
    const began = performance.now()
    const check = () => {
      const open =
        toggle.getAttribute('aria-expanded') === 'true' ||
        document.body.style.overflow === 'hidden'
      if (open && performance.now() - began < 1000) {
        requestAnimationFrame(check)
        return
      }
      const left = panel.getAnimations?.({ subtree: true }).map((motion) => {
        const end = Number(motion.effect?.getComputedTiming().endTime)
        const now = Number(motion.currentTime ?? 0)
        return Number.isFinite(end) ? end - now : 0
      })
      setTimeout(resolve, clamp(Math.max(0, ...(left ?? [])) - LEAD, 0, 700))
    }
    // A frame first, so the closing transitions exist to be measured.
    requestAnimationFrame(check)
  })
}

/** Anything the jump carried the visitor past has, as far as they are
 *  concerned, already arrived: it must not start its entrance when they
 *  scroll back up to it. */
function arriveAbove() {
  document
    .querySelectorAll<HTMLElement>('[data-reveal]:not(.in)')
    .forEach((el) => {
      if (el.getBoundingClientRect().bottom < 0) el.classList.add('in')
    })
}

const PATIENCE = 1500 // ms a target is given to become focusable

/** Move focus with the view, so the next Tab continues from the new place.
 *  A section is not a control: it takes focus for this moment only.
 *
 *  The pinned hero is taken out of painting, and so out of focus, while the
 *  page is over it, and is only handed back a frame or more after the scroll
 *  has reached it. A refused focus is therefore offered again each frame
 *  until it is taken, the visitor has moved focus themselves, or the wait
 *  has run out. Without this, Back to top left focus on its own link at the
 *  foot of the page. */
function focusOn(target: HTMLElement) {
  const lent = target.tabIndex < 0 && !target.hasAttribute('tabindex')
  const giveBack = () => {
    target.removeAttribute('tabindex')
    delete target.dataset.cutFocus
  }
  if (lent) {
    target.setAttribute('tabindex', '-1')
    target.dataset.cutFocus = ''
  }
  const held = document.activeElement
  const began = performance.now()
  const offer = () => {
    target.focus({ preventScroll: true })
    if (document.activeElement === target) {
      if (lent) target.addEventListener('blur', giveBack, { once: true })
      return
    }
    if (
      document.activeElement === held &&
      performance.now() - began < PATIENCE
    ) {
      requestAnimationFrame(offer)
      return
    }
    if (lent) giveBack()
  }
  offer()
}

/* A link straight to a section (/#about) reaches the browser before React
   has put that section on the page: it finds nothing to scroll to, and the
   visitor is left at the top holding an address that says otherwise. They
   are taken there in one cut, while the loader still covers the page. A
   reload or a step through history is the browser's to restore, and it
   does; so is a page it has already moved.

   The sheets above the target are still being set (their faces arrive, and
   lines re-fit), so the landing is corrected when the fonts are in and
   again when the page has loaded, for as long as the visitor has not moved
   the page themselves. */
let followed = false
function followLink() {
  if (followed) return
  followed = true
  const visit = performance.getEntriesByType?.('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined
  if (visit && visit.type !== 'navigate') return
  const target = named(location.hash)
  if (!target || target.id === 'home' || window.scrollY > 1) return
  let held = -1
  const land = () => {
    if (held >= 0 && Math.abs(window.scrollY - held) > 2) return
    held = landing(target)
    window.scrollTo({ top: held, behavior: 'instant' })
    arriveAbove()
  }
  land()
  focusOn(target)
  document.fonts?.ready.then(land)
  if (document.readyState !== 'complete')
    window.addEventListener('load', land, { once: true })
}

export function TapeCut() {
  const cutRef = useRef<HTMLDivElement>(null)
  const bandRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const cut = cutRef.current
    const band = bandRef.current
    const row = rowRef.current
    if (!cut || !band || !row) return
    let busy = false
    // When a link to a fragment was last followed. The browser reports
    // following one with the same popstate as a step through history.
    let hoppedAt = -1e9

    /** Print the destination along the tape: two squares and the name,
     *  repeated to fill the band. The band has to be laid out (is-on) for
     *  its width to be known. */
    const print = (name: string) => {
      const item = document.createElement('span')
      item.className = 'cut-item'
      const marks = document.createElement('span')
      marks.className = 'marks'
      item.append(marks, name)
      row.replaceChildren(item)
      const repeats = Math.ceil(band.offsetWidth / (item.offsetWidth || 120))
      for (let i = 0; i < repeats; i++) row.append(item.cloneNode(true))
    }

    const arrive = (target: HTMLElement) => {
      // The address first. The entry being left keeps the scroll position
      // it has at this moment, and that is where Back must return to;
      // pushed after the jump it would remember the landing, and Back
      // would go nowhere.
      const hash = `#${target.id}`
      if (location.hash !== hash) history.pushState(null, '', hash)
      window.scrollTo({ top: landing(target), behavior: 'instant' })
      arriveAbove()
      focusOn(target)
      // For any section that wants to replay its entrance after a cut.
      document.dispatchEvent(
        new CustomEvent('tapecut', { detail: { id: target.id } }),
      )
    }

    const sweep = async (link: HTMLAnchorElement, target: HTMLElement) => {
      busy = true
      let landed = false
      const land = () => {
        if (landed) return
        landed = true
        arrive(target)
      }
      try {
        const menu = disclosureOf(link)
        if (menu) await menuShut(menu)
        if (reducedMotion() || !band.animate) return
        cut.classList.add('is-on')
        print(nameOf(target))
        const easing =
          getComputedStyle(cut).getPropertyValue('--ease-cut').trim() ||
          'cubic-bezier(0.76, 0, 0.24, 1)'
        // Each pass is raced against a timer: a tab put in the background
        // mid-cut must not leave the page locked.
        const pass = (from: string, to: string, duration: number) =>
          Promise.race([
            band.animate(
              [
                { transform: `translateY(${from}) ${TILT}` },
                { transform: `translateY(${to}) ${TILT}` },
              ],
              { duration, easing, fill: 'forwards' },
            ).finished,
            wait(duration + 250),
          ])
        // Up from the ground line until the band covers the screen, the
        // jump while nothing shows, then on and out over the top. The exit
        // runs past the edge so its slow tail is spent off screen.
        await pass('100%', '0%', IN)
        land()
        await pass('0%', '-124%', OUT)
      } catch {
        // An interrupted animation rejects; the page still has to arrive.
      } finally {
        land()
        band.getAnimations?.().forEach((motion) => motion.cancel())
        cut.classList.remove('is-on')
        busy = false
      }
    }

    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
        'a[href^="#"]',
      )
      if (!link) return
      hoppedAt = performance.now()
      // Dialogs sit above the page and lock it; leave their links alone.
      if (link.closest('dialog')) return
      const target = named(link.hash)
      if (!target) return
      // One cut at a time; a second click must not start a scroll under it.
      if (busy) {
        event.preventDefault()
        return
      }
      const far =
        Math.abs(landing(target) - window.scrollY) > window.innerHeight * FAR
      if (far) {
        event.preventDefault()
        void sweep(link, target)
      } else if (target.id === 'home') {
        // A short hop is the browser's to scroll, except to the pinned hero,
        // which it would consider already in view. The address goes first
        // here too, for Back.
        event.preventDefault()
        if (location.hash !== '#home') history.pushState(null, '', '#home')
        window.scrollTo({
          top: 0,
          behavior: reducedMotion() ? 'instant' : 'smooth',
        })
        focusOn(target)
      }
    }

    // Back and Forward return to where a jump was made from. The browser
    // restores that position itself, just after this event, but under the
    // page's smooth scrolling it would travel there through every pinned
    // step the cut was made to skip. For the moment of the restore the page
    // moves in one cut, and what it passed over has arrived.
    // A link the browser follows itself (a short hop) fires popstate too,
    // and keeps its smooth scroll.
    let restoring = 0
    const onPop = () => {
      if (performance.now() - hoppedAt < 400) return
      const root = document.documentElement
      root.style.scrollBehavior = 'auto'
      cancelAnimationFrame(restoring)
      restoring = requestAnimationFrame(() => {
        restoring = requestAnimationFrame(() => {
          root.style.scrollBehavior = ''
          arriveAbove()
        })
      })
    }

    followLink()
    document.addEventListener('click', onClick)
    window.addEventListener('popstate', onPop)
    return () => {
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', onPop)
      cancelAnimationFrame(restoring)
      document.documentElement.style.scrollBehavior = ''
    }
  }, [])

  return (
    <div ref={cutRef} className="cut" aria-hidden="true">
      <div ref={bandRef} className="cut-band">
        <div ref={rowRef} className="cut-row" />
      </div>
    </div>
  )
}
