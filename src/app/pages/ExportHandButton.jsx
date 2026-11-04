import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAppT } from '../strings'
import { PrimaryButton } from '../ui'
import { getQuota, consumeQuota, remaining } from '../data/exportQuota'
import { buildHandText, writeClipboard, quotaMessageKey } from '../data/handExport'
import { capture } from '../analytics'

// One click: build the PokerStars text, check the quota (Pro only, like Export.jsx),
// copy to the clipboard. With ClipboardItem the quota check runs INSIDE the clipboard
// write promise, so the user gesture is kept even though the check is async.
export default function ExportHandButton({ hand, session, sessionId, tier }) {
  const t = useAppT()
  const limited = tier === 'pro'
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { key, params, tone }
  const [retryText, setRetryText] = useState(null)
  const [quota, setQuota] = useState(null)
  const timer = useRef(null)
  const reduce = !!useReducedMotion()
  const btnRef = useRef(null)
  const idRef = useRef(0)
  const [caretX, setCaretX] = useState(24)
  const loadQuota = () => { if (limited) getQuota().then(setQuota).catch(() => setQuota(null)) }
  useEffect(() => { loadQuota(); return () => clearTimeout(timer.current) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const q = quota && quota.hand
  const outOfQuota = limited && remaining(q) === 0

  const show = (m, ms) => { if (btnRef.current) setCaretX(btnRef.current.offsetWidth / 2); setMsg({ ...m, id: ++idRef.current }); clearTimeout(timer.current); if (ms) timer.current = setTimeout(() => setMsg(null), ms) }
  const fail = (key, result = 'failed') => { capture('web_hand_exported', { format: 'pokerstars', result }); show({ key, params: { limit: q?.limit ?? 30 }, tone: 'error' }, 4500) }

  const run = async () => {
    setBusy(true); setMsg(null); setRetryText(null)
    try {
      const text = buildHandText(hand, session, sessionId)
      if (!text) return fail('app.export.nothing')
      const quotaP = limited ? consumeQuota('hand', 1) : Promise.resolve({ allowed: true })
      let res = null
      const blobP = quotaP.then((r) => {
        res = r
        if (!r.allowed) throw new Error(r.reason)
        return new Blob([text], { type: 'text/plain' })
      })
      blobP.catch(() => {})
      let copied = false, viaClipboardItem = false
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
        try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blobP })]); copied = true; viaClipboardItem = true } catch { /* try the fallbacks */ }
      }
      if (!copied) {
        res = res || await quotaP
        if (!res.allowed) return fail(quotaMessageKey(res.reason), 'quota_blocked')
        copied = await writeClipboard(text)
      }
      if (!res || !res.allowed) return fail(quotaMessageKey(res && res.reason), 'quota_blocked')
      if (copied) { capture('web_hand_exported', { format: 'pokerstars', result: viaClipboardItem ? 'copied' : 'fallback' }); show({ key: 'app.replay.copiedShort', tone: 'note' }, 1600); loadQuota() } else { setRetryText(text); fail('app.replay.copyFailedShort') }
    } finally {
      setBusy(false)
    }
  }
  const retry = async () => {
    const ok = await writeClipboard(retryText)
    if (ok) { setRetryText(null); capture('web_hand_exported', { format: 'pokerstars', result: 'fallback' }); show({ key: 'app.replay.copiedShort', tone: 'note' }, 1600) } else fail('app.replay.copyFailedShort')
  }
  const tip = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.85 },
    animate: reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.95 },
    transition: reduce ? { duration: 0.12 } : { type: 'spring', stiffness: 520, damping: 30 },
  }
  const ok = msg && msg.tone === 'note'
  return (
    <div className="fa-export-row">
      <span className="fa-tip-anchor" ref={btnRef}>
        <PrimaryButton small variant="ghost" onClick={run} disabled={busy || outOfQuota}>{t('app.export.button')}</PrimaryButton>
        <AnimatePresence mode="wait" initial={false}>
          {msg && (
            <motion.span key={msg.id} className={`fa-tip ${ok ? 'fa-tip-ok' : 'fa-tip-err'}`} role="status" aria-live="polite"
              style={{ '--tip-x': `${caretX}px`, transformOrigin: `${caretX}px 100%` }} {...tip}>
              {ok && (
                <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
              {t(msg.key, msg.params)}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      {retryText && <PrimaryButton small onClick={retry}>{t('app.replay.copyRetry')}</PrimaryButton>}
      {outOfQuota && !msg && <span className="fa-export-msg fa-error">{t('app.export.quotaExceeded', { limit: q?.limit ?? 30 })}</span>}
    </div>
  )
}
