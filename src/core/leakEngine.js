// Port of poker_friend_app/lib/services/leak_engine.dart (LeakEngine, LeakFinding,
// LeakReport, detectors, money view, coach summary). Coach copy is verbatim English.
//
// Public API:
//   analyze(facts: LeakHandFacts[]) -> LeakReport
//   leaksOf(report)        -> findings with isLeak, sorted by severity desc
//   healthyOf(report)      -> findings with verdict 'healthy'
//   insufficientOf(report) -> findings with verdict 'insufficientData'
//   exampleHandNumber(example) -> string (ref.split(':').last)
//   constants: SLICE_MIN_SAMPLE, SPOT_MIN_HANDS, MAX_EXAMPLES
// Verdicts: 'insufficientData' | 'healthy' | 'emerging' | 'confirmed'.
// A LeakFinding is a plain object matching the golden `findings[]` shape.
// Detector ids (stable): river_overfold, turn_overfold, flop_overfold,
// fold_to_3bet, bb_vs_steal, limp_habit, wtsd, wsd; slice children use
// `${id}@${sliceKey}`. `practiceHint` is shown only when drills are on (never on web).
import { label as textureLabel } from './boardTexture.js'
import { label as strengthLabelOf } from './flopStrength.js'
import { dartSort, cmpNum } from './handUtils.js'

export const SLICE_MIN_SAMPLE = 10
export const SPOT_MIN_HANDS = 6
export const MAX_EXAMPLES = 6

const POS_ORDER = ['EP', 'MP', 'CO', 'BTN', 'SB', 'BB']

