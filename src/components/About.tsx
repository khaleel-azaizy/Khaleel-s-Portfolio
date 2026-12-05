import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { FiArrowUpRight } from 'react-icons/fi'
import { education, profile } from '../data/info'
import { clamp, onScroll, useFit } from '../lib/motion'
import { MARKS, MarksField, type MarksFieldHandle } from './MarksField'
import { Odometer } from './Odometer'

/* About is set in two parts. A title page: the heading with a fact sheet
   standing under it, a standfirst and two short columns beside them. Then
   the four principles as a numbered manifesto, each a row between
   hairlines, read one at a time.

   Beside the manifesto stands one plate (MarksField). Its marks take a
   different registration for each principle and travel between them as
   the rows are scrolled past, so the plate says what the section says:
   the same material, arranged four ways. */

const principles = [
  {
    title: ['One owner,', 'every layer'],
    plate: 'Every layer',
    text: 'I take a feature from the data model to the screen, so nothing gets lost between the backend and the interface.',
  },
  {
    title: ['Built around', 'customers'],
    plate: 'Customers',
    text: 'Multilingual storefronts, admin dashboards, and installable apps, shaped by what people actually do.',
  },
  {
    title: ['Data where', 'it helps'],
    plate: 'Data',
    text: 'Machine learning and analysis from my degree, used when they make a product better rather than for show.',
  },
  {
    title: ['Shipped,', 'then improved'],
    plate: 'Shipped',
    text: 'Launch is the start. Live products keep getting fixes and features after they go out.',
  },
]

/* Every value on the fact sheet is read from data/info.ts. */
const degree = education[0]
const facts = [
  ['Degree', degree.degree],
  ['School', degree.school],
  ['Years', degree.period],
  ['Based in', profile.location],
]

/* The same conditions about.css lays the section out by. The plate travels
   only on a screen wide enough to stand it beside the rows and tall enough
   to hold it, and only where motion is welcome; everywhere else each row
   carries its own small plate, already in its registration. */
const TRAVELS =
  '(min-width: 1100px) and (min-height: 520px) and (prefers-reduced-motion: no-preference)'
const STILL = '(prefers-reduced-motion: reduce)'
const ONE_LINE = '(min-width: 761px)'

function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/* The line a row is read on: the middle of what the header leaves of the
   viewport, which is a little under the viewport's own middle. (about.css
   stands the plate about this line; it is 54vh there.) */
const EYE = 0.54

/** Where the reader is among the rows: 0 with the first row's middle on the
 *  reading line, 1 with the second's, and so on between. */
function readingPosition(rows: HTMLElement[]) {
  const eye = window.innerHeight * EYE
  let above = 0
  for (let k = 0; k < rows.length; k++) {
    const box = rows[k].getBoundingClientRect()
    const middle = box.top + box.height / 2
    if (eye <= middle) {
      return k === 0 ? 0 : k - 1 + (eye - above) / (middle - above)
    }
    above = middle
  }
  return rows.length - 1
}

/* The rows are a row apart, but they are read a tenth closer together,
   about the middle of the list: the plate's first journey sets off a
   little late and its last lands a little early. All three then fit in
   the scroll over which the plate can stand still beside the four rows,
   and it leaves with the last row instead of trailing after it down an
   empty sheet. (about.css has the sums.) */
const PACE = 0.9

const step = (i: number) => ({ '--i': i }) as CSSProperties
/** How far a heading line hangs in the margin, in ems of its own size: the
 *  blank its first letter carries on its left at the display width, as the
 *  hero's lines are hung (Hero.tsx). The H's stem and the W's first stroke
 *  then start on the line the fact sheet's hairlines start on. */
const hang = (left: number) => ({ '--hang-l': left }) as CSSProperties
const number = (i: number) => String(i + 1).padStart(2, '0')

