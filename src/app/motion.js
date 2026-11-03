// Shared motion system for the dashboard. Subtle, dark, no bounce.
// Only transform + opacity are animated. <MotionConfig reducedMotion="user">
// (PlayerApp) strips transforms for users who prefer reduced motion, leaving
// opacity fades; durations below are short so that stays quick.
export const EASE_OUT = [0.22, 0.61, 0.36, 1]

export const pageVariants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } },
}

export const fadeUp = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } },
}

// Short stagger; index is capped so a long list never exceeds ~0.45s total.
export const MAX_STAGGER_INDEX = 7
export const STAGGER = 0.035
export const listContainer = {
  hidden: {},
  show: { transition: { staggerChildren: STAGGER } },
}
export function itemDelay(i) { return Math.min(i, MAX_STAGGER_INDEX) * STAGGER }

export const gentleEnter = {
  initial: { opacity: 0, y: 12, scale: 0.99 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.28, ease: EASE_OUT } },
}

export const tapScale = { scale: 0.97 }
export const hoverLift = { y: -2, transition: { duration: 0.15, ease: EASE_OUT } }
