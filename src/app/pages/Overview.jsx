import { Link } from '../router'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, EmptyState, CountUp, StaggerList, StaggerItem, SkeletonCard } from '../ui'
import { useSessions, useUserStats } from '../data/useSessions'
import { quickStats } from '../stats'
import { Status, SessionRow } from './Common'

const pc = (v) => (v == null ? '-' : <CountUp value={v} format={(x) => `${x.toFixed(1)}%`} />)

export default function Overview({ user, tier }) {
  const t = useAppT()
  const sessions = useSessions(user.uid, tier)
  const statsState = useUserStats(user.uid)
  const name = user.displayName || (user.email || '').split('@')[0]
  const q = quickStats(statsState.data)
  return (
    <>
      <h1 className="fa-title">{t('app.overview.greeting', { name })}</h1>
      <p className="fa-sub">{t('app.overview.tier', { tier })}</p>

      <SectionHeader>{t('app.overview.quickStats')}</SectionHeader>
      {statsState.loading ? <SkeletonCard lines={3} /> : !q ? (
        <GlassyCard><p className="fa-muted">{t('app.overview.noStats')}</p></GlassyCard>
      ) : (
        <StaggerList className="fa-tiles">
          {[
            ['app.stats.hands', <CountUp value={q.totalHands} />],
            ['app.stats.vpip', pc(q.vpip)],
            ['app.stats.pfr', pc(q.pfr)],
            ['app.stats.threeBet', pc(q.threeBet)],
            ['app.stats.cbet', pc(q.cbet)],
            ['app.stats.sessions', <CountUp value={q.sessions} />],
          ].map(([k, v]) => (
            <StaggerItem key={k} className="fa-tile">
              <span className="fa-tile-value fa-num">{v}</span>
              <span className="fa-tile-label">{t(k)}</span>
            </StaggerItem>
          ))}
        </StaggerList>
      )}

      <SectionHeader>{t('app.overview.recent')}</SectionHeader>
      <Status state={sessions}>
        {sessions.data && sessions.data.length === 0 ? (
          <EmptyState title={t('app.sessions.emptyTitle')} body={t('app.sessions.emptyBody')} />
        ) : (
          <StaggerList className="fa-list">
            {(sessions.data || []).slice(0, 5).map((s) => <SessionRow key={s.id} s={s} />)}
          </StaggerList>
        )}
      </Status>
      <Link to="/app/sessions" className="fa-more">{t('app.overview.allSessions')}</Link>
    </>
  )
}
