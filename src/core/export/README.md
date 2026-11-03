# Hand export (src/core/export)

Pure JS exporters for Final Table hands. No UI. Only hands with
`completeness: "full"` (or missing/unknown, which means full) are exported.
Other hands give `''` (or `null` for `handToOhh`).

Input shapes are the Firestore hand and session maps described in the app's
CLAUDE.md (Data Structures, Action Amount Rules):

- preflop raise: amount is the TOTAL ("raise to")
- postflop raise: amount is the ADDITIONAL chips on top of the current bet
- call: chips actually put in
- BB ante: the BB posts the whole ante; exports spread it per player (`bb / players`)

Run the tests: `npx vitest run src/core/export`.

## API

### index.js (use this from the UI)

```js
import { formats, formatById } from './index.js'
// formats = [{ id, label, ext, mime, fn }]
// fn(hands, session) -> string   ('' when no hand is exportable)
```

`hands` is always an array (pass `[hand]` for one hand). Hands are sorted by
`handNumber`.

| id | ext | mime | Content |
|----|-----|------|---------|
| `pokerstars` | `txt` | `text/plain` | PokerStars hand history |
| `csv` | `csv` | `text/csv` | One row per action |
| `ohh` | `ohh` | `application/json` | Open Hand History, one JSON object per hand |
| `phh` | `phhs` | `text/plain` | PHH (PokerKit TOML), a `[N]` table per hand |
| `solver-spot` | `txt` | `text/plain` | Human readable spot summary |

`index.js` also re-exports `exportPokerStars`, `exportPokerStarsHand`,
`exportSessionToCsv`, `exportOhh`, `exportPhhs`, `exportSolverSpots`.

### Per-module functions

- `pokerstars.js`: `exportHand(hand, session)`, `exportSession(session, hands)`
  (hands joined by 3 newlines, as Dart). Also the shared reading helpers
  `readHand`, `buildStreetEvents`, `computeUncalledBet`, `fmtAmt`,
  `dartDouble`, `isAnalyzable`, used by the other formats.
- `csv.js`: `exportHandToCsv(hand)`, `exportSessionToCsv(session, hands)`.
  Amounts print like Dart doubles (`6.0`).
- `ohh.js`: `handToOhh(hand, session)` -> `{ ohh } | null`,
  `exportOhh(hands, session)`.
- `phh.js`: `handToPhh(hand, session)` (one `.phh`), `exportPhhs(hands, session)`.
- `solverSpot.js`: `handToSolverSpot(hand, session)`, `exportSolverSpots(hands, session)`,
  `potsByStreet(readHandResult)`.
- `download.js` (browser): `safeFileName`, `makeFileName({sessionName, ext, date})`
  -> `finaltable_<session>_<date>.<ext>`, `buildBlob`, `downloadText`,
  `downloadFormat(format, hands, session)` (returns the file name, or `null`
  when there is nothing to export).

## Parity with the app (verified)

`pokerstars` and `csv` equal the Dart goldens in `src/core/__fixtures__` for
all 74 corpus hands and all 7 session exports (`__tests__/parity.test.js`).

Known test-only caveat: `JSON.parse` reorders integer-like keys. Dart prints
"shows" lines in the source key order of `showdownData.playerCards`, so the
test loader (`__tests__/fixtures.js`) rebuilds that object as a `Map` in file
order. The exporter accepts a `Map` or a plain object. Firestore returns map
keys sorted, so plain objects match Dart for seats 1-9.

## Formats: how to import and what is unverified

Only the PokerStars and CSV output is verified (against Dart). Everything
below marked UNVERIFIED was written from the published spec or from memory and
has not been loaded into the real tool.

### PokerStars (`pokerstars`)

How to import:
- GTO Wizard: Analyzer -> Upload hand history -> PokerStars.
- PokerTracker 4 / Hold'em Manager 3 / Hand2Note: import the `.txt` as a
  PokerStars hand history file.
- HRC: load the file as PokerStars hand history.

Notes:
- Same text as the mobile app. Multiple hands are plain hands separated by
  blank lines. No zip needed.
- UNVERIFIED: that each tool accepts the app's synthetic header (fake hand id,
  table name, "Level I" for tournaments). Not tested with a live upload.
- BB ante is written as one "posts the ante" line per player (`bb / players`).
  Starting stacks are rebuilt from the first action, so ante hands show slightly
  inflated stacks (non-BB seats +ante share, BB +bb). Seats that never acted
  show `0` chips.

### CSV (`csv`)

