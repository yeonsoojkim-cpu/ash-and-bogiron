(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var Ferryman = NS.Ferryman || (typeof require === 'function' ? require('./ferryman.js') : null);

  var DIRS4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  function idx(x, y, w) {
    return y * w + x;
  }

  function inBounds(x, y, w, h) {
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  function cfg() {
    return Content && Content.FOREST_CONFIG ? Content.FOREST_CONFIG : {};
  }

  function clearDiagonalPinches(tiles, w, h, rng) {
    var WALL = MapGen.TILE.WALL;
    var FLOOR = MapGen.TILE.FLOOR;
    for (var pass = 0; pass < 8; pass++) {
      var fixed = 0;
      for (var y = 1; y < h - 2; y++) {
        for (var x = 1; x < w - 2; x++) {
          var a = tiles[idx(x, y, w)] === WALL;
          var b = tiles[idx(x + 1, y, w)] === WALL;
          var c = tiles[idx(x, y + 1, w)] === WALL;
          var d = tiles[idx(x + 1, y + 1, w)] === WALL;
          if (a && !b && !c && d) {
            if (rng.chance(0.5)) tiles[idx(x, y, w)] = FLOOR;
            else tiles[idx(x + 1, y + 1, w)] = FLOOR;
            fixed++;
          } else if (!a && b && c && !d) {
            if (rng.chance(0.5)) tiles[idx(x + 1, y, w)] = FLOOR;
            else tiles[idx(x, y + 1, w)] = FLOOR;
            fixed++;
          }
        }
      }
      if (fixed === 0) break;
    }
  }

  function isSingleOpenComponent(tiles, w, h) {
    var comps = Marsh.findComponents(tiles, w, h, MapGen.isWalkableTile);
    return comps.length === 1;
  }

  function makeForestMonster(kind, id, x, y, floor, isVeteran) {
    var base = Content.MONSTERS[kind];
    var c = cfg();
    var vet = !!isVeteran && (kind === 'wolf' || kind === 'wraith');
    var hp = vet ? base.hp + (c.veteranHpBonus || 10) : base.hp;
    var atk = vet ? base.atk + (c.veteranAtkBonus || 3) : base.atk;
    var xp = vet ? base.xp * (c.veteranXpMult || 3) : base.xp;

    var m = {
      id: id,
      kind: kind,
      name: base.name,
      bossIndex: null,
      category: base.category,
      glyph: base.glyph,
      x: x,
      y: y,
      hp: hp,
      maxHp: hp,
      atk: atk,
      speed: base.speed,
      energy: 0,
      xp: xp,
      isBoss: false,
      phaseWalls: !!base.phaseWalls,
      intangibleTurns: 0,
      fleeing: false,
      awake: false,
      rootCooldown: 0,
      summonCooldown: 0,
      lastAction: null
    };

    if (vet) {
      m.veteran = true;
    }
    if (kind === 'hound') {
      m.trailCooldown = 0;
    } else if (kind === 'bounty') {
      m.aim = null;
      m.reloading = false;
    } else if (kind === 'cinder') {
      m.revived = false;
    }
    return m;
  }

  function makeSmith(id, x, y, floor) {
    var base = Content.MONSTERS.smith;
    return {
      id: id,
      kind: 'smith',
      name: base.name,
      bossIndex: null,
      category: 'cursed',
      glyph: base.glyph,
      x: x,
      y: y,
      hp: base.hp,
      maxHp: base.hp,
      atk: base.atk,
      speed: base.speed,
      energy: 0,
      xp: base.xp,
      isBoss: true,
      size: 2,
      phase: 1,
      phaseWalls: false,
      intangibleTurns: 0,
      fleeing: false,
      awake: false,
      rootCooldown: 0,
      summonCooldown: 0,
      aim: null,
      cooledTurns: 0,
      stunTurns: 0,
      slamCooldown: 0,
      shackleCooldown: 0,
      lastAction: null
    };
  }

  function generateOpenForestLayout(rng, w, h) {
    var WALL = MapGen.TILE.WALL;
    var FLOOR = MapGen.TILE.FLOOR;
    var tiles = new Uint8Array(w * h);
    var laneMask = new Uint8Array(w * h);

    // Open interior with tree border
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        tiles[idx(x, y, w)] = FLOOR;
      }
    }

    // Reserve wide straight lanes (long sight lines, different feel from marsh)
    var hLane1 = rng.int(4, 7);
    var hLane2 = rng.int(13, 16);
    var vLane1 = rng.int(8, 13);
    var vLane2 = rng.int(22, 27);

    var hLanes = [hLane1, hLane2];
    for (var hi = 0; hi < hLanes.length; hi++) {
      var ly = hLanes[hi];
      for (var lx = 2; lx < w - 2; lx++) {
        laneMask[idx(lx, ly, w)] = 1;
        laneMask[idx(lx, ly + 1, w)] = 1;
      }
    }
    var vLanes = [vLane1, vLane2];
    for (var vi = 0; vi < vLanes.length; vi++) {
      var vx = vLanes[vi];
      for (var vy = 2; vy < h - 2; vy++) {
        laneMask[idx(vx, vy, w)] = 1;
        laneMask[idx(vx + 1, vy, w)] = 1;
      }
    }

    // Gentle tree framing along outer edges (never blocking lanes)
    for (var ex = 2; ex < w - 2; ex++) {
      if (!laneMask[idx(ex, 1, w)] && rng.chance(0.32)) tiles[idx(ex, 1, w)] = WALL;
      if (!laneMask[idx(ex, h - 2, w)] && rng.chance(0.32)) tiles[idx(ex, h - 2, w)] = WALL;
    }
    for (var ey = 2; ey < h - 2; ey++) {
      if (!laneMask[idx(1, ey, w)] && rng.chance(0.32)) tiles[idx(1, ey, w)] = WALL;
      if (!laneMask[idx(w - 2, ey, w)] && rng.chance(0.32)) tiles[idx(w - 2, ey, w)] = WALL;
    }

    // Place tree clumps: mix of single trunks and small groves (2-5 tiles)
    var candidates = [];
    for (var cy = 2; cy < h - 2; cy++) {
      for (var cx = 2; cx < w - 2; cx++) {
        if (!laneMask[idx(cx, cy, w)]) {
          candidates.push({ x: cx, y: cy });
        }
      }
    }
    candidates = rng.shuffle(candidates);

    var targetWalls = rng.int(95, 130);
    var wallCount = 0;
    for (var i = 0; i < tiles.length; i++) {
      if (tiles[i] === WALL) wallCount++;
    }
    var borderWalls = 2 * w + 2 * (h - 2);
    var interiorWalls = wallCount - borderWalls;

    var clumpTemplates = [
      [[0, 0]],
      [[0, 0]],
      [[0, 0], [1, 0]],
      [[0, 0], [0, 1]],
      [[0, 0], [1, 0], [0, 1]],
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0], [1, 0], [2, 0], [1, 1]],
      [[0, 0], [0, 1], [1, 1], [1, 2]]
    ];

    for (var ci = 0; ci < candidates.length && interiorWalls < targetWalls; ci++) {
      var base = candidates[ci];
      if (tiles[idx(base.x, base.y, w)] === WALL) continue;

      // Leave breathing room between clumps so lanes & sight lines stay wide
      var adjWall = 0;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (tiles[idx(base.x + dx, base.y + dy, w)] === WALL) adjWall++;
        }
      }
      if (adjWall > 1) continue;

      var shape = rng.pick(clumpTemplates);
      var placed = [];
      var ok = true;
      for (var s = 0; s < shape.length; s++) {
        var tx = base.x + shape[s][0];
        var ty = base.y + shape[s][1];
        if (tx <= 1 || ty <= 1 || tx >= w - 2 || ty >= h - 2) {
          ok = false;
          break;
        }
        var ti = idx(tx, ty, w);
        if (laneMask[ti] || tiles[ti] === WALL) {
          ok = false;
          break;
        }
        placed.push(ti);
      }
      if (!ok || placed.length === 0) continue;

      for (var p = 0; p < placed.length; p++) tiles[placed[p]] = WALL;
      if (isSingleOpenComponent(tiles, w, h)) {
        interiorWalls += placed.length;
      } else {
        for (var rv = 0; rv < placed.length; rv++) tiles[placed[rv]] = FLOOR;
      }
    }

    // Eliminate any 2x2 diagonal pinches and verify single connected open component
    clearDiagonalPinches(tiles, w, h, rng);
    var comps = Marsh.findComponents(tiles, w, h, function (t) {
      return t === FLOOR;
    });
    if (comps.length > 1) {
      for (var k = 1; k < comps.length; k++) {
        for (var m = 0; m < comps[k].length; m++) {
          tiles[idx(comps[k][m].x, comps[k][m].y, w)] = WALL;
        }
      }
      clearDiagonalPinches(tiles, w, h, rng);
    }

    var openCount = 0;
    for (var oi = 0; oi < tiles.length; oi++) {
      if (tiles[oi] === FLOOR) openCount++;
    }
    return { tiles: tiles, openCount: openCount };
  }

  function isGrassComponentConnected(grass, fieldTiles, w, h, skipIdx) {
    if (fieldTiles.length <= 1) return true;
    var start = null;
    var remaining = 0;
    for (var i = 0; i < fieldTiles.length; i++) {
      var ti = idx(fieldTiles[i].x, fieldTiles[i].y, w);
      if (ti === skipIdx) continue;
      if (grass[ti] !== 1) continue;
      if (!start) start = fieldTiles[i];
      remaining++;
    }
    if (remaining <= 1) return true;
    var visited = {};
    var queue = [start];
    visited[start.x + ',' + start.y] = true;
    var seen = 1;
    while (queue.length > 0) {
      var cur = queue.shift();
      for (var d = 0; d < 4; d++) {
        var nx = cur.x + DIRS4[d][0];
        var ny = cur.y + DIRS4[d][1];
        var key = nx + ',' + ny;
        if (visited[key] || !inBounds(nx, ny, w, h)) continue;
        var ni = idx(nx, ny, w);
        if (ni === skipIdx || grass[ni] !== 1) continue;
        visited[key] = true;
        seen++;
        queue.push({ x: nx, y: ny });
      }
    }
    return seen === remaining;
  }

  function placeDryGrassFields(tiles, w, h, openCount, startPos, stairsPos, rng) {
    var c = cfg();
    var FLOOR = MapGen.TILE.FLOOR;
    var minGrass = Math.ceil(openCount * (c.grassMinRatio || 0.30));
    var maxGrass = Math.floor(openCount * (c.grassMaxRatio || 0.40));
    var targetGrass = Math.min(
      maxGrass,
      Math.max(minGrass, Math.round(openCount * (0.335 + rng.next() * 0.03)))
    );
    var patchMin = c.grassPatchMin || 8;
    var patchMax = c.grassPatchMax || 30;
    var clearRad = c.grassClearRadius || 2;

    var grass = new Uint8Array(w * h);
    var fieldId = new Int16Array(w * h);
    for (var fi = 0; fi < fieldId.length; fi++) fieldId[fi] = -1;

    function isClearOfLandmarks(x, y) {
      if (startPos) {
        if (Math.max(Math.abs(x - startPos.x), Math.abs(y - startPos.y)) <= clearRad) return false;
      }
      if (stairsPos) {
        if (Math.max(Math.abs(x - stairsPos.x), Math.abs(y - stairsPos.y)) <= clearRad) return false;
      }
      return true;
    }

    function touchesOtherField(x, y, ownId) {
      if (grass[idx(x, y, w)] === 1) return true;
      for (var d = 0; d < 4; d++) {
        var nx = x + DIRS4[d][0];
        var ny = y + DIRS4[d][1];
        if (!inBounds(nx, ny, w, h)) continue;
        var ni = idx(nx, ny, w);
        if (grass[ni] === 1 && fieldId[ni] !== ownId) return true;
      }
      return false;
    }

    var eligible = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (tiles[idx(x, y, w)] === FLOOR && isClearOfLandmarks(x, y)) {
          eligible.push({ x: x, y: y });
        }
      }
    }

    var grassCount = 0;
    var fields = [];
    var seeds = rng.shuffle(eligible);

    // Pass 1: grow separated grass fields of 8-30 tiles
    for (var si = 0; si < seeds.length && grassCount < targetGrass; si++) {
      var seed = seeds[si];
      if (touchesOtherField(seed.x, seed.y, -2)) continue;

      var remainingBudget = maxGrass - grassCount;
      if (remainingBudget < patchMin) break;
      var maxHere = Math.min(patchMax, remainingBudget);
      var desiredSize = maxHere <= patchMin ? maxHere : rng.int(Math.max(patchMin, 11), Math.min(26, maxHere));

      var curId = fields.length;
      var patch = [seed];
      var inPatch = {};
      inPatch[seed.x + ',' + seed.y] = true;

      var guard = 0;
      while (patch.length < desiredSize && guard < 220) {
        guard++;
        var anchor = rng.pick(patch);
        var opts = [];
        for (var d = 0; d < 4; d++) {
          var nx = anchor.x + DIRS4[d][0];
          var ny = anchor.y + DIRS4[d][1];
          if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
          var key = nx + ',' + ny;
          if (inPatch[key]) continue;
          if (tiles[idx(nx, ny, w)] !== FLOOR) continue;
          if (!isClearOfLandmarks(nx, ny)) continue;
          if (touchesOtherField(nx, ny, curId)) continue;
          opts.push({ x: nx, y: ny });
        }
        if (opts.length === 0) continue;
        // Prefer cohesive tiles touching >= 2 patch members occasionally
        var chosen = rng.pick(opts);
        for (var oi = 0; oi < opts.length; oi++) {
          var cand = opts[oi];
          var adj = 0;
          for (var ad = 0; ad < 4; ad++) {
            if (inPatch[(cand.x + DIRS4[ad][0]) + ',' + (cand.y + DIRS4[ad][1])]) adj++;
          }
          if (adj >= 2 && rng.chance(0.55)) {
            chosen = cand;
            break;
          }
        }
        inPatch[chosen.x + ',' + chosen.y] = true;
        patch.push(chosen);
      }

      if (patch.length >= patchMin) {
        for (var pi = 0; pi < patch.length; pi++) {
          var ti = idx(patch[pi].x, patch[pi].y, w);
          grass[ti] = 1;
          fieldId[ti] = curId;
        }
        fields.push(patch);
        grassCount += patch.length;
      }
    }

    // Pass 2: if still under minGrass, expand existing fields (< patchMax) without merging two fields
    var expandGuard = 0;
    while (grassCount < minGrass && expandGuard < 600) {
      expandGuard++;
      var grewAny = false;
      var order = [];
      for (var f = 0; f < fields.length; f++) {
        if (fields[f].length < patchMax) order.push(f);
      }
      order = rng.shuffle(order);
      for (var k = 0; k < order.length && grassCount < minGrass; k++) {
        var fid = order[k];
        var flist = fields[fid];
        var frontier = [];
        var seenF = {};
        for (var p = 0; p < flist.length; p++) {
          for (var d2 = 0; d2 < 4; d2++) {
            var fx = flist[p].x + DIRS4[d2][0];
            var fy = flist[p].y + DIRS4[d2][1];
            if (fx <= 0 || fy <= 0 || fx >= w - 1 || fy >= h - 1) continue;
            var fk = fx + ',' + fy;
            if (seenF[fk]) continue;
            if (tiles[idx(fx, fy, w)] !== FLOOR) continue;
            if (!isClearOfLandmarks(fx, fy)) continue;
            if (touchesOtherField(fx, fy, fid)) continue;
            seenF[fk] = true;
            frontier.push({ x: fx, y: fy });
          }
        }
        if (frontier.length === 0) continue;
        var addPt = rng.pick(frontier);
        var addIdx = idx(addPt.x, addPt.y, w);
        grass[addIdx] = 1;
        fieldId[addIdx] = fid;
        flist.push(addPt);
        grassCount++;
        grewAny = true;
      }
      if (!grewAny) break;
    }

    // Pass 3: if over maxGrass, trim non-articulation edge tiles from fields > patchMin
    var trimGuard = 0;
    while (grassCount > maxGrass && trimGuard < 400) {
      trimGuard++;
      var trimmed = false;
      for (var tf = 0; tf < fields.length && grassCount > maxGrass; tf++) {
        var tlist = fields[tf];
        if (tlist.length <= patchMin) continue;
        for (var ti2 = tlist.length - 1; ti2 >= 0; ti2--) {
          var pt = tlist[ti2];
          var pidx = idx(pt.x, pt.y, w);
          if (isGrassComponentConnected(grass, tlist, w, h, pidx)) {
            grass[pidx] = 0;
            fieldId[pidx] = -1;
            tlist.splice(ti2, 1);
            grassCount--;
            trimmed = true;
            break;
          }
        }
      }
      if (!trimmed) break;
    }

    return grass;
  }

  function generateForestFloor(rng, floor, options) {
    options = options || {};
    var c = cfg();
    var w = MapGen.MAP_WIDTH;
    var h = MapGen.MAP_HEIGHT;
    var FLOOR = MapGen.TILE.FLOOR;
    var STAIRS = MapGen.TILE.STAIRS;

    var layout = generateOpenForestLayout(rng, w, h);
    var tiles = layout.tiles;
    var openCount = layout.openCount;
    var explored = new Uint8Array(w * h);

    var openTiles = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (tiles[idx(x, y, w)] === FLOOR) {
          openTiles.push({ x: x, y: y });
        }
      }
    }

    // Pick start near west or east edge with >= 2 open neighbors
    var startCands = [];
    for (var sc = 0; sc < openTiles.length; sc++) {
      var st = openTiles[sc];
      var adj = 0;
      for (var sd = 0; sd < 4; sd++) {
        if (tiles[idx(st.x + DIRS4[sd][0], st.y + DIRS4[sd][1], w)] === FLOOR) adj++;
      }
      if (adj >= 2 && (st.x <= 8 || st.x >= w - 9)) {
        startCands.push(st);
      }
    }
    var startPick = startCands.length > 0 ? rng.pick(startCands) : rng.pick(openTiles);
    var startPos = { x: startPick.x, y: startPick.y };

    var openDist = Marsh.bfsGrid(tiles, w, h, startPos.x, startPos.y, MapGen.isWalkableTile);

    // Stairs at farthest reachable open tile
    var maxDist = 0;
    for (var od = 0; od < openTiles.length; od++) {
      var dv = openDist[idx(openTiles[od].x, openTiles[od].y, w)];
      if (dv > maxDist) maxDist = dv;
    }
    var farTiles = [];
    var minStairsDist = Math.max(12, Math.floor(maxDist * 0.85));
    for (var ft = 0; ft < openTiles.length; ft++) {
      var fpt = openTiles[ft];
      if (openDist[idx(fpt.x, fpt.y, w)] >= minStairsDist) {
        farTiles.push(fpt);
      }
    }
    var stairsPick = farTiles.length > 0 ? rng.pick(farTiles) : openTiles[openTiles.length - 1];
    var stairsPos = { x: stairsPick.x, y: stairsPick.y };
    tiles[idx(stairsPos.x, stairsPos.y, w)] = STAIRS;

    // Place dry grass fields (30-40% of open ground, 8-30 tiles each, separated, >= 3 from start & stairs)
    var grass = placeDryGrassFields(tiles, w, h, openCount, startPos, stairsPos, rng);
    var fire = new Uint8Array(w * h);

    // Place items on reachable FLOOR tiles (never on start or stairs)
    var itemOccupied = {};
    itemOccupied[startPos.x + ',' + startPos.y] = true;
    itemOccupied[stairsPos.x + ',' + stairsPos.y] = true;

    var reachableFloor = [];
    for (var rf = 0; rf < openTiles.length; rf++) {
      var rp = openTiles[rf];
      if (tiles[idx(rp.x, rp.y, w)] !== FLOOR) continue;
      if (openDist[idx(rp.x, rp.y, w)] > 0) {
        reachableFloor.push(rp);
      }
    }

    var items = [];
    var nextItemId = 1;
    var ownedGear = options.ownedGear || {};
    var spawnedGearIds = options.spawnedGearIds || {};

    function placeItem(itemData) {
      var pool = rng.shuffle(reachableFloor);
      for (var k = 0; k < pool.length; k++) {
        var pt = pool[k];
        var key = pt.x + ',' + pt.y;
        if (itemOccupied[key]) continue;
        itemOccupied[key] = true;
        var entry = {
          id: 'item_' + floor + '_' + nextItemId++,
          type: itemData.type,
          gearId: itemData.gearId || null,
          name: itemData.name,
          glyph: itemData.glyph,
          x: pt.x,
          y: pt.y
        };
        if (typeof itemData.count === 'number') entry.count = itemData.count;
        if (itemData.boltType) entry.boltType = itemData.boltType;
        items.push(entry);
        return true;
      }
      return false;
    }

    // Potions: 2 on floor 10, 1 on floor 11
    var potionCount = floor <= 10 ? 2 : 1;
    for (var pi = 0; pi < potionCount; pi++) {
      placeItem({ type: 'potion', name: 'Bitterroot Draught', glyph: '!' });
    }
    // 1 oil
    placeItem({ type: 'oil', name: 'Tallow Blade-Oil', glyph: '%' });
    // 3 normal bolts
    placeItem({ type: 'bolts', name: 'Crossbow Bolts', glyph: '/', count: 3 });
    // 2 barbed bolts on floor 11
    if (floor === 11) {
      placeItem({ type: 'bolts', boltType: 'barbed', name: 'Barbed Bolts', glyph: '/', count: 2 });
    }

    // Gear: Ashwool Cloak on one of floors 10 or 11 (seeded); on the other floor an unowned/unspawned relic from earlier areas, or 2 fire bolts if none left
    var cloakSeedStr =
      (options.runSeed !== undefined ? String(options.runSeed) : String(rng.seed || '0')) +
      ':ash_cloak_floor';
    var cloakFloor = RNG.createRng(cloakSeedStr).chance(0.5) ? 10 : 11;
    var cloakAvailable = !ownedGear.ash_cloak && !spawnedGearIds.ash_cloak;

    if (cloakAvailable && (floor === cloakFloor || floor === 11)) {
      var cloakDef = Content.getGearById('ash_cloak');
      if (
        cloakDef &&
        placeItem({
          type: 'gear',
          gearId: cloakDef.id,
          name: cloakDef.name,
          glyph: cloakDef.glyph
        })
      ) {
        spawnedGearIds[cloakDef.id] = true;
      }
    } else {
      // On the non-cloak Ash Forest floor, prioritize the other forest-exclusive relics first
      var extraForestRelics = [];
      for (var fg = 0; fg < Content.GEAR.length; fg++) {
        var fgDef = Content.GEAR[fg];
        if (fgDef.forestOnly && fgDef.id !== 'ash_cloak' && !ownedGear[fgDef.id] && !spawnedGearIds[fgDef.id]) {
          extraForestRelics.push(fgDef);
        }
      }
      var earlierRelics = [];
      for (var g = 0; g < Content.GEAR.length; g++) {
        var gDef = Content.GEAR[g];
        if (!gDef.forestOnly && !gDef.officeOnly && !ownedGear[gDef.id] && !spawnedGearIds[gDef.id]) {
          earlierRelics.push(gDef);
        }
      }
      var relicPool = extraForestRelics.length > 0 ? extraForestRelics : earlierRelics;
      if (relicPool.length > 0) {
        var chosenRelic = rng.pick(relicPool);
        if (
          placeItem({
            type: 'gear',
            gearId: chosenRelic.id,
            name: chosenRelic.name,
            glyph: chosenRelic.glyph
          })
        ) {
          spawnedGearIds[chosenRelic.id] = true;
        }
      } else {
        placeItem({ type: 'bolts', boltType: 'fire', name: 'Fire Bolts', glyph: '/', count: 2 });
      }
    }

    // Monsters: floor 10 = 8, floor 11 = 10. All 3 new kinds on both floors.
    // Veterans used sparingly: at most 2 wolves and at most 2 wraiths per floor.
    var totalMonsters = floor <= 10 ? (c.floor10Monsters || 8) : (c.floor11Monsters || 10);
    var vetCount = floor <= 10 ? rng.int(2, 3) : rng.int(2, 4);
    var newCount = totalMonsters - vetCount;

    var roster = [
      { kind: 'hound', veteran: false },
      { kind: 'bounty', veteran: false },
      { kind: 'cinder', veteran: false }
    ];
    var newKinds = ['hound', 'bounty', 'cinder'];
    for (var ne = 3; ne < newCount; ne++) {
      roster.push({ kind: rng.pick(newKinds), veteran: false });
    }

    var wolfCount = 0;
    var wraithCount = 0;
    var maxWolves = c.veteranMaxWolves || 2;
    var maxWraiths = c.veteranMaxWraiths || 2;
    for (var vi = 0; vi < vetCount; vi++) {
      var canWolf = wolfCount < maxWolves;
      var canWraith = wraithCount < maxWraiths;
      var vKind;
      if (canWolf && canWraith) {
        vKind = rng.chance(0.5) ? 'wolf' : 'wraith';
      } else if (canWolf) {
        vKind = 'wolf';
      } else if (canWraith) {
        vKind = 'wraith';
      } else {
        vKind = rng.pick(newKinds);
      }
      if (vKind === 'wolf') wolfCount++;
      else if (vKind === 'wraith') wraithCount++;
      roster.push({ kind: vKind, veteran: vKind === 'wolf' || vKind === 'wraith' });
    }
    roster = rng.shuffle(roster);

    // Split into groups of 1-2 (size 3 ONLY when the group contains a wolf)
    var groups = [];
    var rCursor = 0;
    while (rCursor < roster.length) {
      var left = roster.length - rCursor;
      var maxSize = Math.min(2, left);
      if (left >= 3) {
        var hasWolfInNext3 =
          roster[rCursor].kind === 'wolf' ||
          roster[rCursor + 1].kind === 'wolf' ||
          roster[rCursor + 2].kind === 'wolf';
        if (hasWolfInNext3 && rng.chance(0.4)) {
          maxSize = 3;
        }
      }
      var gSize = maxSize === 3 ? 3 : left <= 1 ? left : rng.int(1, maxSize);
      groups.push(roster.slice(rCursor, rCursor + gSize));
      rCursor += gSize;
    }

    var minStartDist = c.minMonsterStartDist || 7;
    var safeOpen = [];
    for (var my = 1; my < h - 1; my++) {
      for (var mx = 1; mx < w - 1; mx++) {
        var mi = idx(mx, my, w);
        if (!MapGen.isWalkableTile(tiles[mi])) continue;
        if (openDist[mi] < minStartDist) continue;
        if (mx === startPos.x && my === startPos.y) continue;
        safeOpen.push({ x: mx, y: my });
      }
    }

    var monsterOccupied = {};
    monsterOccupied[startPos.x + ',' + startPos.y] = true;
    var monsters = [];
    var nextMonsterId = 1;
    var groupAnchors = [];

    function pickGroupAnchor() {
      var pool = rng.shuffle(safeOpen);
      var best = null;
      var bestMinDist = -1;
      var limit = Math.min(pool.length, 45);
      for (var i = 0; i < limit; i++) {
        var pt = pool[i];
        if (monsterOccupied[pt.x + ',' + pt.y]) continue;
        var minD = 999;
        for (var a = 0; a < groupAnchors.length; a++) {
          var ad = Math.abs(pt.x - groupAnchors[a].x) + Math.abs(pt.y - groupAnchors[a].y);
          if (ad < minD) minD = ad;
        }
        if (minD > bestMinDist) {
          bestMinDist = minD;
          best = pt;
        }
      }
      return best;
    }

    function pickTileNearAnchor(anchor) {
      var near = [];
      if (anchor) {
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            var tx = anchor.x + dx;
            var ty = anchor.y + dy;
            if (tx <= 0 || ty <= 0 || tx >= w - 1 || ty >= h - 1) continue;
            var ti = idx(tx, ty, w);
            if (!MapGen.isWalkableTile(tiles[ti])) continue;
            if (openDist[ti] < minStartDist) continue;
            if (monsterOccupied[tx + ',' + ty]) continue;
            near.push({ x: tx, y: ty });
          }
        }
      }
      if (near.length > 0) return rng.pick(near);
      var fb = rng.shuffle(safeOpen);
      for (var f = 0; f < fb.length; f++) {
        if (!monsterOccupied[fb[f].x + ',' + fb[f].y]) return fb[f];
      }
      return null;
    }

    for (var gi = 0; gi < groups.length; gi++) {
      var anchor = pickGroupAnchor();
      if (anchor) groupAnchors.push(anchor);
      var grp = groups[gi];
      for (var gm = 0; gm < grp.length; gm++) {
        var mSpec = grp[gm];
        var pos = pickTileNearAnchor(anchor);
        if (!pos) continue;
        monsterOccupied[pos.x + ',' + pos.y] = true;
        monsters.push(
          makeForestMonster(
            mSpec.kind,
            'm_' + floor + '_' + nextMonsterId++,
            pos.x,
            pos.y,
            floor,
            mSpec.veteran
          )
        );
      }
    }

    // Place 1 Charcoal Cistern landmark on Floors 10-11 using its own RNG stream so grass/items/monsters are untouched.
    // Pick a reachable bare-ash tile near a dry-grass field so its 3x3 wet rim forms a real tactical firebreak.
    var cisterns = [];
    var cisternRng = RNG.createRng(
      RNG.hashSeed((options.runSeed !== undefined ? String(options.runSeed) : String(rng.seed || '0')) + ':cistern:' + floor)
    );
    var cisternNearGrass = [];
    var cisternAnyBare = [];
    for (var cy2 = 2; cy2 < h - 2; cy2++) {
      for (var cx2 = 2; cx2 < w - 2; cx2++) {
        var ci2 = idx(cx2, cy2, w);
        if (tiles[ci2] !== FLOOR || grass[ci2] === 1) continue;
        if (openDist[ci2] <= 2) continue;
        var ckey = cx2 + ',' + cy2;
        if (itemOccupied[ckey] || monsterOccupied[ckey]) continue;
        if (Math.abs(cx2 - stairsPos.x) + Math.abs(cy2 - stairsPos.y) <= 2) continue;
        // Check if within 1..2 tiles of a dry-grass field
        var touchesGrassNear = false;
        for (var gdy = -2; gdy <= 2 && !touchesGrassNear; gdy++) {
          for (var gdx = -2; gdx <= 2; gdx++) {
            var gx2 = cx2 + gdx;
            var gy2 = cy2 + gdy;
            if (inBounds(gx2, gy2, w, h) && grass[idx(gx2, gy2, w)] === 1) {
              touchesGrassNear = true;
              break;
            }
          }
        }
        if (touchesGrassNear) cisternNearGrass.push({ x: cx2, y: cy2 });
        cisternAnyBare.push({ x: cx2, y: cy2 });
      }
    }
    var cisternPool = cisternNearGrass.length > 0 ? cisternNearGrass : cisternAnyBare;
    if (cisternPool.length > 0) {
      var cPick = cisternRng.pick(cisternPool);
      cisterns.push({ x: cPick.x, y: cPick.y, visited: false });
    }

    return {
      floor: floor,
      areaId: 'ash_forest',
      width: w,
      height: h,
      tiles: tiles,
      grass: grass,
      fire: fire,
      charred: new Uint8Array(w * h),
      cisterns: cisterns,
      ashPiles: [],
      troughs: [],
      explored: explored,
      rooms: [],
      startPos: startPos,
      stairsPos: stairsPos,
      bossPos: null,
      items: items,
      monsters: monsters
    };
  }

  function generateSmithArena(rng, floor, options) {
    options = options || {};
    var c = cfg();
    var w = MapGen.MAP_WIDTH;
    var h = MapGen.MAP_HEIGHT;
    var FLOOR = MapGen.TILE.FLOOR;
    var TROUGH = MapGen.TILE.TROUGH;

    var tiles = new Uint8Array(w * h); // 0 = WALL (trees around the clearing)
    var grass = new Uint8Array(w * h);
    var fire = new Uint8Array(w * h);
    var explored = new Uint8Array(w * h);

    // Open forge clearing: 20x14 (x = 8..27, y = 4..17)
    var ax1 = 8;
    var ax2 = 27;
    var ay1 = 4;
    var ay2 = 17;
    for (var ay = ay1; ay <= ay2; ay++) {
      for (var ax = ax1; ax <= ax2; ax++) {
        tiles[idx(ax, ay, w)] = FLOOR;
      }
    }

    var startPos = { x: ax1 + 1, y: rng.int(ay1 + 5, ay1 + 8) };
    var bossX = ax2 - 3; // 24 (body 24..25, leaving 26..27 open behind him)
    var bossY = rng.int(ay1 + 5, ay1 + 7);
    var bossPos = { x: bossX, y: bossY };
    var smith = makeSmith('m_' + floor + '_1', bossX, bossY, floor);

    // Place 4 water troughs: single solid tiles, >= 5 apart, reachable from all 4 sides, never trapping 2x2 boss
    var troughCount = c.troughCount || 4;
    var minDist = c.troughMinDist || 5;
    var troughs = [];

    // 4 quadrant zones inside [ax1+2 .. ax2-2] x [ay1+2 .. ay2-2] = [10..25] x [6..15]
    var quadrants = [
      { x1: ax1 + 3, x2: ax1 + 7, y1: ay1 + 2, y2: ay1 + 4 }, // NW
      { x1: ax2 - 7, x2: ax2 - 3, y1: ay1 + 2, y2: ay1 + 4 }, // NE
      { x1: ax1 + 3, x2: ax1 + 7, y1: ay2 - 4, y2: ay2 - 2 }, // SW
      { x1: ax2 - 7, x2: ax2 - 3, y1: ay2 - 4, y2: ay2 - 2 }  // SE
    ];

    function isTroughCandidateValid(tx, ty) {
      if (tx < ax1 + 2 || tx > ax2 - 2 || ty < ay1 + 2 || ty > ay2 - 2) return false;
      if (tiles[idx(tx, ty, w)] !== FLOOR) return false;
      // Clear of start & 1-tile halo
      if (Math.abs(tx - startPos.x) <= 1 && Math.abs(ty - startPos.y) <= 1) return false;
      // Clear of boss 2x2 & 1-tile halo
      if (tx >= bossX - 1 && tx <= bossX + 2 && ty >= bossY - 1 && ty <= bossY + 2) return false;
      // All 8 neighbors must be FLOOR so trough is reachable from all sides
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (tiles[idx(tx + dx, ty + dy, w)] !== FLOOR) return false;
        }
      }
      // At least 5 apart (Chebyshev >= 5 ensures Manhattan >= 5 and Euclidean >= 5)
      for (var i = 0; i < troughs.length; i++) {
        var md = Math.abs(tx - troughs[i].x) + Math.abs(ty - troughs[i].y);
        var cd = Math.max(Math.abs(tx - troughs[i].x), Math.abs(ty - troughs[i].y));
        if (md < minDist || cd < minDist) return false;
      }
      return true;
    }

    for (var qi = 0; qi < quadrants.length && troughs.length < troughCount; qi++) {
      var q = quadrants[qi];
      var qCands = [];
      for (var qy = q.y1; qy <= q.y2; qy++) {
        for (var qx = q.x1; qx <= q.x2; qx++) {
          if (isTroughCandidateValid(qx, qy)) {
            qCands.push({ x: qx, y: qy });
          }
        }
      }
      qCands = rng.shuffle(qCands);
      for (var qc = 0; qc < qCands.length; qc++) {
        var pt = qCands[qc];
        var ti = idx(pt.x, pt.y, w);
        tiles[ti] = TROUGH;
        var okConn =
          isSingleOpenComponent(tiles, w, h) &&
          (!Ferryman || Ferryman.isArena2x2Connected(tiles, w, h, bossX, bossY, ax1, ay1, ax2, ay2));
        if (okConn) {
          troughs.push({ x: pt.x, y: pt.y, refillTurns: 0 });
          break;
        }
        tiles[ti] = FLOOR;
      }
    }

    // Deterministic fallback if any quadrant didn't place
    if (troughs.length < troughCount) {
      var fallbackCands = [];
      for (var fy = ay1 + 2; fy <= ay2 - 2; fy++) {
        for (var fx = ax1 + 2; fx <= ax2 - 2; fx++) {
          if (isTroughCandidateValid(fx, fy)) fallbackCands.push({ x: fx, y: fy });
        }
      }
      fallbackCands = rng.shuffle(fallbackCands);
      for (var fc = 0; fc < fallbackCands.length && troughs.length < troughCount; fc++) {
        var fpt = fallbackCands[fc];
        if (!isTroughCandidateValid(fpt.x, fpt.y)) continue;
        var fti = idx(fpt.x, fpt.y, w);
        tiles[fti] = TROUGH;
        var okFb =
          isSingleOpenComponent(tiles, w, h) &&
          (!Ferryman || Ferryman.isArena2x2Connected(tiles, w, h, bossX, bossY, ax1, ay1, ax2, ay2));
        if (okFb) {
          troughs.push({ x: fpt.x, y: fpt.y, refillTurns: 0 });
        } else {
          tiles[fti] = FLOOR;
        }
      }
    }

    // Place a few small grass patches near the edge of the clearing
    var edgeCands = [];
    for (var gy = ay1; gy <= ay2; gy++) {
      for (var gx = ax1; gx <= ax2; gx++) {
        var onEdge = gx <= ax1 + 1 || gx >= ax2 - 1 || gy <= ay1 + 1 || gy >= ay2 - 1;
        if (!onEdge) continue;
        if (tiles[idx(gx, gy, w)] !== FLOOR) continue;
        if (Math.max(Math.abs(gx - startPos.x), Math.abs(gy - startPos.y)) <= 2) continue;
        if (gx >= bossX && gx < bossX + 2 && gy >= bossY && gy < bossY + 2) continue;
        edgeCands.push({ x: gx, y: gy });
      }
    }
    edgeCands = rng.shuffle(edgeCands);
    var targetPatches = rng.int(3, 4);
    var patchesPlaced = 0;

    function touchesGrass(x, y) {
      if (grass[idx(x, y, w)] === 1) return true;
      for (var d = 0; d < 4; d++) {
        var nx = x + DIRS4[d][0];
        var ny = y + DIRS4[d][1];
        if (inBounds(nx, ny, w, h) && grass[idx(nx, ny, w)] === 1) return true;
      }
      return false;
    }

    for (var ec = 0; ec < edgeCands.length && patchesPlaced < targetPatches; ec++) {
      var eseed = edgeCands[ec];
      if (touchesGrass(eseed.x, eseed.y)) continue;
      var pSize = rng.int(4, 7);
      var patch = [eseed];
      var inP = {};
      inP[eseed.x + ',' + eseed.y] = true;
      var gGuard = 0;
      while (patch.length < pSize && gGuard < 60) {
        gGuard++;
        var anc = rng.pick(patch);
        var opts = [];
        for (var gd = 0; gd < 4; gd++) {
          var nx = anc.x + DIRS4[gd][0];
          var ny = anc.y + DIRS4[gd][1];
          if (nx < ax1 || nx > ax2 || ny < ay1 || ny > ay2) continue;
          if (!(nx <= ax1 + 2 || nx >= ax2 - 2 || ny <= ay1 + 2 || ny >= ay2 - 2)) continue;
          var key = nx + ',' + ny;
          if (inP[key]) continue;
          if (tiles[idx(nx, ny, w)] !== FLOOR) continue;
          if (Math.max(Math.abs(nx - startPos.x), Math.abs(ny - startPos.y)) <= 2) continue;
          if (nx >= bossX && nx < bossX + 2 && ny >= bossY && ny < bossY + 2) continue;
          if (touchesGrass(nx, ny)) continue;
          opts.push({ x: nx, y: ny });
        }
        if (opts.length === 0) continue;
        var nxt = rng.pick(opts);
        inP[nxt.x + ',' + nxt.y] = true;
        patch.push(nxt);
      }
      if (patch.length >= 4) {
        for (var pk = 0; pk < patch.length; pk++) {
          grass[idx(patch[pk].x, patch[pk].y, w)] = 1;
        }
        patchesPlaced++;
      }
    }

    // Items: 2 potions, 1 oil, 3 normal bolts on reachable floor tiles near west half of arena
    var itemSpots = [];
    for (var iy = ay1 + 1; iy <= ay2 - 1; iy++) {
      for (var ix = ax1; ix <= ax1 + 6; ix++) {
        if (ix === startPos.x && iy === startPos.y) continue;
        if (tiles[idx(ix, iy, w)] !== FLOOR) continue;
        if (grass[idx(ix, iy, w)] === 1) continue;
        if (ix >= bossX && ix < bossX + 2 && iy >= bossY && iy < bossY + 2) continue;
        itemSpots.push({ x: ix, y: iy });
      }
    }
    itemSpots = rng.shuffle(itemSpots);
    var itemSpecs = [
      { type: 'potion', name: 'Bitterroot Draught', glyph: '!' },
      { type: 'potion', name: 'Bitterroot Draught', glyph: '!' },
      { type: 'oil', name: 'Tallow Blade-Oil', glyph: '%' },
      { type: 'bolts', name: 'Crossbow Bolts', glyph: '/', count: 3 }
    ];
    var items = [];
    for (var ii = 0; ii < itemSpecs.length && ii < itemSpots.length; ii++) {
      var sp = itemSpecs[ii];
      var spot = itemSpots[ii];
      var entry = {
        id: 'item_' + floor + '_' + (ii + 1),
        type: sp.type,
        gearId: null,
        name: sp.name,
        glyph: sp.glyph,
        x: spot.x,
        y: spot.y
      };
      if (typeof sp.count === 'number') entry.count = sp.count;
      items.push(entry);
    }

    return {
      floor: floor,
      areaId: 'ash_forest',
      width: w,
      height: h,
      tiles: tiles,
      grass: grass,
      fire: fire,
      charred: new Uint8Array(w * h),
      cisterns: [],
      ashPiles: [],
      troughs: troughs,
      explored: explored,
      rooms: [],
      startPos: startPos,
      stairsPos: null,
      bossPos: bossPos,
      items: items,
      monsters: [smith]
    };
  }

  NS.Forest = {
    makeForestMonster: makeForestMonster,
    makeSmith: makeSmith,
    generateForestFloor: generateForestFloor,
    generateSmithArena: generateSmithArena
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Forest;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