const DETECTORS = [
  {
    id: 'river_overfold',
    title: 'Folding vs river bets',
    opportunity: (f) => f.riverFacingResponse != null,
    hit: (f) => f.riverFacingResponse === 'fold',
    bandLow: 0.3,
    bandHigh: 0.62,
    minSample: 12,
    confirmedSample: 30,
    meaningHigh:
      'When the last bet goes in on the river, you release your ' +
      'hand most of the time.',
    costHigh:
      'The river is where bluffs get paid — anyone who notices can ' +
      'bet any two cards at you and show a profit.',
    fixHigh:
      'Before folding a river, ask what worse hands could be ' +
      'betting. Pick your best bluff-catchers — top pairs, strong ' +
      'seconds — and defend with them, especially against players ' +
      'who bet every river.',
    meaningLow: 'You call river bets with almost everything.',
    costLow:
      'River bets in live games are value-heavy — automatic calls ' +
      'pay off exactly the hands that beat you.',
    fixLow:
      'Make river calls a decision, not a reflex: name the worse ' +
      'hands you beat before the chips go in.',
    sliceBy: ['texture', 'position'],
  },
  {
    id: 'turn_overfold',
    title: 'Folding vs turn bets',
    opportunity: (f) => f.turnFacingResponse != null,
    hit: (f) => f.turnFacingResponse === 'fold',
    bandLow: 0.25,
    bandHigh: 0.58,
    minSample: 15,
    confirmedSample: 35,
    meaningHigh: 'Second barrels move you off most of your range.',
    costHigh:
      'Opponents get to c-bet flop, barrel turn, and pick up the ' +
      'pot cheaply whenever you miss — which is most of the time.',
    fixHigh:
      'Continue more on turns with draws, pairs and good overcards. ' +
      'If a hand was worth a flop call, ask what turn card actually ' +
      'changed things before giving it up.',
    meaningLow: 'You barely fold on turns.',
    costLow: 'Peeling this wide builds big pots you often surrender later.',
    fixLow:
      'Turn calls need river plans — decide what you do on bricks ' +
      'and scare cards before you call.',
    sliceBy: ['texture', 'position'],
  },
  {
    id: 'flop_overfold',
    title: 'Folding vs flop bets',
    opportunity: (f) => f.flopFacingResponse != null,
    hit: (f) => f.flopFacingResponse === 'fold',
    bandLow: 0.25,
    bandHigh: 0.55,
    minSample: 20,
    confirmedSample: 45,
    meaningHigh: 'A single c-bet takes the pot off you too often.',
    costHigh:
      'Preflop callers who fold most flops are the most profitable ' +
      'opponents at the table — you pay to see flops, then hand ' +
      'the pot over.',
    fixHigh:
      'Defend more with backdoor draws, overcards and position. ' +
      'Check the board-type breakdown below — the leak often lives ' +
      'on one texture, not everywhere.',
    meaningLow: 'You continue against nearly every flop bet.',
    costLow:
      'Floating this often only works with a plan for later ' +
      'streets; otherwise it just makes the pots you lose bigger.',
    fixLow:
      'Fold the hands with no pair, no draw and no backdoors — ' +
      'they rarely turn into winners by the river.',
    sliceBy: ['texture', 'position'],
  },
  {
    id: 'fold_to_3bet',
    title: 'Folding to 3-bets after opening',
    opportunity: (f) => f.facedThreeBetAfterOpen,
    hit: (f) => f.foldedToThreeBet,
    bandLow: 0.35,
    bandHigh: 0.68,
    minSample: 10,
    confirmedSample: 25,
    meaningHigh:
      'When your open gets 3-bet, you give the hand up almost ' + 'every time.',
    costHigh:
      'Observant players will 3-bet you relentlessly — your opens ' +
      'become free money for anyone willing to re-raise.',
    fixHigh:
      'Defend your strongest opens: call in position with suited ' +
      'broadways and pairs, and 4-bet your premiums.',
    practiceHigh: 'Practice: Training Drills → 3-bet spots.',
    meaningLow: 'When your open gets 3-bet, you almost always continue.',
    costLow:
      'Calling 3-bets this wide — often out of position — puts you ' +
      'in big pots with dominated hands. This bleeds stack even ' +
      'when no single hand looks like a disaster.',
    fixLow:
      'Tighten your continues: fold the weakest opens to 3-bets ' +
      '(offsuit broadways, weak suited hands), keep calls for ' +
      'pairs and strong suited hands, 4-bet premiums.',
    practiceLow: 'Practice: Training Drills → 3-bet spots.',
    sliceBy: ['position'],
  },
  {
    id: 'bb_vs_steal',
    title: 'BB folds vs steals',
    opportunity: (f) => f.bbFacedSteal,
    hit: (f) => f.bbFoldedToSteal,
    bandLow: 0.4,
    bandHigh: 0.72,
    minSample: 12,
    confirmedSample: 30,
    meaningHigh: 'Late-position raises take your big blind without a fight.',
    costHigh:
      'You are getting a discount to continue — surrendering it ' +
      'every orbit adds up to a steady bleed.',
    fixHigh:
      'Defend wider vs CO/BTN/SB raises: suited hands, connectors, ' + 'any pair.',
    practiceHigh: 'Practice: Training Drills → blind defense.',
    meaningLow: 'You defend your big blind against nearly every steal.',
    costLow:
      'Defending everything means playing lots of postflop pots ' +
      'out of position with weak holdings.',
    fixLow:
      'Keep the wide defense only if your postflop game backs it ' +
      'up — drop the worst offsuit junk.',
    practiceLow: 'Practice: Training Drills → blind defense.',
    sliceBy: [],
  },
  {
    id: 'limp_habit',
    title: 'Open-limping',
    opportunity: () => true,
    hit: (f) => f.limped,
    bandLow: 0.0,
    bandHigh: 0.12,
    minSample: 40,
    confirmedSample: 80,
    meaningHigh: 'You enter a meaningful share of pots by limping.',
    costHigh:
      'Limping plays your hand face-down: no initiative, no fold ' +
      'equity, and the big pots get built by someone else on their ' +
      'terms.',
    fixHigh:
      'If a hand is worth playing, it is usually worth raising. ' +
      'Compare your limped hands in the Range Grid against ' +
      'standard open-raise charts.',
    practiceHigh: 'Practice: open-raise charts in Training Drills.',
    sliceBy: [],
  },
  {
    id: 'wtsd',
    title: 'Going to showdown',
    opportunity: (f) => f.sawFlop,
    hit: (f) => f.wentToShowdown,
    bandLow: 0.2,
    bandHigh: 0.34,
    minSample: 30,
    confirmedSample: 60,
    meaningHigh: 'Once you see a flop, you ride the hand to showdown a lot.',
    costHigh:
      'High showdown rates usually mean calling down too loose — ' +
      'or missing chances to win pots with well-timed aggression.',
    fixHigh:
      'Review your showdown losses in Session History: how many ' +
      'of those calls only beat bluffs?',
    meaningLow: 'You rarely see a showdown once you take a flop.',
    costLow:
      'Giving up early and often means opponents never need a hand ' +
      'to beat you — pressure alone does it.',
    fixLow:
      'Pick more spots to see the hand through — especially in ' +
      'small pots where one bet takes it away from you.',
    sliceBy: [],
  },
  {
    id: 'wsd',
    title: 'Winning at showdown',
    opportunity: (f) => f.wentToShowdown,
    hit: (f) => f.wonAtShowdown,
    bandLow: 0.46,
    bandHigh: 0.62,
    minSample: 15,
    confirmedSample: 35,
    meaningHigh: 'You win showdowns at a very high rate.',
    costHigh:
      'Counter-intuitively, winning almost every showdown means ' +
      'you only get there with the goods — the pots you folded on ' +
      'the way were the expensive ones.',
    fixHigh:
      'Pair this with your fold-vs-bet numbers above: the leak is ' +
      'usually earlier in the hand, not at showdown.',
    meaningLow: 'You lose most of the showdowns you reach.',
    costLow:
      'Reaching showdown with hands that can only beat bluffs is ' +
      'paying to confirm bad news.',
    fixLow:
      'Tighten your call-downs: by the river, your hand should ' +
      'beat some of the value hands in their range, not only the ' +
      'bluffs.',
    sliceBy: [],
  },
].map((d) => ({
  meaningHigh: '', costHigh: '', fixHigh: '',
  meaningLow: '', costLow: '', fixLow: '',
  practiceHigh: '', practiceLow: '',
  ...d,
}))

