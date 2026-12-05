import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { projects, siteTools, skills, toolSections } from '../data/info'
import { openProject } from '../lib/projectDialog'

/* The toolkit, set as the index at the back of a book. Each tool is an
   entry; a leader of small squares runs out to the numbers of the projects
   that use it, and each number opens that project. Nothing is claimed on
   trust: a project's number appears only when its own tags name the tool,
   and a tool that no listed project names is set without numbers. */

/** The reference for this site itself, which is not one of the projects.
 *  Which tools carry it is the one hand-written list, kept with its evidence
 *  in data/info.ts (siteTools). */
const SITE = '00'

/* A project credits a tool when one of its tags is the tool's name, or one
   of the other spellings listed for it here. Matching is exact on purpose:
   "SQL" on a project is not evidence of MySQL, and an Express API implies
   Node.js without saying so. */
const alsoTagged: Record<string, string[]> = {
  'Express.js': ['Express'],
}

type Entry = { name: string; refs: string[] }

const refsFor = (name: string) => {
  const spellings = [name, ...(alsoTagged[name] ?? [])]
  const refs = projects
    .filter((project) => project.tags.some((tag) => spellings.includes(tag)))
    .map((project) => project.num)
  return siteTools.includes(name) ? [SITE, ...refs] : refs
}

/* Which tools there are, and the section each is set under, is data
   (data/info.ts). The one rule added here is typographic: entries with
   references lead their section, so its leaders stand together and the bare
   names close it. The sort is stable, so the order is otherwise as written. */
const sections = toolSections.map((title) => ({
  title,
  // "Also" steps back a weight.
  light: title === 'Also',
  entries: skills
    .filter((skill) => skill.section === title)
    .map(({ name }): Entry => ({ name, refs: refsFor(name) }))
    .sort((a, b) => Number(b.refs.length > 0) - Number(a.refs.length > 0)),
}))
// Two index columns of two sections each; the second runs short, as the
// last column of an index does.
const columns = [sections.slice(0, 2), sections.slice(2)]
const count = skills.length

const refsOf = new Map(
  sections.flatMap((section) =>
    section.entries.map((entry) => [entry.name, entry.refs] as const),
  ),
)
const titleOf = new Map([
  [SITE, 'This site'],
  ...projects.map((project) => [project.num, project.title] as const),
])

/** What is in hand: an entry, and one of its numbers when the pointer or
 *  the keyboard is on that number in particular. */
type Held = { name: string; ref: string | null }

/* Focus that arrived by keyboard. A click focuses a number too, but the
   pointer is already saying where the reader is. */
const byKeyboard = (el: Element) => {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/* The tab a line raises at its end to name the project a number opens. It
   is made a whole number of reference cells wide, so its left edge falls on
   the lattice the leaders and the numbers share and never slices a figure
   in the line it lies across. For the eye only: each number already carries
   its title as its name. */
function Tab({ title }: { title: string | null }) {
  const tab = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = tab.current
    if (!el) return
    el.style.minWidth = ''
    if (!title) return
    const cell = parseFloat(getComputedStyle(el).getPropertyValue('--ref-cell'))
    if (!(cell > 0)) return
    const width = el.getBoundingClientRect().width
    el.style.minWidth = `${Math.ceil(width / cell) * cell}px`
  }, [title])
  return (
    <span
      ref={tab}
      className={`tool-tab label${title ? ' is-up' : ''}`}
      aria-hidden="true"
    >
      {title}
    </span>
  )
}

