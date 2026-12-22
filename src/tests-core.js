(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);
  var Input = NS.Input || (typeof require === 'function' ? require('./input.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Sprites = NS.Sprites || (typeof require === 'function' ? require('./sprites.js') : null);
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
          var isBoss = spec.kind === 'boss';
          var state = setupArena('CORNER-' + spec.kind, isBoss ? 15 : 13, isBoss ? 13 : 11);
          state.floor = spec.floor;
          state.player.x = isBoss ? 10 : 8;
          state.player.y = 5;
          state.player.hp = 200;
          state.player.maxHp = 200;

          // Build a wall pocket around monster start so every greedy step toward player is blocked:
          // monster must first step west (increasing distance) and loop around the corner.
          // For the 2x2 boss, give a 2-tile-tall pocket & corridor so its 2x2 footprint fits cleanly.
          var w = state.map.width;
          if (isBoss) {
            for (var bwy = 3; wyMax(bwy, 9); bwy++) {
              state.map.tiles[MapGen.idx(7, bwy, w)] = MapGen.TILE.WALL;
            }
            state.map.tiles[MapGen.idx(4, 4, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(5, 4, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(6, 4, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(4, 7, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(5, 7, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(6, 7, w)] = MapGen.TILE.WALL;
          } else {
            for (var wy = 2; wy <= 7; wy++) {
              state.map.tiles[MapGen.idx(5, wy, w)] = MapGen.TILE.WALL;
            }
            state.map.tiles[MapGen.idx(3, 4, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(4, 4, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(3, 6, w)] = MapGen.TILE.WALL;
            state.map.tiles[MapGen.idx(4, 6, w)] = MapGen.TILE.WALL;
          }

          var startX = isBoss ? 5 : 4;
          var startY = 5;
          var m = MapGen.makeMonster(spec.kind, 't_corner_' + spec.kind, startX, startY, spec.floor, 'Old Snag-Crown');
          m.awake = true;
          if (isBoss) {
            m.rootCooldown = 99;
            m.summonCooldown = 99;
          }
          state.map.monsters.push(m);
          Engine.recomputeFov(state);

          var reached = false;
          var turnLimit = isBoss ? 30 : spec.maxTurns;
          for (var t = 0; t < turnLimit; t++) {
            Engine.stepTurn(state, { type: 'wait' });
            var dist = MapGen.distanceToMonster(m, state.player.x, state.player.y);
            if (dist === 1) {
              reached = true;
              break;
            }
          }
          assert(
            reached,
            spec.kind +
              ' failed to navigate around wall corner within ' +
              turnLimit +
              ' turns (stuck at ' +
              m.x +
              ',' +
              m.y +
              ')'
          );
        }
        function wyMax(v, limit) { return v <= limit; }
      }
    },
    {
      name: 'i18n parity: English and Korean have identical keys, identical placeholders, and no empty values',
      run: function () {
        var enDict = I18n.STRINGS.en;
        var koDict = I18n.STRINGS.ko;
        var enKeys = Object.keys(enDict).sort();
        var koKeys = Object.keys(koDict).sort();

        assertEqual(
          JSON.stringify(enKeys),
          JSON.stringify(koKeys),
          'EN and KO key sets must match exactly'
        );

        for (var i = 0; i < enKeys.length; i++) {
          var key = enKeys[i];
          var enVal = enDict[key];
          var koVal = koDict[key];
          assert(
            typeof enVal === 'string' && enVal.trim().length > 0,
            'EN key "' + key + '" must be a non-empty string'
          );
          assert(
            typeof koVal === 'string' && koVal.trim().length > 0,
            'KO key "' + key + '" must be a non-empty string'
          );
          var enPh = I18n.extractPlaceholders(enVal);
          var koPh = I18n.extractPlaceholders(koVal);
          assertEqual(
            JSON.stringify(koPh),
            JSON.stringify(enPh),
            'Placeholder mismatch on key "' + key + '"'
          );
          assert(
            !/을\(를\)|이\(가\)|은\(는\)|과\(와\)|\(으\)로/.test(koVal),
            'KO key "' + key + '" must not contain parenthetical particle forms'
          );
        }
      }
    },
    {
      name: 'Korean scripted runs: no missing keys, unresolved placeholders, or leftover English words across 30 seeds',
      run: function () {
        var allowedTokens = [
          'Ash & Bogiron',
          'WASD',
          'Space',
          'Enter'
        ];

        function checkKoreanText(text, seed, label) {
          assert(typeof text === 'string' && text.trim().length > 0, label + ' must be non-empty');
          assert(!/\{[^}]+\}/.test(text), label + ' has unresolved placeholder: ' + text);
          assert(
            !/을\(를\)|이\(가\)|은\(는\)|과\(와\)|\(으\)로/.test(text),
            label + ' has awkward particle brackets: ' + text
          );
          assert(
            !/^(log|hud|ui|title|end|help|death|floor|contract|monster|gear|perk|canvas|slot)\./.test(text),
            label + ' leaked raw i18n key: ' + text
          );

          var cleaned = text;
          for (var a = 0; a < allowedTokens.length; a++) {
            cleaned = cleaned.split(allowedTokens[a]).join('');
          }
          if (seed) {
            cleaned = cleaned.split(seed).join('');
          }
          // Disallow any 2+ consecutive ASCII letters (single-letter key/glyph tags like D/W/R/B/Q/O/F/E/R are allowed)
          var leftover = cleaned.match(/[A-Za-z]{2,}/g);
          assert(
            !leftover,
            label + ' contains leftover English word(s) ' + JSON.stringify(leftover) + ' in: ' + text
          );
        }

        // Check static/help/UI Korean strings
        var allKoKeys = Object.keys(I18n.STRINGS.ko);
        for (var k = 0; k < allKoKeys.length; k++) {
          var key = allKoKeys[k];
          var val = I18n.STRINGS.ko[key];
          if (I18n.extractPlaceholders(val).length === 0) {
            checkKoreanText(val, '', 'Static KO key ' + key);
          }
        }

        // Scripted runs over 30 seeds covering contracts, combat, items, perks, boss, death & victory
        for (var s = 1; s <= 30; s++) {
          var seed = 'KO-RUN-' + s;
          var g = Engine.createGame(seed);
          var c = I18n.resolveContract('ko', g.contract);
          checkKoreanText(c.title, seed, 'Contract title');
          checkKoreanText(c.summary, seed, 'Contract summary');
          checkKoreanText(c.village, seed, 'Contract village');
          checkKoreanText(c.employer, seed, 'Contract employer');
          checkKoreanText(c.ruin, seed, 'Contract ruin');
          checkKoreanText(c.bossName, seed, 'Contract bossName');
          checkKoreanText(c.reward, seed, 'Contract reward');

          var script = [
            { type: 'swap_blade', blade: 'silver' },
            { type: 'swap_blade', blade: 'silver' },
            { type: 'oil' },
            { type: 'fire' },
            { type: 'potion' },
            { type: 'stairs' },
            { type: 'wait' },
            { type: 'move', dx: 1, dy: 0 },
            { type: 'move', dx: -1, dy: 0 },
            { type: 'move', dx: 0, dy: 1 },
            { type: 'move', dx: 0, dy: -1 }
          ];
          for (var aIdx = 0; aIdx < script.length; aIdx++) {
            var res = Engine.stepTurn(g, script[aIdx]);
            if (g.status === 'levelup') {
              Engine.choosePerk(g, 0);
            }
            for (var ei = 0; ei < res.events.length; ei++) {
              var ev = res.events[ei];
              if (ev.textKey) {
                var evText = ev.slotKey
                  ? I18n.t('ko', ev.textKey, { slot: I18n.t('ko', 'slot.' + ev.slotKey) })
                  : I18n.t('ko', ev.textKey);
                checkKoreanText(evText, seed, 'Canvas event ' + ev.textKey);
              }
            }
          }

          for (var li = 0; li < g.log.length; li++) {
            checkKoreanText(I18n.resolveLogEntry('ko', g.log[li]), seed, 'Log ' + g.log[li].key);
          }
        }

        // Exercise combat/boss/mist/flee/gear/perk/death/victory logs in Korean
        var arena = setupArena('KO-SCENARIO');
        arena.floor = 5;
        arena.player.x = 3;
        arena.player.y = 5;
        arena.player.hp = 200;
        arena.player.maxHp = 200;
        arena.player.potions = 3;
        arena.player.oils = 1;
        var boss = MapGen.makeMonster('boss', 'b_ko', 7, 5, 5, arena.contract.bossName, arena.contract.bossIndex);
        boss.awake = true;
        boss.rootCooldown = 0;
        boss.summonCooldown = 0;
        var wraith = MapGen.makeMonster('wraith', 'r_ko', 4, 5, 5);
        wraith.awake = true;
        var wolf = MapGen.makeMonster('wolf', 'w_ko', 3, 4, 5);
        wolf.hp = 10;
        wolf.awake = true;
        arena.map.monsters.push(boss, wraith, wolf);
        arena.map.items.push({
          id: 'g_ko',
          type: 'gear',
          gearId: 'boarhide_vest',
          name: 'Boarhide Brigandine',
          glyph: 'A',
          x: 2,
          y: 5
        });
        Engine.recomputeFov(arena);

        Engine.stepTurn(arena, { type: 'move', dx: 1, dy: 0 }); // wrong blade steel vs wraith -> mist
        Engine.stepTurn(arena, { type: 'move', dx: 1, dy: 0 }); // miss into mist
        Engine.stepTurn(arena, { type: 'move', dx: 0, dy: -1 }); // steel vs wolf -> flee
        Engine.stepTurn(arena, { type: 'move', dx: -1, dy: 0 }); // pick up gear & dodge root
        Engine.stepTurn(arena, { type: 'swap_blade', blade: 'silver' });
        Engine.stepTurn(arena, { type: 'oil' });
        // Clear any blocking monster on the tile east of the player and finish the boss
        arena.map.monsters = [boss];
        boss.x = arena.player.x + 1;
        boss.y = arena.player.y;
        boss.hp = 4;
        Engine.stepTurn(arena, { type: 'move', dx: 1, dy: 0 }); // kill boss -> victory
        assertEqual(arena.status, 'victory', 'Scenario should reach victory');

        for (var al = 0; al < arena.log.length; al++) {
          checkKoreanText(I18n.resolveLogEntry('ko', arena.log[al]), 'KO-SCENARIO', 'Scenario log ' + arena.log[al].key);
        }

        // Check all 3 causes of death and new parameterized Korean strings
        var causes = [
          { key: 'death.monster', params: { monsterKind: 'drowned', floor: 2 } },
          { key: 'death.root', params: { monsterKind: 'boss', bossIndex: 2, floor: 5 } },
          { key: 'death.toxicity', params: {} }
        ];
        for (var ci = 0; ci < causes.length; ci++) {
          checkKoreanText(I18n.resolveCauseOfDeath('ko', causes[ci]), '', 'Cause ' + causes[ci].key);
        }
        checkKoreanText(
          I18n.resolveLogEntry('ko', { key: 'log.boss_phase2', params: { monsterKind: 'boss', bossIndex: 0 } }),
          '',
          'Log boss_phase2'
        );
        checkKoreanText(
          I18n.resolveLogEntry('ko', { key: 'log.boss_root_warn_wide', params: { monsterKind: 'boss', bossIndex: 1 } }),
          '',
          'Log boss_root_warn_wide'
        );
        checkKoreanText(I18n.t('ko', 'canvas.root_warn', { turns: 2 }), '', 'Canvas root_warn');
        checkKoreanText(I18n.t('ko', 'hud.pill_root_warn', { turns: 2 }), '', 'HUD pill_root_warn');
        var wfPerk = I18n.resolvePerk('ko', 'wildfire_sweep');
        checkKoreanText(wfPerk.name, '', 'Wildfire Sweep name');
        checkKoreanText(wfPerk.tag, '', 'Wildfire Sweep tag');
        checkKoreanText(wfPerk.summary, '', 'Wildfire Sweep summary');
      }
    },
    {
      name: 'Language independence: same seed and inputs give identical state regardless of active language',
      run: function () {
        var fakeStore = (function () {
          var data = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: function (k, v) { data[k] = String(v); }
          };
        })();

        I18n.saveLanguage('en', fakeStore);
        var gEn = Engine.createGame('LANG-DET-77');
        var seq = [
          { type: 'wait' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'oil' },
          { type: 'fire' },
          { type: 'potion' },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 }
        ];
        for (var i = 0; i < seq.length; i++) Engine.stepTurn(gEn, seq[i]);

        I18n.saveLanguage('ko', fakeStore);
        var gKo = Engine.createGame('LANG-DET-77');
        for (var j = 0; j < seq.length; j++) Engine.stepTurn(gKo, seq[j]);

        assertEqual(snapshotState(gEn), snapshotState(gKo), 'Game state must be identical in EN and KO');
        assertEqual(JSON.stringify(gEn.log), JSON.stringify(gKo.log), 'Structured log entries must be identical');

        // Verify language detection priority: URL > saved > navigator > en
        assertEqual(
          I18n.detectInitialLanguage({ search: '?lang=en', storage: fakeStore, navigatorLanguage: 'ko-KR' }),
          'en',
          'URL ?lang=en should override saved and navigator'
        );
        assertEqual(
          I18n.detectInitialLanguage({ search: '', storage: fakeStore, navigatorLanguage: 'en-US' }),
          'ko',
          'Saved language should override navigator'
        );
        assertEqual(
          I18n.detectInitialLanguage({ search: '', storage: null, navigatorLanguage: 'ko-KR' }),
          'ko',
          'Korean navigator.language should default to ko'
        );
        assertEqual(
          I18n.detectInitialLanguage({ search: '', storage: null, navigatorLanguage: 'fr-FR' }),
          'en',
          'Non-Korean navigator.language should default to en'
        );

        // Saving language with broken storage must fail safely
        var throwingStore = {
          getItem: function () { throw new Error('blocked'); },
          setItem: function () { throw new Error('blocked'); }
        };
        assertEqual(I18n.saveLanguage('ko', throwingStore), false, 'saveLanguage should return false safely');

        // Loading a legacy English-only saved best run works cleanly
        var legacyStore = {
          getItem: function () {
            return JSON.stringify({
              victory: false,
              seed: 'OLD-1',
              floor: 3,
              kills: 7,
              turns: 44,
              causeOfDeath: 'Slain by Drowned One on Floor 3'
            });
          },
          setItem: function () {}
        };
        var loadedLegacy = Storage.loadBestRun(legacyStore);
        assertEqual(loadedLegacy.seed, 'OLD-1', 'Legacy saved best run must load without error');
        assertEqual(
          I18n.resolveCauseOfDeath('ko', loadedLegacy.causeOfDeathInfo, loadedLegacy.causeOfDeath),
          'Slain by Drowned One on Floor 3',
          'Legacy causeOfDeath fallback should still resolve cleanly'
        );
      }
    },
    {
      name: 'Korean particle helper: handles ㄹ exception, batchim, no-batchim, and digits',
      run: function () {
        // Ends in ㄹ (rieul): 으로/로 -> 로, others treat as having batchim
        assertEqual(I18n.withParticle('잿불', '으로/로'), '잿불로');
        assertEqual(I18n.withParticle('진흙여울', '으로/로'), '진흙여울로');
        assertEqual(I18n.withParticle('칼', '으로/로'), '칼로');
        assertEqual(I18n.withParticle('잿불', '을/를'), '잿불을');
        assertEqual(I18n.withParticle('잿불', '이/가'), '잿불이');
        assertEqual(I18n.withParticle('잿불', '은/는'), '잿불은');
        assertEqual(I18n.withParticle('잿불', '과/와'), '잿불과');

        // Non-ㄹ batchim
        assertEqual(I18n.withParticle('은검', '으로/로'), '은검으로');
        assertEqual(I18n.withParticle('수지 망령', '이/가'), '수지 망령이');
        assertEqual(I18n.withParticle('가시나무 영감', '을/를'), '가시나무 영감을');
        assertEqual(I18n.withParticle('늙은 고목관', '은/는'), '늙은 고목관은');
        assertEqual(I18n.withParticle('강철검', '과/와'), '강철검과');

        // No final consonant (vowel ending)
        assertEqual(I18n.withParticle('익사체', '으로/로'), '익사체로');
        assertEqual(I18n.withParticle('익사체', '이/가'), '익사체가');
        assertEqual(I18n.withParticle('늪지 늑대', '을/를'), '늪지 늑대를');
        assertEqual(I18n.withParticle('이끼뿔 집달리', '은/는'), '이끼뿔 집달리는');
        assertEqual(I18n.withParticle('과부 마르파', '과/와'), '과부 마르파와');

        // Digits (0 영, 1 일(ㄹ), 2 이, 3 삼, 4 사, 5 오, 6 육, 7 칠(ㄹ), 8 팔(ㄹ), 9 구)
        assertEqual(I18n.withParticle(0, '으로/로'), '0으로');
        assertEqual(I18n.withParticle(1, '으로/로'), '1로');
        assertEqual(I18n.withParticle(2, '으로/로'), '2로');
        assertEqual(I18n.withParticle(3, '으로/로'), '3으로');
        assertEqual(I18n.withParticle(6, '으로/로'), '6으로');
        assertEqual(I18n.withParticle(7, '으로/로'), '7로');
        assertEqual(I18n.withParticle(8, '으로/로'), '8로');
        assertEqual(I18n.withParticle(10, '을/를'), '10을');
        assertEqual(I18n.withParticle(11, '으로/로'), '11로');
        assertEqual(I18n.withParticle(12, '을/를'), '12를');
        assertEqual(I18n.withParticle(23, '이/가'), '23이');
      }
    },
    {
      name: 'Keyboard mapping: Hangul IME ev.key values, modifiers, and seed input IME composition',
      run: function () {
        var playCtx = { screen: 'playing', helpOpen: false, inTextInput: false };

        // Hangul jamo & Process ev.key with physical ev.code
        var hangulCases = [
          [{ code: 'KeyW', key: 'ㅈ' }, 'move', 0, -1],
          [{ code: 'KeyA', key: 'ㅁ' }, 'move', -1, 0],
          [{ code: 'KeyS', key: 'ㄴ' }, 'move', 0, 1],
          [{ code: 'KeyD', key: 'ㅇ' }, 'move', 1, 0],
          [{ code: 'KeyQ', key: 'ㅂ' }, 'potion'],
          [{ code: 'KeyO', key: 'ㅐ' }, 'oil'],
          [{ code: 'KeyF', key: 'Process', keyCode: 229 }, 'fire'],
          [{ code: 'KeyE', key: 'ㄷ' }, 'stairs'],
          [{ code: 'Digit1', key: '1' }, 'swap_blade'],
          [{ code: 'Numpad2', key: '2' }, 'swap_blade'],
          [{ code: 'Period', key: '.' }, 'wait'],
          [{ code: 'Space', key: ' ' }, 'wait']
        ];

        for (var i = 0; i < hangulCases.length; i++) {
          var hc = hangulCases[i];
          var res = Input.mapKeyEvent(hc[0], playCtx);
          assert(res && res.type === 'action', 'Expected action for ' + hc[0].code);
          assertEqual(res.action.type, hc[1], 'Wrong action type for ' + hc[0].code);
          if (hc[1] === 'move') {
            assertEqual(res.action.dx, hc[2], 'Wrong dx for ' + hc[0].code);
            assertEqual(res.action.dy, hc[3], 'Wrong dy for ' + hc[0].code);
          }
        }

        // Restart with Hangul key 'ㄱ' on end screen
        var restartRes = Input.mapKeyEvent(
          { code: 'KeyR', key: 'ㄱ' },
          { screen: 'end', helpOpen: false, inTextInput: false }
        );
        assert(restartRes && restartRes.type === 'restart', 'KeyR with Hangul key should restart on end screen');

        // Help toggle via Shift+Slash even when ev.key is Process
        var helpRes = Input.mapKeyEvent(
          { code: 'Slash', shiftKey: true, key: 'Process' },
          playCtx
        );
        assert(helpRes && helpRes.type === 'toggle_help', 'Shift+Slash should toggle help');

        // Level-up perk selection with Numpad3
        var perkRes = Input.mapKeyEvent(
          { code: 'Numpad3', key: '3' },
          { screen: 'levelup', helpOpen: false, inTextInput: false }
        );
        assert(perkRes && perkRes.type === 'choose_perk' && perkRes.index === 2, 'Numpad3 should pick perk 2');

        // Ignore game keys when Ctrl, Alt, or Meta is held
        assertEqual(Input.mapKeyEvent({ code: 'KeyW', key: 'w', ctrlKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyR', key: 'r', metaKey: true }, { screen: 'end', helpOpen: false, inTextInput: false }), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyF', key: 'f', altKey: true }, playCtx), null);

        // Seed input: IME composition Enter must NOT start game; normal Enter starts game
        var inputCtx = { screen: 'title', helpOpen: false, inTextInput: true };
        assertEqual(
          Input.mapKeyEvent({ code: 'Enter', key: 'Enter', isComposing: true }, inputCtx),
          null,
          'isComposing Enter in seed input must not start game'
        );
        assertEqual(
          Input.mapKeyEvent({ code: 'Enter', key: 'Process', keyCode: 229 }, inputCtx),
          null,
          'keyCode 229 Enter in seed input must not start game'
        );
        var startRes = Input.mapKeyEvent({ code: 'Enter', key: 'Enter', isComposing: false }, inputCtx);
        assert(startRes && startRes.type === 'start_game', 'Confirmed Enter in seed input should start game');
        assertEqual(Input.mapKeyEvent({ code: 'KeyW', key: 'ㅈ' }, inputCtx), null, 'Typing in seed input must not trigger game keys');

        // KeyM minimap toggle (ASCII, Hangul 'ㅡ', Process, modifier-ignored, text-input-ignored)
        var mAscii = Input.mapKeyEvent({ code: 'KeyM', key: 'm' }, playCtx);
        assert(mAscii && mAscii.type === 'toggle_minimap', 'KeyM should toggle minimap');
        var mHangul = Input.mapKeyEvent({ code: 'KeyM', key: 'ㅡ' }, playCtx);
        assert(mHangul && mHangul.type === 'toggle_minimap', 'KeyM with Hangul key ㅡ should toggle minimap');
        var mProc = Input.mapKeyEvent({ code: 'KeyM', key: 'Process', keyCode: 229 }, playCtx);
        assert(mProc && mProc.type === 'toggle_minimap', 'KeyM with Process key should toggle minimap');
        assertEqual(Input.mapKeyEvent({ code: 'KeyM', key: 'm', ctrlKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyM', key: 'm', altKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyM', key: 'm', metaKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyM', key: 'ㅡ' }, inputCtx), null);
      }
    },
    {
      name: 'Floors 1-4 unchanged: generateFloor matches fixed pre-edit hashes for 10 seeds x 4 floors',
      run: function () {
        var EXPECTED = {
          'F14-CHECK-1': [1493125535, 3155901391, 180489502, 3526809234],
          'F14-CHECK-2': [252957522, 4009248356, 3305943706, 2867133030],
          'F14-CHECK-3': [3269576628, 1589930704, 2211567270, 3062483786],
          'F14-CHECK-4': [1780453774, 4108206051, 321511393, 1390644446],
          'F14-CHECK-5': [2171988757, 470199443, 966359478, 2575751135],
          'F14-CHECK-6': [2886404477, 1883625245, 2247829665, 2228968484],
          'F14-CHECK-7': [2852259721, 1871755553, 1708771869, 3038733404],
          'F14-CHECK-8': [3768258936, 3243358379, 1672611767, 1450617762],
          'F14-CHECK-9': [4152409487, 2743634367, 1021557539, 2318591312],
          'F14-CHECK-10': [562427292, 1257924237, 546792711, 3138305154]
        };

        for (var s = 1; s <= 10; s++) {
          var seed = 'F14-CHECK-' + s;
          var g = Engine.createGame(seed);
          for (var f = 1; f <= 4; f++) {
            var fl = MapGen.generateFloor(RNG.createRng(g.floorSeeds[f - 1]), f, {
              bossName: g.contract.bossName,
              bossIndex: g.contract.bossIndex,
              ownedGear: {},
              spawnedGearIds: {}
            });
            var payload = JSON.stringify({
              floor: fl.floor,
              width: fl.width,
              height: fl.height,
              tiles: Array.from(fl.tiles),
              rooms: fl.rooms,
              startPos: fl.startPos,
              stairsPos: fl.stairsPos,
              bossPos: fl.bossPos,
              items: fl.items,
              monsters: fl.monsters
            });
            assertEqual(
              RNG.hashSeed(payload),
              EXPECTED[seed][f - 1],
              'Floor ' + f + ' changed for seed ' + seed
            );
          }
        }
      }
    },
    {
      name: 'Camera clamping: computeCamera centers player and clamps cleanly to all four corners',
      run: function () {
        var W = 36;
        var H = 22;
        var VW = 864;
        var VH = 528;
        var T = 48;

        // Centre
        var center = Renderer.computeCamera(18, 11, W, H, VW, VH, T);
        assertEqual(center.x, 456, 'Center cam X');
        assertEqual(center.y, 288, 'Center cam Y');

        // Top-left corner
        var tl = Renderer.computeCamera(1, 1, W, H, VW, VH, T);
        assertEqual(tl.x, 0, 'Top-left cam X clamped to 0');
        assertEqual(tl.y, 0, 'Top-left cam Y clamped to 0');

        // Top-right corner
        var tr = Renderer.computeCamera(34, 1, W, H, VW, VH, T);
        assertEqual(tr.x, W * T - VW, 'Top-right cam X clamped to maxX');
        assertEqual(tr.y, 0, 'Top-right cam Y clamped to 0');

        // Bottom-left corner
        var bl = Renderer.computeCamera(1, 20, W, H, VW, VH, T);
        assertEqual(bl.x, 0, 'Bottom-left cam X clamped to 0');
        assertEqual(bl.y, H * T - VH, 'Bottom-left cam Y clamped to maxY');

        // Bottom-right corner
        var br = Renderer.computeCamera(34, 20, W, H, VW, VH, T);
        assertEqual(br.x, W * T - VW, 'Bottom-right cam X clamped to maxX');
        assertEqual(br.y, H * T - VH, 'Bottom-right cam Y clamped to maxY');

        // Small map smaller than viewport clamps to 0,0
        var small = Renderer.computeCamera(5, 5, 10, 8, VW, VH, T);
        assertEqual(small.x, 0, 'Small map cam X');
        assertEqual(small.y, 0, 'Small map cam Y');
      }
    },
    {
      name: 'Boss 2x2 combat: bump hit from all 8 adjacent tiles, melee from all 4 sides, fire hits boss once',
      run: function () {
        // 1. Player bump-attacks boss from all 8 orthogonally adjacent tiles
        var adjSpecs = [
          { px: 5, py: 4, dx: 0, dy: 1 },
          { px: 6, py: 4, dx: 0, dy: 1 },
          { px: 5, py: 7, dx: 0, dy: -1 },
          { px: 6, py: 7, dx: 0, dy: -1 },
          { px: 4, py: 5, dx: 1, dy: 0 },
          { px: 4, py: 6, dx: 1, dy: 0 },
          { px: 7, py: 5, dx: -1, dy: 0 },
          { px: 7, py: 6, dx: -1, dy: 0 }
        ];
        for (var i = 0; i < adjSpecs.length; i++) {
          var sp = adjSpecs[i];
          var st = setupArena('BOSS-ADJ-' + i, 13, 11);
          st.floor = 5;
          st.player.x = sp.px;
          st.player.y = sp.py;
          st.player.blade = 'silver';
          var b = MapGen.makeMonster('boss', 'b_adj_' + i, 5, 5, 5, 'Old Snag-Crown', 0);
          b.rootCooldown = 99;
          b.summonCooldown = 99;
          st.map.monsters.push(b);
          Engine.recomputeFov(st);

          var hpBefore = b.hp;
          Engine.stepTurn(st, { type: 'move', dx: sp.dx, dy: sp.dy });
          assert(b.hp < hpBefore, 'Bump from (' + sp.px + ',' + sp.py + ') must hit 2x2 boss');
        }

        // 2. Boss melee reaches player on each of the 4 sides (N, S, W, E)
        var meleeSides = [
          { px: 6, py: 4, side: 'north' },
          { px: 5, py: 7, side: 'south' },
          { px: 4, py: 6, side: 'west' },
          { px: 7, py: 5, side: 'east' }
        ];
        for (var mIdx = 0; mIdx < meleeSides.length; mIdx++) {
          var ms = meleeSides[mIdx];
          var mst = setupArena('BOSS-MELEE-' + mIdx, 13, 11);
          mst.floor = 5;
          mst.player.x = ms.px;
          mst.player.y = ms.py;
          var mb = MapGen.makeMonster('boss', 'b_m_' + mIdx, 5, 5, 5, 'Old Snag-Crown', 0);
          mb.awake = true;
          mb.rootCooldown = 99;
          mb.summonCooldown = 99;
          mst.map.monsters.push(mb);
          Engine.recomputeFov(mst);

          var phpBefore = mst.player.hp;
          Engine.stepTurn(mst, { type: 'wait' });
          assert(mst.player.hp < phpBefore, 'Boss must melee player from ' + ms.side + ' side');
        }

        // 3. Fire hits 2x2 boss ONCE even when all 4 boss tiles are inside wide fire
        var fst = setupArena('BOSS-FIRE-ONCE', 13, 11);
        fst.floor = 5;
        fst.player.x = 3;
        fst.player.y = 5;
        fst.player.facing = { dx: 1, dy: 0 };
        fst.player.perks.push('wildfire_sweep');
        var fb = MapGen.makeMonster('boss', 'b_fire', 4, 5, 5, 'Old Snag-Crown', 0);
        fb.rootCooldown = 99;
        fb.summonCooldown = 99;
        fst.map.monsters.push(fb);
        Engine.recomputeFov(fst);

        var expectedFireDmg = Engine.getStats(fst.player).fireDamage;
        var fbBefore = fb.hp;
        Engine.stepTurn(fst, { type: 'fire' });
        assertEqual(
          fbBefore - fb.hp,
          expectedFireDmg,
          'Fire hitting multiple boss tiles must damage the boss exactly once'
        );
      }
    },
    {
      name: 'Boss 2x2 invariants: never overlaps wall, player, or monster over 100 simulated turns',
      run: function () {
        var moves = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' }
        ];

        for (var s = 1; s <= 4; s++) {
          var st = Engine.createGame('BOSS-SIM-' + s);
          st.floor = 5;
          st.map = MapGen.generateFloor(RNG.createRng(st.floorSeeds[4]), 5, {
            bossName: st.contract.bossName,
            bossIndex: st.contract.bossIndex,
            ownedGear: {},
            spawnedGearIds: {}
          });
          var boss = null;
          for (var i = 0; i < st.map.monsters.length; i++) {
            if (st.map.monsters[i].isBoss) boss = st.map.monsters[i];
          }
          assert(boss !== null, 'Floor 5 must have boss');
          boss.awake = true;
          // Place player inside boss arena away from boss so they actively chase, summon wolves, and cast roots
          var arena = st.map.rooms[0];
          st.player.x = arena.x + 1;
          st.player.y = arena.y + 1;
          if (MapGen.monsterOccupies(boss, st.player.x, st.player.y)) {
            st.player.x = arena.x + arena.w - 2;
            st.player.y = arena.y + arena.h - 2;
          }
          st.player.hp = 9999;
          st.player.maxHp = 9999;
          Engine.recomputeFov(st);

          for (var turn = 0; turn < 30; turn++) {
            if (st.status !== 'playing') break;
            Engine.stepTurn(st, moves[(turn + s) % moves.length]);
            if (boss.hp <= 0) break;

            var body = MapGen.monsterBodyTiles(boss);
            assertEqual(body.length, 4, 'Boss must occupy 4 tiles');
            for (var bi = 0; bi < body.length; bi++) {
              var bt = body[bi];
              assert(
                MapGen.isWalkableTile(st.map.tiles[MapGen.idx(bt.x, bt.y, st.map.width)]),
                'Boss overlapped wall at ' + bt.x + ',' + bt.y + ' on turn ' + turn
              );
              assert(
                !(bt.x === st.player.x && bt.y === st.player.y),
                'Boss overlapped player at ' + bt.x + ',' + bt.y + ' on turn ' + turn
              );
              for (var oi = 0; oi < st.map.monsters.length; oi++) {
                var other = st.map.monsters[oi];
                if (other.id === boss.id || other.hp <= 0) continue;
                assert(
                  !MapGen.monsterOccupies(other, bt.x, bt.y),
                  'Boss overlapped monster ' + other.kind + ' at ' + bt.x + ',' + bt.y
                );
              }
            }
          }
        }
      }
    },
    {
      name: 'Floor 5 arena & 2x2 boss spawn valid for 200 seeds: 10-11x8 room 0, no items under boss, all reachable',
      run: function () {
        for (var s = 1; s <= 200; s++) {
          var st = Engine.createGame('ARENA200-' + s);
          var map = MapGen.generateFloor(RNG.createRng(st.floorSeeds[4]), 5, {
            bossName: st.contract.bossName,
            bossIndex: st.contract.bossIndex,
            ownedGear: {},
            spawnedGearIds: {}
          });

          var arena = map.rooms[0];
          assert(arena.w === 10 || arena.w === 11, 'Seed ' + s + ' room 0 width must be 10-11, got ' + arena.w);
          assertEqual(arena.h, 8, 'Seed ' + s + ' room 0 height must be 8');

          var boss = null;
          for (var m = 0; m < map.monsters.length; m++) {
            if (map.monsters[m].isBoss) boss = map.monsters[m];
          }
          assert(boss !== null && boss.size === 2, 'Seed ' + s + ' missing 2x2 boss');

          var dist = MapGen.bfsDistances(map.tiles, map.width, map.height, map.startPos.x, map.startPos.y);
          var body = MapGen.monsterBodyTiles(boss);
          for (var bi = 0; bi < body.length; bi++) {
            var bt = body[bi];
            assertEqual(
              map.tiles[MapGen.idx(bt.x, bt.y, map.width)],
              MapGen.TILE.FLOOR,
              'Seed ' + s + ' boss tile must be floor'
            );
            assert(dist[MapGen.idx(bt.x, bt.y, map.width)] >= 0, 'Seed ' + s + ' boss tile must be reachable');
          }

          for (var ii = 0; ii < map.items.length; ii++) {
            var it = map.items[ii];
            assert(!MapGen.monsterOccupies(boss, it.x, it.y), 'Seed ' + s + ' item spawned under boss');
            assert(dist[MapGen.idx(it.x, it.y, map.width)] >= 0, 'Seed ' + s + ' item unreachable');
          }

          for (var ri = 0; ri < map.rooms.length; ri++) {
            var rm = map.rooms[ri];
            var rx = Math.floor(rm.x + rm.w / 2);
            var ry = Math.floor(rm.y + rm.h / 2);
            assert(dist[MapGen.idx(rx, ry, map.width)] >= 0, 'Seed ' + s + ' room ' + ri + ' unreachable');
          }
        }
      }
    },
    {
      name: 'Wide root: triggers in unreachable corridor with 2-turn warning, walkable cross only, max 1 hit, escapable',
      run: function () {
        function buildCorridorArena(seed) {
          var st = setupArena(seed, 15, 11);
          st.floor = 5;
          var w = st.map.width;
          // Fill right side with walls except a 1-tile corridor at y=5 from x=8..13
          for (var y = 1; y < st.map.height - 1; y++) {
            for (var x = 8; x < st.map.width - 1; x++) {
              st.map.tiles[MapGen.idx(x, y, w)] = y === 5 ? MapGen.TILE.FLOOR : MapGen.TILE.WALL;
            }
          }
          st.player.x = 10;
          st.player.y = 5;
          var b = MapGen.makeMonster('boss', 'b_wide', 5, 4, 5, 'Old Snag-Crown', 0);
          b.awake = true;
          b.rootCooldown = 0;
          b.summonCooldown = 99;
          st.map.monsters.push(b);
          Engine.recomputeFov(st);
          return st;
        }

        // Case A: Staying in the warned cross -> 2 full turns warning, then exactly 1 hit
        var stA = buildCorridorArena('WIDE-ROOT-A');
        var hpStartA = stA.player.hp;
        Engine.stepTurn(stA, { type: 'wait' });
        assertEqual(stA.pendingRoots.length, 1, 'Wide root must create 1 pending root attack');
        var trap = stA.pendingRoots[0];
        assert(trap.wide, 'Unreachable player in corridor must trigger wide root');
        assertEqual(trap.turnsRemaining, 2, 'Wide root must have 2-turn warning');
        // In horizontal 1-tile corridor at (10,5), walkable cross tiles are (9,5), (10,5), (11,5) — no walls!
        assertEqual(trap.tiles.length, 3, 'Wide root in 1-tile corridor should only include walkable tiles');
        assertEqual(stA.player.hp, hpStartA, 'Warning turn deals 0 damage');

        // Turn 1 after warning: still 1 turn remaining, 0 damage yet
        Engine.stepTurn(stA, { type: 'wait' });
        assertEqual(stA.pendingRoots.length, 1, 'Wide root must still be pending after 1 turn');
        assertEqual(stA.pendingRoots[0].turnsRemaining, 1, 'Wide root must count down to 1 turn left');
        assertEqual(stA.player.hp, hpStartA, 'Wide root must not damage on turn 1 of 2-turn warning');

        // Turn 2 after warning: snaps, deals rootDamage ONCE and roots player
        Engine.stepTurn(stA, { type: 'wait' });
        assertEqual(stA.pendingRoots.length, 0, 'Wide root should resolve on turn 2');
        assertEqual(
          hpStartA - stA.player.hp,
          Content.MONSTERS.boss.rootDamage,
          'Wide root must damage player at most once'
        );
        assert(stA.player.rootedTurns > 0, 'Wide root must root player');

        // Case B: Player walks 2 tiles east out of the cross -> escapes completely
        var stB = buildCorridorArena('WIDE-ROOT-B');
        var hpStartB = stB.player.hp;
        Engine.stepTurn(stB, { type: 'wait' }); // boss warns at (10,5) covering (9,5),(10,5),(11,5)
        Engine.stepTurn(stB, { type: 'move', dx: 1, dy: 0 }); // move to (11,5), 1 turn left
        Engine.stepTurn(stB, { type: 'move', dx: 1, dy: 0 }); // move to (12,5), escapes!
        assertEqual(stB.pendingRoots.length, 0, 'Wide root should have resolved');
        assertEqual(stB.player.hp, hpStartB, 'Walking 2 tiles out must dodge wide root');
        assertEqual(stB.player.rootedTurns, 0, 'Dodging wide root must not root player');
      }
    },
    {
      name: 'Boss phase 2: triggers once at <= 50% HP and alternates single and wide roots',
      run: function () {
        var st = setupArena('BOSS-P2', 15, 11);
        st.floor = 5;
        st.player.x = 3;
        st.player.y = 5;
        st.player.blade = 'silver';
        st.player.hp = 200;
        st.player.maxHp = 200;
        var boss = MapGen.makeMonster('boss', 'b_p2', 4, 5, 5, 'Old Snag-Crown', 0);
        boss.hp = 50; // maxHp 90, 50% = 45
        boss.awake = true;
        boss.rootCooldown = 99;
        boss.summonCooldown = 99;
        st.map.monsters.push(boss);
        Engine.recomputeFov(st);

        // First hit drops boss from 50 -> 43 (<= 45): triggers phase 2 once!
        var res1 = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(boss.phase, 2, 'Boss must enter phase 2 at <= 50% HP');
        var p2Events1 = res1.events.filter(function (e) { return e.type === 'boss_phase2'; });
        assertEqual(p2Events1.length, 1, 'Phase 2 event must fire once');

        // Second hit drops boss further -> must NOT trigger phase 2 again
        var res2 = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        var p2Events2 = res2.events.filter(function (e) { return e.type === 'boss_phase2'; });
        assertEqual(p2Events2.length, 0, 'Phase 2 must not trigger a second time');
        var p2Logs = st.log.filter(function (l) { return l.key === 'log.boss_phase2'; });
        assertEqual(p2Logs.length, 1, 'Phase 2 log must appear exactly once');

        // Verify phase 2 alternates wide and single roots in open arena
        st.player.x = 2;
        st.player.y = 5;
        boss.x = 7;
        boss.y = 5;
        boss.rootCooldown = 0;
        st.pendingRoots = [];
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingRoots.length, 1, 'First phase-2 root should telegraph');
        var firstWide = st.pendingRoots[0].wide;
        assertEqual(firstWide, true, 'First phase-2 root should be wide');

        // Clear first root, reset cooldown, trigger next root -> must alternate to single!
        st.pendingRoots = [];
        boss.rootCooldown = 0;
        boss.x = 7;
        boss.y = 5;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingRoots.length, 1, 'Second phase-2 root should telegraph');
        assertEqual(st.pendingRoots[0].wide, false, 'Second phase-2 root must alternate to single-tile');
        assertEqual(st.pendingRoots[0].turnsRemaining, 1, 'Single-tile root must keep 1-turn warning');
      }
    },
    {
      name: 'Fire shapes: base, long, wide, and long+wide on open floor, plus wide fire beside a wall',
      run: function () {
        function tileKeySet(list) {
          return list
            .map(function (t) { return t.x + ',' + t.y; })
            .sort()
            .join('|');
        }

        var st = setupArena('FIRE-SHAPES', 15, 13);
        st.player.x = 3;
        st.player.y = 6;
        st.player.facing = { dx: 1, dy: 0 };

        // 1. Base fire (range 3, narrow): 5 tiles
        var baseTiles = Engine.getFireConeTiles(st);
        assertEqual(baseTiles.length, 5, 'Base fire must cover 5 tiles');
        assertEqual(
          tileKeySet(baseTiles),
          tileKeySet([
            { x: 4, y: 6 },
            { x: 5, y: 5 }, { x: 5, y: 6 }, { x: 5, y: 7 },
            { x: 6, y: 6 }
          ]),
          'Base fire shape mismatch'
        );

        // 2. Long fire (scorching_gale: +2 reach = 5, +3 damage = 11): 7 tiles
        st.player.perks = ['scorching_gale'];
        assertEqual(Engine.getStats(st.player).fireRange, 5, 'Long fire range must be 5');
        assertEqual(Engine.getStats(st.player).fireDamage, 11, 'Long fire damage must be 8 + 3 = 11');
        var longTiles = Engine.getFireConeTiles(st);
        assertEqual(longTiles.length, 7, 'Long fire must cover 7 tiles');

        // 3. Wide fire (wildfire_sweep: range 3, 3 wide at d=1, 5 wide at d=2,3): 3 + 5 + 5 = 13 tiles
        st.player.perks = ['wildfire_sweep'];
        var wideTiles = Engine.getFireConeTiles(st);
        assertEqual(wideTiles.length, 13, 'Wide fire must cover 13 tiles on open floor');

        // 4. Both (scorching_gale + wildfire_sweep: range 5, 3 wide at d=1, 5 wide at d=2..5): 3 + 20 = 23 tiles
        st.player.perks = ['scorching_gale', 'wildfire_sweep'];
        var bothTiles = Engine.getFireConeTiles(st);
        assertEqual(bothTiles.length, 23, 'Long + Wide fire must cover 23 tiles on open floor');

        // Preview helper uses the same shape logic
        st.player.perks = ['scorching_gale'];
        var previewBoth = Engine.getFirePreviewForPerk(st.player, 'wildfire_sweep');
        assertEqual(previewBoth.tiles.length, 23, 'Fire perk preview must match combined long+wide shape');

        // 5. Wide fire beside a wall: never appears behind a wall
        var wallSt = setupArena('FIRE-WALL', 15, 13);
        wallSt.player.x = 3;
        wallSt.player.y = 6;
        wallSt.player.facing = { dx: 1, dy: 0 };
        wallSt.player.perks = ['wildfire_sweep'];
        var ww = wallSt.map.width;
        // Put a horizontal wall at y = 5 along x = 4, 5, 6 (1 tile north of centre line)
        wallSt.map.tiles[MapGen.idx(4, 5, ww)] = MapGen.TILE.WALL;
        wallSt.map.tiles[MapGen.idx(5, 5, ww)] = MapGen.TILE.WALL;
        wallSt.map.tiles[MapGen.idx(6, 5, ww)] = MapGen.TILE.WALL;

        var besideWall = Engine.getFireConeTiles(wallSt);
        for (var bi = 0; bi < besideWall.length; bi++) {
          assert(
            besideWall[bi].y >= 6,
            'Wide fire leaked onto or behind wall at ' + besideWall[bi].x + ',' + besideWall[bi].y
          );
        }
        // Should cover: d=1 -> (4,6),(4,7) [2]; d=2 -> (5,6),(5,7),(5,8) [3]; d=3 -> (6,6),(6,7),(6,8) [3] = 8 tiles
        assertEqual(besideWall.length, 8, 'Wide fire beside wall should cover 8 unobstructed tiles');

        // 6. Wall straight ahead -> fire still fails (0 tiles)
        wallSt.map.tiles[MapGen.idx(4, 6, ww)] = MapGen.TILE.WALL;
        assertEqual(Engine.getFireConeTiles(wallSt).length, 0, 'Wall straight ahead must block wide fire');
      }
    },
    {
      name: 'Rules unaffected: scripted seeded run hash matches pre-edit baseline',
      run: function () {
        var g = Engine.createGame('SPRITE-BASELINE-2026');
        var dirs = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'oil' },
          { type: 'fire' },
          { type: 'potion' },
          { type: 'swap_blade', blade: 'steel' }
        ];
        for (var step = 0; step < 60; step++) {
          if (g.status === 'levelup') {
            Engine.choosePerk(g, 0);
          }
          if (g.status !== 'playing') break;
          Engine.stepTurn(g, dirs[(step * 3 + 1) % dirs.length]);
        }

        // Also run a scripted Floor 5 boss fight sequence
        var bState = setupArena('SPRITE-BOSS-BASELINE', 15, 11);
        bState.floor = 5;
        bState.player.x = 3;
        bState.player.y = 5;
        bState.player.blade = 'silver';
        bState.player.hp = 120;
        bState.player.maxHp = 120;
        var boss = MapGen.makeMonster('boss', 'b_base', 6, 5, 5, bState.contract.bossName, bState.contract.bossIndex);
        boss.awake = true;
        boss.rootCooldown = 0;
        boss.summonCooldown = 1;
        bState.map.monsters.push(boss);
        Engine.recomputeFov(bState);
        var bossActions = [
          { type: 'wait' },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'oil' },
          { type: 'fire' },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'potion' },
          { type: 'move', dx: 1, dy: 0 }
        ];
        for (var bi = 0; bi < bossActions.length; bi++) {
          if (bState.status === 'levelup') Engine.choosePerk(bState, 0);
          if (bState.status !== 'playing') break;
          Engine.stepTurn(bState, bossActions[bi]);
        }

        var combined = JSON.stringify({
          run: snapshotState(g),
          runLog: g.log,
          boss: snapshotState(bState),
          bossLog: bState.log,
          bossRoots: bState.pendingRoots
        });
        var hash = RNG.hashSeed(combined);
        assertEqual(hash, 2618686099, 'Pre-edit scripted run hash');
      }
    },
    {
      name: 'Sprite animations: start/end at rest, stay within limits, and respect reduced motion',
      run: function () {
        assert(Sprites, 'Sprites module must be loaded');

        var kinds = ['hunter', 'drowned', 'wolf', 'wraith', 'boss'];
        for (var k = 0; k < kinds.length; k++) {
          var kind = kinds[k];

          // Move animation: starts & ends at rest, bounded hop/scale
          var moveDur = Sprites.MOVE_MS[kind] || 120;
          var mStart = Sprites.computeMoveTransform(kind, 0);
          assertEqual(mStart.progress, 0, kind + ' move start progress');
          assertEqual(mStart.hopY, 0, kind + ' move start hopY');
          assertEqual(mStart.scaleX, 1, kind + ' move start scaleX');
          assertEqual(mStart.scaleY, 1, kind + ' move start scaleY');

          var mEnd = Sprites.computeMoveTransform(kind, moveDur);
          assertEqual(mEnd.progress, 1, kind + ' move end progress');
          assertEqual(mEnd.hopY, 0, kind + ' move end hopY');
          assertEqual(mEnd.scaleX, 1, kind + ' move end scaleX');
          assertEqual(mEnd.scaleY, 1, kind + ' move end scaleY');
          assertEqual(mEnd.done, true, kind + ' move end done');

          for (var ms = 0; ms <= moveDur; ms += 10) {
            var mMid = Sprites.computeMoveTransform(kind, ms);
            assert(mMid.progress >= 0 && mMid.progress <= 1, kind + ' move progress out of bounds');
            assert(mMid.hopY <= 0 && mMid.hopY >= -8, kind + ' move hopY out of bounds: ' + mMid.hopY);
            assert(mMid.scaleX >= 0.9 && mMid.scaleX <= 1.1, kind + ' move scaleX out of bounds');
            assert(mMid.scaleY >= 0.9 && mMid.scaleY <= 1.1, kind + ' move scaleY out of bounds');
            if (kind === 'wraith') {
              assertEqual(mMid.hopY, 0, 'Wraith must glide with 0 hop');
            }
          }

          var mRed = Sprites.computeMoveTransform(kind, moveDur * 0.5, { reducedMotion: true });
          assertEqual(mRed.progress, 1, kind + ' reduced motion move snaps');
          assertEqual(mRed.hopY, 0, kind + ' reduced motion move has 0 hop');

          // Attack animation: starts & ends at rest, lunge bounded, pose = 'atk' mid-swing
          var atkDur = Sprites.ATTACK_MS;
          var aStart = Sprites.computeAttackTransform(kind, 0, { dx: 1, dy: 0 });
          assertEqual(aStart.dx, 0, kind + ' atk start dx');
          assertEqual(aStart.dy, 0, kind + ' atk start dy');
          assertEqual(aStart.scaleX, 1, kind + ' atk start scaleX');
          assertEqual(aStart.scaleY, 1, kind + ' atk start scaleY');
          assertEqual(aStart.rotation, 0, kind + ' atk start rotation');
          assertEqual(aStart.swordAngleOffset, 0, kind + ' atk start sword angle');
          assertEqual(aStart.pose, 'idle', kind + ' atk start pose');

          var aEnd = Sprites.computeAttackTransform(kind, atkDur, { dx: 1, dy: 0 });
          assertEqual(aEnd.dx, 0, kind + ' atk end dx');
          assertEqual(aEnd.dy, 0, kind + ' atk end dy');
          assertEqual(aEnd.scaleX, 1, kind + ' atk end scaleX');
          assertEqual(aEnd.scaleY, 1, kind + ' atk end scaleY');
          assertEqual(aEnd.rotation, 0, kind + ' atk end rotation');
          assertEqual(aEnd.swordAngleOffset, 0, kind + ' atk end sword angle');
          assertEqual(aEnd.pose, 'idle', kind + ' atk end pose');
          assertEqual(aEnd.done, true, kind + ' atk end done');

          var minSw = 0;
          var maxSw = 0;
          for (var at = 5; at < atkDur; at += 10) {
            var aMid = Sprites.computeAttackTransform(kind, at, { dx: 1, dy: 0 });
            assertEqual(aMid.pose, 'atk', kind + ' mid-attack pose');
            assert(aMid.dx >= 0 && aMid.dx <= 18, kind + ' lunge dx within bounds');
            assert(aMid.scaleX >= 0.9 && aMid.scaleX <= 1.15, kind + ' atk scaleX within bounds');
            assert(aMid.scaleY >= 0.9 && aMid.scaleY <= 1.15, kind + ' atk scaleY within bounds');
            if (aMid.swordAngleOffset < minSw) minSw = aMid.swordAngleOffset;
            if (aMid.swordAngleOffset > maxSw) maxSw = aMid.swordAngleOffset;
          }
          if (kind === 'hunter') {
            var arcDeg = ((maxSw - minSw) * 180) / Math.PI;
            assert(arcDeg >= 90 && arcDeg <= 115, 'Hunter sword arc should be ~100 deg, got ' + arcDeg);
          }

          var aRed = Sprites.computeAttackTransform(kind, atkDur * 0.4, { dx: 1, dy: 0 }, { reducedMotion: true });
          assertEqual(aRed.dx, 0, kind + ' reduced motion atk has 0 lunge');
          assertEqual(aRed.pose, 'atk', kind + ' reduced motion atk keeps atk pose');

          // Hurt animation: starts & ends at rest
          var hDur = Sprites.HURT_MS;
          var hStart = Sprites.computeHurtTransform(kind, 0, { dx: 1, dy: 0 });
          assertEqual(hStart.dx, 0, kind + ' hurt start dx');
          assertEqual(hStart.flashAlpha, 0, kind + ' hurt start flash');
          var hEnd = Sprites.computeHurtTransform(kind, hDur, { dx: 1, dy: 0 });
          assertEqual(hEnd.dx, 0, kind + ' hurt end dx');
          assertEqual(hEnd.flashAlpha, 0, kind + ' hurt end flash');
          assertEqual(hEnd.done, true, kind + ' hurt end done');
          var hMid = Sprites.computeHurtTransform(kind, hDur * 0.3, { dx: 1, dy: 0 });
          assert(hMid.flashAlpha > 0 && hMid.flashAlpha <= 1, kind + ' hurt mid flash');
          assert(Math.abs(hMid.dx) <= 8, kind + ' hurt shake bounded');
          var hRed = Sprites.computeHurtTransform(kind, hDur * 0.3, { dx: 1, dy: 0 }, { reducedMotion: true });
          assertEqual(hRed.dx, 0, kind + ' reduced motion hurt has 0 shake');
          assert(hRed.flashAlpha > 0, kind + ' reduced motion hurt keeps flash');

          // Death animation: starts at rest (alpha 1), ends faded out (alpha 0)
          var dDur = kind === 'boss' ? Sprites.DEATH_MS.boss : Sprites.DEATH_MS.normal;
          var dStart = Sprites.computeDeathTransform(kind, 0, { dx: 1, dy: 0 });
          assertEqual(dStart.alpha, 1, kind + ' death start alpha');
          assertEqual(dStart.dy, 0, kind + ' death start dy');
          assertEqual(dStart.rotation, 0, kind + ' death start rot');
          var dEnd = Sprites.computeDeathTransform(kind, dDur, { dx: 1, dy: 0 });
          assertEqual(dEnd.alpha, 0, kind + ' death end alpha');
          assertEqual(dEnd.done, true, kind + ' death end done');
          var dRed = Sprites.computeDeathTransform(kind, dDur * 0.5, { dx: 1, dy: 0 }, { reducedMotion: true });
          assertEqual(dRed.rotation, 0, kind + ' reduced motion death has 0 tilt');
          assertEqual(dRed.dy, 0, kind + ' reduced motion death has 0 sink');
          assert(dRed.alpha > 0 && dRed.alpha < 1, kind + ' reduced motion death fades');

          // Idle animation: stays within gentle limits; reduced motion stays at rest
          for (var it = 0; it < 3000; it += 250) {
            var idl = Sprites.computeIdleTransform(kind, it, { phaseOffset: 0.5 });
            assert(idl.scaleY >= 0.96 && idl.scaleY <= 1.04, kind + ' idle scaleY bounded');
            assert(idl.scaleX >= 0.96 && idl.scaleX <= 1.04, kind + ' idle scaleX bounded');
            assert(Math.abs(idl.rotation) <= 0.06, kind + ' idle rotation bounded');
            assert(Math.abs(idl.dx) <= 4 && Math.abs(idl.dy) <= 8, kind + ' idle offset bounded');
          }
          var idlRed = Sprites.computeIdleTransform(kind, 1234, { reducedMotion: true });
          assertEqual(idlRed.dx, 0, kind + ' reduced motion idle dx');
          assertEqual(idlRed.dy, 0, kind + ' reduced motion idle dy');
          assertEqual(idlRed.scaleY, 1, kind + ' reduced motion idle scaleY');
          assertEqual(idlRed.rotation, 0, kind + ' reduced motion idle rotation');
        }

        // Wolf moves faster than drowned
        assert(Sprites.MOVE_MS.wolf < Sprites.MOVE_MS.drowned, 'Wolf slide should be faster than drowned');

        // Cast animation: starts & ends at rest, raises slightly mid-cast
        var cStart = Sprites.computeCastTransform(0);
        var cMid = Sprites.computeCastTransform(Sprites.CAST_MS * 0.5);
        var cEnd = Sprites.computeCastTransform(Sprites.CAST_MS);
        assertEqual(cStart.dy, 0, 'Cast start dy');
        assert(cMid.dy < 0 && cMid.dy >= -8, 'Cast mid raises hunter slightly');
        assertEqual(cEnd.dy, 0, 'Cast end dy');
        assertEqual(cEnd.done, true, 'Cast end done');

        // Unified dispatcher works across all animation kinds
        var disp = Sprites.computeAnimation('attack', 'hunter', 60, { dx: 0, dy: -1 });
        assertEqual(disp.pose, 'atk', 'Unified dispatcher attack pose');
        assert(disp.dy < 0, 'Unified dispatcher attack direction');
      }
    },
    {
      name: 'Sprite pose selection: covers every monster, boss rage, hunter overlay, sword, and item fallback',
      run: function () {
        function makeAvail(names) {
          var map = {};
          for (var i = 0; i < names.length; i++) map[names[i]] = true;
          return function (n) { return !!map[n]; };
        }

        // Regular monsters: drowned, wolf, wraith
        var normals = ['drowned', 'wolf', 'wraith'];
        for (var i = 0; i < normals.length; i++) {
          var k = normals[i];
          var all = makeAvail([k, k + '_atk']);
          var idleOnly = makeAvail([k]);
          var none = makeAvail([]);

          assertEqual(Sprites.selectMonsterSprite(k, { attacking: false }, all).name, k, k + ' idle');
          assertEqual(Sprites.selectMonsterSprite(k, { attacking: true }, all).name, k + '_atk', k + ' atk');
          assertEqual(Sprites.selectMonsterSprite(k, { attacking: true }, idleOnly).name, k, k + ' atk fallback to idle');
          assertEqual(Sprites.selectMonsterSprite(k, { attacking: false }, none).name, null, k + ' missing idle -> null');
          assertEqual(Sprites.selectMonsterSprite(k, { attacking: true }, none).name, null, k + ' missing all -> null');
        }

        // Boss full fallback matrix
        var bossAll = makeAvail(['boss', 'boss_atk', 'boss_rage', 'boss_rage_atk']);
        var b1 = Sprites.selectMonsterSprite('boss', { enraged: true, attacking: true }, bossAll);
        assertEqual(b1.name, 'boss_rage_atk', 'Boss rage atk');
        assertEqual(b1.fallbackGlow, false, 'Boss rage atk no fallback glow');

        // boss_rage_atk missing -> boss_atk with glow
        var bossNoRageAtk = makeAvail(['boss', 'boss_atk', 'boss_rage']);
        var b2 = Sprites.selectMonsterSprite('boss', { enraged: true, attacking: true }, bossNoRageAtk);
        assertEqual(b2.name, 'boss_atk', 'Boss rage atk falls back to boss_atk');
        assertEqual(b2.fallbackGlow, true, 'Boss rage atk fallback sets glow');

        // boss_rage_atk & boss_atk missing -> boss_rage
        var bossRageOnly = makeAvail(['boss', 'boss_rage']);
        var b3 = Sprites.selectMonsterSprite('boss', { enraged: true, attacking: true }, bossRageOnly);
        assertEqual(b3.name, 'boss_rage', 'Boss rage atk falls back to boss_rage');
        assertEqual(b3.fallbackGlow, false, 'Boss rage sprite needs no fallback glow');

        // only boss idle present -> enraged & attacking falls back to boss with glow
        var bossIdleOnly = makeAvail(['boss']);
        var b4 = Sprites.selectMonsterSprite('boss', { enraged: true, attacking: true }, bossIdleOnly);
        assertEqual(b4.name, 'boss', 'Boss rage atk falls back to boss');
        assertEqual(b4.fallbackGlow, true, 'Boss idle fallback for rage sets glow');

        var b5 = Sprites.selectMonsterSprite('boss', { enraged: true, attacking: false }, bossIdleOnly);
        assertEqual(b5.name, 'boss', 'Boss rage idle falls back to boss');
        assertEqual(b5.fallbackGlow, true, 'Boss rage idle fallback sets glow');

        var b6 = Sprites.selectMonsterSprite('boss', { enraged: false, attacking: true }, bossIdleOnly);
        assertEqual(b6.name, 'boss', 'Boss normal atk falls back to boss');
        assertEqual(b6.fallbackGlow, false, 'Boss normal atk fallback has no rage glow');

        // nothing present -> null
        var bossNone = makeAvail([]);
        assertEqual(Sprites.selectMonsterSprite('boss', { enraged: true, attacking: true }, bossNone).name, null, 'Boss missing -> null');

        // Hunter & overlays layer order & missing overlay skip
        assertEqual(Sprites.selectHunterSprite(makeAvail(['hunter'])), 'hunter');
        assertEqual(Sprites.selectHunterSprite(makeAvail([])), null);

        var allGear = ['boarhide_vest', 'salt_charm', 'flint_ring', 'whetstone_gloves', 'bog_boots', 'silver_medallion'];
        var allOv = Sprites.selectHunterOverlays(
          allGear,
          makeAvail([
            'hunter_boarhide_vest',
            'hunter_salt_charm',
            'hunter_whetstone_gloves',
            'hunter_bog_boots',
            'hunter_silver_medallion'
          ])
        );
        assertEqual(
          JSON.stringify(allOv.beforeSword),
          JSON.stringify(['hunter_bog_boots', 'hunter_boarhide_vest', 'hunter_silver_medallion', 'hunter_salt_charm']),
          'Hunter overlay layer order before sword'
        );
        assertEqual(
          JSON.stringify(allOv.afterSword),
          JSON.stringify(['hunter_whetstone_gloves']),
          'Hunter overlay after sword'
        );

        var partialOv = Sprites.selectHunterOverlays(allGear, makeAvail(['hunter_boarhide_vest']));
        assertEqual(JSON.stringify(partialOv.beforeSword), JSON.stringify(['hunter_boarhide_vest']), 'Missing overlays skipped');
        assertEqual(JSON.stringify(partialOv.afterSword), JSON.stringify([]), 'Missing gloves skipped');

        // Swords & items
        assertEqual(Sprites.selectSwordSprite('steel', makeAvail(['sword_steel'])), 'sword_steel');
        assertEqual(Sprites.selectSwordSprite('silver', makeAvail(['sword_steel'])), null);
        assertEqual(Sprites.selectSwordSprite('silver', makeAvail(['sword_silver'])), 'sword_silver');
        assertEqual(Sprites.selectItemSprite({ type: 'potion' }, makeAvail(['item_potion'])), 'item_potion');
        assertEqual(Sprites.selectItemSprite({ type: 'oil' }, makeAvail(['item_oil'])), 'item_oil');
        assertEqual(Sprites.selectItemSprite({ type: 'gear', gearId: 'flint_ring' }, makeAvail(['item_flint_ring'])), 'item_flint_ring');
        assertEqual(Sprites.selectItemSprite({ type: 'gear', gearId: 'flint_ring' }, makeAvail([])), null);
      }
    },
    {
      name: 'Missing SpriteData: sprite helpers and headless renderer run without throwing',
      run: function () {
        var prevData = NS.SpriteData;
        try {
          NS.SpriteData = undefined;
          assertEqual(Sprites.getSpriteData(), null, 'Missing SpriteData returns null');
          assertEqual(Sprites.getSpriteEntry('hunter'), null, 'getSpriteEntry returns null');
          assertEqual(Sprites.getSpriteUrl('hunter'), null, 'getSpriteUrl returns null');
          assertEqual(Sprites.getSpriteMetrics('hunter'), null, 'getSpriteMetrics returns null');
          assertEqual(Sprites.isReady('hunter'), false, 'isReady returns false');
          assertEqual(Sprites.initLoader(), false, 'initLoader returns false safely');
          assertEqual(Sprites.selectHunterSprite(), null, 'selectHunterSprite returns null');
          assertEqual(Sprites.selectMonsterSprite('boss', { enraged: true, attacking: true }).name, null);
          assertEqual(Sprites.selectItemSprite({ type: 'potion' }), null);

          // Backing store scale clamping
          assertEqual(Sprites.computeBackingScale(1), 2, 'dpr 1 -> scale 2');
          assertEqual(Sprites.computeBackingScale(1.25), 2, 'dpr 1.25 -> scale 2');
          assertEqual(Sprites.computeBackingScale(1.5), 3, 'dpr 1.5 -> scale 3');
          assertEqual(Sprites.computeBackingScale(2), 3, 'dpr 2 -> scale 3');
          assertEqual(Sprites.computeBackingScale(4), 3, 'dpr 4 -> scale 3');

          // Smoke test createRenderer + spawnEvents + render + clearEffects with mock canvas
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
            strokeRect: noop,
            clearRect: noop,
            beginPath: noop,
            closePath: noop,
            moveTo: noop,
            lineTo: noop,
            quadraticCurveTo: noop,
            arc: noop,
            ellipse: noop,
            fill: noop,
            stroke: noop,
            setLineDash: noop,
            fillText: noop,
            strokeText: noop,
            drawImage: noop,
            measureText: function (s) { return { width: String(s || '').length * 8 }; },
            createRadialGradient: function () { return mockGrad; }
          };
          var mockCanvas = {
            width: 864,
            height: 528,
            getContext: function () { return mockCtx; }
          };
          var r = Renderer.createRenderer(mockCanvas);
          assert(mockCanvas.width === 864 * 2 || mockCanvas.width === 864 * 3, 'Backing store scaled 2x or 3x');
          assert(mockCanvas.height === 528 * 2 || mockCanvas.height === 528 * 3, 'Backing store height scaled 2x or 3x');

          var st = setupArena('RENDER-SMOKE', 13, 11);
          st.floor = 5;
          var boss = MapGen.makeMonster('boss', 'b_smoke', 6, 5, 5, 'Old Snag-Crown', 0);
          boss.phase = 2;
          st.map.monsters.push(boss);
          st.map.items.push({ id: 'it1', type: 'potion', x: 3, y: 5 });
          Engine.recomputeFov(st);

          r.snapCamera(st);
          r.spawnEvents(
            [
              { type: 'player_attack', x: 2, y: 5, dx: 1, dy: 0, blade: 'steel', oiled: false },
              { type: 'monster_attack', monsterId: 'b_smoke', kind: 'boss', x: 6, y: 5, size: 2, dx: -1, dy: 0 },
              { type: 'monster_hit', monsterId: 'b_smoke', kind: 'boss', x: 6, y: 5, size: 2, amount: 7, effective: true },
              { type: 'player_hit', x: 2, y: 5, amount: 5, kind: 'melee' },
              { type: 'heal', x: 2, y: 5, amount: 18 },
              { type: 'pickup', x: 3, y: 5, textKey: 'canvas.pickup_potion', itemType: 'potion' },
              { type: 'fire_cone', originX: 2, originY: 5, dx: 1, dy: 0, tiles: [{ x: 3, y: 5 }, { x: 4, y: 5 }] },
              { type: 'root_snap', x: 2, y: 5 },
              { type: 'levelup', level: 2, perks: [], x: 2, y: 5 },
              { type: 'boss_phase2', monsterId: 'b_smoke', x: 6, y: 5, size: 2 },
              { type: 'monster_die', monsterId: 'b_smoke', kind: 'boss', isBoss: true, size: 2, x: 6, y: 5, phase: 2 }
            ],
            st
          );
          r.render(st, 1000, 'en', { showMinimap: true });
          r.render(st, 1120, 'ko', { showMinimap: true });
          r.render(st, 5000, 'en', { showMinimap: false }); // background-tab jump drops expired effects
          r.clearEffects();
          r.render(st, 5100, 'en', { showMinimap: true });
        } finally {
          NS.SpriteData = prevData;
        }
      }
    },
    {
      name: 'Render sorting: sorts back-to-front by foot row, 2x2 boss bottom row, and deterministic tie-breakers',
      run: function () {
        var T = Renderer.TILE_SIZE;
        var items = [
          { id: 'front_wolf', footX: 100, footY: 7 * T - 5, layerBias: 0, sortKey: 'm_w' },
          { id: 'player_behind_boss', footX: 100, footY: 5 * T - 5, layerBias: 1, sortKey: 'p_1' },
          { id: 'boss_row4_5', footX: 120, footY: 6 * T - 5, layerBias: 0, sortKey: 'm_b' },
          { id: 'corpse_same_row', footX: 100, footY: 5 * T - 5, layerBias: -1, sortKey: 'c_1' },
          { id: 'drowned_same_row', footX: 100, footY: 5 * T - 5, layerBias: 0, sortKey: 'm_d' },
          { id: 'back_wraith', footX: 80, footY: 3 * T - 5, layerBias: 0, sortKey: 'm_r' }
        ];
        var origFirst = items[0].id;
        var sorted = Sprites.sortRenderables(items);

        // Input array not mutated
        assertEqual(items[0].id, origFirst, 'sortRenderables must not mutate input array');

        var ids = sorted.map(function (x) { return x.id; });
        assertEqual(
          JSON.stringify(ids),
          JSON.stringify([
            'back_wraith',
            'corpse_same_row',
            'drowned_same_row',
            'player_behind_boss',
            'boss_row4_5',
            'front_wolf'
          ]),
          'Back-to-front foot row sorting order'
        );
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
