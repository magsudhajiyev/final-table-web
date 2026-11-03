import { motion } from 'framer-motion'
import { EASE_OUT } from '../motion'

// Horizontal bar, value 0..1, animated with scaleX (transform-only).
export function Bar({ value, color = 'var(--fa-primary)', label }) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div className="fa-bar" role="img" aria-label={label}>
      <motion.div className="fa-bar-fill" style={{ originX: 0, background: color }} initial={{ scaleX: 0 }} animate={{ scaleX: v }} transition={{ duration: 0.5, ease: EASE_OUT }} />
    </div>
  )
}

// Healthy band gauge: track 0..1, shaded band, marker at value.
export function BandGauge({ value, low, high, color, label }) {
  const pc = (x) => `${Math.max(0, Math.min(1, x)) * 100}%`
  return (
    <div className="fa-gauge" role="img" aria-label={label}>
      <span className="fa-gauge-band" style={{ left: pc(low), width: `${Math.max(0, Math.min(1, high) - Math.max(0, low)) * 100}%` }} />
      <motion.span className="fa-gauge-marker" style={{ left: pc(value), background: color }} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE_OUT }} />
    </div>
  )
}
