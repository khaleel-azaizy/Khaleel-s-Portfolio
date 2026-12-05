import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiCornerDownLeft,
} from 'react-icons/fi'
import type { Project } from '../data/info'
import {
  clamp,
  createOdometer,
  onScroll,
  reducedMotion,
  seeded,
  smoothstep,
} from '../lib/motion'
import { Odometer } from './Odometer'

/* The work index as a funnel. Every project is a card on one helix: scrolling
   turns the helix, so each card is drawn up from the narrow base, passes the
   front where it can be read, and is thrown out over the top. The debris in
   the storm is the stack those projects are built from.

   Nothing here is real 3D. Each frame the cards and the canvas are projected
   by hand from the same model, so the storm on the canvas and the cards in
   the DOM share one space.

   The helix can also be turned by hand: arrow keys, a sideways flick, the
   strip of squares. Every one of them only scrolls the page to a card's
   place. The scroll position stays the single source of truth, and the
   engine never learns who moved it.

   What it never does is answer a resting pointer. A card moves when the
   page scrolls and at no other time; hovering changes nothing on the stage. */

const TURN = Math.PI / 3 // six cards to a revolution
const PITCH = 0.2 // camera tipped down, so a turn reads as an ellipse
const SIN = Math.sin(PITCH)
const COS = Math.cos(PITCH)
const DEPTH = 1500 // perspective distance
const REST = 0.88 // scale of the card at the front, so its neighbours clear it
const HOLD = 0.45 // scroll steps the first and last card rest at the front
const REACH = 5.2 // helix steps drawn either side of the front
const FRONT = 0.42 // helix steps from the front within which a card is lit
const DOCK = 0.12 // and within which it has landed: the crop marks close
const FLICK = 48 // px a finger travels sideways before it counts as a turn
const HANDS = 900 // ms a key, flick or scrub stays the helix's destination
const THIN = 1.8 // how fast the readout fades once the pin lets go (--thin)
const INK = '232,230,225'

const pad = (n: number) => String(n).padStart(2, '0')
/** Narrow at the base, wide at the top. */
const funnel = (u: number) => clamp(1 - 0.1 * u, 0.36, 1.9)
const edge = (u: number) => 1 - smoothstep(3.4, REACH, Math.abs(u))
/** Scroll lingers on whole steps, so each card dwells at the front. */
const dwell = (t: number) => {
  const whole = Math.floor(t)
  const a = (t - whole) ** 1.8
  const b = (1 - (t - whole)) ** 1.8
  return whole + a / (a + b || 1)
}

type Props = {
  projects: Project[]
  /** `num`s that pass the current filter, in order. */
  shown: string[]
  head: ReactNode
  /** Called with the project and the card that was activated. */
  onOpen: (project: Project, from: HTMLElement) => void
}

