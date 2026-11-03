import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { translations, translate } from '../strings.js'
import { quickStats } from '../stats.js'
import { chartPoints } from '../pages/StackChart.jsx'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
function walk(d) {
  return readdirSync(d).flatMap((f) => {
    const p = join(d, f)
    return statSync(p).isDirectory() ? (f === '__tests__' ? [] : walk(p)) : [p]
  })
}

describe('strings', () => {
  const src = walk(root).filter((f) => /\.(jsx?|)$/.test(f) && /\.jsx?$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n')
  it('every literal t("app.*") key exists', () => {
    const keys = [...src.matchAll(/['"`](app\.[A-Za-z0-9_.]+)['"`]/g)].map((m) => m[1])
    const missing = keys.filter((k) => !(k in translations.en))
    expect(missing).toEqual([])
  })
  it('dynamic key families exist', () => {
    for (const k of ['won', 'lost', 'chopped']) expect(translations.en[`app.hand.${k}`]).toBeTruthy()
    for (const k of ['fold', 'check', 'call', 'bet', 'raise', 'allin', 'blind']) expect(translations.en[`app.action.${k}`]).toBeTruthy()
    for (const k of ['stats', 'leaks', 'range', 'export']) expect(translations.en[`app.nav.${k}`]).toBeTruthy()
  })
  it('interpolates and falls back to English for other locales', () => {
    expect(translate('de', 'app.overview.greeting', { name: 'Ann' })).toBe('Hi, Ann')
  })
})

describe('stats + chart', () => {
  it('uses totalHands - walksCount as VPIP/PFR denominator', () => {
    const q = quickStats({ totalHands: 120, walksCount: 20, vpipCount: 25, pfrCount: 10, handsPlayed: 30 })
    expect(q.vpip).toBe(25)
    expect(q.pfr).toBe(10)
  })
  it('chart ignores markers, tolerates new kinds', () => {
    const pts = chartPoints([
      { changeType: 'initial', stackSize: 100 }, { changeType: 'fold_run', stackSize: 99 },
      { changeType: 'pending', stackSize: 99 }, { changeType: 'stack_check', stackSize: 120 }, { changeType: 'win' },
    ])
    expect(pts.map((p) => p.y)).toEqual([100, 120])
  })
})
