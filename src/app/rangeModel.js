// Range grid model (README "Building the 13x13 grid"). Pure.
import { entryFromHand, aggregateByHandClass } from '../core/rangeGrid.js'

export const RANKS = 'AKQJT98765432'
export const ACTIONS = ['allin', 'raise', 'call', 'check', 'fold'] // fixed split order
export const ACTION_COLORS = { allin: '#5E2B8F', raise: '#F5923E', call: '#5BC873', check: '#A3FF78', fold: '#4A90E2' }
export const DEFAULT_VISIBLE = ['raise', 'call', 'fold']
export const TOGGLE_CHIPS = ['allin', 'raise', 'call', 'fold'] // check has no chip, as in the app
export const POS_GROUPS = ['EP', 'MP', 'CO', 'BTN', 'SB', 'BB']
export const STACK_BUCKETS = ['short', 'belowAvg', 'average', 'deep', 'veryDeep', 'ultraDeep', 'massive']
export const STACK_LABELS = { short: '1-15', belowAvg: '16-30', average: '31-60', deep: '61-80', veryDeep: '81-100', ultraDeep: '100-150', massive: '151+' }
const COUNT_KEY = { allin: 'allIn', raise: 'raise', call: 'call', check: 'check', fold: 'fold' }

// Row == col: pair; row < col: suited; row > col: offsuit.
export function cellClass(row, col) {
  if (row === col) return `${RANKS[row]}${RANKS[row]}`
  return row < col ? `${RANKS[row]}${RANKS[col]}s` : `${RANKS[col]}${RANKS[row]}o`
}

// Stored hands lack sessionId and sometimes gameType: take them from the session.
export function withSessionFields({ sessionId, session, hand }) {
  return { ...hand, sessionId, gameType: hand.gameType ?? (session && session.isCash === false ? 'tournament' : 'cash') }
}

export function buildEntries(items, uid) {
  const seen = new Set()
  const out = []
  for (const it of items) {
    const e = entryFromHand(withSessionFields(it), it.session, { userId: uid })
    if (!e || seen.has(e.handKey)) continue
    seen.add(e.handKey)
    out.push(e)
  }
  return out
}

export function aggregate(entries, gameType, f) {
  return aggregateByHandClass(entries, gameType, { posGroup: f.posGroup ?? null, stackBucket: f.stackBucket ?? null, scenario: f.scenario ?? null })
}

// [{ action, count }] restricted to visible actions, fixed order, count > 0.
export function visibleSegments(agg, visible) {
  if (!agg) return []
  return ACTIONS.filter((a) => visible.includes(a) && agg[COUNT_KEY[a]] > 0).map((a) => ({ action: a, count: agg[COUNT_KEY[a]] }))
}

export const visibleTotal = (agg, visible) => visibleSegments(agg, visible).reduce((s, x) => s + x.count, 0)

// CSS background for a cell split proportionally; null when empty.
export function cellBackground(agg, visible) {
  const segs = visibleSegments(agg, visible)
  const total = segs.reduce((s, x) => s + x.count, 0)
  if (!total) return null
  let acc = 0
  const stops = segs.map((s) => {
    const from = (acc / total) * 100
    acc += s.count
    return `${ACTION_COLORS[s.action]} ${from.toFixed(2)}% ${((acc / total) * 100).toFixed(2)}%`
  })
  return `linear-gradient(to right, ${stops.join(', ')})`
}

export function entriesForCell(entries, gameType, f, handClass) {
  return entries.filter((e) => e.gameType === gameType && e.handClass === handClass &&
    (f.posGroup == null || e.posGroup === f.posGroup) &&
    (f.stackBucket == null || e.stackBucket === f.stackBucket) &&
    (f.scenario == null || e.scenario === f.scenario))
    .sort((a, b) => b.timestamp - a.timestamp)
}

export function handNumberOf(entry) { return Number(String(entry.handKey).split(':').pop()) }

// Choosing RFI presets the visible actions to raise + fold; others reset.
export function visibleForScenario(scenario) { return scenario === 'rfi' ? ['raise', 'fold'] : [...DEFAULT_VISIBLE] }

export function toggleAction(visible, action) {
  const on = visible.includes(action)
  if (on && visible.length === 1) return visible // keep at least one
  return on ? visible.filter((a) => a !== action) : [...visible, action]
}
