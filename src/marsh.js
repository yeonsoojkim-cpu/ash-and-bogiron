(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);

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

  function isWaterAdjacent(tiles, w, h, x, y) {
    var WATER = MapGen.TILE.WATER;
    if (tiles[idx(x, y, w)] === WATER) return true;
    for (var d = 0; d < 4; d++) {
      var nx = x + DIRS4[d][0];
      var ny = y + DIRS4[d][1];
      if (inBounds(nx, ny, w, h) && tiles[idx(nx, ny, w)] === WATER) {
        return true;
      }
    }
    return false;
  }

  function bfsGrid(tiles, w, h, startX, startY, allowTileFn) {
    var dist = new Int16Array(w * h);
    for (var i = 0; i < dist.length; i++) dist[i] = -1;
    if (!inBounds(startX, startY, w, h) || !allowTileFn(tiles[idx(startX, startY, w)])) {
      return dist;
    }
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;
    dist[idx(startX, startY, w)] = 0;
    qx[tail] = startX;
    qy[tail] = startY;
    tail++;

    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var cd = dist[idx(cx, cy, w)];
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS4[d][0];
        var ny = cy + DIRS4[d][1];
        if (!inBounds(nx, ny, w, h)) continue;
        var ni = idx(nx, ny, w);
        if (dist[ni] !== -1) continue;
        if (!allowTileFn(tiles[ni])) continue;
        dist[ni] = cd + 1;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }
    return dist;
  }

  function findComponents(tiles, w, h, matchFn) {
    var visited = new Uint8Array(w * h);
    var comps = [];
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);

    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var si = idx(x, y, w);
        if (visited[si] || !matchFn(tiles[si])) continue;
        var comp = [];
        var head = 0;
        var tail = 0;
        visited[si] = 1;
        qx[tail] = x;
        qy[tail] = y;
        tail++;
        while (head < tail) {
          var cx = qx[head];
          var cy = qy[head];
          head++;
          comp.push({ x: cx, y: cy });
          for (var d = 0; d < 4; d++) {
            var nx = cx + DIRS4[d][0];
            var ny = cy + DIRS4[d][1];
            if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
            var ni = idx(nx, ny, w);
            if (visited[ni] || !matchFn(tiles[ni])) continue;
            visited[ni] = 1;
            qx[tail] = nx;
            qy[tail] = ny;
            tail++;
          }
        }
        comps.push(comp);
      }
    }
    comps.sort(function (a, b) {
      return b.length - a.length;
    });
    return comps;
  }

  function isSingleComponent(tiles, w, h, matchFn) {
    var comps = findComponents(tiles, w, h, matchFn);
    return comps.length === 1;
  }

  // Eliminate 2x2 diagonal checkerboard pinches (W F / F W or F W / W F)
  function clearDiagonalPinches(tiles, w, h, rng) {
    var WALL = MapGen.TILE.WALL;
    var FLOOR = MapGen.TILE.FLOOR;
    for (var pass = 0; pass < 6; pass++) {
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

  function generateOpenCave(rng, w, h) {
    var WALL = MapGen.TILE.WALL;
    var FLOOR = MapGen.TILE.FLOOR;
    var tiles = new Uint8Array(w * h);

    for (var attempt = 0; attempt < 25; attempt++) {
      tiles.fill(WALL);
      // Seed interior with organic reed-thicket noise (~38% walls)
      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          // Slightly bias outer margin toward reeds for natural marsh banks
          var edgeBias = x <= 2 || x >= w - 3 || y <= 2 || y >= h - 3 ? 0.54 : 0.37;
          tiles[idx(x, y, w)] = rng.chance(edgeBias) ? WALL : FLOOR;
        }
      }

      // 4 cellular automata smoothing passes
      var next = new Uint8Array(w * h);
      for (var step = 0; step < 4; step++) {
        next.fill(WALL);
        for (var sy = 1; sy < h - 1; sy++) {
          for (var sx = 1; sx < w - 1; sx++) {
            var walls = 0;
            for (var dy = -1; dy <= 1; dy++) {
              for (var dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                if (tiles[idx(sx + dx, sy + dy, w)] === WALL) walls++;
              }
            }
            if (walls >= 5) {
              next[idx(sx, sy, w)] = WALL;
            } else if (walls <= 3) {
              next[idx(sx, sy, w)] = FLOOR;
            } else {
              next[idx(sx, sy, w)] = tiles[idx(sx, sy, w)];
            }
          }
        }
        var tmp = tiles;
        tiles = next;
        next = tmp;
      }

      // Keep only the single largest 4-connected open component
      var comps = findComponents(tiles, w, h, function (t) {
        return t === FLOOR;
      });
      if (comps.length === 0) continue;
      for (var ci = 1; ci < comps.length; ci++) {
        for (var k = 0; k < comps[ci].length; k++) {
          tiles[idx(comps[ci][k].x, comps[ci][k].y, w)] = WALL;
        }
      }

      clearDiagonalPinches(tiles, w, h, rng);

      // Re-verify single open component after clearing pinches
      var compsAfter = findComponents(tiles, w, h, function (t) {
        return t === FLOOR;
      });
      if (compsAfter.length > 1) {
        for (var ci2 = 1; ci2 < compsAfter.length; ci2++) {
          for (var k2 = 0; k2 < compsAfter[ci2].length; k2++) {
            tiles[idx(compsAfter[ci2][k2].x, compsAfter[ci2][k2].y, w)] = WALL;
          }
        }
      }

      var openCount = compsAfter.length > 0 ? compsAfter[0].length : 0;
      if (openCount >= 280 && openCount <= 520) {
        return { tiles: tiles, openCount: openCount };
      }
    }

    // Deterministic guaranteed fallback open marsh basin
    tiles.fill(WALL);
    var count = 0;
    for (var fy = 2; fy < h - 2; fy++) {
      for (var fx = 2; fx < w - 2; fx++) {
        tiles[idx(fx, fy, w)] = FLOOR;
        count++;
      }
    }
    return { tiles: tiles, openCount: count };
  }

  function carveDryBridge(tiles, w, h, fromComp, mainSet) {
    var FLOOR = MapGen.TILE.FLOOR;
    var WATER = MapGen.TILE.WATER;
    var visited = new Uint8Array(w * h);
    var parent = new Int32Array(w * h);
    for (var i = 0; i < parent.length; i++) parent[i] = -1;
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;

    for (var f = 0; f < fromComp.length; f++) {
      var fi = idx(fromComp[f].x, fromComp[f].y, w);
      visited[fi] = 1;
      qx[tail] = fromComp[f].x;
      qy[tail] = fromComp[f].y;
      tail++;
    }

    var foundIdx = -1;
    while (head < tail && foundIdx === -1) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var ci = idx(cx, cy, w);
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS4[d][0];
        var ny = cy + DIRS4[d][1];
        if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
        var ni = idx(nx, ny, w);
        if (visited[ni]) continue;
        var t = tiles[ni];
        if (t !== FLOOR && t !== WATER) continue;
        visited[ni] = 1;
        parent[ni] = ci;
        if (mainSet[ni]) {
          foundIdx = ni;
          break;
        }
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }

    if (foundIdx === -1) return 0;
    var converted = 0;
    var cur = parent[foundIdx];
    while (cur !== -1) {
      if (tiles[cur] === WATER) {
        tiles[cur] = FLOOR;
        converted++;
      }
      cur = parent[cur];
    }
    return converted;
  }

  function placeDeepWaterPools(tiles, w, h, openCount, rng) {
    var FLOOR = MapGen.TILE.FLOOR;
    var WATER = MapGen.TILE.WATER;
    var minWater = Math.ceil(openCount * 0.205);
    var maxWater = Math.floor(openCount * 0.295);
    var targetWater = Math.min(maxWater, Math.max(minWater, Math.round(openCount * (0.23 + rng.next() * 0.04))));

    var openTiles = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (tiles[idx(x, y, w)] === FLOOR) {
          openTiles.push({ x: x, y: y });
        }
      }
    }

    var poolCount = rng.int(4, 6);
    var poolSeeds = [];
    var shuffledOpen = rng.shuffle(openTiles);
    for (var i = 0; i < shuffledOpen.length && poolSeeds.length < poolCount; i++) {
      var cand = shuffledOpen[i];
      var farEnough = true;
      for (var ps = 0; ps < poolSeeds.length; ps++) {
        var d = Math.abs(cand.x - poolSeeds[ps].x) + Math.abs(cand.y - poolSeeds[ps].y);
        if (d < 6) {
          farEnough = false;
          break;
        }
      }
      if (farEnough) poolSeeds.push(cand);
    }

    var waterCount = 0;
    var frontiers = [];
    for (var s = 0; s < poolSeeds.length; s++) {
      var sp = poolSeeds[s];
      tiles[idx(sp.x, sp.y, w)] = WATER;
      waterCount++;
      frontiers.push([sp]);
    }

    // Grow organic water pools
    var growGuard = 0;
    while (waterCount < targetWater && growGuard < 4000) {
      growGuard++;
      var activePools = [];
      for (var p = 0; p < frontiers.length; p++) {
        if (frontiers[p].length > 0) activePools.push(p);
      }
      if (activePools.length === 0) break;
      var pIdx = rng.pick(activePools);
      var fList = frontiers[pIdx];
      var fPick = rng.int(0, fList.length - 1);
      var base = fList[fPick];

      var neighbors = [];
      for (var d = 0; d < 4; d++) {
        var nx = base.x + DIRS4[d][0];
        var ny = base.y + DIRS4[d][1];
        if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
        if (tiles[idx(nx, ny, w)] === FLOOR) {
          neighbors.push({ x: nx, y: ny });
        }
      }
      if (neighbors.length === 0) {
        fList.splice(fPick, 1);
        continue;
      }

      // Slightly prefer tiles with more adjacent water for cohesive pools
      var chosen = rng.pick(neighbors);
      for (var ni = 0; ni < neighbors.length; ni++) {
        var nb = neighbors[ni];
        var wAdj = 0;
        for (var dd = 0; dd < 4; dd++) {
          if (tiles[idx(nb.x + DIRS4[dd][0], nb.y + DIRS4[dd][1], w)] === WATER) wAdj++;
        }
        if (wAdj >= 2 && rng.chance(0.65)) {
          chosen = nb;
          break;
        }
      }

      tiles[idx(chosen.x, chosen.y, w)] = WATER;
      waterCount++;
      fList.push(chosen);
    }

    // Ensure dry land is ONE connected component
    var dryComps = findComponents(tiles, w, h, function (t) {
      return t === FLOOR;
    });
    if (dryComps.length > 1) {
      var mainSet = new Uint8Array(w * h);
      for (var m = 0; m < dryComps[0].length; m++) {
        mainSet[idx(dryComps[0][m].x, dryComps[0][m].y, w)] = 1;
      }
      for (var dc = 1; dc < dryComps.length; dc++) {
        var island = dryComps[dc];
        if (island.length <= 4 && waterCount + island.length <= maxWater) {
          for (var il = 0; il < island.length; il++) {
            tiles[idx(island[il].x, island[il].y, w)] = WATER;
            waterCount++;
          }
        } else {
          var carved = carveDryBridge(tiles, w, h, island, mainSet);
          waterCount -= carved;
          for (var il2 = 0; il2 < island.length; il2++) {
            mainSet[idx(island[il2].x, island[il2].y, w)] = 1;
          }
        }
      }
    }

    // Reconcile water count into strict [20%, 30%] of openCount without breaking dry connectivity
    var isFloorFn = function (t) {
      return t === FLOOR;
    };

    if (waterCount < minWater) {
      var expandCands = [];
      for (var ey = 1; ey < h - 1; ey++) {
        for (var ex = 1; ex < w - 1; ex++) {
          if (tiles[idx(ex, ey, w)] !== FLOOR) continue;
          if (isWaterAdjacent(tiles, w, h, ex, ey)) {
            expandCands.push({ x: ex, y: ey });
          }
        }
      }
      expandCands = rng.shuffle(expandCands);
      for (var ec = 0; ec < expandCands.length && waterCount < minWater; ec++) {
        var ep = expandCands[ec];
        var ei = idx(ep.x, ep.y, w);
        tiles[ei] = WATER;
        if (isSingleComponent(tiles, w, h, isFloorFn)) {
          waterCount++;
        } else {
          tiles[ei] = FLOOR;
        }
      }
      // Second sweep over any floor tile if still short
      if (waterCount < minWater) {
        var anyFloor = rng.shuffle(openTiles);
        for (var af = 0; af < anyFloor.length && waterCount < minWater; af++) {
          var ap = anyFloor[af];
          var ai = idx(ap.x, ap.y, w);
          if (tiles[ai] !== FLOOR) continue;
          tiles[ai] = WATER;
          if (isSingleComponent(tiles, w, h, isFloorFn)) {
            waterCount++;
          } else {
            tiles[ai] = FLOOR;
          }
        }
      }
    }

    if (waterCount > maxWater) {
      var shrinkCands = [];
      for (var ry = 1; ry < h - 1; ry++) {
        for (var rx = 1; rx < w - 1; rx++) {
          if (tiles[idx(rx, ry, w)] !== WATER) continue;
          for (var rd = 0; rd < 4; rd++) {
            if (tiles[idx(rx + DIRS4[rd][0], ry + DIRS4[rd][1], w)] === FLOOR) {
              shrinkCands.push({ x: rx, y: ry });
              break;
            }
          }
        }
      }
      shrinkCands = rng.shuffle(shrinkCands);
      for (var sc = 0; sc < shrinkCands.length && waterCount > maxWater; sc++) {
        tiles[idx(shrinkCands[sc].x, shrinkCands[sc].y, w)] = FLOOR;
        waterCount--;
      }
    }

    return waterCount;
  }

  function placeGasClouds(tiles, w, h, startPos, stairsPos, rng) {
    var WALL = MapGen.TILE.WALL;
    var STAIRS = MapGen.TILE.STAIRS;
    var gas = new Uint8Array(w * h);
    var targetClouds = rng.int(3, 5);

    function isSafeFromStart(x, y) {
      var dx = Math.abs(x - startPos.x);
      var dy = Math.abs(y - startPos.y);
      return dx + dy > 4 && Math.max(dx, dy) > 4;
    }

    function touchesExistingGas(x, y) {
      if (gas[idx(x, y, w)]) return true;
      for (var d = 0; d < 4; d++) {
        var nx = x + DIRS4[d][0];
        var ny = y + DIRS4[d][1];
        if (inBounds(nx, ny, w, h) && gas[idx(nx, ny, w)]) return true;
      }
      return false;
    }

    var candidates = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var t = tiles[idx(x, y, w)];
        if (t === WALL || t === STAIRS) continue;
        if (!isSafeFromStart(x, y)) continue;
        candidates.push({ x: x, y: y });
      }
    }

    var placedClouds = 0;
    var shuffled = rng.shuffle(candidates);
    var cursor = 0;

    for (var attempt = 0; attempt < shuffled.length && placedClouds < targetClouds; attempt++) {
      var seed = shuffled[cursor++];
      if (touchesExistingGas(seed.x, seed.y)) continue;

      var targetSize = rng.int(5, 9);
      var cloud = [seed];
      var inCloud = {};
      inCloud[seed.x + ',' + seed.y] = true;

      var guard = 0;
      while (cloud.length < targetSize && guard < 120) {
        guard++;
        var anchor = rng.pick(cloud);
        var opts = [];
        for (var d = 0; d < 4; d++) {
          var nx = anchor.x + DIRS4[d][0];
          var ny = anchor.y + DIRS4[d][1];
          if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
          var key = nx + ',' + ny;
          if (inCloud[key]) continue;
          var nt = tiles[idx(nx, ny, w)];
          if (nt === WALL || nt === STAIRS) continue;
          if (!isSafeFromStart(nx, ny)) continue;
          if (touchesExistingGas(nx, ny)) continue;
          opts.push({ x: nx, y: ny });
        }
        if (opts.length === 0) continue;
        var nextPt = rng.pick(opts);
        inCloud[nextPt.x + ',' + nextPt.y] = true;
        cloud.push(nextPt);
      }

      if (cloud.length >= 5) {
        for (var c = 0; c < cloud.length; c++) {
          gas[idx(cloud[c].x, cloud[c].y, w)] = 1;
        }
        placedClouds++;
      }
    }

    return gas;
  }

  function makeMarshMonster(kind, id, x, y, floor, isVeteran) {
    var base = Content.MONSTERS[kind];
    var vet = !!isVeteran && (kind === 'drowned' || kind === 'slinger' || kind === 'wolf');
    var hp = vet ? base.hp + 6 : base.hp;
    var atk = vet ? base.atk + 1 : base.atk;
    var xp = vet ? base.xp * 2 : base.xp;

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
    if (kind === 'slinger') {
      m.aim = null;
      m.aimCooldown = 0;
    } else if (kind === 'leech') {
      m.latched = false;
      m.latchCooldown = 0;
    } else if (kind === 'toad') {
      m.aim = null;
      m.tongueCooldown = 0;
      m.recovering = false;
    } else if (kind === 'wisp') {
      m.burstCooldown = 0;
    }
    return m;
  }

  function generateMarshFloor(rng, floor, options) {
    options = options || {};
    var w = MapGen.MAP_WIDTH;
    var h = MapGen.MAP_HEIGHT;
    var FLOOR = MapGen.TILE.FLOOR;
    var STAIRS = MapGen.TILE.STAIRS;
    var WATER = MapGen.TILE.WATER;

    var cave = generateOpenCave(rng, w, h);
    var tiles = cave.tiles;
    var openCount = cave.openCount;
    var explored = new Uint8Array(w * h);

    placeDeepWaterPools(tiles, w, h, openCount, rng);

    // Collect all dry tiles (guaranteed single connected component)
    var dryTiles = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (tiles[idx(x, y, w)] === FLOOR) {
          dryTiles.push({ x: x, y: y });
        }
      }
    }

    // Pick start position near one side of the marsh with >= 2 dry neighbors
    var startCandidates = [];
    for (var sc = 0; sc < dryTiles.length; sc++) {
      var st = dryTiles[sc];
      var dryAdj = 0;
      for (var sd = 0; sd < 4; sd++) {
        if (tiles[idx(st.x + DIRS4[sd][0], st.y + DIRS4[sd][1], w)] === FLOOR) dryAdj++;
      }
      if (dryAdj >= 2 && (st.x <= 10 || st.x >= w - 11)) {
        startCandidates.push(st);
      }
    }
    var startPos = startCandidates.length > 0 ? rng.pick(startCandidates) : rng.pick(dryTiles);
    startPos = { x: startPos.x, y: startPos.y };

    var landDist = bfsGrid(tiles, w, h, startPos.x, startPos.y, MapGen.isDryTile);
    var openDist = bfsGrid(tiles, w, h, startPos.x, startPos.y, MapGen.isWalkableTile);

    // Choose stairs at farthest reachable dry-land tile
    var maxLandDist = 0;
    for (var ld = 0; ld < dryTiles.length; ld++) {
      var dVal = landDist[idx(dryTiles[ld].x, dryTiles[ld].y, w)];
      if (dVal > maxLandDist) maxLandDist = dVal;
    }
    var farDry = [];
    var minStairsDist = Math.max(8, Math.floor(maxLandDist * 0.85));
    for (var fd = 0; fd < dryTiles.length; fd++) {
      var fpt = dryTiles[fd];
      var fdVal = landDist[idx(fpt.x, fpt.y, w)];
      if (fdVal >= minStairsDist) {
        farDry.push(fpt);
      }
    }
    var stairsPick = farDry.length > 0 ? rng.pick(farDry) : dryTiles[dryTiles.length - 1];
    var stairsPos = { x: stairsPick.x, y: stairsPick.y };
    tiles[idx(stairsPos.x, stairsPos.y, w)] = STAIRS;

    // Place 3-5 bog gas clouds of 5-9 connected tiles, none within 4 tiles of start
    var gas = placeGasClouds(tiles, w, h, startPos, stairsPos, rng);

    // Place items strictly on dry FLOOR tiles (never in water, never on start or stairs)
    var itemOccupied = {};
    itemOccupied[startPos.x + ',' + startPos.y] = true;
    itemOccupied[stairsPos.x + ',' + stairsPos.y] = true;

    var reachableDry = [];
    for (var rd = 0; rd < dryTiles.length; rd++) {
      var dp = dryTiles[rd];
      if (tiles[idx(dp.x, dp.y, w)] !== FLOOR) continue;
      if (landDist[idx(dp.x, dp.y, w)] > 0) {
        reachableDry.push(dp);
      }
    }

    var items = [];
    var nextItemId = 1;
    var ownedGear = options.ownedGear || {};
    var spawnedGearIds = options.spawnedGearIds || {};

    function placeItem(itemData) {
      var pool = rng.shuffle(reachableDry);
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

    // 2 potions on the first marsh floor, 1 on the later ones
    for (var pi = 0; pi < (floor <= 6 ? 2 : 1); pi++) {
      placeItem({ type: 'potion', name: 'Bitterroot Draught', glyph: '!' });
    }
    // 1 oil
    placeItem({ type: 'oil', name: 'Tallow Blade-Oil', glyph: '%' });
    // 1 bundle of 3 normal bolts
    placeItem({ type: 'bolts', name: 'Crossbow Bolts', glyph: '/', count: 3 });
    // Floor 7 also has 2 fire bolts
    if (floor === 7) {
      placeItem({ type: 'bolts', boltType: 'fire', name: 'Fire Bolts', glyph: '/', count: 2 });
    }
    // 1 marsh gear piece per floor (each once per run, seeded order)
    var availMarshGear = [];
    for (var g = 0; g < Content.GEAR.length; g++) {
      var gItem = Content.GEAR[g];
      if (gItem.marshOnly && !ownedGear[gItem.id] && !spawnedGearIds[gItem.id]) {
        availMarshGear.push(gItem);
      }
    }
    if (availMarshGear.length > 0) {
      var chosenGear = rng.pick(availMarshGear);
      if (
        placeItem({
          type: 'gear',
          gearId: chosenGear.id,
          name: chosenGear.name,
          glyph: chosenGear.glyph
        })
      ) {
        spawnedGearIds[chosenGear.id] = true;
      }
    }

    // Monster roster: F6=8, F7=9, F8=10; ~60% new kinds (all 3 guaranteed), rest veterans (drowned, slinger, few wolves)
    var totalMonsters = floor <= 6 ? 8 : floor === 7 ? 9 : 10;
    var newCount = floor <= 7 ? 5 : 6; // F6: 5/8 (62.5%), F7: 5/9 (55.6%), F8: 6/10 (60.0%)
    var vetCount = totalMonsters - newCount;

    var roster = [
      { kind: 'leech', veteran: false },
      { kind: 'toad', veteran: false },
      { kind: 'wisp', veteran: false }
    ];
    var newKinds = ['leech', 'toad', 'wisp'];
    for (var nExtra = 3; nExtra < newCount; nExtra++) {
      roster.push({ kind: rng.pick(newKinds), veteran: false });
    }
    var wolfCount = 0;
    for (var vIdx = 0; vIdx < vetCount; vIdx++) {
      var roll = rng.int(0, 99);
      var vKind;
      if (roll < 46) vKind = 'drowned';
      else if (roll < 82 || wolfCount >= 1) vKind = 'slinger';
      else {
        vKind = 'wolf';
        wolfCount++;
      }
      roster.push({ kind: vKind, veteran: true });
    }
    roster = rng.shuffle(roster);

    // Split roster into groups of 1-3 spread across the marsh (>= 7 steps from start)
    var groups = [];
    var rCursor = 0;
    while (rCursor < roster.length) {
      var left = roster.length - rCursor;
      var gSize = left <= 2 ? left : rng.int(1, Math.min(3, left));
      groups.push(roster.slice(rCursor, rCursor + gSize));
      rCursor += gSize;
    }

    var safeOpen = [];
    var safeDry = [];
    for (var my = 1; my < h - 1; my++) {
      for (var mx = 1; mx < w - 1; mx++) {
        var mi = idx(mx, my, w);
        var mt = tiles[mi];
        if (!MapGen.isWalkableTile(mt)) continue;
        if (openDist[mi] < 7) continue;
        if (mx === startPos.x && my === startPos.y) continue;
        safeOpen.push({ x: mx, y: my });
        if (mt === FLOOR || mt === STAIRS) {
          safeDry.push({ x: mx, y: my });
        }
      }
    }

    var monsterOccupied = {};
    monsterOccupied[startPos.x + ',' + startPos.y] = true;
    var monsters = [];
    var nextMonsterId = 1;
    var groupAnchors = [];

    function pickGroupAnchor() {
      var pool = rng.shuffle(safeDry.length > 0 ? safeDry : safeOpen);
      var best = null;
      var bestMinDist = -1;
      var sampleLimit = Math.min(pool.length, 40);
      for (var i = 0; i < sampleLimit; i++) {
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

    function pickTileForMonster(spec, anchor) {
      var landOnly = spec.kind === 'wolf' || spec.kind === 'slinger';
      var preferWater = spec.kind === 'leech';
      var near = [];
      var nearPreferred = [];

      if (anchor) {
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            var tx = anchor.x + dx;
            var ty = anchor.y + dy;
            if (tx <= 0 || ty <= 0 || tx >= w - 1 || ty >= h - 1) continue;
            var ti = idx(tx, ty, w);
            var tt = tiles[ti];
            if (landOnly ? !MapGen.isDryTile(tt) : !MapGen.isWalkableTile(tt)) continue;
            if (openDist[ti] < 7) continue;
            if (monsterOccupied[tx + ',' + ty]) continue;
            var cand = { x: tx, y: ty };
            near.push(cand);
            if (preferWater && isWaterAdjacent(tiles, w, h, tx, ty)) {
              nearPreferred.push(cand);
            }
          }
        }
      }

      if (nearPreferred.length > 0) return rng.pick(nearPreferred);
      if (near.length > 0) return rng.pick(near);

      var fallbackPool = rng.shuffle(landOnly ? safeDry : safeOpen);
      for (var f = 0; f < fallbackPool.length; f++) {
        var fp = fallbackPool[f];
        if (!monsterOccupied[fp.x + ',' + fp.y]) return fp;
      }
      return null;
    }

    for (var gi = 0; gi < groups.length; gi++) {
      var anchor = pickGroupAnchor();
      if (anchor) groupAnchors.push(anchor);
      var grp = groups[gi];
      for (var gm = 0; gm < grp.length; gm++) {
        var mSpec = grp[gm];
        var pos = pickTileForMonster(mSpec, anchor);
        if (!pos) continue;
        monsterOccupied[pos.x + ',' + pos.y] = true;
        var mon = makeMarshMonster(
          mSpec.kind,
          'm_' + floor + '_' + nextMonsterId++,
          pos.x,
          pos.y,
          floor,
          mSpec.veteran
        );
        if (mon.kind === 'leech') {
          mon.speed = isWaterAdjacent(tiles, w, h, mon.x, mon.y)
            ? Content.MONSTERS.leech.waterSpeed
            : Content.MONSTERS.leech.drySpeed;
        }
        monsters.push(mon);
      }
    }

    return {
      floor: floor,
      areaId: 'drowned_marsh',
      width: w,
      height: h,
      tiles: tiles,
      gas: gas,
      explored: explored,
      rooms: [],
      startPos: startPos,
      stairsPos: stairsPos,
      bossPos: null,
      items: items,
      monsters: monsters
    };
  }

  NS.Marsh = {
    isWaterAdjacent: isWaterAdjacent,
    bfsGrid: bfsGrid,
    findComponents: findComponents,
    makeMarshMonster: makeMarshMonster,
    generateMarshFloor: generateMarshFloor
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Marsh;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