export function About() {
  const travels = useMedia(TRAVELS)
  const still = useMedia(STILL)
  const oneLine = useMedia(ONE_LINE)
  const list = useRef<HTMLOListElement>(null)
  const plate = useRef<MarksFieldHandle>(null)
  // The row being read. Its title is set in bone, the others stand back.
  const [reading, setReading] = useState(0)

  // A title on one line is opened to its measure on the width axis.
  useFit(list, [oneLine])

  useEffect(() => {
    const block = list.current
    // Without motion nothing follows the scroll: every title is lit and
    // every plate is already in its registration.
    if (!block || still) return
    const rows = Array.from(block.children) as HTMLElement[]
    const last = rows.length - 1
    let row = -1
    const follow = () => {
      // One number moves the plate, lights the title and names the
      // caption, so the three always change hands together.
      const position = clamp(
        last / 2 + (readingPosition(rows) - last / 2) / PACE,
        0,
        last,
      )
      plate.current?.set(position)
      const nearest = Math.round(position)
      if (nearest !== row) setReading((row = nearest))
    }
    // Listen to the scroll only while the rows are on screen or about to
    // be: the same margin the plate wakes by, so a reader arriving from
    // below finds plate and caption already at the fourth registration.
    // After a jump the observer can hand over two entries at once, out
    // and in again; only the newest says where the rows are now.
    let unsubscribe: (() => void) | null = null
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[entries.length - 1].isIntersecting) {
          unsubscribe ??= onScroll(follow)
        } else {
          unsubscribe?.()
          unsubscribe = null
        }
      },
      { rootMargin: '25% 0px' },
    )
    io.observe(block)
    return () => {
      io.disconnect()
      unsubscribe?.()
    }
  }, [still, travels])

  return (
    <section id="about" className="about-section section">
      <div className="about-rule ruled" data-reveal aria-hidden="true" />

      <div className="about-title shell grid-12">
        <h2 className="about-heading display" data-reveal>
          <span className="line" style={hang(0.0685)}>
            <span>How I</span>
          </span>{' '}
          <span className="line" style={hang(0.015)}>
            <span style={step(1)}>work</span>
          </span>
        </h2>

        <div className="about-standfirst" data-reveal>
          <p className="print">
            I'm Khaleel, a software engineer who likes seeing the whole
            picture: the interface someone touches, the systems that keep it
            running, and the small details that make it feel right.
          </p>
        </div>

        <div className="about-body ruled" data-reveal>
          <p className="print">
            I build full-stack products with React, Node.js, and Firebase, and
            explore what data and AI can add to them.
          </p>
          <p className="print" style={step(1)}>
            My favourite part is connecting those pieces into something people
            use.
          </p>
        </div>

        <div className="about-facts" id="education" data-reveal>
          <dl>
            {facts.map(([term, value], i) => (
              <div className="about-fact ruled" style={step(i)} key={term}>
                <dt className="label muted">{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <hr className="rule" style={step(facts.length)} aria-hidden="true" />
        </div>

        <p className="about-link" data-reveal>
          <a
            className="bracket"
            href={profile.linkedIn}
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn
            <FiArrowUpRight aria-hidden="true" />
            <span className="sr-only">(opens in new tab)</span>
          </a>
        </p>
      </div>

      <div className="principles shell grid-12">
        {travels && (
          <div className="marks-rail" aria-hidden="true">
            <figure className="marks-pin" data-reveal>
              <div className="marks-plate frame">
                <div className="marks-plate-field wipe">
                  <MarksField ref={plate} />
                </div>
              </div>
              <figcaption className="marks-caption label">
                <span>
                  <span className="marks" />
                  <Odometer value={number(reading)} />
                  <span className="marks-caption-name">
                    {principles[reading].plate}
                  </span>
                </span>
                <span className="muted">{MARKS.toLocaleString('en')} marks</span>
              </figcaption>
            </figure>
          </div>
        )}

        {/* role: a list without markers is still a list of four. */}
        <ol className="principle-list" role="list" ref={list}>
          {principles.map((item, i) => (
            <li
              className="principle"
              // An attribute, not a class: useReveal adds its own class to
              // this element, and a className that changed would drop it.
              data-read={i === reading ? '' : undefined}
              key={item.plate}
              data-reveal
            >
              <hr className="rule" aria-hidden="true" />
              {!travels && (
                <div className="principle-plate marks-plate frame" aria-hidden="true">
                  <div className="marks-plate-field wipe">
                    <MarksField at={i} />
                  </div>
                </div>
              )}
              <span className="principle-num display" aria-hidden="true">
                <span className="line">
                  <span>{number(i)}</span>
                </span>
              </span>
              <h3 className="principle-title display">
                {oneLine ? (
                  <span className="line">
                    <span data-fit="66,112" style={step(1)}>
                      {item.title.join(' ')}
                    </span>
                  </span>
                ) : (
                  item.title.map((part, n) => (
                    <span className="line" key={part}>
                      <span style={step(n + 1)}>{part}</span>{' '}
                    </span>
                  ))
                )}
              </h3>
              <p className="principle-text print" style={step(2)}>
                {item.text}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
