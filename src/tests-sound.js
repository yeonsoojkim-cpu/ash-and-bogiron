(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Sound = NS.Sound || (typeof require === 'function' ? require('./sound.js') : null);
  var Input = NS.Input || (typeof require === 'function' ? require('./input.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  function names(events, action, acted) {
    return Sound.soundsForTurn(events, action, acted)
      .map(function (s) {
        return s.name;
      })
      .sort()
      .join();
  }

  var TESTS = [
    {
      name: 'Sound: every tune has full bars and plays real notes',
      run: function () {
        Object.keys(Sound.TRACKS).forEach(function (k) {
          var c = Sound.compile(Sound.TRACKS[k]);
          assert(c.length > 10 && c.ev.length > 50, k + ' too short');
          c.ev.forEach(function (e) {
            assert(isFinite(e.t) && e.t < c.length && isFinite(e.n) && e.d > 0, k + ' bad note');
          });
        });
      }
    },
    {
      name: 'Sound: each turn plays the right effects, at most five',
      run: function () {
        var hit = [{ type: 'player_attack', monsterId: 'a' }, { type: 'monster_hit', monsterId: 'a', effective: true }];
        var weak = [{ type: 'player_attack', monsterId: 'a' }, { type: 'monster_hit', monsterId: 'a', effective: false }];
        assert(names(hit) === 'sword', 'right blade');
        assert(names(weak) === 'clank', 'wrong blade');
        assert(names([{ type: 'player_attack', monsterId: 'a' }]) === 'clank', 'mist');
        assert(names([], { type: 'crossbow' }, true) === 'reload', 'reload');
        assert(names([{ type: 'player_shoot' }], { type: 'crossbow' }, true) === 'crossbow', 'shoot');
        assert(names([], { type: 'potion' }, false) === '', 'no potion left');
        assert(names([{ type: 'player_hit' }, { type: 'death' }]) === 'death', 'death replaces hurt');
        assert(names([{ type: 'monster_die', isBoss: true }]) === 'kill,relic', 'boss');
        assert(names([{ type: 'pickup', itemType: 'gear' }]) === 'relic', 'relic');
        var all = Object.keys(Sound.EVENT_SFX).map(function (t) {
          return { type: t };
        });
        assert(Sound.soundsForTurn(all).length === Sound.MAX_PER_TURN, 'cap');
        Object.keys(Sound.EVENT_SFX).forEach(function (t) {
          assert(Sound.ORDER.indexOf(Sound.EVENT_SFX[t]) >= 0, t + ' has no order');
        });
      }
    },
    {
      name: 'Sound: each place has its own tune',
      run: function () {
        function track(floor, status, extra) {
          var s = { floor: floor, status: status || 'playing' };
          for (var k in extra || {}) s[k] = extra[k];
          return Sound.trackFor(s, false, Content.getAreaForFloor(floor));
        }
        assert(Sound.trackFor(null, true, null) === 'title', 'title');
        assert(track(1) === 'dungeon' && track(5) === 'boss', 'ruins');
        assert(track(6) === 'marsh' && track(9) === 'boss', 'marsh');
        assert(track(10) === 'forest' && track(12) === 'boss', 'forest');
        assert(track(5, 'village') === 'village' && track(9, 'route') === 'village', 'village');
        assert(track(12, 'victory') === 'victory' && track(3, 'dead') === null, 'end');
        assert(track(1, 'playing', { isTutorial: true }) === 'dungeon', 'tutorial');
      }
    },
    {
      name: 'Sound: footsteps, and a background for each place',
      run: function () {
        assert(names([], { type: 'move' }, true) === 'step', 'walking');
        assert(names([], { type: 'move' }, false) === '', 'bumping a wall');
        assert(names([{ type: 'player_attack', monsterId: 'a' }], { type: 'move' }, true) === 'clank', 'attack, no step');
        assert(names([{ type: 'descend' }], { type: 'move' }, true) === 'stairs', 'stairs');
        assert(Sound.placeFor('boss', 5) === 'dungeon' && Sound.placeFor('boss', 9) === 'marsh' && Sound.placeFor('boss', 12) === 'forest', 'boss floors');
        assert(Sound.placeFor('village', 5) === 'village' && Sound.placeFor('title', 0) === null && Sound.placeFor(null, 3) === null, 'others');
        ['dungeon', 'marsh', 'forest', 'village'].forEach(function (k) {
          assert(Sound.AMBIENCE[k] && Sound.placeFor(k, 1) === k, k);
        });
      }
    },
    {
      name: 'Sound: N key, saved settings and both languages',
      run: function () {
        ['title', 'playing', 'village', 'end'].forEach(function (s) {
          var m = Input.mapKeyEvent({ code: 'KeyN', key: 'ㅜ' }, { screen: s });
          assert(m && m.type === 'toggle_sound', s);
        });
        assert(Input.mapKeyEvent({ code: 'KeyN', key: 'n' }, { screen: 'title', inTextInput: true }) === null, 'typing');
        var data = {};
        var store = {
          getItem: function (k) {
            return k in data ? data[k] : null;
          },
          setItem: function (k, v) {
            data[k] = String(v);
          }
        };
        assert(JSON.stringify(Storage.loadSound(store)) === '{"on":true,"volume":100,"music":60,"fx":60}', 'default');
        Storage.saveSound({ on: false, volume: 35, music: 0, fx: 250 }, store);
        assert(JSON.stringify(Storage.loadSound(store)) === '{"on":false,"volume":35,"music":0,"fx":100}', 'saved');
        data[Storage.SOUND_STORAGE_KEY] = '{broken';
        assert(Storage.loadSound(store).on === true, 'broken data');
        ['ui.volume_aria', 'ui.sound_on', 'ui.sound_off', 'help.sound_music', 'help.sound_fx', 'help.ctrl_sound'].forEach(function (k) {
          assert(I18n.t('en', k) !== k && I18n.t('ko', k) !== k && I18n.t('en', k) !== I18n.t('ko', k), k);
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

  NS.TestsSound = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsSound;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
