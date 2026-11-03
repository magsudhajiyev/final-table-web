import { listInbox, getEmail, listTemplates } from './_resend-handlers.js'

// One function for the read-only Resend admin endpoints (Vercel Hobby
// function limit). Old URLs /api/list-inbox etc. are rewritten here by
// vercel.json with ?op=<name>. Each handler keeps its own admin auth check.
export const OPS = {
  'list-inbox': listInbox,
  'get-email': getEmail,
  'list-templates': listTemplates,
}

export default async function handler(req, res) {
  const op = req.query?.op
  const fn = Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op] : null
  if (!fn) return res.status(400).json({ error: 'Unknown op' })
  return fn(req, res)
}
