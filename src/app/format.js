import { toDate } from './time.js'
import { getCurrency, withSymbol } from './currency.js'

// Port of the app's formatBlindValue.
export function formatBlindValue(v) {
  const n = Number(v) || 0
  if (n === Math.round(n)) return String(Math.round(n))
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

export function formatStakes(sb, bb, isCash) {
  const a = formatBlindValue(sb)
  const b = formatBlindValue(bb)
  if (!isCash) return `${a}/${b}`
  const cur = getCurrency()
  // Suffix currencies read "1/2 zł"; prefix ones "$1/$2".
  return cur.suffix ? withSymbol(`${a}/${b}`, cur) : `${withSymbol(a, cur)}/${withSymbol(b, cur)}`
}

function compact(n) {
  const a = Math.abs(n)
  if (a >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
  if (a >= 1e4) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
  return String(Math.round(n * 100) / 100)
}

export function formatAmount(v, isCash) {
  if (v == null || isNaN(v)) return '-'
  const c = compact(Number(v))
  return isCash ? withSymbol(c, getCurrency()) : c
}

export function formatNet(v, isCash) {
  if (v == null || isNaN(v)) return '-'
  const sign = v > 0 ? '+' : v < 0 ? '-' : ''
  const c = compact(Math.abs(v))
  const body = isCash ? withSymbol(c, getCurrency()) : c
  return `${sign}${body}`
}

export function formatDuration(mins) {
  if (mins == null || mins < 0) return '-'
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export function formatDate(v) {
  const d = toDate(v)
  if (!d) return '-'
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatPct(num, den) {
  if (!den || den <= 0) return '-'
  return `${((num / den) * 100).toFixed(1)}%`
}
