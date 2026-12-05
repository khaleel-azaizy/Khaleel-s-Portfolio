import {
  BONE,
  DIM,
  VOID,
  contour,
  normal,
  scaled,
  sized,
  ticks,
  type FigureSpec,
} from './kit'

/* 05, Income Classifier.

   A small neural network learning to tell two kinds of point apart. Solid
   squares are one class, open squares the other. Behind them the whole
   plate is the network's opinion: a tint of dots, heavier the surer it is
   that a solid square belongs there, with a hairline where it cannot say.
   The network is real (two inputs, eight tanh units, one output) and it is
   trained here, by gradient descent, on the points you see. It starts with
   no opinion worth having; the line swings in, then bends to fit. When it
   has learned the sheet, a new one is dealt. */

const UNITS = 8
const PER_STEP = 3 // steps of the clock to one step of training
const RATE = 0.12
// Each update keeps most of the one before it, so the line sweeps instead
// of jittering.
const CARRY = 0.9
const ENOUGH = 0.07 // the loss at which the sheet counts as learned
const PATIENCE = 480 // and the most training steps it is given
const DEAL = ticks(0.5)
const HOLD = ticks(2.8)

/** Three sheets, dealt in turn: two crescents, a ring round a core, and
 *  four corners in opposite pairs. None can be split by a straight line.
 *  `along` runs 0..1 through each class in turn, so a crescent or a ring is
 *  covered evenly instead of in clumps. */
function place(sheet: number, i: number, along: number, rand: () => number) {
  const solid = i % 2 === 1
  let x: number
  let y: number
  if (sheet === 0) {
    const turn = along * Math.PI
    const side = solid ? -1 : 1
    x = side * (1.02 * Math.cos(turn) - 0.5)
    y = side * (0.76 * Math.sin(turn) - 0.22)
    x += normal(rand) * 0.09
    y += normal(rand) * 0.09
  } else if (sheet === 1) {
    const turn = (solid ? rand() : along) * Math.PI * 2
    const reach = solid ? 0.4 * Math.sqrt(rand()) : 1 + normal(rand) * 0.06
    x = reach * (solid ? 1.5 : 1.34) * Math.cos(turn)
    y = reach * (solid ? 1 : 0.78) * Math.sin(turn)
  } else {
    const left = i % 4 < 2
    x = (left ? -0.85 : 0.85) + normal(rand) * 0.24
    y = (left === solid ? -0.48 : 0.48) + normal(rand) * 0.17
  }
  return [x, y]
}

