// Pure placement math for the replay table. Sizes mirror the clamp() values in
// theme/replay.css (container-relative to the table width w). All coordinates
// are pixels relative to the seat's avatar centre, y pointing down.
const clamp = (lo, v, hi) => Math.min(hi, Math.max(lo, v))

export function metrics(w, land) {
  const cq = w / 100
  return {
    av: clamp(land ? 30 : 28, cq * (land ? 4.6 : 6.2), land ? 46 : 44),
    cw: clamp(land ? 25 : 23, cq * (land ? 4.37 : 7.36), land ? 55 : 46),
    hcw: clamp(land ? 40 : 34, cq * (land ? 7.6 : 12.5), land ? 88 : 66),
    pw: clamp(60, cq * 13, 98),
    ph: Math.ceil(1.1 * clamp(9, cq * 1.7, 12) + 1.1 * clamp(9, cq * 1.55, 11.5) + 8),
    bf: clamp(9.5, cq * 1.7, 12.5),
  }
}

// Rects (x0,y0,x1,y1) covering the whole seat block: avatar, name plate, shown cards.
export function seatBlock(m, { cx = 0, hasCards = false, isHero = false } = {}) {
  const r = m.av / 2
  const off = cx * ((m.pw - m.av) / 2)
  const rects = [
    { x0: -r, y0: -r, x1: r, y1: r },
    { x0: off - m.pw / 2, y0: r - 3, x1: off + m.pw / 2, y1: r - 3 + m.ph },
  ]
  if (hasCards) {
    const cw = isHero ? m.hcw : m.cw
    const width = (isHero ? 1.84 : 2.06) * cw * 1.08
    const bottom = -r + (isHero ? 0.35 : 0.3) * m.av
    rects.push({ x0: -width / 2, y0: bottom - 1.3 * cw * 1.08, x1: width / 2, y1: bottom })
  }
  return rects
}

// Rough pill size for a label of `chars` characters (mono font, 8px side padding, 1.5px border).
export const chipSize = (m, chars = 5) => ({ w: Math.ceil(chars * 0.62 * m.bf + 19), h: Math.ceil(m.bf * 1.2 + 7) })

const hit = (a, b, gap) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap
const around = (c, s) => ({ x0: c.x - s.w / 2, y0: c.y - s.h / 2, x1: c.x + s.w / 2, y1: c.y + s.h / 2 })
const unit = (d) => { const n = Math.hypot(d.x, d.y) || 1; return { x: d.x / n, y: d.y / n } }
const rot = (d, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { x: d.x * c - d.y * s, y: d.x * s + d.y * c } }

// Smallest step along `dir` (unit) where a box of `size` clears every obstacle.
function slide(dir, size, obstacles, gap) {
  for (let t = 0; t <= 700; t += 2) {
    const c = { x: dir.x * t, y: dir.y * t }
    const box = around(c, size)
    if (!obstacles.some((o) => hit(box, o, gap))) return { ...c, t }
  }
  return { x: dir.x * 700, y: dir.y * 700, t: 700 }
}

// Bet chip: on the line seat -> table centre, clear of the whole seat block.
// `toCentre` is the pixel vector from the seat to the table centre.
export function placeChip(m, block, toCentre, size) {
  const { x, y } = slide(unit(toCentre), size, block, 4)
  return { x, y }
}

// Dealer disc: beside the seat block (centre side), clear of block and chip.
export function placeDealer(m, block, toCentre, chipBox) {
  const d = unit(toCentre)
  const dd = m.av * 0.68
  const obstacles = chipBox ? [...block, chipBox] : block
  let best = null
  for (const deg of [55, -55, 90, -90, 125, -125]) {
    const r = slide(rot(d, deg), { w: dd, h: dd }, obstacles, 3)
    if (!best || r.t < best.t - 1) best = r
  }
  return { x: best.x, y: best.y }
}

export const chipRect = (off, size) => around(off, size)
