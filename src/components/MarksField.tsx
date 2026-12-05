import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { clamp, seeded, smoothstep } from '../lib/motion'

/* Marks field
   One plate, one material. The page's small square mark, MARKS of them, set
   in four registrations, one for each principle in About:

     0  ruled rows, fading on the diagonal        every layer
     1  a ball in halftone, lit from the left     customers
     2  rings round a solid core                  data
     3  a grid, a crosshair and a diamond         shipped

   Nothing cross-fades. Every mark has a place in each registration, and
   between two of them it travels: the sheet is re-set from the ground line
   upward, the lowest marks leaving first. Where it is in that journey is a
   number the caller hands over (`set`), so the plate has no clock of its
   own. It draws when that number changes and at no other time.

   A plate can also simply stand in one registration (`at`). A small one of
   those is set on a coarser screen, half the ruling and so a quarter of the
   marks, because fourteen hundred marks on a thumbnail are a grey tint and
   not marks at all.

   Canvas 2D and fillRect only. A mark's side and corner are whole canvas
   pixels and a canvas pixel is a whole number of device pixels, so every
   edge stays hard at any zoom. */

/** How many marks are on the travelling plate. About prints this number in
 *  the caption, so it has to stay the real count. */
export const MARKS = 1400

/** 1 is the full screen, MARKS marks. 2 is the coarse one: every
 *  registration at half the ruling. */
type Screen = 1 | 2
/** A standing plate narrower than this many CSS pixels is set coarse. It
 *  is the size the eye sees that decides, not the pixels behind it. */
const COARSE_BELOW = 280

/** Of the way from one registration to the next, the share at each end
 *  where the plate rests in a finished one. About hands the rows over a
 *  tenth closer together than they are set (PACE there), so with this a
 *  registration stands complete for half a row of scrolling, which is
 *  longer than one turn of a mouse wheel: nobody steps over it. (about.css
 *  keeps the plate still for the journeys by these two numbers.) */
const REST = 0.28
/** A mark's journey takes SPAN of a transition and starts up to LEAD into
 *  it; the higher the mark sits, the later it leaves. LEAD + SPAN is 1. */
const LEAD = 0.46
const SPAN = 0.54
/** Marks are paired band by band from the base, and shuffled sideways
 *  inside a band of this many, so each one keeps its height, more or less,
 *  and crosses the sheet to its new place. */
const BAND = 140

type Slot = {
  /** Centre, in canvas pixels. */
  x: number
  y: number
  side: number
  alpha: number
}

type Field = {
  /** One array per registration, indexed by mark. */
  x: Float32Array[]
  y: Float32Array[]
  s: Float32Array[]
  a: Float32Array[]
  /** One array per transition: when each mark sets off. */
  lead: Float32Array[]
}

// 2x2 ordered thresholds, as in lib/halftone.ts: which way a fractional
// side rounds follows this pattern, so tone stays even without a soft edge.
const ORDER = [0.125, 0.625, 0.875, 0.375]

/** A slot whose square of `side` has its corner at the whole pixel (x, y). */
const at = (x: number, y: number, side: number, alpha: number): Slot => ({
  x: x + side / 2,
  y: y + side / 2,
  side,
  alpha,
})

/* 0. Twenty ruled rows of seventy. The ink thins and fades along the
      diagonal, as a rule does when the roller runs dry. */
