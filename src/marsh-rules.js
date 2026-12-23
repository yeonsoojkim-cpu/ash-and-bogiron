(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);

  var GAS_PLAYER_DAMAGE = 10;
  var GAS_MONSTER_DAMAGE = 14;
  var PITCH_HEART_BURN_TURNS = 2;
  var HEADSMAN_BONUS = 5;
  var STUBBORN_HEAL = 10;

  var DIRS4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  function isDeepWater(map, x, y) {
    if (!map || !MapGen.inBounds(x, y, map.width, map.height)) return false;
    return map.tiles[MapGen.idx(x, y, map.width)] === MapGen.TILE.WATER;
  }

  function hasGasAt(map, x, y) {
    if (!map || !map.gas || !MapGen.inBounds(x, y, map.width, map.height)) return false;
    return map.gas[MapGen.idx(x, y, map.width)] === 1;
  }

  function canMonsterStepOnTile(monster, tile) {
    if (monster && monster.phaseWalls) return true;
    if (tile === MapGen.TILE.WATER) {
      if (!monster) return true;
      return monster.kind !== 'wolf' && monster.kind !== 'slinger';
    }
    return tile === MapGen.TILE.FLOOR || tile === MapGen.TILE.STAIRS;
  }

  function getPlayerWaterMoveCost(state, destX, destY) {
    if (!state || !state.map || !state.player) return 1;
    if (!isDeepWater(state.map, destX, destY)) return 1;
    if (state.player.gear && state.player.gear.indexOf('waders') !== -1) return 1;
    return 2;
  }

  function canCastFireHere(state) {
    if (!state || !state.map || !state.player) return true;
    return !isDeepWater(state.map, state.player.x, state.player.y);
  }

  function getEffectiveMonsterSpeed(state, monster) {
    if (!monster) return 100;
    if (monster.kind === 'leech' && state && state.map) {
      var nearWater = Marsh.isWaterAdjacent(
        state.map.tiles,
        state.map.width,
        state.map.height,
        monster.x,
        monster.y
      );
      var spd = nearWater
        ? Content.MONSTERS.leech.waterSpeed
        : Content.MONSTERS.leech.drySpeed;
      monster.speed = spd;
      return spd;
    }
    return monster.speed;
  }

  function collectConnectedGas(map, seedTiles) {
    if (!map || !map.gas || !seedTiles || seedTiles.length === 0) {
      return { cloudTiles: [], blastSet: {}, blastTiles: [] };
    }
    var w = map.width;
    var h = map.height;
    var gas = map.gas;
    var visited = new Uint8Array(w * h);
    var qx = new Int16Array(w * h);
    var qy = new Int16Array(w * h);
    var head = 0;
    var tail = 0;

    for (var i = 0; i < seedTiles.length; i++) {
      var st = seedTiles[i];
      if (!MapGen.inBounds(st.x, st.y, w, h)) continue;
      var si = MapGen.idx(st.x, st.y, w);
      if (gas[si] !== 1 || visited[si]) continue;
      visited[si] = 1;
      qx[tail] = st.x;
      qy[tail] = st.y;
      tail++;
    }

    var cloudTiles = [];
    while (head < tail) {
      var cx = qx[head];
      var cy = qy[head];
      head++;
      cloudTiles.push({ x: cx, y: cy });
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS4[d][0];
        var ny = cy + DIRS4[d][1];
        if (!MapGen.inBounds(nx, ny, w, h)) continue;
        var ni = MapGen.idx(nx, ny, w);
        if (visited[ni] || gas[ni] !== 1) continue;
        visited[ni] = 1;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }

    var blastSet = {};
    var blastTiles = [];
    for (var c = 0; c < cloudTiles.length; c++) {
      var ct = cloudTiles[c];
      var ckey = ct.x + ',' + ct.y;
      if (!blastSet[ckey]) {
        blastSet[ckey] = true;
        blastTiles.push({ x: ct.x, y: ct.y });
      }
      for (var bd = 0; bd < 4; bd++) {
        var bx = ct.x + DIRS4[bd][0];
        var by = ct.y + DIRS4[bd][1];
        if (!MapGen.inBounds(bx, by, w, h)) continue;
        var bkey = bx + ',' + by;
        if (!blastSet[bkey]) {
          blastSet[bkey] = true;
          blastTiles.push({ x: bx, y: by });
        }
      }
    }

    return {
      cloudTiles: cloudTiles,
      blastSet: blastSet,
      blastTiles: blastTiles
    };
  }

  function wouldFireHurtPlayerWithGas(state, fireTilesOverride) {
    if (!state || !state.map || !state.map.gas || !state.player) return false;
    if (isDeepWater(state.map, state.player.x, state.player.y)) return false;
    var cone =
      fireTilesOverride ||
      (NS.Engine && NS.Engine.getFireConeTiles ? NS.Engine.getFireConeTiles(state) : []);
    if (!cone || cone.length === 0) return false;
    var res = collectConnectedGas(state.map, cone);
    if (res.cloudTiles.length === 0) return false;
    return !!res.blastSet[state.player.x + ',' + state.player.y];
  }

  function igniteGasAtTiles(state, seedTiles, events, opts, hooks) {
    opts = opts || {};
    if (!state || !state.map || !state.map.gas || !seedTiles || seedTiles.length === 0) {
      return false;
    }
    var res = collectConnectedGas(state.map, seedTiles);
    if (res.cloudTiles.length === 0) return false;

    var w = state.map.width;
    for (var ci = 0; ci < res.cloudTiles.length; ci++) {
      var ct = res.cloudTiles[ci];
      state.map.gas[MapGen.idx(ct.x, ct.y, w)] = 0;
    }

    hooks.pushEvent(events, 'gas_explode', {
      source: opts.source || 'fire',
      tiles: res.cloudTiles,
      blastTiles: res.blastTiles
    });
    hooks.addLog(state, 'log.gas_explode', {}, 'fire');

    var player = state.player;
    if (state.status === 'playing' && res.blastSet[player.x + ',' + player.y]) {
      var pDmg = hooks.damagePlayer(
        state,
        GAS_PLAYER_DAMAGE,
        { key: 'death.gas', params: { floor: state.floor } },
        events,
        { kind: 'gas', marshBlast: true }
      );
      hooks.addLog(state, 'log.gas_hit_player', { amount: pDmg }, 'danger');
    }

    var litByPlayer = !!opts.litByPlayer;
    var list = state.map.monsters.slice();
    for (var mi = 0; mi < list.length; mi++) {
      var m = list[mi];
      if (m.hp <= 0) continue;
      var body = MapGen.monsterBodyTiles(m);
      var hit = false;
      for (var bi = 0; bi < body.length; bi++) {
        if (res.blastSet[body[bi].x + ',' + body[bi].y]) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;

      m.hp = Math.max(0, m.hp - GAS_MONSTER_DAMAGE);
      m.awake = true;
      var mp = hooks.monsterParams(m);
      mp.amount = GAS_MONSTER_DAMAGE;
      hooks.addLog(state, 'log.gas_hit_monster', mp, 'fire');
      hooks.pushEvent(events, 'monster_hit', {
        monsterId: m.id,
        kind: m.kind,
        x: m.x,
        y: m.y,
        size: MapGen.getMonsterSize(m),
        amount: GAS_MONSTER_DAMAGE,
        effective: true,
        fire: true,
        gas: true
      });

      if (m.hp <= 0) {
        hooks.handleMonsterDeath(state, m, events, {
          grantXp: litByPlayer,
          countKill: litByPlayer
        });
      } else {
        hooks.onMonsterDamagedNonFatal(state, m, events, { source: 'gas' });
      }
    }

    return true;
  }

  function processFireAtEvents(state, events, fromIndex, hooks) {
    if (!state || !state.map || !state.map.gas || !events) return false;
    var any = false;
    var len = events.length;
    for (var i = fromIndex || 0; i < len; i++) {
      var ev = events[i];
      if (!ev || ev.type !== 'fire_at' || !ev.tiles || ev.tiles.length === 0) continue;
      var litByPlayer =
        ev.litByPlayer !== undefined
          ? !!ev.litByPlayer
          : ev.source === 'fire_spell' || ev.source === 'fire_bolt';
      if (igniteGasAtTiles(state, ev.tiles, events, { litByPlayer: litByPlayer, source: ev.source }, hooks)) {
        any = true;
      }
    }
    return any;
  }

  function checkBurningMonsterInGas(state, monster, events, hooks, wasBurning) {
    if (!state || !state.map || !state.map.gas || !monster || monster.hp <= 0) return false;
    if (!wasBurning && (monster.burnTurns || 0) <= 0) return false;
    var body = MapGen.monsterBodyTiles(monster);
    var inGas = [];
    for (var i = 0; i < body.length; i++) {
      if (hasGasAt(state.map, body[i].x, body[i].y)) {
        inGas.push(body[i]);
      }
    }
    if (inGas.length === 0) return false;
    var litByPlayer = monster.burnByPlayer !== false;
    hooks.pushEvent(events, 'fire_at', {
      source: 'burning_monster',
      tiles: inGas,
      litByPlayer: litByPlayer
    });
    return igniteGasAtTiles(
      state,
      inGas,
      events,
      { litByPlayer: litByPlayer, source: 'burning_monster' },
      hooks
    );
  }

  function clearNonAdjacentLatches(state) {
    if (!state || !state.map || !state.player) return;
    var list = state.map.monsters;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.hp <= 0 || m.kind !== 'leech' || !m.latched) continue;
      var d = Math.abs(m.x - state.player.x) + Math.abs(m.y - state.player.y);
      if (d !== 1) {
        m.latched = false;
        m.latchCooldown = Math.max(m.latchCooldown || 0, Content.MONSTERS.leech.latchCooldown);
      }
    }
  }

  function hasLatchedLeech(state) {
    if (!state || !state.map || !state.player) return false;
    clearNonAdjacentLatches(state);
    var list = state.map.monsters;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.hp > 0 && m.kind === 'leech' && m.latched) return true;
    }
    return false;
  }

  function breakLeechLatchOnDamage(state, monster, events, hooks) {
    if (!monster || monster.kind !== 'leech' || !monster.latched) return false;
    monster.latched = false;
    monster.latchCooldown = Content.MONSTERS.leech.latchCooldown;
    hooks.addLog(state, 'log.leech_unlatch_hit', hooks.monsterParams(monster), 'info');
    hooks.pushEvent(events, 'float_text', {
      x: monster.x,
      y: monster.y,
      textKey: 'canvas.unlatched',
      tone: 'good'
    });
    return true;
  }

  function tryBreakLatchesOnPlayerStep(state, events, hooks) {
    if (!state || !state.map || !state.player) return false;
    clearNonAdjacentLatches(state);
    var broke = 0;
    var list = state.map.monsters;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.hp > 0 && m.kind === 'leech' && m.latched) {
        m.latched = false;
        m.latchCooldown = Content.MONSTERS.leech.latchCooldown;
        broke++;
      }
    }
    if (broke === 0) return false;
    hooks.addLog(state, 'log.leech_shake_off', {}, 'warn');
    hooks.pushEvent(events, 'float_text', {
      x: state.player.x,
      y: state.player.y,
      textKey: 'canvas.unlatched',
      tone: 'warn'
    });
    return true;
  }

  function leechAct(state, monster, events, isPinned, hooks) {
    var player = state.player;
    var spec = Content.MONSTERS.leech;
    var dist = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);

    if (monster.latched && dist !== 1) {
      monster.latched = false;
      monster.latchCooldown = Math.max(monster.latchCooldown || 0, spec.latchCooldown);
    }

    if (monster.latched) {
      hooks.pushEvent(events, 'monster_attack', {
        monsterId: monster.id,
        kind: monster.kind,
        x: monster.x,
        y: monster.y,
        size: 1,
        targetX: player.x,
        targetY: player.y,
        dx: player.x - monster.x,
        dy: player.y - monster.y
      });
      var deathParams = hooks.monsterParams(monster);
      deathParams.floor = state.floor;
      var drained = hooks.damagePlayer(
        state,
        spec.drainDamage,
        { key: 'death.leech_drain', params: deathParams },
        events,
        { kind: 'drain', attackerId: monster.id, fromX: monster.x, fromY: monster.y }
      );
      var healed = Math.min(monster.maxHp - monster.hp, drained);
      monster.hp += healed;
      var drainParams = hooks.monsterParams(monster);
      drainParams.amount = drained;
      drainParams.healed = healed;
      hooks.addLog(state, 'log.leech_drain', drainParams, 'danger');
      if (healed > 0) {
        hooks.pushEvent(events, 'heal', { x: monster.x, y: monster.y, amount: healed });
      }
      return;
    }

    var canLatch = (monster.latchCooldown || 0) <= 0;
    if ((monster.latchCooldown || 0) > 0) {
      monster.latchCooldown -= 1;
    }

    if (dist === 1) {
      var res = hooks.monsterMeleePlayer(state, monster, events);
      if (res && res.hit && canLatch && state.status === 'playing' && monster.hp > 0) {
        monster.latched = true;
        hooks.addLog(state, 'log.leech_latch', hooks.monsterParams(monster), 'danger');
        hooks.pushEvent(events, 'float_text', {
          x: monster.x,
          y: monster.y,
          textKey: 'canvas.latched',
          tone: 'warn'
        });
      }
    } else if (!isPinned) {
      hooks.stepMonsterToward(state, monster, player.x, player.y, false);
      getEffectiveMonsterSpeed(state, monster);
    }
  }

  function cancelToadAimOnPin(state, monster, events, hooks) {
    if (!monster || monster.kind !== 'toad' || !monster.aim) return false;
    hooks.clearAim(state, monster);
    hooks.addLog(state, 'log.toad_aim_cancelled', hooks.monsterParams(monster), 'info');
    hooks.pushEvent(events, 'float_text', {
      x: monster.x,
      y: monster.y,
      textKey: 'canvas.aim_broken',
      tone: 'good'
    });
    return true;
  }

  function fireToadTongue(state, monster, aim, events, hooks) {
    var map = state.map;
    var player = state.player;
    var spec = Content.MONSTERS.toad;
    var tiles = aim.tiles || [];
    var flightTiles = [];
    var hitType = null;
    var hitMonster = null;
    var hitIndex = -1;

    hooks.pushEvent(events, 'monster_attack', {
      monsterId: monster.id,
      kind: monster.kind,
      x: monster.x,
      y: monster.y,
      size: 1,
      targetX: tiles.length > 0 ? tiles[tiles.length - 1].x : monster.x + aim.dx,
      targetY: tiles.length > 0 ? tiles[tiles.length - 1].y : monster.y + aim.dy,
      dx: aim.dx,
      dy: aim.dy
    });

    for (var i = 0; i < tiles.length; i++) {
      var tx = tiles[i].x;
      var ty = tiles[i].y;
      if (!MapGen.inBounds(tx, ty, map.width, map.height)) break;
      var tTile = map.tiles[MapGen.idx(tx, ty, map.width)];
      if (tTile === MapGen.TILE.WALL || tTile === MapGen.TILE.POST || tTile === MapGen.TILE.TROUGH) break;
      flightTiles.push({ x: tx, y: ty });

      if (player.x === tx && player.y === ty) {
        hitType = 'player';
        hitIndex = i;
        break;
      }

      var occ = hooks.monsterAt(state, tx, ty);
      if (occ && occ.id !== monster.id) {
        if (occ.intangibleTurns > 0) continue;
        hitType = 'monster';
        hitMonster = occ;
        hitIndex = i;
        break;
      }
    }

    var endPt =
      flightTiles.length > 0 ? flightTiles[flightTiles.length - 1] : { x: monster.x, y: monster.y };
    hooks.pushEvent(events, 'projectile', {
      projKind: 'tongue',
      monsterId: monster.id,
      fromX: monster.x,
      fromY: monster.y,
      toX: endPt.x,
      toY: endPt.y,
      dx: aim.dx,
      dy: aim.dy,
      tiles: flightTiles,
      hit: !!hitType
    });

    if (hitType === 'player') {
      var oldPx = player.x;
      var oldPy = player.y;
      var destX = oldPx;
      var destY = oldPy;
      for (var pk = 0; pk < hitIndex; pk++) {
        var cand = flightTiles[pk];
        if (!MapGen.isWalkableTile(map.tiles[MapGen.idx(cand.x, cand.y, map.width)])) continue;
        if (hooks.monsterAt(state, cand.x, cand.y)) continue;
        destX = cand.x;
        destY = cand.y;
        break;
      }
      if (destX !== oldPx || destY !== oldPy) {
        player.x = destX;
        player.y = destY;
        clearNonAdjacentLatches(state);
        hooks.pushEvent(events, 'entity_slide', {
          entity: 'player',
          fromX: oldPx,
          fromY: oldPy,
          toX: destX,
          toY: destY
        });
      }
      var deathParams = hooks.monsterParams(monster);
      deathParams.floor = state.floor;
      var pDmg = hooks.damagePlayer(
        state,
        spec.tongueDamage,
        { key: 'death.toad_tongue', params: deathParams },
        events,
        {
          kind: 'ranged',
          attackerId: monster.id,
          fromX: monster.x,
          fromY: monster.y
        }
      );
      var logP = hooks.monsterParams(monster);
      logP.amount = pDmg;
      hooks.addLog(state, 'log.toad_pull_player', logP, 'danger');
    } else if (hitType === 'monster' && hitMonster) {
      var oldMx = hitMonster.x;
      var oldMy = hitMonster.y;
      var mDestX = oldMx;
      var mDestY = oldMy;
      for (var mk = 0; mk < hitIndex; mk++) {
        var mCand = flightTiles[mk];
        if (hooks.canMonsterEnter(state, hitMonster, mCand.x, mCand.y, false)) {
          mDestX = mCand.x;
          mDestY = mCand.y;
          break;
        }
      }
      if (mDestX !== oldMx || mDestY !== oldMy) {
        hitMonster.x = mDestX;
        hitMonster.y = mDestY;
        if (hitMonster.kind === 'leech') {
          getEffectiveMonsterSpeed(state, hitMonster);
          clearNonAdjacentLatches(state);
        }
        hooks.pushEvent(events, 'entity_slide', {
          entity: 'monster',
          monsterId: hitMonster.id,
          fromX: oldMx,
          fromY: oldMy,
          toX: mDestX,
          toY: mDestY
        });
      }

      var mDmg = spec.tongueDamage;
      hitMonster.hp = Math.max(0, hitMonster.hp - mDmg);
      hitMonster.awake = true;
      var logM = hooks.monsterParams(monster);
      logM.targetKind = hitMonster.kind;
      logM.targetBossIndex = hitMonster.bossIndex;
      logM.targetFallback = hitMonster.name;
      logM.amount = mDmg;
      hooks.addLog(state, 'log.toad_pull_monster', logM, 'combat');
      hooks.pushEvent(events, 'monster_hit', {
        monsterId: hitMonster.id,
        kind: hitMonster.kind,
        x: hitMonster.x,
        y: hitMonster.y,
        size: MapGen.getMonsterSize(hitMonster),
        amount: mDmg,
        effective: true,
        ranged: true,
        fromX: monster.x,
        fromY: monster.y
      });

      if (hitMonster.hp <= 0) {
        hooks.handleMonsterDeath(state, hitMonster, events, {
          grantXp: false,
          countKill: false,
          fromX: monster.x,
          fromY: monster.y
        });
      } else {
        hooks.onMonsterDamagedNonFatal(state, hitMonster, events, { source: 'toad_tongue' });
        checkBurningMonsterInGas(state, hitMonster, events, hooks, false);
      }
    } else {
      hooks.addLog(state, 'log.toad_tongue_miss', hooks.monsterParams(monster), 'info');
    }
  }

  function toadAct(state, monster, events, isPinned, hooks) {
    var player = state.player;
    var spec = Content.MONSTERS.toad;

    if (isPinned && monster.aim) {
      cancelToadAimOnPin(state, monster, events, hooks);
    }

    if (monster.aim) {
      var lockedAim = monster.aim;
      hooks.clearAim(state, monster);
      fireToadTongue(state, monster, lockedAim, events, hooks);
      monster.tongueCooldown = spec.tongueCooldown;
      return;
    }

    if (monster.recovering) {
      monster.recovering = false;
      if ((monster.tongueCooldown || 0) > 0) {
        monster.tongueCooldown -= 1;
      }
      return;
    }

    if ((monster.tongueCooldown || 0) <= 0 && !isPinned) {
      var aligned = hooks.isAlignedClearLine(
        state.map,
        monster.x,
        monster.y,
        player.x,
        player.y,
        spec.tongueMinRange,
        spec.tongueMaxRange
      );
      if (aligned) {
        var lineTiles = hooks.traceLineTiles(
          state.map,
          monster.x,
          monster.y,
          aligned.dx,
          aligned.dy,
          spec.tongueMaxRange
        );
        hooks.setAim(state, monster, aligned.dx, aligned.dy, lineTiles, 'toad_tongue');
        hooks.addLog(state, 'log.toad_aim', hooks.monsterParams(monster), 'warn');
        hooks.pushEvent(events, 'toad_aim', {
          monsterId: monster.id,
          x: monster.x,
          y: monster.y,
          dx: aligned.dx,
          dy: aligned.dy,
          tiles: lineTiles
        });
        return;
      }
    } else if ((monster.tongueCooldown || 0) > 0) {
      monster.tongueCooldown -= 1;
    }

    var dist = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);
    if (dist === 1) {
      hooks.monsterMeleePlayer(state, monster, events);
      monster.recovering = true;
    } else if (!isPinned) {
      hooks.stepMonsterToward(state, monster, player.x, player.y, false);
    }
  }

  function clearWispBursts(state, monsterId) {
    if (!state || !state.pendingBursts || state.pendingBursts.length === 0) return;
    var kept = [];
    for (var i = 0; i < state.pendingBursts.length; i++) {
      if (state.pendingBursts[i].monsterId !== monsterId) {
        kept.push(state.pendingBursts[i]);
      }
    }
    state.pendingBursts = kept;
  }

  function findWispBurst(state, monsterId) {
    if (!state || !state.pendingBursts) return null;
    for (var i = 0; i < state.pendingBursts.length; i++) {
      if (state.pendingBursts[i].monsterId === monsterId) {
        return state.pendingBursts[i];
      }
    }
    return null;
  }

  function detonateWispBurst(state, monster, burst, events, hooks) {
    var spec = Content.MONSTERS.wisp;
    clearWispBursts(state, monster.id);
    monster.burstCooldown = spec.burstCooldown;

    var tiles = burst.tiles || [];
    var tileSet = {};
    for (var ti = 0; ti < tiles.length; ti++) {
      tileSet[tiles[ti].x + ',' + tiles[ti].y] = true;
    }

    hooks.pushEvent(events, 'wisp_burst', {
      monsterId: monster.id,
      x: burst.x,
      y: burst.y,
      tiles: tiles
    });
    hooks.addLog(state, 'log.wisp_burst', hooks.monsterParams(monster), 'fire');

    var player = state.player;
    if (state.status === 'playing' && tileSet[player.x + ',' + player.y]) {
      var deathParams = hooks.monsterParams(monster);
      deathParams.floor = state.floor;
      var pDmg = hooks.damagePlayer(
        state,
        spec.burstDamage,
        { key: 'death.wisp_burst', params: deathParams },
        events,
        {
          kind: 'wisp_burst',
          marshBlast: true,
          attackerId: monster.id,
          fromX: monster.x,
          fromY: monster.y
        }
      );
      var pLog = hooks.monsterParams(monster);
      pLog.amount = pDmg;
      hooks.addLog(state, 'log.wisp_burst_hit_player', pLog, 'danger');
    }

    var list = state.map.monsters.slice();
    for (var mi = 0; mi < list.length; mi++) {
      var other = list[mi];
      if (other.hp <= 0 || other.id === monster.id) continue;
      var body = MapGen.monsterBodyTiles(other);
      var hit = false;
      for (var bi = 0; bi < body.length; bi++) {
        if (tileSet[body[bi].x + ',' + body[bi].y]) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;

      other.hp = Math.max(0, other.hp - spec.burstDamage);
      other.awake = true;
      var mLog = hooks.monsterParams(monster);
      mLog.targetKind = other.kind;
      mLog.targetBossIndex = other.bossIndex;
      mLog.targetFallback = other.name;
      mLog.amount = spec.burstDamage;
      hooks.addLog(state, 'log.wisp_burst_hit_monster', mLog, 'combat');
      hooks.pushEvent(events, 'monster_hit', {
        monsterId: other.id,
        kind: other.kind,
        x: other.x,
        y: other.y,
        size: MapGen.getMonsterSize(other),
        amount: spec.burstDamage,
        effective: true,
        fire: true
      });
      if (other.hp <= 0) {
        hooks.handleMonsterDeath(state, other, events, {
          grantXp: false,
          countKill: false,
          fromX: burst.x,
          fromY: burst.y
        });
      } else {
        hooks.onMonsterDamagedNonFatal(state, other, events, { source: 'wisp_burst' });
      }
    }

    // Wisp burst lights gas (wisp-lit: does NOT give XP for monster kills; gas DOES hurt wisp)
    if (tiles.length > 0) {
      hooks.pushEvent(events, 'fire_at', {
        source: 'wisp_burst',
        tiles: tiles,
        litByPlayer: false
      });
      igniteGasAtTiles(state, tiles, events, { litByPlayer: false, source: 'wisp_burst' }, hooks);
    }
  }

  function wispAct(state, monster, events, isPinned, hooks) {
    var player = state.player;
    var spec = Content.MONSTERS.wisp;
    var justDetonated = false;

    var activeBurst = findWispBurst(state, monster.id);
    if (activeBurst) {
      justDetonated = true;
      detonateWispBurst(state, monster, activeBurst, events, hooks);
      if (state.status !== 'playing' || monster.hp <= 0) return;
    }

    var dist = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);
    var inSight = hooks.isVisible(state, monster.x, monster.y);

    if (!justDetonated && (monster.burstCooldown || 0) <= 0 && dist <= spec.burstRange && inSight) {
      var map = state.map;
      var bTiles = [];
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var bx = player.x + dx;
          var by = player.y + dy;
          if (!MapGen.inBounds(bx, by, map.width, map.height)) continue;
          if (map.tiles[MapGen.idx(bx, by, map.width)] === MapGen.TILE.WALL) continue;
          bTiles.push({ x: bx, y: by });
        }
      }
      if (!state.pendingBursts) state.pendingBursts = [];
      state.pendingBursts.push({
        monsterId: monster.id,
        x: player.x,
        y: player.y,
        tiles: bTiles,
        turnsRemaining: 1
      });
      hooks.addLog(state, 'log.wisp_mark', hooks.monsterParams(monster), 'warn');
      hooks.pushEvent(events, 'wisp_mark', {
        monsterId: monster.id,
        x: player.x,
        y: player.y,
        tiles: bTiles
      });
      return;
    }

    if (!justDetonated && (monster.burstCooldown || 0) > 0) {
      monster.burstCooldown -= 1;
    }

    // Floats over water, keeps 3-5 tiles away; adjacent and cornered -> hit for 4
    if (dist < 3) {
      var stepped = !isPinned && hooks.stepMonsterAway(state, monster, player.x, player.y);
      if (!stepped && dist === 1) {
        hooks.monsterMeleePlayer(state, monster, events, spec.weakAtk);
      }
    } else if (dist > 5 || !inSight) {
      if (!isPinned) {
        hooks.stepMonsterToward(state, monster, player.x, player.y, false);
      }
    }
  }

  NS.MarshRules = {
    GAS_PLAYER_DAMAGE: GAS_PLAYER_DAMAGE,
    GAS_MONSTER_DAMAGE: GAS_MONSTER_DAMAGE,
    PITCH_HEART_BURN_TURNS: PITCH_HEART_BURN_TURNS,
    HEADSMAN_BONUS: HEADSMAN_BONUS,
    STUBBORN_HEAL: STUBBORN_HEAL,
    isDeepWater: isDeepWater,
    hasGasAt: hasGasAt,
    canMonsterStepOnTile: canMonsterStepOnTile,
    getPlayerWaterMoveCost: getPlayerWaterMoveCost,
    canCastFireHere: canCastFireHere,
    getEffectiveMonsterSpeed: getEffectiveMonsterSpeed,
    collectConnectedGas: collectConnectedGas,
    wouldFireHurtPlayerWithGas: wouldFireHurtPlayerWithGas,
    igniteGasAtTiles: igniteGasAtTiles,
    processFireAtEvents: processFireAtEvents,
    checkBurningMonsterInGas: checkBurningMonsterInGas,
    clearNonAdjacentLatches: clearNonAdjacentLatches,
    hasLatchedLeech: hasLatchedLeech,
    breakLeechLatchOnDamage: breakLeechLatchOnDamage,
    tryBreakLatchesOnPlayerStep: tryBreakLatchesOnPlayerStep,
    leechAct: leechAct,
    cancelToadAimOnPin: cancelToadAimOnPin,
    fireToadTongue: fireToadTongue,
    toadAct: toadAct,
    clearWispBursts: clearWispBursts,
    findWispBurst: findWispBurst,
    detonateWispBurst: detonateWispBurst,
    wispAct: wispAct
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.MarshRules;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
