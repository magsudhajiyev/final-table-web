import { motion } from 'framer-motion'
import { tapScale } from '../motion'

export default function PrimaryButton({ children, variant = '', small = false, href, disabled, ...rest }) {
  const cls = `fa-btn ${variant}${small ? ' small' : ''}`
  const press = disabled ? undefined : { whileTap: tapScale, whileHover: { scale: 1.015 }, transition: { duration: 0.12 } }
  if (href) return <motion.a className={cls} href={href} {...press} {...rest}>{children}</motion.a>
  return <motion.button className={cls} disabled={disabled} {...press} {...rest}>{children}</motion.button>
}