const isLeakVerdict = (v) => v === 'emerging' || v === 'confirmed'

function sliceKey(f, dimension) {
  switch (dimension) {
    case 'texture':
      return f.flopTexture == null ? null : `${textureLabel(f.flopTexture)} boards`
    case 'position':
      return f.posGroup
    default:
      return null
  }
}

function severityOf(value, bandLow, bandHigh, aboveBand, leak) {
  if (!leak) return 0
  const dist = aboveBand ? value - bandHigh : bandLow - value
  return Math.min(Math.max(dist / 0.25, 0), 1)
}

function isPostflopFacing(id) {
  return id === 'flop_overfold' || id === 'turn_overfold' || id === 'river_overfold'
}

/** Strong hands rank low (0) .. air ranks high (4). */
function strengthRank(f) {
  switch (f.flopStrength) {
    case 'strong': return 0
    case 'draw': return 1
    case 'weakPair': return 2
    case 'overcards': return 3
    default: return 4
  }
}

function score(d, hands, { idSuffix = '', titleSuffix = '', minSample, confirmedSample, slices = [] }) {
  const opportunities = hands.filter(d.opportunity)
  const hits = opportunities.filter(d.hit)
  const n = opportunities.length
  const value = n === 0 ? 0.0 : hits.length / n
  const above = value > d.bandHigh
  const below = value < d.bandLow
  const oneSidedHealthy =
    (above && d.meaningHigh === '') || (below && d.meaningLow === '')

  let verdict
  if (n < minSample) verdict = 'insufficientData'
  else if ((!above && !below) || oneSidedHealthy) verdict = 'healthy'
  else verdict = n >= confirmedSample ? 'confirmed' : 'emerging'

  const examples = []
  if (isLeakVerdict(verdict)) {
    let pool = above ? hits.slice() : opportunities.filter((f) => !d.hit(f))
    if (isPostflopFacing(d.id)) {
      if (above) {
        dartSort(pool, (a, b) => cmpNum(strengthRank(a), strengthRank(b)))
      } else {
        pool = pool.filter((f) => f.flopStrength !== 'strong')
        dartSort(pool, (a, b) => cmpNum(strengthRank(b), strengthRank(a)))
      }
    }
    for (const f of pool) {
      if (f.ref == null) continue
      examples.push({
        ref: f.ref,
        handNumber: f.ref.split(':').pop(),
        posGroup: f.posGroup,
        textureLabel: f.flopTexture == null ? null : textureLabel(f.flopTexture),
        holeCards: f.holeCards,
        strengthLabel: f.flopStrength == null ? null : strengthLabelOf(f.flopStrength),
      })
      if (examples.length >= MAX_EXAMPLES) break
    }
  }

  const leak = isLeakVerdict(verdict)
  return {
    id: `${d.id}${idSuffix}`,
    title: `${d.title}${titleSuffix}`,
    value,
    bandLow: d.bandLow,
    bandHigh: d.bandHigh,
    sampleCount: n,
    minSample,
    verdict,
    aboveBand: above,
    isLeak: leak,
    severity: severityOf(value, d.bandLow, d.bandHigh, above, leak),
    meaning: above ? d.meaningHigh : d.meaningLow,
    cost: above ? d.costHigh : d.costLow,
    fix: above ? d.fixHigh : d.fixLow,
    practiceHint: above ? d.practiceHigh : d.practiceLow,
    examples,
    slices,
  }
}

