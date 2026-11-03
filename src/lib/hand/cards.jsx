// Card faces copied from HandViewer.jsx (kept visually identical; HandViewer and
// AdminPage should be switched to import this module later). Adds a 'mini' size.
export function SuitIcon({ suit, size, color }) {
  // ♠ spade
  if (suit === '\u2660') {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill={color} xmlns="http://www.w3.org/2000/svg">
        <path d="M50 5 C50 5 10 35 10 58 C10 72 20 80 33 80 C39 80 44 77 47 73 C45 80 42 86 35 90 L65 90 C58 86 55 80 53 73 C56 77 61 80 67 80 C80 80 90 72 90 58 C90 35 50 5 50 5Z"/>
      </svg>
    )
  }
  // ♥ heart
  if (suit === '\u2665') {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill={color} xmlns="http://www.w3.org/2000/svg">
        <path d="M50 85 C50 85 10 58 10 33 C10 18 21 8 35 8 C42 8 48 12 50 17 C52 12 58 8 65 8 C79 8 90 18 90 33 C90 58 50 85 50 85Z"/>
      </svg>
    )
  }
  // ♦ diamond
  if (suit === '\u2666') {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill={color} xmlns="http://www.w3.org/2000/svg">
        <path d="M50 5 L92 50 L50 95 L8 50 Z"/>
      </svg>
    )
  }
  // ♣ club
  if (suit === '\u2663') {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill={color} xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="28" r="20"/>
        <circle cx="28" cy="62" r="20"/>
        <circle cx="72" cy="62" r="20"/>
        <rect x="43" y="60" width="14" height="32"/>
        <rect x="30" y="88" width="40" height="8" rx="4"/>
      </svg>
    )
  }
  return <span style={{ fontSize: size }}>{suit}</span>
}

export function PlayingCard({ card, size = 'normal' }) {
  if (!card) return null
  const rank = card.slice(0, -1)
  const suit = card.slice(-1)
  const isRed = suit === '\u2665' || suit === '\u2666'
  const color = isRed ? '#D32F2F' : '#1a1a1a'

  const dims = {
    normal: { width: 34, height: 44, rankSize: 13, suitPx: 14, radius: 6 },
    small:  { width: 28, height: 36, rankSize: 11, suitPx: 11, radius: 5 },
    tiny:   { width: 28, height: 36, rankSize: 11, suitPx: 11, radius: 5 },
    mini:   { width: 22, height: 29, rankSize: 10, suitPx: 9, radius: 4 },
  }
  const d = dims[size] || dims.normal

  return (
    <div style={{
      width: d.width, height: d.height, background: '#fff', borderRadius: d.radius,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Roboto Mono', monospace", fontWeight: 700, color, lineHeight: 1,
      border: '1px solid rgba(255,255,255,0.2)',
      boxShadow: size === 'normal' ? '0 2px 6px rgba(0,0,0,0.25)' : '0 1px 3px rgba(0,0,0,0.15)',
      flexShrink: 0,
      gap: 2,
    }}>
      <span style={{ fontSize: d.rankSize }}>{rank}</span>
      <SuitIcon suit={suit} size={d.suitPx} color={color} />
    </div>
  )
}
