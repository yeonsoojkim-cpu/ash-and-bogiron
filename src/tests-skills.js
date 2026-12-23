(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Skills = NS.Skills || (req ? req('./skills.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Input = NS.Input || (req ? req('./input.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Tutorial = NS.Tutorial || (req ? req('./tutorial.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  // Open 15x15 room, hunter in the middle facing right, no other monsters or items
  function arena(kit) {
    var s = Engine.createGame('skill-test', {
      unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
      kit: kit
    });
    eq(s.kit, kit, 'kit');
    var m = s.map;
    for (var y = 0; y < m.height; y++) {
      for (var x = 0; x < m.width; x++) {
        var inside = x > 0 && y > 0 && x < 15 && y < 15 && x < m.width - 1 && y < m.height - 1;
        m.tiles[MapGen.idx(x, y, m.width)] = inside ? MapGen.TILE.FLOOR : MapGen.TILE.WALL;
      }
    }
    m.monsters = [];
    m.items = [];
    s.player.x = 7;
    s.player.y = 7;
    s.player.facing = { dx: 1, dy: 0 };
    s.player.nextXp = 99999;
    Engine.recomputeFov(s);
    return s;
  }

  function put(s, kind, x, y, hp, extra) {
    var m = {
      id: 't' + s.map.monsters.length, kind: kind, name: kind, category: kind === 'drowned' ? 'cursed' : 'beast',
      x: x, y: y, hp: hp, maxHp: hp, atk: 3, speed: 100, energy: 0, xp: 5, awake: true, intangibleTurns: 0, size: 1, noFlee: true
    };
    for (var k in extra || {}) m[k] = extra[k];
    s.map.monsters.push(m);
    return m;
  }

  var Z = { type: 'skill' };

  var TESTS = [
    {
      name: 'Skills: Prisoner chain drags an enemy in, stops it for a turn, costs 3',
      run: function () {
        var s = arena('prisoner');
        var w = put(s, 'wolf', 11, 7, 60);
        var hp = s.player.hp;
        eq(Engine.stepTurn(s, Z).acted, true, 'acted');
        eq(w.x + ',' + w.y, '8,7', 'dragged next to hunter');
        eq(s.player.hp, hp, 'no bite this turn');
        ['en', 'ko'].forEach(function (l) {
          eq(I18n.t(l, 'canvas.skill_stun').indexOf('{'), -1, 'stun label');
        });
        eq(s.player.stamina, 7, 'cost and no regeneration');
        Engine.stepTurn(s, { type: 'wait' });
        eq(s.player.hp < hp, true, 'bites on the next turn');
      }
    },
    {
      name: 'Skills: Chain cancels an aimed shot; bosses are hit but not moved',
      run: function () {
        var s = arena('prisoner');
        var b = put(s, 'slinger', 11, 7, 60);
        b.aim = { monsterId: b.id, tiles: [{ x: 7, y: 7 }], dx: -1, dy: 0, fromX: 11, fromY: 7, kind: 'slinger_stone' };
        s.pendingAims.push(b.aim);
        Engine.stepTurn(s, Z);
        eq(s.pendingAims.length, 0, 'aim gone');
        eq(b.x, 8, 'dragged');
        var s2 = arena('prisoner');
        var boss = put(s2, 'boss', 10, 7, 90, { isBoss: true, category: 'cursed', energy: -500 });
        Engine.stepTurn(s2, Z);
        eq(boss.x, 10, 'boss stays');
        eq(boss.hp < 90, true, 'boss hurt');
      }
    },
    {
      name: 'Skills: Swordsman slash hits three tiles, pushes back, aims itself, costs 4',
      run: function () {
        var s = arena('swordsman');
        var ms = [put(s, 'wolf', 6, 6, 60), put(s, 'wolf', 6, 7, 60), put(s, 'wolf', 6, 8, 60)];
        ms.forEach(function (m) {
          m.energy = -500;
        });
        var res = Engine.stepTurn(s, Z);
        eq(s.player.facing.dx, -1, 'turned to the pack');
        eq(
          ms.map(function (m) {
            return m.x;
          }).join(),
          '5,5,5',
          'pushed back'
        );
        eq(60 - ms[1].hp, Math.round(Engine.getStats(s.player).meleeDamage * 0.9), '90% damage');
        eq(s.player.stamina, 6, 'cost');
        eq(res.events.filter(function (e) { return e.type === 'monster_hit'; }).length, 3, 'three hits');
      }
    },
    {
      name: 'Skills: Fire-keeper ring burns all around and leaves dry grass alone',
      run: function () {
        var s = arena('firekeeper');
        var ms = [put(s, 'wolf', 6, 6, 60), put(s, 'wolf', 8, 8, 60), put(s, 'wolf', 9, 7, 60)];
        ms.forEach(function (m) {
          m.energy = -500;
        });
        var res = Engine.stepTurn(s, Z);
        eq(ms[0].burnTurns, 1, 'burns');
        eq(ms[1].hp, 60 - Math.round(Engine.getStats(s.player).fireDamage * 0.75), 'fire damage');
        eq(ms[2].hp, 60, 'two tiles away is safe');
        eq(s.player.stamina, 6, '13 - 7');
        eq(res.events.some(function (e) { return e.type === Engine.EVENT_FIRE_AT; }), false, 'lights nothing');
      }
    },
    {
      name: 'Skills: Crossbowman fan fires up to three bolts without loading',
      run: function () {
        var s = arena('crossbowman');
        var ms = [put(s, 'wolf', 10, 7, 60), put(s, 'wolf', 10, 5, 60), put(s, 'wolf', 10, 9, 60)];
        ms.forEach(function (m) {
          m.energy = -500;
        });
        Engine.stepTurn(s, Z);
        ms.forEach(function (m) {
          eq(m.hp < 60, true, m.id + ' hit');
        });
        eq(s.player.bolts, 7, 'three from the quiver');
        eq(s.player.crossbowLoaded, true, 'crossbow stays loaded');
        s.player.stamina = 10;
        s.player.crossbowLoaded = false;
        s.player.bolts = s.player.boltsFire = s.player.boltsBarbed = 0;
        eq(Engine.stepTurn(s, Z).acted, false, 'no bolts');
        var one = arena('crossbowman');
        one.player.bolts = one.player.boltsFire = one.player.boltsBarbed = 0;
        var side = put(one, 'wolf', 10, 5, 60, { energy: -500 });
        Engine.stepTurn(one, Z);
        eq(side.hp < 60, true, 'the last bolt goes to the enemy');
      }
    },
    {
      name: 'Skills: nothing in reach or too tired costs no turn; kills give 2 stamina',
      run: function () {
        ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit) {
          var s = arena(kit);
          var sta = s.player.stamina;
          eq(Engine.stepTurn(s, Z).acted, false, kit + ' empty');
          eq(s.player.stamina + ',' + s.turns, sta + ',0', kit + ' free');
          put(s, 'wolf', 8, 7, 60);
          s.player.stamina = 2;
          eq(Engine.stepTurn(s, Z).acted, false, kit + ' tired');
        });
        var k = arena('prisoner');
        put(k, 'wolf', 8, 7, 1);
        k.player.stamina = 5;
        Engine.stepTurn(k, { type: 'move', dx: 1, dy: 0 });
        eq(k.player.stamina, 8, '5 + 2 for the kill + 1 for the turn');
      }
    },
    {
      name: 'Skills: Z key, saved runs, tutorial and both languages',
      run: function () {
        eq(Input.mapKeyEvent({ code: 'KeyZ', key: 'ㅋ' }, { screen: 'playing' }).action.type, 'skill', 'Z');
        var data = {};
        var store = {
          getItem: function (k) {
            return k in data ? data[k] : null;
          },
          setItem: function (k, v) {
            data[k] = String(v);
          }
        };
        var s = arena('swordsman');
        Save.saveGame(s, store);
        eq(Skills.getSkill(Save.loadGame(store)).id, 'slash', 'saved');
        var t = Tutorial.createTutorialState();
        eq(Tutorial.stepTurn(t, Z).acted, false, 'tutorial');
        ['chain', 'slash', 'ring', 'volley'].forEach(function (id) {
          ['skill.' + id + '.name', 'skill.' + id + '.desc', 'log.skill_' + id, 'hint.pill_skill_' + id].forEach(function (key) {
            eq(I18n.t('en', key) !== key && I18n.t('ko', key) !== key, true, key);
          });
        });
      }
    },
    {
      name: 'Skills: 80 random fights per class never stack monsters or break numbers',
      run: function () {
        ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit) {
          for (var g = 0; g < 80; g++) {
            var s = Engine.createGame('sk' + g, {
              unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'], kit: kit
            });
            if (g % 3) {
              s.floor = g % 3 === 1 ? 6 + (g % 4) : 10 + (g % 3);
              s.areaIndex = g % 3 === 1 ? 1 : 2;
              s.map = Engine.buildFloorForState(s, s.floor);
              s.player.x = s.map.startPos.x;
              s.player.y = s.map.startPos.y;
              s.player.hp = s.player.maxHp = 300;
              Engine.recomputeFov(s);
            }
            for (var i = 0; i < 60; i++) {
              if (s.status === 'levelup') Engine.choosePerk(s, 0);
              if (s.status !== 'playing') break;
              if (i % 4 === 0) s.player.stamina = s.player.maxStamina;
              var r = Engine.stepTurn(s, Z);
              if (!r.acted) {
                var d = [[1, 0], [-1, 0], [0, 1], [0, -1]][(i * 7 + g) % 4];
                if (!s.player.crossbowLoaded && i % 2) Engine.stepTurn(s, { type: 'crossbow' });
                else Engine.stepTurn(s, { type: 'move', dx: d[0], dy: d[1] });
              }
              var seen = {};
              s.map.monsters.forEach(function (m) {
                if (m.hp <= 0) return;
                var key = m.x + ',' + m.y;
                eq(!seen[key] && !(m.x === s.player.x && m.y === s.player.y), true, kit + ' stacked ' + key);
                seen[key] = true;
                eq(isFinite(m.energy) && isFinite(m.hp), true, 'numbers');
              });
              eq(s.player.stamina >= 0 && s.player.stamina <= s.player.maxStamina && s.player.bolts >= 0, true, 'limits');
            }
          }
        });
      }
    }
  ];

  function runAllTests() {
    var results = TESTS.map(function (t) {
      var t0 = Date.now();
      try {
        t.run();
        return { name: t.name, ok: true, ms: Date.now() - t0 };
      } catch (err) {
        return { name: t.name, ok: false, ms: Date.now() - t0, error: String((err && err.message) || err) };
      }
    });
    var passed = results.filter(function (r) {
      return r.ok;
    }).length;
    return { total: results.length, passed: passed, failed: results.length - passed, results: results };
  }

  NS.TestsSkills = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsSkills;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
