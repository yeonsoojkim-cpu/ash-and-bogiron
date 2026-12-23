# Ash & Bogiron

A grim, Slavic-folklore-flavoured turn-based contract roguelike built in plain HTML, CSS, and JavaScript. Double-click `index.html` to play—no build step, dependencies, or network requests required.

## How to Play

Accept a village contract from the notice board (or enter a custom seed to replay an exact dungeon layout), descend through **5 floors** of a cursed ruin to slay its ancient forest spirit, resupply in the village, and then push through **Floors 6–9 of the Drowned Marsh** to face **The Ferryman** at the crossing. Death is permanent.

### Core Rules
- **Two Blades**:
  - **Steel (`1`)** cuts beasts (Mire Wolves, Bog Slingers, Leeches, Bloat Toads).
  - **Silver (`2`)** cuts cursed foes (Drowned Ones, Tallow Wraiths, Marsh Wisps, and the Floor 5 Boss).
  - Using the wrong blade deals heavily reduced damage. Swapping blades costs 1 turn.
- **Crossbow (`X` / `C`)**: Starts loaded with 5 spare normal bolts (carry limit 10). Fires in your facing direction up to 6 tiles for 9 flat damage regardless of blade (not affected by oils or fire perks, passes through intangible wraiths, usable while rooted). Firing leaves it unloaded; press `X` again to reload (1 turn). Fired normal bolts have a 50% chance to survive and drop on the floor; each floor also holds a bundle of 3 bolts (`/`).
- **Special Bolts (`C` to cycle, free)**: Buy **Fire Bolts** (ignites target for 3 damage at the start of each of its next 3 turns; never recovered; carry limit 9) and **Barbed Bolts** (pins target in place for 2 of its turns—boss 1 turn—while still allowing attacks/aims; same recovery chance as normal bolts; carry limit 9) at the village Herbalist. Press `C` (or click the bolt selector) to cycle among bolt types you carry without using a turn.
- **Village, Coins & Permanent Unlocks**: Slaying the area boss awards the contract's coin payout plus 1 coin per kill in the area and brings you to the village. Rest for free at the **Inn** (full HP/stamina, 0 toxicity), upgrade blades, armour, or crossbow at the **Smith**, or stock potions and special bolts at the **Herbalist**. First-time area boss kills also unlock permanent Smith items (Area 1: **Antler Charm**; Area 2: **Lantern Glass**, +3 fire skill damage, available in future runs).
- **Auto-Saving**: Progress saves automatically to `localStorage` after every completed turn, perk choice, and village action. Resume from the title screen with **Continue**; death or final victory clears the save.
- **Hearthspark Fire (`F`)**: Unleashes a short cone of fire in your last-faced direction (shown by the golden arrow on your tile). Uses stamina, which regenerates each turn (faster when waiting).
- **Bitterroot Potions (`Q`) & Toxicity**: Restores health at the cost of toxicity. Toxicity fades every turn, but exceeding the yellow threshold mark burns you for damage each turn—and can kill you.
- **Blade Oils (`O`)**: Coats your currently drawn blade for bonus melee damage over a limited number of hits.
- **Monsters**:
  - **Drowned One (`D`, cursed)**: Slow (acts every 2nd turn), heavy-hitting, hunts in groups.
  - **Mire Wolf (`W`, beast)**: Fast, flanks around you, and flees (`FLEE!`) when badly hurt.
  - **Bog Slinger (`S`, beast)**: Keeps distance, aims a visible dashed amber line along a row or column (2–6 tiles), and fires a heavy stone on its next turn (armour applies, dodge does not; hits the first creature on the line—including other monsters). Step aside, take cover, or deal damage to cancel its aim.
  - **Tallow Wraith (`R`, cursed)**: Drifts straight through stone walls and turns briefly intangible (`MIST`) after taking a hit.
  - **Floor 5 Boss (`B`, cursed)**: Forest spirit that summons Mire Wolves and telegraphs ranged root snares with a **one-turn visible warning (`! ROOT !`)**—step off the marked tile before it snaps shut.
