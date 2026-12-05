import { useEffect, useRef, useState } from 'react'
import { FiArrowUpRight } from 'react-icons/fi'
import { profile } from '../data/info'
import { onScroll } from '../lib/motion'
import { readSeam } from './Tapes'

const links = [
  { id: 'projects', label: 'Work' },
  { id: 'about', label: 'About' },
  { id: 'skills', label: 'Toolkit' },
  { id: 'contact', label: 'Contact' },
]

/* The header has two ways of taking its ink from the sheet beneath it.

   Cut: with a pointer that hovers, the bar is transparent bone ink in a
   difference blend, so every pixel is black on paper and bone on black.
   The black sheet's slanted edge and each tape cut straight through the
   brand, the links and the button as they pass under.

   Flip: on touch screens, where a fixed blended layer is not to be trusted,
   and with reduced motion, where the hero is not pinned and its type would
   slide under a transparent bar, the header is an opaque bar that changes
   sheet in one step. */
const CUT =
  '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

/** A hero a few pixels taller than the window slides that far before its
 *  pin catches. The air under the bar absorbs this much without any of the
 *  hero's type reaching it. */
const SLACK = 8

const canCut = () =>
  typeof window !== 'undefined' &&
  typeof CSS !== 'undefined' &&
  CSS.supports('mix-blend-mode', 'difference') &&
  window.matchMedia(CUT).matches

