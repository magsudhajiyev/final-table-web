// Loads the Dart-generated corpus for the export tests.
// JSON.parse reorders integer-like keys ("6" before "2" becomes "2","6"), but
// the Dart showdown lines follow the source key order. So the showdown
// `playerCards` is rebuilt as a Map in source order (the exporters accept a
// Map or a plain object there).
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../__fixtures__')

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

/** Seat keys of showdownData.playerCards in file order. */
function playerCardKeyOrder(text) {
  const i = text.indexOf('"playerCards"')
  if (i === -1) return []
  const start = text.indexOf('{', i)
  let depth = 0
  const keys = []
  for (let j = start; j < text.length; j++) {
    const c = text[j]
    if (c === '{') {
      depth++
      if (depth === 2) {
        const m = text.slice(start, j).match(/"(\d+)"\s*:\s*$/)
        if (m) keys.push(m[1])
      }
    } else if (c === '}') {
      depth--
      if (depth === 0) break
    }
  }
  return keys
}

export function loadHands() {
  const dir = path.join(root, 'hands')
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const text = readFileSync(path.join(dir, f), 'utf8')
      const hand = JSON.parse(text)
      const pc = hand.showdownData?.playerCards
      if (pc) {
        hand.showdownData.playerCards = new Map(playerCardKeyOrder(text).map((k) => [k, pc[k]]))
      }
      return hand
    })
}

export function loadSessions() {
  const dir = path.join(root, 'sessions')
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const s = readJson(path.join(dir, f))
        return [s.sessionId, s]
      }),
  )
}

export const loadExpected = (id) => readJson(path.join(root, 'expected', `${id}.json`))
export const loadCorpus = () => readJson(path.join(root, 'expected', '_corpus.json'))
