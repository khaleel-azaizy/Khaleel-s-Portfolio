import {
  BONE,
  DIM,
  RULE,
  VOID,
  easeCut,
  margin,
  normal,
  odd,
  sized,
  ticks,
  type FigureSpec,
} from './kit'

/* 08, ML Lab.

   K-means, the algorithm itself, on a scatter of points. Three centres are
   dropped on three of the points. Every point is tied to its nearest centre
   by a hairline; every centre then steps to the middle of the points tied
   to it; the ties are drawn again. That is one round, and it repeats until
   a round changes nothing. Each centre leaves the path it took behind it.

   Where the centres settle depends on where they were dropped, so when the
   sheet is still they are dropped again, somewhere else, on the same
   points. It does not always end the same way. */

const CENTRES = 3
/** Where the groups of points lie, as parts of the plate's width and
 *  height. */
const GROUPS = [0.19, 0.3, 0.47, 0.24, 0.8, 0.36, 0.66, 0.74, 0.3, 0.73]
const ROUND = ticks(0.8)
const GLIDE = ticks(0.44) // the part of a round the centres spend moving
const FLASH = ticks(0.24) // how long a point shows it changed sides
const HOLD = ticks(2.8)

export const kmeans: FigureSpec = {
  legend: 'K-means, stepping until it settles',
  alt: 'A scatter of small squares in loose groups. Three centres are dropped among them. Each point is tied to its nearest centre by a thin line, the centres step to the middle of their points, and this repeats until nothing changes. Then the centres are dropped again somewhere else.',
  seed: 8,
  make(plate, rand) {
    const { w, h, small } = plate
    const edge = margin(plate)
    const count = small ? 50 : 100
    const dot = sized(plate, 4, 3)
    // A centre is a square inside crop marks, all of it on odd sizes so it
    // sits on one middle pixel: the mark, the mark once it has settled, the
    // crop marks round it, and the hole all three are knocked out of.
    const step = sized(plate, 2, 2)
    const core = odd(sized(plate, 5, 5))
    const full = core + 2 * step
    const ring = full + 2 * step
    const hole = ring + 4
    const stop = odd(sized(plate, 3, 3)) // a place a centre has been

    // The scatter: five loose groups round the sheet, each an ellipse of
    // its own size lying at its own angle. Five groups and three centres,
    // so some have to share, and which ones is not settled in advance.
    const xs = new Float32Array(count)
    const ys = new Float32Array(count)
    let made = 0
    for (let g = 0; g < GROUPS.length; g += 2) {
      const cx = w * (GROUPS[g] + (rand() - 0.5) * 0.08)
      const cy = h * (GROUPS[g + 1] + (rand() - 0.5) * 0.1)
      const turn = rand() * Math.PI
      const long = h * (0.085 + rand() * 0.05)
      const short = h * (0.05 + rand() * 0.03)
      const until = Math.round(((g / 2 + 1) * count) / (GROUPS.length / 2))
      while (made < until) {
        const a = normal(rand) * long
        const b = normal(rand) * short
        const x = cx + a * Math.cos(turn) - b * Math.sin(turn)
        const y = cy + a * Math.sin(turn) + b * Math.cos(turn)
        if (x < edge || x > w - edge || y < edge || y > h - edge) continue
        // On whole pixels, so every square is as sharp as the next.
        xs[made] = Math.round(x)
        ys[made] = Math.round(y)
        made++
      }
    }

    const owner = new Int8Array(count)
    const flipped = new Int32Array(count) // when each point last changed sides
    const at = new Float32Array(CENTRES * 2) // where each centre is
    const from = new Float32Array(CENTRES * 2)
    const to = new Float32Array(CENTRES * 2)
    const trails: number[][] = []
    const ties = new Float32Array(count * 4)
    let clock = 0
    let now = 0
    let phase: 'tie' | 'glide' | 'hold' = 'tie'

    // Tie every point to its nearest centre. Returns how many changed.
    const tie = () => {
      let changed = 0
      for (let i = 0; i < count; i++) {
        let best = 0
        let bestGap = Infinity
        for (let c = 0; c < CENTRES; c++) {
          const gap = (xs[i] - at[c * 2]) ** 2 + (ys[i] - at[c * 2 + 1]) ** 2
          if (gap < bestGap) {
            bestGap = gap
            best = c
          }
        }
        if (best !== owner[i]) {
          owner[i] = best
          flipped[i] = now
          changed++
        }
      }
      return changed
    }
    // Where each centre should be: the middle of its points. Returns
    // whether any of them has to move.
    const aim = () => {
      let moving = false
      for (let c = 0; c < CENTRES; c++) {
        let sx = 0
        let sy = 0
        let n = 0
        for (let i = 0; i < count; i++) {
          if (owner[i] !== c) continue
          sx += xs[i]
          sy += ys[i]
          n++
        }
        from[c * 2] = at[c * 2]
        from[c * 2 + 1] = at[c * 2 + 1]
        to[c * 2] = n ? sx / n : at[c * 2]
        to[c * 2 + 1] = n ? sy / n : at[c * 2 + 1]
        if (
          Math.abs(to[c * 2] - at[c * 2]) > 0.25 ||
          Math.abs(to[c * 2 + 1] - at[c * 2 + 1]) > 0.25
        )
          moving = true
      }
      return moving
    }
    const arrive = () => {
      for (let c = 0; c < CENTRES; c++) {
        trails[c].push(from[c * 2], from[c * 2 + 1])
        at[c * 2] = to[c * 2]
        at[c * 2 + 1] = to[c * 2 + 1]
      }
      tie()
    }
    // Drop the centres on three of the points, a fair way apart.
    const drop = () => {
      const picked: number[] = []
      for (let tries = 0; picked.length < CENTRES; tries++) {
        const i = Math.floor(rand() * count)
        const apart = picked.every(
          (j) => Math.hypot(xs[i] - xs[j], ys[i] - ys[j]) > (tries < 40 ? h * 0.22 : 1),
        )
        if (apart) picked.push(i)
      }
      picked.forEach((i, c) => {
        at[c * 2] = xs[i]
        at[c * 2 + 1] = ys[i]
        trails[c] = []
      })
      owner.fill(-1)
      tie()
      flipped.fill(-FLASH)
    }
    drop()

    return {
      step() {
        clock++
        now++
        if (phase === 'tie') {
          if (clock < ROUND - GLIDE) return clock === FLASH
          // A round that would move nothing: it has settled.
          phase = aim() ? 'glide' : 'hold'
          clock = 0
          return phase === 'hold'
        }
        if (phase === 'glide') {
          const part = easeCut(clock / GLIDE)
          for (let k = 0; k < at.length; k++)
            at[k] = from[k] + (to[k] - from[k]) * part
          if (clock === GLIDE) {
            arrive()
            phase = 'tie'
            clock = 0
          }
          return true
        }
        if (clock < HOLD) return false
        drop()
        phase = 'tie'
        clock = 0
        return true
      },
      settle() {
        while (aim()) arrive()
        flipped.fill(-FLASH)
        phase = 'hold'
      },
      rest: () => (phase === 'hold' ? HOLD - 1 - clock : 0),
      draw(pen) {
        pen.clear()
        // The ties.
        for (let i = 0; i < count; i++) {
          ties[i * 4] = xs[i]
          ties[i * 4 + 1] = ys[i]
          ties[i * 4 + 2] = at[owner[i] * 2]
          ties[i * 4 + 3] = at[owner[i] * 2 + 1]
        }
        pen.ink(RULE)
        pen.segments(ties)

        // A mark a centre's own marks would cut into is left out whole:
        // half a square beside the crop marks reads as dirt.
        const under = (x: number, y: number, size: number) => {
          const cover = (hole + size) / 2 + 1.5
          for (let c = 0; c < CENTRES; c++)
            if (
              Math.max(Math.abs(x - at[c * 2]), Math.abs(y - at[c * 2 + 1])) <
              cover
            )
              return true
          return false
        }

        // The path each centre has taken, a mark at every stop.
        pen.ink(DIM)
        for (let c = 0; c < CENTRES; c++) {
          const trail = trails[c]
          if (!trail.length) continue
          pen.line([...trail, at[c * 2], at[c * 2 + 1]])
        }
        for (let c = 0; c < CENTRES; c++) {
          const trail = trails[c]
          for (let k = 0; k < trail.length; k += 2) {
            if (under(trail[k], trail[k + 1], stop)) continue
            pen.ink(VOID)
            pen.sq(trail[k], trail[k + 1], stop + 4)
            pen.ink(DIM)
            pen.sq(trail[k], trail[k + 1], stop)
          }
        }

        pen.ink(BONE)
        for (let i = 0; i < count; i++) {
          if (under(xs[i], ys[i], dot)) continue
          pen.sq(xs[i], ys[i], now - flipped[i] < FLASH ? dot + 2 : dot)
        }

        // The centres, knocked out of the ties and set in crop marks.
        for (let c = 0; c < CENTRES; c++) {
          const x = at[c * 2]
          const y = at[c * 2 + 1]
          pen.ink(VOID)
          pen.sq(x, y, hole)
          pen.ink(BONE)
          // Inked in full once it has stopped moving for good.
          pen.sq(x, y, phase === 'hold' ? full : core)
          pen.ring(x, y, ring)
        }
      },
    }
  },
}
