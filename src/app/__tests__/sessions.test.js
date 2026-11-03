import { describe, it, expect } from 'vitest'
import { prepareSessions, sessionNet, splitByGameType } from '../data/sessionLogic.js'
import { prepareHands, heroResult } from '../data/handLogic.js'

const uid = 'u1'
const s = (id, o) => ({ id, gameType: 'cash', userId: uid, ...o })

describe('prepareSessions', () => {
  it('merges, dedupes, drops live non-participated and tutorial, sorts desc', () => {
    const owned = [
      s('a', { startTime: '2026-10-01T10:00:00Z' }),
      s('live', { startTime: '2026-10-05T10:00:00Z', isLive: true, participantIds: ['x'] }),
      s('tut', { startTime: '2026-10-06T10:00:00Z', isTutorial: true }),
      s('b', { startTime: { toDate: () => new Date('2026-10-03T10:00:00Z') } }),
    ]
    const participated = [s('b', { startTime: '2026-10-03T10:00:00Z' }), s('p', { startTime: '2026-10-04T10:00:00Z', isLive: true, userId: 'dealer' })]
    const out = prepareSessions({ owned, participated }, uid, null)
    expect(out.map((x) => x.id)).toEqual(['p', 'b', 'a'])
  })
  it('applies the history cutoff', () => {
    const owned = [s('old', { startTime: '2026-01-01T00:00:00Z' }), s('new', { startTime: '2026-10-30T00:00:00Z' })]
    const out = prepareSessions({ owned }, uid, new Date('2026-08-05T00:00:00Z'))
    expect(out.map((x) => x.id)).toEqual(['new'])
  })
  it('puts undated sessions last', () => {
    const out = prepareSessions({ owned: [s('n', {}), s('d', { startTime: '2026-10-01T00:00:00Z' })] }, uid, null)
    expect(out.map((x) => x.id)).toEqual(['d', 'n'])
  })
  it('splits by game type', () => {
    const out = prepareSessions({ owned: [s('c', {}), s('t', { gameType: 'tournament' })] }, uid, null)
    const sp = splitByGameType(out)
    expect(sp.cash).toHaveLength(1)
    expect(sp.tournament[0].id).toBe('t')
  })
})

describe('sessionNet', () => {
  it('cash: final stack minus buy-in, needs buy-in', () => {
    expect(sessionNet({ totalBuyIn: 100, currentStack: 160 }, true)).toBe(60)
    expect(sessionNet({ buyInAmount: 100, finalStack: 40 }, true)).toBe(-60)
    expect(sessionNet({ currentStack: 160 }, true)).toBeNull()
  })
  it('tournament: prize minus buy-in, never chips', () => {
    expect(sessionNet({ totalBuyIn: 50, prizeWon: 0, currentStack: 99999 }, false)).toBe(-50)
    expect(sessionNet({ totalBuyIn: 50, prizeWon: 200 }, false)).toBe(150)
    expect(sessionNet({ totalBuyIn: 50, currentStack: 9000 }, false)).toBeNull()
  })
})

describe('prepareHands', () => {
  it('shows only reconstructed/full, hides scouted and hero preflop folds, sorts', () => {
    const base = { heroSeatNumber: 1, actions: [] }
    const rows = [
      { ...base, handNumber: 3 },
      { ...base, handNumber: 1, completeness: 'full' },
      { ...base, handNumber: 2, completeness: 'fold_tick' },
      { ...base, handNumber: 4, completeness: 'flagged' },
      { ...base, handNumber: 5, completeness: 'preflop' },
      { ...base, handNumber: 6, completeness: 'reconstructed' },
      { ...base, handNumber: 7, isScouted: true },
      { ...base, handNumber: 8, actions: [{ player: 1, action: 'fold', street: 'preflop' }] },
    ]
    expect(prepareHands(rows).map((h) => h.handNumber)).toEqual([1, 3, 6])
  })
  it('hero result', () => {
    expect(heroResult({ heroSeatNumber: 2, winnerId: 2 })).toBe('Won')
    expect(heroResult({ heroSeatNumber: 2, winnerId: 3 })).toBe('Lost')
    expect(heroResult({ heroSeatNumber: 2, isChoppedPot: true, choppedWinners: [2, 3] })).toBe('Chopped')
  })
})
