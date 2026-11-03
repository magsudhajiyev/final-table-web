import { describe, it, expect } from 'vitest'
import { metrics, seatBlock, chipSize, placeChip, placeDealer, chipRect } from '../pages/replayLayout.js'

const hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
const rectAt = (c, w, h) => ({ x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 })

describe('replay layout', () => {
  for (const [w, land] of [[360, false], [900, true], [1000, true]]) {
    const m = metrics(w, land)
    const size = chipSize(m, 6)
    // seat -> centre directions for a top, side, bottom and corner seat
    const dirs = { top: { x: 0, y: 1 }, left: { x: 1, y: 0 }, right: { x: -1, y: 0 }, hero: { x: 0, y: -1 }, corner: { x: 1, y: -1 }, topLeft: { x: 1, y: 1 } }
    for (const [name, d] of Object.entries(dirs)) {
      for (const hasCards of [false, true]) {
        it(`chip clears the seat block: w=${w} ${name} cards=${hasCards}`, () => {
          const cx = -d.x / Math.hypot(d.x, d.y)
          const block = seatBlock(m, { cx, hasCards, isHero: name === 'hero' })
          const off = placeChip(m, block, d, size)
          const box = rectAt(off, size.w, size.h)
          expect(block.some((b) => hits(box, b))).toBe(false)
          // and it lies on the seat -> centre line
          const n = Math.hypot(d.x, d.y)
          expect(off.x * d.y - off.y * d.x).toBeCloseTo(0, 0)
          expect(off.x * d.x + off.y * d.y).toBeGreaterThan(0)
          expect(n).toBeGreaterThan(0)
        })
        it(`dealer clears block and chip: w=${w} ${name} cards=${hasCards}`, () => {
          const cx = -d.x / Math.hypot(d.x, d.y)
          const block = seatBlock(m, { cx, hasCards, isHero: name === 'hero' })
          const off = placeChip(m, block, d, size)
          const chip = chipRect(off, size)
          const p = placeDealer(m, block, d, chip)
          const dd = m.av * 0.68
          const box = rectAt(p, dd, dd)
          expect([...block, chip].some((b) => hits(box, b))).toBe(false)
        })
      }
    }
  }
  it('villain cards use the enlarged clamp values', () => {
    expect(metrics(360, false).cw).toBeCloseTo(26.5, 1) // 7.36cqw
    expect(metrics(100, false).cw).toBe(23) // min
    expect(metrics(2000, false).cw).toBe(46) // max
    expect(metrics(900, true).cw).toBeCloseTo(39.33, 1) // 4.37cqw
    expect(metrics(2000, true).cw).toBe(55)
  })
  it('hero chip sits above the hero cards', () => {
    const m = metrics(900, true)
    const block = seatBlock(m, { hasCards: true, isHero: true })
    const off = placeChip(m, block, { x: 0, y: -1 }, chipSize(m, 3))
    const cardsTop = Math.min(...block.map((b) => b.y0))
    expect(off.y + chipSize(m, 3).h / 2).toBeLessThanOrEqual(cardsTop)
  })
})
