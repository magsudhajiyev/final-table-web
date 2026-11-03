import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Link } from '../router'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, ProgressBar, EmptyState } from '../ui'
import { cellClass } from '../rangeModel'
import { RFI } from '../../core/baselineCharts.js'
import { MIN_POSITION_SPOTS } from '../../core/rangeShape.js'
import { pct } from '../leakModel'
import { EASE_OUT } from '../motion'

// Colours of the app's LeakShapeMiniGrid (AppColors).
const KIND = {
  alignedOpen: { bg: '#A3FF78', strong: true },
  missed: { bg: '#FF8A54', strong: true },
  loose: { bg: '#FF3B30', strong: true },
  alignedFold: { bg: 'rgba(255,255,255,0.10)', strong: false },
}
const NO_DATA_IN_CHART = 'rgba(163,255,120,0.12)'
const NO_DATA_OUT = 'rgba(255,255,255,0.06)'
const LIST_MAX = 8

function MiniGrid({ position }) {
  const t = useAppT()
  const [sel, setSel] = useState(null)
  const chart = RFI[position.posGroup]
  const agg = sel && position.aggregates.get ? position.aggregates.get(sel) : sel ? position.aggregates[sel] : null
  return (
    <>
      <div className="fa-rg-wrap fa-rs-wrap">
        <div className="fa-rg fa-rs" role="grid" aria-label={t('app.shape.gridLabel', { pos: position.posGroup })}>
          {Array.from({ length: 13 }, (_, r) => Array.from({ length: 13 }, (_, c) => {
            const cls = cellClass(r, c)
            const kind = position.cellKinds[cls]
            const k = KIND[kind]
            const bg = k ? k.bg : chart.has(cls) ? NO_DATA_IN_CHART : NO_DATA_OUT
            return (
              <button key={cls} role="gridcell" className={`fa-rg-cell fa-rs-cell${k && k.strong ? ' strong' : ''}${sel === cls ? ' sel' : ''}`} style={{ background: bg }}
                aria-label={`${cls}: ${t(`app.shape.kind.${kind}`)}`} onClick={() => setSel(sel === cls ? null : cls)}>{cls}</button>
            )
          }))}
        </div>
      </div>
      <div className="fa-rs-legend" aria-hidden="true">
        {['alignedOpen', 'missed', 'loose', 'alignedFold'].map((k) => (
          <span key={k}><i style={{ background: KIND[k].bg }} />{t(`app.shape.kind.${k}`)}</span>
        ))}
        <span><i style={{ background: NO_DATA_IN_CHART }} />{t('app.shape.kind.noData')}</span>
      </div>
      {sel && (
        <p className="fa-note" role="status">
          {sel}: {agg && (agg.total ?? 0) > 0
            ? t('app.shape.cellCounts', { open: agg.raise + agg.allIn, call: agg.call, fold: agg.fold, n: agg.total })
            : t('app.shape.cellNone')}
        </p>
      )}
    </>
  )
}

function Deviations({ title, rows, kind }) {
  const t = useAppT()
  if (!rows.length) return null
  return (
    <div className="fa-rs-list">
      <h4>{title}</h4>
      {rows.slice(0, LIST_MAX).map((d) => (
        <div key={d.handClass} className="fa-rs-row">
          <span className="fa-tag" style={{ borderColor: kind === 'missed' ? '#FF8A54' : '#FF3B30' }}>{d.handClass}</span>
          <span className="fa-muted">{t(kind === 'missed' ? 'app.shape.foldedN' : 'app.shape.openedN', { n: d.offActions, spots: d.spots })}</span>
        </div>
      ))}
    </div>
  )
}

function ShapeCard({ position }) {
  const t = useAppT()
  const p = position
  if (!p.sufficient) {
    return (
      <GlassyCard>
        <p className="fa-sub">{t('app.shape.locked', { min: MIN_POSITION_SPOTS })}</p>
        <div className="fa-stat" style={{ padding: '8px 0 4px' }}><span>{t('app.shape.notEnough')}</span><span className="fa-num">{p.sampledSpots} / {MIN_POSITION_SPOTS}</span></div>
        <ProgressBar value={p.sampledSpots / MIN_POSITION_SPOTS} label={t('app.shape.progress', { pos: p.posGroup })} />
      </GlassyCard>
    )
  }
  return (
    <GlassyCard className="fa-rs-card">
      <div className="fa-rs-summary">
        <span className="fa-pill">{p.posGroup}</span>
        <span className="fa-note">{t('app.shape.summary', { mine: pct(p.playerOpenFreq), chart: pct(p.chartOpenPct) })}</span>
        <span className="fa-note">{t('app.shape.spots', { n: p.sampledSpots })}</span>
      </div>
      <MiniGrid key={p.posGroup} position={p} />
      {p.hasDeviations ? (
        <>
          <Deviations title={t('app.shape.missedTitle')} rows={p.missedOpens} kind="missed" />
          <Deviations title={t('app.shape.looseTitle')} rows={p.looseOpens} kind="loose" />
        </>
      ) : <p className="fa-note">{t('app.shape.aligned')}</p>}
      <p style={{ marginTop: 12 }}><Link to={`/app/range?pos=${p.posGroup}&scenario=rfi`} className="fa-crumb">{t('app.shape.openGrid')} →</Link></p>
    </GlassyCard>
  )
}

// Leak Detector "Ranges" tab. `shape` = generate(entries) from src/core/rangeShape.js.
export default function RangeShapeTab({ shape }) {
  const t = useAppT()
  const first = shape.positions.find((p) => p.sufficient) || shape.positions[0]
  const [pos, setPos] = useState(first.posGroup)
  const cur = useMemo(() => shape.positions.find((p) => p.posGroup === pos) || first, [shape, pos, first])
  return (
    <>
      <SectionHeader>{t('app.shape.title')}</SectionHeader>
      <p className="fa-note">{t('app.shape.caption')}</p>
      <div className="fa-chiprow" role="tablist" aria-label={t('app.shape.positions')}>
        {shape.positions.map((p) => (
          <button key={p.posGroup} role="tab" aria-selected={p.posGroup === pos} className={`fa-poschip${p.posGroup === pos ? ' fa-on' : ''}${p.sufficient ? '' : ' locked'}`} onClick={() => setPos(p.posGroup)}>
            <b>{p.posGroup}</b>{!p.sufficient && <small>{p.sampledSpots}/{MIN_POSITION_SPOTS}</small>}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={cur.posGroup} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
          <ShapeCard position={cur} />
        </motion.div>
      </AnimatePresence>
      {shape.sufficient.length === 0 && shape.positions.every((p) => p.sampledSpots === 0) && <EmptyState title={t('app.shape.emptyTitle')} body={t('app.shape.emptyBody')} />}
    </>
  )
}