export function Navigation({ onContactClick }: { onContactClick: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState('')
  const [cut, setCut] = useState(canCut)
  // Paper is still showing somewhere under the bar: the black sheet's edge
  // has not climbed all the way past it.
  const [paper, setPaper] = useState(true)
  // Something is scrolling under the bar, so it needs to be opaque. Not
  // true while the hero sits pinned and only the seam is passing.
  const [loose, setLoose] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const closeMenu = () => setMenuOpen(false)

  useEffect(() => {
    const media = window.matchMedia(CUT)
    const update = () => setCut(canCut())
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  // Where the black has got to, read off the seam every frame the page
  // moves. Both answers are booleans, so React only hears about the two or
  // three frames in a scroll where one of them changes.
  useEffect(() => {
    const header = headerRef.current
    if (!header) return
    let bar = header.offsetHeight
    // The bus hands over the scroll position it has already read. Asking the
    // window again here, after the seam has written this frame's styles,
    // would make the browser resolve them on the spot.
    const update = (y = window.scrollY) => {
      const seam = readSeam(y)
      // No seam on the page: the header is simply the black bar.
      setPaper(seam ? seam.edge > bar : false)
      setLoose(seam ? seam.slip > SLACK || seam.end <= bar : true)
    }
    const stop = onScroll(({ y }) => update(y))
    // The hero changes height when the fonts arrive or the window turns.
    const relayout = new ResizeObserver(() => {
      bar = header.offsetHeight
      update()
    })
    relayout.observe(header)
    const hero = document.getElementById('home')
    if (hero) relayout.observe(hero)
    return () => {
      stop()
      relayout.disconnect()
    }
  }, [])

  // The current link is the last section whose top has crossed into the
  // upper part of the window. The hero is pinned behind the whole page, so
  // it is always "in view" and is left out: while only the hero shows,
  // nothing is current.
  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>('main > section[id]'),
    ).filter((section) => section.id !== 'home')
    const inView = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) inView.add(entry.target.id)
          else inView.delete(entry.target.id)
        })
        const current = sections.filter((section) => inView.has(section.id))
        setActive(current[current.length - 1]?.id ?? '')
      },
      { rootMargin: '-15% 0px -55% 0px', threshold: 0 },
    )
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        document.getElementById('menu-toggle')?.focus()
      }
    }
    const media = window.matchMedia('(min-width: 761px)')
    const close = () => setMenuOpen(false)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // The page behind the panel is out of reach until it closes: neither a
    // Tab key nor a screen reader may wander into what cannot be seen. The
    // bar stays live, since it holds the button that closes the panel.
    const behind = Array.from(
      document.querySelectorAll<HTMLElement>('.skip-link, main, footer'),
    ).filter((el) => !el.inert)
    behind.forEach((el) => (el.inert = true))
    // The panel is visible from the first frame of its slide, so focus can
    // move in straight away for keyboard users.
    panelRef.current?.querySelector('a')?.focus({ preventScroll: true })
    media.addEventListener('change', close)
    window.addEventListener('keydown', dismiss)
    return () => {
      document.body.style.overflow = previousOverflow
      behind.forEach((el) => (el.inert = false))
      media.removeEventListener('change', close)
      window.removeEventListener('keydown', dismiss)
      // The panel is about to hide; don't leave focus stranded inside it.
      if (panelRef.current?.contains(document.activeElement)) {
        document.getElementById('menu-toggle')?.focus({ preventScroll: true })
      }
    }
  }, [menuOpen])

  // The open menu is a black panel, so the bar over it is black whatever
  // the page is doing underneath.
  const light = paper && !menuOpen
  // Black is a no-op inside a difference blend, so the cut header cannot
  // carry its own background. When it needs one, a plate goes behind it:
  // black once the page is scrolling under the bar, paper for the short
  // while a hero taller than the window slides before its pin catches.
  const plate = menuOpen ? 'black' : !loose ? '' : paper ? 'paper' : 'black'

  return (
    <>
      <header
        ref={headerRef}
        className={`site-header${cut ? ' is-cut' : light ? ' is-light' : ''}`}
      >
        <a
          href="#home"
          className="brand"
          aria-label="Khaleel Azaizy, home"
          onClick={closeMenu}
        >
          khaleel azaizy
        </a>
        <nav className="desktop-nav" aria-label="Main navigation">
          {links.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              aria-current={active === link.id ? 'location' : undefined}
            >
              <span>{link.label}</span>
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <button className="button nav-contact" onClick={onContactClick}>
            Get in touch
          </button>
          <button
            id="menu-toggle"
            className="icon-button menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {/* Two rules that turn into an X; the move is the feedback. */}
            <span className="burger" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
        </div>
      </header>
      {cut && (
        <div
          className={`header-plate${plate ? ` is-${plate}` : ''}`}
          aria-hidden="true"
        />
      )}

      {/* Always mounted so it can animate out as well as in. While closed it
          is visibility: hidden, which also takes it out of the tab order and
          the accessibility tree. */}
      <div
        id="mobile-menu"
        className={`mobile-menu${menuOpen ? ' is-open' : ''}`}
      >
        <div className="menu-backdrop" onClick={closeMenu} />
        <nav
          ref={panelRef}
          className="menu-panel"
          aria-label="Mobile navigation"
        >
          {profile.available && (
            <p className="menu-note label">
              <span className="marks" aria-hidden="true" />
              Open to full-time roles and freelance projects
            </p>
          )}
          <ul className="menu-links display">
            {links.map((link) => (
              <li key={link.id}>
                <a
                  href={`#${link.id}`}
                  aria-current={active === link.id ? 'location' : undefined}
                  onClick={closeMenu}
                >
                  <span className="menu-line">
                    {link.label}
                    <FiArrowUpRight aria-hidden="true" />
                  </span>
                </a>
              </li>
            ))}
            <li>
              <button
                onClick={() => {
                  closeMenu()
                  // The contact sheet hands focus back, when it closes, to
                  // whatever held it when it opened. This button will be
                  // hidden by then; the one in the bar will not.
                  document
                    .getElementById('menu-toggle')
                    ?.focus({ preventScroll: true })
                  onContactClick()
                }}
              >
                <span className="menu-line">
                  Get in touch
                  <FiArrowUpRight aria-hidden="true" />
                </span>
              </button>
            </li>
          </ul>
          <div className="menu-footer">
            <a
              className="bracket"
              href={profile.github}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
              <span className="sr-only">(opens in new tab)</span>
            </a>
            <a
              className="bracket"
              href={profile.linkedIn}
              target="_blank"
              rel="noopener noreferrer"
            >
              LinkedIn
              <span className="sr-only">(opens in new tab)</span>
            </a>
            <a className="bracket" href={`mailto:${profile.email}`}>
              Email
            </a>
          </div>
        </nav>
      </div>
    </>
  )
}
