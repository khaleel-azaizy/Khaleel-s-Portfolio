import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { FiArrowUpRight } from 'react-icons/fi'
import { projects, type Project } from '../data/info'
import { projectDetails } from '../data/projectDetails'
import { previews } from '../data/previews'
import { developHalftone } from '../lib/halftone'
import { reducedMotion, useFit } from '../lib/motion'
import { openProject } from '../lib/projectDialog'
import { Vortex } from './Vortex'

/* How wide a plate is drawn: eight of twelve columns on a desk, the full
   measure on a phone. The browser picks the 1x or 2x capture from this. */
const PLATE_SIZES = '(min-width: 761px) 66vw, 100vw'

/* The work section opens as a spread: a statement set in two weights, then
   the two live products as plates, each a screenshot inside crop marks with
   its facts ruled beside it. A hinge line hands over to the full index,
   which is either the spiral (components/Vortex.tsx) or a printed ledger.

   Every fact on the spread and in the ledger is read from the data files;
   nothing is written here by hand except the statement and its lede. */

const featured = projects.filter((project) => project.tier === 'feature')
const liveCount = projects.filter((project) => project.live).length
const filters = ['All', 'Apps', 'AI & data', 'Systems'] as const
type Filter = (typeof filters)[number]
const views = ['Spiral', 'List'] as const
type View = (typeof views)[number]

// The spiral is the default, except where motion is unwelcome. The list is
// one click away wherever there is a choice to make.
const firstView = (): View =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'List'
    : 'Spiral'

/* Whether the spiral's stage can hold a card clear of its count. The stage
   is one small viewport tall (styles/vortex.css), and that is the height
   the document reports on a phone whatever its address bar is doing. On a
   desk the count stands beside the card and 560px will do. Up to 760px
   wide it stands under the card with the label and the ticks, and the
   three of them need 600px. Where the stage is shorter the index is the
   list, and the switch is not offered. */
const stageHoldsCard = () => {
  const tall = document.documentElement.clientHeight
  // A window that has not been laid out yet reports 0; that is not "short".
  return tall === 0 || tall >= (window.innerWidth > 760 ? 560 : 600)
}

/** Stagger step for the arrival grammar in styles/reveal.css. */
const step = (i: number) => ({ '--i': i }) as CSSProperties

/** The same words the cards and the dialog use. */
const standing = (project: Project) =>
  project.status ??
  (project.live ? 'Live' : project.links.length ? 'Code' : 'Private')

// The screenshots hang in `grayscale(1) contrast(1.08) brightness(0.9)`
// (styles/work.css). The halftone is given the same curve, so its last
// screen and the image that replaces it carry the same weight.
const plateTone = (luma: number) => ((luma - 0.5) * 1.08 + 0.5) * 0.9

/* Watches `el` against a horizontal band of the screen, `from` to `to` as
   fractions of its height measured from the top, and reports whether the
   element touches the band. Returns the function that stops the watch.

   The band is set in pixels, not percent. An observer takes its margins
   from the layout viewport, and a phone stretches that past the screen as
   soon as anything on the page overflows sideways: a percentage would then
   put the band low, or off the glass altogether. Measured from the
   document's own height it stays a band of what is seen, and on a
   well-behaved page the two are the same thing. */
function watchBand(
  el: Element,
  from: number,
  to: number,
  report: (inside: boolean) => void,
) {
  let io: IntersectionObserver | undefined
  let pending = 0
  const watch = () => {
    pending = 0
    io?.disconnect()
    const seen = document.documentElement.clientHeight
    const root = Math.max(window.innerHeight, seen)
    const above = Math.round(seen * from)
    const below = Math.round(root - seen * to)
    io = new IntersectionObserver(
      (entries) => report(entries[entries.length - 1].isIntersecting),
      { rootMargin: `${-above}px 0px ${-below}px 0px` },
    )
    io.observe(el)
  }
  // The band is a slice of the window, so a new window is a new band.
  const rewatch = () => {
    if (!pending) pending = requestAnimationFrame(watch)
  }
  watch()
  window.addEventListener('resize', rewatch)
  return () => {
    window.removeEventListener('resize', rewatch)
    cancelAnimationFrame(pending)
    io?.disconnect()
  }
}

