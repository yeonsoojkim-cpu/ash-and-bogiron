(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Elites = NS.Elites || (req ? req('./elites.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Renderer = NS.Renderer || (req ? req('./renderer.js') : null);

  var ELITE_FLOORS = [2, 3, 4, 6, 7, 8, 10, 11];

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }
  }

  function mon(id, extra) {
    var m = { id: id, kind: 'drowned', hp: 18, maxHp: 18, atk: 9, speed: 50, xp: 21, isBoss: false };
    Object.keys(extra || {}).forEach(function (k) {
      m[k] = extra[k];
    });
    return m;
  }

  // A real floor from the game, so ids and pack marks are the ones the game uses
  function realFloor(seed, floor, difficulty) {
    var state = Engine.createGame(seed, { difficulty: difficulty });
    state.floor = floor;
    state.map = Engine.buildFloorForState(state, floor);
    return state;
  }

  function mockState(monsters, extra) {
    var state = { seed: 'MOCK', difficulty: 'normal', map: { monsters: monsters } };
    Object.keys(extra || {}).forEach(function (k) {
      state[k] = extra[k];
    });
    return state;
  }

  function elitesOf(state, pack) {
    return state.map.monsters.filter(function (m) {
      return m.elite && !!(m.pack || m.isPack) === pack;
    });
  }

  function snapshot(state) {
    return JSON.stringify(state.map.monsters);
  }


  // A real run on an emptied floor 1 room, hunter in the open
  function arena(kit, opts) {
    var s = Engine.createGame('ARENA', Object.assign({
      unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
      kit: kit || 'prisoner'
    }, opts));
    s.map.monsters = [];
    s.map.items = [];
    for (var y = 1; y < s.map.height - 1; y++) {
      for (var x = 1; x < s.map.width - 1; x++) s.map.tiles[y * s.map.width + x] = MapGen.TILE.FLOOR;
    }
    s.player.x = 8;
    s.player.y = 8;
    s.player.hp = s.player.maxHp = 200;
    Engine.recomputeFov(s);
    return s;
  }

  function put(s, kind, x, y, extra) {
    var m = Object.assign(MapGen.makeMonster(kind, 'it_' + s.map.monsters.length, x, y, 1), { hp: 90, maxHp: 90, awake: true, energy: -900 }, extra);
    s.map.monsters.push(m);
    return m;
  }

  var HIT = { type: 'move', dx: 1, dy: 0 };
  var WAIT = { type: 'wait' };

  var TESTS = [
    {
      name: 'In play: floors come with elites, and turning them off leaves everything else identical',
      run: function () {
        ELITE_FLOORS.forEach(function (floor) {
          var on;
          var off;
          NS.Props.CONFIG.enabled = false; // the stages move some of the floor's monsters about
          try {
            on = realFloor('PLAY', floor);
            Elites.CONFIG.enabled = false;
            off = realFloor('PLAY', floor);
          } finally {
            Elites.CONFIG.enabled = NS.Props.CONFIG.enabled = true;
          }
          assertEqual(elitesOf(on, false).length, floor <= 4 ? 1 : 2, 'floor ' + floor);
          assertEqual(elitesOf(off, false).length, 0, 'off');
          assertEqual(on.rng.getState(), off.rng.getState(), 'main stream');
          assertEqual(JSON.stringify(on.map.items), JSON.stringify(off.map.items), 'items');
          on.map.monsters.forEach(function (m, i) {
            if (!m.elite) assertEqual(JSON.stringify(m), JSON.stringify(off.map.monsters[i]), 'other monsters');
          });
        });
        var cursed = Engine.createGame('PLAY', { curses: ['cursed_packs'] });
        cursed.floor = 6;
        cursed.map = Engine.buildFloorForState(cursed, 6);
        assertEqual(elitesOf(cursed, true).length, 2, 'cursed packs reach the engine');
      }
    },
    {
      name: 'In play: armour, fire immunity, burning and leeching hits, and coins once per kill',
      run: function () {
        function fight(affix, action, extra) {
          var s = arena();
          var m = put(s, 'wolf', 9, 8, extra);
          if (affix) Elites.applyAffix(m, affix);
          var hp = m.hp;
          Engine.stepTurn(s, action);
          return { s: s, m: m, dealt: hp - m.hp, taken: 200 - s.player.hp };
        }
        var bolt = { type: 'crossbow' };
        assertEqual(fight(null, HIT).dealt - fight('armored', HIT).dealt, 2, 'sword');
        assertEqual(fight(null, bolt).dealt - fight('armored', bolt).dealt, 2, 'bolt');
        assert(fight(null, { type: 'fire' }).dealt > 0, 'fire hurts');
        assertEqual(fight('smoldering', { type: 'fire' }).dealt, 0, 'fire immune');
        var ready = { energy: 0, speed: 100 };
        assertEqual(fight('smoldering', WAIT, ready).taken - fight(null, WAIT, ready).taken, 3, 'burning hit');
        assertEqual(fight('leeching', WAIT, Object.assign({ hp: 50 }, ready)).dealt, -3, 'leech');
        var s = arena();
        var m = put(s, 'wolf', 9, 8, { hp: 1 });
        Elites.applyAffix(m, 'hasted');
        Engine.stepTurn(s, HIT);
        assertEqual(s.player.coins, 4, 'coins');
        assert(s.log.some(function (l) { return l.key === 'log.elite_coins'; }), 'logged');
      }
    },
    {
      name: 'In play: an elite ash ghost pays when its pile is scattered, and its marks survive saving',
      run: function () {
        var s = arena();
        var g = put(s, 'wolf', 9, 8, { kind: 'cinder', category: 'cursed', hp: 1, xp: 10 });
        Elites.applyAffix(g, 'armored');
        g.hp = 1;
        s.player.blade = 'silver';
        Engine.stepTurn(s, HIT);
        assertEqual(s.map.ashPiles.length, 1, 'pile');
        assertEqual(s.player.coins, 0, 'not yet');
        var wolf = put(s, 'wolf', 3, 3);
        Elites.applyAffix(wolf, 'smoldering');
        s = Save.deserializeState(JSON.stringify(Save.serializeState(s)));
        assertEqual(s.map.ashPiles[0].eliteArmor, 2, 'pile saved');
        assertEqual(s.map.monsters[0].fireImmune, true, 'monster saved');
        assertEqual(s.map.monsters[0].elite, 'smoldering', 'affix saved');
        assertEqual(s.map.monsters[0].eliteCoins, 5, 'coins saved');
        Engine.stepTurn(s, HIT);
        assertEqual(s.player.coins, 4, 'paid on scatter');
      }
    },
    {
      name: 'There are exactly 4 affixes, each with its own id',
      run: function () {
        assertEqual(Object.keys(Elites.AFFIXES).sort().join(), 'armored,hasted,leeching,smoldering');
        Object.keys(Elites.AFFIXES).forEach(function (id) {
          assertEqual(Elites.AFFIXES[id].id, id);
        });
      }
    },
    {
      name: 'Armored: +2 armor, +20% health, +50% XP, 4 coins, nothing else',
      run: function () {
        var m = mon('a');
        assertEqual(Elites.applyAffix(m, 'armored'), true);
        assertEqual(m.elite, 'armored');
        assertEqual(m.maxHp, 22, 'maxHp');
        assertEqual(m.hp, 22, 'hp');
        assertEqual(m.xp, 32, 'xp');
        assertEqual(m.atk, 9, 'atk');
        assertEqual(m.speed, 50, 'speed');
        assertEqual(Elites.getArmorBonus(m), 2, 'armor');
        assertEqual(Elites.getBonusCoins(m), 4, 'coins');
        assert(!m.fireImmune, 'not fire immune');
      }
    },
    {
      name: 'Hasted: +25% speed, +1 attack, +50% XP, 4 coins, nothing else',
      run: function () {
        var m = mon('a');
        Elites.applyAffix(m, 'hasted');
        assertEqual(m.speed, 63, 'speed');
        assertEqual(m.atk, 10, 'atk');
        assertEqual(m.maxHp, 18, 'maxHp');
        assertEqual(m.hp, 18, 'hp');
        assertEqual(m.xp, 32, 'xp');
        assertEqual(Elites.getArmorBonus(m), 0, 'armor');
        assertEqual(Elites.getBonusCoins(m), 4, 'coins');
      }
    },
    {
      name: 'Smoldering: fire immune, +50% XP, 5 coins, nothing else',
      run: function () {
        var m = mon('a');
        Elites.applyAffix(m, 'smoldering');
        assertEqual(m.fireImmune, true, 'fireImmune');
        assertEqual(m.maxHp, 18, 'maxHp');
        assertEqual(m.atk, 9, 'atk');
        assertEqual(m.speed, 50, 'speed');
        assertEqual(m.xp, 32, 'xp');
        assertEqual(Elites.getBonusCoins(m), 5, 'coins');
      }
    },
    {
      name: 'Leeching: +15% health, +50% XP, 5 coins, nothing else',
      run: function () {
        var m = mon('a');
        Elites.applyAffix(m, 'leeching');
        assertEqual(m.maxHp, 21, 'maxHp');
        assertEqual(m.hp, 21, 'hp');
        assertEqual(m.atk, 9, 'atk');
        assertEqual(m.speed, 50, 'speed');
        assertEqual(m.xp, 32, 'xp');
        assertEqual(Elites.getBonusCoins(m), 5, 'coins');
      }
    },
    {
      name: 'A wounded monster keeps its wounds when it becomes an elite',
      run: function () {
        var m = mon('a', { hp: 10 });
        Elites.applyAffix(m, 'armored');
        assertEqual(m.maxHp, 22);
        assertEqual(m.hp, 14);
      }
    },
    {
      name: 'applyAffix changes nothing on elites, bosses, unknown affixes or no monster',
      run: function () {
        var elite = mon('a');
        Elites.applyAffix(elite, 'armored');
        [
          [elite, 'armored'],
          [elite, 'hasted'],
          [mon('b', { isBoss: true }), 'armored'],
          [mon('c', { kind: 'boss' }), 'armored'],
          [mon('d'), 'nope'],
          [mon('e'), 'toString']
        ].forEach(function (pair) {
          var before = JSON.stringify(pair[0]);
          assertEqual(Elites.applyAffix(pair[0], pair[1]), false);
          assertEqual(JSON.stringify(pair[0]), before);
        });
        assertEqual(Elites.applyAffix(null, 'armored'), false);
      }
    },
    {
      name: 'Real floors get the right number of elites, none of them in packs',
      run: function () {
        ELITE_FLOORS.forEach(function (floor) {
          for (var s = 0; s < 5; s++) {
            var state = realFloor('COUNT-' + s, floor);
            Elites.applyElitesToFloor(state, floor);
            assertEqual(elitesOf(state, false).length, floor <= 4 ? 1 : 2, 'floor ' + floor);
            assertEqual(elitesOf(state, true).length, 0, 'pack elites on floor ' + floor);
          }
        });
      }
    },
    {
      name: 'Easy mode has no elite on floor 2 but keeps the others',
      run: function () {
        [2, 3, 6].forEach(function (floor) {
          var state = realFloor('EASY', floor, 'easy');
          Elites.applyElitesToFloor(state, floor);
          assertEqual(elitesOf(state, false).length, { 2: 0, 3: 1, 6: 2 }[floor], 'floor ' + floor);
        });
      }
    },
    {
      name: 'Floor 1, boss floors and the tutorial never get elites, even with cursed packs',
      run: function () {
        [1, 5, 9, 12].forEach(function (floor) {
          var state = realFloor('SKIP', floor);
          state.map.monsters.push(mon('extra'), mon('m_9_p1_1', { pack: true }));
          var before = snapshot(state);
          assertEqual(Elites.applyElitesToFloor(state, floor, { cursedPacks: true }).length, 0);
          assertEqual(snapshot(state), before, 'floor ' + floor);
        });
        var tut = mockState([mon('a'), mon('m_3_p1_1', { pack: true })], { isTutorial: true });
        assertEqual(Elites.applyElitesToFloor(tut, 3, { cursedPacks: true }).length, 0, 'tutorial');
      }
    },
    {
      name: 'Bosses and dead monsters are never promoted on any seed',
      run: function () {
        for (var s = 0; s < 50; s++) {
          var state = mockState(
            [mon('boss', { isBoss: true }), mon('dead', { hp: 0 }), mon('ok'), mon('m_6_p1_1', { pack: true, isBoss: true })],
            { seed: 'BOSS-' + s }
          );
          var got = Elites.applyElitesToFloor(state, 6, { cursedPacks: true });
          assertEqual(got.length, 1);
          assertEqual(got[0].id, 'ok');
        }
      }
    },
    {
      name: 'Same seed gives the same elites over 50 seeds, and seeds differ from each other',
      run: function () {
        var seen = {};
        for (var s = 0; s < 50; s++) {
          var floor = ELITE_FLOORS[s % ELITE_FLOORS.length];
          var a = realFloor('DET-' + s, floor);
          var b = realFloor('DET-' + s, floor);
          Elites.applyElitesToFloor(a, floor, { cursedPacks: true });
          Elites.applyElitesToFloor(b, floor, { cursedPacks: true });
          assertEqual(snapshot(a), snapshot(b), 'seed ' + s);
          elitesOf(a, false).forEach(function (m) {
            seen[m.elite] = true;
          });
        }
        assertEqual(Object.keys(seen).length, 4, 'affixes seen');
      }
    },
    {
      name: 'state.rng is untouched over 50 seeds',
      run: function () {
        for (var s = 0; s < 50; s++) {
          var floor = ELITE_FLOORS[s % ELITE_FLOORS.length];
          var state = realFloor('RNG-' + s, floor);
          var before = state.rng.getState();
          Elites.applyElitesToFloor(state, floor, { cursedPacks: true });
          assertEqual(state.rng.getState(), before, 'seed ' + s);
        }
      }
    },
    {
      name: 'Cursed packs promote exactly the leader of every pack on real floors',
      run: function () {
        [3, 4, 6, 7, 8, 10, 11].forEach(function (floor) {
          var state = realFloor('CURSE', floor);
          var leaders = state.map.monsters.filter(function (m) {
            return m.pack && /_p\d+_1$/.test(m.id);
          });
          assert(leaders.length > 0, 'floor ' + floor + ' has packs');
          Elites.applyElitesToFloor(state, floor, { cursedPacks: true });
          var ids = function (list) {
            return list
              .map(function (m) {
                return m.id;
              })
              .join();
          };
          assertEqual(ids(elitesOf(state, true)), ids(leaders), 'floor ' + floor);
          assertEqual(elitesOf(state, false).length, floor <= 4 ? 1 : 2, 'normal elites');
        });
      }
    },
    {
      name: 'Cursed packs skip a pack that already has an elite, and isPack also counts',
      run: function () {
        var second = mon('m_3_p1_2', { pack: true });
        Elites.applyAffix(second, 'armored');
        var state = mockState([mon('m_3_p1_1', { pack: true }), second, mon('m_3_p2_1', { isPack: true }), mon('m_3_p2_2', { isPack: true })]);
        var got = Elites.applyElitesToFloor(state, 3, { cursedPacks: true });
        assertEqual(got.length, 1);
        assertEqual(got[0].id, 'm_3_p2_1');
      }
    },
    {
      name: 'Applying twice to the same floor adds nothing',
      run: function () {
        var state = realFloor('TWICE', 7);
        Elites.applyElitesToFloor(state, 7, { cursedPacks: true });
        var before = snapshot(state);
        assertEqual(Elites.applyElitesToFloor(state, 7, { cursedPacks: true }).length, 0);
        assertEqual(snapshot(state), before);
      }
    },
    {
      name: 'opts.map is used for a map that is not on state yet',
      run: function () {
        var state = mockState([mon('old')]);
        var got = Elites.applyElitesToFloor(state, 3, { map: { monsters: [mon('new')] } });
        assertEqual(got.length, 1);
        assertEqual(got[0].id, 'new');
      }
    },
    {
      name: 'Leeches are never hasted, because their speed is reset from water each turn',
      run: function () {
        for (var s = 0; s < 50; s++) {
          var state = mockState([mon('l', { kind: 'leech' })], { seed: 'LEECH-' + s });
          var got = Elites.applyElitesToFloor(state, 6);
          assertEqual(got.length, 1);
          assert(got[0].elite !== 'hasted', 'seed ' + s);
        }
      }
    },
    {
      name: 'Ember Hounds are never smoldering, because they are already immune to fire',
      run: function () {
        for (var s = 0; s < 50; s++) {
          var state = mockState([mon('h', { kind: 'hound', fireImmune: true })], { seed: 'HOUND-' + s });
          var got = Elites.applyElitesToFloor(state, 10);
          assertEqual(got.length, 1);
          assert(got[0].elite !== 'smoldering', 'seed ' + s);
        }
      }
    },
    {
      name: 'Renderer elite markers give every affix a unique non-color shape, ring, and mark, and render cleanly',
      run: function () {
        assert(Renderer && Renderer.ELITE_MARKERS, 'ELITE_MARKERS exported');
        var shapes = {};
        var rings = {};
        var marks = {};
        var colors = {};
        Elites.AFFIX_IDS.forEach(function (id) {
          var mk = Renderer.ELITE_MARKERS[id];
          assert(mk && mk.shape && mk.ring && mk.mark && mk.color, 'marker fields for ' + id);
          assert(!shapes[mk.shape], 'duplicate shape: ' + mk.shape);
          assert(!rings[mk.ring], 'duplicate ring: ' + mk.ring);
          assert(!marks[mk.mark], 'duplicate mark: ' + mk.mark);
          assert(!colors[mk.color], 'duplicate color: ' + mk.color);
          shapes[mk.shape] = rings[mk.ring] = marks[mk.mark] = colors[mk.color] = true;
        });

        // Headless canvas smoke test with all 4 affixes visible
        var s = arena();
        Elites.AFFIX_IDS.forEach(function (id, idx) {
          var m = put(s, 'wolf', 9 + idx, 8);
          Elites.applyAffix(m, id);
        });
        Engine.recomputeFov(s);
        var noop = function () {};
        var mockCtx = {
          save: noop, restore: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
          arc: noop, ellipse: noop, quadraticCurveTo: noop, fill: noop, stroke: noop,
          fillRect: noop, strokeRect: noop, clearRect: noop, fillText: noop, strokeText: noop,
          translate: noop, scale: noop, rotate: noop, setTransform: noop, drawImage: noop,
          clip: noop, rect: noop, setLineDash: noop,
          createRadialGradient: function () { return { addColorStop: noop }; },
          createLinearGradient: function () { return { addColorStop: noop }; },
          measureText: function (txt) { return { width: String(txt || '').length * 7 }; }
        };
        var mockCanvas = {
          width: Renderer.LOGICAL_W,
          height: Renderer.LOGICAL_H,
          style: {},
          getContext: function () { return mockCtx; }
        };
        var r = Renderer.createRenderer(mockCanvas);
        r.render(s, 1000, 16, { lang: 'en', showMinimap: false, hintsEnabled: true });
      }
    },
    {
      name: 'Leeching heals 3 on a melee hit and never goes over full health',
      run: function () {
        var m = mon('a');
        Elites.applyAffix(m, 'leeching');
        m.hp = 10;
        assertEqual(Elites.onEliteMeleeHitPlayer({}, m, 5).healed, 3);
        assertEqual(m.hp, 13);
        m.hp = m.maxHp - 1;
        assertEqual(Elites.onEliteMeleeHitPlayer({}, m, 5).healed, 1);
        assertEqual(m.hp, m.maxHp);
      }
    },
    {
      name: 'Smoldering reports 3 fire damage and leaves the player to the engine',
      run: function () {
        var m = mon('a');
        Elites.applyAffix(m, 'smoldering');
        var state = { player: { hp: 20 } };
        assertEqual(Elites.onEliteMeleeHitPlayer(state, m, 5).extraFireDmg, 3);
        assertEqual(state.player.hp, 20);
      }
    },
    {
      name: 'The hit hook does nothing on blocked hits, dead elites, other affixes or normal monsters',
      run: function () {
        function check(affix, hp, dmg) {
          var m = mon('a');
          if (affix) Elites.applyAffix(m, affix);
          m.hp = hp;
          assertEqual(JSON.stringify(Elites.onEliteMeleeHitPlayer({}, m, dmg)), '{}', affix + ' ' + hp + ' ' + dmg);
          assertEqual(m.hp, hp);
        }
        check('leeching', 10, 0);
        check('smoldering', 10, 0);
        check('leeching', 0, 5);
        check('armored', 10, 5);
        check('hasted', 10, 5);
        check(null, 10, 5);
      }
    },
    {
      name: 'getAffix, armor and coin helpers are safe on normal monsters and null',
      run: function () {
        [null, undefined, mon('a'), mon('b', { eliteCoins: 9 })].forEach(function (m) {
          assertEqual(Elites.getAffix(m), null);
          assertEqual(Elites.getArmorBonus(m), 0);
          assertEqual(Elites.getBonusCoins(m), 0);
        });
        var e = mon('c');
        Elites.applyAffix(e, 'hasted');
        assertEqual(Elites.getAffix(e), Elites.AFFIXES.hasted);
      }
    }
  ];

  function runAllTests() {
    var results = [];
    var passed = 0;
    var failed = 0;
    TESTS.forEach(function (t) {
      var t0 = Date.now();
      try {
        t.run();
        passed++;
        results.push({ name: t.name, ok: true, ms: Date.now() - t0 });
      } catch (err) {
        failed++;
        results.push({ name: t.name, ok: false, ms: Date.now() - t0, error: err && err.message ? err.message : String(err) });
      }
    });
    return { total: TESTS.length, passed: passed, failed: failed, results: results };
  }

  NS.TestsElites = { TESTS: TESTS, runAllTests: runAllTests };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsElites;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
