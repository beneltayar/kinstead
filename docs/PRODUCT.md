# Kinstead — product principles & roadmap

Owner: the "board" (you) · Maintained by: product/dev (Claude). Update this when priorities change.

## Principles (use these to judge every feature)
1. **Earned, not automated.** Satisfaction comes from reaching hard goals. No "do everything"
   buttons; convenience is something you *earn* late (sprinklers), never the default.
2. **Always a next goal.** Every check-in should show 1–3 concrete goals: one quick (minutes),
   one medium (today), one big (this week, shared with the town).
3. **Together > alone.** Shared goals beat personal ones; personal progress should help the town.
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
TH2 day 1 · TH3 day 3–4 · TH4 ~day 9 · TH5 ~day 20 · skill 10 in ~1 week · skill 20 in ~3–4 weeks.

## Roadmap
### Now
- [ ] Play-first building screens
- [ ] Goals: "next goal" tracker on the map
- [ ] Town projects: big shared multi-day goals that change the map (coin + resource sink)
- [ ] Bounty board: daily orders for coins + wages
- [ ] Records & rare finds: deepest dive, best harvest, geodes deep in the mine

### Next
- Crafting mini-games: combo/perfect streaks, clearer feedback
- Mine: deeper layers with distinct look and rewards; cave-ins as a risk
- Farm: crop quality (perfect watering → bonus), seasonal crops
- Raids (live co-op) — needs design

### Later
- Equipment stats beyond tools (rings/charms), cosmetics for houses
- Notifications ("your barley is ripe")
