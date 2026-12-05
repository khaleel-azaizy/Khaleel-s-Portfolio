import {
  ASH,
  BONE,
  DIM,
  RULE,
  margin,
  normal,
  sized,
  ticks,
  type FigureSpec,
} from './kit'

/* 09, NLP Final Project.

   A sentence going through one layer of attention, then being classified.
   Each box is a token. The two squares at the head of the line are the
   page's own mark, here doing the job of the label: left or right, one of
   two classes.

   Every token takes a turn. On its turn it is inked solid and arcs spring
   from it to the tokens it attends to, heavier for more attention; the
   weights are real scaled dot-product attention over seeded vectors, a
   softmax across the rest of the line. What each token receives piles up
   beneath it, from the ground line upward. When the line has been read the
   label looks over all of it, weighted by those piles, and one of its two
   squares is inked. Then a new sentence is set. */

const SIZE = 8 // numbers in a token's vector
const SHARP = 2.4 // how decided the attention is
const TYPE = 5 // steps to set one token
const DWELL = ticks(0.56) // a token's turn
const STAGGER = 5 // steps between one arc and the next, lighter one
const POOL = ticks(1.2) // the label reading the line
const HOLD = ticks(2.6)
const WIPE = 3 // steps to take one token off again

export const attention: FigureSpec = {
  legend: 'Tokens attend, then one label is set',
  alt: 'A line of boxes, one for each token of a sentence, led by two small squares. One token at a time is filled in and arcs rise from it to the tokens it attends to, while columns of squares grow under the tokens that receive the most attention. At the end arcs fan from the two squares over the whole line and one of the two is filled: the label.',
  seed: 9,
  make(plate, rand) {
    const { w, h, small } = plate
    const edge = margin(plate)
    const count = small ? 7 : 11
    const tall = sized(plate, 12, 9)
    const gap = sized(plate, 7, 5)
    const top = Math.round(h * 0.6) // the top of the line of tokens
    const ground = h - edge
    const foot = top - 3 // where arcs stand
    const reach = (w - 2 * edge) / 2
    const lift = foot - edge - 2

    // The label: two squares, as the page sets them.
    const markGap = Math.round(tall / 2)
    const markW = tall * 2 + markGap
    const markX = edge + markW / 2
    const lineFrom = edge + markW + sized(plate, 16, 10)
    const measure = w - edge - lineFrom

    // What a token receives is stacked in squares under it.
    const unit = sized(plate, 4, 3)
    const rise = sized(plate, 7, 5)
    const most = Math.floor((ground - top - tall - sized(plate, 12, 8)) / rise)

    const lefts = new Float32Array(count)
    const widths = new Float32Array(count)
    const mids = new Float32Array(count)
    const vectors = new Float64Array(count * SIZE)
    const heed = new Float32Array(count * count) // attention, row to column
    const order = new Uint8Array(count * count) // each row's columns, most first
    const received = new Float32Array(count)
    const query = new Float64Array(SIZE)
    const key = new Float64Array(SIZE)
    const asks = new Float64Array(SIZE * SIZE)
    const answers = new Float64Array(SIZE * SIZE)
    const verdict = new Float64Array(SIZE)

    let typed = 0
    let turn = -1 // the token whose turn it is
    let label = -1 // 0 or 1 once decided
    let clock = 0
    let phase: 'type' | 'read' | 'pool' | 'hold' | 'wipe' = 'type'

    // A new sentence: words of different lengths set to the measure, a
    // vector for each, and the two projections attention is made from.
    const compose = () => {
      let letters = 0
      for (let i = 0; i < count; i++) {
        widths[i] = 2 + Math.floor(rand() * 7)
        letters += widths[i]
      }
      const em = (measure - (count - 1) * gap) / letters
      let x = lineFrom
      for (let i = 0; i < count; i++) {
        const right = x + widths[i] * em
        lefts[i] = Math.round(x)
        widths[i] = Math.round(right) - lefts[i]
        mids[i] = lefts[i] + widths[i] / 2
        x = right + gap
      }
      for (let k = 0; k < vectors.length; k++) vectors[k] = normal(rand)
      for (let k = 0; k < asks.length; k++) {
        asks[k] = normal(rand)
        answers[k] = normal(rand)
      }
      for (let k = 0; k < SIZE; k++) verdict[k] = normal(rand)

      for (let i = 0; i < count; i++) {
        for (let k = 0; k < SIZE; k++) {
          query[k] = 0
          for (let d = 0; d < SIZE; d++)
            query[k] += asks[k * SIZE + d] * vectors[i * SIZE + d]
        }
        let total = 0
        for (let j = 0; j < count; j++) {
          let score = 0
          for (let k = 0; k < SIZE; k++) {
            key[k] = 0
            for (let d = 0; d < SIZE; d++)
              key[k] += answers[k * SIZE + d] * vectors[j * SIZE + d]
            score += query[k] * key[k]
          }
          // A token does not attend to itself here; the rest share it.
          const weight = i === j ? 0 : Math.exp((SHARP * score) / SIZE / Math.sqrt(SIZE))
          heed[i * count + j] = weight
          total += weight
        }
        for (let j = 0; j < count; j++) heed[i * count + j] /= total
        const row = Array.from({ length: count }, (_, j) => j).sort(
          (a, b) => heed[i * count + b] - heed[i * count + a],
        )
        order.set(row, i * count)
      }
      received.fill(0)
      turn = -1
      label = -1
    }
    const take = (i: number) => {
      turn = i
      for (let j = 0; j < count; j++) received[j] += heed[i * count + j]
    }
    // The label: the line's vectors, weighted by what each received, set
    // against one more seeded vector.
    const decide = () => {
      let sum = 0
      for (let j = 0; j < count; j++)
        for (let k = 0; k < SIZE; k++)
          sum += received[j] * vectors[j * SIZE + k] * verdict[k]
      label = sum > 0 ? 1 : 0
    }
    // The plate opens with its first sentence already set: a frame worth
    // holding before anything moves. Later sentences are set in view.
    compose()
    typed = count
    clock = count * TYPE

    const step = () => {
      clock++
      if (phase === 'type') {
        if (clock % TYPE) return false
        if (typed < count) {
          typed++
          return true
        }
        if (clock < (count + 4) * TYPE) return false
        phase = 'read'
        clock = 0
        take(0)
        return true
      }
      if (phase === 'read') {
        if (clock < DWELL) return clock % STAGGER === 0 && clock <= STAGGER * 3
        clock = 0
        if (turn + 1 < count) take(turn + 1)
        else {
          turn = -1
          phase = 'pool'
        }
        return true
      }
      if (phase === 'pool') {
        if (clock < POOL) return false
        decide()
        phase = 'hold'
        clock = 0
        return true
      }
      if (phase === 'hold') {
        if (clock < HOLD) return false
        phase = 'wipe'
        clock = 0
        return true
      }
      if (clock % WIPE) return false
      if (typed > 0) typed--
      else {
        compose()
        phase = 'type'
        clock = 0
      }
      return true
    }

    const tones = [BONE, ASH, DIM, DIM]
    return {
      step,
      settle() {
        typed = count
        for (let i = 0; i < count; i++) take(i)
        turn = -1
        decide()
        phase = 'hold'
      },
      // Still for the rest of a token's turn once its arcs are up, while
      // the label reads, and while the finished line is held.
      rest: () =>
        phase === 'read'
          ? clock >= STAGGER * 3
            ? DWELL - 1 - clock
            : 0
          : phase === 'pool'
            ? POOL - 1 - clock
            : phase === 'hold'
              ? HOLD - 1 - clock
              : 0,
      draw(pen) {
        pen.clear()
        pen.ink(RULE)
        pen.h(edge, w - edge, ground)

        const arch = (from: number, to: number) => {
          const half = Math.abs(to - from) / 2
          pen.arch(
            (from + to) / 2,
            foot,
            half,
            Math.min(half, lift * (half / reach) ** 0.62),
          )
        }
        const reading = phase === 'read' && turn >= 0
        const pooled = phase === 'pool' || phase === 'hold'
        const settled = phase !== 'type' && phase !== 'wipe'

        // What each token has received so far.
        if (settled) {
          pen.ink(ASH)
          for (let j = 0; j < count; j++) {
            const stack = Math.min(most, Math.round((received[j] * most) / 2.6))
            for (let k = 0; k < stack; k++)
              pen.sq(mids[j], ground - 3 - unit / 2 - k * rise, unit)
          }
        }

        // Arcs, lightest first so the heaviest lies on top.
        if (reading) {
          const up = Math.min(3, Math.floor(clock / STAGGER))
          for (let rank = up; rank >= 0; rank--) {
            const j = order[turn * count + rank]
            const weight = heed[turn * count + j]
            if (rank > 0 && weight < 0.07) continue
            pen.ink(tones[rank])
            arch(mids[turn], mids[j])
          }
        } else if (pooled) {
          // The label looks over the whole line: the most-attended tokens
          // get the heaviest arcs.
          const ranked = Array.from({ length: count }, (_, j) => j).sort(
            (a, b) => received[a] - received[b],
          )
          ranked.forEach((j, place) => {
            const fromTop = count - 1 - place
            pen.ink(fromTop < 2 ? BONE : fromTop < 5 ? ASH : DIM)
            arch(markX, mids[j])
          })
        }

        for (let i = 0; i < typed; i++) {
          if (reading && i === turn) {
            pen.ink(BONE)
            pen.rect(lefts[i], top, widths[i], tall)
            continue
          }
          const first = reading && i === order[turn * count]
          pen.ink(first ? BONE : DIM)
          pen.box(lefts[i], top, widths[i], tall)
        }

        for (let side = 0; side < 2; side++) {
          const x = edge + side * (tall + markGap)
          if (label === side) {
            pen.ink(BONE)
            pen.rect(x, top, tall, tall)
          } else {
            pen.ink(pooled && label < 0 ? BONE : DIM)
            pen.box(x, top, tall, tall)
          }
        }
      },
    }
  },
}
