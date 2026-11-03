import { describe, it, expect } from 'vitest'
import { sharedToHand, winnerLabel } from '../sharedHand.js'
import { buildReplay } from '../data/replay.js'

const doc = {
  handNumber: 7, smallBlind: 1, bigBlind: 2, gameType: 'cash', playerCount: 3, heroSeatNumber: 1, buttonPosition: 3,
  potAmount: 30, winnerId: 3, playerNames: { 1: 'Me', 2: 'Vil', 3: 'Bob' }, hideHoleCards: false,
  ourHoleCards: { card1: 'A♠', card2: 'K♠' }, boardCards: { flop: ['A♦', '7♣', '2♥'] }, createdBy: 'uid123',
  actions: [
    { player: 3, action: 'raise', street: 'preflop', amount: 6, playerStack: 100, playerId: 'secret-opp-id', playerName: 'Bob' },
    { player: 1, action: 'call', street: 'preflop', amount: 5, playerStack: 99, playerId: 'hero-uid' },
  ],
}

describe('sharedToHand', () => {
  const h = sharedToHand(doc)
  it('drops identity fields not needed by the replay', () => {
    expect(JSON.stringify(h)).not.toMatch(/secret-opp-id|hero-uid|uid123/)
  })
  it('hides hole cards when the sharer asked to', () => {
    expect(h.ourHoleCards).toEqual(doc.ourHoleCards)
    expect(sharedToHand({ ...doc, hideHoleCards: true }).ourHoleCards).toBeNull()
  })
  it('is accepted by buildReplay', () => {
    const r = buildReplay(h)
    expect(r.seats.length).toBe(3)
    expect(r.steps.at(-1).kind).toBe('result')
  })
  it('survives a sparse doc', () => {
    expect(() => buildReplay(sharedToHand({}))).not.toThrow()
    expect(sharedToHand(null).actions).toEqual([])
  })
  it('winner label', () => {
    expect(winnerLabel(h)).toBe('Bob')
    expect(winnerLabel(sharedToHand({ ...doc, winnerId: null }))).toBeNull()
    expect(winnerLabel(sharedToHand({ ...doc, isChoppedPot: true, choppedWinners: [1, 2] }))).toBe('Me, Vil')
  })
})
