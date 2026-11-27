import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { FiArrowUpRight } from 'react-icons/fi'
import type { Project } from '../data/info'

/* The work index as a funnel. Every project is a card on one helix: scrolling
   turns the helix, so each card is drawn up from the narrow base, passes the
   front where it can be read, and is thrown out over the top. The debris in
   the storm is the stack those projects are built from.

   Nothing here is real 3D. Each frame the cards and the canvas are projected
   by hand from the same model, so the storm on the canvas and the cards in
   the DOM share one space. */

const TURN = Math.PI / 3 // six cards to a revolution
const PITCH = 0.2 // camera tipped down, so a turn reads as an ellipse
const DEPTH = 1500 // perspective distance
const REST = 0.88 // scale of the card at the front, so its neighbours clear it
const HOLD = 0.45 // scroll steps the first and last card rest at the front
const REACH = 5.2 // helix steps drawn either side of the front
const INK = '232,230,225'

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v))
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const pad = (n: number) => String(n).padStart(2, '0')
/** Narrow at the base, wide at the top. */
const funnel = (u: number) => clamp(1 - 0.1 * u, 0.36, 1.9)
const edge = (u: number) => 1 - smooth(3.4, REACH, Math.abs(u))
/** Scroll lingers on whole steps, so each card dwells at the front. */
const dwell = (t: number) => {
  const whole = Math.floor(t)
  const a = (t - whole) ** 1.8
  const b = (1 - (t - whole)) ** 1.8
  return whole + a / (a + b || 1)
}
/** Seeded, so the storm is the same storm on every visit. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

type Props = {
  projects: Project[]
  /** `num`s that pass the current filter, in order. */
  shown: string[]
  head: ReactNode
  onOpen: (project: Project) => void
}

