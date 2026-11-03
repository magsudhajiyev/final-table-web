import { describe, it, expect } from 'vitest'
import { buildReplay } from '../data/replay.js'

const hand = {
  heroSeatNumber: 1, buttonPosition: 3, playerCount: 3, smallBlind: 1, bigBlind: 2, winnerId: 1, potAmount: 0,
  playerNames: { 1: 'Me', 2: 'Vil', 3: 'Bob' },
  boardCards: { flop: ['A♠', 'K♥', 'Q♦'], turn: '2♣', river: '9♠' },
  actions: [
    { player: 3, action: 'raise', street: 'preflop', amount: 6, playerStack: 100, playerPosition: 'BTN' },
    { player: 1, action: 'call', street: 'preflop', amount: 5, playerStack: 99 },
    { player: 2, action: 'fold', street: 'preflop', playerStack: 98 },
    { player: 1, action: 'check', street: 'flop', playerStack: 94 },
    { player: 3, action: 'bet', street: 'flop', amount: 8, playerStack: 94 },
    { player: 1, action: 'raise', street: 'flop', amount: 20, playerStack: 94 },
    { player: 3, action: 'call', street: 'flop', amount: 12, playerStack: 86 },
  ],
}

describe('buildReplay', () => {
  const r = buildReplay(hand)
  it('posts synthetic blinds from positions, then deal step first', () => {
    expect(r.steps[0].kind).toBe('deal')
    expect(r.steps[1]).toMatchObject({ action: 'blind', seat: 1, put: 1 }) // seat1 = SB (btn 3)
    expect(r.steps[2]).toMatchObject({ action: 'blind', seat: 2, put: 2 })
  })
  it('preflop raise is a TOTAL, call is actual chips', () => {
    const raise = r.steps.find((s) => s.action === 'raise' && s.street === 'preflop')
    expect(raise.put).toBe(6)
    expect(raise.pot).toBe(1 + 2 + 6)
    const call = r.steps.find((s) => s.action === 'call' && s.street === 'preflop')
    expect(call.pot).toBe(9 + 5)
  })
  it('postflop raise is ADDITIONAL and bets reset per street', () => {
    const bet = r.steps.find((s) => s.action === 'bet')
    expect(bet.bets[3]).toBe(8)
    expect(bet.pot).toBe(14 + 2 + 0 + 8 - 2) // seat2 folded after posting 2: pot 6+6+2=14, +8
    const raise = r.steps.find((s) => s.action === 'raise' && s.street === 'flop')
    expect(raise.pot).toBe(22 + 20)
  })
  it('board is revealed by street', () => {
    expect(r.steps.find((s) => s.street === 'preflop' && s.action === 'raise').board).toEqual([])
    expect(r.steps.find((s) => s.action === 'bet').board).toHaveLength(3)
  })
  it('tracks folded seats and stacks', () => {
    const last = r.steps[r.steps.length - 2]
    expect(last.folded).toEqual([2])
    expect(last.stacks[3]).toBe(100 - 6 - 8 - 12)
  })
  it('final step reveals full board and awards the pot', () => {
    const fin = r.steps[r.steps.length - 1]
    expect(fin.kind).toBe('result')
    expect(fin.board).toHaveLength(5)
    expect(fin.winners).toEqual([1])
  })
})
