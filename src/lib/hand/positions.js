// Seat -> position name (mirrors the Flutter PokerPositions logic).
// Copied from HandViewer.jsx / AdminPage.jsx; those files should be switched
// to import this module later.
const NAMES = {
  2: ['BTN', 'BB'],
  3: ['BTN', 'SB', 'BB'],
  4: ['BTN', 'SB', 'BB', 'UTG'],
  5: ['BTN', 'SB', 'BB', 'UTG', 'CO'],
  6: ['BTN', 'SB', 'BB', 'UTG', 'MP', 'CO'],
  7: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'CO'],
  8: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'CO'],
  9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'CO'],
}

export function getPositionName(seatNumber, buttonPosition, playerCount) {
  if (playerCount <= 1) return '?'
  const order = []
  for (let i = 0; i < playerCount; i++) order.push(((buttonPosition - 1 + i) % playerCount) + 1)
  const names = NAMES[playerCount] || NAMES[9]
  const idx = order.indexOf(seatNumber)
  if (idx < 0 || idx >= names.length) return '?'
  return names[idx]
}
