# src/core: analysis logic (port of the Final Table app)

Plain-JS, pure, no UI and no I/O. Each module mirrors a Dart file in
`poker_friend_app/lib/` (named in its header). Output must match Dart exactly;
the Dart-generated goldens in `__fixtures__/` are the contract.

## Parity contract

```bash
node scripts/sync-parity-fixtures.mjs [path-to-poker_friend_app]   # default ../poker_friend_app
npx vitest run src/core
```

When the Dart logic or the corpus changes: regenerate goldens in the app
(`UPDATE_GOLDENS=1 flutter test test/web_parity/generate_goldens_test.dart`),
sync, fix the port until the tests pass. Never edit `__fixtures__/` by hand.

Notes: numbers compare numerically (`1` == `1.0`). `handUtils.dartSort` ports
Dart's unstable quicksort (ties order differs from JS `sort` above 33 items);
use it for any sort that feeds a golden.

## Input shapes

- **hand**: Firestore hand map (`actions[]`, `heroSeatNumber`, `heroPositionName`,
  `bigBlind`, `potAmount`, `winnerId`, `choppedWinners`, `isChoppedPot`,
  `individualShares`, `sharePerWinner`, `boardCards.flop`, `ourHoleCards{card1,card2}`,
  `reachedShowdown`, `completeness`, `isScouted`, `sessionId`, `handNumber`, `gameType`,
  `startTime`, `endTime`).
- **action**: `{player, action, street, amount, playerStack, playerPosition, isCurrentUser}`.
  `action` is `fold|check|call|bet|raise|all-in|small blind|big blind|ante`.
- Cards use `T` for ten (`T♥`). `10♥` is rejected by the board and flop classifiers
  (null) but accepted by `canonicalHandClass`.

## statsCalculator.js

All detectors take `(actions, seat)` and return boolean.

| Function | Meaning |
|---|---|
| `playerFoldedPreflop` | seat has a preflop `fold` |
| `didPlayerThreeBet` / `hadThreeBetOpportunity` | 3-bet = 2nd voluntary preflop raise; opportunity = exactly 1 prior raise when seat acts |
| `facedThreeBet` / `didFoldTo3Bet` | seat opened, then a 2nd+ raise by someone else / and folded |
| `hadCbetOpportunity` / `didCbet` | last preflop aggressor saw the flop / bet it |
| `hadStealOpportunity` / `didSteal` | CO/BTN/BU/SB, nobody raised or called before seat / raised |
| `hadCheckRaiseFlopOpportunity` / `didCheckRaiseFlop` | checked flop then faced bet / then raised |
| `isBigBlind`, `isSmallBlind` | by blind post or `playerPosition` |
| `hadBlindDefendOpportunity` / `didBlindDefend` | blind facing a raise in a non-walk / called or raised |

Others: `isWalkHand(actions)`, `findBigBlindSeat(actions)` and
`findSmallBlindSeat(actions)` (number or null), `isBlindAction(action)`,
`isRaiseAction(type)`, `isBetAction(type)`, `isAggressiveAction(type)` (strings;
all-in counts as raise and bet).

Aggregates: `seatFlags(actions, seat)` returns the 15 flags above under the names
`foldedPreflop, threeBet, threeBetOpportunity, facedThreeBet, foldToThreeBet,
cbetOpportunity, cbet, stealOpportunity, steal, checkRaiseOpportunity, checkRaise,
isBigBlind, isSmallBlind, blindDefendOpportunity, blindDefend`.
`handStats(hand)` returns `{heroSeat, isWalk, bigBlindSeat, smallBlindSeat, hero|null,
seats{seat: flags}, actionFlags[]}`.

