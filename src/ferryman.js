(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Curses = NS.Curses || (typeof require === 'function' ? require('./curses.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var MarshRules = NS.MarshRules || (typeof require === 'function' ? require('./marsh-rules.js') : null);

  var DIRS4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  var MIN_DRY_RATIO = 0.55;

  function idx(x, y, w) {
    return y * w + x;
  }

  function inBounds(x, y, w, h) {
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  function isSingleDryComponent(tiles, w, h) {
    var comps = Marsh.findComponents(tiles, w, h, MapGen.isDryTile);
    return comps.length === 1;
  }

  function can2x2Fit(tiles, w, h, x, y) {
    for (var dy = 0; dy < 2; dy++) {
      for (var dx = 0; dx < 2; dx++) {
        var tx = x + dx;
        var ty = y + dy;
        if (tx <= 0 || ty <= 0 || tx >= w - 1 || ty >= h - 1) return false;
        if (!MapGen.isWalkableTile(tiles[idx(tx, ty, w)])) return false;
      }
    }
    return true;
  }

  function compute2x2Reachable(tiles, w, h, startX, startY) {
    var reached = new Uint8Array(w * h);
    if (!can2x2Fit(tiles, w, h, startX, startY)) return reached;
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;
    reached[idx(startX, startY, w)] = 1;
    qx[tail] = startX;
    qy[tail] = startY;
    tail++;

    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS4[d][0];
        var ny = cy + DIRS4[d][1];
        if (!inBounds(nx, ny, w, h)) continue;
        var ni = idx(nx, ny, w);
        if (reached[ni]) continue;
        if (!can2x2Fit(tiles, w, h, nx, ny)) continue;
        reached[ni] = 1;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }
    return reached;
  }

  function isArena2x2Connected(tiles, w, h, startX, startY, ax1, ay1, ax2, ay2) {
    var reached = compute2x2Reachable(tiles, w, h, startX, startY);
    for (var y = ay1; y <= ay2 - 1; y++) {
      for (var x = ax1; x <= ax2 - 1; x++) {
        if (can2x2Fit(tiles, w, h, x, y) && !reached[idx(x, y, w)]) {
          return false;
        }
      }
    }
    return true;
  }

  function makeFerryman(id, x, y, floor) {
    var base = Content.MONSTERS.ferryman;
    return {
      id: id,
      kind: 'ferryman',
      name: base.name,
      bossIndex: null,
      category: base.category,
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
      hookCooldown: 0,
      bellCooldown: 0,
      floodCooldown: 0,
      shoveCooldown: 0,
      stuckTurns: 0,
      stuckPost: null,
      lastAction: null
    };
  }

  function generateFerrymanFloor(rng, floor, options) {
    options = options || {};
    var w = MapGen.MAP_WIDTH;
    var h = MapGen.MAP_HEIGHT;
    var WALL = MapGen.TILE.WALL;
    var FLOOR = MapGen.TILE.FLOOR;
    var WATER = MapGen.TILE.WATER;
    var POST = MapGen.TILE.POST;

    var tiles = new Uint8Array(w * h); // 0 = WALL
    var gas = new Uint8Array(w * h);
    var explored = new Uint8Array(w * h);
    var landingMask = new Uint8Array(w * h);
    var crossingMask = new Uint8Array(w * h);

    // 1. Small dry landing on the west side (5x6) + 3-wide causeway into the arena
    var landX1 = 3;
    var landX2 = 7;
    var landY1 = rng.int(8, 9);
    var landY2 = landY1 + 4;
    for (var ly = landY1; ly <= landY2; ly++) {
      for (var lx = landX1; lx <= landX2; lx++) {
        var li = idx(lx, ly, w);
        tiles[li] = FLOOR;
        landingMask[li] = 1;
      }
    }

    var startPos = { x: landX1 + 1, y: landY1 + 2 };

    // Entry causeway (x = 8..10, 3 tiles tall so 2x2 can also navigate cleanly)
    var neckY1 = landY1 + 1;
    var neckY2 = landY1 + 3;
    for (var ny = neckY1; ny <= neckY2; ny++) {
      for (var nx = landX2 + 1; nx <= 10; nx++) {
        var ni = idx(nx, ny, w);
        tiles[ni] = FLOOR;
        landingMask[ni] = 1;
      }
    }

    // 2. Large open arena about 20x13 (21x13 interior: x = 11..31, y = 4..16)
    var ax1 = 11;
    var ax2 = 31;
    var ay1 = 4;
    var ay2 = 16;
    for (var ay = ay1; ay <= ay2; ay++) {
      for (var ax = ax1; ax <= ax2; ax++) {
        tiles[idx(ax, ay, w)] = FLOOR;
      }
    }

    // 3. Split arena with 2 deep-water channels (each 2 wide) and >= 2 dry crossings (>= 2 wide each)
    var ch1X = rng.int(16, 17);
    var ch2X = rng.int(23, 24);
    var channels = [ch1X, ch2X];

    for (var ci = 0; ci < channels.length; ci++) {
      var cx = channels[ci];
      for (var wy = ay1; wy <= ay2; wy++) {
        tiles[idx(cx, wy, w)] = WATER;
        tiles[idx(cx + 1, wy, w)] = WATER;
      }

      // Carve 2 dry crossings per channel, each 2-3 tiles wide (4 crossings total)
      var topH = rng.int(2, 3);
      var botH = rng.int(2, 3);
      var topY = rng.int(ay1 + 1, ay1 + 2);
      var botY = rng.int(ay2 - botH - 1, ay2 - botH);
      // Ensure clear water gap between upper and lower crossings
      if (botY - (topY + topH) < 2) {
        botY = Math.min(ay2 - botH, topY + topH + 2);
      }

      var crossSpecs = [
        { y: topY, h: topH },
        { y: botY, h: botH }
      ];
      for (var cs = 0; cs < crossSpecs.length; cs++) {
        var cr = crossSpecs[cs];
        for (var ry = cr.y; ry < cr.y + cr.h; ry++) {
          tiles[idx(cx, ry, w)] = FLOOR;
          tiles[idx(cx + 1, ry, w)] = FLOOR;
          // Mark crossing tiles and 1-tile mouths so no post ever sits in or blocks a crossing
          for (var mx = cx - 1; mx <= cx + 2; mx++) {
            if (mx >= ax1 && mx <= ax2) {
              crossingMask[idx(mx, ry, w)] = 1;
            }
          }
        }
      }
    }

    // Small seeded water coves along north/south arena edges for organic marsh feel
    var coveCands = [];
    for (var cvx = ax1 + 1; cvx <= ax2 - 3; cvx++) {
      if (tiles[idx(cvx, ay1, w)] === FLOOR && !crossingMask[idx(cvx, ay1, w)]) {
        coveCands.push({ x: cvx, y: ay1 });
      }
      if (tiles[idx(cvx, ay2, w)] === FLOOR && !crossingMask[idx(cvx, ay2, w)]) {
        coveCands.push({ x: cvx, y: ay2 });
      }
    }
    var coveSeeds = rng.shuffle(coveCands);
    var covesPlaced = 0;
    for (var cvi = 0; cvi < coveSeeds.length && covesPlaced < 3; cvi++) {
      var cp = coveSeeds[cvi];
      var cLen = rng.int(2, 3);
      var changed = [];
      for (var cl = 0; cl < cLen; cl++) {
        var tx = cp.x + cl;
        if (tx > ax2 - 3) break;
        var ti = idx(tx, cp.y, w);
        if (tiles[ti] !== FLOOR || crossingMask[ti] || landingMask[ti]) break;
        tiles[ti] = WATER;
        changed.push(ti);
      }
      if (changed.length > 0 && !isSingleDryComponent(tiles, w, h)) {
        for (var rv = 0; rv < changed.length; rv++) tiles[changed[rv]] = FLOOR;
      } else if (changed.length > 0) {
        covesPlaced++;
      }
    }

    // 4. Ferryman asleep at the far east side of the arena
    var bossX = ax2 - 2; // 29 (body occupies 29..30, leaving column 31 open behind him too)
    var bossY = rng.int(8, 10);
    if (!can2x2Fit(tiles, w, h, bossX, bossY)) {
      bossX = ax2 - 2;
      bossY = 9;
      for (var bdy = 0; bdy < 2; bdy++) {
        for (var bdx = 0; bdx < 2; bdx++) {
          tiles[idx(bossX + bdx, bossY + bdy, w)] = FLOOR;
        }
      }
    }
    var bossPos = { x: bossX, y: bossY };
    var ferryman = makeFerryman('m_' + floor + '_1', bossX, bossY, floor);

    // 5. Place 6 to 8 mooring posts (single-tile TILE.POST, >= 3 apart, none in a crossing,
    //    never blocking 2x2 reachability or dry land connectivity)
    var targetPosts = rng.int(6, 8);
    var posts = [];

    function isPostValidCandidate(px, py, wallMargin) {
      if (px < ax1 + wallMargin || px > ax2 - wallMargin) return false;
      if (py < ay1 + wallMargin || py > ay2 - wallMargin) return false;
      var pi = idx(px, py, w);
      if (tiles[pi] !== FLOOR) return false;
      if (landingMask[pi] || crossingMask[pi]) return false;
      // Keep a 1-tile halo around the Ferryman's spawn clear
      if (px >= bossX - 1 && px <= bossX + 2 && py >= bossY - 1 && py <= bossY + 2) return false;
      // Never place inside any 1-tile dry neck between water on opposite sides
      var wL = tiles[idx(px - 1, py, w)] === WATER || tiles[idx(px - 1, py, w)] === WALL;
      var wR = tiles[idx(px + 1, py, w)] === WATER || tiles[idx(px + 1, py, w)] === WALL;
      var wU = tiles[idx(px, py - 1, w)] === WATER || tiles[idx(px, py - 1, w)] === WALL;
      var wD = tiles[idx(px, py + 1, w)] === WATER || tiles[idx(px, py + 1, w)] === WALL;
      if ((wL && wR) || (wU && wD)) return false;
      // At least 3 tiles apart (Chebyshev >= 3 guarantees Manhattan >= 3 & Euclidean >= 3 & 2x2 passage between posts)
      for (var i = 0; i < posts.length; i++) {
        var dx = Math.abs(px - posts[i].x);
        var dy = Math.abs(py - posts[i].y);
        if (Math.max(dx, dy) < 3) return false;
      }
      return true;
    }

    function tryPlacePosts(wallMargin) {
      var cands = [];
      for (var py = ay1 + wallMargin; py <= ay2 - wallMargin; py++) {
        for (var px = ax1 + wallMargin; px <= ax2 - wallMargin; px++) {
          if (isPostValidCandidate(px, py, wallMargin)) {
            cands.push({ x: px, y: py });
          }
        }
      }
      cands = rng.shuffle(cands);
      for (var c = 0; c < cands.length && posts.length < targetPosts; c++) {
        var pt = cands[c];
        if (!isPostValidCandidate(pt.x, pt.y, wallMargin)) continue;
        var pi = idx(pt.x, pt.y, w);
        tiles[pi] = POST;
        if (
          isSingleDryComponent(tiles, w, h) &&
          isArena2x2Connected(tiles, w, h, bossX, bossY, ax1, ay1, ax2, ay2)
        ) {
          posts.push(pt);
        } else {
          tiles[pi] = FLOOR;
        }
      }
    }

    tryPlacePosts(2);
    if (posts.length < 6) {
      tryPlacePosts(1);
    }

    // 6. Place landing items: 3 potions, 1 oil, 3 normal bolts, 2 barbed bolts
    var landingSpots = [];
    for (var iy = landY1; iy <= landY2; iy++) {
      for (var ix = landX1; ix <= landX2; ix++) {
        if (ix === startPos.x && iy === startPos.y) continue;
        if (tiles[idx(ix, iy, w)] === FLOOR) {
          landingSpots.push({ x: ix, y: iy });
        }
      }
    }
    landingSpots = rng.shuffle(landingSpots);
    var itemSpecs = [
      { type: 'potion', name: 'Bitterroot Draught', glyph: '!' },
      { type: 'potion', name: 'Bitterroot Draught', glyph: '!' },
      { type: 'oil', name: 'Tallow Blade-Oil', glyph: '%' },
      { type: 'bolts', name: 'Crossbow Bolts', glyph: '/', count: 3 },
      { type: 'bolts', boltType: 'barbed', name: 'Barbed Bolts', glyph: '/', count: 2 },
      { type: 'potion', name: 'Bitterroot Draught', glyph: '!' }
    ];
    var items = [];
    for (var ii = 0; ii < itemSpecs.length && ii < landingSpots.length; ii++) {
      var sp = itemSpecs[ii];
      var spot = landingSpots[ii];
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
      if (sp.boltType) entry.boltType = sp.boltType;
      items.push(entry);
    }

    // Record initial dry arena count (excluding landing & causeway)
    var initialDryArenaCount = 0;
    for (var di = 0; di < tiles.length; di++) {
      if (tiles[di] === FLOOR && !landingMask[di]) {
        initialDryArenaCount++;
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
      stairsPos: null,
      bossPos: bossPos,
      items: items,
      monsters: [ferryman],
      ferrymanMeta: {
        initialDryArenaCount: initialDryArenaCount,
        landingMask: landingMask,
        corpseTiles: []
      }
    };
  }

  // --- Ferryman combat & hazard rules ---

  function ensureFerrymanMeta(map) {
    if (!map) return null;
    if (!map.ferrymanMeta) {
      var w = map.width;
      var h = map.height;
      var landingMask = new Uint8Array(w * h);
      if (map.startPos && inBounds(map.startPos.x, map.startPos.y, w, h)) {
        landingMask[idx(map.startPos.x, map.startPos.y, w)] = 1;
      }
      var dryCount = 0;
      for (var i = 0; i < map.tiles.length; i++) {
        if (map.tiles[i] === MapGen.TILE.FLOOR && !landingMask[i]) {
          dryCount++;
        }
      }
      map.ferrymanMeta = {
        initialDryArenaCount: dryCount,
        landingMask: landingMask,
        corpseTiles: []
      };
    }
    if (!Array.isArray(map.ferrymanMeta.corpseTiles)) {
      map.ferrymanMeta.corpseTiles = [];
    }
    return map.ferrymanMeta;
  }

  function isFerrymanStuck(monster) {
    return !!(monster && monster.kind === 'ferryman' && (monster.stuckTurns || 0) > 0);
  }

  function applyStuckBonus(damage, monster) {
    if (!isFerrymanStuck(monster)) return damage;
    return Math.round(damage * 1.5);
  }

  function recordCorpseTile(state, x, y) {
    if (!state || !state.map || !state.map.ferrymanMeta) return;
    var meta = state.map.ferrymanMeta;
    if (!Array.isArray(meta.corpseTiles)) meta.corpseTiles = [];
    for (var i = 0; i < meta.corpseTiles.length; i++) {
      if (meta.corpseTiles[i].x === x && meta.corpseTiles[i].y === y) return;
    }
    meta.corpseTiles.push({ x: x, y: y });
  }

  function isTilePendingFlood(state, x, y) {
    if (!state || !state.pendingFloods || state.pendingFloods.length === 0) return false;
    for (var i = 0; i < state.pendingFloods.length; i++) {
      var fl = state.pendingFloods[i];
      var patches = fl.patches || [];
      for (var p = 0; p < patches.length; p++) {
        var patch = patches[p];
        for (var t = 0; t < patch.length; t++) {
          if (patch[t].x === x && patch[t].y === y) return true;
        }
      }
    }
    return false;
  }

  function getPlayerFloodWarnTurns(state) {
    if (!state || !state.player || !state.pendingFloods || state.pendingFloods.length === 0) {
      return 0;
    }
    var px = state.player.x;
    var py = state.player.y;
    var minTurns = 0;
    for (var i = 0; i < state.pendingFloods.length; i++) {
      var fl = state.pendingFloods[i];
      var patches = fl.patches || [];
      for (var p = 0; p < patches.length; p++) {
        var patch = patches[p];
        for (var t = 0; t < patch.length; t++) {
          if (patch[t].x === px && patch[t].y === py) {
            if (minTurns === 0 || fl.turnsRemaining < minTurns) {
              minTurns = fl.turnsRemaining;
            }
          }
        }
      }
    }
    return minTurns;
  }

  function clearFerrymanEffectsOnDeath(state) {
    if (!state) return;
    state.pendingRoots = [];
    state.pendingAims = [];
    state.pendingBursts = [];
    state.pendingFloods = [];
    state.pendingBells = [];
    if (state.player) {
      state.player.rootedTurns = 0;
    }
    if (state.map) {
      if (state.map.gas) {
        state.map.gas.fill(0);
      }
      if (Array.isArray(state.map.monsters)) {
        for (var i = 0; i < state.map.monsters.length; i++) {
          state.map.monsters[i].aim = null;
        }
      }
    }
  }

  function hasLivingFerryman(state) {
    if (!state || !state.map || !Array.isArray(state.map.monsters)) return false;
    for (var i = 0; i < state.map.monsters.length; i++) {
      var m = state.map.monsters[i];
      if (m.kind === 'ferryman' && m.hp > 0) return true;
    }
    return false;
  }

  function countSummonedDrowned(state) {
    if (!state || !state.map || !Array.isArray(state.map.monsters)) return 0;
    var count = 0;
    for (var i = 0; i < state.map.monsters.length; i++) {
      var m = state.map.monsters[i];
      if (m.hp > 0 && m.kind === 'drowned' && m.summoned) count++;
    }
    return count;
  }

  // Only WALL stops hook aiming (POST does NOT prevent aiming!)
  function traceHookLineTiles(map, startX, startY, dx, dy, maxRange) {
    var out = [];
    var WALL = MapGen.TILE.WALL;
    for (var s = 1; s <= maxRange; s++) {
      var tx = startX + dx * s;
      var ty = startY + dy * s;
      if (!inBounds(tx, ty, map.width, map.height)) break;
      if (map.tiles[idx(tx, ty, map.width)] === WALL) break;
      out.push({ x: tx, y: ty });
    }
    return out;
  }

  function findHookAlignment(map, boss, playerX, playerY) {
    var spec = Content.MONSTERS.ferryman;
    var sz = MapGen.getMonsterSize(boss);
    var WALL = MapGen.TILE.WALL;
    var candidates = [];

    // Horizontal alignment from any body row
    if (playerY >= boss.y && playerY < boss.y + sz) {
      if (playerX >= boss.x + sz) {
        candidates.push({
          fromX: boss.x + sz - 1,
          fromY: playerY,
          dx: 1,
          dy: 0,
          dist: playerX - (boss.x + sz - 1)
        });
      } else if (playerX < boss.x) {
        candidates.push({
          fromX: boss.x,
          fromY: playerY,
          dx: -1,
          dy: 0,
          dist: boss.x - playerX
        });
      }
    }

    // Vertical alignment from any body column
    if (playerX >= boss.x && playerX < boss.x + sz) {
      if (playerY >= boss.y + sz) {
        candidates.push({
          fromX: playerX,
          fromY: boss.y + sz - 1,
          dx: 0,
          dy: 1,
          dist: playerY - (boss.y + sz - 1)
        });
      } else if (playerY < boss.y) {
        candidates.push({
          fromX: playerX,
          fromY: boss.y,
          dx: 0,
          dy: -1,
          dist: boss.y - playerY
        });
      }
    }

    for (var c = 0; c < candidates.length; c++) {
      var cand = candidates[c];
      if (cand.dist < spec.hookMinRange || cand.dist > spec.hookMaxRange) continue;
      var wallBlocked = false;
      for (var s = 1; s < cand.dist; s++) {
        var tx = cand.fromX + cand.dx * s;
        var ty = cand.fromY + cand.dy * s;
        if (!inBounds(tx, ty, map.width, map.height) || map.tiles[idx(tx, ty, map.width)] === WALL) {
          wallBlocked = true;
          break;
        }
      }
      if (!wallBlocked) {
        cand.tiles = traceHookLineTiles(
          map,
          cand.fromX,
          cand.fromY,
          cand.dx,
          cand.dy,
          spec.hookMaxRange
        );
        return cand;
      }
    }
    return null;
  }

  function fireFerrymanHook(state, boss, aim, events, hooks) {
    var map = state.map;
    var player = state.player;
    var spec = Content.MONSTERS.ferryman;
    var WALL = MapGen.TILE.WALL;
    var POST = MapGen.TILE.POST;
    var tiles = aim.tiles || [];
    var flightTiles = [];
    var hitType = null; // 'post' | 'player' | 'monster'
    var hitMonster = null;
    var hitIndex = -1;
    var postTile = null;

    hooks.pushEvent(events, 'monster_attack', {
      monsterId: boss.id,
      kind: boss.kind,
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss),
      targetX: tiles.length > 0 ? tiles[tiles.length - 1].x : aim.fromX + aim.dx,
      targetY: tiles.length > 0 ? tiles[tiles.length - 1].y : aim.fromY + aim.dy,
      dx: aim.dx,
      dy: aim.dy
    });

    for (var i = 0; i < tiles.length; i++) {
      var tx = tiles[i].x;
      var ty = tiles[i].y;
      if (!inBounds(tx, ty, map.width, map.height)) break;
      var tile = map.tiles[idx(tx, ty, map.width)];
      if (tile === WALL) break;

      flightTiles.push({ x: tx, y: ty });

      if (tile === POST) {
        hitType = 'post';
        postTile = { x: tx, y: ty };
        hitIndex = i;
        break;
      }

      if (player.x === tx && player.y === ty) {
        hitType = 'player';
        hitIndex = i;
        break;
      }

      var occ = hooks.monsterAt(state, tx, ty);
      if (occ && occ.id !== boss.id) {
        if (occ.intangibleTurns > 0) continue;
        hitType = 'monster';
        hitMonster = occ;
        hitIndex = i;
        break;
      }
    }

    var endPt =
      flightTiles.length > 0
        ? flightTiles[flightTiles.length - 1]
        : { x: aim.fromX, y: aim.fromY };
    hooks.pushEvent(events, 'projectile', {
      projKind: 'hook',
      monsterId: boss.id,
      fromX: aim.fromX,
      fromY: aim.fromY,
      toX: endPt.x,
      toY: endPt.y,
      dx: aim.dx,
      dy: aim.dy,
      tiles: flightTiles,
      hit: !!hitType,
      hitPost: hitType === 'post'
    });

    if (hitType === 'post' && postTile) {
      boss.stuckTurns = spec.stuckTurns;
      boss.stuckPost = {
        x: postTile.x,
        y: postTile.y,
        fromX: aim.fromX,
        fromY: aim.fromY
      };
      hooks.addLog(state, 'log.ferryman_hook_post', hooks.monsterParams(boss), 'good');
      hooks.pushEvent(events, 'float_text', {
        x: boss.x,
        y: boss.y,
        size: MapGen.getMonsterSize(boss),
        textKey: 'canvas.stuck',
        tone: 'good'
      });
      return;
    }

    if (hitType === 'player') {
      var oldPx = player.x;
      var oldPy = player.y;
      var destX = oldPx;
      var destY = oldPy;
      for (var pk = 0; pk < hitIndex; pk++) {
        var cand = flightTiles[pk];
        if (!MapGen.isWalkableTile(map.tiles[idx(cand.x, cand.y, map.width)])) continue;
        if (hooks.monsterAt(state, cand.x, cand.y)) continue;
        destX = cand.x;
        destY = cand.y;
        break;
      }
      if (destX !== oldPx || destY !== oldPy) {
        player.x = destX;
        player.y = destY;
        if (MarshRules) MarshRules.clearNonAdjacentLatches(state);
        hooks.pushEvent(events, 'entity_slide', {
          entity: 'player',
          fromX: oldPx,
          fromY: oldPy,
          toX: destX,
          toY: destY
        });
      }
      var deathParams = hooks.monsterParams(boss);
      deathParams.floor = state.floor;
      var pDmg = hooks.damagePlayer(
        state,
        spec.hookDamage,
        { key: 'death.ferryman_hook', params: deathParams },
        events,
        {
          kind: 'ranged',
          attackerId: boss.id,
          fromX: aim.fromX,
          fromY: aim.fromY
        }
      );
      var logP = hooks.monsterParams(boss);
      logP.amount = pDmg;
      hooks.addLog(state, 'log.ferryman_hook_player', logP, 'danger');
      return;
    }

    if (hitType === 'monster' && hitMonster) {
      var oldMx = hitMonster.x;
      var oldMy = hitMonster.y;
      var mDestX = oldMx;
      var mDestY = oldMy;
      for (var mk = 0; mk < hitIndex; mk++) {
        var mCand = flightTiles[mk];
        if (hooks.canMonsterEnter(state, hitMonster, mCand.x, mCand.y, false)) {
          mDestX = mCand.x;
          mDestY = mCand.y;
          break;
        }
      }
      if (mDestX !== oldMx || mDestY !== oldMy) {
        hitMonster.x = mDestX;
        hitMonster.y = mDestY;
        if (hitMonster.kind === 'leech' && MarshRules) {
          MarshRules.getEffectiveMonsterSpeed(state, hitMonster);
          MarshRules.clearNonAdjacentLatches(state);
        }
        hooks.pushEvent(events, 'entity_slide', {
          entity: 'monster',
          monsterId: hitMonster.id,
          fromX: oldMx,
          fromY: oldMy,
          toX: mDestX,
          toY: mDestY
        });
      }

      var mDmg = spec.hookDamage;
      hitMonster.hp = Math.max(0, hitMonster.hp - mDmg);
      hitMonster.awake = true;
      var logM = hooks.monsterParams(boss);
      logM.targetKind = hitMonster.kind;
      logM.targetBossIndex = hitMonster.bossIndex;
      logM.targetFallback = hitMonster.name;
      logM.amount = mDmg;
      hooks.addLog(state, 'log.ferryman_hook_monster', logM, 'combat');
      hooks.pushEvent(events, 'monster_hit', {
        monsterId: hitMonster.id,
        kind: hitMonster.kind,
        x: hitMonster.x,
        y: hitMonster.y,
        size: MapGen.getMonsterSize(hitMonster),
        amount: mDmg,
        effective: true,
        ranged: true,
        fromX: aim.fromX,
        fromY: aim.fromY
      });

      if (hitMonster.hp <= 0) {
        hooks.handleMonsterDeath(state, hitMonster, events, {
          grantXp: false,
          countKill: false,
          fromX: aim.fromX,
          fromY: aim.fromY
        });
      } else {
        hooks.onMonsterDamagedNonFatal(state, hitMonster, events, { source: 'ferry_hook' });
        if (MarshRules) {
          MarshRules.checkBurningMonsterInGas(state, hitMonster, events, hooks, false);
        }
      }
      return;
    }

    hooks.addLog(state, 'log.ferryman_hook_miss', hooks.monsterParams(boss), 'info');
  }

  function tryRingBell(state, boss, events, hooks) {
    var spec = Content.MONSTERS.ferryman;
    if ((boss.bellCooldown || 0) > 0) return false;
    var pendingCount = state.pendingBells ? state.pendingBells.length : 0;
    if (pendingCount > 0) return false;
    var aliveSummons = countSummonedDrowned(state);
    if (aliveSummons >= spec.maxSummons) return false;

    var want = boss.phase === 2 ? spec.maxSummons - aliveSummons : 1;
    var map = state.map;
    var player = state.player;
    var WATER = MapGen.TILE.WATER;
    var candidates = [];

    for (var y = 1; y < map.height - 1; y++) {
      for (var x = 1; x < map.width - 1; x++) {
        if (map.tiles[idx(x, y, map.width)] !== WATER) continue;
        var dist = Math.abs(x - player.x) + Math.abs(y - player.y);
        if (dist < 3 || dist > 7) continue;
        if (x === player.x && y === player.y) continue;
        if (hooks.monsterAt(state, x, y)) continue;
        candidates.push({ x: x, y: y });
      }
    }

    if (candidates.length === 0) return false;
    var picked = state.rng.shuffle(candidates).slice(0, Math.min(want, candidates.length));
    if (!state.pendingBells) state.pendingBells = [];
    for (var i = 0; i < picked.length; i++) {
      state.pendingBells.push({
        x: picked[i].x,
        y: picked[i].y,
        turnsRemaining: 1
      });
    }

    boss.bellCooldown = spec.bellCooldown;
    hooks.addLog(
      state,
      picked.length > 1 ? 'log.ferryman_bell_two' : 'log.ferryman_bell',
      hooks.monsterParams(boss),
      'warn'
    );
    hooks.pushEvent(events, 'bell_ring', {
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss),
      tiles: picked
    });
    return true;
  }

  function resolvePendingBells(state, events, hooks) {
    if (!state.pendingBells || state.pendingBells.length === 0) return;
    var spec = Content.MONSTERS.ferryman;
    var map = state.map;
    var player = state.player;
    var WATER = MapGen.TILE.WATER;
    var remaining = [];

    for (var i = 0; i < state.pendingBells.length; i++) {
      var b = state.pendingBells[i];
      b.turnsRemaining -= 1;
      if (b.turnsRemaining > 0) {
        remaining.push(b);
        continue;
      }
      if (!hasLivingFerryman(state)) continue;
      if (countSummonedDrowned(state) >= spec.maxSummons) continue;

      var sx = b.x;
      var sy = b.y;
      var canSpawnHere =
        inBounds(sx, sy, map.width, map.height) &&
        MapGen.isWalkableTile(map.tiles[idx(sx, sy, map.width)]) &&
        !(sx === player.x && sy === player.y) &&
        !hooks.monsterAt(state, sx, sy);

      if (!canSpawnHere) {
        var foundAlt = null;
        for (var d = 0; d < 4; d++) {
          var nx = sx + DIRS4[d][0];
          var ny = sy + DIRS4[d][1];
          if (!inBounds(nx, ny, map.width, map.height)) continue;
          if (map.tiles[idx(nx, ny, map.width)] !== WATER) continue;
          if (nx === player.x && ny === player.y) continue;
          if (hooks.monsterAt(state, nx, ny)) continue;
          foundAlt = { x: nx, y: ny };
          break;
        }
        if (!foundAlt) continue;
        sx = foundAlt.x;
        sy = foundAlt.y;
      }

      var drowned = Marsh.makeMarshMonster(
        'drowned',
        'm_bell_' + state.turns + '_' + map.monsters.length,
        sx,
        sy,
        state.floor,
        true
      );
      drowned.awake = true;
      drowned.xp = 0;
      drowned.summoned = true;
      drowned.noCoin = true;
      map.monsters.push(drowned);

      hooks.addLog(state, 'log.ferryman_drowned_rise', {}, 'warn');
      hooks.pushEvent(events, 'summon', { x: sx, y: sy, kind: 'drowned', fromWater: true });
    }

    state.pendingBells = remaining;
  }

  function buildProtectedFloodSet(state, map) {
    var meta = ensureFerrymanMeta(map);
    var w = map.width;
    var protectedSet = {};
    if (meta && meta.landingMask) {
      for (var i = 0; i < meta.landingMask.length; i++) {
        if (meta.landingMask[i]) {
          protectedSet[(i % w) + ',' + Math.floor(i / w)] = true;
        }
      }
    }
    if (meta && Array.isArray(meta.corpseTiles)) {
      for (var c = 0; c < meta.corpseTiles.length; c++) {
        protectedSet[meta.corpseTiles[c].x + ',' + meta.corpseTiles[c].y] = true;
      }
    }
    if (Array.isArray(map.items)) {
      for (var it = 0; it < map.items.length; it++) {
        protectedSet[map.items[it].x + ',' + map.items[it].y] = true;
      }
    }
    if (state && Array.isArray(state.pendingFloods)) {
      for (var f = 0; f < state.pendingFloods.length; f++) {
        var patches = state.pendingFloods[f].patches || [];
        for (var p = 0; p < patches.length; p++) {
          for (var t = 0; t < patches[p].length; t++) {
            protectedSet[patches[p][t].x + ',' + patches[p][t].y] = true;
          }
        }
      }
    }
    return protectedSet;
  }

  function countCurrentDryArena(map) {
    var meta = ensureFerrymanMeta(map);
    var landingMask = meta ? meta.landingMask : null;
    var FLOOR = MapGen.TILE.FLOOR;
    var count = 0;
    for (var i = 0; i < map.tiles.length; i++) {
      if (map.tiles[i] === FLOOR && (!landingMask || !landingMask[i])) {
        count++;
      }
    }
    return count;
  }

  function tryMarkFlood(state, boss, events, hooks) {
    var spec = Content.MONSTERS.ferryman;
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var FLOOR = MapGen.TILE.FLOOR;
    var WATER = MapGen.TILE.WATER;

    var meta = ensureFerrymanMeta(map);
    var minDry = Math.ceil(meta.initialDryArenaCount * MIN_DRY_RATIO);
    var curDry = countCurrentDryArena(map);
    var budget = curDry - minDry;
    if (budget < 5) return false;

    var protectedSet = buildProtectedFloodSet(state, map);
    var simTiles = new Uint8Array(map.tiles);
    var blockedForNextPatch = {};
    var patches = [];

    function growOnePatch(maxBudget) {
      if (maxBudget < 5) return null;
      var targetSize = state.rng.int(5, Math.min(8, maxBudget));
      var waterAdj = [];
      var otherDry = [];

      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          if (simTiles[idx(x, y, w)] !== FLOOR) continue;
          var key = x + ',' + y;
          if (protectedSet[key] || blockedForNextPatch[key]) continue;
          if (Marsh.isWaterAdjacent(simTiles, w, h, x, y)) {
            waterAdj.push({ x: x, y: y });
          } else {
            otherDry.push({ x: x, y: y });
          }
        }
      }

      var seeds = state.rng.shuffle(waterAdj).concat(state.rng.shuffle(otherDry));
      var maxSeedTries = Math.min(seeds.length, 32);

      for (var s = 0; s < maxSeedTries; s++) {
        var seed = seeds[s];
        var si = idx(seed.x, seed.y, w);
        simTiles[si] = WATER;
        if (!isSingleDryComponent(simTiles, w, h)) {
          simTiles[si] = FLOOR;
          continue;
        }

        var patch = [seed];
        var inPatch = {};
        inPatch[seed.x + ',' + seed.y] = true;

        var stalled = false;
        while (patch.length < targetSize && !stalled) {
          var frontier = [];
          var seenF = {};
          for (var pi = 0; pi < patch.length; pi++) {
            var base = patch[pi];
            for (var d = 0; d < 4; d++) {
              var nx = base.x + DIRS4[d][0];
              var ny = base.y + DIRS4[d][1];
              if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
              var nKey = nx + ',' + ny;
              if (inPatch[nKey] || seenF[nKey]) continue;
              if (protectedSet[nKey] || blockedForNextPatch[nKey]) continue;
              if (simTiles[idx(nx, ny, w)] !== FLOOR) continue;
              seenF[nKey] = true;
              frontier.push({ x: nx, y: ny });
            }
          }
          if (frontier.length === 0) break;

          frontier = state.rng.shuffle(frontier);
          var added = false;
          for (var fi = 0; fi < frontier.length; fi++) {
            var cand = frontier[fi];
            var ci = idx(cand.x, cand.y, w);
            simTiles[ci] = WATER;
            if (isSingleDryComponent(simTiles, w, h)) {
              patch.push(cand);
              inPatch[cand.x + ',' + cand.y] = true;
              added = true;
              break;
            }
            simTiles[ci] = FLOOR;
          }
          if (!added) stalled = true;
        }

        if (patch.length >= 5) {
          return patch;
        }

        // Revert failed partial patch
        for (var rv = 0; rv < patch.length; rv++) {
          simTiles[idx(patch[rv].x, patch[rv].y, w)] = FLOOR;
        }
      }
      return null;
    }

    for (var pNum = 0; pNum < 2; pNum++) {
      var patch = growOnePatch(budget);
      if (!patch) break;
      patches.push(patch);
      budget -= patch.length;
      // Keep the 2 patches separate (neither overlapping nor orthogonally touching)
      for (var k = 0; k < patch.length; k++) {
        var pt = patch[k];
        blockedForNextPatch[pt.x + ',' + pt.y] = true;
        for (var d = 0; d < 4; d++) {
          blockedForNextPatch[(pt.x + DIRS4[d][0]) + ',' + (pt.y + DIRS4[d][1])] = true;
        }
      }
    }

    if (patches.length === 0) return false;

    if (!state.pendingFloods) state.pendingFloods = [];
    state.pendingFloods.push({
      patches: patches,
      turnsRemaining: spec.floodCountdown
    });
    boss.floodCooldown = spec.floodCooldown;

    hooks.addLog(state, 'log.ferryman_flood_warn', hooks.monsterParams(boss), 'warn');
    hooks.pushEvent(events, 'flood_warn', {
      patches: patches,
      turnsRemaining: spec.floodCountdown
    });
    return true;
  }

  function spawnFloodGasCloud(state, events, hooks) {
    var spec = Content.MONSTERS.ferryman;
    var map = state.map;
    var player = state.player;
    var w = map.width;
    var h = map.height;
    if (!map.gas) {
      map.gas = new Uint8Array(w * h);
    }

    var existing = Marsh.findComponents(map.gas, w, h, function (v) {
      return v === 1;
    });
    if (existing.length >= spec.maxGasClouds) return false;

    var FLOOR = MapGen.TILE.FLOOR;
    var WATER = MapGen.TILE.WATER;

    function isValidGasTile(x, y) {
      if (x <= 0 || y <= 0 || x >= w - 1 || y >= h - 1) return false;
      var t = map.tiles[idx(x, y, w)];
      if (t !== FLOOR && t !== WATER) return false;
      var dist = Math.abs(x - player.x) + Math.abs(y - player.y);
      if (dist < 2) return false;
      if (map.gas[idx(x, y, w)] === 1) return false;
      for (var d = 0; d < 4; d++) {
        var nx = x + DIRS4[d][0];
        var ny = y + DIRS4[d][1];
        if (inBounds(nx, ny, w, h) && map.gas[idx(nx, ny, w)] === 1) return false;
      }
      return true;
    }

    var candidates = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (isValidGasTile(x, y)) {
          candidates.push({ x: x, y: y });
        }
      }
    }

    var shuffled = state.rng.shuffle(candidates);
    var targetSize = state.rng.int(4, 6);

    for (var s = 0; s < shuffled.length; s++) {
      var seed = shuffled[s];
      var cloud = [seed];
      var inCloud = {};
      inCloud[seed.x + ',' + seed.y] = true;

      var guard = 0;
      while (cloud.length < targetSize && guard < 80) {
        guard++;
        var anchor = state.rng.pick(cloud);
        var opts = [];
        for (var d = 0; d < 4; d++) {
          var nx = anchor.x + DIRS4[d][0];
          var ny = anchor.y + DIRS4[d][1];
          var key = nx + ',' + ny;
          if (inCloud[key]) continue;
          if (!isValidGasTile(nx, ny)) continue;
          opts.push({ x: nx, y: ny });
        }
        if (opts.length === 0) continue;
        var nextPt = state.rng.pick(opts);
        inCloud[nextPt.x + ',' + nextPt.y] = true;
        cloud.push(nextPt);
      }

      if (cloud.length >= 4) {
        for (var c = 0; c < cloud.length; c++) {
          map.gas[idx(cloud[c].x, cloud[c].y, w)] = 1;
        }
        hooks.addLog(state, 'log.ferryman_gas_rise', {}, 'warn');
        hooks.pushEvent(events, 'gas_rise', { tiles: cloud });
        return true;
      }
    }
    return false;
  }

  function resolvePendingFloods(state, events, hooks) {
    if (!state.pendingFloods || state.pendingFloods.length === 0) return;
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var FLOOR = MapGen.TILE.FLOOR;
    var WATER = MapGen.TILE.WATER;
    var meta = ensureFerrymanMeta(map);
    var minDry = Math.ceil(meta.initialDryArenaCount * MIN_DRY_RATIO);
    var remaining = [];

    for (var i = 0; i < state.pendingFloods.length; i++) {
      var fl = state.pendingFloods[i];
      fl.turnsRemaining -= 1;
      if (fl.turnsRemaining > 0) {
        remaining.push(fl);
        continue;
      }
      if (!hasLivingFerryman(state)) continue;

      // Build current protected set (landing, items, corpse tiles) excluding pendingFloods itself
      var prot = {};
      if (meta && meta.landingMask) {
        for (var li = 0; li < meta.landingMask.length; li++) {
          if (meta.landingMask[li]) prot[(li % w) + ',' + Math.floor(li / w)] = true;
        }
      }
      if (meta && Array.isArray(meta.corpseTiles)) {
        for (var ci = 0; ci < meta.corpseTiles.length; ci++) {
          prot[meta.corpseTiles[ci].x + ',' + meta.corpseTiles[ci].y] = true;
        }
      }
      if (Array.isArray(map.items)) {
        for (var ii = 0; ii < map.items.length; ii++) {
          prot[map.items[ii].x + ',' + map.items[ii].y] = true;
        }
      }

      var curDry = countCurrentDryArena(map);
      var floodedTiles = [];
      var patches = fl.patches || [];
      for (var p = 0; p < patches.length; p++) {
        var patch = patches[p];
        for (var t = 0; t < patch.length; t++) {
          if (curDry <= minDry) break;
          var pt = patch[t];
          if (!inBounds(pt.x, pt.y, w, h)) continue;
          var ti = idx(pt.x, pt.y, w);
          if (map.tiles[ti] !== FLOOR) continue;
          if (prot[pt.x + ',' + pt.y]) continue;
          map.tiles[ti] = WATER;
          if (isSingleDryComponent(map.tiles, w, h)) {
            curDry--;
            floodedTiles.push({ x: pt.x, y: pt.y });
          } else {
            map.tiles[ti] = FLOOR;
          }
        }
      }

      if (floodedTiles.length > 0) {
        hooks.addLog(state, 'log.ferryman_flood_done', {}, 'warn');
        hooks.pushEvent(events, 'flood_resolve', { tiles: floodedTiles });
        spawnFloodGasCloud(state, events, hooks);
      }
    }

    state.pendingFloods = remaining;
  }

  function onFerrymanPhase2(state, boss, events, hooks) {
    if (!boss || boss.kind !== 'ferryman' || boss.hp <= 0 || boss.phase === 2) return false;
    if (boss.hp > Math.floor(boss.maxHp * Curses.getBossPhaseThreshold(state))) return false;

    var spec = Content.MONSTERS.ferryman;
    boss.phase = 2;
    boss.hookCooldown = Math.min(boss.hookCooldown || 0, spec.hookCooldownP2);
    boss.floodCooldown = 1;
    hooks.addLog(state, 'log.ferryman_phase2', hooks.monsterParams(boss), 'danger');
    hooks.pushEvent(events, 'boss_phase2', {
      monsterId: boss.id,
      kind: boss.kind,
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss)
    });
    return true;
  }

  // Pole shove: a normal melee hit that also knocks the player straight back.
  // Returns false (nothing happens) when there is no room to push them.
  function shovePlayer(state, boss, events, hooks) {
    var spec = Content.MONSTERS.ferryman;
    var map = state.map;
    var player = state.player;
    var sz = MapGen.getMonsterSize(boss);
    var dx = player.x < boss.x ? -1 : player.x >= boss.x + sz ? 1 : 0;
    var dy = dx !== 0 ? 0 : player.y < boss.y ? -1 : 1;
    var fromX = player.x;
    var fromY = player.y;
    var toX = fromX;
    var toY = fromY;
    var pushed = 0;
    while (pushed < spec.shoveDistance) {
      var nx = toX + dx;
      var ny = toY + dy;
      if (!inBounds(nx, ny, map.width, map.height)) break;
      if (!MapGen.isWalkableTile(map.tiles[idx(nx, ny, map.width)])) break;
      if (hooks.monsterAt(state, nx, ny)) break;
      toX = nx;
      toY = ny;
      pushed++;
    }
    if (pushed === 0) return false;

    boss.shoveCooldown = spec.shoveCooldown;
    var result = hooks.monsterMeleePlayer(state, boss, events);
    if (!result || !result.hit || state.status !== 'playing') return true;

    player.x = toX;
    player.y = toY;
    if (MarshRules) MarshRules.clearNonAdjacentLatches(state);
    hooks.pushEvent(events, 'entity_slide', {
      entity: 'player',
      fromX: fromX,
      fromY: fromY,
      toX: toX,
      toY: toY
    });
    var params = hooks.monsterParams(boss);
    params.tiles = pushed;
    hooks.addLog(state, 'log.ferryman_shove', params, 'danger');
    return true;
  }

  function ferrymanAct(state, boss, events, isPinned, hooks) {
    var player = state.player;
    var spec = Content.MONSTERS.ferryman;
    var dist = MapGen.distanceToMonster(boss, player.x, player.y);
    var canSeePlayer = hooks.isMonsterVisible(state, boss);

    if (!boss.awake) {
      if (canSeePlayer) {
        boss.awake = true;
      } else {
        return;
      }
    }

    // While stuck on a mooring post: skip move, attack, bell, hook, flood for 2 of his own turns
    if ((boss.stuckTurns || 0) > 0) {
      boss.stuckTurns -= 1;
      if ((boss.hookCooldown || 0) > 0) boss.hookCooldown -= 1;
      if ((boss.bellCooldown || 0) > 0) boss.bellCooldown -= 1;
      if (boss.phase === 2 && (boss.floodCooldown || 0) > 0) boss.floodCooldown -= 1;
      if (boss.stuckTurns <= 0) {
        boss.stuckPost = null;
        hooks.addLog(state, 'log.ferryman_unstuck', hooks.monsterParams(boss), 'warn');
      }
      return;
    }

    if ((boss.bellCooldown || 0) > 0) boss.bellCooldown -= 1;
    if ((boss.shoveCooldown || 0) > 0) boss.shoveCooldown -= 1;

    // Phase 2 flood surge every 6 of his turns (only marks when no flood is currently counting down)
    if (boss.phase === 2) {
      if ((boss.floodCooldown || 0) > 0) boss.floodCooldown -= 1;
      var hasPendingFlood = state.pendingFloods && state.pendingFloods.length > 0;
      if ((boss.floodCooldown || 0) <= 0 && !hasPendingFlood) {
        tryMarkFlood(state, boss, events, hooks);
      }
    }

    // Order of choice:
    // (1) release an aimed hook
    if (boss.aim) {
      var lockedAim = boss.aim;
      hooks.clearAim(state, boss);
      fireFerrymanHook(state, boss, lockedAim, events, hooks);
      boss.hookCooldown = boss.phase === 2 ? spec.hookCooldownP2 : spec.hookCooldownP1;
      return;
    }

    // (2) aim a hook
    if ((boss.hookCooldown || 0) <= 0) {
      var align = findHookAlignment(state.map, boss, player.x, player.y);
      if (align) {
        hooks.setAim(state, boss, align.dx, align.dy, align.tiles, 'ferry_hook', align.fromX, align.fromY);
        hooks.addLog(state, 'log.ferryman_hook_aim', hooks.monsterParams(boss), 'warn');
        hooks.pushEvent(events, 'ferry_hook_aim', {
          monsterId: boss.id,
          fromX: align.fromX,
          fromY: align.fromY,
          dx: align.dx,
          dy: align.dy,
          tiles: align.tiles
        });
        return;
      }
    } else {
      boss.hookCooldown -= 1;
    }

    // Hook ready but the player is too close: shove them back into hook range
    if (dist === 1 && (boss.hookCooldown || 0) <= 0 && (boss.shoveCooldown || 0) <= 0) {
      if (shovePlayer(state, boss, events, hooks)) return;
    }

    // (3) ring the bell
    if (tryRingBell(state, boss, events, hooks)) {
      return;
    }

    // (4) melee when adjacent
    if (dist === 1) {
      hooks.monsterMeleePlayer(state, boss, events);
      return;
    }

    // (5) walk towards the player (unless pinned)
    if (!isPinned) {
      hooks.stepBossToward(state, boss, player.x, player.y);
    }
  }

  NS.Ferryman = {
    MIN_DRY_RATIO: MIN_DRY_RATIO,
    compute2x2Reachable: compute2x2Reachable,
    isArena2x2Connected: isArena2x2Connected,
    makeFerryman: makeFerryman,
    generateFerrymanFloor: generateFerrymanFloor,
    ensureFerrymanMeta: ensureFerrymanMeta,
    isFerrymanStuck: isFerrymanStuck,
    applyStuckBonus: applyStuckBonus,
    recordCorpseTile: recordCorpseTile,
    isTilePendingFlood: isTilePendingFlood,
    getPlayerFloodWarnTurns: getPlayerFloodWarnTurns,
    clearFerrymanEffectsOnDeath: clearFerrymanEffectsOnDeath,
    countSummonedDrowned: countSummonedDrowned,
    findHookAlignment: findHookAlignment,
    fireFerrymanHook: fireFerrymanHook,
    tryRingBell: tryRingBell,
    resolvePendingBells: resolvePendingBells,
    tryMarkFlood: tryMarkFlood,
    resolvePendingFloods: resolvePendingFloods,
    spawnFloodGasCloud: spawnFloodGasCloud,
    onFerrymanPhase2: onFerrymanPhase2,
    shovePlayer: shovePlayer,
    ferrymanAct: ferrymanAct
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Ferryman;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
