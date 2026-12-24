(function (root) {
  'use strict';

  // One stamina skill per starting class, all on the Z key. Pure rules, no DOM.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var ForestRules = NS.ForestRules || (typeof require === 'function' ? require('./forest-rules.js') : null);
  var MarshRules = NS.MarshRules || (typeof require === 'function' ? require('./marsh-rules.js') : null);

  var STAMINA_PER_KILL = 2;
  var SKILLS = {
    // Prisoner: the broken shackle chain drags one enemy in and makes it lose its turn
    prisoner: { id: 'chain', cost: 3, range: 4, damageMult: 0.6 },
    // Swordsman: three tiles in front, survivors are pushed back a step
    swordsman: { id: 'slash', cost: 4, damageMult: 0.9 },
    // Fire-keeper: every tile around, survivors burn (one more stamina than the fire cone)
    firekeeper: { id: 'ring', extraCost: 1, burnTurns: 1, damageMult: 0.6 },
    // Crossbowman: up to three bolts in a spreading fan, straight from the quiver (no loading needed)
    crossbowman: { id: 'volley', cost: 5, bolts: 3, damageMult: 0.8, rangeCut: 1 }
  };
  // After each of the first two area bosses the hunter picks one of two upgrades (kept for the run).
  // `set` replaces the skill's numbers; everything else is read in useSkill.
  var UPGRADES = {
    chain: [
      [{ id: 'chain_two', set: { range: 5, targets: 2, damageMult: 0.8 } }, { id: 'chain_barbs', set: { damageMult: 1 } }],
      [{ id: 'chain_stun', set: { stunTurns: 2 } }, { id: 'chain_free', set: { refundOnKill: true } }]
    ],
    slash: [
      [{ id: 'slash_circle', set: { around: true, damageMult: 0.8 } }, { id: 'slash_heavy', set: { damageMult: 1.15 } }],
      [{ id: 'slash_stun', set: { stunTurns: 1 } }, { id: 'slash_heal', set: { healPerHit: 1 } }]
    ],
    ring: [
      [{ id: 'ring_wide', set: { radius: 2, damageMult: 0.5 } }, { id: 'ring_burn', set: { burnTurns: 2 } }],
      [{ id: 'ring_cheap', set: { extraCost: 0 } }, { id: 'ring_push', set: { push: true } }]
    ],
    volley: [
      [{ id: 'volley_pierce', set: { pierce: true, damageMult: 0.9 } }, { id: 'volley_heavy', set: { damageMult: 1 } }],
      [{ id: 'volley_pin', set: { pinTurns: 2 } }, { id: 'volley_thrift', set: { maxSpent: 1 } }]
    ]
  };
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function getSkill(state) {
    if (!state || state.isTutorial) return null;
    var base = SKILLS[state.kit || 'prisoner'] || SKILLS.prisoner;
    var owned = getUpgrades(state);
    if (owned.length === 0) return base;
    var sk = {};
    [base].concat(owned.map(function (u) { return u.set; })).forEach(function (part) {
      for (var k in part) sk[k] = part[k];
    });
    return sk;
  }

  function getTiers(state) {
    var base = SKILLS[state.kit || 'prisoner'] || SKILLS.prisoner;
    return UPGRADES[base.id];
  }

  // The upgrades this run has, in tier order. Ids of other classes are ignored.
  function getUpgrades(state) {
    var ids = Array.isArray(state.skillUpgrades) ? state.skillUpgrades : [];
    if (ids.length === 0) return [];
    var out = [];
    getTiers(state).forEach(function (tier) {
      var own = tier.filter(function (u) { return ids.indexOf(u.id) !== -1; })[0];
      if (own) out.push(own);
    });
    return out;
  }

  // The choice waiting in a village: { tier, options } or null. One per area boss beaten so far.
  function getOffer(state) {
    if (!state || state.isTutorial || state.status !== 'village') return null;
    var tiers = getTiers(state);
    var owned = getUpgrades(state);
    for (var i = 0; i < tiers.length && i <= (state.areaIndex || 0); i++) {
      var taken = tiers[i].some(function (u) { return owned.indexOf(u) !== -1; });
      if (!taken) return { tier: i, options: tiers[i] };
    }
    return null;
  }

  function chooseUpgrade(state, index) {
    var offer = getOffer(state);
    var pick = offer && offer.options[index];
    if (!pick) return { ok: false };
    state.skillUpgrades = (state.skillUpgrades || []).concat(pick.id);
    return { ok: true, id: pick.id };
  }

  function getCost(state, stats) {
    var sk = getSkill(state);
    if (!sk) return 0;
    return sk.cost || Math.max(1, stats.fireCost + sk.extraCost);
  }

  function blocksShot(map, x, y) {
    if (!MapGen.inBounds(x, y, map.width, map.height)) return true;
    var t = map.tiles[MapGen.idx(x, y, map.width)];
    return t === MapGen.TILE.WALL || t === MapGen.TILE.POST || t === MapGen.TILE.TROUGH;
  }

  // Sideways step of a fan bolt at each distance: 1, 1, 2, 2, 3, 3...
  function fanOffset(step) {
    return Math.ceil(step / 2);
  }

  // Tiles a skill reaches in one direction, as separate lines (each line stops at its first enemy)
  function getLines(state, dx, dy, stats) {
    var sk = getSkill(state);
    var p = state.player;
    var map = state.map;
    var px = -dy;
    var py = dx;
    var lines = [];
    function line(side, range) {
      var out = [];
      for (var s = 1; s <= range; s++) {
        var off = side * fanOffset(s);
        var x = p.x + dx * s + px * off;
        var y = p.y + dy * s + py * off;
        if (blocksShot(map, x, y)) break;
        out.push({ x: x, y: y });
      }
      return out;
    }
    if (sk.id === 'chain') return [line(0, sk.range)];
    if (sk.id === 'volley') {
      var r = stats.crossbowRange - sk.rangeCut;
      return [line(0, r), line(-1, r), line(1, r)];
    }
    if (sk.id === 'slash' && !sk.around) {
      for (var k = -1; k <= 1; k++) {
        var sx = p.x + dx + px * k;
        var sy = p.y + dy + py * k;
        if (!blocksShot(map, sx, sy)) lines.push([{ x: sx, y: sy }]);
      }
      return lines;
    }
    for (var ry = -1; ry <= 1; ry++) {
      for (var rx = -1; rx <= 1; rx++) {
        if ((rx || ry) && !blocksShot(map, p.x + rx, p.y + ry)) lines.push([{ x: p.x + rx, y: p.y + ry }]);
      }
    }
    if (sk.radius === 2) addOuterRing(map, p, lines);
    return lines;
  }

  // Tiles two steps away, only where the fire has an open tile to come through
  function addOuterRing(map, p, lines) {
    function open(dx, dy) {
      return !blocksShot(map, p.x + dx, p.y + dy);
    }
    for (var y = -2; y <= 2; y++) {
      for (var x = -2; x <= 2; x++) {
        if (Math.max(Math.abs(x), Math.abs(y)) !== 2 || !open(x, y)) continue;
        var reached =
          open(Math.floor(x / 2), Math.floor(y / 2)) && (Math.floor(x / 2) || Math.floor(y / 2)) ||
          open(Math.ceil(x / 2), Math.ceil(y / 2)) && (Math.ceil(x / 2) || Math.ceil(y / 2));
        if (reached) lines.push([{ x: p.x + x, y: p.y + y }]);
      }
    }
  }

  function targetsIn(state, lines, engine) {
    var out = [];
    var sk = getSkill(state);
    var perLine = sk.pierce ? 2 : sk.targets || 1;
    for (var i = 0; i < lines.length; i++) {
      var found = [];
      for (var j = 0; j < lines[i].length; j++) {
        var m = engine.monsterAt(state, lines[i][j].x, lines[i][j].y);
        if (!m || m.intangibleTurns > 0 || found.indexOf(m) !== -1) continue;
        found.push(m);
        if (engine.isMonsterVisible(state, m) && out.indexOf(m) === -1) out.push(m);
        if (found.length >= perLine) break;
      }
    }
    return out;
  }

  // Skills aim themselves: the way you face wins ties, and always wins for the single-target chain
  function getAim(state, engine) {
    var sk = getSkill(state);
    if (!sk) return null;
    var p = state.player;
    var stats = engine.getStats(p);
    var f = p.facing && (p.facing.dx || p.facing.dy) ? p.facing : { dx: 1, dy: 0 };
    var dirs = [[f.dx, f.dy]].concat(DIRS);
    var best = null;
    for (var i = 0; i < dirs.length; i++) {
      var lines = getLines(state, dirs[i][0], dirs[i][1], stats);
      var targets = targetsIn(state, lines, engine);
      if (targets.length > 0 && (!best || targets.length > best.targets.length)) {
        best = { dx: dirs[i][0], dy: dirs[i][1], lines: lines, targets: targets };
      }
      if (sk.id === 'ring' || sk.around) break;
    }
    return best;
  }

  // Everything the button and hints need: skill, cost, and whether it can be used now
  function getStatus(state, engine) {
    var sk = getSkill(state);
    if (!sk) return null;
    var p = state.player;
    var cost = getCost(state, engine.getStats(p));
    var reason = null;
    if (p.stamina < cost) reason = 'stamina';
    else if (sk.id === 'volley' && !p.crossbowLoaded && !(p.bolts || p.boltsFire || p.boltsBarbed)) reason = 'no_bolts';
    else if (sk.id === 'ring' && MarshRules && !MarshRules.canCastFireHere(state)) reason = 'water';
    var aim = reason ? null : getAim(state, engine);
    if (!reason && !aim) reason = 'no_target';
    // Never burn stamina on enemies that fire cannot hurt (ember hounds, the glowing smith)
    if (!reason && sk.id === 'ring' && ForestRules && aim.targets.every(ForestRules.isFireImmune)) reason = 'immune';
    return { id: sk.id, cost: cost, reason: reason, targets: aim ? aim.targets.length : 0, aim: aim };
  }

  function pushBack(state, m, dx, dy, events, hooks) {
    if (m.hp <= 0 || m.isBoss || (m.pinnedTurns || 0) > 0) return;
    if (!hooks.canMonsterEnter(state, m, m.x + dx, m.y + dy)) return;
    slide(state, m, m.x + dx, m.y + dy, events, hooks);
  }

  function slide(state, m, x, y, events, hooks) {
    hooks.clearAim(state, m); // its marked line started from the old spot
    hooks.pushEvent(events, 'entity_slide', {
      entity: 'monster',
      monsterId: m.id,
      fromX: m.x,
      fromY: m.y,
      toX: x,
      toY: y
    });
    m.x = x;
    m.y = y;
  }

  // Returns true when a turn was spent. Never spends stamina when nothing is in reach.
  function useSkill(state, events, hooks) {
    var st = getStatus(state, hooks.engine);
    if (!st) return false;
    if (st.reason) {
      hooks.addLog(state, 'log.skill_' + st.reason, { cost: st.cost }, 'warn');
      return false;
    }
    var sk = getSkill(state);
    var p = state.player;
    var aim = st.aim;
    var ids = aim.targets.map(function (m) {
      return m.id;
    });
    p.stamina -= st.cost;
    if (sk.id !== 'ring' && !sk.around) p.facing = { dx: aim.dx, dy: aim.dy };
    var tiles = [];
    aim.lines.forEach(function (l) {
      tiles = tiles.concat(l);
    });
    hooks.pushEvent(events, 'skill_used', { skill: sk.id, x: p.x, y: p.y, dx: aim.dx, dy: aim.dy, blade: p.blade, tiles: tiles, around: !!sk.around, radius: sk.radius || 1 });
    var hitsFrom = events.length;
    hooks.addLog(state, 'log.skill_' + sk.id, {}, sk.id === 'ring' ? 'fire' : 'combat');

    if (sk.id === 'ring') {
      hooks.burnTiles(state, events, tiles, { burnTurns: sk.burnTurns, damageMult: sk.damageMult, source: 'fire_spell' });
      if (sk.push) {
        aim.targets.forEach(function (m) {
          if (wasHit(events, hitsFrom, m)) pushBack(state, m, away(m.x, p.x), away(m.y, p.y), events, hooks);
        });
      }
    } else if (sk.id === 'volley') {
      hooks.shootVolley(state, events, aim.lines, sk);
      if (sk.pinTurns) {
        aim.targets.forEach(function (m) {
          if (m.hp <= 0 || m.isBoss || !wasHit(events, hitsFrom, m)) return;
          m.pinnedTurns = Math.max(m.pinnedTurns || 0, sk.pinTurns);
          hooks.pushEvent(events, 'float_text', { x: m.x, y: m.y, textKey: 'canvas.pinned', tone: 'good' });
        });
      }
    } else {
      aim.targets.forEach(function (m) {
        // A kill can end the area (boss) or open the level-up choice; the rest of the swing still lands on the latter
        if (m.hp <= 0 || (state.status !== 'playing' && state.status !== 'levelup')) return;
        if (sk.id === 'chain') {
          hooks.pushEvent(events, 'projectile', {
            projKind: 'hook', fromX: p.x, fromY: p.y, toX: m.x, toY: m.y, dx: aim.dx, dy: aim.dy, tiles: aim.lines[0], hit: true
          });
        }
        hooks.attackMonster(state, m, events, { skill: sk.id, damageMult: sk.damageMult });
        if (m.hp <= 0) {
          if (sk.refundOnKill) p.stamina = Math.min(p.maxStamina, p.stamina + st.cost);
          return;
        }
        if (sk.id === 'chain') {
          dragIn(state, m, aim, sk, events, hooks);
          return;
        }
        pushBack(state, m, sk.around ? away(m.x, p.x) : aim.dx, sk.around ? away(m.y, p.y) : aim.dy, events, hooks);
        if (sk.stunTurns) stun(state, m, sk.stunTurns, events, hooks);
      });
      var heal = Math.min((sk.healPerHit || 0) * aim.targets.length, p.maxHp - p.hp);
      if (heal > 0 && p.hp > 0) {
        p.hp += heal;
        hooks.pushEvent(events, 'heal', { x: p.x, y: p.y, amount: heal });
      }
    }
    return ids.length > 0;
  }

  function away(to, from) {
    return to === from ? 0 : to > from ? 1 : -1;
  }

  function wasHit(events, from, m) {
    return events.slice(from).some(function (e) {
      return e.type === 'monster_hit' && e.monsterId === m.id;
    });
  }

  function dragIn(state, m, aim, sk, events, hooks) {
    if (m.isBoss) return; // bosses only take the hit
    var p = state.player;
    if (!((m.pinnedTurns || 0) > 0)) {
      for (var s = 1; s <= aim.lines[0].length; s++) {
        var x = p.x + aim.dx * s;
        var y = p.y + aim.dy * s;
        if (x === m.x && y === m.y) break;
        if (hooks.canMonsterEnter(state, m, x, y)) {
          slide(state, m, x, y, events, hooks);
          break;
        }
      }
    }
    stun(state, m, sk.stunTurns || 1, events, hooks);
  }

  // Owes full turns of speed, so it does nothing for that long. Bosses are never stopped.
  function stun(state, m, turns, events, hooks) {
    if (m.hp <= 0 || m.isBoss) return;
    hooks.clearAim(state, m);
    var speed = MarshRules ? MarshRules.getEffectiveMonsterSpeed(state, m) : m.speed;
    m.energy = -speed * turns;
    hooks.pushEvent(events, 'float_text', { x: m.x, y: m.y, textKey: 'canvas.skill_stun', tone: 'good' });
  }

  NS.Skills = {
    STAMINA_PER_KILL: STAMINA_PER_KILL,
    SKILLS: SKILLS,
    UPGRADES: UPGRADES,
    getUpgrades: getUpgrades,
    getOffer: getOffer,
    chooseUpgrade: chooseUpgrade,
    getSkill: getSkill,
    getCost: getCost,
    getAim: getAim,
    getStatus: getStatus,
    fanOffset: fanOffset,
    useSkill: useSkill
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Skills;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
