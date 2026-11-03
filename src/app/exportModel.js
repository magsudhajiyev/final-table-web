// Export page model. Pure: scope parsing, hand selection, per-session export.
import { filterItems } from './handsStats.js'
import { formats } from '../core/export/index.js'

export const SCOPES = ['hand', 'session', 'filter']

// /app/export?scope=session&session=ID  |  scope=hand&session=ID&hand=N  |  scope=filter&from=&to=&gameType=
export function parseScope(search) {
  const q = new URLSearchParams(search || '')
  const scope = SCOPES.includes(q.get('scope')) ? q.get('scope') : 'session'
  return {
    scope,
    sessionId: q.get('session') || '',
    handNumber: q.get('hand') || '',
    from: q.get('from') || '',
    to: q.get('to') || '',
    gameType: ['cash', 'tournament'].includes(q.get('gameType')) ? q.get('gameType') : 'all',
  }
}

export function exportLink(scope) {
  const q = new URLSearchParams({ scope: scope.scope })
  if (scope.sessionId) q.set('session', scope.sessionId)
  if (scope.handNumber) q.set('hand', scope.handNumber)
  return `/app/export?${q.toString()}`
}

// Sessions present in the loaded hands, newest first.
export function sessionsFromItems(items) {
  const map = new Map()
  for (const { sessionId, session } of items) {
    const e = map.get(sessionId) || { id: sessionId, session, count: 0 }
    e.count++
    map.set(sessionId, e)
  }
  return [...map.values()].sort((a, b) => (b.session.start?.getTime() ?? 0) - (a.session.start?.getTime() ?? 0))
}

// Exporters read ISO strings; sessions hold Dates (and raw Firestore values).
export function sessionForExport(session) {
  const { start, end, ...rest } = session || {}
  return { ...rest, startTime: start ? start.toISOString() : null, endTime: end ? end.toISOString() : null }
}

// -> { kind: 'hand'|'session', groups: [{ session, hands }] }. A whole session
// counts as 'session'; one hand or a filtered set counts as 'hand'.
export function selectForExport(items, sc) {
  if (sc.scope === 'session') {
    const sel = items.filter((i) => i.sessionId === sc.sessionId)
    return { kind: 'session', groups: group(sel) }
  }
  if (sc.scope === 'hand') {
    const sel = items.filter((i) => i.sessionId === sc.sessionId && String(i.hand.handNumber) === String(sc.handNumber))
    return { kind: 'hand', groups: group(sel) }
  }
  return { kind: 'hand', groups: group(filterItems(items, { from: sc.from, to: sc.to, gameType: sc.gameType })) }
}

function group(sel) {
  const map = new Map()
  for (const { sessionId, session, hand } of sel) {
    const g = map.get(sessionId) || { session: sessionForExport(session), hands: [] }
    g.hands.push({ ...hand, sessionId })
    map.set(sessionId, g)
  }
  const groups = [...map.values()]
  for (const g of groups) g.hands.sort((a, b) => (a.handNumber || 0) - (b.handNumber || 0))
  return groups
}

export const countHands = (groups) => groups.reduce((n, g) => n + g.hands.length, 0)

// Runs one format over every group. CSV drops the repeated '#' comment lines
// and column header of every chunk after the first.
export function renderExport(format, groups) {
  const parts = groups.map((g) => format.fn(g.hands, g.session)).filter(Boolean)
  if (format.id === 'csv') return parts.map((p, i) => (i === 0 ? p : dropCsvHeader(p))).join('\n')
  return parts.join('\n\n')
}

export const firstHandPreview = (format, groups, max = 2500) => {
  const g = groups.find((x) => x.hands.length)
  if (!g) return ''
  const text = format.fn([g.hands[0]], g.session)
  return text.length > max ? `${text.slice(0, max)}\n…` : text
}

export const formatIds = formats.map((f) => f.id)

function dropCsvHeader(text) {
  const lines = text.split('\n')
  const i = lines.findIndex((l) => l.startsWith('Hand#,'))
  return lines.slice(i >= 0 ? i + 1 : 0).join('\n')
}
