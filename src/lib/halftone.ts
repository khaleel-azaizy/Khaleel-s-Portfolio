import { clamp, reducedMotion } from './motion'

/* Halftone
   A picture arrives the way it does on a press. It is first a coarse screen
   of square dots, each sized by the brightness beneath it, then the same
   picture at finer and finer screens, and on the last step the real image
   takes over. Canvas 2D, eight frames, one shot: nothing is left running.

   The caller lays a <canvas> over the image's top-left corner and hides it
   when the promise settles. Ink is the canvas's CSS `color`; the ground is
   black unless `ground` says otherwise. */

/** Screen rulings in CSS pixels, coarse to fine. */
const SCREENS = [40, 28, 20, 14, 10, 7, 5, 3]
/** Milliseconds each screen is held. Eight of them stay under 700ms. */
const HOLD = 80
/** A screen needs this many cells across to still read as a picture, so a
 *  narrow plate starts at a finer ruling. */
const MIN_COLUMNS = 11
/** The picture is sampled at one value per CSS pixel, up to this width. */
const SAMPLE_MAX = 1024

export type HalftoneOptions = {
  /** Maps a sample's luma (0 to 1) to the grey the finished image shows
   *  there, so the last screen matches an image that wears a CSS filter. */
  tone?: (luma: number) => number
  /** Ground colour. Default black. */
  ground?: string
}

export type Halftone = {
  /** Settles when the image should take over: true if the plate was
   *  developed, false if it was skipped or cancelled. */
  done: Promise<boolean>
  cancel: () => void
}

// 2x2 ordered thresholds. A square's side is a whole number of device
// pixels; which way a fraction rounds follows this pattern, so a fine
// screen keeps its tone without a soft edge anywhere.
const ORDER = [0.125, 0.625, 0.875, 0.375]

const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)

/** Relative luminance (linear light) of any CSS colour, read back through
 *  the canvas so every colour syntax works. */
