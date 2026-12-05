import { useRef, type CSSProperties } from 'react'
import { education, profile } from '../data/info'
import { useFit } from '../lib/motion'

/* The cover. One paper sheet carrying four things that interlock and never
   touch: the headline locked up on five columns, the ink sketch standing on
   the ground rule, a narrow colophon above the laptop, and the coverline at
   the foot of the headline's own measure. Everything arrives from that rule
   upward, once, as the loader in index.html hands the sheet over. */

/** Stagger step for the entrance; hero.css turns it into a delay. */
const step = (i: number) => ({ '--i': i }) as CSSProperties

/** How far a line hangs outside its measure, in ems of its own size: the
 *  blank the first letter carries on its left and the last on its right, at
 *  the width the line is set to. With the line hung out by that much it is
 *  the ink that meets the measure on both sides, not the letters' boxes, so
 *  the B, the P and the bar of the T start on one vertical. */
const hang = (left: number, right: number) =>
  ({ '--hang-l': left, '--hang-r': right }) as CSSProperties

const HEADLINE = [
  { text: 'Building', hang: hang(0.075, 0.054) },
  { text: 'products', hang: hang(0.064, 0.017) },
  { text: 'that ship', hang: hang(0.016, 0.009) },
]

export function Hero({ onContactClick }: { onContactClick: () => void }) {
  // The three headline lines and the coverline are set to one measure with
  // Archivo's width axis (lib/motion.ts). The limits keep every line inside
  // the condensed end of the face: a line that cannot reach stays ragged
  // rather than going wide.
  const sheet = useRef<HTMLDivElement>(null)
  useFit(sheet)

  const degree = education[0]

  return (
    <section id="home" className="hero">
      {/* The seam (styles/seam.css) pins .hero and scales this one wrapper,
          so everything printed on the sheet lives inside it. */}
      <div className="hero-inner grid-12 shell" ref={sheet}>
        {/* Ink sketch from public/hero-figure.svg. The file has no fills of
            its own, so it is used as a mask and inked from CSS. The box
            keeps the drawing's 632:545 proportion at every size. */}
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-figure" />
        </div>

        <h1 className="hero-headline display">
          <span className="sr-only">
            Khaleel Azaizy, full-stack software engineer.{' '}
          </span>
          {HEADLINE.map((line, i) => (
            <span
              className="hero-line"
              aria-hidden="true"
              style={line.hang}
              key={line.text}
            >
              <span data-fit="68,96" style={step(i)}>
                {line.text}
              </span>
            </span>
          ))}
          <span className="sr-only">Building products that ship.</span>
        </h1>

        <div className="hero-colophon">
          {profile.available && (
            <p className="hero-note label">
              <span className="marks" aria-hidden="true" />
              <span className="hero-note-text">
                Open to <span className="hero-nowrap">full-time</span> roles
                and freelance projects
              </span>
            </p>
          )}
          <p className="hero-intro">
            <span className="hero-intro-text">
              Full-stack software engineer in {profile.location}. I build web
              products with React, Node.js and Firebase, and reach for Python
              when a problem needs data or machine learning.
            </span>
          </p>
        </div>

        <p className="hero-sub display">
          <span className="hero-line" style={hang(0.064, 0.016)}>
            <span data-fit="62,72" style={step(3)}>
              From the interface to the database
            </span>
          </span>
        </p>

        <div className="hero-footer">
          <div className="hero-actions">
            <a className="button button-solid" href="#projects" style={step(0)}>
              See my work
            </a>
            <button
              className="button"
              type="button"
              onClick={onContactClick}
              style={step(1)}
            >
              Get in touch
            </button>
          </div>
          <p className="hero-meta label" style={step(2)}>
            {degree.degree}, {degree.period.slice(-4)}
          </p>
        </div>
      </div>
    </section>
  )
}
