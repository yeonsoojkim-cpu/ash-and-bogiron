(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);

  var WALL_TILE = 0;
  var FLOOR_TILE = 1;
  var STAIRS_TILE = 2;
  var WATER_TILE = 3;
  var POST_TILE = 4;
  var TROUGH_TILE = 5;

  var DIRS4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];


  var mapCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  var lastFallbackCache = null;

  function getTileConstants() {
    if (MapGen && MapGen.TILE) return MapGen.TILE;
    return {
      WALL: WALL_TILE,
      FLOOR: FLOOR_TILE,
      STAIRS: STAIRS_TILE,
      WATER: WATER_TILE,
      POST: POST_TILE,
      TROUGH: TROUGH_TILE
    };
  }

  function getAreaId(map, floor) {
    if (map && typeof map.areaId === 'string' && map.areaId) return map.areaId;
    if (typeof floor === 'number') {
      if (floor > 12) return 'counting_house';
      if (floor >= 10) return 'ash_forest';
      if (floor >= 6) return 'drowned_marsh';
    }
    return 'bog_ruins';
  }

  function idx(x, y, w) {
    return y * w + x;
  }

  function inBounds(x, y, w, h) {
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  function hashInt(a, b, c) {
    var h = (a * 374761393 + b * 668265263 + (c || 0) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function buildDecorSeedString(map, floor, seed) {
    var fl = typeof floor === 'number' ? floor : (map && typeof map.floor === 'number' ? map.floor : 1);
    var sp = map && map.startPos ? map.startPos.x + ',' + map.startPos.y : '0,0';
    var w = map ? map.width : 0;
    var h = map ? map.height : 0;
    if (seed !== undefined && seed !== null && String(seed).length > 0) {
      return String(seed) + ':decor:f' + fl + ':' + w + 'x' + h + ':' + sp;
    }
    // Pure fallback hash derived from map geometry if seed was omitted
    var acc = 2166136261 >>> 0;
    acc = hashInt(acc, fl, w * 97 + h);
    if (map && map.tiles) {
      for (var i = 0; i < map.tiles.length; i++) {
        acc ^= map.tiles[i] + ((i & 15) << 3);
        acc = Math.imul(acc, 16777619) >>> 0;
      }
    }
    return 'auto:' + (acc >>> 0) + ':f' + fl + ':' + sp;
  }

  function createDecorRng(seedStr) {
    if (RNG && typeof RNG.createRng === 'function') {
      return RNG.createRng(seedStr);
    }
    // Minimal deterministic Mulberry32 fallback if RNG module is absent
    var h = 2166136261 >>> 0;
    for (var i = 0; i < seedStr.length; i++) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    var state = h || 0x9e3779b9;
    function nextUint32() {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }
    return {
      next: function () { return nextUint32() / 4294967296; },
      int: function (min, max) { return max <= min ? min : min + (nextUint32() % (max - min + 1)); },
      chance: function (p) { return (nextUint32() / 4294967296) < p; },
      pick: function (arr) { return arr && arr.length ? arr[nextUint32() % arr.length] : undefined; },
      shuffle: function (arr) {
        var out = arr.slice();
        for (var j = out.length - 1; j > 0; j--) {
          var k = nextUint32() % (j + 1);
          var tmp = out[j];
          out[j] = out[k];
          out[k] = tmp;
        }
        return out;
      }
    };
  }

  function isTileProtected(x, y, map, itemSet) {
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    if (!inBounds(x, y, w, h)) return true;
    var tile = map.tiles[idx(x, y, w)];
    if (tile === T.STAIRS || tile === T.POST || tile === T.TROUGH) return true;
    if (map.startPos && map.startPos.x === x && map.startPos.y === y) return true;
    if (map.stairsPos && map.stairsPos.x === x && map.stairsPos.y === y) return true;
    if (itemSet[x + ',' + y]) return true;
    return false;
  }

  function isBossFootprint(x, y, map) {
    if (!map.bossPos) return false;
    return x >= map.bossPos.x && x < map.bossPos.x + 2 && y >= map.bossPos.y && y < map.bossPos.y + 2;
  }

  function isOneWideCorridor(x, y, map) {
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    var wL = !inBounds(x - 1, y, w, h) || map.tiles[idx(x - 1, y, w)] === T.WALL;
    var wR = !inBounds(x + 1, y, w, h) || map.tiles[idx(x + 1, y, w)] === T.WALL;
    var wU = !inBounds(x, y - 1, w, h) || map.tiles[idx(x, y - 1, w)] === T.WALL;
    var wD = !inBounds(x, y + 1, w, h) || map.tiles[idx(x, y + 1, w)] === T.WALL;
    return (wL && wR) || (wU && wD);
  }

  function findRoomIndexAt(rooms, x, y) {
    if (!rooms || !rooms.length) return -1;
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
        return i;
      }
    }
    return -1;
  }

  function isRoomDoorTile(x, y, roomIdx, rooms, map) {
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    if (isOneWideCorridor(x, y, map)) return true;
    if (roomIdx < 0 || !rooms || !rooms[roomIdx]) return true;
    var r = rooms[roomIdx];
    for (var d = 0; d < 4; d++) {
      var nx = x + DIRS4[d][0];
      var ny = y + DIRS4[d][1];
      if (!inBounds(nx, ny, w, h)) continue;
      if (map.tiles[idx(nx, ny, w)] === T.WALL) continue;
      var inSameRoom = nx >= r.x && nx < r.x + r.w && ny >= r.y && ny < r.y + r.h;
      if (!inSameRoom) {
        // Adjacent to an opening out of the room (doorway/threshold)
        return true;
      }
    }
    return false;
  }

  function countAdjacentTiles(map, x, y, tileVal) {
    var w = map.width;
    var h = map.height;
    var c = 0;
    for (var d = 0; d < 4; d++) {
      var nx = x + DIRS4[d][0];
      var ny = y + DIRS4[d][1];
      if (inBounds(nx, ny, w, h) && map.tiles[idx(nx, ny, w)] === tileVal) c++;
    }
    return c;
  }

  function manhattan(ax, ay, bx, by) {
    return Math.abs(ax - bx) + Math.abs(ay - by);
  }

  function isPieceValidAt(piece, map) {
    if (!piece || !map || !map.tiles) return false;
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    var x = piece.x;
    var y = piece.y;
    if (!inBounds(x, y, w, h)) return false;
    var t = map.tiles[idx(x, y, w)];

    if (piece.layer === 'wall') {
      if (t !== T.WALL) return false;
      if (y + 1 >= h) return false;
      return map.tiles[idx(x, y + 1, w)] === T.FLOOR;
    }
    if (piece.layer === 'water') {
      if (t !== T.WATER) return false;
      if (piece.spanW === 2) {
        if (!inBounds(x + 1, y, w, h)) return false;
        return map.tiles[idx(x + 1, y, w)] === T.WATER;
      }
      return true;
    }
    // floor_tall or floor_flat (land pieces vanish if tile flooded to water or became non-floor)
    if (t !== T.FLOOR) return false;
    if (piece.layer === 'floor_tall') {
      if (y - 1 < 0 || map.tiles[idx(x, y - 1, w)] !== T.WALL) return false;
    }
    return true;
  }

  function placeDungeonDecor(map, floor, rng, itemSet) {
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    var rooms = Array.isArray(map.rooms) ? map.rooms : [];
    var isBoss = floor === 5 || (!map.stairsPos && !!map.bossPos);

    var bossRoomIdx = -1;
    if (isBoss && map.bossPos) {
      bossRoomIdx = findRoomIndexAt(rooms, map.bossPos.x, map.bossPos.y);
      if (bossRoomIdx === -1 && rooms.length > 0) bossRoomIdx = 0;
    }
    var startRoomIdx = map.startPos ? findRoomIndexAt(rooms, map.startPos.x, map.startPos.y) : -1;

    // Assign themes to rooms so floors feel distinct
    var themes = [];
    for (var ri = 0; ri < rooms.length; ri++) {
      themes.push(ri === bossRoomIdx ? 'boss' : 'general');
    }

    // Collect all wall face tiles (WALL with FLOOR directly below)
    var wallFaces = [];
    var wallFaceMap = {};
    for (var y = 0; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (map.tiles[idx(x, y, w)] === T.WALL && map.tiles[idx(x, y + 1, w)] === T.FLOOR) {
          var rBelow = findRoomIndexAt(rooms, x, y + 1);
          var wf = { x: x, y: y, roomIdx: rBelow };
          wallFaces.push(wf);
          wallFaceMap[x + ',' + y] = wf;
        }
      }
    }

    // Find contiguous horizontal wall-face runs of length >= 2 inside non-boss rooms for cell blocks
    var roomWallRuns = [];
    for (var wy = 0; wy < h - 1; wy++) {
      var runStart = -1;
      var runRoom = -1;
      for (var wx = 1; wx <= w - 1; wx++) {
        var wfItem = wx < w - 1 ? wallFaceMap[wx + ',' + wy] : null;
        var validForRun = wfItem && wfItem.roomIdx >= 0 && wfItem.roomIdx !== bossRoomIdx;
        if (validForRun && runStart === -1) {
          runStart = wx;
          runRoom = wfItem.roomIdx;
        } else if (!validForRun || wfItem.roomIdx !== runRoom) {
          if (runStart !== -1 && wx - runStart >= 2) {
            roomWallRuns.push({ y: wy, xStart: runStart, len: wx - runStart, roomIdx: runRoom });
          }
          if (validForRun) {
            runStart = wx;
            runRoom = wfItem.roomIdx;
          } else {
            runStart = -1;
            runRoom = -1;
          }
        }
      }
    }

    // Pick room themes: cell_block, guard_room, storage
    var themeableRooms = [];
    for (var tr = 0; tr < rooms.length; tr++) {
      if (tr === bossRoomIdx) continue;
      themeableRooms.push(tr);
    }
    var shuffledRooms = rng.shuffle(themeableRooms);

    // Choose 1-2 cell block rooms (prefer rooms with wall run >= 3, else >= 2)
    var cellCandidateRooms = [];
    var seenCellRoom = {};
    for (var cr = 0; cr < roomWallRuns.length; cr++) {
      var rId = roomWallRuns[cr].roomIdx;
      if (!seenCellRoom[rId]) {
        seenCellRoom[rId] = true;
        cellCandidateRooms.push(rId);
      }
    }
    cellCandidateRooms = rng.shuffle(cellCandidateRooms);
    var targetCellBlocks = isBoss ? 1 : rng.int(1, 2);
    var cellBlockRooms = {};
    for (var cb = 0; cb < cellCandidateRooms.length && Object.keys(cellBlockRooms).length < targetCellBlocks; cb++) {
      var cRoom = cellCandidateRooms[cb];
      if (cRoom === startRoomIdx && cellCandidateRooms.length > targetCellBlocks) continue;
      themes[cRoom] = 'cell_block';
      cellBlockRooms[cRoom] = true;
    }

    var guardAssigned = 0;
    var storageAssigned = 0;
    for (var sr = 0; sr < shuffledRooms.length; sr++) {
      var rIdx = shuffledRooms[sr];
      if (themes[rIdx] !== 'general') continue;
      if (guardAssigned < 1) {
        themes[rIdx] = 'guard_room';
        guardAssigned++;
      } else if (storageAssigned < 2) {
        themes[rIdx] = 'storage';
        storageAssigned++;
      } else if (guardAssigned < 2 && rng.chance(0.4)) {
        themes[rIdx] = 'guard_room';
        guardAssigned++;
      }
    }

    var pieces = [];
    var wallOccupied = {};
    var cellTiles = {};
    var floorOccupied = {};

    function addPiece(p) {
      pieces.push(p);
      if (p.layer === 'wall') {
        wallOccupied[p.x + ',' + p.y] = p;
      } else {
        floorOccupied[p.x + ',' + p.y] = p;
      }
    }

    // 1. Place cell blocks (1-2 blocks of 2-4 consecutive barred cells)
    var placedBlocks = 0;
    var shuffledRuns = rng.shuffle(roomWallRuns);
    // Prioritize runs inside cell_block themed rooms
    shuffledRuns.sort(function (a, b) {
      var aCell = themes[a.roomIdx] === 'cell_block' ? 0 : 1;
      var bCell = themes[b.roomIdx] === 'cell_block' ? 0 : 1;
      return aCell - bCell;
    });
    var usedBlockRooms = {};
    for (var br = 0; br < shuffledRuns.length && placedBlocks < targetCellBlocks; br++) {
      var run = shuffledRuns[br];
      if (usedBlockRooms[run.roomIdx]) continue;
      var maxLen = Math.min(4, run.len);
      var blockLen = maxLen >= 3 ? rng.int(2, maxLen) : 2;
      var offsetMax = run.len - blockLen;
      var startX = run.xStart + (offsetMax > 0 ? rng.int(0, offsetMax) : 0);

      // Verify none occupied
      var ok = true;
      for (var cx = 0; cx < blockLen; cx++) {
        if (wallOccupied[(startX + cx) + ',' + run.y]) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      usedBlockRooms[run.roomIdx] = true;
      placedBlocks++;
      var eyesAssigned = false;
      var bonesAssigned = false;
      for (var ci = 0; ci < blockLen; ci++) {
        var tx = startX + ci;
        var ty = run.y;
        var roll = rng.next();
        var kind = 'd_cell';
        var hasEyes = false;
        if (!bonesAssigned && (roll < 0.36 || (ci === blockLen - 1 && !bonesAssigned && blockLen >= 3))) {
          kind = 'd_cell_bones';
          bonesAssigned = true;
        } else if (!eyesAssigned && roll >= 0.36 && roll < 0.72) {
          kind = 'd_cell';
          hasEyes = true;
          eyesAssigned = true;
        }
        var cellPiece = {
          kind: kind,
          x: tx,
          y: ty,
          layer: 'wall',
          spanW: 1,
          hasEyes: hasEyes,
          phase: (hashInt(tx, ty, 19) % 628) / 100,
          glow: null
        };
        addPiece(cellPiece);
        cellTiles[tx + ',' + ty] = true;
      }
    }

    // 2. Place torches: 4 to 8 tiles apart along wall faces, roughly 6-10 per floor (more on boss floor)
    var torches = [];
    var targetTorches = isBoss ? rng.int(9, 12) : rng.int(6, 10);

    function canPlaceTorchAt(x, y, minDist) {
      if (wallOccupied[x + ',' + y]) return false;
      // Never inside a cell block (already occupied, also don't wedge between two cells)
      if (cellTiles[(x - 1) + ',' + y] && cellTiles[(x + 1) + ',' + y]) return false;
      for (var ti = 0; ti < torches.length; ti++) {
        if (manhattan(x, y, torches[ti].x, torches[ti].y) < minDist) return false;
      }
      return true;
    }

    // Boss floor: guarantee extra torches spaced around the boss arena's top wall first
    if (isBoss && bossRoomIdx >= 0) {
      var bossWalls = [];
      for (var bwi = 0; bwi < wallFaces.length; bwi++) {
        if (wallFaces[bwi].roomIdx === bossRoomIdx) bossWalls.push(wallFaces[bwi]);
      }
      bossWalls.sort(function (a, b) { return a.x - b.x; });
      for (var bw = 0; bw < bossWalls.length && torches.length < 4; bw++) {
        var bwf = bossWalls[bw];
        if (bw === 0 || bw === bossWalls.length - 1 || canPlaceTorchAt(bwf.x, bwf.y, 4)) {
          if (canPlaceTorchAt(bwf.x, bwf.y, 4)) {
            var bt = {
              kind: 'd_torch',
              x: bwf.x,
              y: bwf.y,
              layer: 'wall',
              spanW: 1,
              phase: (hashInt(bwf.x, bwf.y, 31) % 628) / 100,
              glow: 'warm'
            };
            addPiece(bt);
            torches.push(bt);
          }
        }
      }
    }

    // Prefer guard rooms, start room, and well-spaced wall faces across the floor
    var torchCandidates = rng.shuffle(wallFaces);
    torchCandidates.sort(function (a, b) {
      var aScore = (themes[a.roomIdx] === 'guard_room' ? 0 : a.roomIdx === startRoomIdx ? 1 : a.roomIdx >= 0 ? 2 : 3);
      var bScore = (themes[b.roomIdx] === 'guard_room' ? 0 : b.roomIdx === startRoomIdx ? 1 : b.roomIdx >= 0 ? 2 : 3);
      return aScore - bScore;
    });

    // First pass: spacing >= 5 (keeps them cleanly 4-8 tiles apart), then >= 4 if needed
    var spacingPasses = [5, 4];
    for (var spIdx = 0; spIdx < spacingPasses.length; spIdx++) {
      var minD = spacingPasses[spIdx];
      for (var tc = 0; tc < torchCandidates.length && torches.length < targetTorches; tc++) {
        var cand = torchCandidates[tc];
        if (!canPlaceTorchAt(cand.x, cand.y, minD)) continue;
        var tPiece = {
          kind: 'd_torch',
          x: cand.x,
          y: cand.y,
          layer: 'wall',
          spanW: 1,
          phase: (hashInt(cand.x, cand.y, 31) % 628) / 100,
          glow: 'warm'
        };
        addPiece(tPiece);
        torches.push(tPiece);
      }
    }

    // 3. Other wall pieces: d_chains, d_skulls, d_banner (a few of each; boss gets extra skulls & banners)
    var freeWalls = [];
    for (var fwi = 0; fwi < wallFaces.length; fwi++) {
      var fw = wallFaces[fwi];
      if (!wallOccupied[fw.x + ',' + fw.y]) {
        freeWalls.push(fw);
      }
    }
    freeWalls = rng.shuffle(freeWalls);

    function placeWallDecor(kind, count, preferTheme, bossBoost) {
      var placed = 0;
      var ordered = freeWalls.slice().sort(function (a, b) {
        var aP = (bossBoost && a.roomIdx === bossRoomIdx) ? 0 : (themes[a.roomIdx] === preferTheme ? 1 : 2);
        var bP = (bossBoost && b.roomIdx === bossRoomIdx) ? 0 : (themes[b.roomIdx] === preferTheme ? 1 : 2);
        return aP - bP;
      });
      for (var i = 0; i < ordered.length && placed < count; i++) {
        var c = ordered[i];
        if (wallOccupied[c.x + ',' + c.y]) continue;
        // Avoid placing identical decor side-by-side
        var leftP = wallOccupied[(c.x - 1) + ',' + c.y];
        var rightP = wallOccupied[(c.x + 1) + ',' + c.y];
        if ((leftP && leftP.kind === kind) || (rightP && rightP.kind === kind)) continue;
        addPiece({
          kind: kind,
          x: c.x,
          y: c.y,
          layer: 'wall',
          spanW: 1,
          variant: hashInt(c.x, c.y, 7) % 3,
          phase: (hashInt(c.x, c.y, 43) % 628) / 100,
          glow: null
        });
        placed++;
      }
    }

    placeWallDecor('d_chains', rng.int(2, 4), 'cell_block', false);
    placeWallDecor('d_skulls', isBoss ? rng.int(4, 6) : rng.int(2, 4), 'general', isBoss);
    placeWallDecor('d_banner', isBoss ? rng.int(4, 6) : rng.int(2, 4), 'guard_room', isBoss);

    // 4. Tall floor pieces: d_barrel, d_crate, d_rack
    //    Only on floor tiles with wall directly above, not on protected/door/corridor/boss arena,
    //    not directly in front of barred cells. Placed in groups of 1-3.
    var tallGroupsBudget = isBoss ? 2 : rng.int(2, 4);
    var tallTotalCap = isBoss ? 6 : 10;
    var tallPlaced = 0;

    function isValidTallTile(x, y, roomIdx) {
      if (roomIdx < 0 || roomIdx === bossRoomIdx) return false;
      if (map.tiles[idx(x, y, w)] !== T.FLOOR) return false;
      if (y - 1 < 0 || map.tiles[idx(x, y - 1, w)] !== T.WALL) return false;
      if (cellTiles[x + ',' + (y - 1)]) return false;
      if (floorOccupied[x + ',' + y]) return false;
      if (isTileProtected(x, y, map, itemSet)) return false;
      if (isBossFootprint(x, y, map)) return false;
      if (isRoomDoorTile(x, y, roomIdx, rooms, map)) return false;
      return true;
    }

    var tallRoomOrder = shuffledRooms.slice().sort(function (a, b) {
      var score = function (rId) {
        if (themes[rId] === 'storage') return 0;
        if (themes[rId] === 'guard_room') return 1;
        if (themes[rId] === 'general') return 2;
        return 3;
      };
      return score(a) - score(b);
    });

    var groupsPlaced = 0;
    for (var tri = 0; tri < tallRoomOrder.length && groupsPlaced < tallGroupsBudget && tallPlaced < tallTotalCap; tri++) {
      var rIdx2 = tallRoomOrder[tri];
      if (rIdx2 === bossRoomIdx) continue;
      var rm = rooms[rIdx2];
      var theme = themes[rIdx2];
      var topY = rm.y;

      // Gather valid runs along the room's north wall
      var validSpots = [];
      for (var rx = rm.x; rx < rm.x + rm.w; rx++) {
        if (isValidTallTile(rx, topY, rIdx2)) {
          validSpots.push(rx);
        }
      }
      if (validSpots.length === 0) continue;

      var groupSize = theme === 'storage' ? rng.int(2, 3) : theme === 'guard_room' ? rng.int(1, 2) : rng.int(1, 2);
      groupSize = Math.min(groupSize, validSpots.length, tallTotalCap - tallPlaced);

      // Pick a starting index and grow contiguous horizontal cluster
      var startSpotIdx = rng.int(0, Math.max(0, validSpots.length - groupSize));
      var cluster = [validSpots[startSpotIdx]];
      for (var gi = startSpotIdx + 1; gi < validSpots.length && cluster.length < groupSize; gi++) {
        if (validSpots[gi] === cluster[cluster.length - 1] + 1) {
          cluster.push(validSpots[gi]);
        } else {
          break;
        }
      }

      for (var ci2 = 0; ci2 < cluster.length; ci2++) {
        var px = cluster[ci2];
        var kindTall;
        if (theme === 'guard_room') {
          kindTall = ci2 === 0 ? 'd_rack' : (rng.chance(0.5) ? 'd_barrel' : 'd_crate');
        } else if (theme === 'storage') {
          kindTall = rng.chance(0.55) ? 'd_barrel' : 'd_crate';
        } else {
          var rRoll = rng.next();
          kindTall = rRoll < 0.45 ? 'd_barrel' : rRoll < 0.85 ? 'd_crate' : 'd_rack';
        }
        addPiece({
          kind: kindTall,
          x: px,
          y: topY,
          layer: 'floor_tall',
          spanW: 1,
          variant: hashInt(px, topY, 13) % 2,
          phase: 0,
          glow: null
        });
        tallPlaced++;
      }
      groupsPlaced++;
    }

    // 5. Flat floor pieces: d_straw (near cells), d_bones, d_rubble (sparse anywhere on floor)
    function isValidFlatTile(x, y) {
      if (!inBounds(x, y, w, h)) return false;
      if (map.tiles[idx(x, y, w)] !== T.FLOOR) return false;
      if (floorOccupied[x + ',' + y]) return false;
      if (isTileProtected(x, y, map, itemSet)) return false;
      if (isBossFootprint(x, y, map)) return false;
      return true;
    }

    // Straw bedding near cells
    var strawCands = [];
    var cellKeys = Object.keys(cellTiles);
    for (var ck = 0; ck < cellKeys.length; ck++) {
      var parts = cellKeys[ck].split(',');
      var cxCell = parseInt(parts[0], 10);
      var cyCell = parseInt(parts[1], 10);
      if (isValidFlatTile(cxCell, cyCell + 1)) {
        strawCands.push({ x: cxCell, y: cyCell + 1 });
      }
      if (isValidFlatTile(cxCell, cyCell + 2)) {
        strawCands.push({ x: cxCell, y: cyCell + 2 });
      }
    }
    strawCands = rng.shuffle(strawCands);
    var targetStraw = Math.min(strawCands.length, rng.int(2, 4));
    var strawPlaced = 0;
    for (var si = 0; si < strawCands.length && strawPlaced < targetStraw; si++) {
      var stPt = strawCands[si];
      if (!isValidFlatTile(stPt.x, stPt.y)) continue;
      addPiece({
        kind: 'd_straw',
        x: stPt.x,
        y: stPt.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(stPt.x, stPt.y, 23) % 3,
        phase: 0,
        glow: null
      });
      strawPlaced++;
    }

    // Collect general valid flat tiles across floor
    var flatPool = [];
    var cellRoomFlat = [];
    for (var fy = 1; fy < h - 1; fy++) {
      for (var fx = 1; fx < w - 1; fx++) {
        if (!isValidFlatTile(fx, fy)) continue;
        var rAt = findRoomIndexAt(rooms, fx, fy);
        var ptObj = { x: fx, y: fy, roomIdx: rAt };
        flatPool.push(ptObj);
        if (rAt >= 0 && themes[rAt] === 'cell_block') {
          cellRoomFlat.push(ptObj);
        }
      }
    }

    // Bones (2-4, preferring cell blocks)
    var boneCands = rng.shuffle(cellRoomFlat).concat(rng.shuffle(flatPool));
    var targetBones = rng.int(2, 4);
    var bonesPlaced = 0;
    var flatPlacedList = [];
    for (var bi = 0; bi < boneCands.length && bonesPlaced < targetBones; bi++) {
      var bp = boneCands[bi];
      if (!isValidFlatTile(bp.x, bp.y)) continue;
      var tooClose = false;
      for (var fp = 0; fp < flatPlacedList.length; fp++) {
        if (manhattan(bp.x, bp.y, flatPlacedList[fp].x, flatPlacedList[fp].y) < 3) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      addPiece({
        kind: 'd_bones',
        x: bp.x,
        y: bp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(bp.x, bp.y, 29) % 3,
        phase: 0,
        glow: null
      });
      flatPlacedList.push(bp);
      bonesPlaced++;
    }

    // Rubble (3-6, sparse anywhere on floor)
    var rubbleCands = rng.shuffle(flatPool);
    var targetRubble = rng.int(3, 6);
    var rubblePlaced = 0;
    for (var rbi = 0; rbi < rubbleCands.length && rubblePlaced < targetRubble; rbi++) {
      var rp = rubbleCands[rbi];
      if (!isValidFlatTile(rp.x, rp.y)) continue;
      var tooCloseR = false;
      for (var fp2 = 0; fp2 < flatPlacedList.length; fp2++) {
        if (manhattan(rp.x, rp.y, flatPlacedList[fp2].x, flatPlacedList[fp2].y) < 3) {
          tooCloseR = true;
          break;
        }
      }
      if (tooCloseR) continue;
      addPiece({
        kind: 'd_rubble',
        x: rp.x,
        y: rp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(rp.x, rp.y, 37) % 3,
        phase: 0,
        glow: null
      });
      flatPlacedList.push(rp);
      rubblePlaced++;
    }

    // 6. Cobwebs in inner wall corners (drawn on canvas)
    var cobwebCands = [];
    for (var cby = 1; cby < h - 1; cby++) {
      for (var cbx = 1; cbx < w - 1; cbx++) {
        if (!isValidFlatTile(cbx, cby)) continue;
        if (map.tiles[idx(cbx, cby - 1, w)] !== T.WALL) continue;
        var wLeft = map.tiles[idx(cbx - 1, cby, w)] === T.WALL;
        var wRight = map.tiles[idx(cbx + 1, cby, w)] === T.WALL;
        if (wLeft && !wRight) {
          cobwebCands.push({ x: cbx, y: cby, corner: 'tl' });
        } else if (wRight && !wLeft) {
          cobwebCands.push({ x: cbx, y: cby, corner: 'tr' });
        } else if (wLeft && wRight) {
          cobwebCands.push({ x: cbx, y: cby, corner: rng.chance(0.5) ? 'tl' : 'tr' });
        }
      }
    }
    cobwebCands = rng.shuffle(cobwebCands);
    var targetCobwebs = Math.min(cobwebCands.length, rng.int(4, 9));
    for (var cwi = 0; cwi < targetCobwebs; cwi++) {
      var cw = cobwebCands[cwi];
      if (!isValidFlatTile(cw.x, cw.y)) continue;
      addPiece({
        kind: 'd_cobweb',
        x: cw.x,
        y: cw.y,
        layer: 'floor_flat',
        spanW: 1,
        corner: cw.corner,
        phase: 0,
        glow: null
      });
    }

    return {
      pieces: pieces,
      themes: themes,
      isMarsh: false,
      isBoss: isBoss
    };
  }

  function placeMarshDecor(map, floor, rng, itemSet) {
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    var isFerryman = floor === 9 || (!map.stairsPos && !!map.bossPos);

    var pieces = [];
    var occupied = {};

    function addMarshPiece(p) {
      pieces.push(p);
      occupied[p.x + ',' + p.y] = p;
      if (p.spanW === 2) {
        occupied[(p.x + 1) + ',' + p.y] = p;
      }
    }

    function isValidMarshLand(x, y, allowCorridor) {
      if (!inBounds(x, y, w, h)) return false;
      if (map.tiles[idx(x, y, w)] !== T.FLOOR) return false;
      if (occupied[x + ',' + y]) return false;
      if (isTileProtected(x, y, map, itemSet)) return false;
      if (isBossFootprint(x, y, map)) return false;
      if (!allowCorridor && isOneWideCorridor(x, y, map)) return false;
      return true;
    }

    // Gather candidate pools
    var reedEdgeLand = [];
    var shoreOrReedLand = [];
    var allLand = [];
    var waterTiles = [];

    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var t = map.tiles[idx(x, y, w)];
        if (t === T.FLOOR) {
          if (isTileProtected(x, y, map, itemSet) || isBossFootprint(x, y, map)) continue;
          var adjReeds = countAdjacentTiles(map, x, y, T.WALL) > 0;
          var adjWater = countAdjacentTiles(map, x, y, T.WATER) > 0;
          var corr = isOneWideCorridor(x, y, map);
          if (!corr) {
            allLand.push({ x: x, y: y, adjReeds: adjReeds, adjWater: adjWater });
            if (adjReeds) reedEdgeLand.push({ x: x, y: y });
            if (adjReeds || adjWater) shoreOrReedLand.push({ x: x, y: y });
          }
        } else if (t === T.WATER) {
          if (!isTileProtected(x, y, map, itemSet) && !isBossFootprint(x, y, map)) {
            waterTiles.push({ x: x, y: y });
          }
        }
      }
    }

    // 1. d_lantern: 3-6 per floor beside reeds, well-spaced
    var targetLanterns = rng.int(3, 6);
    var lanternCands = rng.shuffle(reedEdgeLand);
    var lanterns = [];
    var lanternSpacings = [6, 4, 2];
    for (var ls = 0; ls < lanternSpacings.length && lanterns.length < targetLanterns; ls++) {
      var minLD = lanternSpacings[ls];
      for (var li = 0; li < lanternCands.length && lanterns.length < targetLanterns; li++) {
        var lp = lanternCands[li];
        if (!isValidMarshLand(lp.x, lp.y, false)) continue;
        // Avoid placing right next to a mooring post so silhouettes never confuse
        if (countAdjacentTiles(map, lp.x, lp.y, T.POST) > 0) continue;
        var closeL = false;
        for (var l2 = 0; l2 < lanterns.length; l2++) {
          if (manhattan(lp.x, lp.y, lanterns[l2].x, lanterns[l2].y) < minLD) {
            closeL = true;
            break;
          }
        }
        if (closeL) continue;
        var lPiece = {
          kind: 'd_lantern',
          x: lp.x,
          y: lp.y,
          layer: 'floor_flat',
          spanW: 1,
          phase: (hashInt(lp.x, lp.y, 53) % 628) / 100,
          glow: 'green'
        };
        addMarshPiece(lPiece);
        lanterns.push(lPiece);
      }
    }

    // 2. d_boat: half-sunken rowing boat, 2 tiles wide (x, y) & (x+1, y) both WATER with water around, at most 2 per floor
    var boatCandsHigh = [];
    var boatCandsMed = [];
    for (var by = 1; by < h - 1; by++) {
      for (var bx = 1; bx < w - 2; bx++) {
        if (map.tiles[idx(bx, by, w)] !== T.WATER || map.tiles[idx(bx + 1, by, w)] !== T.WATER) continue;
        if (isTileProtected(bx, by, map, itemSet) || isTileProtected(bx + 1, by, map, itemSet)) continue;
        if (isBossFootprint(bx, by, map) || isBossFootprint(bx + 1, by, map)) continue;
        // Count surrounding water tiles around the 2x1 pair (6 orthogonal neighbors)
        var ring = [
          [bx - 1, by], [bx + 2, by],
          [bx, by - 1], [bx + 1, by - 1],
          [bx, by + 1], [bx + 1, by + 1]
        ];
        var waterRing = 0;
        for (var rki = 0; rki < ring.length; rki++) {
          var rx = ring[rki][0];
          var ry = ring[rki][1];
          if (inBounds(rx, ry, w, h) && map.tiles[idx(rx, ry, w)] === T.WATER) {
            waterRing++;
          }
        }
        if (waterRing >= 5) {
          boatCandsHigh.push({ x: bx, y: by });
        } else if (waterRing >= 3) {
          boatCandsMed.push({ x: bx, y: by });
        }
      }
    }
    var boatPool = rng.shuffle(boatCandsHigh).concat(rng.shuffle(boatCandsMed));
    var targetBoats = rng.int(1, 2);
    var boats = [];
    for (var bti = 0; bti < boatPool.length && boats.length < targetBoats; bti++) {
      var bp = boatPool[bti];
      if (occupied[bp.x + ',' + bp.y] || occupied[(bp.x + 1) + ',' + bp.y]) continue;
      var closeB = false;
      for (var b2 = 0; b2 < boats.length; b2++) {
        if (manhattan(bp.x, bp.y, boats[b2].x, boats[b2].y) < 6) {
          closeB = true;
          break;
        }
      }
      if (closeB) continue;
      var boatPiece = {
        kind: 'd_boat',
        x: bp.x,
        y: bp.y,
        layer: 'water',
        spanW: 2,
        variant: hashInt(bp.x, bp.y, 71) % 2,
        phase: (hashInt(bp.x, bp.y, 73) % 628) / 100,
        glow: null
      };
      addMarshPiece(boatPiece);
      boats.push(boatPiece);
    }

    // 3. d_mushrooms (faint glow) on land beside reeds
    var targetMushrooms = isFerryman ? rng.int(3, 5) : rng.int(4, 7);
    var mushCands = rng.shuffle(reedEdgeLand);
    var mushrooms = [];
    for (var mi = 0; mi < mushCands.length && mushrooms.length < targetMushrooms; mi++) {
      var mp = mushCands[mi];
      if (!isValidMarshLand(mp.x, mp.y, false)) continue;
      var closeM = false;
      for (var m2 = 0; m2 < mushrooms.length; m2++) {
        if (manhattan(mp.x, mp.y, mushrooms[m2].x, mushrooms[m2].y) < 3) {
          closeM = true;
          break;
        }
      }
      if (closeM) continue;
      var mPiece = {
        kind: 'd_mushrooms',
        x: mp.x,
        y: mp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(mp.x, mp.y, 59) % 3,
        phase: (hashInt(mp.x, mp.y, 61) % 628) / 100,
        glow: 'faint'
      };
      addMarshPiece(mPiece);
      mushrooms.push(mPiece);
    }

    // 4. d_cattail (clump) on land next to water or reeds
    var targetCattails = isFerryman ? rng.int(6, 10) : rng.int(8, 14);
    var catCands = rng.shuffle(shoreOrReedLand);
    var cattails = [];
    for (var ci = 0; ci < catCands.length && cattails.length < targetCattails; ci++) {
      var cp = catCands[ci];
      if (!isValidMarshLand(cp.x, cp.y, false)) continue;
      var closeC = false;
      for (var c2 = 0; c2 < cattails.length; c2++) {
        if (manhattan(cp.x, cp.y, cattails[c2].x, cattails[c2].y) < 2) {
          closeC = true;
          break;
        }
      }
      if (closeC) continue;
      var cPiece = {
        kind: 'd_cattail',
        x: cp.x,
        y: cp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(cp.x, cp.y, 67) % 3,
        phase: (hashInt(cp.x, cp.y, 79) % 628) / 100,
        glow: null
      };
      addMarshPiece(cPiece);
      cattails.push(cPiece);
    }

    // 5. d_stump on land
    var targetStumps = isFerryman ? rng.int(2, 4) : rng.int(3, 6);
    var stumpCands = rng.shuffle(allLand);
    var stumps = [];
    for (var sti = 0; sti < stumpCands.length && stumps.length < targetStumps; sti++) {
      var sp = stumpCands[sti];
      if (!isValidMarshLand(sp.x, sp.y, false)) continue;
      if (countAdjacentTiles(map, sp.x, sp.y, T.POST) > 0) continue;
      var closeS = false;
      for (var s2 = 0; s2 < stumps.length; s2++) {
        if (manhattan(sp.x, sp.y, stumps[s2].x, stumps[s2].y) < 4) {
          closeS = true;
          break;
        }
      }
      if (closeS) continue;
      var sPiece = {
        kind: 'd_stump',
        x: sp.x,
        y: sp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(sp.x, sp.y, 83) % 2,
        phase: 0,
        glow: null
      };
      addMarshPiece(sPiece);
      stumps.push(sPiece);
    }

    // 6. d_lily on deep water only
    var targetLilies = isFerryman ? rng.int(5, 9) : rng.int(7, 13);
    var lilyCands = rng.shuffle(waterTiles);
    var lilies = [];
    for (var lli = 0; lli < lilyCands.length && lilies.length < targetLilies; lli++) {
      var lpt = lilyCands[lli];
      if (occupied[lpt.x + ',' + lpt.y]) continue;
      var closeLi = false;
      for (var l3 = 0; l3 < lilies.length; l3++) {
        if (manhattan(lpt.x, lpt.y, lilies[l3].x, lilies[l3].y) < 2) {
          closeLi = true;
          break;
        }
      }
      if (closeLi) continue;
      var liPiece = {
        kind: 'd_lily',
        x: lpt.x,
        y: lpt.y,
        layer: 'water',
        spanW: 1,
        variant: hashInt(lpt.x, lpt.y, 89) % 3,
        phase: (hashInt(lpt.x, lpt.y, 97) % 628) / 100,
        glow: null
      };
      addMarshPiece(liPiece);
      lilies.push(liPiece);
    }

    return {
      pieces: pieces,
      themes: [],
      areaId: 'drowned_marsh',
      isMarsh: true,
      isForest: false,
      isBoss: isFerryman
    };
  }

  function placeForestDecor(map, floor, rng, itemSet) {
    var T = getTileConstants();
    var w = map.width;
    var h = map.height;
    var isBoss = floor === 12 || (!map.stairsPos && !!map.bossPos);

    var pieces = [];
    var occupied = {};

    function addForestPiece(p) {
      pieces.push(p);
      occupied[p.x + ',' + p.y] = p;
    }

    function hasGrass(x, y) {
      return !!(map.grass && map.grass[idx(x, y, w)] === 1);
    }

    function isValidForestFloor(x, y, allowCorridor) {
      if (!inBounds(x, y, w, h)) return false;
      if (map.tiles[idx(x, y, w)] !== T.FLOOR) return false;
      if (occupied[x + ',' + y]) return false;
      if (hasGrass(x, y)) return false;
      if (isTileProtected(x, y, map, itemSet)) return false;
      if (isBossFootprint(x, y, map)) return false;
      if (!allowCorridor && isOneWideCorridor(x, y, map)) return false;
      return true;
    }

    var treeEdgeFloor = [];
    var allBareFloor = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (!isValidForestFloor(x, y, false)) continue;
        var pt = { x: x, y: y };
        allBareFloor.push(pt);
        if (countAdjacentTiles(map, x, y, T.WALL) > 0) {
          treeEdgeFloor.push(pt);
        }
      }
    }

    // Floor 12 Forge Clearing: place the blacksmith anvil prominently in the arena
    if (isBoss) {
      var anvilCands = [];
      var cxTarget = map.bossPos ? map.bossPos.x - 3 : Math.floor(w / 2);
      var cyTarget = map.bossPos ? map.bossPos.y : Math.floor(h / 2);
      for (var ai = 0; ai < allBareFloor.length; ai++) {
        var ap = allBareFloor[ai];
        if (countAdjacentTiles(map, ap.x, ap.y, T.TROUGH) > 0) continue;
        if (countAdjacentTiles(map, ap.x, ap.y, T.WALL) > 0) continue;
        if (map.startPos && manhattan(ap.x, ap.y, map.startPos.x, map.startPos.y) < 3) continue;
        anvilCands.push({
          x: ap.x,
          y: ap.y,
          score: manhattan(ap.x, ap.y, cxTarget, cyTarget)
        });
      }
      anvilCands.sort(function (a, b) { return a.score - b.score; });
      if (anvilCands.length > 0) {
        var av = anvilCands[0];
        addForestPiece({
          kind: 'd_anvil',
          x: av.x,
          y: av.y,
          layer: 'floor_flat',
          spanW: 1,
          variant: 0,
          phase: 0,
          glow: null
        });
      }
    } else {
      // Floors 10-11: occasional gibbet (1-2) and broken cart (1-2)
      var gibbetPool = rng.shuffle(allBareFloor);
      var targetGibbets = rng.int(1, 2);
      var gibbets = [];
      for (var gi = 0; gi < gibbetPool.length && gibbets.length < targetGibbets; gi++) {
        var gp = gibbetPool[gi];
        if (!isValidForestFloor(gp.x, gp.y, false)) continue;
        var closeG = false;
        for (var g2 = 0; g2 < gibbets.length; g2++) {
          if (manhattan(gp.x, gp.y, gibbets[g2].x, gibbets[g2].y) < 8) {
            closeG = true;
            break;
          }
        }
        if (closeG) continue;
        var gPiece = {
          kind: 'd_gibbet',
          x: gp.x,
          y: gp.y,
          layer: 'floor_flat',
          spanW: 1,
          variant: hashInt(gp.x, gp.y, 41) % 2,
          phase: (hashInt(gp.x, gp.y, 43) % 628) / 100,
          glow: null
        };
        addForestPiece(gPiece);
        gibbets.push(gPiece);
      }

      var cartPool = rng.shuffle(allBareFloor);
      var targetCarts = rng.int(1, 2);
      var carts = [];
      for (var ci = 0; ci < cartPool.length && carts.length < targetCarts; ci++) {
        var cp = cartPool[ci];
        if (!isValidForestFloor(cp.x, cp.y, false)) continue;
        var closeC = false;
        for (var c2 = 0; c2 < carts.length; c2++) {
          if (manhattan(cp.x, cp.y, carts[c2].x, carts[c2].y) < 8) {
            closeC = true;
            break;
          }
        }
        if (closeC) continue;
        var cPiece = {
          kind: 'd_cart',
          x: cp.x,
          y: cp.y,
          layer: 'floor_flat',
          spanW: 1,
          variant: hashInt(cp.x, cp.y, 47) % 2,
          phase: 0,
          glow: null
        };
        addForestPiece(cPiece);
        carts.push(cPiece);
      }
    }

    // Burnt stumps near trees and clearings
    var targetStumps = isBoss ? rng.int(2, 4) : rng.int(5, 8);
    var stumpPool = rng.shuffle(treeEdgeFloor).concat(rng.shuffle(allBareFloor));
    var stumps = [];
    for (var si = 0; si < stumpPool.length && stumps.length < targetStumps; si++) {
      var sp = stumpPool[si];
      if (!isValidForestFloor(sp.x, sp.y, false)) continue;
      if (countAdjacentTiles(map, sp.x, sp.y, T.TROUGH) > 0) continue;
      var closeS = false;
      for (var s2 = 0; s2 < stumps.length; s2++) {
        if (manhattan(sp.x, sp.y, stumps[s2].x, stumps[s2].y) < 4) {
          closeS = true;
          break;
        }
      }
      if (closeS) continue;
      var sPiece = {
        kind: 'd_burnt_stump',
        x: sp.x,
        y: sp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(sp.x, sp.y, 61) % 3,
        phase: (hashInt(sp.x, sp.y, 67) % 628) / 100,
        glow: null
      };
      addForestPiece(sPiece);
      stumps.push(sPiece);
    }

    // Ash heaps sparse across bare ground
    var targetHeaps = isBoss ? rng.int(3, 5) : rng.int(5, 8);
    var heapPool = rng.shuffle(allBareFloor);
    var heaps = [];
    for (var hi = 0; hi < heapPool.length && heaps.length < targetHeaps; hi++) {
      var hp = heapPool[hi];
      if (!isValidForestFloor(hp.x, hp.y, false)) continue;
      var closeH = false;
      for (var h2 = 0; h2 < heaps.length; h2++) {
        if (manhattan(hp.x, hp.y, heaps[h2].x, heaps[h2].y) < 4) {
          closeH = true;
          break;
        }
      }
      if (closeH) continue;
      var hPiece = {
        kind: 'd_ash_heap',
        x: hp.x,
        y: hp.y,
        layer: 'floor_flat',
        spanW: 1,
        variant: hashInt(hp.x, hp.y, 71) % 3,
        phase: 0,
        glow: null
      };
      addForestPiece(hPiece);
      heaps.push(hPiece);
    }

    return {
      pieces: pieces,
      themes: [],
      areaId: 'ash_forest',
      isMarsh: false,
      isForest: true,
      isBoss: isBoss
    };
  }

  function placeDecor(map, floor, seed) {
    if (!map || !map.tiles || !(map.width > 0) || !(map.height > 0)) {
      return { pieces: [], themes: [], areaId: 'bog_ruins', isMarsh: false, isForest: false, isBoss: false };
    }
    var fl = typeof floor === 'number' ? floor : (typeof map.floor === 'number' ? map.floor : 1);
    var areaId = getAreaId(map, fl);
    var seedStr = buildDecorSeedString(map, fl, seed);
    var rng = createDecorRng(seedStr);

    var itemSet = {};
    if (Array.isArray(map.items)) {
      for (var i = 0; i < map.items.length; i++) {
        itemSet[map.items[i].x + ',' + map.items[i].y] = true;
      }
    }

    // Nothing on or around the walk-up objects, nor on the ground of their stages
    (map.props || []).forEach(function (p) {
      for (var py = -1; py <= 1; py++) for (var px = -1; px <= 1; px++) itemSet[(p.x + px) + ',' + (p.y + py)] = true;
    });
    [map.house, map.chapel, map.camp].forEach(function (r) {
      if (!r) return;
      for (var ry = r.y; ry < r.y + r.h; ry++) for (var rx = r.x; rx < r.x + r.w; rx++) itemSet[rx + ',' + ry] = true;
    });

    // The Counting House stands its own furniture (office.js)
    if (map.office) return { pieces: [], themes: [], areaId: areaId, isMarsh: false, isForest: false, isBoss: false };
    if (areaId === 'ash_forest') {
      return placeForestDecor(map, fl, rng, itemSet);
    }
    if (areaId === 'drowned_marsh') {
      return placeMarshDecor(map, fl, rng, itemSet);
    }
    return placeDungeonDecor(map, fl, rng, itemSet);
  }

  function getDecorForMap(map, floor, seed) {
    if (!map) return { pieces: [], themes: [], isMarsh: false, isBoss: false };
    var fl = typeof floor === 'number' ? floor : (typeof map.floor === 'number' ? map.floor : 1);
    var seedKey = String(seed !== undefined && seed !== null ? seed : '') + '|' + fl;

    if (mapCache) {
      var entry = mapCache.get(map);
      if (entry && entry.seedKey === seedKey) {
        return entry.decor;
      }
      var computed = placeDecor(map, fl, seed);
      mapCache.set(map, { seedKey: seedKey, decor: computed });
      return computed;
    }

    if (lastFallbackCache && lastFallbackCache.map === map && lastFallbackCache.seedKey === seedKey) {
      return lastFallbackCache.decor;
    }
    var computedFb = placeDecor(map, fl, seed);
    lastFallbackCache = { map: map, seedKey: seedKey, decor: computedFb };
    return computedFb;
  }

  NS.Decor = {
    placeDecor: placeDecor,
    getDecorForMap: getDecorForMap,
    isPieceValidAt: isPieceValidAt,
    isOneWideCorridor: isOneWideCorridor
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Decor;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
