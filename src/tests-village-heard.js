(function (root) {
  'use strict';

  // The Village Heard and Walk On
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  if (req) req('./i18n-heard.js');
  var Heard = NS.VillageHeard || (req ? req('./village-heard.js') : null);
  var WalkOn = NS.WalkOn || (req ? req('./walk-on.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);

  function eq(a, b, msg) {
    if (a !== b) throw new Error(msg + ': expected ' + b + ', got ' + a);
  }

  function store() {
    var data = {};
    return {
      getItem: function (k) { return k in data ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); }
    };
  }

  function dead(floor, info) {
    return { status: 'dead', floor: floor, causeOfDeathInfo: info || { key: 'death.monster', params: { monsterKind: 'wolf' } } };
  }

  // An open 12x7 hall, all of it known and seen, with the hunter at its left end
  function hall() {
    var s = Engine.createGame('walk-on', {});
    var w = 12;
    var h = 7;
    s.map = { width: w, height: h, tiles: new Array(w * h).fill(MapGen.TILE.WALL), explored: new Uint8Array(w * h).fill(1), monsters: [], items: [], props: [] };
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) s.map.tiles[MapGen.idx(x, y, w)] = MapGen.TILE.FLOOR;
    s.visible = new Uint8Array(w * h).fill(1);
    s.player.x = 2;
    s.player.y = 3;
    s.pendingRoots = [];
    s.pendingBursts = [];
    s.pendingAims = [];
    s.pendingFloods = [];
    return s;
  }

  function after(state, dx, dy) {
    var before = WalkOn.snapshot(state);
    var to = { x: state.player.x + dx, y: state.player.y + dy };
    return function (change) {
      state.player.x = to.x;
      if (change) change();
      return WalkOn.stopReason(before, WalkOn.snapshot(state), to);
    };
  }

  var TESTS = [
    {
      name: 'Village Heard: nothing before the first finished run, deaths count once each, wins do not count',
      run: function () {
        var st = store();
        var data = Heard.load(st);
        eq(Heard.rumor(data), null, 'no rumor');
        eq(Heard.storyKey(data), null, 'no story');
        data = Heard.recordRun(dead(3), st);
        eq(data.deathCount, 1, 'one death');
        eq(Heard.rumor(data).key, 'heard.ruins.smith', 'speaker follows the death count');
        eq(Heard.storyKey(data), 'village.story.1', 'first step');
        data = Heard.recordRun({ status: 'victory', floor: 12 }, st);
        eq(data.deathCount, 1, 'a win is not a death');
        eq(Heard.rumor(Heard.load(st)).key, 'heard.win12.smith', 'read back');
        data = Heard.recordRun({ status: 'victory', floor: 15 }, st);
        eq(Heard.storyKey(data), 'village.story.won15', 'the village breathes');
        for (var i = 0; i < 14; i++) data = Heard.recordRun(dead(7), st);
        eq(Heard.storyKey(data), 'village.story.10', 'stays on the last step');
        data = Heard.recordRun({ status: 'victory', floor: 9 }, st);
        eq(Heard.rumor(data), null, 'a short win says nothing');
        eq(Heard.load({ getItem: function () { return '{broken'; } }).deathCount, 0, 'bad data is ignored');
      }
    },
    {
      name: 'Village Heard: first match wins in the brief\'s order',
      run: function () {
        var by = function (info) { return Heard.trigger(Heard.recordRun(info, store()).lastRun); };
        var mob = function (kind) { return { key: 'death.monster', params: { monsterKind: kind } }; };
        eq(by(dead(15, { key: 'death.toxicity' })), 'toxicity', 'toxicity beats the floor');
        eq(by(dead(15)), 'boss_bailiff', '15');
        eq(by(dead(13)), 'house', '13');
        eq(by(dead(14, { key: 'death.paper_fire' })), 'house', 'paper fire');
        eq(by(dead(12)), 'boss_smith', '12');
        eq(by(dead(11, mob('captain'))), 'boss_captain', 'captain');
        eq(by(dead(11)), 'forest', '11');
        eq(by(dead(9)), 'boss_ferryman', '9');
        eq(by(dead(6)), 'marsh', '6');
        eq(by(dead(5)), 'boss_old_wood', '5');
        eq(by(dead(4)), 'ruins', '4');
      }
    },
    {
      name: 'Village Heard: every rumor and story line exists in both languages',
      run: function () {
        var keys = [];
        ['ruins', 'toxicity', 'boss_old_wood', 'marsh', 'boss_ferryman', 'forest', 'boss_captain', 'boss_smith', 'house', 'boss_bailiff', 'win12', 'win15'].forEach(function (id) {
          Heard.SPEAKERS.forEach(function (who) { keys.push('heard.' + id + '.' + who); });
        });
        for (var i = 1; i <= 10; i++) keys.push('village.story.' + i);
        keys.push('village.story.won15');
        keys.forEach(function (k) {
          if (!I18n.STRINGS.en[k] || !I18n.STRINGS.ko[k]) throw new Error('missing ' + k);
        });
        eq(keys.length, 47, 'count');
      }
    },
    {
      name: 'Walk On: a click plans a path on known ground only, and never strikes',
      run: function () {
        var s = hall();
        var plan = WalkOn.planClick(s, 7, 3);
        eq(plan.kind, 'walk', 'walk');
        eq(plan.path.length, 5, 'five steps');
        eq(WalkOn.planClick(s, 3, 3).kind, 'move', 'neighbour');
        s.map.explored[MapGen.idx(9, 3, s.map.width)] = 0;
        eq(WalkOn.planClick(s, 9, 3).kind, 'none', 'unknown tile');
        s.map.monsters.push({ id: 'm1', kind: 'wolf', x: 3, y: 3, hp: 5, maxHp: 5 });
        eq(WalkOn.planClick(s, 3, 3).kind, 'look', 'a click is no blow');
        eq(WalkOn.nextStep(s, { dir: { dx: 1, dy: 0 } }), null, 'no run into a foe');
      }
    },
    {
      name: 'Walk On: keeping a direction ends at walls, marks and water',
      run: function () {
        var s = hall();
        var right = { dir: { dx: 1, dy: 0 } };
        eq(WalkOn.nextStep(s, right).x, 3, 'open ground');
        s.pendingRoots = [{ x: 3, y: 3 }];
        eq(WalkOn.nextStep(s, right), null, 'marked tile');
        s.pendingRoots = [];
        s.map.tiles[MapGen.idx(3, 3, s.map.width)] = MapGen.TILE.WATER;
        eq(WalkOn.nextStep(s, right), null, 'deep water');
        s.player.x = 10;
        eq(WalkOn.nextStep(s, right), null, 'wall');
      }
    },
    {
      name: 'Walk On: stops when something appears or happens, goes on when nothing does',
      run: function () {
        var s = hall();
        eq(after(s, 1, 0)(), null, 'quiet step');
        eq(after(s, 1, 0)(function () { s.log.push({ key: 'log.wade_deep_water' }); }), null, 'wading is routine');
        eq(after(s, 1, 0)(function () { s.log.push({ key: 'log.stairs_hint' }); }), 'news', 'a line in the log');
        eq(after(s, 1, 0)(function () { s.player.hp -= 1; }), 'hurt', 'hurt');
        s.player.x = 2;
        s.map.explored[MapGen.idx(8, 2, s.map.width)] = 0;
        s.map.items.push({ id: 'i1', type: 'potion', x: 8, y: 2 });
        eq(after(s, 1, 0)(function () { s.map.explored[MapGen.idx(8, 2, s.map.width)] = 1; }), 'found', 'something comes into view');
        eq(after(s, 1, 0)(function () { s.map.monsters.push({ id: 'm1', kind: 'wolf', x: 9, y: 3, hp: 5, maxHp: 5 }); }), 'foe', 'a foe');
      }
    },
    {
      name: 'Walk On: a walked path spends one turn per step and leaves the dice as the same moves would',
      run: function () {
        var a = Engine.createGame('walk-on-turns', {});
        var b = Engine.createGame('walk-on-turns', {});
        var dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        var walked = 0;
        dirs.forEach(function (d) {
          var walk = { dir: { dx: d[0], dy: d[1] }, i: 0 };
          var next;
          while ((next = WalkOn.nextStep(a, walk))) {
            var before = WalkOn.snapshot(a);
            var move = { type: 'move', dx: next.x - a.player.x, dy: next.y - a.player.y };
            var turns = a.turns;
            Engine.stepTurn(a, move);
            Engine.stepTurn(b, move);
            eq(a.turns, turns + 1, 'one turn');
            walked++;
            if (WalkOn.stopReason(before, WalkOn.snapshot(a), next)) break;
          }
        });
        if (!walked) throw new Error('never walked');
        eq(a.player.x + ',' + a.player.y, b.player.x + ',' + b.player.y, 'same place');
        eq(JSON.stringify(a.rng), JSON.stringify(b.rng), 'same dice');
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
    var passed = results.filter(function (r) { return r.ok; }).length;
    return { total: results.length, passed: passed, failed: results.length - passed, results: results };
  }

  NS.TestsVillageHeard = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsVillageHeard;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
