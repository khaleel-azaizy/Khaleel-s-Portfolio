import { useEffect, useRef } from 'react'
import { figures } from '../figures'
import { TICK, createPen, type Pen, type Sim } from '../figures/kit'
import { seeded } from '../lib/motion'

/* A running figure for a project that has no screenshot: a crop-marked
   plate where the project's idea is actually computed, in squares and
   hairlines (see figures/kit.ts, and one file per figure beside it).

   This component is only the press. It sizes the canvas, seeds the figure
   so every visit sees the same plate, and steps it at a fixed rate from one
   requestAnimationFrame loop. The loop exists only while the plate is on
   screen in a visible tab, prints only the frames in which something
   moved, stops altogether while the figure holds a finished frame, and is
   gone with the dialog. When motion is not welcome there is no loop at
   all: the figure is asked for its settled frame and that is printed once.

   It arrives by the page's grammar (styles/reveal.css) under whichever
   [data-reveal] root it is placed in: crop marks drawn, plate laid down
   from its base, caption printed. Outside one it is simply there. */

/** Never fall more than this far behind; a stalled tab resumes, it does
 *  not fast-forward. */
const MAX_LAG = 0.1
/** Typeset first, animated second: the plate is laid down on its opening
 *  frame and holds it this long before the figure starts to run. */
const LAY = 0.9
/** A hold shorter than this is not worth stopping the loop for. */
const NAP = 0.25

export function Figure({ num }: { num: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const spec = figures[num]

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx || !spec) return

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
    let sim: Sim | null = null
    let pen: Pen | null = null
    let frame = 0 // the loop, while the figure moves
    let nap = 0 // a timer, while it holds still
    let laid = false // the opening frame has had its moment
    let last = 0
    let owed = 0
    let seen = false
    // The plate's size, in CSS pixels and in the canvas's own.
    let width = 0
    let across = 0
    let down = 0

    const wake = () => {
      window.clearTimeout(nap)
      nap = 0
    }
    // Count off `steps` in one go: what a nap owes the figure when it ends.
    const advance = (steps: number) => {
      if (!sim || !pen) return
      let moved = false
      for (let i = 0; i < steps; i++) if (sim.step()) moved = true
      if (moved) sim.draw(pen)
    }

    // A new plate for a new size. Layout is in whole pixels, so the figure
    // is composed again from its seed instead of being stretched.
    const compose = () => {
      const scale = across / width
      canvas.width = across
      canvas.height = down
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const plate = {
        w: across / scale,
        h: down / scale,
        small: width < 480,
        scale,
      }
      pen = createPen(ctx, plate)
      sim = spec.make(plate, seeded(spec.seed))
      if (calm.matches) sim.settle()
      sim.draw(pen)
      // Whatever was running belonged to the old plate.
      cancelAnimationFrame(frame)
      frame = 0
      wake()
      laid = false
      owed = 0
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (!sim || !pen) return
      owed = Math.min(owed + (now - last) / 1000, MAX_LAG)
      last = now
      let moved = false
      while (owed >= TICK) {
        if (sim.step()) moved = true
        owed -= TICK
      }
      if (moved) {
        sim.draw(pen)
        return
      }
      // Nothing moved. If the figure knows it will hold this frame, the
      // loop goes too, and a single timer brings both back.
      const still = sim.rest?.() ?? 0
      if (still * TICK < NAP) return
      cancelAnimationFrame(frame)
      frame = 0
      nap = window.setTimeout(() => {
        nap = 0
        advance(still)
        sync()
      }, still * TICK * 1000)
    }
    // Run only while there is something to watch and someone watching.
    const sync = () => {
      const run = seen && !document.hidden && !calm.matches && sim !== null
      if (!run) {
        cancelAnimationFrame(frame)
        frame = 0
        // A nap cut short is simply taken again from its start.
        wake()
      } else if (!frame && !nap) {
        if (laid) {
          last = performance.now()
          frame = requestAnimationFrame(tick)
        } else {
          nap = window.setTimeout(() => {
            nap = 0
            laid = true
            sync()
          }, LAY * 1000)
        }
      }
    }

    const sizes = new ResizeObserver(([entry]) => {
      const box = entry.contentRect
      if (box.width < 1 || box.height < 1) return
      // Two canvas pixels to a CSS pixel is as fine as a hairline needs.
      const ratio = window.devicePixelRatio || 1
      const scale = Math.min(ratio, 2)
      // Where the browser will say exactly how many device pixels the plate
      // covers, take its word: the canvas is then never resampled, and a
      // hairline stays one pixel wide. An emulated screen can report a
      // count that ignores its own ratio, so the word is checked first.
      const exact = entry.devicePixelContentBoxSize?.[0]
      const trusted =
        exact !== undefined &&
        ratio <= 2 &&
        Math.abs(exact.inlineSize - box.width * ratio) < 2
      const nextAcross = trusted
        ? exact.inlineSize
        : Math.round(box.width * scale)
      const nextDown = trusted
        ? exact.blockSize
        : Math.round(box.height * scale)
      if (nextAcross === across && nextDown === down) return
      width = box.width
      across = nextAcross
      down = nextDown
      compose()
      sync()
    })
    try {
      sizes.observe(canvas, { box: 'device-pixel-content-box' })
    } catch {
      sizes.observe(canvas)
    }
    const views = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      sync()
    })
    views.observe(canvas)
    const recompose = () => {
      if (across) compose()
      sync()
    }
    document.addEventListener('visibilitychange', sync)
    calm.addEventListener('change', recompose)

    return () => {
      cancelAnimationFrame(frame)
      frame = 0
      wake()
      sizes.disconnect()
      views.disconnect()
      document.removeEventListener('visibilitychange', sync)
      calm.removeEventListener('change', recompose)
    }
  }, [spec])

  if (!spec) return null

  return (
    <figure className="figure">
      <p className="sr-only">{spec.alt}</p>
      <div className="frame">
        <canvas
          ref={canvasRef}
          className="figure-plate wipe"
          aria-hidden="true"
        />
      </div>
      {/* Two parts: what the plate is, then how to read it. */}
      <figcaption className="figure-caption label muted print">
        <span>Fig. {num}, illustrative</span>
        <span aria-hidden="true">{spec.legend}</span>
      </figcaption>
    </figure>
  )
}