function evaluate(d, hands) {
  const results = []
  const parentSlices = []
  const children = []

  for (const dim of d.sliceBy) {
    const byKey = new Map()
    for (const f of hands.filter(d.opportunity)) {
      const key = sliceKey(f, dim)
      if (key != null) {
        if (!byKey.has(key)) byKey.set(key, [])
        byKey.get(key).push(f)
      }
    }
    for (const [key, list] of byKey) {
      const child = score(d, list, {
        idSuffix: `@${key}`,
        titleSuffix: ` — ${key}`,
        minSample: SLICE_MIN_SAMPLE,
        confirmedSample: SLICE_MIN_SAMPLE * 3,
      })
      parentSlices.push({
        label: key,
        value: child.value,
        sampleCount: child.sampleCount,
        flagged: child.isLeak,
      })
      if (child.isLeak) children.push(child)
    }
  }

  dartSort(parentSlices, (a, b) => cmpNum(b.sampleCount, a.sampleCount))
  const parent = score(d, hands, {
    minSample: d.minSample,
    confirmedSample: d.confirmedSample,
    slices: parentSlices,
  })
  results.push(parent)
  for (const c of children) {
    if (!parent.isLeak || c.aboveBand !== parent.aboveBand) results.push(c)
    else if (Math.abs(c.value - parent.value) > 0.12) results.push(c)
  }
  return results
}

function positionNets(hands) {
  const totals = new Map()
  const counts = new Map()
  for (const f of hands) {
    const pos = f.posGroup
    const net = f.netBB
    if (pos == null || net == null) continue
    totals.set(pos, (totals.get(pos) ?? 0) + net)
    counts.set(pos, (counts.get(pos) ?? 0) + 1)
  }
  const out = []
  for (const pos of POS_ORDER) {
    if (counts.has(pos)) {
      const netBBTotal = totals.get(pos)
      const n = counts.get(pos)
      out.push({ pos, netBBTotal, hands: n, netBBPerHand: n === 0 ? 0 : netBBTotal / n })
    }
  }
  return out
}

