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
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function getSkill(state) {
    if (!state || state.isTutorial) return null;
    return SKILLS[state.kit || 'prisoner'] || SKILLS.prisoner;
  }

  function getCost(state, stats) {
    var sk = getSkill(state);
    if (!sk) return 0;
    return sk.cost || stats.fireCost + sk.extraCost;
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
    if (sk.id === 'slash') {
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
    return lines;
  }

  function targetsIn(state, lines, engine) {
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      for (var j = 0; j < lines[i].length; j++) {
        var m = engine.monsterAt(state, lines[i][j].x, lines[i][j].y);
        if (!m || m.intangibleTurns > 0) continue;
        if (engine.isMonsterVisible(state, m) && out.indexOf(m) === -1) out.push(m);
        break;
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
      if (sk.id === 'ring') break;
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
    if (sk.id !== 'ring') p.facing = { dx: aim.dx, dy: aim.dy };
    var tiles = [];
    aim.lines.forEach(function (l) {
      tiles = tiles.concat(l);
    });
    hooks.pushEvent(events, 'skill_used', { skill: sk.id, x: p.x, y: p.y, dx: aim.dx, dy: aim.dy, blade: p.blade, tiles: tiles });
    hooks.addLog(state, 'log.skill_' + sk.id, {}, sk.id === 'ring' ? 'fire' : 'combat');

    if (sk.id === 'ring') {
      hooks.burnTiles(state, events, tiles, { burnTurns: sk.burnTurns, damageMult: sk.damageMult, source: 'fire_spell' });
    } else if (sk.id === 'volley') {
      hooks.shootVolley(state, events, aim.lines, sk.damageMult);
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
        if (m.hp <= 0) return;
        if (sk.id === 'slash') pushBack(state, m, aim.dx, aim.dy, events, hooks);
        else dragIn(state, m, aim, events, hooks);
      });
    }
    return ids.length > 0;
  }

  function dragIn(state, m, aim, events, hooks) {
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
    hooks.clearAim(state, m);
    // Owes one full turn of speed, so it does nothing this turn
    var speed = MarshRules ? MarshRules.getEffectiveMonsterSpeed(state, m) : m.speed;
    m.energy = -speed;
    hooks.pushEvent(events, 'float_text', { x: m.x, y: m.y, textKey: 'canvas.skill_stun', tone: 'good' });
  }

  NS.Skills = {
    STAMINA_PER_KILL: STAMINA_PER_KILL,
    SKILLS: SKILLS,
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
