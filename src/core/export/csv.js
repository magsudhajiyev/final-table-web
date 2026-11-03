// Port of lib/services/csv_export_service.dart (formatting only).
// Amounts print like Dart doubles ("6.0", never "6"). Output must equal the
// Dart goldens exactly.
import { isAnalyzable, dartDouble } from './pokerstars.js'

export const CSV_HEADER = 'Hand#,Street,Seat,Player,Action,Amount,Pot,Board,HoleCards'

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v)

/** Dart `'$x'` for a dynamic value: null prints "null". */
const str = (v) => (v === undefined ? 'null' : String(v))

/** Newlines/tabs become spaces; commas and quotes get RFC 4180 quoting. */
function sanitizeCsvField(value) {
  let v = value.replace(/[\n\r\t]+/g, ' ')
  if (v.includes(',') || v.includes('"')) v = '"' + v.replaceAll('"', '""') + '"'
  return v
}

function formatBoardForStreet(board, street) {
  const flop = Array.isArray(board.flop) ? board.flop : null
  const turn = typeof board.turn === 'string' ? board.turn : null
  const river = typeof board.river === 'string' ? board.river : null
  switch (String(street).toLowerCase()) {
    case 'flop':
      return flop && flop.length ? flop.join('') : ''
    case 'turn':
      return `${flop ? flop.join('') : ''}${turn ?? ''}`
    case 'river':
      return `${flop ? flop.join('') : ''}${turn ?? ''}${river ?? ''}`
    default:
      return ''
  }
}

const POT_ACTIONS = new Set(['small-blind', 'big-blind', 'bet', 'raise', 'call', 'all-in'])

/** One hand as CSV (header first). Non-full hands give the header only. */
export function exportHandToCsv(hand) {
  let csv = CSV_HEADER + '\n'
  if (!isAnalyzable(hand)) return csv

  if (hand.isChoppedPot === true) {
    csv += `# CHOPPED POT - Hand ${hand.handNumber ?? 'N/A'}\n`
    const winners = Array.isArray(hand.choppedWinners) ? hand.choppedWinners : null
    const names = isObj(hand.playerNames) ? hand.playerNames : {}
    if (winners && winners.length) {
      csv += `# Winners: ${winners.map((s) => names[String(s)] ?? `Seat ${s}`).join(',')}\n`
    }
    if (typeof hand.sharePerWinner === 'number') {
      csv += `# Share per winner: $${hand.sharePerWinner.toFixed(2)}\n`
    }
  }

  const actions = Array.isArray(hand.actions) ? hand.actions : []
  const names = isObj(hand.playerNames) ? hand.playerNames : {}
  const heroSeat = Number.isInteger(hand.heroSeatNumber) ? hand.heroSeatNumber : null
  const hole = isObj(hand.ourHoleCards) ? hand.ourHoleCards : null
  const board = isObj(hand.boardCards) ? hand.boardCards : {}

  let pot = 0
  for (const action of actions) {
    if (!isObj(action)) continue
    const handNumber = hand.handNumber ?? ''
    const street = action.street ?? ''
    const seat = action.player ?? ''
    const name = sanitizeCsvField(String(action.playerName ?? names[String(seat)] ?? `Seat ${seat}`))
    const type = action.action ?? ''
    let amount = typeof action.amount === 'number' ? action.amount : 0
    if (!Number.isFinite(amount) || amount < 0) amount = 0
    if (POT_ACTIONS.has(type)) pot += amount

    let holeStr = ''
    if (heroSeat != null && seat === heroSeat && hole) {
      const c1 = typeof hole.card1 === 'string' ? hole.card1 : ''
      const c2 = typeof hole.card2 === 'string' ? hole.card2 : ''
      if (c1 && c2) holeStr = `${c1}${c2}`
    }
    const boardStr = formatBoardForStreet(board, street)
    csv += `${str(handNumber)},${str(street)},${str(seat)},${name},${str(type)},${dartDouble(amount)},${dartDouble(pot)},${boardStr},${holeStr}\n`
  }
  return csv
}

/** A session as CSV: metadata comments, one header, then every full hand. */
export function exportSessionToCsv(session, hands) {
  let csv = ''
  csv += `# Session: ${session.sessionName ?? 'Poker Session'}\n`
  const gt = session.gameType
  const gts = gt == null ? null : String(gt)
  const gameTypeName = gts?.includes('cash') ? 'Cash Game' : gts?.includes('tournament') ? 'Tournament' : 'Unknown'
  csv += `# Game Type: ${gameTypeName}\n`

  if (session.smallBlind != null && session.bigBlind != null) {
    csv += `# Blinds: $${session.smallBlind}/$${session.bigBlind}\n`
  }
  if (session.startTime != null) csv += `# Start: ${session.startTime}\n`
  if (session.endTime != null) csv += `# End: ${session.endTime}\n`
  csv += `# Total: ${session.totalHands ?? hands.length} hands\n`
  csv += '#\n'
  csv += CSV_HEADER + '\n'

  for (const hand of hands) {
    if (!isAnalyzable(hand)) continue
    const lines = exportHandToCsv(hand).split('\n')
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim()
      if (line !== '') csv += line + '\n'
    }
  }
  return csv
}
