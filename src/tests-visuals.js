(function (root) {
  'use strict';

  // Visual effects: state & RNG invariance, settings persistence, lighter mode, heavy thresholds,
  // all warning types, and renderer smoke tests across areas, classes, bosses, and languages.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Storage = NS.Storage || (req ? req('./storage.js') : null);
  var Visuals = NS.Visuals || (req ? req('./visuals.js') : null);
  var Renderer = NS.Renderer || (req ? req('./renderer.js') : null);
  var Elites = NS.Elites || (req ? req('./elites.js') : null);
  if (req && !NS.SpriteData) req('./sprite-data.js');
  if (req && !NS.PhoneText) req('./i18n-phone.js');

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  function makeFakeCanvas() {
    var painter = new Proxy({}, {
      get: function (o, k) {
        if (k in o) return o[k];
        if (k === 'measureText') return function (s) { return { width: String(s || '').length * 8 }; };
        return function () {
          return { addColorStop: function () {}, width: 0, height: 0, data: new Uint8ClampedArray(16) };
        };
      },
      set: function (o, k, v) { o[k] = v; return true; }
    });
    return { width: 864, height: 528, getContext: function () { return painter; } };
  }

  function makeFakeStore() {
    var data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; }
    };
  }

  function snapshotStateAndRng(state) {
    var stateJson = JSON.stringify(state);
    var probe = [];
    for (var i = 0; i < 16; i++) probe.push(state.rng.next());
    return stateJson + '|RNG:' + probe.join(',');
  }

  var TESTS = [
    {
      name: 'Visuals: game state and RNG are bit-for-bit identical across full, light, off, and reducedMotion',
      run: function () {
        var configs = [
          { mode: 'full', reducedMotion: false },
          { mode: 'light', reducedMotion: false },
          { mode: 'off', reducedMotion: false },
          { mode: 'full', reducedMotion: true }
        ];
        var actions = [
          { type: 'wait' },
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'oil' },
          { type: 'fire' },
          { type: 'crossbow' },
          { type: 'wait' },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'skill' },
          { type: 'swap_blade', blade: 'steel' },
          { type: 'wait' }
        ];

        ['bog_ruins', 'drowned_marsh', 'ash_forest'].forEach(function (areaName, areaIdx) {
          var floor = areaIdx === 0 ? 3 : areaIdx === 1 ? 7 : 10;
          var runs = configs.map(function (cfg) {
            var s = Engine.createGame('VIS-INV-' + areaName, {
              unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
              kit: 'swordsman'
            });
            s.floor = floor;
            s.areaIndex = areaIdx;
            s.map = Engine.buildFloorForState(s, floor);
            s.player.x = s.map.startPos.x;
            s.player.y = s.map.startPos.y;
            Engine.recomputeFov(s);
            var r = Renderer.createRenderer(makeFakeCanvas());
            r.setVisuals(cfg);
            r.snapCamera(s);
            return { s: s, r: r, cfg: cfg };
          });

          for (var step = 0; step < actions.length; step++) {
            var baseJson = null;
            for (var c = 0; c < runs.length; c++) {
              var run = runs[c];
              if (run.s.status === 'playing') {
                var res = Engine.stepTurn(run.s, actions[step]);
                if (res.events && res.events.length) run.r.spawnEvents(res.events, run.s);
              }
              run.r.render(run.s, 1000 + step * 200, 'en', { showMinimap: true, hintsEnabled: true });
              var curJson = JSON.stringify(run.s);
              if (c === 0) baseJson = curJson;
              else eq(curJson, baseJson, areaName + ' step ' + step + ' mode=' + run.cfg.mode + ' reduced=' + run.cfg.reducedMotion);
            }
          }

          var baseFinal = snapshotStateAndRng(runs[0].s);
          for (var k = 1; k < runs.length; k++) {
            eq(
              snapshotStateAndRng(runs[k].s),
              baseFinal,
              areaName + ' final state+RNG mode=' + runs[k].cfg.mode + ' reduced=' + runs[k].cfg.reducedMotion
            );
          }
        });
      }
    },
    {
      name: 'Visuals settings: defaults for desktop vs phone, storage round-trip, validation, and cycling',
      run: function () {
        var store = makeFakeStore();
        var defDesktop = Storage.loadVisuals(false, store);
        eq(defDesktop.mode, Visuals.DEFAULT_DESKTOP_MODE, 'desktop default');
        eq(defDesktop.reducedMotion, false, 'desktop reducedMotion default');

        var defPhone = Storage.loadVisuals(true, store);
        eq(defPhone.mode, Visuals.DEFAULT_PHONE_MODE, 'phone default');
        eq(defPhone.reducedMotion, false, 'phone reducedMotion default');

        ok(Storage.saveVisuals({ mode: 'off', reducedMotion: true }, store), 'save visuals');
        var loaded = Storage.loadVisuals(true, store);
        eq(loaded.mode, 'off', 'saved mode wins over phone default');
        eq(loaded.reducedMotion, true, 'saved reducedMotion');

        store.setItem(Storage.VISUALS_STORAGE_KEY, '{bad json');
        eq(Storage.loadVisuals(false, store).mode, Visuals.DEFAULT_DESKTOP_MODE, 'corrupted json falls back');

        store.setItem(Storage.VISUALS_STORAGE_KEY, JSON.stringify({ mode: 'ultra', reducedMotion: 1 }));
        var cleaned = Storage.loadVisuals(true, store);
        eq(cleaned.mode, Visuals.DEFAULT_PHONE_MODE, 'unknown mode falls back to device default');
        eq(cleaned.reducedMotion, true, 'truthy reducedMotion coerced');

        eq(Visuals.nextMode('full'), 'light', 'full -> light');
        eq(Visuals.nextMode('light'), 'off', 'light -> off');
        eq(Visuals.nextMode('off'), 'full', 'off -> full');
      }
    },
    {
      name: 'Visuals: heavy blow thresholds, feel shake rules, and white-to-hot flash',
      run: function () {
        var normalState = Engine.createGame('HEAVY-N', { kit: 'prisoner', difficulty: 'normal' });
        var easyState = Engine.createGame('HEAVY-E', { kit: 'prisoner', difficulty: 'easy' });

        // Player hit >= 20% maxHp
        eq(Visuals.isHeavy({ type: 'player_hit', amount: 8 }, normalState), false, '8/42 not heavy');
        eq(Visuals.isHeavy({ type: 'player_hit', amount: 9 }, normalState), true, '9/42 heavy');
        eq(Visuals.isHeavy({ type: 'player_hit', amount: 12 }, easyState), false, '12/63 not heavy on Easy');
        eq(Visuals.isHeavy({ type: 'player_hit', amount: 13 }, easyState), true, '13/63 heavy on Easy');

        // Monster hit scales with class attack
        var thresh = Visuals.heavyMonsterThreshold(normalState);
        eq(Visuals.isHeavy({ type: 'monster_hit', amount: thresh - 1 }, normalState), false, 'ordinary strike not heavy');
        eq(Visuals.isHeavy({ type: 'monster_hit', amount: thresh }, normalState), true, 'threshold strike is heavy');

        // Feel: shake only on heavy hits / boss deaths, never on ordinary hits
        var plainFeel = Visuals.feelForTurn([{ type: 'monster_hit', amount: 7 }], normalState);
        eq(plainFeel.mag, 0, 'ordinary hit has no shake');
        eq(plainFeel.freezeMs, 0, 'ordinary hit has no freeze');

        var heavyFeel = Visuals.feelForTurn([{ type: 'monster_hit', amount: 20 }], normalState);
        ok(heavyFeel.mag >= 5 && heavyFeel.freezeMs > 0, 'heavy hit shakes and freezes');

        var bossDieFeel = Visuals.feelForTurn([{ type: 'monster_die', isBoss: true, countKill: true }], normalState);
        ok(bossDieFeel.mag >= 8 && bossDieFeel.freezeMs >= 100, 'boss death shakes strongly');

        // White flash on initial impact, hot fade after, toxic keeps green
        eq(Visuals.flashColor(0.9, '#e04840'), '#ffffff', 'initial hit is white');
        eq(Visuals.flashColor(0.3, '#e04840'), '#e2542c', 'fade is hot orange-red');
        eq(Visuals.flashColor(0.3, '#8fd14f'), '#8fd14f', 'toxic keeps green fade');
        ok(Visuals.flashAlpha(0.9) > 0.9, 'initial flash is bright');
      }
    },
    {
      name: 'Visuals: collectWarnedTiles covers aim, roots, wisp burst, smith slam, flood, and bell warnings',
      run: function () {
        var s = Engine.createGame('WARN-ALL');
        var px = s.player.x;
        var py = s.player.y;
        s.map.monsters = [];
        for (var dx = 0; dx <= 3; dx++) {
          s.map.tiles[py * s.map.width + (px + dx)] = MapGen.TILE.FLOOR;
        }
        Engine.recomputeFov(s);
        var sl = MapGen.makeMonster('slinger', 'w_sl', px + 3, py, 1);
        s.map.monsters.push(sl);
        s.pendingAims = [{
          kind: 'slinger_stone', monsterId: sl.id, fromX: sl.x, fromY: sl.y, dx: -1, dy: 0,
          tiles: [{ x: sl.x - 1, y: sl.y }, { x: sl.x - 2, y: sl.y }, { x: sl.x - 3, y: sl.y }]
        }];
        s.pendingRoots = [{ x: 3, y: 3, turnsRemaining: 1, tiles: [{ x: 3, y: 3 }, { x: 4, y: 3 }] }];
        s.pendingBursts = [
          { kind: 'wisp_burst', x: 6, y: 6, turnsRemaining: 1, tiles: [{ x: 6, y: 6 }] },
          { kind: 'smith_slam', x: 8, y: 8, turnsRemaining: 2, tiles: [{ x: 8, y: 8 }, { x: 9, y: 8 }] }
        ];
        s.pendingFloods = [{ turnsRemaining: 2, patches: [[{ x: 10, y: 5 }, { x: 11, y: 5 }]] }];
        s.pendingBells = [{ x: 12, y: 7 }];

        var list = Visuals.collectWarnedTiles(s);
        var keys = {};
        list.forEach(function (t) { keys[t.x + ',' + t.y] = true; });
        ok(keys[(sl.x - 1) + ',' + sl.y], 'aim tile');
        ok(keys['3,3'] && keys['4,3'], 'root tiles');
        ok(keys['6,6'], 'wisp burst tile');
        ok(keys['8,8'] && keys['9,8'], 'smith slam tiles');
        ok(keys['10,5'] && keys['11,5'], 'flood patch tiles');
        ok(keys['12,7'], 'bell summon tile');
      }
    },
    {
      name: 'Visuals: lighter mode, full mode, and reduced motion render cleanly across all areas, bosses, elites, and view sizes',
      run: function () {
        var r = Renderer.createRenderer(makeFakeCanvas());
        var floors = [1, 4, 5, 7, 9, 10, 12];
        var modes = [
          { mode: 'full', reducedMotion: false },
          { mode: 'light', reducedMotion: false },
          { mode: 'off', reducedMotion: false },
          { mode: 'light', reducedMotion: true }
        ];
        try {
          floors.forEach(function (fl) {
            var s = Engine.createGame('SMOKE-F' + fl, {
              unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
              kit: fl % 2 ? 'firekeeper' : 'crossbowman'
            });
            s.floor = fl;
            s.areaIndex = fl >= 10 ? 2 : fl >= 6 ? 1 : 0;
            s.map = Engine.buildFloorForState(s, fl);
            s.player.x = s.map.startPos.x;
            s.player.y = s.map.startPos.y;
            if (s.map.monsters[0] && !s.map.monsters[0].isBoss) Elites.applyAffix(s.map.monsters[0], 'smoldering');
            Engine.recomputeFov(s);
            var before = JSON.stringify(s);
            modes.forEach(function (cfg, idx) {
              r.setVisuals(cfg);
              eq(r.getVisuals().mode, cfg.mode, 'getVisuals mode');
              r.setView(idx === 1 ? 411 : idx === 2 ? 750 : 864, idx === 1 ? 560 : idx === 2 ? 580 : 528, 0, 0);
              r.snapCamera(s);
              r.spawnEvents([
                { type: 'monster_hit', x: s.player.x + 1, y: s.player.y, amount: 20, effective: true, fromX: s.player.x, fromY: s.player.y },
                { type: 'player_hit', x: s.player.x, y: s.player.y, amount: 10, kind: 'physical', fromX: s.player.x + 1, fromY: s.player.y },
                { type: 'monster_die', kind: 'wolf', x: s.player.x + 1, y: s.player.y, fromX: s.player.x, countKill: true }
              ], s);
              r.render(s, 2000 + idx * 100, idx % 2 ? 'ko' : 'en', { showMinimap: true, hintsEnabled: true });
            });
            eq(JSON.stringify(s), before, 'floor ' + fl + ' untouched by rendering');
          });
        } finally {
          r.setView(864, 528, 0, 0);
        }
      }
    },
    {
      name: 'Renderer: slow frames never leave a dense screen at 1x, and a new floor restores full resolution',
      run: function () {
        var had = Object.prototype.hasOwnProperty.call(root, 'devicePixelRatio');
        var oldDpr = root.devicePixelRatio;
        try {
          [{ dpr: 2.625, slow: 2 }, { dpr: 1, slow: 1 }].forEach(function (c) {
            root.devicePixelRatio = c.dpr;
            var canvas = makeFakeCanvas();
            var r = Renderer.createRenderer(canvas);
            var s = Engine.createGame('PACE', {});
            var full = canvas.width;
            var now = 1000;
            for (var i = 0; i < 200; i++) r.render(s, (now += 40), 'en');
            eq(canvas.width, (full / (c.dpr > 1 ? 3 : 2)) * c.slow, 'DPR ' + c.dpr + ' width after slow frames');
            s.map = Engine.buildFloorForState(s, 2);
            r.render(s, (now += 16), 'en');
            eq(canvas.width, full, 'DPR ' + c.dpr + ' width on the next floor');
          });
        } finally {
          if (had) root.devicePixelRatio = oldDpr;
          else delete root.devicePixelRatio;
        }
      }
    },
    {
      name: 'Visuals i18n & v36 sync: EN/KO labels complete and index.html + sw.js bumped to v36',
      run: function () {
        [
          'title.effects_label', 'title.effects_full', 'title.effects_light', 'title.effects_off',
          'title.motion_label', 'help.effects_setting', 'help.motion_setting',
          'phone.menu_effects', 'phone.menu_motion'
        ].forEach(function (key) {
          var en = I18n.t('en', key, { mode: 'Full', state: 'on' });
          var ko = I18n.t('ko', key, { mode: '높음', state: '켜짐' });
          ok(en !== key && ko !== key, key + ' exists in both languages');
          ok(en !== ko, key + ' localized in Korean');
        });
        if (!req) return;
        var fs = req('fs');
        var html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
        var sw = fs.readFileSync(__dirname + '/../sw.js', 'utf8');
        ok(html.indexOf('src/visuals.js?v=37') !== -1, 'index.html loads visuals.js?v=37');
        ok(!/\?v=28\b/.test(html), 'no leftover ?v=28 in index.html');
        ok(sw.indexOf("ash-bogiron-files-v37") !== -1, 'sw.js cache bumped to v37');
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

  NS.TestsVisuals = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsVisuals;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
