(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var Forest = NS.Forest || (typeof require === 'function' ? require('./forest.js') : null);

  // Tunable Two Roads numbers (all in one place)
  var ROUTE_CONFIG = {
    minMonsterStartDist: 7,
    minAddedMonsterSpread: 5,
    maxAddedShootersPerFloor: 1,
    shooterKinds: ['slinger', 'bounty'],
    areaOrder: ['drowned_marsh', 'ash_forest'],
    areas: {
      drowned_marsh: {
        areaId: 'drowned_marsh',
        fromAreaIndex: 0,
        floors: [6, 7, 8],
        bossFloor: 9,
        safe: {
          id: 'safe',
          roadKey: 'causeway'
        },
        risky: {
          id: 'risky',
          roadKey: 'flooded_pits',
          extraMonstersPerFloor: 2,
          extraPotionFloors: [7],
          nextVillageBonusSilver: 40
        }
      },
      ash_forest: {
        areaId: 'ash_forest',
        fromAreaIndex: 1,
        floors: [10, 11],
        bossFloor: 12,
        safe: {
          id: 'safe',
          roadKey: 'charcoal_road'
        },
        risky: {
          id: 'risky',
          roadKey: 'burned_wood',
          extraMonstersPerFloor: 2,
          extraPotionFloors: [10, 11],
          nextVillageBonusSilver: 0
        }
      }
    }
  };

  function getAreaRouteConfig(areaId) {
    if (!areaId || !Object.prototype.hasOwnProperty.call(ROUTE_CONFIG.areas, areaId)) {
      return null;
    }
    return ROUTE_CONFIG.areas[areaId];
  }

  function isShooterKind(kind) {
    return ROUTE_CONFIG.shooterKinds.indexOf(kind) !== -1;
  }

  function getRouteForArea(state, areaId) {
    if (!state || !state.routes || !areaId) return 'safe';
    return state.routes[areaId] === 'risky' ? 'risky' : 'safe';
  }

  function setRouteForArea(state, areaId, pick) {
    if (!state || !areaId) return 'safe';
    if (!state.routes || typeof state.routes !== 'object') {
      state.routes = {};
    }
    var normalized = pick === 'risky' ? 'risky' : 'safe';
    state.routes[areaId] = normalized;
    return normalized;
  }

  function getTakenRoutes(state) {
    if (!state || !state.routes || typeof state.routes !== 'object') return [];
    var out = [];
    for (var i = 0; i < ROUTE_CONFIG.areaOrder.length; i++) {
      var areaId = ROUTE_CONFIG.areaOrder[i];
      if (!Object.prototype.hasOwnProperty.call(state.routes, areaId)) continue;
      var rawPick = state.routes[areaId];
      if (rawPick !== 'safe' && rawPick !== 'risky') continue;
      var cfg = getAreaRouteConfig(areaId);
      if (!cfg) continue;
      var roadSpec = rawPick === 'risky' ? cfg.risky : cfg.safe;
      out.push({
        areaId: areaId,
        pick: rawPick,
        roadKey: roadSpec.roadKey,
        nameKey: 'route.' + areaId + '.' + rawPick + '.name'
      });
    }
    return out;
  }

  function getNextAreaForVillage(state, areasOverride) {
    var areas =
      areasOverride && areasOverride.length
        ? areasOverride
        : state && state.areas && state.areas.length
          ? state.areas
          : Content
            ? Content.AREAS
            : [];
    var curIdx = state && typeof state.areaIndex === 'number' ? state.areaIndex : 0;
    return areas[curIdx + 1] || null;
  }

  function hasRouteChoiceForVillage(state, options) {
    if (!state || state.status !== 'village') return false;
    var nextArea = getNextAreaForVillage(state, options && options.areas);
    return !!(nextArea && getAreaRouteConfig(nextArea.id));
  }

  function openRouteChoice(state, options) {
    if (!state || state.status !== 'village') {
      return { ok: false, reason: 'not_in_village' };
    }
    var nextArea = getNextAreaForVillage(state, options && options.areas);
    if (!nextArea || !getAreaRouteConfig(nextArea.id)) {
      return { ok: false, reason: 'no_route_choice' };
    }
    var pending = {
      areaId: nextArea.id,
      areaIndex: nextArea.index
    };
    state.pendingRoute = pending;
    state.status = 'route';
    return { ok: true, pending: pending };
  }

  function cancelRouteChoice(state) {
    if (!state || state.status !== 'route') {
      return { ok: false, reason: 'not_in_route' };
    }
    state.pendingRoute = null;
    state.status = 'village';
    return { ok: true };
  }

  function getRouteChoicesForArea(areaId) {
    var cfg = getAreaRouteConfig(areaId);
    if (!cfg) return [];
    var firstFloor = cfg.floors[0];
    var lastFloor = cfg.floors[cfg.floors.length - 1];
    var riskyEffects = [];
    if (cfg.risky.extraMonstersPerFloor > 0) {
      riskyEffects.push({
        key: 'route.eff_extra_monsters',
        params: {
          count: cfg.risky.extraMonstersPerFloor,
          first: firstFloor,
          last: lastFloor
        }
      });
    }
    riskyEffects.push({ key: 'route.eff_extra_pack', params: {} });
    for (var pi = 0; pi < cfg.risky.extraPotionFloors.length; pi++) {
      riskyEffects.push({
        key: 'route.eff_extra_potion',
        params: { floor: cfg.risky.extraPotionFloors[pi] }
      });
    }
    // Looked up here: shrine2.js itself loads this file
    var Shrine2 = NS.Shrine2 || (typeof require === 'function' ? require('./shrine2.js') : null);
    var reward = Shrine2 && Shrine2.RISKY_FOREST_CONFIG;
    if (reward && reward.areaId === areaId) {
      riskyEffects.push({
        key: 'route.eff_forest_reward',
        params: { temper: reward.temper, oil: reward.oils, bolts: reward.fireBolts }
      });
    }
    if (cfg.risky.nextVillageBonusSilver > 0) {
      riskyEffects.push({
        key: 'route.eff_extra_silver',
        params: { silver: cfg.risky.nextVillageBonusSilver }
      });
    }
    riskyEffects.push({
      key: 'route.eff_boss_same',
      params: { floor: cfg.bossFloor }
    });

    var safeEffects = [
      {
        key: 'route.' + areaId + '.safe.effect',
        params: { first: firstFloor, last: lastFloor }
      },
      {
        key: 'route.eff_boss_same',
        params: { floor: cfg.bossFloor }
      }
    ];

    return [
      {
        index: 0,
        id: 'safe',
        areaId: areaId,
        roadKey: cfg.safe.roadKey,
        tagKey: 'route.tag_safer',
        titleKey: 'route.' + areaId + '.safe.name',
        storyKey: 'route.' + areaId + '.safe.story',
        effects: safeEffects,
        bossFloor: cfg.bossFloor
      },
      {
        index: 1,
        id: 'risky',
        areaId: areaId,
        roadKey: cfg.risky.roadKey,
        tagKey: 'route.tag_riskier',
        titleKey: 'route.' + areaId + '.risky.name',
        storyKey: 'route.' + areaId + '.risky.story',
        effects: riskyEffects,
        bossFloor: cfg.bossFloor,
        extraMonstersPerFloor: cfg.risky.extraMonstersPerFloor,
        extraPotionFloors: cfg.risky.extraPotionFloors.slice(),
        nextVillageBonusSilver: cfg.risky.nextVillageBonusSilver
      }
    ];
  }

  function getRouteChoices(state) {
    if (!state || !state.pendingRoute || !state.pendingRoute.areaId) return [];
    return getRouteChoicesForArea(state.pendingRoute.areaId);
  }

  function chooseRoute(state, choiceOrIndex, options) {
    if (!state || state.status !== 'route' || !state.pendingRoute) {
      return { ok: false, reason: 'not_in_route' };
    }
    var pick = null;
    if (choiceOrIndex === 0 || choiceOrIndex === 'safe') {
      pick = 'safe';
    } else if (choiceOrIndex === 1 || choiceOrIndex === 'risky') {
      pick = 'risky';
    } else {
      return { ok: false, reason: 'invalid_choice' };
    }

    var areaId = state.pendingRoute.areaId;
    setRouteForArea(state, areaId, pick);
    state.pendingRoute = null;
    state.status = 'village';

    var villageApi =
      (options && options.villageApi) ||
      NS.Village ||
      (typeof require === 'function' ? require('./village.js') : null);
    if (!villageApi || typeof villageApi.leaveVillage !== 'function') {
      return { ok: false, reason: 'missing_village' };
    }

    var leaveOpts = {};
    if (options && options.areas) {
      leaveOpts.areas = options.areas;
    }
    leaveOpts.route = pick;
    var leaveRes = villageApi.leaveVillage(state, leaveOpts);
    if (!leaveRes || !leaveRes.ok) {
      return leaveRes || { ok: false, reason: 'leave_failed' };
    }
    leaveRes.route = pick;
    leaveRes.areaId = areaId;
    return leaveRes;
  }

  function makeAddedMonster(areaId, kind, id, x, y, floor, isVeteran, tiles, w, h) {
    if (areaId === 'drowned_marsh' && Marsh && Marsh.makeMarshMonster) {
      var m = Marsh.makeMarshMonster(kind, id, x, y, floor, isVeteran);
      if (m.kind === 'leech') {
        m.speed = Marsh.isWaterAdjacent(tiles, w, h, x, y)
          ? Content.MONSTERS.leech.waterSpeed
          : Content.MONSTERS.leech.drySpeed;
      }
      return m;
    }
    if (areaId === 'ash_forest' && Forest && Forest.makeForestMonster) {
      return Forest.makeForestMonster(kind, id, x, y, floor, isVeteran);
    }
    return MapGen.makeMonster(kind, id, x, y, floor);
  }

  /**
   * Pure floor post-pass for the risky road.
   * Safe road returns immediately without touching map, RNG, or state.
   * Risky road uses its own RNG seeded from state.seed so the main RNG stream
   * is completely untouched on both roads.
   */
  function applyRouteToFloor(state, map, areaId, floor) {
    var result = {
      applied: false,
      addedMonsters: [],
      addedPotion: null
    };
    if (!state || !map || !areaId) return result;
    if (getRouteForArea(state, areaId) !== 'risky') return result;

    var cfg = getAreaRouteConfig(areaId);
    if (!cfg || cfg.floors.indexOf(floor) === -1) return result;

    var rRng = RNG.createRng(String(state.seed || 'BOG-101') + ':route:' + areaId + ':f' + floor);
    var w = map.width;
    var h = map.height;
    var tiles = map.tiles;
    var FLOOR = MapGen.TILE.FLOOR;
    var startPos = map.startPos;
    var stairsPos = map.stairsPos;

    var walkDist = Marsh.bfsGrid(tiles, w, h, startPos.x, startPos.y, MapGen.isWalkableTile);

    var itemOccupied = {};
    var monsterOccupied = {};
    itemOccupied[startPos.x + ',' + startPos.y] = true;
    monsterOccupied[startPos.x + ',' + startPos.y] = true;
    if (stairsPos) {
      itemOccupied[stairsPos.x + ',' + stairsPos.y] = true;
      monsterOccupied[stairsPos.x + ',' + stairsPos.y] = true;
    }

    for (var ii = 0; ii < map.items.length; ii++) {
      var it = map.items[ii];
      itemOccupied[it.x + ',' + it.y] = true;
    }
    for (var mi = 0; mi < map.monsters.length; mi++) {
      var mon = map.monsters[mi];
      if (mon.hp <= 0) continue;
      var body = MapGen.monsterBodyTiles(mon);
      for (var bi = 0; bi < body.length; bi++) {
        monsterOccupied[body[bi].x + ',' + body[bi].y] = true;
      }
    }

    // Collect reachable dry FLOOR tiles
    var reachableDryFloor = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var ti = MapGen.idx(x, y, w);
        if (tiles[ti] !== FLOOR) continue;
        if (walkDist[ti] <= 0) continue;
        reachableDryFloor.push({ x: x, y: y, walkDist: walkDist[ti] });
      }
    }

    function pickItemTile(minDist) {
      var strict = [];
      var noItemFar = [];
      var freeAny = [];
      for (var i = 0; i < reachableDryFloor.length; i++) {
        var pt = reachableDryFloor[i];
        var k = pt.x + ',' + pt.y;
        if (itemOccupied[k]) continue;
        var hasMon = !!monsterOccupied[k];
        if (pt.walkDist >= minDist) {
          if (!hasMon) strict.push(pt);
          else noItemFar.push(pt);
        } else if (!hasMon) {
          freeAny.push(pt);
        }
      }
      if (strict.length > 0) return rRng.pick(strict);
      if (noItemFar.length > 0) return rRng.pick(noItemFar);
      if (freeAny.length > 0) {
        freeAny.sort(function (a, b) {
          return b.walkDist - a.walkDist;
        });
        return freeAny[0];
      }
      return null;
    }

    // 1. Extra potion on configured floor(s)
    if (cfg.risky.extraPotionFloors.indexOf(floor) !== -1) {
      var potSpot = pickItemTile(ROUTE_CONFIG.minMonsterStartDist);
      if (potSpot) {
        itemOccupied[potSpot.x + ',' + potSpot.y] = true;
        var potEntry = {
          id: 'item_' + floor + '_r_pot',
          type: 'potion',
          gearId: null,
          name: 'Bitterroot Draught',
          glyph: '!',
          x: potSpot.x,
          y: potSpot.y
        };
        map.items.push(potEntry);
        result.addedPotion = potEntry;
      }
    }

    // 2. Extra monsters: kinds already living on that floor, same stats, <= 1 added shooter,
    //    >= 7 steps from start, free reachable dry FLOOR tile, not on stairs or items, spread apart
    var templates = [];
    var seenTmpl = {};
    for (var ti2 = 0; ti2 < map.monsters.length; ti2++) {
      var existing = map.monsters[ti2];
      if (!existing || existing.isBoss || existing.hp <= 0) continue;
      var tKey = existing.kind + ':' + (existing.veteran ? '1' : '0');
      if (seenTmpl[tKey]) continue;
      seenTmpl[tKey] = true;
      templates.push({ kind: existing.kind, veteran: !!existing.veteran });
    }

    var extraCount = cfg.risky.extraMonstersPerFloor || 0;
    var addedShooters = 0;
    var addedPositions = [];

    for (var a = 0; a < extraCount && templates.length > 0; a++) {
      var allowedTemplates = [];
      for (var tk = 0; tk < templates.length; tk++) {
        if (
          addedShooters >= ROUTE_CONFIG.maxAddedShootersPerFloor &&
          isShooterKind(templates[tk].kind)
        ) {
          continue;
        }
        allowedTemplates.push(templates[tk]);
      }
      if (allowedTemplates.length === 0) break;

      var freeMonsterTiles = [];
      for (var fi = 0; fi < reachableDryFloor.length; fi++) {
        var fpt = reachableDryFloor[fi];
        if (fpt.walkDist < ROUTE_CONFIG.minMonsterStartDist) continue;
        var fk = fpt.x + ',' + fpt.y;
        if (monsterOccupied[fk] || itemOccupied[fk]) continue;
        freeMonsterTiles.push(fpt);
      }
      if (freeMonsterTiles.length === 0) break;

      var chosenTile = null;
      if (addedPositions.length === 0) {
        chosenTile = rRng.pick(freeMonsterTiles);
      } else {
        var spreadPool = [];
        for (var sp = 0; sp < freeMonsterTiles.length; sp++) {
          var cand = freeMonsterTiles[sp];
          var farEnough = true;
          for (var ap = 0; ap < addedPositions.length; ap++) {
            var md =
              Math.abs(cand.x - addedPositions[ap].x) +
              Math.abs(cand.y - addedPositions[ap].y);
            if (md < ROUTE_CONFIG.minAddedMonsterSpread) {
              farEnough = false;
              break;
            }
          }
          if (farEnough) spreadPool.push(cand);
        }
        if (spreadPool.length > 0) {
          chosenTile = rRng.pick(spreadPool);
        } else {
          // Fallback: pick farthest available tile from previously added monsters
          var shuffledFree = rRng.shuffle(freeMonsterTiles);
          var bestD = -1;
          for (var sf = 0; sf < shuffledFree.length; sf++) {
            var spt = shuffledFree[sf];
            var minD = 999;
            for (var ap2 = 0; ap2 < addedPositions.length; ap2++) {
              var d2 =
                Math.abs(spt.x - addedPositions[ap2].x) +
                Math.abs(spt.y - addedPositions[ap2].y);
              if (d2 < minD) minD = d2;
            }
            if (minD > bestD) {
              bestD = minD;
              chosenTile = spt;
            }
          }
        }
      }

      if (!chosenTile) break;
      var tmpl = rRng.pick(allowedTemplates);
      var addedMon = makeAddedMonster(
        areaId,
        tmpl.kind,
        'm_' + floor + '_r' + (a + 1),
        chosenTile.x,
        chosenTile.y,
        floor,
        tmpl.veteran,
        tiles,
        w,
        h
      );
      map.monsters.push(addedMon);
      monsterOccupied[chosenTile.x + ',' + chosenTile.y] = true;
      addedPositions.push({ x: chosenTile.x, y: chosenTile.y });
      result.addedMonsters.push(addedMon);
      if (isShooterKind(tmpl.kind)) {
        addedShooters++;
      }
    }

    result.applied = true;
    return result;
  }

  /**
   * Pays the risky road's next-village silver bonus exactly once per area.
   */
  function claimVillageBonusCoins(state, areaId) {
    if (!state || !areaId) return 0;
    var cfg = getAreaRouteConfig(areaId);
    if (!cfg || !cfg.risky || !(cfg.risky.nextVillageBonusSilver > 0)) return 0;
    if (getRouteForArea(state, areaId) !== 'risky') return 0;
    if (state.routeBonusPaid && state.routeBonusPaid[areaId]) return 0;
    if (!state.routeBonusPaid || typeof state.routeBonusPaid !== 'object') {
      state.routeBonusPaid = {};
    }
    state.routeBonusPaid[areaId] = true;
    return cfg.risky.nextVillageBonusSilver;
  }

  NS.Route = {
    ROUTE_CONFIG: ROUTE_CONFIG,
    getAreaRouteConfig: getAreaRouteConfig,
    isShooterKind: isShooterKind,
    getRouteForArea: getRouteForArea,
    setRouteForArea: setRouteForArea,
    getTakenRoutes: getTakenRoutes,
    getNextAreaForVillage: getNextAreaForVillage,
    hasRouteChoiceForVillage: hasRouteChoiceForVillage,
    openRouteChoice: openRouteChoice,
    cancelRouteChoice: cancelRouteChoice,
    getRouteChoicesForArea: getRouteChoicesForArea,
    getRouteChoices: getRouteChoices,
    chooseRoute: chooseRoute,
    applyRouteToFloor: applyRouteToFloor,
    claimVillageBonusCoins: claimVillageBonusCoins
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Route;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
