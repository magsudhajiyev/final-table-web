import { useMemo, useState } from 'react'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, StatRow, EmptyState, CountUp, StaggerList, StaggerItem, SkeletonCard, Segmented, LoadProgress, PrimaryButton } from '../ui'
import { useUserStats, useSessionResults } from '../data/useSessions'
import { useAllHands } from '../data/useAllHands'
import { headlineStats, positionBreakdown, financials } from '../statsModel'
import { detectPlayStyle, aggressionFactor, styleAbbreviation, styleColor, MIN_HANDS } from '../playStyle'
import { computeFromHands, filterItems } from '../handsStats'
import { formatNet, formatAmount, formatDuration } from '../format'

const money = (v) => formatAmount(v, true)
const signed = (v) => formatNet(v, true)
const tone = (v) => (v > 0 ? 'fa-pos' : v < 0 ? 'fa-neg' : '')

function Pct({ v, digits = 1 }) {
  const t = useAppT()
  if (v == null) return <span className="fa-num fa-na">{t('app.stats.na')}</span>
  return <CountUp value={v} format={(x) => `${x.toFixed(digits)}%`} />
}

function PlayStyleCard({ stats, h }) {
  const t = useAppT()
  const res = detectPlayStyle({ vpip: h.vpip ?? 0, pfr: h.pfr ?? 0, threeBet: h.threeBet ?? 0, af: aggressionFactor(stats), handsPlayed: h.totalHands })
  const known = res.style !== 'Unknown'
  const color = styleColor(res.style)
  return (
    <GlassyCard>
      <div className="fa-style">
        <span className="fa-style-badge fa-num" style={{ color }}>
          {known ? styleAbbreviation(res.style) : `${Math.min(h.totalHands, MIN_HANDS)}/${MIN_HANDS}`}
        </span>
        <div>
          <b>{known ? res.style : t('app.stats.styleUnknown')}</b>
          <p className="fa-sub">{known ? res.description : t('app.stats.styleNeedMore', { n: Math.max(0, MIN_HANDS - h.totalHands) })}</p>
        </div>
      </div>
    </GlassyCard>
  )
}

function Positions({ rows }) {
  const t = useAppT()
  if (!rows.length) return <GlassyCard><p className="fa-muted">{t('app.stats.noPositions')}</p></GlassyCard>
  return (
    <GlassyCard>
      <table className="fa-table">
        <thead><tr><th>{t('app.stats.position')}</th><th>{t('app.stats.hands')}</th><th>{t('app.stats.vpip')}</th><th>{t('app.stats.pfr')}</th><th>{t('app.stats.threeBet')}</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.pos}><td>{r.pos}</td><td className="fa-num">{r.hands}</td><td className="fa-num">{r.vpip == null ? '-' : `${r.vpip.toFixed(0)}%`}</td>
            <td className="fa-num">{r.pfr == null ? '-' : `${r.pfr.toFixed(0)}%`}</td><td className="fa-num">{r.threeBet == null ? '-' : `${r.threeBet.toFixed(0)}%`}</td></tr>
        ))}</tbody>
      </table>
    </GlassyCard>
  )
}

function Hourly({ v, minutes }) {
  const t = useAppT()
  return v == null ? <span className="fa-num fa-na" title={t('app.stats.hourlyNa')}>{minutes > 0 ? t('app.stats.hourlyNaShort') : t('app.stats.na')}</span> : <span className={`fa-num ${tone(v)}`}>{signed(v)}/h</span>
}

function FinCard({ title, f, extra, empty }) {
  const t = useAppT()
  return (
    <>
      <SectionHeader>{title}</SectionHeader>
      <GlassyCard>
        {f.sessions === 0 ? <p className="fa-muted">{empty}</p> : (
          <>
            <StatRow label={t('app.stats.sessions')} value={<CountUp value={f.sessions} />} />
            {extra}
            <StatRow label={t('app.stats.totalBuyIn')} value={money(f.buyIn)} />
            <StatRow label={t('app.stats.totalCashOut')} value={money(f.cashOut)} />
            <StatRow label={t('app.stats.netProfit')} value={signed(f.net)} tone={tone(f.net)} />
            <StatRow label={t('app.stats.hourly')} value={<Hourly v={f.hourly} minutes={f.minutes} />} />
          </>
        )}
      </GlassyCard>
    </>
  )
}

function Financials({ results, stats }) {
  const t = useAppT()
  const f = financials(results)
  const tr = f.tournament
  const avgSession = stats && stats.totalSessions ? stats.totalPlayTimeMinutes / stats.totalSessions : null
  return (
    <>
      <FinCard title={t('app.stats.general')} f={f.general} empty={t('app.stats.playToSee')} extra={stats && (
        <>
          <StatRow label={t('app.stats.totalTime')} value={formatDuration(stats.totalPlayTimeMinutes)} />
          <StatRow label={t('app.stats.avgSession')} value={formatDuration(avgSession)} />
        </>
      )} />
      <FinCard title={t('app.stats.cash')} f={f.cash} empty={t('app.stats.playToSee')} />
      <FinCard title={t('app.stats.tournament')} f={tr} empty={t('app.stats.playToSee')} extra={null} />
      {tr.sessions > 0 && (
        <GlassyCard>
          <StatRow label={t('app.stats.itm')} value={<Pct v={tr.itm} />} />
          <StatRow label={t('app.stats.avgFinish')} value={tr.avgFinish == null ? t('app.stats.na') : tr.avgFinish.toFixed(1)} />
          <StatRow label={t('app.stats.bestFinish')} value={tr.bestFinish ?? t('app.stats.na')} />
          <StatRow label={t('app.stats.roi')} value={<Pct v={tr.roi} />} tone={tone(tr.roi)} />
          <StatRow label={t('app.stats.finalTables')} value={tr.finalTables} />
          <StatRow label={t('app.stats.avgBuyIn')} value={tr.avgBuyIn == null ? t('app.stats.na') : money(tr.avgBuyIn)} />
          <StatRow label={t('app.stats.avgFieldSize')} value={tr.avgFieldSize == null ? t('app.stats.na') : Math.round(tr.avgFieldSize)} />
        </GlassyCard>
      )}
    </>
  )
}

