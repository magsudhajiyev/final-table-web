// Pure authorization helpers (no firebase-admin import) so the Vite dev
// middleware can reuse them. Keep the allowlists in sync with
// ADMIN_EMAILS / SUPER_ADMIN_EMAIL in src/lib/firebase.js.
export const SUPER_ADMIN_EMAIL = 'magsud94@gmail.com'
export const ADMIN_EMAILS = ['magsud94@gmail.com', 'turalcumsud@gmail.com']

export function bearerToken(header) {
  const m = /^Bearer\s+(.+)$/i.exec(header || '')
  return m ? m[1].trim() : null
}

function emailOf(decoded) {
  return String(decoded?.email || '').toLowerCase()
}

export function isAdminToken(decoded) {
  return decoded?.email_verified === true && ADMIN_EMAILS.includes(emailOf(decoded))
}

export function isSuperAdminToken(decoded) {
  return decoded?.email_verified === true && emailOf(decoded) === SUPER_ADMIN_EMAIL
}
