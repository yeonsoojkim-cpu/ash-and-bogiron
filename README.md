# Ash & Bogiron

A grim, Slavic-folklore-flavoured turn-based roguelike built in plain HTML, CSS, and JavaScript. Double-click `index.html` to play—no build step, dependencies, or network requests required.

## How to Play

You follow a shackle back to where it was made—ash and bogiron. Locked up for a small, decent act, you break your cuffs and get as far as the guardroom. A crown bailiff is already waiting there with a candle and an unsigned pardon sealed in iron-black wax: go down twelve floors and kill **The Shackle Smith**, and the clerk across the marsh will sign your name clear. The iron grate locks behind you.

On the way down you pass the village's own notice—honest work, paying silver for the old wood beast waiting on **Floor 5** of the sunken prison (**Floors 1–5**, Bog Ruins). After resupplying in the village, you cross the flooded ore diggings of the **Drowned Marsh (Floors 6–9)**—where bogiron is a loan repaid in iron or bones—and face **The Ferryman**, who was never paid for the last boat. At **The Far Landing** you learn what the unsigned pardon is really worth. From there you march through the charcoal-burned **Ash Forest (Floors 10–11)** to the anvil on **Floor 12** and the Shackle Smith's forge. Death is permanent.

### Tutorial, Hints & Difficulty
- **Playable Tutorial ("The Escape")**: First-time players start in a 7-room prison escape that teaches moving, bump-attacking (**walk into an enemy to attack—there is no attack key**), matching Steel (`1`) vs Silver (`2`), healing with potions (`Q`), burning groups with Hearthspark (`F`), shooting & reloading the crossbow (`X`), and descending stairs (`E`). Replay it anytime from the **Tutorial** button on the title screen, or skip via **Skip** / `Esc`.
- **Title and Setup Screens**: The title screen holds the village notice, **Continue**, **Tutorial**, **Bestiary**, **Scores**, sound, effects, reduced motion, language and your best run. **Take the Job** (`Enter`) opens the setup screen: class, difficulty, checkpoints, hints, curses and seed, then **Begin the Hunt** (`Enter`). **Back** (`Esc`) returns without losing a choice.
- **In-Game Hints & Death Tips**: Toggle **Hints: On/Off** on the title screen or inside the Help sheet (`?`). When on, awake enemies within 2 tiles show a `[1]`/`[2]` key badge if you hold the wrong blade, wrong-blade hits show `Weak! [1/2]`, and a single HUD hint pill prompts healing (`Q`) at low HP or fire (`F`) when 2+ enemies stand in your cone on Floors 1–3. Every death screen also gives a concrete tip based on what killed you.
- **Normal & Easy Mode**: Choose **Normal** or **Easy** on the setup screen (Easy grants +50% starting/max HP—63 instead of 42—and reduces enemy and hazard damage by 30%, rounded up, while leaving toxicity unchanged). Floor 1 is also gentler on both difficulties (at most 6 monsters, at most 1 wraith, none within 7 walking steps of start, and groups capped at 2). Normal best runs always rank above Easy ones.

### Core Rules
- **Bump to Attack**: Walk directly into an adjacent enemy with Arrow keys / `WASD` to strike it.
- **Two Blades**:
  - **Steel (`1`)** cuts beasts and humans (Mire Wolves, Bog Slingers, Leeches, Bloat Toads, Ember Hounds, Bounty Hunters, and the Cooled Shackle Smith).
  - **Silver (`2`)** cuts cursed foes (Drowned Ones, Tallow Wraiths, Marsh Wisps, Ash Ghosts, and the Area Bosses—including the Hot Shackle Smith).
  - Using the wrong blade deals heavily reduced damage. Swapping blades costs 1 turn.
- **Crossbow (`X` / `C`)**: Starts loaded with 5 spare normal bolts (carry limit 10). Fires in your facing direction up to 6 tiles for 9 flat damage regardless of blade (not affected by oils or fire perks, passes through intangible wraiths, usable while rooted). Firing leaves it unloaded; press `X` again to reload (1 turn). Fired normal bolts have a 50% chance to survive and drop on the floor; each floor also holds a bundle of 3 bolts (`/`).
- **Class Skills (`Z`) & Passives**: Each starting class has one stamina skill that aims itself at the most enemies, plus one always-on passive:
  - **Prisoner**: *Chain Drag* (3 stamina: pulls an enemy up to 4 tiles away next to you and stops it for 1 turn) · Passive *Last Ditch* (`+3` melee damage at half health or less; shown in HUD when active).
  - **Swordsman**: *Wide Slash* (4 stamina: three tiles in front at 90% damage, pushes survivors back) · Passive *Iron Stance* (waiting braces you: `-3` incoming melee damage and `+3` on your next strike; oils last `+2` hits).
  - **Fire-keeper**: *Fire Ring* (7 stamina: every tile around you, 60% fire damage, survivors burn, never lights grass or gas by itself) · Passive *Emberborn* (ground fire hurts half as much, rounded up; your burns last `+1` turn).
  - **Rogue**: *Triple Shot* (5 stamina: three bolts in a fan at 80% damage; costs no bolts from the quiver) · Passive *Shadow Aim* (`+3` melee and bolt damage against burning, pinned, or marked enemies; hitting one with `[X]` restores `1` stamina).
  Bosses take the damage but cannot be pulled, pushed or stopped. Every normal kill gives back `2` stamina (`1` for pack monsters); no stamina returns on the turn you use a skill.
