(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);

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

  // Helper to construct a clean open room test map inside an existing game state
  function setupArena(seed, w, h) {
    var state = Engine.createGame(seed || 'ARENA-1');
    w = w || 13;
    h = h || 11;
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
      startPos: { x: 2, y: 5 },
      stairsPos: null,
      bossPos: null,
      items: [],
      monsters: []
    };
    state.player.x = 2;
    state.player.y = 5;
    state.pendingRoots = [];
    Engine.recomputeFov(state);
    return state;
  }

  function snapshotState(state) {
    return JSON.stringify({
      seed: state.seed,
      floor: state.floor,
      turns: state.turns,
      kills: state.kills,
      status: state.status,
      contract: state.contract,
      player: state.player,
      tiles: Array.from(state.map.tiles),
      items: state.map.items,
      monsters: state.map.monsters.map(function (m) {
        return { kind: m.kind, x: m.x, y: m.y, hp: m.hp, fleeing: m.fleeing };
      })
    });
  }

  var TESTS = [
    {
      name: 'Determinism: same seed produces identical map and same inputs produce identical game state',
      run: function () {
        var g1 = Engine.createGame('SLAVIC-42');
        var g2 = Engine.createGame('SLAVIC-42');
        assertEqual(snapshotState(g1), snapshotState(g2), 'Initial state must match for same seed');

        var actions = [
          { type: 'wait' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'oil' },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'fire' },
          { type: 'potion' },
          { type: 'wait' }
        ];
        for (var i = 0; i < actions.length; i++) {
          Engine.stepTurn(g1, actions[i]);
          Engine.stepTurn(g2, actions[i]);
        }
        assertEqual(snapshotState(g1), snapshotState(g2), 'Post-input state must match for same seed');

        var g3 = Engine.createGame('SLAVIC-43');
        assert(
          JSON.stringify(Array.from(g1.map.tiles)) !== JSON.stringify(Array.from(g3.map.tiles)),
          'Different seeds should produce different maps'
        );
      }
    },
    {
      name: 'Reachability: stairs/boss and all items reachable across all 5 floors for 250 seeds',
      run: function () {
        var seedsChecked = 250;
        var floorsChecked = 0;
        for (var s = 1; s <= seedsChecked; s++) {
          var state = Engine.createGame('REACH-SEED-' + s);
          for (var floor = 1; floor <= Engine.MAX_FLOOR; floor++) {
            var floorRng = RNG.createRng(state.floorSeeds[floor - 1]);
            var map = MapGen.generateFloor(floorRng, floor, {
              bossName: state.contract.bossName,
              ownedGear: {},
              spawnedGearIds: {}
            });
            var dist = MapGen.bfsDistances(
              map.tiles,
              map.width,
              map.height,
              map.startPos.x,
              map.startPos.y
            );

            if (floor < 5) {
              assert(map.stairsPos !== null, 'Floor ' + floor + ' seed ' + s + ' missing stairs');
              var sd = dist[MapGen.idx(map.stairsPos.x, map.stairsPos.y, map.width)];
              assert(
                sd >= 0,
                'Stairs unreachable on floor ' + floor + ' seed ' + s
              );
            } else {
              assert(map.stairsPos === null, 'Floor 5 should not have stairs down');
              assert(map.bossPos !== null, 'Floor 5 seed ' + s + ' missing boss');
              var bd = dist[MapGen.idx(map.bossPos.x, map.bossPos.y, map.width)];
              assert(
                bd >= 0,
                'Boss unreachable on floor 5 seed ' + s
              );
              var hasBoss = map.monsters.some(function (m) {
                return m.isBoss;
              });
              assert(hasBoss, 'Floor 5 seed ' + s + ' missing boss monster entity');
            }

            assert(map.items.length > 0, 'Floor ' + floor + ' seed ' + s + ' has no items');
            for (var ii = 0; ii < map.items.length; ii++) {
              var it = map.items[ii];
              var idist = dist[MapGen.idx(it.x, it.y, map.width)];
              assert(
                idist >= 0,
                'Item ' + it.name + ' unreachable on floor ' + floor + ' seed ' + s
              );
            }
            floorsChecked++;
          }
        }
        assertEqual(floorsChecked, seedsChecked * 5, 'Expected 1250 floors verified');
      }
    },
    {
      name: 'Blade effectiveness: steel vs beast, silver vs cursed, wrong blade clearly reduced, swap costs a turn',
      run: function () {
        var state = setupArena('BLADE-1');
        var wolf = MapGen.makeMonster('wolf', 't_wolf', 3, 5, 1);
        var drowned = MapGen.makeMonster('drowned', 't_drowned', 4, 5, 1);

        state.player.blade = 'steel';
        var steelVsWolf = Engine.computePlayerMeleeDamage(state, wolf);
        var steelVsDrowned = Engine.computePlayerMeleeDamage(state, drowned);

        assert(steelVsWolf.effective, 'Steel should be effective vs beast');
        assert(!steelVsDrowned.effective, 'Steel should be ineffective vs cursed');
        assert(
          steelVsWolf.damage >= steelVsDrowned.damage * 2,
          'Steel should deal clearly more damage to beast than to cursed'
        );

        var turnsBeforeSwap = state.turns;
        var swapRes = Engine.stepTurn(state, { type: 'swap_blade', blade: 'silver' });
        assert(swapRes.acted, 'Swapping to silver should succeed');
        assertEqual(state.player.blade, 'silver', 'Blade should now be silver');
        assertEqual(state.turns, turnsBeforeSwap + 1, 'Swapping blades must cost 1 turn');

        var silverVsDrowned = Engine.computePlayerMeleeDamage(state, drowned);
        var silverVsWolf = Engine.computePlayerMeleeDamage(state, wolf);

        assert(silverVsDrowned.effective, 'Silver should be effective vs cursed');
        assert(!silverVsWolf.effective, 'Silver should be ineffective vs beast');
        assert(
          silverVsDrowned.damage >= silverVsWolf.damage * 2,
          'Silver should deal clearly more damage to cursed than to beast'
        );
      }
    },
    {
      name: 'Toxicity: potions heal & add toxicity, fades over turns, excessive toxicity hurts and can kill',
      run: function () {
        var state = setupArena('TOX-1');
        state.player.hp = 20;
        state.player.potions = 4;

        // First potion heals and adds toxicity without crossing threshold (60)
        var r1 = Engine.stepTurn(state, { type: 'potion' });
        assert(r1.acted, 'Drinking first potion should consume a turn');
        assert(state.player.hp > 20, 'Potion should heal player');
        assert(state.player.toxicity > 0 && state.player.toxicity < 60, 'First potion should add safe toxicity');

        var toxAfterFirst = state.player.toxicity;
        Engine.stepTurn(state, { type: 'wait' });
        assert(state.player.toxicity < toxAfterFirst, 'Toxicity must fade over turns');

        // Drink two more potions quickly to push toxicity well above threshold
        state.player.hp = state.player.maxHp;
        Engine.stepTurn(state, { type: 'potion' });
        var hpBeforeOverdose = state.player.hp;
        Engine.stepTurn(state, { type: 'potion' });
        assert(
          state.player.hp < hpBeforeOverdose,
          'Exceeding toxicity threshold must deal toxicity damage'
        );

        // Low HP + high toxicity must kill the player with toxicity cause of death
        state.player.hp = 2;
        state.player.toxicity = 90;
        Engine.stepTurn(state, { type: 'wait' });
        assertEqual(state.status, 'dead', 'Overdose should kill player at low HP');
        assert(
          state.causeOfDeath && state.causeOfDeath.toLowerCase().indexOf('toxicity') !== -1,
          'Cause of death should cite toxicity'
        );
      }
    },
    {
      name: 'Wolf fleeing: badly hurt wolf enters fleeing state and moves away from player',
      run: function () {
        var state = setupArena('WOLF-1');
        state.player.x = 5;
        state.player.y = 5;
        state.player.blade = 'steel';

        var wolf = MapGen.makeMonster('wolf', 't_wolf', 6, 5, 1);
        wolf.awake = true;
        // Make wolf survive 1 hit at low HP so fleeing triggers cleanly
        wolf.hp = 10;
        wolf.maxHp = 11;
        state.map.monsters.push(wolf);
        Engine.recomputeFov(state);

        // Bump attack wolf (deals 7 steel dmg -> 3 HP left <= 40% maxHp)
        var distBefore = Math.abs(wolf.x - state.player.x) + Math.abs(wolf.y - state.player.y);
        Engine.stepTurn(state, { type: 'move', dx: 1, dy: 0 });
        assert(wolf.hp > 0, 'Wolf should still be alive after one 7-dmg hit');
        assert(wolf.fleeing, 'Badly hurt wolf should enter fleeing state');

        var distAfter = Math.abs(wolf.x - state.player.x) + Math.abs(wolf.y - state.player.y);
        assert(distAfter > distBefore, 'Fleeing wolf must increase distance from player');
      }
    },
    {
      name: 'Wraith wall movement & intangibility: passes through walls and ignores attack while misty',
      run: function () {
        var state = setupArena('WRAITH-1');
        // Build a solid vertical wall down x = 5 separating player (4,5) and wraith (6,5)
        for (var y = 1; y < state.map.height - 1; y++) {
          state.map.tiles[MapGen.idx(5, y, state.map.width)] = MapGen.TILE.WALL;
        }
        state.player.x = 4;
        state.player.y = 5;
        state.player.blade = 'silver';

        var wraith = MapGen.makeMonster('wraith', 't_wraith', 6, 5, 1);
        wraith.awake = true;
        state.map.monsters.push(wraith);
        Engine.recomputeFov(state);

        // Wait a turn: wraith must step directly into the wall at (5, 5)
        Engine.stepTurn(state, { type: 'wait' });
        assertEqual(wraith.x, 5, 'Wraith should move into wall tile x=5');
        assertEqual(wraith.y, 5, 'Wraith should move into wall tile y=5');
        assertEqual(
          state.map.tiles[MapGen.idx(wraith.x, wraith.y, state.map.width)],
          MapGen.TILE.WALL,
          'Wraith should occupy a solid wall tile'
        );

        // Hit wraith while adjacent inside wall -> takes damage & turns intangible
        var hpBefore = wraith.hp;
        Engine.stepTurn(state, { type: 'move', dx: 1, dy: 0 });
        assert(wraith.hp < hpBefore, 'First silver hit should damage solid wraith');
        assert(wraith.intangibleTurns > 0, 'Wraith should remain intangible on the next player turn');

        // Immediate follow-up strike must pass through mist (0 damage)
        var hpAfterFirstHit = wraith.hp;
        Engine.stepTurn(state, { type: 'move', dx: 1, dy: 0 });
        assertEqual(wraith.hp, hpAfterFirstHit, 'Attacking an intangible wraith must deal 0 damage');
      }
    },
    {
      name: 'Boss root warning before damage: 1-turn visible warning, damage/root if staying, dodge if moving',
      run: function () {
        // Case A: Player stays on warned tile -> takes damage & gets rooted on the turn AFTER warning
        var stateA = setupArena('BOSS-ROOT-A');
        stateA.floor = 5;
        stateA.player.x = 3;
        stateA.player.y = 5;
        var bossA = MapGen.makeMonster('boss', 't_boss_a', 7, 5, 5, 'Old Snag-Crown');
        bossA.awake = true;
        bossA.rootCooldown = 0;
        bossA.summonCooldown = 99;
        stateA.map.monsters.push(bossA);
        Engine.recomputeFov(stateA);

        var hpStartA = stateA.player.hp;
        // Turn 1: wait -> boss telegraphs root with 1-turn warning, 0 damage dealt yet
        Engine.stepTurn(stateA, { type: 'wait' });
        assertEqual(stateA.pendingRoots.length, 1, 'Boss must place a pending root warning');
        assertEqual(stateA.pendingRoots[0].x, 3, 'Root warning must target player X');
        assertEqual(stateA.pendingRoots[0].y, 5, 'Root warning must target player Y');
        assertEqual(stateA.player.hp, hpStartA, 'Warning turn must deal 0 root damage');
        assertEqual(stateA.player.rootedTurns, 0, 'Warning turn must not root player yet');

        // Turn 2: stay on tile -> root snaps, deals damage and roots player
        Engine.stepTurn(stateA, { type: 'wait' });
        assertEqual(stateA.pendingRoots.length, 0, 'Root warning should resolve on next turn');
        assert(stateA.player.hp < hpStartA, 'Staying on warned tile must deal root damage');
        assert(stateA.player.rootedTurns > 0, 'Staying on warned tile must root player');

        // Case B: Player steps off warned tile -> dodges root completely
        var stateB = setupArena('BOSS-ROOT-B');
        stateB.floor = 5;
        stateB.player.x = 3;
        stateB.player.y = 5;
        var bossB = MapGen.makeMonster('boss', 't_boss_b', 7, 5, 5, 'Old Snag-Crown');
        bossB.awake = true;
        bossB.rootCooldown = 0;
        bossB.summonCooldown = 99;
        stateB.map.monsters.push(bossB);
        Engine.recomputeFov(stateB);

        var hpStartB = stateB.player.hp;
        Engine.stepTurn(stateB, { type: 'wait' });
        assertEqual(stateB.pendingRoots.length, 1, 'Boss must warn before rooting');
        // Step north off (3,5) to (3,4)
        Engine.stepTurn(stateB, { type: 'move', dx: 0, dy: -1 });
        assertEqual(stateB.pendingRoots.length, 0, 'Root trap should resolve');
        assertEqual(stateB.player.hp, hpStartB, 'Stepping off warned tile must avoid root damage');
        assertEqual(stateB.player.rootedTurns, 0, 'Stepping off warned tile must avoid being rooted');
      }
    },
    {
      name: 'Death and victory: monster killing player triggers death; killing floor 5 boss triggers victory',
      run: function () {
        // Death test
        var deadState = setupArena('DEATH-1');
        deadState.player.x = 4;
        deadState.player.y = 5;
        deadState.player.hp = 3;
        var killer = MapGen.makeMonster('drowned', 't_killer', 5, 5, 1);
        killer.awake = true;
        killer.energy = 50; // ready to strike on this turn
        deadState.map.monsters.push(killer);
        Engine.recomputeFov(deadState);

        Engine.stepTurn(deadState, { type: 'wait' });
        assertEqual(deadState.status, 'dead', 'Lethal monster hit must set status to dead');
        assert(
          deadState.causeOfDeath && deadState.causeOfDeath.indexOf('Drowned One') !== -1,
          'Death must record cause of death'
        );

        // Victory test
        var winState = setupArena('VICTORY-1');
        winState.floor = 5;
        winState.player.x = 4;
        winState.player.y = 5;
        winState.player.blade = 'silver';
        var boss = MapGen.makeMonster('boss', 't_boss_win', 5, 5, 5, 'Grandfather Bramble');
        boss.hp = 5;
        winState.map.monsters.push(boss);
        Engine.recomputeFov(winState);

        Engine.stepTurn(winState, { type: 'move', dx: 1, dy: 0 });
        assertEqual(winState.status, 'victory', 'Killing Floor 5 boss must trigger victory');
        assertEqual(winState.kills, 1, 'Boss kill should increment kill counter');
      }
    },
    {
      name: 'Oils, Fire spell, Level-up perks, Gear pickup, and Storage fallback',
      run: function () {
        var state = setupArena('EXTRAS-1');
        state.player.x = 4;
        state.player.y = 5;
        state.player.blade = 'silver';
        state.player.oils = 1;

        // Oil adds damage & decrements hits
        var dummy = MapGen.makeMonster('drowned', 't_d', 5, 5, 1);
        dummy.hp = 50;
        dummy.maxHp = 50;
        var baseDmg = Engine.computePlayerMeleeDamage(state, dummy).damage;
        Engine.stepTurn(state, { type: 'oil' });
        assert(state.player.oilCharges.silver > 0, 'Applying oil should add charges to current blade');
        var oiledDmg = Engine.computePlayerMeleeDamage(state, dummy).damage;
        assert(oiledDmg > baseDmg, 'Oiled blade should deal bonus damage');

        // Fire spell hits in facing direction and consumes stamina
        state.map.monsters.push(dummy);
        state.player.facing = { dx: 1, dy: 0 };
        var staBefore = state.player.stamina;
        var hpBeforeFire = dummy.hp;
        var fireRes = Engine.stepTurn(state, { type: 'fire' });
        assert(fireRes.acted, 'Fire spell should cast when stamina suffices');
        assert(state.player.stamina < staBefore, 'Fire spell must consume stamina');
        assert(dummy.hp < hpBeforeFire, 'Fire spell must damage monsters in cone');

        // Gear pickup equips distinct item
        assert(Content.GEAR.length >= 4, 'Spec requires at least 4 distinct pieces of gear');
        assert(Content.PERKS.length >= 6, 'Spec requires at least 6 perks');
        state.map.items.push({
          id: 'g1',
          type: 'gear',
          gearId: 'whetstone_gloves',
          name: 'Whetstone Gloves',
          glyph: 'H',
          x: 3,
          y: 5
        });
        var atkBefore = Engine.getStats(state.player).meleeDamage;
        Engine.stepTurn(state, { type: 'move', dx: -1, dy: 0 });
        assert(
          Engine.getStats(state.player).meleeDamage > atkBefore,
          'Walking onto gear must pick it up and apply its effect'
        );

        // Level up offers 3 perks and applies selected perk
        state.player.xp = state.player.nextXp - 1;
        var fodder = MapGen.makeMonster('wolf', 't_xp', 2, 5, 1);
        fodder.hp = 1;
        state.map.monsters = [fodder];
        state.player.blade = 'steel';
        Engine.stepTurn(state, { type: 'move', dx: -1, dy: 0 });
        assertEqual(state.status, 'levelup', 'Reaching XP threshold must open level-up perk choice');
        assertEqual(state.pendingPerks.length, 3, 'Level up must offer 3 perk choices');
        var pickRes = Engine.choosePerk(state, 0);
        assert(pickRes.ok, 'Choosing perk 0 must succeed');
        assertEqual(state.status, 'playing', 'Choosing perk must resume playing state');

        // Storage keeps working even if localStorage throws
        var brokenStore = {
          getItem: function () {
            throw new Error('Blocked');
          },
          setItem: function () {
            throw new Error('Blocked');
          }
        };
        var saved = Storage.saveRunResult(
          { victory: true, seed: 'S1', floor: 5, kills: 12, turns: 110 },
          brokenStore
        );
        assert(saved.best && saved.best.seed === 'S1', 'Storage must fall back gracefully when unavailable');
      }
    },
    {
      name: 'Corner pathfinding: wolf, drowned one, and boss each navigate around a wall corner to reach player',
      run: function () {
        var cases = [
          { kind: 'wolf', floor: 1, maxTurns: 18 },
          { kind: 'drowned', floor: 1, maxTurns: 36 },
          { kind: 'boss', floor: 5, maxTurns: 24 }
        ];

        for (var c = 0; c < cases.length; c++) {
          var spec = cases[c];
          var state = setupArena('CORNER-' + spec.kind, 13, 11);
          state.floor = spec.floor;
          state.player.x = 8;
          state.player.y = 5;
          state.player.hp = 200;
          state.player.maxHp = 200;

          // Build a wall pocket around (4,5) so every greedy step toward (8,5) is blocked:
          // monster must first step west (increasing distance) and loop around the corner.
          var w = state.map.width;
          for (var wy = 2; wy <= 7; wy++) {
            state.map.tiles[MapGen.idx(5, wy, w)] = MapGen.TILE.WALL;
          }
          state.map.tiles[MapGen.idx(3, 4, w)] = MapGen.TILE.WALL;
          state.map.tiles[MapGen.idx(4, 4, w)] = MapGen.TILE.WALL;
          state.map.tiles[MapGen.idx(3, 6, w)] = MapGen.TILE.WALL;
          state.map.tiles[MapGen.idx(4, 6, w)] = MapGen.TILE.WALL;

          var m = MapGen.makeMonster(spec.kind, 't_corner_' + spec.kind, 4, 5, spec.floor, 'Old Snag-Crown');
          m.awake = true;
          if (spec.kind === 'boss') {
            m.rootCooldown = 99;
            m.summonCooldown = 99;
          }
          state.map.monsters.push(m);
          Engine.recomputeFov(state);

          var reached = false;
          for (var t = 0; t < spec.maxTurns; t++) {
            Engine.stepTurn(state, { type: 'wait' });
            var dist = Math.abs(m.x - state.player.x) + Math.abs(m.y - state.player.y);
            if (dist === 1) {
              reached = true;
              break;
            }
          }
          assert(
            reached,
            spec.kind +
              ' failed to navigate around wall corner within ' +
              spec.maxTurns +
              ' turns (stuck at ' +
              m.x +
              ',' +
              m.y +
              ')'
          );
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

  NS.TestsCore = {
    TESTS: TESTS,
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsCore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