function ruledRows(S: number, pad: number, screen: Screen): Slot[] {
  const COLS = 70 / screen
  const ROWS = 20 / screen
  const inner = S - pad * 2
  const px = Math.max(2, Math.floor(inner / COLS))
  const py = Math.max(2, Math.floor(inner / ROWS))
  const full = Math.max(1, Math.round(px / 2))
  const left = Math.floor((S - ((COLS - 1) * px + full)) / 2)
  const top = Math.floor((S - ((ROWS - 1) * py + full)) / 2)
  const slots: Slot[] = []
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const across = i / (COLS - 1)
      const down = j / (ROWS - 1)
      const ink = 1 - smoothstep(0.08, 0.92, (across * 0.9 + down * 0.44) / 1.34)
      const exact = full * (0.25 + 0.75 * ink)
      let side = Math.floor(exact)
      if (exact - side > ORDER[(i & 1) | ((j & 1) << 1)]) side++
      side = Math.max(1, side)
      // Thinner marks stay centred on the line their row is ruled on.
      const inset = (full - side) >> 1
      slots.push(
        at(left + i * px + inset, top + j * py + inset, side, 0.1 + 0.9 * ink),
      )
    }
  }
  return slots
}

/* 1. A sphere in halftone: a square lattice, each mark sized by the light
      that falls on it. The lit side prints heavy; the far limb is a single
      pixel a cell. */
function halftoneBall(S: number, pad: number, screen: Screen): Slot[] {
  const count = MARKS / (screen * screen)
  // The `count` cells nearest the centre make a disc this many across.
  const across = Math.round(2 * Math.sqrt(count / Math.PI)) + 1
  const cell = Math.max(2, Math.floor((S - pad * 2) / across))
  const mid = Math.round(S / 2)
  const reach = Math.ceil(across / 2) + 1
  const cells: { i: number; j: number; d: number }[] = []
  for (let j = -reach; j < reach; j++) {
    for (let i = -reach; i < reach; i++) {
      cells.push({ i, j, d: (i + 0.5) ** 2 + (j + 0.5) ** 2 })
    }
  }
  cells.sort((p, q) => p.d - q.d || p.j - q.j || p.i - q.i)
  cells.length = count
  const radius = Math.sqrt(cells[count - 1].d) + 0.5
  // Light from the upper left, a little toward the viewer.
  const lx = -0.5
  const ly = -0.6
  const lz = 0.624
  return cells.map(({ i, j }) => {
    const nx = (i + 0.5) / radius
    const ny = (j + 0.5) / radius
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
    const light = Math.max(0, nx * lx + ny * ly + nz * lz)
    const cover = 0.012 + 0.36 * Math.pow(light, 1.9)
    const exact = cell * Math.sqrt(cover)
    let side = Math.floor(exact)
    const rest = (exact * exact - side * side) / (2 * side + 1)
    if (rest > ORDER[(i & 1) | ((j & 1) << 1)]) side++
    side = clamp(side, 1, cell - 1)
    const inset = (cell - side) >> 1
    return at(mid + i * cell + inset, mid + j * cell + inset, side, 1)
  })
}

/* 2. A solid core, its marks set edge to edge, and twelve rings round it,
      each a little fainter than the one inside. */
function ringsAndCore(S: number, pad: number, screen: Screen): Slot[] {
  const count = MARKS / (screen * screen)
  const RINGS = 12 / screen
  const mid = Math.round(S / 2)
  const core = Math.max(1, Math.round(S * 0.0072 * screen))
  const reach = 11.2 / screen
  const span = Math.ceil(reach)
  const slots: Slot[] = []
  for (let j = -span; j < span; j++) {
    for (let i = -span; i < span; i++) {
      if ((i + 0.5) ** 2 + (j + 0.5) ** 2 > reach * reach) continue
      slots.push(at(mid + i * core, mid + j * core, core, 1))
    }
  }
  // The rest go round the rings, spaced alike on every one, so a ring's
  // share is in proportion to its radius.
  const rest = count - slots.length
  const inner = reach * core + S * 0.06
  const outer = S / 2 - pad - core
  const radii = Array.from(
    { length: RINGS },
    (_, k) => inner + ((outer - inner) * k) / (RINGS - 1),
  )
  const sum = radii.reduce((total, r) => total + r, 0)
  const counts = radii.map((r) => Math.floor((rest * r) / sum))
  let spare = rest - counts.reduce((total, n) => total + n, 0)
  for (let k = RINGS - 1; spare > 0; k = (k + RINGS - 1) % RINGS, spare--) {
    counts[k]++
  }
  radii.forEach((r, k) => {
    const out = k / (RINGS - 1)
    const side = Math.max(1, Math.round(core * (1.04 - 0.4 * out)))
    const alpha = 1 - 0.72 * Math.pow(out, 0.8)
    for (let n = 0; n < counts[k]; n++) {
      // Alternate rings start half a step round, so no spoke forms.
      const turn = ((n + (k % 2) / 2) / counts[k]) * Math.PI * 2 - Math.PI / 2
      slots.push({
        x: mid + Math.cos(turn) * r,
        y: mid + Math.sin(turn) * r,
        side,
        alpha,
      })
    }
  })
  return slots
}

