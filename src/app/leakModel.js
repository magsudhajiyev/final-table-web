// Leak report from hands (README six-step recipe). Pure.
import { extract } from '../core/leakExtractor.js'
import { analyze } from '../core/leakEngine.js'
import { withSessionFields, buildEntries } from './rangeModel.js'
import { generate } from '../core/rangeShape.js'

export const refOf = (sessionId, handNumber) => `${sessionId}:${handNumber}`

export function buildLeakReport(items) {
  const facts = []
  const handLinks = new Map() // ref -> { sessionId, handNumber }
  for (const it of items) {
    const h = withSessionFields(it)
    const ref = refOf(it.sessionId, h.handNumber ?? h.id)
    const f = extract(h, { ref })
    if (f) { facts.push(f); handLinks.set(ref, { sessionId: it.sessionId, handNumber: h.handNumber }) }
  }
  return { report: analyze(facts), handLinks }
}

export const pct = (v) => `${Math.round(v * 100)}%`
export const bb = (v) => `${v > 0 ? '+' : ''}${(Math.round(v * 10) / 10).toFixed(1)}`

// Splits "A♠K♦" into ["A♠","K♦"]; empty for null.
export function splitHoleCards(raw) {
  return raw ? raw.match(/(?:10|[2-9TJQKA])[♠♥♦♣]/g) || [] : []
}

// Range-shape report (Ranges tab): RFI spots per position vs the baseline charts.
export const buildShape = (items, uid) => generate(buildEntries(items, uid))
