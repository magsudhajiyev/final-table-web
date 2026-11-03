import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { gentleEnter, EASE_OUT } from '../motion'
import { useAppT } from '../strings'
import { GlassyCard, PrimaryButton, SectionHeader } from '../ui'
import { appStoreUrlFor, playStoreUrlFor } from '../../lib/storeLinks'
import { signInEmail, signInGoogle, linkGoogleWithPassword, sendReset, signOutUser, authErrorKey } from './authApi'

export function LoadingScreen() {
  const t = useAppT()
  return <div className="fa-center"><motion.p className="fa-muted" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}>{t('app.loading')}</motion.p></div>
}

export function SignInScreen() {
  const t = useAppT()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { key, tone }
  const [link, setLink] = useState(null) // { email, pendingCredential }

  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { await fn() } catch (e) {
      if (e?.code === 'needs-link') { setLink({ email: e.email, pendingCredential: e.pendingCredential }); setPassword('') }
      else { const key = authErrorKey(e); if (key) setMsg({ key, tone: 'error' }) }
    } finally { setBusy(false) }
  }
  const submit = (e) => {
    e.preventDefault()
    if (link) return run(() => linkGoogleWithPassword(link.email, password, link.pendingCredential, remember))
    return run(() => signInEmail(email, password, remember))
  }
  const reset = () => {
    if (!email.trim()) { setMsg({ key: 'app.auth.enterEmail', tone: 'error' }); return }
    run(async () => { await sendReset(email); setMsg({ key: 'app.auth.resetSent', tone: 'note' }) })
  }

  return (
    <div className="fa-center">
      <motion.form className="fa-auth" onSubmit={submit} {...gentleEnter}>
        <div className="fa-brand" style={{ fontSize: 22 }}>
          <img className="fa-brand-mark" src="/app-assets/logo.png" alt="" width="40" height="40" style={{ width: 40, height: 40, borderRadius: 11 }} />
          <span className="fa-brand-name">{t('app.brand')}</span>
        </div>
        <h1 className="fa-title">{t('app.auth.title')}</h1>
        <p className="fa-sub">{t('app.auth.subtitle')}</p>
        {link ? (
          <GlassyCard>
            <p>{t('app.auth.linkPrompt', { email: link.email })}</p>
          </GlassyCard>
        ) : (
          <input className="fa-input" type="email" autoComplete="email" placeholder={t('app.auth.email')}
            aria-label={t('app.auth.email')} value={email} onChange={(e) => setEmail(e.target.value)} required />
        )}
        <input className="fa-input" type="password" autoComplete="current-password" placeholder={t('app.auth.password')}
          aria-label={t('app.auth.password')} value={password} onChange={(e) => setPassword(e.target.value)} required />
        <label className="fa-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {t('app.auth.keepSignedIn')}
        </label>
        <AnimatePresence initial={false}>
          {msg && (
            <motion.p key={msg.key} className={msg.tone === 'error' ? 'fa-error' : 'fa-note'} role="alert"
              initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
              {t(msg.key)}
            </motion.p>
          )}
        </AnimatePresence>
        <PrimaryButton type="submit" disabled={busy}>{link ? t('app.auth.linkAndSignIn') : t('app.auth.signIn')}</PrimaryButton>
        {!link && (
          <>
            <PrimaryButton type="button" variant="ghost" disabled={busy} onClick={() => run(() => signInGoogle(remember))}>
              {t('app.auth.google')}
            </PrimaryButton>
            <button type="button" className="fa-link-btn" disabled={busy} onClick={reset}>{t('app.auth.forgot')}</button>
          </>
        )}
        <p className="fa-note">{t('app.auth.appleNote')}</p>
        <p className="fa-note">{t('app.auth.guestNote')}</p>
      </motion.form>
    </div>
  )
}

function StoreLinks() {
  const t = useAppT()
  return (
    <div className="fa-store-row">
      <a href={appStoreUrlFor('web_dashboard')} target="_blank" rel="noopener noreferrer" aria-label={t('app.store.ios')}>
        <img src="/store_appstore.svg" alt={t('app.store.ios')} height="44" />
      </a>
      <a href={playStoreUrlFor('web_dashboard', { source: 'web', medium: 'dashboard' })} target="_blank" rel="noopener noreferrer" aria-label={t('app.store.android')}>
        <img src="/store_googleplay.svg" alt={t('app.store.android')} height="44" />
      </a>
    </div>
  )
}

export function LockedScreen({ user }) {
  const t = useAppT()
  return (
    <div className="fa-center">
      <motion.div className="fa-auth" style={{ textAlign: 'center' }} {...gentleEnter}>
        <GlassyCard>
          <SectionHeader>{t('app.locked.kicker')}</SectionHeader>
          <h1 className="fa-title">{t('app.locked.title')}</h1>
          <p className="fa-sub">{t('app.locked.body')}</p>
          <StoreLinks />
        </GlassyCard>
        <p className="fa-note">{t('app.locked.signedInAs', { email: user.email || '' })}</p>
        <button className="fa-link-btn" onClick={signOutUser}>{t('app.nav.signOut')}</button>
      </motion.div>
    </div>
  )
}

export function UnavailableScreen({ user }) {
  const t = useAppT()
  return (
    <div className="fa-center">
      <motion.div className="fa-auth" style={{ textAlign: 'center' }} {...gentleEnter}>
        <GlassyCard>
          <h1 className="fa-title">{t('app.unavailable.title')}</h1>
          <p className="fa-sub">{t('app.unavailable.body')}</p>
        </GlassyCard>
        <p className="fa-note">{t('app.locked.signedInAs', { email: user.email || '' })}</p>
        <button className="fa-link-btn" onClick={signOutUser}>{t('app.nav.signOut')}</button>
      </motion.div>
    </div>
  )
}