/* 3. A register target: a faint grid of eight cells, a crosshair through
      it, a diamond a quarter of the way out, and a solid one where the
      lines cross. Lines hold marks by their length, not their area, so the
      coarse screen rules them at a quarter of the steps, and a grid of four
      cells so that a cell is still more than its corners.

      The target is ruled to the plate, not to a whole even step: sixty-four
      of those leave it at two thirds of the sheet on most screens, beside
      a ball and rings that fill it. So it is the cell that is a whole
      number of pixels, a multiple of four, which keeps a step within half
      a pixel of a whole one; and the steps inside a cell fall on the
      nearest pixel, mirrored about the cell's middle. Every cell is then
      set alike, the dots keep an even beat, and the diamond climbs and
      descends by the same stairs. */
function registerTarget(S: number, pad: number, screen: Screen): Slot[] {
  const STEPS = 64 / (screen * screen)
  const CELL = (STEPS * screen) / 8
  const CELLS = STEPS / CELL
  const HALF = STEPS / 2
  // The crosshair is set at half steps, so a cell is counted in those.
  const HALVES = CELL * 2
  const inner = S - pad * 2
  const side = Math.max(1, Math.round(inner / (STEPS + 1) / 3))
  const cell = Math.max(HALVES, Math.floor((inner - side) / CELLS) & ~3)
  const origin = Math.floor((S - (CELLS * cell + side)) / 2)
  /** The pixel a step falls on; `u` may be a half step. */
  const place = (u: number) => {
    const halves = Math.round(u * 2)
    const whole = Math.floor(halves / HALVES)
    const part = halves - whole * HALVES
    const near = Math.min(part, HALVES - part)
    const off = Math.floor((near * cell) / HALVES + 0.5)
    return origin + whole * cell + (part === near ? off : cell - off)
  }
  const slots: Slot[] = []
  const put = (u: number, v: number, alpha: number) =>
    slots.push(at(place(u), place(v), side, alpha))
  const FAINT = 0.3
  for (let line = 0; line <= STEPS; line += CELL) {
    const alpha = line === HALF ? 1 : FAINT
    for (let n = 0; n <= STEPS; n++) {
      put(n, line, n === HALF ? 1 : alpha)
      // A crossing belongs to the horizontal line; it is not set twice.
      if (n % CELL) put(line, n, alpha)
    }
  }
  // The crosshair is set at half the step, so it reads as a firm line.
  for (let n = 0; n < STEPS; n++) {
    put(n + 0.5, HALF, 1)
    put(HALF, n + 0.5, 1)
  }
  const reach = STEPS / 4
  for (let n = 0; n < reach * 2; n++) {
    const t = n / 2
    put(HALF + t, HALF - reach + t, 1)
    put(HALF + reach - t, HALF + t, 1)
    put(HALF - t, HALF + reach - t, 1)
    put(HALF - reach + t, HALF - t, 1)
  }
  // The solid centre, its marks set edge to edge.
  const centre: Slot[] = []
  const middle = place(HALF)
  const size = 4 / screen
  for (let j = -size; j <= size; j++) {
    for (let i = -size; i <= size; i++) {
      if (Math.abs(i) + Math.abs(j) > size) continue
      centre.push(at(middle + i * side, middle + j * side, side, 1))
    }
  }
  if (screen > 1) return slots.concat(centre)
  // On the full screen the plate has to come to MARKS exactly. The lines
  // leave fifty-five for the centre's forty-one places; the few over stand
  // on top of it: still marks, still counted.
  for (let n = 0; slots.length < MARKS; n++) {
    slots.push({ ...centre[n % centre.length] })
  }
  return slots
}

