(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Village = NS.Village || (req ? req('./village.js') : null);
  var Progress = NS.Progress || (req ? req('./progress.js') : null);
  var Records = NS.Records || (req ? req('./records.js') : null);

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function makeStore() {
    var data = {};
    return {
      data: data,
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; }
    };
  }

  // A run standing in the first village after 400 turns
  function villageRun(checkpoints, id) {
    var s = Engine.createGame('records-test');
    s.runId = id || 'run-1';
    s.checkpoints = checkpoints;
    s.floor = 5;
    s.map = Engine.buildFloorForState(s, 5);
    s.player.x = s.map.startPos.x;
    s.player.y = s.map.startPos.y;
    s.turns = 400;
    s.kills = 10;
    s.bossesSlain = 1;
    s.player.coins = 200;
    s.status = 'village';
    s.village = { areaIndex: 0, contractCoins: 60, killCoins: 10, routeBonusCoins: 0, totalEarned: 70, rested: false };
    Engine.recomputeFov(s);
    Records.noteProgress(s);
    return s;
  }

  function dieOnFloor(s, floor, turns) {
    s.status = 'playing';
    s.floor = floor;
    s.turns = turns;
    Records.noteProgress(s);
    s.status = 'dead';
    return s;
  }

  // Kill the boss of the current floor for real, so the village payout runs
  function killBoss(s, floor) {
    s.floor = floor;
    s.areaIndex = floor > 5 ? 1 : 0;
    s.map = Engine.buildFloorForState(s, floor);
    s.status = 'playing';
    var b = s.map.monsters.filter(function (m) { return m.isBoss; })[0];
    b.hp = 1;
    s.map.monsters = [b];
    s.player.x = b.x - 1;
    s.player.y = b.y;
    s.player.blade = 'silver';
    Engine.recomputeFov(s);
    Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
    eq(s.status, 'village', 'village after floor ' + floor);
    return s;
  }

  // What the contract gifts can change
  function body(s) {
    var st = Engine.getStats(s.player);
    return [st.armor, s.player.maxHp, st.visionRadius].join();
  }

  var TESTS = [
    {
      name: 'Contract gifts: each is given once, at the first village, and survives saving and a retry',
      run: function () {
        var add = [[1, 0, 0], [0, 2, 0], [0, 6, 0], [0, 0, 0], [0, 0, 1]];
        var coins = [30, 55, 38, 60, 48];
        var seen = {};
        for (var n = 0; Object.keys(seen).length < 5 && n < 200; n++) {
          var s = Engine.createGame('gift-' + n);
          var i = s.contract.rewardIndex;
          if (seen[i]) continue;
          seen[i] = true;
          s.runId = 'gift-' + i;
          s.checkpoints = true;
          var before = body(s).split(',').map(Number);
          var hp = s.player.hp;
          killBoss(s, 5);
          var want = before.map(function (v, k) { return v + add[i][k]; }).join();
          eq(body(s), want, 'gift ' + i);
          eq(s.player.hp, hp + add[i][1], 'health with gift ' + i);
          eq(s.village.contractCoins, coins[i], 'coins ' + i);
          eq(body(Save.deserializeState(JSON.stringify(Save.serializeState(s)))), want, 'saved ' + i);
          var store = makeStore();
          eq(Records.captureCheckpoint(s, store), true, 'checkpoint ' + i);
          eq(Records.prepareRetry(dieOnFloor(s, 7, 900), store), true, 'retry ' + i);
          var r = Save.loadGame(store);
          eq(body(r), want, 'after retry ' + i);
          eq(body(killBoss(r, 9)), want, 'not given again at the second village ' + i);
        }
        eq(Object.keys(seen).length, 5, 'all five contracts tried');
      }
    },
    {
      name: 'Records: deeper always beats faster, and fewer turns break ties',
      run: function () {
        eq(Records.computeScore(0, 1), 0, 'no floor');
        for (var f = 1; f < 12; f++) {
          eq(Records.computeScore(f + 1, 100000) > Records.computeScore(f, 1), true, 'floor ' + (f + 1));
          eq(Records.computeScore(f, 100) > Records.computeScore(f, 200), true, 'turns on ' + f);
        }
      }
    },
    {
      name: 'Records: turns after the last cleared floor do not lower the score',
      run: function () {
        var s = Engine.createGame('mark');
        s.floor = 2;
        s.turns = 90;
        Records.noteProgress(s);
        s.turns = 500;
        Records.noteProgress(s);
        eq(s.scoreMark.cleared, 1, 'cleared');
        eq(s.scoreMark.turns, 90, 'turns');
      }
    },
    {
      name: 'Checkpoint: death returns to the village as it was on arrival, before purchases',
      run: function () {
        var store = makeStore();
        var s = villageRun(true);
        eq(Records.captureCheckpoint(s, store), true, 'captured');
        s.player.coins = 5;
        s.player.level = 4;
        eq(Records.captureCheckpoint(s, store), false, 'only once per village');
        dieOnFloor(s, 8, 900);
        eq(Records.prepareRetry(s, store), true, 'retry');
        var r = Save.loadGame(store);
        eq(r.status, 'village', 'status');
        eq(r.floor, 5, 'floor');
        eq(r.player.coins, 200, 'coins');
        eq(r.player.level, 1, 'level');
        eq(r.retries, 1, 'retries');
        eq(r.spentTurns, 500, 'lost turns still count');
        eq(Village.leaveVillage(r).ok, true, 'can leave');
        eq(r.floor, 6, 'next area');
        // A second death uses the same village and keeps counting
        dieOnFloor(r, 7, 600);
        eq(Records.prepareRetry(r, store), true, 'retry again');
        var r2 = Save.loadGame(store);
        eq(r2.retries, 2, 'retries 2');
        eq(r2.spentTurns, 700, 'spent 2');
      }
    },
    {
      name: 'Checkpoint: off, before a village, after a win, or from another run gives no retry',
      run: function () {
        var store = makeStore();
        var off = villageRun(false);
        eq(Records.captureCheckpoint(off, store), false, 'off');
        eq(Records.prepareRetry(dieOnFloor(off, 7, 500), store), false, 'off retry');
        var early = Engine.createGame('early');
        early.checkpoints = true;
        early.runId = 'early';
        early.status = 'dead';
        eq(Records.prepareRetry(early, store), false, 'early');
        var a = villageRun(true, 'a');
        Records.captureCheckpoint(a, store);
        eq(Records.prepareRetry(dieOnFloor(villageRun(true, 'b'), 7, 500), store), false, 'other run');
        a.status = 'victory';
        eq(Records.prepareRetry(a, store), false, 'win');
        store.setItem(Records.CHECKPOINT_KEY, '{broken');
        eq(Records.prepareRetry(dieOnFloor(a, 7, 500), store), false, 'broken data');
      }
    },
    {
      name: 'Checkpoint: merit is only paid for what goes beyond earlier tries',
      run: function () {
        var store = makeStore();
        var s = villageRun(true);
        Records.captureCheckpoint(s, store);
        dieOnFloor(s, 8, 900);
        var first = Progress.awardRunMerit(s, store);
        eq(first.earned, 80 + 20 + 40, 'first');
        Records.prepareRetry(s, store);
        var r = Save.loadGame(store);
        var same = Progress.awardRunMerit(dieOnFloor(r, 7, 600), store);
        eq(same.earned, 0, 'shallower');
        eq(same.afterRuns, 1, 'one run');
        Records.prepareRetry(r, store);
        var r2 = Save.loadGame(store);
        eq(Progress.awardRunMerit(dieOnFloor(r2, 9, 900), store).earned, 10, 'one floor deeper');
      }
    },
    {
      name: 'Records: score table keeps ten sorted lines, one per run, with separate boards and names',
      run: function () {
        var store = makeStore();
        Records.saveName('  <b>Ash</b> longer than allowed ', null, store);
        eq(Records.loadName(store).length, 12, 'name length');
        for (var i = 1; i <= 12; i++) {
          Records.recordScore(dieOnFloor(villageRun(false, 'r' + i), i + 5, 900), i, store);
        }
        var t = Records.loadScores(store);
        eq(t.single.length, 10, 'ten');
        for (var k = 1; k < 10; k++) eq(t.single[k - 1].score >= t.single[k].score, true, 'sorted');
        var again = villageRun(true, 'cp');
        again.retries = 1;
        var res = Records.recordScore(dieOnFloor(again, 8, 900), 20, store);
        eq(res.board, 'checkpoint', 'board');
        eq(res.rank, 1, 'rank');
        var worse = villageRun(true, 'cp');
        worse.retries = 2;
        Records.recordScore(dieOnFloor(worse, 7, 900), 21, store);
        t = Records.loadScores(store);
        eq(t.checkpoint.length, 1, 'one line per run');
        eq(t.checkpoint[0].cleared, 7, 'best kept');
        eq(t.single.length, 10, 'single untouched');
        Records.saveName('Bo', res, store);
        eq(Records.loadScores(store).checkpoint[0].name, 'Bo', 'renamed');
        store.setItem(Records.SCORES_KEY, '[1,{');
        eq(Records.loadScores(store).single.length, 0, 'broken data');
      }
    },
    {
      name: 'Records: run details survive saving, and old saves still load',
      run: function () {
        var s = villageRun(true);
        s.retries = 2;
        s.spentTurns = 30;
        s.meritPaid = 90;
        var r = Save.deserializeState(JSON.stringify(Save.serializeState(s)));
        ['runId', 'retries', 'spentTurns', 'meritPaid', 'checkpoints'].forEach(function (k) {
          eq(r[k], s[k], k);
        });
        eq(r.scoreMark.turns, 400, 'mark');
        var old = Save.serializeState(s);
        delete old.meta;
        eq(!!Save.deserializeState(JSON.stringify(old)), true, 'old save');
      }
    },
    {
      name: 'Records: Normal runs always rank above Easy runs, even when Easy uses curses',
      run: function () {
        var store = makeStore();
        var easyRun = {
          runId: 'easy-cursed', status: 'victory', floor: 12, turns: 500, difficulty: 'easy',
          kit: 'prisoner', retries: 0, curses: ['blood_moon', 'thin_air', 'cursed_packs', 'iron_price']
        };
        var normalRun = {
          runId: 'norm-plain', status: 'victory', floor: 12, turns: 800, difficulty: 'normal',
          kit: 'prisoner', retries: 0, curses: []
        };
        var shallowNormal = {
          runId: 'norm-shallow', status: 'dead', floor: 3, turns: 250, difficulty: 'normal',
          kit: 'prisoner', retries: 0, curses: []
        };
        Records.recordScore(easyRun, 1, store);
        Records.recordScore(normalRun, 2, store);
        Records.recordScore(shallowNormal, 3, store);
        var rows = Records.loadScores(store).single;
        eq(rows.map(function (r) { return r.id; }).join(), 'norm-plain,norm-shallow,easy-cursed', 'normal ranks above easy');
        eq(rows[2].score, Records.computeScore(12, 500, [], 'easy'), 'easy gets no curse score multiplier');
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

  TESTS.push({
    name: 'i18n: English counts of one are singular, others stay plural',
    run: function () {
      var I18n = NS.I18n || require('./i18n.js');
      var one = I18n.t('en', 'end.score_val', { score: '1,989', cleared: 1, turns: 1 });
      var many = I18n.t('en', 'end.score_val', { score: 1, cleared: 11, turns: 21 });
      if (one !== '1,989 pts · 1 floor cleared in 1 turn') throw new Error(one);
      if (many !== '1 pts · 11 floors cleared in 21 turns') throw new Error(many);
      var best = I18n.t('en', 'best.line', { tag: 'X', kills: 1, turns: 2, seed: 's' });
      if (best !== 'Best Run: X · 1 kill · 2 turns · Seed s') throw new Error(best);
    }
  });

  NS.TestsRecords = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsRecords;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