- **Elite Monsters**: Floors 2–4 spawn 1 elite (0 on Floor 2 in Easy) and Floors 6–8, 10–11 & 13–14 spawn 2 elites (boss floors and Floor 1 never have elites). Each elite wears a distinct affix ring and head emblem (readable without colour) and grants `+50%` XP plus `4–5` bonus coins: `◈` **Armored** (`-2` sword/bolt damage, `+20%` HP), `»` **Hasted** (`+25%` speed, `+1` attack; never on Leeches), `▲` **Smoldering** (fire-immune, `+3` fire damage on melee hits; never on Ember Hounds), and `♦` **Leeching** (`+15%` HP, heals `3` on melee hits).
- **Contract Curses**: Clearing Floor 12 on **Normal** unlocks four optional, stackable curses on the setup screen — **Blood Moon** (bosses `+20%` HP, `+1` attack, phase 2 at `60%`), **Thin Air** (stamina regenerates every 2nd turn; base wait restores `1` plus perk bonuses like Hearthblood), **Cursed Packs** (every monster pack is led by an elite), and **Iron Price** (`+35%` Smith and Herbalist prices; Inn stays free). Each active curse adds `+15%` score on Normal runs and `+20%` merit.
- **Skill Upgrades**: After each of the first two area bosses, pick one of two upgrades for your class skill (16 in all, kept for the run and saved). They are listed as blue `[Z]` chips beside your perks.
- **Hit Feedback**: Kills, multi-hits, heavy blows and boss deaths shake the screen and freeze it for a blink; kills within 3 turns of each other build a streak counter. Only for show, and shake and freeze are off when the system asks for reduced motion.
- **Aimed Shots**: The aim line ends at the first creature the stone, tongue, bolt, hook or shackle would hit if loosed now, marks that victim, and shows the damage after armour (`GRAVE` when it would kill). A monster killed by another monster's stone, tongue, bolt or hook pays you in full, as if you had struck it; summoned monsters killed that way pay nothing.
- **Look Line**: Hover over a visible monster, or press `L` to step through them from the nearest, to see its health, how many landed blows of your drawn blade kill it, and how many of its blows kill you. A range means its attacks differ or an opening will pass; `+` means it can heal. Looking never spends a turn.
- **Special Bolts (`C` to cycle, free)**: Buy **Fire Bolts** (ignites target for 3 damage at the start of each of its next 3 turns; never recovered; carry limit 9) and **Barbed Bolts** (pins target in place for 2 of its turns—boss 1 turn—while still allowing attacks/aims; same recovery chance as normal bolts; carry limit 9) at the village Herbalist. Press `C` (or click the bolt selector) to cycle among bolt types you carry without using a turn.
- **Village, Coins & Permanent Unlocks**: Slaying the area boss awards the contract's coin payout plus 1 coin per kill in the area and brings you to the village. At the first village the contract also pays its extra, worth more the fewer coins it pays: garlic (30 coins, `+1` armour), goose and socks (38, `+6` max HP), candle (48, sight `+1`), turnip (55, `+2` max HP), or coins only (60). Rest for free at the **Inn** (full HP/stamina, 0 toxicity), upgrade blades, armour, or crossbow at the **Smith**, or stock potions and special bolts at the **Herbalist**. First-time area boss kills also unlock permanent Smith items (Area 1: **Antler Charm**; Area 2: **Lantern Glass**, +3 fire skill damage, available in future runs).
- **Two Roads**: Leaving a village, choose a **safer** road (the area as it is) or a **riskier** one: 2 more monsters and 1 extra pack on each normal floor, repaid with a potion on floor 7 and 40 more silver at the next village (marsh), or a potion on floors 10–11 plus an arrival cache on floor 10 of `+1` temper to both blades, `+1` oil, and `+2` fire bolts (forest — *The burned wood*). Bosses are the same on both.
- **Sound**: 16-bit style music and effects, footsteps and a quiet background for each area (torches, marsh drips, forest wind), all synthesized by code written for this project (no audio files). `N` or the ♪ button turns sound on and off; the bar beside it sets the volume, and separate music and effect volumes are in Help (`?`). Sound starts at your first click or key press.
- **Lighting, Visual Effects & Reduced Motion**: Wall-blocked coloured torch and lantern light, cold remembered rooms, directional shadows, ash crumble deaths, crisp white hit flashes, sized damage numbers, and heavy-blow impact rings. Switch **Effects** between **Full**, **Light** (lighter lighting and particles for slower devices and phones), and **Off** (classic look), or toggle **Reduced motion** on the title screen, in Help (`?`), or in the phone menu. Display settings never affect game rules or random numbers.
- **Packs**: Floors 3–4, 6–8, 10–11 and 13–14 also hold packs of three weaker, smaller monsters (40% health, 45% attack, 40% experience; each kill gives back 2 health, or 4 on a riskier road): one, two and four packs per floor. The riskier road adds one more pack, Easy has one fewer.
- **Third Boss Guide**: With hints on, a small box on Floor 12 shows how to cool the Shackle Smith and highlights the step you are on; full water troughs glow when you need one.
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
    - **Floor 9 — The Ferryman (`N`, cursed 2×2 boss)**: Waits across deep-water channels dotted with **mooring posts** (block movement and projectiles, not sight). Aims an iron hook (2–7 tiles)—lure it into a mooring post to leave him stuck for 2 turns, taking **+50% damage** from melee, bolts, and fire. Rings his iron bell to raise drowned from deep water after a 1-turn ripple warning. At half health his lantern shatters: he floods dry patches (2-turn warning), raises bog gas clouds, summons up to 2 drowned at once, and hooks more often. Slaying him pays 60 coins plus area kills, unlocks **Lantern Glass**, and brings you to the second village (**The Far Landing**), where Smith upgrade limits rise by +1 (Steel/Silver: 3; Armour/Crossbow: 2) before Floor 10.
  - **Marsh Gear & Perks**: Two of these three lie in the marsh each run: **Eel-Skin Waders** (1-turn water steps), **Beaked Mask** (half damage from gas and wisp bursts, rounded up), and **Bog Lantern** (+1 vision, +8 max HP). From Floor 6 on, three additional perks enter the level-up pool (**Pitch Heart**, **Headsman**, and **Stubborn**).
