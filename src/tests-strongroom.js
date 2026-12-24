(function (root) {
  'use strict';

  // Bailiff's Strongroom: placement, price, choice, saves, input and text
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Content = NS.Content || (req ? req('./content.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Input = NS.Input || (req ? req('./input.js') : null);
  var Strongroom = NS.Strongroom || (req ? req('./strongroom.js') : null);
  var CONFIG = Strongroom.STRONGROOM_CONFIG;
  var UP = { type: 'move', dx: 0, dy: -1 };

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  function onFloor(seed, floor, gear, opts) {
    var s = Engine.createGame(seed, opts);
    if (gear) s.player.gear = gear.slice();
    s.floor = floor;
    s.areaIndex = floor < 6 ? 0 : floor < 10 ? 1 : 2;
    s.map = Engine.buildFloorForState(s, floor);
    s.player.x = s.map.startPos.x;
    s.player.y = s.map.startPos.y;
    Engine.recomputeFov(s);
    return s;
  }

  // Standing at the bars, no enemies about
  function atBars(seed, column) {
    var s = onFloor(seed, CONFIG.floor);
    s.map.monsters = [];
    s.player.oils = 2;
    s.player.x = s.map.strongroom.x + (column || 0);
    s.player.y = s.map.strongroom.y + 1;
    Engine.recomputeFov(s);
    return s;
  }

  function reload(s) {
    var back = Save.deserializeState(JSON.stringify(Save.serializeState(s)));
    ok(back, 'save loads');
    return back;
  }

  var TESTS = [
    {
      name: 'Strongroom: one on floor 4 of every run, three unowned relics, in solid wall with the way down untouched (200 seeds)',
      run: function () {
        for (var i = 0; i < 200; i++) {
          var tag = 'ROOM-' + i;
          var s = Engine.createGame(tag);
          for (var f = 1; f <= 8; f++) {
            if (f > 1) {
              s.floor = f;
              s.areaIndex = f < 6 ? 0 : 1;
              s.map = Engine.buildFloorForState(s, f);
            }
            var loose = s.map.items.filter(function (it) { return it.type === 'gear'; });
            if (CONFIG.looseByFloor[f] !== undefined) eq(loose.length, CONFIG.looseByFloor[f], tag + ' loose relics on floor ' + f);
            eq(!!s.map.strongroom, f === CONFIG.floor, tag + ' room on floor ' + f);
            if (s.map.strongroom) checkRoom(s, tag);
            loose.forEach(function (it) { s.player.gear.push(it.gearId); });
          }
        }

        function checkRoom(s, tag) {
          var r = s.map.strongroom;
          var m = s.map;
          eq(r.relics.length, 3, tag + ' relics');
          eq(new Set(r.relics).size, 3, tag + ' different');
          r.relics.forEach(function (id) {
            ok(Content.getGearById(id) && s.player.gear.indexOf(id) < 0, tag + ' offers an owned relic ' + id);
          });
          var dist = MapGen.bfsDistances(m.tiles, m.width, m.height, m.startPos.x, m.startPos.y);
          ok(dist[m.stairsPos.y * m.width + m.stairsPos.x] > 0, tag + ' stairs reachable');
          for (var c = 0; c < Strongroom.WIDTH; c++) {
            eq(m.tiles[r.y * m.width + r.x + c], MapGen.TILE.WALL, tag + ' front');
            eq(m.tiles[(r.y - 1) * m.width + r.x + c], MapGen.TILE.WALL, tag + ' back');
            ok(dist[(r.y + 1) * m.width + r.x + c] > 0, tag + ' bars reachable');
          }
        }
      }
    },
    {
      name: 'Strongroom: the pass changes nothing but loose relics (tiles, monsters and other items equal with it off)',
      run: function () {
        function look(on, seed, f) {
          CONFIG.enabled = on;
          try {
            var s = onFloor(seed, f);
            return JSON.stringify([
              Array.from(s.map.tiles),
              s.map.monsters,
              s.map.items.filter(function (it) { return it.type !== 'gear'; })
            ]);
          } finally {
            CONFIG.enabled = true;
          }
        }
        for (var i = 0; i < 20; i++) {
          for (var f = 1; f <= 5; f++) eq(look(true, 'SAME-' + i, f), look(false, 'SAME-' + i, f), 'seed ' + i + ' floor ' + f);
        }
      }
    },
    {
      name: 'Strongroom: reading and leaving are free, taking costs one oil, and the other two never turn up again',
      run: function () {
        for (var pick = 0; pick < 3; pick++) {
          var s = atBars('TAKE-' + pick, pick);
          var turns = s.turns;
          var before = JSON.stringify(s.player.gear);
          var res = Engine.stepTurn(s, UP);
          eq(res.acted, false, 'opening is not a turn');
          eq(s.status, 'strongroom', 'open');
          eq(Engine.stepTurn(s, { type: 'wait' }).acted, false, 'no acting while reading');
          ok(Strongroom.leave(s), 'leaves');
          eq([s.status, s.player.oils, JSON.stringify(s.player.gear), s.turns].join(), ['playing', 2, before, turns].join(), 'leaving is free');

          Engine.stepTurn(s, UP);
          var ids = s.map.strongroom.relics.slice();
          var hp = [s.player.hp, s.player.maxHp];
          eq(Engine.chooseStrongroom(s, 3).ok, false, 'the empty shelf gives nothing');
          eq(Engine.chooseStrongroom(s, pick).ok, true, 'takes');
          var bonus = Content.getGearById(ids[pick]).effects.maxHp || 0;
          eq([s.player.hp, s.player.maxHp].join(), [hp[0] + bonus, hp[1] + bonus].join(), 'max HP effect');
          eq(s.player.oils, 1, 'price');
          eq(s.turns, turns, 'no turn passes');
          ok(s.player.gear.indexOf(ids[pick]) >= 0, 'carried');
          eq(s.log[s.log.length - 1].key, 'log.strongroom_after', 'the label is noticed');

          // The shelf can still be read, but nothing more can be taken
          Engine.stepTurn(s, UP);
          eq(s.status, 'strongroom', 'can look again');
          eq(Engine.chooseStrongroom(s, (pick + 1) % 3).reason, 'already_taken', 'one per claimant');
          eq(s.player.oils, 1, 'not charged twice');
          Strongroom.leave(s);

          var lost = ids.filter(function (id, i) { return i !== pick; });
          for (var f = 5; f <= 11; f++) {
            s.floor = f;
            s.areaIndex = f < 6 ? 0 : f < 10 ? 1 : 2;
            s.map = Engine.buildFloorForState(s, f);
            s.map.items.forEach(function (it) {
              ok(ids.indexOf(it.gearId) < 0, 'floor ' + f + ' has ' + it.gearId + ' again, lost: ' + lost);
            });
          }
        }
      }
    },
    {
      name: 'Strongroom: no oil means no relic, and coming back with oil works',
      run: function () {
        var s = atBars('POOR');
        s.player.oils = 0;
        Engine.stepTurn(s, UP);
        eq(s.status, 'strongroom', 'can still read');
        eq(Strongroom.getOffer(s).canPay, false, 'cannot pay');
        eq(Engine.chooseStrongroom(s, 0).reason, 'no_oil', 'refused');
        eq(s.map.strongroom.taken, null, 'still there');
        Strongroom.leave(s);
        s.player.oils = 1;
        Engine.stepTurn(s, UP);
        eq(Engine.chooseStrongroom(s, 0).ok, true, 'later');
      }
    },
    {
      name: 'Strongroom: with two unowned relics it shows two, with fewer there is no room',
      run: function () {
        var all = Content.GEAR.map(function (g) { return g.id; });
        eq(onFloor('FEW', CONFIG.floor, all.slice(0, 10)).map.strongroom.relics.length, 2, 'two left');
        eq(onFloor('FEW', CONFIG.floor, all.slice(0, 11)).map.strongroom, undefined, 'one left');
        eq(onFloor('FEW', CONFIG.floor, all).map.strongroom, undefined, 'none left');
      }
    },
    {
      name: 'Strongroom: the choice survives save and reload; older and damaged saves still load',
      run: function () {
        var s = atBars('SAVE');
        var shown = JSON.stringify(s.map.strongroom);
        eq(JSON.stringify(reload(s).map.strongroom), shown, 'same shelves before choosing');

        Engine.stepTurn(s, UP);
        var mid = reload(s);
        eq(mid.status, 'playing', 'reload while reading puts you at the bars');
        Engine.stepTurn(mid, UP);
        eq(mid.status, 'strongroom', 'and they open again');

        Engine.chooseStrongroom(s, 1);
        var taken = s.map.strongroom.taken;
        var back = reload(s);
        eq(back.map.strongroom.taken, taken, 'taken');
        ok(back.player.gear.indexOf(taken) >= 0, 'still carried');
        s.map.strongroom.relics.forEach(function (id) { eq(back.spawnedGearIds[id], true, id + ' stays out of play'); });
        Engine.stepTurn(back, UP);
        eq(Engine.chooseStrongroom(back, 0).reason, 'already_taken', 'no second one after a reload');

        var old = Save.serializeState(atBars('SAVE'));
        delete old.map.strongroom;
        var oldBack = Save.deserializeState(JSON.stringify(old));
        ok(oldBack && !oldBack.map.strongroom, 'a save from before has no room and loads');
        eq(Engine.stepTurn(oldBack, UP).acted, false, 'the wall is a wall');
        eq(oldBack.status, 'playing', 'nothing opens');

        [{}, { x: 1, y: 1, relics: ['nonsense'] }, { x: 99, y: 5, relics: ['waders', 'salt_charm'] }, 'x'].forEach(function (bad) {
          old.map.strongroom = bad;
          var b = Save.deserializeState(JSON.stringify(old));
          ok(b && !b.map.strongroom, 'bad room data is dropped: ' + JSON.stringify(bad));
        });
      }
    },
    {
      name: 'Strongroom: keys 1 to 4 and Escape work (also with a Korean IME), and every line exists in both languages',
      run: function () {
        var ctx = { screen: 'strongroom' };
        eq(Input.mapKeyEvent({ code: 'Digit2', key: '2' }, ctx).index, 1, 'choose');
        eq(Input.mapKeyEvent({ code: 'Digit4', key: '4' }, ctx).type, 'read_shelf', 'shelf');
        eq(Input.mapKeyEvent({ code: 'Escape', key: 'Escape' }, ctx).type, 'leave_strongroom', 'leave');
        eq(Input.mapKeyEvent({ code: 'KeyW', key: 'ㅈ' }, ctx), null, 'no walking behind the shelves');
        ['title', 'story', 'rule', 'subtitle', 'price', 'no_oil', 'taken', 'locked', 'shelf', 'shelf_read', 'leave'].map(function (k) {
          return 'strongroom.' + k;
        }).concat(['log.strongroom_here', 'log.strongroom_take', 'log.strongroom_after']).forEach(function (key) {
          var en = I18n.t('en', key);
          var ko = I18n.t('ko', key);
          ok(en !== key && ko !== key && en !== ko, key + ' in both languages');
        });
        // Approved story text, word for word
        eq(I18n.t('en', 'strongroom.rule'), 'ONE ITEM PER CLAIMANT. The dead need not apply.', 'rule');
        eq(I18n.t('ko', 'strongroom.rule'), '청구인 한 명당 한 점. 사망자는 신청할 수 없음.', 'rule in Korean');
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

  NS.TestsStrongroom = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsStrongroom;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
