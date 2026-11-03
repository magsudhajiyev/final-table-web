import { motion } from 'framer-motion'
import { tapScale } from '../motion'

// Toggle chip; `color` tints it when on (used for range action legend).
export default function Chip({ on, color = '#A3FF78', onClick, children, ...rest }) {
  return (
    <motion.button className={`fa-chip${on ? ' fa-on' : ''}`} style={on ? { borderColor: color, background: `${color}2E` } : undefined}
      aria-pressed={on} onClick={onClick} whileTap={tapScale} {...rest}>
      <span className="fa-chip-dot" style={{ background: color }} aria-hidden="true" />{children}
    </motion.button>
  )
}
