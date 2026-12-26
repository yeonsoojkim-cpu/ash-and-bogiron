(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);
  var Sprites = NS.Sprites || (typeof require === 'function' ? require('./sprites.js') : null);
  var Decor = NS.Decor || (typeof require === 'function' ? require('./decor.js') : null);
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var Ferryman = NS.Ferryman || (typeof require === 'function' ? require('./ferryman.js') : null);
  var Shoreline = NS.Shoreline || (typeof require === 'function' ? require('./shoreline.js') : null);
  var DecorDraw = NS.DecorDraw || (typeof require === 'function' ? require('./decor-draw.js') : null);
  var Renderer = NS.Renderer || (typeof require === 'function' ? require('./renderer.js') : null);

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error(
        (message ? message + ': ' : '') +
          'expected ' +
          JSON.stringify(expected) +
          ', got ' +
          JSON.stringify(actual)
      );
    }
  }

  function snapshotMap(map) {
    return JSON.stringify({
      floor: map.floor,
      areaId: map.areaId || null,
      width: map.width,
      height: map.height,
      tiles: Array.from(map.tiles),
      gas: map.gas ? Array.from(map.gas) : null,
      explored: Array.from(map.explored),
      rooms: map.rooms,
      startPos: map.startPos,
      stairsPos: map.stairsPos,
      bossPos: map.bossPos,
      items: map.items,
      monsters: map.monsters
    });
  }

  function makeGridMap(w, h, fillTile) {
    var tiles = new Uint8Array(w * h);
    tiles.fill(fillTile);
    var explored = new Uint8Array(w * h);
    explored.fill(1);
    var visible = new Uint8Array(w * h);
    visible.fill(1);
    var gas = new Uint8Array(w * h);
    return {
      map: {
        floor: 6,
        areaId: 'drowned_marsh',
        width: w,
        height: h,
        tiles: tiles,
        gas: gas,
        explored: explored,
        rooms: [],
        startPos: { x: 1, y: 1 },
        stairsPos: null,
        bossPos: null,
        items: [],
        monsters: []
      },
      visible: visible
    };
  }

  function makeMockCanvas() {
    var noop = function () {};
    var mockGrad = { addColorStop: noop };
    var mockCtx = {
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      setTransform: noop,
      fillRect: noop, rect: noop,
      strokeRect: noop,
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      ellipse: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      setLineDash: noop,
      fillText: noop,
      strokeText: noop,
      drawImage: noop,
      measureText: function (s) { return { width: String(s || '').length * 8 }; },
      createRadialGradient: function () { return mockGrad; }
    };
    return {
      width: 864,
      height: 528,
      getContext: function () { return mockCtx; }
    };
  }

  var TESTS = [
    {
      name: 'Decor determinism & save/load round trip: identical scenery twice and after reload',
      run: function () {
        var floors = [1, 3, 5, 6, 8, 9];
        for (var i = 0; i < floors.length; i++) {
          var fl = floors[i];
          var st = Engine.createGame('DECOR-SAVE-' + fl);
          if (fl > 1) {
            st.floor = fl;
            st.areaIndex = fl >= 6 ? 1 : 0;
            st.map = Engine.buildFloorForState(st, fl);
            st.player.x = st.map.startPos.x;
            st.player.y = st.map.startPos.y;
            Engine.recomputeFov(st);
          }

          var d1 = Decor.placeDecor(st.map, st.floor, st.seed);
          var d2 = Decor.placeDecor(st.map, st.floor, st.seed);
          assertEqual(
            JSON.stringify(d1),
            JSON.stringify(d2),
            'Same map must give identical scenery twice on floor ' + fl
          );

          // Cached lookup returns identical scenery
          var cached1 = Decor.getDecorForMap(st.map, st.floor, st.seed);
          var cached2 = Decor.getDecorForMap(st.map, st.floor, st.seed);
          assert(cached1 === cached2, 'getDecorForMap must cache per map instance');
          assertEqual(JSON.stringify(cached1), JSON.stringify(d1), 'Cached decor must match placeDecor');

          // Save/load round trip
          var saved = JSON.stringify(Save.serializeState(st));
          var loaded = Save.deserializeState(saved);
          assert(loaded !== null, 'Save round trip must succeed on floor ' + fl);
          var dLoaded = Decor.placeDecor(loaded.map, loaded.floor, loaded.seed);
          assertEqual(
            JSON.stringify(dLoaded),
            JSON.stringify(d1),
            'Scenery must be identical after save/load round trip on floor ' + fl
          );
        }
      }
    },
    {
      name: 'Decor purity: does not advance run RNG or mutate map across 100 seeds x all 9 floors',
      run: function () {
        var T = MapGen.TILE;
        for (var s = 1; s <= 100; s++) {
          var seedStr = 'DECOR-PURE-' + s;
          var st = Engine.createGame(seedStr);

          for (var floor = 1; floor <= 9; floor++) {
            if (floor > 1) {
              st.floor = floor;
              st.areaIndex = floor >= 6 ? 1 : 0;
              st.map = Engine.buildFloorForState(st, floor);
            }
            var map = st.map;
            var rngBefore = st.rng.getState();
            var mapBefore = snapshotMap(map);

            var decor = Decor.placeDecor(map, floor, st.seed);

            var rngAfter = st.rng.getState();
            var mapAfter = snapshotMap(map);
            assertEqual(rngAfter, rngBefore, 'Run RNG state must not advance (seed ' + s + ', F' + floor + ')');
            assertEqual(mapAfter, mapBefore, 'Map JSON must not change (seed ' + s + ', F' + floor + ')');

            // Verify every piece sits on a suitable tile, none on items/start/stairs/posts, and counts within limits
            var itemKeys = {};
            for (var ii = 0; ii < map.items.length; ii++) {
              itemKeys[map.items[ii].x + ',' + map.items[ii].y] = true;
            }
            var counts = {};
            var torches = [];
            var bossRoom = floor === 5 && map.rooms && map.rooms.length > 0 ? map.rooms[0] : null;
            if (floor === 5 && map.bossPos && map.rooms) {
              for (var br = 0; br < map.rooms.length; br++) {
                var rm = map.rooms[br];
                if (map.bossPos.x >= rm.x && map.bossPos.x < rm.x + rm.w && map.bossPos.y >= rm.y && map.bossPos.y < rm.y + rm.h) {
                  bossRoom = rm;
                  break;
                }
              }
            }

            for (var pi = 0; pi < decor.pieces.length; pi++) {
              var p = decor.pieces[pi];
              counts[p.kind] = (counts[p.kind] || 0) + 1;
              assert(Decor.isPieceValidAt(p, map), 'Piece ' + p.kind + ' invalid at (' + p.x + ',' + p.y + ') F' + floor);

              var tile = map.tiles[MapGen.idx(p.x, p.y, map.width)];
              assert(tile !== T.STAIRS, 'No scenery on stairs');
              assert(tile !== T.POST, 'No scenery on posts');
              assert(!itemKeys[p.x + ',' + p.y], 'No scenery on item tile (' + p.x + ',' + p.y + ')');
              if (map.startPos) {
                assert(!(p.x === map.startPos.x && p.y === map.startPos.y), 'No scenery on start tile');
              }

              if (floor <= 5) {
                if (p.layer === 'wall') {
                  assertEqual(tile, T.WALL, 'Wall piece ' + p.kind + ' must sit on WALL');
                  assertEqual(map.tiles[MapGen.idx(p.x, p.y + 1, map.width)], T.FLOOR, 'Wall piece must have FLOOR directly below');
                  if (p.kind === 'd_torch') torches.push(p);
                } else if (p.layer === 'floor_tall') {
                  assertEqual(tile, T.FLOOR, 'Tall piece must sit on FLOOR');
                  assertEqual(map.tiles[MapGen.idx(p.x, p.y - 1, map.width)], T.WALL, 'Tall piece must have WALL directly above');
                  assert(!Decor.isOneWideCorridor(p.x, p.y, map), 'Tall piece must not sit in 1-wide corridor');
                  if (bossRoom) {
                    var inBoss = p.x >= bossRoom.x && p.x < bossRoom.x + bossRoom.w && p.y >= bossRoom.y && p.y < bossRoom.y + bossRoom.h;
                    assert(!inBoss, 'No tall piece inside boss arena on F5');
                  }
                } else {
                  assertEqual(tile, T.FLOOR, 'Flat dungeon piece must sit on FLOOR');
                }
              } else {
                if (p.kind === 'd_lily') {
                  assertEqual(tile, T.WATER, 'Lily pad must sit on WATER');
                } else if (p.kind === 'd_boat') {
                  assertEqual(tile, T.WATER, 'Boat left tile must be WATER');
                  assertEqual(map.tiles[MapGen.idx(p.x + 1, p.y, map.width)], T.WATER, 'Boat right tile must be WATER');
                  assert(!itemKeys[(p.x + 1) + ',' + p.y], 'Boat right tile must not overlap item');
                } else {
                  assertEqual(tile, T.FLOOR, 'Marsh land piece ' + p.kind + ' must sit on FLOOR');
                  if (p.kind === 'd_mushrooms' || p.kind === 'd_lantern') {
                    var adjW =
                      map.tiles[MapGen.idx(p.x - 1, p.y, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x + 1, p.y, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x, p.y - 1, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x, p.y + 1, map.width)] === T.WALL;
                    assert(adjW, p.kind + ' must be beside reeds (WALL)');
                  } else if (p.kind === 'd_cattail') {
                    var adjWR =
                      map.tiles[MapGen.idx(p.x - 1, p.y, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x + 1, p.y, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x, p.y - 1, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x, p.y + 1, map.width)] === T.WALL ||
                      map.tiles[MapGen.idx(p.x - 1, p.y, map.width)] === T.WATER ||
                      map.tiles[MapGen.idx(p.x + 1, p.y, map.width)] === T.WATER ||
                      map.tiles[MapGen.idx(p.x, p.y - 1, map.width)] === T.WATER ||
                      map.tiles[MapGen.idx(p.x, p.y + 1, map.width)] === T.WATER;
                    assert(adjWR, 'd_cattail must be next to water or reeds');
                  }
                }
              }
            }

            if (floor <= 5) {
              var tCount = counts.d_torch || 0;
              assert(tCount >= 4 && tCount <= (floor === 5 ? 12 : 10), 'Torch count out of bounds on F' + floor + ': ' + tCount);
              // Verify torches are spaced >= 4 apart
              for (var t1 = 0; t1 < torches.length; t1++) {
                for (var t2 = t1 + 1; t2 < torches.length; t2++) {
                  var td = Math.abs(torches[t1].x - torches[t2].x) + Math.abs(torches[t1].y - torches[t2].y);
                  assert(td >= 4, 'Torches must be >= 4 tiles apart, got ' + td);
                }
              }
              var cellCount = (counts.d_cell || 0) + (counts.d_cell_bones || 0);
              assert(cellCount <= 8, 'Cell count bounded: ' + cellCount);
            } else {
              var boatCount = counts.d_boat || 0;
              assert(boatCount <= 2, 'At most 2 boats per marsh floor, got ' + boatCount);
              var lanCount = counts.d_lantern || 0;
              assert(lanCount >= 3 && lanCount <= 6, 'Marsh lantern count must be 3-6, got ' + lanCount + ' on F' + floor);
            }
          }
        }
      }
    },
    {
      name: 'Floor 9 flood invalidates land scenery dynamically without mutating cached placement',
      run: function () {
        var T = MapGen.TILE;
        var st = Engine.createGame('DECOR-FLOOD-9');
        st.floor = 9;
        st.areaIndex = 1;
        st.map = Engine.buildFloorForState(st, 9);
        var decor = Decor.getDecorForMap(st.map, 9, st.seed);
        var landPiece = null;
        for (var i = 0; i < decor.pieces.length; i++) {
          if (decor.pieces[i].layer !== 'water') {
            landPiece = decor.pieces[i];
            break;
          }
        }
        assert(landPiece !== null, 'Floor 9 must have at least one land piece');
        assertEqual(Decor.isPieceValidAt(landPiece, st.map), true, 'Land piece valid before flood');
        st.map.tiles[MapGen.idx(landPiece.x, landPiece.y, st.map.width)] = T.WATER;
        assertEqual(Decor.isPieceValidAt(landPiece, st.map), false, 'Land piece must vanish once tile floods to water');
      }
    },
    {
      name: 'Smooth outlines: pond, lake, L-shape, diagonal pair, island, unexplored neighbours, flood change, every marsh floor',
      run: function () {
        var T = MapGen.TILE;
        var W = 9;
        function grid(cells) {
          var g = makeGridMap(W, W, T.FLOOR);
          cells.forEach(function (c) { g.map.tiles[MapGen.idx(c[0], c[1], W)] = T.WATER; });
          return g;
        }
        function shapeOf(g, cache) {
          return (cache || Shoreline.createCache())('water', g.map, g.visible, function (i) {
            return g.map.tiles[i] === T.WATER;
          }, 0);
        }
        function box(loop) {
          var xs = loop.map(function (p) { return p.x; });
          var ys = loop.map(function (p) { return p.y; });
          return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)].map(Math.round).join();
        }
        // Even-odd test: is a point inside the outline?
        function inside(shape, x, y) {
          var hit = false;
          shape.loops.forEach(function (l) {
            for (var i = 0, j = l.length - 1; i < l.length; j = i++) {
              if ((l[i].y > y) !== (l[j].y > y) && x < ((l[j].x - l[i].x) * (y - l[i].y)) / (l[j].y - l[i].y) + l[i].x) hit = !hit;
            }
          });
          return hit;
        }

        // 1. One tile becomes a round pond of one tile
        var pond = shapeOf(grid([[3, 3]]));
        assertEqual(pond.loops.length, 1, 'Pond has one outline');
        assertEqual(box(pond.loops[0]), '144,144,192,192', 'Pond fills its tile');
        assert(inside(pond, 168, 168) && !inside(pond, 148, 148) && !inside(pond, 188, 188), 'Pond is round');

        // 2. Lake: big soft corners, straight sides reach the tile edge
        var lake = shapeOf(grid([[2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3]]));
        assertEqual(box(lake.loops[0]), '96,96,240,192', 'Lake keeps its size');
        assert(!inside(lake, 104, 104) && inside(lake, 168, 99), 'Lake rounds corners and keeps sides');

        // 3. L-shape: the inner corner is filled a little into the land tile
        var ell = shapeOf(grid([[2, 2], [3, 2], [2, 3]]));
        assert(inside(ell, 146, 146), 'Inner corner is softened');
        assert(!inside(ell, 170, 170), 'Land tile itself stays land');

        // 4. Diagonal tiles stay two separate ponds, since nobody can cross there
        assertEqual(shapeOf(grid([[2, 2], [3, 3]])).loops.length, 2, 'Diagonal pair stays separate');
        assertEqual(shapeOf(grid([[3, 2], [2, 3]])).loops.length, 2, 'Other diagonal pair stays separate');

        // 5. Island: outer and inner outline
        var ring = [];
        for (var y = 2; y < 5; y++) for (var x = 2; x < 5; x++) if (x !== 3 || y !== 3) ring.push([x, y]);
        var isle = shapeOf(grid(ring));
        assertEqual(isle.loops.length, 2, 'Island has its own outline');
        assert(!inside(isle, 168, 168) && inside(isle, 120, 168), 'Island is dry, ring is wet');

        // 6. Unexplored tiles look the same whatever they hold
        [T.FLOOR, T.WATER, T.WALL].forEach(function (hidden, n) {
          var g = grid([[3, 3]]);
          var hi = MapGen.idx(4, 3, W);
          g.visible[hi] = 0;
          g.map.explored[hi] = 0;
          g.map.tiles[hi] = hidden;
          var b = box(shapeOf(g).loops[0]);
          if (n === 0) ring.hiddenBox = b;
          assertEqual(b, ring.hiddenBox, 'Unexplored tile must not show in the outline');
        });

        // 7. Outline is reused until a flood changes the tiles, then rebuilt at once
        var cache = Shoreline.createCache();
        var g7 = grid([[3, 3]]);
        var first = shapeOf(g7, cache);
        assert(shapeOf(g7, cache) === first, 'Unchanged tiles reuse the outline');
        g7.map.tiles[MapGen.idx(4, 3, W)] = T.WATER;
        assertEqual(box(shapeOf(g7, cache).loops[0]), '144,144,240,192', 'Flood changes the outline');

        // 8. Real floors: every tile centre is on the correct side of the wavy outline
        for (var s = 0; s < 20; s++) {
          for (var f = 6; f <= 9; f++) {
            var gen = f === 9 ? Ferryman.generateFerrymanFloor : Marsh.generateMarshFloor;
            var map = gen(RNG.createRng('SHORE-' + s + '-' + f), f, { ownedGear: {}, spawnedGearIds: {} });
            map.explored.fill(1);
            [T.WATER, T.WALL].forEach(function (kind) {
              var sh = Shoreline.createCache()('k', map, null, function (i) { return map.tiles[i] === kind; }, 5);
              for (var i = 0; i < map.tiles.length; i++) {
                var cx = (i % map.width) * 48 + 24;
                var cy = Math.floor(i / map.width) * 48 + 24;
                if (inside(sh, cx, cy) !== (map.tiles[i] === kind)) {
                  throw new Error('SHORE-' + s + ' floor ' + f + ' kind ' + kind + ' tile ' + i + ' on the wrong side');
                }
              }
            });
          }
        }
      }
    },
    {
      name: 'Hunter 4-direction sprite selection, non-mixing overlays, hand defaults & directional render smoke',
      run: function () {
        function makeAvail(list) {
          var m = {};
          for (var i = 0; i < list.length; i++) m[list[i]] = true;
          return function (name) { return !!m[name]; };
        }

        // Direction mapping (left, right, up, down)
        assertEqual(Sprites.getHunterDirection({ dx: 1, dy: 0 }), 'side');
        assertEqual(Sprites.getHunterDirection({ dx: -1, dy: 0 }), 'side');
        assertEqual(Sprites.getHunterDirection({ dx: 0, dy: -1 }), 'up');
        assertEqual(Sprites.getHunterDirection({ dx: 0, dy: 1 }), 'down');

        var allGear = ['bog_boots', 'boarhide_vest', 'silver_medallion', 'salt_charm', 'whetstone_gloves', 'waders'];

        // With all new up/down sprites & some overlays present
        var availAll = makeAvail([
          'hunter',
          'hunter_up',
          'hunter_down',
          'hunter_boarhide_vest',
          'hunter_bog_boots',
          'hunter_whetstone_gloves',
          'hunter_up_boarhide_vest',
          'hunter_up_whetstone_gloves',
          'hunter_down_bog_boots',
          'hunter_down_salt_charm'
        ]);

        var poseR = Sprites.selectHunterPose({ dx: 1, dy: 0 }, allGear, availAll);
        assertEqual(poseR.spriteName, 'hunter', 'Right uses hunter');
        assertEqual(poseR.resolvedDir, 'side');
        assertEqual(
          JSON.stringify(poseR.overlays.beforeSword),
          JSON.stringify(['hunter_bog_boots', 'hunter_boarhide_vest']),
          'Side overlays preserve layer order and skip missing'
        );
        assertEqual(JSON.stringify(poseR.overlays.afterSword), JSON.stringify(['hunter_whetstone_gloves']));

        var poseL = Sprites.selectHunterPose({ dx: -1, dy: 0 }, allGear, availAll);
        assertEqual(poseL.spriteName, 'hunter', 'Left uses hunter');
        assertEqual(poseL.resolvedDir, 'side');

        var poseU = Sprites.selectHunterPose({ dx: 0, dy: -1 }, allGear, availAll);
        assertEqual(poseU.spriteName, 'hunter_up', 'Up uses hunter_up when present');
        assertEqual(poseU.resolvedDir, 'up');
        assertEqual(
          JSON.stringify(poseU.overlays.beforeSword),
          JSON.stringify(['hunter_up_boarhide_vest']),
          'Up overlays never mix side hunter_bog_boots; missing up overlays skipped silently'
        );
        assertEqual(JSON.stringify(poseU.overlays.afterSword), JSON.stringify(['hunter_up_whetstone_gloves']));

        var poseD = Sprites.selectHunterPose({ dx: 0, dy: 1 }, allGear, availAll);
        assertEqual(poseD.spriteName, 'hunter_down', 'Down uses hunter_down when present');
        assertEqual(poseD.resolvedDir, 'down');
        assertEqual(
          JSON.stringify(poseD.overlays.beforeSword),
          JSON.stringify(['hunter_down_bog_boots', 'hunter_down_salt_charm']),
          'Down overlays preserve layer order and skip missing'
        );
        assertEqual(JSON.stringify(poseD.overlays.afterSword), JSON.stringify([]), 'Missing hunter_down_whetstone_gloves skipped');

        // Without hunter_up / hunter_down: falls back cleanly to side hunter & side overlays (never mixes!)
        var availSideOnly = makeAvail(['hunter', 'hunter_boarhide_vest', 'hunter_up_boarhide_vest']);
        var poseUfb = Sprites.selectHunterPose({ dx: 0, dy: -1 }, allGear, availSideOnly);
        assertEqual(poseUfb.spriteName, 'hunter', 'Missing hunter_up falls back to side hunter');
        assertEqual(poseUfb.resolvedDir, 'side');
        assertEqual(
          JSON.stringify(poseUfb.overlays.beforeSword),
          JSON.stringify(['hunter_boarhide_vest']),
          'Side fallback uses side overlays only, never hunter_up_*'
        );

        var poseDfb = Sprites.selectHunterPose({ dx: 0, dy: 1 }, allGear, availSideOnly);
        assertEqual(poseDfb.spriteName, 'hunter', 'Missing hunter_down falls back to side hunter');
        assertEqual(poseDfb.resolvedDir, 'side');

        // Without any hunter sprite: null (canvas fallback uses requestedDir up/down/side)
        // Gauntlets take the shackles off in every direction, other gear keeps them on
        var always = function () { return true; };
        [['side', 'hunter'], ['up', 'hunter_up'], ['down', 'hunter_down']].forEach(function (v) {
          assertEqual(Sprites.selectHunterPose(v[0], [], always).spriteName, v[1], v[0] + ' starts shackled');
          assertEqual(Sprites.selectHunterPose(v[0], ['bog_boots'], always).spriteName, v[1], v[0] + ' boots keep shackles');
          assertEqual(Sprites.selectHunterPose(v[0], ['whetstone_gloves'], always).spriteName, v[1] + '_unchained', v[0] + ' gauntlets remove shackles');
        });

        var poseNone = Sprites.selectHunterPose({ dx: 0, dy: -1 }, allGear, makeAvail([]));
        assertEqual(poseNone.spriteName, null);
        assertEqual(poseNone.resolvedDir, 'up');

        // Hand positions: reads dirs.up.hands / dirs.down.hands when present, sensible defaults when missing
        var customData = {
          hands: { front: { x: 140, y: 150 }, back: { x: 30, y: 155 } },
          dirs: {
            up: { hands: { front: { x: 132, y: 142 }, back: { x: 38, y: 146 } } },
            down: { hands: { front: { x: 128, y: 158 }, back: { x: 40, y: 156 } } }
          }
        };
        var entry = { w: 165, h: 230, footX: 85, footY: 225, cssH: 76.5 };
        var upHands = Sprites.getHunterHands('up', entry, customData);
        assertEqual(upHands.front.x, 132);
        assertEqual(upHands.back.x, 38);
        var downHands = Sprites.getHunterHands('down', entry, customData);
        assertEqual(downHands.front.x, 128);
        assertEqual(downHands.back.y, 156);
        var defUpHands = Sprites.getHunterHands('up', entry, {});
        assert(defUpHands.front.x > entry.footX && defUpHands.back.x < entry.footX, 'Default up hands sensible');
        var defDownHands = Sprites.getHunterHands('down', entry, {});
        assert(defDownHands.front.x > entry.footX && defDownHands.back.x < entry.footX, 'Default down hands sensible');

        // Verify vertical attack/shoot/hurt/cast animations move strictly in facing direction
        var atkUp = Sprites.computeAttackTransform('hunter', 170, { dx: 0, dy: -1 });
        assertEqual(atkUp.dx, 0, 'Up attack must lunge straight up (dx === 0)');
        assert(atkUp.dy < 0, 'Up attack must lunge upward (dy < 0)');
        var atkDown = Sprites.computeAttackTransform('hunter', 170, { dx: 0, dy: 1 });
        assertEqual(atkDown.dx, 0, 'Down attack must lunge straight down (dx === 0)');
        assert(atkDown.dy > 0, 'Down attack must lunge downward (dy > 0)');
        var shootUp = Sprites.computeShootTransform(55, { dx: 0, dy: -1 });
        assertEqual(shootUp.dx, 0, 'Up shot must recoil straight vertically');
        assert(shootUp.dy > 0, 'Up shot must recoil downward');
        var shootDown = Sprites.computeShootTransform(55, { dx: 0, dy: 1 });
        assertEqual(shootDown.dx, 0, 'Down shot must recoil straight vertically');
        assert(shootDown.dy < 0, 'Down shot must recoil upward');

        // Headless renderer smoke test across all 4 directions, dungeon + marsh + floor 9, attack/shoot/cast/hurt
        var mockCanvas = makeMockCanvas();
        var renderer = Renderer.createRenderer(mockCanvas);
        var dirs = [
          { dx: 1, dy: 0 },
          { dx: -1, dy: 0 },
          { dx: 0, dy: -1 },
          { dx: 0, dy: 1 }
        ];
        var testFloors = [1, 5, 6, 9];
        for (var fi = 0; fi < testFloors.length; fi++) {
          var fl = testFloors[fi];
          var st = Engine.createGame('RENDER-DECOR-' + fl);
          if (fl > 1) {
            st.floor = fl;
            st.areaIndex = fl >= 6 ? 1 : 0;
            st.map = Engine.buildFloorForState(st, fl);
            st.player.x = st.map.startPos.x;
            st.player.y = st.map.startPos.y;
            Engine.recomputeFov(st);
          }
          st.player.gear = ['boarhide_vest', 'flint_ring', 'whetstone_gloves', 'bog_boots', 'beaked_mask', 'bog_lantern'];
          renderer.snapCamera(st);
          for (var di = 0; di < dirs.length; di++) {
            var d = dirs[di];
            st.player.facing = { dx: d.dx, dy: d.dy };
            renderer.spawnEvents(
              [
                { type: 'player_attack', x: st.player.x, y: st.player.y, dx: d.dx, dy: d.dy, blade: 'silver', oiled: true },
                { type: 'player_hit', x: st.player.x, y: st.player.y, fromX: st.player.x + d.dx, fromY: st.player.y + d.dy, amount: 4, kind: 'melee' },
                { type: 'fire_cone', originX: st.player.x, originY: st.player.y, dx: d.dx, dy: d.dy, tiles: [{ x: st.player.x + d.dx, y: st.player.y + d.dy }] }
              ],
              st
            );
            renderer.render(st, 1000 + di * 60, 'en', { showMinimap: true });
            renderer.spawnEvents(
              [{ type: 'player_shoot', x: st.player.x, y: st.player.y, dx: d.dx, dy: d.dy }],
              st
            );
            renderer.render(st, 1050 + di * 60, 'en', { showMinimap: true });
          }
        }
      }
    }
  ];

  function runAllTests() {
    var results = [];
    var passed = 0;
    var failed = 0;
    for (var i = 0; i < TESTS.length; i++) {
      var t = TESTS[i];
      var start = Date.now();
      try {
        t.run();
        passed++;
        results.push({ name: t.name, ok: true, ms: Date.now() - start });
      } catch (err) {
        failed++;
        results.push({
          name: t.name,
          ok: false,
          ms: Date.now() - start,
          error: err && err.message ? err.message : String(err)
        });
      }
    }
    return {
      total: TESTS.length,
      passed: passed,
      failed: failed,
      results: results
    };
  }

  NS.TestsDecor = {
    TESTS: TESTS,
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsDecor;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