function stackBucket(stackBB) {
  if (stackBB == null) return null
  if (stackBB <= 20) return ['short ≤20bb', 20]
  if (stackBB <= 50) return ['mid 21-50bb', 40]
  return ['deep 50bb+', 100]
}

function worstSpots(hands) {
  const totals = new Map()
  const counts = new Map()
  const presets = new Map()
  const add = (key, net, preset) => {
    totals.set(key, (totals.get(key) ?? 0) + net)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    presets.set(key, preset)
  }
  for (const f of hands) {
    const net = f.netBB
    if (net == null || f.posGroup == null) continue
    const bucket = stackBucket(f.stackBB)
    if (bucket != null) add(`${f.posGroup} · ${bucket[0]}`, net, bucket[1])
    if (f.heroVpip && f.openerPosGroup != null) {
      add(`${f.posGroup} vs ${f.openerPosGroup} open`, net, bucket == null ? 40 : bucket[1])
    }
  }
  const spots = []
  for (const key of totals.keys()) {
    if (counts.get(key) >= SPOT_MIN_HANDS && totals.get(key) < 0) {
      spots.push({
        label: key,
        netBBTotal: totals.get(key),
        hands: counts.get(key),
        presetStackBB: presets.get(key),
      })
    }
  }
  dartSort(spots, (a, b) => cmpNum(a.netBBTotal, b.netBBTotal))
  return spots.slice(0, 4)
}

export function leaksOf(report) {
  const l = report.findings.filter((f) => f.isLeak)
  return dartSort(l, (a, b) => cmpNum(b.severity, a.severity))
}

export function healthyOf(report) {
  return report.findings.filter((f) => f.verdict === 'healthy')
}

export function insufficientOf(report) {
  return report.findings.filter((f) => f.verdict === 'insufficientData')
}

export function exampleHandNumber(example) {
  return example.ref.split(':').pop()
}

function summarize(findings, hands) {
  if (hands === 0) return ''
  const leaks = dartSort(findings.filter((f) => f.isLeak), (a, b) => cmpNum(b.severity, a.severity))
  const healthy = findings.filter((f) => f.verdict === 'healthy')

  let b = ''
  if (leaks.length === 0) {
    b += `Across ${hands} hands, nothing sits outside healthy ranges. `
    if (healthy.length > 0) {
      b += `Your ${healthy[0].title.toLowerCase()} and ${healthy.length - 1} other checks look solid. `
    }
    b += 'Keep logging — more hands sharpen every verdict.'
    return b
  }
  const top = leaks[0]
  b += `Across ${hands} hands, your clearest improvement area is ${top.title.toLowerCase()}. ${top.meaning} `
  if (healthy.length >= 2) {
    b +=
      `The good news: ${healthy[0].title.toLowerCase()} and ` +
      `${healthy[1].title.toLowerCase()} are in healthy ranges — this ` +
      'is one fixable habit, not a broken game.'
  }
  return b
}

export function analyze(facts) {
  const hands = facts.filter((f) => !f.isWalk)
  const findings = []
  for (const d of DETECTORS) findings.push(...evaluate(d, hands))
  const leaks = dartSort(findings.filter((f) => f.isLeak), (a, b) => cmpNum(b.severity, a.severity))
  return {
    handsAnalyzed: hands.length,
    coachSummary: summarize(findings, hands.length),
    findings,
    leakIds: leaks.map((f) => f.id),
    healthyIds: findings.filter((f) => f.verdict === 'healthy').map((f) => f.id),
    insufficientIds: findings.filter((f) => f.verdict === 'insufficientData').map((f) => f.id),
    positionNets: positionNets(hands),
    worstSpots: worstSpots(hands),
  }
}
