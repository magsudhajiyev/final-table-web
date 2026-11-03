import './_admin.js'
import { getAuth } from 'firebase-admin/auth'
import { bearerToken, isAdminToken, isSuperAdminToken } from './_authz.js'

// Each helper sends the error response itself and returns null on failure,
// so callers do: `const user = await requireAdmin(req, res); if (!user) return`.

export async function requireUser(req, res) {
  const token = bearerToken(req.headers?.authorization)
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token' })
    return null
  }
  try {
    return await getAuth().verifyIdToken(token, true)
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' })
    return null
  }
}

async function requireWith(check, req, res) {
  const decoded = await requireUser(req, res)
  if (!decoded) return null
  if (!check(decoded)) {
    res.status(403).json({ error: 'Forbidden' })
    return null
  }
  return decoded
}

// Any admin in ADMIN_EMAILS (read-only admin endpoints).
export const requireAdmin = (req, res) => requireWith(isAdminToken, req, res)

// SUPER_ADMIN_EMAIL only (destructive actions).
export const requireSuperAdmin = (req, res) => requireWith(isSuperAdminToken, req, res)
