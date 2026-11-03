import { motion } from 'framer-motion'
import { EASE_OUT } from '../motion'

// Smooth determinate bar (scaleX, transform-only). value 0..1.
export default function ProgressBar({ value, label }) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div className="fa-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <motion.div className="fa-progress-fill" style={{ originX: 0 }} initial={false} animate={{ scaleX: v }} transition={{ duration: 0.35, ease: EASE_OUT }} />
    </div>
  )
}
