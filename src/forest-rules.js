(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);

  var DIRS4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  function cfg() {
    return Content && Content.FOREST_CONFIG ? Content.FOREST_CONFIG : {};
  }

  function idx(x, y, w) {
    return y * w + x;
  }

  function inBounds(x, y, w, h) {
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  function hasGrassAt(map, x, y) {
    if (!map || !map.grass || !inBounds(x, y, map.width, map.height)) return false;
    return map.grass[idx(x, y, map.width)] === 1;
  }

  function hasFireAt(map, x, y) {
    if (!map || !map.fire || !inBounds(x, y, map.width, map.height)) return false;
    return map.fire[idx(x, y, map.width)] > 0;
  }

  function isCisternAt(map, x, y) {
    if (!map || !Array.isArray(map.cisterns)) return null;
    for (var i = 0; i < map.cisterns.length; i++) {
      if (map.cisterns[i].x === x && map.cisterns[i].y === y) return map.cisterns[i];
    }
    return null;
  }

  // 3x3 damp stone rim around any Charcoal Cistern acts as a firebreak
  function isCisternWetAt(map, x, y) {
    if (!map || !Array.isArray(map.cisterns) || map.cisterns.length === 0) return false;
    for (var i = 0; i < map.cisterns.length; i++) {
      if (Math.abs(x - map.cisterns[i].x) <= 1 && Math.abs(y - map.cisterns[i].y) <= 1) return true;
    }
    return false;
  }

  function ensureCharredLayer(map) {
    if (!map) return null;
    if (!map.charred) {
      map.charred = new Uint8Array(map.width * map.height);
    }
    return map.charred;
  }

  function willGrassCatchAt(map, x, y) {
    if (!hasGrassAt(map, x, y) || !map.fire) return false;
    if (isCisternWetAt(map, x, y)) return false;
    for (var d = 0; d < 4; d++) {
      var nx = x + DIRS4[d][0];
      var ny = y + DIRS4[d][1];
      if (hasFireAt(map, nx, ny)) return true;
    }
    return false;
  }

  function isFireImmune(monster) {
    if (!monster) return false;
    if (monster.kind === 'hound' || monster.fireImmune) return true;
    if (monster.kind === 'smith' && (monster.cooledTurns || 0) <= 0) return true;
    return false;
  }

  function isFireDamageSource(source) {
    return (
      source === 'fire_spell' ||
      source === 'fire_bolt' ||
      source === 'burn' ||
      source === 'ground_fire' ||
      source === 'bounty_bolt' ||
      source === 'gas' ||
      source === 'wisp_burst'
    );
  }

  function canMonsterEnterFire(monster, map, x, y) {
    if (!monster || !map || !map.fire) return true;
    if (monster.kind === 'bounty' && hasFireAt(map, x, y)) {
      return false;
    }
    return true;
  }

  function ensureFireLayer(map) {
    if (!map) return null;
    if (!map.fire) {
      map.fire = new Uint8Array(map.width * map.height);
    }
    return map.fire;
  }

  function snapshotBurningTiles(map) {
    if (!map || !map.fire) return null;
    var any = false;
    for (var i = 0; i < map.fire.length; i++) {
      if (map.fire[i] > 0) {
        any = true;
        break;
      }
    }
    return any ? new Uint8Array(map.fire) : null;
  }

  // --- Ash Piles (Ash Ghost) ---

  function findAshPileAt(map, x, y) {
    if (!map || !Array.isArray(map.ashPiles)) return null;
    for (var i = 0; i < map.ashPiles.length; i++) {
      if (map.ashPiles[i].x === x && map.ashPiles[i].y === y) {
        return { pile: map.ashPiles[i], index: i };
      }
    }
    return null;
  }

  // An elite stays an elite through its ash pile
  function copyElite(from, to) {
    ['elite', 'eliteArmor', 'eliteCoins', 'fireImmune'].forEach(function (k) {
      if (from[k]) to[k] = from[k];
    });
  }

  function createAshPile(state, monster, events, hooks) {
    if (!state || !state.map || !monster) return null;
    if (!Array.isArray(state.map.ashPiles)) state.map.ashPiles = [];
    var turns = cfg().cinderReviveTurns || 5;
    var pile = {
      id: 'pile_' + monster.id + '_' + state.turns,
      x: monster.x,
      y: monster.y,
      turnsRemaining: turns,
      maxHp: monster.maxHp,
      atk: monster.atk,
      speed: monster.speed,
      xp: monster.xp
    };
    copyElite(monster, pile);
    state.map.ashPiles.push(pile);
    var lp = hooks.monsterParams(monster);
    lp.turns = turns;
    hooks.addLog(state, 'log.cinder_collapse', lp, 'warn');
    hooks.pushEvent(events, 'float_text', {
      x: monster.x,
      y: monster.y,
      textKey: 'canvas.ash_pile',
      tone: 'warn'
    });
    return pile;
  }

  function scatterAshPileAt(state, x, y, reason, events, hooks) {
    if (!state || !state.map || !Array.isArray(state.map.ashPiles) || state.map.ashPiles.length === 0) {
      return false;
    }
    var scatteredAny = false;
    var remaining = [];
    for (var i = 0; i < state.map.ashPiles.length; i++) {
      var pile = state.map.ashPiles[i];
      if (pile.x !== x || pile.y !== y) {
        remaining.push(pile);
        continue;
      }
      scatteredAny = true;
      var grant = state.status === 'playing' || state.status === 'levelup';
      if (grant) {
        state.kills += 1;
        state.areaKills = (state.areaKills || 0) + 1;
        state.player.xp += pile.xp || 0;
      }
      hooks.pushEvent(events, 'monster_die', {
        monsterId: pile.id,
        x: pile.x,
        y: pile.y,
        size: 1,
        kind: 'cinder',
        bossIndex: null,
        isBoss: false,
        countKill: grant,
        fromX: state.player.x,
        fromY: state.player.y
      });
      hooks.pushEvent(events, 'float_text', {
        x: pile.x,
        y: pile.y,
        textKey: 'canvas.scattered',
        tone: 'good'
      });
      var logKey = reason === 'fire' ? 'log.cinder_scattered_fire' : 'log.cinder_scattered_step';
      hooks.addLog(state, logKey, { xp: grant ? (pile.xp || 0) : 0 }, 'good');
      if (grant && hooks.payEliteCoins) hooks.payEliteCoins(state, pile);
    }
    state.map.ashPiles = remaining;
    if (scatteredAny && hooks.checkLevelUp && state.status === 'playing') {
      hooks.checkLevelUp(state, events);
    }
    return scatteredAny;
  }

  function tickAshPiles(state, events, hooks) {
    if (!state || !state.map || !Array.isArray(state.map.ashPiles) || state.map.ashPiles.length === 0) {
      return;
    }
    var map = state.map;
    var player = state.player;
    var remaining = [];

    for (var i = 0; i < map.ashPiles.length; i++) {
      var pile = map.ashPiles[i];
      if (hasFireAt(map, pile.x, pile.y)) {
        // Fire on tile scatters it immediately
        remaining.push(pile);
        continue;
      }
      if (pile.turnsRemaining > 0) {
        pile.turnsRemaining -= 1;
      }
      if (pile.turnsRemaining > 0) {
        remaining.push(pile);
        continue;
      }

      // Ready to rise: if any creature stands on the pile, wait!
      var blockedByPlayer = player.x === pile.x && player.y === pile.y;
      var blockedByMonster = !!hooks.monsterAt(state, pile.x, pile.y);
      if (blockedByPlayer || blockedByMonster) {
        remaining.push(pile);
        continue;
      }

      var base = Content.MONSTERS.cinder;
      var reviveHp = Math.max(1, Math.floor((pile.maxHp || base.hp) / 2));
      var risen = {
        id: 'm_rise_' + state.turns + '_' + map.monsters.length,
        kind: 'cinder',
        name: base.name,
        bossIndex: null,
        category: base.category,
        glyph: base.glyph,
        x: pile.x,
        y: pile.y,
        hp: reviveHp,
        maxHp: pile.maxHp || base.hp,
        atk: pile.atk || base.atk,
        speed: pile.speed || base.speed,
        energy: 0,
        xp: pile.xp || base.xp,
        isBoss: false,
        phaseWalls: false,
        intangibleTurns: 0,
        fleeing: false,
        awake: true,
        revived: true,
        rootCooldown: 0,
        summonCooldown: 0,
        lastAction: null
      };
      copyElite(pile, risen);
      map.monsters.push(risen);
      hooks.addLog(state, 'log.cinder_rise', hooks.monsterParams(risen), 'warn');
      hooks.pushEvent(events, 'float_text', {
        x: risen.x,
        y: risen.y,
        textKey: 'canvas.risen',
        tone: 'warn'
      });
    }

    map.ashPiles = remaining;
  }

  // --- Dry Grass & Ground Fire ---

  function igniteGrassTile(state, x, y, events, hooks) {
    if (!state || !state.map) return false;
    var map = state.map;
    if (!inBounds(x, y, map.width, map.height)) return false;
    var ti = idx(x, y, map.width);
    var lit = false;
    if (map.grass && map.grass[ti] === 1 && !isCisternWetAt(map, x, y)) {
      var fire = ensureFireLayer(map);
      map.grass[ti] = 0;
      fire[ti] = cfg().fireBurnTurns || 2;
      lit = true;
      if (hooks && hooks.pushEvent && events) {
        hooks.pushEvent(events, 'grass_ignite', { x: x, y: y });
      }
    }
    if (map.ashPiles && map.ashPiles.length > 0 && hooks) {
      scatterAshPileAt(state, x, y, 'fire', events, hooks);
    }
    return lit;
  }

  function normalizeKitId(kitId) {
    return kitId === 'swordsman' || kitId === 'firekeeper' || kitId === 'crossbowman' ? kitId : 'prisoner';
  }

  function onPlayerStepCistern(state, events, hooks) {
    if (!state || !state.map || !state.player) return false;
    var map = state.map;
    var p = state.player;
    var cistern = isCisternAt(map, p.x, p.y);
    if (!cistern) return false;

    var wetDur = cfg().cisternWetTurns || 3;
    var wasDry = (p.wetTurns || 0) < wetDur;
    p.wetTurns = Math.max(p.wetTurns || 0, wetDur);

    // Snuff any burning tiles touching the cistern's 3x3 wet rim
    var snuffed = false;
    if (map.fire) {
      var charred = ensureCharredLayer(map);
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var nx = cistern.x + dx;
          var ny = cistern.y + dy;
          if (!inBounds(nx, ny, map.width, map.height)) continue;
          var ni = idx(nx, ny, map.width);
          if (map.fire[ni] > 0) {
            map.fire[ni] = 0;
            charred[ni] = 1;
            snuffed = true;
          }
        }
      }
    }

    if (!cistern.visited) {
      cistern.visited = true;
      if (hooks && hooks.addLog) {
        hooks.addLog(state, 'log.cistern_visit.' + normalizeKitId(state.kit), { turns: wetDur }, 'story');
      }
      if (hooks && hooks.pushEvent && events) {
        hooks.pushEvent(events, 'float_text', { x: p.x, y: p.y, textKey: 'canvas.soaked', tone: 'info' });
      }
    } else if (wasDry || snuffed) {
      if (hooks && hooks.addLog) {
        hooks.addLog(state, 'log.cistern_cool', { turns: p.wetTurns }, 'info');
      }
      if (hooks && hooks.pushEvent && events) {
        hooks.pushEvent(events, 'float_text', { x: p.x, y: p.y, textKey: 'canvas.soaked', tone: 'info' });
      }
    }
    return true;
  }

  function onPlayerStepCharred(state, stats, events, hooks) {
    if (!state || !state.map || !state.player || !stats || !(stats.ashSteppingStamina > 0)) return false;
    var map = state.map;
    var p = state.player;
    if (!map.charred || !inBounds(p.x, p.y, map.width, map.height)) return false;
    var ti = idx(p.x, p.y, map.width);
    if (map.charred[ti] !== 1) return false;
    map.charred[ti] = 2; // warmth drawn once per extinguished tile
    var gain = stats.ashSteppingStamina;
    var maxSta = typeof stats.maxStamina === 'number' ? stats.maxStamina : p.maxStamina;
    var before = p.stamina;
    p.stamina = Math.min(maxSta, p.stamina + gain);
    var actual = p.stamina - before;
    if (actual > 0 && hooks) {
      if (hooks.addLog) hooks.addLog(state, 'log.charcoal_ward_stamina', { amount: actual }, 'good');
      if (hooks.pushEvent && events) {
        hooks.pushEvent(events, 'float_text', { x: p.x, y: p.y, text: '+' + actual + ' STA', tone: 'good' });
      }
    }
    return true;
  }

  function igniteGrassAtTiles(state, tiles, events, hooks) {
    if (!state || !state.map || !tiles || tiles.length === 0) return false;
    var any = false;
    for (var i = 0; i < tiles.length; i++) {
      if (igniteGrassTile(state, tiles[i].x, tiles[i].y, events, hooks)) {
        any = true;
      }
    }
    return any;
  }

  function processFireAtEvents(state, events, fromIndex, hooks) {
    if (!state || !state.map || !events) return false;
    var hasGrassOrPiles = !!(state.map.grass || (state.map.ashPiles && state.map.ashPiles.length > 0));
    if (!hasGrassOrPiles) return false;
    var any = false;
    var len = events.length;
    for (var i = fromIndex || 0; i < len; i++) {
      var ev = events[i];
      if (!ev || ev.type !== 'fire_at') continue;
      if (ev.source === 'fire_bolt' || ev.source === 'bounty_bolt') {
        var impact = ev.impactTile || (ev.tiles && ev.tiles.length > 0 ? ev.tiles[ev.tiles.length - 1] : null);
        if (impact) {
          if (igniteGrassTile(state, impact.x, impact.y, events, hooks)) any = true;
        }
      } else if (ev.tiles && ev.tiles.length > 0) {
        if (igniteGrassAtTiles(state, ev.tiles, events, hooks)) any = true;
      }
    }
    return any;
  }

  function checkBurningMonsterInGrass(state, monster, events, hooks, wasBurning) {
    if (!state || !state.map || !state.map.grass || !monster || monster.hp <= 0) return false;
    if (!wasBurning && (monster.burnTurns || 0) <= 0) return false;
    var body = MapGen.monsterBodyTiles(monster);
    var litAny = false;
    for (var i = 0; i < body.length; i++) {
      if (hasGrassAt(state.map, body[i].x, body[i].y)) {
        if (igniteGrassTile(state, body[i].x, body[i].y, events, hooks)) {
          litAny = true;
        }
      }
    }
    return litAny;
  }

  function wouldFireCatchNearPlayer(state, fireTilesOverride) {
    if (!state || !state.map || !state.map.grass || !state.player) return false;
    if (NS.MarshRules && !NS.MarshRules.canCastFireHere(state)) return false;
    var cone =
      fireTilesOverride ||
      (NS.Engine && NS.Engine.getFireConeTiles ? NS.Engine.getFireConeTiles(state) : []);
    if (!cone || cone.length === 0) return false;
    var px = state.player.x;
    var py = state.player.y;
    for (var i = 0; i < cone.length; i++) {
      var t = cone[i];
      if (!hasGrassAt(state.map, t.x, t.y)) continue;
      if (Math.abs(t.x - px) + Math.abs(t.y - py) <= 1) {
        return true;
      }
    }
    return false;
  }

  function resolveEndOfTurnFire(state, wasBurning, events, hooks) {
    if (!state || !state.map) return;
    var map = state.map;

    // 0. Any living burning monster currently standing in dry grass ignites its tile(s)
    if (map.grass && Array.isArray(map.monsters)) {
      for (var bm = 0; bm < map.monsters.length; bm++) {
        var bMon = map.monsters[bm];
        if (bMon.hp > 0 && (bMon.burnTurns || 0) > 0) {
          checkBurningMonsterInGrass(state, bMon, events, hooks, true);
        }
      }
    }

    if (!map.fire) return;
    var fire = map.fire;
    var grass = map.grass;
    var w = map.width;
    var h = map.height;
    var c = cfg();
    var playerFireDmg = c.firePlayerDamage || 6;
    var monsterFireDmg = c.fireMonsterDamage || 9;
    var burnTurns = c.fireBurnTurns || 2;

    var anyFireNow = false;
    for (var f = 0; f < fire.length; f++) {
      if (fire[f] > 0) {
        anyFireNow = true;
        break;
      }
    }

    // 1. Damage everyone currently standing in a burning tile (once per creature, including 2x2)
    if (anyFireNow) {
      var player = state.player;
      if (state.status === 'playing' && hasFireAt(map, player.x, player.y)) {
        if ((player.wetTurns || 0) > 0) {
          hooks.addLog(state, 'log.wet_blocks_fire', { turns: player.wetTurns }, 'info');
        } else {
          var pDmg = hooks.damagePlayer(
            state,
            playerFireDmg,
            { key: 'death.ground_fire', params: { floor: state.floor } },
            events,
            { kind: 'ground_fire', groundFire: true }
          );
          hooks.addLog(state, 'log.ground_fire_hit_player', { amount: pDmg }, 'danger');
        }
      }

      var list = map.monsters.slice();
      for (var mi = 0; mi < list.length; mi++) {
        var m = list[mi];
        if (m.hp <= 0) continue;
        var body = MapGen.monsterBodyTiles(m);
        var inFire = false;
        for (var bi = 0; bi < body.length; bi++) {
          if (hasFireAt(map, body[bi].x, body[bi].y)) {
            inFire = true;
            break;
          }
        }
        if (!inFire) continue;
        if (isFireImmune(m)) continue;

        m.hp = Math.max(0, m.hp - monsterFireDmg);
        m.awake = true;
        var mp = hooks.monsterParams(m);
        mp.amount = monsterFireDmg;
        hooks.addLog(state, 'log.ground_fire_hit_monster', mp, 'fire');
        hooks.pushEvent(events, 'monster_hit', {
          monsterId: m.id,
          kind: m.kind,
          x: m.x,
          y: m.y,
          size: MapGen.getMonsterSize(m),
          amount: monsterFireDmg,
          effective: true,
          fire: true,
          groundFire: true
        });
        if (m.hp <= 0) {
          var playerAlive = state.status === 'playing' || state.status === 'levelup';
          hooks.handleMonsterDeath(state, m, events, {
            grantXp: playerAlive,
            countKill: playerAlive,
            source: 'ground_fire'
          });
        } else {
          hooks.onMonsterDamagedNonFatal(state, m, events, { source: 'ground_fire' });
        }
      }

      // Scatter any ash piles currently sitting in burning tiles
      if (map.ashPiles && map.ashPiles.length > 0) {
        var pilesSnap = map.ashPiles.slice();
        for (var pi = 0; pi < pilesSnap.length; pi++) {
          if (hasFireAt(map, pilesSnap[pi].x, pilesSnap[pi].y)) {
            scatterAshPileAt(state, pilesSnap[pi].x, pilesSnap[pi].y, 'fire', events, hooks);
          }
        }
      }
    }

    // 2. Decrement every tile that burned this turn (before spreading, so newly spread tiles keep full 2 turns)
    if (anyFireNow) {
      var charredLayer = ensureCharredLayer(map);
      for (var dIdx = 0; dIdx < fire.length; dIdx++) {
        if (fire[dIdx] > 0) {
          fire[dIdx] -= 1;
          if (fire[dIdx] === 0 && charredLayer[dIdx] === 0) {
            charredLayer[dIdx] = 1;
          }
        }
      }
    }

    // 3. Spread fire from every tile that was ALREADY burning at the start of this turn to orthogonal grass neighbours
    if (wasBurning && grass) {
      var newlyLit = [];
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var bi2 = idx(x, y, w);
          if (wasBurning[bi2] <= 0) continue;
          for (var d = 0; d < 4; d++) {
            var nx = x + DIRS4[d][0];
            var ny = y + DIRS4[d][1];
            if (!inBounds(nx, ny, w, h)) continue;
            if (isCisternWetAt(map, nx, ny)) continue;
            var ni = idx(nx, ny, w);
            if (grass[ni] === 1) {
              grass[ni] = 0;
              fire[ni] = burnTurns;
              newlyLit.push({ x: nx, y: ny });
            }
          }
        }
      }
      if (newlyLit.length > 0 && map.ashPiles && map.ashPiles.length > 0) {
        for (var nl = 0; nl < newlyLit.length; nl++) {
          scatterAshPileAt(state, newlyLit[nl].x, newlyLit[nl].y, 'fire', events, hooks);
        }
      }
    }

    // 4. Cool any burning monster that ended up on a cistern's wet rim
    if (Array.isArray(map.cisterns) && map.cisterns.length > 0 && Array.isArray(map.monsters)) {
      for (var cm = 0; cm < map.monsters.length; cm++) {
        var mon = map.monsters[cm];
        if (mon.hp > 0 && (mon.burnTurns || 0) > 0 && isCisternWetAt(map, mon.x, mon.y)) {
          mon.burnTurns = 0;
        }
      }
    }
  }

  // --- Forest Monster AI ---

  function houndAct(state, monster, events, isPinned, hooks) {
    var player = state.player;
    var spec = Content.MONSTERS.hound;
    var distBefore = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);

    if ((monster.trailCooldown || 0) > 0) {
      monster.trailCooldown -= 1;
    }

    if (distBefore === 1) {
      hooks.monsterMeleePlayer(state, monster, events);
      return;
    }

    if (isPinned) return;

    var oldX = monster.x;
    var oldY = monster.y;
    var moved = hooks.stepMonsterToward(state, monster, player.x, player.y, false);
    if (
      moved &&
      distBefore <= (spec.trailRange || 6) &&
      (monster.trailCooldown || 0) <= 0 &&
      hasGrassAt(state.map, oldX, oldY)
    ) {
      igniteGrassTile(state, oldX, oldY, events, hooks);
      monster.trailCooldown = spec.trailCooldown || 4;
      hooks.addLog(state, 'log.hound_trail', hooks.monsterParams(monster), 'fire');
    }
  }

  function onHoundDeath(state, monster, events, hooks) {
    if (!monster || monster.kind !== 'hound' || !state || !state.map) return false;
    if (hasGrassAt(state.map, monster.x, monster.y)) {
      igniteGrassTile(state, monster.x, monster.y, events, hooks);
      hooks.addLog(state, 'log.hound_death_fire', hooks.monsterParams(monster), 'fire');
      return true;
    }
    return false;
  }

  function fireBountyBolt(state, monster, aim, events, hooks) {
    var map = state.map;
    var player = state.player;
    var spec = Content.MONSTERS.bounty;
    var boltDmg = spec.boltDamage || 13;
    var tiles = aim.tiles || [];
    var flightTiles = [];
    var hitType = null;
    var hitMonster = null;
    var stopTile = null;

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
      if (!inBounds(tx, ty, map.width, map.height)) break;
      var t = map.tiles[idx(tx, ty, map.width)];
      if (t === MapGen.TILE.WALL || t === MapGen.TILE.POST || t === MapGen.TILE.TROUGH) break;

      var pt = { x: tx, y: ty };
      flightTiles.push(pt);
      stopTile = pt;

      if (player.x === tx && player.y === ty) {
        hitType = 'player';
        break;
      }

      var occ = hooks.monsterAt(state, tx, ty);
      if (occ && occ.id !== monster.id) {
        if (occ.intangibleTurns > 0) continue;
        hitType = 'monster';
        hitMonster = occ;
        break;
      }
    }

    var endPt = stopTile || { x: monster.x, y: monster.y };
    hooks.pushEvent(events, 'projectile', {
      projKind: 'bounty_bolt',
      boltType: 'fire',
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
      var deathParams = hooks.monsterParams(monster);
      deathParams.floor = state.floor;
      var pDmg = hooks.damagePlayer(
        state,
        boltDmg,
        { key: 'death.bounty_bolt', params: deathParams },
        events,
        {
          kind: 'ranged',
          attackerId: monster.id,
          fromX: monster.x,
          fromY: monster.y,
          flightTiles: flightTiles.length
        }
      );
      var logP = hooks.monsterParams(monster);
      logP.amount = pDmg;
      hooks.addLog(state, 'log.bounty_hit_player', logP, 'danger');
    } else if (hitType === 'monster' && hitMonster) {
      hitMonster.hp = Math.max(0, hitMonster.hp - boltDmg);
      hitMonster.awake = true;
      var logM = hooks.monsterParams(monster);
      logM.targetKind = hitMonster.kind;
      logM.targetBossIndex = hitMonster.bossIndex;
      logM.targetFallback = hitMonster.name;
      logM.amount = boltDmg;
      hooks.addLog(state, 'log.bounty_hit_monster', logM, 'combat');
      hooks.pushEvent(events, 'monster_hit', {
        monsterId: hitMonster.id,
        kind: hitMonster.kind,
        x: hitMonster.x,
        y: hitMonster.y,
        size: MapGen.getMonsterSize(hitMonster),
        amount: boltDmg,
        effective: true,
        ranged: true,
        fire: true,
        fromX: monster.x,
        fromY: monster.y,
        flightTiles: flightTiles.length
      });
      if (hitMonster.hp <= 0) {
        hooks.handleMonsterDeath(state, hitMonster, events, {
          grantXp: false,
          countKill: false,
          fromX: monster.x,
          fromY: monster.y,
          source: 'bounty_bolt'
        });
      } else {
        hooks.onMonsterDamagedNonFatal(state, hitMonster, events, { source: 'bounty_bolt' });
      }
    } else {
      hooks.addLog(state, 'log.bounty_miss', hooks.monsterParams(monster), 'info');
    }

    // Light grass on the tile where the fire bolt stopped
    if (stopTile) {
      hooks.pushEvent(events, 'fire_at', {
        source: 'bounty_bolt',
        tiles: [stopTile],
        impactTile: stopTile,
        litByPlayer: false
      });
      igniteGrassTile(state, stopTile.x, stopTile.y, events, hooks);
      if (NS.MarshRules) {
        NS.MarshRules.igniteGasAtTiles(state, [stopTile], events, { litByPlayer: false, source: 'bounty_bolt' }, hooks);
      }
    }
  }

  function stepBountyPosition(state, monster, targetX, targetY, hooks) {
    var map = state.map;
    var w = map.width;
    var h = map.height;
    var spec = Content.MONSTERS.bounty;
    var maxRange = spec.aimRange || 6;

    // Already lined up at 3-5 tiles with clear shot: hold position
    if (hooks.isAlignedClearLine(map, monster.x, monster.y, targetX, targetY, 3, 5)) {
      return false;
    }

    function bfsFindStep(blockOther) {
      var dist = new Int16Array(w * h);
      var firstDir = new Int8Array(w * h);
      for (var i = 0; i < dist.length; i++) {
        dist[i] = -1;
        firstDir[i] = -1;
      }
      dist[idx(monster.x, monster.y, w)] = 0;
      var qx = new Int16Array(w * h);
      var qy = new Int16Array(w * h);
      var head = 0;
      var tail = 0;
      qx[tail] = monster.x;
      qy[tail] = monster.y;
      tail++;

      var bestPref = null; // aligned at 3..5
      var bestFallback = null; // aligned at 2 or 6

      while (head < tail) {
        var cx = qx[head];
        var cy = qy[head];
        head++;
        var ci = idx(cx, cy, w);
        var cd = dist[ci];
        var cFirst = firstDir[ci];
        if (bestPref && cd >= bestPref.steps) break;

        for (var d = 0; d < 4; d++) {
          var nx = cx + DIRS4[d][0];
          var ny = cy + DIRS4[d][1];
          if (!inBounds(nx, ny, w, h)) continue;
          var ni = idx(nx, ny, w);
          if (dist[ni] !== -1) continue;
          if (!hooks.canMonsterEnter(state, monster, nx, ny, !blockOther)) continue;

          var stepDir = cd === 0 ? d : cFirst;
          dist[ni] = cd + 1;
          firstDir[ni] = stepDir;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;

          var line = hooks.isAlignedClearLine(map, nx, ny, targetX, targetY, 2, maxRange);
          if (line) {
            var score = Math.abs(line.dist - 4);
            if (line.dist >= 3 && line.dist <= 5) {
              if (!bestPref || cd + 1 < bestPref.steps || (cd + 1 === bestPref.steps && score < bestPref.score)) {
                bestPref = { steps: cd + 1, score: score, dir: stepDir };
              }
            } else if (!bestFallback || cd + 1 < bestFallback.steps) {
              bestFallback = { steps: cd + 1, score: score, dir: stepDir };
            }
          }
        }
      }

      var chosen = bestPref || bestFallback;
      if (!chosen) return null;
      var sx = monster.x + DIRS4[chosen.dir][0];
      var sy = monster.y + DIRS4[chosen.dir][1];
      if (!hooks.canMonsterEnter(state, monster, sx, sy, false)) return null;
      return { x: sx, y: sy };
    }

    var step = bfsFindStep(true) || bfsFindStep(false);
    if (step) {
      monster.x = step.x;
      monster.y = step.y;
      return true;
    }
    return hooks.stepMonsterToward(state, monster, targetX, targetY, false);
  }

  function bountyAct(state, monster, events, isPinned, hooks) {
    var player = state.player;
    var spec = Content.MONSTERS.bounty;

    // 1. If currently aiming: fire fire-bolt and enter 1-turn visible reload
    if (monster.aim) {
      var lockedAim = monster.aim;
      hooks.clearAim(state, monster);
      fireBountyBolt(state, monster, lockedAim, events, hooks);
      monster.reloading = true;
      return;
    }

    // 2. If reloading: spend this action visibly reloading
    if (monster.reloading) {
      monster.reloading = false;
      hooks.addLog(state, 'log.bounty_reload', hooks.monsterParams(monster), 'info');
      hooks.pushEvent(events, 'float_text', {
        x: monster.x,
        y: monster.y,
        textKey: 'canvas.reloading',
        tone: 'warn'
      });
      return;
    }

    // 3. Check aligned straight line up to 6 tiles -> aim fire bolt
    var aligned = hooks.isAlignedClearLine(
      state.map,
      monster.x,
      monster.y,
      player.x,
      player.y,
      spec.aimMinRange || 2,
      spec.aimRange || 6
    );
    if (aligned) {
      var lineTiles = hooks.traceLineTiles(
        state.map,
        monster.x,
        monster.y,
        aligned.dx,
        aligned.dy,
        spec.aimRange || 6
      );
      hooks.setAim(state, monster, aligned.dx, aligned.dy, lineTiles, 'bounty_bolt');
      hooks.addLog(state, 'log.bounty_aim', hooks.monsterParams(monster), 'warn');
      hooks.pushEvent(events, 'bounty_aim', {
        monsterId: monster.id,
        x: monster.x,
        y: monster.y,
        dx: aligned.dx,
        dy: aligned.dy,
        tiles: lineTiles
      });
      return;
    }

    // 4. Keep 3-5 tiles away; when adjacent and cornered, knife hit for 7
    var dist = Math.abs(monster.x - player.x) + Math.abs(monster.y - player.y);
    if (dist < 3) {
      var stepped = !isPinned && hooks.stepMonsterAway(state, monster, player.x, player.y);
      if (!stepped && dist === 1) {
        hooks.monsterMeleePlayer(state, monster, events, spec.weakAtk || 7);
      }
      return;
    }

    if (!isPinned) {
      stepBountyPosition(state, monster, player.x, player.y, hooks);
    }
  }

  NS.ForestRules = {
    hasGrassAt: hasGrassAt,
    hasFireAt: hasFireAt,
    isCisternAt: isCisternAt,
    isCisternWetAt: isCisternWetAt,
    ensureCharredLayer: ensureCharredLayer,
    willGrassCatchAt: willGrassCatchAt,
    isFireImmune: isFireImmune,
    isFireDamageSource: isFireDamageSource,
    canMonsterEnterFire: canMonsterEnterFire,
    snapshotBurningTiles: snapshotBurningTiles,
    findAshPileAt: findAshPileAt,
    createAshPile: createAshPile,
    scatterAshPileAt: scatterAshPileAt,
    tickAshPiles: tickAshPiles,
    igniteGrassTile: igniteGrassTile,
    igniteGrassAtTiles: igniteGrassAtTiles,
    onPlayerStepCistern: onPlayerStepCistern,
    onPlayerStepCharred: onPlayerStepCharred,
    processFireAtEvents: processFireAtEvents,
    checkBurningMonsterInGrass: checkBurningMonsterInGrass,
    wouldFireCatchNearPlayer: wouldFireCatchNearPlayer,
    resolveEndOfTurnFire: resolveEndOfTurnFire,
    houndAct: houndAct,
    onHoundDeath: onHoundDeath,
    fireBountyBolt: fireBountyBolt,
    bountyAct: bountyAct
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.ForestRules;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
