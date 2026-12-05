import {
  BONE,
  DIM,
  RULE,
  VOID,
  contour,
  easeCut,
  margin,
  sized,
  ticks,
  type FigureSpec,
} from './kit'

/* 04, Travel Diary.

   A contour map with a journey being logged on it. A pin drops somewhere
   new, then the route to it is plotted from the last place: not a straight
   line but the cheapest path over the terrain, which is why it follows the
   valleys and goes round the hills, and it would sooner break new ground
   than walk a leg that is still on the map. The crop marks sit on the place
   the traveller has reached. Old legs are taken up from the tail as new
   ones are laid, so the journey never ends and the map never fills. */

// Terrain samples. The plate is 16:9, so the lattice has square cells, and
// routes are found on the same lattice the contours are drawn from.
const GX = 65
const GY = 37
const CLIMB = 36 // what a route pays for height, against distance
const TRODDEN = 3 // and for ground a leg on the map already crosses
const NEAR = [-1, 0, 1, 0, 0, -1, 0, 1, -1, -1, 1, -1, -1, 1, 1, 1]

const FALL = ticks(0.26)
const REST = ticks(0.55)
const PER_DOT = 4 // steps between one trail dot and the next

type Leg = {
  from: number
  /** The lattice nodes the leg passes through. */
  nodes: number[]
  /** The trail, set in dots: x, y, x, y, ... */
  dots: number[]
  shown: number
  gone: number
}

