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
- **Levels, Perks & Loot**: Pick up potions (`!`), oils (`%`), and 6 unique pieces of relic gear (`♦`) by walking over them. Gaining enough XP levels you up and lets you choose 1 of 3 perks (9 perks total).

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
| `M` | Toggle minimap overlay (costs no turn) |
| `R` | Start a new run after death or victory |
| `?` | Toggle help overlay |

## Running Tests

- **In a browser**: Double-click `tests.html` (works directly via `file://`).
- **In the terminal**: Run `bun tests.js` (or `node tests.js`) inside `monster-hunter-roguelike/`.

## File Overview

- `index.html` — Playable game entry point (classic `<script>` tags, `file://` compatible).
- `style.css` — Candlelight/parchment styling laid out for 1280×720+ without page scrolling.
- `src/rng.js` — Single seeded PRNG (FNV-1a hash + Mulberry32) used for all rule randomness.
- `src/i18n.js` — English/Korean localization tables, particle helper (`을/를`, `이/가`, `은/는`, `과/와`, `으로/로`), and language detection/persistence.
- `src/input.js` — Pure DOM-free keyboard mapper using physical `ev.code` (Hangul IME-safe) and respecting modifier keys.
- `src/content.js` — Original folklore contracts, monster definitions, 9 perks, and 6 pieces of gear.
- `src/fov.js` — Deterministic recursive shadowcasting field of view and torch distance map.
- `src/mapgen.js` — Seeded 5-floor room-and-corridor generator with BFS reachability guarantees.
- `src/engine.js` — Pure DOM-free game rules, turn resolution, combat, AI, toxicity, and level-up logic.
- `src/storage.js` — Best-run persistence in `localStorage` with graceful in-memory fallback.
- `src/renderer.js` — Canvas tile/silhouette renderer with torchlight falloff, hit flashes, and floating numbers.
- `src/app.js` — Browser UI, keyboard/button input wiring, and non-blocking animation loop.
- `src/tests-core.js` — Shared headless rule test suite.
- `tests.js` — CLI runner for `bun tests.js` / `node tests.js`.
- `tests.html` — Browser test runner for `file://`.

---

## 한국어 안내 (Ash & Bogiron — 재와 늪철)

별도 설치나 빌드 없이 `index.html`을 더블클릭해 바로 즐길 수 있는 턴제 청부 던전 로그라이크입니다.

- **언어 전환**: 타이틀 화면과 상단 바의 `한국어 / English` 버튼으로 게임 도중에도 즉시 언어를 바꿀 수 있습니다. URL 매개변수(`?lang=ko`, `?lang=en`)로 시작 언어를 지정할 수도 있습니다.
- **플레이 방법**: 마을 의뢰를 받아 지하 5층까지 내려가 5층의 숲 원령 우두머리를 처치하면 청부가 완수됩니다. 죽음은 영구적입니다.
- **검 상성과 전투**: 강철검(`1`)은 짐승(늪지 늑대)에게, 은검(`2`)은 저주받은 존재(익사체, 촛농 망령, 우두머리)에게 강합니다. 검 교체는 1턴을 소모합니다.
- **한글 입력기 지원**: 물리 키(`ev.code`) 기준으로 조작을 인식하므로 한글 입력 상태에서도 `WASD`, `Q`(물약), `O`(기름), `F`(화덕불꽃), `E`(계단), `M`(미니맵 켜기/끄기), `R`(새 청부), `?`(도움말)가 정상 작동합니다.
- **테스트 실행**: 브라우저에서 `tests.html`을 열거나, `monster-hunter-roguelike` 폴더에서 `bun tests.js`를 실행하세요.

## Art

Character and monster sprites were generated with AI (Google Nano Banana) and cut out, layered and animated for the game.
