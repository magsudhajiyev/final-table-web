// Maps a `shared_hands/{id}` document (written by the mobile app's HandSharingService)
// to the hand model the dashboard replay expects. Pure.
// Privacy: only what the shared doc carries is used, and per-action player ids are dropped
// (the old public page never showed them either).
const KEEP_ACTION = ['player', 'action', 'street', 'amount', 'playerStack', 'playerPosition', 'buttonPosition', 'isCurrentUser']

export function sharedToHand(d) {
  const doc = d || {}
  const actions = Array.isArray(doc.actions)
    ? doc.actions.map((a) => Object.fromEntries(KEEP_ACTION.filter((k) => a && a[k] !== undefined).map((k) => [k, a[k]])))
    : []
  const hidden = doc.hideHoleCards === true
  return {
    handNumber: doc.handNumber,
    smallBlind: doc.smallBlind,
    bigBlind: doc.bigBlind,
    gameType: doc.gameType,
    playerCount: doc.playerCount,
    heroPositionName: doc.heroPositionName,
    heroSeatNumber: doc.heroSeatNumber,
    buttonPosition: doc.buttonPosition,
    potAmount: doc.potAmount,
    boardCards: doc.boardCards || {},
    ourHoleCards: hidden ? null : doc.ourHoleCards || null,
    hideHoleCards: hidden,
    winnerId: doc.winnerId,
    isChoppedPot: !!doc.isChoppedPot,
    choppedWinners: Array.isArray(doc.choppedWinners) ? doc.choppedWinners : [],
    playerNames: doc.playerNames || {},
    showdownData: doc.showdownData || null,
    actions,
  }
}

export function winnerLabel(hand) {
  const n = hand.playerNames || {}
  const nm = (s) => n[String(s)] || `P${s}`
  if (hand.isChoppedPot && hand.choppedWinners.length) {
    return hand.choppedWinners.length <= 2 ? hand.choppedWinners.map(nm).join(', ') : `${hand.choppedWinners.length}`
  }
  return hand.winnerId ? nm(hand.winnerId) : null
}
