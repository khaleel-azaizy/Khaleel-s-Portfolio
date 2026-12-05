/* The kit behind the running figures (components/Figure.tsx).

   A figure is a small simulation of what a project is about, drawn on a
   16:9 plate in the page's own marks: bone squares and hairlines on black.
   Nothing here is soft. Every square and every straight rule is snapped to
   whole device pixels, so a plate stays as sharp as the type around it, and
   nothing is drawn with a gradient, a blur or a transparency.

   A figure never prints a number. It is a diagram of an idea, not output
   from the project, and its caption says so. */

export const BONE = '#e8e6e1'
export const ASH = '#8f8f8f'
/** The one tone that is not a page token: halfway between ash and rule,
 *  for structure that should sit back without going as quiet as a rule. */
export const DIM = '#5c5c5c'
export const RULE = '#2a2a2a'
export const VOID = '#000'

/** Simulations advance in fixed steps of this many seconds, whatever the
 *  display's refresh rate, so a seeded figure plays the same everywhere. */
export const TICK = 1 / 120
/** Seconds as a whole number of steps. */
export const ticks = (seconds: number) => Math.round(seconds / TICK)

export type Plate = {
  /** Size in CSS pixels. */
  w: number
  h: number
  /** A phone-sized plate: figures halve what they draw. */
  small: boolean
  /** Backing-store pixels per CSS pixel (the device ratio, capped at 2). */
  scale: number
}

export type Sim = {
  /** Advance the model by one TICK. Answers whether the picture changed,
   *  so a figure that is holding still is not printed again. */
  step(): boolean
  draw(pen: Pen): void
  /** Jump to a resting frame worth looking at on its own. This is all that
   *  is ever drawn when motion is not welcome. */
  settle(): void
  /** How many steps from now are certain to change nothing: the figure is
   *  holding a finished frame. The press stops its loop for that long
   *  instead of counting them off sixty times a second. */
  rest?(): number
}

export type FigureSpec = {
  /** Printed beside the figure number: how to read the plate. */
  legend: string
  /** One line for readers who cannot see the plate. */
  alt: string
  /** Chosen so the first round is a good one. */
  seed: number
  make(plate: Plate, rand: () => number): Sim
}

/** The margin every plate keeps clear inside its crop marks. */
export const margin = (plate: Plate) =>
  plate.small ? 14 : Math.round(plate.w * 0.045)

/** The width the figures were drawn at: the dialog's plate on a laptop. */
const DRAWN = 506

/** A length given for a plate DRAWN wide, kept in proportion on any other,
 *  so a figure is the same picture on a phone and on a tablet held upright. */
export const scaled = (plate: Plate, px: number) => (px * plate.w) / DRAWN

/** The same, on whole pixels, for anything that has to stay sharp. `least`
 *  is the size below which it stops reading. */
export const sized = (plate: Plate, px: number, least = 1) =>
  Math.max(least, Math.round(scaled(plate, px)))

/** The odd size at or just under `n`. A mark with one middle pixel can sit
 *  dead centre on a hairline, or inside crop marks; an even one cannot. */
export const odd = (n: number) => (n - 1) | 1

/* The site's two timing curves (--ease and --ease-cut in base.css), solved
   here so anything that glides on a plate glides the way the page does. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const slope = (3 * ax * t + 2 * bx) * t + cx
      if (Math.abs(slope) < 1e-5) break
      t -= (((ax * t + bx) * t + cx) * t - x) / slope
    }
    return ((ay * t + by) * t + cy) * t
  }
}
export const ease = bezier(0.2, 0.7, 0.1, 1)
export const easeCut = bezier(0.76, 0, 0.24, 1)

/** A draw from the normal distribution, out of a seeded source. */
export const normal = (rand: () => number) =>
  Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())

/** Everything a figure draws with. Coordinates are CSS pixels. */
export type Pen = ReturnType<typeof createPen>