export function Vortex({ projects, shown, head, onOpen }: Props) {
  const sectionRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)
  const numRef = useRef<HTMLSpanElement>(null)
  const nowRef = useRef<HTMLParagraphElement>(null)
  const ticksRef = useRef<HTMLDivElement>(null)
  const sayRef = useRef<HTMLParagraphElement>(null)
  // Once the arrow keys have been used, the hint line says what they do.
  const [keyed, setKeyed] = useState(false)
  // The engine below runs for the life of the component and reads whatever
  // the latest render put here.
  const live = useRef({ projects, shown, onOpen })
  live.current = { projects, shown, onOpen }
  // Asks a sleeping engine for one more look (see "still", below).
  const poke = useRef(() => {})

  const scrollToSlot = (slot: number, behavior: ScrollBehavior = 'smooth') => {
    const section = sectionRef.current
    const stage = stageRef.current
    if (!section || !stage) return
    const count = live.current.shown.length
    const step =
      (section.offsetHeight - stage.offsetHeight) / (count - 1 + HOLD * 2)
    const top = section.getBoundingClientRect().top + window.scrollY
    window.scrollTo({
      top: top + (HOLD + slot) * step,
      // An explicit "smooth" is honoured even where motion is unwelcome.
      behavior: reducedMotion() ? 'instant' : behavior,
    })
  }

  // A new filter is a new, shorter helix: wind back to its first card.
  const key = shown.join()
  const lastKey = useRef(key)
  useEffect(() => {
    if (lastKey.current === key) return
    lastKey.current = key
    const section = sectionRef.current
    if (!section) return
    const top = section.getBoundingClientRect().top
    if (top < 0) window.scrollTo({ top: top + window.scrollY, behavior: 'instant' })
    // Last, so the engine places the shorter section where the page now is.
    poke.current()
  }, [key])

  useEffect(() => {
    const section = sectionRef.current
    const stage = stageRef.current
    const canvas = canvasRef.current
    const hud = hudRef.current
    const ticks = ticksRef.current
    const ctx = canvas?.getContext('2d')
    if (!section || !stage || !canvas || !hud || !ticks || !ctx) return
    const head = hud.querySelector<HTMLElement>('.vortex-head')
    const foot = hud.querySelector<HTMLElement>('.vortex-foot')

    // Reduced motion lands on the List view by default. Someone who picks
    // the spiral anyway gets it as a still object that answers the scroll
    // and nothing else: no drift, no easing, digits that swap. Once such a
    // helix has settled it is a finished picture, and the loop goes to
    // sleep until the page moves again.
    const still = reducedMotion()

    const cards = Array.from(
      stage.querySelectorAll<HTMLElement>('.vortex-card'),
    )
    const pos = cards.map((_, i) => i) // place on the helix, eased
    const vis = cards.map(() => 1) // 1 in the current filter, 0 out of it
    // What was last written to each card. A helix at rest writes nothing,
    // so the only work left in a frame is the canvas. Read back from the
    // DOM, in case this effect is taking over cards an earlier run placed.
    const drawn = cards.map((el) => ({
      transform: '',
      opacity: '',
      shade: '',
      z: NaN,
      front: el.classList.contains('is-front'),
      docked: el.classList.contains('is-docked'),
      hit: el.style.pointerEvents === 'auto',
    }))
    // The black sheet inside each card (vortex.css, .vortex-card-shade).
    const shades = cards.map((el) =>
      el.querySelector<HTMLElement>('.vortex-card-shade'),
    )

    const random = seeded(7)
    const motes = Array.from({ length: 300 }, () => ({
      u: (random() * 2 - 1) * REACH,
      a: random() * Math.PI * 2,
      r: 0.5 + random() * 0.95,
      v: 0.5 + random(),
      size: 1.2 + random() ** 2 * 3.2,
      x: 0,
      y: 0,
      seen: false,
    }))
    const words = Array.from(
      new Set(live.current.projects.flatMap((project) => project.tags)),
    ).map((text, i, all) => ({
      text: text.toUpperCase(),
      tag: text,
      u: ((i / all.length) * 2 - 1) * REACH,
      a: random() * Math.PI * 2,
      r: 1.12 + random() * 0.4,
      v: 0.35 + random() * 0.4,
      hot: 0,
    }))

    // The loop runs only while some part of the section can be seen: on
    // screen and clear of the site header (`seen`), with no dialog lying
    // over the page (`covered`). (`frame` is further down; nothing wakes
    // before the observer below has reported.)
    const root = document.documentElement
    let raf = 0
    let seen = false
    let covered = !still && root.classList.contains('has-sheet')
    let resized = true
    let last = 0
    const wake = () => {
      if (!seen || raf) return
      // Under a dialog only a resize, which wipes the canvas, is worth a
      // frame, and one frame is all it gets.
      if (covered && !resized) return
      last = 0
      raf = requestAnimationFrame(frame)
    }
    const rest = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }

    /* ── Seen ──
       The window the observer looks through is taken short at the head by
       the site header, an opaque bar under which the section's last
       pixels pass (at the very place every "About" link lands), and by a
       pixel at either end: to an observer, two boxes that only touch
       already intersect. Made again when the bar changes height. */
    let bar = -1
    let watch: IntersectionObserver | undefined
    const lookOut = () => {
      const height =
        document.querySelector<HTMLElement>('.site-header')?.offsetHeight ?? 0
      if (height === bar) return
      bar = height
      watch?.disconnect()
      watch = new IntersectionObserver(
        (entries) => {
          seen = entries[entries.length - 1].isIntersecting
          if (seen) wake()
          else rest()
        },
        { rootMargin: `-${bar + 1}px 0px -1px 0px` },
      )
      watch.observe(section)
    }
    // A dialog (Modal.tsx marks the root while one is out) covers the storm
    // or dims it to next to nothing, and may have a figure of its own to
    // draw. The helix holds still under it and goes on from where it
    // stopped. A still helix is asleep already and needs no telling.
    const sheets = still
      ? undefined
      : new MutationObserver(() => {
          const over = root.classList.contains('has-sheet')
          if (over === covered) return
          covered = over
          if (covered) rest()
          else wake()
        })
    sheets?.observe(root, { attributes: true, attributeFilter: ['class'] })

    let W = 0
    let H = 0
    let cx = 0
    let cy = 0
    let R = 0
    let rise = 0
    let cw = 0
    let ch = 0

    /* ── Place ──
       Where the section lies on the page and where the page has got to,
       kept so that a frame has nothing to ask the DOM. A read in the
       middle of a frame makes the browser resolve every style written
       since the last one there and then, and again at the frame's end. */
    let docTop = 0 // top of the section, in document pixels
    let tall = 0
    let pageY = window.scrollY
    const locate = () => {
      const box = section.getBoundingClientRect()
      pageY = window.scrollY
      docTop = box.top + pageY
      tall = box.height
    }
    /** One more look: something that changes the picture has happened
     *  outside the scroll (see "still", below). */
    const redraw = () => {
      locate()
      resized = true
      wake()
    }
    // The page's position comes off the scroll bus. It keeps ticking for a
    // moment after the page stops; only a new position is worth a still
    // helix waking for.
    const unhook = onScroll(({ y }) => {
      if (y === pageY) return
      pageY = y
      if (still) wake()
    })

    const measure = () => {
      W = stage.clientWidth
      H = stage.clientHeight
      R = clamp(W * 0.34, 140, 480)
      rise = clamp(H * 0.15, 92, 140)
      cw = cards[0]?.offsetWidth ?? 0
      ch = cards[0]?.offsetHeight ?? 0
      cx = W / 2
      // A little below the middle, and never so high that the docked card
      // and its crop marks slide under the title band (on a short window
      // the filters wrap and the band is two rows deep).
      cy = Math.max(H * 0.52, (head?.offsetHeight ?? 0) + (ch * REST) / 2 + 24)
      // The fade at the foot of a phone's stage starts under that card.
      stage.style.setProperty('--cy', `${cy.toFixed(1)}px`)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      lookOut()
      redraw()
    }
    // The stage's own box sizes the drawing. The section is as long as the
    // filter makes it, and anything on the page that grows or shrinks may
    // have moved it: those two only need placing again.
    const resize = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === stage)) measure()
      else redraw()
    })
    resize.observe(stage)
    resize.observe(section)
    resize.observe(document.body)
    measure()

    const pt = { x: 0, y: 0, s: 1, z: 0 }
    /** A point on the funnel, seen by the camera. The front of the helix at
     *  its resting radius lands exactly on the centre at scale 1. */
    const project = (angle: number, radius: number, height: number) => {
      const z0 = Math.cos(angle) * radius
      const z = z0 * COS - height * SIN - R * COS
      const s = DEPTH / Math.max(DEPTH - z, 420)
      pt.x = cx + Math.sin(angle) * radius * s
      pt.y = cy + (height * COS + z0 * SIN - R * SIN) * s
      pt.s = s
      pt.z = z
      return pt
    }

    const slotOf = (i: number) =>
      live.current.shown.indexOf(live.current.projects[i].num)
    /** The card (an index into `cards`) riding in a slot of the helix. */
    const cardAt = (slot: number) =>
      live.current.projects.findIndex(
        (item) => item.num === live.current.shown[slot],
      )

    let time = 0
    let turn = 0 // helix position in steps, eased
    let started = false
    let speed = 0
    let lead = 0 // the slot at the front
    let here = 0 // the slot the scroll position itself stands on
    let pinned = false
    let landed = false
    let leaving = -1
    let thinned = false
    let restTop = NaN
    let calm = 0

    /* ── Readout ──
       The count rolls like a counter, upward going on and downward coming
       back; the line under it is set again with one hard wipe. Written only
       when a different card takes the front, never per frame. */
    const setCount = numRef.current ? createOdometer(numRef.current) : null
    let shownIndex = -1
    let shownList: string[] | null = null
    let nowText = ''
    let wipe: Animation | undefined
    let lit = -1 // the square that is lit
    const light = (slot: number) => {
      lit = slot
      Array.from(ticks.children).forEach((tick, t) =>
        tick.classList.toggle('is-on', t === slot),
      )
    }
    const show = (index: number) => {
      const { shown, projects } = live.current
      const first = shownList === null
      const dir = index < shownIndex ? -1 : 1
      // A new list is new squares: have them lit again.
      if (shown !== shownList) lit = -1
      shownIndex = index
      shownList = shown
      const current = projects.find((item) => item.num === shown[index])
      setCount?.(pad(index + 1), dir, first)

      const now = nowRef.current
      const text = current ? `${current.type}, ${current.year}` : ''
      if (now && text !== nowText) {
        nowText = text
        now.textContent = text
        wipe?.cancel()
        wipe = undefined
        if (!first && !still && now.animate)
          wipe = now.animate(
            [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
            // var(--ease-cut); the Web Animations API cannot read a variable.
            { duration: 300, easing: 'cubic-bezier(0.76, 0, 0.24, 1)' },
          )
      }

      // The strip of squares is a slider to anything that reads the page.
      ticks.setAttribute('aria-valuenow', String(index + 1))
      ticks.setAttribute(
        'aria-valuetext',
        current
          ? `${pad(index + 1)} of ${pad(shown.length)}, ${current.title}`
          : '',
      )
    }

    /* ── Hands ──
       `aim` is where a key, a flick or the scrubber last sent the helix.
       While that scroll is still travelling, the next press counts on from
       it, so three quick presses are three cards, and the lit square shows
       the destination rather than trailing behind the finger. */
    let aim = -1
    let aimedAt = -1e9
    const aiming = () => aim >= 0 && performance.now() - aimedAt < HANDS
    const from = () =>
      aiming() ? Math.min(aim, live.current.shown.length - 1) : here
    const go = (slot: number, behavior?: ScrollBehavior) => {
      aim = clamp(slot, 0, live.current.shown.length - 1)
      aimedAt = performance.now()
      scrollToSlot(aim, behavior)
    }

    show(0)
    light(0)

    const frame = (now: number) => {
      raf = covered ? 0 : requestAnimationFrame(frame)
      const dt = Math.min((now - (last || now)) / 1000, 0.05)
      last = now
      if (!still) time += dt
      if (!W || !cw) return

      const { shown, projects } = live.current
      const count = Math.max(shown.length, 1)
      // The section's top in the window, as getBoundingClientRect would
      // give it, from what locate() measured and the scroll bus last said.
      const top = docTop - pageY
      // The stage is one small-viewport height tall, and that, not the
      // window, is what the pin and the two approaches are measured in: a
      // phone's toolbar sliding away changes the window and must not turn
      // the helix.
      const viewport = H
      const track = Math.max(tall - H, 1)
      const step = track / (count - 1 + HOLD * 2)
      const scrolled = -top

      const place = clamp(scrolled / step - HOLD, 0, count - 1)
      const goal = dwell(place)
      const before = turn
      turn =
        started && !still ? turn + (goal - turn) * (1 - Math.exp(-dt * 7)) : goal
      started = true
      speed += ((turn - before) / Math.max(dt, 0.001) - speed) * 0.2
      here = Math.round(place)
      pinned = top <= 1 && top + tall >= viewport - 1
      lead = clamp(Math.round(turn), 0, count - 1)

      const relist = shown !== shownList
      if (still) {
        calm = top === restTop && !relist && !resized ? calm + 1 : 0
        restTop = top
        if (calm > 2) {
          rest()
          return
        }
      }
      resized = false

      // Rising into view the funnel is loose and wide; it tightens as it pins.
      const enter = clamp(1 - top / viewport, 0, 1)
      const wind = (1 - enter) ** 1.6
      const veil = smoothstep(0, 0.6, enter)
      const widen = 1 + wind * 0.8
      const spin = wind * 3.6
      // Once the pin lets go, the cards keep climbing out of the frame, and
      // the readout goes up with them (vortex.css, --out).
      const out = clamp((scrolled - track) / viewport, 0, 1)
      const lift = turn + out * 1.8
      const ease = still ? 1 : 1 - Math.exp(-dt * 6)
      // Cards turn their faces into a hard scroll. A still helix jumps from
      // card to card, and a jump has no speed worth showing.
      const sway = still ? 0 : clamp(speed * 0.06, -0.3, 0.3)

      const hot = projects.find((item) => item.num === shown[lead])?.tags ?? []

      /* ── The storm, drawn behind the cards ──
         And before them: setting a canvas font has the browser resolve the
         page's styles first. Up here nothing has been written yet and that
         costs nothing; after the cards it was a second pass over all of
         them in every frame. Everything below the storm only writes. */
      ctx.clearRect(0, 0, W, H)
      ctx.lineWidth = 1

      // The track the cards ride.
      let lx = 0
      let ly = 0
      for (let u = -REACH; u <= REACH; u += 0.07) {
        const angle = u * TURN + spin
        const p = project(angle, R * funnel(u) * widen, u * rise * (1 + wind * 0.5))
        if (u > -REACH) {
          const front = (Math.cos(angle) + 1) / 2
          ctx.strokeStyle = `rgba(${INK},${((0.05 + 0.3 * front) * edge(u) * veil).toFixed(3)})`
          ctx.beginPath()
          ctx.moveTo(lx, ly)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
        }
        lx = p.x
        ly = p.y
      }

      // Wind: three tighter strands that turn with the scroll and never rest.
      for (let strand = 0; strand < 3; strand++) {
        const phase =
          (strand * Math.PI * 2) / 3 - time * 0.25 - lift * TURN * 1.4 + spin
        for (let u = -REACH; u <= REACH; u += 0.09) {
          const angle = u * TURN * 2.3 + phase
          const p = project(angle, R * funnel(u) * 1.26 * widen, u * rise)
          if (u > -REACH) {
            const front = (Math.cos(angle) + 1) / 2
            ctx.strokeStyle = `rgba(${INK},${((0.04 + 0.17 * front) * edge(u) * veil).toFixed(3)})`
            ctx.beginPath()
            ctx.moveTo(lx, ly)
            ctx.lineTo(p.x, p.y)
            ctx.stroke()
          }
          lx = p.x
          ly = p.y
        }
      }

      // Debris. Scrolling hard smears each mote into a streak.
      const span = REACH * 2
      const fast = !still && Math.abs(speed) > 0.45
      motes.forEach((m) => {
        const travel = (time * 0.1 + lift * 0.55) * m.v
        const u = ((((m.u - travel + REACH) % span) + span) % span) - REACH
        const angle =
          m.a + u * TURN * 1.5 - ((time * 0.3 + lift * TURN) * m.v) / m.r + spin
        const p = project(angle, R * funnel(u) * m.r * widen, u * rise)
        const alpha =
          (0.14 + 0.6 * ((Math.cos(angle) + 1) / 2)) * edge(u) * veil
        const size = m.size * p.s
        if (fast && m.seen && Math.abs(p.x - m.x) + Math.abs(p.y - m.y) < 140) {
          ctx.strokeStyle = `rgba(${INK},${(alpha * 0.8).toFixed(3)})`
          ctx.lineWidth = Math.max(size * 0.7, 0.8)
          ctx.beginPath()
          ctx.moveTo(m.x, m.y)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
        } else {
          ctx.fillStyle = `rgba(${INK},${alpha.toFixed(3)})`
          ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size)
        }
        m.x = p.x
        m.y = p.y
        m.seen = true
      })
      ctx.lineWidth = 1

      // The stack, caught in it. What the centred project is built with
      // comes forward.
      ctx.textBaseline = 'middle'
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0.08em'
      words.forEach((word) => {
        word.hot += ((hot.includes(word.tag) ? 1 : 0) - word.hot) * ease
        const travel = (time * 0.06 + lift * 0.4) * word.v
        const u = ((((word.u - travel + REACH) % span) + span) % span) - REACH
        const angle =
          word.a + u * TURN - (time * 0.16 + lift * TURN * 0.7) * word.v + spin
        const p = project(angle, R * funnel(u) * word.r * widen, u * rise)
        const base = 0.1 + 0.34 * ((Math.cos(angle) + 1) / 2)
        const alpha = (base + (0.95 - base) * word.hot) * edge(u) * veil
        const size = Math.round((10 + word.hot * 1.5) * p.s * 2) / 2
        ctx.font = `600 ${size}px Archivo, "Helvetica Neue", Arial, sans-serif`
        ctx.fillStyle = `rgba(${INK},${alpha.toFixed(3)})`
        ctx.fillText(word.text, p.x + size, p.y)
        const square = size * 0.55
        ctx.globalAlpha = 0.35 + 0.65 * word.hot
        ctx.fillRect(p.x - square / 2, p.y - square / 2, square, square)
        ctx.globalAlpha = 1
      })

      // The foot arrives as the stage lands (styles/reveal.css does the
      // rest). The page's own observer cannot be left to call it: it reads
      // the bottom eighth of the window as not yet seen, and on a tall
      // screen the pinned foot never rises out of that.
      if (!landed && top < 48) {
        landed = true
        foot?.classList.add('in')
      }

      // Readout: the card at the front.
      if (lead !== shownIndex || relist) show(lead)
      const mark = aiming() ? Math.min(aim, count - 1) : lead
      if (mark !== lit) light(mark)

      if (out !== leaving) {
        leaving = out
        foot?.style.setProperty('--out', out.toFixed(3))
        // Thinned to nothing (THIN is the rate vortex.css fades it at), the
        // foot also leaves the tab order and the pointer's way: a scrubber
        // nobody can see must not take a click.
        const gone = !still && out * THIN >= 1
        if (gone !== thinned && foot)
          foot.style.visibility = (thinned = gone) ? 'hidden' : ''
      }

      // Only transform, opacity, z-index and pointer-events are written
      // (and the opacity of the black sheet inside the card), one by one
      // and only when they change, so anything else set on a card's style
      // from outside (a view-transition-name while it opens into the
      // dialog) is left alone. What changes from frame to frame is not
      // inherited, so a frame restyles the cards and their sheets and
      // nothing else inside them.
      cards.forEach((el, i) => {
        const slot = slotOf(i)
        if (slot >= 0) pos[i] += (slot - pos[i]) * ease
        vis[i] += ((slot >= 0 ? 1 : 0) - vis[i]) * ease

        const d = pos[i] - lift
        const angle = d * TURN + spin
        // Cards filtered out are flung wide as they fade.
        const p = project(
          angle,
          R * funnel(d) * widen * (1 + (1 - vis[i]) * 1.3),
          d * rise * (1 + wind * 0.5),
        )
        const face = Math.sin(angle) * 0.62 + sway
        const roll = Math.sin(angle) * -0.06 + sway * 0.2
        const fade = (1 - smoothstep(3.2, 4.7, Math.abs(d))) * vis[i] * veil
        const was = drawn[i]

        const transform =
          `translate3d(${(p.x - cw / 2).toFixed(2)}px,${(p.y - ch / 2).toFixed(2)}px,0) ` +
          `perspective(1100px) rotateY(${face.toFixed(4)}rad) ` +
          `rotateZ(${roll.toFixed(4)}rad) scale(${(p.s * REST).toFixed(4)})`
        if (transform !== was.transform)
          el.style.transform = was.transform = transform
        const opacity = fade.toFixed(3)
        if (opacity !== was.opacity) el.style.opacity = was.opacity = opacity
        const z = 2000 + Math.round(p.z)
        if (z !== was.z) el.style.zIndex = String((was.z = z))
        // Depth: how far the card has turned away, as black laid over it.
        const shade = (((1 - Math.cos(angle)) / 2) ** 0.9 * 0.74).toFixed(3)
        const sheet = shades[i]
        if (sheet && shade !== was.shade)
          sheet.style.opacity = was.shade = shade

        // Lit while it passes the front; docked once it has landed there,
        // which is when the crop marks close onto it.
        const front = slot >= 0 && Math.abs(d) < FRONT && wind < 0.08
        const docked = front && Math.abs(d) < DOCK && wind < 0.004
        if (front !== was.front)
          el.classList.toggle('is-front', (was.front = front))
        if (docked !== was.docked)
          el.classList.toggle('is-docked', (was.docked = docked))
        // Clickable only while in the filter and clear of the fade, so an
        // invisible card far up the funnel never catches a click.
        const hit = slot >= 0 && fade > 0.4
        if (hit !== was.hit)
          el.style.pointerEvents = (was.hit = hit) ? 'auto' : 'none'
      })
    }

    /* ── Still ──
       A helix without drift has nothing to draw between scrolls. These are
       the things that can change the picture while it sleeps: a new
       place in the scroll (the bus, above), a new filter, a late font. */
    poke.current = redraw
    // The storm's words are drawn in Archivo, and the band is set in it: if
    // the face arrives late, measure and draw again.
    document.fonts?.ready.then(measure)

    /* ── Keys ──
       While the stage is pinned: Left and Right (or K and J) turn exactly
       one card, Home and End go to the ends, Enter opens the card at the
       front. Typing, an open dialog and the menu are left alone, and so is
       every key the page scrolls by. */
    const elsewhere = () =>
      document.documentElement.classList.contains('is-loading') ||
      document.querySelector('dialog[open], .mobile-menu.is-open') !== null

    // Tabbing onto a card turns the helix to bring it to the front. Focus
    // that arrives any other way (a click, a dialog handing focus back)
    // leaves the scroll alone.
    let tabbedAt = -1e9
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        tabbedAt = performance.now()
        return
      }
      // Off screen, a card left focused far up the page must not drag the
      // reader back to it.
      if (!seen || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
        return
      const active = document.activeElement as HTMLElement | null
      const own = active ? cards.indexOf(active) : -1 // the card with the focus
      const onCard = own >= 0
      if (!pinned && !onCard && active !== ticks) return
      if (active?.closest('input, textarea, select, [contenteditable]')) return
      if (elsewhere()) return

      const { shown, projects, onOpen } = live.current
      const name = event.key.length === 1 ? event.key.toLowerCase() : event.key

      if (name === 'Enter') {
        // Only from the page itself or from a card: Enter on a filter, a
        // link or the scrubber keeps its own meaning.
        if (event.repeat || (active && active !== document.body && !onCard))
          return
        // A card that holds the focus in plain sight, one step either side
        // of the front, answers for itself as any button does: Enter opens
        // the card the ring is on. (A dialog hands the focus back to the
        // side card it was opened from, and the wheel can turn the helix
        // away from under a focused card.) Out of sight, further up or down
        // the funnel, it gives way to the card at the front.
        if (onCard && drawn[own].hit && Math.abs(pos[own] - turn) < 1.5) return
        const i = cardAt(aiming() ? aim : lead)
        // On that card already (tabbed to, the helix still on its way round
        // to it): again the button's own click opens it.
        if (i < 0 || active === cards[i]) return
        event.preventDefault()
        // So the dialog hands focus back to the card it came out of.
        cards[i].focus({ preventScroll: true })
        onOpen(projects[i], cards[i])
        return
      }

      // On the strip of squares Up and Down are a slider's own keys, as on
      // any range input. Anywhere else they stay the page's, and scroll.
      const onTicks = active === ticks
      // A letter is a shortcut only where the helix holds the focus: on a
      // card or on the strip. Anywhere else it is typing, or speech input
      // saying a word, and is none of the helix's business.
      const focused = onCard || onTicks
      const at = from()
      let to = at
      if (
        name === 'ArrowRight' ||
        (focused && name === 'j') ||
        (onTicks && name === 'ArrowUp')
      )
        to = at + 1
      else if (
        name === 'ArrowLeft' ||
        (focused && name === 'k') ||
        (onTicks && name === 'ArrowDown')
      )
        to = at - 1
      else if (name === 'Home') to = 0
      else if (name === 'End') to = shown.length - 1
      else {
        // Any other key may be the page scrolling by its own keys (Space,
        // Page Down); the helix follows the scroll again, not the last aim.
        aim = -1
        return
      }
      to = clamp(to, 0, shown.length - 1)
      // Already at that end: a second Home or End leaves for the page's own.
      if (to === at && (name === 'Home' || name === 'End')) return
      event.preventDefault()
      setKeyed(true)
      if (to === at) return
      // A held key repeats faster than a card can turn.
      if (event.repeat && performance.now() - aimedAt < 110) return
      go(to)

      const next = cardAt(to)
      if (onCard) {
        // Focus rides round with the helix, so the card in front is always
        // the one Enter and a screen reader are on.
        cards[next]?.focus({ preventScroll: true })
      } else if (!onTicks && sayRef.current && projects[next]) {
        // A card or the slider announces itself; from anywhere else, say it.
        sayRef.current.textContent = `${pad(to + 1)} of ${pad(shown.length)}, ${projects[next].title}`
      }
    }
    // It is aimed at like any other turn, so the lit square goes ahead to it
    // and Enter, pressed before the helix has caught up, opens the card
    // that holds the focus rather than the one still passing the front.
    const focusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement
      const i = cards.indexOf(target)
      if (i >= 0) {
        if (performance.now() - tabbedAt < 250) go(slotOf(i))
        return
      }
      // On a phone the title band's controls are one strip that scrolls
      // sideways and fades out at its end. A browser counts a word that is
      // a little way in as seen and leaves it there, half in the fade: a
      // control the keyboard lands on is brought all the way in (to the
      // strip's scroll-padding, vortex.css). Only for the keyboard: under a
      // mouse the word would slide out from beneath the press.
      if (!target.matches('.index-tools .bracket')) return
      let keyboard = false
      try {
        keyboard = target.matches(':focus-visible')
      } catch {
        // A browser too old to know the selector keeps its own behaviour.
      }
      if (keyboard) target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }

    /* ── Flick ──
       A sideways flick turns one card. The stage is touch-action: pan-y, so
       anything vertical still belongs to the page: the browser takes it and
       cancels the pointer before this ever fires. */
    const flick = { id: -1, x: 0, y: 0, t: 0 }
    let flickedAt = -1e9
    const flickDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return
      // A second finger is a pinch, not a flick.
      if (!event.isPrimary) {
        flick.id = -1
        return
      }
      // The header's tools scroll sideways on a phone and the squares are
      // dragged; both keep their own gesture.
      const target = event.target as Element | null
      if (target?.closest('.vortex-head, .vortex-ticks')) return
      flick.id = event.pointerId
      flick.x = event.clientX
      flick.y = event.clientY
      flick.t = event.timeStamp
    }
    const flickUp = (event: PointerEvent) => {
      if (event.pointerId !== flick.id) return
      flick.id = -1
      const dx = event.clientX - flick.x
      const dy = event.clientY - flick.y
      if (Math.abs(dx) <= FLICK || Math.abs(dx) <= Math.abs(dy) * 2) return
      if (event.timeStamp - flick.t > 900 || !pinned || elsewhere()) return
      flickedAt = performance.now()
      // The finger pushes the helix: flicking left brings on the next card.
      go(from() + (dx < 0 ? 1 : -1))
    }
    const flickCancel = (event: PointerEvent) => {
      if (event.pointerId === flick.id) flick.id = -1
      // The page took the gesture, so the scroll is the reader's again.
      if (event.pointerType !== 'mouse') aim = -1
    }
    // Scrolling by wheel also takes over from whatever the keys last asked.
    const wheel = () => {
      aim = -1
    }
    // A flick that ends over a card is not a tap on that card.
    const swallow = (event: MouseEvent) => {
      if (performance.now() - flickedAt > 400) return
      event.preventDefault()
      event.stopPropagation()
    }
    // Where the stage clips with overflow: hidden it can still be scrolled,
    // by focus landing on a card far up the funnel. Put it straight back.
    const level = () => {
      if (stage.scrollTop) stage.scrollTop = 0
    }
    // Safari on a phone only gives a button its :active state, and so the
    // pinch of the crop marks, where something is listening for touches.
    const touch = () => {}

    /* ── Scrubber ──
       The strip of squares maps x to a card. Its only layout read happens
       once, as the press lands. */
    const scrub = { id: -1, on: false, x: 0, x0: 0, pitch: 1, slot: -1 }
    const slotAt = (x: number) =>
      clamp(
        Math.round((x - scrub.x0) / scrub.pitch),
        0,
        live.current.shown.length - 1,
      )
    const scrubDown = (event: PointerEvent) => {
      const first = ticks.firstElementChild
      const end = ticks.lastElementChild
      if (event.button || !first || !end) return
      const a = first.getBoundingClientRect()
      const b = end.getBoundingClientRect()
      scrub.x0 = (a.left + a.right) / 2
      scrub.pitch =
        ticks.children.length > 1
          ? ((b.left + b.right) / 2 - scrub.x0) / (ticks.children.length - 1)
          : 1
      scrub.id = event.pointerId
      scrub.x = event.clientX
      scrub.slot = -1
      // A mouse means it at once. A finger may be the start of a scroll, so
      // it waits to see which way it goes.
      scrub.on = event.pointerType === 'mouse'
      try {
        ticks.setPointerCapture(event.pointerId)
      } catch {
        // The pointer is already gone; moves over the strip still arrive.
      }
      if (scrub.on) {
        scrub.slot = slotAt(event.clientX)
        go(scrub.slot)
      }
    }
    const scrubMove = (event: PointerEvent) => {
      if (event.pointerId !== scrub.id) return
      if (!scrub.on) {
        if (Math.abs(event.clientX - scrub.x) < 8) return
        scrub.on = true
      }
      const slot = slotAt(event.clientX)
      if (slot === scrub.slot) return
      scrub.slot = slot
      // Dragging is direct: the helix's own easing is all the motion needed.
      go(slot, 'instant')
    }
    const scrubUp = (event: PointerEvent) => {
      if (event.pointerId !== scrub.id) return
      scrub.id = -1
      // A tap that never became a drag.
      if (!scrub.on) go(slotAt(event.clientX))
    }
    const scrubCancel = (event: PointerEvent) => {
      if (event.pointerId === scrub.id) scrub.id = -1
    }

    stage.addEventListener('scroll', level, { passive: true })
    stage.addEventListener('focusin', focusIn)
    stage.addEventListener('pointerdown', flickDown)
    stage.addEventListener('pointerup', flickUp)
    stage.addEventListener('pointercancel', flickCancel)
    stage.addEventListener('wheel', wheel, { passive: true })
    stage.addEventListener('touchstart', touch, { passive: true })
    stage.addEventListener('click', swallow, true)
    ticks.addEventListener('pointerdown', scrubDown)
    ticks.addEventListener('pointermove', scrubMove)
    ticks.addEventListener('pointerup', scrubUp)
    ticks.addEventListener('pointercancel', scrubCancel)
    document.addEventListener('keydown', keyDown)

    return () => {
      seen = false
      rest()
      poke.current = () => {}
      unhook()
      wipe?.cancel()
      if (foot) foot.style.visibility = ''
      watch?.disconnect()
      sheets?.disconnect()
      resize.disconnect()
      stage.removeEventListener('scroll', level)
      stage.removeEventListener('focusin', focusIn)
      stage.removeEventListener('pointerdown', flickDown)
      stage.removeEventListener('pointerup', flickUp)
      stage.removeEventListener('pointercancel', flickCancel)
      stage.removeEventListener('wheel', wheel)
      stage.removeEventListener('touchstart', touch)
      stage.removeEventListener('click', swallow, true)
      ticks.removeEventListener('pointerdown', scrubDown)
      ticks.removeEventListener('pointermove', scrubMove)
      ticks.removeEventListener('pointerup', scrubUp)
      ticks.removeEventListener('pointercancel', scrubCancel)
      document.removeEventListener('keydown', keyDown)
    }
    // The engine reads everything that changes through `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      id="work-index"
      ref={sectionRef}
      className="vortex"
      style={
        {
          '--steps': Math.max(shown.length - 1, 0) + HOLD * 2,
          '--thin': THIN,
        } as CSSProperties
      }
    >
      <div ref={stageRef} className="vortex-stage">
        {/* First in the DOM so the title and filters lead the tab order;
            z-index keeps it drawn over the cards. */}
        <div ref={hudRef} className="vortex-hud">
          {/* A solid band: cards thrown out over the top pass behind the
              title instead of showing through it. It arrives as the stage
              rises into view: its rule is drawn, the brackets close. */}
          <div className="vortex-head" data-reveal>
            {head}
            <hr className="rule" aria-hidden="true" />
          </div>
          {/* The foot is its own arrival. It is the last part of the stage
              to come on screen, so it lands as the helix pins: the count
              rises from its ground line, then the marks tick on. */}
          <div className="vortex-foot" data-reveal>
            {/* For the eye only; the slider beside it reports the same. */}
            <div className="vortex-read" aria-hidden="true">
              <p className="vortex-num display tabular-nums">
                <span className="line">
                  <span>
                    <span ref={numRef} className="odo" />
                    <sub>
                      /<Odometer value={pad(shown.length)} />
                    </sub>
                  </span>
                </span>
              </p>
              <p
                ref={nowRef}
                className="vortex-now label muted print"
                style={{ '--i': 1 } as CSSProperties}
              />
            </div>
            <div className="vortex-guide">
              <p className="vortex-hint label muted">
                <span
                  className="marks"
                  aria-hidden="true"
                  style={{ '--i': 3 } as CSSProperties}
                />
                {keyed ? (
                  <span className="hint-keys">
                    <span className="sr-only">
                      Left and right arrow keys turn the spiral, Enter opens
                      the card at the front
                    </span>
                    <span aria-hidden="true">
                      <kbd>
                        <FiArrowLeft />
                      </kbd>
                      <kbd>
                        <FiArrowRight />
                      </kbd>
                      Turn,
                      <kbd>
                        <FiCornerDownLeft />
                      </kbd>
                      Open
                    </span>
                  </span>
                ) : (
                  <>
                    <span className="hint-fine">
                      Scroll to spin, click a card to open
                    </span>
                    <span className="hint-coarse">
                      Scroll or flick to spin, tap to open
                    </span>
                  </>
                )}
              </p>
              {/* One square per card, and a scrubber: press or drag along it.
                  The engine keeps aria-valuenow and aria-valuetext current. */}
              <div
                ref={ticksRef}
                className="vortex-ticks"
                role="slider"
                tabIndex={0}
                aria-label="Project at the front"
                aria-orientation="horizontal"
                aria-valuemin={1}
                aria-valuemax={shown.length}
                // A full row reaches both margins (vortex.css).
                data-full={shown.length === projects.length ? '' : undefined}
                style={{ '--of': projects.length } as CSSProperties}
              >
                {shown.map((num) => (
                  <i key={num} />
                ))}
              </div>
            </div>
          </div>
          <p ref={sayRef} className="sr-only" aria-live="polite" />
        </div>

        <canvas ref={canvasRef} aria-hidden="true" />
        <ul className="vortex-cards">
          {projects.map((project) => {
            const on = shown.includes(project.num)
            return (
              <li key={project.num} aria-hidden={on ? undefined : true}>
                <button
                  className="vortex-card"
                  disabled={!on}
                  onClick={(event) => onOpen(project, event.currentTarget)}
                  aria-label={`${project.title}, ${project.type}, ${project.year}${project.live ? ', live' : project.status ? `, ${project.status.toLowerCase()}` : ''}. Read more`}
                >
                  <span className="vortex-card-top label">
                    <span className="tabular-nums">{project.num}</span>
                    <span>
                      {project.status ? (
                        project.status
                      ) : project.live ? (
                        <>
                          <span className="mark" aria-hidden="true" /> Live
                        </>
                      ) : project.links.length ? (
                        'Code'
                      ) : (
                        'Private'
                      )}
                    </span>
                  </span>
                  <span className="vortex-card-title">{project.title}</span>
                  <span className="vortex-card-meta label">
                    {project.type}
                    <i aria-hidden="true" />
                    {project.year}
                  </span>
                  <span className="vortex-card-text">
                    {project.description}
                  </span>
                  <span className="vortex-card-foot">
                    <span className="vortex-card-tags">
                      {project.tags.slice(0, 4).map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </span>
                    <span className="vortex-card-open label">
                      Open
                      <FiArrowUpRight aria-hidden="true" />
                    </span>
                  </span>
                  <i className="vortex-card-shade" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
