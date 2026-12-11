# Hearthvale

Cozy async town-building game for couples & small groups. See [VISION.md](VISION.md).

## Run

```
npm install
npm run dev
```

Open http://localhost:5173. Create a town, share the code, others join with it.

## Layout

- `shared/game.ts` — all game rules & balance (levels, tiers, costs, idle production, mentoring).
- `server/` — Express API (port `API_PORT`, default 3001), JSON-file storage in `data/`.
- `client/` — Vite + React UI; mini-games in `client/src/minigames/`.

Idle production is computed from timestamps — nothing runs in the background.
