import { motion } from 'framer-motion'
import { listContainer, fadeUp, hoverLift } from '../motion'

// <StaggerList> wraps children that are <StaggerItem>s.
export function StaggerList({ children, className, as = 'div' }) {
  const Tag = motion[as]
  return <Tag className={className} variants={listContainer} initial="hidden" animate="show">{children}</Tag>
}

export function StaggerItem({ children, lift = false, className }) {
  return <motion.div className={className} variants={fadeUp} whileHover={lift ? hoverLift : undefined}>{children}</motion.div>
}
