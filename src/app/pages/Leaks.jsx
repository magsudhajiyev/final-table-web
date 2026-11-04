import { useEffect, useMemo, useState } from 'react'
import { capture } from '../analytics'
import { AnimatePresence, motion } from 'framer-motion'
import { Link } from '../router'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, EmptyState, StaggerList, StaggerItem, Segmented, LoadProgress, Bar, BandGauge, SkeletonCard } from '../ui'
import { PlayingCard } from '../../lib/hand/cards'
import { useAllHands } from '../data/useAllHands'
import { buildLeakReport, buildShape, pct, bb, splitHoleCards } from '../leakModel'
import RangeShapeTab from './RangeShape'
import { healthyOf, insufficientOf } from '../../core/leakEngine.js'
import { EASE_OUT } from '../motion'

// Parent findings only; flagged slice children (id@slice) are folded into their parent card.
export function groupFindings(findings) {
  const parents = findings.filter((f) => !f.id.includes('@'))
  return parents.map((p) => {
    const kids = findings.filter((f) => f.id.startsWith(`${p.id}@`))
    const leakKids = kids.filter((k) => k.isLeak).sort((a, b) => b.severity - a.severity)
    const lead = p.isLeak ? p : leakKids[0] || p
    return { parent: p, lead, severity: Math.max(p.isLeak ? p.severity : 0, leakKids[0]?.severity ?? 0), isLeak: p.isLeak || leakKids.length > 0 }
  })
}

const EXAMPLES_COLLAPSED = 3
const sevColor = (f) => (!f.isLeak ? '#A3FF78' : f.severity > 0.5 ? '#FF4444' : '#FFB74D')

function StatusPill({ f }) {
  const t = useAppT()
  const key = !f.isLeak ? 'healthy' : f.verdict === 'confirmed' ? 'confirmed' : 'emerging'
  const icon = key === 'healthy' ? '✓' : key === 'confirmed' ? '!' : '▲'
  return <span className={`fa-status ${key}`}>{icon} {t(`app.leaks.status.${key}`)}</span>
}

function Example({ ex, links }) {
  const t = useAppT()
  const l = links.get(ex.ref)
  const body = (
    <>
      <span className="fa-cards">{splitHoleCards(ex.holeCards).map((c, i) => <PlayingCard key={i} card={c} size="mini" />)}</span>
      <span className="fa-muted">{ex.posGroup}</span>
      {ex.textureLabel && <span className="fa-tag">{ex.textureLabel}</span>}
      {ex.strengthLabel && <span className="fa-tag">{ex.strengthLabel}</span>}
      {l && <span style={{ marginLeft: 'auto', color: 'var(--fa-secondary)' }}>{t('app.leaks.showHand')} →</span>}
    </>
  )
  return l ? <Link className="fa-ex" to={`/app/hands/${encodeURIComponent(l.sessionId)}/${l.handNumber}`}>{body}</Link> : <div className="fa-ex">{body}</div>
}