const REGISTRATIONS = [ruledRows, halftoneBall, ringsAndCore, registerTarget]
/** The last registration; `set` takes 0 to this. */
export const LAST = REGISTRATIONS.length - 1

/** Clear of the crop marks: the margin every registration keeps. */
const margin = (side: number) => Math.round(side * 0.03)

/** All four registrations on the full screen, for a square canvas `side`
 *  pixels across, with every mark given its place in each. */
function buildField(side: number): Field {
  const random = seeded(MARKS)
  const field: Field = { x: [], y: [], s: [], a: [], lead: [] }
  REGISTRATIONS.forEach((make, k) => {
    const slots = make(side, margin(side), 1)
    // Mark 0 is the lowest on the sheet. A mark keeps its rank from one
    // registration to the next, which is what makes the sheet re-set from
    // the base upward instead of exploding.
    const order = slots
      .map((_, n) => n)
      .sort((p, q) => slots[q].y - slots[p].y || slots[p].x - slots[q].x)
    if (k > 0) {
      for (let start = 0; start < MARKS; start += BAND) {
        const end = Math.min(MARKS, start + BAND)
        for (let n = end - 1; n > start; n--) {
          const swap = start + Math.floor(random() * (n - start + 1))
          const held = order[n]
          order[n] = order[swap]
          order[swap] = held
        }
      }
    }
    const x = new Float32Array(MARKS)
    const y = new Float32Array(MARKS)
    const s = new Float32Array(MARKS)
    const a = new Float32Array(MARKS)
    order.forEach((slot, mark) => {
      x[mark] = slots[slot].x
      y[mark] = slots[slot].y
      s[mark] = slots[slot].side
      a[mark] = slots[slot].alpha
    })
    field.x.push(x)
    field.y.push(y)
    field.s.push(s)
    field.a.push(a)
  })
  for (let k = 0; k < LAST; k++) {
    const lead = new Float32Array(MARKS)
    for (let mark = 0; mark < MARKS; mark++) {
      lead[mark] = LEAD * (0.8 * (mark / (MARKS - 1)) + 0.2 * random())
    }
    field.lead.push(lead)
  }
  return field
}

// Sixteen steps of tone are plenty, and keep the state changes few.
const tone = (alpha: number) => Math.round(alpha * 16) / 16

/** Draw the travelling plate at `f`: a whole number is a finished
 *  registration, anything between two is the marks on their way. */
function drawField(ctx: CanvasRenderingContext2D, field: Field, f: number) {
  const from = Math.min(Math.floor(f), LAST - 1)
  const through = clamp((f - from - REST) / (1 - REST * 2), 0, 1)
  const { x, y, s, a } = field
  const x0 = x[from]
  const y0 = y[from]
  const s0 = s[from]
  const a0 = a[from]
  const x1 = x[from + 1]
  const y1 = y[from + 1]
  const s1 = s[from + 1]
  const a1 = a[from + 1]
  const lead = field.lead[from]
  let alpha = -1
  for (let mark = 0; mark < MARKS; mark++) {
    const t =
      through <= 0
        ? 0
        : through >= 1
          ? 1
          : smoothstep(lead[mark], lead[mark] + SPAN, through)
    const side = Math.max(1, Math.round(s0[mark] + (s1[mark] - s0[mark]) * t))
    const next = tone(a0[mark] + (a1[mark] - a0[mark]) * t)
    if (next !== alpha) ctx.globalAlpha = alpha = next
    ctx.fillRect(
      Math.round(x0[mark] + (x1[mark] - x0[mark]) * t - side / 2),
      Math.round(y0[mark] + (y1[mark] - y0[mark]) * t - side / 2),
      side,
      side,
    )
  }
}

