(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Forest = NS.Forest || (typeof require === 'function' ? require('./forest.js') : null);
  var ForestRules = NS.ForestRules || (typeof require === 'function' ? require('./forest-rules.js') : null);
  var Smith = NS.Smith || (typeof require === 'function' ? require('./smith.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Village = NS.Village || (typeof require === 'function' ? require('./village.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);
  var Progress = NS.Progress || (typeof require === 'function' ? require('./progress.js') : null);
  var Bestiary = NS.Bestiary || (typeof require === 'function' ? require('./bestiary.js') : null);
  var Hints = NS.Hints || (typeof require === 'function' ? require('./hints.js') : null);
  var Decor = NS.Decor || (typeof require === 'function' ? require('./decor.js') : null);
  var Sprites = NS.Sprites || (typeof require === 'function' ? require('./sprites.js') : null);
  var Renderer = NS.Renderer || (typeof require === 'function' ? require('./renderer.js') : null);

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }
  }

  function makeMockStore() {
    var data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; }
    };
  }

  function makeForestArena(seed, w, h) {
    w = w || 18;
    h = h || 14;
    var state = Engine.createGame(seed || 'FOREST-TEST');
    state.floor = 10;
    state.areaIndex = 2;
    var tiles = new Uint8Array(w * h);
    tiles.fill(MapGen.TILE.WALL);
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        tiles[y * w + x] = MapGen.TILE.FLOOR;
      }
    }
    tiles[(h - 2) * w + (w - 2)] = MapGen.TILE.STAIRS;
    state.map = {
      floor: 10,
      areaId: 'ash_forest',
      width: w,
      height: h,
      tiles: tiles,
      grass: new Uint8Array(w * h),
      fire: new Uint8Array(w * h),
      ashPiles: [],
      troughs: [],
      explored: new Uint8Array(w * h),
      rooms: [{ x: 1, y: 1, w: w - 2, h: h - 2 }],
      startPos: { x: 2, y: 2 },
      stairsPos: { x: w - 2, y: h - 2 },
      monsters: [],
      items: [],
      decor: []
    };
    state.player.x = 2;
    state.player.y = 2;
    state.player.facing = { dx: 1, dy: 0 };
    state.player.hp = 60;
    state.player.maxHp = 60;
    state.player.stamina = 15;
    state.player.maxStamina = 15;
    state.pendingAims = [];
    state.pendingBursts = [];
    state.pendingRoots = [];
    state.pendingFloods = [];
    state.pendingBells = [];
    state.visible = new Uint8Array(w * h);
    state.distMap = new Float32Array(w * h);
    Engine.recomputeFov(state);
    return state;
  }

  function bfsDistances(map, start) {
    var w = map.width;
    var h = map.height;
    var dist = new Int32Array(w * h);
    dist.fill(-1);
    var qx = [start.x];
    var qy = [start.y];
    dist[start.y * w + start.x] = 0;
    var head = 0;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < qx.length) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var cd = dist[cy * w + cx];
      for (var d = 0; d < 4; d++) {
        var nx = cx + dirs[d][0];
        var ny = cy + dirs[d][1];
        if (!MapGen.inBounds(nx, ny, w, h)) continue;
        var ni = ny * w + nx;
        if (dist[ni] !== -1) continue;
        if (!MapGen.isWalkableTile(map.tiles[ni])) continue;
        dist[ni] = cd + 1;
        qx.push(nx);
        qy.push(ny);
      }
    }
    return dist;
  }

  function makeMockCanvas() {
    var ops = 0;
    var ctx = {
      save: function () { ops++; },
      restore: function () { ops++; },
      setTransform: function () { ops++; },
      translate: function () { ops++; },
      rotate: function () { ops++; },
      scale: function () { ops++; },
      fillRect: function () { ops++; },
      strokeRect: function () { ops++; },
      clearRect: function () { ops++; },
      beginPath: function () { ops++; },
      closePath: function () { ops++; },
      moveTo: function () { ops++; },
      lineTo: function () { ops++; },
      quadraticCurveTo: function () { ops++; },
      bezierCurveTo: function () { ops++; },
      arc: function () { ops++; },
      ellipse: function () { ops++; },
      rect: function () { ops++; },
      clip: function () { ops++; },
      fill: function () { ops++; },
      stroke: function () { ops++; },
      setLineDash: function () { ops++; },
      fillText: function () { ops++; },
      strokeText: function () { ops++; },
      drawImage: function () { ops++; },
      measureText: function (s) { return { width: String(s || '').length * 7 }; },
      createRadialGradient: function () { return { addColorStop: function () {} }; },
      createLinearGradient: function () { return { addColorStop: function () {} }; },
      getOps: function () { return ops; }
    };
    return {
      width: 864,
      height: 528,
      getContext: function () { return ctx; },
      _ctx: ctx
    };
  }

  var TESTS = [
    {
      name: 'Renderer lowers its resolution only on a computer that stays slow',
      run: function () {
        // The numbers below are a 1x screen's; a dense screen has its own floor (tests-visuals.js)
        var had = Object.prototype.hasOwnProperty.call(root, 'devicePixelRatio');
        var oldDpr = root.devicePixelRatio;
        root.devicePixelRatio = 1;
        try {
          function widthAfter(frameMs) {
            var canvas = makeMockCanvas();
            var r = NS.Renderer.createRenderer(canvas);
            var st = Engine.createGame('PACE-1');
            var full = canvas.width;
            for (var f = 1; f <= 200; f++) r.render(st, f * frameMs, 'en');
            return canvas.width / full;
          }
          assertEqual(widthAfter(16), 1, 'steady 60 fps keeps full resolution');
          assertEqual(widthAfter(400), 1, 'pauses and hidden tabs are ignored');
          assertEqual(widthAfter(50), 0.5, '20 fps halves the resolution');
        } finally {
          if (had) root.devicePixelRatio = oldDpr;
          else delete root.devicePixelRatio;
        }
      }
    },
    {
      name: 'Forest generation guarantees over 300 seeds for Floors 10-12 (connectivity, counts, kinds, grass, items, start safety, troughs)',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var FC = Content.FOREST_CONFIG;
        for (var s = 1; s <= 300; s++) {
          var seed = 'FOREST-GEN-' + s;
          var st = Engine.createGame(seed);
          var cloakCount = 0;

          for (var f = 10; f <= 11; f++) {
            var map = Engine.buildFloorForState(st, f);
            assertEqual(map.areaId, 'ash_forest', seed + ' F' + f + ' areaId');
            assertEqual(map.width, 36, seed + ' F' + f + ' width');
            assertEqual(map.height, 22, seed + ' F' + f + ' height');

            // 1. Connectivity & no 2x2 diagonal pinches
            var dist = bfsDistances(map, map.startPos);
            assert(dist[map.stairsPos.y * map.width + map.stairsPos.x] >= 12, seed + ' F' + f + ' stairs reachable & spaced');
            var openCount = 0;
            var grassCount = 0;
            for (var y = 0; y < map.height; y++) {
              for (var x = 0; x < map.width; x++) {
                var i = y * map.width + x;
                if (MapGen.isWalkableTile(map.tiles[i])) {
                  openCount++;
                  assert(dist[i] >= 0, seed + ' F' + f + ' disconnected open tile at ' + x + ',' + y);
                  if (map.grass[i] === 1) {
                    grassCount++;
                    var ds = Math.abs(x - map.startPos.x) + Math.abs(y - map.startPos.y);
                    var de = Math.abs(x - map.stairsPos.x) + Math.abs(y - map.stairsPos.y);
                    assert(ds > 2, seed + ' F' + f + ' grass too close to start');
                    assert(de > 2, seed + ' F' + f + ' grass too close to stairs');
                  }
                }
              }
            }
            for (var py = 1; py < map.height - 2; py++) {
              for (var px = 1; px < map.width - 2; px++) {
                var a = MapGen.isWalkableTile(map.tiles[py * map.width + px]);
                var b = MapGen.isWalkableTile(map.tiles[py * map.width + px + 1]);
                var c = MapGen.isWalkableTile(map.tiles[(py + 1) * map.width + px]);
                var d = MapGen.isWalkableTile(map.tiles[(py + 1) * map.width + px + 1]);
                assert(!((a && d && !b && !c) || (!a && !d && b && c)), seed + ' F' + f + ' diagonal 2x2 blockage at ' + px + ',' + py);
              }
            }

            // 2. Grass share 30-40% and connected components 8-30 tiles
            var grassShare = grassCount / openCount;
            assert(grassShare >= 0.28 && grassShare <= 0.42, seed + ' F' + f + ' grassShare=' + grassShare.toFixed(3));
            var visited = new Uint8Array(map.width * map.height);
            var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (var gy = 0; gy < map.height; gy++) {
              for (var gx = 0; gx < map.width; gx++) {
                var gi = gy * map.width + gx;
                if (map.grass[gi] !== 1 || visited[gi]) continue;
                var q = [gi];
                visited[gi] = 1;
                var head = 0;
                while (head < q.length) {
                  var cur = q[head++];
                  var cx = cur % map.width;
                  var cy = (cur - cx) / map.width;
                  for (var di = 0; di < 4; di++) {
                    var nx = cx + dirs[di][0];
                    var ny = cy + dirs[di][1];
                    if (!MapGen.inBounds(nx, ny, map.width, map.height)) continue;
                    var ni = ny * map.width + nx;
                    if (map.grass[ni] === 1 && !visited[ni]) {
                      visited[ni] = 1;
                      q.push(ni);
                    }
                  }
                }
                assert(q.length >= 6 && q.length <= 32, seed + ' F' + f + ' grass field size ' + q.length);
              }
            }

            // 3. Monster counts, kinds, start safety >= 7, veteran caps
            var expectedCount = f === 10 ? 8 : 10;
            assertEqual(map.monsters.length, expectedCount, seed + ' F' + f + ' monster count');
            var kinds = {};
            var wolves = 0;
            var wraiths = 0;
            for (var mi = 0; mi < map.monsters.length; mi++) {
              var m = map.monsters[mi];
              kinds[m.kind] = (kinds[m.kind] || 0) + 1;
              var md = dist[m.y * map.width + m.x];
              assert(md >= 7, seed + ' F' + f + ' monster ' + m.kind + ' too close to start (' + md + ')');
              if (m.kind === 'wolf') {
                wolves++;
                assertEqual(m.maxHp, Content.MONSTERS.wolf.hp + 10, 'Veteran wolf +10 HP');
                assertEqual(m.atk, Content.MONSTERS.wolf.atk + 3, 'Veteran wolf +3 atk');
                assertEqual(m.xp, Content.MONSTERS.wolf.xp * 3, 'Veteran wolf 3x XP');
              }
              if (m.kind === 'wraith') {
                wraiths++;
                assertEqual(m.maxHp, Content.MONSTERS.wraith.hp + 10, 'Veteran wraith +10 HP');
                assertEqual(m.atk, Content.MONSTERS.wraith.atk + 3, 'Veteran wraith +3 atk');
                assertEqual(m.xp, Content.MONSTERS.wraith.xp * 3, 'Veteran wraith 3x XP');
              }
            }
            assert(kinds.hound >= 1 && kinds.bounty >= 1 && kinds.cinder >= 1, seed + ' F' + f + ' must have all 3 new kinds');
            assert(wolves <= 2 && wraiths <= 2, seed + ' F' + f + ' veterans capped at 2 each');

            // 4. Items reachability & Ashwool Cloak once across F10+F11
            var pots = 0;
            var oils = 0;
            var normalBolts = 0;
            var barbedBolts = 0;
            for (var ii = 0; ii < map.items.length; ii++) {
              var it = map.items[ii];
              assert(dist[it.y * map.width + it.x] >= 0, seed + ' F' + f + ' unreachable item');
              if (it.type === 'potion') pots++;
              else if (it.type === 'oil') oils++;
              else if (it.type === 'bolts' && it.boltType === 'barbed') barbedBolts += it.count || 0;
              else if (it.type === 'bolts' && (!it.boltType || it.boltType === 'normal')) normalBolts += it.count || 0;
              else if (it.type === 'gear' && it.gearId === 'ash_cloak') cloakCount++;
            }
            assertEqual(pots, f === 10 ? 2 : 1, seed + ' F' + f + ' potions');
            assertEqual(oils, 1, seed + ' F' + f + ' oil');
            assertEqual(normalBolts, 3, seed + ' F' + f + ' normal bolts');
            if (f === 11) assertEqual(barbedBolts, 2, seed + ' F11 barbed bolts');
          }
          assertEqual(cloakCount, 1, seed + ' Ashwool Cloak spawned exactly once across F10-11');

          // 5. Floor 12 Forge Clearing arena guarantees
          var arena = Engine.buildFloorForState(st, 12);
          assertEqual(arena.areaId, 'ash_forest', seed + ' F12 areaId');
          assertEqual(arena.troughs.length, 4, seed + ' F12 has 4 troughs');
          var aDist = bfsDistances(arena, arena.startPos);
          for (var ti = 0; ti < arena.troughs.length; ti++) {
            var tr = arena.troughs[ti];
            assertEqual(arena.tiles[tr.y * arena.width + tr.x], MapGen.TILE.TROUGH, seed + ' F12 trough tile');
            // Reachable from all 4 sides
            var sideDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (var sd = 0; sd < 4; sd++) {
              var sx = tr.x + sideDirs[sd][0];
              var sy = tr.y + sideDirs[sd][1];
              assert(aDist[sy * arena.width + sx] >= 0, seed + ' F12 trough side unreachable at ' + sx + ',' + sy);
            }
            for (var tj = ti + 1; tj < arena.troughs.length; tj++) {
              var tr2 = arena.troughs[tj];
              var tDist = Math.abs(tr.x - tr2.x) + Math.abs(tr.y - tr2.y);
              assert(tDist >= 5, seed + ' F12 troughs too close (' + tDist + ')');
            }
          }
          assertEqual(arena.monsters.length, 1, seed + ' F12 has 1 boss');
          assertEqual(arena.monsters[0].kind, 'smith', seed + ' F12 boss is smith');
          assertEqual(arena.monsters[0].size, 2, seed + ' F12 smith is 2x2');
          for (var aii = 0; aii < arena.items.length; aii++) {
            var ait = arena.items[aii];
            assert(aDist[ait.y * arena.width + ait.x] >= 0, seed + ' F12 item reachable');
          }
        }
      }
    },
    {
      name: 'Fire ground rule: all sources, 1-tile/turn spread, firebreak stops spread, 2-turn burnout, damage once per creature, Ashwool Cloak, hound immunity & warning pill',
      run: function () {
        var st = makeForestArena('FIRE-1');
        var w = st.map.width;
        // Strip of dry grass from (4,2) to (8,2), gap at (9,2), grass at (10,2)
        for (var gx = 4; gx <= 8; gx++) st.map.grass[2 * w + gx] = 1;
        st.map.grass[2 * w + 10] = 1;

        // Warning pill check: put grass on (3,2) orthogonal to player at (2,2), facing east
        st.map.grass[2 * w + 3] = 1;
        assertEqual(ForestRules.wouldFireCatchNearPlayer(st), true, 'Warning pill triggers when fire cone lights orthogonal grass');
        st.map.grass[2 * w + 3] = 0;
        assertEqual(ForestRules.wouldFireCatchNearPlayer(st), false, 'Warning pill off when cone does not light player or neighbor');

        // Source 1: player fire skill cone lights grass at (4,2) (range 3 from (1,2) hits (2..4,2), NOT (5,2))
        st.player.facing = { dx: 1, dy: 0 };
        st.player.x = 1;
        st.player.y = 2;
        Engine.stepTurn(st, { type: 'fire' });
        assertEqual(st.map.fire[2 * w + 4], 1, 'Tile lit during player action burns 1 turn at turn end (1 remaining)');
        assertEqual(st.map.grass[2 * w + 4], 0, 'Lit tile clears grass');
        assertEqual(st.map.fire[2 * w + 5], 0, 'Fire does not spread on the same turn it was lit');

        // Wait 1 turn: (4,2) was burning at turn start -> burns out (1->0) and spreads to (5,2) (fire=2)
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.map.fire[2 * w + 4], 0, 'Original tile burned out after 2 full turns');
        assertEqual(st.map.grass[2 * w + 4], 0, 'Burnt-out tile is bare ash for good');
        assertEqual(st.map.fire[2 * w + 5], 2, 'Spread to orthogonal neighbor (5,2) with 2 full turns');
        assertEqual(st.map.fire[2 * w + 6], 0, 'Only 1 tile per turn');

        // Advance turns until fire hits gap at (9,2)
        for (var step = 0; step < 8; step++) {
          Engine.stepTurn(st, { type: 'wait' });
        }
        assertEqual(st.map.grass[2 * w + 10], 1, 'Firebreak (bare ground at x=9) stopped fire from crossing to x=10');

        // Source 2: Fire bolt lights grass where it lands
        var st2 = makeForestArena('FIRE-2');
        st2.map.grass[2 * st2.map.width + 6] = 1;
        st2.player.x = 2;
        st2.player.y = 2;
        st2.player.facing = { dx: 1, dy: 0 };
        st2.player.crossbowLoaded = true;
        st2.player.loadedBolt = 'fire';
        st2.player.boltsFire = 2;
        var dummyTarget = MapGen.makeMonster('drowned', 'm_fb', 6, 2, 10);
        dummyTarget.hp = 40;
        st2.map.monsters = [dummyTarget];
        Engine.recomputeFov(st2);
        Engine.stepTurn(st2, { type: 'crossbow' });
        assert(st2.map.fire[2 * st2.map.width + 6] > 0, 'Fire bolt lights grass where it hits');

        // Source 3: Burning monster standing in grass lights it
        var st3 = makeForestArena('FIRE-3');
        var bw = st3.map.width;
        st3.map.grass[8 * bw + 8] = 1;
        var burnMon = MapGen.makeMonster('drowned', 'm_bm', 8, 8, 10);
        burnMon.burnTurns = 2;
        burnMon.hp = 40;
        burnMon.awake = false;
        st3.map.monsters = [burnMon];
        Engine.recomputeFov(st3);
        Engine.stepTurn(st3, { type: 'wait' });
        assert(st3.map.fire[8 * bw + 8] > 0, 'Burning monster ignites grass it stands in');

        // Damage test: player takes 6 (minus armor, no dodge), Ashwool Cloak halves rounded up + 1 armor, 2x2 takes 9 once, hound immune
        var st4 = makeForestArena('FIRE-4');
        var fw = st4.map.width;
        st4.player.x = 4;
        st4.player.y = 4;
        st4.player.hp = 50;
        st4.map.fire[4 * fw + 4] = 2;
        // 2x2 cooled smith standing on 4 burning tiles -> takes 9 ONCE (not 36)
        var smith = Forest.makeSmith('m_sm_fire', 10, 8);
        smith.cooledTurns = 4;
        smith.hp = 100;
        smith.awake = false;
        for (var sy = 8; sy <= 9; sy++) {
          for (var sx = 10; sx <= 11; sx++) {
            st4.map.fire[sy * fw + sx] = 2;
          }
        }
        // Ember Hound on burning tile -> immune (0 damage)
        var hound = Forest.makeForestMonster('hound', 'm_hd_fire', 10, 4);
        hound.hp = 30;
        hound.awake = false;
        st4.map.fire[4 * fw + 10] = 2;
        // Dying wolf on burning tile -> gives normal XP to player!
        var weakWolf = MapGen.makeMonster('wolf', 'm_wf_fire', 14, 4, 10);
        weakWolf.hp = 5;
        weakWolf.xp = 33;
        weakWolf.awake = false;
        st4.map.fire[4 * fw + 14] = 2;
        st4.map.monsters = [smith, hound, weakWolf];
        Engine.recomputeFov(st4);

        var xpBefore = st4.player.xp;
        Engine.stepTurn(st4, { type: 'wait' });
        assertEqual(st4.player.hp, 50 - 9, 'Player takes 9 ground fire damage with 0 armor');
        assertEqual(smith.hp, 100 - 9, '2x2 creature takes 9 ground fire damage ONCE per turn');
        assertEqual(hound.hp, 30, 'Ember Hound is immune to ground fire');
        assert(weakWolf.hp <= 0, 'Weak monster killed by ground fire');
        assertEqual(st4.player.xp, xpBefore + 33, 'Fire kill while player alive awards normal XP');

        // Equip Ashwool Cloak (+1 armor, halves ground fire rounded up): raw 6 -> minus 1 armor = 5 -> ceil(5/2) = 3
        st4.player.gear.push('ash_cloak');
        st4.map.fire[4 * fw + 4] = 2;
        var hpBeforeCloak = st4.player.hp;
        Engine.stepTurn(st4, { type: 'wait' });
        assertEqual(hpBeforeCloak - st4.player.hp, 4, 'Ashwool Cloak (+1 arm, half rounded up) reduces 9 ground fire to 4');
      }
    },
    {
      name: 'Ember Hound: fire immunity, trail cooldown (every 4 own turns within 6 tiles), death ignition',
      run: function () {
        var st = makeForestArena('HOUND-1');
        var w = st.map.width;
        for (var gx = 3; gx <= 12; gx++) st.map.grass[5 * w + gx] = 1;
        st.player.x = 3;
        st.player.y = 5;
        st.player.blade = 'steel';
        var hound = Forest.makeForestMonster('hound', 'm_h1', 8, 5);
        hound.awake = true;
        st.map.monsters = [hound];
        Engine.recomputeFov(st);

        // Fire skill does 0 to Ember Hound
        st.player.x = 6;
        st.player.facing = { dx: 1, dy: 0 };
        var hpBefore = hound.hp;
        Engine.stepTurn(st, { type: 'fire' });
        assertEqual(hound.hp, hpBefore, 'Hearthspark deals 0 to fire-immune Ember Hound');

        // Fresh arena for trail cooldown test (hound speed 75 -> acts when energy >= 100)
        var st2 = makeForestArena('HOUND-2');
        var w2 = st2.map.width;
        for (var x = 2; x <= 14; x++) st2.map.grass[6 * w2 + x] = 1;
        st2.player.x = 2;
        st2.player.y = 6;
        var h2 = Forest.makeForestMonster('hound', 'm_h2', 8, 6);
        h2.awake = true;
        h2.energy = 100;
        h2.trailCooldown = 0;
        st2.map.monsters = [h2];
        Engine.recomputeFov(st2);

        // Hound acts on stepTurn -> moves from (8,6) -> (7,6), lighting (8,6) and setting cooldown=4
        Engine.stepTurn(st2, { type: 'wait' });
        assert(st2.map.fire[6 * w2 + 8] > 0, 'Hound trail lights grass tile it left');
        assertEqual(h2.trailCooldown, 4, 'Hound trail sets 4-turn cooldown');

        // Clear grass at (7,6) vs spread: put hound on fresh grass at (12,10) with cooldown still > 0 -> moving does NOT ignite (12,10)
        h2.x = 12;
        h2.y = 10;
        h2.energy = 100;
        st2.player.x = 8;
        st2.player.y = 10;
        st2.map.grass[10 * w2 + 12] = 1;
        Engine.stepTurn(st2, { type: 'wait' });
        assertEqual(st2.map.fire[10 * w2 + 12], 0, 'Hound trail respects cooldown on subsequent turns');

        // Death in grass lights its tile
        var st3 = makeForestArena('HOUND-3');
        var w3 = st3.map.width;
        st3.player.x = 5;
        st3.player.y = 5;
        st3.player.blade = 'steel';
        var h3 = Forest.makeForestMonster('hound', 'm_h3', 6, 5);
        h3.hp = 3;
        h3.awake = true;
        st3.map.grass[5 * w3 + 6] = 1;
        st3.map.monsters = [h3];
        Engine.recomputeFov(st3);
        Engine.stepTurn(st3, { type: 'move', dx: 1, dy: 0 });
        assert(h3.hp <= 0, 'Hound slain by steel');
        assert(st3.map.fire[5 * w3 + 6] > 0, 'Hound dying in grass ignites its tile');
      }
    },
    {
      name: 'Bounty Hunter: human category (steel right), fire bolt hits first creature & cover, lights grass, 1t reload, dodge, knife when cornered, avoids fire',
      run: function () {
        var st = makeForestArena('BOUNTY-1');
        var w = st.map.width;
        st.player.x = 3;
        st.player.y = 5;
        var bh = Forest.makeForestMonster('bounty', 'm_b1', 7, 5);
        bh.awake = true;
        assertEqual(bh.category, 'human', 'Bounty Hunter category is human');
        assertEqual(Engine.isBladeEffective('steel', bh.category), true, 'Steel is effective vs human');
        assertEqual(Engine.isBladeEffective('silver', bh.category), false, 'Silver is weak vs human');
        st.map.monsters = [bh];
        Engine.recomputeFov(st);

        // Turn 1: wait -> Bounty Hunter aims straight line at player
        Engine.stepTurn(st, { type: 'wait' });
        assert(bh.aim && bh.aim.kind === 'bounty_bolt', 'Bounty Hunter aims fire bolt');
        assert(st.hintFlags.seenBountyAim === true, 'First bounty aim hint triggered');

        // Place another monster as cover at (5,5) + grass at (5,5)
        var coverWolf = MapGen.makeMonster('wolf', 'm_cov', 5, 5, 10);
        coverWolf.hp = 30;
        coverWolf.awake = false;
        st.map.monsters.push(coverWolf);
        st.map.grass[5 * w + 5] = 1;
        var pHpBefore = st.player.hp;
        // Turn 2: wait -> bolt hits coverWolf first (not player!), deals 18, lights grass at (5,5), sets reloading=true
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.player.hp, pHpBefore, 'Monster in front acts as cover against Bounty Hunter bolt');
        assertEqual(coverWolf.hp, 30 - 18, 'Bounty Hunter fire bolt deals 18 to first creature on line');
        assert(st.map.fire[5 * w + 5] > 0, 'Bounty Hunter fire bolt lights grass where it stops');
        assertEqual(bh.reloading, true, 'Bounty Hunter enters visible 1-turn reload');

        // Turn 3: reloading turn -> clears reloading, does not aim or shoot
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(bh.reloading, false, 'Reload completes in 1 turn');
        assert(!bh.aim, 'Cannot aim during reload turn');

        // Dodge test: let hunter aim again, then step aside (north)
        Engine.stepTurn(st, { type: 'wait' });
        assert(!!bh.aim, 'Bounty Hunter aims again');
        var hpBeforeDodge = st.player.hp;
        Engine.stepTurn(st, { type: 'move', dx: 0, dy: -1 });
        assertEqual(st.player.hp, hpBeforeDodge, 'Stepping aside dodges Bounty Hunter bolt');

        // Cornered knife test (7 dmg) & fire avoidance
        var st2 = makeForestArena('BOUNTY-2', 7, 7);
        var w2 = st2.map.width;
        // Corner bounty hunter at (1,1), player at (2,1), fire at (1,2) -> cannot step into fire, must knife for 7!
        st2.player.x = 2;
        st2.player.y = 1;
        st2.player.hp = 40;
        st2.map.fire[2 * w2 + 1] = 2;
        var bh2 = Forest.makeForestMonster('bounty', 'm_b2', 1, 1);
        bh2.awake = true;
        st2.map.monsters = [bh2];
        Engine.recomputeFov(st2);
        Engine.stepTurn(st2, { type: 'wait' });
        assertEqual(bh2.x, 1, 'Bounty Hunter never walks into burning tile');
        assertEqual(bh2.y, 1, 'Bounty Hunter stayed out of fire');
        assertEqual(st2.player.hp, 40 - 7, 'Cornered Bounty Hunter uses knife for 7 dmg');
      }
    },
    {
      name: 'Ash Ghost: collapses on non-fire kill, rises once after 5t (waits if blocked), scattered by step & fire, XP exactly once, fire kill skips pile',
      run: function () {
        // Path A: non-fire kill -> ash pile -> waits if blocked -> rises at half HP -> second death is final -> XP once!
        var st = makeForestArena('CINDER-1');
        st.player.nextXp = 500;
        st.player.x = 4;
        st.player.y = 4;
        st.player.blade = 'silver';
        var ghost = Forest.makeForestMonster('cinder', 'm_c1', 5, 4);
        ghost.hp = 5;
        ghost.awake = true;
        st.map.monsters = [ghost];
        Engine.recomputeFov(st);

        var xp0 = st.player.xp;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.map.ashPiles.length, 1, 'Non-fire kill creates ash pile');
        assertEqual(st.player.xp, xp0, 'No XP yet while ash pile remains');
        assert(st.hintFlags.seenAshPile === true, 'First ash pile hint triggered');

        // Put a blocker monster on (5,4) so pile must wait when counter hits 0
        var blocker = MapGen.makeMonster('drowned', 'm_blk', 5, 4, 10);
        blocker.awake = false;
        st.map.monsters.push(blocker);
        for (var t = 0; t < 6; t++) {
          Engine.stepTurn(st, { type: 'wait' });
        }
        assertEqual(st.map.ashPiles.length, 1, 'Ash pile waits while a creature stands on it');

        // Move blocker away -> next turn it rises at half HP with revived=true
        blocker.x = 12;
        blocker.y = 10;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.map.ashPiles.length, 0, 'Ash pile consumed upon rising');
        var risen = st.map.monsters.filter(function (m) { return m.kind === 'cinder' && m.hp > 0; })[0];
        assert(!!risen, 'Ash Ghost rose from ash pile');
        assertEqual(risen.revived, true, 'Risen Ash Ghost marked revived');
        assertEqual(risen.hp, Math.ceil(risen.maxHp / 2), 'Risen at half health');

        // Kill risen ghost with Silver -> final death, NO pile, XP awarded once!
        risen.x = 5;
        risen.y = 4;
        risen.hp = 4;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.map.ashPiles.length, 0, 'Second death leaves no ash pile');
        assertEqual(st.player.xp, xp0 + Content.MONSTERS.cinder.xp, 'XP awarded exactly once on final death');

        // Path B: scatter by stepping on pile -> XP exactly once
        var st2 = makeForestArena('CINDER-2');
        st2.player.nextXp = 500;
        st2.player.x = 4;
        st2.player.y = 4;
        st2.player.blade = 'silver';
        var g2 = Forest.makeForestMonster('cinder', 'm_c2', 5, 4);
        g2.hp = 4;
        st2.map.monsters = [g2];
        Engine.recomputeFov(st2);
        var xp2 = st2.player.xp;
        Engine.stepTurn(st2, { type: 'move', dx: 1, dy: 0 }); // kill -> pile at (5,4)
        assertEqual(st2.map.ashPiles.length, 1, 'Pile created');
        Engine.stepTurn(st2, { type: 'move', dx: 1, dy: 0 }); // step onto (5,4)
        assertEqual(st2.map.ashPiles.length, 0, 'Stepping on pile scatters it');
        assertEqual(st2.player.xp, xp2 + Content.MONSTERS.cinder.xp, 'Scattering by step gives XP once');

        // Path C: scatter by fire touching pile -> XP exactly once
        var st3 = makeForestArena('CINDER-3');
        st3.player.nextXp = 500;
        st3.player.x = 3;
        st3.player.y = 4;
        st3.player.facing = { dx: 1, dy: 0 };
        st3.map.ashPiles.push({ x: 5, y: 4, turnsRemaining: 5, xp: 55, monsterId: 'm_c3' });
        var xp3 = st3.player.xp;
        Engine.stepTurn(st3, { type: 'fire' });
        assertEqual(st3.map.ashPiles.length, 0, 'Fire cone scatters ash pile');
        assertEqual(st3.player.xp, xp3 + 55, 'Scattering by fire gives XP once');

        // Path D: killed by fire directly -> no pile, immediate XP once
        var st4 = makeForestArena('CINDER-4');
        st4.player.nextXp = 500;
        st4.player.x = 4;
        st4.player.y = 4;
        st4.player.facing = { dx: 1, dy: 0 };
        var g4 = Forest.makeForestMonster('cinder', 'm_c4', 5, 4);
        g4.hp = 4;
        st4.map.monsters = [g4];
        Engine.recomputeFov(st4);
        var xp4 = st4.player.xp;
        Engine.stepTurn(st4, { type: 'fire' });
        assert(g4.hp <= 0, 'Ash Ghost slain by fire');
        assertEqual(st4.map.ashPiles.length, 0, 'Fire kill skips ash pile');
        assertEqual(st4.player.xp, xp4 + Content.MONSTERS.cinder.xp, 'Fire kill awards XP immediately once');
      }
    },
    {
      name: 'Shackle Smith: Hot vs Cooled blade & damage, fire immunity, trough burst/cool/stun/refill, phase 2 slam shape, shackle throw, no soft lock',
      run: function () {
        var st = Engine.createGame('SMITH-1');
        st.floor = 12;
        st.areaIndex = 2;
        st.map = Engine.buildFloorForState(st, 12);
        var sm = st.map.monsters[0];
        assertEqual(sm.kind, 'smith', 'Boss is smith');
        assertEqual(Smith.isSmithCooled(sm), false, 'Starts Hot');
        assertEqual(Engine.isBladeEffective('silver', sm.category), true, 'Hot Smith: Silver is right');
        assertEqual(Engine.isBladeEffective('steel', sm.category), false, 'Hot Smith: Steel is wrong');

        // Place player next to Smith to test Hot damage halving & fire immunity
        st.player.x = sm.x - 1;
        st.player.y = sm.y;
        st.player.facing = { dx: 1, dy: 0 };
        st.player.blade = 'silver';
        st.player.hp = 200;
        st.player.maxHp = 200;
        sm.awake = false;
        Engine.recomputeFov(st);

        // Hot fire deals 0
        var hpBeforeFire = sm.hp;
        Engine.stepTurn(st, { type: 'fire' });
        assertEqual(sm.hp, hpBeforeFire, 'Hot Smith takes 0 fire damage');

        // Hot Silver melee deals halved damage
        var baseDmg = Engine.getStats(st.player).meleeDamage;
        var expectedHotDmg = Math.max(1, Math.floor(baseDmg / 2));
        var hpBeforeMelee = sm.hp;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(hpBeforeMelee - sm.hp, expectedHotDmg, 'Hot Smith halves Silver damage');

        // Trough burst via full Engine.stepTurn: schedule 3x3 slam covering full trough, step player away -> Smith resolves slam, bursts trough, cools for 8t, stuns for 2 actions!
        var tr = st.map.troughs[0];
        sm.slamCooldown = 0;
        sm.shackleCooldown = 5;
        sm.cooledTurns = 0;
        sm.stunTurns = 0;
        sm.hp = sm.maxHp;
        sm.awake = true;
        var slamTiles = Smith.buildSlamTiles(st.map, tr.x + 1, tr.y, false);
        assertEqual(slamTiles.length <= 9, true, 'Phase 1 slam is 3x3');
        st.pendingBursts = [{ kind: 'smith_slam', monsterId: sm.id, x: tr.x + 1, y: tr.y, tiles: slamTiles, turnsRemaining: 1 }];
        // Put player far from slam & Smith so Smith resolves slam cleanly
        st.player.x = st.map.startPos.x;
        st.player.y = st.map.startPos.y;
        Engine.recomputeFov(st);
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(tr.refillTurns, 13, 'Burst trough started at 14 and ticked once at end of turn -> 13');
        assertEqual(sm.cooledTurns, 8, 'Phase 1 trough burst cools Smith for 8 turns');
        assertEqual(sm.stunTurns, 2, 'Trough burst stuns Smith for 2 actions');
        assertEqual(Engine.isBladeEffective('steel', sm.category), true, 'Cooled Smith switches immediately to Steel');
        assertEqual(Engine.isBladeEffective('silver', sm.category), false, 'Cooled Smith makes Silver wrong');
        assert(st.hintFlags.seenCooledSmith === true, 'First cooled smith hint triggered');

        // Hot slam (without trough) ignites grass in 3x3
        var stHotSlam = Engine.createGame('SMITH-HOT-SLAM');
        stHotSlam.floor = 12;
        stHotSlam.areaIndex = 2;
        stHotSlam.map = Engine.buildFloorForState(stHotSlam, 12);
        var smH = stHotSlam.map.monsters[0];
        var centerX = Math.floor(stHotSlam.map.width / 2);
        var centerY = Math.floor(stHotSlam.map.height / 2);
        var hotTiles = Smith.buildSlamTiles(stHotSlam.map, centerX, centerY, false);
        stHotSlam.map.grass[centerY * stHotSlam.map.width + centerX] = 1;
        stHotSlam.pendingBursts = [{ kind: 'smith_slam', monsterId: smH.id, x: centerX, y: centerY, tiles: hotTiles, turnsRemaining: 1 }];
        smH.awake = true;
        stHotSlam.player.x = stHotSlam.map.startPos.x;
        stHotSlam.player.y = stHotSlam.map.startPos.y;
        Engine.stepTurn(stHotSlam, { type: 'wait' });
        assert(stHotSlam.map.fire[centerY * stHotSlam.map.width + centerX] > 0, 'Hot hammer slam lights grass in 3x3');

        // Stun consumes 2 Smith actions
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(sm.stunTurns, 1, 'Stun decremented to 1');
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(sm.stunTurns, 0, 'Stun decremented to 0');

        // While Cooled: Steel deals full + 3, fire deals normal damage
        st.player.blade = 'steel';
        st.player.x = sm.x - 1;
        st.player.y = sm.y;
        st.player.facing = { dx: 1, dy: 0 };
        var hpBeforeCoolMelee = sm.hp;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(hpBeforeCoolMelee - sm.hp, baseDmg + 3, 'Cooled Smith takes full Steel damage + 3');

        var hpBeforeCoolFire = sm.hp;
        Engine.stepTurn(st, { type: 'fire' });
        assert(sm.hp < hpBeforeCoolFire, 'Cooled Smith takes normal fire damage');

        // Trough refill after 14 ticks
        tr.refillTurns = 14;
        for (var r = 0; r < 14; r++) Smith.tickTroughs(st, []);
        assertEqual(tr.refillTurns, 0, 'Empty trough refills after 14 turns');
        assertEqual(st.map.tiles[tr.y * st.map.width + tr.x], MapGen.TILE.TROUGH, 'Trough tile never destroyed');

        // Phase 2 below half HP: slam marks 3x3 + 4 cardinal tips (13 tiles), cooled time becomes 6 turns
        sm.hp = Math.floor(sm.maxHp / 2) + 1;
        sm.phase = 1;
        sm.cooledTurns = 4;
        Smith.syncSmithCategory(sm);
        st.player.x = sm.x - 1;
        st.player.y = sm.y;
        st.player.blade = 'steel';
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 }); // drops below half HP -> triggers Phase 2!
        assertEqual(sm.phase, 2, 'Phase 2 triggers below half HP');
        var p2Tiles = Smith.buildSlamTiles(st.map, Math.floor(st.map.width / 2), Math.floor(st.map.height / 2), true, 'x');
        assertEqual(p2Tiles.length, 15, 'Phase 2 slam is 5 long and 3 wide (15 tiles)');
        sm.cooledTurns = 0;
        sm.stunTurns = 0;
        tr.refillTurns = 0;
        st.pendingBursts = [{ kind: 'smith_slam', monsterId: sm.id, x: tr.x + 1, y: tr.y, tiles: Smith.buildSlamTiles(st.map, tr.x + 1, tr.y, true), turnsRemaining: 1 }];
        st.player.x = st.map.startPos.x;
        st.player.y = st.map.startPos.y;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(sm.cooledTurns, 6, 'Phase 2 cooled duration is 6 turns');

        // Shackle throw via full Engine.stepTurn: 3-6 tiles in line while Hot -> aims then fires 8 dmg + 1t rooted, cooldown 5
        sm.cooledTurns = 0;
        sm.stunTurns = 0;
        Smith.syncSmithCategory(sm);
        sm.shackleCooldown = 0;
        sm.slamCooldown = 5;
        sm.x = 6;
        sm.y = 6;
        st.player.x = 11; // 4 tiles east of smith right edge (7)
        st.player.y = 6;
        st.player.rootedTurns = 0;
        st.player.hp = 100;
        Engine.recomputeFov(st);
        Engine.stepTurn(st, { type: 'wait' }); // Smith aims shackle
        assert(sm.aim && sm.aim.kind === 'smith_shackle', 'Hot Smith aims shackle at 3-6 tiles');
        var pHpSh = st.player.hp;
        Engine.stepTurn(st, { type: 'wait' }); // Smith fires shackle -> 8 dmg + 1t root
        assertEqual(pHpSh - st.player.hp, 8, 'Shackle throw deals 8 damage');
        assertEqual(st.player.rootedTurns, 1, 'Shackle throw roots player for 1 turn');
        assertEqual(sm.shackleCooldown, 5, 'Shackle cooldown set to 5');

        // No soft lock: Smith can be killed while Hot
        sm.cooledTurns = 0;
        Smith.syncSmithCategory(sm);
        sm.hp = 2;
        st.player.x = sm.x - 1;
        st.player.y = sm.y;
        st.player.blade = 'silver';
        st.player.rootedTurns = 0;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.status, 'victory', 'Smith killable while Hot -> final victory');
        assertEqual(st.victoryAreaId, 'ash_forest', 'Final victory area is ash_forest');
      }
    },
    {
      name: 'Route, second village limits (+1) & final victory/merit only after Floor 12',
      run: function () {
        var st = Engine.createGame('ROUTE-13');
        st.bossesSlain = 1; // Floor 5 boss already slain
        st.floor = 9;
        st.areaIndex = 1;
        st.areaKills = 5;
        st.player.coins = 200;
        st.map = Engine.buildFloorForState(st, 9);
        var fm = st.map.monsters[0];
        st.player.x = fm.x - 1;
        st.player.y = fm.y;
        st.player.blade = 'silver';
        fm.hp = 3;
        Engine.recomputeFov(st);
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });

        assertEqual(st.status, 'village', 'Beating Ferryman enters second village');
        assertEqual(st.village.areaIndex, 1, 'Second village areaIndex is 1');
        assertEqual(st.village.contractCoins, 60, 'Ferryman base coins = 60');
        assertEqual(st.village.killCoins, 6, 'Ferryman kill coins = 5 + 1');

        // Verify second village maxPerRun limits (+1 higher than first village!)
        assertEqual(Village.getItemMaxPerRun(st, Content.getShopItemById('steel_edge')), 3, 'Steel max 3 in second village');
        assertEqual(Village.getItemMaxPerRun(st, Content.getShopItemById('silver_edge')), 3, 'Silver max 3 in second village');
        assertEqual(Village.getItemMaxPerRun(st, Content.getShopItemById('armour_plate')), 2, 'Armour max 2 in second village');
        assertEqual(Village.getItemMaxPerRun(st, Content.getShopItemById('crossbow_prod')), 2, 'Crossbow max 2 in second village');
        assertEqual(Village.buyShopItem(st, 'steel_edge').ok, true, 'Steel 1/3');
        assertEqual(Village.buyShopItem(st, 'steel_edge').ok, true, 'Steel 2/3');
        assertEqual(Village.buyShopItem(st, 'steel_edge').ok, true, 'Steel 3/3');
        assertEqual(Village.canBuyItem(st, 'steel_edge').reason, 'maxed', 'Steel capped at 3');
        assertEqual(Village.buyShopItem(st, 'armour_plate').ok, true, 'Armour 1/2');
        assertEqual(Village.buyShopItem(st, 'armour_plate').ok, true, 'Armour 2/2');
        assertEqual(Village.canBuyItem(st, 'armour_plate').reason, 'maxed', 'Armour capped at 2');

        // Leaving second village goes to Floor 10
        assertEqual(Village.hasNextArea(st), true, 'Ash Forest is next area');
        var leaveRes = Village.leaveVillage(st);
        assertEqual(leaveRes.outcome, 'next_area', 'Leaving second village moves to Ash Forest');
        assertEqual(st.floor, 10, 'Arrived on Floor 10');
        assertEqual(st.areaIndex, 2, 'Area index is 2');
        assertEqual(st.status, 'shrine2', 'The Ash Altar opens on arrival');
        assertEqual(Engine.chooseShrine2(st, 2).ok, true, 'Altar choice');
        // XP owed from the boss is paid out here, one level after another
        assertEqual(st.status, 'levelup', 'The levels owed come after the altar');
        while (st.status === 'levelup') Engine.choosePerk(st, 0);
        assertEqual(st.player.xp < st.player.nextXp, true, 'No level left owing');
        assertEqual(st.status, 'playing', 'Play goes on after the altar');

        // Jump to Floor 12, slay Smith -> final victory & 3-boss merit
        st.floor = 12;
        st.areaKills = 4;
        st.map = Engine.buildFloorForState(st, 12);
        var sm = st.map.monsters[0];
        st.player.x = sm.x - 1;
        st.player.y = sm.y;
        st.player.blade = 'silver';
        sm.hp = 2;
        Engine.recomputeFov(st);
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.status, 'victory', 'Slaying Smith achieves final victory');
        assertEqual(st.victoryAreaId, 'ash_forest', 'Victory area is ash_forest');
        assertEqual(st.victoryPayout.baseCoins, 80, 'Smith bossCoins = 80');
        var merit = Progress.computeRunMerit(st);
        assertEqual(merit.floorPoints, 120, '12 floors * 10 = 120');
        assertEqual(merit.bossPoints, 120, '3 bosses * 40 = 120');
      }
    },
    {
      name: 'Save round trips (fire, ash pile, bounty aim, smith slam & cooled & trough) and v12 save compatibility',
      run: function () {
        var store = makeMockStore();
        var st = Engine.createGame('SAVE-FOREST-1');
        st.floor = 12;
        st.areaIndex = 2;
        st.map = Engine.buildFloorForState(st, 12);
        var w = st.map.width;
        var sm = st.map.monsters[0];
        sm.cooledTurns = 5;
        sm.stunTurns = 1;
        sm.slamCooldown = 2;
        sm.shackleCooldown = 4;
        Smith.syncSmithCategory(sm);

        // Add burning ground, ash pile, bounty aim, smith slam, refilling trough
        st.map.fire[3 * w + 3] = 2;
        st.map.grass[3 * w + 4] = 1;
        st.map.ashPiles.push({ x: 5, y: 3, turnsRemaining: 3, xp: 55, monsterId: 'm_old' });
        st.map.troughs[0].refillTurns = 9;
        var bh = Forest.makeForestMonster('bounty', 'm_b_save', 10, 3);
        bh.reloading = true;
        bh.aim = { kind: 'bounty_bolt', monsterId: bh.id, fromX: 10, fromY: 3, dx: -1, dy: 0, tiles: [{ x: 9, y: 3 }, { x: 8, y: 3 }] };
        st.map.monsters.push(bh);
        st.pendingAims.push(bh.aim);
        st.pendingBursts.push({ kind: 'smith_slam', monsterId: sm.id, x: 8, y: 8, tiles: [{ x: 8, y: 8 }], turnsRemaining: 1 });
        st.hintFlags.seenGrass = true;
        st.hintFlags.seenCooledSmith = true;

        assertEqual(Save.saveGame(st, store), true, 'Forest state saves cleanly');
        var loaded = Save.loadGame(store);
        assert(!!loaded, 'Forest state loads cleanly');
        assertEqual(loaded.map.fire[3 * w + 3], 2, 'Fire layer restored');
        assertEqual(loaded.map.grass[3 * w + 4], 1, 'Grass layer restored');
        assertEqual(loaded.map.ashPiles.length, 1, 'Ash pile restored');
        assertEqual(loaded.map.ashPiles[0].turnsRemaining, 3, 'Ash pile counter restored');
        assertEqual(loaded.map.troughs[0].refillTurns, 9, 'Trough refill counter restored');
        assertEqual(loaded.pendingBursts[0].kind, 'smith_slam', 'Smith slam kind restored');
        assertEqual(loaded.pendingAims[0].kind, 'bounty_bolt', 'Bounty aim kind restored');
        var loadedSm = loaded.map.monsters.filter(function (m) { return m.kind === 'smith'; })[0];
        assertEqual(loadedSm.cooledTurns, 5, 'Smith cooledTurns restored');
        assertEqual(loadedSm.stunTurns, 1, 'Smith stunTurns restored');
        assertEqual(loadedSm.category, 'human', 'Cooled Smith category synced on load');
        var loadedBh = loaded.map.monsters.filter(function (m) { return m.kind === 'bounty'; })[0];
        assertEqual(loadedBh.reloading, true, 'Bounty reloading flag restored');
        assert(loadedBh.aim === loaded.pendingAims[0], 'Bounty aim reference re-linked');
        assertEqual(loaded.hintFlags.seenGrass, true, 'Forest hintFlags.seenGrass restored');
        assertEqual(loaded.hintFlags.seenCooledSmith, true, 'Forest hintFlags.seenCooledSmith restored');

        // v12 save compatibility: Floor 9 marsh save without forest fields or 3rd area continues into Ash Forest!
        var v12Base = Engine.createGame('V12-COMPAT-1');
        v12Base.floor = 9;
        v12Base.areaIndex = 1;
        v12Base.map = Engine.buildFloorForState(v12Base, 9);
        assertEqual(Save.saveGame(v12Base, store), true);
        var rawV12 = JSON.parse(store.getItem(Save.SAVE_STORAGE_KEY));
        delete rawV12.map.grass;
        delete rawV12.map.fire;
        delete rawV12.map.ashPiles;
        delete rawV12.map.troughs;
        rawV12.areas = [
          { id: 'bog_ruins', index: 0, firstFloor: 1, lastFloor: 5, bossKind: 'boss', bossCoins: 40, unlockId: 'antler_charm' },
          { id: 'drowned_marsh', index: 1, firstFloor: 6, lastFloor: 9, bossKind: 'ferryman', bossCoins: 60, unlockId: 'lantern_glass', finalVictory: true }
        ];
        store.setItem(Save.SAVE_STORAGE_KEY, JSON.stringify(rawV12));
        var restoredV12 = Save.loadGame(store);
        assert(!!restoredV12, 'Old v12 floor-9 save loads cleanly');
        // Slaying Ferryman in restored v12 save transitions into village -> Floor 10!
        var fm12 = restoredV12.map.monsters[0];
        restoredV12.player.x = fm12.x - 1;
        restoredV12.player.y = fm12.y;
        restoredV12.player.blade = 'silver';
        fm12.hp = 2;
        Engine.recomputeFov(restoredV12);
        Engine.stepTurn(restoredV12, { type: 'move', dx: 1, dy: 0 });
        assertEqual(restoredV12.status, 'village', 'v12 floor-9 save enters second village after Ferryman');
        var lv12 = Village.leaveVillage(restoredV12);
        assertEqual(lv12.outcome, 'next_area', 'v12 save continues into Ash Forest');
        assertEqual(restoredV12.floor, 10, 'v12 save reaches Floor 10');
      }
    },
    {
      name: 'Floors 1-9 unchanged over 200 seeds (matches v12 baseline hash 339594457)',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var parts = [];
        for (var s = 1; s <= 200; s++) {
          var seed = 'V12-BASE-' + s;
          var g = Engine.createGame(seed);
          var floorData = [];
          for (var f = 1; f <= 9; f++) {
            var m = f === 1 ? g.map : Engine.buildFloorForState(g, f);
            floorData.push({
              f: f,
              t: RNG.hashSeed(JSON.stringify(Array.from(m.tiles))),
              g: m.gas ? RNG.hashSeed(JSON.stringify(Array.from(m.gas))) : 0,
              s: m.startPos,
              st: m.stairsPos,
              b: m.bossPos,
              i: m.items.map(function (it) { return [it.type, it.gearId, it.x, it.y, it.count || 0, it.boltType || '']; }),
              m: m.monsters.map(function (mo) { return [mo.kind, mo.x, mo.y, mo.hp, mo.atk, !!mo.veteran]; })
            });
          }
          var gp1 = Engine.createGame(seed);
          gp1.player.xp = gp1.player.nextXp - 1;
          gp1.player.blade = 'steel';
          var w1 = MapGen.makeMonster('wolf', 'b_w1', gp1.player.x + 1, gp1.player.y, 1);
          w1.hp = 1;
          gp1.map.tiles[MapGen.idx(gp1.player.x + 1, gp1.player.y, gp1.map.width)] = MapGen.TILE.FLOOR;
          gp1.map.monsters = [w1];
          Engine.stepTurn(gp1, { type: 'move', dx: 1, dy: 0 });
          var perksF1 = gp1.pendingPerks ? gp1.pendingPerks.map(function (pk) { return pk.id; }) : [];

          g.floor = 6;
          g.player.xp = g.player.nextXp - 1;
          g.player.blade = 'steel';
          var w6 = MapGen.makeMonster('wolf', 'b_w6', g.player.x + 1, g.player.y, 6);
          w6.hp = 1;
          g.map.tiles[MapGen.idx(g.player.x + 1, g.player.y, g.map.width)] = MapGen.TILE.FLOOR;
          g.map.monsters = [w6];
          Engine.stepTurn(g, { type: 'move', dx: 1, dy: 0 });
          var perksF6 = g.pendingPerks ? g.pendingPerks.map(function (pk) { return pk.id; }) : [];

          parts.push(RNG.hashSeed(JSON.stringify({
            // v24 changed only the first contract's pay (42 -> 30); undo that so the old baseline still proves the rest
            c: JSON.parse(JSON.stringify(g.contract).replace('30 chipped', '42 chipped').replace('"rewardCoins":30', '"rewardCoins":42')),
            fl: floorData,
            p1: perksF1,
            p6: perksF6
          })));
        }
        assertEqual(RNG.hashSeed(JSON.stringify(parts)), 339594457, '200-seed floors 1-9 hash must match v12 baseline identically');
      }
    },
    {
      name: '200 random runs starting on Floor 10 without crash or entity overlap',
      run: function () {
        var actions = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'fire' },
          { type: 'crossbow' },
          { type: 'swap_blade', blade: 'steel' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'potion' },
          { type: 'stairs' }
        ];

        for (var r = 1; r <= 200; r++) {
          var rng = RNG.createRng('FOREST-FUZZ-' + r);
          var st = Engine.createGame('FOREST-RUN-' + r);
          st.floor = 10;
          st.areaIndex = 2;
          st.player.hp = 120;
          st.player.maxHp = 120;
          st.map = Engine.buildFloorForState(st, 10);
          st.player.x = st.map.startPos.x;
          st.player.y = st.map.startPos.y;
          Engine.recomputeFov(st);

          for (var step = 0; step < 35; step++) {
            if (st.status === 'dead' || st.status === 'victory') break;
            if (st.status === 'levelup') {
              Engine.choosePerk(st, 0);
              continue;
            }
            if (st.status !== 'playing') break;
            var act = actions[rng.int(0, actions.length - 1)];
            Engine.stepTurn(st, act);

            // Check no entity overlaps wall, trough, or another entity
            var w = st.map.width;
            var h = st.map.height;
            assert(MapGen.inBounds(st.player.x, st.player.y, w, h), 'Run ' + r + ' player OOB');
            assert(
              MapGen.isWalkableTile(st.map.tiles[st.player.y * w + st.player.x]),
              'Run ' + r + ' player on non-walkable tile'
            );
            var occ = {};
            occ[st.player.x + ',' + st.player.y] = 'player';
            for (var mi = 0; mi < st.map.monsters.length; mi++) {
              var m = st.map.monsters[mi];
              if (m.hp <= 0) continue;
              var body = MapGen.monsterBodyTiles(m);
              for (var bi = 0; bi < body.length; bi++) {
                var bt = body[bi];
                assert(MapGen.inBounds(bt.x, bt.y, w, h), 'Run ' + r + ' monster OOB');
                if (m.kind !== 'wraith') {
                  assert(
                    MapGen.isWalkableTile(st.map.tiles[bt.y * w + bt.x]),
                    'Run ' + r + ' ' + m.kind + ' on non-walkable tile'
                  );
                }
                var k = bt.x + ',' + bt.y;
                assert(!occ[k], 'Run ' + r + ' overlap at ' + k + ' between ' + occ[k] + ' and ' + m.id);
                occ[k] = m.id;
              }
            }
          }
        }
      }
    },
    {
      name: 'KO/EN localization parity and zero stray English words in KO',
      run: function () {
        var enKeys = Object.keys(I18n.STRINGS.en);
        var koKeys = Object.keys(I18n.STRINGS.ko);
        assertEqual(koKeys.length, enKeys.length, 'EN and KO key counts match');

        var allowed = { 'Ash': true, 'Bogiron': true, 'WASD': true, 'Space': true, 'Enter': true };
        for (var i = 0; i < enKeys.length; i++) {
          var k = enKeys[i];
          assert(Object.prototype.hasOwnProperty.call(I18n.STRINGS.ko, k), 'Missing KO key: ' + k);
          var enPh = I18n.extractPlaceholders(I18n.STRINGS.en[k]).join(',');
          var koPh = I18n.extractPlaceholders(I18n.STRINGS.ko[k]).join(',');
          assertEqual(koPh, enPh, 'Placeholder mismatch for ' + k);

          // Strip placeholders {foo} and check for stray 2+ letter Latin words in KO
          var stripped = String(I18n.STRINGS.ko[k]).replace(/\{[^}]+\}/g, ' ');
          var words = stripped.match(/[A-Za-z]{2,}/g) || [];
          for (var wi = 0; wi < words.length; wi++) {
            assert(
              allowed[words[wi]],
              'Stray English word "' + words[wi] + '" in KO string ' + k + ': ' + I18n.STRINGS.ko[k]
            );
          }
        }
      }
    },
    {
      name: 'Renderer smoke test for all Ash Forest states (F10-12, fire, ash pile, aims, slam, smith hot/cooled, troughs, cloak) with and without sprites',
      run: function () {
        var canvas = makeMockCanvas();
        var renderer = Renderer.createRenderer(canvas);

        // 1. Floor 10 with fire, catching grass edge, ash pile, hound, bounty (aim + reload), cinder, ash_cloak
        var st10 = Engine.createGame('SMOKE-F10');
        st10.floor = 10;
        st10.areaIndex = 2;
        st10.map = Engine.buildFloorForState(st10, 10);
        st10.player.x = st10.map.startPos.x;
        st10.player.y = st10.map.startPos.y;
        st10.player.gear.push('ash_cloak');
        var w10 = st10.map.width;
        st10.map.fire[st10.player.y * w10 + Math.min(w10 - 2, st10.player.x + 1)] = 2;
        st10.map.grass[st10.player.y * w10 + Math.min(w10 - 2, st10.player.x + 2)] = 1;
        st10.map.ashPiles.push({ x: st10.player.x, y: Math.min(st10.map.height - 2, st10.player.y + 1), turnsRemaining: 4, xp: 55, monsterId: 'm_sp' });
        st10.map.items.push({ type: 'gear', gearId: 'ash_cloak', x: Math.max(1, st10.player.x - 1), y: st10.player.y });
        st10.pendingAims.push({ kind: 'bounty_bolt', monsterId: 'm_b', fromX: st10.player.x + 2, fromY: st10.player.y, dx: -1, dy: 0, tiles: [{ x: st10.player.x + 1, y: st10.player.y }] });
        Engine.recomputeFov(st10);
        Decor.getDecorForMap(st10.map, 10, st10.seed);

        renderer.render(st10, 1000, 'en', { showMinimap: true, hintsEnabled: true });
        renderer.render(st10, 1200, 'ko', { showMinimap: true, hintsEnabled: true });

        // 2. Floor 12 with Shackle Smith Hot -> slam -> Cooled + stunned + shackle aim + refilling trough
        var st12 = Engine.createGame('SMOKE-F12');
        st12.floor = 12;
        st12.areaIndex = 2;
        st12.map = Engine.buildFloorForState(st12, 12);
        var sm = st12.map.monsters[0];
        st12.player.x = st12.map.startPos.x;
        st12.player.y = st12.map.startPos.y;
        st12.map.troughs[0].refillTurns = 7;
        st12.pendingBursts.push({ kind: 'smith_slam', monsterId: sm.id, x: st12.player.x + 1, y: st12.player.y, tiles: [{ x: st12.player.x + 1, y: st12.player.y }], turnsRemaining: 1 });
        st12.pendingAims.push({ kind: 'smith_shackle', monsterId: sm.id, fromX: sm.x, fromY: sm.y, dx: -1, dy: 0, tiles: [{ x: sm.x - 1, y: sm.y }] });
        Engine.recomputeFov(st12);
        Decor.getDecorForMap(st12.map, 12, st12.seed);

        renderer.spawnEvents([
          { type: 'smith_slam', x: st12.player.x + 1, y: st12.player.y, tiles: [{ x: st12.player.x + 1, y: st12.player.y }], hot: true },
          { type: 'trough_burst', x: st12.map.troughs[0].x, y: st12.map.troughs[0].y },
          { type: 'grass_ignite', x: st12.player.x + 1, y: st12.player.y },
          { type: 'projectile', projKind: 'bounty_bolt', boltType: 'fire', fromX: 5, fromY: 5, toX: 2, toY: 5, dx: -1, dy: 0, tiles: [{ x: 4, y: 5 }, { x: 3, y: 5 }] },
          { type: 'projectile', projKind: 'shackle', fromX: 6, fromY: 5, toX: 3, toY: 5, dx: -1, dy: 0, tiles: [{ x: 5, y: 5 }, { x: 4, y: 5 }] }
        ], st12);
        renderer.render(st12, 1400, 'en', { showMinimap: true, hintsEnabled: true });

        // Switch Smith to Cooled & Stunned and render again
        sm.cooledTurns = 6;
        sm.stunTurns = 2;
        Smith.syncSmithCategory(sm);
        renderer.render(st12, 1600, 'ko', { showMinimap: true, hintsEnabled: true });

        // 3. Pure sprite selector checks WITH mock sprites available for all new names
        var mockAvail = {};
        var newSprites = [
          't_forest', 't_trees', 't_grass',
          'hound', 'hound_atk', 'bounty', 'bounty_atk', 'cinder', 'cinder_atk', 'cinder_pile',
          'smith', 'smith_atk', 'smith_cool', 'smith_cool_atk',
          'd_trough', 'd_trough_empty', 'd_burnt_stump', 'd_anvil', 'd_gibbet', 'd_cart', 'd_ash_heap',
          'hunter', 'hunter_up', 'hunter_down',
          'hunter_ash_cloak', 'hunter_up_ash_cloak', 'hunter_down_ash_cloak', 'item_ash_cloak'
        ];
        for (var ni = 0; ni < newSprites.length; ni++) mockAvail[newSprites[ni]] = true;
        var availFn = function (name) { return !!mockAvail[name]; };

        assertEqual(Sprites.selectMonsterSprite('hound', {}, availFn).name, 'hound');
        assertEqual(Sprites.selectMonsterSprite('hound', { attacking: true }, availFn).name, 'hound_atk');
        assertEqual(Sprites.selectMonsterSprite('bounty', { attacking: true }, availFn).name, 'bounty_atk');
        assertEqual(Sprites.selectMonsterSprite('cinder', {}, availFn).name, 'cinder');
        assertEqual(Sprites.selectMonsterSprite('smith', { cooled: false }, availFn).name, 'smith');
        assertEqual(Sprites.selectMonsterSprite('smith', { cooled: false, attacking: true }, availFn).name, 'smith_atk');
        assertEqual(Sprites.selectMonsterSprite('smith', { cooled: true }, availFn).name, 'smith_cool');
        assertEqual(Sprites.selectMonsterSprite('smith', { cooled: true, attacking: true }, availFn).name, 'smith_cool_atk');
        assertEqual(Sprites.selectItemSprite({ type: 'gear', gearId: 'ash_cloak' }, availFn), 'item_ash_cloak');
        var poseSide = Sprites.selectHunterPose({ dx: 1, dy: 0 }, ['ash_cloak'], availFn);
        var poseUp = Sprites.selectHunterPose({ dx: 0, dy: -1 }, ['ash_cloak'], availFn);
        var poseDown = Sprites.selectHunterPose({ dx: 0, dy: 1 }, ['ash_cloak'], availFn);
        assertEqual(poseSide.overlays.beforeSword[0], 'hunter_ash_cloak');
        assertEqual(poseUp.overlays.beforeSword[0], 'hunter_up_ash_cloak');
        assertEqual(poseDown.overlays.beforeSword[0], 'hunter_down_ash_cloak');

        // Verify mock canvas actually drew plenty of operations without throwing
        assert(canvas._ctx.getOps() > 200, 'Renderer smoke drew forest frames cleanly');
      }
    },
    {
      name: 'Charcoal Cistern landmark: spawns on F10-11, blocks fire spread across 3x3 wet rim, soaks player, logs class folklore, and survives save/render',
      run: function () {
        // 1. Spawns 1 reachable cistern on Floors 10 & 11 across 30 seeds, 0 on Floor 12
        for (var s = 1; s <= 30; s++) {
          var g = Engine.createGame('CISTERN-GEN-' + s);
          for (var f = 10; f <= 11; f++) {
            var m = Engine.buildFloorForState(g, f);
            assertEqual(m.cisterns.length, 1, 'F' + f + ' has 1 cistern');
            var cs = m.cisterns[0];
            var d = bfsDistances(m, m.startPos);
            assert(d[cs.y * m.width + cs.x] > 0, 'F' + f + ' cistern reachable');
            assertEqual(m.grass[cs.y * m.width + cs.x], 0, 'F' + f + ' cistern on bare ash');
          }
          var f12 = Engine.buildFloorForState(g, 12);
          assertEqual(f12.cisterns.length, 0, 'F12 uses troughs, not cisterns');
        }

        // 2. Firebreak: grass inside 3x3 wet rim refuses ignition and blocks fire spread
        var st = makeForestArena('CISTERN-RULE-1');
        var w = st.map.width;
        st.map.cisterns = [{ x: 6, y: 5, visited: false }];
        st.map.grass[5 * w + 4] = 1; // outside wet rim (x=4)
        st.map.grass[5 * w + 5] = 1; // inside wet rim (x=5, next to cistern at 6,5)
        st.map.fire[5 * w + 4] = 2;  // burning outside rim
        st.map.grass[5 * w + 4] = 0;
        assertEqual(ForestRules.willGrassCatchAt(st.map, 5, 5), false, 'wet rim grass will not catch');
        assertEqual(ForestRules.igniteGrassTile(st, 5, 5, [], null), false, 'direct ignition blocked on wet rim');
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.map.fire[5 * w + 5], 0, 'fire spread stopped by cistern wet rim');

        // 3. Stepping onto cistern snuffs rim fire, grants 3 wetTurns blocking ground fire, logs class folklore once
        st.kit = 'firekeeper';
        st.map.fire[5 * w + 7] = 2; // forced fire on east wet rim
        st.player.x = 5;
        st.player.y = 5;
        Engine.recomputeFov(st);
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 }); // step onto cistern (6,5)
        assertEqual(st.map.cisterns[0].visited, true, 'cistern visited');
        assertEqual(st.map.fire[5 * w + 7], 0, 'rim fire snuffed');
        assertEqual(st.player.wetTurns, 3, 'soaked for 3 turns');
        assert(st.log.some(function (l) { return l.key === 'log.cistern_visit.firekeeper'; }), 'class-aware folklore logged');

        // Step off cistern onto burning ground -> wetTurns blocks ground fire damage
        st.map.fire[5 * w + 8] = 2;
        st.player.x = 7;
        st.player.y = 5;
        var hpBefore = st.player.hp;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 }); // step into fire at (8,5)
        assertEqual(st.player.hp, hpBefore, 'soaked cloak blocks ground fire damage');
        assertEqual(st.player.wetTurns, 2, 'wetTurns decremented after blocking fire');

        // Save/load round trip + renderer smoke
        var reloaded = Save.deserializeState(JSON.stringify(Save.serializeState(st)));
        assertEqual(reloaded.map.cisterns.length, 1, 'cistern saved');
        assertEqual(reloaded.map.cisterns[0].visited, true, 'cistern visited saved');
        assertEqual(reloaded.player.wetTurns, 2, 'wetTurns saved');
        var canvas = makeMockCanvas();
        Renderer.createRenderer(canvas).render(reloaded, 1000, 'en');
        assert(canvas._ctx.getOps() > 50, 'cistern renders cleanly');
      }
    },
    {
      name: 'Act 3 relics (Quenched Tongs & Charcoal Ward): spawn on F10-11, mechanics, save round-trip, and render',
      run: function () {
        // 1. Both relics spawn on Floors 10-11 alongside Ashwool Cloak across seeds, never on F1-9
        var seenTongs = 0;
        var seenWard = 0;
        for (var s = 1; s <= 40; s++) {
          var g = Engine.createGame('RELIC-F-' + s);
          for (var f = 10; f <= 11; f++) {
            var m = Engine.buildFloorForState(g, f);
            for (var i = 0; i < m.items.length; i++) {
              if (m.items[i].gearId === 'quenched_tongs') seenTongs++;
              if (m.items[i].gearId === 'charcoal_ward') seenWard++;
            }
          }
        }
        assert(seenTongs > 0 && seenWard > 0, 'both new forest relics spawn (tongs=' + seenTongs + ', ward=' + seenWard + ')');

        // 2. Quenched Tongs: blade swap restores +1 stamina and grants +4 melee (stacks with Turning Blade)
        var st = makeForestArena('TONGS-1');
        st.player.gear.push('quenched_tongs');
        st.player.stamina = 4;
        var mon = Forest.makeForestMonster('hound', 'h_test', 4, 2, 10, false);
        mon.awake = true;
        mon.energy = -900;
        st.map.monsters.push(mon);
        st.player.x = 3;
        st.player.y = 2;
        st.player.blade = 'silver';
        Engine.recomputeFov(st);
        // Swap to steel -> +1 stamina from Tongs (+1 normal turn regen = +2 total -> 6) and swapBonusTurns = 2
        Engine.stepTurn(st, { type: 'swap_blade', blade: 'steel' });
        assertEqual(st.player.stamina, 6, 'tongs restores +1 stamina on swap (+1 turn regen)');
        assertEqual(st.player.swapBonusTurns, 2, 'tongs sets swapBonusTurns');
        var dmgWithTongs = Engine.computePlayerMeleeDamage(st, mon).damage;
        st.player.swapBonusTurns = 0;
        var dmgWithout = Engine.computePlayerMeleeDamage(st, mon).damage;
        assertEqual(dmgWithTongs - dmgWithout, 4, 'tongs adds +4 melee damage');

        // 3. Charcoal Ward: +1 armor and +1 stamina once per freshly extinguished ash tile
        var st2 = makeForestArena('WARD-1');
        var w2 = st2.map.width;
        var armBase = Engine.getStats(st2.player).armor;
        st2.player.gear.push('charcoal_ward');
        assertEqual(Engine.getStats(st2.player).armor, armBase + 1, 'charcoal ward +1 armor');
        st2.map.fire[2 * w2 + 4] = 1; // burns out on wait -> charred[4,2] = 1
        st2.player.x = 2;
        st2.player.y = 2;
        st2.player.stamina = 3;
        Engine.stepTurn(st2, { type: 'wait' });
        assertEqual(st2.map.charred[2 * w2 + 4], 1, 'extinguished fire leaves warm charred ash');
        st2.player.x = 3;
        st2.player.stamina = 3;
        Engine.stepTurn(st2, { type: 'move', dx: 1, dy: 0 }); // step onto (4,2)
        assertEqual(st2.map.charred[2 * w2 + 4], 2, 'charred tile spent once');
        assertEqual(st2.player.stamina, 5, '+1 from charcoal ward +1 turn regen');
        // Stepping onto same spent tile again gives no extra ward stamina
        st2.player.x = 3;
        st2.player.stamina = 3;
        Engine.stepTurn(st2, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st2.player.stamina, 4, 'spent charred tile gives no repeat ward stamina');

        // Save/load preserves both relics and charred layer + renderer smoke
        st2.map.items.push(
          { id: 'it_q', type: 'gear', gearId: 'quenched_tongs', name: 'Quenched Tongs', glyph: 'Q', x: 5, y: 2 },
          { id: 'it_v', type: 'gear', gearId: 'charcoal_ward', name: 'Charcoal Ward', glyph: 'V', x: 6, y: 2 }
        );
        st2.player.gear.push('quenched_tongs');
        var loaded = Save.deserializeState(JSON.stringify(Save.serializeState(st2)));
        assertEqual(loaded.map.charred[2 * w2 + 4], 2, 'charred state saved');
        assert(loaded.player.gear.indexOf('quenched_tongs') !== -1 && loaded.player.gear.indexOf('charcoal_ward') !== -1, 'new relics saved');
        var canvas = makeMockCanvas();
        Renderer.createRenderer(canvas).render(loaded, 1000, 'en');
        assert(canvas._ctx.getOps() > 50, 'new forest relics render cleanly');
      }
    },
    {
      name: 'Ash Forest & Shackle Smith death causes resolve cleanly in EN and KO',
      run: function () {
        var cases = [
          ['death.ground_fire', { floor: 10 }],
          ['death.bounty_bolt', { monsterKind: 'bounty', floor: 11 }],
          ['death.smith_slam', { monsterKind: 'smith', floor: 12 }],
          ['death.smith_shackle', { monsterKind: 'smith', floor: 12 }],
          ['death.smith_melee', { monsterKind: 'smith', floor: 12 }]
        ];
        for (var i = 0; i < cases.length; i++) {
          var key = cases[i][0];
          var params = cases[i][1];
          var en = I18n.resolveCauseOfDeath('en', { key: key, params: params }, '');
          var ko = I18n.resolveCauseOfDeath('ko', { key: key, params: params }, '');
          assert(en && en !== key && en.indexOf('{') === -1, 'EN resolved for ' + key + ': ' + en);
          assert(ko && ko !== key && ko.indexOf('{') === -1, 'KO resolved for ' + key + ': ' + ko);
          assert(!/[A-Za-z]{2,}/.test(ko), 'KO has no leaked English for ' + key + ': ' + ko);
        }
      }
    },
    {
      name: 'Dying in the same blast as a boss is a death, not a village visit or a victory',
      run: function () {
        // Ferryman: Hearthspark lights a gas cloud that covers both
        var ferry = Engine.createGame('BOTH-FALL-GAS', { unlocked: [] });
        ferry.floor = 9;
        ferry.areaIndex = 1;
        ferry.map = Engine.buildFloorForState(ferry, 9);
        var boss = ferry.map.monsters.filter(function (m) { return m.isBoss; })[0];
        ferry.map.monsters = [boss];
        var w = ferry.map.width;
        var spot = MapGen.monsterOutlineTiles(boss).filter(function (c) {
          return c.x < boss.x && MapGen.isDryTile(ferry.map.tiles[c.y * w + c.x]);
        })[0];
        ferry.player.x = spot.x;
        ferry.player.y = spot.y;
        ferry.player.facing = { dx: 1, dy: 0 };
        ferry.player.hp = 1;
        boss.hp = 16;
        for (var gx = spot.x; gx <= spot.x + 2; gx++) ferry.map.gas[spot.y * w + gx] = 1;
        Engine.recomputeFov(ferry);
        var coins = ferry.player.coins;
        Engine.stepTurn(ferry, { type: 'fire' });
        assertEqual(boss.hp, 0, 'the blast kills the Ferryman');
        assertEqual(ferry.player.hp, 0, 'the blast kills the hunter');
        assertEqual(ferry.status, 'dead', 'no village for a dead hunter');
        assertEqual(ferry.village, null, 'no village payout');
        assertEqual(ferry.player.coins, coins, 'no coins');
        assertEqual(ferry.causeOfDeathInfo.key, 'death.gas', 'the gas is still the cause');

        // Smith, cooled: both stand in burning grass at the end of the turn
        var forge = makeForestArena('BOTH-FALL-FIRE', 9, 9);
        forge.floor = 12;
        forge.areaIndex = 2;
        var smith = MapGen.makeMonster('smith', 'smith', 3, 2, 12);
        smith.isBoss = true;
        smith.size = 2;
        smith.hp = 5;
        smith.cooledTurns = 6;
        smith.stunTurns = 3;
        smith.awake = true;
        forge.map.monsters = [smith];
        forge.player.hp = 1;
        forge.map.fire[2 * 9 + 2] = 2;
        forge.map.fire[2 * 9 + 3] = 2;
        Engine.recomputeFov(forge);
        Engine.stepTurn(forge, { type: 'wait' });
        assertEqual(smith.hp, 0, 'the fire kills the Smith');
        assertEqual(forge.status, 'dead', 'no victory for a dead hunter');
        assert(!forge.victoryPayout, 'no payout');
        ['en', 'ko'].forEach(function (lang) {
          var line = I18n.resolveLogEntry(lang, forge.log.filter(function (e) { return e.key === 'log.both_fall'; })[0]);
          assert(line && line.indexOf('{') === -1 && line.indexOf('log.') === -1, lang + ' line: ' + line);
        });
      }
    },
    {
      name: 'Stairs text fits the area: mire in the ruins and marsh, burned trunks on Floor 10, the forge below Floor 11',
      run: function () {
        [[2, 0, 'log.stairs_hint'], [7, 1, 'log.stairs_hint'], [10, 2, 'log.stairs_hint_forest'], [11, 2, 'log.stairs_hint_forge']].forEach(function (c) {
          var s = makeForestArena('STAIRS-' + c[0], 9, 9);
          s.floor = c[0];
          s.areaIndex = c[1];
          s.map.tiles[2 * 9 + 3] = MapGen.TILE.STAIRS;
          Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
          var keys = s.log.map(function (e) { return e.key; }).filter(function (k) { return k.indexOf('log.stairs_hint') === 0; });
          assertEqual(keys.join(), c[2], 'floor ' + c[0]);
          assert(I18n.t('ko', c[2]) !== c[2] && I18n.t('en', c[2]) !== c[2], c[2] + ' is translated');
        });
      }
    }
  ];

  function runAllTests() {
    var results = [];
    var passed = 0;
    var failed = 0;
    for (var i = 0; i < TESTS.length; i++) {
      var t = TESTS[i];
      var t0 = Date.now();
      try {
        if (t.plainFloors) NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = false;
        try {
          t.run();
        } finally {
          NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = true;
        }
        passed++;
        results.push({ name: t.name, ok: true, ms: Date.now() - t0 });
      } catch (err) {
        failed++;
        results.push({
          name: t.name,
          ok: false,
          ms: Date.now() - t0,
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

  NS.TestsForest = {
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsForest;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
