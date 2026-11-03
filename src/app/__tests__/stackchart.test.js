import { describe, it, expect } from 'vitest'
import { handInfo, pointDelta } from '../pages/StackChart.jsx'

describe('stack chart helpers', () => {
  const hands = [{ handNumber: 3, heroPositionName: 'BTN', ourHoleCards: { card1: 'A♠', card2: 'K♥' } }, { handNumber: 4 }]
  it('links by hand number, not list position', () => {
    expect(handInfo(hands, 3)).toMatchObject({ position: 'BTN', cards: ['A♠', 'K♥'] })
    expect(handInfo(hands, 4).cards).toEqual([])
    expect(handInfo(hands, 9)).toBeNull()
    expect(handInfo(null, 3)).toBeNull()
  })
  it('computes change vs previous point', () => {
    const pts = [{ y: 100 }, { y: 130 }, { y: 90 }]
    expect([0, 1, 2].map((i) => pointDelta(pts, i))).toEqual([null, 30, -40])
  })
})
