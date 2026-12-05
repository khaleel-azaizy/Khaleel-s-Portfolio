import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { profile } from '../data/info'
import {
  clamp,
  onScroll,
  reducedMotion,
  smoothstep,
  type ScrollState,
} from '../lib/motion'

/* Three bands of tape crossing the page. They repeat what the hero already
   says, so the whole block is hidden from assistive technology. */
const bands: string[][] = [
  [
    'Full-stack engineer',
    'React / Node.js / Firebase / Python',
    'Two products live',
    profile.available ? 'Open to roles' : 'Based in Israel',
  ],
  [
    'From the interface to the database',
    'B.Sc. Software Engineering',
    'Web apps',
    'Data & machine learning',
  ],
  [
    'Building products that ship',
    `Based in ${profile.location}`,
    'Multilingual storefronts',
    'Admin dashboards',
  ],
]

/* ── Where the black sheet is ───────────────────────────────────────────
   The header takes its ink from whatever sheet lies under it, so it has to
   know where the black one has got to. The edge's shape is written once,
   in styles/tapes.css; this reads it back rather than repeating it. */
export type Seam = {
  /** The lowest point of the black sheet's slanted edge, in viewport
   *  pixels. Above this line some paper is still showing. */
  edge: number
  /** The foot of the tapes block. Below this line the page is plain black
   *  and its content scrolls. */
  end: number
  /** How far the hero slid before its pin caught it: nothing, unless the
   *  window is shorter than the hero. */
  slip: number
}

const cut = { width: -1, seat: 0, low: 0 }

/** The seat of the fan and the low end of the edge, in pixels from the top
 *  of the block. Both depend only on the window's width. */
function cutOf(block: HTMLElement) {
  if (cut.width !== window.innerWidth) {
    const style = getComputedStyle(block)
    const seat = parseFloat(style.getPropertyValue('--seat'))
    const slant = parseFloat(style.getPropertyValue('--slant'))
    cut.width = window.innerWidth
    // Without @property the values come back as unresolved calc(); the
    // edge then sits near enough to six tenths of the way down.
    cut.seat = Number.isFinite(seat) ? seat : block.offsetHeight * 0.45
    cut.low = Number.isFinite(seat + slant)
      ? seat + Math.abs(slant)
      : block.offsetHeight * 0.6
  }
  return cut
}

/** The block's place on the page, in document pixels. The seam measures it
 *  whenever the layout changes, so that while the page is moving nobody has
 *  to ask the DOM where anything is. Null when the seam is not running. */
/** The window's height, kept by the seam while it runs (see below): read
 *  in the middle of a frame, after styles have been written, the window's
 *  own figure costs a style pass. */
let viewH = typeof window === 'undefined' ? 0 : window.innerHeight

let placed: {
  top: number
  height: number
  /** Top of <main>, which the hero is pinned inside. */
  sheet: number
  /** The hero's own height. */
  tall: number
} | null = null

export function readSeam(y = window.scrollY): Seam | null {
  if (placed) {
    const top = placed.top - y
    // The hero slides by however much taller than the window it is.
    const pin = Math.max(0, placed.tall - viewH)
    return {
      edge: top + cut.low,
      end: top + placed.height,
      slip: clamp(y - placed.sheet, 0, pin),
    }
  }
  // Still (reduced motion): nothing is pinned or measured, and the header
  // only needs to know once in a while. Ask the page.
  const block = document.querySelector<HTMLElement>('.tapes')
  if (!block) return null
  const box = block.getBoundingClientRect()
  const hero = document.getElementById('home')
  return {
    edge: box.top + cutOf(block).low,
    end: box.bottom,
    slip: hero ? Math.max(0, -hero.getBoundingClientRect().top) : 0,
  }
}

/* ── The seam ───────────────────────────────────────────────────────────
   Scroll pulls the black page over the pinned hero. Three things follow
   the scroll position exactly, with no easing of their own in time:

   - the fan     the bands arrive stacked along the edge as one and open
                 to their crossings as the edge climbs
   - the recede  the hero steps back three percent under the black
   - the burial  once the black has passed, the hero stops being painted

   and one follows its speed: the lettering. Each band's marquee is a CSS
   animation that this file never restyles; it only changes how fast that
   animation's clock runs. Scroll down and bands one and three surge one
   way while band two, which runs reversed, surges the other; stop and they
   coast back to their drift; scroll up and they run backwards. */

/** Where the seat stands in the window, as a share of its height, by the
 *  time the fan is fully open. */
const OPEN_AT = 0.46
/** Marquee speed-up per px/s of scroll. A band drifts at about 50px/s, so
 *  at 0.008 the lettering runs at a little under half the page's speed. */