- **Ash Forest (Floors 10–12)**:
  - **Dry Grass & Fire**: Open burnt woodland with long sight lines and connected fields of pale dry grass separated by bare ash. Dry grass has no effect until lit by Hearthspark, fire bolts, Bounty Hunter bolts, Ember Hounds, the hot Shackle Smith, or burning monsters. Lit tiles burn for **2 full turns**, spread 1 tile orthogonally to adjacent grass at turn end, and burn out into bare ash for good. Standing in fire at turn end deals **9** damage to the player (armour applies, no dodge) and **9** to monsters (once per creature, including 2×2). Grass about to catch glows with a dashed ember border, and a HUD warning pill appears if Hearthspark would light your tile or an adjacent tile.
  - **Forest Monsters**:
    - **Ember Hound (`H`, beast)**: Fast, immune to fire. Lights dry grass behind it while chasing within 6 tiles (at most once every 4 of its own turns) and lights grass on death.
    - **Bounty Hunter (`U`, human — Steel)**: Aims a straight fire-bolt line up to 6 tiles (18 damage to the first creature on the line, lights grass where it stops; trees and monsters provide cover), then reloads visibly for 1 turn. Knife hit for 7 if cornered; never walks into fire.
    - **Ash Ghost (`G`, cursed — Silver)**: Unless killed by fire, collapses into a walkable **ash pile** with a 5-turn counter and rises once at half HP. Step on the pile or touch it with fire to scatter it for good (granting XP once). Waits if a creature stands on it; second death is final.
    - **Forest Veterans**: Up to 2 Wolves and 2 Wraiths per floor gain +10 HP, +3 attack, and triple XP.
  - **Charcoal Cisterns (Floors 10–11)**: Each Ash Forest exploration floor holds a sunken rainwater cistern ringed by a `3×3` damp stone firebreak that blocks dry-grass fire spread. Stepping in snuffs rim fire, soaks your cloak for `3` turns (blocking burning-ground damage), and foreshadows Floor 12's forge troughs.
  - **Ash Forest Relics**: **Ashwool Cloak** (Back: `+1` armour, halves burning-ground damage rounded up) spawns once across Floors 10–11; the other floor prioritizes **Quenched Tongs** (swapping blades restores `+1` stamina and adds `+4` melee damage for `2` turns) or **Charcoal Ward** (`+1` armour; stepping onto freshly extinguished ash restores `+1` stamina once per tile).
  - **Floor 12 — Shackle Smith (`M`, 2×2 boss)**: Waits in a forge clearing with four **water troughs**. Starts glowing **Hot** (Silver right, all damage halved, immune to fire). Marks a 3×3 **Hammer Slam** (20 damage, lands 2 turns after the mark; below half HP it is longer, so step out sideways, and he reheats faster)—stand beside a full water trough and step clear as he swings to burst the trough, leaving him **Cooled** for 8 turns (6 below half HP) and **stunned** for 2 actions! While Cooled, **Steel** is right, he takes full damage `+3`, and fire burns normally. Empty troughs refill after 14 turns. While Hot, he also aims a 3–6 tile **Shackle Throw** (8 damage, 1t rooted). Slaying him ends the run in final victory.
