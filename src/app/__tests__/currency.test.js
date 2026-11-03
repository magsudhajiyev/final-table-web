import { describe, it, expect, beforeEach } from 'vitest'
import { resolveCurrencyCode, setCurrencyCode, getCurrency, currencyByCode } from '../currency.js'
import { formatStakes, formatAmount, formatNet } from '../format.js'

describe('currency resolution', () => {
  it('user doc code wins, else USD', () => {
    expect(resolveCurrencyCode('PLN')).toBe('PLN')
    expect(resolveCurrencyCode(null)).toBe('USD')
    expect(resolveCurrencyCode('XXX')).toBe('USD')
    expect(resolveCurrencyCode(undefined)).toBe('USD')
  })
  it('knows the app table', () => {
    expect(currencyByCode('PLN').suffix).toBe(true)
    expect(currencyByCode('RON').symbol).toBe('lei')
  })
})

describe('money formatting with currency', () => {
  beforeEach(() => { setCurrencyCode('USD') })
  it('USD keeps the old output', () => {
    expect(formatStakes(1, 2, true)).toBe('$1/$2')
    expect(formatAmount(150, true)).toBe('$150')
    expect(formatNet(-150, true)).toBe('-$150')
  })
  it('PLN is a suffix', () => {
    setCurrencyCode('PLN')
    expect(getCurrency().code).toBe('PLN')
    expect(formatStakes(1, 2, true)).toBe('1/2 zł')
    expect(formatAmount(150, true)).toBe('150 zł')
    expect(formatNet(-150, true)).toBe('-150 zł')
    expect(formatNet(12000, true)).toBe('+12K zł')
  })
  it('EUR is a prefix', () => {
    setCurrencyCode('EUR')
    expect(formatStakes(0.5, 1, true)).toBe('€0.5/€1')
  })
  it('tournament chips stay unformatted', () => {
    setCurrencyCode('PLN')
    expect(formatStakes(100, 200, false)).toBe('100/200')
    expect(formatAmount(1500, false)).toBe('1500')
    expect(formatNet(-1500, false)).toBe('-1500')
  })
  it('ignores unknown codes', () => {
    expect(setCurrencyCode('NOPE')).toBe(false)
  })
})