function LeakCard({ f, slices, links, defaultOpen }) {
  const t = useAppT()
  const [open, setOpen] = useState(defaultOpen)
  const [allEx, setAllEx] = useState(false)
  const shown = allEx ? f.examples : f.examples.slice(0, EXAMPLES_COLLAPSED)
  const color = sevColor(f)
  return (
    <GlassyCard className="fa-leak">
      <button className="fa-leak-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fa-leak-top"><span className="fa-leak-title">{f.title}</span><StatusPill f={f} /></span>
        <span className="fa-leak-top">
          <span className="fa-leak-val fa-num" style={{ color }}>{pct(f.value)}</span>
          <span className="fa-leak-band">{t('app.leaks.band', { low: pct(f.bandLow), high: pct(f.bandHigh) })} · {t('app.leaks.samples', { n: f.sampleCount })}</span>
        </span>
        <BandGauge value={f.value} low={f.bandLow} high={f.bandHigh} color={color} label={t('app.leaks.gauge', { v: pct(f.value) })} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="fa-leak-body" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
            {f.meaning && <div><h4>{t('app.leaks.meaning')}</h4><p>{f.meaning}</p></div>}
            {f.cost && <div><h4>{t('app.leaks.cost')}</h4><p>{f.cost}</p></div>}
            {f.fix && <div><h4>{t('app.leaks.fix')}</h4><p>{f.fix}</p></div>}
            {slices.length > 0 && (
              <div><h4>{t('app.leaks.slices')}</h4>
                {slices.map((s) => (
                  <div key={s.label} className={`fa-slice${s.flagged ? ' flagged' : ''}`}>
                    <span>{s.flagged ? '⚠ ' : ''}{s.label}</span><BandGauge value={s.value} low={f.bandLow} high={f.bandHigh} color={s.flagged ? '#FFB74D' : '#A3FF78'} label={`${s.label} ${pct(s.value)}`} /><span className="fa-num">{pct(s.value)} <span className="fa-muted">({s.sampleCount})</span></span>
                  </div>
                ))}
              </div>
            )}
            {f.examples.length > 0 && (
              <div><h4>{t('app.leaks.examples')}</h4><div className="fa-list">{shown.map((ex) => <Example key={ex.ref} ex={ex} links={links} />)}</div>
                {f.examples.length > EXAMPLES_COLLAPSED && <button className="fa-link-btn" onClick={() => setAllEx(!allEx)}>{allEx ? t('app.leaks.showFewer') : t('app.leaks.showMore', { n: f.examples.length - EXAMPLES_COLLAPSED })}</button>}</div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </GlassyCard>
  )
}

function LeaksTab({ report, links }) {
  const t = useAppT()
  const groups = groupFindings(report.findings).filter((g) => g.isLeak).sort((a, b) => b.severity - a.severity)
  const more = [...insufficientOf(report)].sort((a, b) => (a.minSample - a.sampleCount) - (b.minSample - b.sampleCount))
  return (
    <>
      {report.coachSummary && <GlassyCard className="fa-coach"><SectionHeader>{t('app.leaks.coachRead')}</SectionHeader><p>{report.coachSummary}</p></GlassyCard>}
      {groups.length === 0 ? (
        <EmptyState title={t('app.leaks.noLeaks')} body={t('app.leaks.noLeaksBody')} />
      ) : (
        <>
          <SectionHeader>{t('app.leaks.fixFirst')}</SectionHeader>
          <LeakCard f={groups[0].lead} slices={groups[0].parent.slices} links={links} defaultOpen />
          {groups.length > 1 && <SectionHeader>{t('app.leaks.also')}</SectionHeader>}
          <StaggerList className="fa-list">{groups.slice(1).map((g) => <StaggerItem key={g.parent.id}><LeakCard f={g.lead} slices={g.parent.slices} links={links} /></StaggerItem>)}</StaggerList>
        </>
      )}
      {more.length > 0 && (
        <>
          <SectionHeader>{t('app.leaks.needMore')}</SectionHeader>
          <GlassyCard>
            {more.map((f) => (
              <div key={f.id} style={{ padding: '6px 0' }}>
                <div className="fa-stat" style={{ padding: 0 }}><span>{f.title}</span><span className="fa-num fa-muted">{f.sampleCount} / {f.minSample}</span></div>
                <Bar value={f.sampleCount / f.minSample} label={f.title} />
              </div>
            ))}
          </GlassyCard>
          <p className="fa-note">{t('app.leaks.notEnough')}</p>
        </>
      )}
    </>
  )
}

function HealthTab({ report }) {
  const t = useAppT()
  const healthy = healthyOf(report)
  const nets = report.positionNets || []
  const max = Math.max(1, ...nets.map((n) => Math.abs(n.netBBTotal)))
  if (!healthy.length && !nets.length) return <EmptyState title={t('app.leaks.healthEmpty')} />
  return (
    <>
      {healthy.length > 0 && (
        <>
          <SectionHeader>{t('app.leaks.healthy')}</SectionHeader>
          <StaggerList className="fa-healthy-grid">
            {healthy.map((f) => (
              <StaggerItem key={f.id}><GlassyCard flat><div className="fa-stat" style={{ padding: 0 }}><span className="fa-muted">{f.title}</span><span className="fa-num">{pct(f.value)}</span></div>
                <BandGauge value={f.value} low={f.bandLow} high={f.bandHigh} color="#A3FF78" label={f.title} /></GlassyCard></StaggerItem>
            ))}
          </StaggerList>
        </>
      )}
      {nets.length > 0 && (
        <>
          <SectionHeader>{t('app.leaks.money')}</SectionHeader>
          <GlassyCard>
            <p className="fa-note">{t('app.leaks.moneyNote')}</p>
            {nets.map((n) => (
              <div key={n.pos} className="fa-money-row">
                <span>{n.pos}</span>
                <span className="fa-money-bar" aria-hidden="true">
                  <span className="fa-money-fill" style={n.netBBTotal >= 0 ? { left: '50%', width: `${(n.netBBTotal / max) * 50}%`, background: 'var(--fa-profit)' } : { right: '50%', width: `${(-n.netBBTotal / max) * 50}%`, background: 'var(--fa-loss)' }} />
                </span>
                <span className={`fa-num ${n.netBBTotal >= 0 ? 'fa-pos' : 'fa-neg'}`}>{bb(n.netBBTotal)} {t('app.leaks.bb')} <span className="fa-muted">({n.hands})</span></span>
              </div>
            ))}
          </GlassyCard>
          {report.worstSpots.length > 0 && (
            <>
              <SectionHeader>{t('app.leaks.worstSpots')}</SectionHeader>
              <GlassyCard>
                {report.worstSpots.map((s) => (
                  <div key={s.label} className="fa-stat"><span>{s.label}</span><span className="fa-num fa-neg">{bb(s.netBBTotal)} {t('app.leaks.bb')} <span className="fa-muted">({s.hands})</span></span></div>
                ))}
              </GlassyCard>
            </>
          )}
        </>
      )}
    </>
  )
}

// Pure view; `items` is the full loaded hand list (report is built once done).
export function LeaksView({ items, progress, uid }) {
  const t = useAppT()
  const [tab, setTab] = useState('leaks')
  const ready = progress.done
  const built = useMemo(() => (ready ? buildLeakReport(items) : null), [ready, items])
  const shape = useMemo(() => (ready && tab === 'ranges' ? buildShape(items, uid) : null), [ready, tab, items, uid])
  return (
    <>
      <LoadProgress progress={progress} />
      {!ready ? <SkeletonCard lines={4} /> : built.report.handsAnalyzed === 0 ? (
        <EmptyState title={t('app.leaks.emptyTitle')} body={t('app.leaks.emptyBody')} />
      ) : (
        <>
          <p className="fa-note">{t('app.leaks.analyzed', { n: built.report.handsAnalyzed })}</p>
          <div className="fa-toolbar">
            <Segmented name="leak-tabs" label={t('app.nav.leaks')} value={tab} onChange={setTab}
              options={[{ value: 'leaks', label: t('app.leaks.tabLeaks') }, { value: 'ranges', label: t('app.leaks.tabRanges') }, { value: 'health', label: t('app.leaks.tabHealth') }]} />
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
              {tab === 'leaks' && <LeaksTab report={built.report} links={built.handLinks} />}
              {tab === 'ranges' && shape && <RangeShapeTab shape={shape} />}
              {tab === 'health' && <HealthTab report={built.report} />}
            </motion.div>
          </AnimatePresence>
        </>
      )}
    </>
  )
}

// flagOpen: leak_detector flag (on / admin_only / off) already resolved.
export default function Leaks({ user, tier, flagOpen }) {
  const t = useAppT()
  const hands = useAllHands(user.uid, tier, { enabled: flagOpen })
  useEffect(() => { if (flagOpen) capture('web_leaks_viewed', { tier }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!flagOpen) return <><h1 className="fa-title">{t('app.nav.leaks')}</h1><EmptyState title={t('app.leaks.unavailableTitle')} body={t('app.leaks.unavailableBody')} /></>
  return (
    <>
      <h1 className="fa-title">{t('app.nav.leaks')}</h1>
      {hands.error ? <EmptyState title={t('app.error.title')} body={t('app.error.body')} /> : <LeaksView items={hands.hands} progress={hands} uid={user.uid} />}
    </>
  )
}
