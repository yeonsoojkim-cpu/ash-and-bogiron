# Next Version: Combine & Approved Story Text

Worktree: `C:/Users/User/orca/projects/Home/ash-next-version` (branch `next-version`, branched from `android-touch` `44869ec`).

## Commits
1. `44869ec` (base): `android-touch` — phone layout, touch rules, offline cache.
2. `9a98574`: Merged `deep-dive-wave-1` (`4ba5379`, `9cb0d8f`) — Bailiff's Strongroom and headless sim tool.
   - Resolved conflicts in `src/app.js`, `tests.html`, `tests.js` keeping both behaviours.
   - Added full touch support for Strongroom (`src/touch.js`, `src/phone.js`, `src/app.js`, `src/i18n-phone.js`, `src/tests-touch.js`): far tap on bars/alcove walks to front of bars, tap bars from in front opens room, single tap reads empty shelf, double-tap confirms claiming a relic, single tap or Android Back leaves.
   - Raised `?v=26` -> `?v=27` across `index.html` and bumped `sw.js` cache to `ash-bogiron-files-v27` with old-cache cleanup on `activate`.
3. `dd337cd`: Applied uncommitted playtest fixes from the main checkout (`src/engine.js`, `src/i18n.js`, `src/tests-core.js`, `src/tests-forest.js`) — mutual boss-death check, area-specific stairs hints, no wasted potion at full HP or oil on fully oiled blade, Korean floor 10/12 label fix — plus synced `src/i18n-phone.js`, `src/touch.js`, and `src/tests-touch.js`.
4. `6cc6d18`: Added approved story text word for word in EN and KO (`opening-draft.md`, Floor 5 after-boss line + Smith halfway + ending from `stage-outline.md`, and the 4 lines from `strong-lines.md`).
   - Removed `log.smith_intro.*` from Floor 12 `enterFloor` arrival so the single `cutscene.act4_forge.smith.<kit>` greeting replaces all three (kept keys in `src/i18n.js` for v24 save log compatibility).
   - Added `bossIndex` to `log.contract_accepted` in `src/engine.js`, resolved `{boss}` in `src/i18n.js`, and backfilled `bossIndex` for v24 saves in `src/save.js`.
   - Added `log.boss_defeated_after` for the Floor 5 after-boss-death line.
   - Used the approved KO fallback for `strongroom.shelf_read` since `pickParticle` does not support `이라고/라고`.

## Verification
- `bun tests.js`: **273/273 passed, 0 failed**.
- `tests.html` (Chrome): **273/273 passed, 0 failed**.
- `bun tools/sim.js` (400 runs/class, 1600 total):
  - `prisoner`: 162/400 (40.5%) | avg floor 9.3 | relics 7.6 | stuck 0
  - `swordsman`: 167/400 (41.8%) | avg floor 9.9 | relics 8.0 | stuck 0
  - `firekeeper`: 185/400 (46.3%) | avg floor 10.1 | relics 8.1 | stuck 0
  - `crossbowman`: 191/400 (47.8%) | avg floor 9.6 | relics 7.8 | stuck 0
  - `all classes`: 705/1600 (44.1%) | **0 stuck**
- Genuine v24 saves (Floor 1, Floor 4, Village, Floor 12 from `9de3376`): all load, resolve all EN/KO logs cleanly, and advance turns.
- Offline play & SW update: stale `ash-bogiron-files` cache deleted on `activate`, `ash-bogiron-files-v27` cached 285 files including `/src/strongroom.js?v=27`, offline reload & gameplay succeeded with 0 console errors.
- Touch Strongroom end-to-end (360x800): walk to bars, tap bars to open, single-tap read shelf, double-tap claim relic, locked state, leave cleanly — 0 console errors.
- Browser sweep (1280x720, 360x800, 411x960, 750x832 × EN & KO × 14 screens = 112 screenshots): 0 console errors, 0 layout overflows, all new text fits cleanly.