export const travel: FigureSpec = {
  legend: 'Pins and a route on contours',
  alt: 'A contour map. Square pins drop onto it one at a time, and a dotted route is plotted from each pin to the next, bending around the high ground.',
  seed: 4,
  make(plate, rand) {
    const { w, h, small } = plate
    const cell = w / (GX - 1)
    const edge = Math.ceil(margin(plate) / cell) + 1 // pins keep off the border
    const rim = edge - 1 // and routes stay inside the plate's margin
    const reach = small ? 60 : 120 // dots of trail kept on the map
    const spacing = sized(plate, 7, 6)
    const dot = sized(plate, 2, 2)
    const pin = sized(plate, 7, 6)
    const halo = sized(plate, 5, 5) // the crop marks stand this far off a pin
    const drop = sized(plate, 22, 16) // and a pin falls this far
    const apron = pin / 2 + halo + dot // no trail is set this close to a pin

    // The land: a hill or a hollow in each part of the sheet, every one an
    // ellipse lying at its own angle, on ground that tilts a little.
    const hills = Array.from({ length: 10 }, (_, i) => {
      const turn = rand() * Math.PI
      return {
        x: (((i % 5) + 0.15 + rand() * 0.7) / 5) * GX,
        y: ((((i / 5) | 0) + 0.1 + rand() * 0.8) / 2) * GY,
        cos: Math.cos(turn),
        sin: Math.sin(turn),
        long: 5 + rand() * 6,
        short: 3 + rand() * 3.5,
        lift: (rand() < 0.3 ? -1 : 1) * (0.45 + rand() * 0.55),
      }
    })
    const tilt = rand() * Math.PI * 2
    const land = (x: number, y: number) => {
      let sum = 0.012 * (x * Math.cos(tilt) + y * Math.sin(tilt))
      for (const hill of hills) {
        const dx = x - hill.x
        const dy = y - hill.y
        const along = (dx * hill.cos + dy * hill.sin) / hill.long
        const across = (dy * hill.cos - dx * hill.sin) / hill.short
        sum += hill.lift * Math.exp(-(along * along + across * across) / 2)
      }
      return sum
    }
    // Sampled twice: finely for drawing, and on the route lattice. Both are
    // levelled to 0..1 by the same range.
    const FX = GX * 2 - 1
    const FY = GY * 2 - 1
    const fine = new Float32Array(FX * FY)
    let low = Infinity
    let high = -Infinity
    for (let y = 0; y < FY; y++) {
      for (let x = 0; x < FX; x++) {
        const value = land(x / 2, y / 2)
        fine[y * FX + x] = value
        low = Math.min(low, value)
        high = Math.max(high, value)
      }
    }
    for (let i = 0; i < fine.length; i++)
      fine[i] = (fine[i] - low) / (high - low)
    const height = new Float32Array(GX * GY)
    for (let y = 0; y < GY; y++)
      for (let x = 0; x < GX; x++)
        height[y * GX + x] = fine[y * 2 * FX + x * 2]

    // The map never changes, so it is drawn once and kept.
    const sheet = document.createElement('canvas')
    sheet.width = Math.round(w * plate.scale)
    sheet.height = Math.round(h * plate.scale)
    const map = sheet.getContext('2d')
    if (map) {
      map.scale(plate.scale, plate.scale)
      map.lineWidth = Math.max(1, Math.round(plate.scale)) / plate.scale
      const levels = small ? 7 : 12
      for (let level = 0; level < levels; level++) {
        // Every fourth line is an index contour, as on a survey sheet.
        map.strokeStyle = level % 4 === 1 ? DIM : RULE
        map.beginPath()
        contour(fine, FX, FY, (level + 0.5) / levels, (x0, y0, x1, y1) => {
          map.moveTo((x0 * cell) / 2, (y0 * cell) / 2)
          map.lineTo((x1 * cell) / 2, (y1 * cell) / 2)
        })
        map.stroke()
      }
    }

    /* Dijkstra over the lattice, on a small binary heap. A step costs its
       length plus the height it gains or loses. */
    const cost = new Float64Array(GX * GY)
    const back = new Int32Array(GX * GY)
    const worn = new Uint8Array(GX * GY)
    const route = (from: number, to: number) => {
      // The legs on the map, and the ground beside them, cost extra: two
      // dotted lines down one valley read as a mistake.
      worn.fill(0)
      for (const leg of legs)
        for (const node of leg.nodes)
          for (let n = 0; n < 16; n += 2)
            worn[node + NEAR[n + 1] * GX + NEAR[n]] = worn[node] = 1
      cost.fill(Infinity)
      cost[from] = 0
      const nodes = [from]
      const keys = [0]
      while (nodes.length) {
        const node = nodes[0]
        const key = keys[0]
        const lastNode = nodes.pop() as number
        const lastKey = keys.pop() as number
        if (nodes.length) {
          let i = 0
          for (;;) {
            let child = i * 2 + 1
            if (child >= nodes.length) break
            if (child + 1 < nodes.length && keys[child + 1] < keys[child]) child++
            if (keys[child] >= lastKey) break
            nodes[i] = nodes[child]
            keys[i] = keys[child]
            i = child
          }
          nodes[i] = lastNode
          keys[i] = lastKey
        }
        if (node === to) break
        if (key > cost[node]) continue
        const x = node % GX
        const y = (node / GX) | 0
        for (let n = 0; n < 16; n += 2) {
          const nx = x + NEAR[n]
          const ny = y + NEAR[n + 1]
          // A trail pressed against the edge of the sheet reads as a fault.
          if (nx < rim || ny < rim || nx > GX - 1 - rim || ny > GY - 1 - rim)
            continue
          const next = ny * GX + nx
          const toll =
            key +
            (n < 8 ? 1 : Math.SQRT2) +
            CLIMB * Math.abs(height[next] - height[node]) +
            TRODDEN * worn[next]
          if (toll >= cost[next]) continue
          cost[next] = toll
          back[next] = node
          let i = nodes.length
          nodes.push(next)
          keys.push(toll)
          while (i > 0) {
            const parent = (i - 1) >> 1
            if (keys[parent] <= toll) break
            nodes[i] = nodes[parent]
            keys[i] = keys[parent]
            i = parent
          }
          nodes[i] = next
          keys[i] = toll
        }
      }
      // Walk back from the destination, then round the corners off and
      // set the trail in evenly spaced dots.
      const passed: number[] = []
      let path: number[] = []
      for (let node = to, n = 0; ; node = back[node], n++) {
        passed.push(node)
        // Every other node is enough; the lattice's stair steps go with
        // the ones left out.
        if (n % 2 === 0 || node === from)
          path.push((node % GX) * cell, ((node / GX) | 0) * cell)
        if (node === from) break
      }
      for (let pass = 0; pass < 3; pass++) {
        const cut = [path[0], path[1]]
        for (let i = 0; i + 3 < path.length; i += 2) {
          cut.push(
            path[i] * 0.75 + path[i + 2] * 0.25,
            path[i + 1] * 0.75 + path[i + 3] * 0.25,
            path[i] * 0.25 + path[i + 2] * 0.75,
            path[i + 1] * 0.25 + path[i + 3] * 0.75,
          )
        }
        cut.push(path[path.length - 2], path[path.length - 1])
        path = cut
      }
      // A dot that would fall inside the crop marks round either end is
      // left out: half a dot showing beside a pin reads as dirt.
      const beside = (x: number, y: number, node: number) =>
        Math.max(Math.abs(x - px(node)), Math.abs(y - py(node))) < apron
      const dots: number[] = []
      let owed = spacing
      for (let i = path.length - 2; i >= 2; i -= 2) {
        const dx = path[i - 2] - path[i]
        const dy = path[i - 1] - path[i + 1]
        const length = Math.hypot(dx, dy)
        let at = owed
        for (; at < length; at += spacing) {
          const x = path[i] + (dx * at) / length
          const y = path[i + 1] + (dy * at) / length
          if (!beside(x, y, from) && !beside(x, y, to)) dots.push(x, y)
        }
        owed = at - length
      }
      return { nodes: passed, dots }
    }

    const px = (node: number) => (node % GX) * cell
    const py = (node: number) => ((node / GX) | 0) * cell
    // Somewhere new: a fair walk from here, onward and not back the way we
    // came, not on top of a place already on the map, and not on a trail
    // that is still there: a pin on an old leg reads as a stop along it.
    const berth = 0.08 * w
    const pick = (here: number, taken: number[]) => {
      const last = legs.length ? legs[legs.length - 1].from : here
      const backX = px(last) - px(here)
      const backY = py(last) - py(here)
      const backLength = Math.hypot(backX, backY) || 1
      let best = here
      let bestScore = -Infinity
      for (let tries = 0; tries < 24; tries++) {
        const node =
          (edge + Math.floor(rand() * (GY - 2 * edge))) * GX +
          edge +
          Math.floor(rand() * (GX - 2 * edge))
        const dx = px(node) - px(here)
        const dy = py(node) - py(here)
        const length = Math.hypot(dx, dy) || 1
        const hop = length / w
        const retreat = Math.max(
          0,
          (dx * backX + dy * backY) / (length * backLength),
        )
        let clear = 0.3
        for (const place of taken)
          clear = Math.min(
            clear,
            Math.hypot(px(node) - px(place), py(node) - py(place)) / w,
          )
        let off = berth
        for (const leg of legs)
          for (let i = leg.gone; i < leg.dots.length; i += 2)
            off = Math.min(
              off,
              Math.hypot(px(node) - leg.dots[i], py(node) - leg.dots[i + 1]),
            )
        const score =
          clear -
          Math.abs(hop - 0.36) -
          0.3 * retreat -
          0.5 * (1 - off / berth)
        if (score > bestScore) {
          bestScore = score
          best = node
        }
      }
      return best
    }

    const legs: Leg[] = []
    let here = pick(((GY / 2) | 0) * GX + ((GX / 2) | 0), [])
    let next = -1 // the pin in the air or waiting for its route
    let phase: 'drop' | 'plot' | 'rest' = 'rest'
    let clock = REST - ticks(0.3)

    const places = () => legs.map((leg) => leg.from).concat(here)
    const visible = () =>
      legs.reduce((sum, leg) => sum + leg.shown - leg.gone, 0) >> 1
    // Take one dot up from the tail of the journey.
    const reel = () => {
      const tail = legs[0]
      if (!tail || tail === legs[legs.length - 1]) return
      tail.gone += 2
      if (tail.gone >= tail.dots.length) legs.shift()
    }
    const step = () => {
      clock++
      if (phase === 'rest') {
        if (clock < REST) return false
        next = pick(here, places())
        phase = 'drop'
        clock = 0
        return true
      }
      if (phase === 'drop') {
        // Still once it has landed, until the route is worked out.
        if (clock < FALL + ticks(0.2)) return clock <= FALL
        legs.push({ from: here, ...route(here, next), shown: 0, gone: 0 })
        phase = 'plot'
        clock = 0
        return true
      }
      if (clock % PER_DOT) return false
      const leg = legs[legs.length - 1]
      leg.shown += 2
      if (visible() > reach) reel()
      if (leg.shown >= leg.dots.length) {
        here = next
        next = -1
        phase = 'rest'
        clock = 0
      }
      return true
    }

    return {
      step,
      settle() {
        // A few legs in, which is the trail near its full length, and
        // stopped at a place, not on the way to one. Counted in legs, so
        // the still plate is the same journey at every width.
        while (legs.length < (small ? 3 : 4) || phase !== 'rest') step()
      },
      rest: () => (phase === 'rest' ? REST - 1 - clock : 0),
      draw(pen) {
        pen.clear()
        pen.ctx.drawImage(sheet, 0, 0, w, h)

        pen.ink(BONE)
        for (const leg of legs)
          for (let i = leg.gone; i < leg.shown; i += 2)
            pen.sq(leg.dots[i], leg.dots[i + 1], dot)

        // A pin is knocked out of the map before it is inked, so no line
        // ever touches it.
        const stamp = (node: number, lift: number) => {
          pen.ink(VOID)
          pen.sq(px(node), py(node) - lift, pin + 6)
          pen.ink(BONE)
          pen.sq(px(node), py(node) - lift, pin)
        }
        for (const leg of legs) if (leg.gone === 0) stamp(leg.from, 0)
        stamp(here, 0)
        if (next >= 0) {
          const fall = phase === 'drop' ? easeCut(clock / FALL) : 1
          stamp(next, Math.round((1 - fall) * drop))
        }
        pen.ring(px(here), py(here), pin + 2 * halo)
      },
    }
  },
}