function ResultRows({ r }) {
  const t = useAppT()
  return (
    <>
      <StatRow label={t('app.stats.vpip')} value={<Pct v={r.vpip} />} />
      <StatRow label={t('app.stats.pfr')} value={<Pct v={r.pfr} />} />
      <StatRow label={t('app.stats.threeBet')} value={<Pct v={r.threeBet} />} />
      <StatRow label={t('app.stats.fold3bet')} value={<Pct v={r.fold3bet} />} />
      <StatRow label={t('app.stats.cbet')} value={<Pct v={r.cbet} />} />
      <StatRow label={t('app.stats.steal')} value={<Pct v={r.steal} />} />
      <StatRow label={t('app.stats.checkRaise')} value={<Pct v={r.checkRaise} />} />
      <StatRow label={t('app.stats.winRate')} value={<Pct v={r.winRate} />} />
    </>
  )
}

// Filtered view recomputed from hands. `items` are loaded lazily on request.
export function FilteredStats({ items, progress, started, onStart }) {
  const t = useAppT()
  const [gameType, setGameType] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const result = useMemo(() => (started ? computeFromHands(filterItems(items, { from, to, gameType })) : null), [started, items, from, to, gameType])
  return (
    <>
      <SectionHeader>{t('app.stats.filtered')}</SectionHeader>
      <GlassyCard>
        <p className="fa-sub">{t('app.stats.filteredBody')}</p>
        {!started ? (
          <div className="fa-toolbar"><PrimaryButton small onClick={onStart}>{t('app.stats.filteredStart')}</PrimaryButton></div>
        ) : (
          <>
            <div className="fa-toolbar">
              <Segmented name="stats-gt" label={t('app.stats.gameType')} value={gameType} onChange={setGameType}
                options={[{ value: 'all', label: t('app.stats.all') }, { value: 'cash', label: t('app.stats.cash') }, { value: 'tournament', label: t('app.stats.tournament') }]} />
            </div>
            <div className="fa-toolbar">
              <label>{t('app.stats.from')} <input className="fa-date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label>{t('app.stats.to')} <input className="fa-date" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            </div>
            <LoadProgress progress={progress} />
            {result && result.hands > 0 && (
              <>
                <p className="fa-note">{t('app.stats.computedFrom', { n: result.hands })}</p>
                <ResultRows r={result} />
              </>
            )}
            {result && result.hands === 0 && progress.done && <p className="fa-muted">{t('app.stats.filteredEmpty')}</p>}
          </>
        )}
      </GlassyCard>
    </>
  )
}

// Pure view (also used by the preview harness).
export function StatsView({ stats, results, filtered }) {
  const t = useAppT()
  const h = headlineStats(stats)
  if (!h) return <EmptyState title={t('app.stats.emptyTitle')} body={t('app.stats.emptyBody')} />
  const rows = [
    ['app.stats.handsLogged', <CountUp value={h.totalHands} />],
    ['app.stats.vpip', <Pct v={h.vpip} />], ['app.stats.pfr', <Pct v={h.pfr} />],
    ['app.stats.threeBet', <Pct v={h.threeBet} />], ['app.stats.fold3bet', <Pct v={h.fold3bet} />],
    ['app.stats.cbet', <Pct v={h.cbet} />], ['app.stats.steal', <Pct v={h.steal} />],
    ['app.stats.checkRaise', <Pct v={h.checkRaise} />], ['app.stats.winRate', <Pct v={h.winRate} />],
  ]
  return (
    <>
      <StaggerList>
        <StaggerItem><PlayStyleCard stats={stats} h={h} /></StaggerItem>
        <StaggerItem>
          <SectionHeader>{t('app.stats.core')}</SectionHeader>
          <GlassyCard>{rows.map(([k, v]) => <StatRow key={k} label={t(k)} value={v} />)}</GlassyCard>
        </StaggerItem>
      </StaggerList>
      <SectionHeader>{t('app.stats.byPosition')}</SectionHeader>
      <Positions rows={positionBreakdown(stats)} />
      <Financials results={results} stats={stats} />
      {filtered}
    </>
  )
}

export default function Stats({ user, tier }) {
  const t = useAppT()
  const s = useUserStats(user.uid)
  const r = useSessionResults(user.uid)
  const [started, setStarted] = useState(false)
  const hands = useAllHands(user.uid, tier, { enabled: started })
  return (
    <>
      <h1 className="fa-title">{t('app.nav.stats')}</h1>
      {s.loading || r.loading ? <SkeletonCard lines={9} /> : s.error ? <EmptyState title={t('app.error.title')} body={t('app.error.body')} /> : (
        <StatsView stats={s.data} results={r.data || []}
          filtered={<FilteredStats items={hands.hands} progress={hands} started={started} onStart={() => setStarted(true)} />} />
      )}
    </>
  )
}