const GAIN = 0.008
/** Seconds to catch up with the scroll, to coast back once it stops, and
 *  for a thrown band to run down. */
const ATTACK = 0.09
const RELEASE = 0.55
const COAST = 0.9
/** A band held under the pointer slows to this share of its drift, slow
 *  enough to read. */
const HOLD = 0.2
/** Reversed, an animation that reaches time zero finishes. Start this many
 *  loops in and it never gets there. */
const LOOPS = 500

type Reel = {
  el: HTMLElement
  track: HTMLElement
  motion: Animation | null
  /** Milliseconds for one loop of the lettering. */
  period: number
  /** -1 for the band the stylesheet runs in reverse. */
  way: 1 | -1
  /** Resting rate: 1, easing toward HOLD while the pointer is on it. */
  base: number
  hovered: boolean
  grabbed: boolean
  /** What is left of a throw, as extra rate. */
  kick: number
  /** The rate last sent to the animation. */
  sent: number
}

/** updatePlaybackRate keeps the lettering where it is and only changes its
 *  speed, on the compositor; setting playbackRate would make it jump. */
function setRate(motion: Animation, rate: number) {
  if (motion.updatePlaybackRate) motion.updatePlaybackRate(rate)
  else motion.playbackRate = rate
}

/** A marquee the stylesheet has cancelled is idle. play() would start it
 *  again with no stylesheet behind it, so everything asks this first. */
const alive = (motion: Animation | null): motion is Animation =>
  !!motion && motion.playState !== 'idle'

/** Whether the visitor has asked for stillness, kept current: the setting
 *  can change while the page is open. */
