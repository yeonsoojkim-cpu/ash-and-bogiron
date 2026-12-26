(function (root) {
  'use strict';

  // Walking: even speed while walking on, everybody in step, feet that come to rest, nothing but show
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Walk = NS.Walk || (req ? req('./walk.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Sprites = NS.Sprites || (req ? req('./sprites.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Renderer = NS.Renderer || (req ? req('./renderer.js') : null);

  var T = 48;
  var KINDS = ['hunter', 'drowned', 'wolf', 'wraith', 'slinger', 'leech', 'toad', 'wisp', 'hound', 'bounty', 'cinder', 'boss', 'ferryman', 'smith'];

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  function eq(a, b, msg) {
    if (a !== b) throw new Error(msg + ': expected ' + b + ', got ' + a);
  }

  // Steps right every `gap` ms, drawn every `frame` ms; returns the x of each frame
  function walkRight(gap, steps, frame, look) {
    var stride = Walk.createStride();
    var w = Walk.createWalker(0, 0);
    var xs = [];
    var done = 0;
    Walk.noteTurn(stride, 'start', 0);
    for (var now = 1000; now < 1000 + gap * steps + 400; now += frame) {
      if (done < steps && now >= 1000 + done * gap) {
        done++;
        Walk.noteTurn(stride, done, now);
        Walk.walkTo(w, done * T, 0, now, stride);
      }
      Walk.advance(w, now);
      xs.push(w.worldX);
      if (look) look(w, now, stride);
    }
    eq(w.worldX, steps * T, 'arrives');
    eq(w.moveDuration, 0, 'has stopped');
    return xs;
  }

  // A drawing surface that accepts everything
  function mockCanvas() {
    var ctx = new Proxy(
      {},
      {
        get: function (o, k) {
          if (k in o) return o[k];
          if (k === 'measureText') return function () { return { width: 8 }; };
          if (/Gradient$/.test(String(k))) return function () { return { addColorStop: function () {} }; };
          return function () {};
        },
        set: function (o, k, v) {
          o[k] = v;
          return true;
        }
      }
    );
    return { width: 864, height: 528, getContext: function () { return ctx; } };
  }

  var TESTS = [
    {
      name: 'Walk: a stride starts at once, never goes back, slows only at the end',
      run: function () {
        eq(Walk.strideProgress(0, 0.75), 0, 'start');
        eq(Walk.strideProgress(1, 0.75), 1, 'end');
        var last = 0;
        for (var u = 0.01; u < 1; u += 0.01) {
          var p = Walk.strideProgress(u, 0.75);
          ok(p > last && p < 1, 'forward at ' + u);
          last = p;
        }
        ok(Walk.strideProgress(0.1, 0.75) > 0.1, 'shows at once');
      }
    },
    {
      name: 'Walk: tapping, the held stick and held keys all walk on without a stop between tiles',
      run: function () {
        // walk to a tapped tile, held stick, slow and fast key repeat
        [135, 185, 90, 33].forEach(function (gap) {
          var steps = Math.ceil(2000 / gap);
          var xs = walkRight(gap, steps, 1000 / 120);
          var even = T / gap;
          // From the third step to the last one the speed stays near one tile per gap
          var from = Math.ceil((2 * gap) / (1000 / 120));
          var to = Math.floor(((steps - 1) * gap) / (1000 / 120));
          for (var i = from; i < to; i++) {
            var speed = (xs[i] - xs[i - 1]) / (1000 / 120);
            ok(speed > even * 0.6 && speed < even * 1.5, gap + ' ms steps: speed ' + speed.toFixed(3) + ' instead of ' + even.toFixed(3));
          }
        });
      }
    },
    {
      name: 'Walk: everybody who moves in one turn arrives together, and a single step ends with both feet down',
      run: function () {
        var stride = Walk.createStride();
        Walk.noteTurn(stride, 'a', 0);
        Walk.noteTurn(stride, 'b', 5000);
        var one = Walk.createWalker(0, 0);
        var two = Walk.createWalker(96, 96);
        Walk.walkTo(one, T, 0, 5000, stride);
        Walk.walkTo(two, 96, 48, 5000, stride);
        for (var now = 5000; now <= 5000 + Walk.REST_MS + 400; now += 10) {
          Walk.advance(one, now);
          Walk.advance(two, now);
          eq(one.moveDuration > 0, two.moveDuration > 0, 'both on the way at ' + now);
          ok(Math.abs(one.worldX - (96 - two.worldY)) < 1e-9, 'side by side');
        }
        eq(Walk.pose('hunter', one), null, 'at rest');
        eq(Walk.pose('wolf', two), null, 'at rest');
      }
    },
    {
      name: 'Walk: feet take turns, tile after tile, and every kind stays within small limits',
      run: function () {
        var sides = [];
        walkRight(185, 6, 5, function (w) {
          var p = Walk.pose('hunter', w);
          if (p && Math.abs(p.swing) > 0.95) {
            var s = Math.sign(p.swing);
            if (sides[sides.length - 1] !== s) sides.push(s);
          }
          KINDS.forEach(function (kind) {
            var q = Walk.pose(kind, w);
            if (!q) return;
            ok(q.hopY <= 0 && q.hopY >= -10, kind + ' hop ' + q.hopY);
            ok(q.scaleX >= 0.84 && q.scaleX <= 1.17 && q.scaleY >= 0.84 && q.scaleY <= 1.17, kind + ' scale');
            ok(Math.abs(q.rotation) <= 0.21, kind + ' lean ' + q.rotation);
          });
          var ghost = Walk.pose('wraith', w);
          if (ghost) eq(ghost.hopY, 0, 'the wraith floats');
        });
        eq(sides.length, 6, 'one step per tile, left and right in turn');
      }
    },
    {
      name: 'Walk: a push slides without steps, and only figures with legs are cut at the hip',
      run: function () {
        var w = Walk.createWalker(0, 0);
        Walk.slideTo(w, 0, 0, 96, 0, 1000, 110);
        Walk.advance(w, 1050);
        ok(w.worldX > 0 && w.worldX < 96, 'on the way');
        eq(Walk.pose('hunter', w), null, 'no steps');
        eq(Walk.legsOf('hunter_down_unchained'), 'hunter', 'every picture of a figure');
        eq(Walk.legsOf('smith_cool'), 'smith', 'other states');
        ['wraith', 'toad', 'leech', 'wolf_atk', 'nobody'].forEach(function (n) { eq(Walk.legsOf(n), null, n); });
        var calls = [];
        var ctx = { save: function () {}, restore: function () {}, transform: function () {}, drawImage: function () { calls.push(arguments); } };
        Walk.drawFigure(ctx, {}, 150, 220, 25, 72, 50, 74, 'hunter', null);
        eq(calls.length, 1, 'standing: one picture');
        Walk.drawFigure(ctx, {}, 150, 220, 25, 72, 50, 74, 'hunter', { swing: 1, hopY: -2, dirX: 1 });
        eq(calls.length, 4, 'walking: two legs and the body');
      }
    },
    {
      name: 'Walk: the renderer glides hunter and view, snaps with reduced motion, and never touches the run',
      run: function () {
        function drive(reduced) {
          var r = Renderer.createRenderer(mockCanvas());
          r.setVisuals({ mode: 'off', reducedMotion: reduced });
          var st = Engine.createGame('WALK-RENDER');
          r.render(st, 1000, 'en', {});
          var seen = [];
          function look() {
            r.drawOver(function (ctx, view) { seen.push(view); });
          }
          var dir = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }].filter(function (d) {
            return MapGen.isWalkableTile(st.map.tiles[MapGen.idx(st.player.x + d.dx, st.player.y + d.dy, st.map.width)]);
          })[0];
          var before = { x: st.player.x * T, y: st.player.y * T };
          var res = Engine.stepTurn(st, { type: 'move', dx: dir.dx, dy: dir.dy });
          r.spawnEvents(res.events, st);
          var frozen = JSON.stringify(st);
          for (var now = 1016; now < 1800; now += 16) {
            r.render(st, now, 'en', {});
            look();
          }
          eq(JSON.stringify(st), frozen, 'drawing changes nothing');
          var end = seen[seen.length - 1];
          eq(end.playerWorldX, st.player.x * T, 'arrives');
          eq(end.playerWorldY, st.player.y * T, 'arrives');
          var mid = seen[5];
          var gone = Math.abs(mid.playerWorldX - before.x) + Math.abs(mid.playerWorldY - before.y);
          if (reduced) eq(gone, T, 'reduced motion moves at once');
          else ok(gone > 4 && gone < T, 'on the way after 90 ms: ' + gone);
        }
        drive(false);
        drive(true);
      }
    },
    {
      name: 'Attack: draws back, strikes the right way, and a quick repeat gets the short wind-up',
      run: function () {
        ['hunter', 'wolf', 'boss'].forEach(function (kind) {
          var first = Sprites.attackTiming(kind, 1e9);
          var again = Sprites.attackTiming(kind, 185);
          ok(again.wind < first.wind && again.duration < first.duration && again.impact < first.impact, kind + ' shorter');
          ok(first.impact < 200, kind + ' lands soon: ' + first.impact);
          [first, again].forEach(function (t) {
            [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }].forEach(function (d) {
              var o = { durationMs: t.duration, windMs: t.wind };
              var back = Sprites.computeAttackTransform(kind, t.wind - 1, d, o);
              var hit = Sprites.computeAttackTransform(kind, t.wind + 60, d, o);
              ok(back.dx * d.dx + back.dy * d.dy < -4, kind + ' draws back');
              ok(hit.dx * d.dx + hit.dy * d.dy > 10, kind + ' strikes');
              ok(Sprites.computeAttackTransform(kind, t.duration, d, o).done, kind + ' ends');
            });
          });
        });
      }
    },
    {
      name: 'Attack: a blow with its delayed hit draws through, with and without reduced motion, and never touches the run',
      run: function () {
        function drive(reduced) {
          var r = Renderer.createRenderer(mockCanvas());
          r.setVisuals({ mode: 'off', reducedMotion: reduced });
          var st = Engine.createGame('WALK-BLOW');
          r.render(st, 1000, 'en', {});
          var p = st.player;
          var events = [
            { type: 'player_attack', dx: 1, dy: 0 },
            { type: 'monster_attack', monsterId: 'none', kind: 'wolf', x: p.x + 1, y: p.y, dx: -1, dy: 0 },
            { type: 'player_hit', x: p.x, y: p.y, amount: 3 }
          ];
          var frozen = JSON.stringify(st);
          r.spawnEvents(events, st);
          eq(JSON.stringify(st), frozen, 'drawing changes nothing');
          for (var now = 1000; now < 2600; now += 16) r.render(st, now, 'en', {});
          eq(JSON.stringify(st), frozen, 'drawing changes nothing');
        }
        drive(false);
        drive(true);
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

  NS.TestsWalk = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsWalk;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
