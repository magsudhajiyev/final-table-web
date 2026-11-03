import { describe, it, expect } from 'vitest'
import { formatBB, makeFormatter, bigBlindOf, loadUnit, saveUnit } from '../bbFormat.js'

describe('bb format', () => {
  it('converts with one decimal and trims .0', () => {
    expect(formatBB(25, 2)).toBe('12.5 BB')
    expect(formatBB(100, 2)).toBe('50 BB')
    expect(formatBB(1, 3)).toBe('0.3 BB')
    expect(formatBB(0, 2)).toBe('0 BB')
  })
  it('handles bad input', () => {
    expect(formatBB(null, 2)).toBe('-')
    expect(formatBB(5, 0)).toBe('-')
  })
  it('bigBlindOf reads the hand', () => {
    expect(bigBlindOf({ bigBlind: 2 })).toBe(2)
    expect(bigBlindOf({})).toBe(0)
    expect(bigBlindOf({ bigBlind: 'x' })).toBe(0)
  })
  it('formatter falls back to chips without a big blind', () => {
    expect(makeFormatter('bb', 2, false)(10)).toBe('5 BB')
    expect(makeFormatter('bb', 0, false)(10)).toBe('10')
    expect(makeFormatter('chips', 2, true)(10)).toBe('$10')
  })
  it('stores the choice and survives broken storage', () => {
    const mem = {}
    const st = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v } }
    expect(loadUnit(st)).toBe('chips')
    saveUnit('bb', st)
    expect(loadUnit(st)).toBe('bb')
    const bad = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') } }
    expect(loadUnit(bad)).toBe('chips')
    expect(() => saveUnit('bb', bad)).not.toThrow()
  })
})
