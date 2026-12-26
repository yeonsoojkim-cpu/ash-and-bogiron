(function (root) {
  'use strict';

  // Floor 15: the Guardroom Bailiff. He starts behind two layers of wax and files himself new ones
  // while a stack of duplicates still stands. Every blow is marked a turn ahead. Below half health
  // the candle burns green: no more clerks, thinner wax, a quicker stamp and a subpoena four ways.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Content = NS.Content || (req ? req('./content.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Curses = NS.Curses || (req ? req('./curses.js') : null);
  var Smith = NS.Smith || (req ? req('./smith.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Office = NS.Office || (req ? req('./office.js') : null);

  // Tunable numbers (health, blows and coins are in content.js)
  var CONFIG = {
    refile: { every: 5, perBurnt: 2, phase2: 3 }, // turns between two filings; more for each burnt stack
    stamp: { cooldown: [3, 2], reach: [2, 3], windup: 1 },
    bolt: { cooldown: 5, minRange: 3, range: 6, root: 1 },
    candle: { cooldown: 6, minRange: 2, range: 6, windup: 2 }
  };

  function spec() {
    return Content.MONSTERS.bailiff;
  }

  function find(state) {
    return state.map.monsters.filter(function (m) { return m.kind === 'bailiff' && m.hp > 0; })[0] || null;
  }

  function burnt(state) {
    return state.map.office.stacks.length - Office.intactStacks(state);
  }

  function refileEvery(state, boss) {
    var c = CONFIG.refile;
    return c.every + c.perBurnt * burnt(state) + (boss.phase === 2 ? c.phase2 : 0);
  }

  function refile(state, boss, events, hooks) {
    Office.setWax(boss, Math.min(Office.waxCap(boss), (boss.wax || 0) + 1));
    boss.cracked = false;
    boss.refileCooldown = refileEvery(state, boss);
    hooks.addLog(state, 'log.bailiff_refile', hooks.monsterParams(boss), 'warn');
    hooks.pushEvent(events, 'wax_seal', { monsterId: boss.id, x: boss.x, y: boss.y, size: 2 });
    var clerks = state.map.monsters.some(function (m) { return m.kind === 'copyist' && m.hp > 0; });
    if (boss.phase === 2 || clerks) return;
    var at = Props.nearestOpen(state, boss.x, boss.y, 4, MapGen.isDryTile);
    if (!at) return;
    boss.clerks = (boss.clerks || 0) + 1;
    var clerk = Office.makeFoe('copyist', 'm_clerk_' + boss.clerks, at.x, at.y, state.floor);
    Object.assign(clerk, { awake: true, summoned: true, noCoin: true, xp: 0, sealCooldown: 2 });
    state.map.monsters.push(clerk);
    hooks.addLog(state, 'log.bailiff_clerk', {}, 'warn');
    hooks.pushEvent(events, 'summon', { x: at.x, y: at.y, kind: 'copyist' });
  }

  // From the hunter outwards, away from him: one step to the side is always enough
  function stampTiles(state, boss) {
    var p = state.player;
    var dx = p.x < boss.x ? -1 : p.x > boss.x + 1 ? 1 : 0;
    var dy = dx ? 0 : p.y < boss.y ? -1 : 1;
    var out = [];
    for (var i = 0; i < CONFIG.stamp.reach[boss.phase === 2 ? 1 : 0]; i++) out.push({ x: p.x + dx * i, y: p.y + dy * i });
    return Office.openTiles(state.map, out);
  }

  function candleTiles(state) {
    var out = [];
    for (var y = -1; y <= 1; y++) for (var x = -1; x <= 1; x++) out.push({ x: state.player.x + x, y: state.player.y + y });
    return Office.openTiles(state.map, out);
  }

  // Below half health a nail leaves in each of the other three directions as well
  function sideTiles(state, boss, align, hooks) {
    var out = [];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      if (d[0] === align.dx && d[1] === align.dy) return;
      var x = d[0] ? (d[0] > 0 ? boss.x + 1 : boss.x) : align.dx ? boss.x : align.fromX;
      var y = d[1] ? (d[1] > 0 ? boss.y + 1 : boss.y) : align.dy ? boss.y : align.fromY;
      out = out.concat(hooks.traceLineTiles(state.map, x, y, d[0], d[1], CONFIG.bolt.range));
    });
    return out;
  }

  function throwBolt(state, boss, aim, events, hooks) {
    var shot = hooks.traceAimedShot(state, boss, aim);
    var end = shot.flightTiles[shot.flightTiles.length - 1] || { x: aim.fromX, y: aim.fromY };
    hooks.pushEvent(events, 'monster_attack', { monsterId: boss.id, kind: 'bailiff', x: boss.x, y: boss.y, size: 2, targetX: end.x, targetY: end.y, dx: aim.dx, dy: aim.dy, thrown: true });
    hooks.pushEvent(events, 'projectile', {
      projKind: 'shackle', monsterId: boss.id, fromX: aim.fromX, fromY: aim.fromY, toX: end.x, toY: end.y,
      dx: aim.dx, dy: aim.dy, tiles: shot.flightTiles, hit: !!shot.hitType
    });
    var damage = hooks.getAimedShotDamage(boss);
    if (shot.hitType === 'player') {
      var params = hooks.monsterParams(boss);
      params.floor = state.floor;
      var line = hooks.monsterParams(boss);
      line.amount = hooks.damagePlayer(state, damage, { key: 'death.monster', params: params }, events, {
        kind: 'ranged', attackerId: boss.id, fromX: aim.fromX, fromY: aim.fromY, flightTiles: shot.flightTiles.length
      });
      hooks.addLog(state, 'log.subpoena_hit', line, 'danger');
      Office.rootPlayer(state, CONFIG.bolt.root, events, hooks);
    } else if (shot.hitType === 'monster' && shot.hitMonster) {
      var m = shot.hitMonster;
      m.hp = Math.max(0, m.hp - damage);
      hooks.pushEvent(events, 'monster_hit', { monsterId: m.id, kind: m.kind, x: m.x, y: m.y, size: 1, amount: damage, effective: true, ranged: true, fromX: aim.fromX, fromY: aim.fromY });
      if (m.hp <= 0) hooks.handleMonsterDeath(state, m, events, { grantXp: false, countKill: false });
    } else {
      hooks.addLog(state, 'log.subpoena_miss', hooks.monsterParams(boss), 'info');
    }
  }

  function resolveBurst(state, boss, burst, events, hooks) {
    Office.clearBursts(state, boss);
    if (burst.kind === 'subpoena_side') {
      Office.land(state, boss, burst, spec().boltDamage, events, hooks);
      return;
    }
    if (burst.kind === 'stamp_slam') {
      boss.stampCooldown = CONFIG.stamp.cooldown[boss.phase === 2 ? 1 : 0];
      Office.land(state, boss, burst, spec().stampDamage, events, hooks);
      Office.spillInk(state, burst.x, burst.y);
      return;
    }
    boss.candleCooldown = CONFIG.candle.cooldown;
    Office.land(state, boss, burst, spec().candleDamage, events, hooks);
    // His own candle, in his own archive
    Office.onFire(state, burst.tiles, events, hooks);
  }

  function act(state, boss, events, isPinned, hooks) {
    var p = state.player;
    var dist = MapGen.distanceToMonster(boss, p.x, p.y);
    var canSee = hooks.isMonsterVisible(state, boss);
    if (!boss.awake) {
      if (!canSee && dist > 8) return;
      boss.awake = true;
      boss.refileCooldown = CONFIG.refile.every;
    }

    var burst = Office.findBurst(state, boss);
    if (burst && burst.turnsRemaining > 1) {
      burst.turnsRemaining -= 1;
      return;
    }
    if (burst && !boss.aim) {
      resolveBurst(state, boss, burst, events, hooks);
      return;
    }
    if (boss.aim) {
      var aim = boss.aim;
      hooks.clearAim(state, boss);
      boss.boltCooldown = CONFIG.bolt.cooldown;
      throwBolt(state, boss, aim, events, hooks);
      if (burst) resolveBurst(state, boss, burst, events, hooks);
      return;
    }

    ['stampCooldown', 'boltCooldown', 'candleCooldown', 'refileCooldown'].forEach(function (k) {
      boss[k] = Math.max(0, (boss[k] || 0) - 1);
    });

    if (!boss.refileCooldown && Office.intactStacks(state) && (boss.wax || 0) < Office.waxCap(boss)) {
      refile(state, boss, events, hooks);
      return;
    }
    if (dist === 1 && !boss.stampCooldown) {
      Office.mark(state, boss, 'stamp_slam', p.x, p.y, stampTiles(state, boss), CONFIG.stamp.windup, events, hooks);
      return;
    }
    var align = boss.boltCooldown ? null : Smith.findShackleAlignment(state.map, boss, p.x, p.y);
    if (align) {
      hooks.setAim(state, boss, align.dx, align.dy, align.tiles, 'subpoena', align.fromX, align.fromY);
      hooks.addLog(state, 'log.subpoena_aim', hooks.monsterParams(boss), 'warn');
      hooks.pushEvent(events, 'smith_shackle_aim', { monsterId: boss.id, fromX: align.fromX, fromY: align.fromY, dx: align.dx, dy: align.dy, tiles: align.tiles });
      if (boss.phase === 2) {
        var side = sideTiles(state, boss, align, hooks);
        if (side.length) state.pendingBursts.push({ kind: 'subpoena_side', monsterId: boss.id, x: side[0].x, y: side[0].y, tiles: side, turnsRemaining: 1 });
      }
      return;
    }
    if (!boss.candleCooldown && canSee && dist >= CONFIG.candle.minRange && dist <= CONFIG.candle.range) {
      Office.mark(state, boss, 'candle_toss', p.x, p.y, candleTiles(state), CONFIG.candle.windup, events, hooks);
      return;
    }
    if (dist === 1) hooks.monsterMeleePlayer(state, boss, events);
    else if (!isPinned) hooks.stepBossToward(state, boss, p.x, p.y);
  }

  function onPhase2(state, boss, events, hooks) {
    if (boss.hp > Math.floor(boss.maxHp * Curses.getBossPhaseThreshold(state))) return;
    boss.phase = 2;
    state.map.office.green = true;
    Office.setWax(boss, Math.min(boss.wax || 0, Office.waxCap(boss)));
    boss.refileCooldown = Math.max(boss.refileCooldown || 0, CONFIG.refile.phase2);
    hooks.addLog(state, 'log.bailiff_phase2', hooks.monsterParams(boss), 'danger');
    hooks.pushEvent(events, 'boss_phase2', { monsterId: boss.id, kind: 'bailiff', x: boss.x, y: boss.y, size: 2 });
    hooks.pushEvent(events, 'float_text', { x: boss.x, y: boss.y, size: 2, textKey: 'canvas.bailiff_phase2', tone: 'good' });
    if (NS.Ledger) NS.Ledger.note(state, 'audit.phase2');
  }

  // He sits down. What is left is the desk
  function onDeath(state, boss, events, hooks) {
    var o = state.map.office;
    Smith.clearSmithEffectsOnDeath(state);
    state.map.monsters.forEach(function (m) { if (m !== boss) m.hp = 0; });
    o.stacks.concat(o.shelves).forEach(function (s) { s.burn = 0; });
    o.ink = [];
    o.decor = o.decor.filter(function (d) { return d.kind !== 'd_straw_chair'; });
    o.decor.push({ kind: 'bailiff_down', x: boss.x, y: boss.y + 1, wide: 2 });
    state.player.toxicity = 0;
    hooks.addLog(state, 'log.bailiff_defeated', {}, 'victory');
    Props.open(state, Props.add(state.map, 'audit_desk', o.desk.x, o.desk.y));
  }

  Props.register('audit_desk', {
    must: true,
    getOffer: function () {
      return {
        choices: ['burn', 'stamp'].map(function (id) {
          return { id: id };
        })
      };
    },
    choose: function (state, prop, id, events, hooks) {
      prop.used = true;
      state.ending = id;
      hooks.finishRun(state, 'bailiff', events);
    }
  });

  // Which of the short epilogues this run has earned
  function getEpilogues(state) {
    var story = state.story || {};
    var up = state.player.upgrades || {};
    var bySmith = ['steel', 'silver', 'armor', 'crossbow', 'antler_charm', 'lantern_glass'].some(function (k) { return up[k] > 0; });
    return [
      ['smith', bySmith || state.player.gear.indexOf('smith_file') >= 0],
      ['ferryman', !!story.farePaid],
      ['marfa', !!story.vigil],
      ['captive', !!story.captiveFreed]
    ].filter(function (e) { return e[1]; }).map(function (e) { return e[0]; });
  }

  NS.Bailiff = {
    CONFIG: CONFIG,
    find: find,
    act: act,
    refileEvery: refileEvery,
    onPhase2: onPhase2,
    onDeath: onDeath,
    getEpilogues: getEpilogues
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Bailiff;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
