import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseScope, exportLink, selectForExport, countHands, renderExport, firstHandPreview, sessionsFromItems } from '../exportModel.js'
import { remaining } from '../data/exportQuota.js'
import { formats } from '../../core/export/index.js'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../core/__fixtures__/hands')
const raw = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const items = raw.map((h, i) => {
  const sid = i % 2 ? 'sB' : 'sA'
  return { sessionId: sid, session: { id: sid, sessionName: sid, isCash: h.gameType !== 'tournament', start: new Date(2025, 2, 1 + (i % 2)), end: new Date(2025, 2, 2), bigBlind: h.bigBlind }, hand: { ...h, handNumber: i + 1 } }
})

describe('export scope', () => {
  it('parses and round-trips the deep link', () => {
    const sc = parseScope('?scope=hand&session=abc&hand=7')
    expect(sc).toMatchObject({ scope: 'hand', sessionId: 'abc', handNumber: '7' })
    expect(exportLink(sc)).toBe('/app/export?scope=hand&session=abc&hand=7')
    expect(parseScope('').scope).toBe('session')
    expect(parseScope('?scope=bogus&gameType=x')).toMatchObject({ scope: 'session', gameType: 'all' })
  })
  it('quota kind: whole session = session, hand and filter = hand', () => {
    expect(selectForExport(items, { scope: 'session', sessionId: 'sA' }).kind).toBe('session')
    const one = selectForExport(items, { scope: 'hand', sessionId: 'sA', handNumber: '1' })
    expect(one.kind).toBe('hand'); expect(countHands(one.groups)).toBe(1)
    expect(selectForExport(items, { scope: 'filter', gameType: 'all', from: '', to: '' }).kind).toBe('hand')
  })
  it('filter by date range and game type', () => {
    const none = selectForExport(items, { scope: 'filter', from: '2030-01-01', to: '', gameType: 'all' })
    expect(countHands(none.groups)).toBe(0)
    const all = selectForExport(items, { scope: 'filter', from: '', to: '', gameType: 'all' })
    expect(all.groups).toHaveLength(2)
  })
  it('sessions list newest first', () => {
    expect(sessionsFromItems(items).map((s) => s.id)).toEqual(['sB', 'sA'])
  })
})

describe('export render', () => {
  const sel = selectForExport(items, { scope: 'filter', from: '', to: '', gameType: 'all' })
  it('every format renders text for the corpus', () => {
    for (const f of formats) expect(renderExport(f, sel.groups).length).toBeGreaterThan(100)
  })
  it('csv keeps a single header across sessions', () => {
    const csv = formats.find((f) => f.id === 'csv')
    const out = renderExport(csv, sel.groups)
    expect(out.split('\n').filter((l) => l.startsWith('Hand#,')).length).toBe(1)
  })
  it('preview is the first hand only', () => {
    const ps = formats.find((f) => f.id === 'pokerstars')
    const p = firstHandPreview(ps, sel.groups)
    expect(p.match(/PokerStars Hand #/g)?.length ?? 1).toBe(1)
  })
})

describe('quota', () => {
  it('remaining', () => {
    expect(remaining({ used: 12, limit: 30 })).toBe(18)
    expect(remaining({ used: 40, limit: 30 })).toBe(0)
    expect(remaining({ used: 5, limit: null })).toBeNull()
    expect(remaining(null)).toBeNull()
  })
})
