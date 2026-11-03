// Player sign-in. Existing mobile accounts only: the web never creates accounts.
import {
  signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged,
  sendPasswordResetEmail, linkWithCredential, getAdditionalUserInfo, deleteUser,
  setPersistence, browserLocalPersistence, browserSessionPersistence,
} from 'firebase/auth'
import { auth } from '../../lib/firebase'
import { clearHandsCache } from '../data/allHands'
import { clearCache } from '../data/useAsync'

export class AppAuthError extends Error {
  constructor(code, extra = {}) { super(code); this.code = code; Object.assign(this, extra) }
}

async function applyPersistence(remember) {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence)
}

export async function signInEmail(email, password, remember) {
  await applyPersistence(remember)
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return cred.user
}

// Google popup. A brand-new Google identity means no mobile account exists:
// delete the account Firebase just created and refuse.
export async function signInGoogle(remember) {
  await applyPersistence(remember)
  try {
    const cred = await signInWithPopup(auth, new GoogleAuthProvider())
    if (getAdditionalUserInfo(cred)?.isNewUser) {
      try { await deleteUser(cred.user) } catch { /* fall through to sign-out */ }
      await signOut(auth)
      throw new AppAuthError('no-account')
    }
    return cred.user
  } catch (e) {
    if (e instanceof AppAuthError) throw e
    if (e?.code === 'auth/account-exists-with-different-credential') {
      throw new AppAuthError('needs-link', {
        email: e.customData?.email,
        pendingCredential: GoogleAuthProvider.credentialFromError(e),
      })
    }
    throw e
  }
}

// Second step of the account-exists flow: prove ownership with the password,
// then attach the Google credential to that account.
export async function linkGoogleWithPassword(email, password, pendingCredential, remember) {
  await applyPersistence(remember)
  const cred = await signInWithEmailAndPassword(auth, email, password)
  await linkWithCredential(cred.user, pendingCredential)
  return cred.user
}

export function sendReset(email) { return sendPasswordResetEmail(auth, email.trim()) }
export function signOutUser() { return signOut(auth) }

// Guests (anonymous) have no dashboard access: sign them out immediately.
// Cached hands (IndexedDB + memory) are wiped on sign-out and whenever the uid
// changes; the very first callback after page load keeps the cache.
export function watchAuth(cb) {
  let prevUid
  return onAuthStateChanged(auth, (user) => {
    if (user && user.isAnonymous) { signOut(auth); return }
    const uid = user ? user.uid : null
    if (prevUid !== undefined && prevUid !== uid) { clearHandsCache(); clearCache() }
    prevUid = uid
    cb(user)
  })
}

// Firebase error -> translation key (never show raw codes to users).
export function authErrorKey(e) {
  const c = e?.code || ''
  if (c === 'no-account') return 'app.auth.noAccount'
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(c)) return 'app.auth.badCredentials'
  if (c === 'auth/too-many-requests') return 'app.auth.tooMany'
  if (c === 'auth/network-request-failed') return 'app.auth.network'
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return null
  return 'app.auth.generic'
}
