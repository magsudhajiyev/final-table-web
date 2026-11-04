import { useEffect } from 'react'
import { Link } from '../router'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, StatRow, EmptyState, PillLabel, CountUp, StaggerList, StaggerItem, SkeletonCard, SkeletonList, Skeleton } from '../ui'
import { PlayingCard } from '../../lib/hand/cards'
import { useSession, useHands } from '../data/useSessions'
import { heroResult, heroCards, boardCards } from '../data/handLogic'
import { formatDate, formatStakes, formatDuration, formatNet, formatAmount } from '../format'
import { Status, netTone } from './Common'
import { exportLink } from '../exportModel'
import StackChart from './StackChart'
import { capture, markHandVia } from '../analytics'

function HandRow({ h, sessionId, isCash }) {
  const t = useAppT()
  const result = heroResult(h)
  const board = boardCards(h)
  return (
    <StaggerItem lift>
    <Link to={`/app/hands/${encodeURIComponent(sessionId)}/${h.handNumber}`} className="fa-row" onClick={() => markHandVia('list')}>
      <span className="fa-hand-row">
        <span className="fa-hand-num">#{h.handNumber}</span>
        <span className="fa-cards">{heroCards(h).map((c, i) => <PlayingCard key={i} card={c} size="mini" />)}</span>
        <span className="fa-row-meta">{h.heroPositionName || ''}</span>
        <span className="fa-cards">{board.map((c, i) => <PlayingCard key={i} card={c} size="mini" />)}</span>
        {h.isStarred && <span aria-label={t('app.hand.starred')} style={{ color: '#FFD700' }}>★</span>}
        {(h.tags || []).map((tag) => <span key={tag} className="fa-tag">{tag}</span>)}
      </span>
      <span className="fa-row-net">
        <PillLabel tone={result.toLowerCase()}>{t(`app.hand.${result.toLowerCase()}`)}</PillLabel>
      </span>
      <span className="fa-row-meta">{t('app.hand.pot', { v: formatAmount(h.potAmount, isCash) })}</span>
    </Link>
    </StaggerItem>
  )
}

export default function SessionDetail({ user, tier, id }) {
  const t = useAppT()
  const sState = useSession(user.uid, tier, id)
  const hState = useHands(id)
  const s = sState.data
  const handsCount = hState.data ? hState.data.length : null
  useEffect(() => {
    if (!s || handsCount == null) return
    capture('web_session_viewed', { game_type: s.isCash ? 'cash' : 'tournament', hands: handsCount })
  }, [id, !!s, handsCount != null]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Link to="/app/sessions" className="fa-crumb">← {t('app.nav.sessions')}</Link>
      <Status state={sState} skeleton={<><Skeleton w="60%" h={32} r={8} /><div style={{ height: 16 }} /><SkeletonCard lines={4} /></>}>
        {!s ? <EmptyState title={t('app.session.notFound')} body={t('app.session.notFoundBody')} /> : (
          <>
            <h1 className="fa-title">{s.sessionName || t('app.session.untitled')}</h1>
            <p className="fa-sub">{formatDate(s.start)}</p>
            <div className="fa-toolbar"><Link className="fa-btn ghost small" to={exportLink({ scope: 'session', sessionId: id })}>{t('app.export.button')}</Link></div>
            <GlassyCard>
              <StatRow label={t('app.session.net')} value={s.net == null ? '-' : <CountUp value={s.net} format={(v) => formatNet(v, s.isCash)} />} tone={netTone(s.net)} />
              <StatRow label={t('app.session.stakes')} value={formatStakes(s.smallBlind, s.bigBlind, s.isCash)} />
              <StatRow label={t('app.session.duration')} value={formatDuration(s.durationMin)} />
              <StatRow label={t('app.session.hands')} value={<CountUp value={Number(s.totalHands ?? s.handsLogged ?? 0)} />} />
              {s.biggestPot > 0 && <StatRow label={t('app.session.biggestPot')} value={formatAmount(s.biggestPot, s.isCash)} />}
              {!s.isCash && s.finishedPlace != null && (
                <StatRow label={t('app.session.finish')} value={`${s.finishedPlace}${s.fieldSize ? ` / ${s.fieldSize}` : ''}`} />
              )}
            </GlassyCard>
            <SectionHeader>{t('app.session.stackChart')}</SectionHeader>
            <GlassyCard><StackChart history={s.stackHistory} isCash={s.isCash} hands={hState.data?.all || hState.data} visibleHands={hState.data} sessionId={id} /></GlassyCard>
            <SectionHeader>{t('app.session.handList')}</SectionHeader>
            <Status state={hState} skeleton={<SkeletonList count={4} />}>
              {(hState.data || []).length === 0 ? <EmptyState title={t('app.session.noHands')} /> : (
                <StaggerList className="fa-list">{hState.data.map((h) => <HandRow key={h.id} h={h} sessionId={id} isCash={s.isCash} />)}</StaggerList>
              )}
            </Status>
          </>
        )}
      </Status>
    </>
  )
}
