// Port of PlayStyleDetector (poker_friend_app/lib/services/play_style_detector.dart).
// Inputs are percentages (0-100) and the aggression factor. Pure.
export const MIN_HANDS = 50

const R = (style, description) => ({ style, description })

// AF as BankrollService computes it: PFR count / (VPIP - PFR count); 5.0 when
// the player never just calls but does raise.
export function aggressionFactor(stats) {
  if (!stats) return 0
  const aggressive = stats.pfrCount || 0
  const passive = (stats.vpipCount || 0) - aggressive
  return passive > 0 ? aggressive / passive : aggressive > 0 ? 5 : 0
}

export function detectPlayStyle({ vpip, pfr, threeBet, af, handsPlayed }) {
  if (handsPlayed != null && handsPlayed < MIN_HANDS) {
    return R('Unknown', `Need ${MIN_HANDS - handsPlayed} more hands for reliable detection`)
  }
  if (vpip === 0 && pfr === 0) return R('Unknown', 'Not enough data to determine play style')
  const gap = vpip - pfr

  if (vpip >= 40 && pfr >= 20 && gap <= 15 && threeBet >= 12 && af >= 4) return R('Maniac', 'Ultra-aggressive, plays many hands with constant pressure')
  if (vpip >= 25 && pfr < 10 && gap >= 15 && threeBet < 3 && af < 1) return R('Calling Station', 'Plays many hands passively, calls too often')
  if (vpip <= 15 && pfr <= 12 && threeBet <= 5 && af <= 2) return R('Nit', 'Very tight and passive, plays only premium hands')
  if (vpip > 25 && pfr > 18 && gap <= 8 && threeBet >= 7 && af >= 3) return R('LAG', 'Loose and aggressive, applies constant pressure')
  if (vpip >= 15 && vpip <= 22 && pfr >= 12 && pfr <= 18 && gap >= 2 && gap <= 4 &&
      threeBet >= 6 && threeBet <= 10 && af >= 2.5 && af <= 3.5) return R('TAG', 'Tight and aggressive, plays solid fundamental poker')
  if (vpip >= 20 && vpip <= 28 && pfr >= 17 && pfr <= 22 && gap >= 2 && gap <= 5 &&
      threeBet >= 6 && threeBet <= 10 && af >= 2 && af <= 4) return R('Balanced', 'Balanced approach, adjusts strategy to opponents')

  if (vpip < 22 && pfr < 15 && gap > 4 && af < 2.5) return R('Tight-Passive', 'Plays few hands with passive approach')
  if (vpip >= 25 && pfr < 15 && gap >= 10 && af < 2) return R('Loose-Passive', 'Plays many hands with passive approach')
  if (vpip > 22 && pfr > 15 && gap <= 10 && af >= 2.5) return R('LAG', 'Loose and aggressive, plays many hands aggressively')
  if (vpip > 30 && pfr > 20 && af >= 1.0) return R('LAG', 'Loose and aggressive, plays many hands with aggression')
  if (pfr >= 12 && af >= 2.5 && gap <= 6) return R('TAG', 'Tight and aggressive, plays solid poker')

  // Total fallback: never Unknown with a real sample.
  const aggressive = af >= 2 || (vpip > 0 && pfr / vpip >= 0.6)
  if (vpip < 22) return aggressive ? R('TAG', 'Tight and aggressive, plays solid poker') : R('Tight-Passive', 'Plays few hands with passive approach')
  return aggressive ? R('LAG', 'Loose and aggressive, plays many hands aggressively') : R('Loose-Passive', 'Plays many hands with passive approach')
}

export function styleAbbreviation(style) {
  switch (style) {
    case 'Nit': case 'Tight-Passive': return 'NIT'
    case 'TAG': return 'TAG'
    case 'Balanced': return 'SOLID'
    case 'LAG': return 'LAG'
    case 'Calling Station': case 'Loose-Passive': return 'FISH'
    case 'Maniac': return 'MANIAC'
    default: return 'N/A'
  }
}

export function styleColor(style) {
  switch (style) {
    case 'Nit': case 'Tight-Passive': return '#9B59B6'
    case 'TAG': return '#5AC95A'
    case 'Balanced': return '#5B9CDF'
    case 'LAG': return '#E67E22'
    case 'Calling Station': case 'Loose-Passive': return '#E74C3C'
    case 'Maniac': return '#FF4757'
    default: return '#9A9A9A'
  }
}
