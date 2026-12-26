(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);

  var TILE = {
    WALL: 0,
    FLOOR: 1,
    STAIRS: 2,
    WATER: 3,
    POST: 4,
    TROUGH: 5
  };

  var MAP_WIDTH = 36;
  var MAP_HEIGHT = 22;

  function idx(x, y, w) {
    return y * w + x;
  }

  function inBounds(x, y, w, h) {
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  function isWalkableTile(tile) {
    return tile === TILE.FLOOR || tile === TILE.STAIRS || tile === TILE.WATER;
  }

  function isDryTile(tile) {
    return tile === TILE.FLOOR || tile === TILE.STAIRS;
  }

  function getMonsterSize(m) {
    return m && m.size ? m.size : 1;
  }

  function monsterOccupies(m, tx, ty) {
    if (!m) return false;
    var sz = getMonsterSize(m);
    return tx >= m.x && tx < m.x + sz && ty >= m.y && ty < m.y + sz;
  }

  function monsterBodyTiles(m) {
    var sz = getMonsterSize(m);
    var out = [];
    for (var dy = 0; dy < sz; dy++) {
      for (var dx = 0; dx < sz; dx++) {
        out.push({ x: m.x + dx, y: m.y + dy });
      }
    }
    return out;
  }

  function distanceToMonster(m, tx, ty) {
    var sz = getMonsterSize(m);
    var cx = tx < m.x ? m.x : tx >= m.x + sz ? m.x + sz - 1 : tx;
    var cy = ty < m.y ? m.y : ty >= m.y + sz ? m.y + sz - 1 : ty;
    return Math.abs(tx - cx) + Math.abs(ty - cy);
  }

  function monsterOutlineTiles(m) {
    var sz = getMonsterSize(m);
    var out = [];
    for (var dy = -1; dy <= sz; dy++) {
      for (var dx = -1; dx <= sz; dx++) {
        if (dx >= 0 && dx < sz && dy >= 0 && dy < sz) continue;
        out.push({ x: m.x + dx, y: m.y + dy });
      }
    }
    return out;
  }

  function bfsDistances(tiles, w, h, startX, startY) {
    var dist = new Int16Array(w * h);
    for (var i = 0; i < dist.length; i++) dist[i] = -1;
    if (!inBounds(startX, startY, w, h) || !isWalkableTile(tiles[idx(startX, startY, w)])) {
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

    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var cd = dist[idx(cx, cy, w)];
      for (var d = 0; d < 4; d++) {
        var nx = cx + dirs[d][0];
        var ny = cy + dirs[d][1];
        if (!inBounds(nx, ny, w, h)) continue;
        var ni = idx(nx, ny, w);
        if (dist[ni] !== -1) continue;
        if (!isWalkableTile(tiles[ni])) continue;
        dist[ni] = cd + 1;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }
    return dist;
  }

  function carveRect(tiles, w, x, y, rw, rh) {
    for (var yy = y; yy < y + rh; yy++) {
      for (var xx = x; xx < x + rw; xx++) {
        tiles[idx(xx, yy, w)] = TILE.FLOOR;
      }
    }
  }

  function carveCorridor(tiles, w, x1, y1, x2, y2, horizontalFirst) {
    var x = x1;
    var y = y1;
    if (horizontalFirst) {
      while (x !== x2) {
        tiles[idx(x, y, w)] = TILE.FLOOR;
        x += x2 > x ? 1 : -1;
      }
      while (y !== y2) {
        tiles[idx(x, y, w)] = TILE.FLOOR;
        y += y2 > y ? 1 : -1;
      }
    } else {
      while (y !== y2) {
        tiles[idx(x, y, w)] = TILE.FLOOR;
        y += y2 > y ? 1 : -1;
      }
      while (x !== x2) {
        tiles[idx(x, y, w)] = TILE.FLOOR;
        x += x2 > x ? 1 : -1;
      }
    }
    tiles[idx(x2, y2, w)] = TILE.FLOOR;
  }

  function roomCenter(r) {
    return {
      x: Math.floor(r.x + r.w / 2),
      y: Math.floor(r.y + r.h / 2)
    };
  }

  function roomsOverlap(a, b, pad) {
    return !(
      a.x + a.w + pad <= b.x ||
      b.x + b.w + pad <= a.x ||
      a.y + a.h + pad <= b.y ||
      b.y + b.h + pad <= a.y
    );
  }

  function makeMonster(kind, id, x, y, floor, bossName, bossIndex) {
    var base = Content.MONSTERS[kind];
    var hpBonus = kind === 'boss' ? 0 : Math.floor((floor - 1) * 1.5);
    var atkBonus = kind === 'boss' ? 0 : floor >= 4 ? 1 : 0;
    var m = {
      id: id,
      kind: kind,
      name: kind === 'boss' && bossName ? bossName : base.name,
      bossIndex: kind === 'boss' && typeof bossIndex === 'number' ? bossIndex : null,
      category: base.category,
      glyph: base.glyph,
      x: x,
      y: y,
      hp: base.hp + hpBonus,
      maxHp: base.hp + hpBonus,
      atk: base.atk + atkBonus,
      speed: base.speed,
      energy: 0,
      xp: base.xp + (floor - 1) * 2,
      isBoss: !!base.isBoss,
      phaseWalls: !!base.phaseWalls,
      intangibleTurns: 0,
      fleeing: false,
      awake: false,
      rootCooldown: kind === 'boss' ? 1 : 0,
      summonCooldown: kind === 'boss' ? 3 : 0,
      lastAction: null
    };
    if (kind === 'boss') {
      m.size = 2;
      m.phase = 1;
      m.nextRootWide = false;
    } else if (kind === 'slinger') {
      m.aim = null;
      m.aimCooldown = 0;
    }
    return m;
  }

  function isFootprintFloor(tiles, dist, w, h, x, y, sz, avoidX, avoidY) {
    for (var dy = 0; dy < sz; dy++) {
      for (var dx = 0; dx < sz; dx++) {
        var tx = x + dx;
        var ty = y + dy;
        if (!inBounds(tx, ty, w, h)) return false;
        if (tx === avoidX && ty === avoidY) return false;
        var ti = idx(tx, ty, w);
        if (tiles[ti] !== TILE.FLOOR) return false;
        if (dist && dist[ti] < 0) return false;
      }
    }
    return true;
  }

  function generateFloor(rng, floor, options) {
    options = options || {};
    var isBossFloor = typeof options.isBossFloor === 'boolean' ? options.isBossFloor : floor === 5;
    var w = MAP_WIDTH;
    var h = MAP_HEIGHT;
    var tiles = new Uint8Array(w * h); // 0 = WALL
    var explored = new Uint8Array(w * h);
    var rooms = [];

    var targetRooms = isBossFloor ? 7 : rng.int(7, 9);
    var maxAttempts = 80;

    // On a boss floor, place a generous boss hall (10-11 wide x 8 high) as room 0
    for (var attempt = 0; attempt < maxAttempts && rooms.length < targetRooms; attempt++) {
      var rw = isBossFloor && rooms.length === 0 ? rng.int(10, 11) : rng.int(4, 7);
      var rh = isBossFloor && rooms.length === 0 ? 8 : rng.int(4, 6);
      var rx = rng.int(1, w - rw - 2);
      var ry = rng.int(1, h - rh - 2);
      var candidate = { x: rx, y: ry, w: rw, h: rh };
      var collides = false;
      for (var i = 0; i < rooms.length; i++) {
        if (roomsOverlap(candidate, rooms[i], 1)) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        carveRect(tiles, w, rx, ry, rw, rh);
        rooms.push(candidate);
      }
    }

    // Fallback guarantee: at least 2 rooms
    if (rooms.length < 2) {
      if (isBossFloor) {
        rooms = [
          { x: 2, y: 2, w: 10, h: 8 },
          { x: w - 9, y: h - 8, w: 7, h: 6 }
        ];
      } else {
        rooms = [
          { x: 2, y: 2, w: 6, h: 5 },
          { x: w - 9, y: h - 8, w: 7, h: 6 }
        ];
      }
      carveRect(tiles, w, rooms[0].x, rooms[0].y, rooms[0].w, rooms[0].h);
      carveRect(tiles, w, rooms[1].x, rooms[1].y, rooms[1].w, rooms[1].h);
    }

    // Connect all rooms via minimum-spanning nearest-neighbor chain so every room is reachable
    var connected = [0];
    var remaining = [];
    for (var r = 1; r < rooms.length; r++) remaining.push(r);

    while (remaining.length > 0) {
      var bestPair = null;
      var bestDist = 1e9;
      for (var ci = 0; ci < connected.length; ci++) {
        var cA = roomCenter(rooms[connected[ci]]);
        for (var ri = 0; ri < remaining.length; ri++) {
          var cB = roomCenter(rooms[remaining[ri]]);
          var d = Math.abs(cA.x - cB.x) + Math.abs(cA.y - cB.y);
          if (d < bestDist) {
            bestDist = d;
            bestPair = { from: connected[ci], toIdx: ri, to: remaining[ri] };
          }
        }
      }
      var pA = roomCenter(rooms[bestPair.from]);
      var pB = roomCenter(rooms[bestPair.to]);
      carveCorridor(tiles, w, pA.x, pA.y, pB.x, pB.y, rng.chance(0.5));
      connected.push(bestPair.to);
      remaining.splice(bestPair.toIdx, 1);
    }

    // Add 1-2 extra loop corridors for tactical movement
    var extraLoops = Math.min(2, rooms.length - 1);
    for (var l = 0; l < extraLoops; l++) {
      var a = rng.int(0, rooms.length - 1);
      var b = rng.int(0, rooms.length - 1);
      if (a !== b) {
        var ca = roomCenter(rooms[a]);
        var cb = roomCenter(rooms[b]);
        carveCorridor(tiles, w, ca.x, ca.y, cb.x, cb.y, rng.chance(0.5));
      }
    }

    // Choose start room: on a boss floor, room 0 is the boss hall so start in the farthest room from room 0
    var startRoomIndex = 0;
    if (isBossFloor) {
      var bossHallCenter = roomCenter(rooms[0]);
      var farthestIdx = 1;
      var farthestDist = -1;
      for (var fr = 1; fr < rooms.length; fr++) {
        var rc = roomCenter(rooms[fr]);
        var md = Math.abs(rc.x - bossHallCenter.x) + Math.abs(rc.y - bossHallCenter.y);
        if (md > farthestDist) {
          farthestDist = md;
          farthestIdx = fr;
        }
      }
      startRoomIndex = farthestIdx;
    }

    var startPos = roomCenter(rooms[startRoomIndex]);
    var dist = bfsDistances(tiles, w, h, startPos.x, startPos.y);

    // Find farthest reachable room center for stairs (non-boss floors) or boss (boss floor)
    var goalRoomIndex = isBossFloor ? 0 : startRoomIndex;
    var bestGoalDist = -1;
    var goalPos = null;

    if (isBossFloor) {
      var bc = roomCenter(rooms[0]);
      if (dist[idx(bc.x, bc.y, w)] >= 0) {
        goalPos = bc;
      }
    }

    if (!goalPos) {
      for (var gi = 0; gi < rooms.length; gi++) {
        if (gi === startRoomIndex) continue;
        var gc = roomCenter(rooms[gi]);
        var gd = dist[idx(gc.x, gc.y, w)];
        if (gd > bestGoalDist) {
          bestGoalDist = gd;
          goalRoomIndex = gi;
          goalPos = gc;
        }
      }
    }

    // Safety fallback if somehow no other room was reached
    if (!goalPos || dist[idx(goalPos.x, goalPos.y, w)] < 0) {
      var fallbackRoom = rooms[startRoomIndex === 0 ? 1 : 0];
      goalPos = roomCenter(fallbackRoom);
      carveCorridor(tiles, w, startPos.x, startPos.y, goalPos.x, goalPos.y, true);
      dist = bfsDistances(tiles, w, h, startPos.x, startPos.y);
    }

    var stairsPos = null;
    var bossPos = null;
    if (!isBossFloor) {
      stairsPos = { x: goalPos.x, y: goalPos.y };
      tiles[idx(stairsPos.x, stairsPos.y, w)] = TILE.STAIRS;
    } else {
      var arenaRoom = rooms[goalRoomIndex];
      var preferredX = Math.floor(arenaRoom.x + (arenaRoom.w - 2) / 2);
      var preferredY = Math.floor(arenaRoom.y + (arenaRoom.h - 2) / 2);
      if (isFootprintFloor(tiles, dist, w, h, preferredX, preferredY, 2, startPos.x, startPos.y)) {
        bossPos = { x: preferredX, y: preferredY };
      } else {
        for (var by = arenaRoom.y; by <= arenaRoom.y + arenaRoom.h - 2 && !bossPos; by++) {
          for (var bx = arenaRoom.x; bx <= arenaRoom.x + arenaRoom.w - 2 && !bossPos; bx++) {
            if (isFootprintFloor(tiles, dist, w, h, bx, by, 2, startPos.x, startPos.y)) {
              bossPos = { x: bx, y: by };
            }
          }
        }
        if (!bossPos) {
          bossPos = { x: preferredX, y: preferredY };
          carveRect(tiles, w, bossPos.x, bossPos.y, 2, 2);
          dist = bfsDistances(tiles, w, h, startPos.x, startPos.y);
        }
      }
    }

    // Helper to track occupied tiles for items and monsters
    var itemOccupied = {};
    var monsterOccupied = {};
    itemOccupied[startPos.x + ',' + startPos.y] = true;
    monsterOccupied[startPos.x + ',' + startPos.y] = true;
    if (stairsPos) {
      itemOccupied[stairsPos.x + ',' + stairsPos.y] = true;
    }
    if (bossPos) {
      for (var bdy = 0; bdy < 2; bdy++) {
        for (var bdx = 0; bdx < 2; bdx++) {
          var bkey = bossPos.x + bdx + ',' + (bossPos.y + bdy);
          itemOccupied[bkey] = true;
          monsterOccupied[bkey] = true;
        }
      }
    }

    function roomFloorTiles(room) {
      var list = [];
      for (var y = room.y; y < room.y + room.h; y++) {
        for (var x = room.x; x < room.x + room.w; x++) {
          if (dist[idx(x, y, w)] >= 0 && isWalkableTile(tiles[idx(x, y, w)])) {
            list.push({ x: x, y: y });
          }
        }
      }
      return list;
    }

    var allReachable = [];
    for (var ay = 1; ay < h - 1; ay++) {
      for (var ax = 1; ax < w - 1; ax++) {
        if (dist[idx(ax, ay, w)] > 0 && tiles[idx(ax, ay, w)] === TILE.FLOOR) {
          allReachable.push({ x: ax, y: ay });
        }
      }
    }

    // Place items strictly on reachable tiles
    var items = [];
    var nextItemId = 1;
    var ownedGear = options.ownedGear || {};
    var spawnedGearIds = options.spawnedGearIds || {};

    function placeItemInPool(pool, itemData) {
      var shuffled = rng.shuffle(pool);
      for (var k = 0; k < shuffled.length; k++) {
        var pt = shuffled[k];
        var key = pt.x + ',' + pt.y;
        if (itemOccupied[key]) continue;
        itemOccupied[key] = true;
        items.push({
          id: 'item_' + floor + '_' + nextItemId++,
          type: itemData.type,
          gearId: itemData.gearId || null,
          name: itemData.name,
          glyph: itemData.glyph,
          x: pt.x,
          y: pt.y
        });
        return true;
      }
      return false;
    }

    // Potions: 2 per floor (3 on boss floor)
    var potionCount = isBossFloor ? 3 : 2;
    for (var pi = 0; pi < potionCount; pi++) {
      placeItemInPool(allReachable, {
        type: 'potion',
        name: 'Bitterroot Draught',
        glyph: '!'
      });
    }

    // Oils: 2 per floor
    var oilCount = 2;
    for (var oi = 0; oi < oilCount; oi++) {
      placeItemInPool(allReachable, {
        type: 'oil',
        name: 'Tallow Blade-Oil',
        glyph: '%'
      });
    }

    // Gear: 1-2 unowned gear items per floor (ensures players find several across a run)
    var availableGear = [];
    for (var g = 0; g < Content.GEAR.length; g++) {
      var gearItem = Content.GEAR[g];
      if (!gearItem.marshOnly && !gearItem.forestOnly && !gearItem.officeOnly && !ownedGear[gearItem.id] && !spawnedGearIds[gearItem.id]) {
        availableGear.push(gearItem);
      }
    }
    var gearToPlace = Math.min(floor === 1 ? 2 : 1, availableGear.length);
    var pickedGear = rng.shuffle(availableGear).slice(0, gearToPlace);
    for (var pg = 0; pg < pickedGear.length; pg++) {
      var gDef = pickedGear[pg];
      if (
        placeItemInPool(allReachable, {
          type: 'gear',
          gearId: gDef.id,
          name: gDef.name,
          glyph: gDef.glyph
        })
      ) {
        spawnedGearIds[gDef.id] = true;
      }
    }

    // Place monsters strictly on reachable tiles outside the start room
    var monsters = [];
    var monsterGroupIds = [];
    var nextMonsterId = 1;

    if (isBossFloor && bossPos) {
      monsterOccupied[bossPos.x + ',' + bossPos.y] = true;
      monsters.push(
        makeMonster(
          options.bossKind || 'boss',
          'm_' + floor + '_' + nextMonsterId++,
          bossPos.x,
          bossPos.y,
          floor,
          options.bossName,
          options.bossIndex
        )
      );
      monsterGroupIds.push(-1);
    }

    var nonStartRooms = [];
    for (var nr = 0; nr < rooms.length; nr++) {
      if (nr === startRoomIndex) continue;
      if (isBossFloor && nr === goalRoomIndex) continue;
      nonStartRooms.push(rooms[nr]);
    }
    nonStartRooms = rng.shuffle(nonStartRooms);

    function spawnInRoom(room, kind, count, groupId) {
      var candidates = rng.shuffle(roomFloorTiles(room));
      var spawned = 0;
      for (var c = 0; c < candidates.length && spawned < count; c++) {
        var pt = candidates[c];
        var key = pt.x + ',' + pt.y;
        if (monsterOccupied[key]) continue;
        monsterOccupied[key] = true;
        monsters.push(
          makeMonster(kind, 'm_' + floor + '_' + nextMonsterId++, pt.x, pt.y, floor, options.bossName)
        );
        monsterGroupIds.push(groupId);
        spawned++;
      }
      return spawned;
    }

    // Ensure distinct monster types appear reliably:
    // Room 0: Drowned One group (2-3)
    // Room 1: Mire Wolves (2)
    // Room 2: Tallow Wraith (1, or 2 on deeper floors)
    // Remaining rooms: varied packs
    for (var rm = 0; rm < nonStartRooms.length; rm++) {
      var room = nonStartRooms[rm];
      if (rm === 0) {
        spawnInRoom(room, 'drowned', floor >= 3 ? 3 : 2, rm);
      } else if (rm === 1) {
        spawnInRoom(room, 'wolf', floor >= 4 ? 3 : 2, rm);
      } else if (rm === 2) {
        spawnInRoom(room, 'wraith', floor >= 4 ? 2 : 1, rm);
      } else if (rm < 5) {
        var roll = rng.int(1, 3);
        if (roll === 1) spawnInRoom(room, 'drowned', 2, rm);
        else if (roll === 2) spawnInRoom(room, 'wolf', 2, rm);
        else spawnInRoom(room, 'wraith', 1, rm);
      }
    }

    // Separate final pass with a derived RNG so existing layout, items, and monster positions stay identical.
    var extrasSeed =
      (options.runSeed !== undefined ? String(options.runSeed) : String(rng.seed || '0')) +
      ':ranged:' +
      floor;
    var extrasRng = RNG.createRng(extrasSeed);

    // 1. Place one bundle of 3 crossbow bolts on a reachable free floor tile
    var boltCandidates = extrasRng.shuffle(allReachable);
    for (var bcIdx = 0; bcIdx < boltCandidates.length; bcIdx++) {
      var bpt = boltCandidates[bcIdx];
      var bkey = bpt.x + ',' + bpt.y;
      if (itemOccupied[bkey]) continue;
      itemOccupied[bkey] = true;
      items.push({
        id: 'item_' + floor + '_' + nextItemId++,
        type: 'bolts',
        gearId: null,
        name: 'Crossbow Bolts',
        glyph: '/',
        count: 3,
        x: bpt.x,
        y: bpt.y
      });
      break;
    }

    // 2. Convert existing non-boss monsters (drowned or wolf) to Bog Slingers:
    //    none on floor 1, 1 on intermediate floors, 2 on boss floor;
    //    prefer groups of 2+, never convert the last drowned or wolf on the floor.
    var targetSlingers = floor <= 1 ? 0 : isBossFloor ? 2 : 1;
    var kindCounts = { drowned: 0, wolf: 0 };
    var groupCounts = {};
    for (var mi = 0; mi < monsters.length; mi++) {
      var mon = monsters[mi];
      if (mon.kind === 'drowned' || mon.kind === 'wolf') {
        kindCounts[mon.kind] += 1;
        var gid = monsterGroupIds[mi];
        groupCounts[gid] = (groupCounts[gid] || 0) + 1;
      }
    }

    for (var conv = 0; conv < targetSlingers; conv++) {
      var preferred = [];
      var fallback = [];
      for (var ci2 = 0; ci2 < monsters.length; ci2++) {
        var cand = monsters[ci2];
        if (cand.kind !== 'drowned' && cand.kind !== 'wolf') continue;
        if (kindCounts[cand.kind] < 2) continue;
        var cg = monsterGroupIds[ci2];
        if ((groupCounts[cg] || 0) >= 2) {
          preferred.push(ci2);
        } else {
          fallback.push(ci2);
        }
      }
      var pool = preferred.length > 0 ? preferred : fallback;
      if (pool.length === 0) break;
      var pickIdx = extrasRng.pick(pool);
      var oldM = monsters[pickIdx];
      kindCounts[oldM.kind] -= 1;
      var oldGid = monsterGroupIds[pickIdx];
      groupCounts[oldGid] = Math.max(0, (groupCounts[oldGid] || 0) - 1);
      monsters[pickIdx] = makeMonster('slinger', oldM.id, oldM.x, oldM.y, floor);
    }

    if (floor === 1) {
      monsters = pruneFloor1Monsters(monsters, monsterGroupIds, dist, w);
    }

    return {
      floor: floor,
      width: w,
      height: h,
      tiles: tiles,
      explored: explored,
      rooms: rooms,
      startPos: startPos,
      stairsPos: stairsPos,
      bossPos: bossPos,
      items: items,
      monsters: monsters
    };
  }

  // Pure, zero-RNG post-pass for Floor 1 only:
  // - no monster closer than 7 walking steps to startPos
  // - at most 1 wraith
  // - no group (same room or nearby spatial cluster) larger than 2
  // - at most 6 monsters left
  // - keep a mix of beasts and cursed
  function pruneFloor1Monsters(monsters, monsterGroupIds, dist, w) {
    var entries = [];
    for (var i = 0; i < monsters.length; i++) {
      var m = monsters[i];
      var d = dist[idx(m.x, m.y, w)];
      if (d < 7) continue;
      entries.push({
        monster: m,
        groupId: monsterGroupIds[i],
        walkDist: d,
        order: i
      });
    }

    // 1. At most 1 wraith (keep the farthest from start)
    var wraiths = [];
    for (var wi = 0; wi < entries.length; wi++) {
      if (entries[wi].monster.kind === 'wraith') wraiths.push(entries[wi]);
    }
    if (wraiths.length > 1) {
      wraiths.sort(function (a, b) {
        return b.walkDist - a.walkDist || a.order - b.order;
      });
      var keepWraithId = wraiths[0].monster.id;
      entries = entries.filter(function (e) {
        return e.monster.kind !== 'wraith' || e.monster.id === keepWraithId;
      });
    }

    // 2. No room group larger than 2 (keep the 2 farthest from start per group)
    var byGroup = {};
    for (var gi = 0; gi < entries.length; gi++) {
      var gid = entries[gi].groupId;
      if (!byGroup[gid]) byGroup[gid] = [];
      byGroup[gid].push(entries[gi]);
    }
    var droppedIds = {};
    for (var gk in byGroup) {
      if (!Object.prototype.hasOwnProperty.call(byGroup, gk)) continue;
      var grp = byGroup[gk];
      if (grp.length > 2) {
        grp.sort(function (a, b) {
          return b.walkDist - a.walkDist || a.order - b.order;
        });
        for (var drop = 2; drop < grp.length; drop++) {
          droppedIds[grp[drop].monster.id] = true;
        }
      }
    }
    entries = entries.filter(function (e) {
      return !droppedIds[e.monster.id];
    });

    // 2b. No spatial cluster (Manhattan <= 3) larger than 2
    while (entries.length > 2) {
      var visited = {};
      var oversized = null;
      for (var ci = 0; ci < entries.length; ci++) {
        if (visited[ci]) continue;
        var comp = [];
        var queue = [ci];
        visited[ci] = true;
        while (queue.length > 0) {
          var cur = queue.shift();
          comp.push(entries[cur]);
          for (var nj = 0; nj < entries.length; nj++) {
            if (visited[nj]) continue;
            var md =
              Math.abs(entries[cur].monster.x - entries[nj].monster.x) +
              Math.abs(entries[cur].monster.y - entries[nj].monster.y);
            if (md <= 3) {
              visited[nj] = true;
              queue.push(nj);
            }
          }
        }
        if (comp.length > 2) {
          oversized = comp;
          break;
        }
      }
      if (!oversized) break;
      // Drop the closest-to-start member of the oversized cluster (preferring the majority category)
      var cBeast = 0;
      var cCursed = 0;
      for (var k = 0; k < entries.length; k++) {
        if (entries[k].monster.category === 'beast') cBeast++;
        else cCursed++;
      }
      oversized.sort(function (a, b) {
        var aProt = (a.monster.category === 'beast' && cBeast <= 1) || (a.monster.category !== 'beast' && cCursed <= 1) ? 1 : 0;
        var bProt = (b.monster.category === 'beast' && cBeast <= 1) || (b.monster.category !== 'beast' && cCursed <= 1) ? 1 : 0;
        if (aProt !== bProt) return aProt - bProt;
        return a.walkDist - b.walkDist || a.order - b.order;
      });
      var rmId = oversized[0].monster.id;
      entries = entries.filter(function (e) {
        return e.monster.id !== rmId;
      });
    }

    // 3. Cap at 6 monsters while preserving a mix of beasts and cursed
    while (entries.length > 6) {
      var beastCount = 0;
      var cursedCount = 0;
      var gCounts = {};
      for (var ei = 0; ei < entries.length; ei++) {
        if (entries[ei].monster.category === 'beast') beastCount++;
        else cursedCount++;
        gCounts[entries[ei].groupId] = (gCounts[entries[ei].groupId] || 0) + 1;
      }

      var targetCat = beastCount > cursedCount ? 'beast' : 'cursed';
      var pool = [];
      for (var pi = 0; pi < entries.length; pi++) {
        var cat = entries[pi].monster.category === 'beast' ? 'beast' : 'cursed';
        if (cat === targetCat) pool.push(entries[pi]);
      }
      if (pool.length === 0) pool = entries.slice();

      // Remove closest-to-start first (keeping groups balanced)
      pool.sort(function (a, b) {
        return a.walkDist - b.walkDist || (gCounts[b.groupId] || 0) - (gCounts[a.groupId] || 0) || a.order - b.order;
      });
      var cutId = pool[0].monster.id;
      entries = entries.filter(function (e) {
        return e.monster.id !== cutId;
      });
    }

    // 4. Guarantee a mix of beasts and cursed if >= 2 monsters remain
    if (entries.length >= 2) {
      var hasBeast = false;
      var hasCursed = false;
      for (var mi = 0; mi < entries.length; mi++) {
        if (entries[mi].monster.category === 'beast') hasBeast = true;
        else hasCursed = true;
      }
      if (!hasBeast || !hasCursed) {
        var swapTarget = entries[entries.length - 1];
        var newKind = !hasBeast ? 'wolf' : 'drowned';
        swapTarget.monster = makeMonster(
          newKind,
          swapTarget.monster.id,
          swapTarget.monster.x,
          swapTarget.monster.y,
          1
        );
      }
    }

    var out = [];
    for (var oi = 0; oi < entries.length; oi++) {
      out.push(entries[oi].monster);
    }
    return out;
  }

  NS.MapGen = {
    TILE: TILE,
    MAP_WIDTH: MAP_WIDTH,
    MAP_HEIGHT: MAP_HEIGHT,
    idx: idx,
    inBounds: inBounds,
    isWalkableTile: isWalkableTile,
    isDryTile: isDryTile,
    getMonsterSize: getMonsterSize,
    monsterOccupies: monsterOccupies,
    monsterBodyTiles: monsterBodyTiles,
    distanceToMonster: distanceToMonster,
    monsterOutlineTiles: monsterOutlineTiles,
    bfsDistances: bfsDistances,
    makeMonster: makeMonster,
    generateFloor: generateFloor
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.MapGen;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
