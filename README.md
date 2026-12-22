# Ash & Bogiron

A grim, Slavic-folklore-flavoured turn-based contract roguelike built in plain HTML, CSS, and JavaScript. Double-click `index.html` to play—no build step, dependencies, or network requests required.

## How to Play

Accept a village contract from the notice board (or enter a custom seed to replay an exact dungeon layout), descend through **5 floors** of a cursed ruin, and slay the ancient forest spirit waiting on Floor 5. Death is permanent.

### Core Rules
- **Two Blades**:
  - **Steel (`1`)** cuts beasts (Mire Wolves).
  - **Silver (`2`)** cuts cursed foes (Drowned Ones, Tallow Wraiths, and the Floor 5 Boss).
  - Using the wrong blade deals heavily reduced damage. Swapping blades costs 1 turn.
- **Hearthspark Fire (`F`)**: Unleashes a short cone of fire in your last-faced direction (shown by the golden arrow on your tile). Uses stamina, which regenerates each turn (faster when waiting).
- **Bitterroot Potions (`Q`) & Toxicity**: Restores health at the cost of toxicity. Toxicity fades every turn, but exceeding the yellow threshold mark burns you for damage each turn—and can kill you.
- **Blade Oils (`O`)**: Coats your currently drawn blade for bonus melee damage over a limited number of hits.
- **Monsters**:
  - **Drowned One (`D`, cursed)**: Slow (acts every 2nd turn), heavy-hitting, hunts in groups.
  - **Mire Wolf (`W`, beast)**: Fast, flanks around you, and flees (`FLEE!`) when badly hurt.
  - **Tallow Wraith (`R`, cursed)**: Drifts straight through stone walls and turns briefly intangible (`MIST`) after taking a hit.
  - **Floor 5 Boss (`B`, cursed)**: Forest spirit that summons Mire Wolves and telegraphs ranged root snares with a **one-turn visible warning (`! ROOT !`)**—step off the marked tile before it snaps shut.
- **Levels, Perks & Loot**: Pick up potions (`!`), oils (`%`), and 6 unique pieces of relic gear (`♦`) by walking over them. Gaining enough XP levels you up and lets you choose 1 of 3 perks (8 perks total).

## Controls

| Key | Action |
| --- | --- |
| `Arrow Keys` / `W A S D` | Move or bump-attack adjacent foe |
| `.` or `Space` | Wait 1 turn (restores extra stamina) |
| `1` / `2` | Draw Steel / Silver blade (costs 1 turn) |
| `Q` | Drink Bitterroot Potion |
| `O` | Apply Blade Oil to current blade |
| `F` | Cast Hearthspark fire cone in facing direction |
| `E` or `Enter` | Descend stairs (`▼`) when standing on them |
| `1` / `2` / `3` (on level-up) | Choose one of three perks |
| `R` | Start a new run after death or victory |
| `?` | Toggle help overlay |

## Running Tests

- **In a browser**: Double-click `tests.html` (works directly via `file://`).
- **In the terminal**: Run `bun tests.js` (or `node tests.js`) inside `monster-hunter-roguelike/`.

## File Overview

- `index.html` — Playable game entry point (classic `<script>` tags, `file://` compatible).
- `style.css` — Candlelight/parchment styling laid out for 1280×720+ without page scrolling.
- `src/rng.js` — Single seeded PRNG (FNV-1a hash + Mulberry32) used for all rule randomness.
- `src/content.js` — Original folklore contracts, monster definitions, 8 perks, and 6 pieces of gear.
- `src/fov.js` — Deterministic recursive shadowcasting field of view and torch distance map.
- `src/mapgen.js` — Seeded 5-floor room-and-corridor generator with BFS reachability guarantees.
- `src/engine.js` — Pure DOM-free game rules, turn resolution, combat, AI, toxicity, and level-up logic.
- `src/storage.js` — Best-run persistence in `localStorage` with graceful in-memory fallback.
- `src/renderer.js` — Canvas tile/silhouette renderer with torchlight falloff, hit flashes, and floating numbers.
- `src/app.js` — Browser UI, keyboard/button input wiring, and non-blocking animation loop.
- `src/tests-core.js` — Shared headless rule test suite.
- `tests.js` — CLI runner for `bun tests.js` / `node tests.js`.
- `tests.html` — Browser test runner for `file://`.
