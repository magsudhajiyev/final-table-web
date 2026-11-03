// Copies the Dart-generated web-parity goldens into src/core/__fixtures__.
// Usage: node scripts/sync-parity-fixtures.mjs [path-to-poker_friend_app]
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const appRoot = resolve(process.argv[2] ?? resolve(here, '../../poker_friend_app'))
const from = resolve(appRoot, 'test/fixtures/web_parity')
const to = resolve(here, '../src/core/__fixtures__')

if (!existsSync(from)) {
  console.error(`Fixture source not found: ${from}`)
  process.exit(1)
}
for (const dir of ['hands', 'sessions', 'expected']) {
  rmSync(resolve(to, dir), { recursive: true, force: true })
  mkdirSync(resolve(to, dir), { recursive: true })
  cpSync(resolve(from, dir), resolve(to, dir), { recursive: true })
  console.log(`synced ${dir}`)
}