function useStill() {
  const [still, setStill] = useState(reducedMotion)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setStill(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return still
}

function useSeam(ref: RefObject<HTMLDivElement | null>, still: boolean) {
  useLayoutEffect(() => {
    const block = ref.current
    // Still: the stylesheets already show the open fan on an unpinned page.
    if (!block || still) return
    const root = document.documentElement
    const hero = document.getElementById('home')
    const limit = window.matchMedia('(pointer: coarse)').matches ? 8 : 14

    const reels: Reel[] = Array.from(
      block.querySelectorAll<HTMLElement>('.tape'),
    ).map((el) => ({
      el,
      track: el.firstElementChild as HTMLElement,
      motion: null,
      period: 60000,
      way: 1,
      base: 1,
      hovered: false,
      grabbed: false,
      kick: 0,
      sent: 1,
    }))

    /* ── Lettering ── */
    let surge = 0 // extra rate the scroll is asking for right now
    let target = 0
    let onScreen = false
    let ticking = 0
    let last = 0

    /* React never replaces the tracks, but the browser may replace their
       animations: a print preview takes the block away and brings it back,
       and the marquee that returns is a new object running at its own
       pace. Take hold of whichever one the track has now. */
    const adopt = (reel: Reel) => {
      const motion = reel.track.getAnimations?.()[0] ?? null
      if (motion === reel.motion) return
      reel.motion = motion
      reel.sent = 1
      if (!motion) return
      const timing = motion.effect?.getComputedTiming()
      reel.period = Number(timing?.duration) || 60000
      reel.way = timing?.direction === 'reverse' ? -1 : 1
      const now = Number(motion.currentTime) || 0
      motion.currentTime = LOOPS * reel.period + (now % reel.period)
      // The observer below only speaks when the block comes or goes.
      if (!onScreen) motion.pause()
    }
    for (const reel of reels) adopt(reel)

    const send = (reel: Reel, rate: number) => {
      const { motion } = reel
      if (!motion || reel.grabbed || Math.abs(rate - reel.sent) < 0.004) return
      const time = motion.currentTime
      // Cancelled by the stylesheet a moment ago, and the event that says
      // so is still on its way. Seeking it now would bring it back to life.
      if (time === null) return
      reel.sent = rate
      // A long run backwards eats into the head start; top it up.
      if (Number(time) < reel.period * 50) {
        motion.currentTime = Number(time) + reel.period * LOOPS
      }
      setRate(motion, rate)
    }

    const tick = (now: number) => {
      const dt = clamp((now - last) / 1000, 0.001, 0.05)
      last = now
      // Quick to follow a push, slow to let go of one.
      const pushed =
        target * surge < 0 || Math.abs(target) > Math.abs(surge)
      surge += (target - surge) * (1 - Math.exp(-dt / (pushed ? ATTACK : RELEASE)))
      if (Math.abs(target - surge) < 0.01) surge = target
      let moving = surge !== target
      for (const reel of reels) {
        const rest = reel.hovered ? HOLD : 1
        reel.base += (rest - reel.base) * (1 - Math.exp(-dt / 0.16))
        if (Math.abs(rest - reel.base) < 0.01) reel.base = rest
        reel.kick *= Math.exp(-dt / COAST)
        if (Math.abs(reel.kick) < 0.02) reel.kick = 0
        if (reel.base !== rest || reel.kick) moving = true
        send(reel, reel.base + surge + reel.kick)
      }
      // Asleep as soon as every band is back to its drift.
      ticking = moving && onScreen ? requestAnimationFrame(tick) : 0
    }
    const wake = () => {
      if (ticking || !onScreen) return
      last = performance.now()
      ticking = requestAnimationFrame(tick)
    }

    // Off screen the marquees do not run at all. The window is taken a
    // pixel short at the head and the foot: to an observer, two boxes that
    // only touch already intersect, and at the top of the page the block
    // lies exactly along the foot of the window. Without the margin the
    // three bands ran, unseen, for as long as the hero was being read.
    const watch = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting
        if (!onScreen) {
          cancelAnimationFrame(ticking)
          ticking = 0
          surge = target = 0
        }
        for (const reel of reels) {
          if (!onScreen) {
            reel.base = 1
            reel.kick = 0
            reel.hovered = false
            send(reel, 1)
          }
          if (reel.grabbed || !alive(reel.motion)) continue
          if (onScreen) reel.motion.play()
          else reel.motion.pause()
        }
      },
      { rootMargin: '-1px 0px' },
    )
    watch.observe(block)

    const bound = new AbortController()
    const within = { signal: bound.signal }
    const readopt = (event: Event) => {
      const reel = reels.find(({ track }) => track === event.target)
      if (reel) adopt(reel)
    }
    block.addEventListener('animationstart', readopt, within)
    block.addEventListener('animationcancel', readopt, within)

    /* ── Fan, recede, burial ── */
    let docTop = 0
    let height = 0
    let seat = 0
    const measure = () => {
      const box = block.getBoundingClientRect()
      docTop = box.top + window.scrollY
      height = box.height
      seat = cutOf(block).seat
      const sheet = hero?.parentElement?.getBoundingClientRect().top ?? 0
      const tall = hero?.offsetHeight ?? 0
      hero?.style.setProperty('--hero-h', `${tall}px`)
      placed = { top: docTop, height, sheet: sheet + window.scrollY, tall }
    }

    // The recede is written on the one element that uses it. Registered as
    // not inherited (seam.css), it restyles that element alone, not the
    // whole hero under it, in each frame of the pull.
    const inner = hero?.querySelector<HTMLElement>('.hero-inner')
    const sized = () => {
      viewH = window.innerHeight
    }
    sized()
    window.addEventListener('resize', sized)

    let live = false
    let buried = false
    let fanned = ''
    let receded = ''
    const frame = ({ y, v }: ScrollState) => {
      const vh = viewH
      const top = docTop - y
      // In play from a screen before the block arrives to a screen after
      // it has left; outside that, nothing here needs doing.
      const near = top < vh * 2 && top + height > -vh
      if (near !== live) {
        live = near
        root.classList.toggle('seam-live', live)
      }
      const under = top + height <= -vh
      if (under !== buried) {
        buried = under
        hero?.toggleAttribute('data-covered', buried)
      }
      if (!live) return

      // Closed until the seat crosses the foot of the window, open by the
      // time it stands near the middle.
      const fan = smoothstep(vh, vh * OPEN_AT, top + seat).toFixed(4)
      if (fan !== fanned) {
        fanned = fan
        for (const reel of reels) reel.el.style.setProperty('--fan', fan)
      }
      // The paper steps back over the first screen of the pull.
      const recede = clamp((vh - top) / vh, 0, 1).toFixed(4)
      if (recede !== receded) {
        receded = recede
        inner?.style.setProperty('--recede', recede)
      }
      target = clamp(v * GAIN, -limit, limit)
      wake()
    }

    measure()
    const stopScroll = onScroll(frame)
    const relayout = new ResizeObserver(() => {
      measure()
      frame({ y: window.scrollY, v: 0 })
    })
    relayout.observe(block)
    if (hero) relayout.observe(hero)

    // A pinned sheet is always "in view" as far as the browser can tell, so
    // tabbing to a hero control with the black over it would move focus to
    // something nobody can see. Wind the page back to the paper instead.
    const uncover = (event: FocusEvent) => {
      const control = event.target as HTMLElement
      if (!hero || !control.matches?.(':focus-visible')) return
      const pin = Math.max(0, hero.offsetHeight - window.innerHeight)
      if (window.scrollY <= pin) return
      const down =
        control.getBoundingClientRect().top - hero.getBoundingClientRect().top
      const bar = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0
      window.scrollTo({ top: clamp(down - bar - 24, 0, pin) })
    }
    hero?.addEventListener('focusin', uncover)

    /* ── A band in the hand ──
       Mouse and pen only (see styles/tapes.css). The band follows the
       pointer along its own slant, and leaves the hand at the hand's
       speed. */
    for (const reel of reels) {
      const { el } = reel
      const rest = (hovered: boolean) => () => {
        reel.hovered = hovered
        wake()
      }
      el.addEventListener('pointerenter', rest(true), within)
      el.addEventListener('pointerleave', rest(false), within)
      el.addEventListener(
        'pointerdown',
        (down) => {
          const { motion } = reel
          if (
            !alive(motion) ||
            down.button !== 0 ||
            down.pointerType === 'touch' ||
            reel.grabbed
          )
            return
          down.preventDefault()
          // The band's slant right now, part-way through the fan or not.
          const lie = new DOMMatrixReadOnly(getComputedStyle(el).transform)
          const loop = reel.track.scrollWidth / 2 || 1
          let x = down.clientX
          let y = down.clientY
          let at = down.timeStamp
          let speed = 0 // px per ms along the band, rightwards positive
          reel.grabbed = true
          reel.kick = 0
          el.classList.add('is-held')
          try {
            el.setPointerCapture(down.pointerId)
          } catch {
            // A synthetic pointer cannot be captured; the listeners below
            // still hear it while it stays on the band.
          }
          motion.pause()

          const held = new AbortController()
          const whileHeld = { signal: held.signal }
          const move = (event: PointerEvent) => {
            const along =
              (event.clientX - x) * lie.a + (event.clientY - y) * lie.b
            const dt = Math.max(1, event.timeStamp - at)
            speed += (along / dt - speed) * (1 - Math.exp(-dt / 60))
            x = event.clientX
            y = event.clientY
            at = event.timeStamp
            // One period carries the lettering one loop's width leftwards.
            motion.currentTime =
              Number(motion.currentTime) -
              (along / loop) * reel.period * reel.way
          }
          const drop = (event: PointerEvent) => {
            held.abort()
            reel.grabbed = false
            el.classList.remove('is-held')
            // A hand that stopped before letting go throws nothing.
            if (event.type !== 'pointerup' || event.timeStamp - at > 90)
              speed = 0
            const thrown = clamp(
              (-speed * reel.period * reel.way) / loop,
              -40,
              40,
            )
            reel.kick = speed ? thrown - (reel.base + surge) : 0
            reel.sent = NaN
            if (onScreen) {
              motion.play()
              wake()
              // Not waiting for the next frame: the band must not sit
              // still between the hand and the throw.
              send(reel, reel.base + surge + reel.kick)
            } else send(reel, 1)
          }
          el.addEventListener('pointermove', move, whileHeld)
          el.addEventListener('pointerup', drop, whileHeld)
          el.addEventListener('pointercancel', drop, whileHeld)
          el.addEventListener('lostpointercapture', drop, whileHeld)
          bound.signal.addEventListener('abort', () => held.abort(), whileHeld)
        },
        within,
      )
    }

    return () => {
      stopScroll()
      relayout.disconnect()
      watch.disconnect()
      bound.abort()
      cancelAnimationFrame(ticking)
      placed = null
      hero?.removeEventListener('focusin', uncover)
      hero?.removeAttribute('data-covered')
      inner?.style.removeProperty('--recede')
      window.removeEventListener('resize', sized)
      root.classList.remove('seam-live')
      for (const reel of reels) {
        reel.el.classList.remove('is-held')
        reel.el.style.removeProperty('--fan')
        // Each marquee goes back to the stylesheet at its own pace. One the
        // stylesheet has just taken away (reduced motion, switched on
        // mid-visit) is left alone, so that it stays away.
        if (!alive(reel.motion)) continue
        setRate(reel.motion, 1)
        reel.motion.play()
      }
    }
  }, [ref, still])
}

/* Memoised, with no props: React renders the bands once and never replaces
   them, so the running animations are never recreated. */
export const Tapes = memo(function Tapes() {
  const ref = useRef<HTMLDivElement>(null)
  useSeam(ref, useStill())
  return (
    <div ref={ref} className="tapes" aria-hidden="true">
      {bands.map((items, band) => {
        // Repeat enough to overfill the band, then once more so the loop
        // can slide by exactly half its width without a visible seam.
        const run = [...items, ...items, ...items]
        return (
          <div className="tape" key={band}>
            <div className="tape-track">
              {[...run, ...run].map((item, index) => (
                <span className="tape-item" key={index}>
                  <span className="marks" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
})
