(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Curses = NS.Curses || (typeof require === 'function' ? require('./curses.js') : null);
  var ForestRules = NS.ForestRules || (typeof require === 'function' ? require('./forest-rules.js') : null);

  function cfg() {
    return Content && Content.FOREST_CONFIG ? Content.FOREST_CONFIG : {};
  }

  function idx(x, y, w) {
    return y * w + x;
  }

  function inBounds(x, y, w, h) {
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  function isSmithCooled(monster) {
    return !!(monster && monster.kind === 'smith' && (monster.cooledTurns || 0) > 0);
  }

  function syncSmithCategory(monster) {
    if (!monster || monster.kind !== 'smith') return;
    monster.category = isSmithCooled(monster) ? 'human' : 'cursed';
  }

  function modifySmithDamage(damage, monster, opts) {
    if (!monster || monster.kind !== 'smith') return damage;
    opts = opts || {};
    var cooled = isSmithCooled(monster);
    if (!cooled) {
      if (opts.isFire) return 0;
      return Math.max(1, Math.floor(damage / 2));
    }
    // Cooled: fire deals normal damage; wrong blade stays reduced as usual; effective steel melee & bolts get +3
    if (opts.isFire) return damage;
    if (opts.isMelee && !opts.effective) return damage;
    return damage + (cfg().smithCooledBonusDamage || 3);
  }

  function findTroughAt(map, x, y) {
    if (!map || !Array.isArray(map.troughs)) return null;
    for (var i = 0; i < map.troughs.length; i++) {
      if (map.troughs[i].x === x && map.troughs[i].y === y) {
        return map.troughs[i];
      }
    }
    return null;
  }

  function tickTroughs(state, events, hooks) {
    if (!state || !state.map || !Array.isArray(state.map.troughs)) return;
    var troughs = state.map.troughs;
    for (var i = 0; i < troughs.length; i++) {
      var tr = troughs[i];
      if ((tr.refillTurns || 0) > 0) {
        tr.refillTurns -= 1;
        if (tr.refillTurns === 0 && hooks && hooks.addLog) {
          hooks.addLog(state, 'log.trough_refilled', {}, 'info');
        }
      }
    }
  }

  // Below half health the slam runs one tile further along the line between the smith
  // and the player (axis 'x' or 'y'), so two steps sideways always lead out of it.
  function buildSlamTiles(map, cx, cy, isPhase2, axis) {
    var out = [];
    var seen = {};
    var WALL = MapGen.TILE.WALL;

    function addIfValid(x, y) {
      if (!inBounds(x, y, map.width, map.height)) return;
      if (map.tiles[idx(x, y, map.width)] === WALL) return;
      var k = x + ',' + y;
      if (seen[k]) return;
      seen[k] = true;
      out.push({ x: x, y: y });
    }

    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        addIfValid(cx + dx, cy + dy);
      }
    }
    if (isPhase2) {
      for (var s = -1; s <= 1; s++) {
        if (axis === 'y') {
          addIfValid(cx + s, cy - 2);
          addIfValid(cx + s, cy + 2);
        } else {
          addIfValid(cx - 2, cy + s);
          addIfValid(cx + 2, cy + s);
        }
      }
    }
    return out;
  }

  function findSmithSlam(state, bossId) {
    if (!state || !Array.isArray(state.pendingBursts)) return null;
    for (var i = 0; i < state.pendingBursts.length; i++) {
      var b = state.pendingBursts[i];
      if (b.monsterId === bossId && b.kind === 'smith_slam') {
        return b;
      }
    }
    return null;
  }

  function clearSmithSlams(state, bossId) {
    if (!state || !Array.isArray(state.pendingBursts)) return;
    var kept = [];
    for (var i = 0; i < state.pendingBursts.length; i++) {
      var b = state.pendingBursts[i];
      if (!(b.monsterId === bossId && b.kind === 'smith_slam')) {
        kept.push(b);
      }
    }
    state.pendingBursts = kept;
  }

  function clearSmithEffectsOnDeath(state) {
    if (!state) return;
    state.pendingRoots = [];
    state.pendingAims = [];
    state.pendingBursts = [];
    state.pendingFloods = [];
    state.pendingBells = [];
    if (state.player) {
      state.player.rootedTurns = 0;
    }
    if (state.map && Array.isArray(state.map.monsters)) {
      for (var i = 0; i < state.map.monsters.length; i++) {
        state.map.monsters[i].aim = null;
      }
    }
  }

  function onSmithPhase2(state, boss, events, hooks) {
    if (!boss || boss.kind !== 'smith' || boss.hp <= 0 || boss.phase === 2) return false;
    if (boss.hp > Math.floor(boss.maxHp * Curses.getBossPhaseThreshold(state))) return false;

    boss.phase = 2;
    hooks.addLog(state, 'log.smith_phase2', hooks.monsterParams(boss), 'danger');
    hooks.pushEvent(events, 'boss_phase2', {
      monsterId: boss.id,
      kind: 'smith',
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss)
    });
    hooks.pushEvent(events, 'float_text', {
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss),
      textKey: 'canvas.smith_phase2',
      tone: 'fire'
    });
    return true;
  }

  function traceShackleLineTiles(map, startX, startY, dx, dy, maxRange) {
    var out = [];
    var WALL = MapGen.TILE.WALL;
    var POST = MapGen.TILE.POST;
    var TROUGH = MapGen.TILE.TROUGH;
    for (var s = 1; s <= maxRange; s++) {
      var tx = startX + dx * s;
      var ty = startY + dy * s;
      if (!inBounds(tx, ty, map.width, map.height)) break;
      var t = map.tiles[idx(tx, ty, map.width)];
      if (t === WALL || t === POST || t === TROUGH) break;
      out.push({ x: tx, y: ty });
    }
    return out;
  }

  function findShackleAlignment(map, boss, playerX, playerY) {
    var c = cfg();
    var minR = c.smithShackleMinRange || 3;
    var maxR = c.smithShackleMaxRange || 6;
    var sz = MapGen.getMonsterSize(boss);
    var WALL = MapGen.TILE.WALL;
    var POST = MapGen.TILE.POST;
    var TROUGH = MapGen.TILE.TROUGH;
    var candidates = [];

    if (playerY >= boss.y && playerY < boss.y + sz) {
      if (playerX >= boss.x + sz) {
        candidates.push({
          fromX: boss.x + sz - 1,
          fromY: playerY,
          dx: 1,
          dy: 0,
          dist: playerX - (boss.x + sz - 1)
        });
      } else if (playerX < boss.x) {
        candidates.push({
          fromX: boss.x,
          fromY: playerY,
          dx: -1,
          dy: 0,
          dist: boss.x - playerX
        });
      }
    }

    if (playerX >= boss.x && playerX < boss.x + sz) {
      if (playerY >= boss.y + sz) {
        candidates.push({
          fromX: playerX,
          fromY: boss.y + sz - 1,
          dx: 0,
          dy: 1,
          dist: playerY - (boss.y + sz - 1)
        });
      } else if (playerY < boss.y) {
        candidates.push({
          fromX: playerX,
          fromY: boss.y,
          dx: 0,
          dy: -1,
          dist: boss.y - playerY
        });
      }
    }

    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (cand.dist < minR || cand.dist > maxR) continue;
      var blocked = false;
      for (var s = 1; s < cand.dist; s++) {
        var tx = cand.fromX + cand.dx * s;
        var ty = cand.fromY + cand.dy * s;
        if (!inBounds(tx, ty, map.width, map.height)) {
          blocked = true;
          break;
        }
        var t = map.tiles[idx(tx, ty, map.width)];
        if (t === WALL || t === POST || t === TROUGH) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        cand.tiles = traceShackleLineTiles(map, cand.fromX, cand.fromY, cand.dx, cand.dy, maxR);
        return cand;
      }
    }
    return null;
  }

  function fireSmithShackle(state, boss, aim, events, hooks) {
    var map = state.map;
    var player = state.player;
    var c = cfg();
    var shackleDmg = c.smithShackleDamage || 8;
    var rootDur = c.smithShackleRootTurns || 1;
    var WALL = MapGen.TILE.WALL;
    var POST = MapGen.TILE.POST;
    var TROUGH = MapGen.TILE.TROUGH;
    var tiles = aim.tiles || [];
    var flightTiles = [];
    var hitType = null;
    var hitMonster = null;

    hooks.pushEvent(events, 'monster_attack', {
      monsterId: boss.id,
      kind: 'smith',
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss),
      targetX: tiles.length > 0 ? tiles[tiles.length - 1].x : aim.fromX + aim.dx,
      targetY: tiles.length > 0 ? tiles[tiles.length - 1].y : aim.fromY + aim.dy,
      dx: aim.dx,
      dy: aim.dy
    });

    for (var i = 0; i < tiles.length; i++) {
      var tx = tiles[i].x;
      var ty = tiles[i].y;
      if (!inBounds(tx, ty, map.width, map.height)) break;
      var t = map.tiles[idx(tx, ty, map.width)];
      if (t === WALL || t === POST || t === TROUGH) break;
      flightTiles.push({ x: tx, y: ty });

      if (player.x === tx && player.y === ty) {
        hitType = 'player';
        break;
      }

      var occ = hooks.monsterAt(state, tx, ty);
      if (occ && occ.id !== boss.id) {
        if (occ.intangibleTurns > 0) continue;
        hitType = 'monster';
        hitMonster = occ;
        break;
      }
    }

    var endPt = flightTiles.length > 0 ? flightTiles[flightTiles.length - 1] : { x: aim.fromX, y: aim.fromY };
    hooks.pushEvent(events, 'projectile', {
      projKind: 'shackle',
      monsterId: boss.id,
      fromX: aim.fromX,
      fromY: aim.fromY,
      toX: endPt.x,
      toY: endPt.y,
      dx: aim.dx,
      dy: aim.dy,
      tiles: flightTiles,
      hit: !!hitType
    });

    if (hitType === 'player') {
      player.rootedTurns = Math.max(player.rootedTurns || 0, rootDur);
      var deathParams = hooks.monsterParams(boss);
      deathParams.floor = state.floor;
      var pDmg = hooks.damagePlayer(
        state,
        shackleDmg,
        { key: 'death.smith_shackle', params: deathParams },
        events,
        {
          kind: 'ranged',
          attackerId: boss.id,
          fromX: aim.fromX,
          fromY: aim.fromY,
          flightTiles: flightTiles.length
        }
      );
      var lp = hooks.monsterParams(boss);
      lp.amount = pDmg;
      lp.turns = player.rootedTurns;
      hooks.addLog(state, 'log.smith_shackle_hit', lp, 'danger');
    } else if (hitType === 'monster' && hitMonster) {
      hitMonster.hp = Math.max(0, hitMonster.hp - shackleDmg);
      hitMonster.awake = true;
      hooks.pushEvent(events, 'monster_hit', {
        monsterId: hitMonster.id,
        kind: hitMonster.kind,
        x: hitMonster.x,
        y: hitMonster.y,
        size: MapGen.getMonsterSize(hitMonster),
        amount: shackleDmg,
        effective: true,
        ranged: true,
        fromX: aim.fromX,
        fromY: aim.fromY
      });
      if (hitMonster.hp <= 0) {
        hooks.handleMonsterDeath(state, hitMonster, events, { grantXp: false, countKill: false });
      }
    } else {
      hooks.addLog(state, 'log.smith_shackle_miss', hooks.monsterParams(boss), 'info');
    }
  }

  function resolveSmithSlam(state, boss, slam, events, hooks) {
    var c = cfg();
    var map = state.map;
    var player = state.player;
    var slamDmg = c.smithSlamDamage || 16;
    var wasHot = !isSmithCooled(boss);

    clearSmithSlams(state, boss.id);
    boss.slamCooldown = boss.phase === 2 ? (c.smithSlamCooldownP2 || 3) : (c.smithSlamCooldownP1 || 4);

    var tiles = slam.tiles || [];
    var tileSet = {};
    for (var i = 0; i < tiles.length; i++) {
      tileSet[tiles[i].x + ',' + tiles[i].y] = true;
    }

    hooks.pushEvent(events, 'monster_attack', {
      monsterId: boss.id,
      kind: 'smith',
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss),
      targetX: slam.x,
      targetY: slam.y,
      dx: slam.x - boss.x,
      dy: slam.y - boss.y
    });
    hooks.pushEvent(events, 'smith_slam', {
      monsterId: boss.id,
      x: slam.x,
      y: slam.y,
      tiles: tiles,
      hot: wasHot
    });
    hooks.addLog(state, 'log.smith_slam_strike', hooks.monsterParams(boss), 'danger');

    // Damage player if inside slam area
    if (state.status === 'playing' && tileSet[player.x + ',' + player.y]) {
      var deathParams = hooks.monsterParams(boss);
      deathParams.floor = state.floor;
      var pDmg = hooks.damagePlayer(
        state,
        slamDmg,
        { key: 'death.smith_slam', params: deathParams },
        events,
        { kind: 'slam', attackerId: boss.id, fromX: slam.x, fromY: slam.y }
      );
      var pLog = hooks.monsterParams(boss);
      pLog.amount = pDmg;
      hooks.addLog(state, 'log.smith_slam_hit', pLog, 'danger');
    }

    // Check if the 3x3 (or slam area) contains a full water trough
    var burstTroughs = [];
    if (Array.isArray(map.troughs)) {
      for (var ti = 0; ti < map.troughs.length; ti++) {
        var tr = map.troughs[ti];
        if ((tr.refillTurns || 0) > 0) continue;
        if (tileSet[tr.x + ',' + tr.y]) {
          tr.refillTurns = c.troughRefillTurns || 14;
          burstTroughs.push({ x: tr.x, y: tr.y });
        }
      }
    }

    if (burstTroughs.length > 0) {
      var coolDur = boss.phase === 2 ? (c.smithCooledTurnsP2 || 6) : (c.smithCooledTurnsP1 || 8);
      var stunDur = c.smithStunActions || 2;
      boss.cooledTurns = coolDur;
      boss.stunTurns = stunDur;
      syncSmithCategory(boss);
      if (boss.aim) {
        hooks.clearAim(state, boss);
      }
      hooks.pushEvent(events, 'trough_burst', {
        troughs: burstTroughs,
        bossX: boss.x,
        bossY: boss.y
      });
      hooks.pushEvent(events, 'float_text', {
        x: boss.x,
        y: boss.y,
        size: MapGen.getMonsterSize(boss),
        textKey: 'canvas.smith_cooled',
        tone: 'good'
      });
      var cLog = hooks.monsterParams(boss);
      cLog.turns = coolDur;
      cLog.stun = stunDur;
      hooks.addLog(state, 'log.smith_cooled', cLog, 'good');
      return true;
    }

    // While hot (and not quenched by a trough), slam lights grass in the slam area
    if (wasHot && tiles.length > 0) {
      hooks.pushEvent(events, 'fire_at', {
        source: 'smith_slam',
        tiles: tiles,
        litByPlayer: false
      });
      var fr = NS.ForestRules || ForestRules;
      if (fr) {
        fr.igniteGrassAtTiles(state, tiles, events, hooks);
      }
    }
    return false;
  }

  function tickCooled(state, boss, wasCooled, events, hooks) {
    if (!wasCooled || (boss.cooledTurns || 0) <= 0) return;
    boss.cooledTurns -= 1;
    if (boss.cooledTurns > 0) return;
    boss.cooledTurns = 0;
    syncSmithCategory(boss);
    hooks.addLog(state, 'log.smith_reheat', hooks.monsterParams(boss), 'warn');
    hooks.pushEvent(events, 'float_text', {
      x: boss.x,
      y: boss.y,
      size: MapGen.getMonsterSize(boss),
      textKey: 'canvas.smith_hot',
      tone: 'fire'
    });
  }

  function smithAct(state, boss, events, isPinned, hooks) {
    var player = state.player;
    var c = cfg();
    var dist = MapGen.distanceToMonster(boss, player.x, player.y);
    var canSee = hooks.isMonsterVisible(state, boss);

    syncSmithCategory(boss);

    if (!boss.awake) {
      if (canSee || dist <= 8) {
        boss.awake = true;
      } else {
        return;
      }
    }

    var wasCooled = (boss.cooledTurns || 0) > 0;
    var cooledJustHitThisTurn = false;

    // If stunned by a burst water trough: skip this action
    if ((boss.stunTurns || 0) > 0) {
      boss.stunTurns -= 1;
      if ((boss.slamCooldown || 0) > 0) boss.slamCooldown -= 1;
      if ((boss.shackleCooldown || 0) > 0) boss.shackleCooldown -= 1;
      tickCooled(state, boss, wasCooled, events, hooks);
      return;
    }

    // 1. Resolve pending hammer slam
    var pendingSlam = findSmithSlam(state, boss.id);
    if (pendingSlam && (pendingSlam.turnsRemaining || 1) > 1) {
      // Hammer still raised: the marked ground can be left in two steps
      pendingSlam.turnsRemaining -= 1;
      tickCooled(state, boss, wasCooled, events, hooks);
      return;
    }
    if (pendingSlam) {
      cooledJustHitThisTurn = resolveSmithSlam(state, boss, pendingSlam, events, hooks);
      if (state.status !== 'playing' || boss.hp <= 0) return;
      if (!cooledJustHitThisTurn) tickCooled(state, boss, wasCooled, events, hooks);
      return;
    }

    // 2. Release aimed shackle throw
    if (boss.aim) {
      var lockedAim = boss.aim;
      hooks.clearAim(state, boss);
      fireSmithShackle(state, boss, lockedAim, events, hooks);
      boss.shackleCooldown = c.smithShackleCooldown || 5;
      tickCooled(state, boss, wasCooled, events, hooks);
      return;
    }

    // Tick cooldowns
    var slamReady = (boss.slamCooldown || 0) <= 0;
    if (!slamReady) boss.slamCooldown -= 1;
    var shackleReady = (boss.shackleCooldown || 0) <= 0;
    if (!shackleReady) boss.shackleCooldown -= 1;

    var acted = false;

    // 3. Telegraph hammer slam when player is within range
    if (!acted && slamReady && dist <= (c.smithSlamRange || 4) && canSee) {
      var slamTiles = buildSlamTiles(
        state.map,
        player.x,
        player.y,
        boss.phase === 2,
        Math.abs(player.x - (boss.x + 0.5)) >= Math.abs(player.y - (boss.y + 0.5)) ? 'x' : 'y'
      );
      if (!state.pendingBursts) state.pendingBursts = [];
      state.pendingBursts.push({
        kind: 'smith_slam',
        monsterId: boss.id,
        x: player.x,
        y: player.y,
        tiles: slamTiles,
        turnsRemaining: c.smithSlamWindup || 2
      });
      hooks.addLog(
        state,
        boss.phase === 2 ? 'log.smith_slam_warn_wide' : 'log.smith_slam_warn',
        hooks.monsterParams(boss),
        'warn'
      );
      hooks.pushEvent(events, 'smith_slam_warn', {
        monsterId: boss.id,
        x: player.x,
        y: player.y,
        tiles: slamTiles
      });
      acted = true;
    }

    // 4. Shackle throw (only while hot, 3-6 tiles aligned)
    if (!acted && !isSmithCooled(boss) && shackleReady) {
      var align = findShackleAlignment(state.map, boss, player.x, player.y);
      if (align) {
        hooks.setAim(state, boss, align.dx, align.dy, align.tiles, 'smith_shackle', align.fromX, align.fromY);
        hooks.addLog(state, 'log.smith_shackle_aim', hooks.monsterParams(boss), 'warn');
        hooks.pushEvent(events, 'smith_shackle_aim', {
          monsterId: boss.id,
          fromX: align.fromX,
          fromY: align.fromY,
          dx: align.dx,
          dy: align.dy,
          tiles: align.tiles
        });
        acted = true;
      }
    }

    // 5. Melee when adjacent, otherwise advance toward player
    if (!acted) {
      if (dist === 1) {
        hooks.monsterMeleePlayer(state, boss, events);
      } else if (!isPinned) {
        hooks.stepBossToward(state, boss, player.x, player.y);
      }
    }

    // Tick cooled state at end of turn
    tickCooled(state, boss, wasCooled, events, hooks);
  }

  NS.Smith = {
    isSmithCooled: isSmithCooled,
    syncSmithCategory: syncSmithCategory,
    modifySmithDamage: modifySmithDamage,
    findTroughAt: findTroughAt,
    tickTroughs: tickTroughs,
    buildSlamTiles: buildSlamTiles,
    findSmithSlam: findSmithSlam,
    clearSmithSlams: clearSmithSlams,
    clearSmithEffectsOnDeath: clearSmithEffectsOnDeath,
    onSmithPhase2: onSmithPhase2,
    findShackleAlignment: findShackleAlignment,
    fireSmithShackle: fireSmithShackle,
    resolveSmithSlam: resolveSmithSlam,
    smithAct: smithAct
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Smith;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