- **Living Surroundings**: Torches, cell blocks, barrels, cattails, sunken boats and lantern posts are scenery only (never blocking, never saved), placed the same way for the same map. The hunter faces the way you move in all four directions.
- **Drowned Marsh (Floors 6–9)**:
  - **Deep Water**: Walkable pools that do not block sight or shots. Stepping into deep water costs **2 turns** (monsters act twice) and blocks Hearthspark (`F`), though blades, crossbow, and potions still work. Drowned, Leeches, Toads, Wisps, and The Ferryman cross water freely; Wolves and Slingers treat it as a wall.
  - **Bog Gas**: Drifting green clouds that ignite from Hearthspark, fire bolts, wisp bursts, or burning monsters. Connected clouds chain-explode once (10 damage to the player, 14 to every monster in or orthogonally next to the cloud). A HUD warning pill appears before casting fire if the blast would hurt you.
  - **Marsh Monsters**:
    - **Leech (`L`, beast)**: Very fast (`200` speed) on or next to water, slow (`75`) on dry ground. Successful bites latch on, draining 8 HP and healing itself until damaged or shaken off by attempting to step away.
    - **Bloat Toad (`T`, beast)**: Aims a visible rose-red tongue line (2–4 tiles) and yanks the first creature next to it for 7 damage; only pinning or death cancels the aim. Heavy melee hits require a recovery turn.
    - **Marsh Wisp (`F`, cursed)**: Floats over water at 3–5 tiles and marks a 3×3 burst that detonates at the start of its next action (11 damage, lights gas); killing it cancels the burst.
    - **Marsh Veterans**: Drowned Ones, Bog Slingers, and Wolves in the marsh gain +6 HP, +1 attack, and double XP.
    - **Floor 9 — The Ferryman (`N`, cursed 2×2 boss)**: Waits across deep-water channels dotted with **mooring posts** (block movement and projectiles, not sight). Aims an iron hook (2–7 tiles)—lure it into a mooring post to leave him stuck for 2 turns, taking **+50% damage** from melee, bolts, and fire. Rings his iron bell to raise drowned from deep water after a 1-turn ripple warning. At half health his lantern shatters: he floods dry patches (2-turn warning), raises bog gas clouds, summons up to 2 drowned at once, and hooks more often. Slaying him pays 60 coins plus area kills, unlocks **Lantern Glass**, and completes the run.
  - **Marsh Gear & Perks**: Find **Eel-Skin Waders** (1-turn water steps), **Beaked Mask** (half damage from gas and wisp bursts, rounded up), and **Bog Lantern** (+1 vision, +8 max HP). From Floor 6 on, three additional perks enter the level-up pool (**Pitch Heart**, **Headsman**, and **Stubborn**).
- **Levels, Perks & Loot**: Pick up potions (`!`), oils (`%`), crossbow bolts (`/`), and unique pieces of relic gear (`♦`) by walking over them. Gaining enough XP levels you up and lets you choose 1 of 3 perks (13 perks total; +6 max HP and heal 6 if none remain).

## Controls

| Key | Action |
| --- | --- |
| `Arrow Keys` / `W A S D` | Move or bump-attack adjacent foe |
| `.` or `Space` | Wait 1 turn (restores extra stamina) |
| `1` / `2` | Draw Steel / Silver blade (costs 1 turn) |
| `X` | Shoot loaded Crossbow or reload (costs 1 turn) |
| `C` | Cycle bolt type (normal / fire / barbed; free) |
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
- `src/content.js` — Original folklore contracts, area descriptors, village shop table, monster definitions, 13 perks, and 9 pieces of gear.
- `src/fov.js` — Deterministic recursive shadowcasting field of view and torch distance map.
- `src/mapgen.js` — Seeded 5-floor room-and-corridor generator with BFS reachability guarantees.
- `src/marsh.js` — Seeded organic cellular generator for Floors 6–8 (Drowned Marsh: reed thickets, deep water pools, bog gas clouds, marsh monsters & gear).
- `src/marsh-rules.js` — Pure DOM-free marsh rules: deep water turn cost, bog gas ignition/chaining, Leech/Toad/Wisp AI, and marsh perk/gear hooks.
- `src/ferryman.js` — Pure DOM-free Floor 9 Ferry Crossing arena generator and Ferryman boss rules (mooring posts, iron hook & stuck bonus, iron bell summons, phase-2 floods & gas).
- `src/engine.js` — Pure DOM-free game rules, turn resolution, combat, special bolts, AI, toxicity, and level-up logic.
- `src/village.js` — Pure DOM-free village economy, shop purchases, upgrades, rest, and area transitions.
- `src/storage.js` — Best-run, minimap toggle, and permanent unlock persistence in `localStorage` with graceful in-memory fallback.
- `src/save.js` — Compact, versioned run serialization and validation in `localStorage`.
- `src/renderer.js` — Canvas tile/silhouette renderer with torchlight falloff, hit flashes, and floating numbers.
- `src/app.js` — Browser UI, keyboard/button input wiring, and non-blocking animation loop.
- `src/tests-core.js` — Shared headless rule test suite.
- `tests.js` — CLI runner for `bun tests.js` / `node tests.js`.
- `tests.html` — Browser test runner for `file://`.

