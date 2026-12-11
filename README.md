# Kinstead

Cozy async town-building game for couples & small groups. See [VISION.md](VISION.md).

Play: https://beneltayar.github.io/kinstead/

## Run locally

```
npm install
npm run dev
```

Needs `client/.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `client/.env.example`).

## Layout

- `shared/game.ts` — all game rules & balance (levels, tiers, costs, idle production, mentoring).
- `client/` — Vite + React UI; mini-games in `client/src/minigames/`, Supabase calls in `client/src/api.ts`.
- `supabase/migrations/` — the `kinstead` schema. No app server: the client talks to Supabase directly.

## Backend (Supabase)

Shares the Supabase project with group_game, in its own `kinstead` schema. Rules run in the client
(friendly game, no anti-cheat); shared resources change through an atomic `add_resources` RPC.

New migration → add a file under `supabase/migrations/` and run it in the Supabase SQL editor.

Pushing to `main` deploys to GitHub Pages (repo variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

## Pacing simulator

```
npm run sim
npm run sim -- --days 30 --players 4 --sessions 3 --minutes 15 --hit 0.6 --seed 2
```

Simulated players check in on a schedule, do farm chores, buy upgrades greedily and play mini-games
using the real rules in `shared/`. The mine is played by a headless bot on the shared engine
(`shared/mine.ts`); reflex games use an assumed hit rate. Prints a milestone timeline.
