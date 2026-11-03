import { describe, it, expect } from 'vitest'
import { resolveHandNav } from '../pages/handNav.js'

const hands = [{ handNumber: 5 }, { handNumber: 2 }, { handNumber: 9 }, { handNumber: 2 }]
describe('resolveHandNav', () => {
  it('finds neighbours in hand-number order, skipping gaps', () => {
    expect(resolveHandNav(hands, 5)).toEqual({ prev: 2, next: 9, index: 1, total: 3 })
  })
  it('first and last have no prev / next', () => {
    expect(resolveHandNav(hands, 2)).toMatchObject({ prev: null, next: 5, index: 0 })
    expect(resolveHandNav(hands, '9')).toMatchObject({ prev: 5, next: null, index: 2 })
  })
  it('handles a hand missing from the list and an empty list', () => {
    expect(resolveHandNav(hands, 6)).toMatchObject({ prev: 5, next: 9, index: -1 })
    expect(resolveHandNav(null, 1)).toEqual({ prev: null, next: null, index: -1, total: 0 })
  })
})