Stat percentages (the app's stats screen) are counts over many hands; denominators are
`totalHands - walks` for VPIP/PFR and the matching `*Opportunity` flag otherwise.

## boardTexture.js / flopStrength.js

- `classifyFlop(flop: string[3]) -> 'paired'|'monotone'|'wet'|'dry'|null`; `label(t)` returns the same string.
- `classify(holeCards: 'Q♦7♦', flop: string[3]) -> 'strong'|'weakPair'|'draw'|'overcards'|'air'|null`.
- `label(strength)` -> `'top pair+' | 'weak pair' | 'draw' | 'overcards' | 'air'`.

## leakExtractor.js

- `extract(hand, {ref}) -> facts | null`. Null for scouted hands, non-`full`
  completeness, no hero seat, or empty actions.
- `completenessOf(hand)` -> `'fold_tick'|'preflop'|'flagged'|'reconstructed'|'full'`
  (unknown becomes `'full'`). `isAnalyzable(c)` is true only for `'full'`.
- `positionGroupOrNull(position)` -> `'EP'|'MP'|'CO'|'BTN'|'SB'|'BB'|null`.
- `ref` is `'{sessionId}:{handNumber}'`; use it as the drill-through key.

Facts fields: `ref, isWalk, flopTexture, posGroup, holeCards, flopStrength, netBB,
stackBB, openerPosGroup, heroVpip, openedPot, facedThreeBetAfterOpen, foldedToThreeBet,
limped, limpFacedRaise, limpFolded, bbFacedSteal, bbFoldedToSteal,
flopFacingResponse, turnFacingResponse, riverFacingResponse ('fold'|'call'|'raise'|null),
sawFlop, wentToShowdown, wonAtShowdown, wonWithoutShowdown`.
`netBB` is BB-normalized (null without a usable big blind); the amount model is an
approximation (side pots use `potAmount`).

## leakEngine.js

`analyze(facts[]) -> report`. Pass the non-null results of `extract`. Walks are dropped.

```
report = { handsAnalyzed, coachSummary, findings[], leakIds[], healthyIds[],
           insufficientIds[], positionNets[], worstSpots[] }
finding = { id, title, value, bandLow, bandHigh, sampleCount, minSample, verdict,
            aboveBand, isLeak, severity, meaning, cost, fix, practiceHint,
            examples[], slices[] }
example = { ref, handNumber, posGroup, textureLabel, holeCards, strengthLabel }
slice   = { label, value, sampleCount, flagged }
positionNet = { pos, netBBTotal, hands, netBBPerHand }      // order EP,MP,CO,BTN,SB,BB
worstSpot   = { label, netBBTotal, hands, presetStackBB }   // max 4, only losing, >=6 hands
```

Helpers: `leaksOf(report)` (leaks by severity desc), `healthyOf`, `insufficientOf`,
`exampleHandNumber(ex)`. Constants `SLICE_MIN_SAMPLE=10, SPOT_MIN_HANDS=6, MAX_EXAMPLES=6`.

**Detector ids (stable):** `river_overfold, turn_overfold, flop_overfold, fold_to_3bet,
bb_vs_steal, limp_habit, wtsd, wsd`. A flagged slice becomes an extra finding with id
`'{id}@{slice label}'` (e.g. `flop_overfold@wet boards`, `fold_to_3bet@BTN`).

**Verdicts:** `insufficientData` (n below `minSample`: show "not enough data", never a
verdict), `healthy` (inside the band, or outside on a side that has no coaching text),
`emerging` (outside the band, n below confirmed sample), `confirmed` (outside the band
with the full sample). `isLeak` = emerging or confirmed. `aboveBand` says which side
(selects meaning/cost/fix). `value` is a 0..1 rate; the band is `[bandLow, bandHigh]`.

**Severity:** 0 when not a leak; otherwise distance from the nearest band edge / 0.25,
clamped to 0..1. Use it only for ordering and a bar.

**Do not show:** `practiceHint` (it points to Training Drills; the web has no drills).
Money view (`positionNets`, `worstSpots`) is high variance: label it directional,
never a verdict.

### Building the Leak Detector screen

1. `facts = hands.map((h) => extract(h, {ref: `${h.sessionId}:${h.handNumber}`})).filter(Boolean)`
   (exclude tutorial and quick sessions upstream, as the app does).
2. `report = analyze(facts)`. If `handsAnalyzed === 0` show an empty state.
3. Header: `report.coachSummary`.
4. "Leaks": `leaksOf(report)`. For each show `title`, `value` against the band, verdict
   chip (emerging/confirmed), `meaning`, `cost`, `fix`, `examples` (hole cards, position,
   texture, `strengthLabel`; link by `ref` to the hand) and `slices` (bar per slice,
   highlight `flagged`).
5. "Healthy": `healthyOf(report)`. "Needs more hands": `insufficientOf(report)` with
   `sampleCount / minSample`.
6. Money view: `positionNets` as a BB table, `worstSpots` as a list. Directional only.

## rangeGrid.js

- `canonicalHandClass({card1, card2}|null) -> '77'|'AKs'|'AKo'|null` (accepts `10` and lowercase).
- `positionGroup(position) -> 'EP'|'MP'|'CO'|'BTN'|'SB'|'BB'`.
- `stackRangeForBB(bb)` -> stack bucket: `short` (<=15), `belowAvg` (<=30), `average` (<=60),
  `deep` (<=80), `veryDeep` (<=100), `ultraDeep` (<=150), `massive`. Labels:
  1-15, 16-30, 31-60, 61-80, 81-100, 100-150, 151+ BB.
- `derivePreflopLine(actions, heroSeat) -> {primaryAction, line, scenario}`.
  `primaryAction` is hero's first voluntary preflop action:
  `'allin'|'raise'|'call'|'fold'|'check'` (an all-in call stays `'call'`).
  `scenario` is `'rfi'` (unopened) or `'vs_raise'`. A walk is `check` / `rfi`.
- `heroStackBB(actions, heroSeat, bigBlind) -> number|null`.
- `entryFromHand(hand, sessionDoc, {userId}) -> entry|null` (stored hand to entry; null
  for flagged stubs, missing hole cards, seat or position). `buildEntry({...})` is the
  lower-level form (`timestamp` in epoch ms).
- `aggregateByHandClass(entries, gameType, {posGroup, stackBucket, scenario}) ->
  { [handClass]: {allIn, raise, call, fold, check, total} }`. Filters are optional
  (omit or null = all). `gameType` is required: `'cash'` or `'tournament'`.

```
entry = { handKey, cloudHandId, sessionId, userId, timestamp, gameType, handClass,
          position, posGroup, stackBB, stackBucket, primaryAction, scenario,
          preflopLine, potBB, won }
```

Dedupe entries by `handKey` (`'{sessionId}:{handNumber}'`) before aggregating if hands may
come from several sources.

### Building the 13x13 grid

- Ranks `'AKQJT98765432'`. Cell (row, col): row == col is the pair `RR`; row < col is
  suited `R_row R_col s`; row > col is offsuit `R_col R_row o`.
- Filters (app UI): game type Cash / Tournament; position group `All, EP, MP, CO, BTN,
  SB, BB`; stack bucket (any of the seven names above, or all); scenario `All, RFI
  ('rfi'), Facing raise ('vs_raise')`. Choosing RFI also sets the visible actions to
  raise + fold.
- Action visibility: a set of `'allin'|'raise'|'call'|'check'|'fold'`. Default is
  `{raise, call, fold}`, so **all-in and check are hidden by default**; the app offers
  chips AI / R / C / F to toggle (all-in is the one the user turns on). Hidden actions
  are removed from the cell split and from the visible total; a cell with visible total 0
  is empty.
- Cell fill: split proportionally by visible counts, in this fixed order:
  all-in, raise, call, check, fold. Show the sample count (`total`) on tap and the
  hands list from entries filtered the same way.
- Colours (`AppColors`, `design_system/constants/colors.dart`):

| Action | Token | Hex |
|---|---|---|
| all-in | `rangeAllIn` | `#5E2B8F` (dark purple) |
| raise | `rangeRaise` | `#F5923E` (orange) |
| call | `rangeCall` | `#5BC873` (light green) |
| check | `accentPrimary` | `#A3FF78` (brand green) |
| fold | `rangeFold` | `#4A90E2` (blue) |

(The Dart header comment calls `accentPrimary` teal; the current value is `#A3FF78`.)

## handUtils.js

`dartSort(array, compare)` (in place), `cmpNum`, `lowerStr`, `upperStr`, `intOrNull`,
`numOrNull`. Internal helpers; the UI does not need them.

## Range Shape (Leak Detector "Ranges" tab)

Mirrors `range_shape_service.dart` and the RFI part of `drill_gto_charts.dart`. Compares the
player's first-in (RFI) ranges, per position, to the app's ~100BB open charts, per
hand class. Always present it as directional ("vs the app's baseline charts"), never as a verdict.

### baselineCharts.js

Loads `__fixtures__/baseline_charts.json` (generated from Dart, so charts stay in sync).

- `RFI` -> `{ EP, MP, CO, BTN, SB: Set<handClass> }`
- `ALL_HAND_CLASSES` -> sorted 169 classes
- `combosOf(hc)` -> 6 pair / 4 suited / 12 offsuit
- `coverageOf(set)` -> percent of 1326 combos (0..100)
- `openRange(posGroup)` -> Set. Exact, case-sensitive key match; anything else (`'BB'`,
  `'UTG'`, `''`, lower case) returns the MP chart. Upper-case via `positionGroup()` first.

### rangeShape.js

- `POSITIONS = ['EP','MP','CO','BTN','SB']` (BB has no open chart, so no card)
- Constants: `MIN_POSITION_SPOTS=20`, `MIN_CELL_SPOTS=2`, `CELL_DEVIATION_FREQ=0.67`, `MAX_CELLS=8`
- `generate(entries) -> { positions: PositionShape[], sufficient: string[], insufficient: string[] }`
  where `entries` are `rangeGrid` entries (`entryFromHand`). It merges cash and tournament
  RFI spots per position (`scenario === 'rfi'`).
- `rfiAggregates(entries, posGroup) -> Map<handClass, cell>` (the merge step alone).
- `analyzePosition({ posGroup, aggregates }) -> PositionShape` (`aggregates`: Map or plain
  object of cells `{allIn, raise, call, fold, check, total}` keyed by hand class).
- `classifyCell({ inChart, agg }) -> 'alignedOpen'|'missed'|'loose'|'alignedFold'|'noData'`.

```
PositionShape = {
  posGroup, sampledSpots, playerOpenFreq (0..1, raise+all-in / spots),
  chartOpenPct (0..1, combo-weighted chart size), sufficient (spots >= 20),
  hasDeviations, missedOpens[], looseOpens[],           // max 8 each, worst first
  aggregates: { [handClass]: cell },                    // the merged RFI cells
  cellKinds:  { [handClass]: kind }                     // all 169 cells
}
deviation = { handClass, spots, offActions }
```

Rules: a **missed open** is a chart-open hand folded in >= 67% of >= 2 spots
(`offActions` = folds). A **loose open** is a non-chart hand opened (raise or all-in) in
>= 67% of >= 2 spots (`offActions` = opens). Both lists sort by `offActions` desc. Calls do not count as opens.
`cellKinds`: chart hand + fold >= 67% = `missed`; chart hand + open >= 50% = `alignedOpen`;
chart hand mixed = `noData`; non-chart + open >= 67% = `loose`; other non-chart = `alignedFold`;
fewer than 2 spots = `noData`.

Ordering caveat: ties keep the aggregates' insertion order (Dart map order). Pass a `Map`
(as `generate` does) rather than a plain object when order matters: JS objects list
integer-like keys (`'22'`..`'99'`) first. The goldens are written with sorted keys, so
`rangeShape.parity.test.js` restores the generator's insertion order for the three synthetic
cases where it decides ties.

### Rendering the Ranges tab

1. `const shape = generate(entries)`; one card per `shape.positions[i]`, EP to SB.
2. Insufficient (`!sufficient`): show "N / 20 spots" and no mini grid or lists. Otherwise:
3. Header: open frequency vs chart, e.g. `Math.round(playerOpenFreq*100)%` vs
   `Math.round(chartOpenPct*100)%` (both are share of spots / share of all combos; call it a rough comparison).
4. Mini 13x13 (same layout as the main grid, ranks `AKQJT98765432`): colour each cell from
   `cellKinds[handClass]`: `alignedOpen` green, `alignedFold` dim/neutral, `missed` and
   `loose` as warning colours (suggest missed = blue/fold colour, loose = orange/raise colour
   from the range-grid table above), `noData` empty. Tap shows `aggregates[handClass]` counts.
5. Lists: "Chart opens you fold" from `missedOpens` and "You open, chart folds" from
   `looseOpens`, each row `handClass`, `offActions` of `spots`. If `!hasDeviations`, show an "aligned" message.
6. Caption: baseline is the ~100BB chart set; BB is excluded; single hands never become findings.
