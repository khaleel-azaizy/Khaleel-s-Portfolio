import { useEffect, useRef, useState } from 'react'
import { profile } from '../data/info'
import { reducedMotion } from '../lib/motion'
import { Odometer } from './Odometer'

/* Khaleel's time, not the visitor's: someone deciding when to write wants
   to know what the clock says where the reply will come from. The line under
   it says how far that is from the visitor's own clock. */
const ZONE = 'Asia/Jerusalem'

const wallClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

function read(now: Date) {
  const part: Record<string, string> = {}
  for (const { type, value } of wallClock.formatToParts(now)) part[type] = value
  // The same wall-clock reading taken as UTC is ahead of the real instant
  // by exactly the zone's offset. Intl carries the daylight-saving rules, so
  // nothing here needs to know when Israel changes its clocks.
  const wall = Date.UTC(
    +part.year,
    +part.month - 1,
    +part.day,
    +part.hour,
    +part.minute,
    +part.second,
  )
  const zoneOffset = Math.round((wall - now.getTime()) / 60000)
  return {
    time: `${part.hour}:${part.minute}:${part.second}`,
    day: part.day,
    /** Minutes the zone is ahead of the visitor's own clock. */
    ahead: zoneOffset + now.getTimezoneOffset(),
  }
}

function describe(ahead: number) {
  if (ahead === 0) return 'Same time as you'
  const minutes = Math.abs(ahead)
  const span = [
    minutes >= 60 && `${Math.floor(minutes / 60)}h`,
    minutes % 60 > 0 && `${minutes % 60}m`,
  ]
    .filter(Boolean)
    .join(' ')
  return ahead > 0 ? `${span} ahead of you` : `${span} behind you`
}

export function Clock() {
  const root = useRef<HTMLParagraphElement>(null)
  const mark = useRef<HTMLSpanElement>(null)
  const [now, setNow] = useState(() => read(new Date()))
  // Worked out after mount: it depends on the visitor's machine, and the
  // markup should not.
  const [away, setAway] = useState('')

  useEffect(() => {
    const el = root.current
    if (!el) return
    const still = reducedMotion()
    let timer = 0
    let seen = !('IntersectionObserver' in window)

    const tick = () => {
      const reading = read(new Date())
      setNow(reading)
      setAway(describe(reading.ahead))
      // The square keeps the beat like the colon of a station clock: full
      // for the first half of each second, low for the rest.
      if (!still) {
        mark.current?.animate?.(
          [
            { opacity: 1, easing: 'steps(1)' },
            { opacity: 0.25, offset: 0.5, easing: 'steps(1)' },
            { opacity: 0.25 },
          ],
          1000,
        )
      }
      // Aim at the next whole second each time, so a late timer never adds
      // up to a clock that changes between seconds.
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000))
    }
    // Nobody reads a clock that is off screen or in a background tab.
    const sync = () => {
      window.clearTimeout(timer)
      timer = 0
      if (seen && !document.hidden) tick()
    }

    const io =
      'IntersectionObserver' in window
        ? new IntersectionObserver(([entry]) => {
            seen = entry.isIntersecting
            sync()
          })
        : null
    io?.observe(el)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      window.clearTimeout(timer)
      io?.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  return (
    <p className="clock label" ref={root}>
      <span className="clock-now">
        <span className="mark" aria-hidden="true" ref={mark} />
        {/* Keyed by the day: at midnight the readout is set afresh instead of
            rolling backwards from 23:59:59. */}
        <Odometer key={now.day} value={now.time} className="tabular-nums" />
        <span className="sr-only">{now.time.slice(0, 5)}</span>
        <span>in {profile.location}</span>
      </span>
      <span className="clock-away muted">{away || ' '}</span>
    </p>
  )
}
