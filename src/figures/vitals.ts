import {
  BONE,
  DIM,
  RULE,
  VOID,
  margin,
  normal,
  odd,
  sized,
  type FigureSpec,
} from './kit'

/* 06, Vitals Simulator.

   A strip chart of one simulated vital sign. Readings are written at the
   right and the paper runs left. The dashed line is the limit.

   Two things watch the readings as they come. The alarm goes up when the
   sign has stayed over the limit for a few readings in a row, and stays up
   until it has stayed under for as many: a mark is set on the limit where
   it was crossed, the excursion is hatched, and a bar runs along the base
   for as long as the alarm lasts. The anomaly check looks at each reading
   against the ones just before it: a single reading that jumps away from
   them is a fault in the sensor, not in the patient, so it is boxed and
   the alarm ignores it. */

const PER_READING = 6 // steps of the clock to a reading: twenty a second
const SECOND = 20 // readings
const LIMIT = 0.6
const SUSTAIN = 5 // readings in a row before the alarm changes its mind
const RECENT = 5 // readings the anomaly check looks back over
const ODD = 0.2 // how far from their median is too far
const PREROLL = 13 * SECOND // the chart opens with this much already run

// What is remembered about a reading.
const ALARM = 1
const CROSSED = 2
const FAULT = 4
const TIME = 8 // a whole second: the base is ticked

