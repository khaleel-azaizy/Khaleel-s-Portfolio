import { BONE, RULE, margin, sized, ticks, type FigureSpec } from './kit'

/* 03, Daily Habits Tracker.

   One habit over one year, set like twelve lines of type: a line is a
   month, a square is a day. The year is ticked off in order. A day kept is
   inked, a day missed stays blank, and kept days that touch run together
   into a bar, so a streak reads as a word. The hairline under one of them
   is the longest streak so far; it moves the moment a longer one is set. */

// The calendar of the year the project was built. 2024 was a leap year.
const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2024, month + 1, 0).getDate(),
)
const STARTS = MONTHS.map((_, month) =>
  MONTHS.slice(0, month).reduce((sum, days) => sum + days, 0),
)
const DAYS = 366

const PER_DAY = 5 // steps a day takes: twenty-four days a second
const HOLD = ticks(2.6)
const PER_LINE = 5 // steps a line takes to clear

export const habits: FigureSpec = {
  legend: 'A year of days, kept or missed',
  alt: 'Twelve rows of small squares, one row for each month of a year and one square for each day. Days are ticked off in order; kept days join into bars, and the longest streak is underlined.',
  seed: 3,
  make(plate, rand) {
    const side = sized(plate, 8, 4)
    const under = sized(plate, 3, 3) // the underline hangs this far below
    const edge = margin(plate)
    // Thirty-one columns and twelve lines, on whole pixels, centred.
    const dx = Math.floor((plate.w - 2 * edge - side) / 30)
    const dy = Math.floor((plate.h - 2 * edge - side) / 11)
    const x0 = Math.round((plate.w - 30 * dx - side) / 2)
    const y0 = Math.round((plate.h - 11 * dy - side) / 2)

    const kept = new Uint8Array(DAYS)
    let day = 0 // days decided so far
    let run = 0 // the streak running into `day`
    let best = 0 // the longest streak so far, and the day it ended on
    let bestEnd = 0
    let lines = 12 // lines still carrying ink
    let clock = 0
    let phase: 'fill' | 'hold' | 'clear' = 'fill'

    // A new year. Keeping a habit is easier the day after it was kept, and
    // some seasons are kinder than others.
    const deal = () => {
      const tide = rand() * Math.PI * 2
      let on = false
      for (let d = 0; d < DAYS; d++) {
        const season = Math.sin((d / DAYS) * 9.4 + tide)
        on = rand() < (on ? 0.8 + 0.13 * season : 0.34 + 0.14 * season)
        kept[d] = on ? 1 : 0
      }
      day = run = best = bestEnd = 0
      lines = 12
    }
    const tick = () => {
      if (kept[day]) {
        run++
        if (run > best) {
          best = run
          bestEnd = day
        }
      } else run = 0
      day++
    }
    deal()

    return {
      step() {
        clock++
        if (phase === 'fill') {
          if (clock % PER_DAY) return false
          tick()
          if (day === DAYS) {
            phase = 'hold'
            clock = 0
          }
          return true
        }
        if (phase === 'hold') {
          if (clock === HOLD) {
            phase = 'clear'
            clock = 0
          }
          return false
        }
        // The sheet is wiped from its last line up, then dealt again.
        if (clock % PER_LINE) return false
        if (--lines === 0) {
          deal()
          phase = 'fill'
          clock = 0
        }
        return true
      },
      settle() {
        while (day < DAYS) tick()
        phase = 'hold'
      },
      rest: () => (phase === 'hold' ? HOLD - 1 - clock : 0),
      draw(pen) {
        pen.clear()
        pen.ink(RULE)
        for (let m = 0; m < 12; m++)
          for (let d = 0; d < MONTHS[m]; d++)
            pen.rect(x0 + d * dx, y0 + m * dy, side, side)

        pen.ink(BONE)
        for (let m = 0; m < lines; m++) {
          for (let d = 0; d < MONTHS[m]; d++) {
            const i = STARTS[m] + d
            if (i >= day) break
            if (!kept[i]) continue
            // Reach across the gap to tomorrow when tomorrow was kept too.
            const joined = d + 1 < MONTHS[m] && i + 1 < day && kept[i + 1]
            pen.rect(x0 + d * dx, y0 + m * dy, joined ? dx : side, side)
          }
        }

        // The longest streak so far, underlined line by line.
        if (best > 1) {
          const from = bestEnd - best + 1
          for (let m = 0; m < lines; m++) {
            const a = Math.max(from, STARTS[m]) - STARTS[m]
            const b = Math.min(bestEnd, STARTS[m] + MONTHS[m] - 1) - STARTS[m]
            if (a > b) continue
            pen.h(x0 + a * dx, x0 + b * dx + side, y0 + m * dy + side + under)
          }
        }

        // The day being decided, in crop marks.
        if (phase === 'fill' && day < DAYS) {
          let m = 11
          while (STARTS[m] > day) m--
          const reach = Math.max(2, Math.round(side / 2))
          pen.ring(
            x0 + (day - STARTS[m]) * dx + side / 2,
            y0 + m * dy + side / 2,
            side + reach * 2,
          )
        }
      },
    }
  },
}
