(function (root) {
  'use strict';

  // Let Them Settle It, Reading the Omens and the look line
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Content = NS.Content || (req ? req('./content.js') : null);
  var Elites = NS.Elites || (req ? req('./elites.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Input = NS.Input || (req ? req('./input.js') : null);
  var Look = NS.Look || (req ? req('./look.js') : null);
  var RNG = NS.RNG || (req ? req('./rng.js') : null);

  var KITS = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];
  var AIM_KINDS = {
    slinger: 'slinger_stone',
    toad: 'toad_tongue',
    bounty: 'bounty_bolt',
    ferryman: 'ferry_hook',
    smith: 'smith_shackle'
  };
  var WAIT = { type: 'wait' };

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  // A real run on an emptied floor 1 room, hunter in the open
  function arena(kit, opts) {
    var s = Engine.createGame('OMENS', Object.assign({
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
    Engine.recomputeFov(s);
    return s;
  }

  // Out of energy by default, so it stands still
  function put(s, kind, x, y, extra) {
    var m = Object.assign(MapGen.makeMonster(kind, 'om_' + s.map.monsters.length, x, y, 1), { awake: true, energy: -9000 }, extra);
    s.map.monsters.push(m);
    return m;
  }

  // Shooter at (x, y) aiming west, ready to loose on its next action
  function aimWest(s, kind, x, y, reach) {
    var m = put(s, kind, x, y, { energy: 100 });
    var tiles = [];
    for (var i = 1; i <= (reach || 6); i++) tiles.push({ x: x - i, y: y });
    m.aim = { kind: AIM_KINDS[kind], monsterId: m.id, fromX: x, fromY: y, dx: -1, dy: 0, tiles: tiles };
    s.pendingAims.push(m.aim);
    return m;
  }

  function logged(s, key) {
    return s.log.some(function (e) { return e.key === key; });
  }

  var TESTS = [
    {
      name: 'Settle It: a stone, tongue, bolt or hook that kills another monster pays the player in full',
      run: function () {
        ['slinger', 'toad', 'bounty', 'ferryman'].forEach(function (kind) {
          var s = arena();
          s.player.stamina = 1;
          aimWest(s, kind, 13, 8);
          var victim = put(s, 'drowned', 11, 8, { hp: 2 });
          Elites.applyAffix(victim, 'hasted');
          victim.hp = 2;
          var res = Engine.stepTurn(s, { type: 'swap_blade', blade: 'silver' });
          eq(s.player.xp, victim.xp, kind + ' xp');
          eq(s.kills, 1, kind + ' kill');
          eq(s.areaKills, 1, kind + ' kill coin');
          eq(s.player.coins || 0, 4, kind + ' elite coins');
          eq(s.player.stamina, 4, kind + ' stamina: 1 + 1 regen + 2 refund');
          ok(logged(s, 'log.settled_grudge'), kind + ' log line');
          ok(res.events.some(function (e) { return e.type === 'monster_die' && e.countKill; }), kind + ' counted');
        });
      }
    },
    {
      name: 'Settle It: summoned monsters pay nothing, and Snag-Crown\'s wolves are marked as summoned',
      run: function () {
        ['slinger', 'toad', 'bounty', 'ferryman'].forEach(function (kind) {
          ['drowned', 'wolf'].forEach(function (prey) {
            var s = arena();
            s.player.stamina = 1;
            aimWest(s, kind, 13, 8);
            put(s, prey, 11, 8, { hp: 2, summoned: true });
            Engine.stepTurn(s, { type: 'swap_blade', blade: 'silver' });
            eq(s.map.monsters.length, 1, kind + ' killed the ' + prey);
            eq([s.player.xp, s.kills, s.areaKills, s.player.coins || 0, s.player.stamina].join(), '0,0,0,0,2', kind + ' vs ' + prey);
            ok(!logged(s, 'log.settled_grudge'), 'no credit line');
          });
        });
        var b = arena();
        put(b, 'boss', 11, 8, { energy: 0, summonCooldown: 0, rootCooldown: 9 });
        Engine.stepTurn(b, WAIT);
        var wolf = b.map.monsters.filter(function (m) { return m.kind === 'wolf'; })[0];
        ok(wolf && wolf.summoned, 'boss wolf is marked');
        // Felling one yourself still pays, as before
        wolf.hp = 1;
        wolf.x = 9;
        wolf.y = 8;
        Engine.stepTurn(b, { type: 'move', dx: 1, dy: 0 });
        ok(b.player.xp > 0, 'own kill of a summoned wolf pays');
      }
    },
    {
      name: 'Omens: over 1500 random boards the preview names the same victim and damage as the shot',
      run: function () {
        var rng = RNG.createRng('omens');
        var seen = { player: 0, monster: 0, post: 0, none: 0 };
        for (var n = 0; n < 1500; n++) {
          var kind = Object.keys(AIM_KINDS)[n % 5];
          var s = arena(KITS[n % 4], { difficulty: n % 3 ? 'normal' : 'easy' });
          s.player.hp = s.player.maxHp = 500;
          s.player.baseArmor = rng.int(0, 6);
          s.player.x = rng.int(6, 11);
          s.player.y = rng.int(7, 8);
          aimWest(s, kind, 13, 8, rng.int(2, 7));
          for (var x = 6; x <= 12; x++) {
            if (x === s.player.x && s.player.y === 8) continue;
            var roll = rng.int(0, 19);
            if (roll === 0) s.map.tiles[8 * s.map.width + x] = MapGen.TILE.POST;
            else if (roll === 1) s.map.tiles[8 * s.map.width + x] = MapGen.TILE.WALL;
            else if (roll === 2) put(s, 'drowned', x, 8, { hp: 400, maxHp: 400 });
            else if (roll === 3) put(s, 'wraith', x, 8, { hp: 400, maxHp: 400, intangibleTurns: rng.int(0, 1) * 5 });
          }
          Engine.recomputeFov(s);
          var before = JSON.stringify([s.player, s.map.monsters, s.log]);
          var pre = Engine.getAimPreview(s, s.pendingAims[0]);
          eq(JSON.stringify([s.player, s.map.monsters, s.log]), before, 'preview changes nothing');
          var shooterId = s.pendingAims[0].monsterId;
          // Swapping blades keeps the hunter in place without bracing
          var ev = Engine.stepTurn(s, { type: 'swap_blade', blade: s.player.blade === 'steel' ? 'silver' : 'steel' }).events;
          var pHit = ev.filter(function (e) { return e.type === 'player_hit' && e.attackerId === shooterId; })[0];
          var mHit = ev.filter(function (e) { return e.type === 'monster_hit'; })[0];
          var shot = ev.filter(function (e) { return e.type === 'projectile'; })[0];
          var tag = kind + ' #' + n;
          eq(JSON.stringify(shot.tiles), JSON.stringify(pre.tiles), tag + ' flight');
          eq(!!pHit, pre.hitType === 'player', tag + ' player hit');
          eq(!!mHit, pre.hitType === 'monster', tag + ' monster hit');
          if (pHit) eq(pHit.amount, pre.damage, tag + ' player damage');
          if (mHit && pre.monster) {
            eq(mHit.monsterId, pre.monster.id, tag + ' victim');
            eq(mHit.amount, pre.damage, tag + ' monster damage');
          }
          seen[pre.hitType || 'none']++;
        }
        ok(seen.player > 50 && seen.monster > 50 && seen.post > 10 && seen.none > 50, 'all outcomes met: ' + JSON.stringify(seen));
      }
    },
    {
      name: 'Omens: follows the player, hides unseen victims, ends with the shooter',
      run: function () {
        var s = arena();
        var sl = aimWest(s, 'slinger', 12, 8);
        var aim = s.pendingAims[0];
        eq(Engine.getAimPreview(s, aim).tiles.length, 4, 'ends at the player');
        s.player.y = 9;
        eq(Engine.getAimPreview(s, aim).hitType, null, 'stepped aside');
        s.player.y = 8;
        s.player.x = 9;
        eq(Engine.getAimPreview(s, aim).tiles.length, 3, 'closer');
        put(s, 'drowned', 11, 8);
        eq(Engine.getAimPreview(s, aim).monster.kind, 'drowned', 'cover');
        s.visible.fill(0);
        var dark = Engine.getAimPreview(s, aim);
        eq(dark.monster, null, 'unseen victim is not named');
        eq(dark.damage, 0, 'nor its damage');
        sl.hp = 0;
        eq(Engine.getAimPreview(s, aim), null, 'dead shooter');
      }
    },
    {
      name: 'Look: blows to kill match real combat for every class, blade, oil, mark and elite',
      run: function () {
        var kinds = ['drowned', 'wolf', 'wraith', 'slinger', 'toad', 'hound', 'boss', 'ferryman', 'smith'];
        KITS.forEach(function (kit) {
          kinds.forEach(function (kind) {
            ['steel', 'silver'].forEach(function (blade) {
              for (var v = 0; v < 6; v++) {
                var s = arena(kit);
                var p = s.player;
                p.blade = blade;
                p.hp = p.maxHp = 300;
                var m = put(s, kind, 9, 8);
                m.noFlee = true;
                if (v === 1) p.oilCharges[blade] = 2;
                if (v === 2) { m.emberMarkTurns = 3; p.perks.push('headsman'); }
                if (v === 3) { p.swapBonusTurns = 2; p.perks.push('turning_blade'); p.braceTurns = 1; }
                if (v === 4 && !m.isBoss) Elites.applyAffix(m, 'armored');
                if (v === 5) { m.pinnedTurns = 2; m.stuckTurns = kind === 'ferryman' ? 2 : 0; m.cooledTurns = kind === 'smith' ? 5 : 0; p.hp = 100; }
                var range = Look.describe(s, m).toKill;
                var blows = 0;
                while (m.hp > 0 && blows < 400) {
                  m.intangibleTurns = 0;
                  s.status = 'playing';
                  Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
                  blows++;
                }
                ok(
                  blows >= range.min && blows <= range.max,
                  [kit, kind, blade, 'case ' + v].join(' ') + ': took ' + blows + ', promised ' + JSON.stringify(range)
                );
                if (v < 5) eq(range.min, range.max, 'nothing timed, so one number');
              }
            });
          });
        });
      }
    },
    {
      name: 'Look: blows to die match real fights for all monsters, with armour, Easy, Stubborn and elites',
      run: function () {
        Object.keys(Content.MONSTERS).forEach(function (kind) {
          for (var v = 0; v < 5; v++) {
            var s = arena(KITS[v % 4], { difficulty: v === 1 ? 'easy' : 'normal' });
            var p = s.player;
            p.hp = p.maxHp = 60;
            if (v === 2) p.baseArmor = 3;
            if (v === 3) p.perks.push('stubborn');
            var m = put(s, kind, 9, 8, { energy: 0, hp: 900, maxHp: 900, noFlee: true });
            if (v === 4 && !m.isBoss) Elites.applyAffix(m, 'smoldering');
            var range = Look.describe(s, m).toDie;
            var blows = 0;
            for (var turn = 0; turn < 600 && s.status === 'playing'; turn++) {
              if (kind === 'boss') m.summonCooldown = 9;
              // Off the stage: only this monster's own blows count
              s.pendingBells = [];
              s.pendingFloods = [];
              if (m.bellCooldown !== undefined) m.bellCooldown = 9;
              p.potions = 0;
              if (kind === 'copyist') m.pinnedTurns = 2; // would rather walk away
              Engine.stepTurn(s, { type: 'swap_blade', blade: p.blade === 'steel' ? 'silver' : 'steel' }).events.forEach(function (e) {
                if (e.type === 'player_hit' && e.kind !== 'fire') blows++;
              });
            }
            eq(s.status, 'dead', kind + ' case ' + v + ' ends');
            ok(
              blows >= range.min && blows <= range.max,
              kind + ' case ' + v + ': took ' + blows + ', promised ' + JSON.stringify(range)
            );
          }
        });
      }
    },
    {
      name: 'Look: curses count, unseen monsters stay unknown, and looking costs nothing',
      run: function () {
        var s = arena();
        var near = put(s, 'wolf', 9, 8);
        var far = put(s, 'drowned', 8, 12);
        var before = JSON.stringify(s);
        ok(Look.describe(s, near) && Look.describe(s, far), 'both seen');
        eq(Look.nextId(s, null), near.id, 'nearest first');
        eq(Look.nextId(s, near.id), far.id, 'then the next');
        eq(Look.nextId(s, far.id), null, 'then none');
        eq(Look.findVisibleAt(s, 8, 12), far, 'under the pointer');
        eq(JSON.stringify(s), before, 'nothing changed, no turn spent');
        s.visible.fill(0);
        eq(Look.describe(s, near), null, 'unseen');
        eq(Look.findVisibleAt(s, 9, 8), null, 'unseen under the pointer');
        eq(Look.nextId(s, null), null, 'unseen by key');

        function bossLine(curses) {
          var b = arena('prisoner', { curses: curses });
          b.map = Engine.buildFloorForState(Object.assign(b, { floor: 5 }), 5);
          var boss = b.map.monsters.filter(function (m) { return m.isBoss; })[0];
          b.player.x = boss.x - 1;
          b.player.y = boss.y;
          Engine.recomputeFov(b);
          return Look.describe(b, boss);
        }
        var plain = bossLine([]);
        var cursed = bossLine(['blood_moon']);
        ok(cursed.maxHp > plain.maxHp && cursed.toKill.min > plain.toKill.min, 'Blood Moon takes more blows');

        eq(Look.formatRange({ min: 2, max: 2 }), '2', 'one number');
        eq(Look.formatRange({ min: 2, max: 5 }), '2–5', 'range');
        eq(Look.formatRange({ min: 2, max: 2, open: true }), '2+', 'healer');
        eq(Input.mapKeyEvent({ code: 'KeyL', key: 'ㅣ' }, { screen: 'playing' }).type, 'look_next', 'L in Korean IME');
        ['look.line', 'look.idle', 'help.ctrl_look', 'log.settled_grudge', 'canvas.aim_lethal'].forEach(function (key) {
          ok(I18n.t('en', key) !== key && I18n.t('ko', key) !== I18n.t('en', key), key + ' in both languages');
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

  NS.TestsOmens = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsOmens;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
