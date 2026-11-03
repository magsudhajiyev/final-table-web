import { describe, it, expect, vi } from 'vitest'

vi.mock('../../api/_resend-handlers.js', () => ({
  listInbox: vi.fn(async (req, res) => res.status(200).json({ h: 'inbox' })),
  getEmail: vi.fn(async (req, res) => res.status(200).json({ h: 'email' })),
  listTemplates: vi.fn(async (req, res) => res.status(200).json({ h: 'templates' })),
}))

import handler from '../../api/admin-resend.js'

function run(query) {
  const res = { code: 0, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
  return handler({ query }, res).then(() => res)
}

describe('admin-resend dispatcher', () => {
  it('unknown or missing op returns 400', async () => {
    expect((await run({ op: 'nope' })).code).toBe(400)
    expect((await run({})).code).toBe(400)
    expect((await run({ op: 'constructor' })).code).toBe(400)
  })
  it('routes each op', async () => {
    expect((await run({ op: 'list-inbox' })).body.h).toBe('inbox')
    expect((await run({ op: 'get-email' })).body.h).toBe('email')
    expect((await run({ op: 'list-templates' })).body.h).toBe('templates')
  })
})
