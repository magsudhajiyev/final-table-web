import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useAppT } from '../strings'
import { EmptyState, StaggerList } from '../ui'
import { useSessions } from '../data/useSessions'
import { splitByGameType } from '../data/sessionLogic'
import { Status, SessionRow } from './Common'

export default function Sessions({ user, tier }) {
  const t = useAppT()
  const [tab, setTab] = useState('cash')
  const state = useSessions(user.uid, tier)
  const split = splitByGameType(state.data || [])
  const list = split[tab]
  return (
    <>
      <h1 className="fa-title">{t('app.nav.sessions')}</h1>
      <div className="fa-tabs" role="tablist">
        {['cash', 'tournament'].map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`fa-tab${tab === k ? ' fa-on' : ''}`} onClick={() => setTab(k)}>
            {tab === k && <motion.span layoutId="fa-tab-pill" className="fa-tab-pill" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
            <span className="fa-tab-label">{t(`app.sessions.${k}`)} ({split[k].length})</span>
          </button>
        ))}
      </div>
      <Status state={state}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} className="fa-tabpanel" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.18 } }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
            {list.length === 0 ? (
              <EmptyState title={t('app.sessions.emptyTitle')} body={t('app.sessions.emptyBody')} />
            ) : (
              <StaggerList className="fa-list">{list.map((s) => <SessionRow key={s.id} s={s} />)}</StaggerList>
            )}
          </motion.div>
        </AnimatePresence>
      </Status>
      {tier === 'pro' && <p className="fa-note" style={{ marginTop: 16 }}>{t('app.sessions.proWindow')}</p>}
    </>
  )
}
