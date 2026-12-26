(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  var GAME_TITLE = 'ASH & BOGIRON';
  var GAME_SUBTITLE = 'A Condemned Prisoner\'s Pardon Deal';

  var VILLAGES = [
    'Siltford',
    'Krukovo',
    'Vranja Hollow',
    'Cinderbrook',
    'Toadhollow',
    'Borshchiv Fen',
    'Mirewatch',
    'Rye-End',
    'Sootmill',
    'Brambleford'
  ];

  var EMPLOYERS = [
    'Alderman Branko',
    'Widow Marfa',
    'Miller Olek',
    'Swineherd Dobro',
    'Sexton Vasek',
    'Tanner Zora',
    'Gravedigger Toma',
    'Beekeeper Lida'
  ];

  var RUINS = [
    'the Sunken Granary',
    'the Drowned Abbey',
    'the Salt-Mine Ossuary',
    'the Weeping Barrow',
    'the Half-Swallowed Watchtower',
    'the Peat-Cellars of Old Kruk',
    'the Collapsed Tollhouse'
  ];

  var BOSS_NAMES = [
    'Old Snag-Crown',
    'Grandfather Bramble',
    'The Moss-Horned Bailiff',
    'The Briar-Husk',
    'The Root-Taxman',
    'The Hollow-Antler'
  ];

  var HOOKS = [
    'Three tax-collectors went into {ruin} and returned as mulch. The village offers a pardon and coin to whatever wretch crawls out of the cells below and clears the mess.',
    'The millwheel jammed on a drowned choir and the fog knocks politely at dusk. Since you already broke your shackles beneath {ruin}, deliver an eviction notice in silver and earn your pardon.',
    'Cattle refuse the pasture, the sexton refuses to bless the well, and {employer} refuses to unseal a pardon upfront. Five floors down, {boss} is collecting rent—go settle it.',
    'Every candle in {village} burns green whenever the wind blows from {ruin}. The gallows can wait if you slay {boss} before the parish runs out of tallow and patience.',
    '{employer} offered a pardon, silver, dry socks, and a loaf that does not move on its own. You broke out in sackcloth and broken iron—you are here for the pardon and the silver.'
  ];

  var REWARDS = [
    '30 chipped groats & a jar of pickled garlic',
    '55 silver-washed coins & one uncursed turnip',
    '38 groats, half a smoked goose & dry wool socks',
    '60 groats (minus the wooden bridge toll)',
    '48 groats & a tallow candle that stays lit in rain'
  ];

  var REWARD_COINS = [30, 55, 38, 60, 48];
  // What comes with the coins at the first village. Fewer coins, better gift: each contract is
  // worth about 60 coins at shop prices, so rerolling is a choice and not a hunt for the biggest number.
  var REWARD_GIFTS = [{ armor: 1 }, { maxHp: 2 }, { maxHp: 6 }, null, { vision: 1 }];

  var AREAS = [
    {
      id: 'bog_ruins',
      index: 0,
      firstFloor: 1,
      lastFloor: 5,
      bossKind: 'boss',
      unlockId: 'antler_charm'
    },
    {
      id: 'drowned_marsh',
      index: 1,
      firstFloor: 6,
      lastFloor: 9,
      bossKind: 'ferryman',
      bossCoins: 60,
      unlockId: 'lantern_glass'
    },
    {
      id: 'ash_forest',
      index: 2,
      firstFloor: 10,
      lastFloor: 12,
      bossKind: 'smith',
      bossCoins: 80,
      unlockId: null,
      finalVictory: true
    }
  ];

  // Act IV lies under the forge. It belongs to a run only once its trapdoor is open (engine.getAreas)
  var HOUSE_AREA = {
    id: 'counting_house',
    index: 3,
    firstFloor: 13,
    lastFloor: 15,
    bossKind: 'bailiff',
    bossCoins: 120, // the Smith's 80 and the Bailiff's own purse
    unlockId: null,
    finalVictory: true
  };
  var ALL_AREAS = AREAS.concat([HOUSE_AREA]);

  var SHOP = [
    {
      id: 'inn_rest',
      place: 'inn',
      price: 0,
      maxPerRun: null,
      effect: { rest: true }
    },
    {
      id: 'steel_edge',
      place: 'smith',
      price: 35,
      maxPerRun: 2,
      upgradeKey: 'steel',
      effect: { steelDamage: 2 }
    },
    {
      id: 'silver_edge',
      place: 'smith',
      price: 35,
      maxPerRun: 2,
      upgradeKey: 'silver',
      effect: { silverDamage: 2 }
    },
    {
      id: 'armour_plate',
      place: 'smith',
      price: 30,
      maxPerRun: 1,
      upgradeKey: 'armor',
      effect: { armor: 1 }
    },
    {
      id: 'crossbow_prod',
      place: 'smith',
      price: 30,
      maxPerRun: 1,
      upgradeKey: 'crossbow',
      effect: { crossbowDamage: 3 }
    },
    {
      id: 'antler_charm',
      place: 'smith',
      price: 30,
      maxPerRun: 1,
      upgradeKey: 'antler_charm',
      requiresUnlock: 'antler_charm',
      effect: { maxHp: 8, heal: 8 }
    },
    {
      id: 'lantern_glass',
      place: 'smith',
      price: 30,
      maxPerRun: 1,
      upgradeKey: 'lantern_glass',
      requiresUnlock: 'lantern_glass',
      effect: { fireDamage: 3 }
    },
    {
      id: 'shop_potion',
      place: 'herbalist',
      price: 10,
      maxPerRun: null,
      effect: { potions: 1 }
    },
    {
      id: 'shop_fire_bolts',
      place: 'herbalist',
      price: 15,
      maxPerRun: null,
      carryLimit: 9,
      boltType: 'fire',
      effect: { boltsFire: 3 }
    },
    {
      id: 'shop_barbed_bolts',
      place: 'herbalist',
      price: 12,
      maxPerRun: null,
      carryLimit: 9,
      boltType: 'barbed',
      effect: { boltsBarbed: 2 }
    }
  ];

  var FLOOR_NOTES = [
    'Floor 1: Mud-slick flagstones and the smell of wet birch bark.',
    'Floor 2: Candle-wax crusts the alcoves. Something drags its heels nearby.',
    'Floor 3: Cold drafts carry bog-water and the scrape of talons on slate.',
    'Floor 4: Thick pale roots split the masonry. The air tastes of copper.',
    'Floor 5: The Heart-Cellar. Twisted boughs crown the gloom—the contract ends here.',
    'Floor 6: The Drowned Marsh. Tall reeds hem in black water and sour green vapour.',
    'Floor 7: Rotted causeway posts lean in the mire. Green gas pools in the hollows.',
    'Floor 8: The far marsh road. Through the reed-fog, a distant iron bell tolls.',
    'Floor 9: The Ferry Crossing. Mooring posts jut from black channels where an iron bell waits.',
    'Floor 10: The Ash Forest. Charred trunks stand over knee-high dry grass; grey embers drift in the dusk.',
    'Floor 11: Deeper into the burn. Fresh boot-prints cross the ash—the crown\'s bounty hunters are out.',
    'Floor 12: The Forge Clearing. Four water troughs ring a glowing anvil where the Shackle Smith waits.',
    'Floor 13: The Filing Vaults. Every village, every tree, and every unpaid ferry ride sits here in triplicate.',
    'Floor 14: The Wax Foundry. A chute from the bog feeds iron filings straight into the boiling black tallow. Somebody borrowed the seal without reading the post.',
    'Floor 15: The Audit Desk. One candle, one desk, one chair, and three hundred villages in four stacks.'
  ];

  // Tunable Ash Forest & Shackle Smith numbers (all in one place)
  var FOREST_CONFIG = {
    grassMinRatio: 0.30,
    grassMaxRatio: 0.40,
    grassPatchMin: 8,
    grassPatchMax: 30,
    grassClearRadius: 2,
    fireBurnTurns: 2,
    firePlayerDamage: 9,
    fireMonsterDamage: 9,
    veteranHpBonus: 10,
    veteranAtkBonus: 3,
    veteranXpMult: 3,
    veteranMaxWolves: 2,
    veteranMaxWraiths: 2,
    floor10Monsters: 8,
    floor11Monsters: 10,
    minMonsterStartDist: 7,
    houndTrailRange: 6,
    houndTrailCooldown: 4,
    bountyAimMinRange: 2,
    bountyAimMaxRange: 6,
    bountyBoltDamage: 18,
    bountyKnifeDamage: 7,
    cinderReviveTurns: 5,
    smithSlamRange: 4,
    smithSlamDamage: 20,
    smithSlamWindup: 2,
    smithSlamCooldownP1: 4,
    smithSlamCooldownP2: 3,
    smithShackleMinRange: 3,
    smithShackleMaxRange: 6,
    smithShackleDamage: 8,
    smithShackleRootTurns: 1,
    smithShackleCooldown: 5,
    smithCooledTurnsP1: 8,
    smithCooledTurnsP2: 6,
    smithCooledBonusDamage: 3,
    smithStunActions: 2,
    troughCount: 4,
    troughMinDist: 5,
    troughRefillTurns: 14,
    cisternWetTurns: 3
  };

  var MONSTERS = {
    drowned: {
      kind: 'drowned',
      name: 'Drowned One',
      category: 'cursed',
      glyph: 'D',
      hp: 18,
      atk: 9,
      speed: 50,
      xp: 18,
      desc: 'Slow mire-corpse. Acts every second turn, hits hard, hunts in groups.'
    },
    wolf: {
      kind: 'wolf',
      name: 'Mire Wolf',
      category: 'beast',
      glyph: 'W',
      hp: 11,
      atk: 5,
      speed: 150,
      xp: 14,
      fleeThreshold: 0.4,
      desc: 'Fast bog-hound. Flanks in packs and bolts when badly hurt.'
    },
    wraith: {
      kind: 'wraith',
      name: 'Tallow Wraith',
      category: 'cursed',
      glyph: 'R',
      hp: 13,
      atk: 7,
      speed: 100,
      xp: 22,
      phaseWalls: true,
      intangibleTurns: 2,
      desc: 'Drifts straight through stone walls. Turns briefly intangible after taking a hit.'
    },
    slinger: {
      kind: 'slinger',
      name: 'Bog Slinger',
      category: 'beast',
      glyph: 'S',
      hp: 12,
      atk: 6,
      weakAtk: 3,
      speed: 100,
      xp: 18,
      aimRange: 6,
      aimCooldown: 3,
      desc: 'Bog-stalker with a sling. Keeps distance, aims a clear line, then hurls a heavy stone.'
    },
    boss: {
      kind: 'boss',
      name: 'Old Snag-Crown',
      category: 'cursed',
      glyph: 'B',
      hp: 90,
      atk: 11,
      speed: 100,
      xp: 120,
      isBoss: true,
      rootDamage: 9,
      rootDuration: 2,
      rootCooldown: 4,
      summonCooldown: 6,
      maxMinions: 2,
      desc: 'Ancient forest spirit. Summons wolves and snares prey with a one-turn root tremor.'
    },
    leech: {
      kind: 'leech',
      name: 'Leech',
      category: 'beast',
      glyph: 'L',
      hp: 28,
      atk: 10,
      speed: 75,
      waterSpeed: 200,
      drySpeed: 75,
      drainDamage: 8,
      latchCooldown: 3,
      xp: 36,
      desc: 'Fast near deep water, sluggish on dry ground. Bites latch on to drain and heal until broken.'
    },
    toad: {
      kind: 'toad',
      name: 'Bloat Toad',
      category: 'beast',
      glyph: 'T',
      hp: 36,
      atk: 14,
      speed: 100,
      xp: 46,
      tongueMinRange: 2,
      tongueMaxRange: 4,
      tongueDamage: 7,
      tongueCooldown: 4,
      desc: 'Aims a tongue along a line (2–4 tiles) to yank prey close; heavy melee hits need a turn to recover.'
    },
    wisp: {
      kind: 'wisp',
      name: 'Marsh Wisp',
      category: 'cursed',
      glyph: 'F',
      hp: 22,
      atk: 10,
      weakAtk: 6,
      speed: 100,
      xp: 46,
      burstRange: 6,
      burstDamage: 11,
      burstCooldown: 3,
      desc: 'Floats over water at 3–5 tiles and marks a 3×3 blast that detonates next turn and lights gas.'
    },
    ferryman: {
      kind: 'ferryman',
      name: 'The Ferryman',
      category: 'cursed',
      glyph: 'N',
      hp: 150,
      atk: 15,
      speed: 100,
      xp: 200,
      isBoss: true,
      hookMinRange: 2,
      hookMaxRange: 7,
      hookDamage: 14,
      hookCooldownP1: 4,
      hookCooldownP2: 3,
      stuckTurns: 2,
      shoveDistance: 3,
      shoveCooldown: 6,
      bellCooldown: 7,
      maxSummons: 2,
      floodCooldown: 6,
      floodCountdown: 2,
      maxGasClouds: 3,
      desc: 'Cursed marsh-keeper. Casts an iron hook along a straight line—lure it onto a mooring post to leave him stuck and vulnerable.'
    },
    hound: {
      kind: 'hound',
      name: 'Ember Hound',
      category: 'beast',
      glyph: 'H',
      hp: 36,
      atk: 16,
      speed: 75,
      xp: 50,
      fireImmune: true,
      trailRange: FOREST_CONFIG.houndTrailRange,
      trailCooldown: FOREST_CONFIG.houndTrailCooldown,
      desc: 'Char-coated hunting hound. Immune to fire; lights dry grass behind it while chasing and where it dies.'
    },
    bounty: {
      kind: 'bounty',
      name: 'Bounty Hunter',
      category: 'human',
      glyph: 'U',
      hp: 32,
      atk: 10,
      weakAtk: FOREST_CONFIG.bountyKnifeDamage,
      boltDamage: FOREST_CONFIG.bountyBoltDamage,
      speed: 100,
      xp: 55,
      aimMinRange: FOREST_CONFIG.bountyAimMinRange,
      aimRange: FOREST_CONFIG.bountyAimMaxRange,
      desc: 'Crown-paid tracker. Keeps distance, aims a straight fire bolt that lights grass, then pauses to reload. Avoids fire.'
    },
    // look: letter badge, its colours, the edge arrow, and the picture that stands in until its own is there
    // keep: its own fields that go into a save
    captain: {
      kind: 'captain',
      name: 'The Captain',
      category: 'human',
      glyph: 'C',
      hp: 85,
      atk: 15,
      speed: 100,
      xp: 90,
      keep: ['order', 'orderCooldown', 'lastOrder', 'greeted'],
      look: { bg: '#3a2408', fg: '#ffd98a', arrow: '#ffb347', standIn: 'bounty' },
      desc: 'Leads the hunters. Calls an order one turn before it is carried out; a blow cuts it short.'
    },
    copyist: {
      kind: 'copyist',
      name: 'Copyist',
      category: 'cursed',
      glyph: 'Y',
      hp: 24,
      atk: 11,
      speed: 100,
      xp: 45,
      keep: ['order', 'sealCooldown'],
      look: { bg: '#2c2a22', fg: '#e8dcb0', arrow: '#d8c68a', standIn: 'wraith' },
      desc: 'Backline clerk. Keeps away and stamps a wax seal on an ally one turn after raising the stamp; a blow cuts it short.'
    },
    pressman: {
      kind: 'pressman',
      name: 'Pressman',
      category: 'human',
      glyph: 'P',
      hp: 42,
      atk: 18,
      slamDamage: 22,
      speed: 100,
      xp: 60,
      keep: ['slamCooldown'],
      look: { bg: '#2a1c18', fg: '#f0b48a', arrow: '#e08a5a', standIn: 'bounty' },
      desc: 'Sturdy enforcer with an iron hand-stamp. Marks one tile, slams it a turn later and leaves an ink spill.'
    },
    seal_bearer: {
      kind: 'seal_bearer',
      name: 'Seal-Bearer',
      category: 'human',
      glyph: 'E',
      hp: 44,
      atk: 19,
      splashDamage: 17,
      speed: 75,
      xp: 65,
      keep: ['slamCooldown'],
      look: { bg: '#1c1014', fg: '#ff9a8a', arrow: '#d8584a', standIn: 'drowned' },
      desc: 'Slow ward in iron-black wax, two layers thick. Silver cracks it and fire melts it; then steel bites. Splashes hot wax that roots.'
    },
    bailiff: {
      kind: 'bailiff',
      name: 'Guardroom Bailiff',
      category: 'human',
      glyph: 'J',
      hp: 230,
      atk: 22,
      stampDamage: 23,
      boltDamage: 10,
      candleDamage: 17,
      speed: 100,
      xp: 300,
      isBoss: true,
      keep: ['stampCooldown', 'boltCooldown', 'candleCooldown', 'refileCooldown', 'clerks'],
      look: { bg: '#2a1a0c', fg: '#ffd98a', arrow: '#ffb347', standIn: 'smith_cool' },
      desc: 'Keeps the stamp and both sides of the ledger. His wax seal comes back while a stack of duplicates still stands: burn them.'
    },
    cinder: {
      kind: 'cinder',
      name: 'Ash Ghost',
      category: 'cursed',
      glyph: 'G',
      hp: 32,
      atk: 17,
      speed: 100,
      xp: 55,
      reviveTurns: FOREST_CONFIG.cinderReviveTurns,
      desc: 'Restless burned spirit. Unless slain by fire, collapses into an ash pile and rises once after 5 turns; step on or burn the pile to scatter it.'
    },
    smith: {
      kind: 'smith',
      name: 'Shackle Smith',
      category: 'cursed',
      glyph: 'M',
      hp: 230,
      atk: 19,
      speed: 100,
      xp: 250,
      isBoss: true,
      slamRange: FOREST_CONFIG.smithSlamRange,
      slamDamage: FOREST_CONFIG.smithSlamDamage,
      slamCooldownP1: FOREST_CONFIG.smithSlamCooldownP1,
      slamCooldownP2: FOREST_CONFIG.smithSlamCooldownP2,
      shackleMinRange: FOREST_CONFIG.smithShackleMinRange,
      shackleMaxRange: FOREST_CONFIG.smithShackleMaxRange,
      shackleDamage: FOREST_CONFIG.smithShackleDamage,
      shackleRootTurns: FOREST_CONFIG.smithShackleRootTurns,
      shackleCooldown: FOREST_CONFIG.smithShackleCooldown,
      cooledTurnsP1: FOREST_CONFIG.smithCooledTurnsP1,
      cooledTurnsP2: FOREST_CONFIG.smithCooledTurnsP2,
      cooledBonusDamage: FOREST_CONFIG.smithCooledBonusDamage,
      stunActions: FOREST_CONFIG.smithStunActions,
      desc: 'Forged every shackle in the province. White-hot at start (Silver cuts, half damage, fire-immune); lure his hammer slam onto a full water trough to cool and stun him (Steel cuts, full damage +3).'
    }
  };

  var PERKS = [
    {
      id: 'iron_stomach',
      name: 'Iron Stomach',
      tag: 'TOX',
      summary: '+25 max toxicity; toxicity fades 2 faster per turn.'
    },
    {
      id: 'keen_edge',
      name: 'Bogiron Edge',
      tag: 'ATK',
      summary: '+2 melee damage with both steel and silver blades.'
    },
    {
      id: 'hearthblood',
      name: 'Hearthblood',
      tag: 'STA',
      summary: '+4 max stamina; waiting restores +1 extra stamina.'
    },
    {
      id: 'thick_cloak',
      name: 'Tarred Wool Cloak',
      tag: 'ARM',
      summary: '+2 armor, reducing all incoming damage (min 1).'
    },
    {
      id: 'deep_draughts',
      name: 'Clean Alembic',
      tag: 'POT',
      summary: 'Potions heal +8 extra HP and add 8 less toxicity.'
    },
    {
      id: 'alchemist_rag',
      name: 'Tallow-Soaked Rag',
      tag: 'OIL',
      summary: 'Oils last +4 extra hits and add +2 extra oil damage.'
    },
    {
      id: 'scorching_gale',
      name: 'Bellows Breath',
      tag: 'FIR',
      summary: 'Fire spell reaches 2 tiles farther and deals +3 damage.'
    },
    {
      id: 'wildfire_sweep',
      name: 'Wildfire Sweep',
      tag: 'FIR',
      summary: 'Fire widens to 3 tiles at range 1 and 5 tiles beyond.'
    },
    {
      id: 'bogstrider',
      name: 'Bogstrider',
      tag: 'VIT',
      summary: '+12 max HP (heal 12 now); roots end 1 turn sooner.'
    },
    {
      id: 'steady_hands',
      name: 'Steady Hands',
      tag: 'BOW',
      summary: 'Crossbow +4 damage, +1 range, and bolts survive 75% of the time.'
    },
    {
      id: 'pitch_heart',
      name: 'Pitch Heart',
      tag: 'FIR',
      minFloor: 6,
      summary: 'Fire skill also sets hit targets burning for 2 turns.'
    },
    {
      id: 'headsman',
      name: 'Headsman',
      tag: 'ATK',
      minFloor: 6,
      summary: '+5 melee damage against monsters below half health.'
    },
    {
      id: 'stubborn',
      name: 'Stubborn',
      tag: 'VIT',
      minFloor: 6,
      summary: 'Once per floor, a killing blow leaves you at 1 HP and heals 10.'
    },
    {
      id: 'ember_mark',
      name: 'Ember Mark',
      tag: 'FIR',
      requiresUnlock: 'perk_ember_mark',
      markTurns: 3,
      bonusDamage: 7,
      summary: 'Fire skill marks hit foes for 3 turns; the next melee or bolt hit deals +7 and consumes the mark.'
    },
    {
      id: 'turning_blade',
      name: 'Turning Blade',
      tag: 'ATK',
      requiresUnlock: 'perk_turning_blade',
      windowTurns: 2,
      bonusDamage: 7,
      summary: 'The first melee hit within 2 turns after swapping blades deals +7 damage.'
    },
    {
      id: 'hunters_rhythm',
      name: 'Hunter\'s Rhythm',
      tag: 'BOW',
      requiresUnlock: 'perk_hunters_rhythm',
      boltDamage: 3,
      summary: 'Crossbow +3 damage; killing an enemy with a bolt reloads it for free if a bolt is left.'
    }
  ];

  var GEAR = [
    {
      id: 'boarhide_vest',
      name: 'Boarhide Brigandine',
      slot: 'Chest',
      slotKey: 'chest',
      glyph: 'A',
      summary: '+1 Armor, +6 Max HP.',
      effects: { armor: 1, maxHp: 6 }
    },
    {
      id: 'salt_charm',
      name: 'Salt-Woven Charm',
      slot: 'Charm',
      slotKey: 'charm',
      glyph: 'C',
      summary: '-10 toxicity per potion, +1 toxicity fade/turn.',
      effects: { potionToxReduction: 10, toxDecay: 1 }
    },
    {
      id: 'flint_ring',
      name: 'Flint-Spark Ring',
      slot: 'Ring',
      slotKey: 'ring',
      glyph: 'G',
      summary: 'Fire costs 2 less stamina and deals +2 damage.',
      effects: { fireCostReduction: 2, fireDamageBonus: 2 }
    },
    {
      id: 'whetstone_gloves',
      name: 'Whetstone Gloves',
      slot: 'Hands',
      slotKey: 'hands',
      glyph: 'H',
      summary: '+2 melee damage with steel and silver blades.',
      effects: { meleeDamage: 2 }
    },
    {
      id: 'bog_boots',
      name: 'Bog-Treader Boots',
      slot: 'Feet',
      slotKey: 'feet',
      glyph: 'T',
      summary: '15% chance to dodge melee blows; -1 root duration.',
      effects: { dodgeChance: 0.15, rootReduction: 1 }
    },
    {
      id: 'silver_medallion',
      name: 'Silver-Etched Locket',
      slot: 'Neck',
      slotKey: 'neck',
      glyph: 'L',
      summary: '+1 torchlight vision radius; +3 damage vs cursed.',
      effects: { visionBonus: 1, cursedDamageBonus: 3 }
    },
    {
      id: 'waders',
      name: 'Eel-Skin Waders',
      slot: 'Legs',
      slotKey: 'legs',
      glyph: 'W',
      marshOnly: true,
      summary: 'Steps into deep water cost one turn instead of two.',
      effects: { waterStepNormal: true }
    },
    {
      id: 'beaked_mask',
      name: 'Beaked Mask',
      slot: 'Face',
      slotKey: 'face',
      glyph: 'M',
      marshOnly: true,
      summary: 'Gas explosions and wisp bursts hurt you half as much (rounded up).',
      effects: { marshBlastHalf: true }
    },
    {
      id: 'bog_lantern',
      name: 'Bog Lantern',
      slot: 'Belt',
      slotKey: 'belt',
      glyph: 'N',
      marshOnly: true,
      summary: '+1 vision radius and +8 max HP (heal 8 now).',
      effects: { visionBonus: 1, maxHp: 8 }
    },
    {
      id: 'ash_cloak',
      name: 'Ashwool Cloak',
      slot: 'Back',
      slotKey: 'back',
      glyph: 'K',
      forestOnly: true,
      summary: 'Burning ground hurts half (rounded up); +1 Armor.',
      effects: { armor: 1, groundFireHalf: true }
    },
    {
      id: 'quenched_tongs',
      name: 'Quenched Tongs',
      slot: 'Tool',
      slotKey: 'tool',
      glyph: 'Q',
      forestOnly: true,
      summary: 'Swapping blades restores +1 stamina and adds +4 melee damage (2t).',
      effects: { swapMeleeBonus: 4, swapStamina: 1 }
    },
    {
      id: 'charcoal_ward',
      name: 'Charcoal Ward',
      slot: 'Ward',
      slotKey: 'ward',
      glyph: 'V',
      forestOnly: true,
      summary: '+1 Armor; stepping onto freshly extinguished ash restores +1 stamina (once per tile).',
      effects: { armor: 1, ashSteppingStamina: 1 }
    },
    // Act IV. What each does is in office.js
    {
      id: 'red_ink_pin',
      name: 'Red-Ink Ledger Pin',
      slot: 'Badge',
      slotKey: 'badge',
      glyph: 'P',
      officeOnly: true,
      summary: '+3 damage to anyone behind a wax seal.',
      effects: {}
    },
    {
      id: 'dry_sleeve',
      name: 'Dry Linen Sleeve',
      slot: 'Badge',
      slotKey: 'badge',
      glyph: 'S',
      officeOnly: true,
      summary: '+6 Max HP; the first ink spill on each floor does not slow you.',
      effects: { maxHp: 6 }
    },
    {
      id: 'wax_scraper',
      name: 'Wax-Scraper Blade',
      slot: 'Heirloom',
      slotKey: 'heirloom',
      glyph: 'W',
      officeOnly: true,
      summary: 'Silver strikes strip one more layer of wax.',
      effects: {}
    },
    {
      id: 'brass_token',
      name: 'Ferryman\'s Brass Token',
      slot: 'Heirloom',
      slotKey: 'heirloom',
      glyph: 'O',
      officeOnly: true,
      summary: 'Once per floor it pays off a root or an ink spill for you.',
      effects: {}
    },
    {
      id: 'smith_file',
      name: 'Village Smith\'s Marked File',
      slot: 'Heirloom',
      slotKey: 'heirloom',
      glyph: 'F',
      officeOnly: true,
      summary: 'The first steel strike after a wax seal breaks makes the enemy lose a turn.',
      effects: {}
    }
  ];

  function generateContract(rng) {
    // Keep exact RNG call order and ranges identical to v1 so seeds produce the exact same contracts & maps.
    var villageIndex = rng.int(0, VILLAGES.length - 1);
    var employerIndex = rng.int(0, EMPLOYERS.length - 1);
    var ruinIndex = rng.int(0, RUINS.length - 1);
    var bossIndex = rng.int(0, BOSS_NAMES.length - 1);
    var rewardIndex = rng.int(0, REWARDS.length - 1);
    var hookIndex = rng.int(0, HOOKS.length - 1);

    var village = VILLAGES[villageIndex];
    var employer = EMPLOYERS[employerIndex];
    var ruin = RUINS[ruinIndex];
    var bossName = BOSS_NAMES[bossIndex];
    var reward = REWARDS[rewardIndex];
    var hookTemplate = HOOKS[hookIndex];
    var hook = hookTemplate
      .replace(/\{village\}/g, village)
      .replace(/\{employer\}/g, employer)
      .replace(/\{ruin\}/g, ruin)
      .replace(/\{boss\}/g, bossName);

    return {
      villageIndex: villageIndex,
      employerIndex: employerIndex,
      ruinIndex: ruinIndex,
      bossIndex: bossIndex,
      rewardIndex: rewardIndex,
      hookIndex: hookIndex,
      village: village,
      employer: employer,
      ruin: ruin,
      bossName: bossName,
      reward: reward,
      rewardCoins: REWARD_COINS[rewardIndex] || 0,
      summary: hook,
      title: 'Notice from ' + village
    };
  }

  function getAreaByIndex(index, areasList) {
    var list = areasList && areasList.length ? areasList : ALL_AREAS;
    if (typeof index !== 'number' || index < 0 || index >= list.length) return null;
    return list[index];
  }

  function getAreaForFloor(floor, areasList) {
    var list = areasList && areasList.length ? areasList : ALL_AREAS;
    for (var i = 0; i < list.length; i++) {
      if (floor >= list[i].firstFloor && floor <= list[i].lastFloor) {
        return list[i];
      }
    }
    return list[0] || null;
  }

  function getMaxFloor(areasList) {
    var list = areasList && areasList.length ? areasList : AREAS;
    if (list.length === 0) return 5;
    return list[list.length - 1].lastFloor;
  }

  function getShopItemById(id) {
    for (var i = 0; i < SHOP.length; i++) {
      if (SHOP[i].id === id) return SHOP[i];
    }
    return null;
  }

  function getGearById(id) {
    for (var i = 0; i < GEAR.length; i++) {
      if (GEAR[i].id === id) return GEAR[i];
    }
    return null;
  }

  function getPerkById(id) {
    for (var i = 0; i < PERKS.length; i++) {
      if (PERKS[i].id === id) return PERKS[i];
    }
    return null;
  }

  NS.Content = {
    GAME_TITLE: GAME_TITLE,
    GAME_SUBTITLE: GAME_SUBTITLE,
    REWARD_COINS: REWARD_COINS,
    REWARD_GIFTS: REWARD_GIFTS,
    AREAS: AREAS,
    HOUSE_AREA: HOUSE_AREA,
    ALL_AREAS: ALL_AREAS,
    SHOP: SHOP,
    FLOOR_NOTES: FLOOR_NOTES,
    FOREST_CONFIG: FOREST_CONFIG,
    MONSTERS: MONSTERS,
    PERKS: PERKS,
    GEAR: GEAR,
    generateContract: generateContract,
    getAreaByIndex: getAreaByIndex,
    getAreaForFloor: getAreaForFloor,
    getMaxFloor: getMaxFloor,
    getShopItemById: getShopItemById,
    getGearById: getGearById,
    getPerkById: getPerkById
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Content;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
