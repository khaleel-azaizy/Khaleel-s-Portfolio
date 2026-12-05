import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { FiX } from 'react-icons/fi'
import { reducedMotion } from '../lib/motion'

/* A sheet pulled out of the stack and laid over the page: crop marks at its
   corners, a bone title band, black ink below. Both dialogs on the site are
   this one component, so they open, read and leave the same way.

   Arriving, the sheet is laid down from its base upward and its contents
   then come in by the page's own grammar (styles/reveal.css; the wrapper
   below is a [data-reveal] root). Leaving takes a real 180ms: the dialog
   stays open, with the contents it last had, until the exit has played.

   The project dialog can instead be carried by a view transition (see
   lib/projectDialog.ts). Then `carried` is set, and the sheet appears and
   goes at once so the transition's two snapshots are simply "closed" and
   "open". */

/** Must cover `sheet-out` in styles/dialogs.css. */
const EXIT = 180

/* The page holds still while any sheet is out. Two can overlap for a moment
   (one leaving as the next arrives), so the lock is counted. A class on the
   root, not an inline style on the body, which belongs to the menu.

   Where the scrollbar takes up room, that room is kept (.keeps-gutter), so
   the page does not jump sideways under the sheet, or between the two
   snapshots of a morph. */
let sheetsOut = 0
const holdPage = () => {
  if (sheetsOut++ > 0) return
  const root = document.documentElement
  root.classList.toggle('keeps-gutter', window.innerWidth > root.clientWidth)
  root.classList.add('has-sheet')
}
const releasePage = () => {
  if (--sheetsOut > 0) return
  document.documentElement.classList.remove('has-sheet', 'keeps-gutter')
}

/** What had focus when each dialog opened, so a dialog opened from inside
 *  another can inherit it. */
const openers = new WeakMap<HTMLDialogElement, HTMLElement | null>()

/* Some browsers do not focus a button when it is clicked, so "what had
   focus" can be nothing at all. The control last pressed is the next best
   answer, while it is fresh. */
let pressed: { el: HTMLElement; at: number } | null = null
const notePress = (event: PointerEvent) => {
  const el = (event.target as Element | null)?.closest<HTMLElement>(
    'a[href], button, [tabindex]',
  )
  pressed = el ? { el, at: performance.now() } : null
}
const lastPressed = () =>
  pressed && performance.now() - pressed.at < 1000 ? pressed.el : null

type Props = {
  open: boolean
  onClose: () => void
  /** id given to the heading; it names the dialog. */
  titleId: string
  /** Set in the band, as display type. */
  title: ReactNode
  /** Left of the band's top row: a number, a section. */
  kicker?: ReactNode
  /** Right of it: a state. */
  status?: ReactNode
  children: ReactNode
  className?: string
  /** A view transition is carrying this open or close. */
  carried?: boolean
  /** Where focus returns if nothing on the page held it at opening. */
  returnTo?: HTMLElement | null
}

export function Modal({
  open,
  onClose,
  titleId,
  title,
  kicker,
  status,
  children,
  className = '',
  carried = false,
  returnTo = null,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const returnRef = useRef(returnTo)
  returnRef.current = returnTo

  // Derived from `open` during render, so the commit that closes the dialog
  // is the same commit that starts its exit: nothing unmounts in between.
  const [wasOpen, setWasOpen] = useState(open)
  const [leaving, setLeaving] = useState(false)
  const [flown, setFlown] = useState(open && carried)
  if (open !== wasOpen) {
    setWasOpen(open)
    setLeaving(!open && !carried && !reducedMotion())
    if (open) setFlown(carried)
  }
  const present = open || leaving

  // A parent that closes the dialog usually stops rendering its contents in
  // the same breath. The exit shows what was last there.
  const kept = useRef({ title, kicker, status, children })
  if (open) kept.current = { title, kicker, status, children }
  const shown = kept.current

  // Layout, not passive: when a view transition flushes this render, the
  // dialog has to be in the top layer before the browser looks again.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!present || !dialog) return
    const active = document.activeElement
    let opener =
      active instanceof HTMLElement && active !== document.body ? active : null
    // Opened from inside a sheet that is on its way out: when this one
    // closes, focus goes back to where that one came from.
    const host = opener?.closest<HTMLDialogElement>('dialog.is-leaving')
    if (host) opener = openers.get(host) ?? null
    opener ??= returnRef.current ?? lastPressed()
    openers.set(dialog, opener)
    if (!dialog.open) dialog.showModal()
    // Left to itself the browser may pick the sheet (a scrolling box is
    // focusable) rather than the control inside it.
    closeRef.current?.focus({ preventScroll: true })
    holdPage()
    return () => {
      dialog.close()
      releasePage()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [present])

  useEffect(() => {
    document.addEventListener('pointerdown', notePress, true)
    return () => document.removeEventListener('pointerdown', notePress, true)
  }, [])

  // The exit is a CSS animation on the sheet. The timer is the net under
  // its end event, which a tab in the background never fires.
  useEffect(() => {
    if (!leaving) return
    const sheet = sheetRef.current
    const done = () => setLeaving(false)
    const ended = (event: AnimationEvent) => {
      if (event.target === sheet && event.animationName === 'sheet-out') done()
    }
    sheet?.addEventListener('animationend', ended)
    const timer = window.setTimeout(done, EXIT + 120)
    return () => {
      sheet?.removeEventListener('animationend', ended)
      window.clearTimeout(timer)
    }
  }, [leaving])

  // useReveal marks the page below `.in` once it is seen. A dialog must
  // never be left blank if that report is late, so this is the net under it.
  useEffect(() => {
    if (!present) return
    const timer = window.setTimeout(
      () => pageRef.current?.classList.add('in'),
      1200,
    )
    return () => window.clearTimeout(timer)
  }, [present])

  // A press that starts on the sheet and ends outside it (selecting text)
  // is not a click outside.
  const pressedOutside = useRef(false)

  return (
    <dialog
      ref={dialogRef}
      className={`modal ${className}${flown ? ' is-flown' : ''}${leaving ? ' is-leaving' : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // Closed by the browser itself (a second Escape may not be refused):
      // let the owner's state follow.
      onClose={() => {
        if (open) onClose()
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // The dialog's own box is only the trim around the sheet and the
        // backdrop beyond it.
        if (pressedOutside.current && event.target === event.currentTarget)
          onClose()
        pressedOutside.current = false
      }}
    >
      {present && (
        <div ref={sheetRef} className="sheet">
          {/* First in the DOM so it leads the tab order, and outside the
              reveal root so focus landing on it does not skip the arrival.
              Zero height and sticky: the button rides the top right corner
              of the sheet however far it scrolls. */}
          <div className="sheet-bar">
            <button
              ref={closeRef}
              className="icon-button sheet-close"
              onClick={() => onClose()}
              aria-label="Close dialog"
            >
              <FiX aria-hidden="true" />
            </button>
          </div>
          <div ref={pageRef} className="sheet-page" data-reveal>
            <header className="sheet-band">
              <p className="sheet-band-row label">
                <span className="print">{shown.kicker}</span>
                <span className="print">{shown.status}</span>
              </p>
              <h2 id={titleId} className="display">
                <span className="line">
                  <span>{shown.title}</span>
                </span>
              </h2>
            </header>
            {shown.children}
          </div>
        </div>
      )}
    </dialog>
  )
}