export function Vortex({ projects, shown, head, onOpen }: Props) {
  const sectionRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const numRef = useRef<HTMLSpanElement>(null)
  const nowRef = useRef<HTMLParagraphElement>(null)
  const ticksRef = useRef<HTMLDivElement>(null)
  // The engine below runs for the life of the component and reads whatever
  // the latest render put here.
  const live = useRef({ projects, shown })
  live.current = { projects, shown }

  const scrollToSlot = (slot: number, behavior: ScrollBehavior = 'smooth') => {
    const section = sectionRef.current
    const stage = stageRef.current
    if (!section || !stage) return
    const count = live.current.shown.length
    const step =
      (section.offsetHeight - stage.offsetHeight) / (count - 1 + HOLD * 2)
    const top = section.getBoundingClientRect().top + window.scrollY
    window.scrollTo({ top: top + (HOLD + slot) * step, behavior })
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
  }, [key])

  useEffect(() => {
    const section = sectionRef.current
    const stage = stageRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!section || !stage || !canvas || !ctx) return

    const cards = Array.from(
      stage.querySelectorAll<HTMLElement>('.vortex-card'),
    )
    const pos = cards.map((_, i) => i) // place on the helix, eased
    const vis = cards.map(() => 1) // 1 in the current filter, 0 out of it
    const hit = cards.map(() => false) // currently takes clicks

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

    let W = 0
    let H = 0
    let cx = 0
    let cy = 0
    let R = 0
    let rise = 0
    let cw = 0
    let ch = 0
    const measure = () => {
      W = stage.clientWidth
      H = stage.clientHeight
      cx = W / 2
      cy = H * 0.52
      R = clamp(W * 0.34, 140, 480)
      rise = clamp(H * 0.15, 92, 140)
      cw = cards[0]?.offsetWidth ?? 0
      ch = cards[0]?.offsetHeight ?? 0
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(stage)
    measure()

    let sinP = Math.sin(PITCH)
    let cosP = Math.cos(PITCH)
    const pt = { x: 0, y: 0, s: 1, z: 0 }
    /** A point on the funnel, seen by the camera. The front of the helix at
     *  its resting radius lands exactly on the centre at scale 1. */
    const project = (angle: number, radius: number, height: number) => {
      const z0 = Math.cos(angle) * radius
      const z = z0 * cosP - height * sinP - R * cosP
      const s = DEPTH / Math.max(DEPTH - z, 420)
      pt.x = cx + Math.sin(angle) * radius * s
      pt.y = cy + (height * cosP + z0 * sinP - R * sinP) * s
      pt.s = s
      pt.z = z
      return pt
    }

    const slotOf = (i: number) =>
      live.current.shown.indexOf(live.current.projects[i].num)

    const pointer = { x: 0, y: 0, known: false }

    let raf = 0
    let last = 0
    let time = 0
    let turn = 0 // helix position in steps, eased
    let started = false
    let speed = 0
    let yaw = 0
    let tilt = 0
    let shownIndex = -2
    let shownList: string[] | null = null

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min((now - (last || now)) / 1000, 0.05)
      last = now
      time += dt
      if (!W || !cw) return
      if (stage.scrollTop) stage.scrollTop = 0

      const { shown, projects } = live.current
      const count = Math.max(shown.length, 1)
      const rect = section.getBoundingClientRect()
      const box = stage.getBoundingClientRect()
      const viewport = window.innerHeight
      const track = Math.max(rect.height - H, 1)
      const step = track / (count - 1 + HOLD * 2)
      const scrolled = -rect.top

      const goal = dwell(clamp(scrolled / step - HOLD, 0, count - 1))
      const before = turn
      turn = started ? turn + (goal - turn) * (1 - Math.exp(-dt * 7)) : goal
      started = true
      speed += ((turn - before) / Math.max(dt, 0.001) - speed) * 0.2

      // Rising into view the funnel is loose and wide; it tightens as it pins.
      const enter = clamp(1 - rect.top / viewport, 0, 1)
      const wind = (1 - enter) ** 1.6
      const veil = smooth(0, 0.6, enter)
      // Once the pin lets go, the cards keep climbing out of the frame.
      const lift = turn + clamp((scrolled - track) / viewport, 0, 1) * 1.8

      // The camera leans very slightly toward the pointer.
      const px = pointer.x - box.left
      const py = pointer.y - box.top
      const over = pointer.known && px >= 0 && px <= W && py >= 0 && py <= H
      const lean = 1 - Math.exp(-dt * 4)
      yaw += ((over ? -(px / W - 0.5) * 0.09 : 0) - yaw) * lean
      tilt += ((over ? (py / H - 0.5) * 0.05 : 0) - tilt) * lean
      sinP = Math.sin(PITCH + tilt)
      cosP = Math.cos(PITCH + tilt)

      const lead = clamp(Math.round(turn), 0, count - 1)
      const ease = 1 - Math.exp(-dt * 6)
      const sway = clamp(speed * 0.06, -0.3, 0.3)

      cards.forEach((el, i) => {
        const slot = slotOf(i)
        if (slot >= 0) pos[i] += (slot - pos[i]) * ease
        vis[i] += ((slot >= 0 ? 1 : 0) - vis[i]) * ease

        const d = pos[i] - lift
        const angle = d * TURN + yaw + wind * 3.6
        // Cards filtered out are flung wide as they fade.
        const p = project(
          angle,
          R * funnel(d) * (1 + wind * 0.8) * (1 + (1 - vis[i]) * 1.3),
          d * rise * (1 + wind * 0.5),
        )
        const face = Math.sin(angle) * 0.62 + sway
        const roll = Math.sin(angle) * -0.06 + sway * 0.2
        const fade = (1 - smooth(3.2, 4.7, Math.abs(d))) * vis[i] * veil
        const shade = ((1 - Math.cos(angle)) / 2) ** 0.9 * 0.74

        el.style.transform =
          `translate3d(${(p.x - cw / 2).toFixed(2)}px,${(p.y - ch / 2).toFixed(2)}px,0) ` +
          `perspective(1100px) rotateY(${face.toFixed(4)}rad) ` +
          `rotateZ(${roll.toFixed(4)}rad) scale(${(p.s * REST).toFixed(4)})`
        el.style.opacity = fade.toFixed(3)
        el.style.zIndex = String(2000 + Math.round(p.z))
        el.style.setProperty('--shade', shade.toFixed(3))
        el.classList.toggle(
          'is-front',
          slot >= 0 && Math.abs(d) < 0.42 && wind < 0.08,
        )
        // Clickable only while in the filter and clear of the fade, so an
        // invisible card far up the funnel never catches a click.
        const can = slot >= 0 && fade > 0.4
        if (can !== hit[i]) {
          hit[i] = can
          el.style.pointerEvents = can ? 'auto' : 'none'
        }
      })

      // Readout: the card at the front.
      const index = lead
      if (index !== shownIndex || shown !== shownList) {
        shownIndex = index
        shownList = shown
        const current = projects.find((item) => item.num === shown[index])
        if (numRef.current) numRef.current.textContent = pad(index + 1)
        if (nowRef.current && current)
          nowRef.current.textContent = `${current.type}, ${current.year}`
        Array.from(ticksRef.current?.children ?? []).forEach((tick, t) =>
          tick.classList.toggle('is-on', t === index),
        )
      }
      const hot = projects.find((item) => item.num === shown[index])?.tags ?? []

      /* ── The storm, drawn behind the cards ── */
      ctx.clearRect(0, 0, W, H)
      ctx.lineWidth = 1
      const widen = 1 + wind * 0.8
      const spin = wind * 3.6 + yaw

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
      const fast = Math.abs(speed) > 0.45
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
        const mark = size * 0.55
        ctx.globalAlpha = 0.35 + 0.65 * word.hot
        ctx.fillRect(p.x - mark / 2, p.y - mark / 2, mark, mark)
        ctx.globalAlpha = 1
      })
    }

    const track = (event: PointerEvent) => {
      pointer.x = event.clientX
      pointer.y = event.clientY
      // A finger is not a resting pointer; the camera only leans to a mouse.
      pointer.known = event.pointerType !== 'touch'
    }
    const leave = () => {
      pointer.known = false
    }
    // Tabbing onto a card turns the helix to bring it to the front. Focus
    // that arrives any other way (a click, a dialog handing focus back)
    // leaves the scroll alone.
    let tabbedAt = -1e9
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') tabbedAt = performance.now()
    }
    const focusIn = (event: FocusEvent) => {
      const i = cards.indexOf(event.target as HTMLElement)
      if (i >= 0 && performance.now() - tabbedAt < 250) scrollToSlot(slotOf(i))
    }
    stage.addEventListener('pointermove', track)
    stage.addEventListener('pointerleave', leave)
    stage.addEventListener('focusin', focusIn)
    document.addEventListener('keydown', keyDown)

    // Only run while some part of the section is on screen.
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !raf) {
        last = 0
        raf = requestAnimationFrame(frame)
      } else if (!entry.isIntersecting && raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    })
    watch.observe(section)

    return () => {
      cancelAnimationFrame(raf)
      watch.disconnect()
      resize.disconnect()
      stage.removeEventListener('pointermove', track)
      stage.removeEventListener('pointerleave', leave)
      stage.removeEventListener('focusin', focusIn)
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
        { '--steps': Math.max(shown.length - 1, 0) + HOLD * 2 } as CSSProperties
      }
    >
      <div ref={stageRef} className="vortex-stage">
        {/* First in the DOM so the title and filters lead the tab order;
            z-index keeps it drawn over the cards. */}
        <div className="vortex-hud">
          {head}
          <div className="vortex-foot">
            <div>
              <p className="vortex-num display tabular-nums" aria-hidden="true">
                <span ref={numRef}>01</span>
                <sub>/{pad(shown.length)}</sub>
              </p>
              <p ref={nowRef} className="vortex-now label muted" />
            </div>
            <div className="vortex-guide">
              <p className="vortex-hint label muted">
                <span className="marks" aria-hidden="true" />
                <span className="hint-fine">
                  Scroll to spin, click a card to open
                </span>
                <span className="hint-coarse">Scroll to spin, tap to open</span>
              </p>
              <div ref={ticksRef} className="vortex-ticks" aria-hidden="true">
                {shown.map((num, slot) => (
                  <button
                    key={num}
                    tabIndex={-1}
                    onClick={() => scrollToSlot(slot)}
                  />
                ))}
              </div>
            </div>
          </div>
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
                  onClick={() => onOpen(project)}
                  aria-label={`${project.title}, ${project.type}, ${project.year}${project.live ? ', live' : ''}. Read more`}
                >
                  <span className="vortex-card-top label">
                    <span className="tabular-nums">{project.num}</span>
                    <span>
                      {project.live ? (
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
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