- **Levels, Perks & Loot**: Pick up potions (`!`), oils (`%`), crossbow bolts (`/`), and unique pieces of relic gear (`♦`) by walking over them. Gaining enough XP levels you up and lets you choose 1 of 3 perks (13 base perks plus 3 unlockable perks: **Ember Mark**, **Turning Blade**, and **Hunter's Rhythm**; +6 max HP and heal 6 if none remain).
- **Merit Track & Starting Kits**: Every finished run (death or victory, Normal or Easy) awards **Merit** (`10` per floor reached, `2` per kill, `40` per area boss slain) that automatically fills a 6-level track with new options rather than permanent stat boosts:
  1. **Swordsman** start (first finished run): `8` base damage, `3` oils; crossbow unloaded with `0` bolts.
  2. **Fire-keeper** start (`60` merit): `13` max stamina, `3` potions; `0` oils, `2` bolts.
  3. **Rogue** start (`130` merit): `10` normal, `3` fire, and `3` barbed bolts; `6` base damage, `0` oils.
  4. **Ember Mark** perk (`220` merit): Hearthspark marks hit enemies for 3 turns so the next melee or bolt hit deals `+7` and consumes the mark.
  5. **Turning Blade** perk (`330` merit): the first melee hit within 2 turns after swapping blades deals `+7`.
  6. **Hunter's Rhythm** perk (`460` merit): crossbow `+3` damage, and killing an enemy with a bolt reloads the crossbow for free if a bolt remains.
- **Checkpoints (optional)**: Turn on **Checkpoints** on the setup screen before starting (off by default, fixed for the run). Reaching a village saves the run as it is on arrival; after a death, **Restart from Village** (`R`) or **Continue** returns there, as often as you like. Retries only earn merit beyond the run's best so far, and stay out of the best-run record.
- **Scores**: `1000` points per cleared floor plus up to `999` for few turns (`999 × par ÷ (par + turns)`, par = 100 turns per cleared floor), multiplied by `+15%` per active Contract Curse on Normal runs. Normal runs always rank above Easy runs; within each tier, deeper floors win and fewer turns break ties (at equal curses). Turns are counted when the last floor was cleared, including turns lost in failed tries. The top 10 of single-life runs and of checkpoint runs are kept in separate tables in this browser (`SCORE_CONFIG` in `src/records.js`).
- **The Bailiff's Strongroom (Floor 4)**: A dry, barred room set into solid wall on every run's Floor 4, near a Tallow Wraith when the floor allows. Walk into its bars (or tap them while standing in front) to read three relics you do not own; reading and leaving are free and no turn passes. Taking one costs `1` blade-oil and locks the other two for the rest of the run (`1`–`3`, or tap a card). A fourth, empty shelf (`4`, or tap) can be read before and after. Eight relics lie loose per run (Floors 1–3: 2, 1, 1; Floors 6, 7, 10 and 11: 1 each); with only two unowned relics left the room shows two, with fewer it is not built.
- **Act IV — The Counting House (Floors 13–15)**: Hidden until a first Floor 12 win. From then on the Smith's fall uncovers a trapdoor: walk out with the same win and pay as before, or rest (`+35%` HP, full stamina, no toxicity) and go below. Dying down there keeps the Floor 12 win.
  - **Wax**: Sealed foes take half damage from steel. Each silver blow breaks a layer, fire melts them all, and a lit brazier beside the foe melts them and goes out. Bare again, they are human: steel. The Copyist seals others, the Seal-Bearer starts sealed.
  - **Floor 13 — The Filing Vaults**: Paper shelves stop sight and shots, and burn. **Floor 14 — The Wax Foundry**: warm vats, wet ink that costs an extra turn, and an unguarded side room with one of three things to claim.
  - **Floor 15 — The Guardroom Bailiff (`J`)**: Every blow is marked a turn or more ahead. He keeps sealing himself from four stacks of copies; burn them, or stand so that his own candle lands on one. Two choices at the desk close the account, with an epilogue for each good turn the run did.
  - **Act IV gear**: Wax-Scraper Blade, Village Smith's Marked File, Dry Linen Sleeve, Ferryman's Brass Token and Red-Ink Ledger Pin turn up only below Floor 12.
- **Themed Floors**: One floor in each area, never the same theme twice in a run, announced by the Bailiff's Ledger and a tag beside the stats. *The Cellar Has Flooded* (ruins: deep pools, one extra potion), *No Candle Holds* (any area: sight `4` instead of `6`, `+1` coin per kill), *Bad Air* (marsh: twice the gas), *Wolf Winter* (forest: every pack is wolves, pelts sell for `2` coins each).
- **Things Worth Touching**: Two searchable objects on every normal floor (Tallow Saint, Sealed Coffin, Rusted Strongbox, Sunken Toll-Basket, Kiln-Keeper's Ash Jar). The right supply or blade gives a sure result; bare hands gamble at `60%`, with both results on the card. A bad result never kills.
- **The Candle Vigil (Floor 7)**: Widow Marfa keeps three candles in a roofless chapel. Agree to help and the bell tolls for `20` turns while Marsh Wisps and Drowned Ones come to put the candles out; a guest shows `REACHING` for one turn first, and only strikes back at whoever struck it. Each candle still lit at the end leaves one of the Ferryman's bells unanswered on Floor 9.
- **The Ferryman's Fare (Floor 9)**: A fare box on the causeway. Pay `60` coins (what the purse lacks comes out of the pay at the Far Landing) and he still fights, but the water never rises. Once he is awake it is too late.
- **The Hunters' Camp (Floor 11)**: Two Bounty Hunters and an Ember Hound around **the Captain** (`85` HP, human, `15` damage), all taken from the floor's own monsters. He calls an order one turn ahead (`LOOSE!`: hunters aim at once; `HOUNDS!`: hounds get an extra move), and any blow cuts it short. He carries 15 coins and a potion. A hunter is chained to a cart: free them for a potion and they follow you to the forge gate and shoot for you (`10` bolts, `14` damage), or, once the Captain is dead, leave them his key and take the crossbow (`+3` bolt damage), oil and bolts.
- **The Weighing House (Floor 8)**: The crown's crooked ore scale on a board platform, with one relic you do not own in the pan and three Bog Slingers posted outside (moved from the floor's own monsters). Walk into the scale (or tap it) to read what happens; reading and leaving are free. Lift the relic and the outer boards flood after `2` turns, the rest after `4`, and four Drowned Ones (no XP, no coins) come up. A dry way to the stairs always stays dry.
- **Wayside Shrine (Floor 3) & Ash Altar (Floor 10)**: On arriving on Floor 3 for the first time in a run, pick one of three cards (`1`/`2`/`3` or click; no turn passes): **Rest** (heal 20, toxicity to 0), **Supplies** (`+1` potion, `+1` oil, `+3` bolts up to carry cap), or **Offering** (`-6` max HP for a named unowned non-marsh relic). On arriving on Floor 10, the **Ash Altar** offers three late-run deals: **Blood Temper** (`-8` max HP down to min 15 for `+2` damage to both blades), **Ashen Pact** (`+35` toxicity clamped 5 below threshold to choose 1 of up to 2 remaining unowned class skill upgrades, or `+2` max stamina & refill if all owned), or **Smuggler's Stash** (`+1` potion, `+1` oil, `+2` fire bolts, `+2` barbed bolts up to cap, no price).
- **Bestiary**: Open the **Bestiary** from the title screen or the Help sheet (`?`) and browse all 13 monsters with arrow keys or mouse (`Esc` to close). Unseen monsters appear as dark silhouettes (`???`); spotting one in a real run records its sprite, name, effective sword, and habitat; slaying one (or falling to it) unlocks its health, attack breakdown, and a concrete counter tip, alongside lifetime kills and deaths.

## Controls

| Key | Action |
| --- | --- |
| `Arrow Keys` / `W A S D` | Move or bump-attack adjacent foe |
| Click a known tile | Walk there (computer). Stops when anything appears or happens; a click never strikes |
| `Shift` + Arrows / `WASD` | Keep walking that way until something appears or happens; any key or click stops |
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
| `L` or hover | Look at a visible monster; `L` again for the next (costs no turn) |
| `R` | Start a new run after death or victory |
| `?` | Toggle help overlay |

**The Village Heard**: after a finished run one villager repeats a rumor about how it ended, and a line about the village moves on a step with each death (10 steps). Both show on the village screen.

## Playing on a Phone (touch)

The same page switches to a phone layout when the main pointer is a finger. `?phone=1` or `?phone=0` in the address forces it on or off for one visit. Portrait and landscape both work; portrait shows more of the dungeon and keeps every action under one thumb. The layout follows the space available, not the phone model, so folding, rotating or splitting the screen rearranges it at once and never spends a turn.

- **Controls**: on the first visit (and once for earlier players) the phone asks: **Touch** (tap tiles), **Joystick**, or **Both**. Change it, and the joystick's side, in the menu. With Joystick alone a tap on the map never moves you.
- **Tap a tile next to you**: step, or strike the monster there.
- **Tap a tile farther away**: walk there by a safe route while no monster is in sight. The walk stops when something appears and never enters a tile in visible danger. With a monster in sight, a far tap takes one safe step.
- **Press and hold a monster**, or tap **Inspect**: the look line. Costs no turn.
- **Crossbow, Fire, Skill**: the first tap aims, then tap a target or the button again. **Potion, Oil** and every purchase, perk and road also need a second tap.
- **Menu**: help, bestiary, sound, language, tile size, full screen, back to the title.
- **Back button**: closes what is open, then opens the menu. It never ends a run.
- **Offline and install**: from an `https` address (or `localhost`) the game keeps a copy on the phone after the first visit and can be added to the home screen. The network always wins over the copy. Keep raising the `?v=` number in `index.html` at each release: browsers may hold an unchanged address for a few minutes.
- **iPhone**: add it from Safari's Share button with *Add to Home Screen*. That copy has its own save, separate from Safari's, and iOS may erase a Safari tab's save after about a week without a visit. The ring/silent switch mutes the game. iPhone has no vibration or full-screen button in the browser. A plain `http` address on the home network has no offline copy.

## Running Tests

- **In a browser**: Double-click `tests.html` (works directly via `file://`).
- **In the terminal**: Run `bun tests.js` (or `node tests.js`) inside `monster-hunter-roguelike/`.
- **Difficulty check**: `bun tools/sim.js [game folder] [runs per class] [seed prefix]` lets a simple bot play whole runs and prints win rates, plus any seeds that got stuck.

## File Overview

- `index.html` — Playable game entry point (classic `<script>` tags, `file://` compatible).
- `style.css` — Candlelight/parchment styling laid out for 1280×720+ without page scrolling.
- `src/rng.js` — Single seeded PRNG (FNV-1a hash + Mulberry32) used for all rule randomness.
- `src/i18n.js` — English/Korean localization tables, particle helper (`을/를`, `이/가`, `은/는`, `과/와`, `으로/로`), and language detection/persistence.
- `src/input.js` — Pure DOM-free keyboard mapper using physical `ev.code` (Hangul IME-safe) and respecting modifier keys.
- `src/cutscenes.js` — Class intros (3 scenes, 6 beats each) and the stage cut panels; `BACKDROP_IMAGES` maps scenes to the paintings in `assets/intros/`.
- `src/cutscene-art.js` — Built-in SVG backdrops, shown whenever a painting is missing, plus the moving rain, mist and embers.
- `src/content.js` — Original folklore contracts, area descriptors, village shop table, monster definitions, 16 perks (13 base + 3 unlockable), and 10 pieces of gear.
- `src/sprite-looks.js` — Generated sizes and hand positions for the Swordsman, Fire-keeper and Rogue pictures (each class has its own body and fitted gear), plus the closed fists that hold the weapon in every class.
- `src/feel.js` — Hit feedback: screen shake, short freezes and the kill streak (no rules).
- `src/packs.js` — Packs of weaker monsters added to finished floors.
- `src/skills.js` — Pure rules for the four class skills and 16 skill upgrades.
- `src/passives.js` — Pure rules for the four always-on class passives and kill stamina refunds.
- `src/elites.js` — Pure rules for deterministic elite affixes (`Armored`, `Hasted`, `Smoldering`, `Leeching`) and bonus coins.
- `src/curses.js` — Pure rules and storage for the four stackable Contract Curses.
- `src/shrine2.js` — Pure rules for the Floor 10 Ash Altar and the Burned Wood arrival reward.
- `src/progress.js` — Pure DOM-free merit calculation, 6-level progression track, and 4 starting kits.
- `src/strongroom.js` — Floor 4 strongroom: placement, price, choice, and how many relics lie loose on each floor (`STRONGROOM_CONFIG`).
- `src/props.js` — Everything on the floor you can walk up to: placing without blocking the way, the card, choices as a turn, saves.
- `src/camp.js` — The Hunters' Camp: the Captain's orders, the chained hunter and the companion; numbers in `CONFIG`.
- `src/themes.js` — Themed floors; numbers in `CONFIG`, chosen by `plan(seed)`.
- `src/curios.js` — Things worth touching: costs, odds and results in `CONFIG`.
- `src/sites.js` — The marsh stages (Weighing House, ...); numbers in `CONFIG`.
- `src/props-draw.js` — Draws those objects and the ground of the stages; `ART` maps each to its picture.
- `src/office.js` — Act IV: Floors 13–15, wax, paper, ink, braziers, their foes and the trapdoor; numbers in `CONFIG`.
- `src/bailiff.js` — The Floor 15 boss, the desk and the epilogues; numbers in `CONFIG`.
- `src/i18n-stages.js` — English and Korean text of the stages.
- `src/waypoint.js` — Pure DOM-free Floor 3 wayside shrine choice rules and deterministic relic offering.
- `src/bestiary.js` — Pure DOM-free 13-monster bestiary knowledge tiers and sighting/kill/death tracking.
- `src/fov.js` — Deterministic recursive shadowcasting field of view and torch distance map.
- `src/mapgen.js` — Seeded 5-floor room-and-corridor generator with BFS reachability guarantees.
- `src/marsh.js` — Seeded organic cellular generator for Floors 6–8 (Drowned Marsh: reed thickets, deep water pools, bog gas clouds, marsh monsters & gear).
- `src/marsh-rules.js` — Pure DOM-free marsh rules: deep water turn cost, bog gas ignition/chaining, Leech/Toad/Wisp AI, and marsh perk/gear hooks.
- `src/ferryman.js` — Pure DOM-free Floor 9 Ferry Crossing arena generator and Ferryman boss rules (mooring posts, iron hook & stuck bonus, iron bell summons, phase-2 floods & gas).
- `src/forest.js` — Seeded open burnt-woodland generator for Floors 10–11 (dry grass fields, tree clumps, forest monsters & Ashwool Cloak) and Floor 12 Forge Clearing arena (water troughs & Shackle Smith).
- `src/forest-rules.js` — Pure DOM-free Ash Forest rules: ground fire spread/burnout/damage, Ash Ghost piles, Ember Hound trail, and Bounty Hunter AI.
- `src/smith.js` — Pure DOM-free Floor 12 Shackle Smith boss rules (Hot/Cooled blade switch, hammer slam & water trough bursts/refill, shackle throw, half-health phase).
- `src/engine.js` — Pure DOM-free game rules, turn resolution, combat, special bolts, AI, toxicity, and level-up logic.
- `src/look.js` — Pure DOM-free look line: blows to kill and blows to die, worked out on copies with the real combat rules.
- `src/route.js` — Pure DOM-free road choice between areas (all numbers in `ROUTE_CONFIG`).
- `src/village.js` — Pure DOM-free village economy, shop purchases, upgrades, rest, and area transitions.
- `src/storage.js` — Best-run, difficulty, hints, tutorial completion, minimap toggle, and permanent unlock persistence in `localStorage` with graceful in-memory fallback.
- `src/save.js` — Compact, versioned run serialization and validation in `localStorage`.
- `src/records.js` — Village checkpoints, score formula and the two top-10 score tables.
- `src/hints.js` — Pure DOM-free contextual hint pickers (enemy blade badges, HUD pills, and concrete death tips).
- `src/tutorial.js` — Pure DOM-free 7-room "The Escape" playable tutorial map, step rules, and start logic.
- `src/visuals.js` — Wall-blocked coloured lighting, cold remembered rooms, cast shadows, ash deaths, hit effects, marsh fog, and visual/reduced-motion settings (display only; never touches rules or RNG).
- `src/renderer.js` — Canvas tile/silhouette renderer with lighting integration, hit flashes, and floating numbers.
- `src/walk.js` — How figures walk between tiles: one shared stride per turn, steps that blend while walking on, and legs swung from the standing picture. Display only.
- `src/app.js` — Browser UI, keyboard/button input wiring, and non-blocking animation loop.
- `phone.css` — Phone layouts and panels; every rule applies only while the page is in phone mode.
- `src/touch.js` — Pure DOM-free touch rules: what a tap means, when a walk stops, aiming, two-tap guards, back button, layout choice.
- `src/i18n-phone.js` — Phone wording in both languages, replacing texts that name keys.
- `src/phone.js` — Phone page layer: finger input, action buttons, panels, live resizing.
- `src/offline.js`, `sw.js` — File list and service worker for offline play.
- `manifest.webmanifest`, `assets/icons/` — Home screen name and icons (made from the prisoner portrait).
- `src/tests-core.js` — Shared headless rule test suite.
- `src/tests-decor.js` — Scenery, shoreline, and directional sprite test suite.
- `src/tests-tutorial.js` — Tutorial, fuzzing, hints, death tips, Easy mode, and Floor 1 test suite.
- `src/tests-progress.js` — Merit track, starting kits, unlockable perks, Floor 3 wayside shrine, bestiary, 200-seed regression, and random-input fuzz test suite.
- `src/tests-office.js` — Act IV test suite.
- `src/tests-stages.js` — Weighing House, vigil, fare, camp, curios and themed floors test suite.
- `src/tests-forest.js` — Ash Forest generation (300 seeds), ground fire, Ember Hound, Bounty Hunter, Ash Ghost, Shackle Smith, second village, save round trips, v12 compatibility, 200-seed F1–9 regression, 200 floor-10 random runs, i18n parity, and renderer smoke tests.
- `src/tests-records.js` — Checkpoint, retry merit, score order, score table and save compatibility test suite.
- `src/tests-curses.js` — Contract Curses rules, storage, Normal unlock, Thin Air/Hearthblood, and i18n parity test suite.
- `src/tests-passives.js` — Class passives and kill stamina refund test suite.
- `src/tests-shrine2.js` — Floor 10 Ash Altar and Burned Wood arrival reward test suite.
- `src/tests-elites.js` — Elite affixes, exclusions, determinism, and Cursed Packs test suite.
- `src/tests-omens.js` — Credit for monster-on-monster kills, aim preview against resolved shots, and look line against real combat.
- `src/tests-touch.js` — Touch rules, layout choice, resizing during a run, phone wording and offline picture list.
- `src/tests-visuals.js` — Visual effects state/RNG invariance, settings persistence, lighter mode, heavy blow thresholds, and multi-area renderer smoke tests.
- `tests.js` — CLI runner for `bun tests.js` / `node tests.js`.
- `tests.html` — Browser test runner for `file://`.

---

## 한국어 안내 (Ash & Bogiron — 재와 늪철)

별도 설치나 빌드 없이 `index.html`을 더블클릭해 바로 즐길 수 있는 턴제 던전 로그라이크입니다. 손목에 채워진 족쇄를 따라 그 쇠가 나온 자리까지 거슬러 올라가는 이야기입니다. 사소한 선행 때문에 갇힌 죄수가 족쇄를 부수고 간수실까지 빠져나오지만, 그곳에는 이미 왕실 집행관이 촛불과 검은 쇠밀랍 사면장을 들고 기다리고 있습니다. 서명 자리가 비어 있는 사면장의 조건은 열두 층 아래 **족쇄 대장장이**를 없애는 것. 쇠창살은 등 뒤로 잠기고, 내려가는 길목에는 지하 5층의 옛 숲 괴물을 잡으면 은화를 쳐 준다는 마을 의뢰서가 붙어 있습니다.

- **언어 전환**: 타이틀 화면과 상단 바의 `한국어 / English` 버튼으로 게임 도중에도 즉시 언어를 바꿀 수 있습니다. URL 매개변수(`?lang=ko`, `?lang=en`)로 시작 언어를 지정할 수도 있습니다.
- **튜토리얼 「탈옥」과 게임 내 힌트**: 처음 시작하면 7개 방으로 이어진 감옥 탈출 튜토리얼에서 이동, **적 쪽으로 이동해 공격하기(따로 공격 키 없음)**, 강철검(`1`)·은검(`2`) 상성, 물약(`Q`), 화염(`F`), 석궁 발사 및 재장전(`X`), 계단(`E`)을 직접 익힐 수 있습니다. 타이틀의 `튜토리얼` 버튼으로 언제든 다시 해 보거나 `건너뛰기` / `Esc`로 넘길 수 있습니다. 타이틀과 도움말(`?`)에서 `힌트 켜기/끄기`를 설정할 수 있으며, 사망 화면에서는 사망 원인에 맞춘 구체적인 팁을 안내합니다.
- **화면 효과와 움직임 줄이기**: 벽에 가려지는 횃불·등불 빛, 차갑게 남는 지나온 방, 그림자, 재로 흩어지는 처치 연출, 묵직한 타격 효과를 지원합니다. 타이틀 화면, 도움말(`?`), 휴대폰 메뉴에서 **화면 효과**(높음 / 가벼움 / 끄기)와 **움직임 줄이기**를 바꿀 수 있으며, 화면 설정은 규칙이나 난수에 전혀 영향을 주지 않습니다.
- **타이틀과 사냥 준비 화면**: 타이틀에는 마을 의뢰서, `이어하기`, `튜토리얼`, `괴물 도감`, `점수판`, 소리·화면 효과·움직임 줄이기·언어, 최고 기록이 있습니다. `의뢰 수락`(`Enter`)을 누르면 사냥 준비 화면에서 직업·난이도·체크포인트·힌트·저주·시드를 고르고 `사냥 시작`(`Enter`)을 누릅니다. `뒤로`(`Esc`)는 선택을 그대로 두고 돌아갑니다.
- **보통 / 쉬움 난이도와 완화된 1층**: 사냥 준비 화면에서 `보통` 또는 `쉬움`(시작·최대 체력 63, 적·함정 피해 30% 감소, 독성 피해는 동일)을 고를 수 있습니다. 지하 1층은 모든 난이도에서 몬스터 수·배치가 완화되어 초반 진입이 부드럽습니다. 최고 기록에서는 보통 난이도 기록이 항상 쉬움보다 높게 집계됩니다.
- **플레이 방법**: 가라앉은 감옥 **지하 1~5층(늪지 폐허)**에서 옛 숲의 원령을 쓰러뜨리고 정직하게 삯을 치르는 마을에서 정비한 뒤, 족쇄의 쇠가 나온 **잠긴 늪(6~9층)**에서 마지막 뱃삯을 받지 못한 **나루지기**와 맞섭니다. 두 번째 마을 **건너편 나루**에서는 서명 없는 사면장의 진짜 값어치를 알게 됩니다. 이제 화덕을 달구느라 통째로 숯이 된 **잿빛 숲(10~11층)**을 지나 **12층** 대장간에서 **족쇄 대장장이**를 쓰러뜨리는 것이 목표입니다. 죽음은 영구적이며, 매 턴과 마을 정비 내용이 자동 저장되어 타이틀 화면의 `이어하기`로 재개할 수 있습니다.
- **검 상성과 원거리 전투**: 강철검(`1`)은 짐승과 인간(늪지 늑대, 늪 투석꾼, 거머리, 부푼 두꺼비, 불씨 사냥개, 현상금 사냥꾼, 식은 족쇄 대장장이)에게, 은검(`2`)은 저주받은 존재(익사체, 촛농 망령, 도깨비불, 잿귀신, 달궈진 족쇄 대장장이 등 우두머리)에게 강합니다. 검 교체는 1턴을 소모합니다. 석궁(`X`)은 바라보는 방향으로 최대 6칸까지 볼트를 쏘며, 발사 후 다시 `X`를 눌러 재장전합니다. 마을 약초상에서 산 **불화살**(3턴 화상)과 **갈고리 볼트**(이동 고정)는 `C` 키로 턴 소모 없이 전환합니다.
- **살아 있는 배경**: 횃불, 감옥, 술통, 부들, 가라앉은 배, 등불 기둥, 탄 그루터기, 모루 등은 순수한 장식이라 길을 막지 않습니다. 사냥꾼은 이동하는 방향에 따라 앞·뒤·옆모습으로 바뀝니다.
- **잠긴 늪 (6~9층)**: **깊은 물**에 들어가면 2턴이 지나고 화덕불꽃을 쓸 수 없으며, **늪 가스**는 화염·불화살·도깨비불 폭발·불타는 적에 닿으면 연결된 구름 전체가 연쇄 폭발합니다. 새 괴물 **거머리(`L`)**, **부푼 두꺼비(`T`)**, **도깨비불(`F`)**과 강화된 고참 괴물들이 등장하며, **장어가죽 바지장화**, **부리 가면**, **늪 등불** 장비와 6층 이상 전용 재주 3종(**역청 심장**, **마무리 일격**, **악착같이**)을 얻을 수 있습니다. 9층 나루터에서는 우두머리 **나루지기(`N`)**가 기다립니다. 쇠갈고리를 **말뚝**에 걸리게 유도하면 2턴 동안 묶여 근접·석궁·화염 피해가 50% 늘어나며, 처치 후 두 번째 마을 **건너편 나루**로 이동합니다.
- **직업 기술(`Z`)과 특성**: 각 직업은 기력으로 쓰는 기술 하나와 상시 특성을 가집니다 — **죄수** 사슬 끌기 / 막판 뚝심(체력 절반 이하 검 피해 `+3`), **검객** 가로베기 / 버티기(대기 시 근접 피해 `-3`·다음 타격 `+3`, 기름 `+2`회), **불지기** 불꽃 고리 / 불씨의 자식(바닥 불 피해 절반·화상 `+1`턴), **도적** 세 발 쏘기(볼트 소모 없음) / 그림자 조준(화상·고정·표식 적에게 검·볼트 `+3`, 석궁 적중 시 기력 `+1`).
- **조준 예고와 살피기(`L`)**: 조준선은 지금 쏘면 맞을 첫 대상에서 끝나고, 방어력을 뺀 피해를 보여 줍니다(죽을 피해면 `무덤행`). 다른 괴물의 돌·혀·볼트·갈고리에 죽은 괴물도 직접 잡은 것과 똑같이 보상합니다(소환된 괴물은 제외). 보이는 괴물에 마우스를 올리거나 `L`을 누르면 체력, 잡는 데 필요한 칼질 수, 당신이 버틸 수 있는 타격 수가 나오며 턴을 쓰지 않습니다.
- **정예 괴물과 청부의 저주**: 2~4층(1마리, 쉬움 2층 제외)·6~8층·10~11층(2마리)에 고유 문양과 고리를 두른 정예(`◈` 무쇠, `»` 날쌘, `▲` 불타는, `♦` 흡혈)가 등장하며 경험치 `+50%`와 은화 `4~5`닢을 더 줍니다. 보통 난이도로 12층을 돌파하면 사냥 준비 화면에서 **청부의 저주** 4종(핏빛 달·희박한 숨·저주받은 무리·비싼 쇠값)을 겹쳐 걸 수 있으며, 하나당 보통 점수 `+15%`·공적 `+20%`가 붙습니다.
- **두 갈래 길**: 마을을 떠날 때 **안전한 길**(평소와 같은 지역)과 **위험한 길** 중 하나를 고릅니다. 위험한 길은 일반 층마다 괴물 2마리와 약한 무리 1개가 늘어나는 대신, 늪에서는 7층 물약 1개와 다음 마을 은화 40닢, 숲(*타다 남은 숲*)에서는 10·11층 물약 1개씩과 10층 도착 시 두 검 피해 `+1`·기름 `+1`·불화살 `+2`를 더 줍니다. 우두머리는 어느 길이든 같습니다.
- **잿빛 숲 (10~12층)**: 탁 트인 황혼의 불탄 숲에 **마른 풀**밭이 펼쳐져 있습니다. 평소엔 지나다닐 수 있지만 화덕불꽃, 불화살, 현상금 사냥꾼의 볼트, 불씨 사냥개, 달궈진 대장장이, 불타는 적에 닿으면 **불길**이 붙어 2턴 타오르며 매 턴 인접한 마른 풀로 한 칸씩 번지고 다 타면 맨땅(재)이 됩니다(턴 끝 피해 사냥꾼 9·괴물 9). 10~11층마다 놓인 **숯쟁이 수조**는 `3×3` 젖은 둘레로 불길 확산을 막아 주며, 밟으면 둘레 불을 끄고 3턴 동안 바닥 불길 피해를 막아 줍니다. 새 괴물 **불씨 사냥개(`H`)**(화염 면역, 추격·사망 시 풀에 점화), **현상금 사냥꾼(`U`)**(인간·강철검, 6칸 불화살 조준 후 1턴 재장전), **잿귀신(`G`)**(화염 외 처치 시 잿더미가 되어 5턴 뒤 1회 부활, 밟거나 태우면 소멸)과 고참 늑대·망령, 숲 전용 유물 **잿빛 양털 망토**(방어 +1, 불타는 바닥 피해 절반), **담금질 집게**(검 교체 시 기력 +1·2턴 안 첫 근접 +4), **숯쟁이 부적**(방어 +1, 꺼진 잿바닥 첫 발걸음마다 기력 +1)이 등장합니다. 12층 대장간 공터의 최종 우두머리 **족쇄 대장장이(`M`)**는 **달궈진** 상태(은검, 모든 피해 절반, 화염 면역)로 시작하며, 3×3 **망치 강타**를 **물통**에 유도해 터뜨리면 **식고 기절**해 강철검으로 큰 피해(+3)를 줄 수 있습니다. 빈 물통은 14턴 뒤 다시 찹니다.
- **마을과 영구 해금**: 여관(무료 휴식), 대장간(무기·갑옷·석궁 강화), 약초상(물약·특수 볼트)에서 은화를 쓸 수 있습니다. 구역 우두머리를 처음 처치하면 영구 해금(1구역: 사슴뿔 부적, 2구역: 등잔 유리)이 기록되어 다음 청부부터 대장간에서 구입할 수 있습니다.
- **공적 트랙과 시작 장비**: 사망이든 승리든 보통·쉬움 구분 없이 청부를 끝낼 때마다 **공적**(도달 층당 `10`, 처치당 `2`, 구역 우두머리당 `40`)이 쌓이며, 영구 능력치가 아닌 6단계 선택지가 자동으로 해금됩니다. 첫 완주·사망 후 **검객**(기본 공격 8·기름 3·빈 석궁/볼트 0), 공적 60 **불지기**(최대 기력 13·물약 3·기름 0·볼트 2), 130 **도적**(볼트 10·불화살 3·갈고리 3·기본 공격 6·기름 0), 220 **그을린 표식**(화염 적중 시 3턴 표식, 다음 근접·볼트 +7), 330 **돌려베기**(검 교체 후 2턴 안 첫 근접 +7), 460 **사냥의 박자**(석궁 피해 +3, 볼트 처치 시 남은 볼트로 무료 재장전).
- **체크포인트(선택)**: 사냥 준비 화면에서 **체크포인트**를 켜고 시작하면(기본은 끄기, 한 판 동안 고정) 마을에 도착한 순간이 저장됩니다. 죽은 뒤 **마을에서 다시 시작**(`R`)이나 **계속**으로 몇 번이든 돌아갈 수 있습니다. 재도전에서는 이전 최고치보다 더 얻은 공적만 받으며, 최고 기록에는 들어가지 않습니다.
- **점수판**: 돌파한 층마다 `1000`점에 턴을 아끼면 최대 `999`점을 더 받으며, 보통 난이도에서는 청부의 저주 하나마다 전체 점수가 `15%`씩 올라갑니다. 보통 기록은 항상 쉬움보다 위에 오르고, 같은 조건에서는 더 깊이 간 쪽이 위이며 같은 깊이면 턴이 적은 쪽이 이깁니다. 한 번에 도전한 기록과 체크포인트를 쓴 기록을 따로 10위까지 이 브라우저에 저장합니다.
- **지하 3층 길목 사당과 지하 10층 재의 제단**: 지하 3층 첫 도착 시 **휴식**(체력 20 회복·독성 0), **보급**(물약 +1·기름 +1·볼트 +3), **제물**(최대 체력 -6으로 미소지 폐허 유물 1개 획득) 중 하나를 고릅니다. 지하 10층 도착 시에는 **재의 제단**이 열려 **피의 담금질**(최대 체력 -8로 두 검 피해 +2), **재의 서약**(독성 +35로 추가 직업 기술 강화 또는 최대 기력 +2), **밀수꾼의 짐**(대가 없이 물약·기름·특수 볼트 보급) 중 하나를 선택합니다.
- **괴물 도감**: 타이틀과 도움말(`?`)에서 **괴물 도감**을 열어 13종 괴물을 방향키·마우스로 살펴볼 수 있습니다(`Esc` 닫기). 못 본 괴물은 검은 실루엣(`???`)으로 표시되고, 본 게임에서 마주치면 모습·이름·유효한 검·출몰 구역이, 처치하거나 사망하면 체력·공격 방식·대처법과 누적 처치·사망 기록이 채워집니다. 튜토리얼에서는 공적·도감·해금이 기록되지 않습니다.
- **한글 입력기 지원**: 물리 키(`ev.code`) 기준으로 조작을 인식하므로 한글 입력 상태에서도 `WASD`, `X`(석궁), `C`(볼트 전환), `Q`(물약), `O`(기름), `F`(화덕불꽃), `E`(계단), `M`(미니맵 켜기/끄기), `R`(새 청부), `?`(도움말)가 정상 작동합니다.
- **휴대폰(터치)**: 손가락으로 열면 휴대폰 화면으로 바뀝니다. 옆 칸을 누르면 이동하거나 공격하고, 먼 칸은 적이 안 보일 때 안전한 길로 걸어갑니다(적이 보이면 안전한 한 걸음만). 괴물을 길게 누르면 턴을 쓰지 않고 살펴봅니다. 석궁·화염·기술은 겨눈 뒤 한 번 더 누르고, 물약·기름·구매·재주도 두 번 눌러야 쓰입니다. 세로와 가로 모두 되며 접거나 돌려도 진행 상황과 턴은 그대로입니다. 뒤로 버튼은 열린 창을 닫거나 메뉴를 열 뿐 판을 끝내지 않습니다. `https` 주소로 한 번 열면 인터넷 없이도 할 수 있습니다.
- **테스트 실행**: 브라우저에서 `tests.html`을 열거나, `monster-hunter-roguelike` 폴더에서 `bun tests.js`를 실행하세요.

## Art

Character and monster sprites were generated with AI (Google Nano Banana) and cut out, layered and animated for the game.