export const classifier: FigureSpec = {
  legend: 'A network learning one boundary',
  alt: 'Solid and open squares scattered in two groups that no straight line can separate. A tint of dots and a thin boundary line show what a small neural network currently believes; as it trains, the line bends until it parts the two groups.',
  seed: 5,
  make(plate, rand) {
    const { w, h, small } = plate
    const count = small ? 56 : 112
    const mark = sized(plate, 5, 4)
    // The network's units to pixels: the same scale both ways.
    const unit = (h / 2) * (small ? 0.8 : 0.84)
    const px = (x: number) => w / 2 + x * unit
    const py = (y: number) => h / 2 + y * unit

    // The opinion is sampled on a lattice twice as fine as the dots, which
    // is what the boundary is traced from.
    const pitch = Math.max(4.5, scaled(plate, 5.5))
    const cols = Math.floor(w / pitch / 2) * 2 + 1
    const rows = Math.floor(h / pitch / 2) * 2 + 1
    const left = (w - (cols - 1) * pitch) / 2
    const top = (h - (rows - 1) * pitch) / 2
    const field = new Float32Array(cols * rows)
    const heavy = sized(plate, 4, 3) // the largest dot

    const xs = new Float32Array(count)
    const ys = new Float32Array(count)
    // First layer (two weights and a bias to a unit), second layer, and
    // the last update made to each.
    const w1 = new Float64Array(UNITS * 3)
    const w2 = new Float64Array(UNITS + 1)
    const v1 = new Float64Array(UNITS * 3)
    const v2 = new Float64Array(UNITS + 1)
    const g1 = new Float64Array(UNITS * 3)
    const g2 = new Float64Array(UNITS + 1)
    const hidden = new Float64Array(UNITS)

    let sheet = 0
    let dealt = 0
    let trained = 0
    let clock = 0
    let phase: 'deal' | 'train' | 'hold' = 'deal'
    let stale = true // the field no longer matches the weights

    const forward = (x: number, y: number) => {
      let sum = w2[UNITS]
      for (let j = 0; j < UNITS; j++) {
        hidden[j] = Math.tanh(w1[j * 3] * x + w1[j * 3 + 1] * y + w1[j * 3 + 2])
        sum += w2[j] * hidden[j]
      }
      return 1 / (1 + Math.exp(-sum))
    }

    // New points, and a network that knows nothing about them.
    const deal = () => {
      for (let i = 0; i < count; i++) {
        const along = ((i >> 1) + rand()) / (count / 2)
        const [x, y] = place(sheet, i, along, rand)
        xs[i] = x
        ys[i] = y
      }
      for (let j = 0; j < UNITS; j++) {
        w1[j * 3] = (rand() * 2 - 1) * 2
        w1[j * 3 + 1] = (rand() * 2 - 1) * 2
        w1[j * 3 + 2] = (rand() * 2 - 1) * 0.3
        w2[j] = rand() * 2 - 1
      }
      w2[UNITS] = 0
      v1.fill(0)
      v2.fill(0)
      trained = 0
      stale = true
    }

    /** One step of gradient descent over every point. Returns the loss
     *  before the step. */
    const learn = () => {
      g1.fill(0)
      g2.fill(0)
      let loss = 0
      for (let i = 0; i < count; i++) {
        const target = i % 2
        const guess = forward(xs[i], ys[i])
        loss -= Math.log(Math.max(1e-9, target ? guess : 1 - guess))
        const slope = (guess - target) / count
        g2[UNITS] += slope
        for (let j = 0; j < UNITS; j++) {
          g2[j] += slope * hidden[j]
          const back = slope * w2[j] * (1 - hidden[j] * hidden[j])
          g1[j * 3] += back * xs[i]
          g1[j * 3 + 1] += back * ys[i]
          g1[j * 3 + 2] += back
        }
      }
      for (let k = 0; k < w1.length; k++) {
        v1[k] = CARRY * v1[k] - RATE * g1[k]
        w1[k] += v1[k]
      }
      for (let k = 0; k < w2.length; k++) {
        v2[k] = CARRY * v2[k] - RATE * g2[k]
        w2[k] += v2[k]
      }
      trained++
      stale = true
      return loss / count
    }

    const step = () => {
      clock++
      if (phase === 'deal') {
        const upTo = Math.min(count, Math.ceil((clock / DEAL) * count))
        const more = upTo !== dealt
        dealt = upTo
        if (clock >= DEAL + ticks(0.3)) {
          phase = 'train'
          clock = 0
          return true
        }
        return more
      }
      if (phase === 'train') {
        if (clock % PER_STEP) return false
        if (learn() < ENOUGH || trained >= PATIENCE) {
          phase = 'hold'
          clock = 0
        }
        return true
      }
      if (clock < HOLD) return false
      sheet = (sheet + 1) % 3
      deal()
      dealt = 0
      phase = 'deal'
      clock = 0
      return true
    }
    // The plate opens on its first sheet already dealt: a frame worth
    // holding before anything moves. Later sheets are dealt in view.
    deal()
    dealt = count
    clock = DEAL

    const lines: number[] = []
    return {
      step,
      settle() {
        dealt = count
        while (learn() >= ENOUGH && trained < PATIENCE);
        phase = 'hold'
      },
      rest: () => (phase === 'hold' ? HOLD - 1 - clock : 0),
      draw(pen) {
        pen.clear()
        if (phase !== 'deal') {
          if (stale) {
            for (let r = 0; r < rows; r++)
              for (let c = 0; c < cols; c++)
                field[r * cols + c] = forward(
                  (left + c * pitch - w / 2) / unit,
                  (top + r * pitch - h / 2) / unit,
                )
            lines.length = 0
            contour(field, cols, rows, 0.5, (x0, y0, x1, y1) =>
              lines.push(
                left + x0 * pitch,
                top + y0 * pitch,
                left + x1 * pitch,
                top + y1 * pitch,
              ),
            )
            stale = false
          }
          // The tint: a dot on every other sample, as heavy as the
          // network is sure.
          pen.ink(DIM)
          for (let r = 1; r < rows; r += 2) {
            for (let c = 1; c < cols; c += 2) {
              const side = pen.snap(field[r * cols + c] * heavy)
              if (side >= 1)
                pen.sq(left + c * pitch, top + r * pitch, side)
            }
          }
          pen.ink(BONE)
          pen.segments(lines)
        }
        // The points are knocked out of the tint, all of them, before any
        // is inked, so neighbours never cut into each other.
        pen.ink(VOID)
        for (let i = 0; i < dealt; i++) pen.sq(px(xs[i]), py(ys[i]), mark + 4)
        pen.ink(BONE)
        for (let i = 0; i < dealt; i++) {
          if (i % 2) pen.sq(px(xs[i]), py(ys[i]), mark)
          else pen.ring(px(xs[i]), py(ys[i]), mark + 1)
        }
      },
    }
  },
}
