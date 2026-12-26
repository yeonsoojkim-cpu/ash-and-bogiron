(function (root) {
  'use strict';

  // The Bailiff's Ledger: dry clerk lines in the run log at notable moments.
  // It only reads the game and writes state.ledger and state.log. It never touches state.rng,
  // so line variants are picked from a hash of the seed and plain counters.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  var MAX_PER_FLOOR = 2;
  var STREAK_KILLS = 3;
  var STREAK_TURNS = 6; // the three kills fall within this many turns
  var WRONG_HITS = 3;
  var CLOSE_CALL_HP = 5;
  var LOW_HP_RATIO = 0.35; // same line as the potion button warning

  var VARIANTS = {
    // Area lines and generic lines alternate as the floors go by
    ruins: ['ruins.0', 'generic.0', 'ruins.1', 'generic.1', 'ruins.2', 'generic.2'],
    marsh: ['marsh.0', 'generic.0', 'marsh.1', 'generic.1', 'marsh.2', 'generic.2'],
    forest: ['forest.0', 'generic.0', 'forest.1', 'generic.1', 'forest.2', 'generic.2'],
    vaults: ['vaults.0', 'vaults.1'],
    foundry: ['foundry.0', 'foundry.1'],
    audit: ['audit.0'],
    streak: 3,
    low_hp: 3,
    wrong_blade: 3,
    potion_low: 3,
    no_potion: 3,
    elite: 3,
    boss: 2,
    death: 3
  };

  function isInt(n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n >= 0;
  }

  function seedHash(seed) {
    var s = String(seed);
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    }
    return h;
  }

  function freshFloor(floor, total) {
    return { floor: floor, total: total, lines: 0, fired: {}, kills: [], wrong: 0, drank: false };
  }

  // A save from before the ledger, loaded mid-floor, cannot know whether a potion was drunk there
  function ensure(state) {
    if (!state.ledger) {
      state.ledger = freshFloor(state.floor, 0);
      state.ledger.drank = true;
    } else if (state.ledger.floor !== state.floor) {
      state.ledger = freshFloor(state.floor, state.ledger.total);
    }
    return state.ledger;
  }

  // Saved ledger data with anything odd replaced by a safe value
  function sanitize(data) {
    if (!data || typeof data !== 'object' || !isInt(data.floor)) return null;
    var out = freshFloor(data.floor, isInt(data.total) ? data.total : 0);
    out.lines = isInt(data.lines) ? data.lines : 0;
    if (data.fired && typeof data.fired === 'object') {
      for (var k in data.fired) {
        if (Object.prototype.hasOwnProperty.call(data.fired, k) && data.fired[k]) out.fired[k] = true;
      }
    }
    if (Array.isArray(data.kills)) out.kills = data.kills.filter(isInt).slice(-STREAK_KILLS);
    out.wrong = isInt(data.wrong) ? data.wrong : 0;
    out.drank = !!data.drank;
    return out;
  }

  function livingBoss(state) {
    var list = (state.map && state.map.monsters) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].isBoss && list[i].hp > 0) return true;
    }
    return false;
  }

  // Writes one line unless this trigger already fired on the floor or the floor is full
  function write(state, group, suffix, params) {
    var led = ensure(state);
    if (led.fired[group]) return false;
    // On a boss floor the second line is kept for the boss, or for the hunter's death
    var kept = group !== 'boss' && group !== 'death' && livingBoss(state);
    if (led.lines >= (kept ? MAX_PER_FLOOR - 1 : MAX_PER_FLOOR)) return false;
    led.lines += 1;
    led.fired[group] = true;
    led.total += 1;
    NS.Engine.addLog(state, 'ledger.' + group + '.' + suffix, params || {}, 'ledger');
    return true;
  }

  // His own remarks in Act IV: once a floor each, and never squeezed out by the other lines
  function note(state, key, params) {
    var led = ensure(state);
    if (state.isTutorial || led.fired[key]) return;
    led.fired[key] = true;
    led.total += 1;
    NS.Engine.addLog(state, 'ledger.' + key, params || {}, 'ledger');
  }

  function say(state, group, params) {
    var led = ensure(state);
    if (group === 'death' && state.floor >= 13) {
      note(state, 'audit.death', { floor: state.floor });
      return true;
    }
    var turn = group === 'death' ? state.turns : led.total;
    return write(state, group, (seedHash(state.seed) + turn) % VARIANTS[group], params);
  }

  function onFloorEnter(state) {
    if (state.isTutorial) return;
    state.ledger = freshFloor(state.floor, state.ledger ? state.ledger.total : 0);
    var count = state.map.monsters.filter(function (m) {
      return m.hp > 0;
    }).length;
    if (!count) return;
    var area = state.floor > 12 ? ['vaults', 'foundry', 'audit'][state.floor - 13] : state.floor >= 10 ? 'forest' : state.floor >= 6 ? 'marsh' : 'ruins';
    var pool = VARIANTS[area];
    // A lone boss: the one line whose English still reads right with a count of 1
    var pick = count === 1 && area !== 'audit' ? 'generic.2' : pool[(seedHash(state.seed) + state.floor) % pool.length];
    // A themed floor gets its own notice instead
    var key = state.map.theme ? 'ledger.theme.' + state.map.theme : 'ledger.enter.' + pick;
    var led = state.ledger;
    led.lines += 1;
    led.total += 1;
    NS.Engine.addLog(state, key, { count: count, floor: state.floor }, 'ledger');
  }

  // Called while state.floor is still the floor being left, so the line counts against it
  function onFloorLeave(state) {
    if (state.isTutorial || state.status === 'dead') return;
    if (!ensure(state).drank) say(state, 'no_potion');
  }

  function nameParams(ev) {
    var p = { ledgerName: true, monsterKind: ev.kind, monsterFallback: ev.monsterName };
    if (typeof ev.bossIndex === 'number') p.bossIndex = ev.bossIndex;
    if (ev.elite) p.eliteId = ev.elite;
    return p;
  }

  // Looks back over one turn that was acted
  function afterTurn(state, action, events, hpBefore) {
    if (state.isTutorial) return;
    var led = ensure(state);
    var player = state.player;
    var kills = 0;
    var boss = null;
    var elite = null;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'monster_die' && ev.countKill) {
        kills++;
        if (ev.isBoss) boss = ev;
        else if (ev.elite) elite = ev;
      } else if (ev.type === 'monster_hit' && ev.effective === false) {
        led.wrong++;
      }
    }
    for (var k = 0; k < kills; k++) led.kills.push(state.turns);
    led.kills = led.kills.slice(-STREAK_KILLS);
    var drankNow = action.type === 'potion';
    if (drankNow) led.drank = true;

    if (state.status === 'dead') {
      if (boss) say(state, 'boss', nameParams(boss));
      say(state, 'death');
      return;
    }
    if (boss) say(state, 'boss', nameParams(boss));
    if (elite) say(state, 'elite', nameParams(elite));
    if (kills && led.kills.length === STREAK_KILLS && state.turns - led.kills[0] <= STREAK_TURNS) {
      say(state, 'streak');
    }
    if (hpBefore >= CLOSE_CALL_HP && player.hp > 0 && player.hp < CLOSE_CALL_HP) say(state, 'low_hp');
    if (led.wrong >= WRONG_HITS) say(state, 'wrong_blade');
    if (drankNow && hpBefore <= player.maxHp * LOW_HP_RATIO) say(state, 'potion_low');
    // A boss kill ends the area without stairs
    if (boss && (state.status === 'village' || state.status === 'victory')) onFloorLeave(state);
  }

  NS.Ledger = {
    MAX_PER_FLOOR: MAX_PER_FLOOR,
    onFloorEnter: onFloorEnter,
    onFloorLeave: onFloorLeave,
    note: note,
    afterTurn: afterTurn,
    sanitize: sanitize
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Ledger;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
