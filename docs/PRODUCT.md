# Kinstead — product principles & roadmap

Owner: the "board" (you) · Maintained by: product/dev (Claude). Update this when priorities change.

## Principles (use these to judge every feature)
1. **Earned, not automated.** Satisfaction comes from reaching hard goals. No "do everything"
   buttons; convenience is something you *earn* late (sprinklers), never the default.
2. **Always a next goal.** Every check-in should show 1–3 concrete goals: one quick (minutes),
   one medium (today), one big (this week, shared with the town).
3. **Together > alone.** Shared goals beat personal ones; personal progress should help the town.
   Every skill must move the Town Hall forward (it needs refined goods, not just raw stone).
   Nobody should benefit from waiting for others to grind (wages vs. coins).
4. **Risk is fun.** Push-your-luck choices (dive deeper, bank or keep going) create stories.
5. **Celebrate.** Milestones, records and rare finds get a moment (toast, feed line, map change).
6. **Play first, menus second.** In each building, the game is on top; upgrades/stats below.
7. **Short sessions.** A satisfying loop must fit in 5–10 minutes.

## Process
- Every balance change: run `npm run sim` (2 and 4 players) and note milestone days in the commit.
- Every player-facing change: test in `?demo`, typecheck + `npm test`, deploy.
- Big ideas go in the backlog below first; build the smallest version that tests the fun.

## Pacing targets (2 players, 5×10 min/day)
TH2 day 1 · TH3 day 4–5 · TH4 ~day 8–9 · TH5 ~day 18–20; 4 players always a bit faster than 2.
The sim bot plays sensibly (crafts what the town needs); a wasteful bot hides balance problems. · skill 10 in ~1 week · skill 20 in ~3–4 weeks.

## Roadmap
### Done
- Play-first building screens · goals on the map (incl. first steps for new players)
- Town projects (shared multi-day goals, permanent bonuses, main coin sink)
- Personal-best runs · perfect crops · crafting games with perfect hits + streaks
- Daily rich ore vein per town (a fresh reason to dive each day)
- Seasonal crops: one crop in season each week (×1.5 harvest)
- Posts: work at a building for passive town output; everyone sees who is where (👷 on the map)
- Endgame projects at Town Hall 5: Mine railway (faster swings), Observatory (+energy), Town academy (+xp)
- Market sells only spare stock (the next Town Hall's needs are protected)
- Phone: emulated touch play-tested for every game; real-device check pending
- Mine: visible depth layers, deep finds (nuggets/shards), gas pockets
- Gear crafting upgrades what you wear · phone layout pass
- Decoration projects at Town Hall 5 (late coin sink, shown on the map)
- Hall of fame (best runs, deepest dive) · ⭐ on crops still on track for Perfect
- Installable on phones; ripe crops on the tab title / app badge (no server needed)

### Decided against (for now)
- Bounty board: overlaps town projects; more code for little new fun.
- "Do it all" buttons (water all…): convenience must be earned (sprinklers).
- Feature-object framework: the entity registry is enough; add structure when it hurts.
- Merging the crafting games into one shell: each game will evolve on its own.

### Next
- Endgame: prestige or more tiers, once players finish the endgame projects.
- Crafting games: tune perfect-hit sizes once real players report back.
- Raids (live co-op) — needs design.

### Later
- Equipment beyond tools (rings/charms), cosmetics for houses
- Push notifications ("your barley is ripe") — needs a push server; the badge covers it for now

## Proposal: raids (async co-op, not live) — awaiting approval
- A **boss** appears in the mine every Monday as a shared entity (`kind: 'raid'`, `state: { hp, hits: {playerId: dmg} }`, CAS on `rev`). No new table.
- Anyone hits it during a normal dive at its depth: damage = `pickPower` per swing, costs energy as usual. Works async: no one needs to be online together.
- HP scales with the number of town members, so it takes the whole week if everyone plays a bit.
- On defeat: everyone who hit it gets loot scaled by their share (gems, shards, a rare item); the town gets coins. The feed credits the top hitter.
- Undefeated by Sunday: it leaves, no penalty (cozy).
- Fits the rules: one feature folder `shared/features/raids/`, one entity kind, stats-driven, no migration.
