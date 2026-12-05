import {
  BONE,
  RULE,
  VOID,
  margin,
  odd,
  sized,
  ticks,
  type FigureSpec,
  type Pen,
} from './kit'

/* 07, TCP/UDP File Transfer.

   The same file sent twice over the same bad line, which loses about one
   packet in seven. A file is a block of squares; the sender is on the left,
   the receiver on the right, and a square crossing between them is a
   packet. A packet that is lost leaves the line where it was and hangs
   there, hollow, for a moment.

   Above, TCP. It has a second line for acknowledgements coming back. A
   square in the sender's block stays hollow until its acknowledgement
   arrives; if none comes in time it is sent again. The receiver holds a
   square hollow while one before it is still missing, so the file is
   built in order and ends up whole.

   Below, UDP. One line, nothing comes back. It is done much sooner, and
   whatever was lost stays a hole in the file. */

const LOSS = 0.14
const TRANSIT = ticks(0.9)
const GHOST = ticks(0.5) // how long a lost packet stays where it stopped
const HOLD = ticks(2)
const PER_LINE = 6 // steps a row takes to clear

// Both lanes send at the same rate when they are free to.
const SPACING = ticks(0.14)
// TCP waits a little over the round trip for an acknowledgement before it
// sends a packet again.
const PATIENCE = 2 * TRANSIT + ticks(0.3)

type Flight = {
  chunk: number
  age: number
  /** The age at which this packet is lost, or -1 if it gets through. */
  lostAt: number
  /** An acknowledgement, travelling back. */
  back: boolean
}

