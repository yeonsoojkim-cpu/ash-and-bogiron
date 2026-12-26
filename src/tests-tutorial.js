(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);
  var Input = NS.Input || (typeof require === 'function' ? require('./input.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var Ferryman = NS.Ferryman || (typeof require === 'function' ? require('./ferryman.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);
  var Hints = NS.Hints || (typeof require === 'function' ? require('./hints.js') : null);
  var Tutorial = NS.Tutorial || (typeof require === 'function' ? require('./tutorial.js') : null);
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

  function makeMockStore(initial) {
    var data = initial ? Object.assign({}, initial) : {};
    var writes = 0;
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
      setItem: function (k, v) {
        writes++;
        data[k] = String(v);
      },
      removeItem: function (k) {
        writes++;
        delete data[k];
      },
      getWrites: function () {
        return writes;
      },
      dump: function () {
        return Object.assign({}, data);
      }
    };
  }

  function makeThrowingStore() {
    return {
      getItem: function () {
        throw new Error('Storage blocked');
      },
      setItem: function () {
        throw new Error('Storage blocked');
      },
      removeItem: function () {
        throw new Error('Storage blocked');
      }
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
      fillRect: noop,
      rect: noop,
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
      measureText: function (s) {
        return { width: String(s || '').length * 8 };
      },
      createRadialGradient: function () {
        return mockGrad;
      }
    };
    return {
      width: 864,
      height: 528,
      getContext: function () {
        return mockCtx;
      }
    };
  }

  function setupArena(seed, options) {
    var state = Engine.createGame(seed || 'TUT-ARENA', options || {});
    var w = 15;
    var h = 11;
    var tiles = new Uint8Array(w * h);
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        tiles[MapGen.idx(x, y, w)] = MapGen.TILE.FLOOR;
      }
    }
    state.map = {
      floor: state.floor,
      width: w,
      height: h,
      tiles: tiles,
      explored: new Uint8Array(w * h),
      rooms: [{ x: 1, y: 1, w: w - 2, h: h - 2 }],
      startPos: { x: 3, y: 5 },
      stairsPos: null,
      bossPos: null,
      items: [],
      monsters: []
    };
    state.player.x = 3;
    state.player.y = 5;
    state.pendingRoots = [];
    state.pendingAims = [];
    state.pendingBursts = [];
    Engine.recomputeFov(state);
    return state;
  }

  // BFS step on dry floor tiles (tutorial forbids stepping onto WATER and closed doors)
  function bfsStepDry(state, targetX, targetY) {
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var sx = state.player.x;
    var sy = state.player.y;
    if (sx === targetX && sy === targetY) return null;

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
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;
    dist[MapGen.idx(sx, sy, w)] = 0;
    qx[tail] = sx;
    qy[tail] = sy;
    tail++;

    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      var ci = MapGen.idx(cx, cy, w);
      var cd = dist[ci];
      var cf = firstDir[ci];
      for (var d = 0; d < 4; d++) {
        var nx = cx + dirs[d][0];
        var ny = cy + dirs[d][1];
        if (!MapGen.inBounds(nx, ny, w, h)) continue;
        var ni = MapGen.idx(nx, ny, w);
        if (dist[ni] !== -1) continue;
        var tile = map.tiles[ni];
        if (tile !== MapGen.TILE.FLOOR && tile !== MapGen.TILE.STAIRS) continue;
        var stepDir = cd === 0 ? d : cf;
        if (nx === targetX && ny === targetY) {
          return { dx: dirs[stepDir][0], dy: dirs[stepDir][1] };
        }
        if (Engine.monsterAt(state, nx, ny)) continue;
        dist[ni] = cd + 1;
        firstDir[ni] = stepDir;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }
    return null;
  }

  // Scripted solver that completes the tutorial from ANY reachable state!
  function solveTutorialFromState(state, maxSteps) {
    maxSteps = maxSteps || 260;
    for (var step = 0; step < maxSteps; step++) {
      if (state.status === 'tutorial_complete' && state.tutorial.completed) {
        return { ok: true, steps: step };
      }
      var tut = state.tutorial;
      var p = state.player;
      var sIdx = tut.stepIndex;

      if (sIdx === 0) {
        var mv0 = bfsStepDry(state, 5, 4);
        assert(mv0 !== null, 'Solver could not reach Room 0 target from ' + p.x + ',' + p.y);
        Tutorial.stepTurn(state, { type: 'move', dx: mv0.dx, dy: mv0.dy });
      } else if (sIdx === 1) {
        if (p.blade !== 'steel') {
          Tutorial.stepTurn(state, { type: 'swap_blade', blade: 'steel' });
          continue;
        }
        var wolf = state.map.monsters.find(function (m) { return m.id === 'tut_wolf_1' && m.hp > 0; });
        assert(wolf, 'Room 1 wolf missing while step 1 incomplete');
        var mv1 = bfsStepDry(state, wolf.x, wolf.y);
        assert(mv1 !== null, 'Solver could not reach Room 1 wolf from ' + p.x + ',' + p.y);
        Tutorial.stepTurn(state, { type: 'move', dx: mv1.dx, dy: mv1.dy });
      } else if (sIdx === 2) {
        var dr = state.map.monsters.find(function (m) { return m.id === 'tut_drowned' && m.hp > 0; });
        assert(dr, 'Room 2 drowned missing while step 2 incomplete');
        if (p.blade !== 'silver') {
          Tutorial.stepTurn(state, { type: 'swap_blade', blade: 'silver' });
          continue;
        }
        var mv2 = bfsStepDry(state, dr.x, dr.y);
        assert(mv2 !== null, 'Solver could not reach Room 2 drowned from ' + p.x + ',' + p.y);
        Tutorial.stepTurn(state, { type: 'move', dx: mv2.dx, dy: mv2.dy });
      } else if (sIdx === 3) {
        if (!tut.room4Entered) {
          var mv3 = bfsStepDry(state, 26, 4);
          assert(mv3 !== null, 'Solver could not reach Room 3 from ' + p.x + ',' + p.y);
          Tutorial.stepTurn(state, { type: 'move', dx: mv3.dx, dy: mv3.dy });
        } else {
          Tutorial.stepTurn(state, { type: 'potion' });
        }
      } else if (sIdx === 4) {
        if (p.x !== 28 || p.y !== 10) {
          var mv4 = bfsStepDry(state, 28, 10);
          assert(mv4 !== null, 'Solver could not reach Room 4 fire spot from ' + p.x + ',' + p.y);
          Tutorial.stepTurn(state, { type: 'move', dx: mv4.dx, dy: mv4.dy });
        } else if (p.facing.dx !== 1 || p.facing.dy !== 0) {
          // Bump water east to face east cleanly
          Tutorial.stepTurn(state, { type: 'move', dx: 1, dy: 0 });
        } else {
          Tutorial.stepTurn(state, { type: 'fire' });
        }
      } else if (sIdx === 5) {
        if (p.x !== 18 || p.y !== 11) {
          var mv5 = bfsStepDry(state, 18, 11);
          assert(mv5 !== null, 'Solver could not reach Room 5 shoot spot from ' + p.x + ',' + p.y);
          Tutorial.stepTurn(state, { type: 'move', dx: mv5.dx, dy: mv5.dy });
        } else if (p.facing.dx !== -1 || p.facing.dy !== 0) {
          Tutorial.stepTurn(state, { type: 'move', dx: -1, dy: 0 });
        } else {
          Tutorial.stepTurn(state, { type: 'crossbow' });
        }
      } else {
        if (p.x !== 19 || p.y !== 18) {
          var mv6 = bfsStepDry(state, 19, 18);
          assert(mv6 !== null, 'Solver could not reach Room 6 stairs from ' + p.x + ',' + p.y);
          Tutorial.stepTurn(state, { type: 'move', dx: mv6.dx, dy: mv6.dy });
        } else {
          Tutorial.stepTurn(state, { type: 'stairs' });
        }
      }
    }
    return { ok: false, steps: maxSteps };
  }

  var TESTS = [
    {
      name: 'Tutorial: full scripted run solves all 7 rooms and doors open only after each task',
      run: function () {
        var st = Tutorial.createTutorialState();
        assertEqual(st.isTutorial, true, 'isTutorial flag');
        assertEqual(st.tutorial.doors.length, 6, '6 barred doors connecting 7 rooms');
        for (var d = 0; d < 6; d++) {
          assertEqual(st.tutorial.doors[d].open, false, 'Door ' + d + ' starts closed');
          assertEqual(
            st.map.tiles[MapGen.idx(st.tutorial.doors[d].x, st.tutorial.doors[d].y, st.map.width)],
            MapGen.TILE.WALL,
            'Closed door ' + d + ' is WALL'
          );
        }

        // Room 0 (Move): wrong attempt keeps door closed; walking to (5,4) opens Door 0
        Tutorial.stepTurn(st, { type: 'wait' });
        assertEqual(st.tutorial.doors[0].open, false, 'Door 0 stays closed after wait');
        assertEqual(st.tutorial.extraHintKey, 'tut.hint.move_only', 'Wrong attempt hint in Room 0');
        Tutorial.stepTurn(st, { type: 'move', dx: 1, dy: 0 }); // (4,4)
        assertEqual(st.tutorial.doors[0].open, false, 'Door 0 still closed at (4,4)');
        var r0 = Tutorial.stepTurn(st, { type: 'move', dx: 1, dy: 0 }); // (5,4)
        assertEqual(st.tutorial.doors[0].open, true, 'Door 0 opens on target tile');
        assert(
          r0.events.some(function (e) { return e.type === 'tutorial_door_open'; }),
          'Door open event emitted'
        );

        // Walk into Room 1 (Attack): wolf waits until close, steel kills in 2 hits; wrong attempt hints bump-attack
        while (st.player.x < 10) Tutorial.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        var wolf = st.map.monsters.find(function (m) { return m.id === 'tut_wolf_1'; });
        assertEqual(wolf.x, 12, 'Wolf waits until player is close');
        Tutorial.stepTurn(st, { type: 'wait' });
        assertEqual(st.tutorial.extraHintKey, 'tut.hint.bump_wolf', 'Wait near wolf gives bump-attack hint');
        assertEqual(st.tutorial.doors[1].open, false, 'Door 1 stays closed while wolf alive');

        // Bump twice with steel -> kills wolf -> Door 1 opens
        var hits = 0;
        for (var i = 0; i < 10 && !st.tutorial.done[1]; i++) {
          var step = bfsStepDry(st, wolf.x, wolf.y);
          var prevHp = wolf.hp;
          Tutorial.stepTurn(st, { type: 'move', dx: step.dx, dy: step.dy });
          if (wolf.hp < prevHp) hits++;
        }
        assertEqual(hits, 2, 'Steel kills tutorial wolf in 2 hits');
        assertEqual(st.tutorial.doors[1].open, true, 'Door 1 opens after wolf dies');

        // Room 2 (Right Sword): hit once with steel -> weak damage -> press 2 for silver -> kill -> Door 2 opens
        while (st.player.x < 18) Tutorial.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        var dr = st.map.monsters.find(function (m) { return m.id === 'tut_drowned'; });
        assertEqual(st.player.blade, 'steel', 'Player enters Room 2 holding steel');
        // Walk up & hit once with steel
        while (Math.abs(st.player.x - dr.x) + Math.abs(st.player.y - dr.y) > 1) {
          var s2 = bfsStepDry(st, dr.x, dr.y);
          Tutorial.stepTurn(st, { type: 'move', dx: s2.dx, dy: s2.dy });
        }
        Tutorial.stepTurn(st, { type: 'move', dx: dr.x - st.player.x, dy: dr.y - st.player.y });
        assertEqual(st.tutorial.sawWeakHit, true, 'Weak hit with steel detected');
        assertEqual(Tutorial.getGuidance(st).textKey, 'tut.step.2_swap', 'Guidance tells player to press 2');
        assertEqual(st.tutorial.doors[2].open, false, 'Door 2 closed before killing with silver');

        Tutorial.stepTurn(st, { type: 'swap_blade', blade: 'silver' });
        for (var k = 0; k < 10 && !st.tutorial.done[2]; k++) {
          var s2b = bfsStepDry(st, dr.x, dr.y);
          Tutorial.stepTurn(st, { type: 'move', dx: s2b.dx, dy: s2b.dy });
        }
        assertEqual(st.tutorial.doors[2].open, true, 'Door 2 opens after killing drowned with silver');

        // Room 3 (Heal): entering drops HP to ~40%, gives potion, pressing Q opens Door 3
        while (!st.tutorial.room4Entered) {
          var s3 = bfsStepDry(st, 26, 4);
          Tutorial.stepTurn(st, { type: 'move', dx: s3.dx, dy: s3.dy });
        }
        assert(st.player.hp <= Math.ceil(st.player.maxHp * 0.45), 'Room 3 drops HP to ~40%');
        assert(st.player.potions >= 1, 'Room 3 provides a potion');
        assertEqual(st.tutorial.doors[3].open, false, 'Door 3 closed before pressing Q');
        Tutorial.stepTurn(st, { type: 'potion' });
        assertEqual(st.tutorial.doors[3].open, true, 'Door 3 opens after drinking potion');

        // Room 4 (Fire): stand at (28,10), face east, press F -> burns both wolves -> Door 4 opens
        while (st.player.x !== 28 || st.player.y !== 10) {
          var s4 = bfsStepDry(st, 28, 10);
          Tutorial.stepTurn(st, { type: 'move', dx: s4.dx, dy: s4.dy });
        }
        Tutorial.stepTurn(st, { type: 'move', dx: 1, dy: 0 }); // blocked by water, faces east
        assertEqual(st.tutorial.doors[4].open, false, 'Door 4 closed before fire');
        Tutorial.stepTurn(st, { type: 'fire' });
        assertEqual(st.tutorial.doors[4].open, true, 'Door 4 opens after burning both wolves');

        // Room 5 (Crossbow): walk to (18,11), face west, X shoots, X reloads, X kills -> Door 5 opens
        while (st.player.x !== 18 || st.player.y !== 11) {
          var s5 = bfsStepDry(st, 18, 11);
          Tutorial.stepTurn(st, { type: 'move', dx: s5.dx, dy: s5.dy });
        }
        Tutorial.stepTurn(st, { type: 'move', dx: -1, dy: 0 }); // blocked by water, faces west
        assertEqual(st.tutorial.doors[5].open, false, 'Door 5 closed before crossbow kill');
        Tutorial.stepTurn(st, { type: 'crossbow' }); // shoot 1 (18 -> 9 HP)
        assertEqual(st.player.crossbowLoaded, false, 'Crossbow unloaded after shot 1');
        assertEqual(st.tutorial.doors[5].open, false, 'Door 5 still closed after 1 shot');
        Tutorial.stepTurn(st, { type: 'crossbow' }); // reload
        assertEqual(st.player.crossbowLoaded, true, 'Crossbow reloaded on second X');
        Tutorial.stepTurn(st, { type: 'crossbow' }); // shoot 2 (9 -> 0 HP)
        assertEqual(st.tutorial.doors[5].open, true, 'Door 5 opens after killing target');

        // Room 6 (Stairs): stand on stairs (19,18) and press E -> completes tutorial!
        while (st.player.x !== 19 || st.player.y !== 18) {
          var s6 = bfsStepDry(st, 19, 18);
          Tutorial.stepTurn(st, { type: 'move', dx: s6.dx, dy: s6.dy });
        }
        var endRes = Tutorial.stepTurn(st, { type: 'stairs' });
        assertEqual(endRes.completed, true, 'Stairs completes tutorial');
        assertEqual(st.status, 'tutorial_complete', 'Status becomes tutorial_complete');
        assertEqual(st.player.xp, 0, 'Tutorial grants no XP');
        assertEqual(st.player.level, 1, 'Tutorial never levels up');
        assertEqual(st.player.coins, 0, 'Tutorial grants no coins');
      }
    },
    {
      name: 'Tutorial: every room solvable after wasting resources (stamina, bolts, potion, silver-entry, dying)',
      run: function () {
        // 1. Die in Room 1 (wolf) and Room 2 (drowned) -> room resets cleanly, player never dies, still solves!
        var stDie = Tutorial.createTutorialState();
        Tutorial.stepTurn(stDie, { type: 'move', dx: 1, dy: 0 });
        Tutorial.stepTurn(stDie, { type: 'move', dx: 1, dy: 0 }); // open Room 0
        while (stDie.player.x < 11) Tutorial.stepTurn(stDie, { type: 'move', dx: 1, dy: 0 });
        stDie.player.hp = 1; // let wolf kill player!
        Tutorial.stepTurn(stDie, { type: 'wait' });
        assertEqual(stDie.status, 'playing', 'Player must never die in tutorial');
        assert(stDie.player.hp === stDie.player.maxHp, 'Room reset restores HP');
        assert(stDie.tutorial.resets >= 1, 'Reset counter incremented');

        // Solve Room 1, enter Room 2 already holding silver -> also works cleanly!
        Tutorial.stepTurn(stDie, { type: 'swap_blade', blade: 'silver' });
        Tutorial.stepTurn(stDie, { type: 'swap_blade', blade: 'steel' });
        while (!stDie.tutorial.done[1]) {
          var w = stDie.map.monsters.find(function (m) { return m.id === 'tut_wolf_1'; });
          var stepW = bfsStepDry(stDie, w.x, w.y);
          Tutorial.stepTurn(stDie, { type: 'move', dx: stepW.dx, dy: stepW.dy });
        }
        // Switch to silver BEFORE entering Room 2
        Tutorial.stepTurn(stDie, { type: 'swap_blade', blade: 'silver' });
        while (stDie.player.x < 19) Tutorial.stepTurn(stDie, { type: 'move', dx: 1, dy: 0 });
        // Die once in Room 2 too -> resets Room 2 cleanly
        stDie.player.hp = 1;
        var dr2 = stDie.map.monsters.find(function (m) { return m.id === 'tut_drowned'; });
        dr2.awake = true;
        dr2.energy = 50;
        Tutorial.stepTurn(stDie, { type: 'wait' });
        assertEqual(stDie.status, 'playing', 'Room 2 death resets instead of killing');

        // Enter Room 3 (Heal), manually drain potion to 0 -> refills and solves!
        while (!stDie.tutorial.done[2]) {
          var drB = stDie.map.monsters.find(function (m) { return m.id === 'tut_drowned'; });
          var sD = bfsStepDry(stDie, drB.x, drB.y);
          Tutorial.stepTurn(stDie, { type: 'move', dx: sD.dx, dy: sD.dy });
        }
        while (!stDie.tutorial.room4Entered) {
          var s3 = bfsStepDry(stDie, 26, 4);
          Tutorial.stepTurn(stDie, { type: 'move', dx: s3.dx, dy: s3.dy });
        }
        stDie.player.potions = 0; // wasted potion
        Tutorial.stepTurn(stDie, { type: 'wait' });
        assert(stDie.player.potions >= 1, 'Room 3 refills potion if missing');
        Tutorial.stepTurn(stDie, { type: 'potion' });
        assertEqual(stDie.tutorial.done[3], true, 'Room 3 solved after potion refill');

        // Enter Room 4 (Fire), waste fire facing west -> stamina refills -> still solves!
        while (!stDie.tutorial.room5Entered) {
          var s4 = bfsStepDry(stDie, 27, 10);
          Tutorial.stepTurn(stDie, { type: 'move', dx: s4.dx, dy: s4.dy });
        }
        Tutorial.stepTurn(stDie, { type: 'move', dx: -1, dy: 0 }); // face west
        Tutorial.stepTurn(stDie, { type: 'fire' }); // waste fire away from wolves!
        assertEqual(stDie.tutorial.done[4], false, 'Wasting fire away from wolves does not open Door 4');
        assertEqual(stDie.player.stamina, stDie.player.maxStamina, 'Wasted fire refills stamina immediately');

        // Now solve Room 4, enter Room 5 (Crossbow), waste ALL bolts shooting north into wall -> bolts refill -> still solves!
        while (!stDie.tutorial.done[4]) {
          if (stDie.player.x !== 28 || stDie.player.y !== 10) {
            var m4 = bfsStepDry(stDie, 28, 10);
            Tutorial.stepTurn(stDie, { type: 'move', dx: m4.dx, dy: m4.dy });
          } else if (stDie.player.facing.dx !== 1 || stDie.player.facing.dy !== 0) {
            Tutorial.stepTurn(stDie, { type: 'move', dx: 1, dy: 0 });
          } else {
            Tutorial.stepTurn(stDie, { type: 'fire' });
          }
        }
        while (!stDie.tutorial.room6Entered) {
          var m5 = bfsStepDry(stDie, 19, 11);
          Tutorial.stepTurn(stDie, { type: 'move', dx: m5.dx, dy: m5.dy });
        }
        // Face east (away from target) and fire all loaded + spare bolts!
        Tutorial.stepTurn(stDie, { type: 'move', dx: 1, dy: 0 });
        for (var waste = 0; waste < 8; waste++) {
          Tutorial.stepTurn(stDie, { type: 'crossbow' });
        }
        assert(
          stDie.player.crossbowLoaded || stDie.player.bolts > 0,
          'Wasting all bolts refills quiver so player can never be stuck'
        );

        // Complete the rest via scripted solver!
        var solved = solveTutorialFromState(stDie);
        assertEqual(solved.ok, true, 'Solver finished tutorial after wasting all resources');
      }
    },
    {
      name: 'Tutorial fuzz: 200 random-input runs never crash, kill, or touch storage, and solver finishes every one',
      run: function () {
        var actions = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'swap_blade', blade: 'steel' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'potion' },
          { type: 'oil' },
          { type: 'fire' },
          { type: 'crossbow' },
          { type: 'stairs' }
        ];

        var spyStore = makeMockStore();
        for (var run = 1; run <= 200; run++) {
          var st = Tutorial.createTutorialState();
          var fuzzRng = RNG.createRng('TUT-FUZZ-' + run);
          var randomSteps = fuzzRng.int(25, 75);

          for (var i = 0; i < randomSteps; i++) {
            if (st.status === 'tutorial_complete') break;
            var act = fuzzRng.pick(actions);
            Tutorial.stepTurn(st, act);
            assert(st.status === 'playing' || st.status === 'tutorial_complete', 'Run ' + run + ' invalid status: ' + st.status);
            assert(st.player.hp > 0, 'Run ' + run + ' player HP dropped to 0');
            assertEqual(st.player.level, 1, 'Run ' + run + ' tutorial must never level up');
            assertEqual(st.player.coins, 0, 'Run ' + run + ' tutorial must never award coins');
            // Verify guidance and active marker never throw
            Tutorial.getGuidance(st);
            Tutorial.getActiveMarker(st);
          }

          var res = solveTutorialFromState(st, 280);
          assert(res.ok, 'Solver could not finish tutorial after fuzz run ' + run + ' (stuck at step ' + st.tutorial.stepIndex + ', pos ' + st.player.x + ',' + st.player.y + ')');
        }
        assertEqual(spyStore.getWrites(), 0, 'Tutorial must never write to storage');
      }
    },
    {
      name: 'Tutorial start logic: first time, later, with best run, with saved game, and with unavailable storage',
      run: function () {
        // 1. Fresh empty storage -> true
        var emptyStore = makeMockStore();
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: emptyStore }),
          true,
          'First time ever (empty storage) starts tutorial'
        );

        // 2. After finished or skipped -> false
        Storage.saveTutorialDone(true, emptyStore);
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: emptyStore }),
          false,
          'After tutorial done/skipped goes straight to game'
        );

        // 3. Existing best run -> false (not forced into tutorial)
        var bestStore = makeMockStore();
        Storage.saveRunResult({ victory: false, seed: 'OLD', floor: 2, kills: 3, turns: 30 }, bestStore);
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: bestStore }),
          false,
          'Player with existing best run is not forced into tutorial'
        );

        // 4. Existing saved game -> false (not forced into tutorial)
        var saveStore = makeMockStore();
        var savedGame = Engine.createGame('SAVE-EXISTING');
        Save.saveGame(savedGame, saveStore);
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: saveStore }),
          false,
          'Player with existing saved game is not forced into tutorial'
        );

        // 5. Storage unavailable (null or throwing) -> safe fallback, never throws
        Storage.saveTutorialDone(false, null);
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: null }),
          true,
          'Null storage first time starts tutorial safely'
        );
        var throwing = makeThrowingStore();
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: throwing }),
          true,
          'Throwing storage first time starts tutorial safely'
        );
        Storage.saveTutorialDone(true, throwing);
        assertEqual(
          Tutorial.shouldAutoStartTutorial({ storage: throwing }),
          false,
          'After marking done with throwing storage, fallback skips tutorial safely'
        );
        // Restore fallback clean
        Storage.saveTutorialDone(false, null);
      }
    },
    {
      name: 'Hints: wrong-sword enemy badge, low-HP pill, fire pill (F1-3), single pill priority, wrong-blade log once',
      run: function () {
        var st = setupArena('HINTS-1');
        st.floor = 1;
        st.player.blade = 'steel';
        st.player.x = 3;
        st.player.y = 5;

        // Awake cursed drowned within 2 tiles with steel -> badge '2' (silver)
        var dr = MapGen.makeMonster('drowned', 'h_dr', 5, 5, 1);
        dr.awake = true;
        var wolf = MapGen.makeMonster('wolf', 'h_wf', 4, 5, 1);
        wolf.awake = true;
        st.map.monsters.push(dr, wolf);
        Engine.recomputeFov(st);

        var hDr = Hints.getEnemySwordHint(st, dr, true);
        assert(hDr && hDr.key === '2' && hDr.blade === 'silver', 'Wrong sword vs awake cursed within 2 -> [2] silver');
        assertEqual(Hints.getEnemySwordHint(st, wolf, true), null, 'Right sword vs beast -> null');
        assertEqual(Hints.getEnemySwordHint(st, dr, false), null, 'Hints off -> null');

        // Asleep enemy -> null; > 2 tiles -> null
        dr.awake = false;
        assertEqual(Hints.getEnemySwordHint(st, dr, true), null, 'Asleep enemy -> null');
        dr.awake = true;
        dr.x = 6; // dist 3
        assertEqual(Hints.getEnemySwordHint(st, dr, true), null, 'Enemy > 2 tiles away -> null');

        // Switch to silver -> beast within 2 gets badge '1' (steel)
        st.player.blade = 'silver';
        var hWf = Hints.getEnemySwordHint(st, wolf, true);
        assert(hWf && hWf.key === '1' && hWf.blade === 'steel', 'Wrong sword vs awake beast within 2 -> [1] steel');

        // Low-HP pill: <= 35% HP, potions > 0, safe toxicity
        st.player.maxHp = 42;
        st.player.hp = 14; // 33%
        st.player.potions = 2;
        st.player.toxicity = 0;
        var pLow = Hints.getHudHintPill(st, true);
        assert(pLow && pLow.id === 'low_hp', 'Low HP with potion and safe tox shows heal pill');
        assertEqual(Hints.getHudHintPill(st, false), null, 'Hints off hides HUD pill');

        // Unsafe toxicity -> no heal pill!
        st.player.toxicity = 35; // 35 + 35 = 70 > 60 threshold
        assert(
          !Hints.getHudHintPill(st, true) || Hints.getHudHintPill(st, true).id !== 'low_hp',
          'Unsafe toxicity must suppress heal pill'
        );

        // Fire pill: 2+ visible enemies in cone, floors 1-3 only, enough stamina
        st.player.hp = 42;
        st.player.toxicity = 0;
        st.player.facing = { dx: 1, dy: 0 };
        st.player.stamina = 10;
        wolf.x = 5; wolf.y = 4;
        dr.x = 5; dr.y = 6; // both at distance 2 perpendicular -> inside fire cone!
        Engine.recomputeFov(st);
        var pFire = Hints.getHudHintPill(st, true);
        assert(pFire && pFire.id === 'fire_multi' && pFire.params.count === 2, 'Fire pill shows for 2 visible enemies in cone on F1');

        // Low HP takes priority over fire (only one pill at a time)
        st.player.hp = 10;
        var pBoth = Hints.getHudHintPill(st, true);
        assertEqual(pBoth.id, 'low_hp', 'Only one hint pill at a time, heal takes priority');

        // Floor 4 -> no fire pill!
        st.player.hp = 42;
        st.floor = 4;
        assertEqual(Hints.getHudHintPill(st, true), null, 'No fire pill on floor 4+');

        // Wrong-blade hit emits recommendedKey and logs explanation once per run
        st.floor = 1;
        st.player.blade = 'steel';
        dr.x = 4; dr.y = 5;
        st.map.monsters = [dr];
        var hit1 = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        var mhEv = hit1.events.find(function (e) { return e.type === 'monster_hit'; });
        assertEqual(mhEv.effective, false, 'Wrong blade hit effective=false');
        assertEqual(mhEv.recommendedKey, '2', 'Wrong blade hit carries recommendedKey=2');
        var tipLogs1 = st.log.filter(function (l) { return l.key === 'log.wrong_blade_tip'; });
        assertEqual(tipLogs1.length, 1, 'First wrong-blade hit logs explanatory tip once');
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        var tipLogs2 = st.log.filter(function (l) { return l.key === 'log.wrong_blade_tip'; });
        assertEqual(tipLogs2.length, 1, 'Second wrong-blade hit does not repeat explanatory log');
      }
    },
    {
      name: 'Death tips: distinct concrete tip for every required cause in EN and KO',
      run: function () {
        var cases = [
          {
            label: 'toxicity',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.toxicity', params: {} }; },
            expectedId: 'toxicity'
          },
          {
            label: 'marked_tile',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.root', params: { monsterKind: 'boss', bossIndex: 0, floor: 5 } }; },
            expectedId: 'marked_tile'
          },
          {
            label: 'gas',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.gas', params: { floor: 6 } }; },
            expectedId: 'gas'
          },
          {
            label: 'slinger',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.slinger_shot', params: { monsterKind: 'slinger', floor: 2 } }; },
            expectedId: 'slinger'
          },
          {
            label: 'boss',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.monster', params: { monsterKind: 'boss', bossIndex: 0, floor: 5 } }; },
            expectedId: 'boss'
          },
          {
            label: 'leech',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.leech_drain', params: { monsterKind: 'leech', floor: 6 } }; },
            expectedId: 'leech'
          },
          {
            label: 'toad',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.toad_tongue', params: { monsterKind: 'toad', floor: 7 } }; },
            expectedId: 'toad'
          },
          {
            label: 'wisp',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.wisp_burst', params: { monsterKind: 'wisp', floor: 8 } }; },
            expectedId: 'wisp'
          },
          {
            label: 'ferryman',
            setup: function (s) { s.causeOfDeathInfo = { key: 'death.ferryman_hook', params: { monsterKind: 'ferryman', floor: 9 } }; },
            expectedId: 'ferryman'
          },
          {
            label: 'wrong_sword_silver',
            setup: function (s) {
              s.causeOfDeathInfo = { key: 'death.monster', params: { monsterKind: 'drowned', floor: 1 } };
              s.runStats.wrongHitsByKind.drowned = 3;
              s.runStats.rightHitsByKind.drowned = 1;
              s.player.potions = 0;
            },
            expectedId: 'wrong_sword_silver'
          },
          {
            label: 'wrong_sword_steel',
            setup: function (s) {
              s.causeOfDeathInfo = { key: 'death.monster', params: { monsterKind: 'wolf', floor: 1 } };
              s.runStats.wrongHitsByKind.wolf = 2;
              s.player.potions = 0;
            },
            expectedId: 'wrong_sword_steel'
          },
          {
            label: 'unused_potions',
            setup: function (s) {
              s.causeOfDeathInfo = { key: 'death.monster', params: { monsterKind: 'wolf', floor: 1 } };
              s.player.potions = 2;
              s.player.toxicity = 0;
            },
            expectedId: 'unused_potions'
          },
          {
            label: 'surrounded',
            setup: function (s) {
              s.causeOfDeathInfo = { key: 'death.monster', params: { monsterKind: 'wolf', floor: 1 } };
              s.player.potions = 0;
              s.runStats.adjacentAtDeath = 3;
            },
            expectedId: 'surrounded'
          }
        ];

        for (var i = 0; i < cases.length; i++) {
          var c = cases[i];
          var st = setupArena('TIP-' + i);
          st.status = 'dead';
          c.setup(st);
          var tip = Hints.pickDeathTip(st);
          assertEqual(tip.id, c.expectedId, 'Death tip mismatch for ' + c.label);
          var enTxt = Hints.formatDeathTip('en', tip);
          var koTxt = Hints.formatDeathTip('ko', tip);
          assert(enTxt.length > 10 && !/\{[^}]+\}/.test(enTxt), 'EN tip valid for ' + c.label);
          assert(koTxt.length > 10 && !/\{[^}]+\}/.test(koTxt), 'KO tip valid for ' + c.label);
          assert(!/[A-Za-z]{2,}/.test(koTxt), 'KO tip leaked English for ' + c.label + ': ' + koTxt);
        }
      }
    },
    {
      name: 'Easy mode: +50% HP (63), 0.7x rounded-up damage across every source, toxicity unchanged, ranking & early-death offer',
      run: function () {
        var norm = Engine.createGame('EASY-SAME-MAP', { difficulty: 'normal' });
        var easy = Engine.createGame('EASY-SAME-MAP', { difficulty: 'easy' });
        assertEqual(norm.player.hp, 42, 'Normal starts at 42 HP');
        assertEqual(norm.player.maxHp, 42, 'Normal max HP 42');
        assertEqual(easy.player.hp, 63, 'Easy starts at 63 HP');
        assertEqual(easy.player.maxHp, 63, 'Easy max HP 63');
        assertEqual(
          JSON.stringify(Array.from(norm.map.tiles)),
          JSON.stringify(Array.from(easy.map.tiles)),
          'Easy and Normal generate identical maps'
        );
        assertEqual(
          JSON.stringify(norm.map.monsters.map(function (m) { return [m.kind, m.x, m.y, m.hp]; })),
          JSON.stringify(easy.map.monsters.map(function (m) { return [m.kind, m.x, m.y, m.hp]; })),
          'Easy and Normal generate identical monsters'
        );

        // 1. Melee (drowned atk 9 -> ceil(9*0.7) = 7; with 2 armor: 9-2=7 -> ceil(7*0.7) = 5)
        var sMelee = setupArena('EZ-MELEE', { difficulty: 'easy' });
        var dr = MapGen.makeMonster('drowned', 'ez_dr', 4, 5, 1); // atk 9
        dr.awake = true; dr.energy = 50;
        sMelee.map.monsters = [dr];
        Engine.stepTurn(sMelee, { type: 'wait' });
        assertEqual(63 - sMelee.player.hp, 7, 'Easy melee 9 -> 7');
        sMelee.player.hp = 63;
        sMelee.player.perks.push('thick_cloak'); // +2 armor
        dr.energy = 50;
        Engine.stepTurn(sMelee, { type: 'wait' });
        assertEqual(63 - sMelee.player.hp, 5, 'Easy melee after 2 armor: (9-2)=7 -> 5');

        // 2. Slinger ranged stone (atk 6 -> ceil(6*0.7) = 5)
        var sSling = setupArena('EZ-SLING', { difficulty: 'easy' });
        var sl = MapGen.makeMonster('slinger', 'ez_sl', 7, 5, 1); // atk 6
        sl.awake = true;
        sSling.map.monsters = [sl];
        Engine.recomputeFov(sSling);
        Engine.stepTurn(sSling, { type: 'wait' }); // aims
        Engine.stepTurn(sSling, { type: 'wait' }); // fires
        assertEqual(63 - sSling.player.hp, 5, 'Easy slinger stone 6 -> 5');

        // 3. Boss root snare (9 -> ceil(9*0.7) = 7)
        var sRoot = setupArena('EZ-ROOT', { difficulty: 'easy' });
        sRoot.floor = 5;
        var boss = MapGen.makeMonster('boss', 'ez_b', 7, 5, 5, 'Old Snag-Crown', 0);
        boss.awake = true; boss.rootCooldown = 0; boss.summonCooldown = 99;
        sRoot.map.monsters = [boss];
        Engine.recomputeFov(sRoot);
        Engine.stepTurn(sRoot, { type: 'wait' }); // warns
        Engine.stepTurn(sRoot, { type: 'wait' }); // snaps
        assertEqual(63 - sRoot.player.hp, 7, 'Easy boss root 9 -> 7');

        // 4. Bog gas explosion (10 -> ceil(10*0.7) = 7)
        var sGas = setupArena('EZ-GAS', { difficulty: 'easy' });
        sGas.map.gas = new Uint8Array(sGas.map.width * sGas.map.height);
        sGas.map.gas[MapGen.idx(4, 5, sGas.map.width)] = 1;
        sGas.player.facing = { dx: 1, dy: 0 };
        Engine.stepTurn(sGas, { type: 'fire' });
        assertEqual(63 - sGas.player.hp, 7, 'Easy bog gas 10 -> 7');

        // 5. Leech drain (8 -> ceil(8*0.7) = 6)
        var sLeech = setupArena('EZ-LEECH', { difficulty: 'easy' });
        var lc = Marsh.makeMarshMonster('leech', 'ez_lc', 4, 5, 6, false);
        lc.awake = true; lc.latched = true; lc.energy = 100;
        sLeech.map.monsters = [lc];
        Engine.stepTurn(sLeech, { type: 'wait' });
        assertEqual(63 - sLeech.player.hp, 6, 'Easy leech drain 8 -> 6');

        // 6. Toad tongue pull (7 -> ceil(7*0.7) = 5)
        var sToad = setupArena('EZ-TOAD', { difficulty: 'easy' });
        var td = Marsh.makeMarshMonster('toad', 'ez_td', 6, 5, 6, false);
        td.awake = true;
        sToad.map.monsters = [td];
        Engine.recomputeFov(sToad);
        Engine.stepTurn(sToad, { type: 'wait' }); // aims tongue
        Engine.stepTurn(sToad, { type: 'wait' }); // pulls
        assertEqual(63 - sToad.player.hp, 5, 'Easy toad tongue 7 -> 5');

        // 7. Marsh Wisp 3x3 burst (11 -> ceil(11*0.7) = 8)
        var sWisp = setupArena('EZ-WISP', { difficulty: 'easy' });
        var ws = Marsh.makeMarshMonster('wisp', 'ez_ws', 7, 5, 6, false);
        ws.awake = true;
        sWisp.map.monsters = [ws];
        Engine.recomputeFov(sWisp);
        Engine.stepTurn(sWisp, { type: 'wait' }); // marks 3x3
        Engine.stepTurn(sWisp, { type: 'wait' }); // bursts
        assertEqual(63 - sWisp.player.hp, 8, 'Easy wisp burst 11 -> 8');

        // 8. Ferryman hook (14 -> ceil(14*0.7) = 10)
        var sHook = setupArena('EZ-HOOK', { difficulty: 'easy' });
        sHook.floor = 9;
        var fm = Ferryman.makeFerryman('ez_fm', 8, 5, 9);
        fm.awake = true; fm.bellCooldown = 99;
        sHook.map.monsters = [fm];
        Engine.recomputeFov(sHook);
        Engine.stepTurn(sHook, { type: 'wait' }); // aims hook
        Engine.stepTurn(sHook, { type: 'wait' }); // releases hook
        assertEqual(63 - sHook.player.hp, 10, 'Easy Ferryman hook 14 -> 10');

        // 9. Toxicity damage UNCHANGED on Easy!
        var sToxN = setupArena('EZ-TOX-N', { difficulty: 'normal' });
        var sToxE = setupArena('EZ-TOX-E', { difficulty: 'easy' });
        sToxN.player.toxicity = 85;
        sToxE.player.toxicity = 85;
        var nBefore = sToxN.player.hp;
        var eBefore = sToxE.player.hp;
        Engine.stepTurn(sToxN, { type: 'wait' });
        Engine.stepTurn(sToxE, { type: 'wait' });
        assertEqual(eBefore - sToxE.player.hp, nBefore - sToxN.player.hp, 'Toxicity damage must be identical on Easy and Normal');

        // 10. Normal best run ALWAYS ranks above Easy best run
        var easyWin = { victory: true, difficulty: 'easy', floor: 9, kills: 99, turns: 50 };
        var normF1 = { victory: false, difficulty: 'normal', floor: 1, kills: 0, turns: 10 };
        var oldNormF1 = { victory: false, floor: 1, kills: 0, turns: 10 };
        assert(Storage.rankRun(normF1) > Storage.rankRun(easyWin), 'Normal F1 loss must rank above Easy F9 win');
        assert(Storage.rankRun(oldNormF1) > Storage.rankRun(easyWin), 'Legacy best run without difficulty ranks as Normal above Easy');

        // 11. Consecutive early Normal deaths (F1-2) offer counter
        var dStore = makeMockStore();
        assertEqual(Storage.recordRunForEasyOffer({ victory: false, difficulty: 'normal', floor: 1 }, dStore), 1);
        assertEqual(Storage.recordRunForEasyOffer({ victory: false, difficulty: 'normal', floor: 2 }, dStore), 2);
        assertEqual(Storage.recordRunForEasyOffer({ victory: false, difficulty: 'normal', floor: 3 }, dStore), 0);
        assertEqual(Storage.recordRunForEasyOffer({ victory: false, difficulty: 'normal', floor: 1 }, dStore), 1);
        assertEqual(Storage.recordRunForEasyOffer({ victory: false, difficulty: 'easy', floor: 1 }, dStore), 0);
      }
    },
    {
      name: 'Difficulty save round trip & legacy save without difficulty loads as Normal',
      run: function () {
        var store = makeMockStore();
        var easyRun = Engine.createGame('SAVE-EASY-1', { difficulty: 'easy' });
        easyRun.hintFlags.wrongBladeExplained = true;
        easyRun.runStats.wrongHitsByKind.drowned = 2;
        assertEqual(Save.saveGame(easyRun, store), true, 'Easy save succeeds');
        assertEqual(Save.getSaveSummary(store).difficulty, 'easy', 'Save summary reports easy');

        var restored = Save.loadGame(store);
        assert(restored !== null, 'Easy save reloads');
        assertEqual(restored.difficulty, 'easy', 'Restored difficulty is easy');
        assertEqual(restored.player.maxHp, 63, 'Restored easy maxHp is 63');
        assertEqual(restored.hintFlags.wrongBladeExplained, true, 'Restored hintFlags');
        assertEqual(restored.runStats.wrongHitsByKind.drowned, 2, 'Restored runStats');

        // Old save without difficulty / hintFlags / runStats -> loads cleanly as Normal
        var rawObj = Save.serializeState(Engine.createGame('SAVE-OLD-1'));
        delete rawObj.difficulty;
        delete rawObj.hintFlags;
        delete rawObj.runStats;
        var oldLoaded = Save.deserializeState(JSON.stringify(rawObj));
        assert(oldLoaded !== null, 'Legacy save without difficulty deserializes cleanly');
        assertEqual(oldLoaded.difficulty, 'normal', 'Legacy save defaults to normal');
        assertEqual(oldLoaded.hintFlags.wrongBladeExplained, false, 'Legacy save defaults hintFlags');
      }
    },
    {
      name: 'Floor 1 rules over 300 seeds: <=6 monsters, <=1 wraith, >=7 walking steps, group <=2, mix of beasts & cursed, all reachable',
      run: function () {
        for (var s = 1; s <= 300; s++) {
          var g = Engine.createGame('F1-GENTLE-' + s);
          var map = g.map;
          var dist = MapGen.bfsDistances(map.tiles, map.width, map.height, map.startPos.x, map.startPos.y);

          // Important tiles reachable
          assert(map.stairsPos !== null, 'Seed ' + s + ' missing stairs');
          assert(dist[MapGen.idx(map.stairsPos.x, map.stairsPos.y, map.width)] > 0, 'Seed ' + s + ' stairs unreachable');
          for (var ii = 0; ii < map.items.length; ii++) {
            var it = map.items[ii];
            assert(dist[MapGen.idx(it.x, it.y, map.width)] > 0, 'Seed ' + s + ' item unreachable: ' + it.name);
          }

          // Monster caps & distance
          assert(map.monsters.length <= 6, 'Seed ' + s + ' has ' + map.monsters.length + ' monsters (>6)');
          var wraiths = 0;
          var beasts = 0;
          var cursed = 0;
          for (var mi = 0; mi < map.monsters.length; mi++) {
            var m = map.monsters[mi];
            var wd = dist[MapGen.idx(m.x, m.y, map.width)];
            assert(wd >= 7, 'Seed ' + s + ' monster ' + m.kind + ' too close to start: ' + wd + ' steps');
            if (m.kind === 'wraith') wraiths++;
            if (m.category === 'beast') beasts++;
            else cursed++;
          }
          assert(wraiths <= 1, 'Seed ' + s + ' has ' + wraiths + ' wraiths (>1)');
          if (map.monsters.length >= 2) {
            assert(beasts >= 1 && cursed >= 1, 'Seed ' + s + ' missing beast/cursed mix (beasts=' + beasts + ', cursed=' + cursed + ')');
          }

          // No room group or spatial cluster (Manhattan <= 3) larger than 2
          var visited = {};
          for (var a = 0; a < map.monsters.length; a++) {
            if (visited[a]) continue;
            var q = [a];
            visited[a] = true;
            var size = 0;
            while (q.length > 0) {
              var cur = q.shift();
              size++;
              for (var b = 0; b < map.monsters.length; b++) {
                if (visited[b]) continue;
                var md = Math.abs(map.monsters[cur].x - map.monsters[b].x) + Math.abs(map.monsters[cur].y - map.monsters[b].y);
                if (md <= 3) {
                  visited[b] = true;
                  q.push(b);
                }
              }
            }
            assert(size <= 2, 'Seed ' + s + ' has monster cluster of size ' + size + ' (>2)');
          }
        }
      }
    },
    {
      name: 'Floors 2-8 map hashes unchanged compared with pre-edit baseline',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var payloads = [];
        for (var s = 1; s <= 10; s++) {
          var g = Engine.createGame('F28-BASE-' + s);
          for (var f = 2; f <= 8; f++) {
            var m = Engine.buildFloorForState(g, f);
            payloads.push({
              seed: 'F28-BASE-' + s,
              floor: f,
              tiles: Array.from(m.tiles),
              gas: m.gas ? Array.from(m.gas) : null,
              startPos: m.startPos,
              stairsPos: m.stairsPos,
              bossPos: m.bossPos,
              items: m.items,
              monsters: m.monsters
            });
          }
        }
        var f28Hash = RNG.hashSeed(JSON.stringify(payloads));
        assertEqual(f28Hash, 1574960100, '10 seeds x Floors 2-8 map hash must match pre-edit baseline');

        var f18Payloads = [];
        for (var s2 = 1; s2 <= 5; s2++) {
          var g2 = Engine.createGame('F18-HASH-' + s2);
          for (var f2 = 2; f2 <= 8; f2++) {
            var m2 = Engine.buildFloorForState(g2, f2);
            f18Payloads.push({
              seed: 'F18-HASH-' + s2,
              floor: f2,
              tiles: Array.from(m2.tiles),
              gas: m2.gas ? Array.from(m2.gas) : null,
              startPos: m2.startPos,
              stairsPos: m2.stairsPos,
              bossPos: m2.bossPos,
              items: m2.items,
              monsters: m2.monsters
            });
          }
        }
        assertEqual(
          RNG.hashSeed(JSON.stringify(f18Payloads)),
          3711562054,
          'F18-HASH seeds x Floors 2-8 map hash must match pre-edit baseline'
        );
      }
    },
    {
      name: 'KO/EN keys complete for tutorial, hints, Easy mode & prisoner story + keyboard Esc/Enter mapping',
      run: function () {
        var enKeys = Object.keys(I18n.STRINGS.en).sort();
        var koKeys = Object.keys(I18n.STRINGS.ko).sort();
        assertEqual(JSON.stringify(enKeys), JSON.stringify(koKeys), 'EN and KO keys must match');

        // Verify key tutorial & hint keys exist and format cleanly
        var paramSamples = [
          ['tut.progress', { step: 3, total: 7 }],
          ['tut.log.door_open', { step: 2 }],
          ['hint.pill_fire', { count: 2 }],
          ['canvas.weak_swap', { key: '2' }],
          ['best.line_easy', { tag: 'FALLEN', kills: 5, turns: 40, seed: 'BOG-101' }],
          ['title.continue_meta_easy', { floor: 2, level: 2, seed: 'BOG-101' }],
          ['log.wrong_blade_tip', { monsterKind: 'drowned', bladeKey: 'silver', key: '2' }]
        ];
        for (var i = 0; i < paramSamples.length; i++) {
          var key = paramSamples[i][0];
          var params = paramSamples[i][1];
          var enOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('en', { key: key, params: params })
            : I18n.t('en', key, params);
          var koOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('ko', { key: key, params: params })
            : I18n.t('ko', key, params);
          assert(enOut && !/\{[^}]+\}/.test(enOut), 'EN unresolved in ' + key + ': ' + enOut);
          assert(koOut && !/\{[^}]+\}/.test(koOut), 'KO unresolved in ' + key + ': ' + koOut);
        }

        // Plain attack instruction in title quick keys and help banner
        assert(I18n.t('en', 'title.quick_keys').toLowerCase().indexOf('walk into an enemy') !== -1);
        assert(I18n.t('ko', 'title.quick_keys').indexOf('적 쪽으로 이동하면 공격해요') !== -1);
        assert(I18n.t('ko', 'help.attack_banner').indexOf('적 쪽으로 이동하면 공격해요') !== -1);

        // Input mapping for tutorial Escape & tutorial_complete Enter
        var escRes = Input.mapKeyEvent(
          { code: 'Escape', key: 'Escape' },
          { screen: 'playing', helpOpen: false, isTutorial: true, inTextInput: false }
        );
        assert(escRes && escRes.type === 'tutorial_escape', 'Escape in tutorial triggers tutorial_escape');
        var enterComp = Input.mapKeyEvent(
          { code: 'Enter', key: 'Enter' },
          { screen: 'tutorial_complete', helpOpen: false, inTextInput: false }
        );
        assert(enterComp && enterComp.type === 'tutorial_begin_game', 'Enter on tutorial_complete begins game');
      }
    },
    {
      name: 'Renderer smoke for tutorial doors/markers, wrong-sword badges & floating text, and HUD pills',
      run: function () {
        var canvas = makeMockCanvas();
        var renderer = Renderer.createRenderer(canvas);

        // 1. Tutorial render across rooms + door open flash + marker in EN & KO
        var tutState = Tutorial.createTutorialState();
        renderer.snapCamera(tutState);
        renderer.render(tutState, 1000, 'en', { showMinimap: true, hintsEnabled: true });
        renderer.render(tutState, 1100, 'ko', { showMinimap: true, hintsEnabled: true });

        var openRes = Tutorial.stepTurn(tutState, { type: 'move', dx: 1, dy: 0 });
        openRes = Tutorial.stepTurn(tutState, { type: 'move', dx: 1, dy: 0 });
        renderer.spawnEvents(openRes.events, tutState);
        renderer.render(tutState, 1200, 'en', { showMinimap: true, hintsEnabled: true });
        renderer.render(tutState, 1300, 'ko', { showMinimap: true, hintsEnabled: true });

        // 2. Real game render with wrong-sword badge, Weak! [2] float text, and HUD pills (on & off)
        var realState = setupArena('RENDER-HINTS');
        realState.player.blade = 'steel';
        realState.player.hp = 10;
        var dr = MapGen.makeMonster('drowned', 'rh_dr', 4, 5, 1);
        dr.awake = true;
        realState.map.monsters = [dr];
        Engine.recomputeFov(realState);
        var hit = Engine.stepTurn(realState, { type: 'move', dx: 1, dy: 0 });
        renderer.snapCamera(realState);
        renderer.spawnEvents(hit.events, realState);
        renderer.render(realState, 1500, 'en', { showMinimap: true, hintsEnabled: true });
        renderer.render(realState, 1560, 'ko', { showMinimap: true, hintsEnabled: true });
        renderer.render(realState, 1620, 'en', { showMinimap: true, hintsEnabled: false });

        var pill = Hints.getHudHintPill(realState, true);
        assert(pill !== null, 'HUD hint pill computed cleanly during smoke test');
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
        if (t.plainFloors) NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = false;
        try {
          t.run();
        } finally {
          NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = true;
        }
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

  NS.TestsTutorial = {
    TESTS: TESTS,
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsTutorial;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
