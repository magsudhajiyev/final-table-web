// Port of the RFI baseline from poker_friend_app/lib/services/drill_gto_charts.dart
// (DrillGtoCharts.rfi, openRange, combosOf, coverageOf). The chart data is loaded from
// __fixtures__/baseline_charts.json (generated from Dart by the parity generator), so
// it stays in sync; re-run scripts/sync-parity-fixtures.mjs after a chart change.
//
// Public API:
//   RFI                       { EP, MP, CO, BTN, SB: Set<handClass> }  (~100BB open charts)
//   ALL_HAND_CLASSES          sorted 169 hand classes
//   combosOf(handClass)       pair 6, suited 4, offsuit 12
//   coverageOf(set)           combo share of 1326, in percent (0..100)
//   openRange(posGroup)       Set; exact-match key, any other value (incl. 'BB') falls back to MP
import data from './__fixtures__/baseline_charts.json'

export const RFI = Object.fromEntries(
  Object.entries(data.rfi).map(([pos, list]) => [pos, new Set(list)]),
)

export const ALL_HAND_CLASSES = data.allHandClasses

export function combosOf(handClass) {
  if (handClass.length === 2) return 6
  return handClass.endsWith('s') ? 4 : 12
}

export function coverageOf(set) {
  let combos = 0
  for (const hc of set) combos += combosOf(hc)
  return (combos / 1326) * 100
}

export function openRange(posGroup) {
  return Object.hasOwn(RFI, posGroup) ? RFI[posGroup] : RFI.MP
}
