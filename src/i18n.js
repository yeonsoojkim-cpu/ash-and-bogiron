(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var LANG_STORAGE_KEY = 'ash_bogiron_lang_v1';

  // Determine Korean final consonant (batchim) and rieul (ㄹ) status for particle selection.
  function analyzeEnding(word) {
    var str = String(word === undefined || word === null ? '' : word).trim();
    // Strip trailing punctuation/brackets so particles match the word before them
    str = str.replace(/[\s)\]}"'”’.,!?]+$/g, '');
    if (!str) return { hasBatchim: false, isRieul: false };

    var ch = str.charAt(str.length - 1);
    var code = ch.charCodeAt(0);

    // Hangul syllables: U+AC00..U+D7A3
    if (code >= 0xac00 && code <= 0xd7a3) {
      var jong = (code - 0xac00) % 28;
      return {
        hasBatchim: jong !== 0,
        isRieul: jong === 8
      };
    }

    // Digits read in Sino-Korean (0 영, 1 일, 2 이, 3 삼, 4 사, 5 오, 6 육, 7 칠, 8 팔, 9 구)
    if (ch >= '0' && ch <= '9') {
      var d = ch.charCodeAt(0) - 48;
      if (d === 1 || d === 7 || d === 8) {
        return { hasBatchim: true, isRieul: true };
      }
      if (d === 0 || d === 3 || d === 6) {
        return { hasBatchim: true, isRieul: false };
      }
      return { hasBatchim: false, isRieul: false };
    }

    // ASCII letters fallback
    var lower = ch.toLowerCase();
    if (lower === 'l' || lower === 'r') {
      return { hasBatchim: true, isRieul: true };
    }
    if (lower === 'm' || lower === 'n') {
      return { hasBatchim: true, isRieul: false };
    }
    return { hasBatchim: false, isRieul: false };
  }

  function pickParticle(word, pair) {
    var end = analyzeEnding(word);
    if (pair === '을/를' || pair === '를/을') {
      return end.hasBatchim ? '을' : '를';
    }
    if (pair === '이/가' || pair === '가/이') {
      return end.hasBatchim ? '이' : '가';
    }
    if (pair === '은/는' || pair === '는/은') {
      return end.hasBatchim ? '은' : '는';
    }
    if (pair === '과/와' || pair === '와/과') {
      return end.hasBatchim ? '과' : '와';
    }
    if (pair === '으로/로' || pair === '로/으로') {
      return end.hasBatchim && !end.isRieul ? '으로' : '로';
    }
    return pair;
  }

  function withParticle(word, pair) {
    var str = String(word === undefined || word === null ? '' : word);
    return str + pickParticle(str, pair);
  }

  var STRINGS = {
    en: {
      'page.title': 'Ash & Bogiron — Contract Roguelike',
      'game.title_sub': 'A Contract Hunter\'s Ledger',
      'game.tagline': 'A grim turn-based contract dungeon. Death is permanent.',

      'ui.contract_pending': 'Contract pending...',
      'ui.seed_label': 'Seed: {seed}',
      'ui.help_btn': '[?] Help',
      'ui.title_btn': 'Title / Contract',
      'ui.lang_aria': 'Switch language between Korean and English',
      'ui.canvas_aria': 'Dungeon view',

      'hud.floor': 'Floor',
      'hud.turns': 'Turns',
      'hud.kills': 'Kills',
      'hud.coins': 'Coins',
      'hud.vitals_title': 'Hunter Vitals',
      'hud.hp': 'HP',
      'hud.stamina': 'Stamina',
      'hud.toxicity': 'Toxicity',
      'hud.tox_mark_title': 'Toxicity damage threshold',
      'hud.xp': 'Experience',
      'hud.xp_value': 'LVL {level} · {xp}/{nextXp} XP',
      'hud.tox_clear': 'CLEAR',
      'hud.tox_fading': 'FADING',
      'hud.tox_toxic': 'TOXIC!',

      'hud.blades_title': 'Blades & Satchel',
      'hud.swap_cost': 'Swap = 1 turn',
      'hud.blade_steel_name': '[1] STEEL',
      'hud.blade_steel_sub': 'Beasts / Flesh',
      'hud.blade_silver_name': '[2] SILVER',
      'hud.blade_silver_sub': 'Cursed / Spirits',
      'hud.oil_dry': 'dry',
      'hud.oil_charges': 'OIL ×{count}',
      'hud.btn_potion': '[Q] Potion',
      'hud.btn_oil': '[O] Oil',
      'hud.btn_fire': '[F] Fire',
      'hud.fire_cost': '{cost} STA',
      'hud.btn_stairs': '[E] Stairs',
      'hud.btn_crossbow': '[X] Crossbow',
      'hud.btn_bolt_cycle': '[C] Bolt',
      'hud.bolt_normal': 'Normal',
      'hud.bolt_fire': 'Fire',
      'hud.bolt_barbed': 'Barbed',
      'hud.xbow_ready': 'LOADED · {bolts}/{max}',
      'hud.xbow_reload': 'RELOAD · {bolts}/{max}',
      'hud.xbow_empty': 'EMPTY · 0/{max}',
      'hud.xbow_ready_typed': 'LOADED ({type}) · {bolts}/{max}',
      'hud.xbow_reload_typed': 'RELOAD ({type}) · {bolts}/{max}',
      'hud.bolt_cycle_val': '{type} {bolts}/{max}',

      'hud.state_title': 'Gear, Perks & State',
      'hud.pill_atk': 'ATK {val}',
      'hud.pill_arm': 'ARM {val}',
      'hud.pill_rooted': 'ROOTED {turns}t',
      'hud.pill_toxic': 'TOXIC!',
      'hud.pill_root_warn': '! ROOT {turns}t !',
      'hud.pill_aim_warn': '! AIMED !',
      'hud.pill_tongue_warn': '! TONGUE !',
      'hud.pill_hook_warn': '! HOOK !',
      'hud.pill_flood_warn': '! FLOOD {turns}t !',
      'hud.pill_burst_warn': '! BURST {turns}t !',
      'hud.pill_latched': 'LATCHED!',
      'hud.pill_gas_warn': 'Gas in reach: you would be hurt',
      'hud.no_gear': 'No relics equipped yet.',
      'hud.no_perks': 'Gain XP to earn perks.',

      'area.bog_ruins.name': 'Bog Ruins',
      'area.drowned_marsh.name': 'Drowned Marsh',

      'legend.drowned': 'Drowned',
      'legend.wolf': 'Wolf',
      'legend.slinger': 'Slinger',
      'legend.wraith': 'Wraith',
      'legend.boss': 'Boss',
      'legend.leech': 'Leech',
      'legend.toad': 'Toad',
      'legend.wisp': 'Wisp',
      'legend.ferryman': 'Ferryman',
      'legend.potion': 'Pot',
      'legend.oil': 'Oil',
      'legend.bolts': 'Bolts',

      'title.seed_label': 'Contract Seed (optional):',
      'title.seed_placeholder': 'Leave blank for random seed',
      'title.reroll': 'Reroll',
      'title.quick_keys': 'Arrows/WASD move · 1/2 blades · X/C crossbow · Q potion · O oil · F fire · ? help',
      'title.start': 'Accept Contract (Start)',
      'title.continue': 'Continue',
      'title.continue_meta': 'Floor {floor} · LVL {level} · Seed {seed}',
      'title.overwrite_prompt': 'Starting a new contract will erase your saved run (Floor {floor} · LVL {level} · {seed}). Continue?',
      'title.overwrite_confirm': 'Overwrite & Start',
      'title.overwrite_cancel': 'Cancel',
      'title.employer': 'Employer:',
      'title.site': 'Site:',
      'title.quarry': 'Quarry:',
      'title.pay': 'Pay:',
      'title.notice': 'Notice from {village}',
      'title.header_ruin': '{ruin} · Quarry: {boss}',
      'title.header_marsh': 'Drowned Marsh · Floors {first}–{last}',

      'best.none': 'No ledger record yet.',
      'best.cleared': 'CONTRACT CLEARED',
      'best.fallen': 'FALLEN ON FLOOR {floor}',
      'best.line': 'Best Run: {tag} · {kills} kills · {turns} turns · Seed {seed}',
      'best.new_record': 'NEW RECORD! {line}',

      'levelup.title': 'LEVEL UP — CHOOSE A PERK',
      'levelup.subtitle': 'Press 1, 2, or 3 (or click a card) to claim one hunter\'s knack.',

      'help.title': 'HUNTER\'S FIELD NOTES',
      'help.subtitle': 'Keep your candle dry and your silver sharp.',
      'help.tab_controls': '[1] Controls & Rules',
      'help.tab_foes': '[2] Ruins & Marsh',
      'help.tab_hint': 'Switch tabs: 1 / 2, Left / Right, or click',
      'help.controls_heading': 'Controls',
      'help.rules_heading': 'Core Rules',
      'help.foes_heading': 'Foes & Rules',
      'help.ruins_heading': 'Bog Ruins (Floors 1–5)',
      'help.marsh_heading': 'Drowned Marsh (Floors 6–9)',
      'help.ctrl_move': 'Arrows / WASD: Move or bump to attack',
      'help.ctrl_wait': '. or Space: Wait a turn (+stamina)',
      'help.ctrl_blades': '1 / 2: Swap to Steel / Silver (1 turn)',
      'help.ctrl_potion': 'Q: Drink Bitterroot Potion (+HP, +Toxicity)',
      'help.ctrl_oil': 'O: Oil current blade (+damage for 8 hits)',
      'help.ctrl_fire': 'F: Cast Hearthspark fire cone (facing dir)',
      'help.ctrl_crossbow': 'X: Shoot Crossbow (6 tiles, 9 dmg) or reload (1 turn)',
      'help.ctrl_bolt_cycle': 'C: Cycle bolt type (normal / fire / barbed, free)',
      'help.ctrl_stairs': 'E / Enter: Descend stairs when standing on ▼',
      'help.ctrl_perk': '1 / 2 / 3 (level-up): Choose one of three perks',
      'help.ctrl_minimap': 'M: Toggle minimap overlay',
      'help.ctrl_restart': 'R: Start a new run after death or victory',
      'help.ctrl_help': '?: Toggle this help sheet',
      'help.foe_blades': 'Steel [1] cuts Beasts (Wolves, Slingers, Leeches, Toads); Silver [2] cuts Cursed foes (Drowned, Wraiths, Wisps, Bosses). Wrong blade deals heavily reduced damage.',
      'help.foe_drowned': 'Drowned One (D): Cursed. Slow (acts every 2nd turn), hits hard, appears in groups.',
      'help.foe_wolf': 'Mire Wolf (W): Beast. Fast, flanks, flees when badly hurt.',
      'help.foe_slinger': 'Bog Slinger (S): Beast. Aims along a row or column (2–6 tiles), then fires next turn. Step aside, use cover, or hurt it to cancel.',
      'help.foe_wraith': 'Tallow Wraith (R): Cursed. Walks through walls; turns to intangible MIST briefly after being hit.',
      'help.foe_boss': 'Floor 5 Boss (B): Cursed forest spirit. Summons wolves and telegraphs roots—the number shows turns left to clear the marked tiles!',
      'help.foe_leech': 'Leech (L): Beast. Very fast in or next to water, slow on dry ground. Bites latch on to drain & heal; hurt it or try stepping away to break free.',
      'help.foe_toad': 'Bloat Toad (T): Beast. Aims its tongue (2–4 tiles) to yank the first creature close for 7 dmg; only pinning or death cancels it. Recovers a turn after melee.',
      'help.foe_wisp': 'Marsh Wisp (F): Cursed. Floats over water (3–5 tiles away), marks a 3×3 burst that explodes next turn (11 dmg) and lights gas. Kill it to cancel.',
      'help.foe_veterans': 'Marsh Veterans: Drowned, Slingers, and Wolves in the marsh gain +6 HP, +1 attack, and double XP.',
      'help.foe_ferryman': 'The Ferryman (N): Floor 9 cursed boss. Aims an iron hook (2–7 tiles)—lure it into a mooring post to stick him for 2 turns (+50% dmg from melee, bolts, fire). Shoves you back up close. Rings his bell to raise drowned; at half HP floods dry ground and raises gas.',
      'help.rule_water': 'Deep Water: Stepping in costs 2 turns (monsters act twice) and blocks Hearthspark. Eel-Skin Waders cut cost to 1 turn.',
      'help.rule_gas': 'Bog Gas: Ignites from fire skill, fire bolts, wisp bursts, or burning foes. Connected clouds chain-explode (10 player, 14 foes).',
      'help.foe_tox': 'Toxicity: Fades each turn. Exceeding the yellow mark hurts every turn.',
      'help.foe_village': 'Village & Saving: Slaying the area boss pays coins for village shops; progress auto-saves every turn.',
      'help.close': 'Back to the Dark',

      'end.victory_banner': 'CONTRACT FULFILLED',
      'end.victory_marsh_banner': 'THE CROSSING IS OPEN',
      'end.death_banner': 'HUNTER FALLEN',
      'end.victory_flavor': '{boss} lies in wet splinters. {employer} owes you {reward}.',
      'end.victory_marsh_flavor': 'The bell is silent and the crossing is open. Black marsh water settles behind your boots.',
      'end.boss_payout': 'Boss Payout',
      'end.boss_payout_val': '{base} + {kills} kills = +{total} coins',
      'end.unlock_earned': 'Permanent Unlock',
      'end.unlock_earned_val': '{name} — {summary}',
      'end.death_flavor': 'The candle gutters out in {ruin}. No one is coming down for your boots.',
      'end.pay': 'Contract Pay',
      'end.cause': 'Cause of Death',
      'end.cause_unknown': 'Unknown',
      'end.seed': 'Seed',
      'end.floor_reached': 'Floor Reached',
      'end.kills': 'Monsters Slain',
      'end.turns': 'Turns Taken',
      'end.coins_left': 'Coins Left',
      'end.coins_val': '{coins} coins',
      'end.restart': 'New Run [R]',
      'end.to_title': 'Return to Contract Board',

      'village.subtitle': 'Contract settled. Patch your wounds and spend your silver before moving on.',
      'village.coins_label': 'Coins',
      'village.coins_val': '{coins} coins',
      'village.breakdown': 'Earned: {contract} contract + {kills} kills = +{total} coins',
      'village.unlock_banner': 'New Permanent Unlock: {name} — {summary} (Available at the Smith on future runs!)',
      'village.summary_hp': 'HP {hp}/{maxHp}',
      'village.summary_potions': 'Pot {count}',
      'village.summary_oils': 'Oil {count}',
      'village.summary_bolts': 'Bolts {normal} · Fire {fire} · Barbed {barbed}',
      'village.summary_upgrades': 'Upgrades: {list}',
      'village.summary_upgrades_none': 'Upgrades: none',
      'village.upg_steel': 'Steel +{val}',
      'village.upg_silver': 'Silver +{val}',
      'village.upg_armor': 'Arm +{val}',
      'village.upg_crossbow': 'Bow +{val}',
      'village.upg_antler_charm': 'Antler Charm',
      'village.upg_lantern_glass': 'Lantern Glass',
      'village.place_inn': 'The Inn',
      'village.place_smith': 'The Smith',
      'village.place_herbalist': 'The Herbalist',
      'village.price_free': 'Free',
      'village.price_coins': '{price} coins',
      'village.owned_of_max': '{owned}/{max}',
      'village.owned_count': 'Owned: {owned}',
      'village.reason_no_coins': 'Not enough coins',
      'village.reason_maxed': 'Maxed out',
      'village.reason_carry_limit': 'Carry limit (max 9)',
      'village.reason_already_rested': 'Fully rested',
      'village.reason_locked': 'Locked',
      'village.leave_victory': 'Finish Contract',
      'village.leave_next': 'March to Next Area',
      'village.leave_confirm_msg': 'You can still afford supplies or rest here. Leave anyway?',
      'village.leave_confirm_yes': 'Leave Anyway',
      'village.leave_confirm_no': 'Stay',
      'village.kbd_hint': 'Keyboard: Tab to move focus, Enter to buy or leave.',

      'shop.inn_rest.name': 'Rest & Cleanse',
      'shop.inn_rest.effect': 'Full HP, 0 Toxicity, full Stamina.',
      'shop.steel_edge.name': 'Hone Steel Blade',
      'shop.steel_edge.effect': 'Steel blade +2 damage.',
      'shop.silver_edge.name': 'Hone Silver Blade',
      'shop.silver_edge.effect': 'Silver blade +2 damage.',
      'shop.armour_plate.name': 'Reinforce Armour',
      'shop.armour_plate.effect': '+1 Armor.',
      'shop.crossbow_prod.name': 'Draw-Weight Prod',
      'shop.crossbow_prod.effect': 'Crossbow +3 damage.',
      'shop.antler_charm.name': 'Antler Charm',
      'shop.antler_charm.effect': '+8 Max HP and heal 8.',
      'shop.lantern_glass.name': 'Lantern Glass',
      'shop.lantern_glass.effect': 'Fire skill +3 damage.',
      'shop.shop_potion.name': 'Bitterroot Potion',
      'shop.shop_potion.effect': '+1 Potion.',
      'shop.shop_fire_bolts.name': '3 Fire Bolts',
      'shop.shop_fire_bolts.effect': 'Burns foe (3 dmg × 3 turns); max 9.',
      'shop.shop_barbed_bolts.name': '2 Barbed Bolts',
      'shop.shop_barbed_bolts.effect': 'Pins foe 2 turns (boss 1); max 9.',

      'bolt.normal.name': 'normal bolt',
      'bolt.fire.name': 'fire bolt',
      'bolt.barbed.name': 'barbed bolt',

      'contract.village.0': 'Siltford',
      'contract.village.1': 'Krukovo',
      'contract.village.2': 'Vranja Hollow',
      'contract.village.3': 'Cinderbrook',
      'contract.village.4': 'Toadhollow',
      'contract.village.5': 'Borshchiv Fen',
      'contract.village.6': 'Mirewatch',
      'contract.village.7': 'Rye-End',
      'contract.village.8': 'Sootmill',
      'contract.village.9': 'Brambleford',

      'contract.employer.0': 'Alderman Branko',
      'contract.employer.1': 'Widow Marfa',
      'contract.employer.2': 'Miller Olek',
      'contract.employer.3': 'Swineherd Dobro',
      'contract.employer.4': 'Sexton Vasek',
      'contract.employer.5': 'Tanner Zora',
      'contract.employer.6': 'Gravedigger Toma',
      'contract.employer.7': 'Beekeeper Lida',

      'contract.ruin.0': 'the Sunken Granary',
      'contract.ruin.1': 'the Drowned Abbey',
      'contract.ruin.2': 'the Salt-Mine Ossuary',
      'contract.ruin.3': 'the Weeping Barrow',
      'contract.ruin.4': 'the Half-Swallowed Watchtower',
      'contract.ruin.5': 'the Peat-Cellars of Old Kruk',
      'contract.ruin.6': 'the Collapsed Tollhouse',

      'contract.boss.0': 'Old Snag-Crown',
      'contract.boss.1': 'Grandfather Bramble',
      'contract.boss.2': 'The Moss-Horned Bailiff',
      'contract.boss.3': 'The Briar-Husk',
      'contract.boss.4': 'The Root-Taxman',
      'contract.boss.5': 'The Hollow-Antler',

      'contract.reward.0': '42 chipped groats & a jar of pickled garlic',
      'contract.reward.1': '55 silver-washed coins & one uncursed turnip',
      'contract.reward.2': '38 groats, half a smoked goose & dry wool socks',
      'contract.reward.3': '60 groats (minus the wooden bridge toll)',
      'contract.reward.4': '48 groats & a tallow candle that stays lit in rain',

      'contract.hook.0': 'Three tax-collectors went into {ruin} and returned as mulch. The village is split on whether this is a tragedy, but the turnips now taste of bogiron.',
      'contract.hook.1': 'The millwheel jammed on a drowned choir and the fog knocks politely at dusk. Someone with antlers beneath {ruin} needs an eviction notice in silver.',
      'contract.hook.2': 'Cattle refuse the pasture, the sexton refuses to bless the well, and {employer} refuses to pay upfront. Five floors down, {boss} is collecting rent.',
      'contract.hook.3': 'Every candle in {village} burns green whenever the wind blows from {ruin}. Kill {boss} before the parish runs out of tallow and patience.',
      'contract.hook.4': '{employer} offered silver, dry socks, and a loaf that does not move on its own. You saw the bread. You are mostly here for the silver.',

      'floor.note.0': 'Floor 1: Mud-slick flagstones and the smell of wet birch bark.',
      'floor.note.1': 'Floor 2: Candle-wax crusts the alcoves. Something drags its heels nearby.',
      'floor.note.2': 'Floor 3: Cold drafts carry bog-water and the scrape of talons on slate.',
      'floor.note.3': 'Floor 4: Thick pale roots split the masonry. The air tastes of copper.',
      'floor.note.4': 'Floor 5: The Heart-Cellar. Twisted boughs crown the gloom—the contract ends here.',
      'floor.note.5': 'Floor 6: The Drowned Marsh. Tall reeds hem in black water and sour green vapour.',
      'floor.note.6': 'Floor 7: Rotted causeway posts lean in the mire. Green gas pools in the hollows.',
      'floor.note.7': 'Floor 8: The far marsh road. Through the reed-fog, a distant iron bell tolls.',
      'floor.note.8': 'Floor 9: The Ferry Crossing. Mooring posts jut from black channels where an iron bell waits.',
      'floor.note.default': 'You descend deeper.',

      'monster.drowned.name': 'Drowned One',
      'monster.drowned.desc': 'Slow mire-corpse. Acts every second turn, hits hard, hunts in groups.',
      'monster.wolf.name': 'Mire Wolf',
      'monster.wolf.desc': 'Fast bog-hound. Flanks in packs and bolts when badly hurt.',
      'monster.wraith.name': 'Tallow Wraith',
      'monster.wraith.desc': 'Drifts straight through stone walls. Turns briefly intangible after taking a hit.',
      'monster.slinger.name': 'Bog Slinger',
      'monster.slinger.desc': 'Bog-stalker with a sling. Keeps distance, aims a clear line, then hurls a heavy stone.',
      'monster.boss.name': 'Old Snag-Crown',
      'monster.boss.desc': 'Ancient forest spirit. Summons wolves and snares prey with a one-turn root tremor.',
      'monster.leech.name': 'Leech',
      'monster.leech.desc': 'Fast near deep water, sluggish on dry ground. Bites latch on to drain and heal until broken.',
      'monster.toad.name': 'Bloat Toad',
      'monster.toad.desc': 'Aims a tongue along a line (2–4 tiles) to yank prey close; heavy melee hits need a turn to recover.',
      'monster.wisp.name': 'Marsh Wisp',
      'monster.wisp.desc': 'Floats over water at 3–5 tiles and marks a 3×3 blast that detonates next turn and lights gas.',
      'monster.ferryman.name': 'The Ferryman',
      'monster.ferryman.desc': 'Cursed marsh-keeper. Casts an iron hook along a straight line—lure it onto a mooring post to leave him stuck and vulnerable.',

      'item.potion.name': 'Bitterroot Draught',
      'item.oil.name': 'Tallow Blade-Oil',
      'item.bolts.name': 'Crossbow Bolts',

      'blade.steel': 'steel',
      'blade.silver': 'silver',
      'blade.steel_cap': 'Steel',
      'blade.silver_cap': 'Silver',
      'blade.steel_desc': 'steel blade (beasts)',
      'blade.silver_desc': 'silver blade (cursed)',

      'slot.chest': 'Chest',
      'slot.charm': 'Charm',
      'slot.ring': 'Ring',
      'slot.hands': 'Hands',
      'slot.feet': 'Feet',
      'slot.neck': 'Neck',
      'slot.legs': 'Legs',
      'slot.face': 'Face',
      'slot.belt': 'Belt',

      'gear.boarhide_vest.name': 'Boarhide Brigandine',
      'gear.boarhide_vest.summary': '+1 Armor, +6 Max HP.',
      'gear.salt_charm.name': 'Salt-Woven Charm',
      'gear.salt_charm.summary': '-10 toxicity per potion, +1 toxicity fade/turn.',
      'gear.flint_ring.name': 'Flint-Spark Ring',
      'gear.flint_ring.summary': 'Fire costs 2 less stamina and deals +2 damage.',
      'gear.whetstone_gloves.name': 'Whetstone Gloves',
      'gear.whetstone_gloves.summary': '+2 melee damage with steel and silver blades.',
      'gear.bog_boots.name': 'Bog-Treader Boots',
      'gear.bog_boots.summary': '15% chance to dodge melee blows; -1 root duration.',
      'gear.silver_medallion.name': 'Silver-Etched Locket',
      'gear.silver_medallion.summary': '+1 torchlight vision radius; +3 damage vs cursed.',
      'gear.waders.name': 'Eel-Skin Waders',
      'gear.waders.summary': 'Steps into deep water cost one turn instead of two.',
      'gear.beaked_mask.name': 'Beaked Mask',
      'gear.beaked_mask.summary': 'Gas explosions and wisp bursts hurt you half as much (rounded up).',
      'gear.bog_lantern.name': 'Bog Lantern',
      'gear.bog_lantern.summary': '+1 vision radius and +8 max HP (heal 8 now).',

      'perk.iron_stomach.name': 'Iron Stomach',
      'perk.iron_stomach.tag': 'TOX',
      'perk.iron_stomach.summary': '+25 max toxicity; toxicity fades 2 faster per turn.',
      'perk.keen_edge.name': 'Bogiron Edge',
      'perk.keen_edge.tag': 'ATK',
      'perk.keen_edge.summary': '+2 melee damage with both steel and silver blades.',
      'perk.hearthblood.name': 'Hearthblood',
      'perk.hearthblood.tag': 'STA',
      'perk.hearthblood.summary': '+4 max stamina; waiting restores +1 extra stamina.',
      'perk.thick_cloak.name': 'Tarred Wool Cloak',
      'perk.thick_cloak.tag': 'ARM',
      'perk.thick_cloak.summary': '+2 armor, reducing all incoming damage (min 1).',
      'perk.deep_draughts.name': 'Clean Alembic',
      'perk.deep_draughts.tag': 'POT',
      'perk.deep_draughts.summary': 'Potions heal +8 extra HP and add 8 less toxicity.',
      'perk.alchemist_rag.name': 'Tallow-Soaked Rag',
      'perk.alchemist_rag.tag': 'OIL',
      'perk.alchemist_rag.summary': 'Oils last +4 extra hits and add +2 extra oil damage.',
      'perk.scorching_gale.name': 'Bellows Breath',
      'perk.scorching_gale.tag': 'FIR',
      'perk.scorching_gale.summary': 'Fire spell reaches 2 tiles farther and deals +3 damage.',
      'perk.wildfire_sweep.name': 'Wildfire Sweep',
      'perk.wildfire_sweep.tag': 'FIR',
      'perk.wildfire_sweep.summary': 'Fire widens to 3 tiles at range 1 and 5 tiles beyond.',
      'perk.fire_preview_label': 'Flame area after perk',
      'perk.bogstrider.name': 'Bogstrider',
      'perk.bogstrider.tag': 'VIT',
      'perk.bogstrider.summary': '+12 max HP (heal 12 now); roots end 1 turn sooner.',
      'perk.steady_hands.name': 'Steady Hands',
      'perk.steady_hands.tag': 'BOW',
      'perk.steady_hands.summary': 'Crossbow +4 damage, +1 range, and bolts survive 75% of the time.',
      'perk.pitch_heart.name': 'Pitch Heart',
      'perk.pitch_heart.tag': 'FIR',
      'perk.pitch_heart.summary': 'Fire skill also sets hit targets burning for 2 turns.',
      'perk.headsman.name': 'Headsman',
      'perk.headsman.tag': 'ATK',
      'perk.headsman.summary': '+5 melee damage against monsters below half health.',
      'perk.stubborn.name': 'Stubborn',
      'perk.stubborn.tag': 'VIT',
      'perk.stubborn.summary': 'Once per floor, a killing blow leaves you at 1 HP and heals 10.',

      'death.monster': 'Slain by {monster} on Floor {floor}',
      'death.slinger_shot': 'Struck down by {monster}\'s sling stone on Floor {floor}',
      'death.root': 'Snared by {monster}\'s roots on Floor {floor}',
      'death.toxicity': 'Alchemical toxicity (overdosed on bitterroot draughts)',
      'death.gas': 'Caught in a bog gas explosion on Floor {floor}',
      'death.leech_drain': 'Bled dry by {monster} on Floor {floor}',
      'death.toad_tongue': 'Snatched and battered by {monster}\'s tongue on Floor {floor}',
      'death.wisp_burst': 'Scorched by {monster}\'s marsh-fire burst on Floor {floor}',
      'death.ferryman_hook': 'Dragged in by {monster}\'s iron hook on Floor {floor}',
      'death.ferryman_melee': 'Struck down by {monster} on Floor {floor}',
      'death.ferryman_drowned': 'Pulled under by {monster} on Floor {floor}',

      'log.contract_accepted': 'Contract accepted from {employer} of {village}.',
      'log.fall_dark': 'You fall in the dark. {cause}.',
      'log.boss_defeated': '{monster} collapses into wet bark and ash! The contract is fulfilled.',
      'log.monster_fall': '{monster} falls (+{xp} XP).',
      'log.monster_fall_no_xp': '{monster} collapses!',
      'log.level_maxed': 'Level {level}! (+5 Max HP, healed 8).',
      'log.level_no_perks': 'Level {level}! No perks left — +6 Max HP and healed 6 instead.',
      'log.stubborn_save': 'Stubborn grit! You cling to 1 HP and recover {healed} HP!',
      'log.level_up': 'Level {level} reached! Choose a hunter\'s perk.',
      'log.perk_learned': 'Perk learned: {perk} ({summary})',
      'log.wraith_mist_miss': 'Your blade slices cold mist—{monster} is intangible!',
      'log.oil_worn_off': 'The oil wipes clean from your {blade} blade.',
      'log.melee_effective': '{bladeCap} bites {monster} for {amount} damage.',
      'log.melee_effective_oiled': '{bladeCap} bites {monster} for {amount} damage (oiled).',
      'log.melee_wrong_blade': '{bladeCap} scrapes {monster} for only {amount}—wrong blade!',
      'log.wraith_turns_mist': '{monster} dissolves into lantern-mist!',
      'log.wolf_flees': '{monster} yelps and turns to flee!',
      'log.pickup_potion': 'Picked up {item} ({count} carried).',
      'log.pickup_oil': 'Picked up {item} ({count} carried).',
      'log.pickup_gear': 'Equipped {gear}: {summary}',
      'log.fire_no_stamina': 'Too winded for Hearthspark (need {cost} stamina).',
      'log.fire_wall': 'Your Hearthspark sputters uselessly against stone.',
      'log.fire_mist': 'Flame washes straight through {monster}\'s mist!',
      'log.fire_hit': 'Hearthspark sears {monster} for {amount} fire damage!',
      'log.wraith_fire_mist': '{monster} scatters into scorched mist!',
      'log.wolf_fire_flees': '{monster} yelps from the flames and bolts!',
      'log.fire_empty': 'You loose a cone of Hearthspark into the damp dark.',
      'log.root_hit': 'Thorny roots erupt and snare you for {amount} damage ({turns}t rooted)!',
      'log.root_dodged': 'Briar roots snap shut over empty stone behind you.',
      'log.root_freed': 'You wrench your boots free of the briars.',
      'log.toxic_burn': 'Toxic bile burns through your gut! (-{amount} HP)',
      'log.dodge': 'You sidestep {monster}\'s blow!',
      'log.monster_strike': '{monster} strikes you for {amount} damage!',
      'log.boss_root_warn': '{monster} strikes the flagstones! Pale roots tremble beneath your feet—step clear!',
      'log.boss_root_warn_wide': '{monster} splits the stone! Wide briars surge around you—move 2 tiles clear!',
      'log.boss_phase2': '{monster} snaps an antler in fury and blazes with swamp-fire! No more polite warnings.',
      'log.boss_summon_wolf': '{monster} howls through hollow bark—a Mire Wolf bounds from the roots!',
      'log.rooted_blocked': 'Briar roots pin your boots ({turns}t left)! Attack, shoot, cast fire, or wait.',
      'log.stairs_hint': 'Stone steps descend into deeper mire. Press E or Enter to go down.',
      'log.wait': 'You steady your breath and listen to the dark.',
      'log.blade_already': 'You already hold the {blade} blade.',
      'log.blade_swap': 'You draw your {bladeDesc}.',
      'log.no_potions': 'Your belt is out of bitterroot draughts.',
      'log.drink_potion': 'You swallow a bitterroot draught (+{healed} HP, +{tox} toxicity).',
      'log.no_oils': 'No blade-oil left in your satchel.',
      'log.apply_oil': 'You smear tallow oil onto your {blade} blade (+{bonus} dmg for {hits} hits).',
      'log.no_stairs': 'No stairs beneath your boots.',
      'log.crossbow_no_bolts': 'Your crossbow is unloaded and your quiver is empty.',
      'log.crossbow_reload': 'You crank a bolt into your crossbow ({bolts} spare left).',
      'log.crossbow_reload_special': 'You load a {boltName} ({bolts} left).',
      'log.crossbow_wall': 'Your bolt sparks and shatters against stone right in front of you.',
      'log.crossbow_mist': 'Your bolt zips straight through {monster}\'s mist!',
      'log.crossbow_hit': 'Your bolt pierces {monster} for {amount} damage!',
      'log.crossbow_hit_fire': 'Your fire bolt sears {monster} for {amount} damage!',
      'log.crossbow_hit_barbed': 'Your barbed bolt hooks {monster} for {amount} damage!',
      'log.crossbow_miss': 'Your bolt whistles down the dark and clatters on stone.',
      'log.monster_burning': '{monster} catches fire!',
      'log.monster_burn_tick': '{monster} burns for {amount} fire damage!',
      'log.monster_pinned': '{monster} is pinned in place for {turns}t!',
      'log.pickup_bolts': 'Picked up {gained} bolts ({count}/{max} carried).',
      'log.pickup_bolts_partial': 'Picked up {gained} bolts ({count}/{max}); left {left} on the floor.',
      'log.pickup_bolts_full': 'Quiver full ({max}/{max} bolts)—left bolts on the floor.',
      'log.pickup_special_bolts': 'Picked up {gained} {boltName} ({count}/{max}).',
      'log.pickup_special_bolts_partial': 'Picked up {gained} {boltName} ({count}/{max}); left {left} on the floor.',
      'log.pickup_special_bolts_full': '{boltName} quiver full ({max}/{max})—left on the floor.',
      'log.village_rest': 'You rest at the inn. Wounds mended, toxicity cleared.',
      'log.village_buy': 'Purchased {shopItem} for {price} coins.',
      'log.slinger_aim': '{monster} whirls a sling and takes aim!',
      'log.slinger_aim_cancelled': '{monster} flinches and loses its aim!',
      'log.slinger_hit_player': '{monster}\'s stone slams into you for {amount} damage!',
      'log.slinger_hit_monster': '{monster}\'s stone smashes into {target} for {amount} damage!',
      'log.slinger_mist': '{monster}\'s stone passes straight through {target}\'s mist!',
      'log.slinger_miss': '{monster}\'s sling stone cracks harmlessly against the wall.',
      'log.wade_deep_water': 'Deep water drags at your boots (2 turns).',
      'log.fire_in_water': 'You cannot cast Hearthspark while standing in deep water.',
      'log.marsh_exit_hint': 'The marsh causeway opens ahead. Press E or Enter to press on.',
      'log.marsh_victory': 'You clear the drowned marsh road. Far out in the fog, an iron bell rings.',
      'log.gas_explode': 'Bog gas ignites in a violent green blast!',
      'log.gas_hit_player': 'The gas explosion scorches you for {amount} damage!',
      'log.gas_hit_monster': 'The gas explosion blasts {monster} for {amount} damage!',
      'log.leech_latch': '{monster} latches onto you!',
      'log.leech_drain': '{monster} drains {amount} HP and heals itself!',
      'log.leech_unlatch_hit': '{monster} recoils and loses its grip!',
      'log.leech_shake_off': 'You wrench the leech loose! (Used your turn)',
      'log.toad_aim': '{monster} puffs its throat and aims its tongue!',
      'log.toad_aim_cancelled': 'Pinned in place, {monster} snaps its tongue back!',
      'log.toad_pull_player': '{monster}\'s tongue yanks you close for {amount} damage!',
      'log.toad_pull_monster': '{monster}\'s tongue yanks {target} close for {amount} damage!',
      'log.toad_tongue_miss': '{monster}\'s tongue lashes through empty air.',
      'log.wisp_mark': '{monster} kindles a cold 3×3 blaze around you—clear out!',
      'log.wisp_burst': '{monster}\'s marsh-fire mark erupts!',
      'log.wisp_burst_hit_player': '{monster}\'s burst sears you for {amount} damage!',
      'log.wisp_burst_hit_monster': '{monster}\'s burst scorches {target} for {amount} damage!',
      'log.ferryman_defeated': '{monster} sinks beneath the black water! The bell is silent and the crossing is open.',
      'log.ferryman_hook_aim': '{monster} coils his iron hook and lines up a cast!',
      'log.ferryman_shove': '{monster} slams you back with his pole! (Pushed {tiles})',
      'log.ferryman_hook_post': '{monster}\'s hook bites deep into a mooring post—he is stuck for 2 turns (+50% dmg)!',
      'log.ferryman_unstuck': '{monster} wrenches his iron hook free from the post!',
      'log.ferryman_hook_player': '{monster}\'s iron hook drags you across the mire for {amount} damage!',
      'log.ferryman_hook_monster': '{monster}\'s iron hook drags {target} across the mire for {amount} damage!',
      'log.ferryman_hook_miss': '{monster}\'s iron hook clanks past empty air and reels back.',
      'log.ferryman_bell': '{monster} tolls his iron bell! Ripples stir in the deep water!',
      'log.ferryman_bell_two': '{monster} tolls his iron bell twice! Ripples stir across the channels!',
      'log.ferryman_drowned_rise': 'A Drowned One hauls itself out of the dark water!',
      'log.ferryman_phase2': '{monster}\'s lantern shatters in pale green flame! The marsh tide begins to rise.',
      'log.ferryman_flood_warn': '{monster} calls the tide—marked dry ground will flood in 2 turns!',
      'log.ferryman_flood_done': 'Black water surges over the marked ground!',
      'log.ferryman_gas_rise': 'Sour bog gas bubbles up from the flooded mire!',

      'canvas.weak': 'WEAK',
      'canvas.tox': 'TOX',
      'canvas.heal': '+{amount} HP',
      'canvas.mist': 'MIST',
      'canvas.mist_bang': 'MIST!',
      'canvas.flee': 'FLEE!',
      'canvas.dodge': 'DODGE',
      'canvas.oiled': 'OILED',
      'canvas.reloaded': 'LOADED',
      'canvas.aim_broken': 'BROKEN',
      'canvas.ready': 'READY',
      'canvas.root_turns': 'ROOT {turns}',
      'canvas.root_warn': '! ROOT {turns} !',
      'canvas.boss_phase2': 'ENRAGED',
      'canvas.pickup_potion': '+POT',
      'canvas.pickup_oil': '+OIL',
      'canvas.pickup_bolts': '+{amount} BOLT',
      'canvas.pickup_fire_bolts': '+{amount} FIRE',
      'canvas.pickup_barbed_bolts': '+{amount} BARB',
      'canvas.pickup_gear': '{slot}',
      'canvas.burn': 'BURN',
      'canvas.burn_turns': 'BURN {turns}',
      'canvas.pinned': 'PINNED',
      'canvas.pin_turns': 'PIN {turns}',
      'canvas.stubborn': 'STUBBORN!',
      'canvas.latched': 'LATCHED',
      'canvas.unlatched': 'FREED',
      'canvas.tongue': 'TONGUE!',
      'canvas.hook_aim': 'HOOK!',
      'canvas.stuck': 'STUCK!',
      'canvas.stuck_turns': 'STUCK {turns}',
      'canvas.flood_warn': '! FLOOD {turns} !',
      'canvas.bell_warn': '! RISE !',
      'canvas.burst_warn': '! BURST {turns} !'
    },

    ko: {
      'page.title': 'Ash & Bogiron — 재와 늪철',
      'game.title_sub': '재와 늪철',
      'game.tagline': '진흙과 촛불의 턴제 청부 던전. 죽음은 되돌릴 수 없다.',

      'ui.contract_pending': '청부 대기 중...',
      'ui.seed_label': '시드: {seed}',
      'ui.help_btn': '[?] 도움말',
      'ui.title_btn': '청부 게시판',
      'ui.lang_aria': '한국어와 영어 전환',
      'ui.canvas_aria': '던전 지도 화면',

      'hud.floor': '층',
      'hud.turns': '턴',
      'hud.kills': '처치',
      'hud.coins': '은화',
      'hud.vitals_title': '사냥꾼 상태',
      'hud.hp': '체력',
      'hud.stamina': '기력',
      'hud.toxicity': '독성',
      'hud.tox_mark_title': '독성 피해 임계선',
      'hud.xp': '경험치',
      'hud.xp_value': '레벨 {level} · {xp}/{nextXp}',
      'hud.tox_clear': '안전',
      'hud.tox_fading': '해독 중',
      'hud.tox_toxic': '중독!',

      'hud.blades_title': '무기와 배낭',
      'hud.swap_cost': '교체 1턴',
      'hud.blade_steel_name': '[1] 강철검',
      'hud.blade_steel_sub': '짐승·인간',
      'hud.blade_silver_name': '[2] 은검',
      'hud.blade_silver_sub': '저주·원혼',
      'hud.oil_dry': '기름 없음',
      'hud.oil_charges': '기름 ×{count}',
      'hud.btn_potion': '[Q] 물약',
      'hud.btn_oil': '[O] 기름',
      'hud.btn_fire': '[F] 화염',
      'hud.fire_cost': '기력 {cost}',
      'hud.btn_stairs': '[E] 계단',
      'hud.btn_crossbow': '[X] 석궁',
      'hud.btn_bolt_cycle': '[C] 볼트',
      'hud.bolt_normal': '일반',
      'hud.bolt_fire': '불화살',
      'hud.bolt_barbed': '갈고리',
      'hud.xbow_ready': '장전 · {bolts}/{max}',
      'hud.xbow_reload': '재장전 · {bolts}/{max}',
      'hud.xbow_empty': '볼트 없음 · 0/{max}',
      'hud.xbow_ready_typed': '장전({type}) · {bolts}/{max}',
      'hud.xbow_reload_typed': '재장전({type}) · {bolts}/{max}',
      'hud.bolt_cycle_val': '{type} {bolts}/{max}',

      'hud.state_title': '장비·재주·상태',
      'hud.pill_atk': '공격 {val}',
      'hud.pill_arm': '방어 {val}',
      'hud.pill_rooted': '속박 {turns}턴',
      'hud.pill_toxic': '중독!',
      'hud.pill_root_warn': '! 뿌리 {turns}턴 !',
      'hud.pill_aim_warn': '! 조준됨 !',
      'hud.pill_tongue_warn': '! 혀 조준 !',
      'hud.pill_hook_warn': '! 갈고리 !',
      'hud.pill_flood_warn': '! 침수 {turns}턴 !',
      'hud.pill_burst_warn': '! 도깨비불 {turns}턴 !',
      'hud.pill_latched': '거머리 흡혈!',
      'hud.pill_gas_warn': '화염 범위에 가스: 폭발에 휘말림',
      'hud.no_gear': '아직 챙긴 유물이 없다.',
      'hud.no_perks': '경험치를 모아 재주를 익혀라.',

      'area.bog_ruins.name': '늪지 폐허',
      'area.drowned_marsh.name': '잠긴 늪',

      'legend.drowned': '익사체',
      'legend.wolf': '늑대',
      'legend.slinger': '투석꾼',
      'legend.wraith': '망령',
      'legend.boss': '우두머리',
      'legend.leech': '거머리',
      'legend.toad': '두꺼비',
      'legend.wisp': '도깨비불',
      'legend.ferryman': '나루지기',
      'legend.potion': '물약',
      'legend.oil': '기름',
      'legend.bolts': '볼트',

      'title.seed_label': '청부 시드 (선택):',
      'title.seed_placeholder': '비워 두면 무작위 시드',
      'title.reroll': '다른 의뢰',
      'title.quick_keys': '방향키/WASD 이동 · 1/2 검 교체 · X/C 석궁 · Q 물약 · O 기름 · F 화염 · ? 도움말',
      'title.start': '청부 수락 (시작)',
      'title.continue': '이어하기',
      'title.continue_meta': '지하 {floor}층 · 레벨 {level} · 시드 {seed}',
      'title.overwrite_prompt': '새 청부를 시작하면 저장된 기록(지하 {floor}층 · 레벨 {level} · {seed})이 지워진다. 덮어쓸까?',
      'title.overwrite_confirm': '덮어쓰고 시작',
      'title.overwrite_cancel': '취소',
      'title.employer': '의뢰인:',
      'title.site': '장소:',
      'title.quarry': '목표:',
      'title.pay': '보수:',
      'title.notice': '{village} 마을 의뢰서',
      'title.header_ruin': '{ruin} · 목표: {boss}',
      'title.header_marsh': '잠긴 늪 · {first}~{last}층',

      'best.none': '아직 장부에 남은 기록이 없다.',
      'best.cleared': '청부 완수',
      'best.fallen': '지하 {floor}층에서 사망',
      'best.line': '최고 기록: {tag} · 처치 {kills} · {turns}턴 · 시드 {seed}',
      'best.new_record': '신기록! {line}',

      'levelup.title': '레벨 상승 — 재주 선택',
      'levelup.subtitle': '1, 2, 3 키를 누르거나 카드를 눌러 사냥꾼의 재주 하나를 익혀라.',

      'help.title': '사냥꾼의 현장 수첩',
      'help.subtitle': '촛불은 꺼뜨리지 말고, 은검 날은 늘 세워 두어라.',
      'help.tab_controls': '[1] 조작과 규칙',
      'help.tab_foes': '[2] 폐허와 잠긴 늪',
      'help.tab_hint': '탭 전환: 1 / 2, 좌우 방향키 또는 클릭',
      'help.controls_heading': '조작법',
      'help.rules_heading': '핵심 규칙',
      'help.foes_heading': '괴물과 규칙',
      'help.ruins_heading': '늪지 폐허 (1~5층)',
      'help.marsh_heading': '잠긴 늪 (6~9층)',
      'help.ctrl_move': '방향키 / WASD: 이동 또는 부딪혀 공격',
      'help.ctrl_wait': '. 또는 Space: 1턴 대기 (기력 추가 회복)',
      'help.ctrl_blades': '1 / 2: 강철검 / 은검 교체 (1턴 소모)',
      'help.ctrl_potion': 'Q: 쓴뿌리 물약 마시기 (체력 회복, 독성 증가)',
      'help.ctrl_oil': 'O: 현재 검에 기름 바르기 (8회 추가 피해)',
      'help.ctrl_fire': 'F: 바라보는 방향으로 화덕불꽃 방출',
      'help.ctrl_crossbow': 'X: 장전된 석궁 발사 (6칸, 피해 9) 또는 재장전 (1턴)',
      'help.ctrl_bolt_cycle': 'C: 볼트 종류 전환 (일반 / 불화살 / 갈고리, 무료)',
      'help.ctrl_stairs': 'E / Enter: 계단(▼) 위에서 아래층으로 이동',
      'help.ctrl_perk': '1 / 2 / 3 (레벨업 시): 재주 세 가지 중 하나 선택',
      'help.ctrl_minimap': 'M: 미니맵 표시 켜기/끄기',
      'help.ctrl_restart': 'R: 사망 또는 승리 후 새 청부 시작',
      'help.ctrl_help': '?: 이 수첩 열기/닫기',
      'help.foe_blades': '강철검[1]은 짐승(늑대, 투석꾼, 거머리, 두꺼비)에게, 은검[2]은 저주받은 존재(익사체, 망령, 도깨비불, 우두머리)에게 강하다. 맞지 않는 검은 피해가 크게 줄어든다.',
      'help.foe_drowned': '익사체 (D): 저주. 두 턴마다 움직여 느리지만 타격이 묵직하며 무리로 나온다.',
      'help.foe_wolf': '늪지 늑대 (W): 짐승. 빠르고 옆구리를 노리며, 크게 다치면 도주한다.',
      'help.foe_slinger': '늪 투석꾼 (S): 짐승. 가로·세로 2~6칸에서 조준한 뒤 다음 턴에 돌을 던진다. 옆으로 피하거나 엄폐하거나 피해를 입혀 취소시켜라.',
      'help.foe_wraith': '촛농 망령 (R): 저주. 벽을 통과하며, 한 대 맞으면 잠시 안개 상태가 되어 공격을 흘린다.',
      'help.foe_boss': '지하 5층 우두머리 (B): 저주받은 숲의 원령. 늑대를 부르고 뿌리로 발을 묶는다. 표시된 칸의 숫자가 남은 턴이니 그 전에 비켜나라.',
      'help.foe_leech': '거머리 (L): 짐승. 깊은 물 위나 옆에서는 매우 빠르고 마른 땅에서는 느리다. 물리면 달라붙어 흡혈하며, 피해를 주거나 이동을 시도하면 떨어진다.',
      'help.foe_toad': '부푼 두꺼비 (T): 짐승. 가로·세로 2~4칸을 겨냥해 첫 대상을 끌어당기고 7 피해를 준다. 고정이나 처치로만 취소되며, 근접 타격 후 1턴 쉰다.',
      'help.foe_wisp': '도깨비불 (F): 저주. 물 위를 떠다니며 3~5칸을 유지하고, 다음 턴 터져 가스에 불을 붙이는 3×3 폭발(피해 11)을 표시한다. 처치하면 취소된다.',
      'help.foe_veterans': '늪지 고참 괴물: 잠긴 늪의 익사체·투석꾼·늑대는 체력 +6, 공격력 +1, 경험치 2배로 강화된다.',
      'help.foe_ferryman': '나루지기 (N): 9층 저주 우두머리. 쇠갈고리(2~7칸)를 말뚝에 걸리게 유도하면 2턴 동안 묶여 근접·석궁·화염 피해가 50% 늘어난다. 붙으면 삿대로 밀쳐낸다. 종으로 익사체를 부르며 체력 절반 이하에서 땅을 침수시키고 가스를 피워 올린다.',
      'help.rule_water': '깊은 물: 들어가면 2턴이 지나고(적이 두 번 행동) 화덕불꽃을 쓸 수 없다. 장어가죽 바지장화를 신으면 1턴만 든다.',
      'help.rule_gas': '늪 가스: 화덕불꽃·불화살·도깨비불 폭발·불타는 적에 닿으면 연결된 구름이 연쇄 폭발한다 (사냥꾼 10, 적 14 피해).',
      'help.foe_tox': '독성: 매 턴 조금씩 빠진다. 노란 임계선을 넘기면 매 턴 독 피해를 입는다.',
      'help.foe_village': '마을과 저장: 구역 우두머리를 쓰러뜨리면 은화를 받아 마을에서 정비하며, 매 턴 자동 저장된다.',
      'help.close': '어둠으로 돌아가기',

      'end.victory_banner': '청부 완수',
      'end.victory_marsh_banner': '나루의 길이 열리다',
      'end.death_banner': '사냥꾼, 쓰러지다',
      'end.victory_flavor': '{boss|이/가} 젖은 나무 조각과 재로 무너졌다. 이제 {employer|이/가} {reward|을/를} 내놓을 차례다.',
      'end.victory_marsh_flavor': '쇠종 소리는 멎었고 나루의 길은 열렸다. 검은 늪물이 장화 뒤로 고요히 가라앉는다.',
      'end.boss_payout': '우두머리 보수',
      'end.boss_payout_val': '{base} + 처치 {kills} = +{total}닢',
      'end.unlock_earned': '영구 해금',
      'end.unlock_earned_val': '{name} — {summary}',
      'end.death_flavor': '{ruin} 어둠 속에서 촛불이 꺼졌다. 장화를 챙기러 내려올 사람은 없다.',
      'end.pay': '청부 보수',
      'end.cause': '사망 원인',
      'end.cause_unknown': '원인 불명',
      'end.seed': '시드',
      'end.floor_reached': '도달한 층',
      'end.kills': '처치한 괴물',
      'end.turns': '진행한 턴',
      'end.coins_left': '남은 은화',
      'end.coins_val': '은화 {coins}닢',
      'end.restart': '새 청부 [R]',
      'end.to_title': '청부 게시판으로',

      'village.subtitle': '청부가 마무리됐다. 떠나기 전에 상처를 추스르고 은화를 써 두어라.',
      'village.coins_label': '보유 은화',
      'village.coins_val': '{coins}닢',
      'village.breakdown': '정산: 청부 보수 {contract} + 처치 수당 {kills} = +{total}닢',
      'village.unlock_banner': '영구 해금: {name} — {summary} (다음 청부부터 대장간에서 구입할 수 있다!)',
      'village.summary_hp': '체력 {hp}/{maxHp}',
      'village.summary_potions': '물약 {count}',
      'village.summary_oils': '기름 {count}',
      'village.summary_bolts': '볼트 {normal} · 불화살 {fire} · 갈고리 {barbed}',
      'village.summary_upgrades': '강화: {list}',
      'village.summary_upgrades_none': '강화: 없음',
      'village.upg_steel': '강철 +{val}',
      'village.upg_silver': '은 +{val}',
      'village.upg_armor': '방어 +{val}',
      'village.upg_crossbow': '석궁 +{val}',
      'village.upg_antler_charm': '사슴뿔 부적',
      'village.upg_lantern_glass': '등잔 유리',
      'village.place_inn': '여관',
      'village.place_smith': '대장간',
      'village.place_herbalist': '약초상',
      'village.price_free': '무료',
      'village.price_coins': '{price}닢',
      'village.owned_of_max': '{owned}/{max}',
      'village.owned_count': '보유 {owned}',
      'village.reason_no_coins': '은화 부족',
      'village.reason_maxed': '최대 강화',
      'village.reason_carry_limit': '소지 한도 (최대 9)',
      'village.reason_already_rested': '충분히 회복됨',
      'village.reason_locked': '미해금',
      'village.leave_victory': '청부 마무리',
      'village.leave_next': '다음 구역으로',
      'village.leave_confirm_msg': '아직 살 수 있는 물품이나 휴식이 남아 있다. 그래도 떠날까?',
      'village.leave_confirm_yes': '그냥 떠나기',
      'village.leave_confirm_no': '머무르기',
      'village.kbd_hint': '조작: 탭 키로 항목을 옮기고 Enter로 구입하거나 떠난다.',

      'shop.inn_rest.name': '휴식과 해독',
      'shop.inn_rest.effect': '체력·기력 완전 회복, 독성 0.',
      'shop.steel_edge.name': '강철검 연마',
      'shop.steel_edge.effect': '강철검 피해 +2.',
      'shop.silver_edge.name': '은검 연마',
      'shop.silver_edge.effect': '은검 피해 +2.',
      'shop.armour_plate.name': '갑옷 보강',
      'shop.armour_plate.effect': '방어력 +1.',
      'shop.crossbow_prod.name': '석궁 활대 강화',
      'shop.crossbow_prod.effect': '석궁 피해 +3.',
      'shop.antler_charm.name': '사슴뿔 부적',
      'shop.antler_charm.effect': '최대 체력 +8 및 즉시 8 회복.',
      'shop.lantern_glass.name': '등잔 유리',
      'shop.lantern_glass.effect': '화덕불꽃 피해 +3.',
      'shop.shop_potion.name': '쓴뿌리 물약',
      'shop.shop_potion.effect': '물약 +1.',
      'shop.shop_fire_bolts.name': '불화살 3발',
      'shop.shop_fire_bolts.effect': '적 화상 (3턴간 매 턴 피해 3), 최대 9발.',
      'shop.shop_barbed_bolts.name': '갈고리 볼트 2발',
      'shop.shop_barbed_bolts.effect': '적 2턴 이동 불가 (우두머리 1턴), 최대 9발.',

      'bolt.normal.name': '일반 볼트',
      'bolt.fire.name': '불화살',
      'bolt.barbed.name': '갈고리 볼트',

      'contract.village.0': '진흙여울',
      'contract.village.1': '까마귀골',
      'contract.village.2': '갈가마귀 늪',
      'contract.village.3': '잿물내',
      'contract.village.4': '두꺼비굴',
      'contract.village.5': '붉은늪지',
      'contract.village.6': '수렁망루',
      'contract.village.7': '호밀끝',
      'contract.village.8': '그을음방아',
      'contract.village.9': '가시여울',

      'contract.employer.0': '이장 브란코',
      'contract.employer.1': '과부 마르파',
      'contract.employer.2': '방앗간 주인 올렉',
      'contract.employer.3': '돼지치기 도브로',
      'contract.employer.4': '성당지기 바세크',
      'contract.employer.5': '무두장이 조라',
      'contract.employer.6': '무덤지기 토마',
      'contract.employer.7': '양봉가 리다',

      'contract.ruin.0': '가라앉은 곡물창고',
      'contract.ruin.1': '물에 잠긴 수도원',
      'contract.ruin.2': '소금광산 납골당',
      'contract.ruin.3': '울음고분',
      'contract.ruin.4': '반쯤 삼켜진 망루',
      'contract.ruin.5': '옛 크루크의 토탄 지하실',
      'contract.ruin.6': '무너진 통행세 징수소',

      'contract.boss.0': '늙은 가지뿔',
      'contract.boss.1': '가시나무 영감',
      'contract.boss.2': '이끼뿔 집달리',
      'contract.boss.3': '찔레껍질',
      'contract.boss.4': '뿌리 징세관',
      'contract.boss.5': '속 빈 뿔',

      'contract.reward.0': '이 빠진 은화 42닢과 마늘장아찌 한 단지',
      'contract.reward.1': '은도금 동전 55닢과 저주 안 걸린 순무 한 개',
      'contract.reward.2': '은화 38닢, 훈제 거위 반 마리, 마른 양모 양말 한 켤레',
      'contract.reward.3': '나무다리 통행세를 뺀 은화 60닢',
      'contract.reward.4': '은화 48닢과 빗속에서도 안 꺼지는 양초 한 자루',

      'contract.hook.0': '세금 징수원 셋이 {ruin|으로/로} 들어갔다가 거름이 되어 돌아왔다. 마을 사람들은 이게 비극인지 아직도 다투지만, 순무에서 늪철 맛이 난다는 데는 의견이 같다.',
      'contract.hook.1': '물레방아는 익사체 합창단이 끼는 바람에 멈췄고, 해 질 녘이면 안개가 예의 바르게 덧문을 두드린다. {ruin} 아래 사는 뿔 달린 세입자에게 은검으로 퇴거 통지를 전해 달라.',
      'contract.hook.2': '소들은 풀을 안 뜯고, 사제는 우물 축성을 거부하며, {employer|은/는} 선불을 거부한다. 지하 5층에서 {boss|이/가} 집세를 걷고 있다.',
      'contract.hook.3': '{ruin} 쪽에서 바람이 불 때마다 {village}의 촛불이 죄다 시퍼렇게 탄다. 성당의 양초와 우리 인내심이 바닥나기 전에 {boss|을/를} 치워 달라.',
      'contract.hook.4': '{employer|이/가} 은화와 마른 양말, 그리고 제 발로 기어다니지 않는 빵 한 덩이를 걸었다. 빵 상태는 이미 봤다. 결국 은화 때문에 내려가는 셈이다.',

      'floor.note.0': '지하 1층: 진흙이 번들거리는 돌바닥. 젖은 자작나무 껍질 냄새가 풍긴다.',
      'floor.note.1': '지하 2층: 벽감마다 촛농이 굳어 있다. 어둠 속에서 무언가 발을 질질 끈다.',
      'floor.note.2': '지하 3층: 찬 외풍에 늪물 냄새와 돌판 긁는 발톱 소리가 실려 온다.',
      'floor.note.3': '지하 4층: 창백하고 굵은 뿌리가 석벽을 갈라놓았다. 공기에서 구리 맛이 난다.',
      'floor.note.4': '지하 5층: 심장 석실. 뒤틀린 가지가 어둠을 떠받치고 있다. 청부는 여기서 끝난다.',
      'floor.note.5': '6층: 잠긴 늪. 키 큰 갈대 사이로 검은 물웅덩이와 시큼한 초록 가스가 깔려 있다.',
      'floor.note.6': '7층: 썩은 둑길 말뚝이 수렁에 기울어 있다. 움푹 팬 곳마다 늪 가스가 고여 있다.',
      'floor.note.7': '8층: 늪길의 끝자락. 갈대 안개 너머에서 희미한 쇠종 소리가 들려온다.',
      'floor.note.8': '9층: 나루터 건널목. 검은 물길 사이로 낡은 말뚝이 솟아 있고, 저편에서 쇠종이 기다린다.',
      'floor.note.default': '더 깊은 어둠으로 내려간다.',

      'monster.drowned.name': '익사체',
      'monster.drowned.desc': '느릿한 늪지 시체. 두 턴마다 움직이지만 한 방이 묵직하며 무리 지어 다닌다.',
      'monster.wolf.name': '늪지 늑대',
      'monster.wolf.desc': '날랜 진흙 들개. 옆구리를 노려 포위하고, 크게 다치면 달아난다.',
      'monster.wraith.name': '촛농 망령',
      'monster.wraith.desc': '돌벽을 그대로 통과한다. 한 대 맞으면 잠시 안개로 흩어져 공격을 흘린다.',
      'monster.slinger.name': '늪 투석꾼',
      'monster.slinger.desc': '투석구를 든 늪지 사냥꾼. 거리를 벌리고 일직선으로 조준한 뒤 묵직한 돌을 던진다.',
      'monster.boss.name': '늙은 가지뿔',
      'monster.boss.desc': '오래된 숲의 원령. 늑대를 부르고, 한 턴 전 경고 뒤 뿌리로 발을 묶는다.',
      'monster.leech.name': '거머리',
      'monster.leech.desc': '깊은 물가에서는 매우 빠르고 마른 땅에서는 느리다. 물리면 달라붙어 피를 빨며 회복한다.',
      'monster.toad.name': '부푼 두꺼비',
      'monster.toad.desc': '일직선 2~4칸을 혀로 겨냥해 대상을 끌어당긴다. 근접 타격 뒤에는 한 턴 쉰다.',
      'monster.wisp.name': '도깨비불',
      'monster.wisp.desc': '물 위를 떠다니며 3~5칸 거리를 유지하고, 다음 턴 터져 가스에 불을 붙이는 3×3 폭발을 예고한다.',
      'monster.ferryman.name': '나루지기',
      'monster.ferryman.desc': '저주받은 늪의 뱃사공. 일직선으로 쇠갈고리를 던진다. 말뚝에 걸리게 유도하면 묶여 취약해진다.',

      'item.potion.name': '쓴뿌리 물약',
      'item.oil.name': '검기름',
      'item.bolts.name': '석궁 볼트',

      'blade.steel': '강철검',
      'blade.silver': '은검',
      'blade.steel_cap': '강철검',
      'blade.silver_cap': '은검',
      'blade.steel_desc': '강철검(짐승용)',
      'blade.silver_desc': '은검(저주용)',

      'slot.chest': '갑옷',
      'slot.charm': '부적',
      'slot.ring': '반지',
      'slot.hands': '장갑',
      'slot.feet': '장화',
      'slot.neck': '목걸이',
      'slot.legs': '다리',
      'slot.face': '얼굴',
      'slot.belt': '허리띠',

      'gear.boarhide_vest.name': '멧돼지 가죽 갑옷',
      'gear.boarhide_vest.summary': '방어력 +1, 최대 체력 +6.',
      'gear.salt_charm.name': '소금 매듭 부적',
      'gear.salt_charm.summary': '물약 독성 -10, 턴당 독성 회복 +1.',
      'gear.flint_ring.name': '부싯돌 반지',
      'gear.flint_ring.summary': '화덕불꽃 기력 소모 -2, 화염 피해 +2.',
      'gear.whetstone_gloves.name': '숫돌 장갑',
      'gear.whetstone_gloves.summary': '강철검과 은검의 근접 피해 +2.',
      'gear.bog_boots.name': '수렁 장화',
      'gear.bog_boots.summary': '근접 공격 회피 15%, 뿌리 속박 1턴 단축.',
      'gear.silver_medallion.name': '은새김 목걸이',
      'gear.silver_medallion.summary': '횃불 시야 +1칸, 저주받은 적에게 피해 +3.',
      'gear.waders.name': '장어가죽 바지장화',
      'gear.waders.summary': '깊은 물에 들어갈 때 1턴만 소모한다.',
      'gear.beaked_mask.name': '부리 가면',
      'gear.beaked_mask.summary': '가스 폭발과 도깨비불 폭발 피해가 절반(올림)으로 줄어든다.',
      'gear.bog_lantern.name': '늪 등불',
      'gear.bog_lantern.summary': '시야 +1칸, 최대 체력 +8 (즉시 8 회복).',

      'perk.iron_stomach.name': '무쇠 위장',
      'perk.iron_stomach.tag': '독성',
      'perk.iron_stomach.summary': '최대 독성 +25, 턴당 독성 회복 +2.',
      'perk.keen_edge.name': '늪철 칼날',
      'perk.keen_edge.tag': '공격',
      'perk.keen_edge.summary': '강철검과 은검의 근접 피해 +2.',
      'perk.hearthblood.name': '화덕의 피',
      'perk.hearthblood.tag': '기력',
      'perk.hearthblood.summary': '최대 기력 +4, 대기 시 기력 추가 회복 +1.',
      'perk.thick_cloak.name': '타르 양모 망토',
      'perk.thick_cloak.tag': '방어',
      'perk.thick_cloak.summary': '방어력 +2, 받는 모든 피해 감소 (최소 1).',
      'perk.deep_draughts.name': '맑은 증류기',
      'perk.deep_draughts.tag': '물약',
      'perk.deep_draughts.summary': '물약 회복 +8, 독성 증가 -8.',
      'perk.alchemist_rag.name': '기름 먹인 천',
      'perk.alchemist_rag.tag': '기름',
      'perk.alchemist_rag.summary': '검기름 지속 횟수 +4, 추가 피해 +2.',
      'perk.scorching_gale.name': '풀무 숨결',
      'perk.scorching_gale.tag': '화염',
      'perk.scorching_gale.summary': '화덕불꽃 사거리 +2칸, 피해 +3.',
      'perk.wildfire_sweep.name': '번지는 불길',
      'perk.wildfire_sweep.tag': '화염',
      'perk.wildfire_sweep.summary': '화덕불꽃이 넓게 번진다. 바로 앞은 3칸, 그 너머는 5칸 폭.',
      'perk.fire_preview_label': '습득 후 불꽃 범위',
      'perk.bogstrider.name': '수렁걸음',
      'perk.bogstrider.tag': '생명',
      'perk.bogstrider.summary': '최대 체력 +12 (즉시 12 회복), 뿌리 속박 1턴 단축.',
      'perk.steady_hands.name': '침착한 손',
      'perk.steady_hands.tag': '석궁',
      'perk.steady_hands.summary': '석궁 피해 +4, 사거리 +1칸, 발사한 볼트 회수 확률 75%.',
      'perk.pitch_heart.name': '역청 심장',
      'perk.pitch_heart.tag': '화염',
      'perk.pitch_heart.summary': '화덕불꽃에 맞은 적에게 2턴 화상을 입힌다.',
      'perk.headsman.name': '마무리 일격',
      'perk.headsman.tag': '공격',
      'perk.headsman.summary': '체력이 절반 미만인 적에게 근접 피해 +5.',
      'perk.stubborn.name': '악착같이',
      'perk.stubborn.tag': '생명',
      'perk.stubborn.summary': '층당 1회, 치명타를 맞아도 체력 1로 버티고 10 회복한다.',

      'death.monster': '지하 {floor}층에서 {monster}에게 쓰러짐',
      'death.slinger_shot': '지하 {floor}층에서 {monster}의 투석에 쓰러짐',
      'death.root': '지하 {floor}층에서 {monster}의 뿌리에 얽혀 쓰러짐',
      'death.toxicity': '연금술 중독 (쓴뿌리 물약 과다 복용)',
      'death.gas': '{floor}층에서 늪 가스 폭발에 휘말림',
      'death.leech_drain': '{floor}층에서 {monster}에게 피를 빨려 쓰러짐',
      'death.toad_tongue': '{floor}층에서 {monster}의 혀에 끌려가 쓰러짐',
      'death.wisp_burst': '{floor}층에서 {monster}의 폭발에 휘말려 쓰러짐',
      'death.ferryman_hook': '{floor}층에서 {monster}의 쇠갈고리에 끌려가 쓰러짐',
      'death.ferryman_melee': '{floor}층에서 {monster}의 쇠삿대에 쓰러짐',
      'death.ferryman_drowned': '{floor}층에서 나루지기가 부른 {monster}에게 끌려 내려감',

      'log.contract_accepted': '{village}의 {employer}에게서 청부를 받았다.',
      'log.fall_dark': '어둠 속에 쓰러졌다. {cause}.',
      'log.boss_defeated': '{monster|이/가} 젖은 껍질과 재로 무너졌다! 청부가 끝났다.',
      'log.monster_fall': '{monster|이/가} 쓰러졌다 (+{xp} 경험치).',
      'log.monster_fall_no_xp': '{monster|이/가} 쓰러졌다!',
      'log.level_maxed': '레벨 {level} 달성! (최대 체력 +5, 체력 8 회복).',
      'log.level_no_perks': '레벨 {level} 달성! 남은 재주가 없어 대신 최대 체력 +6, 체력 6 회복.',
      'log.stubborn_save': '악착같이 버텨냈다! 체력 1로 쓰러지지 않고 체력 {healed} 회복!',
      'log.level_up': '레벨 {level}에 올랐다! 사냥꾼의 재주를 골라라.',
      'log.perk_learned': '재주 습득: {perk} ({summary})',
      'log.wraith_mist_miss': '칼날이 차가운 안개만 갈랐다. {monster|은/는} 실체가 없다!',
      'log.oil_worn_off': '{blade}의 검기름이 말끔히 닳아 없어졌다.',
      'log.melee_effective': '{bladeCap|으로/로} {monster|을/를} 베어 {amount} 피해를 입혔다.',
      'log.melee_effective_oiled': '기름 바른 {bladeCap|으로/로} {monster|을/를} 베어 {amount} 피해를 입혔다.',
      'log.melee_wrong_blade': '{bladeCap|으로/로} {monster|을/를} 긁어 겨우 {amount} 피해를 입혔다. 검이 맞지 않는다!',
      'log.wraith_turns_mist': '{monster|이/가} 등불 안개로 흩어졌다!',
      'log.wolf_flees': '{monster|이/가} 깨갱거리며 달아나기 시작했다!',
      'log.pickup_potion': '{item|을/를} 주웠다 (보유 {count}).',
      'log.pickup_oil': '{item|을/를} 주웠다 (보유 {count}).',
      'log.pickup_gear': '{gear} 장착: {summary}',
      'log.fire_no_stamina': '숨이 차서 화덕불꽃을 쓸 수 없다 (기력 {cost} 필요).',
      'log.fire_wall': '화덕불꽃이 돌벽에 막혀 맥없이 사그라졌다.',
      'log.fire_mist': '불길이 {monster}의 안개를 그대로 통과했다!',
      'log.fire_hit': '화덕불꽃이 {monster|을/를} 태워 {amount} 화염 피해를 입혔다!',
      'log.wraith_fire_mist': '{monster|이/가} 그을린 안개로 흩어졌다!',
      'log.wolf_fire_flees': '{monster|이/가} 불길에 놀라 꽁무니를 뺐다!',
      'log.fire_empty': '축축한 어둠 속으로 화덕불꽃을 뿜었다.',
      'log.root_hit': '가시 뿌리가 솟구쳐 발을 묶고 {amount} 피해를 입혔다 ({turns}턴 속박)!',
      'log.root_dodged': '가시 뿌리가 방금 비켜선 빈 돌바닥을 움켜쥐었다.',
      'log.root_freed': '가시덩굴에서 장화를 빼냈다.',
      'log.toxic_burn': '독한 쓸개즙이 속을 태운다! (체력 -{amount})',
      'log.dodge': '{monster}의 공격을 옆으로 흘렸다!',
      'log.monster_strike': '{monster|이/가} 당신을 후려쳐 {amount} 피해를 입혔다!',
      'log.boss_root_warn': '{monster|이/가} 돌바닥을 세차게 내리쳤다! 발밑에서 창백한 뿌리가 꿈틀댄다. 당장 비켜나라!',
      'log.boss_root_warn_wide': '{monster|이/가} 석판을 갈라놓았다! 사방으로 가시 뿌리가 솟구친다. 두 칸 밖으로 피해라!',
      'log.boss_phase2': '{monster|이/가} 분노에 뿔 하나를 부러뜨리며 늪불로 타오른다! 이제 점잖은 경고는 끝이다.',
      'log.boss_summon_wolf': '{monster|이/가} 속 빈 나무줄기로 울부짖자 뿌리 사이에서 늪지 늑대가 튀어나왔다!',
      'log.rooted_blocked': '가시 뿌리가 발을 붙잡고 있다 ({turns}턴 남음)! 공격, 석궁, 화염, 대기만 가능하다.',
      'log.stairs_hint': '돌계단이 더 깊은 수렁으로 이어진다. E 또는 Enter로 내려갈 수 있다.',
      'log.wait': '숨을 고르며 어둠 속 기척을 살핀다.',
      'log.blade_already': '이미 {blade|을/를} 쥐고 있다.',
      'log.blade_swap': '{bladeDesc|을/를} 뽑아 들었다.',
      'log.no_potions': '허리띠에 남은 쓴뿌리 물약이 없다.',
      'log.drink_potion': '쓴뿌리 물약을 들이켰다 (체력 +{healed}, 독성 +{tox}).',
      'log.no_oils': '배낭에 남은 검기름이 없다.',
      'log.apply_oil': '{blade}에 검기름을 발랐다 ({hits}회 피해 +{bonus}).',
      'log.no_stairs': '발밑에 내려갈 계단이 없다.',
      'log.crossbow_no_bolts': '석궁이 비어 있고 남은 볼트도 없다.',
      'log.crossbow_reload': '석궁에 볼트를 장전했다 (여분 {bolts}발).',
      'log.crossbow_reload_special': '석궁에 {boltName|을/를} 장전했다 (남은 {bolts}발).',
      'log.crossbow_wall': '볼트가 바로 앞 돌벽에 부딪혀 부서졌다.',
      'log.crossbow_mist': '볼트가 {monster}의 안개를 그대로 뚫고 지나갔다!',
      'log.crossbow_hit': '볼트가 {monster|을/를} 꿰뚫어 {amount} 피해를 입혔다!',
      'log.crossbow_hit_fire': '불화살이 {monster|을/를} 꿰뚫어 {amount} 피해를 입혔다!',
      'log.crossbow_hit_barbed': '갈고리 볼트가 {monster|을/를} 파고들어 {amount} 피해를 입혔다!',
      'log.crossbow_miss': '볼트가 어둠 속을 가르며 돌바닥에 떨어졌다.',
      'log.monster_burning': '{monster|이/가} 불길에 휩싸였다!',
      'log.monster_burn_tick': '{monster|이/가} 화상으로 {amount} 피해를 입었다!',
      'log.monster_pinned': '{monster|이/가} {turns}턴 동안 제자리에 묶였다!',
      'log.pickup_bolts': '볼트 {gained}발을 주웠다 (보유 {count}/{max}).',
      'log.pickup_bolts_partial': '볼트 {gained}발을 챙겼고 (보유 {count}/{max}), {left}발을 바닥에 남겼다.',
      'log.pickup_bolts_full': '볼트 통이 가득 찼다 ({max}/{max}). 바닥에 그대로 두었다.',
      'log.pickup_special_bolts': '{boltName} {gained}발을 주웠다 (보유 {count}/{max}).',
      'log.pickup_special_bolts_partial': '{boltName} {gained}발을 챙겼고 (보유 {count}/{max}), {left}발을 바닥에 남겼다.',
      'log.pickup_special_bolts_full': '{boltName} 소지 한도({max}/{max})가 가득 차 바닥에 남겼다.',
      'log.village_rest': '여관에서 쉬며 상처를 추스르고 독성을 씻어냈다.',
      'log.village_buy': '은화 {price}닢으로 {shopItem|을/를} 구입했다.',
      'log.slinger_aim': '{monster|이/가} 투석구를 돌리며 조준한다!',
      'log.slinger_aim_cancelled': '{monster|이/가} 움찔하며 조준이 흐트러졌다!',
      'log.slinger_hit_player': '{monster}의 돌이 당신에게 날아들어 {amount} 피해를 입혔다!',
      'log.slinger_hit_monster': '{monster}의 돌이 {target|을/를} 때려 {amount} 피해를 입혔다!',
      'log.slinger_mist': '{monster}의 돌이 {target}의 안개를 그대로 통과했다!',
      'log.slinger_miss': '{monster}의 돌이 허공을 갈라 벽에 부딪혔다.',
      'log.wade_deep_water': '깊은 물이 장화를 붙잡아 2턴이 걸렸다.',
      'log.fire_in_water': '깊은 물에 서서는 화덕불꽃을 쓸 수 없다.',
      'log.marsh_exit_hint': '늪지 둑길이 앞으로 트여 있다. E 또는 Enter로 벗어날 수 있다.',
      'log.marsh_victory': '잠긴 늪의 길을 돌파했다. 안개 너머 먼 곳에서 쇠종 소리가 울린다.',
      'log.gas_explode': '늪 가스에 불이 붙어 거세게 폭발했다!',
      'log.gas_hit_player': '가스 폭발에 휘말려 {amount} 피해를 입었다!',
      'log.gas_hit_monster': '가스 폭발이 {monster|을/를} 덮쳐 {amount} 피해를 입혔다!',
      'log.leech_latch': '{monster|이/가} 당신에게 달라붙었다!',
      'log.leech_drain': '{monster|이/가} 피를 빨아 {amount} 피해를 입히고 회복했다!',
      'log.leech_unlatch_hit': '{monster|이/가} 충격을 받고 떨어져 나갔다!',
      'log.leech_shake_off': '달라붙은 거머리를 떼어냈다! (이번 턴 이동 불가)',
      'log.toad_aim': '{monster|이/가} 목을 부풀리며 혀를 겨눈다!',
      'log.toad_aim_cancelled': '발이 묶인 {monster|이/가} 혀를 거둬들였다!',
      'log.toad_pull_player': '{monster}의 혀가 당신을 끌어당겨 {amount} 피해를 입혔다!',
      'log.toad_pull_monster': '{monster}의 혀가 {target|을/를} 끌어당겨 {amount} 피해를 입혔다!',
      'log.toad_tongue_miss': '{monster}의 혀가 허공만 갈랐다.',
      'log.wisp_mark': '{monster|이/가} 주변 3×3 범위에 차가운 불꽃을 새겼다. 당장 벗어나라!',
      'log.wisp_burst': '{monster}의 도깨비불 표식이 폭발했다!',
      'log.wisp_burst_hit_player': '{monster}의 폭발이 당신을 태워 {amount} 피해를 입혔다!',
      'log.wisp_burst_hit_monster': '{monster}의 폭발이 {target|을/를} 태워 {amount} 피해를 입혔다!',
      'log.ferryman_defeated': '{monster|이/가} 검은 물속으로 가라앉았다! 쇠종은 멎었고 나루의 길은 열렸다.',
      'log.ferryman_hook_aim': '{monster|이/가} 쇠갈고리 사슬을 감아 일직선으로 겨눈다!',
      'log.ferryman_shove': '{monster|이/가} 삿대로 당신을 {tiles}칸 밀쳐냈다!',
      'log.ferryman_hook_post': '{monster}의 쇠갈고리가 말뚝에 깊숙이 박혔다! 2턴 동안 묶여 피해가 50% 늘어난다!',
      'log.ferryman_unstuck': '{monster|이/가} 말뚝에서 쇠갈고리를 힘껏 뽑아냈다!',
      'log.ferryman_hook_player': '{monster}의 쇠갈고리가 당신을 끌어당겨 {amount} 피해를 입혔다!',
      'log.ferryman_hook_monster': '{monster}의 쇠갈고리가 {target|을/를} 끌어당겨 {amount} 피해를 입혔다!',
      'log.ferryman_hook_miss': '{monster}의 쇠갈고리가 허공을 가르고 되감겼다.',
      'log.ferryman_bell': '{monster|이/가} 쇠종을 울렸다! 깊은 물에 잔물결이 일렁인다!',
      'log.ferryman_bell_two': '{monster|이/가} 쇠종을 두 번 울렸다! 물길 곳곳에 잔물결이 일렁인다!',
      'log.ferryman_drowned_rise': '검은 물속에서 익사체가 기어 올라왔다!',
      'log.ferryman_phase2': '{monster}의 등잔이 푸른 불길과 함께 깨졌다! 늪물이 차오르기 시작한다.',
      'log.ferryman_flood_warn': '{monster|이/가} 물길을 끌어올린다! 표시된 마른 땅이 2턴 뒤 잠긴다!',
      'log.ferryman_flood_done': '검은 늪물이 표시된 땅을 집어삼켰다!',
      'log.ferryman_gas_rise': '잠긴 수렁에서 시큼한 늪 가스가 피어오른다!',

      'canvas.weak': '저항',
      'canvas.tox': '독',
      'canvas.heal': '체력 +{amount}',
      'canvas.mist': '안개',
      'canvas.mist_bang': '안개!',
      'canvas.flee': '도주!',
      'canvas.dodge': '회피',
      'canvas.oiled': '기름',
      'canvas.reloaded': '장전',
      'canvas.aim_broken': '취소',
      'canvas.ready': '준비',
      'canvas.root_turns': '속박 {turns}',
      'canvas.root_warn': '! 뿌리 {turns} !',
      'canvas.boss_phase2': '격노',
      'canvas.pickup_potion': '+물약',
      'canvas.pickup_oil': '+기름',
      'canvas.pickup_bolts': '볼트 +{amount}',
      'canvas.pickup_fire_bolts': '불화살 +{amount}',
      'canvas.pickup_barbed_bolts': '갈고리 +{amount}',
      'canvas.pickup_gear': '{slot}',
      'canvas.burn': '화상',
      'canvas.burn_turns': '화상 {turns}',
      'canvas.pinned': '고정',
      'canvas.pin_turns': '고정 {turns}',
      'canvas.stubborn': '버팀!',
      'canvas.latched': '흡혈',
      'canvas.unlatched': '떼어냄',
      'canvas.tongue': '혀!',
      'canvas.hook_aim': '갈고리!',
      'canvas.stuck': '걸림!',
      'canvas.stuck_turns': '걸림 {turns}',
      'canvas.flood_warn': '! 침수 {turns} !',
      'canvas.bell_warn': '! 출현 !',
      'canvas.burst_warn': '! 폭발 {turns} !'
    }
  };

  var BOSS_EN_TO_INDEX = {
    'Old Snag-Crown': 0,
    'Grandfather Bramble': 1,
    'The Moss-Horned Bailiff': 2,
    'The Briar-Husk': 3,
    'The Root-Taxman': 4,
    'The Hollow-Antler': 5
  };

  function normalizeLang(lang) {
    return lang === 'ko' ? 'ko' : 'en';
  }

  function t(lang, key, params) {
    var code = normalizeLang(lang);
    var dict = STRINGS[code] || STRINGS.en;
    var template = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : STRINGS.en[key];
    if (template === undefined) return key;
    if (!params) return template;

    return template.replace(/\{([a-zA-Z0-9_]+)(?:\|([^}]+))?\}/g, function (match, name, particle) {
      if (!Object.prototype.hasOwnProperty.call(params, name)) return match;
      var val = params[name];
      if (particle && code === 'ko') {
        return withParticle(val, particle);
      }
      return String(val);
    });
  }

  function resolveMonsterName(lang, monsterKind, bossIndex, fallbackName) {
    if (monsterKind === 'boss') {
      if (typeof bossIndex === 'number' && bossIndex >= 0 && bossIndex <= 5) {
        return t(lang, 'contract.boss.' + bossIndex);
      }
      if (fallbackName && Object.prototype.hasOwnProperty.call(BOSS_EN_TO_INDEX, fallbackName)) {
        return t(lang, 'contract.boss.' + BOSS_EN_TO_INDEX[fallbackName]);
      }
      return t(lang, 'monster.boss.name');
    }
    var key = 'monster.' + monsterKind + '.name';
    if (Object.prototype.hasOwnProperty.call(STRINGS.en, key)) {
      return t(lang, key);
    }
    return fallbackName || monsterKind;
  }

  function resolveContract(lang, contract) {
    var village = t(lang, 'contract.village.' + contract.villageIndex);
    var employer = t(lang, 'contract.employer.' + contract.employerIndex);
    var ruin = t(lang, 'contract.ruin.' + contract.ruinIndex);
    var bossName = t(lang, 'contract.boss.' + contract.bossIndex);
    var reward = t(lang, 'contract.reward.' + contract.rewardIndex);
    var summary = t(lang, 'contract.hook.' + contract.hookIndex, {
      village: village,
      employer: employer,
      ruin: ruin,
      boss: bossName
    });
    var title = t(lang, 'title.notice', { village: village });

    return {
      village: village,
      employer: employer,
      ruin: ruin,
      bossName: bossName,
      reward: reward,
      summary: summary,
      title: title
    };
  }

  function resolveCauseOfDeath(lang, causeInfo, fallbackText) {
    if (!causeInfo || !causeInfo.key) {
      return fallbackText || t(lang, 'end.cause_unknown');
    }
    var p = causeInfo.params || {};
    var resolved = {};
    for (var k in p) {
      if (Object.prototype.hasOwnProperty.call(p, k)) {
        resolved[k] = p[k];
      }
    }
    if (p.monsterKind) {
      resolved.monster = resolveMonsterName(lang, p.monsterKind, p.bossIndex, p.monsterFallback);
    }
    if (p.targetKind) {
      resolved.target = resolveMonsterName(lang, p.targetKind, p.targetBossIndex, p.targetFallback);
    }
    return t(lang, causeInfo.key, resolved);
  }

  function resolveLogEntry(lang, entry) {
    if (!entry) return '';
    if (!entry.key) return entry.text || '';
    var p = entry.params || {};
    var resolved = {};
    for (var k in p) {
      if (Object.prototype.hasOwnProperty.call(p, k)) {
        resolved[k] = p[k];
      }
    }

    if (typeof p.villageIndex === 'number') {
      resolved.village = t(lang, 'contract.village.' + p.villageIndex);
    }
    if (typeof p.employerIndex === 'number') {
      resolved.employer = t(lang, 'contract.employer.' + p.employerIndex);
    }
    if (p.monsterKind) {
      resolved.monster = resolveMonsterName(lang, p.monsterKind, p.bossIndex, p.monsterFallback);
    }
    if (p.targetKind) {
      resolved.target = resolveMonsterName(lang, p.targetKind, p.targetBossIndex, p.targetFallback);
    }
    if (p.bladeKey) {
      resolved.blade = t(lang, 'blade.' + p.bladeKey);
      resolved.bladeCap = t(lang, 'blade.' + p.bladeKey + '_cap');
      resolved.bladeDesc = t(lang, 'blade.' + p.bladeKey + '_desc');
    }
    if (p.itemKey) {
      resolved.item = t(lang, 'item.' + p.itemKey + '.name');
    }
    if (p.gearId) {
      resolved.gear = t(lang, 'gear.' + p.gearId + '.name');
      resolved.summary = t(lang, 'gear.' + p.gearId + '.summary');
    }
    if (p.perkId) {
      resolved.perk = t(lang, 'perk.' + p.perkId + '.name');
      resolved.summary = t(lang, 'perk.' + p.perkId + '.summary');
    }
    if (p.boltType) {
      resolved.boltName = t(lang, 'bolt.' + p.boltType + '.name');
    }
    if (p.shopItemId) {
      resolved.shopItem = t(lang, 'shop.' + p.shopItemId + '.name');
    }
    if (p.causeInfo) {
      resolved.cause = resolveCauseOfDeath(lang, p.causeInfo, p.causeFallback);
    }

    return t(lang, entry.key, resolved);
  }

  function resolveGear(lang, gearId) {
    return {
      name: t(lang, 'gear.' + gearId + '.name'),
      summary: t(lang, 'gear.' + gearId + '.summary')
    };
  }

  function resolvePerk(lang, perkId) {
    return {
      name: t(lang, 'perk.' + perkId + '.name'),
      tag: t(lang, 'perk.' + perkId + '.tag'),
      summary: t(lang, 'perk.' + perkId + '.summary')
    };
  }

  function parseQueryLang(search) {
    if (!search || typeof search !== 'string') return null;
    var clean = search.charAt(0) === '?' ? search.slice(1) : search;
    var parts = clean.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (kv[0] && kv[0].toLowerCase() === 'lang' && kv[1]) {
        var val = decodeURIComponent(kv[1]).toLowerCase();
        if (val === 'ko' || val === 'en') return val;
      }
    }
    return null;
  }

  function safeLocalStorage() {
    try {
      if (typeof root !== 'undefined' && root.localStorage) {
        return root.localStorage;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  function detectInitialLanguage(options) {
    options = options || {};
    var search =
      options.search !== undefined
        ? options.search
        : typeof root !== 'undefined' && root.location
          ? root.location.search
          : '';
    var urlLang = parseQueryLang(search);
    if (urlLang) return urlLang;

    var store = options.storage !== undefined ? options.storage : safeLocalStorage();
    if (store) {
      try {
        var saved = store.getItem(LANG_STORAGE_KEY);
        if (saved === 'ko' || saved === 'en') return saved;
      } catch (err) {
        // Ignore storage errors
      }
    }

    var navLang =
      options.navigatorLanguage !== undefined
        ? options.navigatorLanguage
        : typeof root !== 'undefined' && root.navigator
          ? root.navigator.language || root.navigator.userLanguage || ''
          : '';
    if (String(navLang).toLowerCase().indexOf('ko') === 0) {
      return 'ko';
    }
    return 'en';
  }

  function saveLanguage(lang, storageOverride) {
    var code = normalizeLang(lang);
    var store = storageOverride !== undefined ? storageOverride : safeLocalStorage();
    if (!store) return false;
    try {
      store.setItem(LANG_STORAGE_KEY, code);
      return true;
    } catch (err) {
      return false;
    }
  }

  function extractPlaceholders(str) {
    var seen = {};
    var list = [];
    String(str).replace(/\{([a-zA-Z0-9_]+)(?:\|[^}]+)?\}/g, function (_, name) {
      if (!seen[name]) {
        seen[name] = true;
        list.push(name);
      }
      return '';
    });
    list.sort();
    return list;
  }

  NS.I18n = {
    LANG_STORAGE_KEY: LANG_STORAGE_KEY,
    STRINGS: STRINGS,
    BOSS_EN_TO_INDEX: BOSS_EN_TO_INDEX,
    analyzeEnding: analyzeEnding,
    pickParticle: pickParticle,
    withParticle: withParticle,
    t: t,
    resolveMonsterName: resolveMonsterName,
    resolveContract: resolveContract,
    resolveCauseOfDeath: resolveCauseOfDeath,
    resolveLogEntry: resolveLogEntry,
    resolveGear: resolveGear,
    resolvePerk: resolvePerk,
    detectInitialLanguage: detectInitialLanguage,
    saveLanguage: saveLanguage,
    extractPlaceholders: extractPlaceholders
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.I18n;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
