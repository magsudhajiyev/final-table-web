---
slug: poker-table-setup-seats-button
title: "Track Who Sits Where: Setting Up a Live Poker Table"
description: "How to track players at a poker table: why seats, button and blinds matter, plus how to set up a live table, handle ante, and add or remove players mid-session."
date: 2026-11-02
updated: 2026-11-02
author: Final Table
keywords: ["track players at poker table", "poker table positions", "BB ante", "poker button rotation", "live poker seat tracking", "poker positions explained"]
image: /og-image-v2.png
---

**To track players at a poker table, record four things before the first hand: who sits in which seat, where the button is, the blinds (and any ante), and each player's starting stack.** Everything else you want to know later, such as position, pot odds and who raises too often, comes from those four.

It sounds like admin. It is actually the foundation of every stat and every review. A hand logged without the seat map is a story with no characters. This post covers why each piece matters, the poker math behind it, and how to set it up quickly in Final Table.

## Why does seat position matter so much?

Because **position is the order you act in, and acting later is worth real money.** On every postflop street the player closest to the left of the button acts first, and the button acts last. Acting last means you see what everyone else does before you decide.

At a full ring game of nine, the seats relative to the button are roughly:

- **Early position:** under the gun (UTG) and the next one or two seats. You act first preflop with eight players behind you, so you play your tightest range here.
- **Middle position:** the lojack and hijack. A little wider.
- **Late position:** the cutoff and the button. The widest ranges, because few players can act after you.
- **The blinds:** small and big blind. You act last preflop but first on every street after, which is a difficult spot.

A concrete example: a typical tight-aggressive range might open around 12 to 15 percent of hands from UTG at a full table and 30 percent or more from the button. Those are common ballpark figures, not a rule. The point is that the same hand, say king-ten offsuit, is a fold in one seat and a raise in another.

That is why a single blended stat, such as "I play 22 percent of hands," hides so much. It is tight on the button and loose under the gun. To get a number that means something, you have to know which seat each hand came from.

## Why does the button matter more than the seat number?

Seat numbers never change, but positions do. The **dealer button moves one seat clockwise after every hand**, so a player who is under the gun now will be in the cutoff in a few hands. Positions are always relative to the button, not to the chair.

This is also why a few players leaving or joining changes everything. With nine players, UTG is the first of several early seats. After three players bust or leave, the same seat might be the hijack. Position is a function of how many players are dealt in, not of how many chairs are in the room.

If you want your records to be right, the button has to be right. A button that is one seat off makes every position label wrong for that hand, and every stat that depends on it wrong with it.

## How do blinds and antes change the math?

They set the size of the pot you are fighting for, and that changes how loose you can play.

Take a $1/$2 cash game. With only the blinds, the pot before anyone acts is $3. If you open to $6, you are risking $6 to win $3, so the blinds have to fold about two thirds of the time (6 divided by 9) for the raise to break even as a pure steal.

Now add a **big blind ante** of $2, which is common in many modern games. The pot before anyone acts is $5. Opening to $6 now risks $6 to win $5, so you need folds only about 55 percent of the time (6 divided by 11). A small change to the pot makes stealing noticeably cheaper, and the right opening range widens a little.

That is why blinds and ante are part of the setup rather than a note. The same preflop decision is correct or incorrect depending on them. Blinds also matter for stack depth: a $400 stack is 200 big blinds at $1/$2, and 40 big blinds at $5/$10.

If you play small stakes, you may also see fractional blinds like $0.25/$0.50. A tracker that only handles whole numbers will round these away.

## How do you set up a table in Final Table?

The setup screen shows a nine-seat table. You pick cash or tournament, enter the blinds, and turn the **BB ante** on or off. Cash games accept decimal blinds, so $0.25/$0.50 works, and whole numbers only for tournaments, where chips don't have cents. The comma or the dot both work as a decimal separator. The app remembers your last blinds and buy-in, so the next session starts with the numbers you used last time.

Then you build the table:

- **Tap a seat** to add a player. You can give them a name and a stack. Your own seat is marked with "This is my seat" and is required before you can start.
- **Drag the dealer button** to the right seat.
- **Leave empty seats empty.** You need at least two seated players to start, and the app handles anything from 2 to 9. Blinds and action order skip empty seats.
- **Enter stacks.** In cash games the starting stack is your buy-in. In tournaments you enter the starting stack separately.

When you add a player you can **search your saved opponents by name**, or tick "Save as opponent" to create a profile. Saved opponents are the players whose stats build up over time, so a regular you meet every Thursday gets their own numbers instead of showing up as a nameless seat. If you type a name that is already seated elsewhere, the app moves that player instead of duplicating them.

## What happens when the button moves and players come and go?

After each hand, the button rotates automatically to the **next occupied seat that still has chips**, and the small blind, big blind and positions are recalculated from the active players, not from the chair numbers. That is the same logic as a real table with empty seats.

Live games are fluid, so the table can change mid-session. You tap a seat at any time to add a player, change a name or stack, or remove someone who left. There is one rule about timing:

- **Before anyone has acted in the current hand**, a new player joins that hand, and blinds and action order are recalculated.
- **After the action has started**, the change waits for the next hand. The seat appears dimmed as pending, so the hand in progress is not corrupted.

The button itself is locked once a hand is under way. You can drag it freely in setup, but not once someone has already acted.

One honest caveat: card rooms differ on how they move the button when a player busts, with some using a "dead button" rule. Final Table rotates to the next player with chips. If your room does something different, glance at the physical button at the start of each hand and compare it with the app's button before you log the first action.

## What should you do when the table breaks or you move seats?

Tables break, and you will be moved. Treat it as a new table: update the seats, put your own seat where you actually are, and set the button to match the new dealer's. If you move seats mid-session, the app lets you re-seat yourself and carries your stack with you. Doing this takes a few seconds, and it saves you from a whole session of mislabeled positions.

## The takeaway

Setup is the unglamorous 30 seconds that makes the rest of your tracking trustworthy. Get the seats, button, blinds, ante and stacks right, and position, pot odds and opponent reads all follow. Get them wrong and every number downstream is quietly off.

If you want to see how the hand itself is recorded once the table is set, read [how to log a live poker hand in under 30 seconds](/blog/how-to-log-live-poker-hands-fast). And if you are new to the stats these records feed, start with [what VPIP means and how to calculate it](/blog/what-is-vpip-poker). [Final Table](https://www.finaltable.io) handles the seats, button and blinds for you, so you can spend your attention on the cards.
