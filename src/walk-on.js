(function (root) {
  'use strict';

  // Walk On, for computers: click a known tile to walk there, or Shift + a direction to keep going.
  // The safety rules are the phone's (touch.js); every step is one ordinary move. No DOM here.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Touch = NS.Touch || (req ? req('./touch.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);

  var ROUTINE = { 'log.wade_deep_water': true };

  // What a click on a map tile means
  function planClick(state, x, y) {
    var map = state.map;
    if (!MapGen.inBounds(x, y, map.width, map.height) || map.explored[MapGen.idx(x, y, map.width)] !== 1) {
      return { kind: 'none' };
    }
    return convert(state, Touch.planTap(state, x, y));
  }

  // A click never strikes. A single step is taken at once, a longer path is walked.
  function convert(state, plan) {
    if (plan.kind === 'step') return { kind: 'move', dx: plan.dx, dy: plan.dy };
    if (plan.kind === 'attack') return plan.id ? { kind: 'look', id: plan.id } : { kind: 'none' };
    if (plan.kind === 'inspect') return { kind: 'look', id: plan.id };
    if (plan.kind === 'confirm') return { kind: 'confirm', reason: plan.reason, turns: plan.turns, then: convert(state, plan.then) };
    return plan;
  }

  function nextStep(state, walk) {
    var p = state.player;
    if (walk.dir) {
      if (!Touch.canHold(state, walk.dir.dx, walk.dir.dy)) return null;
      return { x: p.x + walk.dir.dx, y: p.y + walk.dir.dy };
    }
    var next = walk.path[walk.i];
    if (!next || Math.abs(next.x - p.x) + Math.abs(next.y - p.y) !== 1 || Touch.dangerAt(state, next.x, next.y)) return null;
    return next;
  }

  // Everything lying, standing or burning on ground the hunter knows
  function things(state) {
    var map = state.map;
    var out = [];
    function add(name, o) {
      if (!o || o.used || typeof o.x !== 'number' || typeof o.y !== 'number') return;
      if (map.explored[MapGen.idx(o.x, o.y, map.width)] === 1) out.push(name + ':' + (o.id || o.x + ',' + o.y));
    }
    Object.keys(map).forEach(function (name) {
      if (name === 'monsters' || name === 'rooms' || name === 'startPos' || name === 'bossPos') return;
      var v = map[name];
      if (Array.isArray(v)) v.forEach(function (o) { add(name, o); });
      else add(name, v);
    });
    return out;
  }

  function snapshot(state) {
    var s = Touch.stickSnapshot(state);
    s.things = things(state);
    s.log = (state.log || []).slice();
    return s;
  }

  // Why the walk ends after a step to `expected`, or null to go on
  function stopReason(before, after, expected) {
    var stop = Touch.stickStop(before, after, expected) || Touch.shouldStop(before, after, expected);
    if (stop) return stop;
    if (after.things.some(function (k) { return before.things.indexOf(k) === -1; })) return 'found';
    var happened = after.log.some(function (e) {
      return before.log.indexOf(e) === -1 && !ROUTINE[e.key];
    });
    return happened ? 'news' : null;
  }

  NS.WalkOn = {
    planClick: planClick,
    nextStep: nextStep,
    snapshot: snapshot,
    stopReason: stopReason
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.WalkOn;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
