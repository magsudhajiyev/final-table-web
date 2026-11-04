import { useEffect, useMemo, useState } from 'react'
import { capture } from '../analytics'
import { Link } from '../router'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, EmptyState, Segmented, Chip, LoadProgress, SkeletonCard } from '../ui'
import { useAllHands } from '../data/useAllHands'
import { buildEntries, aggregate, cellClass, cellBackground, visibleTotal, visibleSegments, entriesForCell, handNumberOf, visibleForScenario, toggleAction,
  ACTION_COLORS, TOGGLE_CHIPS, POS_GROUPS, STACK_BUCKETS, STACK_LABELS, DEFAULT_VISIBLE } from '../rangeModel'
import { formatDate } from '../format'

const ACTION_KEY = { allin: 'app.range.allin', raise: 'app.range.raise', call: 'app.range.call', check: 'app.range.check', fold: 'app.range.fold' }
const CHIP_SHORT = { allin: 'AI', raise: 'R', call: 'C', fold: 'F' }

const CELL_ROWS = 8

function CellHands({ entries, cls, gameType, filters }) {
  const t = useAppT()
  const [all, setAll] = useState(false)
  const full = useMemo(() => entriesForCell(entries, gameType, filters, cls), [entries, gameType, filters, cls])
  const list = all ? full : full.slice(0, CELL_ROWS)
  return (
    <GlassyCard>
      <SectionHeader>{cls}</SectionHeader>
      {list.length === 0 ? <p className="fa-muted">{t('app.range.noHands')}</p> : (
        <div className="fa-list">
          {list.map((e) => (
            <Link key={e.handKey} className="fa-ex" to={`/app/hands/${encodeURIComponent(e.sessionId)}/${handNumberOf(e)}`}>
              <b>{e.position}</b>
              <span className="fa-tag" style={{ color: ACTION_COLORS[e.primaryAction] }}>{t(ACTION_KEY[e.primaryAction])}</span>
              {e.stackBB != null && <span className="fa-muted">{Math.round(e.stackBB)} {t('app.leaks.bb')}</span>}
              <span className={e.won ? 'fa-pos' : 'fa-muted'}>{e.won ? t('app.hand.won') : ''}</span>
              <span className="fa-muted" style={{ marginLeft: 'auto' }}>{e.timestamp ? formatDate(new Date(e.timestamp)) : ''} →</span>
            </Link>
          ))}
        </div>
      )}
      {full.length > CELL_ROWS && <button className="fa-link-btn" style={{ marginTop: 8 }} onClick={() => setAll(!all)}>{all ? t('app.range.showFewer') : t('app.range.showAll', { n: full.length })}</button>}
    </GlassyCard>
  )
}

