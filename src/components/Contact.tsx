import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { FiArrowUpRight } from 'react-icons/fi'
import { profile } from '../data/info'
import { useFit } from '../lib/motion'
import { Clock } from './Clock'

type CopyState = 'idle' | 'copied' | 'selected'

/* How long the band reads "copied to clipboard". The sweep in
   styles/contact.css (email-sweep) runs for the same time. */
const COPIED_MS = 2000
const SELECTED_MS = 8000

/* Below this width the address no longer reads as one line, so it breaks at
   the @ into two, each fitted to the measure like a poster. */
const NARROW = '(max-width: 560px)'

const at = profile.email.indexOf('@')
const emailLines = {
  wide: [profile.email],
  narrow: [profile.email.slice(0, at), profile.email.slice(at)],
}
const copiedLines = {
  wide: ['copied to clipboard'],
  narrow: ['copied to', 'clipboard'],
}

const step = (i: number) => ({ '--i': i }) as CSSProperties
/** A headline line's place in the entrance, and how far it hangs in the
 *  margin: the blank its first letter carries on its left, in ems of its own
 *  size at the display width, as the hero's lines are hung (Hero.tsx). The
 *  L, the S and the U then stand on the margin the status mark keeps, and
 *  the name at the foot of the page after them. */
const line = (i: number, left: number) =>
  ({ '--i': i, '--hang-l': left }) as CSSProperties

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches)
  useEffect(() => {
    const query = window.matchMedia(NARROW)
    const update = () => setNarrow(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return narrow
}

export function Contact({ onContactClick }: { onContactClick: () => void }) {
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const resetRef = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(resetRef.current), [])

  const narrow = useNarrow()
  const layout = narrow ? 'narrow' : 'wide'
  const bandRef = useRef<HTMLDivElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  // Every line in the band is set to the full twelve columns.
  useFit(bandRef, [narrow])

  /* The clipboard can be refused (an insecure origin, a denied permission).
     Then the page does the visitor's selecting for them: the address is
     selected for real, and the older copy command gets one try on that
     selection. Returns true when that try put it on the clipboard. */
  const selectAddress = () => {
    const link = linkRef.current
    const selection = window.getSelection()
    if (!link || !selection) return false
    const range = document.createRange()
    range.selectNodeContents(link)
    selection.removeAllRanges()
    selection.addRange(range)
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      // Not allowed either; the address stays selected.
    }
    if (copied) selection.removeAllRanges()
    return copied
  }

  const copyEmail = async () => {
    clearTimeout(resetRef.current)
    let next: CopyState = 'copied'
    try {
      await navigator.clipboard.writeText(profile.email)
    } catch {
      if (!selectAddress()) next = 'selected'
    }
    setCopyState(next)
    resetRef.current = setTimeout(
      () => setCopyState('idle'),
      next === 'copied' ? COPIED_MS : SELECTED_MS,
    )
  }

  return (
    <section
      id="contact"
      className="contact-section shell section ruled"
      data-reveal
    >
      <div className="contact-head grid-12">
        <div className="contact-title" data-reveal>
          {profile.available && (
            <p className="contact-status label">
              <span className="marks" aria-hidden="true" />
              Open to full-time roles and freelance projects
            </p>
          )}
          <h2 className="display">
            <span className="line" style={line(0, 0.068)}>
              <span>Let's build</span>
            </span>{' '}
            <span className="line" style={line(1, 0.037)}>
              <span>something</span>
            </span>{' '}
            <span className="line" style={line(2, 0.064)}>
              <span>useful</span>
            </span>
          </h2>
        </div>
        <div className="contact-body" data-reveal>
          <p className="print">
            A product to build, a role to fill, or a problem worth solving.
            Tell me about it and I'll reply by email.
          </p>
          <div className="contact-actions print" style={step(2)}>
            <button className="button button-solid" onClick={onContactClick}>
              Get in touch
            </button>
          </div>
        </div>
      </div>

      {/* The address is the one thing here that matters, so it gets the
          whole measure: a real mailto link between two hairlines. */}
      <div className="email" data-reveal data-state={copyState}>
        <div
          className="email-band ruled"
          data-layout={layout}
          ref={bandRef}
        >
          <a
            // A fresh element when the layout flips, so no fitted size from
            // the other one is left on it.
            key={layout}
            className="email-link"
            href={`mailto:${profile.email}`}
            aria-describedby="email-hint"
            data-fit-measure
            ref={linkRef}
          >
            {/* Two arrivals on one line: the outer span rises through the
                row's mask, the inner one opens to the measure. */}
            {emailLines[layout].map((text, i) => (
              <span className="line email-row" style={step(i)} key={text}>
                <span>
                  <span data-fit data-fit-size>
                    {text}
                  </span>
                </span>
              </span>
            ))}
          </a>
          {/* Hover and focus: bone rises from the base and whatever it
              passes is inverted, the address included. */}
          <span className="email-flood" aria-hidden="true" />
          {/* Copied: an inverted sheet crosses the band, reads for a beat,
              and leaves the way it was going. Spoken by the status line. */}
          <span
            key={`copied-${layout}`}
            className="email-copied"
            aria-hidden="true"
            data-fit-measure
          >
            {copiedLines[layout].map((text) => (
              <span className="email-row" key={text}>
                <span data-fit data-fit-size>
                  {text}
                </span>
              </span>
            ))}
          </span>
        </div>
        <div className="email-foot ruled label" style={step(2)}>
          <span
            id="email-hint"
            className="email-hint muted"
            hidden={copyState === 'selected'}
          >
            Opens your mail app
          </span>
          <span
            className={copyState === 'selected' ? 'email-status' : 'sr-only'}
            role="status"
          >
            {copyState === 'copied' && 'Copied to clipboard'}
            {copyState === 'selected' && (
              <>
                <span className="mark" aria-hidden="true" />
                Clipboard blocked. The address is selected for you to copy.
              </>
            )}
          </span>
          <button type="button" className="email-copy" onClick={copyEmail}>
            <span className="bracket">Copy</span>
            <span className="sr-only"> email address</span>
          </button>
        </div>
      </div>

      <div className="contact-links grid-12" data-reveal>
        <div>
          <h3 className="label muted">Elsewhere</h3>
          <ul>
            <li>
              <a
                className="bracket"
                href={profile.github}
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub <FiArrowUpRight aria-hidden="true" />
                <span className="sr-only">(opens in new tab)</span>
              </a>
            </li>
            <li>
              <a
                className="bracket"
                href={profile.linkedIn}
                target="_blank"
                rel="noopener noreferrer"
                style={step(1)}
              >
                LinkedIn <FiArrowUpRight aria-hidden="true" />
                <span className="sr-only">(opens in new tab)</span>
              </a>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="label muted">On this page</h3>
          <ul>
            <li>
              <a className="bracket" href="#projects" style={step(1)}>
                Work
              </a>
            </li>
            <li>
              <a className="bracket" href="#about" style={step(2)}>
                About
              </a>
            </li>
            <li>
              <a className="bracket" href="#skills" style={step(3)}>
                Toolkit
              </a>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="label muted">Local time</h3>
          <Clock />
        </div>
      </div>
    </section>
  )
}
