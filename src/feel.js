(function (root) {
  'use strict';

  // Hit feedback: how hard a turn shakes the screen, how long it freezes, and the kill streak.
  // Pure and only for show: nothing here changes the rules, so nothing here is saved.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  var STREAK_TURNS = 3; // a streak survives this many turns without a kill

  function realKills(events) {
    return (events || []).filter(function (e) {
      return e.type === 'monster_die' && e.countKill !== false;
    });
  }

  // { mag, shakeMs, freezeMs }; all zero for an ordinary turn
  function forTurn(events, maxHp) {
    var out = { mag: 0, shakeMs: 0, freezeMs: 0 };
    function atLeast(mag, shakeMs, freezeMs) {
      out.mag = Math.max(out.mag, mag);
      out.shakeMs = Math.max(out.shakeMs, shakeMs);
      out.freezeMs = Math.max(out.freezeMs, freezeMs);
    }
    var list = events || [];
    var kills = realKills(list);
    if (kills.length === 1) atLeast(2, 120, 45);
    if (kills.length > 1) atLeast(4, 190, 80);
    if (
      kills.some(function (k) {
        return k.isBoss;
      })
    ) {
      atLeast(8, 480, 170);
    }
    var usedSkill = list.some(function (e) {
      return e.type === 'skill_used';
    });
    var hits = 0;
    var hurt = 0;
    list.forEach(function (e) {
      if (e.type === 'monster_hit') hits += 1;
      if (e.type === 'player_hit') hurt += e.amount || 0;
    });
    if (usedSkill && hits > 0) atLeast(hits > 1 ? 3 : 2, 140, hits > 1 ? 50 : 30);
    var share = maxHp > 0 ? hurt / maxHp : 0;
    if (share >= 0.25) atLeast(6, 240, 70);
    else if (share >= 0.12) atLeast(3, 150, 0);
    return out;
  }

  // Streak after a turn: { count, turn, grew }
  function nextStreak(prev, events, turn) {
    var alive = prev && turn >= prev.turn && turn - prev.turn <= STREAK_TURNS;
    var count = alive ? prev.count : 0;
    var kills = realKills(events).length;
    if (kills > 0) return { count: count + kills, turn: turn, grew: true };
    return { count: count, turn: alive ? prev.turn : turn, grew: false };
  }

  // A clock that can stand still for a moment. Later calls continue from where it stopped.
  function createClock() {
    var lost = 0;
    var from = 0;
    var until = 0;
    function read(t) {
      if (until && t >= until) {
        lost += until - from;
        from = until = 0;
      }
      return (until && t > from ? from : t) - lost;
    }
    return {
      read: read,
      freeze: function (t, delayMs, ms) {
        read(t);
        if (until) return; // never chain freezes: fast players must not be slowed down
        from = t + delayMs;
        until = from + ms;
      }
    };
  }

  NS.Feel = { STREAK_TURNS: STREAK_TURNS, forTurn: forTurn, nextStreak: nextStreak, createClock: createClock };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Feel;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