/** One live product: a screenshot inside crop marks, with its facts set
 *  beside it as a spec column. Every fact comes from the project data. */
function Plate({ project, mirrored }: { project: Project; mirrored: boolean }) {
  const preview = previews[project.num]
  const frame = useRef<HTMLButtonElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const proof = useRef<HTMLCanvasElement>(null)
  // With motion unwelcome the proof canvas is never mounted: the image is
  // simply there.
  const [developed, setDeveloped] = useState(
    () => reducedMotion() || !('IntersectionObserver' in window),
  )

  // The plate waits black inside its crop marks, which are drawn as it comes
  // over the foot of the screen (styles/reveal.css). A little further in,
  // once its head is clear of the lowest fifth and there is enough of it to
  // watch, the screenshot develops out of a square-dot halftone, one time,
  // and the canvas goes. Coming down onto it from below works the same way
  // from the other edge.
  useEffect(() => {
    const el = frame.current
    const img = image.current
    const canvas = proof.current
    if (developed || !el || !img || !canvas) return
    let live = true
    let cancel = () => {}
    const stop = watchBand(el, 0.2, 0.78, (inside) => {
      if (!inside) return
      stop()
      const plate = developHalftone(img, canvas, { tone: plateTone })
      cancel = plate.cancel
      plate.done.then(() => {
        if (live) setDeveloped(true)
      })
    })
    return () => {
      live = false
      stop()
      cancel()
    }
  }, [developed])

  // A phone has no hover, so there the plate takes its colour while it sits
  // in the middle fifth of the screen and gives it back as it leaves. The
  // class is only read under (hover: none); see styles/work.css.
  useEffect(() => {
    const el = frame.current
    if (!el || !('IntersectionObserver' in window)) return
    return watchBand(el, 0.4, 0.6, (inside) =>
      el.classList.toggle('is-centred', inside),
    )
  }, [])

  // Both ways in open the same sheet, and both grow it from the frame.
  const open = () => openProject(project.num, frame.current)

  const classes = ['plate']
  if (mirrored) classes.push('is-mirrored')
  // Colour is held back until the proof has developed: grey first.
  if (developed) classes.push('is-developed')

  return (
    <article className={classes.join(' ')}>
      <div className="plate-frame" data-reveal>
        <button
          ref={frame}
          className="frame"
          onClick={open}
          aria-label={`Read about ${project.title}`}
        >
          <span className="plate-image">
            <img
              ref={image}
              className="plate-grey"
              src={preview.image}
              srcSet={preview.srcSet}
              sizes={PLATE_SIZES}
              alt=""
              width="1280"
              height="720"
              loading="lazy"
              decoding="async"
            />
            {/* The same picture in colour, laid over the grey one and let in
                from its base on hover, focus, or the middle of a phone. */}
            <img
              className="plate-colour"
              src={preview.image}
              srcSet={preview.srcSet}
              sizes={PLATE_SIZES}
              alt=""
              aria-hidden="true"
              width="1280"
              height="720"
              loading="lazy"
              decoding="async"
            />
            {!developed && (
              <canvas ref={proof} className="plate-proof" aria-hidden="true" />
            )}
          </span>
        </button>
      </div>

      {/* The numeral and the title are separate arrivals: on a wide sheet
          one hangs at the head of the column and the other sits a plate's
          height below it. */}
      <div className="plate-head">
        <p className="plate-num display tabular-nums" aria-hidden="true" data-reveal>
          <span className="line">
            <span>{project.num}</span>
          </span>
        </p>
        <h3 className="plate-title display" data-reveal>
          <button onClick={open}>
            <span className="line">
              <span>{project.title}</span>
            </span>
          </button>
        </h3>
      </div>

      <div className="plate-body" data-reveal>
        <p className="plate-summary print">{preview.summary}</p>
        <dl className="plate-spec">
          <div className="plate-row ruled" style={step(0)}>
            <dt className="label print">Type</dt>
            <dd className="print">{project.type}</dd>
          </div>
          <div className="plate-row ruled" style={step(1)}>
            <dt className="label print">Year</dt>
            <dd className="print tabular-nums">{project.year}</dd>
          </div>
          <div className="plate-row ruled" style={step(2)}>
            <dt className="label print">Built with</dt>
            <dd className="print">{project.tags.join(', ')}</dd>
          </div>
          <div className="plate-row ruled" style={step(3)}>
            <dt className="label print">Status</dt>
            {/* A label inside a value-sized line, so this row stands on
                the same baseline, and is the same depth, as the others. */}
            <dd className="print">
              <span className="label">
                {project.live && <span className="mark" aria-hidden="true" />}
                {standing(project)}
              </span>
            </dd>
          </div>
          <div className="plate-row is-link ruled" style={step(4)}>
            <dt className="label print">Address</dt>
            {/* Not printed in like its neighbours: the brackets close onto
                the address instead, and the focus ring keeps its room. */}
            <dd>
              <a
                className="bracket"
                href={project.links[0].url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {preview.domain}
                <FiArrowUpRight aria-hidden="true" />
                <span className="sr-only">(opens in new tab)</span>
              </a>
            </dd>
          </div>
        </dl>
        <hr className="rule" style={step(5)} />
      </div>
    </article>
  )
}

export function Projects() {
  const [filter, setFilter] = useState<Filter>('All')
  const [view, setView] = useState<View>(firstView)
  const visible = useMemo(
    () =>
      projects.filter(
        (project) =>
          filter === 'All' || projectDetails[project.num].category === filter,
      ),
    [filter],
  )
  const shown = useMemo(() => visible.map((project) => project.num), [visible])

  // The two lines of the statement are the same size and opposite weights,
  // and each is locked to an eight-column measure with Archivo's width
  // axis, so they come out the same length.
  const statement = useRef<HTMLHeadingElement>(null)
  useFit(statement)

  // The reader's choice is kept, and laid out only where the stage holds a
  // card: a phone turned on its side reads the list, and turned back has
  // its spiral again.
  const [holds, setHolds] = useState(stageHoldsCard)
  const layout: View = holds ? view : 'List'
  // Whether the index was holding the screen when the window last changed.
  const reading = useRef(false)
  useEffect(() => {
    const check = () => {
      const box = document.getElementById('work-index')?.getBoundingClientRect()
      reading.current = !!box && box.top <= 0 && box.bottom > 0
      setHolds(stageHoldsCard())
    }
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // The two layouts differ in height by several screens: keep the index in
  // place when the switch is pressed, or when the window changes the layout
  // under someone reading it. The head is set again inside the other layout,
  // so the button that was pressed is gone; its twin takes the focus, and
  // says which layout is on.
  const switched = useRef(false)
  const pressed = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const byHand = switched.current
    switched.current = false
    if (!byHand && !reading.current) return
    document
      .getElementById('work-index')
      ?.scrollIntoView({ behavior: 'instant', block: 'start' })
    if (byHand) pressed.current?.focus({ preventScroll: true })
  }, [layout])

  const head = (
    <div className="index-head">
      <h2 className="display">
        Selected work
        <sup>
          <span>({projects.length})</span>
        </sup>
      </h2>
      <div className="index-tools">
        <div className="index-filters" role="group" aria-label="Filter projects">
          {filters.map((item) => {
            const count =
              item === 'All'
                ? projects.length
                : projects.filter(
                    (p) => projectDetails[p.num].category === item,
                  ).length
            return (
              <button
                key={item}
                className="bracket"
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
              >
                {item} <span>{count}</span>
              </button>
            )
          })}
        </div>
        {holds && (
          <div className="index-filters" role="group" aria-label="Layout">
            {views.map((item) => (
              <button
                key={item}
                ref={layout === item ? pressed : undefined}
                className="bracket"
                aria-pressed={layout === item}
                onClick={() => {
                  switched.current = item !== layout
                  setView(item)
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
  const status = (
    <p className="sr-only" role="status">
      {visible.length} {filter === 'All' ? '' : filter} projects shown
    </p>
  )

  return (
    <section id="projects">
      <div className="work-intro grid-12 shell section">
        {/* The statement is set like the spread under it: the heavy line on
            the first eight columns, the light line on the last eight, and
            the small print in the four columns the step leaves, on the
            light line's baseline. Each row is two masked halves, so a
            phone can break it into four lines. */}
        <div className="work-head" data-reveal>
          <h2 ref={statement} className="work-statement display">
            <span className="statement-row is-heavy" data-fit="62,100" data-fit-measure>
              <span className="line" style={step(0)}>
                <span>Built to</span>
              </span>{' '}
              <span className="line" style={step(1)}>
                <span>be used,</span>
              </span>
            </span>{' '}
            <span className="statement-row is-light" data-fit="62,100" data-fit-measure>
              <span className="line" style={step(2)}>
                <span>not just</span>
              </span>{' '}
              <span className="line" style={step(3)}>
                <span>looked at.</span>
              </span>
            </span>
          </h2>
          <p className="work-lede">
            <span className="marks" aria-hidden="true" style={step(4)} />
            <span className="print" style={step(4)}>
              I work end to end: data model, API, interface, and deployment.
              Two of these products are live and used by real customers today.
            </span>
          </p>
        </div>

        {featured.map((project, index) => (
          <Plate key={project.num} project={project} mirrored={index % 2 === 1} />
        ))}

        {/* The hinge between the two live products and the full index. */}
        <div className="work-hinge ruled" data-reveal>
          <p className="label tabular-nums">
            <span className="marks" aria-hidden="true" />
            {liveCount} of {projects.length} live
          </p>
          <a className="bracket" href="#work-index">
            Every project
          </a>
        </div>
      </div>

      {layout === 'Spiral' && (
        <>
          {status}
          <Vortex
            projects={projects}
            shown={shown}
            head={head}
            onOpen={(project, from) => openProject(project.num, from)}
          />
        </>
      )}

      {layout === 'List' && (
        <div id="work-index" className="work-index shell section" data-reveal>
          {head}
          {status}
          {/* A printed ledger on the page's twelve columns: a number column,
              the title run out toward its type on a leader of small squares,
              the year in tabular figures, and a header that stands on a
              double rule (its own, and the first row's). The header is for
              the eye; each row names itself in full. */}
          <div className="index-columns label" aria-hidden="true">
            <span className="index-num">No.</span>
            <span className="index-name">Project</span>
            <span className="index-type">Type</span>
            <span className="index-stack">Built with</span>
            <span className="index-year">Year</span>
            <span className="index-status">Status</span>
          </div>
          <hr className="rule" />
          <ul className="index-list">
            {visible.map((project, index) => (
              <li
                key={project.num}
                className="ruled"
                style={step(Math.min(index, 5))}
              >
                <button
                  className={project.live ? 'index-row is-live' : 'index-row'}
                  onClick={(event) =>
                    openProject(project.num, event.currentTarget)
                  }
                  aria-label={`${project.title}, ${project.type}, ${project.year}${project.live ? ', live' : project.status ? `, ${project.status.toLowerCase()}` : ''}. Read more`}
                >
                  <span className="index-cells print">
                    <span className="index-num tabular-nums">{project.num}</span>
                    <span className="index-name">
                      <span className="index-title">{project.title}</span>
                      <span className="index-leader" />
                    </span>
                    <span className="index-type">{project.type}</span>
                    <span className="index-stack">
                      {project.tags.slice(0, 3).join(', ')}
                    </span>
                    <span className="index-year tabular-nums">
                      {project.year}
                    </span>
                    <span className="index-status label">
                      {project.live && (
                        <span className="mark" aria-hidden="true" />
                      )}
                      <span className="index-standing">{standing(project)}</span>
                      <FiArrowUpRight aria-hidden="true" />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <hr className="rule" style={step(5)} />
        </div>
      )}
    </section>
  )
}