/** Draw a standing plate: one registration, every mark in its place. */
function drawSlots(ctx: CanvasRenderingContext2D, slots: Slot[]) {
  let alpha = -1
  for (const slot of slots) {
    const next = tone(slot.alpha)
    if (next !== alpha) ctx.globalAlpha = alpha = next
    ctx.fillRect(
      Math.round(slot.x - slot.side / 2),
      Math.round(slot.y - slot.side / 2),
      slot.side,
      slot.side,
    )
  }
}

export type MarksFieldHandle = {
  /** Show the plate at `f`, from 0 to LAST. Whole numbers are the
   *  registrations; between two the marks are in transit. Costs nothing
   *  when `f` has not changed or the plate is off screen. */
  set: (f: number) => void
}

/** The plate itself: a square canvas that fills its parent's width. Give
 *  it `at` and it stands in that registration; leave `at` out, take the
 *  ref, and drive it with `set`. Purely illustrative, so it is hidden from
 *  assistive technology. */
export const MarksField = forwardRef<MarksFieldHandle, { at?: number }>(
  function MarksField({ at: standing }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const travels = standing === undefined
    const wanted = useRef(standing ?? 0)
    const repaint = useRef<() => void>(() => {})

    useImperativeHandle(
      ref,
      () => ({
        set(f) {
          const next = clamp(f, 0, LAST)
          if (next === wanted.current) return
          wanted.current = next
          repaint.current()
        },
      }),
      [],
    )

    useEffect(() => {
      const canvas = canvasRef.current
      const box = canvas?.parentElement
      const ctx = canvas?.getContext('2d')
      if (!canvas || !box || !ctx) return
      if (!travels) wanted.current = clamp(Math.round(standing), 0, LAST)

      let size = 0
      let ink = ''
      let field: Field | null = null
      let visible = false
      let drawn = NaN

      const paint = () => {
        if (!visible) return
        const width = box.clientWidth
        if (width < 8) return
        // One canvas pixel is a whole number of device pixels, and never
        // more than two canvas pixels to a CSS pixel.
        const dpr = window.devicePixelRatio || 1
        const ratio = dpr <= 2 ? dpr : dpr / Math.ceil(dpr / 2)
        const side = Math.floor(width * ratio)
        if (side !== size) {
          size = side
          canvas.width = canvas.height = side
          canvas.style.width = canvas.style.height = `${side / ratio}px`
          // The ink is the plate's CSS colour, read once a size.
          ink = getComputedStyle(canvas).color
          field = null
          drawn = NaN
        }
        if (drawn === wanted.current) return
        drawn = wanted.current
        ctx.globalAlpha = 1
        ctx.clearRect(0, 0, side, side)
        ctx.fillStyle = ink
        if (travels) {
          field ??= buildField(side)
          drawField(ctx, field, drawn)
        } else {
          const screen: Screen = width < COARSE_BELOW ? 2 : 1
          drawSlots(ctx, REGISTRATIONS[drawn](side, margin(side), screen))
        }
      }
      repaint.current = paint

      // Nothing is built or drawn until the plate is about to be seen.
      // (Entries can come several at a time; the newest is the true one.)
      const io = new IntersectionObserver(
        (entries) => {
          visible = entries[entries.length - 1].isIntersecting
          paint()
        },
        { rootMargin: '25% 0px' },
      )
      io.observe(box)
      const ro = new ResizeObserver(paint)
      ro.observe(box)
      // A zoom changes the pixel ratio without resizing the box.
      window.addEventListener('resize', paint)
      return () => {
        repaint.current = () => {}
        io.disconnect()
        ro.disconnect()
        window.removeEventListener('resize', paint)
      }
    }, [travels, standing])

    return <canvas ref={canvasRef} className="marks-field" aria-hidden="true" />
  },
)
