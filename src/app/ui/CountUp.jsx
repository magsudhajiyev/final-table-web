import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'

// Counts from 0 (or the previous value) to `value`. `format` renders each frame.
// Tabular numerals (via .fa-num) keep the width steady while it runs.
export default function CountUp({ value, format = (v) => String(Math.round(v)), duration = 0.7 }) {
  const reduce = useReducedMotion()
  const target = typeof value === 'number' && isFinite(value) ? value : null
  const [shown, setShown] = useState(target)
  const from = useRef(0)
  useEffect(() => {
    if (target == null) { setShown(null); return undefined }
    if (reduce) { setShown(target); return undefined }
    const c = animate(from.current, target, {
      duration, ease: [0.22, 0.61, 0.36, 1],
      onUpdate: (v) => { from.current = v; setShown(v) },
    })
    return () => c.stop()
  }, [target, reduce, duration])
  return <span className="fa-num">{shown == null ? format(value) : format(shown)}</span>
}
