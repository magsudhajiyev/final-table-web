import { ChevronRight } from 'lucide-react'
import { Link } from '../router'
import { useAppT } from '../strings'
import { formatDate, formatStakes, formatDuration, formatNet } from '../format'
import { EmptyState, SkeletonList, StaggerItem, CountUp } from '../ui'

export const netTone = (n) => (n > 0 ? 'fa-pos' : n < 0 ? 'fa-neg' : '')

// `skeleton` is the loading placeholder matching the layout it stands in for.
export function Status({ state, children, skeleton = <SkeletonList /> }) {
  const t = useAppT()
  if (state.loading) return skeleton
  if (state.error) return <EmptyState title={t('app.error.title')} body={t('app.error.body')} />
  return children
}

export function SessionRow({ s }) {
  const t = useAppT()
  const title = s.sessionName || t('app.session.untitled')
  const hasBlinds = Number(s.smallBlind) > 0 || Number(s.bigBlind) > 0
  const meta = [formatDate(s.start), hasBlinds ? formatStakes(s.smallBlind, s.bigBlind, s.isCash) : '-', formatDuration(s.durationMin),
    t('app.session.handsCount', { n: s.totalHands ?? s.handsLogged ?? 0 })].filter((x) => x && x !== '-')
  const tone = netTone(s.net)
  return (
    <StaggerItem lift>
      <Link to={`/app/sessions/${encodeURIComponent(s.id)}`} className={`fa-row fa-srow ${tone === 'fa-pos' ? 'fa-srow-pos' : tone === 'fa-neg' ? 'fa-srow-neg' : ''}`}>
        <span className="fa-srow-main">
          <span className="fa-row-title">{title}</span>
          <span className="fa-row-meta">
            <span className={`fa-badge ${s.isCash ? 'cash' : 'mtt'}`}>{t(s.isCash ? 'app.sessions.cash' : 'app.sessions.tournament')}</span>
            {meta.map((m, i) => <span key={i} className="fa-meta-part">{m}</span>)}
          </span>
        </span>
        <span className={`fa-row-net fa-num ${tone}`}>
          {s.net == null ? '-' : <CountUp value={s.net} format={(v) => formatNet(v, s.isCash)} duration={0.5} />}
        </span>
        <ChevronRight className="fa-row-chev" size={16} aria-hidden="true" />
      </Link>
    </StaggerItem>
  )
}
