(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var FOV = NS.FOV || (typeof require === 'function' ? require('./fov.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var MarshRules = NS.MarshRules || (typeof require === 'function' ? require('./marsh-rules.js') : null);
  var Ferryman = NS.Ferryman || (typeof require === 'function' ? require('./ferryman.js') : null);
  var Forest = NS.Forest || (typeof require === 'function' ? require('./forest.js') : null);
  var ForestRules = NS.ForestRules || (typeof require === 'function' ? require('./forest-rules.js') : null);
  var Smith = NS.Smith || (typeof require === 'function' ? require('./smith.js') : null);
  var Progress = NS.Progress || (typeof require === 'function' ? require('./progress.js') : null);
  var Waypoint = NS.Waypoint || (typeof require === 'function' ? require('./waypoint.js') : null);
  var Route = NS.Route || (typeof require === 'function' ? require('./route.js') : null);
  var Packs = NS.Packs || (typeof require === 'function' ? require('./packs.js') : null);
  var Skills = NS.Skills || (typeof require === 'function' ? require('./skills.js') : null);
  var Curses = NS.Curses || (typeof require === 'function' ? require('./curses.js') : null);
  var Passives = NS.Passives || (typeof require === 'function' ? require('./passives.js') : null);
  var Elites = NS.Elites || (typeof require === 'function' ? require('./elites.js') : null);
  var Shrine2 = NS.Shrine2 || (typeof require === 'function' ? require('./shrine2.js') : null);
  var Strongroom = NS.Strongroom || (typeof require === 'function' ? require('./strongroom.js') : null);
  var Props = NS.Props || (typeof require === 'function' ? require('./props.js') : null);
  var Sites = NS.Sites || (typeof require === 'function' ? require('./sites.js') : null);
  var Themes = NS.Themes || (typeof require === 'function' ? require('./themes.js') : null);
  if (!NS.Curios && typeof require === 'function') require('./curios.js');
  var Camp = NS.Camp || (typeof require === 'function' ? require('./camp.js') : null);
  var Office = NS.Office || (typeof require === 'function' ? require('./office.js') : null);
  var Bailiff = NS.Bailiff || (typeof require === 'function' ? require('./bailiff.js') : null);
  var Ledger = NS.Ledger || (typeof require === 'function' ? require('./ledger.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);

  var MAX_FLOOR = 5;
  var MAX_LOG = 60;
  var MAX_BOLTS = 10;
  var MAX_SPECIAL_BOLTS = 9;
  var BURN_DAMAGE = 3;
  var BURN_TURNS = 3;
  var PIN_TURNS_NORMAL = 2;
  var PIN_TURNS_BOSS = 1;
  var emberPerkDef = Content && Content.getPerkById ? Content.getPerkById('ember_mark') : null;
  var turnPerkDef = Content && Content.getPerkById ? Content.getPerkById('turning_blade') : null;
  var EMBER_MARK_TURNS = emberPerkDef && emberPerkDef.markTurns ? emberPerkDef.markTurns : 3;
  var EMBER_MARK_BONUS = emberPerkDef && emberPerkDef.bonusDamage ? emberPerkDef.bonusDamage : 7;
  var TURNING_BLADE_TURNS = turnPerkDef && turnPerkDef.windowTurns ? turnPerkDef.windowTurns : 2;
  var TURNING_BLADE_BONUS = turnPerkDef && turnPerkDef.bonusDamage ? turnPerkDef.bonusDamage : 7;
  var rhythmPerkDef = Content && Content.getPerkById ? Content.getPerkById('hunters_rhythm') : null;
  var HUNTERS_RHYTHM_BOLT_BONUS = rhythmPerkDef && rhythmPerkDef.boltDamage ? rhythmPerkDef.boltDamage : 3;
  var EVENT_FIRE_AT = 'fire_at';
  var BOLT_ORDER = ['normal', 'fire', 'barbed'];

  function getAreas(state, areasOverride) {
    if (areasOverride && areasOverride.length) return areasOverride;
    if (state && state.areas && state.areas.length) return state.areas;
    // Act IV is part of the run once its trapdoor has been opened
    if (state && state.story && state.story.trapdoor) return Content.ALL_AREAS;
    return Content.AREAS;
  }

  function getCurrentArea(state, areasOverride) {
    var areas = getAreas(state, areasOverride);
    if (state && typeof state.areaIndex === 'number' && areas[state.areaIndex]) {
      var byIdx = areas[state.areaIndex];
      if (!state.floor || (state.floor >= byIdx.firstFloor && state.floor <= byIdx.lastFloor)) {
        return byIdx;
      }
    }
    return Content.getAreaForFloor(state ? state.floor : 1, areas);
  }

  function getBoltCount(player, boltType) {
    if (boltType === 'fire') return player.boltsFire || 0;
    if (boltType === 'barbed') return player.boltsBarbed || 0;
    return player.bolts || 0;
  }

  function setBoltCount(player, boltType, val) {
    var clamped = Math.max(0, val);
    if (boltType === 'fire') {
      player.boltsFire = clamped;
    } else if (boltType === 'barbed') {
      player.boltsBarbed = clamped;
    } else {
      player.bolts = clamped;
    }
  }

  function getBoltMax(boltType) {
    return boltType === 'normal' ? MAX_BOLTS : MAX_SPECIAL_BOLTS;
  }

  function hasAnySpecialBolts(player) {
    return (
      (player.boltsFire || 0) > 0 ||
      (player.boltsBarbed || 0) > 0 ||
      (!!player.crossbowLoaded && !!player.loadedBolt && player.loadedBolt !== 'normal')
    );
  }

  function cycleBoltType(state) {
    if (!state || state.status !== 'playing' || !state.player) {
      return { ok: false, changed: false, selectedBolt: state && state.player ? state.player.selectedBolt || 'normal' : 'normal' };
    }
    var player = state.player;
    var available = [];
    for (var i = 0; i < BOLT_ORDER.length; i++) {
      if (getBoltCount(player, BOLT_ORDER[i]) > 0) {
        available.push(BOLT_ORDER[i]);
      }
    }
    var prev = player.selectedBolt || 'normal';
    if (available.length === 0) {
      player.selectedBolt = 'normal';
      return { ok: false, changed: prev !== 'normal', selectedBolt: 'normal' };
    }
    var idx = available.indexOf(prev);
    var next = idx >= 0 ? available[(idx + 1) % available.length] : available[0];
    player.selectedBolt = next;
    return { ok: true, changed: next !== prev, selectedBolt: next };
  }

  function hasPerk(player, perkId) {
    return player.perks.indexOf(perkId) !== -1;
  }

  function hasGear(player, gearId) {
    return player.gear.indexOf(gearId) !== -1;
  }

  function getStats(player) {
    var armor = player.baseArmor;
    var meleeBonus = 0;
    var cursedBonus = 0;
    var fireDamageBonus = 0;
    var fireCostReduction = 0;
    var fireRange = 3;
    var fireWide = false;
    var potionHeal = 18;
    var potionTox = 35;
    var toxDecay = 3;
    var maxTox = 100;
    var toxThreshold = 60;
    var oilHits = 8;
    var oilDamage = 4;
    var dodgeChance = 0;
    var rootReduction = 0;
    var visionRadius = 6;
    var waitStaminaBonus = 2;
    var crossbowDamage = 9;
    var crossbowRange = 6;
    var boltSurviveChance = 0.5;
    var waterStepNormal = false;
    var marshBlastHalf = false;
    var groundFireHalf = false;
    var swapMeleeBonus = 0;
    var swapStamina = 0;
    var ashSteppingStamina = 0;

    for (var g = 0; g < player.gear.length; g++) {
      var def = Content.getGearById(player.gear[g]);
      if (!def || !def.effects) continue;
      var e = def.effects;
      if (e.armor) armor += e.armor;
      if (e.meleeDamage) meleeBonus += e.meleeDamage;
      if (e.cursedDamageBonus) cursedBonus += e.cursedDamageBonus;
      if (e.fireDamageBonus) fireDamageBonus += e.fireDamageBonus;
      if (e.fireCostReduction) fireCostReduction += e.fireCostReduction;
      if (e.potionToxReduction) potionTox -= e.potionToxReduction;
      if (e.toxDecay) toxDecay += e.toxDecay;
      if (e.dodgeChance) dodgeChance += e.dodgeChance;
      if (e.rootReduction) rootReduction += e.rootReduction;
      if (e.visionBonus) visionRadius += e.visionBonus;
      if (e.waterStepNormal) waterStepNormal = true;
      if (e.marshBlastHalf) marshBlastHalf = true;
      if (e.groundFireHalf) groundFireHalf = true;
      if (e.swapMeleeBonus) swapMeleeBonus += e.swapMeleeBonus;
      if (e.swapStamina) swapStamina += e.swapStamina;
      if (e.ashSteppingStamina) ashSteppingStamina += e.ashSteppingStamina;
    }

    if (hasPerk(player, 'iron_stomach')) {
      maxTox += 25;
      toxThreshold += 20;
      toxDecay += 2;
    }
    if (hasPerk(player, 'keen_edge')) {
      meleeBonus += 2;
    }
    if (hasPerk(player, 'hearthblood')) {
      waitStaminaBonus += 1;
    }
    if (hasPerk(player, 'thick_cloak')) {
      armor += 2;
    }
    if (hasPerk(player, 'deep_draughts')) {
      potionHeal += 8;
      potionTox -= 8;
    }
    if (hasPerk(player, 'alchemist_rag')) {
      oilHits += 4;
      oilDamage += 2;
    }
    if (hasPerk(player, 'scorching_gale')) {
      fireDamageBonus += 3;
      fireRange += 2;
    }
    if (hasPerk(player, 'wildfire_sweep')) {
      fireWide = true;
    }
    if (hasPerk(player, 'bogstrider')) {
      rootReduction += 1;
    }
    if (hasPerk(player, 'hunters_rhythm')) {
      crossbowDamage += HUNTERS_RHYTHM_BOLT_BONUS;
    }
    if (hasPerk(player, 'steady_hands')) {
      crossbowDamage += 4;
      crossbowRange += 1;
      boltSurviveChance = 0.75;
    }

    var upg = player.upgrades || {};
    var steelBonus = (upg.steel || 0) * 2 + (player.steelBonus || 0);
    var silverBonus = (upg.silver || 0) * 2 + (player.silverBonus || 0);
    armor += (upg.armor || 0) * 1;
    crossbowDamage += (upg.crossbow || 0) * 3;
    fireDamageBonus += (upg.lantern_glass || 0) * 3;
    visionRadius += upg.candle || 0;

    var baseMelee = player.baseDamage + meleeBonus;
    var steelDamage = baseMelee + steelBonus;
    var silverDamage = baseMelee + silverBonus;
    var activeMelee = player.blade === 'silver' ? silverDamage : steelDamage;

    return {
      armor: armor,
      meleeDamage: activeMelee,
      steelDamage: steelDamage,
      silverDamage: silverDamage,
      steelBonus: steelBonus,
      silverBonus: silverBonus,
      cursedBonus: cursedBonus,
      fireDamage: 8 + fireDamageBonus,
      fireCost: Math.max(2, 6 - fireCostReduction),
      fireRange: fireRange,
      fireWide: fireWide,
      potionHeal: potionHeal,
      potionTox: Math.max(10, potionTox),
      toxDecay: toxDecay,
      maxTox: maxTox,
      toxThreshold: toxThreshold,
      oilHits: oilHits,
      oilDamage: oilDamage,
      dodgeChance: Math.min(0.4, dodgeChance),
      rootReduction: rootReduction,
      visionRadius: visionRadius,
      waitStaminaBonus: waitStaminaBonus,
      crossbowDamage: crossbowDamage,
      crossbowRange: crossbowRange,
      boltSurviveChance: boltSurviveChance,
      waterStepNormal: waterStepNormal,
      marshBlastHalf: marshBlastHalf,
      groundFireHalf: groundFireHalf,
      swapMeleeBonus: swapMeleeBonus,
      swapStamina: swapStamina,
      ashSteppingStamina: ashSteppingStamina,
      maxBolts: MAX_BOLTS,
      maxSpecialBolts: MAX_SPECIAL_BOLTS
    };
  }

  function addLog(state, key, params, tone) {
    state.log.push({
      turn: state.turns,
      key: key,
      params: params || {},
      tone: tone || 'info'
    });
    if (state.log.length > MAX_LOG) {
      state.log.shift();
    }
  }

  function pushEvent(events, type, payload) {
    var ev = { type: type };
    if (payload) {
      for (var k in payload) {
        if (Object.prototype.hasOwnProperty.call(payload, k)) {
          ev[k] = payload[k];
        }
      }
    }
    events.push(ev);
  }

  function recomputeFov(state) {
    var map = state.map;
    var stats = getStats(state.player);
    var res = FOV.computeFov(
      map.width,
      map.height,
      state.player.x,
      state.player.y,
      Themes.getSight(state, stats.visionRadius),
      function (x, y) {
        return map.tiles[MapGen.idx(x, y, map.width)] === MapGen.TILE.WALL;
      }
    );
    state.visible = res.visible;
    state.distMap = res.distMap;
    for (var i = 0; i < res.visible.length; i++) {
      if (res.visible[i]) {
        map.explored[i] = 1;
      }
    }
  }

  function isVisible(state, x, y) {
    if (!MapGen.inBounds(x, y, state.map.width, state.map.height)) return false;
    return state.visible[MapGen.idx(x, y, state.map.width)] === 1;
  }

  function isMonsterVisible(state, monster) {
    if (!monster || monster.hp <= 0) return false;
    var sz = MapGen.getMonsterSize(monster);
    for (var dy = 0; dy < sz; dy++) {
      for (var dx = 0; dx < sz; dx++) {
        if (isVisible(state, monster.x + dx, monster.y + dy)) {
          return true;
        }
      }
    }
    return false;
  }

  function monsterAt(state, x, y) {
    var list = state.map.monsters;
    for (var i = 0; i < list.length; i++) {
      if (list[i].hp > 0 && MapGen.monsterOccupies(list[i], x, y)) {
        return list[i];
      }
    }
    return null;
  }

  function itemAt(state, x, y) {
    var list = state.map.items;
    for (var i = 0; i < list.length; i++) {
      if (list[i].x === x && list[i].y === y) {
        return { item: list[i], index: i };
      }
    }
    return null;
  }

  function isBladeEffective(blade, category) {
    if (blade === 'steel') {
      return category === 'beast' || category === 'human';
    }
    if (blade === 'silver') {
      return category === 'cursed';
    }
    return false;
  }

  function computePlayerMeleeDamage(state, monster) {
    var player = state.player;
    var stats = getStats(player);
    if (Smith && monster.kind === 'smith') {
      Smith.syncSmithCategory(monster);
    }
    var effective = isBladeEffective(player.blade, monster.category);
    var raw = player.blade === 'silver' ? stats.silverDamage : stats.steelDamage;
    if (monster.category === 'cursed' && player.blade === 'silver') {
      raw += stats.cursedBonus;
    }
    if (hasPerk(player, 'headsman') && monster.hp * 2 < monster.maxHp) {
      raw += MarshRules ? MarshRules.HEADSMAN_BONUS : 5;
    }
    var emberMarkActive = (monster.emberMarkTurns || 0) > 0;
    if (emberMarkActive) {
      raw += EMBER_MARK_BONUS;
    }
    var swapActive = (player.swapBonusTurns || 0) > 0;
    var turningBladeActive = swapActive && (hasPerk(player, 'turning_blade') || (stats.swapMeleeBonus || 0) > 0);
    if (turningBladeActive) {
      if (hasPerk(player, 'turning_blade')) raw += TURNING_BLADE_BONUS;
      if (stats.swapMeleeBonus > 0) raw += stats.swapMeleeBonus;
    }
    raw += Passives.getMeleeBonus(state, monster, stats);
    var oilActive = player.oilCharges[player.blade] > 0;
    var damage;
    if (effective) {
      damage = raw + (oilActive ? stats.oilDamage : 0);
    } else if (Office.isWaxed(monster) && player.blade === 'steel') {
      damage = Math.max(1, Math.floor((raw + (oilActive ? stats.oilDamage : 0)) * Office.CONFIG.wax.steelShare));
    } else {
      damage = Math.max(1, Math.floor(raw * 0.35)) + (oilActive ? Math.floor(stats.oilDamage * 0.5) : 0);
    }
    if (Ferryman) {
      damage = Ferryman.applyStuckBonus(damage, monster);
    }
    if (Smith && monster.kind === 'smith') {
      damage = Smith.modifySmithDamage(damage, monster, { isMelee: true, effective: effective });
    }
    damage = Office.modifyDamage(state, damage, monster, { blade: player.blade });
    damage = Math.max(1, damage - Elites.getArmorBonus(monster));
    return {
      damage: damage,
      blade: player.blade,
      effective: effective,
      oilActive: oilActive,
      emberMarkActive: emberMarkActive,
      turningBladeActive: turningBladeActive
    };
  }

  function buildFloorForState(state, floor, areasOverride) {
    while (state.floorSeeds.length < floor) {
      var nextF = state.floorSeeds.length + 1;
      state.floorSeeds.push(state.seed + ':floor:' + nextF + ':' + state.rng.nextUint32());
    }
    var floorRng = RNG.createRng(state.floorSeeds[floor - 1]);
    var ownedGear = {};
    for (var i = 0; i < state.player.gear.length; i++) {
      ownedGear[state.player.gear[i]] = true;
    }
    var areas = getAreas(state, areasOverride);
    var area = Content.getAreaForFloor(floor, areas);
    var map;
    if (area && area.id === 'drowned_marsh') {
      if (area.bossKind === 'ferryman' && floor === area.lastFloor && Ferryman) {
        map = Ferryman.generateFerrymanFloor(floorRng, floor, {
          ownedGear: ownedGear,
          spawnedGearIds: state.spawnedGearIds
        });
      } else if (Marsh) {
        map = Marsh.generateMarshFloor(floorRng, floor, {
          ownedGear: ownedGear,
          spawnedGearIds: state.spawnedGearIds
        });
      }
    }
    if (!map && area && area.id === 'ash_forest' && Forest) {
      if (area.bossKind === 'smith' && floor === area.lastFloor) {
        map = Forest.generateSmithArena(floorRng, floor, {
          ownedGear: ownedGear,
          spawnedGearIds: state.spawnedGearIds,
          runSeed: state.seed
        });
      } else {
        map = Forest.generateForestFloor(floorRng, floor, {
          ownedGear: ownedGear,
          spawnedGearIds: state.spawnedGearIds,
          runSeed: state.seed
        });
      }
    }
    if (!map && area && area.id === 'counting_house') {
      map = Office.generateFloor(floorRng, floor, { kit: state.kit });
    }
    if (!map) {
      var isBossFloor = area ? !!(area.bossKind && floor === area.lastFloor) : floor === MAX_FLOOR;
      var bossKind = area && area.bossKind ? area.bossKind : 'boss';
      map = MapGen.generateFloor(floorRng, floor, {
        bossName: state.contract.bossName,
        bossIndex: state.contract.bossIndex,
        bossKind: bossKind,
        isBossFloor: isBossFloor,
        ownedGear: ownedGear,
        spawnedGearIds: state.spawnedGearIds
      });
    }
    Themes.applyToFloor(state, map, floor);
    var routeApi = NS.Route || Route;
    if (routeApi && area) {
      routeApi.applyRouteToFloor(state, map, area.id, floor);
    }
    if (Packs && area) {
      Packs.applyToFloor(state, map, area.id, floor);
    }
    Elites.applyElitesToFloor(state, floor, { map: map, cursedPacks: Curses.hasCurse(state, 'cursed_packs') });
    map.monsters.forEach(function (m) {
      if (m.isBoss) Curses.applyBossCurse(m, state);
    });
    Strongroom.applyToFloor(state, map, floor);
    Props.applyToFloor(state, map, floor);
    return map;
  }

  function createGame(seed, options) {
    options = options || {};
    var seedStr = String(seed === undefined || seed === null || seed === '' ? 'BOG-101' : seed);
    var rng = RNG.createRng(seedStr);
    var contract = Content.generateContract(rng);
    var floorSeeds = [];
    for (var f = 0; f < MAX_FLOOR; f++) {
      floorSeeds.push(seedStr + ':floor:' + (f + 1) + ':' + rng.nextUint32());
    }
    var unlocked = Array.isArray(options.unlocked) ? options.unlocked.slice() : [];
    var difficulty = options.difficulty === 'easy' ? 'easy' : 'normal';
    var progressApi = NS.Progress || Progress;
    var kitDef = progressApi ? progressApi.resolveStartingKit(options.kit, unlocked) : null;
    var kitId = kitDef ? kitDef.id : 'prisoner';
    var startHp = difficulty === 'easy'
      ? (kitDef ? kitDef.easyHp : 63)
      : (kitDef ? kitDef.hp : 42);
    var startStamina = kitDef ? kitDef.maxStamina : 10;

    var state = {
      seed: seedStr,
      rng: rng,
      difficulty: difficulty,
      kit: kitId,
      skillUpgrades: [],
      curses: Curses.getActiveCurses({ curses: options.curses }),
      floorSeeds: floorSeeds,
      contract: contract,
      areaIndex: 0,
      areaKills: 0,
      bossesSlain: 0,
      floor: 1,
      turns: 0,
      kills: 0,
      status: 'playing', // 'playing' | 'levelup' | 'waypoint' | 'shrine2' | 'village' | 'route' | 'dead' | 'victory'
      waypointDone: false,
      pendingWaypoint: null,
      shrine2Used: false,
      pendingShrine2: null,
      riskyForestRewarded: false,
      routes: {},
      routeBonusPaid: {},
      pendingRoute: null,
      meritAwarded: false,
      causeOfDeath: null,
      causeOfDeathInfo: null,
      hintFlags: {
        wrongBladeExplained: false
      },
      runStats: {
        wrongHitsByKind: {},
        rightHitsByKind: {},
        adjacentAtDeath: 0
      },
      spawnedGearIds: {},
      unlocked: unlocked,
      village: null,
      pendingPerks: null,
      pendingRoots: [],
      pendingAims: [],
      pendingBursts: [],
      pendingFloods: [],
      pendingBells: [],
      log: [],
      player: {
        x: 0,
        y: 0,
        hp: startHp,
        maxHp: startHp,
        stamina: startStamina,
        maxStamina: startStamina,
        toxicity: 0,
        level: 1,
        xp: 0,
        nextXp: 35,
        blade: 'steel',
        oilCharges: { steel: 0, silver: 0 },
        potions: kitDef ? kitDef.potions : 2,
        oils: kitDef ? kitDef.oils : 2,
        crossbowLoaded: kitDef ? !!kitDef.crossbowLoaded : true,
        loadedBolt: kitDef ? kitDef.loadedBolt : 'normal',
        selectedBolt: 'normal',
        bolts: kitDef ? kitDef.bolts : 5,
        boltsFire: kitDef ? kitDef.boltsFire : 0,
        boltsBarbed: kitDef ? kitDef.boltsBarbed : 0,
        coins: 0,
        upgrades: {
          steel: 0,
          silver: 0,
          armor: 0,
          crossbow: 0,
          antler_charm: 0
        },
        baseDamage: kitDef ? kitDef.baseDamage : 7,
        baseArmor: 0,
        facing: { dx: 1, dy: 0 },
        rootedTurns: 0,
        gear: [],
        perks: []
      },
      story: options.trapdoor ? { trapdoorKnown: true } : {}, // what the stages remember (sites.js)
      map: null,
      visible: null,
      distMap: null
    };

    if (Array.isArray(options.areas) && options.areas.length > 0) {
      state.areas = options.areas;
    }

    state.map = buildFloorForState(state, 1);
    state.player.x = state.map.startPos.x;
    state.player.y = state.map.startPos.y;
    recomputeFov(state);

    addLog(
      state,
      'log.contract_accepted',
      { employerIndex: contract.employerIndex, villageIndex: contract.villageIndex, bossIndex: contract.bossIndex },
      'story'
    );
    addLog(state, 'floor.note.0', {}, 'story');
    if (state.curses.length === 1) {
      addLog(state, 'log.curse_omen_one', { curseId: state.curses[0] }, 'warn');
    } else if (state.curses.length > 1) {
      addLog(state, 'log.curse_omen_many', { count: state.curses.length, curses: state.curses.slice() }, 'warn');
    }
    Ledger.onFloorEnter(state);
    return state;
  }

  // What a hit really takes off the player: armour, brace, gear and difficulty. Changes nothing.
  function computePlayerDamage(state, rawAmount, options) {
    options = options || {};
    var player = state.player;
    var stats = getStats(player);
    var guard = stats.armor + (options.kind === 'melee' ? Passives.getIncomingMeleeReduction(state) : 0);
    var amount = options.ignoreArmor ? rawAmount : Math.max(1, rawAmount - guard);
    if (options.marshBlast && stats.marshBlastHalf) {
      amount = Math.ceil(amount / 2);
    }
    if (options.groundFire && stats.groundFireHalf) {
      amount = Math.ceil(amount / 2);
    }
    if (options.groundFire) {
      amount = Passives.adjustGroundFireDamage(state, amount);
    }
    if (state.difficulty === 'easy' && options.kind !== 'toxic') {
      amount = Math.max(1, Math.ceil(amount * 0.7));
    }
    return amount;
  }

  function damagePlayer(state, rawAmount, causeInfo, events, options) {
    options = options || {};
    var player = state.player;
    var amount = computePlayerDamage(state, rawAmount, options);
    player.hp = Math.max(0, player.hp - amount);
    pushEvent(events, 'player_hit', {
      x: player.x,
      y: player.y,
      amount: amount,
      kind: options.kind || 'melee',
      attackerId: options.attackerId || null,
      fromX: typeof options.fromX === 'number' ? options.fromX : null,
      fromY: typeof options.fromY === 'number' ? options.fromY : null,
      flightTiles: typeof options.flightTiles === 'number' ? options.flightTiles : 0
    });
    if (player.hp <= 0 && state.status !== 'dead') {
      if (hasPerk(player, 'stubborn') && player.stubbornUsedFloor !== state.floor) {
        player.stubbornUsedFloor = state.floor;
        player.hp = 1;
        var healAmt = Math.min(player.maxHp - player.hp, MarshRules ? MarshRules.STUBBORN_HEAL : 10);
        player.hp += healAmt;
        addLog(state, 'log.stubborn_save', { healed: healAmt }, 'level');
        pushEvent(events, 'heal', { x: player.x, y: player.y, amount: healAmt });
        pushEvent(events, 'float_text', {
          x: player.x,
          y: player.y,
          textKey: 'canvas.stubborn',
          tone: 'good'
        });
        return amount;
      }
      state.status = 'dead';
      state.causeOfDeathInfo = causeInfo;
      state.causeOfDeath = I18n
        ? I18n.resolveCauseOfDeath('en', causeInfo)
        : causeInfo.key;
      if (!state.runStats) {
        state.runStats = { wrongHitsByKind: {}, rightHitsByKind: {}, adjacentAtDeath: 0 };
      }
      var adjCount = 0;
      if (state.map && Array.isArray(state.map.monsters)) {
        for (var ai = 0; ai < state.map.monsters.length; ai++) {
          var am = state.map.monsters[ai];
          if (am.hp > 0 && MapGen.distanceToMonster(am, player.x, player.y) === 1) {
            adjCount++;
          }
        }
      }
      state.runStats.adjacentAtDeath = adjCount;
      addLog(state, 'log.fall_dark', { causeInfo: causeInfo }, 'danger');
      pushEvent(events, 'death', { causeInfo: causeInfo });
    }
    return amount;
  }

  function monsterParams(monster) {
    return {
      monsterKind: monster.kind,
      bossIndex: monster.bossIndex,
      monsterFallback: monster.name
    };
  }

  function clearSlingerAim(state, monster) {
    if (!monster) return;
    monster.aim = null;
    if (!state.pendingAims || state.pendingAims.length === 0) return;
    var kept = [];
    for (var i = 0; i < state.pendingAims.length; i++) {
      if (state.pendingAims[i].monsterId !== monster.id) {
        kept.push(state.pendingAims[i]);
      }
    }
    state.pendingAims = kept;
  }

  function cancelSlingerAimOnDamage(state, monster, events) {
    if (monster.kind === 'captain') Camp.onCaptainHurt(state, monster, events, getMarshHooks());
    if (monster.kind === 'copyist') Office.onCopyistHurt(state, monster, events, getMarshHooks());
    if (!monster || monster.kind !== 'slinger' || !monster.aim) return;
    clearSlingerAim(state, monster);
    addLog(state, 'log.slinger_aim_cancelled', monsterParams(monster), 'info');
    pushEvent(events, 'float_text', {
      x: monster.x,
      y: monster.y,
      textKey: 'canvas.aim_broken',
      tone: 'good'
    });
  }

  function setSlingerAim(state, monster, dx, dy, tiles, kind, fromX, fromY) {
    clearSlingerAim(state, monster);
    var aim = {
      kind: kind || 'slinger_stone',
      monsterId: monster.id,
      fromX: typeof fromX === 'number' ? fromX : monster.x,
      fromY: typeof fromY === 'number' ? fromY : monster.y,
      dx: dx,
      dy: dy,
      tiles: tiles
    };
    monster.aim = aim;
    if (!state.pendingAims) state.pendingAims = [];
    state.pendingAims.push(aim);
    return aim;
  }

  function isAlignedClearLine(map, x1, y1, x2, y2, minDist, maxDist) {
    if (x1 !== x2 && y1 !== y2) return null;
    var dx = x2 === x1 ? 0 : x2 > x1 ? 1 : -1;
    var dy = y2 === y1 ? 0 : y2 > y1 ? 1 : -1;
    var dist = Math.abs(x2 - x1) + Math.abs(y2 - y1);
    if (dist < minDist || dist > maxDist) return null;
    for (var s = 1; s < dist; s++) {
      var tx = x1 + dx * s;
      var ty = y1 + dy * s;
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) return null;
      var t = map.tiles[MapGen.idx(tx, ty, map.width)];
      if (t === MapGen.TILE.WALL || t === MapGen.TILE.POST || t === MapGen.TILE.TROUGH) return null;
    }
    return { dx: dx, dy: dy, dist: dist };
  }

  function traceLineTiles(map, startX, startY, dx, dy, maxRange) {
    var out = [];
    for (var s = 1; s <= maxRange; s++) {
      var tx = startX + dx * s;
      var ty = startY + dy * s;
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) break;
      var t = map.tiles[MapGen.idx(tx, ty, map.width)];
      if (t === MapGen.TILE.WALL || t === MapGen.TILE.POST || t === MapGen.TILE.TROUGH) break;
      out.push({ x: tx, y: ty });
    }
    return out;
  }

  // Flies an aimed shot along its fixed line and reports the first creature (or mooring post) it
  // meets. Both the real shot and the preview use this, so they always agree. Changes nothing.
  function traceAimedShot(state, shooter, aim) {
    var map = state.map;
    var player = state.player;
    var TILE = MapGen.TILE;
    var isHook = shooter.kind === 'ferryman';
    var tiles = aim.tiles || [];
    var shot = { flightTiles: [], hitType: null, hitMonster: null, hitIndex: -1, passedMist: [] };
    for (var i = 0; i < tiles.length; i++) {
      var tx = tiles[i].x;
      var ty = tiles[i].y;
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) break;
      var tile = map.tiles[MapGen.idx(tx, ty, map.width)];
      if (tile === TILE.WALL) break;
      // Posts and troughs stop everything but the Ferryman's hook, which bites into posts
      if (!isHook && (tile === TILE.POST || tile === TILE.TROUGH)) break;

      shot.flightTiles.push({ x: tx, y: ty });
      if (tile === TILE.POST) {
        shot.hitType = 'post';
      } else if (player.x === tx && player.y === ty) {
        shot.hitType = 'player';
      } else {
        var occ = monsterAt(state, tx, ty);
        if (!occ || occ.id === shooter.id) continue;
        if (occ.intangibleTurns > 0) {
          if (shot.passedMist.indexOf(occ) === -1) shot.passedMist.push(occ);
          continue;
        }
        shot.hitType = 'monster';
        shot.hitMonster = occ;
      }
      shot.hitIndex = i;
      break;
    }
    return shot;
  }

  // Damage of an aimed shot before the player's armour; monsters take it in full
  function getAimedShotDamage(shooter) {
    var spec = Content.MONSTERS[shooter.kind] || {};
    if (shooter.kind === 'toad') return spec.tongueDamage;
    if (shooter.kind === 'ferryman') return spec.hookDamage;
    if (shooter.kind === 'bounty') return spec.boltDamage;
    if (shooter.kind === 'bailiff') return spec.boltDamage;
    if (shooter.kind === 'smith') return Content.FOREST_CONFIG.smithShackleDamage;
    return shooter.atk;
  }

  // What a pending aim would do if it were loosed right now; null once its shooter is gone.
  // `monster` is only given when the player can see the victim.
  function getAimPreview(state, aim) {
    var shooter = null;
    for (var i = 0; i < state.map.monsters.length; i++) {
      var m = state.map.monsters[i];
      if (m.id === aim.monsterId && m.hp > 0) shooter = m;
    }
    if (!shooter) return null;
    var shot = traceAimedShot(state, shooter, aim);
    var raw = getAimedShotDamage(shooter);
    var preview = { tiles: shot.flightTiles, hitType: shot.hitType, monster: null, damage: 0, lethal: false };
    if (shot.hitType === 'player') {
      preview.damage = computePlayerDamage(state, raw, { kind: 'ranged' });
      preview.lethal = preview.damage >= state.player.hp;
    } else if (shot.hitType === 'monster' && isMonsterVisible(state, shot.hitMonster)) {
      preview.monster = shot.hitMonster;
      preview.damage = raw;
      preview.lethal = raw >= shot.hitMonster.hp;
    }
    return preview;
  }

  function findNearestFreeItemTile(state, startX, startY) {
    var map = state.map;
    var w = map.width;
    var h = map.height;
    if (
      MapGen.inBounds(startX, startY, w, h) &&
      MapGen.isDryTile(map.tiles[MapGen.idx(startX, startY, w)]) &&
      !Props.solidAt(map, startX, startY) &&
      !itemAt(state, startX, startY) &&
      !(Ferryman && Ferryman.isTilePendingFlood(state, startX, startY))
    ) {
      return { x: startX, y: startY };
    }
    var visited = new Uint8Array(w * h);
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;
    if (MapGen.inBounds(startX, startY, w, h)) {
      visited[MapGen.idx(startX, startY, w)] = 1;
      qx[tail] = startX;
      qy[tail] = startY;
      tail++;
    }
    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    var fallback = null;
    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      for (var d = 0; d < 4; d++) {
        var nx = cx + dirs[d][0];
        var ny = cy + dirs[d][1];
        if (!MapGen.inBounds(nx, ny, w, h)) continue;
        var ni = MapGen.idx(nx, ny, w);
        if (visited[ni]) continue;
        visited[ni] = 1;
        if (!MapGen.isWalkableTile(map.tiles[ni])) continue;
        if (
          MapGen.isDryTile(map.tiles[ni]) &&
          !Props.solidAt(map, nx, ny) &&
          !itemAt(state, nx, ny) &&
          !(Ferryman && Ferryman.isTilePendingFlood(state, nx, ny))
        ) {
          var isPlayerPos = nx === state.player.x && ny === state.player.y;
          var isStairs = map.tiles[ni] === MapGen.TILE.STAIRS;
          if (!isPlayerPos && !isStairs) {
            return { x: nx, y: ny };
          }
          if (!fallback) fallback = { x: nx, y: ny };
        }
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }
    return fallback;
  }

  // Elites (or the ash pile one left behind) pay a few extra coins, once, to the hunter who fells them
  function payEliteCoins(state, monster) {
    var coins = Elites.getBonusCoins(monster);
    if (!coins) return;
    state.player.coins = (state.player.coins || 0) + coins;
    addLog(state, 'log.elite_coins', { eliteId: monster.elite, coins: coins }, 'good');
  }

  function handleMonsterDeath(state, monster, events, opts) {
    opts = opts || {};
    var grantXp = opts.grantXp !== false;
    var countKill = opts.countKill !== false;
    // Killed by another monster's aimed shot: the player takes the credit, except for summons
    if (opts.settledBy) {
      grantXp = !monster.summoned;
      countKill = grantXp;
    }
    var fromX = typeof opts.fromX === 'number' ? opts.fromX : state.player.x;
    var fromY = typeof opts.fromY === 'number' ? opts.fromY : state.player.y;

    if (monster.aim) {
      clearSlingerAim(state, monster);
    }
    if (MarshRules) {
      MarshRules.clearWispBursts(state, monster.id);
    }
    if (monster.kind === 'leech' && monster.latched) {
      monster.latched = false;
    }
    if (monster.kind === 'smith' && Smith) {
      Smith.clearSmithSlams(state, monster.id);
    }
    if (!monster.isBoss && Ferryman && state.map && state.map.ferrymanMeta) {
      Ferryman.recordCorpseTile(state, monster.x, monster.y);
    }

    // Ash Ghost collapses into an ash pile on first death unless killed by fire or standing in fire
    if (
      monster.kind === 'cinder' &&
      !monster.revived &&
      ForestRules &&
      !ForestRules.isFireDamageSource(opts.source) &&
      !ForestRules.hasFireAt(state.map, monster.x, monster.y)
    ) {
      ForestRules.createAshPile(state, monster, events, getMarshHooks());
      pushEvent(events, 'monster_die', {
        monsterId: monster.id,
        x: monster.x,
        y: monster.y,
        size: 1,
        kind: monster.kind,
        bossIndex: null,
        isBoss: false,
        countKill: false,
        phase: 1,
        intangibleTurns: 0,
        fromX: fromX,
        fromY: fromY
      });
      return;
    }

    if (monster.kind === 'hound' && ForestRules) {
      ForestRules.onHoundDeath(state, monster, events, getMarshHooks());
    }

    if (countKill || monster.isBoss) {
      state.kills += 1;
      if (!monster.noCoin) {
        state.areaKills = (state.areaKills || 0) + 1;
      }
    }
    var xpGain = grantXp ? (monster.xp || 0) : 0;
    if (xpGain > 0) {
      state.player.xp += xpGain;
      state.player.stamina = Math.min(
        state.player.maxStamina,
        state.player.stamina + Passives.getKillStaminaRefund(state, monster)
      );
      // Pack monsters give a little health back, so clearing them is worth the fight
      if (monster.pack && Packs && state.player.hp > 0 && state.player.hp < state.player.maxHp) {
        var packHeal = Math.min(Packs.healForKill(state, getCurrentArea(state).id), state.player.maxHp - state.player.hp);
        state.player.hp += packHeal;
        pushEvent(events, 'heal', { x: state.player.x, y: state.player.y, amount: packHeal });
      }
    }
    pushEvent(events, 'monster_die', {
      monsterId: monster.id,
      x: monster.x,
      y: monster.y,
      size: MapGen.getMonsterSize(monster),
      kind: monster.kind,
      bossIndex: monster.bossIndex,
      monsterName: monster.name,
      elite: monster.elite || null,
      isBoss: !!monster.isBoss,
      pack: !!monster.pack,
      countKill: !!(countKill || monster.isBoss),
      phase: monster.phase || 1,
      intangibleTurns: monster.intangibleTurns || 0,
      fromX: fromX,
      fromY: fromY
    });
    if (grantXp) payEliteCoins(state, monster);
    if (grantXp) Themes.onKill(state, monster, events, getMarshHooks());
    Office.onMonsterGone(state, monster);
    if (monster.kind === 'captain') Camp.onCaptainDeath(state, monster, getMarshHooks());

    if (monster.isBoss) {
      state.bossesSlain = (state.bossesSlain || 0) + 1;
      // A gas blast or ground fire can kill both in one turn: a dead hunter reaches no village and wins nothing
      if (state.status === 'dead') {
        addLog(state, 'log.both_fall', monsterParams(monster), 'story');
        return;
      }
      var curArea = getCurrentArea(state);
      var unlockedList = Array.isArray(state.unlocked) ? state.unlocked : [];

      if (monster.kind === 'bailiff') {
        Bailiff.onDeath(state, monster, events, getMarshHooks());
        return;
      }
      if (curArea && curArea.finalVictory) {
        if (monster.kind === 'smith' && Smith) {
          Smith.clearSmithEffectsOnDeath(state);
        } else if (Ferryman) {
          Ferryman.clearFerrymanEffectsOnDeath(state);
        } else {
          state.pendingRoots = [];
          state.pendingAims = [];
          state.pendingBursts = [];
          state.pendingFloods = [];
          state.pendingBells = [];
          state.player.rootedTurns = 0;
          if (state.map && state.map.gas) state.map.gas.fill(0);
        }
        if (monster.kind === 'smith' && state.story.trapdoorKnown) {
          addLog(state, 'log.smith_defeated', monsterParams(monster), 'victory');
          Office.openTrapdoor(state, monster.x, monster.y, events, getMarshHooks());
          return;
        }
        finishRun(state, monster.kind, events, monster);
        return;
      }

      if (monster.kind === 'ferryman' && Ferryman) {
        Ferryman.clearFerrymanEffectsOnDeath(state);
      } else {
        state.pendingRoots = [];
        state.pendingAims = [];
        state.pendingBursts = [];
        state.pendingFloods = [];
        state.pendingBells = [];
        state.player.rootedTurns = 0;
      }

      var contractCoins =
        curArea && typeof curArea.bossCoins === 'number'
          ? curArea.bossCoins
          : typeof state.contract.rewardCoins === 'number'
            ? state.contract.rewardCoins
            : Content.REWARD_COINS[state.contract.rewardIndex] || 0;
      var killCoins = state.areaKills || 0;
      var routeApi = NS.Route || Route;
      var routeBonusCoins =
        routeApi && curArea ? routeApi.claimVillageBonusCoins(state, curArea.id) : 0;
      var fareCoins = monster.kind === 'ferryman' ? Sites.settleFare(state, contractCoins + killCoins + routeBonusCoins) : 0;
      var totalEarned = contractCoins + killCoins + routeBonusCoins - fareCoins;
      state.player.coins = (state.player.coins || 0) + totalEarned;
      // The contract itself is paid once, at the first village
      if (!(curArea && typeof curArea.bossCoins === 'number')) giveContractGift(state);

      var areaUnlockId = curArea && curArea.unlockId ? curArea.unlockId : null;
      var earnedUnlockId =
        areaUnlockId && unlockedList.indexOf(areaUnlockId) === -1 ? areaUnlockId : null;

      state.village = {
        areaIndex: curArea ? curArea.index : (typeof state.areaIndex === 'number' ? state.areaIndex : 0),
        contractCoins: contractCoins,
        killCoins: killCoins,
        routeBonusCoins: routeBonusCoins,
        totalEarned: totalEarned,
        rested: false,
        areaUnlockId: areaUnlockId,
        earnedUnlockId: earnedUnlockId
      };
      if (fareCoins) state.village.fareCoins = fareCoins;
      state.status = 'village';
      var defeatKey = monster.kind === 'ferryman' ? 'log.ferryman_defeated' : 'log.boss_defeated';
      addLog(state, defeatKey, monsterParams(monster), 'victory');
      if (monster.kind === 'boss') {
        addLog(state, 'log.boss_defeated_after', {}, 'story');
      }
      pushEvent(events, 'village_enter', {
        bossIndex: monster.bossIndex,
        bossKind: monster.kind,
        areaIndex: state.village.areaIndex,
        contractCoins: contractCoins,
        killCoins: killCoins,
        routeBonusCoins: routeBonusCoins,
        totalEarned: totalEarned,
        areaUnlockId: areaUnlockId,
        earnedUnlockId: earnedUnlockId
      });
      return;
    }

    var mp = monsterParams(monster);
    if (xpGain > 0) {
      mp.xp = xpGain;
      addLog(state, 'log.monster_fall', mp, 'good');
      if (opts.settledBy) addLog(state, 'log.settled_grudge', monsterParams(opts.settledBy), 'good');
      checkLevelUp(state, events);
    } else {
      addLog(state, 'log.monster_fall_no_xp', mp, 'info');
    }
  }

  // The last boss of the way chosen is dead: pay out and end the run
  function finishRun(state, bossKind, events, monster) {
    var area = getCurrentArea(state);
    var unlockedList = Array.isArray(state.unlocked) ? state.unlocked : [];
    var bossBaseCoins = typeof area.bossCoins === 'number' ? area.bossCoins : 60;
    var fKillCoins = state.areaKills || 0;
    var fPeltCoins = Themes.sellPelts(state);
    var fTotalEarned = bossBaseCoins + fKillCoins + fPeltCoins;
    state.player.coins = (state.player.coins || 0) + fTotalEarned;

    var fUnlockId = area.unlockId || null;
    var fEarnedUnlockId =
      fUnlockId && unlockedList.indexOf(fUnlockId) === -1 ? fUnlockId : null;

    state.victoryAreaId = area.id;
    state.victoryPayout = {
      baseCoins: bossBaseCoins,
      killCoins: fKillCoins,
      peltCoins: fPeltCoins,
      totalEarned: fTotalEarned,
      areaUnlockId: fUnlockId,
      earnedUnlockId: fEarnedUnlockId
    };
    state.status = 'victory';
    // Whoever fell before a last choice has already been named in the log
    if (monster) {
      var finalDefeatKey =
        bossKind === 'smith'
          ? 'log.smith_defeated'
          : bossKind === 'ferryman'
            ? 'log.ferryman_defeated'
            : 'log.boss_defeated';
      addLog(state, finalDefeatKey, monsterParams(monster), 'victory');
      if (bossKind === 'boss') addLog(state, 'log.boss_defeated_after', {}, 'story');
    }
    pushEvent(events, 'victory', {
      areaId: area.id,
      floor: state.floor,
      bossKind: bossKind,
      payout: state.victoryPayout
    });
  }

  function giveContractGift(state) {
    var gift = Content.REWARD_GIFTS[state.contract.rewardIndex];
    var p = state.player;
    if (!gift) return;
    if (gift.armor) p.baseArmor += gift.armor;
    if (gift.maxHp) {
      p.maxHp += gift.maxHp;
      p.hp += gift.maxHp;
    }
    if (gift.vision) {
      p.upgrades = p.upgrades || {};
      p.upgrades.candle = gift.vision;
    }
    addLog(state, 'log.contract_gift.' + state.contract.rewardIndex, {}, 'good');
  }

  function checkLevelUp(state, events) {
    if (state.status !== 'playing') return;
    var player = state.player;
    if (player.xp < player.nextXp) return;

    player.xp -= player.nextXp;
    player.level += 1;
    player.nextXp = Math.floor(player.nextXp * 1.45) + 15;
    player.maxHp += 5;
    player.hp = Math.min(player.maxHp, player.hp + 8);

    var unlocked = Array.isArray(state.unlocked) ? state.unlocked : [];
    var pool = [];
    for (var i = 0; i < Content.PERKS.length; i++) {
      var pkDef = Content.PERKS[i];
      var minFloor = pkDef.minFloor || 1;
      if (pkDef.requiresUnlock && unlocked.indexOf(pkDef.requiresUnlock) === -1) {
        continue;
      }
      if (state.floor >= minFloor && !hasPerk(player, pkDef.id)) {
        pool.push(pkDef);
      }
    }
    if (pool.length === 0) {
      player.maxHp += 6;
      player.hp = Math.min(player.maxHp, player.hp + 6);
      addLog(state, 'log.level_no_perks', { level: player.level }, 'level');
      pushEvent(events, 'levelup', { level: player.level, perks: [], x: player.x, y: player.y });
      checkLevelUp(state, events);
      return;
    }
    var picks = state.rng.shuffle(pool).slice(0, Math.min(3, pool.length));
    state.pendingPerks = picks;
    state.status = 'levelup';
    addLog(state, 'log.level_up', { level: player.level }, 'level');
    pushEvent(events, 'levelup', { level: player.level, perks: picks, x: player.x, y: player.y });
  }

  function choosePerk(state, index) {
    if (state.status !== 'levelup' || !state.pendingPerks) {
      return { ok: false };
    }
    var perk = state.pendingPerks[index];
    if (!perk) return { ok: false };

    state.player.perks.push(perk.id);
    if (perk.id === 'hearthblood') {
      state.player.maxStamina += 4;
      state.player.stamina = Math.min(state.player.maxStamina, state.player.stamina + 4);
    } else if (perk.id === 'bogstrider') {
      state.player.maxHp += 12;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 12);
    }

    state.pendingPerks = null;
    state.status = 'playing';
    addLog(state, 'log.perk_learned', { perkId: perk.id }, 'level');
    recomputeFov(state);
    // A boss can owe several levels at once
    checkLevelUp(state, []);
    Props.reopen(state);
    return { ok: true, perk: perk };
  }

  function checkBossPhase2(state, monster, events) {
    if (!monster || !monster.isBoss || monster.hp <= 0) return;
    if (monster.phase === 2) return;
    if (monster.kind === 'ferryman' && Ferryman) {
      Ferryman.onFerrymanPhase2(state, monster, events, getMarshHooks());
      return;
    }
    if (monster.kind === 'bailiff') {
      Bailiff.onPhase2(state, monster, events, getMarshHooks());
      return;
    }
    if (monster.kind === 'smith' && Smith) {
      Smith.onSmithPhase2(state, monster, events, getMarshHooks());
      return;
    }
    if (monster.hp <= Math.floor(monster.maxHp * Curses.getBossPhaseThreshold(state))) {
      monster.phase = 2;
      monster.nextRootWide = true;
      addLog(state, 'log.boss_phase2', monsterParams(monster), 'danger');
      pushEvent(events, 'boss_phase2', {
        monsterId: monster.id,
        x: monster.x,
        y: monster.y,
        size: MapGen.getMonsterSize(monster)
      });
    }
  }

  // One landed blow uses up the mark, the swap window, the brace and one hit of oil
  function spendMeleeBonuses(state, monster, calc) {
    var player = state.player;
    if (calc.emberMarkActive) monster.emberMarkTurns = 0;
    if (calc.turningBladeActive) delete player.swapBonusTurns;
    Passives.consumeMeleeBrace(state);
    Office.onBladeLanded(state, monster, calc.blade);
    if (calc.oilActive) {
      player.oilCharges[player.blade] = Math.max(0, player.oilCharges[player.blade] - 1);
    }
  }

  // opts (skills only): { skill, damageMult } — same blade, oil and perk rules as a normal hit
  function attackMonster(state, monster, events, opts) {
    var player = state.player;
    var targetSize = MapGen.getMonsterSize(monster);
    if (!opts) pushEvent(events, 'player_attack', {
      x: player.x,
      y: player.y,
      targetX: monster.x,
      targetY: monster.y,
      targetSize: targetSize,
      dx: player.facing.dx,
      dy: player.facing.dy,
      blade: player.blade,
      oiled: player.oilCharges[player.blade] > 0,
      monsterId: monster.id
    });
    if (monster.intangibleTurns > 0) {
      addLog(state, 'log.wraith_mist_miss', monsterParams(monster), 'warn');
      pushEvent(events, 'float_text', {
        x: monster.x,
        y: monster.y,
        size: MapGen.getMonsterSize(monster),
        textKey: 'canvas.mist_bang',
        tone: 'mist'
      });
      return;
    }

    var calc = computePlayerMeleeDamage(state, monster);
    if (opts && opts.damageMult) {
      calc.damage = Math.max(1, Math.round(calc.damage * opts.damageMult));
    }
    var recBlade = monster.category === 'cursed' ? 'silver' : 'steel';
    var waxBefore = monster.wax || 0;
    spendMeleeBonuses(state, monster, calc);
    monster.hp = Math.max(0, monster.hp - calc.damage);
    monster.awake = true;

    if (!state.runStats) {
      state.runStats = { wrongHitsByKind: {}, rightHitsByKind: {}, adjacentAtDeath: 0 };
    }
    if (calc.effective) {
      state.runStats.rightHitsByKind[monster.kind] =
        (state.runStats.rightHitsByKind[monster.kind] || 0) + 1;
    } else {
      state.runStats.wrongHitsByKind[monster.kind] =
        (state.runStats.wrongHitsByKind[monster.kind] || 0) + 1;
    }

    if (calc.oilActive && player.oilCharges[player.blade] === 0) {
      addLog(state, 'log.oil_worn_off', { bladeKey: player.blade }, 'info');
    }

    var recKey = recBlade === 'silver' ? '2' : '1';
    var hitParams = monsterParams(monster);
    hitParams.bladeKey = player.blade;
    hitParams.amount = calc.damage;
    if (calc.effective) {
      addLog(
        state,
        calc.oilActive ? 'log.melee_effective_oiled' : 'log.melee_effective',
        hitParams,
        'combat'
      );
    } else {
      addLog(state, 'log.melee_wrong_blade', hitParams, 'warn');
      if (!state.isTutorial) {
        if (!state.hintFlags) state.hintFlags = { wrongBladeExplained: false };
        if (!state.hintFlags.wrongBladeExplained) {
          state.hintFlags.wrongBladeExplained = true;
          var tipParams = monsterParams(monster);
          tipParams.bladeKey = recBlade;
          tipParams.key = recKey;
          addLog(state, 'log.wrong_blade_tip', tipParams, 'warn');
        }
      }
    }

    pushEvent(events, 'monster_hit', {
      monsterId: monster.id,
      kind: monster.kind,
      x: monster.x,
      y: monster.y,
      size: MapGen.getMonsterSize(monster),
      amount: calc.damage,
      effective: calc.effective,
      recommendedKey: recKey,
      oiled: calc.oilActive,
      fromX: player.x,
      fromY: player.y
    });

    if (monster.hp <= 0) {
      handleMonsterDeath(state, monster, events, { source: 'melee' });
      return;
    }
    Office.afterStrike(state, monster, waxBefore, calc.blade, events, getMarshHooks());

    cancelSlingerAimOnDamage(state, monster, events);
    checkBossPhase2(state, monster, events);
    if (MarshRules) {
      MarshRules.breakLeechLatchOnDamage(state, monster, events, getMarshHooks());
    }

    // Wraith becomes briefly intangible after taking a hit
    if (monster.kind === 'wraith') {
      monster.intangibleTurns = Content.MONSTERS.wraith.intangibleTurns;
      addLog(state, 'log.wraith_turns_mist', monsterParams(monster), 'warn');
      pushEvent(events, 'float_text', {
        x: monster.x,
        y: monster.y,
        textKey: 'canvas.mist',
        tone: 'mist'
      });
    }

    // Wolf switches to fleeing when badly hurt
    if (monster.kind === 'wolf' && !monster.noFlee) {
      var threshold = Math.ceil(monster.maxHp * Content.MONSTERS.wolf.fleeThreshold);
      if (monster.hp <= threshold && !monster.fleeing) {
        monster.fleeing = true;
        addLog(state, 'log.wolf_flees', monsterParams(monster), 'info');
        pushEvent(events, 'float_text', {
          x: monster.x,
          y: monster.y,
          textKey: 'canvas.flee',
          tone: 'warn'
        });
      }
    }
  }

  function pickupItemIfPresent(state, events) {
    var found = itemAt(state, state.player.x, state.player.y);
    if (!found) return;
    var item = found.item;

    if (item.type === 'bolts') {
      var amt = item.count || 1;
      var bType = item.boltType || 'normal';
      var bMax = getBoltMax(bType);
      var bCur = getBoltCount(state.player, bType);
      var space = bMax - bCur;
      if (space <= 0) {
        if (bType === 'normal') {
          addLog(state, 'log.pickup_bolts_full', { max: bMax }, 'info');
        } else {
          addLog(state, 'log.pickup_special_bolts_full', { boltType: bType, max: bMax }, 'info');
        }
        return;
      }
      if (amt <= space) {
        state.map.items.splice(found.index, 1);
        setBoltCount(state.player, bType, bCur + amt);
        if (bType === 'normal') {
          addLog(
            state,
            'log.pickup_bolts',
            { gained: amt, count: getBoltCount(state.player, bType), max: bMax },
            'good'
          );
        } else {
          addLog(
            state,
            'log.pickup_special_bolts',
            { boltType: bType, gained: amt, count: getBoltCount(state.player, bType), max: bMax },
            'good'
          );
        }
        pushEvent(events, 'pickup', {
          x: item.x,
          y: item.y,
          textKey: bType === 'normal' ? 'canvas.pickup_bolts' : 'canvas.pickup_' + bType + '_bolts',
          amount: amt,
          itemType: item.type,
          boltType: bType,
          gearId: null
        });
      } else {
        setBoltCount(state.player, bType, bCur + space);
        item.count = amt - space;
        if (bType === 'normal') {
          addLog(
            state,
            'log.pickup_bolts_partial',
            { gained: space, left: item.count, count: getBoltCount(state.player, bType), max: bMax },
            'good'
          );
        } else {
          addLog(
            state,
            'log.pickup_special_bolts_partial',
            { boltType: bType, gained: space, left: item.count, count: getBoltCount(state.player, bType), max: bMax },
            'good'
          );
        }
        pushEvent(events, 'pickup', {
          x: item.x,
          y: item.y,
          textKey: bType === 'normal' ? 'canvas.pickup_bolts' : 'canvas.pickup_' + bType + '_bolts',
          amount: space,
          itemType: item.type,
          boltType: bType,
          gearId: null
        });
      }
      return;
    }

    state.map.items.splice(found.index, 1);

    if (item.type === 'potion') {
      state.player.potions += 1;
      addLog(
        state,
        'log.pickup_potion',
        { itemKey: 'potion', count: state.player.potions },
        'good'
      );
      pushEvent(events, 'pickup', {
        x: item.x,
        y: item.y,
        textKey: 'canvas.pickup_potion',
        itemType: item.type,
        gearId: null
      });
    } else if (item.type === 'oil') {
      state.player.oils += 1;
      addLog(state, 'log.pickup_oil', { itemKey: 'oil', count: state.player.oils }, 'good');
      pushEvent(events, 'pickup', {
        x: item.x,
        y: item.y,
        textKey: 'canvas.pickup_oil',
        itemType: item.type,
        gearId: null
      });
    } else if (item.type === 'gear') {
      var def = Content.getGearById(item.gearId);
      if (def && !hasGear(state.player, def.id)) {
        state.player.gear.push(def.id);
        if (def.effects && def.effects.maxHp) {
          state.player.maxHp += def.effects.maxHp;
          state.player.hp = Math.min(state.player.maxHp, state.player.hp + def.effects.maxHp);
        }
        addLog(state, 'log.pickup_gear', { gearId: def.id }, 'level');
        pushEvent(events, 'pickup', {
          x: item.x,
          y: item.y,
          textKey: 'canvas.pickup_gear',
          slotKey: def.slotKey || def.slot.toLowerCase(),
          itemType: item.type,
          gearId: def.id
        });
      }
    }
  }

  function computeFireTiles(originX, originY, dx, dy, range, isWide, isBlockedFn) {
    if (dx === 0 && dy === 0) dx = 1;
    var perpX = -dy;
    var perpY = dx;
    var seen = {};
    var tiles = [];

    function addTile(tx, ty) {
      if (isBlockedFn(tx, ty)) return false;
      var key = tx + ',' + ty;
      if (!seen[key]) {
        seen[key] = true;
        tiles.push({ x: tx, y: ty });
      }
      return true;
    }

    // Distance 1 straight ahead must be open for fire to cast
    var d1x = originX + dx;
    var d1y = originY + dy;
    if (!addTile(d1x, d1y)) {
      return tiles;
    }

    if (isWide) {
      // Wide flame: 3 wide at distance 1, 5 wide at every further distance up to range.
      // Spread outward from the centre line at each distance and stop at walls.
      addTile(d1x + perpX, d1y + perpY);
      addTile(d1x - perpX, d1y - perpY);

      for (var wd = 2; wd <= range; wd++) {
        var wcx = originX + dx * wd;
        var wcy = originY + dy * wd;
        if (!addTile(wcx, wcy)) break;
        for (var sp = 1; sp <= 2; sp++) {
          if (!addTile(wcx + perpX * sp, wcy + perpY * sp)) break;
        }
        for (var sm = 1; sm <= 2; sm++) {
          if (!addTile(wcx - perpX * sm, wcy - perpY * sm)) break;
        }
      }
      return tiles;
    }

    // Base & long-only flame (unchanged base shape, extended straight reach with scorching_gale)
    for (var d = 2; d <= range; d++) {
      var cx = originX + dx * d;
      var cy = originY + dy * d;
      var centerOpen = addTile(cx, cy);
      if (d === 2) {
        addTile(cx + perpX, cy + perpY);
        addTile(cx - perpX, cy - perpY);
      }
      if (!centerOpen) break;
    }

    return tiles;
  }

  function getFireConeTiles(state) {
    var map = state.map;
    var player = state.player;
    var stats = getStats(player);
    return computeFireTiles(
      player.x,
      player.y,
      player.facing.dx,
      player.facing.dy,
      stats.fireRange,
      stats.fireWide,
      function (tx, ty) {
        if (!MapGen.inBounds(tx, ty, map.width, map.height)) return true;
        return map.tiles[MapGen.idx(tx, ty, map.width)] === MapGen.TILE.WALL;
      }
    );
  }

  // Paper shelves are walls to the flame: the ones it is stopped by catch fire
  function getLickedShelves(state) {
    var map = state.map;
    var p = state.player;
    var stats = getStats(p);
    var out = [];
    computeFireTiles(p.x, p.y, p.facing.dx, p.facing.dy, stats.fireRange, stats.fireWide, function (tx, ty) {
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) return true;
      if (Office.isPaperWall(state, tx, ty)) out.push({ x: tx, y: ty });
      return map.tiles[MapGen.idx(tx, ty, map.width)] === MapGen.TILE.WALL;
    });
    return out;
  }

  function getFirePreviewForPerk(player, perkId) {
    var simPerks = player.perks.slice();
    if (perkId && simPerks.indexOf(perkId) === -1) {
      simPerks.push(perkId);
    }
    var simPlayer = {
      baseArmor: player.baseArmor,
      baseDamage: player.baseDamage,
      gear: player.gear,
      perks: simPerks
    };
    var stats = getStats(simPlayer);
    var gridW = 6;
    var gridH = 5;
    var originX = 0;
    var originY = 2;
    var tiles = computeFireTiles(originX, originY, 1, 0, stats.fireRange, stats.fireWide, function (tx, ty) {
      return tx < 0 || ty < 0 || tx >= gridW || ty >= gridH;
    });
    return {
      width: gridW,
      height: gridH,
      hunterX: originX,
      hunterY: originY,
      tiles: tiles
    };
  }

  function castFire(state, events) {
    var player = state.player;
    var stats = getStats(player);
    if (MarshRules && !MarshRules.canCastFireHere(state)) {
      addLog(state, 'log.fire_in_water', {}, 'warn');
      return false;
    }
    if (player.stamina < stats.fireCost) {
      addLog(state, 'log.fire_no_stamina', { cost: stats.fireCost }, 'warn');
      return false;
    }

    var evStart = events.length;
    var cone = getFireConeTiles(state);
    player.stamina -= stats.fireCost;
    pushEvent(events, 'fire_cone', {
      tiles: cone,
      originX: player.x,
      originY: player.y,
      dx: player.facing.dx,
      dy: player.facing.dy
    });
    if (cone.length > 0) {
      var fireAtTiles = [];
      for (var fi = 0; fi < cone.length; fi++) {
        fireAtTiles.push({ x: cone[fi].x, y: cone[fi].y });
      }
      pushEvent(events, EVENT_FIRE_AT, {
        source: 'fire_spell',
        tiles: fireAtTiles
      });
    }

    var shelves = getLickedShelves(state);
    if (state.map.office) Office.onFire(state, cone.concat(shelves), events, getMarshHooks());
    if (cone.length === 0) {
      if (!shelves.length) addLog(state, 'log.fire_wall', {}, 'warn');
      return true;
    }

    var hitCount = burnTiles(state, events, cone, { source: 'fire_spell' });

    if (hitCount === 0) {
      addLog(state, 'log.fire_empty', {}, 'fire');
    }
    if (MarshRules) {
      MarshRules.processFireAtEvents(state, events, evStart, getMarshHooks());
    }
    if (ForestRules) {
      ForestRules.processFireAtEvents(state, events, evStart, getMarshHooks());
    }
    return true;
  }

  // Fire damage to every monster on these tiles (fire cone and Fire Ring). Returns how many were touched.
  function burnTiles(state, events, cone, opts) {
    var player = state.player;
    var stats = getStats(player);
    var hasPitchHeart = hasPerk(player, 'pitch_heart');
    var burnTurns = Math.max(
      opts.burnTurns || 0,
      hasPitchHeart ? (MarshRules ? MarshRules.PITCH_HEART_BURN_TURNS : 2) : 0
    );
    if (burnTurns > 0) burnTurns += Passives.getExtraBurnTurns(state);
    var hasEmberMark = hasPerk(player, 'ember_mark');
    if (opts.ring && state.map.office) {
      var around = [];
      for (var oy = -opts.ring; oy <= opts.ring; oy++) {
        for (var ox = -opts.ring; ox <= opts.ring; ox++) around.push({ x: player.x + ox, y: player.y + oy });
      }
      Office.onFire(state, around, events, getMarshHooks());
    }
    var hitCount = 0;
    var hitIds = {};
    for (var i = 0; i < cone.length; i++) {
      var m = monsterAt(state, cone[i].x, cone[i].y);
      if (!m || hitIds[m.id]) continue;
      hitIds[m.id] = true;
      hitCount++;
      if (m.intangibleTurns > 0) {
        addLog(state, 'log.fire_mist', monsterParams(m), 'warn');
        pushEvent(events, 'float_text', {
          x: m.x,
          y: m.y,
          size: MapGen.getMonsterSize(m),
          textKey: 'canvas.mist_bang',
          tone: 'mist'
        });
        continue;
      }
      if (ForestRules && ForestRules.isFireImmune(m)) {
        m.awake = true;
        addLog(state, 'log.fire_immune', monsterParams(m), 'warn');
        pushEvent(events, 'float_text', {
          x: m.x,
          y: m.y,
          size: MapGen.getMonsterSize(m),
          textKey: 'canvas.immune',
          tone: 'warn'
        });
        continue;
      }
      var fireRaw = Math.max(1, Math.round(stats.fireDamage * (opts.damageMult || 1)));
      var fireDmg = Ferryman ? Ferryman.applyStuckBonus(fireRaw, m) : fireRaw;
      if (Smith && m.kind === 'smith') {
        fireDmg = Smith.modifySmithDamage(fireDmg, m, { isFire: true });
      }
      Office.meltWax(state, m, events, getMarshHooks());
      fireDmg = Office.modifyDamage(state, fireDmg, m, { fire: true });
      m.hp = Math.max(0, m.hp - fireDmg);
      m.awake = true;
      var fp = monsterParams(m);
      fp.amount = fireDmg;
      addLog(state, 'log.fire_hit', fp, 'fire');
      pushEvent(events, 'monster_hit', {
        monsterId: m.id,
        kind: m.kind,
        x: m.x,
        y: m.y,
        size: MapGen.getMonsterSize(m),
        amount: fireDmg,
        effective: true,
        fire: true,
        fromX: player.x,
        fromY: player.y
      });
      if (m.hp <= 0) {
        handleMonsterDeath(state, m, events, { source: opts.source });
      } else {
        cancelSlingerAimOnDamage(state, m, events);
        checkBossPhase2(state, m, events);
        if (MarshRules) {
          MarshRules.breakLeechLatchOnDamage(state, m, events, getMarshHooks());
        }
        if (burnTurns > 0) {
          m.burnTurns = Math.max(m.burnTurns || 0, burnTurns);
          addLog(state, 'log.monster_burning', monsterParams(m), 'fire');
          pushEvent(events, 'float_text', {
            x: m.x,
            y: m.y,
            size: MapGen.getMonsterSize(m),
            textKey: 'canvas.burn',
            tone: 'fire'
          });
        }
        if (hasEmberMark) {
          m.emberMarkTurns = EMBER_MARK_TURNS;
          m._emberFresh = true;
          addLog(state, 'log.ember_mark_applied', monsterParams(m), 'fire');
          pushEvent(events, 'float_text', {
            x: m.x,
            y: m.y,
            size: MapGen.getMonsterSize(m),
            textKey: 'canvas.marked',
            tone: 'fire'
          });
        }
        if (m.kind === 'wraith') {
          m.intangibleTurns = Content.MONSTERS.wraith.intangibleTurns;
          addLog(state, 'log.wraith_fire_mist', monsterParams(m), 'warn');
        } else if (m.kind === 'wolf' && !m.noFlee) {
          var fleeHp = Math.ceil(m.maxHp * Content.MONSTERS.wolf.fleeThreshold);
          if (m.hp <= fleeHp && !m.fleeing) {
            m.fleeing = true;
            addLog(state, 'log.wolf_fire_flees', monsterParams(m), 'info');
          }
        }
      }
    }
    return hitCount;
  }

  function useCrossbow(state, events) {
    var player = state.player;
    var stats = getStats(player);

    // Reloading when unloaded
    if (!player.crossbowLoaded) {
      var loadType = player.selectedBolt || 'normal';
      if (getBoltCount(player, loadType) <= 0) {
        if (getBoltCount(player, 'normal') > 0) {
          loadType = 'normal';
        } else if (getBoltCount(player, 'fire') > 0) {
          loadType = 'fire';
        } else if (getBoltCount(player, 'barbed') > 0) {
          loadType = 'barbed';
        } else {
          addLog(state, 'log.crossbow_no_bolts', {}, 'warn');
          return false;
        }
      }
      var remaining = getBoltCount(player, loadType) - 1;
      setBoltCount(player, loadType, remaining);
      player.crossbowLoaded = true;
      player.loadedBolt = loadType;
      if (remaining <= 0 && loadType !== 'normal') {
        player.selectedBolt = 'normal';
      } else {
        player.selectedBolt = loadType;
      }
      if (loadType === 'normal') {
        addLog(state, 'log.crossbow_reload', { bolts: remaining }, 'info');
      } else {
        addLog(state, 'log.crossbow_reload_special', { boltType: loadType, bolts: remaining }, 'info');
      }
      pushEvent(events, 'float_text', {
        x: player.x,
        y: player.y,
        textKey: 'canvas.reloaded',
        tone: 'good'
      });
      return true;
    }

    // Firing when loaded
    var firedBolt = player.loadedBolt || 'normal';
    var dx = player.facing && player.facing.dx ? player.facing.dx : 0;
    var dy = player.facing && player.facing.dy ? player.facing.dy : 0;
    if (dx === 0 && dy === 0) dx = 1;

    player.crossbowLoaded = false;
    player.loadedBolt = null;
    pushEvent(events, 'player_shoot', {
      x: player.x,
      y: player.y,
      dx: dx,
      dy: dy,
      boltType: firedBolt
    });
    shootBolt(state, events, stats, firedBolt, dx, dy, stats.crossbowRange, null, 1);
    return true;
  }

  // Crossbowman's fan: spare bolts first, the loaded one only when those run short
  // sk: damageMult, pierce (each bolt also hits the next enemy behind).
  // The bolts are free: nothing leaves the quiver, and nothing is left on the floor to pick up.
  function shootVolley(state, events, lines, sk) {
    var player = state.player;
    var stats = getStats(player);
    var dx = player.facing.dx;
    var dy = player.facing.dy;
    var open = lines.filter(function (l) {
      return l.length > 0;
    });
    // Lines with an enemy come first
    var busy = open.filter(function (l) {
      return l.some(function (c) {
        return !!monsterAt(state, c.x, c.y);
      });
    });
    var idle = open.filter(function (l) {
      return busy.indexOf(l) === -1;
    });
    var use = busy.concat(idle);
    pushEvent(events, 'player_shoot', { x: player.x, y: player.y, dx: dx, dy: dy, boltType: 'normal' });
    for (var i = 0; i < use.length; i++) {
      if (state.status !== 'playing' && state.status !== 'levelup') break;
      var behind = sk.pierce ? tilesBehindFirst(state, use[i]) : [];
      shootBolt(state, events, stats, 'normal', dx, dy, use[i].length, use[i], sk.damageMult, true);
      if (behind.length > 0 && (state.status === 'playing' || state.status === 'levelup')) {
        shootBolt(state, events, stats, 'normal', dx, dy, behind.length, behind, sk.damageMult, true);
      }
    }
  }

  // The rest of a line behind its first solid enemy, or [] when nobody else stands there
  function tilesBehindFirst(state, line) {
    var first = null;
    var rest = [];
    var someone = false;
    for (var i = 0; i < line.length; i++) {
      var m = monsterAt(state, line[i].x, line[i].y);
      var solid = m && !(m.intangibleTurns > 0);
      if (!first) {
        if (solid) first = m;
      } else if (m !== first) {
        rest.push(line[i]);
        if (solid) someone = true;
      }
    }
    return someone ? rest : [];
  }

  // One bolt in flight. `line` (tiles) replaces the straight path for fan bolts.
  // `noDrop`: this bolt leaves nothing to pick up.
  function shootBolt(state, events, stats, firedBolt, dx, dy, range, line, damageMult, noDrop) {
    var player = state.player;
    var evStart = events.length;
    var map = state.map;
    var pathTiles = [];
    var lastOpenTile = null;
    var hitMonster = null;
    var hitTile = null;
    var passedMist = {};

    for (var step = 1; step <= range; step++) {
      var tx = line ? line[step - 1].x : player.x + dx * step;
      var ty = line ? line[step - 1].y : player.y + dy * step;
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) break;
      var bTile = map.tiles[MapGen.idx(tx, ty, map.width)];
      if (bTile === MapGen.TILE.WALL || bTile === MapGen.TILE.POST || bTile === MapGen.TILE.TROUGH) {
        // The bolt sticks in whatever stopped it
        if (firedBolt === 'fire' && map.office) Office.igniteAt(state, tx, ty, events, getMarshHooks());
        break;
      }

      var pt = { x: tx, y: ty };
      pathTiles.push(pt);
      lastOpenTile = pt;

      var m = monsterAt(state, tx, ty);
      if (m) {
        if (m.intangibleTurns > 0) {
          if (!passedMist[m.id]) {
            passedMist[m.id] = true;
            addLog(state, 'log.crossbow_mist', monsterParams(m), 'warn');
            pushEvent(events, 'float_text', {
              x: m.x,
              y: m.y,
              size: MapGen.getMonsterSize(m),
              textKey: 'canvas.mist_bang',
              tone: 'mist'
            });
          }
          continue;
        }
        hitMonster = m;
        hitTile = pt;
        break;
      }
    }

    var endTile = hitTile || lastOpenTile || { x: player.x, y: player.y };
    pushEvent(events, 'projectile', {
      projKind: 'bolt',
      boltType: firedBolt,
      fromX: player.x,
      fromY: player.y,
      toX: endTile.x,
      toY: endTile.y,
      dx: dx,
      dy: dy,
      tiles: pathTiles,
      hit: !!hitMonster
    });

    if (firedBolt === 'fire' && pathTiles.length > 0) {
      var boltFireTiles = [];
      for (var bfi = 0; bfi < pathTiles.length; bfi++) {
        boltFireTiles.push({ x: pathTiles[bfi].x, y: pathTiles[bfi].y });
      }
      pushEvent(events, EVENT_FIRE_AT, {
        source: 'fire_bolt',
        tiles: boltFireTiles,
        impactTile: hitTile || lastOpenTile
      });
    }

    // Normal bolt survival uses a 2-card shuffled deck (1 of every 2 survives, seeded) instead of a coin flip.
    // Fire bolts never survive; barbed bolts and Steady Hands (75%) keep their configured chance.
    var dropAnchor = hitTile || lastOpenTile;
    var boltSurvives = false;
    if (!noDrop && firedBolt !== 'fire' && dropAnchor) {
      if (firedBolt === 'normal' && stats.boltSurviveChance === 0.5) {
        if (!Array.isArray(player.boltDeck) || player.boltDeck.length === 0) {
          player.boltDeck = state.rng.shuffle([true, false]);
        }
        boltSurvives = !!player.boltDeck.pop();
        if (player.boltDeck.length === 0) delete player.boltDeck;
      } else {
        boltSurvives = state.rng.chance(stats.boltSurviveChance);
      }
    }
    if (boltSurvives) {
      var dropPos = findNearestFreeItemTile(state, dropAnchor.x, dropAnchor.y);
      if (dropPos) {
        var droppedBolt = {
          id: 'item_bolt_' + state.turns + '_' + state.map.items.length,
          type: 'bolts',
          gearId: null,
          name: firedBolt === 'barbed' ? 'Barbed Bolts' : 'Crossbow Bolts',
          glyph: '/',
          count: 1,
          x: dropPos.x,
          y: dropPos.y
        };
        if (firedBolt === 'barbed') {
          droppedBolt.boltType = 'barbed';
        }
        state.map.items.push(droppedBolt);
      }
    }

    if (pathTiles.length === 0) {
      addLog(state, 'log.crossbow_wall', {}, 'warn');
      return true;
    }

    if (!hitMonster) {
      addLog(state, 'log.crossbow_miss', {}, 'info');
      if (MarshRules) {
        MarshRules.processFireAtEvents(state, events, evStart, getMarshHooks());
      }
      if (ForestRules) {
        ForestRules.processFireAtEvents(state, events, evStart, getMarshHooks());
      }
      return true;
    }

    var boltRaw = Math.max(1, Math.round(stats.crossbowDamage * damageMult)) + Passives.getBoltBonus(state, hitMonster);
    // Only real shots give stamina back: the free fan would otherwise pay for itself
    if (!noDrop) Passives.onCrossbowHit(state, hitMonster, stats);
    if ((hitMonster.emberMarkTurns || 0) > 0) {
      boltRaw += EMBER_MARK_BONUS;
      hitMonster.emberMarkTurns = 0;
    }
    var dmg = Ferryman ? Ferryman.applyStuckBonus(boltRaw, hitMonster) : boltRaw;
    if (Smith && hitMonster.kind === 'smith') {
      dmg = Smith.modifySmithDamage(dmg, hitMonster, { isFire: false });
    }
    if (firedBolt === 'fire') Office.meltWax(state, hitMonster, events, getMarshHooks());
    dmg = Office.modifyDamage(state, dmg, hitMonster, { fire: firedBolt === 'fire' });
    dmg = Math.max(1, dmg - Elites.getArmorBonus(hitMonster));
    hitMonster.hp = Math.max(0, hitMonster.hp - dmg);
    hitMonster.awake = true;

    var hpParams = monsterParams(hitMonster);
    hpParams.amount = dmg;
    if (firedBolt === 'fire') {
      addLog(state, 'log.crossbow_hit_fire', hpParams, 'fire');
    } else if (firedBolt === 'barbed') {
      addLog(state, 'log.crossbow_hit_barbed', hpParams, 'combat');
    } else {
      addLog(state, 'log.crossbow_hit', hpParams, 'combat');
    }

    pushEvent(events, 'monster_hit', {
      monsterId: hitMonster.id,
      kind: hitMonster.kind,
      x: hitMonster.x,
      y: hitMonster.y,
      size: MapGen.getMonsterSize(hitMonster),
      amount: dmg,
      effective: true,
      ranged: true,
      fire: firedBolt === 'fire',
      projKind: 'bolt',
      boltType: firedBolt,
      flightTiles: pathTiles.length,
      fromX: player.x,
      fromY: player.y
    });

    if (hitMonster.hp <= 0) {
      handleMonsterDeath(state, hitMonster, events, {
        fromX: player.x,
        fromY: player.y,
        grantXp: true,
        source: firedBolt === 'fire' ? 'fire_bolt' : 'bolt'
      });
      if (hasPerk(player, 'hunters_rhythm') && !player.crossbowLoaded) {
        var rhythmType = player.selectedBolt || 'normal';
        if (getBoltCount(player, rhythmType) <= 0) {
          if (getBoltCount(player, 'normal') > 0) rhythmType = 'normal';
          else if (getBoltCount(player, 'fire') > 0) rhythmType = 'fire';
          else if (getBoltCount(player, 'barbed') > 0) rhythmType = 'barbed';
          else rhythmType = null;
        }
        if (rhythmType) {
          var rRem = getBoltCount(player, rhythmType) - 1;
          setBoltCount(player, rhythmType, rRem);
          player.crossbowLoaded = true;
          player.loadedBolt = rhythmType;
          if (rRem <= 0 && rhythmType !== 'normal') {
            player.selectedBolt = 'normal';
          } else {
            player.selectedBolt = rhythmType;
          }
          addLog(state, 'log.hunters_rhythm_reload', { boltType: rhythmType, bolts: rRem }, 'good');
          pushEvent(events, 'float_text', {
            x: player.x,
            y: player.y,
            textKey: 'canvas.reloaded',
            tone: 'good'
          });
        }
      }
    } else {
      cancelSlingerAimOnDamage(state, hitMonster, events);
      checkBossPhase2(state, hitMonster, events);
      if (MarshRules) {
        MarshRules.breakLeechLatchOnDamage(state, hitMonster, events, getMarshHooks());
      }
      if (firedBolt === 'fire') {
        if (!(ForestRules && ForestRules.isFireImmune(hitMonster))) {
          hitMonster.burnTurns = BURN_TURNS + Passives.getExtraBurnTurns(state);
          addLog(state, 'log.monster_burning', monsterParams(hitMonster), 'fire');
          pushEvent(events, 'float_text', {
            x: hitMonster.x,
            y: hitMonster.y,
            size: MapGen.getMonsterSize(hitMonster),
            textKey: 'canvas.burn',
            tone: 'fire'
          });
        }
      } else if (firedBolt === 'barbed') {
        var pinDur = hitMonster.isBoss ? PIN_TURNS_BOSS : PIN_TURNS_NORMAL;
        hitMonster.pinnedTurns = pinDur;
        var pinParams = monsterParams(hitMonster);
        pinParams.turns = pinDur;
        addLog(state, 'log.monster_pinned', pinParams, 'info');
        pushEvent(events, 'float_text', {
          x: hitMonster.x,
          y: hitMonster.y,
          size: MapGen.getMonsterSize(hitMonster),
          textKey: 'canvas.pinned',
          tone: 'good'
        });
        if (hitMonster.kind === 'toad' && hitMonster.aim && MarshRules) {
          MarshRules.cancelToadAimOnPin(state, hitMonster, events, getMarshHooks());
        }
      }
      if (hitMonster.kind === 'wraith') {
        hitMonster.intangibleTurns = Content.MONSTERS.wraith.intangibleTurns;
        addLog(state, 'log.wraith_turns_mist', monsterParams(hitMonster), 'warn');
        pushEvent(events, 'float_text', {
          x: hitMonster.x,
          y: hitMonster.y,
          textKey: 'canvas.mist',
          tone: 'mist'
        });
      } else if (hitMonster.kind === 'wolf') {
        var fleeHp = Math.ceil(hitMonster.maxHp * Content.MONSTERS.wolf.fleeThreshold);
        if (hitMonster.hp <= fleeHp && !hitMonster.fleeing) {
          hitMonster.fleeing = true;
          addLog(state, 'log.wolf_flees', monsterParams(hitMonster), 'info');
          pushEvent(events, 'float_text', {
            x: hitMonster.x,
            y: hitMonster.y,
            textKey: 'canvas.flee',
            tone: 'warn'
          });
        }
      }
    }

    if (MarshRules) {
      MarshRules.processFireAtEvents(state, events, evStart, getMarshHooks());
    }
    if (ForestRules) {
      ForestRules.processFireAtEvents(state, events, evStart, getMarshHooks());
    }
    return true;
  }

  function resolvePendingRoots(state, events) {
    if (state.pendingRoots.length === 0) return;
    var player = state.player;
    var stats = getStats(player);
    var remaining = [];

    for (var i = 0; i < state.pendingRoots.length; i++) {
      var rootTrap = state.pendingRoots[i];
      rootTrap.turnsRemaining -= 1;
      if (rootTrap.turnsRemaining > 0) {
        remaining.push(rootTrap);
        continue;
      }

      var trapTiles = rootTrap.tiles && rootTrap.tiles.length > 0
        ? rootTrap.tiles
        : [{ x: rootTrap.x, y: rootTrap.y }];
      var hitPlayer = false;
      for (var ti = 0; ti < trapTiles.length; ti++) {
        pushEvent(events, 'root_snap', { x: trapTiles[ti].x, y: trapTiles[ti].y });
        if (player.x === trapTiles[ti].x && player.y === trapTiles[ti].y) {
          hitPlayer = true;
        }
      }

      if (hitPlayer) {
        var rootDur = Math.max(1, rootTrap.duration - stats.rootReduction);
        player.rootedTurns = Math.max(player.rootedTurns, rootDur);
        var dmg = damagePlayer(
          state,
          rootTrap.damage,
          {
            key: 'death.root',
            params: {
              monsterKind: 'boss',
              bossIndex: rootTrap.sourceBossIndex,
              monsterFallback: rootTrap.sourceName,
              floor: state.floor
            }
          },
          events,
          { kind: 'root' }
        );
        addLog(state, 'log.root_hit', { amount: dmg, turns: player.rootedTurns }, 'danger');
      } else {
        addLog(state, 'log.root_dodged', {}, 'info');
      }
    }

    state.pendingRoots = remaining;
  }

  function applyEndOfTurnPlayerEffects(state, events, actionType) {
    var player = state.player;
    var stats = getStats(player);

    // Stamina regeneration (none on the turn fire or a class skill was used)
    if (actionType !== 'fire' && actionType !== 'skill') {
      var isWait = actionType === 'wait';
      var extraWait = Math.max(0, (stats.waitStaminaBonus || 2) - 2);
      var gain = Curses.getStaminaRegen(state, isWait, extraWait);
      player.stamina = Math.min(player.maxStamina, player.stamina + gain);
    }

    // A brace guards through the enemies' reply and powers the very next strike
    if (actionType === 'wait') Passives.onWait(state);
    else Passives.tickBrace(state);

    // Root countdown (player waited/attacked while rooted)
    if (player.rootedTurns > 0) {
      player.rootedTurns = Math.max(0, player.rootedTurns - 1);
      if (player.rootedTurns === 0) {
        addLog(state, 'log.root_freed', {}, 'info');
      }
    }

    // Turning Blade swap window countdown
    if (actionType !== 'swap_blade' && (player.swapBonusTurns || 0) > 0) {
      var nextSwapTurns = Math.max(0, player.swapBonusTurns - 1);
      if (nextSwapTurns > 0) {
        player.swapBonusTurns = nextSwapTurns;
      } else {
        delete player.swapBonusTurns;
      }
    }

    // Ember Mark countdown on living monsters (skip marks applied on this exact turn)
    if (state.map && Array.isArray(state.map.monsters)) {
      for (var emi = 0; emi < state.map.monsters.length; emi++) {
        var em = state.map.monsters[emi];
        if (em._emberFresh) {
          delete em._emberFresh;
        } else if (em.hp > 0 && (em.emberMarkTurns || 0) > 0) {
          em.emberMarkTurns = Math.max(0, em.emberMarkTurns - 1);
        }
      }
    }

    // Toxicity damage if over threshold, then toxicity fades
    if (player.toxicity > stats.toxThreshold && state.status === 'playing') {
      var excess = player.toxicity - stats.toxThreshold;
      var toxDmg = Math.max(2, Math.floor(excess / 10) + 1);
      damagePlayer(
        state,
        toxDmg,
        { key: 'death.toxicity', params: {} },
        events,
        { ignoreArmor: true, kind: 'toxic' }
      );
      addLog(state, 'log.toxic_burn', { amount: toxDmg }, 'danger');
    }

    if (player.toxicity > 0) {
      player.toxicity = Math.max(0, player.toxicity - stats.toxDecay);
    }
  }

  function monsterMeleePlayer(state, monster, events, damageOverride) {
    var player = state.player;
    var stats = getStats(player);
    var mSize = MapGen.getMonsterSize(monster);
    var mcx = monster.x + (mSize - 1) * 0.5;
    var mcy = monster.y + (mSize - 1) * 0.5;
    pushEvent(events, 'monster_attack', {
      monsterId: monster.id,
      kind: monster.kind,
      x: monster.x,
      y: monster.y,
      size: mSize,
      targetX: player.x,
      targetY: player.y,
      dx: player.x - mcx,
      dy: player.y - mcy
    });

    if (stats.dodgeChance > 0 && state.rng.chance(stats.dodgeChance)) {
      addLog(state, 'log.dodge', monsterParams(monster), 'good');
      pushEvent(events, 'float_text', {
        x: player.x,
        y: player.y,
        textKey: 'canvas.dodge',
        tone: 'good'
      });
      return { hit: false, damage: 0 };
    }

    var deathParams = monsterParams(monster);
    deathParams.floor = state.floor;
    var deathKey =
      monster.kind === 'smith'
        ? 'death.smith_melee'
        : monster.kind === 'ferryman'
          ? 'death.ferryman_melee'
          : monster.kind === 'drowned' && monster.summoned && state.map.ferrymanMeta
            ? 'death.ferryman_drowned'
            : 'death.monster';
    var rawAtk = typeof damageOverride === 'number' ? damageOverride : monster.atk;
    var dmg = damagePlayer(
      state,
      rawAtk,
      { key: deathKey, params: deathParams },
      events,
      { kind: 'melee', attackerId: monster.id, fromX: mcx, fromY: mcy }
    );
    var strikeParams = monsterParams(monster);
    strikeParams.amount = dmg;
    addLog(state, 'log.monster_strike', strikeParams, 'danger');
    applyEliteStrike(state, monster, dmg, { key: deathKey, params: deathParams }, events, mcx, mcy);
    return { hit: true, damage: dmg };
  }

  function applyEliteStrike(state, monster, dealt, causeInfo, events, fromX, fromY) {
    if (state.status !== 'playing') return;
    var extra = Elites.onEliteMeleeHitPlayer(state, monster, dealt);
    var p = monsterParams(monster);
    if (extra.healed > 0) {
      p.amount = extra.healed;
      addLog(state, 'log.elite_leech', p, 'warn');
      pushEvent(events, 'heal', { x: monster.x, y: monster.y, amount: extra.healed });
    }
    if (extra.extraFireDmg) {
      p.amount = damagePlayer(state, extra.extraFireDmg, causeInfo, events, {
        kind: 'fire',
        ignoreArmor: true,
        attackerId: monster.id,
        fromX: fromX,
        fromY: fromY
      });
      addLog(state, 'log.elite_burn', p, 'danger');
    }
  }

  function canStepTileForMonster(monster, tile) {
    if (MarshRules) return MarshRules.canMonsterStepOnTile(monster, tile);
    return monster.phaseWalls || MapGen.isWalkableTile(tile);
  }

  function canMonsterEnter(state, monster, x, y, ignoreOtherMonsters) {
    var map = state.map;
    var sz = MapGen.getMonsterSize(monster);
    for (var dy = 0; dy < sz; dy++) {
      for (var dx = 0; dx < sz; dx++) {
        var tx = x + dx;
        var ty = y + dy;
        if (tx <= 0 || ty <= 0 || tx >= map.width - 1 || ty >= map.height - 1) return false;
        if (tx === state.player.x && ty === state.player.y) return false;
        if (!canStepTileForMonster(monster, map.tiles[MapGen.idx(tx, ty, map.width)])) {
          return false;
        }
        if (!monster.phaseWalls && Props.solidAt(map, tx, ty)) return false;
        if (ForestRules && !ForestRules.canMonsterEnterFire(monster, map, tx, ty)) {
          return false;
        }
        if (!ignoreOtherMonsters) {
          var occ = monsterAt(state, tx, ty);
          if (occ && occ.id !== monster.id) return false;
        }
      }
    }
    return true;
  }

  function findShortestFirstSteps(state, monster, targetX, targetY, blockOtherMonsters) {
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    var blocked = new Uint8Array(w * h);
    blocked[MapGen.idx(targetX, targetY, w)] = 1;
    if (blockOtherMonsters) {
      for (var i = 0; i < map.monsters.length; i++) {
        var other = map.monsters[i];
        if (other.hp > 0 && other.id !== monster.id) {
          var osz = MapGen.getMonsterSize(other);
          for (var ody = 0; ody < osz; ody++) {
            for (var odx = 0; odx < osz; odx++) {
              var ox = other.x + odx;
              var oy = other.y + ody;
              if (MapGen.inBounds(ox, oy, w, h)) {
                blocked[MapGen.idx(ox, oy, w)] = 1;
              }
            }
          }
        }
      }
    }

    var dist = new Int16Array(w * h);
    for (var k = 0; k < dist.length; k++) dist[k] = -1;

    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;

    // Seed reverse BFS from every valid walkable tile adjacent to target
    for (var d = 0; d < dirs.length; d++) {
      var gx = targetX + dirs[d][0];
      var gy = targetY + dirs[d][1];
      if (gx <= 0 || gy <= 0 || gx >= w - 1 || gy >= h - 1) continue;
      var gi = MapGen.idx(gx, gy, w);
      if (blocked[gi]) continue;
      if (!canStepTileForMonster(monster, map.tiles[gi])) continue;
      if (dist[gi] !== -1) continue;
      dist[gi] = 0;
      qx[tail] = gx;
      qy[tail] = gy;
      tail++;
    }

    var startIdx = MapGen.idx(monster.x, monster.y, w);
    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var cd = dist[MapGen.idx(cx, cy, w)];
      if (dist[startIdx] !== -1 && cd >= dist[startIdx]) continue;
      for (var n = 0; n < dirs.length; n++) {
        var nx = cx + dirs[n][0];
        var ny = cy + dirs[n][1];
        if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
        var ni = MapGen.idx(nx, ny, w);
        if (dist[ni] !== -1) continue;
        if (blocked[ni]) continue;
        if (!canStepTileForMonster(monster, map.tiles[ni])) continue;
        dist[ni] = cd + 1;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }

    var monsterDist = dist[startIdx];
    if (monsterDist <= 0) {
      return { found: false, steps: [] };
    }

    var steps = [];
    for (var s = 0; s < dirs.length; s++) {
      var sx = monster.x + dirs[s][0];
      var sy = monster.y + dirs[s][1];
      if (sx <= 0 || sy <= 0 || sx >= w - 1 || sy >= h - 1) continue;
      if (dist[MapGen.idx(sx, sy, w)] !== monsterDist - 1) continue;
      if (canMonsterEnter(state, monster, sx, sy)) {
        steps.push({ x: sx, y: sy });
      }
    }
    return { found: true, steps: steps };
  }

  function stepMonsterToward(state, monster, targetX, targetY, preferFlank) {
    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    // Keep wraiths greedy through walls
    if (monster.phaseWalls) {
      var bestGreedy = null;
      var bestGreedyScore = 1e9;
      var curDist = Math.abs(monster.x - targetX) + Math.abs(monster.y - targetY);
      for (var d = 0; d < dirs.length; d++) {
        var nx = monster.x + dirs[d][0];
        var ny = monster.y + dirs[d][1];
        if (!canMonsterEnter(state, monster, nx, ny)) continue;
        var dist = Math.abs(nx - targetX) + Math.abs(ny - targetY);
        var euclid = Math.sqrt((nx - targetX) * (nx - targetX) + (ny - targetY) * (ny - targetY));
        var score = dist * 10 + euclid;
        if (score < bestGreedyScore) {
          bestGreedyScore = score;
          bestGreedy = { x: nx, y: ny, dist: dist };
        }
      }
      if (bestGreedy && bestGreedy.dist <= curDist) {
        monster.x = bestGreedy.x;
        monster.y = bestGreedy.y;
        return true;
      }
      return false;
    }

    // BFS over walkable tiles treating other living monsters as blocked;
    // fall back to ignoring other monsters if no path exists, taking a free first step only.
    var pathRes = findShortestFirstSteps(state, monster, targetX, targetY, true);
    if (!pathRes.found) {
      pathRes = findShortestFirstSteps(state, monster, targetX, targetY, false);
    }
    if (!pathRes.found || pathRes.steps.length === 0) {
      return false;
    }

    if (!preferFlank || pathRes.steps.length === 1) {
      var chosen = pathRes.steps[0];
      if (!preferFlank && pathRes.steps.length > 1) {
        var bestEuclid = 1e9;
        for (var e = 0; e < pathRes.steps.length; e++) {
          var st = pathRes.steps[e];
          var ed = (st.x - targetX) * (st.x - targetX) + (st.y - targetY) * (st.y - targetY);
          if (ed < bestEuclid) {
            bestEuclid = ed;
            chosen = st;
          }
        }
      }
      monster.x = chosen.x;
      monster.y = chosen.y;
      return true;
    }

    // Wolf flanking: among shortest-path first steps, prefer the flanking one
    var allyX = null;
    var allyY = null;
    for (var i = 0; i < state.map.monsters.length; i++) {
      var other = state.map.monsters[i];
      if (other.id !== monster.id && other.hp > 0) {
        var od = Math.abs(other.x - targetX) + Math.abs(other.y - targetY);
        if (od <= 3) {
          allyX = other.x;
          allyY = other.y;
          break;
        }
      }
    }

    var bestStep = pathRes.steps[0];
    var bestScore = 1e9;
    var behindX = targetX - state.player.facing.dx;
    var behindY = targetY - state.player.facing.dy;

    for (var k = 0; k < pathRes.steps.length; k++) {
      var cand = pathRes.steps[k];
      var cEuclid = Math.sqrt(
        (cand.x - targetX) * (cand.x - targetX) + (cand.y - targetY) * (cand.y - targetY)
      );
      var cScore = cEuclid;
      if (cand.x === behindX && cand.y === behindY) {
        cScore -= 4;
      }
      if (allyX !== null) {
        var flankX = targetX + (targetX - allyX);
        var flankY = targetY + (targetY - allyY);
        var fDist = Math.abs(cand.x - flankX) + Math.abs(cand.y - flankY);
        cScore += fDist * 1.2;
      }
      if (cScore < bestScore) {
        bestScore = cScore;
        bestStep = cand;
      }
    }

    monster.x = bestStep.x;
    monster.y = bestStep.y;
    return true;
  }

  function stepMonsterAway(state, monster, fromX, fromY) {
    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    var curDist = Math.abs(monster.x - fromX) + Math.abs(monster.y - fromY);
    var best = null;
    var bestDist = curDist;

    for (var d = 0; d < dirs.length; d++) {
      var nx = monster.x + dirs[d][0];
      var ny = monster.y + dirs[d][1];
      if (!canMonsterEnter(state, monster, nx, ny)) continue;
      var dist = Math.abs(nx - fromX) + Math.abs(ny - fromY);
      if (dist > bestDist) {
        bestDist = dist;
        best = { x: nx, y: ny };
      }
    }

    if (best) {
      monster.x = best.x;
      monster.y = best.y;
      return true;
    }
    return false;
  }

  function countAliveWolves(state) {
    var count = 0;
    for (var i = 0; i < state.map.monsters.length; i++) {
      var m = state.map.monsters[i];
      if (m.hp > 0 && m.kind === 'wolf') count++;
    }
    return count;
  }

  function searchLargeMonsterPath(state, monster, targetX, targetY, ignoreOtherMonsters) {
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var sz = MapGen.getMonsterSize(monster);
    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    var dist = new Int16Array(w * h);
    var firstDir = new Int8Array(w * h);
    for (var i = 0; i < dist.length; i++) {
      dist[i] = -1;
      firstDir[i] = -1;
    }

    var startIdx = MapGen.idx(monster.x, monster.y, w);
    dist[startIdx] = 0;

    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;
    qx[tail] = monster.x;
    qy[tail] = monster.y;
    tail++;

    var curTargetDist = MapGen.distanceToMonster(monster, targetX, targetY);
    if (curTargetDist === 1) {
      return { canReachAdjacent: true, step: null };
    }

    var adjFound = false;
    var adjStepDir = -1;
    var bestNearDist = curTargetDist;
    var bestNearEuclid =
      (monster.x + (sz - 1) * 0.5 - targetX) * (monster.x + (sz - 1) * 0.5 - targetX) +
      (monster.y + (sz - 1) * 0.5 - targetY) * (monster.y + (sz - 1) * 0.5 - targetY);
    var bestNearStepDir = -1;

    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var ci = MapGen.idx(cx, cy, w);
      var cd = dist[ci];
      var cFirst = firstDir[ci];

      for (var d = 0; d < dirs.length; d++) {
        var nx = cx + dirs[d][0];
        var ny = cy + dirs[d][1];
        if (!MapGen.inBounds(nx, ny, w, h)) continue;
        var ni = MapGen.idx(nx, ny, w);
        if (dist[ni] !== -1) continue;
        if (!canMonsterEnter(state, monster, nx, ny, ignoreOtherMonsters)) continue;

        var stepDir = cd === 0 ? d : cFirst;
        dist[ni] = cd + 1;
        firstDir[ni] = stepDir;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;

        var td = MapGen.distanceToMonster({ x: nx, y: ny, size: sz }, targetX, targetY);
        if (td === 1 && !adjFound) {
          adjFound = true;
          adjStepDir = stepDir;
        }
        var mx = nx + (sz - 1) * 0.5 - targetX;
        var my = ny + (sz - 1) * 0.5 - targetY;
        var euclid = mx * mx + my * my;
        if (td < bestNearDist || (td === bestNearDist && euclid < bestNearEuclid - 0.0001)) {
          bestNearDist = td;
          bestNearEuclid = euclid;
          bestNearStepDir = stepDir;
        }
      }
    }

    var chosenDir = adjFound ? adjStepDir : bestNearStepDir;
    var step = chosenDir >= 0
      ? { x: monster.x + dirs[chosenDir][0], y: monster.y + dirs[chosenDir][1] }
      : null;

    return {
      canReachAdjacent: adjFound,
      step: step
    };
  }

  function stepBossToward(state, boss, targetX, targetY) {
    var strict = searchLargeMonsterPath(state, boss, targetX, targetY, false);
    if (strict.canReachAdjacent && strict.step) {
      boss.x = strict.step.x;
      boss.y = strict.step.y;
      return true;
    }
    var relaxed = searchLargeMonsterPath(state, boss, targetX, targetY, true);
    if (relaxed.canReachAdjacent && relaxed.step && canMonsterEnter(state, boss, relaxed.step.x, relaxed.step.y, false)) {
      boss.x = relaxed.step.x;
      boss.y = relaxed.step.y;
      return true;
    }
    if (strict.step && canMonsterEnter(state, boss, strict.step.x, strict.step.y, false)) {
      boss.x = strict.step.x;
      boss.y = strict.step.y;
      return true;
    }
    return false;
  }

  function buildWideRootTiles(state, centerX, centerY) {
    var map = state.map;
    var offsets = [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    var tiles = [];
    for (var i = 0; i < offsets.length; i++) {
      var tx = centerX + offsets[i][0];
      var ty = centerY + offsets[i][1];
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) continue;
      if (!MapGen.isWalkableTile(map.tiles[MapGen.idx(tx, ty, map.width)])) continue;
      tiles.push({ x: tx, y: ty });
    }
    return tiles;
  }

  function bossAct(state, boss, events, isPinned) {
    var player = state.player;
    var dist = MapGen.distanceToMonster(boss, player.x, player.y);
    var canSeePlayer = isMonsterVisible(state, boss) || dist <= 7;

    if (boss.rootCooldown > 0) boss.rootCooldown -= 1;
    if (boss.summonCooldown > 0) boss.summonCooldown -= 1;

    if (!canSeePlayer && !boss.awake) return;
    boss.awake = true;

    // Priority 1: Telegraph root at range (single 1-turn warning, or wide 2-turn warning)
    var hasPendingRoot = state.pendingRoots.length > 0;
    var reachCheck = searchLargeMonsterPath(state, boss, player.x, player.y, true);
    var playerUnreachable = !reachCheck.canReachAdjacent;

    // A player the boss can't reach is only rooted while in sight, never through walls from another room
    var canTargetRoot = !playerUnreachable || isMonsterVisible(state, boss);
    if (canTargetRoot && dist >= 2 && dist <= 7 && boss.rootCooldown <= 0 && !hasPendingRoot) {
      var useWide = playerUnreachable || (boss.phase === 2 && !!boss.nextRootWide);
      var rootTiles = useWide
        ? buildWideRootTiles(state, player.x, player.y)
        : [{ x: player.x, y: player.y }];
      state.pendingRoots.push({
        x: player.x,
        y: player.y,
        tiles: rootTiles,
        wide: useWide,
        turnsRemaining: useWide ? 2 : 1,
        damage: Content.MONSTERS.boss.rootDamage,
        duration: Content.MONSTERS.boss.rootDuration,
        sourceName: boss.name,
        sourceBossIndex: boss.bossIndex
      });
      if (boss.phase === 2) {
        boss.nextRootWide = !useWide;
      }
      boss.rootCooldown = Content.MONSTERS.boss.rootCooldown;
      addLog(
        state,
        useWide ? 'log.boss_root_warn_wide' : 'log.boss_root_warn',
        monsterParams(boss),
        'warn'
      );
      pushEvent(events, 'root_warn', {
        x: player.x,
        y: player.y,
        tiles: rootTiles,
        wide: useWide,
        bossX: boss.x,
        bossY: boss.y
      });
      return;
    }

    // Priority 2: Summon a wolf on any free tile around the boss's whole outline
    if (boss.summonCooldown <= 0 && countAliveWolves(state) < Content.MONSTERS.boss.maxMinions) {
      var outline = state.rng.shuffle(MapGen.monsterOutlineTiles(boss));
      for (var i = 0; i < outline.length; i++) {
        var sx = outline[i].x;
        var sy = outline[i].y;
        if (!MapGen.inBounds(sx, sy, state.map.width, state.map.height)) continue;
        if (!MapGen.isWalkableTile(state.map.tiles[MapGen.idx(sx, sy, state.map.width)])) continue;
        if (sx === player.x && sy === player.y) continue;
        if (monsterAt(state, sx, sy)) continue;

        var wolf = MapGen.makeMonster(
          'wolf',
          'm_summon_' + state.turns + '_' + state.map.monsters.length,
          sx,
          sy,
          state.floor
        );
        wolf.awake = true;
        wolf.summoned = true;
        state.map.monsters.push(wolf);
        boss.summonCooldown = Content.MONSTERS.boss.summonCooldown;
        addLog(state, 'log.boss_summon_wolf', monsterParams(boss), 'warn');
        pushEvent(events, 'summon', { x: sx, y: sy, kind: 'wolf' });
        return;
      }
    }

    // Priority 3: Melee if orthogonally adjacent to ANY body tile, otherwise advance (unless pinned)
    if (dist === 1) {
      monsterMeleePlayer(state, boss, events);
    } else if (isPinned) {
      return;
    } else if (playerUnreachable && state.map.bossPos) {
      // Player is hiding where the boss can't fit: fall back to the arena centre so it
      // neither blocks the doorway nor stands still to be burned from the corridor.
      var home = state.map.bossPos;
      if (MapGen.distanceToMonster(boss, home.x, home.y) > 1) {
        stepBossToward(state, boss, home.x, home.y);
      }
    } else {
      stepBossToward(state, boss, player.x, player.y);
    }
  }

  function stepSlingerToLineUp(state, monster, targetX, targetY) {
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var maxRange = Content.MONSTERS.slinger.aimRange;

    // Already lined up at a safe firing distance (3..6) with no wall between: hold lane
    if (isAlignedClearLine(map, monster.x, monster.y, targetX, targetY, 3, maxRange)) {
      return false;
    }

    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    function bfsFindLineUpStep(blockOtherMonsters) {
      var dist = new Int16Array(w * h);
      var firstDir = new Int8Array(w * h);
      for (var i = 0; i < dist.length; i++) {
        dist[i] = -1;
        firstDir[i] = -1;
      }

      var startIdx = MapGen.idx(monster.x, monster.y, w);
      dist[startIdx] = 0;

      var qx = new Int16Array(w * h);
      var qy = new Int16Array(w * h);
      var head = 0;
      var tail = 0;
      qx[tail] = monster.x;
      qy[tail] = monster.y;
      tail++;

      var bestPreferred = null; // distToPlayer 3..6
      var bestFallback = null; // distToPlayer === 2

      while (head < tail) {
        var cx = qx[head];
        var cy = qy[head];
        head++;
        var ci = MapGen.idx(cx, cy, w);
        var cd = dist[ci];
        var cFirst = firstDir[ci];

        if (bestPreferred && cd >= bestPreferred.steps) {
          break;
        }

        for (var d = 0; d < 4; d++) {
          var nx = cx + dirs[d][0];
          var ny = cy + dirs[d][1];
          if (!MapGen.inBounds(nx, ny, w, h)) continue;
          var ni = MapGen.idx(nx, ny, w);
          if (dist[ni] !== -1) continue;
          if (!canMonsterEnter(state, monster, nx, ny, !blockOtherMonsters)) continue;

          var stepDir = cd === 0 ? d : cFirst;
          dist[ni] = cd + 1;
          firstDir[ni] = stepDir;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;

          var lineInfo = isAlignedClearLine(map, nx, ny, targetX, targetY, 2, maxRange);
          if (lineInfo) {
            var prefScore = Math.abs(lineInfo.dist - 4);
            if (lineInfo.dist >= 3) {
              if (
                !bestPreferred ||
                cd + 1 < bestPreferred.steps ||
                (cd + 1 === bestPreferred.steps && prefScore < bestPreferred.score)
              ) {
                bestPreferred = { steps: cd + 1, score: prefScore, dir: stepDir };
              }
            } else if (!bestFallback || cd + 1 < bestFallback.steps) {
              bestFallback = { steps: cd + 1, score: prefScore, dir: stepDir };
            }
          }
        }
      }

      var chosen = bestPreferred || bestFallback;
      if (!chosen) return null;
      var sx = monster.x + dirs[chosen.dir][0];
      var sy = monster.y + dirs[chosen.dir][1];
      if (!canMonsterEnter(state, monster, sx, sy, false)) return null;
      return { x: sx, y: sy };
    }

    var step = bfsFindLineUpStep(true) || bfsFindLineUpStep(false);
    if (step) {
      monster.x = step.x;
      monster.y = step.y;
      return true;
    }
    return stepMonsterToward(state, monster, targetX, targetY, false);
  }

  function fireSlingerStone(state, monster, aim, events) {
    var tiles = aim.tiles || [];
    var shot = traceAimedShot(state, monster, aim);
    var flightTiles = shot.flightTiles;
    var hitType = shot.hitType;
    var hitMonster = shot.hitMonster;
    var rawDamage = getAimedShotDamage(monster);

    pushEvent(events, 'monster_attack', {
      monsterId: monster.id,
      kind: monster.kind,
      x: monster.x,
      y: monster.y,
      size: 1,
      targetX: tiles.length > 0 ? tiles[tiles.length - 1].x : monster.x + aim.dx,
      targetY: tiles.length > 0 ? tiles[tiles.length - 1].y : monster.y + aim.dy,
      dx: aim.dx,
      dy: aim.dy
    });

    for (var i = 0; i < shot.passedMist.length; i++) {
      var ghost = shot.passedMist[i];
      var mistParams = monsterParams(monster);
      mistParams.targetKind = ghost.kind;
      mistParams.targetBossIndex = ghost.bossIndex;
      mistParams.targetFallback = ghost.name;
      addLog(state, 'log.slinger_mist', mistParams, 'info');
      pushEvent(events, 'float_text', {
        x: ghost.x,
        y: ghost.y,
        size: MapGen.getMonsterSize(ghost),
        textKey: 'canvas.mist_bang',
        tone: 'mist'
      });
    }

    var endPt =
      flightTiles.length > 0 ? flightTiles[flightTiles.length - 1] : { x: monster.x, y: monster.y };
    pushEvent(events, 'projectile', {
      projKind: 'stone',
      monsterId: monster.id,
      fromX: monster.x,
      fromY: monster.y,
      toX: endPt.x,
      toY: endPt.y,
      dx: aim.dx,
      dy: aim.dy,
      tiles: flightTiles,
      hit: !!hitType
    });

    if (hitType === 'player') {
      var deathParams = monsterParams(monster);
      deathParams.floor = state.floor;
      // Armour applies; dodge chance does not
      var dmg = damagePlayer(
        state,
        rawDamage,
        { key: 'death.slinger_shot', params: deathParams },
        events,
        {
          kind: 'ranged',
          attackerId: monster.id,
          fromX: monster.x,
          fromY: monster.y,
          flightTiles: flightTiles.length
        }
      );
      var hitLog = monsterParams(monster);
      hitLog.amount = dmg;
      addLog(state, 'log.slinger_hit_player', hitLog, 'danger');
    } else if (hitType === 'monster' && hitMonster) {
      var mDmg = rawDamage;
      hitMonster.hp = Math.max(0, hitMonster.hp - mDmg);
      hitMonster.awake = true;
      var ffParams = monsterParams(monster);
      ffParams.targetKind = hitMonster.kind;
      ffParams.targetBossIndex = hitMonster.bossIndex;
      ffParams.targetFallback = hitMonster.name;
      ffParams.amount = mDmg;
      addLog(state, 'log.slinger_hit_monster', ffParams, 'combat');

      pushEvent(events, 'monster_hit', {
        monsterId: hitMonster.id,
        kind: hitMonster.kind,
        x: hitMonster.x,
        y: hitMonster.y,
        size: MapGen.getMonsterSize(hitMonster),
        amount: mDmg,
        effective: true,
        ranged: true,
        projKind: 'stone',
        flightTiles: flightTiles.length,
        fromX: monster.x,
        fromY: monster.y
      });

      if (hitMonster.hp <= 0) {
        handleMonsterDeath(state, hitMonster, events, {
          settledBy: monster,
          fromX: monster.x,
          fromY: monster.y
        });
      } else {
        cancelSlingerAimOnDamage(state, hitMonster, events);
        checkBossPhase2(state, hitMonster, events);
        if (MarshRules) {
          MarshRules.breakLeechLatchOnDamage(state, hitMonster, events, getMarshHooks());
        }
        if (hitMonster.kind === 'wraith') {
          hitMonster.intangibleTurns = Content.MONSTERS.wraith.intangibleTurns;
          addLog(state, 'log.wraith_turns_mist', monsterParams(hitMonster), 'warn');
          pushEvent(events, 'float_text', {
            x: hitMonster.x,
            y: hitMonster.y,
            textKey: 'canvas.mist',
            tone: 'mist'
          });
        } else if (hitMonster.kind === 'wolf') {
          var fleeHp = Math.ceil(hitMonster.maxHp * Content.MONSTERS.wolf.fleeThreshold);
          if (hitMonster.hp <= fleeHp && !hitMonster.fleeing) {
            hitMonster.fleeing = true;
            addLog(state, 'log.wolf_flees', monsterParams(hitMonster), 'info');
            pushEvent(events, 'float_text', {
              x: hitMonster.x,
              y: hitMonster.y,
              textKey: 'canvas.flee',
              tone: 'warn'
            });
          }
        }
      }
    } else {
      addLog(state, 'log.slinger_miss', monsterParams(monster), 'info');
    }
  }

  function slingerAct(state, monster, events, isPinned) {
    var player = state.player;
    var spec = Content.MONSTERS.slinger;

    // If currently aiming: fire along the fixed aimed line, then enter cooldown of 3 of its turns
    if (monster.aim) {
      var lockedAim = monster.aim;
      clearSlingerAim(state, monster);
      fireSlingerStone(state, monster, lockedAim, events);
      monster.aimCooldown = spec.aimCooldown;
      return;
    }

    // Check if aligned 2..6 tiles away with no wall between and no cooldown -> AIM
    if ((monster.aimCooldown || 0) <= 0) {
      var aligned = isAlignedClearLine(
        state.map,
        monster.x,
        monster.y,
        player.x,
        player.y,
        2,
        spec.aimRange
      );
      if (aligned) {
        var lineTiles = traceLineTiles(
          state.map,
          monster.x,
          monster.y,
          aligned.dx,
          aligned.dy,
          spec.aimRange
        );
        setSlingerAim(state, monster, aligned.dx, aligned.dy, lineTiles);
        addLog(state, 'log.slinger_aim', monsterParams(monster), 'warn');
        pushEvent(events, 'slinger_aim', {
          monsterId: monster.id,
          x: monster.x,
          y: monster.y,
          dx: aligned.dx,
          dy: aligned.dy,
          tiles: lineTiles
        });
        return;
      }
    } else {
      monster.aimCooldown -= 1;
    }

    // Not aiming: closer than 3 tiles -> step away if possible (unless pinned); if cornered/pinned and adjacent -> weak hit for 3
    var dist = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);
    if (dist < 3) {
      var stepped = !isPinned && stepMonsterAway(state, monster, player.x, player.y);
      if (!stepped && dist === 1) {
        monsterMeleePlayer(state, monster, events, spec.weakAtk);
      }
      return;
    }

    // Otherwise move toward a tile where it lines up with the player (unless pinned)
    if (!isPinned) {
      stepSlingerToLineUp(state, monster, player.x, player.y);
    }
  }

  function applyMonsterBurnStart(state, monster, events) {
    if (!monster || monster.hp <= 0 || (monster.burnTurns || 0) <= 0) return false;
    if (ForestRules && ForestRules.isFireImmune(monster)) {
      monster.burnTurns = 0;
      return false;
    }
    monster.burnTurns -= 1;
    Office.meltWax(state, monster, events, getMarshHooks());
    monster.hp = Math.max(0, monster.hp - BURN_DAMAGE);
    monster.awake = true;

    var bp = monsterParams(monster);
    bp.amount = BURN_DAMAGE;
    addLog(state, 'log.monster_burn_tick', bp, 'fire');
    pushEvent(events, 'monster_hit', {
      monsterId: monster.id,
      kind: monster.kind,
      x: monster.x,
      y: monster.y,
      size: MapGen.getMonsterSize(monster),
      amount: BURN_DAMAGE,
      effective: true,
      fire: true,
      burn: true
    });

    if (monster.hp <= 0) {
      handleMonsterDeath(state, monster, events, { grantXp: true, countKill: true, source: 'burn' });
      return true;
    }

    checkBossPhase2(state, monster, events);
    if (MarshRules) {
      MarshRules.breakLeechLatchOnDamage(state, monster, events, getMarshHooks());
    }
    if (monster.kind === 'wolf') {
      var fleeHp = Math.ceil(monster.maxHp * Content.MONSTERS.wolf.fleeThreshold);
      if (monster.hp <= fleeHp && !monster.fleeing) {
        monster.fleeing = true;
        addLog(state, 'log.wolf_fire_flees', monsterParams(monster), 'info');
      }
    }
    return false;
  }

  function onMonsterDamagedNonFatal(state, monster, events) {
    cancelSlingerAimOnDamage(state, monster, events);
    checkBossPhase2(state, monster, events);
    if (MarshRules) {
      MarshRules.breakLeechLatchOnDamage(state, monster, events, getMarshHooks());
    }
    if (monster.kind === 'wolf') {
      var fleeHp = Math.ceil(monster.maxHp * Content.MONSTERS.wolf.fleeThreshold);
      if (monster.hp <= fleeHp && !monster.fleeing) {
        monster.fleeing = true;
        addLog(state, 'log.wolf_flees', monsterParams(monster), 'info');
        pushEvent(events, 'float_text', {
          x: monster.x,
          y: monster.y,
          textKey: 'canvas.flee',
          tone: 'warn'
        });
      }
    }
  }

  var cachedMarshHooks = null;
  function getMarshHooks() {
    if (!cachedMarshHooks) {
      cachedMarshHooks = {
        addLog: addLog,
        pushEvent: pushEvent,
        damagePlayer: damagePlayer,
        monsterParams: monsterParams,
        monsterAt: monsterAt,
        isVisible: isVisible,
        isMonsterVisible: isMonsterVisible,
        handleMonsterDeath: handleMonsterDeath,
        checkLevelUp: checkLevelUp,
        payEliteCoins: payEliteCoins,
        onMonsterDamagedNonFatal: onMonsterDamagedNonFatal,
        monsterMeleePlayer: monsterMeleePlayer,
        canMonsterEnter: canMonsterEnter,
        stepMonsterToward: stepMonsterToward,
        stepMonsterAway: stepMonsterAway,
        stepBossToward: stepBossToward,
        isAlignedClearLine: isAlignedClearLine,
        traceLineTiles: traceLineTiles,
        setAim: setSlingerAim,
        clearAim: clearSlingerAim,
        act: singleMonsterAction,
        descend: descend,
        finishRun: finishRun,
        traceAimedShot: traceAimedShot,
        getAimedShotDamage: getAimedShotDamage
      };
    }
    return cachedMarshHooks;
  }

  var cachedSkillHooks = null;
  function getSkillHooks() {
    if (!cachedSkillHooks) {
      var h = getMarshHooks();
      cachedSkillHooks = {
        addLog: addLog,
        pushEvent: pushEvent,
        canMonsterEnter: canMonsterEnter,
        clearAim: h.clearAim,
        attackMonster: attackMonster,
        burnTiles: burnTiles,
        shootVolley: shootVolley,
        engine: NS.Engine
      };
    }
    return cachedSkillHooks;
  }

  function singleMonsterAction(state, monster, events) {
    if (state.status !== 'playing' || monster.hp <= 0) return;

    // Burn ticks at the start of each of the monster's own turns
    var wasBurning = (monster.burnTurns || 0) > 0;
    if (applyMonsterBurnStart(state, monster, events)) {
      return;
    }
    if (state.status !== 'playing' || monster.hp <= 0) return;

    // Burning monster standing in bog gas or dry grass ignites it
    if (wasBurning && MarshRules) {
      MarshRules.checkBurningMonsterInGas(state, monster, events, getMarshHooks(), true);
      if (state.status !== 'playing' || monster.hp <= 0) return;
    }
    if (wasBurning && ForestRules) {
      ForestRules.checkBurningMonsterInGrass(state, monster, events, getMarshHooks(), true);
      if (state.status !== 'playing' || monster.hp <= 0) return;
    }

    if (Office.losesTurn(monster)) return;

    var isPinned = (monster.pinnedTurns || 0) > 0;
    if (isPinned) {
      monster.pinnedTurns -= 1;
    }

    var prevX = monster.x;
    var prevY = monster.y;

    if (monster.isBoss) {
      if (monster.kind === 'ferryman' && Ferryman) {
        Ferryman.ferrymanAct(state, monster, events, isPinned, getMarshHooks());
        if (
          MarshRules &&
          state.status === 'playing' &&
          monster.hp > 0 &&
          (monster.burnTurns || 0) > 0 &&
          (monster.x !== prevX || monster.y !== prevY)
        ) {
          MarshRules.checkBurningMonsterInGas(state, monster, events, getMarshHooks(), false);
        }
        return;
      }
      if (monster.kind === 'smith' && Smith) {
        Smith.smithAct(state, monster, events, isPinned, getMarshHooks());
        if (
          ForestRules &&
          state.status === 'playing' &&
          monster.hp > 0 &&
          (monster.burnTurns || 0) > 0 &&
          (monster.x !== prevX || monster.y !== prevY)
        ) {
          ForestRules.checkBurningMonsterInGrass(state, monster, events, getMarshHooks(), false);
        }
        return;
      }
      if (monster.kind === 'bailiff') {
        Bailiff.act(state, monster, events, isPinned, getMarshHooks());
        return;
      }
      bossAct(state, monster, events, isPinned);
      return;
    }

    var player = state.player;
    var dist = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);

    // Wake up if visible or nearby
    if (!monster.awake) {
      if (isVisible(state, monster.x, monster.y) || dist <= 5) {
        monster.awake = true;
      } else {
        return;
      }
    }

    if (monster.guest) {
      Sites.guestAct(state, monster, events, isPinned, getMarshHooks());
    } else if (monster.kind === 'captain') {
      Camp.captainAct(state, monster, events, isPinned, getMarshHooks());
    } else if (Office.act(state, monster, events, isPinned, getMarshHooks())) {
      // copyists, pressmen and seal-bearers
    } else if (monster.kind === 'slinger') {
      slingerAct(state, monster, events, isPinned);
    } else if (monster.kind === 'leech' && MarshRules) {
      MarshRules.leechAct(state, monster, events, isPinned, getMarshHooks());
    } else if (monster.kind === 'toad' && MarshRules) {
      MarshRules.toadAct(state, monster, events, isPinned, getMarshHooks());
    } else if (monster.kind === 'wisp' && MarshRules) {
      MarshRules.wispAct(state, monster, events, isPinned, getMarshHooks());
    } else if (monster.kind === 'hound' && ForestRules) {
      ForestRules.houndAct(state, monster, events, isPinned, getMarshHooks());
    } else if (monster.kind === 'bounty' && ForestRules) {
      ForestRules.bountyAct(state, monster, events, isPinned, getMarshHooks());
    } else if (monster.kind === 'wolf') {
      // Wolf fleeing behaviour when badly hurt
      if (!monster.noFlee) {
        var fleeHp = Math.ceil(monster.maxHp * Content.MONSTERS.wolf.fleeThreshold);
        if (monster.hp <= fleeHp) {
          monster.fleeing = true;
        }
      }
      if (monster.fleeing) {
        if (!isPinned) {
          stepMonsterAway(state, monster, player.x, player.y);
        }
      } else if (dist === 1) {
        monsterMeleePlayer(state, monster, events);
      } else if (!isPinned) {
        stepMonsterToward(state, monster, player.x, player.y, true);
      }
    } else {
      if (dist === 1) {
        monsterMeleePlayer(state, monster, events);
      } else if (!isPinned) {
        stepMonsterToward(state, monster, player.x, player.y, false);
      }
    }

    if (
      MarshRules &&
      state.status === 'playing' &&
      monster.hp > 0 &&
      (monster.burnTurns || 0) > 0 &&
      (monster.x !== prevX || monster.y !== prevY)
    ) {
      MarshRules.checkBurningMonsterInGas(state, monster, events, getMarshHooks(), false);
    }
    if (
      ForestRules &&
      state.status === 'playing' &&
      monster.hp > 0 &&
      (monster.burnTurns || 0) > 0 &&
      (monster.x !== prevX || monster.y !== prevY)
    ) {
      ForestRules.checkBurningMonsterInGrass(state, monster, events, getMarshHooks(), false);
    }
  }

  function runMonsterPhase(state, events) {
    // First resolve any pending roots, bell ripples, and floods warned on prior turns
    resolvePendingRoots(state, events);
    if (state.status !== 'playing') return;
    if (!Sites.beforeMonsters(state, events, getMarshHooks()) && Ferryman) {
      Ferryman.resolvePendingBells(state, events, getMarshHooks());
      Ferryman.resolvePendingFloods(state, events, getMarshHooks());
    }
    if (state.status !== 'playing') return;

    var list = state.map.monsters.slice();
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.hp <= 0) continue;
      if (state.status !== 'playing') break;

      if (m.intangibleTurns > 0) {
        m.intangibleTurns = Math.max(0, m.intangibleTurns - 1);
      }

      var effSpeed = MarshRules ? MarshRules.getEffectiveMonsterSpeed(state, m) : m.speed;
      m.energy += effSpeed;
      var actions = 0;
      while (m.energy >= 100 && actions < 2 && state.status === 'playing' && m.hp > 0) {
        m.energy -= 100;
        actions++;
        singleMonsterAction(state, m, events);
      }
    }

    Camp.allyAct(state, events, getMarshHooks());

    // Prune dead monsters
    var alive = [];
    for (var j = 0; j < state.map.monsters.length; j++) {
      if (state.map.monsters[j].hp > 0) alive.push(state.map.monsters[j]);
    }
    state.map.monsters = alive;
  }

  function stepTurn(state, action) {
    var hpBefore = state.player.hp;
    var result = runTurn(state, action);
    if (result.acted) Ledger.afterTurn(state, action, result.events, hpBefore);
    return result;
  }

  function runTurn(state, action) {
    var events = [];
    // The card of a thing on the floor is open: choosing is the turn
    var choosing = state.status === 'prop' && action.type === 'prop';
    if (state.status !== 'playing' && !choosing) {
      return { acted: false, events: events };
    }

    var player = state.player;
    var map = state.map;
    var acted = false;
    var descended = false;
    var turnCost = 1;
    var wasBurning = ForestRules ? ForestRules.snapshotBurningTiles(map) : null;

    if (choosing) {
      var floorBefore = state.floor;
      if (!Props.choose(state, action.index, events, getMarshHooks())) return { acted: false, events: events };
      acted = true;
      descended = state.floor !== floorBefore;
    } else if (action.type === 'move') {
      var dx = action.dx || 0;
      var dy = action.dy || 0;
      if (dx !== 0 || dy !== 0) {
        player.facing = { dx: dx, dy: dy };
      }
      var nx = player.x + dx;
      var ny = player.y + dy;
      var targetMonster = monsterAt(state, nx, ny);

      if (targetMonster) {
        attackMonster(state, targetMonster, events);
        acted = true;
      } else if (player.rootedTurns > 0) {
        addLog(state, 'log.rooted_blocked', { turns: player.rootedTurns }, 'warn');
        return { acted: false, events: events };
      } else if (
        MapGen.inBounds(nx, ny, map.width, map.height) &&
        MapGen.isWalkableTile(map.tiles[MapGen.idx(nx, ny, map.width)]) &&
        !Props.solidAt(map, nx, ny)
      ) {
        if (MarshRules && MarshRules.tryBreakLatchesOnPlayerStep(state, events, getMarshHooks())) {
          acted = true;
        } else {
          player.x = nx;
          player.y = ny;
          acted = true;
          turnCost = MarshRules ? MarshRules.getPlayerWaterMoveCost(state, nx, ny) : 1;
          if (turnCost > 1) {
            addLog(state, 'log.wade_deep_water', {}, 'info');
          }
          turnCost = Math.max(turnCost, Office.onPlayerStep(state, events, getMarshHooks()));
          pickupItemIfPresent(state, events);
          if (ForestRules) {
            ForestRules.scatterAshPileAt(state, nx, ny, 'step', events, getMarshHooks());
            ForestRules.onPlayerStepCistern(state, events, getMarshHooks());
            ForestRules.onPlayerStepCharred(state, getStats(player), events, getMarshHooks());
          }
          if (map.tiles[MapGen.idx(nx, ny, map.width)] === MapGen.TILE.STAIRS) {
            var curStairsArea = getCurrentArea(state);
            if (curStairsArea && curStairsArea.finalExit && state.floor >= curStairsArea.lastFloor) {
              addLog(state, 'log.marsh_exit_hint', {}, 'story');
            } else {
              var inForest = !!curStairsArea && curStairsArea.id === 'ash_forest';
              var stairsKey = !inForest
                ? 'log.stairs_hint'
                : state.floor + 1 >= curStairsArea.lastFloor
                  ? 'log.stairs_hint_forge'
                  : 'log.stairs_hint_forest';
              addLog(state, stairsKey, {}, 'story');
            }
          }
        }
      } else {
        // Barred front of the strongroom: reading the tags takes no turn
        if (Strongroom.isRoomTile(map, nx, ny)) Strongroom.open(state);
        else Props.open(state, Props.solidAt(map, nx, ny));
        return { acted: false, events: events };
      }
    } else if (action.type === 'wait') {
      acted = true;
      addLog(state, 'log.wait', {}, 'info');
    } else if (action.type === 'swap_blade') {
      var targetBlade = action.blade;
      if (targetBlade !== 'steel' && targetBlade !== 'silver') {
        return { acted: false, events: events };
      }
      if (player.blade === targetBlade) {
        addLog(state, 'log.blade_already', { bladeKey: targetBlade }, 'info');
        return { acted: false, events: events };
      }
      player.blade = targetBlade;
      var swapStats = getStats(player);
      if (hasPerk(player, 'turning_blade') || swapStats.swapMeleeBonus > 0) {
        player.swapBonusTurns = TURNING_BLADE_TURNS;
      }
      if (swapStats.swapStamina > 0) {
        var staBefore = player.stamina;
        player.stamina = Math.min(player.maxStamina, player.stamina + swapStats.swapStamina);
        var staGain = player.stamina - staBefore;
        if (staGain > 0) {
          pushEvent(events, 'float_text', { x: player.x, y: player.y, text: '+' + staGain + ' STA', tone: 'good' });
        }
      }
      acted = true;
      addLog(state, 'log.blade_swap', { bladeKey: targetBlade }, 'info');
      pushEvent(events, 'blade_swap', { blade: targetBlade });
    } else if (action.type === 'potion') {
      if (player.potions <= 0) {
        addLog(state, 'log.no_potions', {}, 'warn');
        return { acted: false, events: events };
      }
      // Nothing to heal: keep the potion, the turn and a clean stomach
      if (player.hp >= player.maxHp) {
        addLog(state, 'log.potion_not_hurt', {}, 'info');
        return { acted: false, events: events };
      }
      var stats = getStats(player);
      player.potions -= 1;
      var beforeHp = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + stats.potionHeal);
      var healed = player.hp - beforeHp;
      player.toxicity = Math.min(stats.maxTox, player.toxicity + stats.potionTox);
      acted = true;
      addLog(
        state,
        'log.drink_potion',
        { healed: healed, tox: stats.potionTox },
        player.toxicity > stats.toxThreshold ? 'warn' : 'good'
      );
      pushEvent(events, 'heal', { x: player.x, y: player.y, amount: healed });
    } else if (action.type === 'oil') {
      if (player.oils <= 0) {
        addLog(state, 'log.no_oils', {}, 'warn');
        return { acted: false, events: events };
      }
      var oilStats = getStats(player);
      var oilHits = oilStats.oilHits + Passives.getOilBonusCharges(state);
      if (player.oilCharges[player.blade] >= oilHits) {
        addLog(state, 'log.oil_already_full', { bladeKey: player.blade }, 'info');
        return { acted: false, events: events };
      }
      player.oils -= 1;
      player.oilCharges[player.blade] = oilHits;
      acted = true;
      addLog(
        state,
        'log.apply_oil',
        { bladeKey: player.blade, bonus: oilStats.oilDamage, hits: oilHits },
        'good'
      );
      pushEvent(events, 'float_text', {
        x: player.x,
        y: player.y,
        textKey: 'canvas.oiled',
        tone: 'good'
      });
    } else if (action.type === 'fire') {
      acted = castFire(state, events);
      if (!acted) return { acted: false, events: events };
    } else if (action.type === 'skill') {
      acted = Skills ? Skills.useSkill(state, events, getSkillHooks()) : false;
      if (!acted) return { acted: false, events: events };
    } else if (action.type === 'crossbow') {
      acted = useCrossbow(state, events);
      if (!acted) return { acted: false, events: events };
    } else if (action.type === 'stairs') {
      if (map.tiles[MapGen.idx(player.x, player.y, map.width)] !== MapGen.TILE.STAIRS) {
        addLog(state, 'log.no_stairs', {}, 'info');
        return { acted: false, events: events };
      }
      var curArea = getCurrentArea(state);
      var areaLastFloor = curArea ? curArea.lastFloor : Content.getMaxFloor(getAreas(state));
      if (state.floor >= areaLastFloor) {
        if (curArea && curArea.finalExit) {
          state.status = 'victory';
          state.victoryAreaId = curArea.id;
          state.pendingRoots = [];
          state.pendingAims = [];
          state.pendingBursts = [];
          player.rootedTurns = 0;
          addLog(state, 'log.marsh_victory', {}, 'victory');
          Ledger.onFloorLeave(state);
          pushEvent(events, 'victory', { areaId: curArea.id, floor: state.floor });
          acted = true;
          descended = true;
        } else {
          return { acted: false, events: events };
        }
      } else {
        descend(state, events);
        acted = true;
        descended = true;
      }
    }

    if (!acted) {
      return { acted: false, events: events };
    }

    state.turns += 1;
    recomputeFov(state);

    // If victory, death, levelup, waypoint, or stairs descent happened, skip monster counter-turn on this tick
    if (state.status === 'playing' && !descended) {
      for (var tStep = 0; tStep < turnCost && state.status === 'playing'; tStep++) {
        if (tStep > 0) {
          state.turns += 1;
          wasBurning = ForestRules ? ForestRules.snapshotBurningTiles(state.map) : null;
        }
        applyEndOfTurnPlayerEffects(state, events, tStep === 0 ? action.type : 'move');
        if (state.status === 'playing') {
          runMonsterPhase(state, events);
        }
        if (ForestRules && (state.status === 'playing' || state.status === 'levelup')) {
          ForestRules.resolveEndOfTurnFire(state, wasBurning, events, getMarshHooks());
          // Prune any monsters killed by end-of-turn fire
          var aliveAfterFire = [];
          for (var af = 0; af < state.map.monsters.length; af++) {
            if (state.map.monsters[af].hp > 0) aliveAfterFire.push(state.map.monsters[af]);
          }
          state.map.monsters = aliveAfterFire;
        }
        Office.endOfTurn(state, events, getMarshHooks());
        // Wet/soaked turns count down after end-of-turn fire unless still standing in the cistern
        if (
          state.status === 'playing' &&
          (player.wetTurns || 0) > 0 &&
          !(ForestRules && ForestRules.isCisternAt && ForestRules.isCisternAt(state.map, player.x, player.y))
        ) {
          player.wetTurns = Math.max(0, player.wetTurns - 1);
          if (player.wetTurns === 0) delete player.wetTurns;
        }
        if (ForestRules && state.status === 'playing') {
          ForestRules.tickAshPiles(state, events, getMarshHooks());
        }
        if (Smith && state.status === 'playing') {
          Smith.tickTroughs(state, events, getMarshHooks());
        }
        recomputeFov(state);
      }
    }

    if (NS.Hints && NS.Hints.applyRunHints && state.status === 'playing') {
      NS.Hints.applyRunHints(state, addLog);
    }

    // Never leave transient _emberFresh flag on any monster after stepTurn returns
    if (state.map && Array.isArray(state.map.monsters)) {
      for (var cf = 0; cf < state.map.monsters.length; cf++) {
        if (state.map.monsters[cf]._emberFresh) {
          delete state.map.monsters[cf]._emberFresh;
        }
      }
    }

    return { acted: true, events: events };
  }

  // Down one floor, on foot
  function descend(state, events) {
    Ledger.onFloorLeave(state);
    Camp.onLeaveFloor(state, addLog);
    state.floor += 1;
    state.pendingRoots = [];
    state.pendingAims = [];
    state.pendingBursts = [];
    state.pendingFloods = [];
    state.pendingBells = [];
    state.player.rootedTurns = 0;
    state.map = buildFloorForState(state, state.floor);
    state.player.x = state.map.startPos.x;
    state.player.y = state.map.startPos.y;
    var noteKey = state.floor - 1 < Content.FLOOR_NOTES.length
      ? 'floor.note.' + (state.floor - 1)
      : 'floor.note.default';
    addLog(state, noteKey, {}, 'story');
    pushEvent(events, 'descend', { floor: state.floor });
    var waypointApi = NS.Waypoint || Waypoint;
    if (waypointApi && waypointApi.shouldTriggerWaypoint(state)) {
      waypointApi.openWaypoint(state);
      pushEvent(events, 'waypoint_open', { floor: state.floor });
    }
    enterFloor(state);
  }

  function normalizeKitId(kitId) {
    return kitId === 'swordsman' || kitId === 'firekeeper' || kitId === 'crossbowman' ? kitId : 'prisoner';
  }

  // Arriving on a floor on foot or from a village: road rewards first, then the Ash Altar.
  // Building or loading a floor never opens it.
  function enterFloor(state) {
    var reward = Shrine2.grantRiskyForestReward(state);
    if (reward.granted) {
      addLog(state, 'log.risky_forest_reward', { temper: reward.temper, oil: reward.oil, bolts: reward.fireBolts }, 'good');
    }
    if (state.map.strongroom) addLog(state, 'log.strongroom_here', {}, 'story');
    Sites.onEnter(state, addLog);
    Camp.onEnter(state, addLog);
    Office.onEnter(state, addLog);
    Ledger.onFloorEnter(state);
    if (Shrine2.shouldOfferShrine2(state)) Shrine2.openShrine2(state);
    // Boss XP is earned on the way to a village; the level is taken on arriving (after the altar, if one is open)
    checkLevelUp(state, []);
  }

  function chooseStrongroom(state, index) {
    var res = Strongroom.choose(state, index);
    if (!res.ok) return res;
    addLog(state, 'log.strongroom_take', { gearId: res.relicId, oils: res.cost }, 'level');
    addLog(state, 'log.strongroom_after', {}, 'story');
    recomputeFov(state);
    return res;
  }

  function chooseShrine2(state, index, subIndex) {
    var res = Shrine2.chooseShrine2(state, index, subIndex);
    if (!res.ok) return res;
    if (res.pendingPick) return res;
    var d = res.details;
    if (res.choiceId === 'blood_temper') {
      addLog(state, 'log.shrine2_blood_temper', { cost: d.maxHpBefore - d.maxHpAfter, bonus: d.steelBonusAfter - d.steelBonusBefore }, 'level');
    } else if (res.choiceId === 'ashen_pact') {
      var tox = d.toxAfter - d.toxBefore;
      if (d.upgradeId) addLog(state, 'log.shrine2_pact_skill', { tox: tox, skillUpId: d.upgradeId }, 'level');
      else addLog(state, 'log.shrine2_pact_stamina', { tox: tox, stamina: d.maxStaminaAfter - d.maxStaminaBefore }, 'level');
    } else {
      addLog(state, 'log.shrine2_stash', {
        potions: d.potAfter - d.potBefore,
        oils: d.oilAfter - d.oilBefore,
        fire: d.boltsFireAfter - d.boltsFireBefore,
        barbed: d.boltsBarbedAfter - d.boltsBarbedBefore
      }, 'good');
    }
    recomputeFov(state);
    checkLevelUp(state, []);
    return res;
  }

  function backFromShrine2Pact(state) {
    return Shrine2.backFromPactPick(state);
  }

  function chooseWaypoint(state, index) {
    var waypointApi = NS.Waypoint || Waypoint;
    if (!waypointApi) return { ok: false, reason: 'missing_waypoint' };
    return waypointApi.chooseWaypoint(state, index, {
      addLog: addLog,
      recomputeFov: recomputeFov
    });
  }

  NS.Engine = {
    MAX_FLOOR: MAX_FLOOR,
    MAX_BOLTS: MAX_BOLTS,
    MAX_SPECIAL_BOLTS: MAX_SPECIAL_BOLTS,
    BURN_DAMAGE: BURN_DAMAGE,
    BURN_TURNS: BURN_TURNS,
    PIN_TURNS_NORMAL: PIN_TURNS_NORMAL,
    PIN_TURNS_BOSS: PIN_TURNS_BOSS,
    EMBER_MARK_TURNS: EMBER_MARK_TURNS,
    EMBER_MARK_BONUS: EMBER_MARK_BONUS,
    TURNING_BLADE_TURNS: TURNING_BLADE_TURNS,
    TURNING_BLADE_BONUS: TURNING_BLADE_BONUS,
    EVENT_FIRE_AT: EVENT_FIRE_AT,
    createGame: createGame,
    stepTurn: stepTurn,
    choosePerk: choosePerk,
    chooseWaypoint: chooseWaypoint,
    enterFloor: enterFloor,
    chooseShrine2: chooseShrine2,
    chooseStrongroom: chooseStrongroom,
    backFromShrine2Pact: backFromShrine2Pact,
    cycleBoltType: cycleBoltType,
    getBoltCount: getBoltCount,
    setBoltCount: setBoltCount,
    getBoltMax: getBoltMax,
    hasAnySpecialBolts: hasAnySpecialBolts,
    getAreas: getAreas,
    getCurrentArea: getCurrentArea,
    buildFloorForState: buildFloorForState,
    addLog: addLog,
    getStats: getStats,
    isBladeEffective: isBladeEffective,
    computePlayerMeleeDamage: computePlayerMeleeDamage,
    spendMeleeBonuses: spendMeleeBonuses,
    computePlayerDamage: computePlayerDamage,
    damagePlayer: damagePlayer,
    applyEliteStrike: applyEliteStrike,
    getAimPreview: getAimPreview,
    computeFireTiles: computeFireTiles,
    getFireConeTiles: getFireConeTiles,
    getFirePreviewForPerk: getFirePreviewForPerk,
    recomputeFov: recomputeFov,
    isVisible: isVisible,
    isMonsterVisible: isMonsterVisible,
    monsterAt: monsterAt
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Engine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
