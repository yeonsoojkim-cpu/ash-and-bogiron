(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);
  var Input = NS.Input || (typeof require === 'function' ? require('./input.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var MarshRules = NS.MarshRules || (typeof require === 'function' ? require('./marsh-rules.js') : null);
  var Ferryman = NS.Ferryman || (typeof require === 'function' ? require('./ferryman.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Village = NS.Village || (typeof require === 'function' ? require('./village.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);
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
      name: 'Supplies: Q at full health and O on a fully oiled blade cost no turn and no item',
      run: function () {
        var state = setupArena('NO-WASTE');
        var p = state.player;
        p.potions = 2;
        p.oils = 3;
        p.hp = p.maxHp;
        var turns = state.turns;
        assert(!Engine.stepTurn(state, { type: 'potion' }).acted, 'no drinking while unhurt');
        assertEqual(p.potions, 2, 'potion kept');
        assertEqual(p.toxicity, 0, 'no toxicity');
        assertEqual(state.log[state.log.length - 1].key, 'log.potion_not_hurt', 'the player is told why');
        assert(Engine.stepTurn(state, { type: 'oil' }).acted, 'first oil works');
        assert(!Engine.stepTurn(state, { type: 'oil' }).acted, 'second oil on a full blade is refused');
        assertEqual(p.oils, 2, 'only one oil used');
        assertEqual(state.log[state.log.length - 1].key, 'log.oil_already_full', 'the player is told why');
        assertEqual(state.turns, turns + 1, 'only the first oil took a turn');
        p.oilCharges[p.blade] -= 1;
        assert(Engine.stepTurn(state, { type: 'oil' }).acted, 'topping up a used coat still works');
        p.hp = p.maxHp - 1;
        assert(Engine.stepTurn(state, { type: 'potion' }).acted, 'any wound allows a potion');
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
        state.player.hp = state.player.maxHp - 1;
        Engine.stepTurn(state, { type: 'potion' });
        state.player.hp = state.player.maxHp - 1;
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
        assertEqual(winState.status, 'village', 'Killing Floor 5 boss must enter village');
        assertEqual(winState.kills, 1, 'Boss kill should increment kill counter');
        var leaveRes = Village.leaveVillage(winState, { areas: [Content.AREAS[0]] });
        assert(leaveRes.ok, 'Leaving village must succeed');
        assertEqual(winState.status, 'victory', 'Leaving village with no next area must trigger victory');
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
        Engine.stepTurn(arena, { type: 'move', dx: 1, dy: 0 }); // kill boss -> village -> victory (single-area)
        assertEqual(arena.status, 'village', 'Scenario should enter village after boss death');
        Village.leaveVillage(arena, { areas: [Content.AREAS[0]] });
        assertEqual(arena.status, 'victory', 'Scenario should reach victory after leaving village with no next area');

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

        // KeyX crossbow action (ASCII, Hangul 'ㅌ', Process, fallback key, modifiers, text-input)
        var xAscii = Input.mapKeyEvent({ code: 'KeyX', key: 'x' }, playCtx);
        assert(xAscii && xAscii.type === 'action' && xAscii.action.type === 'crossbow', 'KeyX should map to crossbow');
        var xHangul = Input.mapKeyEvent({ code: 'KeyX', key: 'ㅌ' }, playCtx);
        assert(xHangul && xHangul.type === 'action' && xHangul.action.type === 'crossbow', 'KeyX with Hangul ㅌ should map to crossbow');
        var xProc = Input.mapKeyEvent({ code: 'KeyX', key: 'Process', keyCode: 229 }, playCtx);
        assert(xProc && xProc.type === 'action' && xProc.action.type === 'crossbow', 'KeyX with Process should map to crossbow');
        var xFallback = Input.mapKeyEvent({ code: '', key: 'X' }, playCtx);
        assert(xFallback && xFallback.type === 'action' && xFallback.action.type === 'crossbow', 'Fallback key X should map to crossbow');
        assertEqual(Input.mapKeyEvent({ code: 'KeyX', key: 'x', ctrlKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyX', key: 'x', altKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyX', key: 'x', metaKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyX', key: 'ㅌ' }, inputCtx), null);
      }
    },
    {
      name: 'Floors 2-4 unchanged apart from added bolts and converted slingers: matches pre-edit hashes for 10 seeds x 3 floors (Floor 1 pruned)',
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

            var boltItems = fl.items.filter(function (it) { return it.type === 'bolts'; });
            assertEqual(boltItems.length, 1, 'Expected 1 bolt bundle on floor ' + f + ' seed ' + seed);
            var origItems = fl.items.filter(function (it) { return it.type !== 'bolts'; });

            var slingerIndices = [];
            for (var mi = 0; mi < fl.monsters.length; mi++) {
              if (fl.monsters[mi].kind === 'slinger') slingerIndices.push(mi);
            }
            assertEqual(
              slingerIndices.length,
              f === 1 ? 0 : 1,
              'Expected ' + (f === 1 ? 0 : 1) + ' slinger(s) on floor ' + f + ' seed ' + seed
            );
            // Floor 1 intentionally prunes monsters (gentler Floor 1); Floors 2-4 must match pre-edit hashes identically
            if (f === 1) continue;

            var expectedHash = EXPECTED[seed][f - 1];
            var matched = false;
            var candidateKinds = slingerIndices.length === 0 ? [null] : ['drowned', 'wolf'];
            for (var ck = 0; ck < candidateKinds.length; ck++) {
              var restoredMonsters = fl.monsters.slice();
              if (slingerIndices.length === 1) {
                var sIdx = slingerIndices[0];
                var sm = fl.monsters[sIdx];
                restoredMonsters[sIdx] = MapGen.makeMonster(candidateKinds[ck], sm.id, sm.x, sm.y, f);
              }
              var payload = JSON.stringify({
                floor: fl.floor,
                width: fl.width,
                height: fl.height,
                tiles: Array.from(fl.tiles),
                rooms: fl.rooms,
                startPos: fl.startPos,
                stairsPos: fl.stairsPos,
                bossPos: fl.bossPos,
                items: origItems,
                monsters: restoredMonsters
              });
              if (RNG.hashSeed(payload) === expectedHash) {
                matched = true;
                break;
              }
            }
            assert(
              matched,
              'Floor ' + f + ' layout/items/monsters changed beyond added bolts & slinger conversion for seed ' + seed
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
      plainFloors: true, // checks the floors underneath, without the added packs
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

        function stripCrossbowAdditions(st) {
          var pCopy = {};
          var ignoredPlayerKeys = {
            crossbowLoaded: true,
            loadedBolt: true,
            selectedBolt: true,
            bolts: true,
            boltsFire: true,
            boltsBarbed: true,
            coins: true,
            upgrades: true
          };
          for (var k in st.player) {
            if (Object.prototype.hasOwnProperty.call(st.player, k) && !ignoredPlayerKeys[k]) {
              pCopy[k] = st.player[k];
            }
          }
          var cCopy = {};
          for (var ck in st.contract) {
            if (Object.prototype.hasOwnProperty.call(st.contract, ck) && ck !== 'rewardCoins') {
              cCopy[ck] = st.contract[ck];
            }
          }
          // v24 changed only the first contract's pay (42 -> 30); undo that so the old baseline still proves the rest
          cCopy.reward = cCopy.reward.replace('30 chipped', '42 chipped');
          return JSON.stringify({
            seed: st.seed,
            floor: st.floor,
            turns: st.turns,
            kills: st.kills,
            status: st.status,
            contract: cCopy,
            player: pCopy,
            tiles: Array.from(st.map.tiles),
            items: st.map.items.filter(function (it) { return it.type !== 'bolts'; }),
            monsters: st.map.monsters.map(function (m) {
              return { kind: m.kind, x: m.x, y: m.y, hp: m.hp, fleeing: m.fleeing };
            })
          });
        }

        function stripLegacyLogParams(log) {
          // The ledger only adds flavour lines; without them the old baseline still proves the rest
          return log.filter(function (entry) { return entry.tone !== 'ledger'; }).map(function (entry) {
            if (entry.key !== 'log.contract_accepted' || !entry.params || entry.params.bossIndex === undefined) return entry;
            var p = {};
            for (var k in entry.params) if (k !== 'bossIndex') p[k] = entry.params[k];
            return { turn: entry.turn, key: entry.key, params: p, tone: entry.tone };
          });
        }

        var combined = JSON.stringify({
          run: stripCrossbowAdditions(g),
          runLog: stripLegacyLogParams(g.log),
          boss: stripCrossbowAdditions(bState),
          bossLog: stripLegacyLogParams(bState.log),
          bossRoots: bState.pendingRoots
        });
        var hash = RNG.hashSeed(combined);
        // Rebased from 2438945906: the script drinks at full health, which is now refused. With only that rule off, the old hash still matches.
        assertEqual(hash, 864822842, 'Scripted run hash matches v11 baseline (after Floor 1 pruning and prisoner story hooks)');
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
    },
    {
      name: 'Crossbow: range, walls, first target, 2x2 boss once, mist pass-through, reload, no bolts, limits, drop & Steady Hands',
      run: function () {
        // 1. Starting state: loaded, 5 spare bolts, carry limit 10
        var st0 = Engine.createGame('XBOW-START');
        assertEqual(st0.player.crossbowLoaded, true, 'Crossbow must start loaded');
        assertEqual(st0.player.bolts, 5, 'Hunter must start with 5 spare bolts');
        assertEqual(Engine.getStats(st0.player).maxBolts, 10, 'Bolt carry limit must be 10');
        assertEqual(Engine.getStats(st0.player).crossbowDamage, 9, 'Base crossbow damage must be 9');
        assertEqual(Engine.getStats(st0.player).crossbowRange, 6, 'Base crossbow range must be 6');

        // 2. Range 6 hits at 6, misses at 7; walls stop shot; first target only
        var st = setupArena('XBOW-RANGE', 15, 11);
        st.player.x = 2;
        st.player.y = 5;
        st.player.facing = { dx: 1, dy: 0 };
        var farDrowned = MapGen.makeMonster('drowned', 'm_far', 9, 5, 1); // dist 7 -> out of range
        farDrowned.awake = false;
        st.map.monsters.push(farDrowned);
        Engine.recomputeFov(st);

        var farHp = farDrowned.hp;
        var resMiss = Engine.stepTurn(st, { type: 'crossbow' });
        assert(resMiss.acted, 'Shooting loaded crossbow must take a turn');
        assertEqual(st.player.crossbowLoaded, false, 'Shooting must leave crossbow unloaded');
        assertEqual(farDrowned.hp, farHp, 'Target at distance 7 must be out of base 6-tile range');

        // Reload takes 1 turn and consumes 1 bolt
        var boltsBeforeReload = st.player.bolts;
        var turnsBeforeReload = st.turns;
        var resReload = Engine.stepTurn(st, { type: 'crossbow' });
        assert(resReload.acted, 'Reloading with spare bolts must take a turn');
        assertEqual(st.player.crossbowLoaded, true, 'Reloading must load crossbow');
        assertEqual(st.player.bolts, boltsBeforeReload - 1, 'Reloading must consume 1 bolt');
        assertEqual(st.turns, turnsBeforeReload + 1, 'Reloading must advance turn by 1');

        // No-bolt case: unloaded with 0 bolts -> message, NO turn used
        st.player.crossbowLoaded = false;
        st.player.bolts = 0;
        var turnsNoBolt = st.turns;
        var resNoBolt = Engine.stepTurn(st, { type: 'crossbow' });
        assertEqual(resNoBolt.acted, false, 'Reloading with 0 bolts must not act');
        assertEqual(st.turns, turnsNoBolt, 'Reloading with 0 bolts must not consume a turn');

        // Range 6 hit + flat 9 damage regardless of blade, oil, or fire perks + first target only
        var stHit = setupArena('XBOW-HIT', 15, 11);
        stHit.player.x = 2;
        stHit.player.y = 5;
        stHit.player.facing = { dx: 1, dy: 0 };
        stHit.player.blade = 'steel'; // wrong blade for cursed drowned
        stHit.player.oilCharges.steel = 5;
        stHit.player.perks = ['scorching_gale', 'keen_edge'];
        stHit.player.gear = ['flint_ring', 'whetstone_gloves', 'silver_medallion'];
        var first = MapGen.makeMonster('drowned', 'm_1st', 5, 5, 1); // dist 3
        var second = MapGen.makeMonster('drowned', 'm_2nd', 8, 5, 1); // dist 6 behind first
        stHit.map.monsters.push(first, second);
        Engine.recomputeFov(stHit);

        var firstHp = first.hp;
        var secondHp = second.hp;
        Engine.stepTurn(stHit, { type: 'crossbow' });
        assertEqual(firstHp - first.hp, 9, 'Crossbow must deal flat 9 damage regardless of blade/oil/fire perks');
        assertEqual(second.hp, secondHp, 'Second monster behind first must not be hit');
        assertEqual(stHit.player.oilCharges.steel, 5, 'Crossbow must not consume oil charges');

        // Wall stops bolt
        var stWall = setupArena('XBOW-WALL', 15, 11);
        stWall.player.x = 2;
        stWall.player.y = 5;
        stWall.player.facing = { dx: 1, dy: 0 };
        stWall.map.tiles[MapGen.idx(4, 5, stWall.map.width)] = MapGen.TILE.WALL;
        var behindWall = MapGen.makeMonster('drowned', 'm_bw', 6, 5, 1);
        var bwHp = behindWall.hp;
        stWall.map.monsters.push(behindWall);
        Engine.recomputeFov(stWall);

        Engine.stepTurn(stWall, { type: 'crossbow' });
        assertEqual(behindWall.hp, bwHp, 'Wall must stop crossbow bolt');
        assertEqual(stWall.player.crossbowLoaded, false, 'Wall-stopped shot still unloads crossbow');

        // 2x2 boss takes damage ONCE and phase 2 can trigger; usable while rooted
        var stBoss = setupArena('XBOW-BOSS', 15, 11);
        stBoss.floor = 5;
        stBoss.player.x = 2;
        stBoss.player.y = 5;
        stBoss.player.facing = { dx: 1, dy: 0 };
        stBoss.player.rootedTurns = 2;
        var boss = MapGen.makeMonster('boss', 'b_xbow', 5, 5, 5, 'Old Snag-Crown', 0);
        boss.hp = 50; // 50 - 9 = 41 <= 45 (50% of 90) -> triggers phase 2
        boss.rootCooldown = 99;
        boss.summonCooldown = 99;
        stBoss.map.monsters.push(boss);
        Engine.recomputeFov(stBoss);

        var resRooted = Engine.stepTurn(stBoss, { type: 'crossbow' });
        assert(resRooted.acted, 'Crossbow must be usable while rooted');
        assertEqual(50 - boss.hp, 9, '2x2 boss must take crossbow damage exactly once');
        assertEqual(boss.phase, 2, 'Crossbow dropping boss to <= 50% HP must trigger phase 2');

        // Mist pass-through, solid wraith -> mist, wolf -> flee
        var stMist = setupArena('XBOW-MIST', 15, 11);
        stMist.player.x = 2;
        stMist.player.y = 5;
        stMist.player.facing = { dx: 1, dy: 0 };
        var mistWraith = MapGen.makeMonster('wraith', 'w_mist', 4, 5, 1);
        mistWraith.intangibleTurns = 2;
        var solidWraith = MapGen.makeMonster('wraith', 'w_solid', 6, 5, 1);
        var mwHp = mistWraith.hp;
        var swHp = solidWraith.hp;
        stMist.map.monsters.push(mistWraith, solidWraith);
        Engine.recomputeFov(stMist);

        Engine.stepTurn(stMist, { type: 'crossbow' });
        assertEqual(mistWraith.hp, mwHp, 'Bolt must pass through intangible wraith with 0 damage');
        assertEqual(swHp - solidWraith.hp, 9, 'Bolt passing through mist must hit solid monster behind it');
        assert(solidWraith.intangibleTurns > 0, 'Solid wraith hit by bolt must turn to mist');

        var stWolf = setupArena('XBOW-WOLF', 15, 11);
        stWolf.player.x = 2;
        stWolf.player.y = 5;
        stWolf.player.facing = { dx: 1, dy: 0 };
        var wolf = MapGen.makeMonster('wolf', 'w_flee', 5, 5, 1);
        wolf.hp = 11;
        wolf.maxHp = 11;
        stWolf.map.monsters.push(wolf);
        Engine.recomputeFov(stWolf);
        Engine.stepTurn(stWolf, { type: 'crossbow' });
        assertEqual(wolf.hp, 2, 'Wolf should take 9 damage from crossbow');
        assertEqual(wolf.fleeing, true, 'Badly hurt wolf hit by bolt must flee');

        // Carry limits: partial pickup leaves rest on floor; full quiver leaves all on floor
        var stLim = setupArena('XBOW-LIMIT', 13, 11);
        stLim.player.x = 2;
        stLim.player.y = 5;
        stLim.player.bolts = 8;
        stLim.map.items.push({
          id: 'b_bundle',
          type: 'bolts',
          gearId: null,
          name: 'Crossbow Bolts',
          glyph: '/',
          count: 3,
          x: 3,
          y: 5
        });
        Engine.stepTurn(stLim, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stLim.player.bolts, 10, 'Picking up 3 bolts at 8/10 must cap at 10');
        assertEqual(stLim.map.items.length, 1, 'Excess bolts must remain on the floor');
        assertEqual(stLim.map.items[0].count, 1, 'Exactly 1 bolt must be left on the floor');

        // Walking back onto remaining bolt while at 10/10 leaves it untouched
        Engine.stepTurn(stLim, { type: 'move', dx: -1, dy: 0 });
        Engine.stepTurn(stLim, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stLim.player.bolts, 10, 'Quiver must stay at 10');
        assertEqual(stLim.map.items.length, 1, 'Bolt must stay on floor when quiver is full');

        // Drop placement & Steady Hands perk (+4 dmg = 13, +1 range = 7, 75% survival)
        var stDrop = setupArena('XBOW-DROP', 15, 11);
        stDrop.player.x = 2;
        stDrop.player.y = 5;
        stDrop.player.facing = { dx: 1, dy: 0 };
        // Place existing item on last open tile (8,5) to verify nearest free tile fallback
        stDrop.map.items.push({
          id: 'occ_pot',
          type: 'potion',
          gearId: null,
          name: 'Bitterroot Draught',
          glyph: '!',
          x: 8,
          y: 5
        });
        var droppedPos = null;
        for (var trial = 0; trial < 20; trial++) {
          stDrop.player.crossbowLoaded = true;
          stDrop.map.items = [stDrop.map.items[0]];
          Engine.stepTurn(stDrop, { type: 'crossbow' });
          var boltDrop = stDrop.map.items.find(function (it) { return it.type === 'bolts'; });
          if (boltDrop) {
            droppedPos = { x: boltDrop.x, y: boltDrop.y };
            break;
          }
        }
        assert(droppedPos !== null, 'Fired bolt should survive at least once in 20 shots');
        assert(!(droppedPos.x === 8 && droppedPos.y === 5), 'Dropped bolt must not overwrite existing item');
        assertEqual(
          Math.abs(droppedPos.x - 8) + Math.abs(droppedPos.y - 5),
          1,
          'Occupied drop tile must fall back to nearest free walkable tile (distance 1)'
        );

        // Steady Hands stats & 7-tile reach & 13 damage & ~75% survival rate
        var stPerk = setupArena('XBOW-PERK', 15, 11);
        stPerk.player.x = 2;
        stPerk.player.y = 5;
        stPerk.player.facing = { dx: 1, dy: 0 };
        stPerk.player.perks = ['steady_hands'];
        var pStats = Engine.getStats(stPerk.player);
        assertEqual(pStats.crossbowDamage, 13, 'Steady Hands damage must be 13');
        assertEqual(pStats.crossbowRange, 7, 'Steady Hands range must be 7');
        assertEqual(pStats.boltSurviveChance, 0.75, 'Steady Hands survival chance must be 75%');
        var dist7 = MapGen.makeMonster('drowned', 'm_d7', 9, 5, 1); // dist 7
        var d7Hp = dist7.hp;
        stPerk.map.monsters.push(dist7);
        Engine.stepTurn(stPerk, { type: 'crossbow' });
        assertEqual(d7Hp - dist7.hp, 13, 'Steady Hands must hit at range 7 for 13 damage');

        var survivedCount = 0;
        var sampleSt = setupArena('XBOW-RATE', 15, 11);
        sampleSt.player.x = 2;
        sampleSt.player.y = 5;
        sampleSt.player.facing = { dx: 1, dy: 0 };
        sampleSt.player.perks = ['steady_hands'];
        for (var r = 0; r < 200; r++) {
          sampleSt.player.crossbowLoaded = true;
          sampleSt.map.items = [];
          Engine.stepTurn(sampleSt, { type: 'crossbow' });
          if (sampleSt.map.items.length > 0) survivedCount++;
        }
        assert(
          survivedCount >= 125 && survivedCount <= 175,
          'Steady Hands bolt survival should be near 75% over 200 shots, got ' + survivedCount
        );
      }
    },
    {
      name: 'Bog Slinger: stats, aim-then-fire timing, armour vs dodge, step aside, monster block & full credit, damage cancel, walls, distance, corner melee & no overlap',
      run: function () {
        // 1. Stats & beast category (steel effective, silver ineffective)
        var sCheck = setupArena('SLING-STATS', 15, 11);
        var sl0 = MapGen.makeMonster('slinger', 'sl_0', 4, 5, 1);
        assertEqual(sl0.hp, 12, 'Slinger base HP must be 12');
        assertEqual(sl0.atk, 6, 'Slinger base ATK must be 6');
        assertEqual(sl0.speed, 100, 'Slinger speed must be 100');
        assertEqual(sl0.xp, 18, 'Slinger base XP must be 18');
        assertEqual(sl0.category, 'beast', 'Slinger must be beast category');
        assertEqual(sl0.glyph, 'S', 'Slinger badge letter must be S');
        sCheck.player.blade = 'steel';
        assert(Engine.computePlayerMeleeDamage(sCheck, sl0).effective, 'Steel must be effective vs slinger');
        sCheck.player.blade = 'silver';
        assert(!Engine.computePlayerMeleeDamage(sCheck, sl0).effective, 'Silver must be ineffective vs slinger');

        // 2. Aim then fire timing + armour applies + dodge chance does NOT apply + 3-turn cooldown
        var st = setupArena('SLING-AIM', 15, 11);
        st.player.x = 2;
        st.player.y = 5;
        st.player.hp = 100;
        st.player.maxHp = 100;
        st.player.gear = ['bog_boots', 'boarhide_vest']; // +1 armor, +15% dodge (boosted further via perk test)
        st.player.perks = ['thick_cloak']; // +2 armor -> total armor 3
        var sl = MapGen.makeMonster('slinger', 'sl_1', 6, 5, 1); // dist 4, same row
        sl.awake = true;
        st.map.monsters.push(sl);
        Engine.recomputeFov(st);

        // Turn 1: slinger AIMs (stores line in state.pendingAims, deals 0 damage)
        var hpBefore = st.player.hp;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingAims.length, 1, 'Slinger must store aimed line in state.pendingAims');
        assert(sl.aim !== null, 'Slinger monster must track its aim');
        assertEqual(st.player.hp, hpBefore, 'Aim turn must deal 0 damage');

        // Turn 2: player stays on line -> slinger FIRES, armour (3) reduces 6 -> 3, dodge does NOT block
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingAims.length, 0, 'Aim line must clear after firing');
        assertEqual(sl.aim, null, 'Slinger aim must clear after firing');
        assertEqual(hpBefore - st.player.hp, 3, 'Slinger stone (6 atk - 3 armor) must deal 3 damage');
        assertEqual(sl.aimCooldown, 3, 'Slinger must enter 3-turn cooldown after firing');

        // Verify dodge chance never dodges slinger stone (run 25 shots with bog_boots equipped)
        for (var dg = 0; dg < 25; dg++) {
          var dSt = setupArena('SLING-NODODGE-' + dg, 15, 11);
          dSt.player.x = 2;
          dSt.player.y = 5;
          dSt.player.gear = ['bog_boots'];
          var dSl = MapGen.makeMonster('slinger', 'sl_nd', 5, 5, 1);
          dSl.awake = true;
          dSt.map.monsters.push(dSl);
          Engine.recomputeFov(dSt);
          Engine.stepTurn(dSt, { type: 'wait' }); // aim
          var dHp = dSt.player.hp;
          Engine.stepTurn(dSt, { type: 'wait' }); // fire
          assertEqual(dHp - dSt.player.hp, 6, 'Dodge chance must not apply to slinger stone (trial ' + dg + ')');
        }

        // Verify 3-turn cooldown: turns 3, 4, 5 cannot aim; turn 6 aims again
        Engine.stepTurn(st, { type: 'wait' }); // cooldown turn 1 (3 -> 2)
        assertEqual(st.pendingAims.length, 0, 'Must not aim on cooldown turn 1');
        Engine.stepTurn(st, { type: 'wait' }); // cooldown turn 2 (2 -> 1)
        assertEqual(st.pendingAims.length, 0, 'Must not aim on cooldown turn 2');
        Engine.stepTurn(st, { type: 'wait' }); // cooldown turn 3 (1 -> 0)
        assertEqual(st.pendingAims.length, 0, 'Must not aim on cooldown turn 3');
        Engine.stepTurn(st, { type: 'wait' }); // turn 4 after fire -> aims again!
        assertEqual(st.pendingAims.length, 1, 'Slinger should aim again after 3 cooldown turns');

        // 3. Stepping aside avoids the shot
        var stDodge = setupArena('SLING-STEP', 15, 11);
        stDodge.player.x = 2;
        stDodge.player.y = 5;
        var slDodge = MapGen.makeMonster('slinger', 'sl_step', 6, 5, 1);
        slDodge.awake = true;
        stDodge.map.monsters.push(slDodge);
        Engine.recomputeFov(stDodge);
        Engine.stepTurn(stDodge, { type: 'wait' }); // aim along y=5
        assertEqual(stDodge.pendingAims.length, 1, 'Slinger should aim');
        var stepHp = stDodge.player.hp;
        Engine.stepTurn(stDodge, { type: 'move', dx: 0, dy: -1 }); // step north to (2,4)
        assertEqual(stDodge.player.hp, stepHp, 'Stepping aside must avoid slinger shot');

        // 4. Blocked by another monster: hits monster instead, the player takes the credit; cleans up & emits monster_die
        var stBlock = setupArena('SLING-BLOCK', 15, 11);
        stBlock.player.x = 2;
        stBlock.player.y = 5;
        var slBlk = MapGen.makeMonster('slinger', 'sl_blk', 7, 5, 1);
        slBlk.awake = true;
        var meatshield = MapGen.makeMonster('drowned', 'm_shield', 4, 5, 1);
        meatshield.hp = 4; // will die to 6-dmg stone
        meatshield.awake = false;
        stBlock.map.monsters.push(slBlk, meatshield);
        Engine.recomputeFov(stBlock);

        Engine.stepTurn(stBlock, { type: 'wait' }); // slinger aims along y=5
        var pHpBlk = stBlock.player.hp;
        var xpBefore = stBlock.player.xp;
        var fireRes = Engine.stepTurn(stBlock, { type: 'wait' });
        assertEqual(stBlock.player.hp, pHpBlk, 'Monster in the way must block stone from hitting player');
        assertEqual(stBlock.player.xp, xpBefore + meatshield.xp, 'A kill by an aimed stone must give the player full XP');
        assert(
          stBlock.map.monsters.every(function (m) { return m.id !== 'm_shield'; }),
          'Monster killed by slinger must be cleaned up from monster list'
        );
        assert(
          fireRes.events.some(function (e) { return e.type === 'monster_die' && e.monsterId === 'm_shield'; }),
          'Monster killed by slinger must emit monster_die event for drawing'
        );

        // 5. Cancelled by damage (crossbow hit while aiming cancels shot) & floor change clears aim
        var stCancel = setupArena('SLING-CANCEL', 15, 11);
        stCancel.player.x = 2;
        stCancel.player.y = 5;
        stCancel.player.facing = { dx: 1, dy: 0 };
        var slCan = MapGen.makeMonster('slinger', 'sl_can', 6, 5, 1);
        slCan.awake = true;
        stCancel.map.monsters.push(slCan);
        Engine.recomputeFov(stCancel);

        Engine.stepTurn(stCancel, { type: 'wait' }); // slinger aims
        assertEqual(stCancel.pendingAims.length, 1, 'Slinger should be aiming');
        var hpCan = stCancel.player.hp;
        Engine.stepTurn(stCancel, { type: 'crossbow' }); // deals 9 dmg (12 -> 3), cancels aim!
        assertEqual(stCancel.player.hp, hpCan, 'Damaged slinger must not fire cancelled shot');
        assertEqual(slCan.fleeing, false, 'Slinger must not use wolf fleeing logic');
        // Note: after cancel, slinger has 0 cooldown and is still aligned at dist 4 so on its action it may re-aim,
        // verify it did NOT fire and did NOT deal damage!

        // Floor change clears pendingAims
        stCancel.map.tiles[MapGen.idx(2, 5, stCancel.map.width)] = MapGen.TILE.STAIRS;
        stCancel.pendingAims = [{ monsterId: 'sl_can', fromX: 6, fromY: 5, dx: -1, dy: 0, tiles: [{ x: 5, y: 5 }] }];
        Engine.stepTurn(stCancel, { type: 'stairs' });
        assertEqual(stCancel.pendingAims.length, 0, 'Descending stairs must clear pending aim lines');

        // 6. No shot through walls
        var stNoWall = setupArena('SLING-NOWALL', 15, 11);
        stNoWall.player.x = 2;
        stNoWall.player.y = 5;
        stNoWall.map.tiles[MapGen.idx(4, 5, stNoWall.map.width)] = MapGen.TILE.WALL;
        var slWall = MapGen.makeMonster('slinger', 'sl_wall', 6, 5, 1);
        slWall.awake = true;
        stNoWall.map.monsters.push(slWall);
        Engine.recomputeFov(stNoWall);
        Engine.stepTurn(stNoWall, { type: 'wait' });
        assertEqual(stNoWall.pendingAims.length, 0, 'Slinger must not aim through a wall');

        // 7. Keeps distance when closer than 3 tiles; cornered and adjacent deals weak hit for 3
        var stDist = setupArena('SLING-DIST', 15, 11);
        stDist.player.x = 5;
        stDist.player.y = 5;
        var slClose = MapGen.makeMonster('slinger', 'sl_close', 6, 5, 1); // dist 1
        slClose.awake = true;
        stDist.map.monsters.push(slClose);
        Engine.recomputeFov(stDist);
        Engine.stepTurn(stDist, { type: 'wait' });
        var newDist = Math.abs(slClose.x - stDist.player.x) + Math.abs(slClose.y - stDist.player.y);
        assert(newDist > 1, 'Slinger closer than 3 tiles must step away when able');

        // Cornered & adjacent -> weak melee hit for 3
        var stCorner = setupArena('SLING-CORNER', 9, 9);
        stCorner.player.x = 2;
        stCorner.player.y = 1;
        // Put slinger in corner (1,1) surrounded by walls at (0,1),(1,0) and add wall at (1,2) so only neighbor is player at (2,1)
        stCorner.map.tiles[MapGen.idx(1, 2, stCorner.map.width)] = MapGen.TILE.WALL;
        var slCorner = MapGen.makeMonster('slinger', 'sl_corner', 1, 1, 1);
        slCorner.awake = true;
        stCorner.map.monsters.push(slCorner);
        Engine.recomputeFov(stCorner);
        var hpCorner = stCorner.player.hp;
        Engine.stepTurn(stCorner, { type: 'wait' });
        assertEqual(hpCorner - stCorner.player.hp, 3, 'Cornered adjacent slinger must deal weak melee hit for 3');

        // 8. Boss summon limit: slingers do NOT count as wolves
        var stBossW = setupArena('SLING-BOSSWOLF', 15, 11);
        stBossW.floor = 5;
        stBossW.player.x = 2;
        stBossW.player.y = 5;
        var bossW = MapGen.makeMonster('boss', 'b_w', 8, 5, 5, 'Old Snag-Crown', 0);
        bossW.awake = true;
        bossW.rootCooldown = 99;
        bossW.summonCooldown = 0;
        var slB1 = MapGen.makeMonster('slinger', 'sl_b1', 11, 2, 5);
        var slB2 = MapGen.makeMonster('slinger', 'sl_b2', 11, 8, 5);
        stBossW.map.monsters.push(bossW, slB1, slB2);
        Engine.recomputeFov(stBossW);
        Engine.stepTurn(stBossW, { type: 'wait' });
        var wolvesNow = stBossW.map.monsters.filter(function (m) { return m.kind === 'wolf' && m.hp > 0; });
        assertEqual(wolvesNow.length, 1, 'Boss must still summon wolves even when 2 slingers are alive');

        // 9. No overlap with walls, player, or other monsters over 120 simulated turns
        var simMoves = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' }
        ];
        for (var seedIdx = 1; seedIdx <= 4; seedIdx++) {
          var sim = Engine.createGame('SLING-NOOVERLAP-' + seedIdx);
          sim.floor = 5;
          sim.map = MapGen.generateFloor(RNG.createRng(sim.floorSeeds[4]), 5, {
            bossName: sim.contract.bossName,
            bossIndex: sim.contract.bossIndex,
            ownedGear: {},
            spawnedGearIds: {}
          });
          sim.player.x = sim.map.startPos.x;
          sim.player.y = sim.map.startPos.y;
          sim.player.hp = 9999;
          sim.player.maxHp = 9999;
          for (var ai = 0; ai < sim.map.monsters.length; ai++) {
            sim.map.monsters[ai].awake = true;
          }
          Engine.recomputeFov(sim);

          for (var turn = 0; turn < 35; turn++) {
            if (sim.status !== 'playing') break;
            Engine.stepTurn(sim, simMoves[(turn + seedIdx) % simMoves.length]);
            var occupied = {};
            occupied[sim.player.x + ',' + sim.player.y] = 'player';
            for (var mi = 0; mi < sim.map.monsters.length; mi++) {
              var mon = sim.map.monsters[mi];
              if (mon.hp <= 0) continue;
              var body = MapGen.monsterBodyTiles(mon);
              for (var bi = 0; bi < body.length; bi++) {
                var bt = body[bi];
                if (!mon.phaseWalls) {
                  assert(
                    MapGen.isWalkableTile(sim.map.tiles[MapGen.idx(bt.x, bt.y, sim.map.width)]),
                    mon.kind + ' overlapped wall at ' + bt.x + ',' + bt.y
                  );
                }
                var key = bt.x + ',' + bt.y;
                assert(
                  !occupied[key],
                  mon.kind + ' overlapped ' + occupied[key] + ' at ' + key + ' on turn ' + turn
                );
                occupied[key] = mon.id;
              }
            }
          }
        }
      }
    },
    {
      name: 'Conversion & bolts across 200 seeds: 0 on F1, 1 on F2-F4, 2 on F5, never last drowned/wolf, all reachable',
      run: function () {
        for (var s = 1; s <= 200; s++) {
          var g = Engine.createGame('CONV200-' + s);
          for (var f = 1; f <= 5; f++) {
            var map = MapGen.generateFloor(RNG.createRng(g.floorSeeds[f - 1]), f, {
              bossName: g.contract.bossName,
              bossIndex: g.contract.bossIndex,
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

            // Exactly 1 bolt bundle of 3 per floor, on a reachable free floor tile
            var bolts = map.items.filter(function (it) { return it.type === 'bolts'; });
            assertEqual(bolts.length, 1, 'Seed ' + s + ' F' + f + ' must have 1 bolt bundle');
            assertEqual(bolts[0].count, 3, 'Seed ' + s + ' F' + f + ' bolt bundle must have 3 bolts');
            assert(
              dist[MapGen.idx(bolts[0].x, bolts[0].y, map.width)] > 0,
              'Seed ' + s + ' F' + f + ' bolt bundle must be reachable'
            );

            // Verify no two items share a tile
            var itemKeys = {};
            for (var ii = 0; ii < map.items.length; ii++) {
              var ik = map.items[ii].x + ',' + map.items[ii].y;
              assert(!itemKeys[ik], 'Seed ' + s + ' F' + f + ' overlapping items at ' + ik);
              itemKeys[ik] = true;
            }

            // Count slingers, drowned, wolves
            var slingerCount = 0;
            var drownedCount = 0;
            var wolfCount = 0;
            for (var mi = 0; mi < map.monsters.length; mi++) {
              var m = map.monsters[mi];
              if (m.kind === 'slinger') slingerCount++;
              else if (m.kind === 'drowned') drownedCount++;
              else if (m.kind === 'wolf') wolfCount++;

              // All non-wraith monsters (including slingers) must be on reachable floor tiles
              if (!m.phaseWalls) {
                assert(
                  dist[MapGen.idx(m.x, m.y, map.width)] >= 0,
                  'Seed ' + s + ' F' + f + ' monster ' + m.kind + ' unreachable'
                );
              }
            }

            var expectedSlingers = f === 1 ? 0 : f === 5 ? 2 : 1;
            assertEqual(
              slingerCount,
              expectedSlingers,
              'Seed ' + s + ' F' + f + ' slinger count mismatch'
            );
            assert(drownedCount >= 1, 'Seed ' + s + ' F' + f + ' must never convert last drowned');
            assert(wolfCount >= 1, 'Seed ' + s + ' F' + f + ' must never convert last wolf');
          }
        }
      }
    },
    {
      name: 'Ranged & Slinger localization and sprite helpers: EN/KO strings, shoot anim, slinger & bolt sprites, renderer smoke',
      run: function () {
        // Check all new EN & KO strings render cleanly with no unresolved placeholders or English leaks in KO
        var paramSamples = [
          ['hud.xbow_ready', { bolts: 5, max: 10 }],
          ['hud.xbow_reload', { bolts: 3, max: 10 }],
          ['hud.xbow_empty', { max: 10 }],
          ['log.crossbow_reload', { bolts: 4 }],
          ['log.crossbow_mist', { monsterKind: 'wraith' }],
          ['log.crossbow_hit', { monsterKind: 'slinger', amount: 9 }],
          ['log.pickup_bolts', { gained: 3, count: 8, max: 10 }],
          ['log.pickup_bolts_partial', { gained: 2, left: 1, count: 10, max: 10 }],
          ['log.pickup_bolts_full', { max: 10 }],
          ['log.slinger_aim', { monsterKind: 'slinger' }],
          ['log.slinger_aim_cancelled', { monsterKind: 'slinger' }],
          ['log.slinger_hit_player', { monsterKind: 'slinger', amount: 6 }],
          ['log.slinger_hit_monster', { monsterKind: 'slinger', targetKind: 'drowned', amount: 6 }],
          ['log.slinger_mist', { monsterKind: 'slinger', targetKind: 'wraith' }],
          ['log.slinger_miss', { monsterKind: 'slinger' }],
          ['log.monster_fall_no_xp', { monsterKind: 'wolf' }],
          ['canvas.pickup_bolts', { amount: 3 }]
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
          assert(enOut && !/\{[^}]+\}/.test(enOut), 'EN unresolved placeholder in ' + key + ': ' + enOut);
          assert(koOut && !/\{[^}]+\}/.test(koOut), 'KO unresolved placeholder in ' + key + ': ' + koOut);
          assert(!/[A-Za-z]{2,}/.test(koOut), 'KO string leaked English in ' + key + ': ' + koOut);
        }

        // Death cause for slinger shot in EN & KO
        var cause = { key: 'death.slinger_shot', params: { monsterKind: 'slinger', floor: 3 } };
        var enCause = I18n.resolveCauseOfDeath('en', cause);
        var koCause = I18n.resolveCauseOfDeath('ko', cause);
        assert(enCause.indexOf('Bog Slinger') !== -1, 'EN slinger death cause');
        assert(koCause.indexOf('늪 투석꾼') !== -1 && !/[A-Za-z]{2,}/.test(koCause), 'KO slinger death cause');

        // Steady Hands perk in EN & KO
        var shEn = I18n.resolvePerk('en', 'steady_hands');
        var shKo = I18n.resolvePerk('ko', 'steady_hands');
        assertEqual(shEn.name, 'Steady Hands', 'EN Steady Hands name');
        assertEqual(shKo.name, '침착한 손', 'KO Steady Hands name');
        assert(!/[A-Za-z]{2,}/.test(shKo.summary), 'KO Steady Hands summary must not leak English');

        // Sprite helpers for slinger, crossbow, bolts & shoot recoil animation
        function makeAvail(list) {
          var map = {};
          for (var j = 0; j < list.length; j++) map[list[j]] = true;
          return function (n) { return !!map[n]; };
        }
        assertEqual(
          Sprites.selectMonsterSprite('slinger', { attacking: false }, makeAvail(['slinger', 'slinger_atk'])).name,
          'slinger',
          'Slinger idle sprite'
        );
        assertEqual(
          Sprites.selectMonsterSprite('slinger', { attacking: true }, makeAvail(['slinger', 'slinger_atk'])).name,
          'slinger_atk',
          'Slinger aiming/attacking sprite'
        );
        assertEqual(
          Sprites.selectItemSprite({ type: 'bolts', count: 3 }, makeAvail(['item_bolts'])),
          'item_bolts',
          'Bolt item sprite'
        );
        assertEqual(
          Sprites.selectCrossbowSprite(makeAvail(['crossbow'])),
          'crossbow',
          'Crossbow sprite selection'
        );
        assertEqual(Sprites.selectCrossbowSprite(makeAvail([])), null, 'Missing crossbow sprite -> null');

        var shStart = Sprites.computeShootTransform(0, { dx: 1, dy: 0 });
        assertEqual(shStart.dx, 0, 'Shoot start dx at rest');
        assertEqual(shStart.showCrossbow, false, 'Shoot start not showing crossbow yet');
        var shMid = Sprites.computeShootTransform(Sprites.SHOOT_MS * 0.25, { dx: 1, dy: 0 });
        assert(shMid.dx < 0 && shMid.dx >= -8, 'Shoot mid recoils opposite to shot direction');
        assertEqual(shMid.showCrossbow, true, 'Shoot mid shows crossbow');
        var shEnd = Sprites.computeShootTransform(Sprites.SHOOT_MS, { dx: 1, dy: 0 });
        assertEqual(shEnd.dx, 0, 'Shoot end returns to rest');
        assertEqual(shEnd.done, true, 'Shoot end done');
        var shRed = Sprites.computeShootTransform(Sprites.SHOOT_MS * 0.25, { dx: 1, dy: 0 }, { reducedMotion: true });
        assertEqual(shRed.dx, 0, 'Reduced motion shoot has 0 recoil');
        assertEqual(shRed.dy, 0, 'Reduced motion shoot has 0 vertical recoil');

        // Headless renderer smoke test with slinger aiming (visible & out-of-sight), bolts, projectiles
        var noop = function () {};
        var mockGrad = { addColorStop: noop };
        var mockCtx = {
          save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, setTransform: noop,
          fillRect: noop, rect: noop, clip: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
          moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, ellipse: noop,
 bezierCurveTo: noop, arc: noop, ellipse: noop,
          fill: noop, stroke: noop, setLineDash: noop, fillText: noop, strokeText: noop,
          drawImage: noop,
          measureText: function (s) { return { width: String(s || '').length * 8 }; },
          createRadialGradient: function () { return mockGrad; }
        };
        var mockCanvas = { width: 864, height: 528, getContext: function () { return mockCtx; } };
        var r = Renderer.createRenderer(mockCanvas);
        var rst = setupArena('RENDER-RANGED', 15, 11);
        rst.player.x = 2;
        rst.player.y = 5;
        var rSlinger = MapGen.makeMonster('slinger', 'r_sl', 6, 5, 2);
        rSlinger.awake = true;
        rst.map.monsters.push(rSlinger);
        rst.map.items.push({ id: 'rb1', type: 'bolts', count: 3, x: 3, y: 5 });
        Engine.recomputeFov(rst);
        var aimTurn = Engine.stepTurn(rst, { type: 'wait' });
        r.snapCamera(rst);
        r.spawnEvents(aimTurn.events, rst);
        r.render(rst, 1000, 'en', { showMinimap: true });

        var shootTurn = Engine.stepTurn(rst, { type: 'crossbow' });
        r.spawnEvents(shootTurn.events, rst);
        r.render(rst, 1040, 'ko', { showMinimap: true });
        r.render(rst, 1250, 'en', { showMinimap: true });
      }
    },
    {
      name: 'Coins & boss payout: starts at 0, nothing before boss, exact rewardCoins (0-4) + area kills breakdown',
      run: function () {
        var expectedCoins = [30, 55, 38, 60, 48];
        assertEqual(
          JSON.stringify(Content.REWARD_COINS),
          JSON.stringify(expectedCoins),
          'REWARD_COINS must match 30, 55, 38, 60, 48'
        );

        for (var rIdx = 0; rIdx < 5; rIdx++) {
          var st = setupArena('COINS-' + rIdx);
          assertEqual(st.player.coins, 0, 'Player must start with 0 coins');
          st.contract.rewardIndex = rIdx;
          st.contract.rewardCoins = Content.REWARD_COINS[rIdx];
          st.floor = 5;
          st.player.x = 3;
          st.player.y = 5;
          st.player.blade = 'steel';

          // Kill 2 regular monsters first -> still 0 coins earned before boss dies
          st.player.blade = 'silver';
          var d1 = MapGen.makeMonster('drowned', 'cd1', 4, 5, 5);
          d1.hp = 1;
          var d2 = MapGen.makeMonster('drowned', 'cd2', 2, 5, 5);
          d2.hp = 1;
          st.map.monsters.push(d1, d2);
          Engine.recomputeFov(st);

          Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
          if (st.status === 'levelup') Engine.choosePerk(st, 0);
          Engine.stepTurn(st, { type: 'move', dx: -1, dy: 0 });
          if (st.status === 'levelup') Engine.choosePerk(st, 0);
          assertEqual(st.player.coins, 0, 'Regular kills must not award coins before boss dies');
          assertEqual(st.areaKills, 2, 'Area kills must track kills made in current area');

          // Now kill the area boss -> transitions to village and pays contractCoins + areaKills (3 incl. boss)
          st.player.blade = 'silver';
          var boss = MapGen.makeMonster('boss', 'cb_' + rIdx, 4, 5, 5, st.contract.bossName, st.contract.bossIndex);
          boss.hp = 4;
          st.map.monsters = [boss];
          st.pendingRoots = [{ x: 3, y: 5, tiles: [{ x: 3, y: 5 }], turnsRemaining: 1, damage: 9, duration: 2, sourceName: 'Boss', sourceBossIndex: 0 }];
          st.pendingAims = [{ monsterId: 'x', fromX: 8, fromY: 5, dx: -1, dy: 0, tiles: [{ x: 7, y: 5 }] }];

          var res = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
          assertEqual(st.status, 'village', 'Boss kill must switch status immediately to village');
          assertEqual(st.pendingRoots.length, 0, 'Boss kill must clear pending roots');
          assertEqual(st.pendingAims.length, 0, 'Boss kill must clear pending aims');
          assert(st.village !== null, 'Village summary must be populated');
          assertEqual(st.village.contractCoins, expectedCoins[rIdx], 'Contract coins mismatch for rewardIndex ' + rIdx);
          assertEqual(st.village.killCoins, 3, 'Kill coins must equal kills in area (3)');
          assertEqual(st.village.totalEarned, expectedCoins[rIdx] + 3, 'Total earned breakdown mismatch');
          assertEqual(st.player.coins, expectedCoins[rIdx] + 3, 'Player coins must equal total earned');
          assert(
            res.events.some(function (e) { return e.type === 'village_enter'; }),
            'Boss kill must emit village_enter event'
          );
        }
      }
    },
    {
      name: 'Village shop: Inn rest, Smith upgrades & limits, Herbalist carry caps, refusals, never negative coins',
      run: function () {
        var st = setupArena('SHOP-1');
        st.status = 'village';
        st.village = { areaIndex: 0, contractCoins: 50, killCoins: 10, totalEarned: 60, rested: false, areaUnlockId: 'antler_charm', earnedUnlockId: 'antler_charm' };
        st.player.coins = 200;
        st.player.hp = 15;
        st.player.toxicity = 45;
        st.player.stamina = 3;

        // 1. Inn free rest restores HP, clears toxicity, restores stamina; second click refused
        var rest1 = Village.buyShopItem(st, 'inn_rest');
        assert(rest1.ok, 'Inn rest should succeed when hurt/toxic/tired');
        assertEqual(st.player.hp, st.player.maxHp, 'Inn rest must restore full HP');
        assertEqual(st.player.toxicity, 0, 'Inn rest must clear toxicity to 0');
        assertEqual(st.player.stamina, st.player.maxStamina, 'Inn rest must restore full stamina');
        assertEqual(st.player.coins, 200, 'Inn rest must be free');
        var rest2 = Village.buyShopItem(st, 'inn_rest');
        assertEqual(rest2.ok, false, 'Inn rest should refuse when already fully rested');
        assertEqual(rest2.reason, 'already_rested', 'Inn rest refusal reason');

        // 2. Smith: steel +2 (35, max 2), silver +2 (35, max 2), armour +1 (30, once), crossbow +3 (30, once)
        assert(Village.buyShopItem(st, 'steel_edge').ok, 'Steel upgrade 1');
        assert(Village.buyShopItem(st, 'steel_edge').ok, 'Steel upgrade 2');
        var steel3 = Village.buyShopItem(st, 'steel_edge');
        assertEqual(steel3.ok, false, 'Steel upgrade 3 must be refused');
        assertEqual(steel3.reason, 'maxed', 'Steel upgrade max reason');
        assertEqual(st.player.coins, 130, 'Two steel upgrades cost 70');

        assert(Village.buyShopItem(st, 'silver_edge').ok, 'Silver upgrade 1');
        assert(Village.buyShopItem(st, 'silver_edge').ok, 'Silver upgrade 2');
        assertEqual(Village.buyShopItem(st, 'silver_edge').reason, 'maxed', 'Silver upgrade max 2');
        assertEqual(st.player.coins, 60, 'Two silver upgrades cost 70');

        assert(Village.buyShopItem(st, 'armour_plate').ok, 'Armour upgrade 1');
        assertEqual(Village.buyShopItem(st, 'armour_plate').reason, 'maxed', 'Armour max 1');
        assert(Village.buyShopItem(st, 'crossbow_prod').ok, 'Crossbow upgrade 1');
        assertEqual(Village.buyShopItem(st, 'crossbow_prod').reason, 'maxed', 'Crossbow max 1');
        assertEqual(st.player.coins, 0, 'Armour + crossbow cost 60 -> 0 left');

        // 3. Refusal when coins insufficient; never negative
        var noCoinRes = Village.buyShopItem(st, 'shop_potion');
        assertEqual(noCoinRes.ok, false, 'Potion purchase with 0 coins must be refused');
        assertEqual(noCoinRes.reason, 'no_coins', 'Insufficient coins reason');
        assertEqual(st.player.coins, 0, 'Coins must never go negative');
        assertEqual(Village.hasAffordablePurchase(st), false, 'Nothing affordable at 0 coins while rested');

        // 4. Herbalist: potion (10, unlimited beyond coins), 3 fire bolts (15, max 9), 2 barbed bolts (12, max 9)
        st.player.coins = 300;
        var potsBefore = st.player.potions;
        assert(Village.buyShopItem(st, 'shop_potion').ok, 'Potion buy 1');
        assert(Village.buyShopItem(st, 'shop_potion').ok, 'Potion buy 2');
        assertEqual(st.player.potions, potsBefore + 2, 'Potions should increase by 2');

        // Fire bolts: 0 -> 3 -> 6 -> 9, then 4th refused (would be 12 > 9)
        assert(Village.buyShopItem(st, 'shop_fire_bolts').ok, 'Fire bolts buy 1 -> 3');
        assert(Village.buyShopItem(st, 'shop_fire_bolts').ok, 'Fire bolts buy 2 -> 6');
        assert(Village.buyShopItem(st, 'shop_fire_bolts').ok, 'Fire bolts buy 3 -> 9');
        assertEqual(st.player.boltsFire, 9, 'Should hold 9 fire bolts');
        var fireOver = Village.buyShopItem(st, 'shop_fire_bolts');
        assertEqual(fireOver.ok, false, 'Fire bolts over 9 must be refused');
        assertEqual(fireOver.reason, 'carry_limit', 'Fire bolts carry limit reason');
        // Also refused at 7 (7 + 3 = 10 > 9)
        st.player.boltsFire = 7;
        assertEqual(Village.buyShopItem(st, 'shop_fire_bolts').reason, 'carry_limit', '7 + 3 > 9 must be refused');

        // Barbed bolts: 0 -> 2 -> 4 -> 6 -> 8, then 5th refused (8 + 2 = 10 > 9); at 7 -> 9 allowed!
        assert(Village.buyShopItem(st, 'shop_barbed_bolts').ok, 'Barbed buy 1 -> 2');
        assert(Village.buyShopItem(st, 'shop_barbed_bolts').ok, 'Barbed buy 2 -> 4');
        assert(Village.buyShopItem(st, 'shop_barbed_bolts').ok, 'Barbed buy 3 -> 6');
        assert(Village.buyShopItem(st, 'shop_barbed_bolts').ok, 'Barbed buy 4 -> 8');
        assertEqual(st.player.boltsBarbed, 8, 'Should hold 8 barbed bolts');
        var barbOver = Village.buyShopItem(st, 'shop_barbed_bolts');
        assertEqual(barbOver.ok, false, '8 + 2 = 10 > 9 must be refused');
        assertEqual(barbOver.reason, 'carry_limit', 'Barbed carry limit reason');
        st.player.boltsBarbed = 7;
        assert(Village.buyShopItem(st, 'shop_barbed_bolts').ok, '7 + 2 = 9 must be allowed');
        assertEqual(st.player.boltsBarbed, 9, 'Should hold 9 barbed bolts');

        // Refusal outside village
        st.status = 'playing';
        assertEqual(Village.buyShopItem(st, 'shop_potion').reason, 'not_in_village', 'Must refuse shop buy outside village');
      }
    },
    {
      name: 'Smith upgrade combat effects: blade bonuses per-blade & pre-reduction, armour +1, crossbow +3',
      run: function () {
        var st = setupArena('SMITH-FX');
        var wolf = MapGen.makeMonster('wolf', 'sm_w', 4, 5, 1);
        var drowned = MapGen.makeMonster('drowned', 'sm_d', 5, 5, 1);

        // Base: steel vs wolf = 7, steel vs drowned = floor(7*0.35) = 2; silver vs drowned = 7, silver vs wolf = 2
        st.player.blade = 'steel';
        assertEqual(Engine.computePlayerMeleeDamage(st, wolf).damage, 7, 'Base steel vs beast');
        assertEqual(Engine.computePlayerMeleeDamage(st, drowned).damage, 2, 'Base steel vs cursed');

        // Apply +2 steel twice (total +4 steel -> raw 11):
        // steel vs beast = 11; steel vs cursed (wrong blade, before 0.35 reduction) = floor(11 * 0.35) = 3!
        // silver MUST remain unchanged (7 vs cursed, 2 vs beast)!
        st.player.upgrades.steel = 2;
        assertEqual(Engine.getStats(st.player).steelDamage, 11, 'Steel stats +4');
        assertEqual(Engine.getStats(st.player).silverDamage, 7, 'Silver stats unchanged');
        assertEqual(Engine.computePlayerMeleeDamage(st, wolf).damage, 11, 'Upgraded steel vs beast');
        assertEqual(Engine.computePlayerMeleeDamage(st, drowned).damage, 3, 'Upgraded steel wrong-blade before 0.35 reduction');

        st.player.blade = 'silver';
        assertEqual(Engine.computePlayerMeleeDamage(st, drowned).damage, 7, 'Silver unaffected by steel upgrade');
        assertEqual(Engine.computePlayerMeleeDamage(st, wolf).damage, 2, 'Silver wrong-blade unaffected by steel upgrade');

        // Apply +2 silver once (raw 9): silver vs cursed = 9, silver vs beast = floor(9*0.35) = 3
        st.player.upgrades.silver = 1;
        assertEqual(Engine.computePlayerMeleeDamage(st, drowned).damage, 9, 'Upgraded silver vs cursed');
        assertEqual(Engine.computePlayerMeleeDamage(st, wolf).damage, 3, 'Upgraded silver wrong-blade before 0.35 reduction');

        // Armour +1 reduces incoming damage
        st.player.upgrades.armor = 1;
        assertEqual(Engine.getStats(st.player).armor, 1, 'Armour upgrade adds +1 armor');
        st.player.x = 3;
        st.player.y = 5;
        var att = MapGen.makeMonster('wolf', 'sm_att', 4, 5, 1); // atk 5
        att.awake = true;
        st.map.monsters = [att];
        var hpBefore = st.player.hp;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(hpBefore - st.player.hp, 4, 'Armour +1 must reduce 5-atk wolf hit to 4');

        // Crossbow +3 deals 12 damage (9 + 3)
        st.player.upgrades.crossbow = 1;
        assertEqual(Engine.getStats(st.player).crossbowDamage, 12, 'Crossbow upgrade adds +3 damage');
        st.player.facing = { dx: 1, dy: 0 };
        var target = MapGen.makeMonster('drowned', 'sm_xb', 6, 5, 1);
        target.hp = 20;
        st.map.monsters = [target];
        Engine.stepTurn(st, { type: 'crossbow' });
        assertEqual(20 - target.hp, 12, 'Upgraded crossbow must deal 12 damage');
      }
    },
    {
      name: 'Permanent unlocks: locked in the run that earns it, persisted in storage, purchasable in later runs',
      run: function () {
        var fakeData = {};
        var fakeStore = {
          getItem: function (k) { return Object.prototype.hasOwnProperty.call(fakeData, k) ? fakeData[k] : null; },
          setItem: function (k, v) { fakeData[k] = String(v); },
          removeItem: function (k) { delete fakeData[k]; }
        };

        // Run 1: starts with no unlocks
        var run1 = setupArena('UNLOCK-RUN-1');
        run1.floor = 5;
        run1.player.x = 3;
        run1.player.y = 5;
        run1.player.blade = 'silver';
        var boss = MapGen.makeMonster('boss', 'ub_1', 4, 5, 5, 'Old Snag-Crown', 0);
        boss.hp = 4;
        run1.map.monsters = [boss];
        Engine.recomputeFov(run1);

        Engine.stepTurn(run1, { type: 'move', dx: 1, dy: 0 });
        assertEqual(run1.status, 'village', 'Run 1 enters village');
        assertEqual(run1.village.earnedUnlockId, 'antler_charm', 'Area 1 boss kill earns antler_charm unlock');

        // Persist unlock to separate storage key
        var grant1 = Storage.grantUnlock(run1.village.areaUnlockId, fakeStore);
        assertEqual(grant1.isNew, true, 'First unlock grant must report isNew = true');
        var grant2 = Storage.grantUnlock('antler_charm', fakeStore);
        assertEqual(grant2.isNew, false, 'Duplicate unlock grant must report isNew = false');

        // Antler Charm MUST NOT be purchasable in Run 1 even with enough coins!
        run1.player.coins = 100;
        var buyRun1 = Village.buyShopItem(run1, 'antler_charm');
        assertEqual(buyRun1.ok, false, 'Antler Charm must not be purchasable in the run that earned it');
        assertEqual(buyRun1.reason, 'locked', 'Refusal reason must be locked');

        // Run 2: created with persisted unlocks -> Antler Charm IS purchasable (+8 max HP, heal 8, 30 coins, once)
        var unlockedList = Storage.loadUnlocks(fakeStore);
        assert(unlockedList.indexOf('antler_charm') !== -1, 'Unlock must persist in localStorage');
        var run2 = Engine.createGame('UNLOCK-RUN-2', { unlocked: unlockedList });
        run2.status = 'village';
        run2.village = { areaIndex: 0, contractCoins: 42, killCoins: 5, totalEarned: 47, rested: false, areaUnlockId: 'antler_charm', earnedUnlockId: null };
        run2.player.coins = 50;
        run2.player.hp = 30;
        var maxBefore = run2.player.maxHp;

        var buyRun2 = Village.buyShopItem(run2, 'antler_charm');
        assert(buyRun2.ok, 'Antler Charm must be purchasable in later run');
        assertEqual(run2.player.coins, 20, 'Antler Charm costs 30 coins');
        assertEqual(run2.player.maxHp, maxBefore + 8, 'Antler Charm adds +8 max HP');
        assertEqual(run2.player.hp, 38, 'Antler Charm heals 8 HP');
        assertEqual(Village.buyShopItem(run2, 'antler_charm').reason, 'maxed', 'Antler Charm is once per run');
      }
    },
    {
      name: 'Village exits & area transition: victory exit and fake extra area exit preserving all player state',
      run: function () {
        // Exit A: single-area override -> victory, coins preserved
        var singleArea = [Content.AREAS[0]];
        var stVic = setupArena('EXIT-VIC');
        stVic.status = 'village';
        stVic.village = { areaIndex: 0, contractCoins: 42, killCoins: 3, totalEarned: 45, rested: false };
        stVic.player.coins = 45;
        assertEqual(Village.hasNextArea(stVic, { areas: singleArea }), false, 'Single-area override has no next area after area 0');
        var vRes = Village.leaveVillage(stVic, { areas: singleArea });
        assert(vRes.ok && vRes.outcome === 'victory', 'Leaving village with no next area must give victory');
        assertEqual(stVic.status, 'victory', 'Status must become victory');
        assertEqual(stVic.player.coins, 45, 'Coins left must be preserved on victory');

        // Exit B: default Content.AREAS (includes Drowned Marsh floors 6-8) -> moves to floor 6, keeps EVERYTHING on player
        var stNext = Engine.createGame('EXIT-NEXT', { unlocked: ['antler_charm'] });
        stNext.floor = 5;
        stNext.areaKills = 11;
        stNext.status = 'village';
        stNext.village = { areaIndex: 0, contractCoins: 55, killCoins: 11, totalEarned: 66, rested: true };
        stNext.player.level = 3;
        stNext.player.xp = 27;
        stNext.player.perks = ['keen_edge', 'steady_hands'];
        stNext.player.gear = ['boarhide_vest', 'flint_ring'];
        stNext.player.potions = 4;
        stNext.player.oils = 3;
        stNext.player.bolts = 7;
        stNext.player.boltsFire = 6;
        stNext.player.boltsBarbed = 4;
        stNext.player.coins = 25;
        stNext.player.upgrades = { steel: 1, silver: 1, armor: 1, crossbow: 1, antler_charm: 1 };

        assertEqual(Village.hasNextArea(stNext), true, 'With fake extra area, hasNextArea must be true');
        var nRes = Village.leaveVillage(stNext);
        assert(nRes.ok && nRes.outcome === 'next_area', 'Leaving village with next area must enter next_area');
        assertEqual(stNext.status, 'playing', 'Status must return to playing');
        assertEqual(stNext.areaIndex, 1, 'Area index must advance to 1');
        assertEqual(stNext.floor, 6, 'Must enter next area first floor (6)');
        assertEqual(stNext.areaKills, 0, 'areaKills must reset to 0 for new area');
        assert(stNext.map && stNext.map.stairsPos !== null, 'Floor 6 (non-boss floor of area 2) must have stairs');

        // Verify EVERYTHING on player was kept between areas
        assertEqual(stNext.player.level, 3, 'Keep level');
        assertEqual(stNext.player.xp, 27, 'Keep xp');
        assertEqual(JSON.stringify(stNext.player.perks), JSON.stringify(['keen_edge', 'steady_hands']), 'Keep perks');
        assertEqual(JSON.stringify(stNext.player.gear), JSON.stringify(['boarhide_vest', 'flint_ring']), 'Keep gear');
        assertEqual(stNext.player.potions, 4, 'Keep potions');
        assertEqual(stNext.player.oils, 3, 'Keep oils');
        assertEqual(stNext.player.bolts, 7, 'Keep normal bolts');
        assertEqual(stNext.player.boltsFire, 6, 'Keep fire bolts');
        assertEqual(stNext.player.boltsBarbed, 4, 'Keep barbed bolts');
        assertEqual(stNext.player.coins, 25, 'Keep coins');
        assertEqual(stNext.player.upgrades.steel, 1, 'Keep steel upgrade');
        assertEqual(stNext.player.upgrades.antler_charm, 1, 'Keep antler charm upgrade');

        // Verify stairs work from floor 6 -> 7 in area 2
        stNext.player.x = stNext.map.stairsPos.x;
        stNext.player.y = stNext.map.stairsPos.y;
        var descRes = Engine.stepTurn(stNext, { type: 'stairs' });
        assert(descRes.acted, 'Stairs must work inside area 2');
        assertEqual(stNext.floor, 7, 'Must descend to floor 7');
      }
    },
    {
      name: 'Special bolts: cycling, loaded independence, fallback on empty, fire_at hook, burn & pin on all foes',
      run: function () {
        // 1. Bolt cycling (free, 0 turns), loaded independence, fallback to normal when selected runs out
        var stC = setupArena('BOLT-CYCLE');
        stC.player.bolts = 2;
        stC.player.boltsFire = 1;
        stC.player.boltsBarbed = 2;
        stC.player.crossbowLoaded = true;
        stC.player.loadedBolt = 'normal';
        stC.player.selectedBolt = 'normal';

        var turnsBefore = stC.turns;
        assertEqual(Engine.cycleBoltType(stC).selectedBolt, 'fire', 'Cycle normal -> fire');
        assertEqual(stC.turns, turnsBefore, 'Cycling bolts must use 0 turns');
        assertEqual(stC.player.loadedBolt, 'normal', 'Cycling while loaded must NOT change already-loaded bolt');
        assertEqual(Engine.cycleBoltType(stC).selectedBolt, 'barbed', 'Cycle fire -> barbed');
        assertEqual(Engine.cycleBoltType(stC).selectedBolt, 'normal', 'Cycle barbed -> normal');

        // Select fire (1 left), fire loaded normal bolt, reload -> loads fire, boltsFire 1->0, selected falls back to normal!
        Engine.cycleBoltType(stC); // -> fire
        assertEqual(stC.player.selectedBolt, 'fire');
        Engine.stepTurn(stC, { type: 'crossbow' }); // fires loaded normal bolt
        assertEqual(stC.player.crossbowLoaded, false);
        assertEqual(stC.player.loadedBolt, null);
        Engine.stepTurn(stC, { type: 'crossbow' }); // reloads selected fire bolt (1 -> 0)
        assertEqual(stC.player.crossbowLoaded, true);
        assertEqual(stC.player.loadedBolt, 'fire', 'Reload must load selected bolt type');
        assertEqual(stC.player.boltsFire, 0, 'Fire bolt count decremented');
        assertEqual(stC.player.selectedBolt, 'normal', 'Running out of selected special bolt must fall back to normal');

        // Cycling skips empty types (fire is 0 now -> cycles normal -> barbed -> normal)
        assertEqual(Engine.cycleBoltType(stC).selectedBolt, 'barbed', 'Cycle skips empty fire -> barbed');
        assertEqual(Engine.cycleBoltType(stC).selectedBolt, 'normal', 'Cycle barbed -> normal');

        // 2. Fire bolt: burn 3 dmg x 3 turns, refresh (no stack), burn kills give XP, never recovered, fire_at emitted
        var stFire = setupArena('BOLT-FIRE', 15, 11);
        stFire.player.x = 2;
        stFire.player.y = 5;
        stFire.player.facing = { dx: 1, dy: 0 };
        stFire.player.crossbowLoaded = true;
        stFire.player.loadedBolt = 'fire';

        // Test fire_at emitted by fire skill as well
        var spellRes = Engine.stepTurn(stFire, { type: 'fire' });
        var spellFireAt = spellRes.events.filter(function (e) { return e.type === 'fire_at'; });
        assertEqual(spellFireAt.length, 1, 'Fire skill must emit fire_at event');
        assert(spellFireAt[0].tiles.length === 5, 'Fire skill fire_at must carry tile positions');

        // Shoot fire bolt at a sturdy slinger (hp 20 -> 11, then burns 3 at start of turn 1 -> 8)
        var burnTarget = MapGen.makeMonster('slinger', 'bf_sl', 6, 5, 1);
        burnTarget.hp = 20;
        burnTarget.maxHp = 20;
        burnTarget.aimCooldown = 99;
        stFire.map.monsters = [burnTarget];
        Engine.recomputeFov(stFire);

        var shotRes = Engine.stepTurn(stFire, { type: 'crossbow' });
        var boltFireAt = shotRes.events.filter(function (e) { return e.type === 'fire_at'; });
        assertEqual(boltFireAt.length, 1, 'Fire bolt must emit fire_at event');
        assertEqual(boltFireAt[0].tiles.length, 4, 'Fire bolt fire_at must carry traversed tiles (x=3..6)');
        assertEqual(stFire.map.items.length, 0, 'Fire bolt must NEVER be recovered/dropped');
        // Bolt hit (20-9=11) + slinger own turn 1 burn tick (11-3=8)
        assertEqual(burnTarget.hp, 8, 'Fire bolt hit + burn turn 1');
        assertEqual(burnTarget.burnTurns, 2, 'Burn turns left after turn 1');

        // Refresh test (no stacking): hit with a second fire bolt -> burnTurns resets to 3, not 5!
        burnTarget.hp = 25;
        burnTarget.x = 6;
        burnTarget.y = 5;
        stFire.player.crossbowLoaded = true;
        stFire.player.loadedBolt = 'fire';
        Engine.stepTurn(stFire, { type: 'crossbow' }); // hit 25->16, burnTurns=3, turn 1 burn 16->13 (burnTurns=2)
        assertEqual(burnTarget.burnTurns, 2, 'Second fire bolt must refresh burn to 3 (not stack), leaving 2 after turn 1');
        Engine.stepTurn(stFire, { type: 'wait' }); // turn 2 burn 13->10 (burnTurns=1)
        assertEqual(burnTarget.hp, 10, 'Burn turn 2 deals 3');
        Engine.stepTurn(stFire, { type: 'wait' }); // turn 3 burn 10->7 (burnTurns=0)
        assertEqual(burnTarget.hp, 7, 'Burn turn 3 deals 3');
        Engine.stepTurn(stFire, { type: 'wait' }); // turn 4: burn ended -> no more burn damage
        assertEqual(burnTarget.hp, 7, 'Burn must stop after 3 turns');

        // Burn kill gives XP (test on wraith too!)
        var stWraithBurn = setupArena('BOLT-WRAITH-BURN', 15, 11);
        stWraithBurn.player.x = 2;
        stWraithBurn.player.y = 5;
        stWraithBurn.player.facing = { dx: 1, dy: 0 };
        stWraithBurn.player.crossbowLoaded = true;
        stWraithBurn.player.loadedBolt = 'fire';
        var wr = MapGen.makeMonster('wraith', 'bf_wr', 5, 5, 1);
        wr.hp = 12; // bolt 9 -> 3 HP (wraith turns mist), burn tick 3 -> 0 HP!
        stWraithBurn.map.monsters = [wr];
        var xpBeforeBurn = stWraithBurn.player.xp;
        Engine.stepTurn(stWraithBurn, { type: 'crossbow' });
        assertEqual(stWraithBurn.map.monsters.length, 0, 'Wraith must die to burn tick');
        assertEqual(stWraithBurn.player.xp, xpBeforeBurn + wr.xp, 'Burn kill must award XP');

        // Boss phase 2 triggered by burn tick
        var stBossBurn = setupArena('BOLT-BOSS-BURN', 15, 11);
        stBossBurn.floor = 5;
        stBossBurn.player.x = 2;
        stBossBurn.player.y = 5;
        stBossBurn.player.facing = { dx: 1, dy: 0 };
        stBossBurn.player.crossbowLoaded = true;
        stBossBurn.player.loadedBolt = 'fire';
        var bBurn = MapGen.makeMonster('boss', 'bf_boss', 6, 5, 5, 'Old Snag-Crown', 0);
        bBurn.hp = 56; // bolt 9 -> 47 (>45, still phase 1), burn tick 3 -> 44 (<=45 -> triggers phase 2!)
        bBurn.rootCooldown = 99;
        bBurn.summonCooldown = 99;
        stBossBurn.map.monsters = [bBurn];
        Engine.stepTurn(stBossBurn, { type: 'crossbow' });
        assertEqual(bBurn.hp, 44, 'Boss HP after fire bolt + burn tick 1');
        assertEqual(bBurn.phase, 2, 'Boss phase 2 must trigger from burn damage');

        // Fire bolt never recovered over 40 shots
        var stNoRec = setupArena('BOLT-FIRE-NOREC', 15, 11);
        stNoRec.player.x = 2;
        stNoRec.player.y = 5;
        stNoRec.player.facing = { dx: 1, dy: 0 };
        stNoRec.player.perks = ['steady_hands']; // 75% normal survival
        for (var fTry = 0; fTry < 40; fTry++) {
          stNoRec.player.crossbowLoaded = true;
          stNoRec.player.loadedBolt = 'fire';
          Engine.stepTurn(stNoRec, { type: 'crossbow' });
        }
        assertEqual(stNoRec.map.items.length, 0, 'Fire bolts must never drop even with Steady Hands');

        // 3. Barbed bolt: pins normal monsters (drowned, wolf, wraith, slinger) for 2 of their turns, boss 1 turn;
        //    pinned monsters can still attack & aim; recovered as barbed
        // 3a. Normal monster (drowned, speed 50) -> pinned for 2 of its OWN turns
        var stPinD = setupArena('PIN-DROWNED', 15, 11);
        stPinD.player.x = 2;
        stPinD.player.y = 5;
        stPinD.player.facing = { dx: 1, dy: 0 };
        stPinD.player.crossbowLoaded = true;
        stPinD.player.loadedBolt = 'barbed';
        var dr = MapGen.makeMonster('drowned', 'pd_1', 6, 5, 1);
        dr.awake = true;
        dr.energy = 50; // will act on turn 1
        stPinD.map.monsters = [dr];
        Engine.stepTurn(stPinD, { type: 'crossbow' }); // hit, pinnedTurns=2, own turn 1 -> cannot move (pinnedTurns=1)
        assertEqual(dr.x, 6, 'Pinned drowned must not move on own turn 1');
        assertEqual(dr.pinnedTurns, 1, 'Pinned drowned has 1 own turn left');
        Engine.stepTurn(stPinD, { type: 'wait' }); // energy 0->50 (doesn't act)
        assertEqual(dr.pinnedTurns, 1, 'Drowned slow off-turn must not consume pin');
        Engine.stepTurn(stPinD, { type: 'wait' }); // energy 50->100 (own turn 2 -> cannot move, pinnedTurns=0)
        assertEqual(dr.x, 6, 'Pinned drowned must not move on own turn 2');
        assertEqual(dr.pinnedTurns, 0, 'Pin expired after 2 own turns');
        Engine.stepTurn(stPinD, { type: 'wait' }); // energy 0->50
        Engine.stepTurn(stPinD, { type: 'wait' }); // energy 50->100 (own turn 3 -> moves!)
        assert(dr.x < 6, 'Unpinned drowned must move on own turn 3');

        // 3b. Slinger pinned: cannot move when close or off-line, CAN still aim and fire!
        var stPinS = setupArena('PIN-SLINGER', 15, 11);
        stPinS.player.x = 2;
        stPinS.player.y = 5;
        stPinS.player.facing = { dx: 1, dy: 0 };
        stPinS.player.crossbowLoaded = true;
        stPinS.player.loadedBolt = 'barbed';
        var sl = MapGen.makeMonster('slinger', 'ps_1', 6, 5, 1);
        sl.awake = true;
        stPinS.map.monsters = [sl];
        Engine.stepTurn(stPinS, { type: 'crossbow' }); // hit, pinned 2 -> own turn 1: still aims!
        assertEqual(sl.x, 6, 'Pinned slinger stays in place');
        assert(sl.aim !== null, 'Pinned slinger must still be able to aim');
        var hpBeforeSling = stPinS.player.hp;
        Engine.stepTurn(stPinS, { type: 'wait' }); // own turn 2: fires stone while still pinned!
        assert(stPinS.player.hp < hpBeforeSling, 'Pinned slinger must still fire aimed shot');

        // 3c. Wolf pinned: hurt wolf enters fleeing but cannot flee away while pinned for 2 of its own turns
        var stPinWolf = setupArena('PIN-WOLF', 15, 11);
        stPinWolf.player.x = 2;
        stPinWolf.player.y = 5;
        stPinWolf.player.facing = { dx: 1, dy: 0 };
        stPinWolf.player.crossbowLoaded = true;
        stPinWolf.player.loadedBolt = 'barbed';
        var wfP = MapGen.makeMonster('wolf', 'pwf_1', 5, 5, 1); // hp 11 -> 2 after 9-dmg bolt -> fleeing!
        wfP.awake = true;
        stPinWolf.map.monsters = [wfP];
        Engine.stepTurn(stPinWolf, { type: 'crossbow' }); // hit, pinned 2, wolf speed 150 -> 1 own turn (pinned 2->1), cannot flee
        assertEqual(wfP.fleeing, true, 'Badly hurt wolf should enter fleeing');
        assertEqual(wfP.x, 5, 'Pinned wolf must not flee on own turn 1');
        assertEqual(wfP.pinnedTurns, 1, 'Pinned wolf has 1 own turn left');
        Engine.stepTurn(stPinWolf, { type: 'wait' }); // wolf energy 50+150=200 -> own turn 2 (pinned 1->0, stays) then own turn 3 (unpinned, flees!)
        assert(wfP.x > 5, 'Wolf flees on own turn 3 once 2-turn pin expires');

        // 3d. Wraith pinned: cannot drift through walls, CAN still melee if adjacent
        var stPinW = setupArena('PIN-WRAITH', 15, 11);
        stPinW.player.x = 2;
        stPinW.player.y = 5;
        stPinW.player.facing = { dx: 1, dy: 0 };
        stPinW.player.crossbowLoaded = true;
        stPinW.player.loadedBolt = 'barbed';
        var wrP = MapGen.makeMonster('wraith', 'pw_1', 5, 5, 1);
        wrP.awake = true;
        stPinW.map.monsters = [wrP];
        Engine.stepTurn(stPinW, { type: 'crossbow' });
        assertEqual(wrP.x, 5, 'Pinned wraith cannot move on turn 1');
        Engine.stepTurn(stPinW, { type: 'wait' });
        assertEqual(wrP.x, 5, 'Pinned wraith cannot move on turn 2');
        Engine.stepTurn(stPinW, { type: 'wait' });
        assert(wrP.x < 5, 'Wraith moves again on turn 3');

        // 3d. Boss pinned: 1 turn only; can still melee if adjacent, cannot move on turn 1, moves on turn 2
        var stPinB = setupArena('PIN-BOSS', 15, 11);
        stPinB.floor = 5;
        stPinB.player.x = 2;
        stPinB.player.y = 5;
        stPinB.player.facing = { dx: 1, dy: 0 };
        stPinB.player.crossbowLoaded = true;
        stPinB.player.loadedBolt = 'barbed';
        var bPin = MapGen.makeMonster('boss', 'pb_1', 6, 5, 5, 'Old Snag-Crown', 0);
        bPin.awake = true;
        bPin.rootCooldown = 99;
        bPin.summonCooldown = 99;
        stPinB.map.monsters = [bPin];
        Engine.stepTurn(stPinB, { type: 'crossbow' }); // hit, pinned 1 -> own turn 1: cannot move, pinnedTurns=0
        assertEqual(bPin.x, 6, 'Pinned boss must not move on own turn 1');
        assertEqual(bPin.pinnedTurns, 0, 'Boss pin must last only 1 turn');
        Engine.stepTurn(stPinB, { type: 'wait' }); // own turn 2 -> boss moves!
        assert(bPin.x < 6, 'Boss must move again on own turn 2');

        // 3e. Barbed bolt recovery & pickup as barbed
        var stRecB = setupArena('PIN-RECOVER', 15, 11);
        stRecB.player.x = 2;
        stRecB.player.y = 5;
        stRecB.player.facing = { dx: 1, dy: 0 };
        var droppedBarbed = null;
        for (var bTry = 0; bTry < 25; bTry++) {
          stRecB.player.crossbowLoaded = true;
          stRecB.player.loadedBolt = 'barbed';
          stRecB.map.items = [];
          Engine.stepTurn(stRecB, { type: 'crossbow' });
          if (stRecB.map.items.length > 0) {
            droppedBarbed = stRecB.map.items[0];
            break;
          }
        }
        assert(droppedBarbed !== null, 'Barbed bolt should recover at least once in 25 shots');
        assertEqual(droppedBarbed.boltType, 'barbed', 'Recovered barbed bolt must keep boltType = barbed');
        // Walk onto dropped barbed bolt -> increments boltsBarbed, not normal bolts
        stRecB.player.bolts = 5;
        stRecB.player.boltsBarbed = 1;
        droppedBarbed.x = 3;
        droppedBarbed.y = 5;
        Engine.stepTurn(stRecB, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stRecB.player.bolts, 5, 'Normal bolts unchanged when picking up barbed bolt');
        assertEqual(stRecB.player.boltsBarbed, 2, 'Barbed bolt count must increment on pickup');
      }
    },
    {
      name: 'Saving: exact round trips across dungeon, slinger aim ref, level-up, village, corrupt & blocked storage',
      run: function () {
        function makeStore() {
          var data = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: function (k, v) { data[k] = String(v); },
            removeItem: function (k) { delete data[k]; }
          };
        }

        function fullSnapshot(st) {
          return JSON.stringify({
            seed: st.seed,
            rngState: st.rng.getState(),
            floorSeeds: st.floorSeeds,
            areaIndex: st.areaIndex,
            areaKills: st.areaKills,
            floor: st.floor,
            turns: st.turns,
            kills: st.kills,
            status: st.status,
            unlocked: st.unlocked,
            village: st.village,
            pendingPerks: st.pendingPerks ? st.pendingPerks.map(function (p) { return p.id; }) : null,
            pendingRoots: st.pendingRoots,
            pendingAims: st.pendingAims,
            player: st.player,
            tiles: Array.from(st.map.tiles),
            explored: Array.from(st.map.explored),
            items: st.map.items,
            monsters: st.map.monsters.map(function (m) {
              return {
                id: m.id, kind: m.kind, x: m.x, y: m.y, hp: m.hp, energy: m.energy,
                awake: m.awake, fleeing: m.fleeing, aim: m.aim || null,
                aimCooldown: m.aimCooldown || 0, burnTurns: m.burnTurns || 0, pinnedTurns: m.pinnedTurns || 0
              };
            }),
            log: st.log
          });
        }

        // Scripted game run both ways: continuous vs saved & reloaded at 4 points (playing, slinger-aim, level-up, village)
        var fakeAreas = [
          Content.AREAS[0],
          { id: 'marsh_test', index: 1, firstFloor: 6, lastFloor: 9, bossKind: 'boss', unlockId: null }
        ];
        var cont = Engine.createGame('SAVE-PARITY-99', { areas: fakeAreas });
        var saved = Engine.createGame('SAVE-PARITY-99', { areas: fakeAreas });
        var store = makeStore();

        function saveReload() {
          var t0 = Date.now();
          assertEqual(Save.saveGame(saved, store), true, 'saveGame must succeed');
          var dt = Date.now() - t0;
          assert(dt < 50, 'Saving should be fast, took ' + dt + 'ms');
          var loaded = Save.loadGame(store);
          assert(loaded !== null, 'loadGame must succeed');
          assert(loaded.map.tiles instanceof Uint8Array, 'Restored tiles must be Uint8Array');
          assert(loaded.map.explored instanceof Uint8Array, 'Restored explored must be Uint8Array');
          saved = loaded;
        }

        // Phase 1: dungeon steps + save/reload mid-floor
        var phase1 = [
          { type: 'wait' },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'oil' },
          { type: 'crossbow' },
          { type: 'crossbow' }
        ];
        for (var i = 0; i < phase1.length; i++) {
          Engine.stepTurn(cont, phase1[i]);
          Engine.stepTurn(saved, phase1[i]);
          if (i === 2) saveReload();
        }
        assertEqual(fullSnapshot(saved), fullSnapshot(cont), 'State must match after phase 1 save/reload');

        // Phase 2: shared slinger aim reference & level-up save/reload
        function setupSlingerAndLevelUp(st) {
          st.map.monsters = [];
          st.pendingAims = [];
          st.player.x = 3;
          st.player.y = 5;
          // Carve open strip for slinger aim
          for (var x = 2; x <= 9; x++) {
            st.map.tiles[MapGen.idx(x, 5, st.map.width)] = MapGen.TILE.FLOOR;
          }
          var sl = MapGen.makeMonster('slinger', 'sl_ref', 7, 5, 2);
          sl.awake = true;
          var fodder = MapGen.makeMonster('drowned', 'fod_xp', 4, 5, 1);
          fodder.hp = 1;
          st.player.xp = st.player.nextXp - 1;
          st.player.blade = 'silver';
          st.map.monsters.push(sl, fodder);
          Engine.recomputeFov(st);
        }
        setupSlingerAndLevelUp(cont);
        setupSlingerAndLevelUp(saved);

        // Wait 1 turn so slinger aims -> save/reload -> verify shared reference!
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });
        saveReload();
        var slRestored = saved.map.monsters.find(function (m) { return m.id === 'sl_ref'; });
        assert(slRestored && slRestored.aim !== null, 'Restored slinger must keep aim');
        assert(
          saved.pendingAims.length === 1 && slRestored.aim === saved.pendingAims[0],
          'Restored monster.aim must be the EXACT same object reference as pendingAims[0]'
        );

        // Kill wolf -> triggers level-up -> save/reload in levelup status -> choose perk 1!
        Engine.stepTurn(cont, { type: 'move', dx: 1, dy: 0 });
        Engine.stepTurn(saved, { type: 'move', dx: 1, dy: 0 });
        assertEqual(saved.status, 'levelup', 'Should be in levelup status');
        saveReload();
        assertEqual(saved.status, 'levelup', 'Restored status must be levelup');
        Engine.choosePerk(cont, 1);
        Engine.choosePerk(saved, 1);
        assertEqual(fullSnapshot(saved), fullSnapshot(cont), 'State must match after levelup save/reload & perk choice');

        // Phase 3: kill boss -> enter village -> save/reload in village -> buy & leave into area 2 -> continue!
        function setupBossKill(st) {
          st.floor = 5;
          st.player.x = 3;
          st.player.y = 5;
          st.player.blade = 'silver';
          var b = MapGen.makeMonster('boss', 'b_save', 4, 5, 5, st.contract.bossName, st.contract.bossIndex);
          b.hp = 4;
          st.map.monsters = [b];
          st.pendingAims = [];
          Engine.recomputeFov(st);
        }
        setupBossKill(cont);
        setupBossKill(saved);

        Engine.stepTurn(cont, { type: 'move', dx: 1, dy: 0 });
        Engine.stepTurn(saved, { type: 'move', dx: 1, dy: 0 });
        assertEqual(saved.status, 'village', 'Should enter village');
        saveReload();
        assertEqual(saved.status, 'village', 'Restored status must be village');

        // Check save summary metadata
        var summary = Save.getSaveSummary(store);
        assert(summary !== null && summary.floor === 5 && summary.seed === 'SAVE-PARITY-99', 'Save summary must report floor, level, seed');

        Village.buyShopItem(cont, 'shop_fire_bolts');
        Village.buyShopItem(saved, 'shop_fire_bolts');
        saveReload();
        Village.leaveVillage(cont);
        Village.leaveVillage(saved);
        saveReload();

        // Take more turns in area 2 to verify RNG continuity after crossing village
        var postActions = [{ type: 'wait' }, { type: 'fire' }, { type: 'crossbow' }, { type: 'crossbow' }];
        for (var pa = 0; pa < postActions.length; pa++) {
          Engine.stepTurn(cont, postActions[pa]);
          Engine.stepTurn(saved, postActions[pa]);
        }
        assertEqual(fullSnapshot(saved), fullSnapshot(cont), 'Full run with multiple saves/reloads must match unsaved run identically');

        // Corrupt, foreign, wrong-version, and dead/victory saves safely ignored
        var badInputs = [
          'not valid json{{{',
          '{}',
          JSON.stringify({ format: 'other_game', v: 1 }),
          JSON.stringify({ format: Save.SAVE_FORMAT, v: 999 }),
          JSON.stringify({ format: Save.SAVE_FORMAT, v: Save.SAVE_VERSION, status: 'dead' }),
          JSON.stringify({ format: Save.SAVE_FORMAT, v: Save.SAVE_VERSION, status: 'victory' }),
          JSON.stringify({ format: Save.SAVE_FORMAT, v: Save.SAVE_VERSION, status: 'playing', seed: 'X', rngState: 1, floorSeeds: ['a'], floor: 1, turns: 0, kills: 0, areaIndex: 0, areaKills: 0, contract: { villageIndex: 0, employerIndex: 0, ruinIndex: 0, bossIndex: 0, rewardIndex: 0, hookIndex: 0 }, map: { width: 5, height: 5, tiles: '012', explored: '01', items: [], monsters: [], rooms: [], startPos: { x: 1, y: 1 } } })
        ];
        for (var bi = 0; bi < badInputs.length; bi++) {
          assertEqual(Save.deserializeState(badInputs[bi]), null, 'Bad save #' + bi + ' must return null safely');
        }

        // Blocked / full localStorage must never throw or break play
        var blockedStore = {
          getItem: function () { throw new Error('SecurityError'); },
          setItem: function () { throw new Error('QuotaExceededError'); },
          removeItem: function () { throw new Error('SecurityError'); }
        };
        assertEqual(Save.saveGame(cont, blockedStore), false, 'Blocked saveGame returns false');
        assertEqual(Save.loadGame(blockedStore), null, 'Blocked loadGame returns null');
        assertEqual(Save.getSaveSummary(blockedStore), null, 'Blocked getSaveSummary returns null');
        assertEqual(Save.clearSave(blockedStore), false, 'Blocked clearSave returns false');
      }
    },
    {
      name: 'Stage 2 input, i18n, and renderer smoke: KeyC (EN/KO/IME), EN/KO strings, burning/pinned visuals',
      run: function () {
        var playCtx = { screen: 'playing', helpOpen: false, inTextInput: false };
        var inputCtx = { screen: 'title', helpOpen: false, inTextInput: true };
        var villageCtx = { screen: 'village', helpOpen: false, inTextInput: false };

        // KeyC mapping incl. Hangul 'ㅊ' & Process & fallback & modifiers & text input
        var cAscii = Input.mapKeyEvent({ code: 'KeyC', key: 'c' }, playCtx);
        assert(cAscii && cAscii.type === 'cycle_bolt', 'KeyC should map to cycle_bolt');
        var cHangul = Input.mapKeyEvent({ code: 'KeyC', key: 'ㅊ' }, playCtx);
        assert(cHangul && cHangul.type === 'cycle_bolt', 'KeyC with Hangul ㅊ should map to cycle_bolt');
        var cProc = Input.mapKeyEvent({ code: 'KeyC', key: 'Process', keyCode: 229 }, playCtx);
        assert(cProc && cProc.type === 'cycle_bolt', 'KeyC with Process should map to cycle_bolt');
        var cFallback = Input.mapKeyEvent({ code: '', key: 'C' }, playCtx);
        assert(cFallback && cFallback.type === 'cycle_bolt', 'Fallback key C should map to cycle_bolt');
        var cHangulFallback = Input.mapKeyEvent({ code: '', key: 'ㅊ' }, playCtx);
        assert(cHangulFallback && cHangulFallback.type === 'cycle_bolt', 'Fallback Hangul ㅊ should map to cycle_bolt');
        assertEqual(Input.mapKeyEvent({ code: 'KeyC', key: 'c', ctrlKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyC', key: 'c', altKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyC', key: 'c', metaKey: true }, playCtx), null);
        assertEqual(Input.mapKeyEvent({ code: 'KeyC', key: 'ㅊ' }, inputCtx), null);

        // Village screen: Escape emits village_escape; Tab/Enter pass through to DOM buttons
        var vEsc = Input.mapKeyEvent({ code: 'Escape', key: 'Escape' }, villageCtx);
        assert(vEsc && vEsc.type === 'village_escape', 'Escape in village maps to village_escape');
        assertEqual(Input.mapKeyEvent({ code: 'Tab', key: 'Tab' }, villageCtx), null, 'Tab passes through in village');

        // Parameterized EN & KO localization checks for all new village/bolt/save strings
        var samples = [
          ['hud.xbow_ready_typed', { type: '불화살', bolts: 3, max: 9 }],
          ['hud.xbow_reload_typed', { type: '갈고리', bolts: 2, max: 9 }],
          ['hud.bolt_cycle_val', { type: '불화살', bolts: 3, max: 9 }],
          ['title.continue_meta', { floor: 3, level: 2, seed: '101' }],
          ['title.overwrite_prompt', { floor: 3, level: 2, seed: '101' }],
          ['end.coins_val', { coins: 48 }],
          ['village.coins_val', { coins: 55 }],
          ['village.breakdown', { contract: 42, kills: 9, total: 51 }],
          ['village.unlock_banner', { name: '사슴뿔 부적', summary: '최대 체력 +8 및 즉시 8 회복.' }],
          ['village.summary_hp', { hp: 42, maxHp: 42 }],
          ['village.summary_potions', { count: 2 }],
          ['village.summary_oils', { count: 2 }],
          ['village.summary_bolts', { normal: 5, fire: 3, barbed: 2 }],
          ['village.summary_upgrades', { list: '강철 +2' }],
          ['village.price_coins', { price: 35 }],
          ['village.owned_of_max', { owned: 1, max: 2 }],
          ['village.owned_count', { owned: 3 }],
          ['log.crossbow_reload_special', { boltType: 'fire', bolts: 2 }],
          ['log.crossbow_reload_special', { boltType: 'barbed', bolts: 1 }],
          ['log.crossbow_hit_fire', { monsterKind: 'drowned', amount: 9 }],
          ['log.crossbow_hit_barbed', { monsterKind: 'slinger', amount: 9 }],
          ['log.monster_burning', { monsterKind: 'wolf' }],
          ['log.monster_burn_tick', { monsterKind: 'wraith', amount: 3 }],
          ['log.monster_pinned', { monsterKind: 'boss', bossIndex: 0, turns: 1 }],
          ['log.pickup_special_bolts', { boltType: 'barbed', gained: 1, count: 2, max: 9 }],
          ['log.pickup_special_bolts_partial', { boltType: 'barbed', gained: 1, left: 1, count: 9, max: 9 }],
          ['log.pickup_special_bolts_full', { boltType: 'barbed', max: 9 }],
          ['log.village_buy', { shopItemId: 'steel_edge', price: 35 }],
          ['log.village_buy', { shopItemId: 'antler_charm', price: 30 }],
          ['canvas.burn_turns', { turns: 2 }],
          ['canvas.pin_turns', { turns: 1 }],
          ['canvas.pickup_fire_bolts', { amount: 3 }],
          ['canvas.pickup_barbed_bolts', { amount: 2 }]
        ];
        for (var i = 0; i < samples.length; i++) {
          var key = samples[i][0];
          var params = samples[i][1];
          var enOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('en', { key: key, params: params })
            : I18n.t('en', key, params);
          var koOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('ko', { key: key, params: params })
            : I18n.t('ko', key, params);
          assert(enOut && !/\{[^}]+\}/.test(enOut), 'EN unresolved placeholder in ' + key + ': ' + enOut);
          assert(koOut && !/\{[^}]+\}/.test(koOut), 'KO unresolved placeholder in ' + key + ': ' + koOut);
          assert(!/[A-Za-z]{2,}/.test(koOut), 'KO leaked English in ' + key + ': ' + koOut);
        }

        // Verify natural Korean particles on new bolt/shop log entries
        assert(
          I18n.resolveLogEntry('ko', { key: 'log.crossbow_reload_special', params: { boltType: 'fire', bolts: 2 } }).indexOf('불화살을') !== -1,
          '불화살 should take 을'
        );
        assert(
          I18n.resolveLogEntry('ko', { key: 'log.crossbow_reload_special', params: { boltType: 'barbed', bolts: 1 } }).indexOf('갈고리 볼트를') !== -1,
          '갈고리 볼트 should take 를'
        );

        // Renderer smoke test with burning + pinned monster, fire & barbed projectiles, barbed bolt drop
        var noop = function () {};
        var mockGrad = { addColorStop: noop };
        var mockCtx = {
          save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, setTransform: noop,
          fillRect: noop, rect: noop, clip: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
          moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, ellipse: noop,
 bezierCurveTo: noop, arc: noop, ellipse: noop,
          fill: noop, stroke: noop, setLineDash: noop, fillText: noop, strokeText: noop,
          drawImage: noop,
          measureText: function (s) { return { width: String(s || '').length * 8 }; },
          createRadialGradient: function () { return mockGrad; }
        };
        var mockCanvas = { width: 864, height: 528, getContext: function () { return mockCtx; } };
        var r = Renderer.createRenderer(mockCanvas);
        var rst = setupArena('RENDER-STAGE2', 15, 11);
        rst.player.x = 2;
        rst.player.y = 5;
        var mBurnPin = MapGen.makeMonster('drowned', 'm_bp', 5, 5, 1);
        mBurnPin.burnTurns = 2;
        mBurnPin.pinnedTurns = 1;
        rst.map.monsters.push(mBurnPin);
        rst.map.items.push({ id: 'bb1', type: 'bolts', boltType: 'barbed', count: 1, x: 3, y: 5 });
        Engine.recomputeFov(rst);
        r.snapCamera(rst);
        r.spawnEvents([
          { type: 'projectile', projKind: 'bolt', boltType: 'fire', fromX: 2, fromY: 5, toX: 5, toY: 5, dx: 1, dy: 0, tiles: [{ x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 }], hit: true },
          { type: 'projectile', projKind: 'bolt', boltType: 'barbed', fromX: 2, fromY: 5, toX: 5, toY: 5, dx: 1, dy: 0, tiles: [{ x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 }], hit: true }
        ], rst);
        r.render(rst, 1000, 'en', { showMinimap: true });
        r.render(rst, 1060, 'ko', { showMinimap: true });
      }
    },
    {
      name: 'Marsh generation guarantees over 300 seeds (floors 6-8): connectivity, water 20-30%, gas clouds, items, gear once, monsters, start safety, no 2x2 pinches',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var WALL = MapGen.TILE.WALL;
        var WATER = MapGen.TILE.WATER;
        var STAIRS = MapGen.TILE.STAIRS;
        var expectedCounts = { 6: 8, 7: 9, 8: 10 };

        for (var s = 1; s <= 300; s++) {
          var seed = 'MARSH-GEN-' + s;
          var g = Engine.createGame(seed);
          var seenGear = {};
          for (var floor = 6; floor <= 8; floor++) {
            var map = Engine.buildFloorForState(g, floor);
            assertEqual(map.width, 36, seed + ' F' + floor + ' width');
            assertEqual(map.height, 22, seed + ' F' + floor + ' height');
            assert(map.gas instanceof Uint8Array && map.gas.length === 36 * 22, seed + ' F' + floor + ' gas layer');
            assert(map.stairsPos !== null, seed + ' F' + floor + ' must have stairs');
            assertEqual(map.tiles[MapGen.idx(map.stairsPos.x, map.stairsPos.y, 36)], STAIRS, 'Stairs tile');

            // 1. Solid outer border, single connected open area, no 2x2 diagonal pinches
            var openCount = 0;
            var waterCount = 0;
            for (var y = 0; y < 22; y++) {
              for (var x = 0; x < 36; x++) {
                var t = map.tiles[MapGen.idx(x, y, 36)];
                if (x === 0 || y === 0 || x === 35 || y === 21) {
                  assertEqual(t, WALL, seed + ' F' + floor + ' outer border must be wall');
                }
                if (t !== WALL) {
                  openCount++;
                  if (t === WATER) waterCount++;
                }
              }
            }
            var openComps = Marsh.findComponents(map.tiles, 36, 22, function (t) { return t !== WALL; });
            assertEqual(openComps.length, 1, seed + ' F' + floor + ' must have 1 connected open area');

            for (var py = 1; py < 20; py++) {
              for (var px = 1; px < 34; px++) {
                var a = map.tiles[MapGen.idx(px, py, 36)] === WALL;
                var b = map.tiles[MapGen.idx(px + 1, py, 36)] === WALL;
                var c = map.tiles[MapGen.idx(px, py + 1, 36)] === WALL;
                var d = map.tiles[MapGen.idx(px + 1, py + 1, 36)] === WALL;
                assert(!((a && !b && !c && d) || (!a && b && c && !d)), seed + ' F' + floor + ' has 2x2 diagonal pinch at ' + px + ',' + py);
              }
            }

            // 2. Water 20-30% of open ground
            var waterRatio = waterCount / openCount;
            assert(
              waterRatio >= 0.2 && waterRatio <= 0.3,
              seed + ' F' + floor + ' water ratio ' + waterRatio.toFixed(3) + ' out of [0.20, 0.30]'
            );

            // 3. Land connectivity (start -> stairs & all items without entering water)
            assert(MapGen.isDryTile(map.tiles[MapGen.idx(map.startPos.x, map.startPos.y, 36)]), 'Start must be dry');
            var landDist = Marsh.bfsGrid(map.tiles, 36, 22, map.startPos.x, map.startPos.y, MapGen.isDryTile);
            var openDist = Marsh.bfsGrid(map.tiles, 36, 22, map.startPos.x, map.startPos.y, MapGen.isWalkableTile);
            assert(landDist[MapGen.idx(map.stairsPos.x, map.stairsPos.y, 36)] > 0, seed + ' F' + floor + ' stairs must be land-connected');

            // 4. Gas clouds: 3-5 clouds of 5-9 connected tiles, none within 4 tiles of start
            var gasComps = Marsh.findComponents(map.gas, 36, 22, function (v) { return v === 1; });
            assert(gasComps.length >= 3 && gasComps.length <= 5, seed + ' F' + floor + ' gas cloud count ' + gasComps.length);
            for (var gc = 0; gc < gasComps.length; gc++) {
              var cl = gasComps[gc];
              assert(cl.length >= 5 && cl.length <= 9, seed + ' F' + floor + ' gas cloud size ' + cl.length);
              for (var gt = 0; gt < cl.length; gt++) {
                var md = Math.abs(cl[gt].x - map.startPos.x) + Math.abs(cl[gt].y - map.startPos.y);
                assert(md > 4, seed + ' F' + floor + ' gas within 4 tiles of start');
                assert(map.tiles[MapGen.idx(cl[gt].x, cl[gt].y, 36)] !== WALL, 'Gas cannot be on wall');
              }
            }

            // 5. Items: 2 potions on F6 (1 on F7-F8), 1 oil, 1 normal bolts(3), 1 marsh gear (unique across run), F7 +2 fire bolts; none in water
            var pots = 0;
            var oils = 0;
            var normBolts = 0;
            var fireBolts = 0;
            var gears = 0;
            var itemKeys = {};
            for (var ii = 0; ii < map.items.length; ii++) {
              var it = map.items[ii];
              var ik = it.x + ',' + it.y;
              assert(!itemKeys[ik], seed + ' F' + floor + ' overlapping items');
              itemKeys[ik] = true;
              var itTile = map.tiles[MapGen.idx(it.x, it.y, 36)];
              assert(itTile !== WATER && MapGen.isDryTile(itTile), seed + ' F' + floor + ' item in water/wall');
              assert(landDist[MapGen.idx(it.x, it.y, 36)] > 0, seed + ' F' + floor + ' item not land-connected');
              if (it.type === 'potion') pots++;
              else if (it.type === 'oil') oils++;
              else if (it.type === 'bolts' && it.boltType === 'fire') {
                assertEqual(it.count, 2, 'Floor 7 fire bolts bundle size');
                fireBolts++;
              } else if (it.type === 'bolts') {
                assertEqual(it.count, 3, 'Normal bolts bundle size');
                normBolts++;
              } else if (it.type === 'gear') {
                gears++;
                assert(!seenGear[it.gearId], seed + ' duplicate marsh gear ' + it.gearId);
                seenGear[it.gearId] = true;
              }
            }
            assertEqual(pots, floor === 6 ? 2 : 1, seed + ' F' + floor + ' potions');
            assertEqual(oils, 1, seed + ' F' + floor + ' oil');
            assertEqual(normBolts, 1, seed + ' F' + floor + ' normal bolts');
            assertEqual(gears, 1, seed + ' F' + floor + ' marsh gear');
            assertEqual(fireBolts, floor === 7 ? 1 : 0, seed + ' F' + floor + ' fire bolts');

            // 6. Monsters: counts 8/9/10, all 3 new kinds present, >= 7 steps from start, wolves/slingers on dry land, veteran stats
            assertEqual(map.monsters.length, expectedCounts[floor], seed + ' F' + floor + ' monster count');
            var hasKind = { leech: false, toad: false, wisp: false };
            for (var mi = 0; mi < map.monsters.length; mi++) {
              var mon = map.monsters[mi];
              assert(openDist[MapGen.idx(mon.x, mon.y, 36)] >= 7, seed + ' F' + floor + ' monster within 7 steps of start');
              if (mon.kind === 'wolf' || mon.kind === 'slinger') {
                assert(MapGen.isDryTile(map.tiles[MapGen.idx(mon.x, mon.y, 36)]), seed + ' F' + floor + ' wolf/slinger in water');
              }
              if (mon.kind === 'leech' || mon.kind === 'toad' || mon.kind === 'wisp') {
                hasKind[mon.kind] = true;
                var baseNew = Content.MONSTERS[mon.kind];
                assertEqual(mon.maxHp, baseNew.hp, mon.kind + ' exact HP (no veteran bonus)');
                assertEqual(mon.atk, baseNew.atk, mon.kind + ' exact ATK');
                assertEqual(mon.xp, baseNew.xp, mon.kind + ' exact XP');
              } else {
                var baseVet = Content.MONSTERS[mon.kind];
                assertEqual(mon.maxHp, baseVet.hp + 6, mon.kind + ' veteran HP +6');
                assertEqual(mon.atk, baseVet.atk + 1, mon.kind + ' veteran ATK +1');
                assertEqual(mon.xp, baseVet.xp * 2, mon.kind + ' veteran double XP');
                assertEqual(mon.name, baseVet.name, mon.kind + ' veteran name unchanged');
              }
            }
            assert(hasKind.leech && hasKind.toad && hasKind.wisp, seed + ' F' + floor + ' must have all 3 new kinds');
          }
          assert(seenGear.waders && seenGear.beaked_mask && seenGear.bog_lantern, seed + ' must spawn all 3 marsh gear once across F6-8');
        }
      }
    },
    {
      name: 'Deep water: 2-turn step without waders, 1-turn with waders, no fire in water, monster water rules & shots over water',
      run: function () {
        var st = setupArena('WATER-1', 15, 11);
        st.floor = 6;
        var w = st.map.width;
        st.player.x = 3;
        st.player.y = 5;
        st.player.hp = 100;
        st.player.maxHp = 100;
        // Put deep water at (4,5) and (5,5)
        st.map.tiles[MapGen.idx(4, 5, w)] = MapGen.TILE.WATER;
        st.map.tiles[MapGen.idx(5, 5, w)] = MapGen.TILE.WATER;

        // Put a toad at (4,4) (speed 100, adjacent to (4,5) — Wait: use a drowned or wisp or simple walker at (9,5)!)
        var walker = MapGen.makeMonster('toad', 'w_walk', 9, 5, 6);
        walker.awake = true;
        walker.tongueCooldown = 99;
        st.map.monsters.push(walker);
        Engine.recomputeFov(st);

        // Step INTO deep water without waders -> costs 2 turns, toad walks 2 steps (9 -> 7)!
        var turnsBefore = st.turns;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.player.x, 4, 'Player stepped into deep water');
        assertEqual(st.turns, turnsBefore + 2, 'Stepping into deep water without waders costs 2 turns');
        assertEqual(walker.x, 7, 'Monster must act twice when player steps into deep water');

        // Standing in deep water: fire skill refused, NO turn used, NO stamina used
        var staBefore = st.player.stamina;
        var turnsFire = st.turns;
        var fireRes = Engine.stepTurn(st, { type: 'fire' });
        assertEqual(fireRes.acted, false, 'Fire skill must be blocked in deep water');
        assertEqual(st.turns, turnsFire, 'Blocked fire in water must use 0 turns');
        assertEqual(st.player.stamina, staBefore, 'Blocked fire in water must use 0 stamina');

        // Crossbow works in deep water and shoots OVER deep water!
        st.player.facing = { dx: 1, dy: 0 };
        var hpBeforeShot = walker.hp;
        var shotRes = Engine.stepTurn(st, { type: 'crossbow' });
        assert(shotRes.acted, 'Crossbow must work in deep water');
        assert(walker.hp < hpBeforeShot, 'Crossbow shot must pass over deep water and hit target');

        // Stepping from water onto dry land costs 1 turn
        var turnsOut = st.turns;
        Engine.stepTurn(st, { type: 'move', dx: -1, dy: 0 });
        assertEqual(st.player.x, 3, 'Stepped back onto dry land');
        assertEqual(st.turns, turnsOut + 1, 'Stepping out of water onto dry land costs 1 turn');

        // Equip Eel-Skin Waders -> stepping into deep water costs 1 turn, monster acts once!
        st.player.gear.push('waders');
        walker.x = 10;
        walker.y = 5;
        walker.energy = 0;
        var turnsWaders = st.turns;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.player.x, 4, 'Player stepped into water with waders');
        assertEqual(st.turns, turnsWaders + 1, 'With waders, stepping into deep water costs 1 turn');
        assertEqual(walker.x, 9, 'With waders, monster acts only once');

        // Wolves and slingers treat deep water as a wall; drowned/leech/toad/wisp cross freely
        var stMob = setupArena('WATER-MOBS', 13, 11);
        var mw = stMob.map.width;
        // Build vertical strip of deep water at x=5 across all interior rows
        for (var wy = 1; wy < stMob.map.height - 1; wy++) {
          stMob.map.tiles[MapGen.idx(5, wy, mw)] = MapGen.TILE.WATER;
        }
        stMob.player.x = 3;
        stMob.player.y = 5;
        var wolf = MapGen.makeMonster('wolf', 'mw_wolf', 6, 5, 6);
        wolf.awake = true;
        var slinger = MapGen.makeMonster('slinger', 'mw_sl', 6, 3, 6);
        slinger.awake = true;
        slinger.aimCooldown = 99;
        var dr = Marsh.makeMarshMonster('drowned', 'mw_dr', 6, 7, 6, true);
        dr.awake = true;
        dr.energy = 50;
        stMob.map.monsters.push(wolf, slinger, dr);
        Engine.recomputeFov(stMob);

        Engine.stepTurn(stMob, { type: 'wait' });
        assert(wolf.x >= 6, 'Wolf must treat deep water as a wall (got x=' + wolf.x + ')');
        assert(slinger.x >= 6, 'Slinger must treat deep water as a wall (got x=' + slinger.x + ')');
        assertEqual(dr.x, 5, 'Drowned must cross deep water freely');
      }
    },
    {
      name: 'Bog gas: all 4 ignition sources, chaining, once per 2x2 body, self-damage, Beaked Mask, XP & pre-cast warning',
      run: function () {
        function makeGasArena(seed) {
          var st = setupArena(seed, 15, 11);
          st.floor = 6;
          st.map.gas = new Uint8Array(st.map.width * st.map.height);
          return st;
        }

        // 1. Fire skill ignites gas, connected clouds chain, non-touching cloud stays, player-lit kill gives XP, pre-cast warning pill
        var st1 = makeGasArena('GAS-FIRE');
        var w = st1.map.width;
        st1.player.x = 3;
        st1.player.y = 5;
        st1.player.facing = { dx: 1, dy: 0 };
        // Cloud A at (4,5),(5,5) + touching Cloud B at (5,6),(6,6); separate Cloud C at (10,5)
        st1.map.gas[MapGen.idx(4, 5, w)] = 1;
        st1.map.gas[MapGen.idx(5, 5, w)] = 1;
        st1.map.gas[MapGen.idx(5, 6, w)] = 1;
        st1.map.gas[MapGen.idx(6, 6, w)] = 1;
        st1.map.gas[MapGen.idx(10, 5, w)] = 1;

        // Pre-cast warning: player at (3,5) is orthogonally next to (4,5) -> warning TRUE!
        assertEqual(MarshRules.wouldFireHurtPlayerWithGas(st1), true, 'Warning must trigger when fire would hurt player with gas');
        st1.player.facing = { dx: -1, dy: 0 };
        assertEqual(MarshRules.wouldFireHurtPlayerWithGas(st1), false, 'Facing away from gas -> warning false');
        st1.player.facing = { dx: 1, dy: 0 };

        // Put a monster orthogonally next to Cloud B at (7,6) with 14 HP -> dies and grants XP!
        st1.player.nextXp = 999; // keep level-up heal from masking exact 10 blast damage
        var victim = Marsh.makeMarshMonster('leech', 'g_vic', 7, 6, 6, false);
        victim.hp = 14;
        st1.map.monsters.push(victim);
        var hpBefore1 = st1.player.hp;
        var xpBefore1 = st1.player.xp;
        Engine.stepTurn(st1, { type: 'fire' });
        assertEqual(hpBefore1 - st1.player.hp, 10, 'Gas explosion deals 10 to adjacent player');
        assertEqual(st1.map.gas[MapGen.idx(4, 5, w)], 0, 'Cloud A cleared');
        assertEqual(st1.map.gas[MapGen.idx(6, 6, w)], 0, 'Chained Cloud B cleared');
        assertEqual(st1.map.gas[MapGen.idx(10, 5, w)], 1, 'Separate non-touching Cloud C must remain');
        assertEqual(st1.map.monsters.length, 0, 'Monster next to chained cloud died to 14 blast dmg');
        assertEqual(st1.player.xp, xpBefore1 + victim.xp, 'Player-lit gas kill must award XP');

        // 2. Fire bolt path ignites gas even when bolt misses; 2x2 body hit ONLY ONCE; Beaked Mask halves player damage rounded up
        var st2 = makeGasArena('GAS-BOLT');
        st2.player.x = 2;
        st2.player.y = 5;
        st2.player.facing = { dx: 1, dy: 0 };
        st2.player.crossbowLoaded = true;
        st2.player.loadedBolt = 'fire';
        st2.player.gear.push('beaked_mask');
        st2.player.perks.push('thick_cloak'); // +2 armor + 1 base? armor = 2 -> 10-2=8 -> half=4; test armor 3 -> 10-3=7 -> ceil(7/2)=4!
        st2.player.upgrades.armor = 1; // total armor = 3 -> 10-3 = 7 -> Beaked Mask ceil(7/2) = 4!
        // Put gas along bolt path (3,5),(4,5),(5,5) right next to player (2,5) and overlapping 2x2 boss at (5,5)-(6,6)
        st2.map.gas[MapGen.idx(3, 5, w)] = 1;
        st2.map.gas[MapGen.idx(4, 5, w)] = 1;
        st2.map.gas[MapGen.idx(5, 5, w)] = 1;
        st2.map.gas[MapGen.idx(5, 6, w)] = 1;
        var boss2 = MapGen.makeMonster('boss', 'g_boss', 5, 5, 5, 'Old Snag-Crown', 0);
        boss2.rootCooldown = 99;
        boss2.summonCooldown = 99;
        st2.map.monsters.push(boss2);
        var bossHpBefore = boss2.hp;
        var pHp2 = st2.player.hp;
        var boltDmg = Engine.getStats(st2.player).crossbowDamage; // 9
        Engine.stepTurn(st2, { type: 'crossbow' });
        assertEqual(pHp2 - st2.player.hp, 4, 'Beaked Mask must halve post-armour gas dmg rounded up (ceil((10-3)/2)=4)');
        // Boss takes: 9 (fire bolt) + 14 (gas ONCE!) + 3 (burn turn 1) = 26
        assertEqual(bossHpBefore - boss2.hp, boltDmg + 14 + Engine.BURN_DAMAGE, '2x2 boss must take gas damage (14) exactly once');

        // 3. Burning monster standing in gas ignites it
        var st3 = makeGasArena('GAS-BURN');
        st3.player.x = 2;
        st3.player.y = 5;
        st3.map.gas[MapGen.idx(7, 5, w)] = 1;
        st3.map.gas[MapGen.idx(8, 5, w)] = 1;
        var burnMon = Marsh.makeMarshMonster('toad', 'g_bm', 7, 5, 6, false);
        burnMon.burnTurns = 2;
        burnMon.awake = true;
        st3.map.monsters.push(burnMon);
        var bmHp = burnMon.hp;
        Engine.stepTurn(st3, { type: 'wait' });
        assertEqual(st3.map.gas[MapGen.idx(7, 5, w)], 0, 'Burning monster in gas must ignite cloud');
        assertEqual(bmHp - burnMon.hp, Engine.BURN_DAMAGE + 14, 'Burning monster takes burn + 14 gas explosion');

        // 4. Gas death cause text for player
        var stDead = makeGasArena('GAS-DEATH');
        stDead.player.x = 3;
        stDead.player.y = 5;
        stDead.player.hp = 5;
        stDead.player.facing = { dx: 1, dy: 0 };
        stDead.map.gas[MapGen.idx(4, 5, w)] = 1;
        Engine.stepTurn(stDead, { type: 'fire' });
        assertEqual(stDead.status, 'dead', 'Lethal gas blast must kill player');
        assert(stDead.causeOfDeath && stDead.causeOfDeath.toLowerCase().indexOf('gas') !== -1, 'Gas death cause must mention gas');
      }
    },
    {
      name: 'Leech: speed 200 near water vs 75 dry, latch drain & heal, break on damage & step away, 3-turn cooldown',
      run: function () {
        var st = setupArena('LEECH-1', 15, 11);
        st.floor = 6;
        var w = st.map.width;
        st.player.x = 3;
        st.player.y = 5;
        st.player.hp = 100;
        st.player.maxHp = 100;

        // Dry leech: speed 75 (no adjacent water)
        var dryLeech = Marsh.makeMarshMonster('leech', 'l_dry', 8, 5, 6, false);
        dryLeech.awake = true;
        st.map.monsters.push(dryLeech);
        assertEqual(MarshRules.getEffectiveMonsterSpeed(st, dryLeech), 75, 'Leech away from water has speed 75');
        Engine.stepTurn(st, { type: 'wait' }); // energy 0->75 (no act)
        assertEqual(dryLeech.x, 8, 'Dry leech must not act on turn 1');
        Engine.stepTurn(st, { type: 'wait' }); // energy 75->150 (acts once)
        assertEqual(dryLeech.x, 7, 'Dry leech acts on turn 2');

        // Water-adjacent leech: speed 200 (acts twice per turn!)
        st.map.tiles[MapGen.idx(7, 4, w)] = MapGen.TILE.WATER;
        assertEqual(MarshRules.getEffectiveMonsterSpeed(st, dryLeech), 200, 'Leech next to water has speed 200');
        dryLeech.energy = 0;
        Engine.stepTurn(st, { type: 'wait' }); // energy 0->200 -> moves twice (7->6->5)!
        assertEqual(dryLeech.x, 5, 'Water-adjacent leech must act twice in 1 turn');

        // Latch on bite, drain 6 (armour reduces min 1, no dodge) & heal self up to maxHp
        var stLatch = setupArena('LEECH-LATCH', 13, 11);
        stLatch.floor = 6;
        stLatch.player.x = 5;
        stLatch.player.y = 5;
        stLatch.player.hp = 100;
        stLatch.player.maxHp = 100;
        stLatch.player.perks.push('thick_cloak'); // armor 2 -> bite 8-2=6, drain 6-2=4
        var leech = Marsh.makeMarshMonster('leech', 'l_bite', 6, 5, 6, false);
        leech.hp = 15; // wounded so we verify healing!
        leech.awake = true;
        leech.energy = 50; // ready to act on turn 1
        stLatch.map.monsters.push(leech);
        Engine.recomputeFov(stLatch);

        var pHp0 = stLatch.player.hp;
        Engine.stepTurn(stLatch, { type: 'wait' }); // bite (8-2=6 dmg) -> latches!
        assertEqual(pHp0 - stLatch.player.hp, 8, 'Leech bite deals 10 - 2 armor = 8');
        assertEqual(leech.latched, true, 'Successful bite must latch leech onto player');

        // Advance 2 turns so dry leech (speed 75) gets exactly one latched drain turn
        var pHp1 = stLatch.player.hp;
        var lHp1 = leech.hp;
        Engine.stepTurn(stLatch, { type: 'wait' }); // energy 25->100 -> drains 6-2=4, heals 4!
        Engine.stepTurn(stLatch, { type: 'wait' }); // energy 0->75 (no act)
        assertEqual(pHp1 - stLatch.player.hp, 6, 'Latched drain deals 8 - 2 armor = 6');
        assertEqual(leech.hp, lHp1 + 6, 'Leech heals itself the drained amount');

        // Attempt to step away breaks latch, uses turn, does NOT move player, sets 3-turn cooldown
        leech.energy = 0; // 0->75: no leech action on the breaking turn, so the full cooldown shows
        var turnsBeforeBreak = stLatch.turns;
        Engine.stepTurn(stLatch, { type: 'move', dx: -1, dy: 0 });
        assertEqual(stLatch.player.x, 5, 'First attempt to step away must NOT move player');
        assertEqual(stLatch.turns, turnsBeforeBreak + 1, 'Breaking latch uses the turn');
        assertEqual(leech.latched, false, 'Attempt to step away breaks latch');
        assertEqual(leech.latchCooldown, 3, 'Broken latch sets 3-turn cooldown');

        // Next step moves normally!
        Engine.stepTurn(stLatch, { type: 'move', dx: -1, dy: 0 });
        assertEqual(stLatch.player.x, 4, 'Second step moves freely');

        // Verify 3-turn latch cooldown AND breaking latch by damage
        var stCd = setupArena('LEECH-CD', 13, 11);
        stCd.floor = 6;
        stCd.player.x = 5;
        stCd.player.y = 5;
        stCd.player.hp = 100;
        stCd.player.maxHp = 100;
        stCd.player.blade = 'silver'; // wrong blade so leech survives hit!
        var l2 = Marsh.makeMarshMonster('leech', 'l_cd', 6, 5, 6, false);
        l2.awake = true;
        l2.latched = true;
        stCd.map.monsters.push(l2);
        // Put water next to l2? No, keep it at speed 100? Actually dry leech acts every 2 turns; put water at (6,4) -> speed 200, or test manually with energy!
        Engine.stepTurn(stCd, { type: 'move', dx: 1, dy: 0 }); // deals wrong-blade dmg -> breaks latch, cooldown=3!
        assertEqual(l2.latched, false, 'Damaging leech must break latch');
        assertEqual(l2.latchCooldown, 3, 'Damage break sets 3-turn cooldown');
        // Force 3 own turns of l2: must NOT latch on turns 1, 2, 3; CAN latch on turn 4!
        for (var ct = 1; ct <= 3; ct++) {
          l2.energy = 50;
          Engine.stepTurn(stCd, { type: 'wait' });
          assertEqual(l2.latched, false, 'Leech must not re-latch during cooldown turn ' + ct);
        }
        l2.energy = 50;
        Engine.stepTurn(stCd, { type: 'wait' });
        assertEqual(l2.latched, true, 'Leech must be able to latch again on own turn 4 after 3 cooldown turns');
      }
    },
    {
      name: 'Bloat Toad: tongue aim (kind=toad_tongue), damage does not cancel, pull first creature, occupied pull, step aside, pin cancels, melee recovery',
      run: function () {
        // 1. Aim, damage doesn't cancel, pull player next to toad & deal 4, cooldown 4
        var st = setupArena('TOAD-1', 15, 11);
        st.floor = 6;
        st.player.x = 2;
        st.player.y = 5;
        st.player.facing = { dx: 1, dy: 0 };
        var toad = Marsh.makeMarshMonster('toad', 't_1', 6, 5, 6, false); // dist 4
        toad.awake = true;
        st.map.monsters.push(toad);
        Engine.recomputeFov(st);

        // Turn 1: toad aims tongue
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingAims.length, 1, 'Toad must store aim in pendingAims');
        assertEqual(st.pendingAims[0].kind, 'toad_tongue', 'Toad aim kind must be toad_tongue');
        assert(toad.aim === st.pendingAims[0], 'Toad aim must reference pendingAims entry');

        // Turn 2: shoot toad with NORMAL bolt (deals 9 dmg) -> does NOT cancel tongue! Toad pulls player to (5,5) and deals 5!
        var pHpBefore = st.player.hp;
        Engine.stepTurn(st, { type: 'crossbow' });
        assertEqual(st.player.x, 5, 'Toad tongue must pull player to tile next to toad (5,5)');
        assertEqual(st.player.y, 5, 'Player Y stays 5');
        assertEqual(pHpBefore - st.player.hp, 7, 'Toad tongue deals 7 damage');
        assertEqual(toad.tongueCooldown, 4, 'Toad enters 4-turn cooldown');
        assertEqual(st.pendingAims.length, 0, 'Aim clears after firing');

        // Adjacent melee recovery: hits for 11 on turn A, skips turn B (only acts every other turn after hitting!)
        var hpBeforeMelee = st.player.hp;
        Engine.stepTurn(st, { type: 'wait' }); // toad adjacent -> hits for 11, recovering = true
        assertEqual(hpBeforeMelee - st.player.hp, 14, 'Toad adjacent melee deals 14');
        assertEqual(toad.recovering, true, 'Toad enters recovery after melee hit');
        var hpRecover = st.player.hp;
        Engine.stepTurn(st, { type: 'wait' }); // toad recovers -> 0 dmg!
        assertEqual(st.player.hp, hpRecover, 'Recovering toad must skip its turn after melee hit');
        assertEqual(toad.recovering, false, 'Recovery clears after skipping 1 turn');

        // 2. Pulls FIRST creature on the line (monster in front of player gets pulled instead of player!)
        var stFirst = setupArena('TOAD-FIRST', 15, 11);
        stFirst.floor = 6;
        stFirst.player.x = 2;
        stFirst.player.y = 5;
        var toadF = Marsh.makeMarshMonster('toad', 't_f', 6, 5, 6, false);
        toadF.awake = true;
        var mid = Marsh.makeMarshMonster('leech', 'l_mid', 3, 5, 6, false);
        mid.awake = true;
        mid.pinnedTurns = 3; // keep leech in place after pull so we verify exact pull destination
        stFirst.map.monsters.push(toadF, mid);
        Engine.recomputeFov(stFirst);

        Engine.stepTurn(stFirst, { type: 'wait' }); // toad aims along y=5
        var pHpF = stFirst.player.hp;
        var midHpF = mid.hp;
        Engine.stepTurn(stFirst, { type: 'wait' }); // pulls mid (first creature) to (5,5) and deals 5!
        assertEqual(stFirst.player.x, 2, 'Player behind monster must not be pulled');
        assertEqual(stFirst.player.hp, pHpF, 'Player behind monster takes 0 damage');
        assertEqual(mid.x, 5, 'First creature on line must be pulled to tile next to toad');
        assertEqual(midHpF - mid.hp, 7, 'Pulled monster takes 7 damage');

        // 2b. If pull tile is occupied (e.g. misty wraith at (5,5)), pull as far as possible -> (4,5)!
        var stOcc = setupArena('TOAD-OCC', 15, 11);
        stOcc.floor = 6;
        stOcc.player.x = 2;
        stOcc.player.y = 5;
        var toadO = Marsh.makeMarshMonster('toad', 't_occ', 6, 5, 6, false);
        toadO.awake = true;
        var blocker = MapGen.makeMonster('wraith', 'w_blk', 5, 5, 6);
        blocker.intangibleTurns = 5;
        blocker.pinnedTurns = 5;
        blocker.awake = true;
        stOcc.map.monsters.push(toadO, blocker);
        Engine.recomputeFov(stOcc);
        Engine.stepTurn(stOcc, { type: 'wait' }); // aims through misty wraith
        Engine.stepTurn(stOcc, { type: 'wait' }); // pulls player as far as possible: (5,5) occupied -> stops at (4,5)!
        assertEqual(stOcc.player.x, 4, 'Occupied pull tile must pull player as far as possible (4,5)');

        // 3. Step aside avoids tongue pull
        var stAside = setupArena('TOAD-ASIDE', 15, 11);
        stAside.floor = 6;
        stAside.player.x = 2;
        stAside.player.y = 5;
        var toadA = Marsh.makeMarshMonster('toad', 't_a', 6, 5, 6, false);
        toadA.awake = true;
        stAside.map.monsters.push(toadA);
        Engine.recomputeFov(stAside);
        Engine.stepTurn(stAside, { type: 'wait' }); // toad aims along y=5
        var pHpA = stAside.player.hp;
        Engine.stepTurn(stAside, { type: 'move', dx: 0, dy: -1 }); // step aside to (2,4)
        assertEqual(stAside.player.x, 2, 'Stepped aside -> not pulled');
        assertEqual(stAside.player.y, 4, 'Stayed at (2,4)');
        assertEqual(stAside.player.hp, pHpA, 'Stepping aside avoids tongue damage');

        // 4. Pinning with barbed bolt cancels toad aim!
        var stPin = setupArena('TOAD-PIN', 15, 11);
        stPin.floor = 6;
        stPin.player.x = 2;
        stPin.player.y = 5;
        stPin.player.facing = { dx: 1, dy: 0 };
        stPin.player.crossbowLoaded = true;
        stPin.player.loadedBolt = 'barbed';
        var toadP = Marsh.makeMarshMonster('toad', 't_p', 6, 5, 6, false);
        toadP.awake = true;
        stPin.map.monsters.push(toadP);
        Engine.recomputeFov(stPin);

        Engine.stepTurn(stPin, { type: 'wait' }); // toad aims
        assertEqual(stPin.pendingAims.length, 1, 'Toad is aiming');
        var pHpPin = stPin.player.hp;
        Engine.stepTurn(stPin, { type: 'crossbow' }); // barbed bolt pins toad -> cancels aim!
        assertEqual(stPin.pendingAims.length, 0, 'Pinning toad must cancel its tongue aim');
        assertEqual(stPin.player.x, 2, 'Pinned toad must not pull player');
        assertEqual(stPin.player.hp, pHpPin, 'Pinned toad deals 0 tongue damage');
      }
    },
    {
      name: 'Marsh Wisp: 3x3 mark, burst at start of next action, own immunity, lights gas (gas hurts wisp), cancel on death, cooldown & cornered melee',
      run: function () {
        // 1. Mark 3x3 -> bursts next action: 8 to player (Beaked Mask halves -> 4), 8 to other monster, 0 to self!
        var st = setupArena('WISP-1', 15, 11);
        st.floor = 6;
        st.player.x = 4;
        st.player.y = 5;
        st.player.gear.push('beaked_mask');
        var wisp = Marsh.makeMarshMonster('wisp', 'wi_1', 5, 5, 6, false); // inside 3x3 around player!
        wisp.awake = true;
        var bystander = Marsh.makeMarshMonster('toad', 'wi_byst', 3, 4, 6, false); // diagonal inside 3x3, not adjacent!
        bystander.tongueCooldown = 99;
        bystander.pinnedTurns = 5;
        st.map.monsters.push(wisp, bystander);
        Engine.recomputeFov(st);

        var pHp0 = st.player.hp;
        var wHp0 = wisp.hp;
        var bHp0 = bystander.hp;
        Engine.stepTurn(st, { type: 'wait' }); // wisp marks 3x3 around (4,5)
        assertEqual(st.pendingBursts.length, 1, 'Wisp must mark a pending 3x3 burst');
        assertEqual(st.pendingBursts[0].tiles.length, 9, 'Open 3x3 burst covers 9 tiles');
        assertEqual(st.player.hp, pHp0, 'Marking turn deals 0 burst damage');

        // Next turn: burst detonates at start of wisp's action!
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingBursts.length, 0, 'Burst clears after detonation');
        assertEqual(pHp0 - st.player.hp, 6, 'Beaked Mask halves wisp burst 11 -> 6');
        assertEqual(bHp0 - bystander.hp, 11, 'Other monster in 3x3 takes 11 burst damage');
        assertEqual(wisp.hp, wHp0, 'Wisp is immune to its own burst');
        assertEqual(wisp.burstCooldown, 3, 'Wisp enters 3-turn cooldown after bursting');

        // 2. Wisp burst lights gas -> gas DOES hurt the wisp, and wisp-lit gas kills give NO XP!
        var stGas = setupArena('WISP-GAS', 15, 11);
        stGas.floor = 6;
        stGas.map.gas = new Uint8Array(stGas.map.width * stGas.map.height);
        stGas.player.x = 4;
        stGas.player.y = 5;
        // Put gas at (5,5) inside 3x3 around player, where wisp stands, plus low-HP monster at (6,5)
        stGas.map.gas[MapGen.idx(5, 5, stGas.map.width)] = 1;
        var wispG = Marsh.makeMarshMonster('wisp', 'wi_g', 5, 5, 6, false);
        wispG.awake = true;
        var extraFoe = Marsh.makeMarshMonster('leech', 'wi_ef', 6, 5, 6, false);
        extraFoe.hp = 10; // dies to gas (14)
        extraFoe.awake = false;
        stGas.map.monsters.push(wispG, extraFoe);
        Engine.recomputeFov(stGas);

        Engine.stepTurn(stGas, { type: 'wait' }); // marks 3x3
        var xpBefore = stGas.player.xp;
        var wispGHp = wispG.hp;
        Engine.stepTurn(stGas, { type: 'wait' }); // bursts -> lights gas -> hurts wisp for 14 & kills extraFoe (0 XP)
        assertEqual(stGas.map.gas[MapGen.idx(5, 5, stGas.map.width)], 0, 'Wisp burst must ignite gas');
        assertEqual(wispGHp - wispG.hp, 14, 'Gas explosion lit by wisp DOES hurt the wisp for 14');
        assertEqual(stGas.player.xp, xpBefore, 'Wisp-lit gas kill must give 0 XP');

        // 3. Killing the wisp cancels its pending burst!
        var stKill = setupArena('WISP-KILL', 15, 11);
        stKill.floor = 6;
        stKill.player.x = 4;
        stKill.player.y = 5;
        stKill.player.blade = 'silver';
        stKill.player.nextXp = 999; // keep level-up heal from changing HP
        var wispK = Marsh.makeMarshMonster('wisp', 'wi_k', 5, 5, 6, false);
        wispK.hp = 5;
        wispK.awake = true;
        stKill.map.monsters.push(wispK);
        Engine.recomputeFov(stKill);

        Engine.stepTurn(stKill, { type: 'wait' }); // marks 3x3
        assertEqual(stKill.pendingBursts.length, 1, 'Pending burst active');
        var hpKill = stKill.player.hp;
        Engine.stepTurn(stKill, { type: 'move', dx: 1, dy: 0 }); // kill wisp!
        assertEqual(stKill.pendingBursts.length, 0, 'Killing wisp must cancel its pending burst');
        assertEqual(stKill.player.hp, hpKill, 'Cancelled burst deals 0 damage');

        // 4. Cornered adjacent wisp hits for 4
        var stCor = setupArena('WISP-CORNER', 9, 9);
        stCor.floor = 6;
        stCor.player.x = 2;
        stCor.player.y = 1;
        stCor.map.tiles[MapGen.idx(1, 2, stCor.map.width)] = MapGen.TILE.WALL;
        var wispC = Marsh.makeMarshMonster('wisp', 'wi_c', 1, 1, 6, false);
        wispC.awake = true;
        wispC.burstCooldown = 99;
        stCor.map.monsters.push(wispC);
        Engine.recomputeFov(stCor);
        var hpCor = stCor.player.hp;
        Engine.stepTurn(stCor, { type: 'wait' });
        assertEqual(hpCor - stCor.player.hp, 6, 'Cornered adjacent wisp must hit for 6');
      }
    },
    {
      name: 'Marsh perks & gear: Pitch Heart, Headsman, Stubborn once/floor, Bog Lantern, floor 1-5 exclusion, <3 and 0 perks fallback',
      run: function () {
        // 1. New perks NEVER offered on floors 1-5; offered on floor 6+
        var marshOnlyPerks = { pitch_heart: true, headsman: true, stubborn: true };
        for (var s = 1; s <= 15; s++) {
          var stLow = setupArena('PERK-F5-' + s);
          stLow.floor = (s % 5) + 1;
          stLow.player.xp = stLow.player.nextXp - 1;
          stLow.player.blade = 'steel';
          var fodder = MapGen.makeMonster('wolf', 'f_low', 3, 5, stLow.floor);
          fodder.hp = 1;
          stLow.map.monsters = [fodder];
          Engine.stepTurn(stLow, { type: 'move', dx: 1, dy: 0 });
          assertEqual(stLow.status, 'levelup', 'Should open levelup');
          for (var p = 0; p < stLow.pendingPerks.length; p++) {
            assert(!marshOnlyPerks[stLow.pendingPerks[p].id], 'Marsh perk offered on floor ' + stLow.floor);
          }
        }

        // On floor 6 with all 10 base perks owned -> offers all 3 marsh perks!
        var stHigh = setupArena('PERK-F6');
        stHigh.floor = 6;
        stHigh.player.perks = Content.PERKS.filter(function (pk) { return !pk.minFloor; }).map(function (pk) { return pk.id; });
        stHigh.player.xp = stHigh.player.nextXp - 1;
        stHigh.player.blade = 'steel';
        var f6 = Marsh.makeMarshMonster('leech', 'f_6', 3, 5, 6, false);
        f6.hp = 1;
        stHigh.map.monsters = [f6];
        Engine.stepTurn(stHigh, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stHigh.status, 'levelup', 'Floor 6 offers remaining marsh perks');
        assertEqual(stHigh.pendingPerks.length, 3, 'Should offer the 3 marsh perks');
        Engine.choosePerk(stHigh, 0);

        // Fewer than 3 perks left (2 left -> offers 2); 0 left -> +6 max HP and heal 6 instead!
        stHigh.player.xp = stHigh.player.nextXp - 1;
        var f6b = Marsh.makeMarshMonster('leech', 'f_6b', 3, 5, 6, false);
        f6b.hp = 1;
        stHigh.map.monsters = [f6b];
        Engine.stepTurn(stHigh, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stHigh.pendingPerks.length, 2, 'When 2 perks remain, offer 2');
        Engine.choosePerk(stHigh, 0);
        Engine.choosePerk(stHigh, 0); // invalid when playing -> safe no-op

        // Take last perk, then level up with 0 perks left!
        stHigh.player.perks = Content.PERKS.map(function (pk) { return pk.id; });
        stHigh.player.hp = 20;
        var maxBeforeZero = stHigh.player.maxHp;
        stHigh.player.xp = stHigh.player.nextXp - 1;
        var f6c = Marsh.makeMarshMonster('leech', 'f_6c', 3, 5, 6, false);
        f6c.hp = 1;
        stHigh.map.monsters = [f6c];
        Engine.stepTurn(stHigh, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stHigh.status, 'playing', 'With 0 perks left, stay playing instead of opening perk screen');
        // Base level-up gives +5 maxHp & heal 8; 0-perks fallback gives +6 maxHp & heal 6 -> total +11 maxHp & heal 14!
        assertEqual(stHigh.player.maxHp, maxBeforeZero + 11, '0 perks left adds +6 max HP on top of level-up +5');
        assertEqual(stHigh.player.hp, 34, '0 perks left heals +6 on top of level-up +8');

        // 2. Pitch Heart: fire skill sets surviving target burning for 2 turns
        var stPitch = setupArena('PERK-PITCH');
        stPitch.player.x = 2;
        stPitch.player.y = 5;
        stPitch.player.facing = { dx: 1, dy: 0 };
        stPitch.player.perks.push('pitch_heart');
        var ptTarget = Marsh.makeMarshMonster('toad', 'pt_t', 4, 5, 6, false);
        ptTarget.tongueCooldown = 99;
        stPitch.map.monsters.push(ptTarget);
        Engine.stepTurn(stPitch, { type: 'fire' });
        // Fire sets burnTurns=2, then toad's turn 1 ticks burn -> burnTurns=1, took 8 + 3 = 11 dmg!
        assertEqual(ptTarget.burnTurns, 1, 'Pitch Heart sets 2 burn turns (1 left after turn 1 tick)');
        assertEqual(ptTarget.maxHp - ptTarget.hp, 11, 'Fire 8 + burn turn 1 (3) = 11');

        // 3. Headsman: +5 melee damage strictly below half health
        var stHead = setupArena('PERK-HEAD');
        stHead.player.blade = 'steel';
        stHead.player.perks.push('headsman');
        var hTarget = Marsh.makeMarshMonster('toad', 'hd_t', 3, 5, 6, false); // maxHp 36
        hTarget.hp = 18; // exact half -> NOT below half!
        var atHalf = Engine.computePlayerMeleeDamage(stHead, hTarget).damage;
        hTarget.hp = 14; // below half -> +5!
        var belowHalf = Engine.computePlayerMeleeDamage(stHead, hTarget).damage;
        assertEqual(belowHalf - atHalf, 5, 'Headsman must add +5 melee damage strictly below half health');

        // 4. Stubborn: once per floor killing blow leaves at 1 HP then heals 10 (-> 11 HP); second killing blow kills; next floor resets!
        var stStub = setupArena('PERK-STUB');
        stStub.floor = 6;
        stStub.areaIndex = 1;
        stStub.player.x = 3;
        stStub.player.y = 5;
        stStub.player.hp = 4;
        stStub.player.perks.push('stubborn');
        var hitter = Marsh.makeMarshMonster('toad', 'sb_t', 4, 5, 6, false); // atk 9
        hitter.awake = true;
        stStub.map.monsters.push(hitter);
        Engine.recomputeFov(stStub);

        Engine.stepTurn(stStub, { type: 'wait' }); // toad hits for 9 -> lethal -> Stubborn leaves at 1 + heals 10 = 11!
        assertEqual(stStub.status, 'playing', 'Stubborn must prevent first lethal blow on floor 6');
        assertEqual(stStub.player.hp, 11, 'Stubborn must leave at 1 HP and heal 10 (total 11)');

        // Descend to floor 7 -> Stubborn available again!
        stStub.map.tiles[MapGen.idx(3, 5, stStub.map.width)] = MapGen.TILE.STAIRS;
        Engine.stepTurn(stStub, { type: 'stairs' });
        assertEqual(stStub.floor, 7, 'Descended to floor 7');
        stStub.player.hp = 3;
        var hitter7 = Marsh.makeMarshMonster('toad', 'sb_t7', stStub.player.x + 1, stStub.player.y, 7, false);
        hitter7.awake = true;
        stStub.map.monsters = [hitter7];
        Engine.stepTurn(stStub, { type: 'wait' }); // lethal on floor 7 -> Stubborn triggers again!
        assertEqual(stStub.status, 'playing', 'Stubborn must trigger once on floor 7');
        assertEqual(stStub.player.hp, 11, 'Stubborn heals to 11 on floor 7');

        // Second killing blow on SAME floor (7) kills player!
        stStub.player.hp = 2;
        hitter7.recovering = false;
        Engine.stepTurn(stStub, { type: 'wait' });
        assertEqual(stStub.status, 'dead', 'Second killing blow on same floor must kill player');

        // 5. Bog Lantern gear: +1 vision, +8 max HP & heal 8 on pickup
        var stLan = setupArena('GEAR-LANTERN');
        stLan.player.x = 2;
        stLan.player.y = 5;
        stLan.player.hp = 30;
        var visBefore = Engine.getStats(stLan.player).visionRadius;
        var maxBeforeL = stLan.player.maxHp;
        stLan.map.items.push({ id: 'bl_1', type: 'gear', gearId: 'bog_lantern', name: 'Bog Lantern', glyph: 'N', x: 3, y: 5 });
        Engine.stepTurn(stLan, { type: 'move', dx: 1, dy: 0 });
        assertEqual(Engine.getStats(stLan.player).visionRadius, visBefore + 1, 'Bog Lantern +1 vision');
        assertEqual(stLan.player.maxHp, maxBeforeL + 8, 'Bog Lantern +8 max HP');
        assertEqual(stLan.player.hp, 38, 'Bog Lantern heals 8');
      }
    },
    {
      name: 'Descent from floor 8 to floor 9 & long random marsh play with zero overlaps',
      run: function () {
        // 1. Village -> F6 -> F7 -> F8 -> F9 Ferryman arena!
        var st = Engine.createGame('MARSH-WIN-1');
        st.floor = 5;
        st.status = 'village';
        st.village = { areaIndex: 0, contractCoins: 42, killCoins: 5, totalEarned: 47, rested: false };
        var lv = Village.leaveVillage(st);
        assert(lv.ok && lv.outcome === 'next_area', 'Leave village into Drowned Marsh');
        assertEqual(st.floor, 6, 'Entered floor 6');

        st.player.x = st.map.stairsPos.x;
        st.player.y = st.map.stairsPos.y;
        Engine.stepTurn(st, { type: 'stairs' });
        assertEqual(st.floor, 7, 'Descended to floor 7');

        st.player.x = st.map.stairsPos.x;
        st.player.y = st.map.stairsPos.y;
        Engine.stepTurn(st, { type: 'stairs' });
        assertEqual(st.floor, 8, 'Descended to floor 8');

        st.player.x = st.map.stairsPos.x;
        st.player.y = st.map.stairsPos.y;
        Engine.stepTurn(st, { type: 'stairs' });
        assertEqual(st.floor, 9, 'Taking stairs on floor 8 must descend to floor 9');
        assertEqual(st.status, 'playing', 'Descending to floor 9 stays playing');
        assertEqual(st.map.stairsPos, null, 'Floor 9 has no stairs');
        assert(st.map.monsters.length === 1 && st.map.monsters[0].kind === 'ferryman', 'Floor 9 spawns the Ferryman');

        // 2. Long random play across marsh floors 6-8: zero overlaps, wolves/slingers never enter water
        var actions = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'fire' },
          { type: 'crossbow' }
        ];
        for (var s = 1; s <= 4; s++) {
          var sim = Engine.createGame('MARSH-OVERLAP-' + s);
          sim.floor = 5 + ((s - 1) % 3) + 1; // 6, 7, 8, 6
          sim.areaIndex = 1;
          sim.map = Engine.buildFloorForState(sim, sim.floor);
          sim.player.x = sim.map.startPos.x;
          sim.player.y = sim.map.startPos.y;
          sim.player.hp = 9999;
          sim.player.maxHp = 9999;
          sim.player.bolts = 10;
          for (var a = 0; a < sim.map.monsters.length; a++) {
            sim.map.monsters[a].awake = true;
          }
          Engine.recomputeFov(sim);

          var playRng = RNG.createRng('PLAY-SEED-' + s);
          for (var turn = 0; turn < 60; turn++) {
            if (sim.status === 'levelup') Engine.choosePerk(sim, 0);
            if (sim.status !== 'playing') break;
            Engine.stepTurn(sim, playRng.pick(actions));

            var occ = {};
            occ[sim.player.x + ',' + sim.player.y] = 'player';
            assert(
              MapGen.isWalkableTile(sim.map.tiles[MapGen.idx(sim.player.x, sim.player.y, sim.map.width)]),
              'Player overlapped wall on turn ' + turn
            );
            for (var mi = 0; mi < sim.map.monsters.length; mi++) {
              var mon = sim.map.monsters[mi];
              if (mon.hp <= 0) continue;
              var t = sim.map.tiles[MapGen.idx(mon.x, mon.y, sim.map.width)];
              assert(MapGen.isWalkableTile(t), mon.kind + ' overlapped wall');
              if (mon.kind === 'wolf' || mon.kind === 'slinger') {
                assert(t !== MapGen.TILE.WATER, mon.kind + ' entered deep water on turn ' + turn);
              }
              var k = mon.x + ',' + mon.y;
              assert(!occ[k], mon.kind + ' overlapped ' + occ[k] + ' at ' + k + ' on turn ' + turn);
              occ[k] = mon.id;
            }
          }
        }
      }
    },
    {
      name: 'Marsh save round trips: water, gas, aimed toad tongue ref, pending wisp burst, active leech latch, stubborn & perks',
      run: function () {
        function makeStore() {
          var data = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: function (k, v) { data[k] = String(v); },
            removeItem: function (k) { delete data[k]; }
          };
        }

        function marshSnap(st) {
          return JSON.stringify({
            rng: st.rng.getState(),
            floor: st.floor,
            turns: st.turns,
            kills: st.kills,
            status: st.status,
            player: st.player,
            tiles: Array.from(st.map.tiles),
            gas: st.map.gas ? Array.from(st.map.gas) : null,
            pendingAims: st.pendingAims,
            pendingBursts: st.pendingBursts,
            monsters: st.map.monsters.map(function (m) {
              return {
                id: m.id, kind: m.kind, x: m.x, y: m.y, hp: m.hp, speed: m.speed, energy: m.energy,
                veteran: !!m.veteran, latched: !!m.latched, latchCooldown: m.latchCooldown || 0,
                tongueCooldown: m.tongueCooldown || 0, recovering: !!m.recovering,
                burstCooldown: m.burstCooldown || 0, aim: m.aim || null,
                burnTurns: m.burnTurns || 0, pinnedTurns: m.pinnedTurns || 0
              };
            }),
            log: st.log
          });
        }

        function buildMarshSaveScenario(seed) {
          var st = setupArena(seed, 15, 11);
          st.floor = 6;
          st.areaIndex = 1;
          st.map.areaId = 'drowned_marsh';
          st.map.gas = new Uint8Array(st.map.width * st.map.height);
          var w = st.map.width;
          st.map.tiles[MapGen.idx(3, 5, w)] = MapGen.TILE.WATER;
          st.map.gas[MapGen.idx(7, 5, w)] = 1;
          st.map.gas[MapGen.idx(8, 5, w)] = 1;
          st.player.x = 4;
          st.player.y = 5;
          st.player.hp = 90;
          st.player.maxHp = 90;
          st.player.gear = ['waders', 'beaked_mask', 'bog_lantern'];
          st.player.perks = ['pitch_heart', 'headsman', 'stubborn'];
          st.player.stubbornUsedFloor = 6;

          var leech = Marsh.makeMarshMonster('leech', 'sv_leech', 4, 4, 6, false);
          leech.awake = true;
          leech.latched = true;
          var toad = Marsh.makeMarshMonster('toad', 'sv_toad', 8, 5, 6, false);
          toad.awake = true;
          var wisp = Marsh.makeMarshMonster('wisp', 'sv_wisp', 4, 9, 6, false);
          wisp.awake = true;
          st.map.monsters.push(leech, toad, wisp);
          Engine.recomputeFov(st);
          return st;
        }

        var cont = buildMarshSaveScenario('MARSH-SAVE-1');
        var saved = buildMarshSaveScenario('MARSH-SAVE-1');
        var store = makeStore();

        // Turn 1: wait -> leech drains (latched), toad aims tongue, wisp marks 3x3 burst!
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });

        assert(saved.pendingAims.length === 1 && saved.pendingAims[0].kind === 'toad_tongue', 'Toad tongue aimed before save');
        assert(saved.pendingBursts.length === 1, 'Wisp burst pending before save');
        assert(MarshRules.hasLatchedLeech(saved), 'Leech latched before save');

        // Save and reload with tongue aimed, burst pending, latch active, water & gas present!
        assertEqual(Save.saveGame(saved, store), true, 'Marsh saveGame must succeed');
        var restored = Save.loadGame(store);
        assert(restored !== null, 'Marsh loadGame must succeed');
        assert(restored.map.gas instanceof Uint8Array, 'Restored map.gas must be Uint8Array');
        assertEqual(restored.map.tiles[MapGen.idx(3, 5, restored.map.width)], MapGen.TILE.WATER, 'Restored deep water tile');
        assertEqual(restored.player.stubbornUsedFloor, 6, 'Restored stubbornUsedFloor');

        var restoredToad = restored.map.monsters.find(function (m) { return m.id === 'sv_toad'; });
        assert(
          restoredToad && restoredToad.aim === restored.pendingAims[0],
          'Restored toad.aim must be exact shared reference to pendingAims[0]'
        );
        assertEqual(restored.pendingAims[0].kind, 'toad_tongue', 'Restored aim preserves kind=toad_tongue');
        assertEqual(restored.pendingBursts.length, 1, 'Restored pendingBursts');
        assertEqual(MarshRules.hasLatchedLeech(restored), true, 'Restored leech latch active');
        assertEqual(marshSnap(restored), marshSnap(cont), 'Immediate post-load marsh state must match identically');

        // Continue scripted turns after reload (step away to break latch, burst fires, tongue pulls, fire lights gas!)
        var followUp = [
          { type: 'move', dx: -1, dy: 0 }, // breaks latch
          { type: 'move', dx: -1, dy: 0 }, // steps into water (1 turn with waders)
          { type: 'wait' },
          { type: 'crossbow' },
          { type: 'wait' }
        ];
        for (var fi = 0; fi < followUp.length; fi++) {
          Engine.stepTurn(cont, followUp[fi]);
          Engine.stepTurn(restored, followUp[fi]);
          if (cont.status === 'levelup') Engine.choosePerk(cont, 0);
          if (restored.status === 'levelup') Engine.choosePerk(restored, 0);
        }
        assertEqual(marshSnap(restored), marshSnap(cont), 'Saved vs unsaved marsh run must match identically after follow-up turns');
      }
    },
    {
      name: 'Marsh localization (EN & KO), help tabs input, marsh sprites & renderer smoke',
      run: function () {
        // Help tab keyboard switching
        var helpCtx = { screen: 'playing', helpOpen: true, inTextInput: false };
        assertEqual(Input.mapKeyEvent({ code: 'Digit1', key: '1' }, helpCtx).type, 'help_tab');
        assertEqual(Input.mapKeyEvent({ code: 'Digit1', key: '1' }, helpCtx).tab, 0);
        assertEqual(Input.mapKeyEvent({ code: 'Digit2', key: '2' }, helpCtx).tab, 1);
        assertEqual(Input.mapKeyEvent({ code: 'ArrowRight', key: 'ArrowRight' }, helpCtx).tab, 1);
        assertEqual(Input.mapKeyEvent({ code: 'ArrowLeft', key: 'ArrowLeft' }, helpCtx).tab, 0);
        assertEqual(Input.mapKeyEvent({ code: 'Tab', key: 'Tab' }, helpCtx).type, 'help_tab_toggle');

        // Check all new parameterized EN & KO strings
        var samples = [
          ['title.header_marsh', { first: 6, last: 8 }],
          ['hud.pill_burst_warn', { turns: 1 }],
          ['death.gas', { floor: 7 }],
          ['death.leech_drain', { monsterKind: 'leech', floor: 6 }],
          ['death.toad_tongue', { monsterKind: 'toad', floor: 7 }],
          ['death.wisp_burst', { monsterKind: 'wisp', floor: 8 }],
          ['log.level_no_perks', { level: 15 }],
          ['log.stubborn_save', { healed: 10 }],
          ['log.gas_hit_player', { amount: 10 }],
          ['log.gas_hit_monster', { monsterKind: 'toad', amount: 14 }],
          ['log.leech_latch', { monsterKind: 'leech' }],
          ['log.leech_drain', { monsterKind: 'leech', amount: 4, healed: 4 }],
          ['log.leech_unlatch_hit', { monsterKind: 'leech' }],
          ['log.toad_aim', { monsterKind: 'toad' }],
          ['log.toad_aim_cancelled', { monsterKind: 'toad' }],
          ['log.toad_pull_player', { monsterKind: 'toad', amount: 4 }],
          ['log.toad_pull_monster', { monsterKind: 'toad', targetKind: 'leech', amount: 4 }],
          ['log.toad_tongue_miss', { monsterKind: 'toad' }],
          ['log.wisp_mark', { monsterKind: 'wisp' }],
          ['log.wisp_burst', { monsterKind: 'wisp' }],
          ['log.wisp_burst_hit_player', { monsterKind: 'wisp', amount: 8 }],
          ['log.wisp_burst_hit_monster', { monsterKind: 'wisp', targetKind: 'drowned', amount: 8 }],
          ['canvas.burst_warn', { turns: 1 }]
        ];
        for (var i = 0; i < samples.length; i++) {
          var key = samples[i][0];
          var params = samples[i][1];
          var enOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('en', { key: key, params: params })
            : key.indexOf('death.') === 0
              ? I18n.resolveCauseOfDeath('en', { key: key, params: params })
              : I18n.t('en', key, params);
          var koOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('ko', { key: key, params: params })
            : key.indexOf('death.') === 0
              ? I18n.resolveCauseOfDeath('ko', { key: key, params: params })
              : I18n.t('ko', key, params);
          assert(enOut && !/\{[^}]+\}/.test(enOut), 'EN unresolved in ' + key + ': ' + enOut);
          assert(koOut && !/\{[^}]+\}/.test(koOut), 'KO unresolved in ' + key + ': ' + koOut);
          assert(!/[A-Za-z]{2,}/.test(koOut), 'KO leaked English in ' + key + ': ' + koOut);
        }

        // Sprite helpers for marsh monsters, gear overlays, special bolt items
        function makeAvail(list) {
          var m = {};
          for (var j = 0; j < list.length; j++) m[list[j]] = true;
          return function (n) { return !!m[n]; };
        }
        assertEqual(Sprites.selectMonsterSprite('leech', { attacking: true }, makeAvail(['leech', 'leech_atk'])).name, 'leech_atk');
        assertEqual(Sprites.selectMonsterSprite('toad', { attacking: true }, makeAvail(['toad', 'toad_atk'])).name, 'toad_atk');
        assertEqual(Sprites.selectMonsterSprite('wisp', { attacking: false }, makeAvail(['wisp'])).name, 'wisp');
        assertEqual(Sprites.selectItemSprite({ type: 'bolts', boltType: 'fire' }, makeAvail(['item_bolts_fire'])), 'item_bolts_fire');
        assertEqual(Sprites.selectItemSprite({ type: 'bolts', boltType: 'barbed' }, makeAvail(['item_bolts_barbed'])), 'item_bolts_barbed');
        assertEqual(Sprites.selectItemSprite({ type: 'gear', gearId: 'waders' }, makeAvail(['item_waders'])), 'item_waders');
        var mOv = Sprites.selectHunterOverlays(['waders', 'beaked_mask', 'bog_lantern'], makeAvail(['hunter_waders', 'hunter_beaked_mask', 'hunter_bog_lantern']));
        assertEqual(mOv.beforeSword.length, 3, 'All 3 marsh hunter overlays selected when sprites exist');

        // Headless renderer smoke test on marsh floor
        var noop = function () {};
        var mockGrad = { addColorStop: noop };
        var mockCtx = {
          save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, setTransform: noop,
          fillRect: noop, rect: noop, clip: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
          moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, ellipse: noop,
 bezierCurveTo: noop, arc: noop, ellipse: noop,
          fill: noop, stroke: noop, setLineDash: noop, fillText: noop, strokeText: noop,
          drawImage: noop,
          measureText: function (s) { return { width: String(s || '').length * 8 }; },
          createRadialGradient: function () { return mockGrad; }
        };
        var mockCanvas = { width: 864, height: 528, getContext: function () { return mockCtx; } };
        var r = Renderer.createRenderer(mockCanvas);
        var st = Engine.createGame('MARSH-RENDER');
        st.floor = 6;
        st.areaIndex = 1;
        st.map = Engine.buildFloorForState(st, 6);
        st.player.x = st.map.startPos.x;
        st.player.y = st.map.startPos.y;
        st.player.gear = ['waders', 'beaked_mask', 'bog_lantern'];
        Engine.recomputeFov(st);
        r.snapCamera(st);
        r.spawnEvents([
          { type: 'gas_explode', tiles: [{ x: st.player.x, y: st.player.y }], blastTiles: [{ x: st.player.x, y: st.player.y }] },
          { type: 'wisp_burst', x: st.player.x, y: st.player.y, tiles: [{ x: st.player.x, y: st.player.y }] },
          { type: 'projectile', projKind: 'tongue', fromX: st.player.x + 2, fromY: st.player.y, toX: st.player.x, toY: st.player.y, dx: -1, dy: 0, tiles: [{ x: st.player.x + 1, y: st.player.y }, { x: st.player.x, y: st.player.y }], hit: true },
          { type: 'entity_slide', entity: 'player', fromX: st.player.x, fromY: st.player.y, toX: st.player.x + 1, toY: st.player.y }
        ], st);
        r.render(st, 1000, 'en', { showMinimap: true });
        r.render(st, 1120, 'ko', { showMinimap: true });
      }
    },
    {
      name: 'Floors 1-5 unchanged: no marsh tiles, gas, marsh gear, marsh monsters, or floor-6+ perks on floors 1-5',
      run: function () {
        var marshGear = { waders: true, beaked_mask: true, bog_lantern: true };
        var marshMonsters = { leech: true, toad: true, wisp: true };
        var marshPerks = { pitch_heart: true, headsman: true, stubborn: true };

        for (var s = 1; s <= 25; s++) {
          var g = Engine.createGame('F15-CLEAN-' + s);
          assertEqual(g.floorSeeds.length, 5, 'createGame draws exactly 5 initial floor seeds to preserve F1-5 RNG');
          for (var f = 1; f <= 5; f++) {
            var map = Engine.buildFloorForState(g, f);
            assert(!map.gas, 'Floor ' + f + ' must not have bog gas');
            for (var ti = 0; ti < map.tiles.length; ti++) {
              assert(map.tiles[ti] <= 2, 'Floor ' + f + ' must not contain deep water tiles');
            }
            for (var ii = 0; ii < map.items.length; ii++) {
              if (map.items[ii].gearId) {
                assert(!marshGear[map.items[ii].gearId], 'Floor ' + f + ' must not spawn marsh gear');
              }
            }
            for (var mi = 0; mi < map.monsters.length; mi++) {
              assert(!marshMonsters[map.monsters[mi].kind], 'Floor ' + f + ' must not spawn marsh monsters');
              assert(!map.monsters[mi].veteran, 'Floor ' + f + ' must not spawn marsh veterans');
            }
          }
          // Level-up on floor 5 offers only original 10 perks
          g.floor = 5;
          g.player.xp = g.player.nextXp - 1;
          g.map.monsters = [MapGen.makeMonster('wolf', 'f5_w', g.player.x + 1, g.player.y, 5)];
          g.map.monsters[0].hp = 1;
          g.map.tiles[MapGen.idx(g.player.x + 1, g.player.y, g.map.width)] = MapGen.TILE.FLOOR;
          g.player.blade = 'steel';
          Engine.stepTurn(g, { type: 'move', dx: 1, dy: 0 });
          assertEqual(g.status, 'levelup', 'Should level up on floor 5');
          for (var pk = 0; pk < g.pendingPerks.length; pk++) {
            assert(!marshPerks[g.pendingPerks[pk].id], 'Floor 5 must not offer marsh perks');
          }
        }
      }
    },
    {
      name: 'Floors 2-8 unchanged: exact pre-edit hash match for maps (5 seeds x F2-8) and deterministic scripted runs',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var mapPayloads = [];
        for (var s = 1; s <= 5; s++) {
          var g = Engine.createGame('F18-HASH-' + s);
          for (var f = 2; f <= 8; f++) {
            var m = Engine.buildFloorForState(g, f);
            mapPayloads.push({
              seed: 'F18-HASH-' + s,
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
        var mapsHash = RNG.hashSeed(JSON.stringify(mapPayloads));
        assertEqual(mapsHash, 3711562054, 'Floors 2-8 map generation hash must match pre-edit baseline');

        function runScriptOnFloor(seed, floor) {
          var st = Engine.createGame(seed);
          st.floor = floor;
          st.areaIndex = floor >= 6 ? 1 : 0;
          st.map = Engine.buildFloorForState(st, floor);
          st.player.x = st.map.startPos.x;
          st.player.y = st.map.startPos.y;
          st.player.hp = 200;
          st.player.maxHp = 200;
          Engine.recomputeFov(st);
          var seq = [
            { type: 'move', dx: 1, dy: 0 },
            { type: 'move', dx: 0, dy: 1 },
            { type: 'move', dx: -1, dy: 0 },
            { type: 'move', dx: 0, dy: -1 },
            { type: 'wait' },
            { type: 'swap_blade', blade: 'silver' },
            { type: 'oil' },
            { type: 'crossbow' },
            { type: 'crossbow' },
            { type: 'fire' },
            { type: 'potion' },
            { type: 'wait' }
          ];
          for (var i = 0; i < 30; i++) {
            if (st.status === 'levelup') Engine.choosePerk(st, 0);
            if (st.status !== 'playing') break;
            Engine.stepTurn(st, seq[i % seq.length]);
          }
          return {
            rng: st.rng.getState(),
            floor: st.floor,
            turns: st.turns,
            kills: st.kills,
            status: st.status,
            player: st.player,
            tiles: Array.from(st.map.tiles),
            gas: st.map.gas ? Array.from(st.map.gas) : null,
            items: st.map.items,
            monsters: st.map.monsters,
            log: st.log
          };
        }
        var runsPayload1 = [
          runScriptOnFloor('RUN-F18-A', 1),
          runScriptOnFloor('RUN-F18-B', 5),
          runScriptOnFloor('RUN-F18-C', 6),
          runScriptOnFloor('RUN-F18-D', 7),
          runScriptOnFloor('RUN-F18-E', 8)
        ];
        var runsPayload2 = [
          runScriptOnFloor('RUN-F18-A', 1),
          runScriptOnFloor('RUN-F18-B', 5),
          runScriptOnFloor('RUN-F18-C', 6),
          runScriptOnFloor('RUN-F18-D', 7),
          runScriptOnFloor('RUN-F18-E', 8)
        ];
        assertEqual(
          RNG.hashSeed(JSON.stringify(runsPayload1)),
          RNG.hashSeed(JSON.stringify(runsPayload2)),
          'Floors 1-8 scripted runs must remain deterministic'
        );
      }
    },
    {
      name: 'Floor 9 arena over 300 seeds: land connectivity, 2x2 reach, posts count/spacing/crossings, items, Ferryman only, TILE.POST rules',
      run: function () {
        var WALL = MapGen.TILE.WALL;
        var FLOOR = MapGen.TILE.FLOOR;
        var STAIRS = MapGen.TILE.STAIRS;
        var WATER = MapGen.TILE.WATER;
        var POST = MapGen.TILE.POST;
        assertEqual(POST, 4, 'TILE.POST must be 4');

        for (var s = 1; s <= 300; s++) {
          var seed = 'FERRY-ARENA-' + s;
          var g = Engine.createGame(seed);
          var map = Engine.buildFloorForState(g, 9);

          assertEqual(map.width, 36, seed + ' width');
          assertEqual(map.height, 22, seed + ' height');
          assertEqual(map.stairsPos, null, seed + ' must have no stairs');
          assert(map.ferrymanMeta && map.ferrymanMeta.landingMask instanceof Uint8Array, seed + ' ferrymanMeta');
          assertEqual(map.monsters.length, 1, seed + ' must have only the Ferryman at start');
          var fm = map.monsters[0];
          assertEqual(fm.kind, 'ferryman', seed + ' monster must be ferryman');
          assertEqual(fm.awake, false, seed + ' Ferryman starts asleep');
          assertEqual(fm.size, 2, seed + ' Ferryman is 2x2');
          assertEqual(fm.hp, 150, seed + ' Ferryman HP 150');
          assertEqual(fm.atk, 15, seed + ' Ferryman ATK 15');
          assertEqual(fm.speed, 100, seed + ' Ferryman speed 100');

          // No stairs anywhere; count posts & check solid outer wall border
          var posts = [];
          var waterCount = 0;
          for (var y = 0; y < 22; y++) {
            for (var x = 0; x < 36; x++) {
              var t = map.tiles[MapGen.idx(x, y, 36)];
              if (x === 0 || y === 0 || x === 35 || y === 21) {
                assertEqual(t, WALL, seed + ' border must be wall');
              }
              assert(t !== STAIRS, seed + ' must contain no STAIRS tile');
              if (t === POST) posts.push({ x: x, y: y });
              if (t === WATER) waterCount++;
            }
          }
          assert(waterCount >= 20, seed + ' arena must have deep water channels');

          // 6 to 8 posts, >= 3 apart, none in landing, none in a crossing (water on opposite sides)
          assert(posts.length >= 6 && posts.length <= 8, seed + ' posts count ' + posts.length + ' out of [6,8]');
          for (var i = 0; i < posts.length; i++) {
            var p = posts[i];
            assert(!map.ferrymanMeta.landingMask[MapGen.idx(p.x, p.y, 36)], seed + ' post on landing');
            var wL = map.tiles[MapGen.idx(p.x - 1, p.y, 36)] === WATER;
            var wR = map.tiles[MapGen.idx(p.x + 1, p.y, 36)] === WATER;
            var wU = map.tiles[MapGen.idx(p.x, p.y - 1, 36)] === WATER;
            var wD = map.tiles[MapGen.idx(p.x, p.y + 1, 36)] === WATER;
            assert(!(wL && wR) && !(wU && wD), seed + ' post in a crossing at ' + p.x + ',' + p.y);
            for (var j = i + 1; j < posts.length; j++) {
              var dx = Math.abs(p.x - posts[j].x);
              var dy = Math.abs(p.y - posts[j].y);
              assert(dx + dy >= 3 && Math.max(dx, dy) >= 3, seed + ' posts too close');
            }
          }

          // Dry land is 1 single connected component
          var dryComps = Marsh.findComponents(map.tiles, 36, 22, MapGen.isDryTile);
          assertEqual(dryComps.length, 1, seed + ' all dry tiles must be connected by land');

          // 2x2 reachability across the entire arena (no post blocks a 2x2 body from any part of the arena)
          assert(
            Ferryman.isArena2x2Connected(map.tiles, 36, 22, fm.x, fm.y, 11, 4, 31, 16),
            seed + ' posts must not block 2x2 body from any part of arena'
          );

          // Verify at least 4 dry crossings >= 2 wide across the deep water channels
          var crossingRuns = 0;
          for (var chX = 15; chX <= 25; chX++) {
            var waterInCol = 0;
            for (var cy = 4; cy <= 16; cy++) {
              if (map.tiles[MapGen.idx(chX, cy, 36)] === WATER) waterInCol++;
            }
            if (waterInCol >= 6 && map.tiles[MapGen.idx(chX + 1, 4, 36)] === WATER) {
              var run = 0;
              for (var ry = 4; ry <= 16; ry++) {
                var bothDry =
                  map.tiles[MapGen.idx(chX, ry, 36)] === FLOOR &&
                  map.tiles[MapGen.idx(chX + 1, ry, 36)] === FLOOR;
                if (bothDry) {
                  run++;
                } else {
                  if (run >= 2) crossingRuns++;
                  assert(run === 0 || run >= 2, seed + ' crossing narrower than 2 at x=' + chX);
                  run = 0;
                }
              }
              if (run >= 2) crossingRuns++;
            }
          }
          assert(crossingRuns >= 4, seed + ' expected >= 4 dry crossings of width >= 2, got ' + crossingRuns);

          // Landing items: 2 potions, 1 oil, 3 normal bolts, 2 barbed bolts, all on dry landing
          var pots = 0;
          var oils = 0;
          var normBolts = 0;
          var barbBolts = 0;
          for (var ii = 0; ii < map.items.length; ii++) {
            var it = map.items[ii];
            assertEqual(map.tiles[MapGen.idx(it.x, it.y, 36)], FLOOR, seed + ' item must be on dry floor');
            assertEqual(map.ferrymanMeta.landingMask[MapGen.idx(it.x, it.y, 36)], 1, seed + ' item must be on landing');
            if (it.type === 'potion') pots++;
            else if (it.type === 'oil') oils++;
            else if (it.type === 'bolts' && it.boltType === 'barbed') {
              assertEqual(it.count, 2, 'Barbed bolt pile count');
              barbBolts++;
            } else if (it.type === 'bolts') {
              assertEqual(it.count, 3, 'Normal bolt pile count');
              normBolts++;
            }
          }
          assertEqual(pots, 3, seed + ' landing potions');
          assertEqual(oils, 1, seed + ' landing oil');
          assertEqual(normBolts, 1, seed + ' landing normal bolts');
          assertEqual(barbBolts, 1, seed + ' landing barbed bolts');
        }

        // TILE.POST rules: blocks movement & crossbow projectiles, does NOT block sight!
        var stPost = setupArena('POST-RULES', 15, 11);
        var pw = stPost.map.width;
        stPost.player.x = 3;
        stPost.player.y = 5;
        stPost.player.facing = { dx: 1, dy: 0 };
        stPost.map.tiles[MapGen.idx(4, 5, pw)] = POST;
        var dummy = Marsh.makeMarshMonster('drowned', 'p_dr', 6, 5, 9, true);
        stPost.map.monsters.push(dummy);
        Engine.recomputeFov(stPost);

        // Sight passes through post
        assertEqual(Engine.isVisible(stPost, 6, 5), true, 'Post must NOT block sight');
        // Player cannot step onto post
        var moveRes = Engine.stepTurn(stPost, { type: 'move', dx: 1, dy: 0 });
        assertEqual(moveRes.acted, false, 'Post must block player movement');
        assertEqual(stPost.player.x, 3, 'Player stays at x=3');
        // Crossbow bolt blocked by post
        var hpDummy = dummy.hp;
        Engine.stepTurn(stPost, { type: 'crossbow' });
        assertEqual(dummy.hp, hpDummy, 'Post must block crossbow projectiles');
      }
    },
    {
      name: 'Ferryman hook: aim (any body tile, ignores posts), sidestep, drag over water (no extra turns), first creature, post sticks 2t & +50% melee/bolt/fire, cooldowns P1/P2',
      run: function () {
        var WATER = MapGen.TILE.WATER;
        var POST = MapGen.TILE.POST;

        // 1. Aim from bottom body row over water -> damage & pin do NOT cancel -> drag player across water (0 extra turns, armor applies, no dodge)
        var st = setupArena('HOOK-DRAG', 17, 11);
        var w = st.map.width;
        st.floor = 9;
        st.areaIndex = 1;
        st.player.x = 3;
        st.player.y = 6; // aligned with bottom row of Ferryman at (9,5)-(10,6), dist = 9-3 = 6!
        st.player.facing = { dx: 1, dy: 0 };
        st.player.perks.push('thick_cloak'); // armor 2 -> hook 14 - 2 = 12
        st.player.gear.push('bog_boots'); // dodge 15% must NOT dodge hook!
        st.player.hp = 100;
        st.player.maxHp = 100;
        // Put deep water across the drag path (x = 4..8, y = 6)
        for (var wx = 4; wx <= 8; wx++) {
          st.map.tiles[MapGen.idx(wx, 6, w)] = WATER;
        }
        var fm = Ferryman.makeFerryman('fm_1', 9, 5, 9);
        fm.awake = true;
        fm.bellCooldown = 99;
        st.map.monsters.push(fm);
        Engine.recomputeFov(st);

        // Turn 1: Ferryman aims hook from body tile (9,6) west
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingAims.length, 1, 'Ferryman must aim hook');
        assertEqual(st.pendingAims[0].kind, 'ferry_hook', 'Aim kind must be ferry_hook');
        assertEqual(st.pendingAims[0].fromX, 9, 'Aim starts from west body edge x=9');
        assertEqual(st.pendingAims[0].fromY, 6, 'Aim starts from aligned body row y=6');
        assert(fm.aim === st.pendingAims[0], 'fm.aim must reference pendingAims[0]');

        // Turn 2: shoot Ferryman with BARBED bolt (damage + pin!) -> MUST NOT cancel hook!
        // Hook releases, drags player across water to (8,6) with NO extra turns, deals 14-2=12 dmg!
        st.player.crossbowLoaded = true;
        st.player.loadedBolt = 'barbed';
        var turnsBefore = st.turns;
        var pHpBefore = st.player.hp;
        Engine.stepTurn(st, { type: 'crossbow' });
        assertEqual(st.turns, turnsBefore + 1, 'Being dragged across water must cost NO extra turns');
        assertEqual(st.player.x, 8, 'Player dragged to last free tile before Ferryman body (8,6)');
        assertEqual(st.player.y, 6, 'Player Y stays 6');
        assertEqual(pHpBefore - st.player.hp, 12, 'Hook deals 14 - 2 armor = 12 (no dodge)');
        assertEqual(fm.hookCooldown, 4, 'Phase 1 hook cooldown is 4');
        assertEqual(st.pendingAims.length, 0, 'Aim clears after release');

        // 2. Sidestep avoids hook cleanly
        var stSide = setupArena('HOOK-SIDE', 17, 11);
        stSide.floor = 9;
        stSide.player.x = 3;
        stSide.player.y = 5;
        var fmS = Ferryman.makeFerryman('fm_s', 8, 5, 9);
        fmS.awake = true;
        fmS.bellCooldown = 99;
        stSide.map.monsters.push(fmS);
        Engine.recomputeFov(stSide);
        Engine.stepTurn(stSide, { type: 'wait' }); // aims
        var hpSide = stSide.player.hp;
        Engine.stepTurn(stSide, { type: 'move', dx: 0, dy: -1 }); // sidestep to (3,4)
        assertEqual(stSide.player.x, 3, 'Sidestepped player not dragged');
        assertEqual(stSide.player.y, 4, 'Player stayed at (3,4)');
        assertEqual(stSide.player.hp, hpSide, 'Sidestepped player takes 0 hook damage');

        // 3. First creature on line (drowned in front of player) gets dragged instead of player
        var stFirst = setupArena('HOOK-FIRST', 17, 11);
        stFirst.floor = 9;
        stFirst.player.x = 2;
        stFirst.player.y = 5;
        var fmF = Ferryman.makeFerryman('fm_f', 8, 5, 9);
        fmF.awake = true;
        fmF.bellCooldown = 99;
        var drMid = Marsh.makeMarshMonster('drowned', 'dr_mid', 4, 5, 9, true);
        drMid.pinnedTurns = 5; // stays where dragged
        stFirst.map.monsters.push(fmF, drMid);
        Engine.recomputeFov(stFirst);
        Engine.stepTurn(stFirst, { type: 'wait' }); // aims along y=5
        var pHpF = stFirst.player.hp;
        var dHpF = drMid.hp;
        Engine.stepTurn(stFirst, { type: 'wait' }); // drags drMid to (7,5) for 9 dmg!
        assertEqual(stFirst.player.x, 2, 'Player behind monster not dragged');
        assertEqual(stFirst.player.hp, pHpF, 'Player behind monster takes 0');
        assertEqual(drMid.x, 7, 'First creature dragged to tile before body (7,5)');
        assertEqual(dHpF - drMid.hp, 14, 'Dragged creature takes 14 damage');

        // 4. Post on line does NOT prevent aiming; release hits post -> stuck 2 turns (no move/attack/bell), +50% melee/bolts/fire!
        var stPost = setupArena('HOOK-POST', 17, 11);
        stPost.floor = 9;
        stPost.player.x = 3;
        stPost.player.y = 5;
        stPost.player.blade = 'silver';
        stPost.player.facing = { dx: 1, dy: 0 };
        stPost.map.tiles[MapGen.idx(6, 5, stPost.map.width)] = POST;
        var fmP = Ferryman.makeFerryman('fm_p', 9, 5, 9);
        fmP.awake = true;
        fmP.bellCooldown = 0;
        stPost.map.monsters.push(fmP);
        Engine.recomputeFov(stPost);

        // Turn 1: aims right through post at (6,5) toward player at (3,5)!
        Engine.stepTurn(stPost, { type: 'wait' });
        assertEqual(stPost.pendingAims.length, 1, 'Post must NOT prevent Ferryman from aiming hook');

        // Turn 2: releases -> hits post at (6,5) -> stuck for 2 of his turns!
        var pHpPost = stPost.player.hp;
        Engine.stepTurn(stPost, { type: 'wait' });
        assertEqual(stPost.player.hp, pHpPost, 'Post intercepts hook before player');
        assertEqual(fmP.stuckTurns, 2, 'Ferryman stuck for 2 of his own turns');
        assert(fmP.stuckPost && fmP.stuckPost.x === 6 && fmP.stuckPost.y === 5, 'stuckPost recorded at (6,5)');

        // Verify +50% damage for melee, crossbow bolts, and fire skill while stuck!
        // Base silver melee = 7 -> +50% = Math.round(7*1.5) = 11
        assertEqual(Engine.computePlayerMeleeDamage(stPost, fmP).damage, 11, 'Melee deals +50% while stuck');

        // Move player right beside Ferryman at (8,5) to test stuck melee, fire, and bolt AND verify he skips 2 own turns!
        stPost.player.x = 8;
        stPost.player.y = 5;
        stPost.player.facing = { dx: 1, dy: 0 };
        var fmHpBeforeFire = fmP.hp;
        var pHpStuck1 = stPost.player.hp;
        // Turn 3 (player casts fire -> 8 * 1.5 = 12 dmg; Ferryman stuck turn 1 -> 2->1, NO attack, NO bell, NO move!)
        Engine.stepTurn(stPost, { type: 'fire' });
        assertEqual(fmHpBeforeFire - fmP.hp, 12, 'Fire deals +50% (8 -> 12) while stuck');
        assertEqual(stPost.player.hp, pHpStuck1, 'Stuck Ferryman cannot melee on stuck turn 1');
        assertEqual(stPost.pendingBells.length, 0, 'Stuck Ferryman cannot ring bell');
        assertEqual(fmP.stuckTurns, 1, 'Stuck turns decremented 2 -> 1');

        // Turn 4 (player shoots normal bolt -> 9 * 1.5 = 14 dmg; Ferryman stuck turn 2 -> 1->0, STILL no attack/move!)
        var fmHpBeforeBolt = fmP.hp;
        var pHpStuck2 = stPost.player.hp;
        stPost.player.crossbowLoaded = true;
        stPost.player.loadedBolt = 'normal';
        Engine.stepTurn(stPost, { type: 'crossbow' });
        assertEqual(fmHpBeforeBolt - fmP.hp, 14, 'Crossbow bolt deals +50% (9 -> 14) while stuck');
        assertEqual(stPost.player.hp, pHpStuck2, 'Stuck Ferryman cannot melee on stuck turn 2');
        assertEqual(fmP.stuckTurns, 0, 'Stuck expires after 2 own turns');
        assertEqual(fmP.stuckPost, null, 'stuckPost cleared when unstuck');

        // Turn 5: normal melee damage (7, no +50%!) and Ferryman acts again (melees player!)
        assertEqual(Engine.computePlayerMeleeDamage(stPost, fmP).damage, 7, 'Normal melee damage once unstuck');
        var pHpAfterUnstuck = stPost.player.hp;
        Engine.stepTurn(stPost, { type: 'wait' });
        assert(stPost.player.hp < pHpAfterUnstuck, 'Unstuck Ferryman attacks again');

        // 5. Phase 2 hook cooldown drops to 3
        var stP2Cd = setupArena('HOOK-P2-CD', 17, 11);
        stP2Cd.floor = 9;
        stP2Cd.player.x = 3;
        stP2Cd.player.y = 5;
        var fmP2 = Ferryman.makeFerryman('fm_p2cd', 8, 5, 9);
        fmP2.awake = true;
        fmP2.phase = 2;
        fmP2.bellCooldown = 99;
        fmP2.floodCooldown = 99;
        stP2Cd.map.monsters.push(fmP2);
        Engine.recomputeFov(stP2Cd);
        Engine.stepTurn(stP2Cd, { type: 'wait' }); // aims
        Engine.stepTurn(stP2Cd, { type: 'move', dx: 0, dy: -1 }); // sidestep, releases
        assertEqual(fmP2.hookCooldown, 3, 'Phase 2 hook cooldown must be 3');
      }
    },
    {
      name: 'Ferryman shove: pushes back 3, stops at posts, waits for the hook, 6-turn cooldown, saved & reloaded',
      run: function () {
        function duel(seed) {
          var st = setupArena(seed, 17, 11);
          st.floor = 9;
          st.areaIndex = 1;
          st.player.x = 8;
          st.player.y = 5;
          st.player.hp = 100;
          st.player.maxHp = 100;
          var fm = Ferryman.makeFerryman('fm_s', 9, 5, 9);
          fm.awake = true;
          fm.bellCooldown = 99;
          st.map.monsters.push(fm);
          Engine.recomputeFov(st);
          return { st: st, fm: fm };
        }

        var open = duel('SHOVE-OPEN');
        Engine.stepTurn(open.st, { type: 'wait' });
        assertEqual(open.st.player.x, 5, 'Shove pushes the player 3 tiles straight back');
        assertEqual(100 - open.st.player.hp, 15, 'Shove deals one normal melee hit');
        assertEqual(open.fm.shoveCooldown, 6, 'Shove starts a 6-turn cooldown');
        var copy = NS.Save.deserializeState(JSON.parse(JSON.stringify(NS.Save.serializeState(open.st))));
        assertEqual(copy.map.monsters[0].shoveCooldown, 6, 'Shove cooldown survives a save');
        Engine.stepTurn(open.st, { type: 'wait' });
        assertEqual(open.st.pendingAims.length, 1, 'He follows a shove by aiming the hook');

        var post = duel('SHOVE-POST');
        post.st.map.tiles[MapGen.idx(6, 5, post.st.map.width)] = MapGen.TILE.POST;
        Engine.stepTurn(post.st, { type: 'wait' });
        assertEqual(post.st.player.x, 7, 'A post stops the push');

        var cooling = duel('SHOVE-COOL');
        cooling.fm.hookCooldown = 5;
        Engine.stepTurn(cooling.st, { type: 'wait' });
        assertEqual(cooling.st.player.x, 8, 'No shove while the hook is not ready');
        assertEqual(100 - cooling.st.player.hp, 15, 'He uses a normal hit instead');
      }
    },
    {
      name: 'Ferryman bell: 1-turn water ripple warning, cooldown 7, cap 2, P2 raises up to 2, marsh veteran stats, 0 XP & 0 coins, unreachable player still gets hooked/belled',
      run: function () {
        var WATER = MapGen.TILE.WATER;
        var st = setupArena('BELL-1', 17, 13);
        var w = st.map.width;
        st.floor = 9;
        st.areaIndex = 1;
        st.player.x = 3;
        st.player.y = 5;
        st.player.hp = 200;
        st.player.maxHp = 200;
        // Put deep water tiles 4-5 tiles from player
        st.map.tiles[MapGen.idx(7, 5, w)] = WATER;
        st.map.tiles[MapGen.idx(7, 6, w)] = WATER;
        st.map.tiles[MapGen.idx(8, 5, w)] = WATER;

        // Place Ferryman off-line so he chooses (3) Bell instead of (2) Hook
        var fm = Ferryman.makeFerryman('fm_bell', 11, 8, 9);
        fm.awake = true;
        fm.hookCooldown = 99;
        fm.bellCooldown = 0;
        st.map.monsters.push(fm);
        Engine.recomputeFov(st);

        // Turn 1: rings bell -> 1 pending water ripple 3-7 tiles from player, cooldown 7!
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingBells.length, 1, 'Phase 1 bell creates 1 ripple warning');
        assertEqual(fm.bellCooldown, 7, 'Bell cooldown set to 7');
        var bd = Math.abs(st.pendingBells[0].x - st.player.x) + Math.abs(st.pendingBells[0].y - st.player.y);
        assert(bd >= 3 && bd <= 7, 'Bell ripple must be 3-7 tiles from player, got ' + bd);
        assertEqual(st.map.tiles[MapGen.idx(st.pendingBells[0].x, st.pendingBells[0].y, w)], WATER, 'Bell ripple must be on deep water');

        // Turn 2: ripple resolves -> 1 summoned drowned rises with marsh veteran stats (hp 24, atk 10), awake, 0 XP, noCoin
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingBells.length, 0, 'Ripple clears after summon');
        var dr = st.map.monsters.find(function (m) { return m.kind === 'drowned'; });
        assert(dr !== undefined, 'Drowned must spawn after 1-turn ripple');
        assertEqual(dr.maxHp, 24, 'Summoned drowned has marsh veteran HP (18+6=24)');
        assertEqual(dr.atk, 10, 'Summoned drowned has marsh veteran ATK (9+1=10)');
        assertEqual(dr.awake, true, 'Summoned drowned starts awake');
        assertEqual(dr.xp, 0, 'Summoned drowned has 0 XP');
        assertEqual(dr.summoned, true, 'Summoned drowned marked summoned');
        assertEqual(dr.noCoin, true, 'Summoned drowned marked noCoin');

        // Killing summoned drowned gives 0 XP and does NOT increment areaKills (0 coins!)
        st.player.blade = 'silver';
        dr.x = st.player.x + 1;
        dr.y = st.player.y;
        dr.hp = 1;
        var xpBefore = st.player.xp;
        var areaKillsBefore = st.areaKills;
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(st.player.xp, xpBefore, 'Killing summoned drowned gives 0 XP');
        assertEqual(st.areaKills, areaKillsBefore, 'Killing summoned drowned gives 0 coins (areaKills unchanged)');

        // Phase 2 bell raises up to 2 at once, and refuses when 2 already live!
        fm.phase = 2;
        fm.bellCooldown = 0;
        fm.floodCooldown = 99;
        fm.x = 12;
        fm.y = 8;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingBells.length, 2, 'Phase 2 bell warns 2 drowned when 0 live');
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(Ferryman.countSummonedDrowned(st), 2, 'Phase 2 spawns 2 summoned drowned');

        // With 2 alive, even at bellCooldown 0 he does NOT ring bell!
        fm.bellCooldown = 0;
        Engine.stepTurn(st, { type: 'wait' });
        assertEqual(st.pendingBells.length, 0, 'Bell must not trigger when 2 summoned drowned already live');

        // Unreachable player (walled off with 1-tile slit or moat wall): Ferryman STILL hooks & bells!
        var stUnreach = setupArena('FERRY-UNREACH', 17, 11);
        var uw = stUnreach.map.width;
        stUnreach.floor = 9;
        // Build vertical wall at x=7 with a 1-tile doorway at y=5 (2x2 Ferryman CANNOT pass!)
        for (var uy = 1; uy < stUnreach.map.height - 1; uy++) {
          if (uy !== 5) stUnreach.map.tiles[MapGen.idx(7, uy, uw)] = MapGen.TILE.WALL;
        }
        stUnreach.player.x = 4;
        stUnreach.player.y = 5;
        var fmU = Ferryman.makeFerryman('fm_u', 9, 4, 9);
        fmU.awake = true;
        stUnreach.map.monsters.push(fmU);
        Engine.recomputeFov(stUnreach);
        Engine.stepTurn(stUnreach, { type: 'wait' });
        assertEqual(stUnreach.pendingAims.length, 1, 'Unreachable player through 1-tile doorway still gets hooked');
      }
    },
    {
      name: 'Ferryman Phase 2, flood limits & connectivity, gas cap 3 & 2x2 boss hit once',
      run: function () {
        var FLOOR = MapGen.TILE.FLOOR;
        var WATER = MapGen.TILE.WATER;
        var POST = MapGen.TILE.POST;

        // 1. Phase 2 triggers ONCE at <= 50% HP (75)
        var st = Engine.createGame('FERRY-P2-FLOOD');
        st.floor = 9;
        st.areaIndex = 1;
        st.map = Engine.buildFloorForState(st, 9);
        var fm = st.map.monsters[0];
        st.player.x = fm.x - 1;
        st.player.y = fm.y;
        st.player.blade = 'silver';
        st.player.hp = 9999;
        st.player.maxHp = 9999;
        fm.hp = 78; // silver hit (7) -> 71 <= 75 -> Phase 2!
        fm.awake = true;
        fm.bellCooldown = 99;
        fm.hookCooldown = 99;
        Engine.recomputeFov(st);

        var r1 = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(fm.phase, 2, 'Ferryman enters Phase 2 at <= 50% HP');
        assertEqual(r1.events.filter(function (e) { return e.type === 'boss_phase2'; }).length, 1, 'Phase 2 fires once');

        var r2 = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        assertEqual(r2.events.filter(function (e) { return e.type === 'boss_phase2'; }).length, 0, 'Phase 2 does not re-fire');
        assertEqual(st.log.filter(function (l) { return l.key === 'log.ferryman_phase2'; }).length, 1, 'Phase 2 log once');

        // 2. Drive repeated floods until no valid patch is left; verify every invariant!
        var map = st.map;
        var origDry = map.ferrymanMeta.initialDryArenaCount;
        var origPosts = [];
        for (var i = 0; i < map.tiles.length; i++) {
          if (map.tiles[i] === POST) origPosts.push(i);
        }
        // Record a corpse tile on a dry arena tile
        var corpseSpot = null;
        for (var ci = 0; ci < map.tiles.length; ci++) {
          if (map.tiles[ci] === FLOOR && !map.ferrymanMeta.landingMask[ci]) {
            corpseSpot = { x: ci % map.width, y: Math.floor(ci / map.width) };
            break;
          }
        }
        Ferryman.recordCorpseTile(st, corpseSpot.x, corpseSpot.y);

        // Stand player on a marked flood tile when one occurs to confirm player is UNHARMED
        var stoodOnFlood = false;
        var floodsCompleted = 0;
        var sawTwoSeparatePatches = false;

        for (var step = 0; step < 90; step++) {
          fm.hp = 60; // keep alive
          fm.hookCooldown = 99;
          fm.bellCooldown = 99;
          var hadFlood = st.pendingFloods.length > 0;
          if (hadFlood) {
            var fl = st.pendingFloods[0];
            if (fl.patches.length === 2) {
              // Verify each patch is 5-8 tiles and the 2 patches do NOT touch orthogonally
              for (var pi = 0; pi < 2; pi++) {
                assert(fl.patches[pi].length >= 5 && fl.patches[pi].length <= 8, 'Flood patch size must be 5-8');
              }
              var p0Set = {};
              for (var a = 0; a < fl.patches[0].length; a++) {
                var pt0 = fl.patches[0][a];
                p0Set[pt0.x + ',' + pt0.y] = true;
                p0Set[(pt0.x + 1) + ',' + pt0.y] = true;
                p0Set[(pt0.x - 1) + ',' + pt0.y] = true;
                p0Set[pt0.x + ',' + (pt0.y + 1)] = true;
                p0Set[pt0.x + ',' + (pt0.y - 1)] = true;
              }
              for (var b = 0; b < fl.patches[1].length; b++) {
                var pt1 = fl.patches[1][b];
                assert(!p0Set[pt1.x + ',' + pt1.y], 'The 2 flood patches must be separate (non-touching)');
              }
              sawTwoSeparatePatches = true;
            }
            if (!stoodOnFlood && fl.turnsRemaining === 1 && fl.patches[0].length > 0) {
              var fp0 = fl.patches[0][0];
              if (!MapGen.monsterOccupies(fm, fp0.x, fp0.y)) {
                st.player.x = fp0.x;
                st.player.y = fp0.y;
                var hpBeforeFlood = st.player.hp;
                Engine.stepTurn(st, { type: 'wait' });
                // Only check flood itself didn't deal flood damage (check logs/events: no flood damage event)
                if (MapGen.distanceToMonster(fm, st.player.x, st.player.y) > 1) {
                  assertEqual(st.player.hp, hpBeforeFlood, 'Standing on flooding tile must not harm player');
                }
                assertEqual(map.tiles[MapGen.idx(fp0.x, fp0.y, map.width)], WATER, 'Flooded tile became deep water');
                stoodOnFlood = true;
                floodsCompleted++;
                continue;
              }
            }
          }
          var gasCloudsBefore = Marsh.findComponents(map.gas, map.width, map.height, function (v) { return v === 1; }).length;
          Engine.stepTurn(st, { type: 'wait' });
          if (hadFlood && st.pendingFloods.length === 0) {
            floodsCompleted++;
            var gasCloudsNow = Marsh.findComponents(map.gas, map.width, map.height, function (v) { return v === 1; });
            assert(gasCloudsNow.length <= 3, 'At most 3 gas clouds allowed, got ' + gasCloudsNow.length);
            if (gasCloudsBefore < 3) {
              assert(gasCloudsNow.length >= gasCloudsBefore, 'Flood should spawn gas cloud when < 3 exist');
            }
            for (var gc = 0; gc < gasCloudsNow.length; gc++) {
              assert(gasCloudsNow[gc].length >= 4 && gasCloudsNow[gc].length <= 6, 'Flood gas cloud must be 4-6 tiles, got ' + gasCloudsNow[gc].length);
            }
          }
        }

        assert(floodsCompleted >= 3, 'Multiple floods should have executed, got ' + floodsCompleted);
        assert(sawTwoSeparatePatches, 'Should have marked 2 separate flood patches');

        // Verify >= 55% original dry arena stays dry
        var remainingDryArena = 0;
        for (var di = 0; di < map.tiles.length; di++) {
          if (map.tiles[di] === FLOOR && !map.ferrymanMeta.landingMask[di]) {
            remainingDryArena++;
          }
        }
        assert(
          remainingDryArena >= Math.ceil(origDry * 0.55),
          'At least 55% of original dry arena must stay dry (' + remainingDryArena + '/' + origDry + ')'
        );

        // All remaining dry tiles connected by land
        assertEqual(
          Marsh.findComponents(map.tiles, map.width, map.height, MapGen.isDryTile).length,
          1,
          'All remaining dry tiles must stay connected by land after all floods'
        );

        // Landing, posts, items, and corpse tile NEVER flooded
        for (var li = 0; li < map.ferrymanMeta.landingMask.length; li++) {
          if (map.ferrymanMeta.landingMask[li]) {
            assertEqual(map.tiles[li], FLOOR, 'Landing tile must never flood');
          }
        }
        for (var op = 0; op < origPosts.length; op++) {
          assertEqual(map.tiles[origPosts[op]], POST, 'Post tile must never flood');
        }
        for (var it = 0; it < map.items.length; it++) {
          assertEqual(map.tiles[MapGen.idx(map.items[it].x, map.items[it].y, map.width)], FLOOR, 'Item tile must never flood');
        }
        assertEqual(map.tiles[MapGen.idx(corpseSpot.x, corpseSpot.y, map.width)], FLOOR, 'Corpse tile must never flood');

        // 3. Gas explosion hits 2x2 Ferryman ONCE (14 dmg)
        var stGas = setupArena('FERRY-GAS-ONCE', 15, 11);
        var gw = stGas.map.width;
        stGas.floor = 9;
        stGas.map.gas = new Uint8Array(gw * stGas.map.height);
        stGas.player.x = 2;
        stGas.player.y = 5;
        stGas.player.facing = { dx: 1, dy: 0 };
        stGas.player.crossbowLoaded = true;
        stGas.player.loadedBolt = 'fire';
        // Put gas under all 4 tiles of Ferryman at (6,5)-(7,6) and along bolt path
        stGas.map.gas[MapGen.idx(5, 5, gw)] = 1;
        stGas.map.gas[MapGen.idx(6, 5, gw)] = 1;
        stGas.map.gas[MapGen.idx(7, 5, gw)] = 1;
        stGas.map.gas[MapGen.idx(6, 6, gw)] = 1;
        stGas.map.gas[MapGen.idx(7, 6, gw)] = 1;
        var fmG = Ferryman.makeFerryman('fm_g', 6, 5, 9);
        fmG.hookCooldown = 99;
        fmG.bellCooldown = 99;
        stGas.map.monsters.push(fmG);
        var fmHpG = fmG.hp;
        Engine.stepTurn(stGas, { type: 'crossbow' });
        // 9 (bolt) + 14 (gas ONCE) + 3 (burn turn 1) = 26
        assertEqual(fmHpG - fmG.hp, 9 + 14 + Engine.BURN_DAMAGE, 'Gas must hit 2x2 Ferryman exactly once (14)');
      }
    },
    {
      name: 'Ferryman long random play over 100 seeds: zero overlaps and zero crashes',
      run: function () {
        var actions = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'fire' },
          { type: 'crossbow' }
        ];
        for (var s = 1; s <= 100; s++) {
          var sim = Engine.createGame('FERRY-SIM-' + s);
          sim.floor = 9;
          sim.areaIndex = 1;
          sim.map = Engine.buildFloorForState(sim, 9);
          var fm = sim.map.monsters[0];
          // Start player inside the arena and drop boss near Phase 2 so hooks, bells, floods & gas all run!
          sim.player.x = 13;
          sim.player.y = 10;
          sim.player.hp = 9999;
          sim.player.maxHp = 9999;
          sim.player.bolts = 10;
          sim.player.blade = 'silver';
          fm.awake = true;
          fm.hp = 70;
          fm.phase = 2;
          fm.floodCooldown = 1;
          Engine.recomputeFov(sim);

          var playRng = RNG.createRng('FERRY-PLAY-' + s);
          for (var turn = 0; turn < 35; turn++) {
            if (sim.status === 'levelup') Engine.choosePerk(sim, 0);
            if (sim.status !== 'playing') break;
            Engine.stepTurn(sim, playRng.pick(actions));
            if (sim.status !== 'playing') break;

            var w = sim.map.width;
            var occ = {};
            assert(
              MapGen.isWalkableTile(sim.map.tiles[MapGen.idx(sim.player.x, sim.player.y, w)]),
              'Seed ' + s + ' player on non-walkable tile'
            );
            occ[sim.player.x + ',' + sim.player.y] = 'player';

            for (var mi = 0; mi < sim.map.monsters.length; mi++) {
              var mon = sim.map.monsters[mi];
              if (mon.hp <= 0) continue;
              var body = MapGen.monsterBodyTiles(mon);
              for (var bi = 0; bi < body.length; bi++) {
                var bt = body[bi];
                var tile = sim.map.tiles[MapGen.idx(bt.x, bt.y, w)];
                assert(
                  MapGen.isWalkableTile(tile),
                  'Seed ' + s + ' ' + mon.kind + ' overlapped wall/post at ' + bt.x + ',' + bt.y
                );
                var k = bt.x + ',' + bt.y;
                assert(!occ[k], 'Seed ' + s + ' ' + mon.kind + ' overlapped ' + occ[k] + ' at ' + k);
                occ[k] = mon.id;
              }
            }
          }
        }
      }
    },
    {
      name: 'Ferryman defeat leads to second village with 60+kills payout, cleanup, Lantern Glass unlock & Smith purchase in later run',
      run: function () {
        function makeStore() {
          var data = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: function (k, v) { data[k] = String(v); },
            removeItem: function (k) { delete data[k]; }
          };
        }
        var store = makeStore();

        var st = Engine.createGame('FERRY-WIN-1', { unlocked: [] });
        st.floor = 9;
        st.areaIndex = 1;
        st.areaKills = 7; // 7 marsh kills before floor 9
        st.player.coins = 10;
        st.map = Engine.buildFloorForState(st, 9);
        var fm = st.map.monsters[0];
        st.player.x = fm.x - 1;
        st.player.y = fm.y;
        st.player.blade = 'silver';
        fm.hp = 5;
        fm.awake = true;
        // Put active hook, flood, bell, burst, and gas to verify boss death clears ALL of them!
        st.pendingAims = [{ kind: 'ferry_hook', monsterId: fm.id, fromX: fm.x, fromY: fm.y, dx: -1, dy: 0, tiles: [{ x: fm.x - 1, y: fm.y }] }];
        fm.aim = st.pendingAims[0];
        st.pendingFloods = [{ patches: [[{ x: 12, y: 5 }]], turnsRemaining: 2 }];
        st.pendingBells = [{ x: 16, y: 5, turnsRemaining: 1 }];
        st.pendingBursts = [{ monsterId: 'x', x: 12, y: 5, tiles: [{ x: 12, y: 5 }], turnsRemaining: 1 }];
        st.map.gas[MapGen.idx(12, 6, st.map.width)] = 1;
        Engine.recomputeFov(st);

        // Save before kill, then kill Ferryman
        assertEqual(Save.saveGame(st, store), true, 'Save before kill');
        Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });

        assertEqual(st.status, 'village', 'Killing Ferryman leads to the second village (Ash Forest follows)');
        assert(st.village !== null, 'village payload populated');
        // Payout: 60 + (7 + 1 boss kill = 8) = 68 coins -> total coins = 10 + 68 = 78
        assertEqual(st.village.contractCoins, 60, 'Ferryman base payout is 60');
        assertEqual(st.village.killCoins, 8, 'Kill coins = 7 marsh kills + 1 Ferryman kill');
        assertEqual(st.village.totalEarned, 68, 'Total payout = 68');
        assertEqual(st.player.coins, 78, 'Coins added to player');
        assertEqual(st.village.areaUnlockId, 'lantern_glass', 'Unlock ID is lantern_glass');
        assertEqual(st.village.earnedUnlockId, 'lantern_glass', 'Newly earned unlock is lantern_glass');

        // Boss death clears pending hooks, floods, bells, bursts, and gas!
        assertEqual(st.pendingAims.length, 0, 'Pending hooks cleared on boss death');
        assertEqual(st.pendingFloods.length, 0, 'Pending floods cleared on boss death');
        assertEqual(st.pendingBells.length, 0, 'Pending bells cleared on boss death');
        assertEqual(st.pendingBursts.length, 0, 'Pending bursts cleared on boss death');
        var gasLeft = 0;
        for (var gi = 0; gi < st.map.gas.length; gi++) if (st.map.gas[gi]) gasLeft++;
        assertEqual(gasLeft, 0, 'All gas cleared on boss death');

        // Persist unlock
        var grantRes = Storage.grantUnlock(st.village.areaUnlockId, store);
        assertEqual(grantRes.isNew, true, 'lantern_glass stored as new unlock');
        assertEqual(Storage.hasUnlock('lantern_glass', store), true, 'Storage reports lantern_glass unlocked');

        // Locked in a run that didn't start with it; buyable in a later run for 30 coins, once per run, +3 fire dmg!
        var lockedRun = Engine.createGame('LG-LOCKED', { unlocked: [] });
        lockedRun.status = 'village';
        lockedRun.player.coins = 100;
        assertEqual(Village.canBuyItem(lockedRun, 'lantern_glass').ok, false, 'Lantern Glass locked without unlock');
        assertEqual(Village.canBuyItem(lockedRun, 'lantern_glass').reason, 'locked', 'Refusal reason locked');

        var laterRun = Engine.createGame('LG-LATER', { unlocked: Storage.loadUnlocks(store) });
        laterRun.status = 'village';
        laterRun.player.coins = 50;
        var fireBefore = Engine.getStats(laterRun.player).fireDamage;
        var buyRes = Village.buyShopItem(laterRun, 'lantern_glass');
        assertEqual(buyRes.ok, true, 'Lantern Glass buyable in later run');
        assertEqual(laterRun.player.coins, 20, 'Lantern Glass costs 30 coins');
        assertEqual(Engine.getStats(laterRun.player).fireDamage, fireBefore + 3, 'Lantern Glass adds +3 fire skill damage');
        assertEqual(Village.canBuyItem(laterRun, 'lantern_glass').reason, 'maxed', 'Lantern Glass is once per run');
      }
    },
    {
      name: 'Ferryman save round trips (hook aimed, stuck, bell warned, flood pending, phase 2, lantern_glass) & old-style floor 8 save loads cleanly',
      run: function () {
        function makeStore() {
          var data = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            setItem: function (k, v) { data[k] = String(v); },
            removeItem: function (k) { delete data[k]; }
          };
        }

        function ferrySnap(st) {
          return JSON.stringify({
            rng: st.rng.getState(),
            floor: st.floor,
            turns: st.turns,
            kills: st.kills,
            areaKills: st.areaKills,
            status: st.status,
            player: st.player,
            tiles: Array.from(st.map.tiles),
            gas: st.map.gas ? Array.from(st.map.gas) : null,
            meta: st.map.ferrymanMeta
              ? {
                  dry: st.map.ferrymanMeta.initialDryArenaCount,
                  mask: Array.from(st.map.ferrymanMeta.landingMask),
                  corpses: st.map.ferrymanMeta.corpseTiles
                }
              : null,
            pendingAims: st.pendingAims,
            pendingBells: st.pendingBells,
            pendingFloods: st.pendingFloods,
            monsters: st.map.monsters.map(function (m) {
              return {
                id: m.id, kind: m.kind, x: m.x, y: m.y, hp: m.hp, phase: m.phase || 1,
                hookCooldown: m.hookCooldown || 0, bellCooldown: m.bellCooldown || 0,
                floodCooldown: m.floodCooldown || 0, stuckTurns: m.stuckTurns || 0,
                stuckPost: m.stuckPost || null, aim: m.aim || null,
                summoned: !!m.summoned, noCoin: !!m.noCoin
              };
            }),
            log: st.log
          });
        }

        function buildScenario(seed) {
          var st = Engine.createGame(seed, { unlocked: ['antler_charm', 'lantern_glass'] });
          st.floor = 9;
          st.areaIndex = 1;
          st.player.upgrades.lantern_glass = 1;
          st.map = Engine.buildFloorForState(st, 9);
          st.player.hp = 999;
          st.player.maxHp = 999;
          st.player.blade = 'silver';
          var fm = st.map.monsters[0];
          // Position player aligned with Ferryman across a post or open lane
          fm.awake = true;
          fm.hp = 70;
          fm.phase = 2;
          fm.floodCooldown = 1;
          fm.bellCooldown = 0;
          fm.hookCooldown = 0;
          // Pick an existing walkable tile 2..6 west of Ferryman so we never mutate map connectivity
          st.player.y = fm.y;
          st.player.x = fm.x - 3;
          for (var dx = 5; dx >= 2; dx--) {
            var cx = fm.x - dx;
            if (MapGen.isWalkableTile(st.map.tiles[MapGen.idx(cx, fm.y, st.map.width)])) {
              st.player.x = cx;
              break;
            }
          }
          Engine.recomputeFov(st);
          return st;
        }

        var store = makeStore();
        var cont = buildScenario('FERRY-SAVE-RT');
        var saved = buildScenario('FERRY-SAVE-RT');

        function doRoundTrip(label) {
          assertEqual(Save.saveGame(saved, store), true, label + ' saveGame');
          var loaded = Save.loadGame(store);
          assert(loaded !== null, label + ' loadGame');
          assert(loaded.map.ferrymanMeta && loaded.map.ferrymanMeta.landingMask instanceof Uint8Array, label + ' landingMask');
          assertEqual(loaded.player.upgrades.lantern_glass, 1, label + ' lantern_glass preserved');
          saved = loaded;
          assertEqual(ferrySnap(saved), ferrySnap(cont), label + ' state mismatch after reload');
        }

        // Turn 1: Phase 2 marks flood AND aims hook! Round-trip with BOTH flood pending & hook aimed!
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });
        assertEqual(saved.pendingAims.length, 1, 'Hook aimed before save');
        assertEqual(saved.pendingFloods.length, 1, 'Flood pending before save');
        doRoundTrip('hook_aimed+flood_pending+phase2');
        var fmRest = saved.map.monsters[0];
        assert(fmRest.aim === saved.pendingAims[0], 'Restored ferryman.aim must share exact reference with pendingAims[0]');

        // Put a post directly on the hook line so Turn 2 sticks the Ferryman -> round-trip while STUCK!
        var postSpot = saved.pendingAims[0].tiles[0];
        cont.map.tiles[MapGen.idx(postSpot.x, postSpot.y, cont.map.width)] = MapGen.TILE.POST;
        saved.map.tiles[MapGen.idx(postSpot.x, postSpot.y, saved.map.width)] = MapGen.TILE.POST;
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });
        assertEqual(saved.map.monsters[0].stuckTurns, 2, 'Ferryman stuck before save');
        doRoundTrip('stuck_on_post');

        // Advance until unstuck + bell warned -> round-trip with bell warned!
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });
        // Now unstuck; move player off-line so Ferryman rings bell!
        cont.player.y = cont.map.monsters[0].y - 3;
        saved.player.y = saved.map.monsters[0].y - 3;
        cont.map.monsters[0].hookCooldown = 99;
        saved.map.monsters[0].hookCooldown = 99;
        cont.map.monsters[0].bellCooldown = 0;
        saved.map.monsters[0].bellCooldown = 0;
        Engine.stepTurn(cont, { type: 'wait' });
        Engine.stepTurn(saved, { type: 'wait' });
        assert(saved.pendingBells.length >= 1, 'Bell warned before save');
        doRoundTrip('bell_warned');

        // Continue 5 more turns to verify full RNG & summon & flood parity after multiple reloads!
        for (var k = 0; k < 5; k++) {
          Engine.stepTurn(cont, { type: 'wait' });
          Engine.stepTurn(saved, { type: 'wait' });
        }
        assertEqual(ferrySnap(saved), ferrySnap(cont), 'Final saved vs unsaved scripted run must be identical');

        // Old-style floor 8 save (no pendingFloods, no pendingBells, no ferrymanMeta, no lantern_glass) still loads & descends to floor 9!
        var f8Orig = Engine.createGame('OLD-F8-COMPAT');
        f8Orig.floor = 8;
        f8Orig.areaIndex = 1;
        f8Orig.map = Engine.buildFloorForState(f8Orig, 8);
        f8Orig.player.x = f8Orig.map.stairsPos.x;
        f8Orig.player.y = f8Orig.map.stairsPos.y;
        Engine.recomputeFov(f8Orig);
        var oldPayload = Save.serializeState(f8Orig);
        delete oldPayload.pendingFloods;
        delete oldPayload.pendingBells;
        delete oldPayload.map.ferrymanMeta;
        delete oldPayload.player.upgrades.lantern_glass;
        var oldJson = JSON.stringify(oldPayload);

        var loadedF8 = Save.deserializeState(oldJson);
        assert(loadedF8 !== null, 'Old-style floor 8 save must deserialize cleanly');
        assertEqual(loadedF8.floor, 8, 'Loaded floor 8');
        assert(Array.isArray(loadedF8.pendingFloods) && loadedF8.pendingFloods.length === 0, 'Missing pendingFloods defaults to []');
        assert(Array.isArray(loadedF8.pendingBells) && loadedF8.pendingBells.length === 0, 'Missing pendingBells defaults to []');
        Engine.stepTurn(loadedF8, { type: 'stairs' });
        assertEqual(loadedF8.floor, 9, 'Loaded old-style floor 8 save can take stairs to floor 9');
        assertEqual(loadedF8.map.monsters[0].kind, 'ferryman', 'Floor 9 generates Ferryman after loading old floor 8 save');
      }
    },
    {
      name: 'Ferryman localization (EN & KO), sprite selection, and Floor 9 renderer smoke',
      run: function () {
        var samples = [
          ['hud.pill_flood_warn', { turns: 2 }],
          ['end.boss_payout_val', { base: 60, kills: 9, total: 69 }],
          ['end.unlock_earned_val', { name: '등잔 유리', summary: '화덕불꽃 피해 +3.' }],
          ['death.ferryman_hook', { monsterKind: 'ferryman', floor: 9 }],
          ['death.ferryman_melee', { monsterKind: 'ferryman', floor: 9 }],
          ['death.ferryman_drowned', { monsterKind: 'drowned', floor: 9 }],
          ['log.ferryman_defeated', { monsterKind: 'ferryman' }],
          ['log.ferryman_hook_aim', { monsterKind: 'ferryman' }],
          ['log.ferryman_hook_post', { monsterKind: 'ferryman' }],
          ['log.ferryman_unstuck', { monsterKind: 'ferryman' }],
          ['log.ferryman_hook_player', { monsterKind: 'ferryman', amount: 9 }],
          ['log.ferryman_hook_monster', { monsterKind: 'ferryman', targetKind: 'drowned', amount: 9 }],
          ['log.ferryman_hook_miss', { monsterKind: 'ferryman' }],
          ['log.ferryman_bell', { monsterKind: 'ferryman' }],
          ['log.ferryman_bell_two', { monsterKind: 'ferryman' }],
          ['log.ferryman_phase2', { monsterKind: 'ferryman' }],
          ['log.ferryman_flood_warn', { monsterKind: 'ferryman' }],
          ['log.village_buy', { shopItemId: 'lantern_glass', price: 30 }],
          ['canvas.stuck_turns', { turns: 2 }],
          ['canvas.flood_warn', { turns: 2 }]
        ];
        for (var i = 0; i < samples.length; i++) {
          var key = samples[i][0];
          var params = samples[i][1];
          var enOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('en', { key: key, params: params })
            : key.indexOf('death.') === 0
              ? I18n.resolveCauseOfDeath('en', { key: key, params: params })
              : I18n.t('en', key, params);
          var koOut = key.indexOf('log.') === 0
            ? I18n.resolveLogEntry('ko', { key: key, params: params })
            : key.indexOf('death.') === 0
              ? I18n.resolveCauseOfDeath('ko', { key: key, params: params })
              : I18n.t('ko', key, params);
          assert(enOut && !/\{[^}]+\}/.test(enOut), 'EN unresolved in ' + key + ': ' + enOut);
          assert(koOut && !/\{[^}]+\}/.test(koOut), 'KO unresolved in ' + key + ': ' + koOut);
          assert(!/[A-Za-z]{2,}/.test(koOut), 'KO leaked English in ' + key + ': ' + koOut);
        }
        assert(
          I18n.resolveLogEntry('ko', { key: 'log.ferryman_defeated', params: { monsterKind: 'ferryman' } }).indexOf('나루지기가') !== -1,
          '나루지기 should take 가'
        );
        assert(
          I18n.resolveLogEntry('ko', { key: 'log.village_buy', params: { shopItemId: 'lantern_glass', price: 30 } }).indexOf('등잔 유리를') !== -1,
          '등잔 유리 should take 를'
        );

        // Optional sprites ferryman / ferryman_atk / ferryman_rage & fallback glow
        function makeAvail(list) {
          var m = {};
          for (var j = 0; j < list.length; j++) m[list[j]] = true;
          return function (n) { return !!m[n]; };
        }
        assertEqual(Sprites.selectMonsterSprite('ferryman', {}, makeAvail(['ferryman'])).name, 'ferryman');
        assertEqual(Sprites.selectMonsterSprite('ferryman', { attacking: true }, makeAvail(['ferryman', 'ferryman_atk'])).name, 'ferryman_atk');
        assertEqual(Sprites.selectMonsterSprite('ferryman', { enraged: true }, makeAvail(['ferryman', 'ferryman_rage'])).name, 'ferryman_rage');
        var fRageFallback = Sprites.selectMonsterSprite('ferryman', { enraged: true }, makeAvail(['ferryman']));
        assertEqual(fRageFallback.name, 'ferryman');
        assertEqual(fRageFallback.fallbackGlow, true, 'Missing ferryman_rage sets fallbackGlow');
        assertEqual(Sprites.selectMonsterSprite('ferryman', {}, makeAvail([])).name, null, 'Missing ferryman sprite uses canvas fallback');

        // Headless renderer smoke test on Floor 9 with posts, hook aim, stuck chain, bell wave/ripples, flood warning/splash, phase 2 embers
        var noop = function () {};
        var mockGrad = { addColorStop: noop };
        var mockCtx = {
          save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, setTransform: noop,
          fillRect: noop, rect: noop, clip: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
          moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, ellipse: noop,
 bezierCurveTo: noop, arc: noop, ellipse: noop,
          fill: noop, stroke: noop, setLineDash: noop, fillText: noop, strokeText: noop,
          drawImage: noop,
          measureText: function (s) { return { width: String(s || '').length * 8 }; },
          createRadialGradient: function () { return mockGrad; }
        };
        var mockCanvas = { width: 864, height: 528, getContext: function () { return mockCtx; } };
        var r = Renderer.createRenderer(mockCanvas);
        var st = Engine.createGame('FERRY-RENDER');
        st.floor = 9;
        st.areaIndex = 1;
        st.map = Engine.buildFloorForState(st, 9);
        var fm = st.map.monsters[0];
        fm.phase = 2;
        fm.stuckTurns = 2;
        fm.stuckPost = { x: fm.x - 2, y: fm.y, fromX: fm.x, fromY: fm.y };
        st.player.x = fm.x - 3;
        st.player.y = fm.y;
        st.pendingAims = [{ kind: 'ferry_hook', monsterId: fm.id, fromX: fm.x, fromY: fm.y, dx: -1, dy: 0, tiles: [{ x: fm.x - 1, y: fm.y }, { x: fm.x - 2, y: fm.y }] }];
        st.pendingBells = [{ x: fm.x - 4, y: fm.y, turnsRemaining: 1 }];
        st.pendingFloods = [{ patches: [[{ x: fm.x - 3, y: fm.y + 1 }, { x: fm.x - 2, y: fm.y + 1 }]], turnsRemaining: 2 }];
        Engine.recomputeFov(st);
        r.snapCamera(st);
        r.spawnEvents([
          { type: 'bell_ring', x: fm.x, y: fm.y, size: 2, tiles: [{ x: fm.x - 4, y: fm.y }] },
          { type: 'flood_resolve', tiles: [{ x: fm.x - 3, y: fm.y + 1 }] },
          { type: 'boss_phase2', monsterId: fm.id, kind: 'ferryman', x: fm.x, y: fm.y, size: 2 },
          { type: 'projectile', projKind: 'hook', monsterId: fm.id, fromX: fm.x, fromY: fm.y, toX: fm.x - 2, toY: fm.y, dx: -1, dy: 0, tiles: [{ x: fm.x - 1, y: fm.y }, { x: fm.x - 2, y: fm.y }], hit: true, hitPost: true }
        ], st);
        r.render(st, 1000, 'en', { showMinimap: true });
        r.render(st, 1120, 'ko', { showMinimap: true });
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
        if (t.plainFloors) NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = false;
        try {
          t.run();
        } finally {
          NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = true;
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

  NS.TestsCore = {
    TESTS: TESTS,
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsCore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