How to import: open in Excel / Sheets / pandas. Columns:
`Hand#,Street,Seat,Player,Action,Amount,Pot,Board,HoleCards`.
No assumptions beyond the Dart service.

### Open Hand History (`ohh`)

How to import: any tool that reads OHH (`.ohh` files, one JSON object per hand
separated by a blank line). Spec: https://hh-specs.handhistory.org. Written
from the published pages (action, round, pot, player objects and the PokerStars
cash example).

Assumptions, all UNVERIFIED against a real importer:
- `amount` of Bet / Raise / Call / Post is the chips the player ADDED with
  that action, not the raise-to total. The spec text and the PokerStars sample
  agree, but the spec also has a "raises $100 to $150" example that reads
  ambiguously.
- `spec_version` / `internal_version` are `1.4.6` (the spec's own examples).
  The current spec page says 1.4.9.
- BB ante: every seat gets a "Post Ante" of `bb / players`, and `ante_amount`
  is that per-player value (rounded to 2 decimals, so the sum can be 0.02 off
  the full ante).
- The uncalled part of a last bet stays in the action amounts. It is NOT in
  `pots[0].amount` or `win_amount` (pot = `potAmount - uncalled`).
- Player `id` equals the seat number.
- Seats that never acted have no stack data; `starting_stack` falls back to the
  biggest known stack of the hand.
- Only the hero gets a "Dealt Cards" action. A "Showdown" round with
  "Shows Cards" is written only when the hand reached showdown and
  `showdownData` has cards. There is no "Mucks Cards".
- Tournaments: `tournament: true` plus a minimal `tournament_info`
  (`type: "MTT"`, buy-in from `session.buyInAmount`, fee 0, bounty 0,
  `initial_stack` = biggest stack seen, speed Normal / round_time 0,
  generated `tournament_number`). Real level and tournament id are not stored.
- Currency is `session.currency` or `"USD"` (the PokerStars export also
  assumes USD). `rake` is 0.
- `start_date_utc` is UTC (`YYYY-MM-DDTHH:MM:SSZ`). A start time without a
  zone is read as local time first.

### PHH (`phh`, PokerKit)

How to import: load the `.phh` / `.phhs` with PokerKit
(`pokerkit.notation.HandHistory.loads(text)`), or any PHH reader. Written from
the description of the PHH format, not a fetched spec.

Assumptions, all UNVERIFIED (no PokerKit or TOML loader was run; tests use an
own replay of the action tokens):
- `variant = "NT"` (no-limit hold'em), `ante_trimming_status = true`,
  `min_bet = bb`.
- Players are listed from the small blind clockwise: p1 = SB, p2 = BB, p3 =
  first to act preflop, last = button. Heads-up p1 is SB / button.
- `cbr N` is the player's TOTAL on the current street (blind included
  preflop). `cc` is check or call. `f` is fold.
- Unknown hole cards are `????`; only the hero's cards are written
  (`d dh pN AsKs`). Board is `d db Jc3d5c`, then `d db 4s`, `d db 2h`.
  Showdown cards are `pN sm AsKs`.
- BB ante is spread per player (`bb / players`), as in the PokerStars export.
- Seats that never acted use the biggest known stack as `starting_stacks`.
- Extra keys `hand`, `table`, `seat_count`, `seats`, `currency`, `year`,
  `month`, `day`, `time` follow PHH metadata names; unknown keys should be
  ignored by loaders.
- `.phhs` for several hands: one `[N]` table per hand, numbered 1..n in hand
  order (not by hand number). A single-hand `.phhs` is still a valid document.
- Strings use TOML basic (double quoted) strings.

### Solver spot (`solver-spot`)

How to use: paste into the setup of GTO Wizard Study, GTO+ or PioSolver, and
set the tree by hand from the text. It is a summary for a person, not a
solver file format.

Content: format, positions, effective stack (BB), players left at the flop,
preflop line, flop pot (BB), board, hero position and hand, then each postflop
street's actions in BB and % of pot.

Rules (our own design, UNVERIFIED as a convention others expect):
- Preflop labels: open, 3bet, 4bet ...; a limp before the first raise makes
  it "iso-raise"; SB limp is "complete".
- % pot: for a bet, chips / pot. For a raise, (chips - call) / (pot + call).
- Uncalled chips are returned before the next street's pot is counted.
- Effective stack: second largest starting stack among players still in at the
  end (all players with known stacks if fewer than two remain). Stacks come
  from the same reconstruction as the PokerStars export, so BB-ante hands carry
  the same small inflation.
- Positions come from the logged `playerPosition`; names are not included
  (hero is marked "Hero").
