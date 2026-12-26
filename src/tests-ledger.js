(function (root) {
  'use strict';

  // Bailiff's Ledger: triggers, the per-floor cap, both languages, no rule drift, old saves
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var RNG = NS.RNG || (req ? req('./rng.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Village = NS.Village || (req ? req('./village.js') : null);
  var Tutorial = NS.Tutorial || (req ? req('./tutorial.js') : null);
  var Ledger = NS.Ledger || (req ? req('./ledger.js') : null);

  var WAIT = { type: 'wait' };
  var RIGHT = { type: 'move', dx: 1, dy: 0 };

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  function lines(s) {
    return s.log.filter(function (e) {
      return e.tone === 'ledger';
    });
  }

  // Trigger group of each ledger line, in order
  function groups(s) {
    return lines(s).map(function (e) {
      return e.key.split('.')[1];
    });
  }

  function monster(kind, id, x, y, hp, boss) {
    var m = MapGen.makeMonster(kind, id, x, y, 1, boss ? 'The Briar-Husk' : undefined, boss ? 0 : undefined);
    if (hp) m.hp = hp;
    m.awake = true;
    // Holds still unless a test wants a fight
    m.speed = 0;
    return m;
  }

  // An open room with the hunter at (2,5), and a ledger that has written nothing yet on this floor
  function arena(monsters, seed) {
    var s = Engine.createGame(seed || 'LEDGER-ARENA');
    var w = 13;
    var h = 11;
    var tiles = new Uint8Array(w * h);
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) tiles[MapGen.idx(x, y, w)] = MapGen.TILE.FLOOR;
    }
    s.map = {
      floor: 1,
      width: w,
      height: h,
      tiles: tiles,
      explored: new Uint8Array(w * h),
      rooms: [{ x: 1, y: 1, w: w - 2, h: h - 2 }],
      startPos: { x: 2, y: 5 },
      stairsPos: null,
      bossPos: null,
      items: [],
      monsters: monsters || []
    };
    s.player.x = 2;
    s.player.y = 5;
    s.ledger.lines = 0;
    s.ledger.fired = {};
    s.log = [];
    Engine.recomputeFov(s);
    return s;
  }

  // Far enough that it takes no part
  function bystander() {
    return monster('drowned', 'far', 11, 9, 500);
  }

  function killRight(s) {
    s.map.monsters.unshift(monster('wolf', 'k' + s.turns, s.player.x + 1, s.player.y, 1));
    Engine.stepTurn(s, RIGHT);
    if (s.status === 'levelup') Engine.choosePerk(s, 0);
  }

  function takeStairs(s) {
    s.map.tiles[MapGen.idx(s.player.x, s.player.y, s.map.width)] = MapGen.TILE.STAIRS;
    Engine.stepTurn(s, { type: 'stairs' });
  }

  // A seeded scripted player: fights what is next to it, otherwise does something at random
  function play(seed, steps) {
    var s = Engine.createGame(seed);
    var dice = RNG.createRng(seed + ':script');
    var moves = [
      RIGHT,
      { type: 'move', dx: -1, dy: 0 },
      { type: 'move', dx: 0, dy: 1 },
      { type: 'move', dx: 0, dy: -1 },
      WAIT,
      { type: 'potion' },
      { type: 'oil' },
      { type: 'fire' },
      { type: 'crossbow' },
      { type: 'swap_blade', blade: 'silver' },
      { type: 'swap_blade', blade: 'steel' }
    ];
    for (var i = 0; i < steps; i++) {
      if (s.status === 'levelup') Engine.choosePerk(s, 0);
      if (s.status === 'shrine2') Engine.chooseShrine2(s, 0);
      if (s.status === 'waypoint') Engine.chooseWaypoint(s, 0);
      if (s.status !== 'playing') break;
      if (i % 40 === 39) takeStairs(s);
      else Engine.stepTurn(s, moves[dice.int(0, moves.length - 1)]);
    }
    return s;
  }

  function rules(s) {
    return JSON.stringify({
      rng: s.rng.getState(),
      floor: s.floor,
      turns: s.turns,
      kills: s.kills,
      status: s.status,
      player: s.player,
      monsters: s.map.monsters,
      items: s.map.items,
      tiles: Array.from(s.map.tiles)
    });
  }

  var TESTS = [
    {
      name: 'Ledger: every floor entry (1-12) logs its area or generic line with count and floor',
      run: function () {
        var seen = {};
        for (var i = 0; i < 12; i++) {
          var s = Engine.createGame('LEDGER-ENTRY-' + i);
          eq(groups(s).join(), 'enter', 'a new run logs floor 1');
          for (var f = 1; f <= 12; f++) {
            s.floor = f;
            s.areaIndex = f < 6 ? 0 : f < 10 ? 1 : 2;
            s.map = Engine.buildFloorForState(s, f);
            s.player.x = s.map.startPos.x;
            s.player.y = s.map.startPos.y;
            s.log = [];
            Engine.enterFloor(s);
            var e = lines(s)[0];
            var area = f >= 10 ? 'forest' : f >= 6 ? 'marsh' : 'ruins';
            var kind = e.key.split('.')[2];
            ok(kind === area || kind === 'generic', 'floor ' + f + ' line ' + e.key);
            eq(e.params.count, s.map.monsters.length, 'count on floor ' + f);
            eq(e.params.floor, f, 'floor number');
            seen[e.key] = true;
          }
        }
        eq(Object.keys(seen).length, 12, 'all 12 entry lines come up');

        var lone = Engine.createGame('LEDGER-LONE');
        lone.map.monsters = lone.map.monsters.slice(0, 1);
        lone.log = [];
        Engine.enterFloor(lone);
        eq(lines(lone)[0].key, 'ledger.enter.generic.2', 'no "1 bodies"');
      }
    },
    {
      name: 'Ledger: kill streak needs three kills within six turns, once per floor',
      run: function () {
        var s = arena([bystander()]);
        killRight(s);
        killRight(s);
        eq(groups(s).join(), '', 'two kills');
        killRight(s);
        eq(groups(s).join(), 'streak', 'third kill');
        killRight(s);
        eq(groups(s).join(), 'streak', 'no repeat');

        var slow = arena([bystander()]);
        for (var i = 0; i < 3; i++) {
          killRight(slow);
          for (var w = 0; w < 5; w++) Engine.stepTurn(slow, WAIT);
        }
        eq(groups(slow).join(), '', 'slow kills');
      }
    },
    {
      name: 'Ledger: close call below 5 HP logs when the hunter survives it',
      run: function () {
        var wolf = monster('wolf', 'w', 3, 5);
        wolf.speed = 100;
        wolf.noFlee = true;
        var s = arena([wolf]);
        s.player.hp = 8;
        var hit = Engine.computePlayerDamage(s, wolf.atk, { kind: 'melee' });
        s.player.hp = hit + 4;
        Engine.stepTurn(s, WAIT);
        eq(s.player.hp, 4, 'left on 4 HP');
        eq(groups(s).join(), 'low_hp', 'close call');
      }
    },
    {
      name: 'Ledger: third wrong-blade hit on a floor logs once',
      run: function () {
        var s = arena([monster('drowned', 'd', 3, 5, 500)]);
        s.player.blade = 'steel';
        Engine.stepTurn(s, RIGHT);
        Engine.stepTurn(s, RIGHT);
        eq(groups(s).join(), '', 'two hits');
        Engine.stepTurn(s, RIGHT);
        eq(groups(s).join(), 'wrong_blade', 'third hit');
        Engine.stepTurn(s, RIGHT);
        eq(groups(s).join(), 'wrong_blade', 'no repeat');
      }
    },
    {
      name: 'Ledger: a potion at 35% HP or less is noted, a potion at higher HP is not',
      run: function () {
        var s = arena([bystander()]);
        s.player.hp = Math.floor(s.player.maxHp * 0.35) + 1;
        Engine.stepTurn(s, { type: 'potion' });
        eq(groups(s).join(), '', 'healthy enough');
        s.player.hp = 10;
        Engine.stepTurn(s, { type: 'potion' });
        eq(groups(s).join(), 'potion_low', 'low');
      }
    },
    {
      name: 'Ledger: leaving a floor dry is logged on the floor left, before the next arrival; a drink cancels it',
      run: function () {
        var s = arena([]);
        takeStairs(s);
        eq(s.floor, 2, 'descended');
        eq(groups(s).join(), 'no_potion,enter', 'order');
        eq(s.ledger.lines, 1, 'only the arrival counts for floor 2');

        var d = arena([]);
        d.player.hp = d.player.maxHp - 1;
        Engine.stepTurn(d, { type: 'potion' });
        takeStairs(d);
        eq(groups(d).join(), 'enter', 'drank on the floor');
      }
    },
    {
      name: 'Ledger: elite and boss kills name the fallen in the current language',
      run: function () {
        var e = monster('wolf', 'e', 3, 5, 1);
        e.elite = 'armored';
        var s = arena([e, bystander()]);
        Engine.stepTurn(s, RIGHT);
        eq(groups(s).join(), 'elite', 'elite');
        var line = lines(s)[0];
        ['en', 'ko'].forEach(function (lang) {
          var text = I18n.resolveLogEntry(lang, line);
          var name = I18n.t(lang, 'elite.armored.name') + ' ' + I18n.resolveMonsterName(lang, 'wolf');
          ok(text.indexOf(name) >= 0, lang + ' elite name: ' + text);
        });

        var b = arena([monster('boss', 'b', 3, 5, 1, true)]);
        Engine.stepTurn(b, RIGHT);
        eq(b.status, 'village', 'boss down');
        eq(groups(b).join(), 'boss,no_potion', 'boss, then the floor is done');
        ['en', 'ko'].forEach(function (lang) {
          var text = I18n.resolveLogEntry(lang, lines(b)[0]);
          ok(text.indexOf(I18n.resolveMonsterName(lang, 'boss', 0)) >= 0, lang + ' boss name: ' + text);
        });
        // Village travel arrives with a ledger line too
        b.log = [];
        ok(Village.leaveVillage(b).ok, 'travels on');
        eq(groups(b).join(), 'enter', 'arrival after the village');
        eq(lines(b)[0].params.floor, b.floor, 'arrival floor');
      }
    },
    {
      name: 'Ledger: at most two lines a floor, one kept for the boss, death included',
      run: function () {
        var s = arena([bystander()]);
        for (var i = 0; i < 3; i++) killRight(s);
        s.player.hp = 10;
        Engine.stepTurn(s, { type: 'potion' });
        eq(groups(s).join(), 'streak,potion_low', 'two lines');
        var d = s.map.monsters[0];
        d.x = s.player.x + 1;
        d.y = s.player.y;
        for (var w = 0; w < 4; w++) Engine.stepTurn(s, RIGHT);
        eq(groups(s).join(), 'streak,potion_low', 'wrong-blade line is over the cap');
        d.speed = 100;
        s.player.hp = 1;
        Engine.stepTurn(s, WAIT);
        eq(s.status, 'dead', 'dies');
        eq(groups(s).join(), 'streak,potion_low', 'a full floor has no room for a death line');

        var f = arena([bystander()]);
        f.player.hp = 1;
        f.map.monsters[0].x = f.player.x + 1;
        f.map.monsters[0].y = f.player.y;
        f.map.monsters[0].speed = 100;
        Engine.stepTurn(f, WAIT);
        eq(f.status, 'dead', 'dies with a free line');
        eq(groups(f).join(), 'death', 'death line');

        var b = arena([monster('boss', 'b', 9, 2, 1, true)]);
        for (var k = 0; k < 3; k++) killRight(b);
        b.player.hp = 10;
        Engine.stepTurn(b, { type: 'potion' });
        eq(groups(b).join(), 'streak', 'second line held back');
        b.map.monsters[0].x = b.player.x + 1;
        b.map.monsters[0].y = b.player.y;
        b.map.monsters[0].speed = 100;
        b.player.hp = 1;
        Engine.stepTurn(b, WAIT);
        eq(b.status, 'dead', 'dies on the boss floor');
        eq(groups(b).join(), 'streak,death', 'death takes the kept line');
      }
    },
    {
      name: 'Ledger: all 35 lines render in English and Korean with nothing left unfilled',
      run: function () {
        var keys = Object.keys(I18n.STRINGS.en).filter(function (k) {
          return k.indexOf('ledger.') === 0 && k.indexOf('ledger.theme.') !== 0;
        });
        eq(keys.length, 35, 'line count');
        var params = {
          count: 7,
          floor: 3,
          ledgerName: true,
          monsterKind: 'wolf',
          eliteId: 'hasted'
        };
        keys.forEach(function (key) {
          ['en', 'ko'].forEach(function (lang) {
            var text = I18n.resolveLogEntry(lang, { key: key, params: params });
            ok(I18n.STRINGS[lang][key], lang + ' has ' + key);
            ok(text !== key && !/[{}]/.test(text), lang + ' ' + key + ': ' + text);
          });
        });
        // Approved copy, word for word
        eq(I18n.t('en', 'ledger.death.2'), 'Returned: nothing. Lesson logged for the wall chalk.', 'copy');
        eq(I18n.t('ko', 'ledger.no_potion.1'), '이 층 약제 청구 0건. 수상할 정도로 검소함.', 'Korean copy');
      }
    },
    {
      name: 'Ledger: no rule or RNG drift over 40 seeded runs with the ledger on and off',
      run: function () {
        var saved = {};
        var names = ['onFloorEnter', 'onFloorLeave', 'afterTurn'];
        var written = {};
        for (var i = 0; i < 40; i++) {
          var seed = 'LEDGER-DRIFT-' + i;
          var on = play(seed, 400);
          var off;
          names.forEach(function (n) {
            saved[n] = Ledger[n];
            Ledger[n] = function () {};
          });
          try {
            off = play(seed, 400);
          } finally {
            names.forEach(function (n) {
              Ledger[n] = saved[n];
            });
          }
          eq(lines(off).length, 0, 'switched off');
          eq(rules(on), rules(off), seed + ' rules');
          var rest = JSON.stringify(on.log.filter(function (e) { return e.tone !== 'ledger'; })).slice(1);
          var all = JSON.stringify(off.log);
          eq(all.slice(all.length - rest.length), rest, seed + ' other log lines');
          groups(on).forEach(function (g) {
            written[g] = true;
          });
        }
        ok(Object.keys(written).length >= 4, 'the runs did write lines: ' + Object.keys(written).join());
      }
    },
    {
      name: 'Ledger: state survives a save, and saves without it load with safe defaults',
      run: function () {
        var s = arena([bystander()]);
        for (var i = 0; i < 3; i++) killRight(s);
        var real = Engine.createGame('LEDGER-SAVE');
        real.ledger.lines = 2;
        real.ledger.fired.streak = true;
        var back = Save.deserializeState(JSON.stringify(Save.serializeState(real)));
        eq(JSON.stringify(back.ledger), JSON.stringify(real.ledger), 'round trip');

        var data = Save.serializeState(Engine.createGame('LEDGER-OLD'));
        delete data.ledger;
        var old = Save.deserializeState(JSON.stringify(data));
        ok(old, 'old save loads');
        eq(old.ledger, null, 'no ledger yet');
        takeStairs(old);
        eq(groups(old).join(), 'enter,enter', 'no dry-floor claim for a floor it did not watch');
        takeStairs(old);
        eq(groups(old).join(), 'enter,enter,no_potion,enter', 'watches from the next floor');

        data.ledger = { floor: 'x' };
        eq(Save.deserializeState(JSON.stringify(data)).ledger, null, 'junk is dropped');
      }
    },
    {
      name: 'Ledger: the tutorial writes nothing',
      run: function () {
        var s = Tutorial.createTutorialState();
        for (var i = 0; i < 20; i++) Engine.stepTurn(s, i % 2 ? RIGHT : WAIT);
        eq(lines(s).length, 0, 'tutorial');
      }
    }
  ];

  function runAllTests() {
    // Themed floors have notices of their own (tests-stages.js)
    NS.Themes.CONFIG.enabled = false;
    var results = TESTS.map(function (t) {
      var t0 = Date.now();
      try {
        t.run();
        return { name: t.name, ok: true, ms: Date.now() - t0 };
      } catch (err) {
        return { name: t.name, ok: false, ms: Date.now() - t0, error: String((err && err.message) || err) };
      }
    });
    NS.Themes.CONFIG.enabled = true;
    var passed = results.filter(function (r) {
      return r.ok;
    }).length;
    return { total: results.length, passed: passed, failed: results.length - passed, results: results };
  }

  NS.TestsLedger = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsLedger;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
