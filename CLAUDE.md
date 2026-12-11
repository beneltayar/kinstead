# Kinstead — development guidelines

Cozy async town game for a group of friends. Vite + React + TS client on GitHub Pages, Supabase
(schema `kinstead`) as the only backend. The client is authoritative: no anti-cheat, friends only.

## Goals that drive every decision
1. **Adding a feature touches one folder** (+ one registry line), not five files across layers.
2. **Deploy = `git push`.** No servers. DB migrations are rare, additive and copy-paste runnable.
3. **Rules are pure and testable.** The game, the simulator and tests run the same code.

## Architecture

```
shared/                 pure rules, no React, no Supabase, no Date.now()
  core/                 types, resources, xp/levels, stats engine, action runner, rng
  features/<name>/      one folder per feature: defs (data), state, actions, stats contributions
  registry.ts           list of features
client/src/
  core/                 app shell, auth, sync/persistence, shared UI kit (Card, Bar, CostButton…)
  features/<name>/      the feature's panel / mini-game UI
sim/                    pacing simulator (bots per feature)
supabase/migrations/    NNN_name.sql, additive only
```

### Feature modules
Each feature (mine, farm, smelter, equipment, boosts, raids…) exports one object:
`{ id, defs, initialPlayerState?, initialTownState?, actions, stats?, Panel, simBot? }`.
A feature never imports another feature's internals. It talks to the rest only through
**resources**, **stats**, and **events** (`'harvested'`, `'oreDeposited'`… for feed and quests).

### State shape (keep it to three buckets)
| Bucket | Who writes | Storage | Conflict rule |
|---|---|---|---|
| **Player state** (xp, tools, equipment, inventory, boosts, per-feature blobs) | only that player | `players.state jsonb`, one row per player | last write wins (only you write it) |
| **Town wallet** (shared resources) | everyone | `towns.res` via `add_res(delta)` RPC | atomic add, never set |
| **Shared entities** (buildings, farm tiles, raid bosses) | everyone | one row per entity, `state jsonb` + `rev` | compare-and-set on `rev`, retry on conflict |

New features should fit one of these buckets **without a new table or migration** (add a key to
a jsonb blob, or a new entity `kind` in a generic entities table). A new table is the exception.

### Actions: write the rule once
An action is a pure function `(state, args, now, rng) → { patch, effects }` where effects are
generic ops: `addRes(delta)`, `setPlayer(patch)`, `casEntity(id, rev, state)`, `event(...)`.
The client applies them optimistically and **one generic sync layer** persists ops.
Never write a hand-made server mirror per action (today's `api.ts` pattern — being retired).

### Stats & modifiers (equipment, boosts, perks, mentoring…)
All gameplay numbers come from one function: `stats(player, town, now)` →
`{ swingMs, moveMs, pickPower, maxEnergy, wateringMs, yieldMult, xpMult, … }`.
Sources (tools, perks, equipment, temporary boosts with `expiresAt`, mentoring, buildings)
each contribute modifiers `{ stat, add | mult, source }`. Game code reads stats, never sources.
Adding a sword or a 1h potion = adding data, not editing the mine.

### Content is data
Items, seeds, recipes, buildings, perks, boosts, equipment = typed tables in `defs.ts`.
Costs as `Delta`, unlocks as `requires`. Prefer tuning a number in a table to adding a branch.

## Rules of thumb
- **Simplest code that works.** Convoluted code is slow and buggy. On every change, look for code to delete; prefer data over branches, one way over two.
- `shared/` takes `now` and `rng` as arguments. No `Date.now()`, `Math.random()`, DOM or network.
- Files stay under ~300 lines; split by feature, not by "type of code".
- UI uses the kit: `<Card title>`, `<ProgressBar>`, `<CostButton cost>` (disables + greys when unaffordable). No ad-hoc styling of these patterns.
- Anything time-based is computed from timestamps (`readyAt`, `since`, `expiresAt`), never ticks.
- Every player-facing change: typecheck, test in `?demo`, run `npm run sim` if it touches pacing.
- Balance constants live next to the feature, named, never inline magic numbers.
- Migrations: new numbered file, additive (`add column if not exists`, new rows). Tell the user to run it; the client must tolerate the column being missing until then.
- Commit per feature with a clear message; push deploys via `.github/workflows/pages.yml`.

## Testing
- `vitest` for `shared/` rules (actions, stats, timers) — fast, no browser.
- `npm run sim` is the pacing regression: note milestone days in the PR/commit when balance changes.
- `?demo` (dev only) for UI checks with an in-memory town.

## Where things are
- `shared/game.ts` — public barrel; import rules from here.
- `shared/core/stats.ts` — stat providers (add equipment/boosts here as a new provider).
- `shared/registry.ts` — shared entity kinds (add a kind for a new shared object).
- `client/src/api.ts` `persist()` — the only write path; actions never talk to Supabase.
- `client/src/ui/kit.tsx` — Card, ProgressBar, CostButton.
- `act(fn, toast?, feedLine?)` in `App.tsx` — how UI runs an action.
- `shared/features/items/` — item catalog (data), bag/wages (`player.state.inv`), item actions.

## Economy rules
- Two currencies: 🪙 coins are the town's (a resource; from selling at the Market), 💰 wages are
  personal (a fifth of the xp you earn, in `inv.wages`).
- Anything that benefits only you (gear, crafting-skill tools, supplies) costs wages or your own
  items — never shared resources. Town things (buildings, seeds, sprinklers) cost shared resources/coins.

## Still to do from the restructure
- Move remaining feature UIs (`minigames/*`, `FarmView`) under `client/src/features/<name>/`.
- Feature objects + `registry.ts` listing features (panels, sim bots), once there's a 3rd shared kind.
- `minigames/` crafting games: one generic reflex-game shell with per-recipe parameters.