export const transfer: FigureSpec = {
  legend: 'TCP above, UDP below',
  alt: 'Two lanes, each sending a block of squares from left to right as packets, some of which are lost on the way. In the upper lane every packet is acknowledged and lost ones are sent again, so the block arrives complete. In the lower lane nothing is acknowledged: it finishes sooner, with holes.',
  seed: 7,
  make(plate, rand) {
    const { w, h, small } = plate
    const edge = margin(plate)
    const cols = small ? 4 : 5
    const rows = small ? 5 : 7
    const chunks = cols * rows
    // Odd sizes: a packet rides centred on its hairline. A small plate
    // carries fewer squares, so each is cut a size larger: two small blocks
    // on a wide black sheet look timid.
    const side = odd(sized(plate, small ? 11 : 9, 7))
    const reply = odd(sized(plate, 5, 3)) // an acknowledgement is smaller
    const pitch = side + sized(plate, 3, 2)
    const blockW = (cols - 1) * pitch + side
    const blockH = (rows - 1) * pitch + side
    const gap = sized(plate, 16, 9)
    const lead = sized(plate, 10, 5) // the two TCP lines sit this far off centre
    const stub = sized(plate, 3, 3) // the stops at the ends of a line
    const aloft = small ? 5 : 8 // packets TCP will have unacknowledged
    const sender = edge
    const receiver = w - edge - blockW
    const lineFrom = sender + blockW + gap
    const lineTo = receiver - gap

    const lane = (reliable: boolean, mid: number) => {
      const top = Math.round(mid - blockH / 2)
      const dataY = Math.round(reliable ? mid - lead : mid)
      const ackY = Math.round(mid + lead)

      const sentAt = new Int32Array(chunks) // -1 while waiting to be sent
      const acked = new Uint8Array(chunks)
      const got = new Uint8Array(chunks)
      let flights: Flight[] = []
      let ghosts: { x: number; left: number }[] = []
      let base = 0 // TCP: first chunk not acknowledged. UDP: next to send
      let inOrder = 0 // chunks received with none missing before them
      let lastSend = -SPACING
      let clock = 0
      let lines = rows // rows of the old file still on the sheet
      let phase: 'run' | 'hold' | 'clear' = 'run'

      const reset = () => {
        sentAt.fill(-1)
        acked.fill(0)
        got.fill(0)
        flights = []
        ghosts = []
        base = inOrder = clock = 0
        lastSend = -SPACING
        lines = rows
      }
      reset()

      const where = (flight: Flight) => {
        const part = flight.age / TRANSIT
        return lineFrom + (lineTo - lineFrom) * (flight.back ? 1 - part : part)
      }
      const send = (chunk: number) => {
        sentAt[chunk] = lastSend = clock
        const lost = rand() < LOSS
        const part = 0.25 + rand() * 0.5
        flights.push({
          chunk,
          age: 0,
          lostAt: lost ? Math.round(TRANSIT * part) : -1,
          back: false,
        })
      }

      const step = () => {
        clock++
        if (phase === 'hold') {
          if (clock === HOLD) {
            phase = 'clear'
            clock = 0
          }
          return false
        }
        if (phase === 'clear') {
          // The received file is wiped from its last row up while the
          // sender's is set again from the first row down.
          if (clock % PER_LINE) return false
          if (--lines === 0) {
            reset()
            phase = 'run'
          }
          return true
        }

        let changed = flights.length > 0
        if (reliable) {
          const ahead = Math.min(chunks, base + aloft)
          // Waited long enough for an acknowledgement: back in the queue.
          for (let i = base; i < ahead; i++) {
            if (sentAt[i] >= 0 && !acked[i] && clock - sentAt[i] >= PATIENCE) {
              sentAt[i] = -1
              changed = true
            }
          }
          if (clock - lastSend >= SPACING) {
            for (let i = base; i < ahead; i++) {
              if (sentAt[i] >= 0 || acked[i]) continue
              send(i)
              changed = true
              break
            }
          }
        } else if (base < chunks && clock - lastSend >= SPACING) {
          send(base++)
          changed = true
        }

        for (let f = flights.length - 1; f >= 0; f--) {
          const flight = flights[f]
          flight.age++
          if (flight.age === flight.lostAt) {
            ghosts.push({ x: where(flight), left: GHOST })
            flights.splice(f, 1)
          } else if (flight.age >= TRANSIT) {
            flights.splice(f, 1)
            if (flight.back) {
              acked[flight.chunk] = 1
              while (base < chunks && acked[base]) base++
            } else {
              got[flight.chunk] = 1
              while (inOrder < chunks && got[inOrder]) inOrder++
              if (reliable)
                flights.push({
                  chunk: flight.chunk,
                  age: 0,
                  lostAt: -1,
                  back: true,
                })
            }
          }
        }
        for (let g = ghosts.length - 1; g >= 0; g--) {
          if (--ghosts[g].left > 0) continue
          ghosts.splice(g, 1)
          changed = true
        }
        if (base === chunks && !flights.length && !ghosts.length) {
          phase = 'hold'
          clock = 0
        }
        return changed
      }

      // 0 blank, 1 hollow, 2 solid
      const block = (pen: Pen, x: number, state: (chunk: number) => number) => {
        for (let i = 0; i < chunks; i++) {
          const cx = x + (i % cols) * pitch
          const cy = top + Math.floor(i / cols) * pitch
          const s = state(i)
          pen.ink(s ? BONE : RULE)
          if (s === 1) pen.box(cx, cy, side, side)
          else pen.rect(cx, cy, side, side)
        }
      }

      const draw = (pen: Pen) => {
        const centre = pen.hair / 2 // squares sit centred on a hairline
        pen.ink(RULE)
        for (const y of reliable ? [dataY, ackY] : [dataY]) {
          pen.h(lineFrom, lineTo, y)
          pen.v(lineFrom, y - stub, y + stub + pen.hair)
          pen.v(lineTo - pen.hair, y - stub, y + stub + pen.hair)
        }
        // Off the line, so the packets behind it pass underneath.
        pen.ink(BONE)
        for (const ghost of ghosts)
          pen.ring(ghost.x, dataY + centre - side - stub, side)
        for (const flight of flights) {
          const x = where(flight)
          const y = (flight.back ? ackY : dataY) + centre
          const size = flight.back ? reply : side
          pen.ink(VOID)
          pen.sq(x, y, size + 4)
          pen.ink(BONE)
          pen.sq(x, y, size)
        }

        const clearing = phase === 'clear'
        block(pen, sender, (i) => {
          const row = Math.floor(i / cols)
          if (clearing) return row < rows - lines ? 2 : 0
          if (!reliable) return i < base ? 0 : 2
          return acked[i] ? 0 : sentAt[i] >= 0 ? 1 : 2
        })
        block(pen, receiver, (i) => {
          if (clearing && Math.floor(i / cols) >= lines) return 0
          if (!got[i]) return 0
          return reliable && i >= inOrder ? 1 : 2
        })
      }

      const rest = () => (phase === 'hold' ? HOLD - 1 - clock : 0)

      return { step, draw, rest }
    }

    const tcp = lane(true, h * 0.27)
    const udp = lane(false, h * 0.73)

    return {
      step() {
        const above = tcp.step()
        const below = udp.step()
        return above || below
      },
      settle() {
        // Part of the way through: TCP waiting on a packet it lost, UDP
        // nearly done and already short.
        for (let i = ticks(4.4); i > 0; i--) {
          tcp.step()
          udp.step()
        }
      },
      // Still only while both files are being held.
      rest: () => Math.min(tcp.rest(), udp.rest()),
      draw(pen) {
        pen.clear()
        pen.ink(RULE)
        pen.h(edge, w - edge, Math.round(h / 2))
        tcp.draw(pen)
        udp.draw(pen)
      },
    }
  },
}
