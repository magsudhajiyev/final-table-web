// One-hand PokerStars export for the replay page. Reuses the core exporter via
// exportModel (no new formatting logic here).
import { formats } from '../../core/export/index.js'
import { renderExport, sessionForExport } from '../exportModel.js'

export function buildHandText(hand, session, sessionId) {
  const format = formats.find((f) => f.id === 'pokerstars')
  if (!format || !hand) return ''
  return renderExport(format, [{ session: sessionForExport(session), hands: [{ ...hand, sessionId }] }]) || ''
}

// Hidden-textarea fallback for browsers without the async clipboard API.
export function legacyCopy(text) {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return !!ok
  } catch {
    return false
  }
}

export async function writeClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall through to the legacy path */ }
  return legacyCopy(text)
}

// Same message keys as Export.jsx for a refused quota check.
export const QUOTA_MESSAGE_KEY = {
  quota_exceeded: 'app.export.quotaExceeded',
  subscription_required: 'app.export.subscriptionRequired',
}
export const quotaMessageKey = (reason) => QUOTA_MESSAGE_KEY[reason] || 'app.export.quotaUnavailable'
