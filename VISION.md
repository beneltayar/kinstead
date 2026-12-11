# Vision

A cozy, persistent **town-building web game** for couples and small groups of friends. Play actively in short bursts during the day, or let the town work for you — and always want to come back to see what's changed.

## Pillars

1. **Always progressing** — something is growing, building, or producing even when you're away.
2. **Play is always worth it** — active mini-game play beats automation, and gets better as you upgrade it.
3. **Specialize, but never locked out** — everyone can do everything; specialists do it better.
4. **Better together** — players depend on each other's skills, teach each other, and fight raids together.

## Core Loop

Play skill mini-games → earn resources + skill EXP → contribute to town projects → town grows → unlocks new tiers, buildings, automation, and raids.

## Skills

Mining, Foraging, Farming, Hunting, Blacksmithing, Leathercraft, Construction, and more.

- Each skill has its own **level** and its own **mini-game**.
- Higher levels unlock **harder difficulties** with better rewards — the main driver for specialization.
- Gathering skills feed crafting skills (ore → blacksmith, hides → leathercraft), creating natural interdependence.

## Idle Layer

- **Automation:** build/upgrade structures (mines, farms, workshops) that produce resources passively over time.
- **Timers:** crops grow, buildings finish, expeditions return — over minutes to hours.
- **Mini-game upgrades:** tools and perks that make active play stronger (yield, speed, crit chances, new mechanics).
- Rule: automation is a baseline; **playing actively always yields more** than idling.

## Mentoring

- A higher-level player can mentor a lower-level player in a skill.
- EXP bonus scales with the **level gap** (e.g. +100% → +300%).
- **No usage limits** — players at the same level cannot mentor each other, so there's nothing to exploit.
- Rewards veterans for lifting newcomers up instead of racing ahead alone.

## Raids

- Shared, multi-skill challenges for the whole town.
- **Async by default:** a raid stays open (e.g. 24h); everyone's contributions add up.
- **Live bonus:** players who join at the same time get extra rewards.
- Victories grant rare materials and trophies displayed in town.

## Social

- Towns of 2 (a couple) up to a small group.
- Activity feed & notifications ("Dana finished the bridge 🌉").
- Shared town projects requiring multiple skills.

## Platform

- Web app (PWA), mobile-friendly, push notifications.
- Server-side state; idle progress computed from timestamps.

## MVP Scope

- 3 skills (Mining, Farming, Blacksmithing) with one mini-game each.
- Shared town with 3–4 upgradable buildings + basic automation.
- Timers and activity feed.
- Mentoring and raids come next.
