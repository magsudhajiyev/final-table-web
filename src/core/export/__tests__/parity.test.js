import { describe, it, expect } from 'vitest'
import { exportHand, exportSession } from '../pokerstars.js'
import { exportHandToCsv, exportSessionToCsv } from '../csv.js'
import { loadHands, loadSessions, loadExpected, loadCorpus } from './fixtures.js'

const hands = loadHands()
const sessions = loadSessions()
const corpus = loadCorpus()

describe('Dart parity: per-hand exports', () => {
  it('loads the whole corpus', () => {
    expect(hands.length).toBe(corpus.handIds.length)
  })

  for (const hand of hands) {
    describe(hand.id, () => {
      const golden = loadExpected(hand.id)
      const session = sessions[hand.sessionId]
      it('pokerstars equals golden', () => {
        expect(exportHand(hand, session)).toBe(golden.pokerstars)
      })
      it('csv equals golden', () => {
        expect(exportHandToCsv(hand)).toBe(golden.csv)
      })
    })
  }
})

describe('Dart parity: session exports', () => {
  for (const [sid, golden] of Object.entries(corpus.sessionExports)) {
    const list = golden.handIds.map((id) => hands.find((h) => h.id === id))
    it(`${sid} pokerstars`, () => {
      expect(exportSession(sessions[sid], list)).toBe(golden.pokerstars)
    })
    it(`${sid} csv`, () => {
      expect(exportSessionToCsv(sessions[sid], list)).toBe(golden.csv)
    })
  }
})
