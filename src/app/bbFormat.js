// Big-blind display mode for the replay. Mirrors the mobile app (session details
// _formatStackValue): value / bigBlind with one decimal, suffixed " BB". Trailing
// ".0" is trimmed here. Pure; localStorage access is wrapped in try/catch.
import { formatAmount } from './format.js'

export const BB_PREF_KEY = 'ft_app_replay_unit'

export const bigBlindOf = (hand) => {
  const bb = Number(hand && hand.bigBlind)
  return isFinite(bb) && bb > 0 ? bb : 0
}

export function formatBB(v, bb) {
  if (v == null || isNaN(v) || !(bb > 0)) return '-'
  const x = Math.round((Number(v) / bb) * 10) / 10
  return `${Object.is(x, -0) ? 0 : x} BB`
}

// -> (value) => string for the chosen unit; falls back to chips when no big blind.
export function makeFormatter(unit, bb, isCash) {
  return unit === 'bb' && bb > 0 ? (v) => formatBB(v, bb) : (v) => formatAmount(v, isCash)
}

export function loadUnit(storage = typeof localStorage === 'undefined' ? null : localStorage) {
  try { return storage && storage.getItem(BB_PREF_KEY) === 'bb' ? 'bb' : 'chips' } catch { return 'chips' }
}

export function saveUnit(unit, storage = typeof localStorage === 'undefined' ? null : localStorage) {
  try { if (storage) storage.setItem(BB_PREF_KEY, unit) } catch { /* private mode: ignore */ }
}