export function Skills() {
  // The inversion of a line is plain CSS. This only follows what is in hand
  // so the index can show what is reached for together: point at an entry
  // and every entry sharing a number with it stays lit; point at one number
  // and only that project's tools do. The pointer outranks the keyboard
  // while it is on the index.
  const [pointed, setPointed] = useState<Held | null>(null)
  const [focused, setFocused] = useState<Held | null>(null)
  const held = pointed ?? focused

  // Focus is followed with the browser's own events, not React's. A dialog
  // hands focus back to the number that opened it while React is in the
  // middle of a commit, and React delivers no events of its own then.
  const index = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = index.current
    if (!root) return
    const take = (event: FocusEvent) => {
      const number = (event.target as Element).closest<HTMLElement>(
        'button.tool-ref',
      )
      const name = number?.closest<HTMLElement>('.tool-line')?.dataset.tool
      const ref = number?.dataset.ref
      setFocused(
        number && name && ref && byKeyboard(number) ? { name, ref } : null,
      )
    }
    const drop = () => setFocused(null)
    root.addEventListener('focusin', take)
    root.addEventListener('focusout', drop)
    return () => {
      root.removeEventListener('focusin', take)
      root.removeEventListener('focusout', drop)
    }
  }, [])
  const traced = held
    ? held.ref
      ? [held.ref]
      : (refsOf.get(held.name) ?? [])
    : []
  // An entry without numbers has nothing to trace: it inverts and the rest
  // of the index stays as it is.
  const tracing = traced.length > 0

  return (
    <section
      id="skills"
      className="toolkit-section grid-12 shell section ruled"
      aria-labelledby="toolkit-title"
      data-reveal
    >
      {/* The section's own arrival is its top rule, which is in view a
          padding's depth before anything else. The heading and its legend
          arrive together, once the heading itself is on screen. */}
      <header className="toolkit-head" data-reveal>
        <h2 id="toolkit-title" className="display">
          <span className="line">
            <span>
              Toolkit<sup>({count})</sup>
            </span>
          </span>
        </h2>
        <p className="toolkit-legend label muted">
          <span className="marks" aria-hidden="true" />
          <span className="print">
            Numbers are the projects that use each tool.{' '}
            <span>{SITE} is this site.</span>
          </span>
        </p>
      </header>

      <div
        ref={index}
        className={`toolkit-index${tracing ? ' is-tracing' : ''}`}
      >
        {columns.map((column) => (
          <div className="toolkit-column" key={column[0].title}>
            {column.map((section) => (
              <div
                className={`tool-group${section.light ? ' is-light' : ''}`}
                key={section.title}
                data-reveal
              >
                <h3 className="tool-group-head label muted ruled">
                  {section.title}
                </h3>
                <ul className="tool-list">
                  {section.entries.map(({ name, refs }, i) => {
                    const on = tracing && name === held?.name
                    const related =
                      tracing && refs.some((ref) => traced.includes(ref))
                    // The number in hand on this line: the pointer's, or
                    // else the keyboard's. The line's tab names the project
                    // it opens; 00 opens nothing, and the legend has
                    // already said what it is.
                    const inHand =
                      pointed?.name === name && pointed.ref
                        ? pointed.ref
                        : focused?.name === name
                          ? focused.ref
                          : null
                    const opens =
                      inHand && inHand !== SITE
                        ? (titleOf.get(inHand) ?? null)
                        : null
                    return (
                      <li
                        key={name}
                        className={`tool-line${on ? ' is-on' : ''}${related ? ' is-rel' : ''}`}
                        data-tool={name}
                        style={{ '--i': Math.min(i, 5) } as CSSProperties}
                        // A finger has no hover to leave again, so touch
                        // never starts a trace.
                        onPointerEnter={(event) => {
                          if (event.pointerType !== 'touch')
                            setPointed({ name, ref: null })
                        }}
                        onPointerLeave={() => setPointed(null)}
                      >
                        <span className="tool-name display">{name}</span>
                        {refs.length > 0 && (
                          <>
                            <span className="tool-leader" aria-hidden="true" />
                            <span
                              className="tool-refs"
                              role="group"
                              aria-label={`${name}, used in`}
                            >
                              {refs.map((ref) => {
                                const shared =
                                  tracing && traced.includes(ref)
                                    ? ' is-shared'
                                    : ''
                                // Entering a number narrows the trace to
                                // it; leaving it for the rest of the line
                                // widens the trace again.
                                const narrow = {
                                  onPointerEnter: (event: {
                                    pointerType: string
                                  }) => {
                                    if (event.pointerType !== 'touch')
                                      setPointed({ name, ref })
                                  },
                                  onPointerLeave: () =>
                                    setPointed((now) =>
                                      now && now.name === name
                                        ? { name, ref: null }
                                        : now,
                                    ),
                                }
                                // 00 is a reference like the others, but
                                // there is nothing to open: plain text.
                                return ref === SITE ? (
                                  <span
                                    className={`tool-ref is-site${shared}`}
                                    key={ref}
                                    {...narrow}
                                  >
                                    <span className="tool-num" aria-hidden="true">
                                      {ref}
                                    </span>
                                    <span className="sr-only">
                                      {titleOf.get(ref)}
                                    </span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className={`tool-ref${shared}`}
                                    key={ref}
                                    data-ref={ref}
                                    aria-label={`Project ${ref}, ${titleOf.get(ref)}`}
                                    aria-haspopup="dialog"
                                    onClick={(event) =>
                                      openProject(ref, event.currentTarget)
                                    }
                                    {...narrow}
                                  >
                                    <span className="tool-num">{ref}</span>
                                  </button>
                                )
                              })}
                            </span>
                            <Tab title={opens} />
                          </>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
