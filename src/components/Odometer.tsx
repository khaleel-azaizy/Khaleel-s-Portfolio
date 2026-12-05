import { useEffect, useLayoutEffect, useRef } from 'react'
import { createOdometer } from '../lib/motion'

/** Text whose characters roll when `value` changes. Purely visual: it is
 *  hidden from assistive technology, so give the same value to screen
 *  readers some other way (an sr-only twin, or an aria-label nearby). */
export function Odometer({
  value,
  className = '',
}: {
  value: string
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const set = useRef<ReturnType<typeof createOdometer>>()
  const last = useRef(value)

  useLayoutEffect(() => {
    if (!ref.current) return
    set.current = createOdometer(ref.current)
    set.current(last.current, 1, true)
  }, [])

  useEffect(() => {
    if (value === last.current) return
    set.current?.(value, value > last.current ? 1 : -1)
    last.current = value
  }, [value])

  return <span ref={ref} className={`odo ${className}`} aria-hidden="true" />
}
