import { useState } from 'react'
import { motion } from 'framer-motion'
import { gentleEnter } from '../motion'
import { useAppT } from '../strings'
import { GlassyCard, PillLabel, PrimaryButton, SectionHeader, Segmented } from '../ui'
import { PLANS, priceLines } from '../plans'
import { signOutUser } from './authApi'
import { StoreLinks } from './AuthScreens'

function PlanCard({ plan, period, t }) {
  const p = priceLines(plan, period)
  const per = (k, price) => t(`app.plans.${k}`, { price })
  return (
    <GlassyCard className={`fa-plan${plan.best ? ' fa-plan-best' : ''}`}>
      <div className="fa-plan-head">
        <h3 className="fa-plan-name">{t(`app.plans.${plan.id}.name`)}</h3>
        {plan.best && <PillLabel>{t('app.plans.bestValue')}</PillLabel>}
      </div>
      <p className="fa-note">{t(`app.plans.${plan.id}.tagline`)}</p>
      <div className="fa-plan-price">{per(p.primaryPeriod === 'year' ? 'perYear' : 'perMonth', p.primary)}</div>
      <div className="fa-note">{per(p.secondaryPeriod === 'year' ? 'orPerYear' : 'orPerMonth', p.secondary)}</div>
      <ul className="fa-plan-features">
        {plan.features.map((f) => <li key={f}>{t(`app.plans.f.${f}`)}</li>)}
      </ul>
    </GlassyCard>
  )
}

// Shown when the account has no paid plan. There are no purchase buttons on
// the web: plans are bought in the app (store billing).
export default function PlansScreen({ user, checkFailed, onRecheck }) {
  const t = useAppT()
  const [period, setPeriod] = useState('annual')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // 'still_free' | 'failed' after a manual re-check

  const recheck = async () => {
    setBusy(true)
    try { setResult(await onRecheck()) } finally { setBusy(false) }
  }
  const failed = result ? result === 'failed' : checkFailed
  const note = failed ? 'app.plans.checkFailed' : result === 'still_free' ? 'app.plans.stillFree' : null

  return (
    <div className="fa-plans-wrap">
      <motion.div className="fa-plans" {...gentleEnter}>
        <SectionHeader>{t('app.plans.kicker')}</SectionHeader>
        <h1 className="fa-title">{t('app.plans.title')}</h1>
        <p className="fa-sub">{t('app.plans.subtitle')}</p>
        {note && <p className={failed ? 'fa-error' : 'fa-note'} role="alert">{t(note)}</p>}
        <div className="fa-plans-toggle">
          <Segmented name="plans-period" label={t('app.plans.period')} value={period} onChange={setPeriod}
            options={[{ value: 'monthly', label: t('app.plans.monthly') }, { value: 'annual', label: t('app.plans.annual') }]} />
        </div>
        <div className="fa-plans-grid">
          {PLANS.map((plan) => <PlanCard key={plan.id} plan={plan} period={period} t={t} />)}
        </div>
        <p className="fa-note fa-center-text">{t('app.plans.priceNote')}</p>
        <GlassyCard className="fa-plans-cta">
          <h2 className="fa-plan-name">{t('app.plans.cta.title')}</h2>
          <p className="fa-sub">{t('app.plans.cta.body')}</p>
          <StoreLinks />
          <PrimaryButton variant="ghost" disabled={busy} onClick={recheck}>
            {busy ? t('app.plans.checking') : t('app.plans.recheck')}
          </PrimaryButton>
        </GlassyCard>
        <p className="fa-note fa-center-text">{t('app.plans.signedInAs', { email: user.email || '' })}</p>
        <div className="fa-center-text"><button className="fa-link-btn" onClick={signOutUser}>{t('app.nav.signOut')}</button></div>
      </motion.div>
    </div>
  )
}