// Pure view. `items` = [{ sessionId, session, hand }].
export function RangeView({ items, uid, progress, initial = {} }) {
  const t = useAppT()
  const [gameType, setGameType] = useState('cash')
  const [posGroup, setPosGroup] = useState(initial.posGroup ?? null)
  const [stackBucket, setStackBucket] = useState(null)
  const [scenario, setScenario] = useState(initial.scenario ?? null)
  const [visible, setVisible] = useState(initial.scenario ? visibleForScenario(initial.scenario) : DEFAULT_VISIBLE)
  const [sel, setSel] = useState(null)
  const entries = useMemo(() => buildEntries(items, uid), [items, uid])
  const filters = { posGroup, stackBucket, scenario }
  const agg = useMemo(() => aggregate(entries, gameType, filters), [entries, gameType, posGroup, stackBucket, scenario]) // eslint-disable-line react-hooks/exhaustive-deps
  const logged = Object.values(agg).filter((a) => visibleTotal(a, visible) > 0).length
  const setScn = (v) => { setScenario(v); setVisible(visibleForScenario(v)) }
  return (
    <>
      <LoadProgress progress={progress} />
      <div className="fa-toolbar">
        <Segmented name="rg-gt" label={t('app.range.gameType')} value={gameType} onChange={(v) => { setGameType(v); setSel(null) }}
          options={[{ value: 'cash', label: t('app.stats.cash') }, { value: 'tournament', label: t('app.range.tourney') }]} />
        <Segmented name="rg-scn" label={t('app.range.scenario')} value={scenario} onChange={setScn}
          options={[{ value: null, label: t('app.range.allSpots') }, { value: 'rfi', label: t('app.range.rfi') }, { value: 'vs_raise', label: t('app.range.vsRaise') }]} />
      </div>
      <div className="fa-toolbar">
        <Segmented name="rg-pos" label={t('app.range.position')} value={posGroup} onChange={setPosGroup}
          options={[{ value: null, label: t('app.range.allPositions') }, ...POS_GROUPS.map((p) => ({ value: p, label: p }))]} />
      </div>
      <div className="fa-toolbar">
        <label>{t('app.range.stackDepth')}{' '}
          <select className="fa-select" value={stackBucket ?? ''} onChange={(e) => setStackBucket(e.target.value || null)}>
            <option value="">{t('app.range.allStacks')}</option>
            {STACK_BUCKETS.map((b) => <option key={b} value={b}>{STACK_LABELS[b]} {t('app.leaks.bb')}</option>)}
          </select>
        </label>
        <span style={{ flex: 1 }} />
        {TOGGLE_CHIPS.map((a) => <Chip key={a} on={visible.includes(a)} color={ACTION_COLORS[a]} onClick={() => setVisible(toggleAction(visible, a))} title={t(ACTION_KEY[a])}>{CHIP_SHORT[a]}</Chip>)}
      </div>
      {!progress.done && entries.length === 0 ? <SkeletonCard lines={6} /> : entries.length === 0 ? (
        <EmptyState title={t('app.range.emptyTitle')} body={t('app.range.emptyBody')} />
      ) : (
        <>
          <p className="fa-note">{t('app.range.logged', { n: logged })}</p>
          <div className="fa-rg-wrap">
            <div className="fa-rg" role="grid" aria-label={t('app.range.gridLabel')}>
              {Array.from({ length: 13 }, (_, r) => Array.from({ length: 13 }, (_, c) => {
                const cls = cellClass(r, c)
                const a = agg[cls]
                const bg = cellBackground(a, visible)
                return (
                  <button key={cls} role="gridcell" className={`fa-rg-cell${bg ? ' has' : ''}${sel === cls ? ' sel' : ''}`} style={bg ? { background: bg } : undefined}
                    aria-label={`${cls}${a ? `, ${visibleTotal(a, visible)}` : ''}`} onClick={() => setSel(sel === cls ? null : cls)}>
                    {cls}
                  </button>
                )
              }))}
            </div>
          </div>
          <p className="fa-note fa-rg-hint">{t('app.range.hint')}</p>
          {sel && (
            <>
              <p className="fa-note">{t('app.range.cellSummary', { cls: sel, n: agg[sel] ? visibleTotal(agg[sel], visible) : 0 })}{agg[sel] ? ` · ${visibleSegments(agg[sel], visible).map((s) => `${t(ACTION_KEY[s.action])} ${s.count}`).join(' · ')}` : ''}</p>
              <CellHands key={sel} entries={entries} cls={sel} gameType={gameType} filters={filters} />
            </>
          )}
        </>
      )}
    </>
  )
}

// /app/range?pos=EP&scenario=rfi (from the Leak Detector Ranges tab).
export function presetFromSearch(search) {
  const q = new URLSearchParams(search || '')
  const pos = q.get('pos'), scn = q.get('scenario')
  return { posGroup: POS_GROUPS.includes(pos) ? pos : null, scenario: ['rfi', 'vs_raise'].includes(scn) ? scn : null }
}

export default function Range({ user, tier }) {
  const t = useAppT()
  const hands = useAllHands(user.uid, tier)
  useEffect(() => { capture('web_range_grid_viewed', { tier }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <h1 className="fa-title">{t('app.nav.range')}</h1>
      <p className="fa-sub">{t('app.range.subtitle')}</p>
      {hands.error ? <EmptyState title={t('app.error.title')} body={t('app.error.body')} /> : <RangeView items={hands.hands} uid={user.uid} progress={hands} initial={presetFromSearch(window.location.search)} />}
    </>
  )
}