export const vitals: FigureSpec = {
  legend: 'A trace, flagged past its limit',
  alt: 'A strip chart: a pulsing trace scrolls from right to left under a dashed limit line. Where the trace stays above the limit it is hatched, a square mark is set where it crossed, and a bar runs along the base until it comes back down. A lone spike is boxed and ignored.',
  seed: 6,
  make(plate, rand) {
    const { w, h } = plate
    const edge = margin(plate)
    const pitch = sized(plate, 3, 3) // pixels of paper to a reading
    const head = Math.round(w - edge - sized(plate, 6, 4)) // where readings are written
    const rail = h - edge
    const floor = rail - sized(plate, 20, 13)
    const ceiling = edge + sized(plate, 6, 4)
    // The marks, on odd sizes so each sits on one middle pixel.
    const nib = odd(sized(plate, 7, 7)) // the pen
    const flag = odd(sized(plate, 5, 5)) // set where the limit was crossed
    const boxed = odd(sized(plate, 11, 11)) // drawn round a faulty reading
    const bar = sized(plate, 3, 3) // the alarm, along the base
    const tick = sized(plate, 4, 4)
    const yOf = (value: number) => floor - value * (floor - ceiling)
    const limitY = Math.round(yOf(LIMIT))

    const kept = Math.ceil(head / pitch) + 3
    const values = new Float32Array(kept)
    const notes = new Uint8Array(kept)
    let written = 0
    /** The reading `back` places behind the newest. */
    const slot = (back: number) => (((written - 1 - back) % kept) + kept) % kept

    // The patient: a level that wanders, and now and then climbs for a
    // while. The pulse rides on it, quicker when the level is high.
    let level = 0.3
    let raised = false
    let spell = Math.round(3.2 * SECOND)
    let beat = 0
    // The sensor: once in a while one reading is simply wrong.
    let glitch = Math.round(5.5 * SECOND)
    // The alarm.
    let alarm = false
    let streak = 0
    let clock = 0
    let next = 0 // the reading being written now

    const recent = new Float32Array(RECENT)
    const sense = () => {
      if (--spell <= 0) {
        raised = !raised
        spell = Math.round((raised ? 1.5 + rand() * 1.7 : 3.2 + rand() * 3.4) * SECOND)
      }
      level += ((raised ? 0.8 : 0.3) - level) * 0.085 + normal(rand) * 0.014
      beat += (1 + 0.9 * level) / SECOND
      if (beat >= 1) beat -= 1
      const pulse = beat < 0.16 ? beat / 0.16 : (1 - (beat - 0.16) / 0.84) ** 2
      let value = level + 0.075 * (pulse - 0.4) + normal(rand) * 0.005
      if (--glitch <= 0) {
        value += level > LIMIT ? -0.3 : 0.34
        glitch = Math.round((4.5 + rand() * 5) * SECOND)
      }
      return Math.min(0.98, Math.max(0.02, value))
    }
    // Commit the reading being written, judge it, and start the next.
    const write = () => {
      const value = next
      for (let k = 0; k < RECENT; k++)
        recent[k] = written > k ? values[slot(k)] : value
      recent.sort()
      const fault = Math.abs(value - recent[RECENT >> 1]) > ODD
      const over = value > LIMIT && !fault

      written++
      const here = slot(0)
      values[here] = value
      notes[here] = (fault ? FAULT : 0) | (written % SECOND ? 0 : TIME)
      // A fault says nothing either way; the count carries on past it.
      if (!fault) streak = over !== alarm ? streak + 1 : 0
      if (streak === SUSTAIN) {
        alarm = !alarm
        streak = 0
        // The alarm is dated from the crossing, not from when it was
        // believed.
        for (let back = 0; back < SUSTAIN; back++) {
          if (alarm) notes[slot(back)] |= ALARM
          else notes[slot(back)] &= ~ALARM
        }
        if (alarm) notes[slot(SUSTAIN - 1)] |= CROSSED
      } else if (alarm) notes[here] |= ALARM
      next = sense()
    }
    next = sense()
    for (let i = 0; i < PREROLL; i++) write()
    // The opening frame is held, and under reduced motion it is the whole
    // figure, so the paper is run on until its left edge cuts through
    // nothing: the last sliver of an alarm bar in the corner, or half a box,
    // reads as dirt on a plate that is standing still. What is looked at
    // runs from a box's width inside the edge to the oldest reading kept,
    // which is just off the paper but whose box would still show. An
    // excursion is over in a few seconds, so the wait is short; the count
    // only guards against a patient who never comes down.
    const inside = Math.ceil(head / pitch) - Math.ceil(boxed / pitch)
    for (let more = 0; more < 8 * SECOND; more++) {
      let cut = 0
      for (let back = inside; back < kept; back++) cut |= notes[slot(back)]
      if (!(cut & (ALARM | CROSSED | FAULT))) break
      write()
    }

    const points = new Float32Array((kept + 1) * 2)
    return {
      step() {
        if (++clock % PER_READING === 0) write()
        return true
      },
      // The chart opens part of the way through its run, which is already
      // a frame worth keeping.
      settle() {},
      draw(pen) {
        pen.clear()
        const run = (clock % PER_READING) / PER_READING
        // Paper moves by whole pixels, so hatching never shimmers.
        const xOf = (back: number) => pen.snap(head - (back + run) * pitch)
        const shown = Math.min(written, kept)

        pen.ink(RULE)
        pen.h(0, head, rail)
        pen.v(head, ceiling, rail)
        pen.ink(DIM)
        pen.dash(0, head, limitY, tick, tick)

        for (let back = 0; back < shown; back++) {
          const x = xOf(back)
          const note = notes[slot(back)]
          const y = yOf(values[slot(back)])
          if (note & TIME) {
            pen.ink(DIM)
            pen.v(x, rail - tick, rail)
          }
          if (!(note & ALARM)) continue
          pen.ink(BONE)
          pen.rect(x, rail - bar, back ? pitch : head - x, bar)
          if (y < limitY && !(note & FAULT)) pen.v(x, y, limitY)
        }

        // The trace, from the pen back along the paper.
        const tip = yOf(values[slot(0)] + (next - values[slot(0)]) * run)
        points[0] = head
        points[1] = tip
        for (let back = 0; back < shown; back++) {
          points[back * 2 + 2] = xOf(back)
          points[back * 2 + 3] = yOf(values[slot(back)])
        }
        pen.ink(BONE)
        pen.line(points, shown + 1)

        for (let back = 0; back < shown; back++) {
          const note = notes[slot(back)]
          const x = xOf(back)
          if (note & FAULT) pen.ring(x, yOf(values[slot(back)]), boxed)
          if (note & CROSSED) {
            pen.ink(VOID)
            pen.sq(x, limitY + pen.hair / 2, flag + 6)
            pen.ink(BONE)
            pen.sq(x, limitY + pen.hair / 2, flag)
          }
        }

        // The pen. While the alarm is up it shows hollow, every other beat
        // of the clock.
        pen.ink(VOID)
        pen.sq(head, tip, nib + 4)
        pen.ink(BONE)
        if (alarm && clock % 60 < 30) pen.ring(head, tip, nib)
        else pen.sq(head, tip, nib)
      },
    }
  },
}
