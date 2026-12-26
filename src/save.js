(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var Progress = NS.Progress || (typeof require === 'function' ? require('./progress.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Curses = NS.Curses || (typeof require === 'function' ? require('./curses.js') : null);
  var Elites = NS.Elites || (typeof require === 'function' ? require('./elites.js') : null);
  var Shrine2 = NS.Shrine2 || (typeof require === 'function' ? require('./shrine2.js') : null);
  var Strongroom = NS.Strongroom || (typeof require === 'function' ? require('./strongroom.js') : null);
  var Props = NS.Props || (typeof require === 'function' ? require('./props.js') : null);
  var Sites = NS.Sites || (typeof require === 'function' ? require('./sites.js') : null);
  var Cutscenes = NS.Cutscenes || (typeof require === 'function' ? require('./cutscenes.js') : null);
  var Ledger = NS.Ledger || (typeof require === 'function' ? require('./ledger.js') : null);

  var SAVE_STORAGE_KEY = 'ash_bogiron_save_v1';
  var SAVE_FORMAT = 'ash_bogiron_save';
  var SAVE_VERSION = 1;
  var VALID_STATUSES = {
    playing: true,
    levelup: true,
    waypoint: true,
    shrine2: true,
    village: true,
    route: true
  };
  var VALID_BOLT_TYPES = {
    normal: true,
    fire: true,
    barbed: true
  };

  function safeGetLocalStorage() {
    try {
      if (typeof root !== 'undefined' && root.localStorage) {
        return root.localStorage;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  function isFiniteInt(n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
  }

  function packUint8Digits(arr) {
    var chars = new Array(arr.length);
    for (var i = 0; i < arr.length; i++) {
      var v = arr[i];
      chars[i] = String(v >= 0 && v <= 9 ? v : 0);
    }
    return chars.join('');
  }

  function unpackUint8Digits(str, expectedLen, maxVal) {
    if (typeof str !== 'string' || str.length !== expectedLen) return null;
    var out = new Uint8Array(expectedLen);
    for (var i = 0; i < expectedLen; i++) {
      var code = str.charCodeAt(i) - 48;
      if (code < 0 || code > maxVal) return null;
      out[i] = code;
    }
    return out;
  }

  // Elite marks of a monster or of the ash pile it left; unknown affixes are dropped
  function copyEliteFields(from, to) {
    if (!Elites.getAffix(from)) return;
    to.elite = from.elite;
    if (isFiniteInt(from.eliteArmor) && from.eliteArmor > 0) to.eliteArmor = from.eliteArmor;
    if (isFiniteInt(from.eliteCoins) && from.eliteCoins > 0) to.eliteCoins = from.eliteCoins;
    if (from.fireImmune) to.fireImmune = true;
  }

  function cloneMonsterForSave(m) {
    var out = {
      id: m.id,
      kind: m.kind,
      name: m.name,
      bossIndex: typeof m.bossIndex === 'number' ? m.bossIndex : null,
      category: m.category,
      glyph: m.glyph,
      x: m.x,
      y: m.y,
      hp: m.hp,
      maxHp: m.maxHp,
      atk: m.atk,
      speed: m.speed,
      energy: m.energy,
      xp: m.xp,
      isBoss: !!m.isBoss,
      phaseWalls: !!m.phaseWalls,
      intangibleTurns: m.intangibleTurns || 0,
      fleeing: !!m.fleeing,
      awake: !!m.awake,
      rootCooldown: m.rootCooldown || 0,
      summonCooldown: m.summonCooldown || 0,
      lastAction: m.lastAction || null
    };
    if (m.size && m.size !== 1) out.size = m.size;
    if (typeof m.phase === 'number') out.phase = m.phase;
    if (typeof m.nextRootWide === 'boolean') out.nextRootWide = m.nextRootWide;
    if (typeof m.aimCooldown === 'number') out.aimCooldown = m.aimCooldown;
    if (m.veteran) out.veteran = true;
    if (m.pack) out.pack = true;
    copyEliteFields(m, out);
    if (m.bloodMoonApplied) out.bloodMoonApplied = true;
    if (m.kind === 'leech') {
      out.latched = !!m.latched;
      out.latchCooldown = m.latchCooldown || 0;
    } else if (m.kind === 'toad') {
      out.tongueCooldown = m.tongueCooldown || 0;
      out.recovering = !!m.recovering;
    } else if (m.kind === 'wisp') {
      out.burstCooldown = m.burstCooldown || 0;
    } else if (m.kind === 'ferryman') {
      out.hookCooldown = m.hookCooldown || 0;
      out.bellCooldown = m.bellCooldown || 0;
      out.floodCooldown = m.floodCooldown || 0;
      out.shoveCooldown = m.shoveCooldown || 0;
      out.stuckTurns = m.stuckTurns || 0;
      out.stuckPost = m.stuckPost
        ? {
            x: m.stuckPost.x,
            y: m.stuckPost.y,
            fromX: m.stuckPost.fromX,
            fromY: m.stuckPost.fromY
          }
        : null;
    } else if (m.kind === 'hound') {
      out.trailCooldown = m.trailCooldown || 0;
    } else if (m.kind === 'bounty') {
      out.reloading = !!m.reloading;
    } else if (m.kind === 'cinder') {
      out.revived = !!m.revived;
    } else if (m.kind === 'smith') {
      out.cooledTurns = m.cooledTurns || 0;
      out.stunTurns = m.stunTurns || 0;
      out.slamCooldown = m.slamCooldown || 0;
      out.shackleCooldown = m.shackleCooldown || 0;
    }
    (Content.MONSTERS[m.kind] && Content.MONSTERS[m.kind].keep || []).forEach(function (k) {
      if (m[k]) out[k] = m[k];
    });
    ['wax', 'cracked', 'stagger'].forEach(function (k) {
      if (m[k]) out[k] = m[k];
    });
    if (m.summoned) out.summoned = true;
    if (m.guest) out.guest = true;
    if (m.reaching) out.reaching = m.reaching;
    if (m.noCoin) out.noCoin = true;
    if (m.burnTurns > 0) out.burnTurns = m.burnTurns;
    if (m.burnByPlayer === false) out.burnByPlayer = false;
    if (m.pinnedTurns > 0) out.pinnedTurns = m.pinnedTurns;
    if (m.emberMarkTurns > 0) out.emberMarkTurns = m.emberMarkTurns;
    return out;
  }

  function serializeState(state) {
    // Reading the strongroom's tags is not a saved state: a reload puts the hunter back at the bars
    // (the same goes for the card of anything else on the floor)
    var status = state && (state.status === 'strongroom' || state.status === 'prop') ? 'playing' : state && state.status;
    if (!state || !VALID_STATUSES[status] || !state.map || !state.player || !state.rng) {
      return null;
    }

    var map = state.map;
    var p = state.player;
    var upg = p.upgrades || {};

    var monsters = [];
    for (var mi = 0; mi < map.monsters.length; mi++) {
      monsters.push(cloneMonsterForSave(map.monsters[mi]));
    }

    var items = [];
    for (var ii = 0; ii < map.items.length; ii++) {
      var it = map.items[ii];
      var copy = {
        id: it.id,
        type: it.type,
        gearId: it.gearId || null,
        name: it.name,
        glyph: it.glyph
      };
      if (typeof it.count === 'number') copy.count = it.count;
      copy.x = it.x;
      copy.y = it.y;
      if (it.boltType) copy.boltType = it.boltType;
      items.push(copy);
    }

    var rooms = [];
    if (Array.isArray(map.rooms)) {
      for (var ri = 0; ri < map.rooms.length; ri++) {
        var r = map.rooms[ri];
        rooms.push({ x: r.x, y: r.y, w: r.w, h: r.h });
      }
    }

    var pendingRoots = [];
    if (Array.isArray(state.pendingRoots)) {
      for (var pr = 0; pr < state.pendingRoots.length; pr++) {
        var rt = state.pendingRoots[pr];
        var rtTiles = [];
        if (Array.isArray(rt.tiles)) {
          for (var rti = 0; rti < rt.tiles.length; rti++) {
            rtTiles.push({ x: rt.tiles[rti].x, y: rt.tiles[rti].y });
          }
        }
        pendingRoots.push({
          x: rt.x,
          y: rt.y,
          tiles: rtTiles,
          wide: !!rt.wide,
          turnsRemaining: rt.turnsRemaining,
          damage: rt.damage,
          duration: rt.duration,
          sourceName: rt.sourceName,
          sourceBossIndex: typeof rt.sourceBossIndex === 'number' ? rt.sourceBossIndex : null
        });
      }
    }

    var pendingAims = [];
    if (Array.isArray(state.pendingAims)) {
      for (var pa = 0; pa < state.pendingAims.length; pa++) {
        var am = state.pendingAims[pa];
        var amTiles = [];
        if (Array.isArray(am.tiles)) {
          for (var ati = 0; ati < am.tiles.length; ati++) {
            amTiles.push({ x: am.tiles[ati].x, y: am.tiles[ati].y });
          }
        }
        pendingAims.push({
          kind: am.kind || 'slinger_stone',
          monsterId: am.monsterId,
          fromX: am.fromX,
          fromY: am.fromY,
          dx: am.dx,
          dy: am.dy,
          tiles: amTiles
        });
      }
    }

    var pendingBursts = [];
    if (Array.isArray(state.pendingBursts)) {
      for (var pb = 0; pb < state.pendingBursts.length; pb++) {
        var br = state.pendingBursts[pb];
        var brTiles = [];
        if (Array.isArray(br.tiles)) {
          for (var bti = 0; bti < br.tiles.length; bti++) {
            brTiles.push({ x: br.tiles[bti].x, y: br.tiles[bti].y });
          }
        }
        var burstCopy = {
          monsterId: br.monsterId,
          x: br.x,
          y: br.y,
          tiles: brTiles,
          turnsRemaining: br.turnsRemaining
        };
        if (br.kind) burstCopy.kind = br.kind;
        pendingBursts.push(burstCopy);
      }
    }

    var pendingFloods = [];
    if (Array.isArray(state.pendingFloods)) {
      for (var pf = 0; pf < state.pendingFloods.length; pf++) {
        var fl = state.pendingFloods[pf];
        var flPatches = [];
        if (Array.isArray(fl.patches)) {
          for (var fp = 0; fp < fl.patches.length; fp++) {
            var patchCopy = [];
            for (var ft = 0; ft < fl.patches[fp].length; ft++) {
              patchCopy.push({ x: fl.patches[fp][ft].x, y: fl.patches[fp][ft].y });
            }
            flPatches.push(patchCopy);
          }
        }
        pendingFloods.push({
          patches: flPatches,
          turnsRemaining: fl.turnsRemaining
        });
      }
    }

    var pendingBells = [];
    if (Array.isArray(state.pendingBells)) {
      for (var pbl = 0; pbl < state.pendingBells.length; pbl++) {
        var bl = state.pendingBells[pbl];
        pendingBells.push({
          x: bl.x,
          y: bl.y,
          turnsRemaining: bl.turnsRemaining
        });
      }
    }

    var ferrymanMetaCopy = null;
    if (map.ferrymanMeta && typeof map.ferrymanMeta === 'object') {
      var corpseCopy = [];
      if (Array.isArray(map.ferrymanMeta.corpseTiles)) {
        for (var ct = 0; ct < map.ferrymanMeta.corpseTiles.length; ct++) {
          corpseCopy.push({
            x: map.ferrymanMeta.corpseTiles[ct].x,
            y: map.ferrymanMeta.corpseTiles[ct].y
          });
        }
      }
      ferrymanMetaCopy = {
        initialDryArenaCount: map.ferrymanMeta.initialDryArenaCount || 0,
        landingMask: map.ferrymanMeta.landingMask
          ? packUint8Digits(map.ferrymanMeta.landingMask)
          : null,
        corpseTiles: corpseCopy
      };
    }

    var pendingPerkIds = null;
    if (Array.isArray(state.pendingPerks)) {
      pendingPerkIds = [];
      for (var pk = 0; pk < state.pendingPerks.length; pk++) {
        pendingPerkIds.push(state.pendingPerks[pk].id);
      }
    }

    var logCopy = [];
    if (Array.isArray(state.log)) {
      for (var li = 0; li < state.log.length; li++) {
        var entry = state.log[li];
        logCopy.push({
          turn: entry.turn,
          key: entry.key,
          params: entry.params || {},
          tone: entry.tone || 'info'
        });
      }
    }

    var spawnedGearIds = {};
    if (state.spawnedGearIds && typeof state.spawnedGearIds === 'object') {
      for (var gk in state.spawnedGearIds) {
        if (Object.prototype.hasOwnProperty.call(state.spawnedGearIds, gk) && state.spawnedGearIds[gk]) {
          spawnedGearIds[gk] = true;
        }
      }
    }

    var villageCopy = null;
    if (state.village && typeof state.village === 'object') {
      villageCopy = {
        areaIndex: state.village.areaIndex || 0,
        contractCoins: state.village.contractCoins || 0,
        killCoins: state.village.killCoins || 0,
        routeBonusCoins: state.village.routeBonusCoins || 0,
        totalEarned: state.village.totalEarned || 0,
        rested: !!state.village.rested,
        areaUnlockId: state.village.areaUnlockId || null,
        earnedUnlockId: state.village.earnedUnlockId || null
      };
      if (state.village.fareCoins) villageCopy.fareCoins = state.village.fareCoins;
    }

    var routesCopy = {};
    if (state.routes && typeof state.routes === 'object') {
      for (var rk2 in state.routes) {
        if (
          Object.prototype.hasOwnProperty.call(state.routes, rk2) &&
          (state.routes[rk2] === 'safe' || state.routes[rk2] === 'risky')
        ) {
          routesCopy[rk2] = state.routes[rk2];
        }
      }
    }

    var routeBonusPaidCopy = {};
    var hasRouteBonusPaid = false;
    if (state.routeBonusPaid && typeof state.routeBonusPaid === 'object') {
      for (var bp in state.routeBonusPaid) {
        if (Object.prototype.hasOwnProperty.call(state.routeBonusPaid, bp) && state.routeBonusPaid[bp]) {
          routeBonusPaidCopy[bp] = true;
          hasRouteBonusPaid = true;
        }
      }
    }

    var pendingRouteCopy = null;
    if (state.status === 'route' && state.pendingRoute && typeof state.pendingRoute === 'object') {
      pendingRouteCopy = {
        areaId: String(state.pendingRoute.areaId || ''),
        areaIndex: isFiniteInt(state.pendingRoute.areaIndex) ? state.pendingRoute.areaIndex : 0
      };
    }

    var payload = {
      format: SAVE_FORMAT,
      v: SAVE_VERSION,
      seed: String(state.seed),
      difficulty: state.difficulty === 'easy' ? 'easy' : 'normal',
      kit: typeof state.kit === 'string' && state.kit ? state.kit : 'prisoner',
      skillUpgrades: Array.isArray(state.skillUpgrades) ? state.skillUpgrades.slice() : [],
      rngState: state.rng.getState() >>> 0,
      floorSeeds: state.floorSeeds.slice(),
      contract: {
        villageIndex: state.contract.villageIndex,
        employerIndex: state.contract.employerIndex,
        ruinIndex: state.contract.ruinIndex,
        bossIndex: state.contract.bossIndex,
        rewardIndex: state.contract.rewardIndex,
        hookIndex: state.contract.hookIndex,
        village: state.contract.village,
        employer: state.contract.employer,
        ruin: state.contract.ruin,
        bossName: state.contract.bossName,
        reward: state.contract.reward,
        rewardCoins:
          typeof state.contract.rewardCoins === 'number'
            ? state.contract.rewardCoins
            : Content.REWARD_COINS[state.contract.rewardIndex] || 0,
        summary: state.contract.summary,
        title: state.contract.title
      },
      areaIndex: typeof state.areaIndex === 'number' ? state.areaIndex : 0,
      areaKills: typeof state.areaKills === 'number' ? state.areaKills : 0,
      bossesSlain: isFiniteInt(state.bossesSlain) ? state.bossesSlain : 0,
      floor: state.floor,
      turns: state.turns,
      kills: state.kills,
      status: status,
      waypointDone: !!state.waypointDone,
      pendingWaypoint:
        state.pendingWaypoint && typeof state.pendingWaypoint === 'object'
          ? {
              floor: isFiniteInt(state.pendingWaypoint.floor) ? state.pendingWaypoint.floor : 3,
              relicId: state.pendingWaypoint.relicId || null
            }
          : null,
      spawnedGearIds: spawnedGearIds,
      unlocked: Array.isArray(state.unlocked) ? state.unlocked.slice() : [],
      routes: routesCopy,
      pendingRoute: pendingRouteCopy,
      village: villageCopy,
      pendingPerkIds: pendingPerkIds,
      pendingRoots: pendingRoots,
      pendingAims: pendingAims,
      pendingBursts: pendingBursts,
      log: logCopy,
      player: {
        x: p.x,
        y: p.y,
        hp: p.hp,
        maxHp: p.maxHp,
        stamina: p.stamina,
        maxStamina: p.maxStamina,
        toxicity: p.toxicity,
        level: p.level,
        xp: p.xp,
        nextXp: p.nextXp,
        blade: p.blade,
        oilCharges: {
          steel: p.oilCharges ? p.oilCharges.steel || 0 : 0,
          silver: p.oilCharges ? p.oilCharges.silver || 0 : 0
        },
        potions: p.potions,
        oils: p.oils,
        crossbowLoaded: !!p.crossbowLoaded,
        loadedBolt: p.crossbowLoaded ? p.loadedBolt || 'normal' : null,
        selectedBolt: p.selectedBolt || 'normal',
        bolts: p.bolts,
        boltsFire: p.boltsFire || 0,
        boltsBarbed: p.boltsBarbed || 0,
        coins: p.coins || 0,
        upgrades: {
          steel: upg.steel || 0,
          silver: upg.silver || 0,
          armor: upg.armor || 0,
          crossbow: upg.crossbow || 0,
          antler_charm: upg.antler_charm || 0
        },
        baseDamage: p.baseDamage,
        baseArmor: p.baseArmor,
        facing: {
          dx: p.facing && typeof p.facing.dx === 'number' ? p.facing.dx : 1,
          dy: p.facing && typeof p.facing.dy === 'number' ? p.facing.dy : 0
        },
        rootedTurns: p.rootedTurns || 0,
        gear: Array.isArray(p.gear) ? p.gear.slice() : [],
        perks: Array.isArray(p.perks) ? p.perks.slice() : []
      },
      map: {
        floor: map.floor,
        areaId: map.areaId || null,
        width: map.width,
        height: map.height,
        tiles: packUint8Digits(map.tiles),
        gas: map.gas ? packUint8Digits(map.gas) : null,
        explored: packUint8Digits(map.explored),
        rooms: rooms,
        startPos: map.startPos ? { x: map.startPos.x, y: map.startPos.y } : { x: p.x, y: p.y },
        stairsPos: map.stairsPos ? { x: map.stairsPos.x, y: map.stairsPos.y } : null,
        bossPos: map.bossPos ? { x: map.bossPos.x, y: map.bossPos.y } : null,
        items: items,
        monsters: monsters
      }
    };

    var ledger = Ledger.sanitize(state.ledger);
    if (ledger) payload.ledger = ledger;
    var curses = Curses.getActiveCurses(state);
    if (curses.length > 0) payload.curses = curses;
    if (state.shrine2Used) payload.shrine2Used = true;
    if (state.riskyForestRewarded) payload.riskyForestRewarded = true;
    if (Cutscenes && state.seenCutscenes) {
      var seenClean = Cutscenes.sanitizeSeen(state.seenCutscenes);
      if (Object.keys(seenClean).length > 0) payload.seenCutscenes = seenClean;
    }
    // The cards are rebuilt from the player on load, so only the open altar itself is kept
    if (state.status === 'shrine2' && state.pendingShrine2) {
      payload.pendingShrine2 = { floor: state.floor };
      if (state.pendingShrine2.stage === 'pact_pick') payload.pendingShrine2.stage = 'pact_pick';
    }
    ['braceTurns', 'steelBonus', 'silverBonus', 'wetTurns'].forEach(function (k) {
      if (isFiniteInt(p[k]) && p[k] > 0) payload.player[k] = p[k];
    });
    if (hasRouteBonusPaid) {
      payload.routeBonusPaid = routeBonusPaidCopy;
    }
    if (pendingFloods.length > 0) {
      payload.pendingFloods = pendingFloods;
    }
    if (pendingBells.length > 0) {
      payload.pendingBells = pendingBells;
    }
    if (ferrymanMetaCopy) {
      payload.map.ferrymanMeta = ferrymanMetaCopy;
    }
    if (map.grass) {
      payload.map.grass = packUint8Digits(map.grass);
    }
    if (map.fire) {
      payload.map.fire = packUint8Digits(map.fire);
    }
    if (map.charred) {
      var hasCharred = false;
      for (var chIdx = 0; chIdx < map.charred.length; chIdx++) {
        if (map.charred[chIdx] > 0) {
          hasCharred = true;
          break;
        }
      }
      if (hasCharred) payload.map.charred = packUint8Digits(map.charred);
    }
    if (Array.isArray(map.cisterns) && map.cisterns.length > 0) {
      payload.map.cisterns = map.cisterns.map(function (cs) {
        return { x: cs.x, y: cs.y, visited: !!cs.visited };
      });
    }
    if (Array.isArray(map.ashPiles) && map.ashPiles.length > 0) {
      payload.map.ashPiles = map.ashPiles.map(function (ap) {
        var pile = {
          id: ap.id,
          x: ap.x,
          y: ap.y,
          turnsRemaining: ap.turnsRemaining,
          maxHp: ap.maxHp,
          atk: ap.atk,
          speed: ap.speed,
          xp: ap.xp
        };
        copyEliteFields(ap, pile);
        return pile;
      });
    }
    if (Array.isArray(map.troughs) && map.troughs.length > 0) {
      payload.map.troughs = map.troughs.map(function (tr) {
        return { x: tr.x, y: tr.y, refillTurns: tr.refillTurns || 0 };
      });
    }
    if (map.strongroom) {
      payload.map.strongroom = {
        x: map.strongroom.x,
        y: map.strongroom.y,
        relics: map.strongroom.relics.slice(),
        taken: map.strongroom.taken
      };
    }
    var story = Sites.cleanStory(state.story);
    if (Object.keys(story).length > 0) payload.story = story;
    if (Props.list(map).length > 0) payload.map.props = Props.pack(map);
    var sites = Sites.pack(map);
    if (Object.keys(sites).length > 0) payload.map.sites = sites;
    if (isFiniteInt(upg.lantern_glass) && upg.lantern_glass > 0) {
      payload.player.upgrades.lantern_glass = upg.lantern_glass;
    }
    if (isFiniteInt(upg.candle) && upg.candle > 0) payload.player.upgrades.candle = upg.candle;
    if (isFiniteInt(p.stubbornUsedFloor)) {
      payload.player.stubbornUsedFloor = p.stubbornUsedFloor;
    }
    if (isFiniteInt(p.swapBonusTurns) && p.swapBonusTurns > 0) {
      payload.player.swapBonusTurns = p.swapBonusTurns;
    }
    if (Array.isArray(p.boltDeck) && p.boltDeck.length > 0 && p.boltDeck.length <= 2) {
      payload.player.boltDeck = p.boltDeck.map(Boolean);
    }

    if (state.hintFlags && typeof state.hintFlags === 'object') {
      payload.hintFlags = {
        wrongBladeExplained: !!state.hintFlags.wrongBladeExplained
      };
      var extraHintKeys = ['seenGrass', 'stoodInFire', 'seenBountyAim', 'seenAshPile', 'seenSmith', 'seenCooledSmith'];
      for (var hk = 0; hk < extraHintKeys.length; hk++) {
        if (state.hintFlags[extraHintKeys[hk]]) {
          payload.hintFlags[extraHintKeys[hk]] = true;
        }
      }
    }
    if (state.runStats && typeof state.runStats === 'object') {
      var whCopy = {};
      var rhCopy = {};
      if (state.runStats.wrongHitsByKind && typeof state.runStats.wrongHitsByKind === 'object') {
        for (var wk in state.runStats.wrongHitsByKind) {
          if (Object.prototype.hasOwnProperty.call(state.runStats.wrongHitsByKind, wk) && isFiniteInt(state.runStats.wrongHitsByKind[wk]) && state.runStats.wrongHitsByKind[wk] > 0) {
            whCopy[wk] = state.runStats.wrongHitsByKind[wk];
          }
        }
      }
      if (state.runStats.rightHitsByKind && typeof state.runStats.rightHitsByKind === 'object') {
        for (var rk in state.runStats.rightHitsByKind) {
          if (Object.prototype.hasOwnProperty.call(state.runStats.rightHitsByKind, rk) && isFiniteInt(state.runStats.rightHitsByKind[rk]) && state.runStats.rightHitsByKind[rk] > 0) {
            rhCopy[rk] = state.runStats.rightHitsByKind[rk];
          }
        }
      }
      payload.runStats = {
        wrongHitsByKind: whCopy,
        rightHitsByKind: rhCopy,
        adjacentAtDeath: isFiniteInt(state.runStats.adjacentAtDeath) ? state.runStats.adjacentAtDeath : 0
      };
    }

    if (Array.isArray(state.areas) && state.areas.length > 0) {
      payload.areas = state.areas;
    }
    var meta = copyMeta(state);
    if (Object.keys(meta).length > 0) payload.meta = meta;

    return payload;
  }

  // Run records (checkpoints, retries, score mark); only written when a run has any
  function copyMeta(from) {
    var out = {};
    if (from.checkpoints === true) out.checkpoints = true;
    if (typeof from.runId === 'string' && from.runId) out.runId = from.runId;
    ['checkpointFloor', 'retries', 'spentTurns', 'meritPaid'].forEach(function (k) {
      if (isFiniteInt(from[k]) && from[k] > 0) out[k] = from[k];
    });
    var mark = from.scoreMark;
    if (mark && isFiniteInt(mark.cleared) && isFiniteInt(mark.turns) && mark.cleared >= 0 && mark.turns >= 0) {
      out.scoreMark = { cleared: mark.cleared, turns: mark.turns };
    }
    return out;
  }

  function deserializeState(raw) {
    if (!raw) return null;
    var data = raw;
    if (typeof raw === 'string') {
      try {
        data = JSON.parse(raw);
      } catch (err) {
        return null;
      }
    }
    if (!data || typeof data !== 'object') return null;
    if (data.format !== SAVE_FORMAT || data.v !== SAVE_VERSION) return null;
    if (!VALID_STATUSES[data.status]) return null;
    if (typeof data.seed !== 'string' || data.seed.length === 0) return null;
    if (!isFiniteInt(data.rngState) || data.rngState < 0 || data.rngState > 4294967295) return null;
    if (!Array.isArray(data.floorSeeds) || data.floorSeeds.length === 0) return null;
    for (var fs = 0; fs < data.floorSeeds.length; fs++) {
      if (typeof data.floorSeeds[fs] !== 'string') return null;
    }
    if (!isFiniteInt(data.floor) || data.floor < 1) return null;
    if (!isFiniteInt(data.turns) || data.turns < 0) return null;
    if (!isFiniteInt(data.kills) || data.kills < 0) return null;
    if (!isFiniteInt(data.areaIndex) || data.areaIndex < 0) return null;
    if (!isFiniteInt(data.areaKills) || data.areaKills < 0) return null;

    var c = data.contract;
    if (
      !c ||
      typeof c !== 'object' ||
      !isFiniteInt(c.villageIndex) ||
      !isFiniteInt(c.employerIndex) ||
      !isFiniteInt(c.ruinIndex) ||
      !isFiniteInt(c.bossIndex) ||
      !isFiniteInt(c.rewardIndex) ||
      !isFiniteInt(c.hookIndex)
    ) {
      return null;
    }

    var m = data.map;
    if (!m || typeof m !== 'object' || !isFiniteInt(m.width) || !isFiniteInt(m.height)) return null;
    if (m.width < 3 || m.height < 3 || m.width > 128 || m.height > 128) return null;
    var tileCount = m.width * m.height;
    var tiles = unpackUint8Digits(m.tiles, tileCount, 5);
    var explored = unpackUint8Digits(m.explored, tileCount, 1);
    if (!tiles || !explored) return null;
    var gas = null;
    if (m.gas !== undefined && m.gas !== null) {
      gas = unpackUint8Digits(m.gas, tileCount, 1);
      if (!gas) return null;
    }
    var grass = null;
    if (m.grass !== undefined && m.grass !== null) {
      grass = unpackUint8Digits(m.grass, tileCount, 1);
      if (!grass) return null;
    }
    var fire = null;
    if (m.fire !== undefined && m.fire !== null) {
      fire = unpackUint8Digits(m.fire, tileCount, 9);
      if (!fire) return null;
    }
    var charred = null;
    if (m.charred !== undefined && m.charred !== null) {
      charred = unpackUint8Digits(m.charred, tileCount, 2);
      if (!charred) return null;
    }
    if (!Array.isArray(m.items) || !Array.isArray(m.monsters) || !Array.isArray(m.rooms)) return null;
    if (!m.startPos || !isFiniteInt(m.startPos.x) || !isFiniteInt(m.startPos.y)) return null;

    var p = data.player;
    if (
      !p ||
      typeof p !== 'object' ||
      !isFiniteInt(p.x) ||
      !isFiniteInt(p.y) ||
      p.x < 0 ||
      p.x >= m.width ||
      p.y < 0 ||
      p.y >= m.height ||
      !isFiniteInt(p.hp) ||
      !isFiniteInt(p.maxHp) ||
      p.maxHp <= 0 ||
      !isFiniteInt(p.stamina) ||
      !isFiniteInt(p.maxStamina) ||
      !isFiniteInt(p.toxicity) ||
      !isFiniteInt(p.level) ||
      p.level < 1 ||
      !isFiniteInt(p.xp) ||
      !isFiniteInt(p.nextXp) ||
      (p.blade !== 'steel' && p.blade !== 'silver') ||
      !p.oilCharges ||
      !isFiniteInt(p.oilCharges.steel) ||
      !isFiniteInt(p.oilCharges.silver) ||
      !isFiniteInt(p.potions) ||
      !isFiniteInt(p.oils) ||
      !isFiniteInt(p.bolts) ||
      !isFiniteInt(p.boltsFire) ||
      !isFiniteInt(p.boltsBarbed) ||
      !isFiniteInt(p.coins) ||
      p.coins < 0 ||
      !isFiniteInt(p.baseDamage) ||
      !isFiniteInt(p.baseArmor) ||
      !Array.isArray(p.gear) ||
      !Array.isArray(p.perks) ||
      !p.facing ||
      !isFiniteInt(p.facing.dx) ||
      !isFiniteInt(p.facing.dy)
    ) {
      return null;
    }

    var selectedBolt = VALID_BOLT_TYPES[p.selectedBolt] ? p.selectedBolt : 'normal';
    var loadedBolt = p.crossbowLoaded
      ? VALID_BOLT_TYPES[p.loadedBolt]
        ? p.loadedBolt
        : 'normal'
      : null;

    // Validate & rebuild pendingPerks when status === 'levelup'
    var pendingPerks = null;
    if (data.status === 'levelup') {
      if (!Array.isArray(data.pendingPerkIds) || data.pendingPerkIds.length === 0) return null;
      pendingPerks = [];
      for (var pi = 0; pi < data.pendingPerkIds.length; pi++) {
        var pkDef = Content.getPerkById(data.pendingPerkIds[pi]);
        if (!pkDef) return null;
        pendingPerks.push(pkDef);
      }
    }

    // Validate & rebuild pendingWaypoint when status === 'waypoint'
    var pendingWaypoint = null;
    if (data.status === 'waypoint') {
      if (!data.pendingWaypoint || typeof data.pendingWaypoint !== 'object') return null;
      var wpRelic = data.pendingWaypoint.relicId || null;
      if (wpRelic !== null) {
        if (typeof wpRelic !== 'string' || !Content.getGearById(wpRelic)) return null;
      }
      pendingWaypoint = {
        floor: isFiniteInt(data.pendingWaypoint.floor) ? data.pendingWaypoint.floor : data.floor,
        relicId: wpRelic
      };
    }

    if (data.status === 'shrine2' && (!data.pendingShrine2 || data.floor !== Shrine2.SHRINED_FLOOR)) return null;

    // Validate village data when status === 'village' or 'route'
    var village = null;
    if (data.status === 'village' || data.status === 'route') {
      if (!data.village || typeof data.village !== 'object') return null;
      village = {
        areaIndex: isFiniteInt(data.village.areaIndex) ? data.village.areaIndex : data.areaIndex,
        contractCoins: isFiniteInt(data.village.contractCoins) ? data.village.contractCoins : 0,
        killCoins: isFiniteInt(data.village.killCoins) ? data.village.killCoins : 0,
        routeBonusCoins: isFiniteInt(data.village.routeBonusCoins) ? data.village.routeBonusCoins : 0,
        totalEarned: isFiniteInt(data.village.totalEarned) ? data.village.totalEarned : 0,
        rested: !!data.village.rested,
        areaUnlockId: typeof data.village.areaUnlockId === 'string' ? data.village.areaUnlockId : null,
        earnedUnlockId: typeof data.village.earnedUnlockId === 'string' ? data.village.earnedUnlockId : null
      };
      if (isFiniteInt(data.village.fareCoins) && data.village.fareCoins > 0) village.fareCoins = data.village.fareCoins;
    }

    // Validate pendingRoute when status === 'route'
    var pendingRoute = null;
    if (data.status === 'route') {
      if (
        !data.pendingRoute ||
        typeof data.pendingRoute !== 'object' ||
        typeof data.pendingRoute.areaId !== 'string' ||
        !data.pendingRoute.areaId ||
        !isFiniteInt(data.pendingRoute.areaIndex)
      ) {
        return null;
      }
      pendingRoute = {
        areaId: data.pendingRoute.areaId,
        areaIndex: data.pendingRoute.areaIndex
      };
    }

    var restoredRoutes = {};
    if (data.routes && typeof data.routes === 'object') {
      for (var rrKey in data.routes) {
        if (
          Object.prototype.hasOwnProperty.call(data.routes, rrKey) &&
          (data.routes[rrKey] === 'safe' || data.routes[rrKey] === 'risky')
        ) {
          restoredRoutes[rrKey] = data.routes[rrKey];
        }
      }
    }

    var restoredRouteBonusPaid = {};
    if (data.routeBonusPaid && typeof data.routeBonusPaid === 'object') {
      for (var rbpKey in data.routeBonusPaid) {
        if (
          Object.prototype.hasOwnProperty.call(data.routeBonusPaid, rbpKey) &&
          data.routeBonusPaid[rbpKey]
        ) {
          restoredRouteBonusPaid[rbpKey] = true;
        }
      }
    }

    // Rebuild monsters & map by ID so pendingAims can share exact object references
    var monsters = [];
    var monsterById = {};
    for (var mi = 0; mi < m.monsters.length; mi++) {
      var rawM = m.monsters[mi];
      if (!rawM || typeof rawM !== 'object' || typeof rawM.id !== 'string' || typeof rawM.kind !== 'string') {
        return null;
      }
      if (!isFiniteInt(rawM.x) || !isFiniteInt(rawM.y) || !isFiniteInt(rawM.hp) || !isFiniteInt(rawM.maxHp)) {
        return null;
      }
      var mon = {
        id: rawM.id,
        kind: rawM.kind,
        name: rawM.name || rawM.kind,
        bossIndex: typeof rawM.bossIndex === 'number' ? rawM.bossIndex : null,
        category: rawM.category || 'cursed',
        glyph: rawM.glyph || '?',
        x: rawM.x,
        y: rawM.y,
        hp: rawM.hp,
        maxHp: rawM.maxHp,
        atk: isFiniteInt(rawM.atk) ? rawM.atk : 5,
        speed: isFiniteInt(rawM.speed) ? rawM.speed : 100,
        energy: isFiniteInt(rawM.energy) ? rawM.energy : 0,
        xp: isFiniteInt(rawM.xp) ? rawM.xp : 10,
        isBoss: !!rawM.isBoss,
        phaseWalls: !!rawM.phaseWalls,
        intangibleTurns: isFiniteInt(rawM.intangibleTurns) ? rawM.intangibleTurns : 0,
        fleeing: !!rawM.fleeing,
        awake: !!rawM.awake,
        rootCooldown: isFiniteInt(rawM.rootCooldown) ? rawM.rootCooldown : 0,
        summonCooldown: isFiniteInt(rawM.summonCooldown) ? rawM.summonCooldown : 0,
        lastAction: rawM.lastAction || null
      };
      if (rawM.pack) mon.pack = true;
      copyEliteFields(rawM, mon);
      if (rawM.bloodMoonApplied) mon.bloodMoonApplied = true;
      if (rawM.kind === 'boss' || rawM.isBoss) {
        mon.size = isFiniteInt(rawM.size) ? rawM.size : 2;
        mon.phase = isFiniteInt(rawM.phase) ? rawM.phase : 1;
        mon.nextRootWide = !!rawM.nextRootWide;
      } else if (rawM.size && rawM.size !== 1) {
        mon.size = rawM.size;
      }
      if (rawM.kind === 'slinger') {
        mon.aim = null;
        mon.aimCooldown = isFiniteInt(rawM.aimCooldown) ? rawM.aimCooldown : 0;
      } else if (rawM.kind === 'leech') {
        mon.latched = !!rawM.latched;
        mon.latchCooldown = isFiniteInt(rawM.latchCooldown) ? rawM.latchCooldown : 0;
      } else if (rawM.kind === 'toad') {
        mon.aim = null;
        mon.tongueCooldown = isFiniteInt(rawM.tongueCooldown) ? rawM.tongueCooldown : 0;
        mon.recovering = !!rawM.recovering;
      } else if (rawM.kind === 'wisp') {
        mon.burstCooldown = isFiniteInt(rawM.burstCooldown) ? rawM.burstCooldown : 0;
      } else if (rawM.kind === 'ferryman') {
        mon.aim = null;
        mon.hookCooldown = isFiniteInt(rawM.hookCooldown) ? rawM.hookCooldown : 0;
        mon.bellCooldown = isFiniteInt(rawM.bellCooldown) ? rawM.bellCooldown : 0;
        mon.floodCooldown = isFiniteInt(rawM.floodCooldown) ? rawM.floodCooldown : 0;
        mon.shoveCooldown = isFiniteInt(rawM.shoveCooldown) ? rawM.shoveCooldown : 0;
        mon.stuckTurns = isFiniteInt(rawM.stuckTurns) ? rawM.stuckTurns : 0;
        mon.stuckPost =
          rawM.stuckPost &&
          typeof rawM.stuckPost === 'object' &&
          isFiniteInt(rawM.stuckPost.x) &&
          isFiniteInt(rawM.stuckPost.y)
            ? {
                x: rawM.stuckPost.x,
                y: rawM.stuckPost.y,
                fromX: isFiniteInt(rawM.stuckPost.fromX) ? rawM.stuckPost.fromX : rawM.x,
                fromY: isFiniteInt(rawM.stuckPost.fromY) ? rawM.stuckPost.fromY : rawM.y
              }
            : null;
      } else if (rawM.kind === 'hound') {
        mon.trailCooldown = isFiniteInt(rawM.trailCooldown) ? rawM.trailCooldown : 0;
      } else if (rawM.kind === 'bounty') {
        mon.aim = null;
        mon.reloading = !!rawM.reloading;
      } else if (rawM.kind === 'cinder') {
        mon.revived = !!rawM.revived;
      } else if (rawM.kind === 'smith') {
        mon.aim = null;
        mon.cooledTurns = isFiniteInt(rawM.cooledTurns) ? rawM.cooledTurns : 0;
        mon.stunTurns = isFiniteInt(rawM.stunTurns) ? rawM.stunTurns : 0;
        mon.slamCooldown = isFiniteInt(rawM.slamCooldown) ? rawM.slamCooldown : 0;
        mon.shackleCooldown = isFiniteInt(rawM.shackleCooldown) ? rawM.shackleCooldown : 0;
        mon.category = mon.cooledTurns > 0 ? 'human' : 'cursed';
      }
      if (rawM.veteran) {
        mon.veteran = true;
      }
      (Content.MONSTERS[rawM.kind] && Content.MONSTERS[rawM.kind].keep || []).forEach(function (k) {
        if (typeof rawM[k] === 'string' || rawM[k] === true || isFiniteInt(rawM[k])) mon[k] = rawM[k];
      });
      if (isFiniteInt(rawM.wax) && rawM.wax > 0) mon.wax = rawM.wax;
      if (rawM.cracked) mon.cracked = true;
      if (isFiniteInt(rawM.stagger) && rawM.stagger > 0) mon.stagger = rawM.stagger;
      if (rawM.kind === 'bailiff') mon.aim = null;
      if (rawM.guest) mon.guest = true;
      if (typeof rawM.reaching === 'string') mon.reaching = rawM.reaching;
      if (rawM.summoned) {
        mon.summoned = true;
      }
      if (rawM.noCoin) {
        mon.noCoin = true;
      }
      if (isFiniteInt(rawM.burnTurns) && rawM.burnTurns > 0) {
        mon.burnTurns = rawM.burnTurns;
      }
      if (rawM.burnByPlayer === false) {
        mon.burnByPlayer = false;
      }
      if (isFiniteInt(rawM.pinnedTurns) && rawM.pinnedTurns > 0) {
        mon.pinnedTurns = rawM.pinnedTurns;
      }
      if (isFiniteInt(rawM.emberMarkTurns) && rawM.emberMarkTurns > 0) {
        mon.emberMarkTurns = rawM.emberMarkTurns;
      }
      monsters.push(mon);
      monsterById[mon.id] = mon;
    }

    // Rebuild pendingAims and link shared monster.aim references
    var pendingAims = [];
    if (Array.isArray(data.pendingAims)) {
      for (var pa = 0; pa < data.pendingAims.length; pa++) {
        var rawA = data.pendingAims[pa];
        if (!rawA || typeof rawA !== 'object' || typeof rawA.monsterId !== 'string') return null;
        var aTiles = [];
        if (Array.isArray(rawA.tiles)) {
          for (var ati = 0; ati < rawA.tiles.length; ati++) {
            aTiles.push({ x: rawA.tiles[ati].x, y: rawA.tiles[ati].y });
          }
        }
        var aimObj = {
          kind: typeof rawA.kind === 'string' ? rawA.kind : 'slinger_stone',
          monsterId: rawA.monsterId,
          fromX: rawA.fromX,
          fromY: rawA.fromY,
          dx: rawA.dx,
          dy: rawA.dy,
          tiles: aTiles
        };
        pendingAims.push(aimObj);
        if (monsterById[aimObj.monsterId]) {
          monsterById[aimObj.monsterId].aim = aimObj;
        }
      }
    }

    var pendingBursts = [];
    if (Array.isArray(data.pendingBursts)) {
      for (var pb = 0; pb < data.pendingBursts.length; pb++) {
        var rawB = data.pendingBursts[pb];
        if (!rawB || typeof rawB !== 'object' || typeof rawB.monsterId !== 'string' || !isFiniteInt(rawB.x) || !isFiniteInt(rawB.y)) {
          return null;
        }
        var bTiles = [];
        if (Array.isArray(rawB.tiles)) {
          for (var bti = 0; bti < rawB.tiles.length; bti++) {
            bTiles.push({ x: rawB.tiles[bti].x, y: rawB.tiles[bti].y });
          }
        }
        var restoredBurst = {
          monsterId: rawB.monsterId,
          x: rawB.x,
          y: rawB.y,
          tiles: bTiles,
          turnsRemaining: isFiniteInt(rawB.turnsRemaining) ? rawB.turnsRemaining : 1
        };
        if (typeof rawB.kind === 'string' && rawB.kind) restoredBurst.kind = rawB.kind;
        pendingBursts.push(restoredBurst);
      }
    }

    var pendingRoots = [];
    if (Array.isArray(data.pendingRoots)) {
      for (var pr = 0; pr < data.pendingRoots.length; pr++) {
        var rawR = data.pendingRoots[pr];
        if (!rawR || typeof rawR !== 'object' || !isFiniteInt(rawR.x) || !isFiniteInt(rawR.y)) return null;
        var rTiles = [];
        if (Array.isArray(rawR.tiles)) {
          for (var rti = 0; rti < rawR.tiles.length; rti++) {
            rTiles.push({ x: rawR.tiles[rti].x, y: rawR.tiles[rti].y });
          }
        }
        pendingRoots.push({
          x: rawR.x,
          y: rawR.y,
          tiles: rTiles,
          wide: !!rawR.wide,
          turnsRemaining: isFiniteInt(rawR.turnsRemaining) ? rawR.turnsRemaining : 1,
          damage: isFiniteInt(rawR.damage) ? rawR.damage : 9,
          duration: isFiniteInt(rawR.duration) ? rawR.duration : 2,
          sourceName: rawR.sourceName || 'Boss',
          sourceBossIndex: typeof rawR.sourceBossIndex === 'number' ? rawR.sourceBossIndex : null
        });
      }
    }

    var pendingFloods = [];
    if (Array.isArray(data.pendingFloods)) {
      for (var pf = 0; pf < data.pendingFloods.length; pf++) {
        var rawF = data.pendingFloods[pf];
        if (!rawF || typeof rawF !== 'object' || !Array.isArray(rawF.patches)) return null;
        var fPatches = [];
        for (var fp = 0; fp < rawF.patches.length; fp++) {
          if (!Array.isArray(rawF.patches[fp])) return null;
          var patchArr = [];
          for (var ft = 0; ft < rawF.patches[fp].length; ft++) {
            var pt = rawF.patches[fp][ft];
            if (!pt || !isFiniteInt(pt.x) || !isFiniteInt(pt.y)) return null;
            patchArr.push({ x: pt.x, y: pt.y });
          }
          fPatches.push(patchArr);
        }
        pendingFloods.push({
          patches: fPatches,
          turnsRemaining: isFiniteInt(rawF.turnsRemaining) ? rawF.turnsRemaining : 1
        });
      }
    }

    var pendingBells = [];
    if (Array.isArray(data.pendingBells)) {
      for (var pbl = 0; pbl < data.pendingBells.length; pbl++) {
        var rawBl = data.pendingBells[pbl];
        if (!rawBl || typeof rawBl !== 'object' || !isFiniteInt(rawBl.x) || !isFiniteInt(rawBl.y)) {
          return null;
        }
        pendingBells.push({
          x: rawBl.x,
          y: rawBl.y,
          turnsRemaining: isFiniteInt(rawBl.turnsRemaining) ? rawBl.turnsRemaining : 1
        });
      }
    }

    var ferrymanMeta = null;
    if (m.ferrymanMeta && typeof m.ferrymanMeta === 'object') {
      var lMask = null;
      if (m.ferrymanMeta.landingMask !== null && m.ferrymanMeta.landingMask !== undefined) {
        lMask = unpackUint8Digits(m.ferrymanMeta.landingMask, tileCount, 1);
        if (!lMask) return null;
      }
      var corpseList = [];
      if (Array.isArray(m.ferrymanMeta.corpseTiles)) {
        for (var ct = 0; ct < m.ferrymanMeta.corpseTiles.length; ct++) {
          var cpt = m.ferrymanMeta.corpseTiles[ct];
          if (!cpt || !isFiniteInt(cpt.x) || !isFiniteInt(cpt.y)) return null;
          corpseList.push({ x: cpt.x, y: cpt.y });
        }
      }
      ferrymanMeta = {
        initialDryArenaCount: isFiniteInt(m.ferrymanMeta.initialDryArenaCount)
          ? m.ferrymanMeta.initialDryArenaCount
          : 0,
        landingMask: lMask,
        corpseTiles: corpseList
      };
    }

    var items = [];
    for (var ii = 0; ii < m.items.length; ii++) {
      var rawIt = m.items[ii];
      if (!rawIt || typeof rawIt !== 'object' || !isFiniteInt(rawIt.x) || !isFiniteInt(rawIt.y)) return null;
      var itemObj = {
        id: rawIt.id || 'item_' + ii,
        type: rawIt.type,
        gearId: rawIt.gearId || null,
        name: rawIt.name || '',
        glyph: rawIt.glyph || '?'
      };
      if (typeof rawIt.count === 'number') itemObj.count = rawIt.count;
      itemObj.x = rawIt.x;
      itemObj.y = rawIt.y;
      if (rawIt.boltType) itemObj.boltType = rawIt.boltType;
      items.push(itemObj);
    }

    var rooms = [];
    for (var ri = 0; ri < m.rooms.length; ri++) {
      var rm = m.rooms[ri];
      rooms.push({ x: rm.x, y: rm.y, w: rm.w, h: rm.h });
    }

    var log = [];
    if (Array.isArray(data.log)) {
      for (var li = 0; li < data.log.length; li++) {
        var le = data.log[li];
        if (!le || typeof le !== 'object') continue;
        var lp = le.params && typeof le.params === 'object' ? Object.assign({}, le.params) : {};
        // v24 saves logged contract_accepted without bossIndex; fill it from the saved contract
        if (le.key === 'log.contract_accepted' && typeof lp.bossIndex !== 'number' && typeof c.bossIndex === 'number') {
          lp.bossIndex = c.bossIndex;
        }
        log.push({
          turn: isFiniteInt(le.turn) ? le.turn : 0,
          key: le.key,
          params: lp,
          tone: le.tone || 'info'
        });
      }
    }

    var upg = p.upgrades && typeof p.upgrades === 'object' ? p.upgrades : {};
    var restoredDiff = data.difficulty === 'easy' ? 'easy' : 'normal';
    var progressApi = NS.Progress || Progress;
    var restoredKit =
      typeof data.kit === 'string' && (!progressApi || progressApi.getKitById(data.kit))
        ? data.kit
        : 'prisoner';
    var restoredBossesSlain = isFiniteInt(data.bossesSlain) && data.bossesSlain >= 0
      ? data.bossesSlain
      : data.floor > 12 ? 3 : (data.floor >= 10 || (data.status === 'village' && data.areaIndex >= 1))
        ? 2
        : (data.floor >= 6 || data.status === 'village')
          ? 1
          : 0;
    var restoredWaypointDone =
      typeof data.waypointDone === 'boolean'
        ? data.waypointDone
        : data.floor >= 3;
    var restoredHintFlags = {
      wrongBladeExplained: !!(data.hintFlags && data.hintFlags.wrongBladeExplained)
    };
    if (data.hintFlags && typeof data.hintFlags === 'object') {
      var rHintKeys = ['seenGrass', 'stoodInFire', 'seenBountyAim', 'seenAshPile', 'seenSmith', 'seenCooledSmith'];
      for (var rhk = 0; rhk < rHintKeys.length; rhk++) {
        if (data.hintFlags[rHintKeys[rhk]]) {
          restoredHintFlags[rHintKeys[rhk]] = true;
        }
      }
    }
    var restoredWrong = {};
    var restoredRight = {};
    if (data.runStats && typeof data.runStats === 'object') {
      if (data.runStats.wrongHitsByKind && typeof data.runStats.wrongHitsByKind === 'object') {
        for (var rwk in data.runStats.wrongHitsByKind) {
          if (Object.prototype.hasOwnProperty.call(data.runStats.wrongHitsByKind, rwk) && isFiniteInt(data.runStats.wrongHitsByKind[rwk]) && data.runStats.wrongHitsByKind[rwk] >= 0) {
            restoredWrong[rwk] = data.runStats.wrongHitsByKind[rwk];
          }
        }
      }
      if (data.runStats.rightHitsByKind && typeof data.runStats.rightHitsByKind === 'object') {
        for (var rrk in data.runStats.rightHitsByKind) {
          if (Object.prototype.hasOwnProperty.call(data.runStats.rightHitsByKind, rrk) && isFiniteInt(data.runStats.rightHitsByKind[rrk]) && data.runStats.rightHitsByKind[rrk] >= 0) {
            restoredRight[rrk] = data.runStats.rightHitsByKind[rrk];
          }
        }
      }
    }
    var restored = {
      seed: data.seed,
      difficulty: restoredDiff,
      kit: restoredKit,
      skillUpgrades: Array.isArray(data.skillUpgrades)
        ? data.skillUpgrades.filter(function (id) {
            return typeof id === 'string';
          })
        : [],
      rng: RNG.fromState(data.seed, data.rngState),
      curses: Curses.getActiveCurses(data),
      floorSeeds: data.floorSeeds.slice(),
      contract: {
        villageIndex: c.villageIndex,
        employerIndex: c.employerIndex,
        ruinIndex: c.ruinIndex,
        bossIndex: c.bossIndex,
        rewardIndex: c.rewardIndex,
        hookIndex: c.hookIndex,
        village: c.village,
        employer: c.employer,
        ruin: c.ruin,
        bossName: c.bossName,
        reward: c.reward,
        rewardCoins:
          typeof c.rewardCoins === 'number'
            ? c.rewardCoins
            : Content.REWARD_COINS[c.rewardIndex] || 0,
        summary: c.summary,
        title: c.title
      },
      areaIndex: data.areaIndex,
      areaKills: data.areaKills,
      bossesSlain: restoredBossesSlain,
      floor: data.floor,
      turns: data.turns,
      kills: data.kills,
      status: data.status,
      waypointDone: restoredWaypointDone,
      pendingWaypoint: pendingWaypoint,
      shrine2Used: !!data.shrine2Used,
      pendingShrine2: null,
      riskyForestRewarded: !!data.riskyForestRewarded,
      seenCutscenes: Cutscenes ? Cutscenes.sanitizeSeen(data.seenCutscenes) : {},
      meritAwarded: false,
      causeOfDeath: null,
      causeOfDeathInfo: null,
      hintFlags: restoredHintFlags,
      runStats: {
        wrongHitsByKind: restoredWrong,
        rightHitsByKind: restoredRight,
        adjacentAtDeath:
          data.runStats && isFiniteInt(data.runStats.adjacentAtDeath)
            ? data.runStats.adjacentAtDeath
            : 0
      },
      ledger: Ledger.sanitize(data.ledger),
      spawnedGearIds:
        data.spawnedGearIds && typeof data.spawnedGearIds === 'object'
          ? Object.assign({}, data.spawnedGearIds)
          : {},
      unlocked: Array.isArray(data.unlocked) ? data.unlocked.slice() : [],
      routes: restoredRoutes,
      routeBonusPaid: restoredRouteBonusPaid,
      pendingRoute: pendingRoute,
      village: village,
      pendingPerks: pendingPerks,
      pendingRoots: pendingRoots,
      pendingAims: pendingAims,
      pendingBursts: pendingBursts,
      pendingFloods: pendingFloods,
      pendingBells: pendingBells,
      log: log,
      player: {
        x: p.x,
        y: p.y,
        hp: p.hp,
        maxHp: p.maxHp,
        stamina: p.stamina,
        maxStamina: p.maxStamina,
        toxicity: p.toxicity,
        level: p.level,
        xp: p.xp,
        nextXp: p.nextXp,
        blade: p.blade,
        oilCharges: {
          steel: p.oilCharges.steel,
          silver: p.oilCharges.silver
        },
        potions: p.potions,
        oils: p.oils,
        crossbowLoaded: !!p.crossbowLoaded,
        loadedBolt: loadedBolt,
        selectedBolt: selectedBolt,
        bolts: p.bolts,
        boltsFire: p.boltsFire,
        boltsBarbed: p.boltsBarbed,
        coins: p.coins,
        upgrades: {
          steel: isFiniteInt(upg.steel) ? upg.steel : 0,
          silver: isFiniteInt(upg.silver) ? upg.silver : 0,
          armor: isFiniteInt(upg.armor) ? upg.armor : 0,
          crossbow: isFiniteInt(upg.crossbow) ? upg.crossbow : 0,
          antler_charm: isFiniteInt(upg.antler_charm) ? upg.antler_charm : 0
        },
        baseDamage: p.baseDamage,
        baseArmor: p.baseArmor,
        facing: { dx: p.facing.dx, dy: p.facing.dy },
        rootedTurns: isFiniteInt(p.rootedTurns) ? p.rootedTurns : 0,
        gear: p.gear.slice(),
        perks: p.perks.slice()
      },
      map: {
        floor: isFiniteInt(m.floor) ? m.floor : data.floor,
        width: m.width,
        height: m.height,
        tiles: tiles,
        explored: explored,
        rooms: rooms,
        startPos: { x: m.startPos.x, y: m.startPos.y },
        stairsPos: m.stairsPos ? { x: m.stairsPos.x, y: m.stairsPos.y } : null,
        bossPos: m.bossPos ? { x: m.bossPos.x, y: m.bossPos.y } : null,
        items: items,
        monsters: monsters
      },
      story: Sites.cleanStory(data.story),
      visible: null,
      distMap: null
    };

    if (typeof m.areaId === 'string' && m.areaId.length > 0) {
      restored.map.areaId = m.areaId;
    }
    var strongroom = Strongroom.restoreRoom(m.strongroom, m.width, m.height);
    if (strongroom) restored.map.strongroom = strongroom;
    var props = Props.restore(m.props, m.width, m.height);
    if (props && props.length > 0) restored.map.props = props;
    Sites.restore(m.sites, restored.map);
    if (gas) {
      restored.map.gas = gas;
    }
    if (grass) {
      restored.map.grass = grass;
    }
    if (fire) {
      restored.map.fire = fire;
    }
    if (charred) {
      restored.map.charred = charred;
    } else if (grass || fire) {
      restored.map.charred = new Uint8Array(tileCount);
    }
    if (Array.isArray(m.cisterns)) {
      var cisternsOut = [];
      for (var csi = 0; csi < m.cisterns.length; csi++) {
        var rawCs = m.cisterns[csi];
        if (!rawCs || typeof rawCs !== 'object' || !isFiniteInt(rawCs.x) || !isFiniteInt(rawCs.y)) return null;
        cisternsOut.push({ x: rawCs.x, y: rawCs.y, visited: !!rawCs.visited });
      }
      restored.map.cisterns = cisternsOut;
    }
    if (Array.isArray(m.ashPiles)) {
      var ashPilesOut = [];
      for (var api = 0; api < m.ashPiles.length; api++) {
        var rawAp = m.ashPiles[api];
        if (!rawAp || typeof rawAp !== 'object' || !isFiniteInt(rawAp.x) || !isFiniteInt(rawAp.y)) return null;
        ashPilesOut.push({
          id: typeof rawAp.id === 'string' ? rawAp.id : 'pile_' + api,
          x: rawAp.x,
          y: rawAp.y,
          turnsRemaining: isFiniteInt(rawAp.turnsRemaining) ? rawAp.turnsRemaining : 5,
          maxHp: isFiniteInt(rawAp.maxHp) ? rawAp.maxHp : 26,
          atk: isFiniteInt(rawAp.atk) ? rawAp.atk : 12,
          speed: isFiniteInt(rawAp.speed) ? rawAp.speed : 100,
          xp: isFiniteInt(rawAp.xp) ? rawAp.xp : 55
        });
        copyEliteFields(rawAp, ashPilesOut[ashPilesOut.length - 1]);
      }
      restored.map.ashPiles = ashPilesOut;
    }
    if (Array.isArray(m.troughs)) {
      var troughsOut = [];
      for (var tri = 0; tri < m.troughs.length; tri++) {
        var rawTr = m.troughs[tri];
        if (!rawTr || typeof rawTr !== 'object' || !isFiniteInt(rawTr.x) || !isFiniteInt(rawTr.y)) return null;
        troughsOut.push({
          x: rawTr.x,
          y: rawTr.y,
          refillTurns: isFiniteInt(rawTr.refillTurns) ? Math.max(0, rawTr.refillTurns) : 0
        });
      }
      restored.map.troughs = troughsOut;
    }
    if (ferrymanMeta) {
      restored.map.ferrymanMeta = ferrymanMeta;
    }
    if (isFiniteInt(upg.lantern_glass) && upg.lantern_glass > 0) {
      restored.player.upgrades.lantern_glass = upg.lantern_glass;
    }
    if (isFiniteInt(upg.candle) && upg.candle > 0) restored.player.upgrades.candle = upg.candle;
    if (isFiniteInt(p.stubbornUsedFloor)) {
      restored.player.stubbornUsedFloor = p.stubbornUsedFloor;
    }
    if (isFiniteInt(p.swapBonusTurns) && p.swapBonusTurns > 0) {
      restored.player.swapBonusTurns = p.swapBonusTurns;
    }
    if (Array.isArray(p.boltDeck) && p.boltDeck.length > 0 && p.boltDeck.length <= 2) {
      restored.player.boltDeck = p.boltDeck.map(Boolean);
    }

    if (Array.isArray(data.areas) && data.areas.length > 0) {
      var isLegacyV12Route =
        data.areas.length === 2 &&
        data.areas[0] &&
        data.areas[0].id === 'bog_ruins' &&
        data.areas[1] &&
        data.areas[1].id === 'drowned_marsh';
      if (!isLegacyV12Route) {
        restored.areas = data.areas;
      }
    }

    ['braceTurns', 'steelBonus', 'silverBonus', 'wetTurns'].forEach(function (k) {
      if (isFiniteInt(p[k]) && p[k] > 0) restored.player[k] = p[k];
    });
    if (data.status === 'shrine2') {
      restored.pendingShrine2 = Shrine2.buildShrine2Offer(restored);
      if (data.pendingShrine2 && data.pendingShrine2.stage === 'pact_pick') {
        restored.pendingShrine2.stage = 'pact_pick';
      }
    }

    if (data.meta && typeof data.meta === 'object') Object.assign(restored, copyMeta(data.meta));

    Engine.recomputeFov(restored);
    Props.reopen(restored);
    return restored;
  }

  function saveGame(state, storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    var payload = serializeState(state);
    if (!payload) return false;
    try {
      store.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadGame(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return null;
    try {
      var raw = store.getItem(SAVE_STORAGE_KEY);
      if (!raw) return null;
      return deserializeState(raw);
    } catch (err) {
      return null;
    }
  }

  function getSaveSummary(storageOverride) {
    var restored = loadGame(storageOverride);
    if (!restored) return null;
    return {
      floor: restored.floor,
      level: restored.player.level,
      seed: restored.seed,
      difficulty: restored.difficulty || 'normal',
      kit: restored.kit || 'prisoner',
      status: restored.status,
      turns: restored.turns,
      villageIndex: restored.contract.villageIndex
    };
  }

  function clearSave(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      if (typeof store.removeItem === 'function') {
        store.removeItem(SAVE_STORAGE_KEY);
      } else {
        store.setItem(SAVE_STORAGE_KEY, '');
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  NS.Save = {
    SAVE_STORAGE_KEY: SAVE_STORAGE_KEY,
    SAVE_FORMAT: SAVE_FORMAT,
    SAVE_VERSION: SAVE_VERSION,
    serializeState: serializeState,
    deserializeState: deserializeState,
    saveGame: saveGame,
    loadGame: loadGame,
    getSaveSummary: getSaveSummary,
    clearSave: clearSave
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Save;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
