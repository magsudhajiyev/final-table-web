import { useEffect, useMemo, useState, useCallback } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, EmptyState, Segmented, LoadProgress, PrimaryButton, SkeletonCard } from '../ui'
import { useAllHands } from '../data/useAllHands'
import { getQuota, consumeQuota, remaining } from '../data/exportQuota'
import { parseScope, selectForExport, sessionsFromItems, countHands, renderExport, firstHandPreview } from '../exportModel'
import { formats } from '../../core/export/index.js'
import { makeFileName, downloadText } from '../../core/export/download.js'
import { formatDate } from '../format'
import { capture } from '../analytics'
import { EASE_OUT } from '../motion'

const HINT_KEY = { pokerstars: 'app.export.hint.pokerstars', csv: 'app.export.hint.csv', ohh: 'app.export.hint.ohh', phh: 'app.export.hint.phh', 'solver-spot': 'app.export.hint.solver' }
const LABEL_KEY = { pokerstars: 'app.export.fmt.pokerstars', csv: 'app.export.fmt.csv', ohh: 'app.export.fmt.ohh', phh: 'app.export.fmt.phh', 'solver-spot': 'app.export.fmt.solver' }

function ScopePicker({ sc, setSc, sessions, handsOfSession }) {
  const t = useAppT()
  const update = (patch) => setSc({ ...sc, ...patch })
  const sessionSelect = (
    <select className="fa-select" aria-label={t('app.export.session')} value={sc.sessionId} onChange={(e) => update({ sessionId: e.target.value, handNumber: '' })}>
      <option value="">{t('app.export.pickSession')}</option>
      {sessions.map((s) => <option key={s.id} value={s.id}>{(s.session.sessionName || t('app.session.untitled'))} · {formatDate(s.session.start)} · {s.count}</option>)}
    </select>
  )
  return (
    <>
      <div className="fa-toolbar">
        <Segmented name="exp-scope" label={t('app.export.scope')} value={sc.scope} onChange={(v) => update({ scope: v })}
          options={[{ value: 'hand', label: t('app.export.scopeHand') }, { value: 'session', label: t('app.export.scopeSession') }, { value: 'filter', label: t('app.export.scopeFilter') }]} />
      </div>
      {sc.scope !== 'filter' && <div className="fa-toolbar">{sessionSelect}</div>}
      {sc.scope === 'hand' && (
        <div className="fa-toolbar">
          <select className="fa-select" aria-label={t('app.export.hand')} value={sc.handNumber} onChange={(e) => update({ handNumber: e.target.value })} disabled={!sc.sessionId}>
            <option value="">{t('app.export.pickHand')}</option>
            {handsOfSession.map((h) => <option key={h.handNumber} value={h.handNumber}>#{h.handNumber}</option>)}
          </select>
        </div>
      )}
      {sc.scope === 'filter' && (
        <>
          <div className="fa-toolbar">
            <Segmented name="exp-gt" label={t('app.stats.gameType')} value={sc.gameType} onChange={(v) => update({ gameType: v })}
              options={[{ value: 'all', label: t('app.stats.all') }, { value: 'cash', label: t('app.stats.cash') }, { value: 'tournament', label: t('app.stats.tournament') }]} />
          </div>
          <div className="fa-toolbar">
            <label>{t('app.stats.from')} <input className="fa-date" type="date" value={sc.from} onChange={(e) => update({ from: e.target.value })} /></label>
            <label>{t('app.stats.to')} <input className="fa-date" type="date" value={sc.to} onChange={(e) => update({ to: e.target.value })} /></label>
          </div>
        </>
      )}
    </>
  )
}

export default function Export({ user, tier }) {
  const t = useAppT()
  const hands = useAllHands(user.uid, tier)
  const [sc, setSc] = useState(() => parseScope(window.location.search))
  const [fmtId, setFmtId] = useState('pokerstars')
  const [quota, setQuota] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { key, params, tone }
  const format = formats.find((f) => f.id === fmtId)

  const loadQuota = useCallback(() => getQuota().then(setQuota).catch(() => setQuota(null)), [])
  useEffect(() => { loadQuota() }, [loadQuota])

  const sessions = useMemo(() => sessionsFromItems(hands.hands), [hands.hands])
  const handsOfSession = useMemo(() => hands.hands.filter((i) => i.sessionId === sc.sessionId).map((i) => i.hand).sort((a, b) => a.handNumber - b.handNumber), [hands.hands, sc.sessionId])
  const sel = useMemo(() => selectForExport(hands.hands, sc), [hands.hands, sc])
  const total = countHands(sel.groups)
  const preview = useMemo(() => firstHandPreview(format, sel.groups), [format, sel])
  const q = quota && quota[sel.kind]
  const left = remaining(q)
  const limited = tier === 'pro'

  const download = async () => {
    setBusy(true); setMsg(null)
    // Elite / Club (and the super admin) have no limit: no quota call at all.
    const res = limited ? await consumeQuota(sel.kind, sel.kind === 'hand' ? total : 1) : { allowed: true }
    if (!res.allowed) {
      const key = { quota_exceeded: 'app.export.quotaExceeded', subscription_required: 'app.export.subscriptionRequired' }[res.reason] || 'app.export.quotaUnavailable'
      setMsg({ key, params: { limit: q?.limit ?? 30 }, tone: 'error' })
      setBusy(false); loadQuota(); return
    }
    const text = renderExport(format, sel.groups)
    if (!text) { setMsg({ key: 'app.export.nothing', tone: 'error' }); setBusy(false); return }
    const name = sel.groups.length === 1 ? sel.groups[0].session.sessionName : ''
    downloadText(text, { filename: makeFileName({ sessionName: name, ext: format.ext }), mime: format.mime })
    capture('web_export_downloaded', { format: format.id, count: total })
    setMsg({ key: 'app.export.done', params: { n: total }, tone: 'note' })
    setBusy(false); loadQuota()
  }

  // Pro: an export of N hands consumes N hand exports (never 1 for the whole set).
  const outOfQuota = limited && left === 0
  const overRemaining = limited && sel.kind === 'hand' && left != null && left > 0 && total > left
  return (
    <>
      <h1 className="fa-title">{t('app.nav.export')}</h1>
      <p className="fa-sub">{t('app.export.subtitle')}</p>
      <LoadProgress progress={hands} />
      {hands.error ? <EmptyState title={t('app.error.title')} body={t('app.error.body')} /> : !hands.done && hands.hands.length === 0 ? <SkeletonCard lines={5} /> : (
        <>
          <SectionHeader>{t('app.export.step1')}</SectionHeader>
          <GlassyCard><ScopePicker sc={sc} setSc={setSc} sessions={sessions} handsOfSession={handsOfSession} /></GlassyCard>

          <SectionHeader>{t('app.export.step2')}</SectionHeader>
          <div className="fa-list" role="radiogroup" aria-label={t('app.export.format')}>
            {formats.map((f) => (
              <motion.button key={f.id} role="radio" aria-checked={fmtId === f.id} className={`fa-fmt${fmtId === f.id ? ' fa-on' : ''}`} onClick={() => setFmtId(f.id)} whileTap={{ scale: 0.99 }}>
                <b>{t(LABEL_KEY[f.id])}</b>
                <span className="fa-row-meta">.{f.ext}</span>
                <AnimatePresence initial={false}>
                  {fmtId === f.id && <motion.span className="fa-fmt-hint" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT } }} exit={{ opacity: 0 }}>{t(HINT_KEY[f.id])}</motion.span>}
                </AnimatePresence>
              </motion.button>
            ))}
          </div>

          <SectionHeader>{t('app.export.step3')}</SectionHeader>
          <GlassyCard>
            {total === 0 ? <p className="fa-muted">{t('app.export.empty')}</p> : (
              <>
                <p className="fa-note">{t('app.export.count', { n: total })}</p>
                <pre className="fa-pre" tabIndex={0}>{preview || t('app.export.nothing')}</pre>
              </>
            )}
          </GlassyCard>

          <div className="fa-toolbar" style={{ marginTop: 16 }}>
            <PrimaryButton onClick={download} disabled={busy || total === 0 || !preview || outOfQuota || overRemaining}>{busy ? t('app.export.preparing') : t('app.export.download')}</PrimaryButton>
            {limited && left != null && <span className="fa-note">{t('app.export.left', { left, limit: q.limit, kind: t(`app.export.kind.${sel.kind}`) })}</span>}
          </div>
          <AnimatePresence initial={false}>
            {(msg || outOfQuota || overRemaining) && (
              <motion.p key={msg ? msg.key : 'out'} className={msg && msg.tone === 'note' ? 'fa-note' : 'fa-error'} role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } }} exit={{ opacity: 0 }}>
                {msg ? t(msg.key, msg.params) : overRemaining ? t('app.export.exceedsRemaining', { n: total, left }) : t('app.export.quotaExceeded', { limit: q?.limit ?? 30 })}
              </motion.p>
            )}
          </AnimatePresence>
        </>
      )}
    </>
  )
}
