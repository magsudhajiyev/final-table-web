import { describe, it, expect } from 'vitest'
import { formats, formatById } from '../index.js'
import { safeFileName, makeFileName, buildBlob } from '../download.js'
import { loadHands, loadSessions } from './fixtures.js'

const hands = loadHands().filter((h) => h.sessionId === 'cash_6max')
const session = loadSessions().cash_6max

describe('format registry', () => {
  it('lists the formats with the fields the UI needs', () => {
    expect(formats.map((f) => f.id)).toEqual(['pokerstars', 'csv', 'ohh', 'phh', 'solver-spot'])
    for (const f of formats) {
      expect(typeof f.label).toBe('string')
      expect(f.ext).toMatch(/^[a-z]+$/)
      expect(f.mime).toMatch(/\//)
      expect(typeof f.fn).toBe('function')
    }
    expect(formatById('ohh').ext).toBe('ohh')
    expect(formatById('nope')).toBeNull()
  })

  it('every format produces text for full hands and nothing for stubs', () => {
    const stub = loadHands().filter((h) => h.completeness === 'flagged')
    expect(stub.length).toBeGreaterThan(0)
    for (const f of formats) {
      expect(f.fn(hands, session).length).toBeGreaterThan(0)
      expect(f.fn(stub, session)).toBe('')
    }
  })

  it('a single hand is passed as a one element list', () => {
    const one = formats.find((f) => f.id === 'pokerstars').fn([hands[0]], session)
    expect(one.startsWith('PokerStars Hand #')).toBe(true)
  })
})

describe('download helpers', () => {
  it('makes safe file names', () => {
    expect(safeFileName('Friday Cash 6-max')).toBe('Friday_Cash_6-max')
    expect(safeFileName('../../etc/passwd')).toBe('etc_passwd')
    expect(safeFileName('Café "Ünï" / night?')).toBe('Cafe_Uni_night')
    expect(safeFileName('')).toBe('')
    expect(safeFileName(null)).toBe('')
  })

  it('names files finaltable_<session>_<date>.<ext>', () => {
    const date = new Date('2026-11-03T10:00:00Z')
    expect(makeFileName({ sessionName: 'Friday Cash', ext: 'txt', date })).toBe('finaltable_Friday_Cash_2026-11-03.txt')
    expect(makeFileName({ sessionName: '???', ext: '.phhs', date })).toBe('finaltable_hands_2026-11-03.phhs')
  })

  it('builds a utf-8 blob', async () => {
    const b = buildBlob('A♠', 'text/plain')
    expect(b.type).toBe('text/plain;charset=utf-8')
    expect(await b.text()).toBe('A♠')
  })
})
