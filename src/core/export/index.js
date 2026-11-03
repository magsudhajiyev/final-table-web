// Registry of export formats for the UI.
//   fn(hands, session) -> string   ('' when no hand is exportable)
// `hands` is always an array (pass [hand] for a single hand). Only hands with
// completeness "full" are exported.
import { exportSession, isAnalyzable } from './pokerstars.js'
import { exportSessionToCsv } from './csv.js'
import { exportOhh } from './ohh.js'
import { exportPhhs } from './phh.js'
import { exportSolverSpots } from './solverSpot.js'

const anyFull = (hands) => hands.some(isAnalyzable)

export const formats = [
  {
    id: 'pokerstars',
    label: 'PokerStars hand history (GTO Wizard, PT4, HM3, Hand2Note, HRC)',
    ext: 'txt',
    mime: 'text/plain',
    fn: (hands, session = {}) => exportSession(session, hands),
  },
  {
    id: 'csv',
    label: 'CSV (one row per action)',
    ext: 'csv',
    mime: 'text/csv',
    fn: (hands, session = {}) => (anyFull(hands) ? exportSessionToCsv(session, hands) : ''),
  },
  {
    id: 'ohh',
    label: 'Open Hand History (OHH JSON)',
    ext: 'ohh',
    mime: 'application/json',
    fn: (hands, session = {}) => exportOhh(hands, session),
  },
  {
    id: 'phh',
    label: 'PHH (PokerKit TOML)',
    ext: 'phhs',
    mime: 'text/plain',
    fn: (hands, session = {}) => exportPhhs(hands, session),
  },
  {
    id: 'solver-spot',
    label: 'Solver spot summary (text)',
    ext: 'txt',
    mime: 'text/plain',
    fn: (hands, session = {}) => exportSolverSpots(hands, session),
  },
]

export const formatById = (id) => formats.find((f) => f.id === id) ?? null

export { exportSession as exportPokerStars, exportSessionToCsv, exportOhh, exportPhhs, exportSolverSpots }
export { exportHand as exportPokerStarsHand } from './pokerstars.js'
