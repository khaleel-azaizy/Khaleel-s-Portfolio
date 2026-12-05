import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { reducedMotion } from './motion'

/* Which project's dialog is open, and how it gets there. Anything on the
   page can open one (a vortex card, a plate, an index row, a toolkit
   cross-reference), so the state lives here rather than inside one section.

   Where it can, opening is a morph: the element that was activated becomes
   the sheet, and closing folds the sheet back into it. That is one shared
   element in a same-document View Transition. The source and the sheet take
   turns holding the name `project-sheet`; the source is tagged here at call
   time, the sheet by styles/dialogs.css for as long as <html> carries
   data-morph, and both are cleared when the flight lands.

   It is strictly progressive. Without the API, with reduced motion, or from
   a source that is tiny or off screen, the state simply changes and the
   dialog runs its own entrance and exit (components/Modal.tsx). */

type Snapshot = {
  /** The open project's `num`, or null. */
  num: string | null
  /** True when a view transition is carrying this change, so the dialog
   *  must appear or go at once and leave the motion to the transition. */
  carried: boolean
}

const SHEET = 'project-sheet'

let snapshot: Snapshot = { num: null, carried: false }
let source: HTMLElement | null = null
const subscribers = new Set<() => void>()

const subscribe = (fn: () => void) => {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}
const set = (num: string | null, carried: boolean) => {
  snapshot = { num, carried }
  subscribers.forEach((fn) => fn())
}

/* ── The flight ─────────────────────────────────────────────────────── */

/** Newest flight. An older one that finishes late must not clear names or
 *  the data-morph flag out from under it. */
let flight = 0
/** An open or a close is waiting for its snapshot; a double click or a
 *  second Escape adds nothing. */
let opening: string | null = null
let folding = false
/** The one element holding the transition name on the page side. */
let named: HTMLElement | null = null
/** The source, out of the stack for as long as its sheet is open. */
let lifted: HTMLElement | null = null

const name = (el: HTMLElement | null) => {
  if (named && named !== el) named.style.removeProperty('view-transition-name')
  named = el
  el?.style.setProperty('view-transition-name', SHEET)
}
const lift = (el: HTMLElement) => {
  el.style.visibility = 'hidden'
  lifted = el
}
const settle = () => {
  lifted?.style.removeProperty('visibility')
  lifted = null
}

/** Can this element become the sheet? It has to read as a rectangle the
 *  eye can follow: big enough (a toolkit cross-reference number is not) and
 *  mostly on screen. */
function carries(el: HTMLElement) {
  if (!el.isConnected || !('startViewTransition' in document)) return false
  if (reducedMotion() || document.visibilityState !== 'visible') return false
  const box = el.getBoundingClientRect()
  if (box.width < 120 || box.height < 40) return false
  const seenW = Math.min(box.right, window.innerWidth) - Math.max(box.left, 0)
  const seenH = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0)
  return (
    seenW > 0 && seenH > 0 && seenW * seenH > box.width * box.height * 0.5
  )
}

/** Run `update` inside a view transition. `update` is told whether it is
 *  still the newest flight when its turn comes: a skipped transition still
 *  runs its callback, but it no longer owns the names. */
function fly(direction: 'open' | 'close', update: (current: boolean) => void) {
  const id = ++flight
  const root = document.documentElement
  root.dataset.morph = direction
  const land = () => {
    if (id !== flight) return
    delete root.dataset.morph
    name(null)
  }
  let transition: ViewTransition
  try {
    // flushSync, so React has opened or closed the dialog before the
    // browser takes its "after" snapshot.
    transition = document.startViewTransition(() => {
      flushSync(() => update(id === flight))
    })
  } catch {
    // Refused outright: the state still has to change.
    update(true)
    land()
    return
  }
  // Skipped (a newer flight, a tab in the background) is not an error.
  transition.ready.catch(() => {})
  transition.updateCallbackDone.catch(() => {})
  transition.finished.then(land, land)
}

/* ── Public API ─────────────────────────────────────────────────────── */

/** Open the dialog for project `num` ("01" to "09"). Pass the element that
 *  was activated as `from`, so the dialog can grow out of it. */
export function openProject(num: string, from?: Element | null) {
  if (num === opening || num === snapshot.num) return
  const el = from instanceof HTMLElement ? from : null
  settle()
  source = el
  if (!el || !carries(el)) {
    set(num, false)
    return
  }
  opening = num
  name(el)
  fly('open', (current) => {
    opening = null
    // The name passes to the sheet, and the source leaves the stack: one
    // proof, never two.
    if (current) name(null)
    settle()
    lift(el)
    set(num, true)
  })
}

/** Close the dialog. It folds back into the element it came from when that
 *  is still there to receive it; `{ morph: false }` asks for the plain exit
 *  (for example when another dialog is about to take its place). */
export function closeProject(options?: { morph?: boolean }) {
  if (snapshot.num === null || folding) return
  const el = projectSource()
  if (!el || options?.morph === false || !carries(el)) {
    settle()
    set(null, false)
    return
  }
  folding = true
  fly('close', (current) => {
    folding = false
    // Back in the stack before React hands it the focus.
    settle()
    set(null, true)
    if (current) name(el)
  })
}

/** The element the open dialog came from, if it is still on the page. */
export const projectSource = () => (source?.isConnected ? source : null)

/** The open project's `num`, or null. */
export function useSelectedProject() {
  return useSyncExternalStore(subscribe, () => snapshot.num)
}

/** The same, with how the change is travelling. For the dialog itself. */
export function useProjectDialog() {
  return useSyncExternalStore(subscribe, () => snapshot)
}

/* ── Asked about ────────────────────────────────────────────────────── */

/* "Ask about this project" hands the visitor to the contact sheet, and the
   contact sheet should know which project sent them. The sheet's button
   sets it; the contact sheet reads it and clears it as it closes, so the
   header's Get in touch always opens a plain one. */

let asked: string | null = null

/** Remember the project (`num`) a question is about, or forget it. */
export function askAbout(num: string | null) {
  if (asked === num) return
  asked = num
  subscribers.forEach((fn) => fn())
}

/** The `num` of the project the visitor asked about, or null. */
export function useAskedProject() {
  return useSyncExternalStore(subscribe, () => asked)
}
