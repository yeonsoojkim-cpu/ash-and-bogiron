(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Passives = NS.Passives || (req ? req('./passives.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);

  var KIT_IDS = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];
  var DEBUFFS = ['burnTurns', 'pinnedTurns', 'emberMarkTurns'];
  var STATS = { maxHp: 31, maxStamina: 10 };

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function make(kit, extra) {
    var s = { kit: kit, player: { hp: 31, maxHp: 31, stamina: 5, maxStamina: 10 } };
    for (var k in extra || {}) s.player[k] = extra[k];
    return s;
  }

  function foe(key, turns) {
    var m = { hp: 10 };
    if (key) m[key] = turns === undefined ? 1 : turns;
    return m;
  }

  // Runs fn for every class and compares with the value for `kit`, or `other` for the rest
  function onlyFor(kit, value, other, fn) {
    KIT_IDS.forEach(function (id) {
      eq(fn(id), id === kit ? value : other, id);
    });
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
      name: 'In play: a brace guards the reply to the wait and powers one strike on the next turn only',
      run: function () {
        function lostTo(kit) {
          var s = arena(kit);
          put(s, 'drowned', 9, 8, { energy: 100 });
          Engine.stepTurn(s, WAIT);
          return 200 - s.player.hp;
        }
        eq(lostTo('prisoner') - lostTo('swordsman'), 3, 'guard');
        function strike(before) {
          var s = arena('swordsman');
          var m = put(s, 'wolf', 9, 8);
          before.forEach(function (a) { Engine.stepTurn(s, a); });
          var hp = m.hp;
          Engine.stepTurn(s, HIT);
          return hp - m.hp;
        }
        var plain = strike([]);
        eq(strike([WAIT]) - plain, 3, 'braced strike');
        eq(strike([WAIT, HIT]), plain, 'second strike');
        eq(strike([WAIT, { type: 'swap_blade', blade: 'silver' }, { type: 'swap_blade', blade: 'steel' }]), plain, 'gone after another action');
      }
    },
    {
      name: 'isLastDitchActive: true only for Prisoner at half health or less',
      run: function () {
        onlyFor('prisoner', true, false, function (kit) {
          return Passives.isLastDitchActive(make(kit, { hp: 15 }), STATS);
        });
        eq(Passives.isLastDitchActive(make('prisoner', { hp: 16 }), STATS), false, 'above half');
        eq(Passives.isLastDitchActive(make('prisoner', { hp: 21, maxHp: 42 })), true, 'exact half');
        eq(Passives.isLastDitchActive(make('prisoner', { hp: 22, maxHp: 42 })), false, 'one over half');
        eq(Passives.isLastDitchActive(null), false, 'null safe');
      }
    },
    {
      name: 'In play: oil, burns, ground fire, shots and kills use the passives',
      run: function () {
        ['prisoner', 'swordsman'].forEach(function (kit) {
          var s = arena(kit);
          Engine.stepTurn(s, { type: 'oil' });
          eq(s.player.oilCharges.steel, kit === 'swordsman' ? 10 : 8, kit + ' oil');
        });
        ['prisoner', 'firekeeper'].forEach(function (kit) {
          var s = arena(kit);
          s.player.loadedBolt = 'fire';
          var m = put(s, 'wolf', 10, 8);
          Engine.stepTurn(s, { type: 'crossbow' });
          eq(m.burnTurns, kit === 'firekeeper' ? 4 : 3, kit + ' burn');
          s = arena(kit);
          s.map.fire = new Uint8Array(s.map.tiles.length);
          s.map.fire[8 * s.map.width + 8] = 2;
          Engine.stepTurn(s, WAIT);
          eq(200 - s.player.hp, kit === 'firekeeper' ? 5 : 9, kit + ' ground fire');
        });
        function shot(pinned) {
          var s = arena('crossbowman');
          s.player.stamina = 2;
          var m = put(s, 'wolf', 10, 8, { pinnedTurns: pinned });
          Engine.stepTurn(s, { type: 'crossbow' });
          return { dmg: 90 - m.hp, stamina: s.player.stamina };
        }
        eq(shot(2).dmg - shot(0).dmg, 3, 'bolt bonus');
        eq(shot(2).stamina - shot(0).stamina, 1, 'stamina');
        [[false, 2], [true, 1]].forEach(function (c) {
          var s = arena();
          s.player.stamina = 2;
          put(s, 'wolf', 9, 8, { hp: 1, pack: c[0] });
          Engine.stepTurn(s, HIT);
          eq(s.player.stamina, 2 + c[1] + 1, 'kill refund, pack ' + c[0]);
        });
      }
    },
    {
      name: 'In play: the free fan gets the damage bonus but never pays for itself',
      run: function () {
        var s = arena('crossbowman');
        put(s, 'wolf', 10, 8, { pinnedTurns: 2 });
        Engine.stepTurn(s, { type: 'skill' });
        eq(s.player.stamina, 5, '10 - 5');
      }
    },
    {
      name: 'getPassive: each class has its own passive',
      run: function () {
        eq(Object.keys(Passives.PASSIVES).join(), KIT_IDS.join(), 'kits');
        eq(Passives.getPassive('prisoner').id, 'last_ditch', 'prisoner');
        eq(Passives.getPassive('swordsman').id, 'iron_stance', 'swordsman');
        eq(Passives.getPassive('firekeeper').id, 'emberborn', 'firekeeper');
        eq(Passives.getPassive('crossbowman').id, 'shadow_aim', 'crossbowman');
      }
    },
    {
      name: 'getPassive: unknown and missing kits fall back to the prisoner',
      run: function () {
        [undefined, null, '', 'nobody', 'toString', '__proto__'].forEach(function (id) {
          eq(Passives.getPassive(id).id, 'last_ditch', String(id));
        });
      }
    },
    {
      name: 'Last Ditch: +3 melee at half health or less, rounded down',
      run: function () {
        eq(Passives.getMeleeBonus(make('prisoner', { hp: 16 }), foe(), STATS), 0, '16 of 31');
        eq(Passives.getMeleeBonus(make('prisoner', { hp: 15 }), foe(), STATS), 3, '15 of 31');
        eq(Passives.getMeleeBonus(make('prisoner', { hp: 1 }), foe(), STATS), 3, '1 of 31');
        eq(Passives.getMeleeBonus(make('prisoner', { hp: 20 }), foe(), { maxHp: 40 }), 3, 'exactly half');
      }
    },
    {
      name: 'Last Ditch: uses stats.maxHp first, then the player maximum',
      run: function () {
        var s = make('prisoner', { hp: 18 });
        eq(Passives.getMeleeBonus(s, foe(), { maxHp: 40 }), 3, 'stats');
        eq(Passives.getMeleeBonus(s, foe(), {}), 0, 'stats without maxHp');
        s.player.hp = 15;
        eq(Passives.getMeleeBonus(s, foe()), 3, 'no stats');
      }
    },
    {
      name: 'Last Ditch: a missing kit plays as the prisoner, other classes gain nothing',
      run: function () {
        eq(Passives.getMeleeBonus(make(undefined, { hp: 5 }), foe(), STATS), 3, 'no kit');
        onlyFor('prisoner', 3, 0, function (id) {
          return Passives.getMeleeBonus(make(id, { hp: 5 }), foe(), STATS);
        });
      }
    },
    {
      name: 'Iron Stance: waiting braces the swordsman only',
      run: function () {
        onlyFor('swordsman', true, false, function (id) {
          var s = make(id);
          var braced = Passives.onWait(s);
          eq(s.player.braceTurns, braced ? 1 : undefined, id + ' braceTurns');
          return braced;
        });
      }
    },
    {
      name: 'Iron Stance: waiting twice does not stack',
      run: function () {
        var s = make('swordsman');
        Passives.onWait(s);
        Passives.onWait(s);
        eq(s.player.braceTurns, 1, 'braceTurns');
      }
    },
    {
      name: 'Iron Stance: a brace gives +3 melee once, then is consumed',
      run: function () {
        var s = make('swordsman');
        eq(Passives.getMeleeBonus(s, foe(), STATS), 0, 'before waiting');
        eq(Passives.consumeMeleeBrace(s), false, 'nothing to consume');
        Passives.onWait(s);
        eq(Passives.getMeleeBonus(s, foe(), STATS), 3, 'braced');
        eq(s.player.braceTurns, 1, 'reading the bonus keeps the brace');
        eq(Passives.consumeMeleeBrace(s), true, 'consumed');
        eq(s.player.braceTurns, 0, 'braceTurns');
        eq(Passives.getMeleeBonus(s, foe(), STATS), 0, 'after the strike');
        eq(Passives.getIncomingMeleeReduction(s), 0, 'no guard after the strike');
        eq(Passives.consumeMeleeBrace(s), false, 'only once');
      }
    },
    {
      name: 'Iron Stance: a brace cuts incoming melee by 3 for the swordsman only',
      run: function () {
        eq(Passives.getIncomingMeleeReduction(make('swordsman')), 0, 'not braced');
        onlyFor('swordsman', 3, 0, function (id) {
          return Passives.getIncomingMeleeReduction(make(id, { braceTurns: 1 }));
        });
      }
    },
    {
      name: 'Iron Stance: other classes never use a leftover brace',
      run: function () {
        onlyFor('swordsman', true, false, function (id) {
          var s = make(id, { braceTurns: 1 });
          eq(Passives.getMeleeBonus(s, foe(), STATS), id === 'swordsman' ? 3 : 0, id + ' bonus');
          var used = Passives.consumeMeleeBrace(s);
          eq(s.player.braceTurns, used ? 0 : 1, id + ' braceTurns');
          return used;
        });
      }
    },
    {
      name: 'tickBrace: counts down and stops at 0',
      run: function () {
        var s = make('swordsman', { braceTurns: 2 });
        [1, 0, 0].forEach(function (want) {
          Passives.tickBrace(s);
          eq(s.player.braceTurns, want, 'braceTurns');
        });
        var fresh = make('swordsman');
        Passives.tickBrace(fresh);
        eq(fresh.player.braceTurns, undefined, 'never braced');
      }
    },
    {
      name: 'Iron Stance: oils get 2 extra hits for the swordsman only',
      run: function () {
        onlyFor('swordsman', 2, 0, function (id) {
          return Passives.getOilBonusCharges(make(id));
        });
      }
    },
    {
      name: 'Emberborn: ground fire is halved, rounded up',
      run: function () {
        [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [7, 4]].forEach(function (c) {
          eq(Passives.adjustGroundFireDamage(make('firekeeper'), c[0]), c[1], 'damage ' + c[0]);
        });
        onlyFor('firekeeper', 3, 5, function (id) {
          return Passives.adjustGroundFireDamage(make(id), 5);
        });
      }
    },
    {
      name: 'Emberborn: burns last 1 more turn for the fire-keeper only',
      run: function () {
        onlyFor('firekeeper', 1, 0, function (id) {
          return Passives.getExtraBurnTurns(make(id));
        });
      }
    },
    {
      name: 'Shadow Aim: +3 melee and bolt damage against each debuff',
      run: function () {
        DEBUFFS.forEach(function (key) {
          onlyFor('crossbowman', 3, 0, function (id) {
            return Passives.getMeleeBonus(make(id), foe(key), STATS);
          });
          onlyFor('crossbowman', 3, 0, function (id) {
            return Passives.getBoltBonus(make(id), foe(key));
          });
        });
      }
    },
    {
      name: 'Shadow Aim: several debuffs do not stack',
      run: function () {
        var m = { burnTurns: 2, pinnedTurns: 1, emberMarkTurns: 3 };
        eq(Passives.getMeleeBonus(make('crossbowman'), m, STATS), 3, 'melee');
        eq(Passives.getBoltBonus(make('crossbowman'), m), 3, 'bolt');
      }
    },
    {
      name: 'Shadow Aim: nothing against clean, expired or missing targets',
      run: function () {
        [foe(), foe('burnTurns', 0), foe('pinnedTurns', 0), foe('emberMarkTurns', 0), null, undefined].forEach(function (m) {
          var s = make('crossbowman');
          eq(Passives.getMeleeBonus(s, m, STATS), 0, 'melee');
          eq(Passives.getBoltBonus(s, m), 0, 'bolt');
          eq(Passives.onCrossbowHit(s, m, STATS), 0, 'hit');
          eq(s.player.stamina, 5, 'stamina');
        });
      }
    },
    {
      name: 'Shadow Aim: a bolt into a debuffed enemy restores 1 stamina',
      run: function () {
        DEBUFFS.forEach(function (key) {
          onlyFor('crossbowman', 1, 0, function (id) {
            var s = make(id);
            var gain = Passives.onCrossbowHit(s, foe(key), STATS);
            eq(s.player.stamina, 5 + gain, id + ' stamina');
            return gain;
          });
        });
      }
    },
    {
      name: 'Shadow Aim: stamina never passes the maximum',
      run: function () {
        var s = make('crossbowman', { stamina: 9 });
        Passives.onCrossbowHit(s, foe('burnTurns'), STATS);
        eq(s.player.stamina, 10, '9 to 10');
        eq(Passives.onCrossbowHit(s, foe('burnTurns'), STATS), 1, 'still triggers at the cap');
        eq(s.player.stamina, 10, 'stays 10');
        eq(Passives.onCrossbowHit(s, foe('burnTurns')), 1, 'no stats');
        eq(s.player.stamina, 10, 'player maximum without stats');
        Passives.onCrossbowHit(s, foe('burnTurns'), { maxStamina: 14 });
        eq(s.player.stamina, 11, 'stats maximum first');
      }
    },
    {
      name: 'Kill refund: 1 stamina from pack monsters, 2 from others, for every class',
      run: function () {
        KIT_IDS.forEach(function (id) {
          var s = make(id);
          eq(Passives.getKillStaminaRefund(s, { isPack: true }), 1, id + ' isPack');
          eq(Passives.getKillStaminaRefund(s, { pack: true }), 1, id + ' pack');
          eq(Passives.getKillStaminaRefund(s, { isPack: false }), 2, id + ' not pack');
          eq(Passives.getKillStaminaRefund(s, {}), 2, id + ' normal');
          eq(Passives.getKillStaminaRefund(s, null), 2, id + ' no monster');
        });
      }
    },
    {
      name: 'Every hook is safe without a state, kit or player',
      run: function () {
        var bad = [null, undefined, {}];
        KIT_IDS.forEach(function (id) {
          bad.push({ kit: id });
        });
        bad.forEach(function (s) {
          var kit = s && s.kit;
          var m = foe('burnTurns');
          eq(Passives.getMeleeBonus(s, m, STATS), 0, 'melee');
          eq(Passives.consumeMeleeBrace(s), false, 'consume');
          eq(Passives.getBoltBonus(s, m), kit === 'crossbowman' ? 3 : 0, 'bolt');
          eq(Passives.onCrossbowHit(s, m, STATS), 0, 'hit');
          eq(Passives.getOilBonusCharges(s), kit === 'swordsman' ? 2 : 0, 'oil');
          eq(Passives.onWait(s), false, 'wait');
          Passives.tickBrace(s);
          eq(Passives.getIncomingMeleeReduction(s), 0, 'reduction');
          eq(Passives.adjustGroundFireDamage(s, 5), kit === 'firekeeper' ? 3 : 5, 'ground fire');
          eq(Passives.getExtraBurnTurns(s), kit === 'firekeeper' ? 1 : 0, 'burn');
          eq(Passives.getKillStaminaRefund(s, { isPack: true }), 1, 'pack refund');
          eq(Passives.getKillStaminaRefund(s, {}), 2, 'refund');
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

  NS.TestsPassives = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsPassives;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
