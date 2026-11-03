import { describe, it, expect } from 'vitest'
import { buildLog, rowState } from '../pages/replayLogModel.js'
import { buildReplay } from '../data/replay.js'

const hand = {
  heroSeatNumber: 1, buttonPosition: 3, playerCount: 3, smallBlind: 1, bigBlind: 2, winnerId: 1, potAmount: 40,
  playerNames: { 1: 'Me', 2: 'Vil', 3: 'Bob' },
  boardCards: { flop: ['A♠', 'K♥', 'Q♦'], turn: '2♣', river: '9♠' },
  actions: [
    { player: 3, action: 'raise', street: 'preflop', amount: 6, playerStack: 100 },
    { player: 1, action: 'call', street: 'preflop', amount: 5, playerStack: 99 },
    { player: 2, action: 'fold', street: 'preflop', playerStack: 98 },
    { player: 1, action: 'check', street: 'flop', playerStack: 94 },
    { player: 3, action: 'bet', street: 'flop', amount: 8, playerStack: 94 },
    { player: 1, action: 'call', street: 'turn', amount: 0, playerStack: 80 },
  ],
}

describe('buildLog', () => {
  const r = buildReplay(hand)
  const g = buildLog(r.steps)
  it('groups by street in order and keeps every step once', () => {
    expect(g.map((x) => x.street)).toEqual(['preflop', 'flop', 'turn', 'showdown'])
    expect(g.flatMap((x) => x.rows).map((x) => x.idx)).toEqual(r.steps.map((_, i) => i))
  })
  it('lists the cards dealt on each street, runout cards land on showdown', () => {
    expect(g[0].cards).toEqual([])
    expect(g[1].cards).toEqual(['A♠', 'K♥', 'Q♦'])
    expect(g[2].cards).toEqual(['2♣'])
    expect(g[3].cards).toEqual(['9♠'])
  })
  it('pot at street start is the pot after the previous street', () => {
    expect(g[0].potStart).toBe(0)
    expect(g[1].potStart).toBe(r.steps[g[0].rows.at(-1).idx].pot)
  })
  it('row state', () => {
    expect([0, 1, 2].map((i) => rowState(i, 1))).toEqual(['past', 'active', 'future'])
  })
})
