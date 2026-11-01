---
slug: effective-stack-size-poker
title: "Effective Stacks: Why Stack Size Changes Every Decision"
description: "Effective stack in poker is the smaller of the two stacks in a hand. Learn how stack depth and SPR change preflop ranges and postflop plans, with real numbers."
date: 2026-11-03
updated: 2026-11-03
author: Final Table
keywords: ["effective stack poker", "effective stack size", "stack to pot ratio", "SPR poker", "poker stack depth", "big blinds stack"]
image: /og-image-v2.png
---

**The effective stack is the amount that can actually be won or lost between two players in a hand: the smaller of their two stacks.** If you have $500 and your opponent has $120, the effective stack is $120. The extra $380 you hold is not in play against them, so it cannot change the decision.

It is one of the most useful ideas in poker and one of the easiest to ignore. The same hand, in the same position, facing the same bet, can be a clear fold at one stack depth and a clear shove at another. Here is how to think about it, with numbers, and how to keep track of it at a live table.

## What is an effective stack in poker?

Take two players in a hand. Player A has 150 big blinds. Player B has 40 big blinds. The most that can change hands between them is 40 big blinds. That is the **effective stack**, and it is the number that governs strategy in that matchup.

Three practical consequences follow:

- **Only the shorter stack of the pair counts.** A big stack against a short stack plays like a short-stack hand.
- **It differs per opponent.** With three players in the pot you may have different effective stacks against each of them. Against the player on your left with 200 big blinds you are deep. Against the player on your right with 25 big blinds you are short.
- **It is measured in big blinds, not dollars.** $200 is a deep stack at $0.50/$1 (200 big blinds) and a short stack at $25/$50 (4 big blinds). Always convert.

## How does stack depth change preflop decisions?

Rules of thumb vary by game, but the shape is consistent.

- **Under about 15 big blinds,** the game becomes mostly about shoving and calling shoves. There is not enough room behind for a raise and fold. Strong players use push-fold charts at these depths.
- **Around 20 to 40 big blinds,** you can still open and fold to a shove, but a 3-bet often commits you. Hands that play well when all the chips go in, like pocket pairs and big aces, go up in value. Speculative hands go down.
- **At 100 big blinds and deeper,** you have room to maneuver after the flop. Suited connectors and small pairs gain value, because you can win a lot when you hit. This is where **implied odds** matter: calling a raise with a small pair hoping to flop a set is only profitable if the opponent will pay you off with a big stack. A common rule of thumb is that you want the effective stack to be around 15 to 20 times the amount you have to call to set-mine profitably. Calling $10 with $200 behind clears that. Calling $10 with $60 behind does not.

The takeaway is that **ranges are not fixed**. Charts that tell you what to open or 3-bet assume a depth, usually 100 big blinds. At 30 big blinds you should be tighter with trouble hands and happier to get it in with hands that win by showdown.

## What is SPR, and why do pros care?

**Stack-to-pot ratio (SPR)** is the effective stack divided by the pot on the flop. It tells you how committed you are before the first bet.

Here is a worked example. Blinds are $1/$2. You open to $6 on the button and the big blind calls. The pot is $13 (your $6, their $6 and the $1 small blind).

- If the effective stack is $200, SPR is about 15 (200 divided by 13). Top pair is not a hand you want to put $200 in with. You want sets, straights and two pair, and you play carefully with one pair.
- If the effective stack is $52, SPR is 4. Top pair with a good kicker is now a hand you are generally happy to stack off with, because there is only a bet or two left.
- If the effective stack is $26, SPR is 2. Almost any pair is committed, and the question on the flop is not "should I call" but "should I bet or shove."

A rough guide: at SPR below 3, one pair plays like a monster. At SPR between 4 and 8, top pair is strong but not unbreakable. At SPR above 10, you need much stronger hands to commit. These are rules of thumb, not laws, because opponent tendencies change them, but they stop you from making the classic error of playing every top pair the same way.

## Why is stack size harder to know at a live table?

Online, stacks are on screen. Live, they are piles of chips that people stack, hide and move. There are three common problems:

1. **You guess instead of count.** Most of the time that is fine. You do not need an exact figure, only a range: roughly 20, roughly 60, roughly 100 big blinds or more.
2. **Stacks change fast.** Rebuys, top-ups and a big pot can all change a stack in one hand.
3. **You forget.** Ten hands later you remember that the guy in seat 4 "had a lot," but not how much.

Even a rough range is useful, because strategy changes at the boundaries. The difference between a 25 big blind opponent and a 100 big blind one decides whether you can float, whether a shove is a bluff or the nuts, and how much you risk when you call.

## How does Final Table track stack size?

Final Table stores stack size throughout the hand, not just at the start. Every logged action records the player's stack at that moment, so a hand review shows how deep everyone was when each decision was made. The pot and the bet amounts are tracked alongside it.

At the table, your own stack is shown exactly. For opponents, the app shows a **stack ring** that displays a range in big blinds instead of a false-precision dollar figure. The ranges run from 1 to 15 big blinds at the short end, through 16 to 30, 31 to 60, 61 to 80, 81 to 100 and 100 to 150, up to 150 and over. Preflop, you can **long-press the ring and drag to the range you think the player has**, which sets their stack to roughly the middle of that range. That is much faster than counting chips, and it matches how you actually think about opponents: short, average, deep.

The ring also reflects **how sure the app is**. A stack you know exactly, such as one confirmed by an all-in, is shown at full strength, an estimate is dimmer, and one that has not been observed for 10 or more hands fades to show it may be stale. It is a visual reminder to look at the table again, not a promise of accuracy.

Because every action carries the stack with it, you can later ask real questions of your own play: how did I do when I was effectively short, and what did I do with 100 big blinds or more? This pairs well with careful [seat and blind setup](/blog/poker-table-setup-seats-button) at the start of a session, since big blinds are the unit all of these ranges are measured in, and with a fast [gesture-based hand log](/blog/how-to-log-live-poker-hands-fast) so you can keep stacks current without slowing the game.

## A simple habit to start with

You do not need software to improve this part of your game tonight. Before each hand you play, ask two questions: **how deep am I against the players still to act, and how deep are they against me?** Say the answer in big blinds, not dollars. If you do that for a week, you will notice how often your instincts were based on one stack, yours, when the decision was really about the smaller one.

## The takeaway

The effective stack is the smaller of the two stacks in a matchup, measured in big blinds, and it shapes preflop ranges, set-mining odds and how committed a pair really is. Track it in ranges, update it when it changes, and never treat a hand in isolation from the stacks behind it.

[Final Table](https://www.finaltable.io) records stack size with every action, so you can look back at not just what you did, but how deep you were when you did it.