---

## 한국어 안내 (Ash & Bogiron — 재와 늪철)

별도 설치나 빌드 없이 `index.html`을 더블클릭해 바로 즐길 수 있는 턴제 청부 던전 로그라이크입니다.

- **언어 전환**: 타이틀 화면과 상단 바의 `한국어 / English` 버튼으로 게임 도중에도 즉시 언어를 바꿀 수 있습니다. URL 매개변수(`?lang=ko`, `?lang=en`)로 시작 언어를 지정할 수도 있습니다.
- **플레이 방법**: 마을 의뢰를 받아 지하 5층까지 내려가 숲 원령 우두머리를 처치하고 마을에서 정비한 뒤, **잠긴 늪(6~9층)**을 돌파해 9층의 **나루지기**를 쓰러뜨리는 것이 목표입니다. 죽음은 영구적이며, 매 턴과 마을 정비 내용이 자동 저장되어 타이틀 화면의 `이어하기`로 재개할 수 있습니다.
- **검 상성과 원거리 전투**: 강철검(`1`)은 짐승(늪지 늑대, 늪 투석꾼, 거머리, 부푼 두꺼비)에게, 은검(`2`)은 저주받은 존재(익사체, 촛농 망령, 도깨비불, 우두머리)에게 강합니다. 검 교체는 1턴을 소모합니다. 석궁(`X`)은 바라보는 방향으로 최대 6칸까지 볼트를 쏘며, 발사 후 다시 `X`를 눌러 재장전합니다. 마을 약초상에서 산 **불화살**(3턴 화상)과 **갈고리 볼트**(이동 고정)는 `C` 키로 턴 소모 없이 전환합니다.
- **살아 있는 배경**: 횃불, 감옥, 술통, 부들, 가라앉은 배, 등불 기둥은 순수한 장식이라 길을 막지 않습니다. 사냥꾼은 이동하는 방향에 따라 앞·뒤·옆모습으로 바뀝니다.
- **잠긴 늪 (6~9층)**: **깊은 물**에 들어가면 2턴이 지나고 화덕불꽃을 쓸 수 없으며, **늪 가스**는 화염·불화살·도깨비불 폭발·불타는 적에 닿으면 연결된 구름 전체가 연쇄 폭발합니다. 새 괴물 **거머리(`L`)**, **부푼 두꺼비(`T`)**, **도깨비불(`F`)**과 강화된 고참 괴물들이 등장하며, **장어가죽 바지장화**, **부리 가면**, **늪 등불** 장비와 6층 이상 전용 재주 3종(**역청 심장**, **마무리 일격**, **악착같이**)을 얻을 수 있습니다. 9층 나루터에서는 우두머리 **나루지기(`N`)**가 기다립니다. 쇠갈고리를 **말뚝**에 걸리게 유도하면 2턴 동안 묶여 근접·석궁·화염 피해가 50% 늘어나며, 체력 절반 이하에서는 땅 침수와 늪 가스가 시작됩니다.
- **마을과 영구 해금**: 여관(무료 휴식), 대장간(무기·갑옷·석궁 강화), 약초상(물약·특수 볼트)에서 은화를 쓸 수 있습니다. 구역 우두머리를 처음 처치하면 영구 해금(1구역: 사슴뿔 부적, 2구역: 등잔 유리)이 기록되어 다음 청부부터 대장간에서 구입할 수 있습니다.
- **한글 입력기 지원**: 물리 키(`ev.code`) 기준으로 조작을 인식하므로 한글 입력 상태에서도 `WASD`, `X`(석궁), `C`(볼트 전환), `Q`(물약), `O`(기름), `F`(화덕불꽃), `E`(계단), `M`(미니맵 켜기/끄기), `R`(새 청부), `?`(도움말)가 정상 작동합니다.
- **테스트 실행**: 브라우저에서 `tests.html`을 열거나, `monster-hunter-roguelike` 폴더에서 `bun tests.js`를 실행하세요.

## Art

Character and monster sprites were generated with AI (Google Nano Banana) and cut out, layered and animated for the game.