function luminance(ctx: CanvasRenderingContext2D, colour: string) {
  ctx.fillStyle = '#000'
  ctx.fillStyle = colour
  const hex = String(ctx.fillStyle)
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0
  const channel = (at: number) => linear(parseInt(hex.slice(at, at + 2), 16) / 255)
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** Where the browser paints the image inside its box, in box pixels:
 *  object-fit and object-position, replicated. */
function paintedRect(img: HTMLImageElement, w: number, h: number) {
  const style = getComputedStyle(img)
  const nw = img.naturalWidth
  const nh = img.naturalHeight
  let dw = w
  let dh = h
  const fit = style.objectFit
  if (fit === 'cover' || fit === 'contain' || fit === 'scale-down') {
    let scale =
      fit === 'cover' ? Math.max(w / nw, h / nh) : Math.min(w / nw, h / nh)
    if (fit === 'scale-down') scale = Math.min(scale, 1)
    dw = nw * scale
    dh = nh * scale
  } else if (fit === 'none') {
    dw = nw
    dh = nh
  }
  const [px = '50%', py = '50%'] = style.objectPosition.split(' ')
  const place = (value: string, free: number) =>
    value.endsWith('%') ? (free * parseFloat(value)) / 100 : parseFloat(value)
  return { x: place(px, w - dw), y: place(py, h - dh), w: dw, h: dh }
}

/** Develop `img` on `canvas`, once. */
export function developHalftone(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  options: HalftoneOptions = {},
): Halftone {
  let frame = 0
  let alive = true
  let settle: (developed: boolean) => void = () => {}
  const done = new Promise<boolean>((resolve) => {
    settle = resolve
  })
  const finish = (developed: boolean) => {
    if (!alive) return
    alive = false
    cancelAnimationFrame(frame)
    settle(developed)
  }

  const run = () => {
    if (!alive) return
    const w = img.clientWidth
    const h = img.clientHeight
    const ctx = canvas.getContext('2d')
    if (!ctx || !img.naturalWidth || w < 2 || h < 2) return finish(false)

    // One canvas pixel is a whole number of device pixels, and never more
    // than two canvas pixels per CSS pixel.
    const dpr = window.devicePixelRatio || 1
    const ratio = dpr <= 2 ? dpr : dpr / Math.ceil(dpr / 2)
    const W = Math.ceil(w * ratio)
    const H = Math.ceil(h * ratio)
    canvas.width = W
    canvas.height = H
    canvas.style.width = `${W / ratio}px`
    canvas.style.height = `${H / ratio}px`

    // The picture as the image shows it, cropped and placed the same way,
    // at about one sample per CSS pixel.
    const sw = Math.max(1, Math.round(Math.min(w, SAMPLE_MAX)))
    const sh = Math.max(1, Math.round((h * sw) / w))
    const sample = document.createElement('canvas')
    sample.width = sw
    sample.height = sh
    const sctx = sample.getContext('2d', { willReadFrequently: true })
    if (!sctx) return finish(false)
    const painted = paintedRect(img, w, h)
    const k = sw / w
    let pixels: Uint8ClampedArray
    try {
      sctx.drawImage(img, painted.x * k, painted.y * k, painted.w * k, painted.h * k)
      pixels = sctx.getImageData(0, 0, sw, sh).data
    } catch {
      // A cross-origin image without CORS cannot be read back.
      return finish(false)
    }

    // Summed-area table of luma, so any cell's mean is four lookups.
    const stride = sw + 1
    const sums = new Uint32Array(stride * (sh + 1))
    for (let y = 0, p = 0; y < sh; y++) {
      let row = 0
      for (let x = 0; x < sw; x++, p += 4) {
        const luma = (54 * pixels[p] + 183 * pixels[p + 1] + 19 * pixels[p + 2]) >> 8
        const alpha = pixels[p + 3]
        row += alpha === 255 ? luma : (luma * alpha) >> 8
        sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row
      }
    }
    /** Mean luma of a rectangle of samples, as a whole number 0 to 255. */
    const mean = (x0: number, y0: number, x1: number, y1: number) => {
      const ax = clamp(Math.floor(x0), 0, sw - 1)
      const ay = clamp(Math.floor(y0), 0, sh - 1)
      const bx = clamp(Math.ceil(x1), ax + 1, sw)
      const by = clamp(Math.ceil(y1), ay + 1, sh)
      const total =
        sums[by * stride + bx] -
        sums[ay * stride + bx] -
        sums[by * stride + ax] +
        sums[ay * stride + ax]
      return Math.round(total / ((bx - ax) * (by - ay)))
    }

    const ink = getComputedStyle(canvas).color
    const ground = options.ground ?? '#000'
    const inkLight = luminance(ctx, ink)
    const groundLight = luminance(ctx, ground)
    const span = inkLight - groundLight || 1
    const tone = options.tone ?? ((v: number) => v)
    const screens = SCREENS.filter((size) => w / size >= MIN_COLUMNS)
    if (!screens.length) return finish(false)
    // The side of the square for each of the 256 greys a cell can average
    // to. The curve is worked out once a screen, not once a cell: on a
    // large display the finest screen is some ninety thousand cells.
    const sides = new Float32Array(256)

    const draw = (size: number, step: number) => {
      const cell = Math.max(2, Math.round(size * ratio))
      const cols = Math.ceil(W / cell)
      const rows = Math.ceil(H / cell)
      // Centre the screen, so the cut cells are shared by opposite edges.
      const left = Math.floor((W - cols * cell) / 2)
      const top = Math.floor((H - rows * cell) / 2)
      const toSample = sw / W
      // Early screens are overexposed, with ink in proportion to the grey
      // value; the last one is exact in linear light, so the image that
      // replaces it has the same weight.
      const last = step === screens.length - 1
      const gamma = 1 + (1.2 * step) / Math.max(1, screens.length - 1)
      for (let v = 0; v < 256; v++) {
        const grey = clamp(tone(v / 255), 0, 1)
        const light = last ? linear(grey) : Math.pow(grey, gamma)
        const cover = clamp((light - groundLight) / span, 0, 1)
        sides[v] = cell * Math.sqrt(cover)
      }
      ctx.fillStyle = ground
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = ink
      for (let j = 0; j < rows; j++) {
        const y = top + j * cell
        for (let i = 0; i < cols; i++) {
          const x = left + i * cell
          const exact =
            sides[
              mean(x * toSample, y * toSample, (x + cell) * toSample, (y + cell) * toSample)
            ]
          let side = Math.floor(exact)
          const rest = (exact * exact - side * side) / (2 * side + 1)
          if (rest > ORDER[(i & 1) | ((j & 1) << 1)]) side++
          if (side <= 0) continue
          const inset = (cell - side) >> 1
          ctx.fillRect(x + inset, y + inset, side, side)
        }
      }
    }

    let shown = -1
    let began = 0
    const tick = (now: number) => {
      if (!alive) return
      if (!began) began = now
      const step = Math.floor((now - began) / HOLD)
      if (step >= screens.length) return finish(true)
      if (step !== shown) {
        shown = step
        draw(screens[step], step)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }

  if (reducedMotion() || typeof canvas.getContext !== 'function') {
    finish(false)
  } else {
    // decode() also waits for a lazy image that has not loaded yet.
    const ready = img.decode ? img.decode() : Promise.resolve()
    ready.then(run, () => finish(false))
  }

  return { done, cancel: () => finish(false) }
}