export function createPen(ctx: CanvasRenderingContext2D, plate: Plate) {
  const k = plate.scale
  const snap = (v: number) => Math.round(v * k) / k
  /** One hairline: a whole number of device pixels, as near 1px as that
   *  allows. */
  const hair = Math.max(1, Math.round(k)) / k
  const rect = (x: number, y: number, w: number, h: number) => {
    const x0 = snap(x)
    const y0 = snap(y)
    ctx.fillRect(
      x0,
      y0,
      Math.max(1 / k, snap(x + w) - x0),
      Math.max(1 / k, snap(y + h) - y0),
    )
  }
  return {
    ctx,
    hair,
    snap,
    ink(color: string) {
      ctx.fillStyle = color
      ctx.strokeStyle = color
    },
    /** A fresh black plate. */
    clear() {
      ctx.fillStyle = VOID
      ctx.fillRect(0, 0, plate.w, plate.h)
    },
    rect,
    /** A solid square about its centre: the page's mark. */
    sq(cx: number, cy: number, side: number) {
      const s = Math.max(1 / k, snap(side))
      ctx.fillRect(snap(cx - s / 2), snap(cy - s / 2), s, s)
    },
    /** The outline of a rectangle, one hairline thick, drawn inside it. */
    box(x: number, y: number, w: number, h: number) {
      rect(x, y, w, hair)
      rect(x, y + h - hair, w, hair)
      rect(x, y + hair, hair, h - 2 * hair)
      rect(x + w - hair, y + hair, hair, h - 2 * hair)
    },
    /** An open square about its centre. */
    ring(cx: number, cy: number, side: number) {
      const s = snap(side)
      const x = snap(cx - s / 2)
      const y = snap(cy - s / 2)
      ctx.fillRect(x, y, s, hair)
      ctx.fillRect(x, y + s - hair, s, hair)
      ctx.fillRect(x, y + hair, hair, s - 2 * hair)
      ctx.fillRect(x + s - hair, y + hair, hair, s - 2 * hair)
    },
    /** Horizontal and vertical hairlines. */
    h(x0: number, x1: number, y: number) {
      rect(x0, y, x1 - x0, hair)
    },
    v(x: number, y0: number, y1: number) {
      rect(x, y0, hair, y1 - y0)
    },
    /** A horizontal hairline in dashes, `on` long and `off` apart. */
    dash(x0: number, x1: number, y: number, on: number, off: number) {
      for (let x = x0; x < x1; x += on + off)
        rect(x, y, Math.min(on, x1 - x), hair)
    },
    /** A hairline through `points` (x, y, x, y, ...), for the few lines
     *  that cannot be straight. */
    line(points: ArrayLike<number>, count = points.length >> 1) {
      if (count < 2) return
      ctx.lineWidth = hair
      ctx.lineJoin = 'miter'
      ctx.beginPath()
      ctx.moveTo(points[0], points[1])
      for (let i = 1; i < count; i++) ctx.lineTo(points[i * 2], points[i * 2 + 1])
      ctx.stroke()
    },
    /** Loose hairline segments (x0, y0, x1, y1, ...) in one stroke. */
    segments(points: ArrayLike<number>, count = points.length >> 2) {
      ctx.lineWidth = hair
      ctx.beginPath()
      for (let i = 0; i < count; i++) {
        ctx.moveTo(points[i * 4], points[i * 4 + 1])
        ctx.lineTo(points[i * 4 + 2], points[i * 4 + 3])
      }
      ctx.stroke()
    },
    /** The upper half of an ellipse, as a hairline from one foot to the
     *  other. */
    arch(cx: number, base: number, rx: number, ry: number) {
      ctx.lineWidth = hair
      ctx.beginPath()
      ctx.ellipse(cx, base, rx, ry, 0, Math.PI, 0)
      ctx.stroke()
    },
  }
}

/** Marching squares over a `cols` by `rows` lattice of samples. Calls `seg`
 *  once for every piece of the contour at `level`, in lattice units. Two
 *  figures use it: the map's contour lines and the classifier's boundary. */
export function contour(
  field: ArrayLike<number>,
  cols: number,
  rows: number,
  level: number,
  seg: (x0: number, y0: number, x1: number, y1: number) => void,
) {
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = field[j * cols + i]
      const b = field[j * cols + i + 1]
      const c = field[(j + 1) * cols + i + 1]
      const d = field[(j + 1) * cols + i]
      const code =
        (a > level ? 1 : 0) |
        (b > level ? 2 : 0) |
        (c > level ? 4 : 0) |
        (d > level ? 8 : 0)
      if (code === 0 || code === 15) continue
      // Where the level crosses each edge of the cell.
      const top = i + (level - a) / (b - a)
      const right = j + (level - b) / (c - b)
      const bottom = i + (level - d) / (c - d)
      const left = j + (level - a) / (d - a)
      switch (code) {
        case 1:
        case 14:
          seg(i, left, top, j)
          break
        case 2:
        case 13:
          seg(top, j, i + 1, right)
          break
        case 3:
        case 12:
          seg(i, left, i + 1, right)
          break
        case 4:
        case 11:
          seg(i + 1, right, bottom, j + 1)
          break
        case 6:
        case 9:
          seg(top, j, bottom, j + 1)
          break
        case 7:
        case 8:
          seg(i, left, bottom, j + 1)
          break
        case 5:
          seg(i, left, top, j)
          seg(i + 1, right, bottom, j + 1)
          break
        default:
          seg(top, j, i + 1, right)
          seg(i, left, bottom, j + 1)
      }
    }
  }
}
