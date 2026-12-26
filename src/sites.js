(function (root) {
  'use strict';

  // The marsh stages.
  // Weighing House (floor 8): the crown's ore scale on stilts with one relic in the pan. Lift it and
  // the boards flood in two waves and the Drowned Ones come up. Leaving it is free.
  // Candle Vigil (floor 7): keep Marfa's three candles lit until the bell stops. Every candle left
  // means one Drowned One fewer answers the Ferryman.
  // The Ferryman's fare (floor 9): pay him what the crown never did, and the water does not rise.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var Strongroom = NS.Strongroom || (typeof require === 'function' ? require('./strongroom.js') : null);
  var Props = NS.Props || (typeof require === 'function' ? require('./props.js') : null);

  // Tunable numbers (all in one place)
  var CONFIG = {
    house: {
      floor: 8,
      w: 7,
      h: 5,
      minStartDistance: 8,
      guards: 3, // Bog Slingers posted outside, taken from the floor's own monsters
      guardRange: 5,
      rimTurns: 2, // the outer boards go under first
      middleTurns: 4,
      rising: [2, 2] // Drowned Ones coming up with each wave
    },
    vigil: {
      floor: 7,
      w: 5,
      h: 5,
      minStartDistance: 6,
      turns: 20,
      // Who comes to the light, and how many turns in
      guests: [[1, 'drowned'], [3, 'wisp'], [6, 'drowned'], [9, 'wisp'], [12, 'drowned']],
      guestMin: 4, // steps from the middle of the chapel
      guestMax: 7
    },
    fare: {
      floor: 9,
      cost: 60
    }
  };

  function giveGear(state, id) {
    var p = state.player;
    var hp = Content.getGearById(id).effects.maxHp || 0;
    p.gear.push(id);
    p.maxHp += hp;
    p.hp += hp;
    state.spawnedGearIds[id] = true;
  }

  // Something that came for a reason of its own: worth no experience and no coins
  function rise(state, kind, x, y, minFromPlayer, allow, events, hooks, veteran) {
    var at = Props.nearestOpen(state, x, y, minFromPlayer, allow);
    if (!at) return null;
    state.map.risen = (state.map.risen || 0) + 1;
    var m = Marsh.makeMarshMonster(kind, 'm_rise_' + state.floor + '_' + state.map.risen, at.x, at.y, state.floor, !!veteran);
    m.awake = true;
    m.xp = 0;
    m.noCoin = true;
    m.summoned = true;
    state.map.monsters.push(m);
    hooks.pushEvent(events, 'summon', { x: at.x, y: at.y, kind: kind, fromWater: true });
    return m;
  }

  function isWater(tile) {
    return tile === MapGen.TILE.WATER;
  }

  // Replaces some of the floor's ordinary monsters, so a stage adds a fight without adding bodies
  function repost(map, kind, count, rng, make, ok) {
    var done = [];
    function plain(m) {
      return !m.isBoss && !m.elite && !m.pack && !m.captain && done.indexOf(m) < 0 && !m.posted;
    }
    for (var i = 0; i < count; i++) {
      var pool = map.monsters.filter(plain);
      var same = pool.filter(function (m) { return m.kind === kind; });
      if (!same.length) {
        // Never take the last of its kind away
        same = pool.filter(function (m) {
          return map.monsters.filter(function (o) { return o.kind === m.kind; }).length > 1;
        });
      }
      if (!same.length) break;
      var old = rng.pick(same);
      map.monsters.splice(map.monsters.indexOf(old), 1);
      var at = Props.findSpot(map, rng, ok);
      if (!at) {
        map.monsters.push(old);
        break;
      }
      var m = make(kind, old.id, at.x, at.y);
      map.monsters.push(m);
      done.push(m);
    }
    return done;
  }

  function mid(r) {
    return { x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) };
  }

  // Lays a platform of dry floor over the marsh. It only ever adds ground, so it blocks nothing
  function layFloor(map, r) {
    for (var y = r.y; y < r.y + r.h; y++) {
      for (var x = r.x; x < r.x + r.w; x++) {
        map.tiles[y * map.width + x] = MapGen.TILE.FLOOR;
        if (map.gas) map.gas[y * map.width + x] = 0;
      }
    }
  }

  // Moves whoever sleeps where an object is going to stand
  function clearTile(map, x, y) {
    map.monsters.forEach(function (m) {
      if (MapGen.monsterOccupies(m, x, y)) {
        [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) {
          if (!Props.isFree(map, x + d[0], y + d[1])) return false;
          m.x = x + d[0];
          m.y = y + d[1];
          return true;
        });
      }
    });
  }

  // Places for a w x h platform, the wettest first
  function findSites(map, c) {
    var T = MapGen.TILE;
    var dist = MapGen.bfsDistances(map.tiles, map.width, map.height, map.startPos.x, map.startPos.y);
    var sites = [];
    for (var y = 2; y + c.h < map.height - 1; y++) {
      for (var x = 2; x + c.w < map.width - 1; x++) {
        var r = { x: x, y: y, w: c.w, h: c.h };
        var wet = 0;
        var walls = 0;
        var near = 999;
        for (var ty = y - 1; ty <= y + c.h; ty++) {
          for (var tx = x - 1; tx <= x + c.w; tx++) {
            var i = ty * map.width + tx;
            if (map.tiles[i] === T.WATER) wet++;
            if (map.tiles[i] === T.WALL && Props.inRect(r, tx, ty)) walls++;
            if (dist[i] >= 0 && map.tiles[i] === T.FLOOR) near = Math.min(near, dist[i]);
          }
        }
        var taken = [map.startPos, map.stairsPos].concat(map.items).some(function (p) {
          return p && Props.inRect(r, p.x, p.y);
        });
        if (taken || near === 999 || near < c.minStartDistance) continue;
        r.score = wet - walls;
        sites.push(r);
      }
    }
    sites.sort(function (a, b) { return b.score - a.score; });
    return sites;
  }

  // ---- Weighing House ----

  function buildHouse(state, map, floor, rng) {
    var c = CONFIG.house;
    if (floor !== c.floor) return;
    var relic = Strongroom.pickRelics(state, map, floor, rng)[0];
    var sites = findSites(map, c);
    if (!relic || !sites.length) return;
    var site = rng.pick(sites.slice(0, 6));
    layFloor(map, site);
    var at = mid(site);
    clearTile(map, at.x, at.y);
    map.house = { x: site.x, y: site.y, w: c.w, h: c.h, wave: 0 };
    Props.add(map, 'scale', at.x, at.y, { relic: relic });
    state.spawnedGearIds[relic] = true;
    repost(map, 'slinger', c.guards, rng, function (kind, id, x, y) {
      var m = Marsh.makeMarshMonster(kind, id, x, y, floor, true);
      m.posted = true;
      return m;
    }, function (x, y, steps) {
      var out = Math.max(site.x - x, x - site.x - c.w + 1, site.y - y, y - site.y - c.h + 1);
      return out >= 1 && out <= c.guardRange && steps >= 7;
    });
    map.monsters.forEach(function (m) { delete m.posted; });
  }

  function houseTiles(house, rim) {
    var out = [];
    for (var y = house.y; y < house.y + house.h; y++) {
      for (var x = house.x; x < house.x + house.w; x++) {
        var edge = x === house.x || y === house.y || x === house.x + house.w - 1 || y === house.y + house.h - 1;
        if (edge === rim) out.push({ x: x, y: y });
      }
    }
    return out;
  }

  Props.register('scale', {
    fields: ['relic'],
    isValid: function (p) {
      return p.used || !!Content.getGearById(p.relic);
    },
    getOffer: function (state, prop) {
      var c = CONFIG.house;
      return {
        lines: [{ key: 'prop.scale.warn', params: { rim: c.rimTurns, middle: c.middleTurns, count: c.rising[0] + c.rising[1] } }],
        choices: [{ id: 'take', gearId: prop.relic }]
      };
    },
    choose: function (state, prop, id, events, hooks) {
      var c = CONFIG.house;
      var house = state.map.house;
      giveGear(state, prop.relic);
      prop.used = true;
      hooks.addLog(state, 'log.scale_take', { gearId: prop.relic }, 'level');
      hooks.addLog(state, 'log.scale_tips', {}, 'danger');
      hooks.pushEvent(events, 'float_text', { x: prop.x, y: prop.y, textKey: 'canvas.scale_tips', tone: 'warn' });
      if (!house) return;
      // Counted down once at the end of this same turn, so the card's numbers hold from here on
      state.pendingFloods = [
        { patches: [houseTiles(house, true)], turnsRemaining: c.rimTurns + 1 },
        { patches: [houseTiles(house, false)], turnsRemaining: c.middleTurns + 1 }
      ];
    }
  });

  // A dry way to the stairs stays dry
  function floodTile(map, x, y) {
    var i = y * map.width + x;
    if (map.tiles[i] !== MapGen.TILE.FLOOR) return false;
    if (map.items.some(function (it) { return it.x === x && it.y === y; })) return false;
    var s = map.startPos;
    var t = map.stairsPos;
    function dryWay() {
      return Marsh.bfsGrid(map.tiles, map.width, map.height, s.x, s.y, MapGen.isDryTile)[t.y * map.width + t.x] >= 0;
    }
    var had = !!t && dryWay();
    map.tiles[i] = MapGen.TILE.WATER;
    if (had && !dryWay()) {
      map.tiles[i] = MapGen.TILE.FLOOR;
      return false;
    }
    return true;
  }

  function tickHouse(state, events, hooks) {
    var house = state.map.house;
    if (!house || !state.pendingFloods || !state.pendingFloods.length) return;
    var left = [];
    state.pendingFloods.forEach(function (fl) {
      fl.turnsRemaining -= 1;
      if (fl.turnsRemaining > 0) {
        left.push(fl);
        return;
      }
      var tiles = [].concat.apply([], fl.patches).filter(function (t) {
        return floodTile(state.map, t.x, t.y);
      });
      hooks.addLog(state, house.wave ? 'log.scale_flood_all' : 'log.scale_flood', {}, 'warn');
      hooks.pushEvent(events, 'flood_resolve', { tiles: tiles });
      var count = CONFIG.house.rising[house.wave] || 0;
      house.wave += 1;
      for (var i = 0; i < count; i++) {
        rise(state, 'drowned', house.x + (i % 2 ? house.w - 1 : 0), house.y + (house.h >> 1), 2, isWater, events, hooks, true);
      }
    });
    state.pendingFloods = left;
  }

  Props.addBuilder({ name: 'house', build: buildHouse });

  // ---- Candle Vigil ----

  function buildVigil(state, map, floor, rng) {
    var c = CONFIG.vigil;
    if (floor !== c.floor) return;
    var sites = findSites(map, c);
    if (!sites.length) return;
    var site = rng.pick(sites.slice(0, 6));
    layFloor(map, site);
    var at = mid(site);
    clearTile(map, at.x, at.y);
    map.chapel = { x: site.x, y: site.y, w: c.w, h: c.h };
    map.vigil = {
      on: false,
      left: c.turns,
      candles: [[0, 3], [4, 3], [2, 0]].map(function (d) {
        return { x: site.x + d[0], y: site.y + d[1], lit: true };
      })
    };
    Props.add(map, 'marfa', at.x, at.y);
  }

  Props.register('marfa', {
    getOffer: function (state) {
      var c = CONFIG.vigil;
      return {
        story: state.contract.employerIndex === 1 ? 'prop.marfa.story_employer' : 'prop.marfa.story',
        lines: [{ key: 'prop.marfa.rule', params: { turns: c.turns } }],
        choices: [{ id: 'hold', result: { key: 'prop.marfa.hold.result' } }]
      };
    },
    choose: function (state, prop, id, events, hooks) {
      prop.used = true;
      state.map.vigil.on = true;
      state.map.vigil.left = CONFIG.vigil.turns + 1; // this turn's end takes the first one off
      hooks.addLog(state, 'log.vigil_start', { turns: CONFIG.vigil.turns }, 'story');
      hooks.pushEvent(events, 'bell_ring', { x: prop.x, y: prop.y, size: 1, tiles: [] });
    }
  });

  function litCandles(state) {
    var v = state.map.vigil;
    return v ? v.candles.filter(function (c) { return c.lit; }) : [];
  }

  // A guest comes out of the water some way off, or out of the reeds where there is no water
  function guestTile(state) {
    var c = CONFIG.vigil;
    var map = state.map;
    var at = mid(map.chapel);
    var dist = MapGen.bfsDistances(map.tiles, map.width, map.height, at.x, at.y);
    var wet = [];
    var dry = [];
    for (var i = 0; i < dist.length; i++) {
      if (dist[i] < c.guestMin || dist[i] > c.guestMax) continue;
      var x = i % map.width;
      var y = (i / map.width) | 0;
      if (Math.abs(x - state.player.x) + Math.abs(y - state.player.y) < 2 || Props.solidAt(map, x, y)) continue;
      if (map.monsters.some(function (m) { return m.hp > 0 && MapGen.monsterOccupies(m, x, y); })) continue;
      (isWater(map.tiles[i]) ? wet : dry).push({ x: x, y: y });
    }
    return state.rng.pick(wet.length ? wet : dry);
  }

  function tickVigil(state, events, hooks) {
    var v = state.map.vigil;
    if (!v || !v.on) return;
    v.left -= 1;
    var gone = CONFIG.vigil.turns - v.left;
    var lit = litCandles(state).length;
    if (v.left > 0 && lit > 0) {
      CONFIG.vigil.guests.forEach(function (g) {
        var at = g[0] === gone ? guestTile(state) : null;
        var m = at && rise(state, g[1], at.x, at.y, 2, null, events, hooks);
        if (m) m.guest = true;
      });
      if (gone % 5 === 0) {
        var at = Props.find(state.map, 'marfa');
        hooks.pushEvent(events, 'bell_ring', { x: at.x, y: at.y, size: 1, tiles: [] });
      }
      return;
    }
    v.on = false;
    v.left = 0;
    state.story.vigil = true;
    state.story.rested = lit;
    hooks.addLog(state, lit === 3 ? 'log.vigil_all' : lit ? 'log.vigil_some' : 'log.vigil_none', { count: lit }, lit ? 'level' : 'story');
    // Whoever is still on the way home gets there
    state.map.monsters.forEach(function (m) {
      if (!m.guest || m.hp <= 0) return;
      hooks.clearAim(state, m);
      m.hp = 0;
      hooks.pushEvent(events, 'monster_die', {
        monsterId: m.id, x: m.x, y: m.y, size: 1, kind: m.kind, bossIndex: null, isBoss: false,
        countKill: false, phase: 1, intangibleTurns: 0, fromX: m.x, fromY: m.y
      });
    });
    state.pendingBursts = (state.pendingBursts || []).filter(function (b) {
      return !state.map.monsters.some(function (m) { return m.id === b.monsterId && m.hp <= 0; });
    });
  }

  // They come for the light and strike only at whoever struck them
  function guestAct(state, m, events, isPinned, hooks) {
    var p = state.player;
    if (m.hp < m.maxHp && Math.abs(m.x - p.x) + Math.abs(m.y - p.y) === 1) {
      hooks.monsterMeleePlayer(state, m, events, m.kind === 'wisp' ? Content.MONSTERS.wisp.weakAtk : undefined);
      return;
    }
    var goal = litCandles(state).sort(function (a, b) {
      return Math.abs(a.x - m.x) + Math.abs(a.y - m.y) - Math.abs(b.x - m.x) - Math.abs(b.y - m.y);
    })[0];
    if (!goal) return;
    if (Math.abs(goal.x - m.x) + Math.abs(goal.y - m.y) <= 1) {
      // Reaching out takes a turn of its own: time to stop them
      if (m.reaching !== goal.x + ',' + goal.y) {
        m.reaching = goal.x + ',' + goal.y;
        hooks.addLog(state, 'log.vigil_reach', hooks.monsterParams(m), 'warn');
        return;
      }
      delete m.reaching;
      goal.lit = false;
      hooks.addLog(state, 'log.vigil_candle_out', { left: litCandles(state).length }, 'danger');
      hooks.pushEvent(events, 'float_text', { x: goal.x, y: goal.y, textKey: 'canvas.candle_out', tone: 'warn' });
      return;
    }
    delete m.reaching;
    if (!isPinned) hooks.stepMonsterToward(state, m, goal.x, goal.y, false);
  }

  Props.addBuilder({ name: 'vigil', build: buildVigil });

  // True when the diggers at rest keep one of the Ferryman's Drowned from coming
  function answersNoBell(state) {
    if (!(state.story.rested > 0)) return false;
    state.story.rested -= 1;
    return true;
  }

  // ---- The Ferryman's fare ----

  function buildFare(state, map, floor) {
    if (floor !== CONFIG.fare.floor || !map.ferrymanMeta) return;
    // In the middle of the causeway: walked past, not walked into by accident
    Props.add(map, 'fare', 9, map.startPos.y);
  }

  Props.register('fare', {
    getOffer: function (state) {
      var cost = CONFIG.fare.cost;
      var purse = Math.min(cost, state.player.coins || 0);
      return {
        params: { cost: cost },
        choices: [{
          id: 'pay',
          params: { cost: cost },
          result: {
            key: purse === cost ? 'prop.fare.pay.purse' : purse ? 'prop.fare.pay.both' : 'prop.fare.pay.owed',
            params: { purse: purse, owed: cost - purse }
          }
        }]
      };
    },
    choose: function (state, prop, id, events, hooks) {
      var cost = CONFIG.fare.cost;
      var purse = Math.min(cost, state.player.coins || 0);
      state.player.coins -= purse;
      state.story.farePaid = true;
      if (cost > purse) state.story.fareOwed = cost - purse;
      prop.used = true;
      hooks.addLog(state, 'log.fare_paid', {}, 'story');
      hooks.addLog(state, 'log.fare_effect', {}, 'level');
    }
  });

  Props.addBuilder({ name: 'fare', build: buildFare });

  // Taken out of the crossing's pay at the Far Landing, once
  function settleFare(state, earned) {
    var owed = Math.min(earned, state.story.fareOwed || 0);
    delete state.story.fareOwed;
    return owed;
  }

  // ---- Called by the engine ----

  // Before the monsters move. True when this floor's floods are ours and not the Ferryman's
  function beforeMonsters(state, events, hooks) {
    if (state.map.house) tickHouse(state, events, hooks);
    if (state.map.vigil) tickVigil(state, events, hooks);
    // Once he is up, the time for paying is over
    var fare = Props.find(state.map, 'fare');
    if (fare && !fare.used && state.map.monsters.some(function (m) { return m.kind === 'ferryman' && m.awake; })) {
      fare.used = true;
      hooks.addLog(state, 'log.fare_late', {}, 'story');
    }
    return !!state.map.house;
  }

  function onEnter(state, addLog) {
    if (Props.find(state.map, 'scale')) addLog(state, 'log.scale_here', {}, 'story');
    if (Props.find(state.map, 'marfa')) addLog(state, 'log.vigil_here', {}, 'story');
    if (Props.find(state.map, 'fare')) addLog(state, 'log.fare_here', {}, 'story');
  }

  // ---- Saves ----

  function isInt(n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
  }

  // More stages (camp.js, office.js) keep their own things on the floor: { pack(map, out), restore(raw, map) }
  var savers = [];

  function addSaver(saver) {
    savers.push(saver);
  }

  function cleanRect(r, width, height) {
    if (!r || typeof r !== 'object' || ![r.x, r.y, r.w, r.h].every(isInt)) return null;
    if (r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1 || r.x + r.w > width || r.y + r.h > height) return null;
    return { x: r.x, y: r.y, w: r.w, h: r.h };
  }

  // What the run remembers between floors
  var STORY = { vigil: 'flag', rested: 'count', farePaid: 'flag', fareOwed: 'count' };

  function cleanStory(raw) {
    var out = {};
    for (var k in STORY) {
      if (!raw || !raw[k]) continue;
      if (STORY[k] === 'flag') out[k] = true;
      else if (isInt(raw[k]) && raw[k] > 0) out[k] = raw[k];
    }
    return out;
  }

  function pack(map) {
    var out = {};
    if (map.house) out.house = Object.assign({}, map.house);
    if (map.chapel) out.chapel = Object.assign({}, map.chapel);
    if (map.vigil) out.vigil = { on: map.vigil.on, left: map.vigil.left, candles: map.vigil.candles.map(function (c) { return { x: c.x, y: c.y, lit: c.lit }; }) };
    if (map.risen) out.risen = map.risen;
    savers.forEach(function (s) { s.pack(map, out); });
    return out;
  }

  function restore(raw, map) {
    if (!raw || typeof raw !== 'object') return;
    var house = cleanRect(raw.house, map.width, map.height);
    if (house) {
      house.wave = isInt(raw.house.wave) ? raw.house.wave : 0;
      map.house = house;
    }
    var chapel = cleanRect(raw.chapel, map.width, map.height);
    var v = raw.vigil;
    if (chapel && v && isInt(v.left) && Array.isArray(v.candles) && Props.find(map, 'marfa')) {
      map.chapel = chapel;
      map.vigil = {
        on: !!v.on,
        left: v.left,
        candles: v.candles.filter(function (c) {
          return c && isInt(c.x) && isInt(c.y) && MapGen.inBounds(c.x, c.y, map.width, map.height);
        }).map(function (c) { return { x: c.x, y: c.y, lit: !!c.lit }; })
      };
    }
    if (isInt(raw.risen) && raw.risen > 0) map.risen = raw.risen;
    savers.forEach(function (s) { s.restore(raw, map); });
  }

  NS.Sites = {
    CONFIG: CONFIG,
    giveGear: giveGear,
    repost: repost,
    rise: rise,
    STORY: STORY,
    cleanStory: cleanStory,
    addSaver: addSaver,
    cleanRect: cleanRect,
    isInt: isInt,
    litCandles: litCandles,
    guestAct: guestAct,
    answersNoBell: answersNoBell,
    settleFare: settleFare,
    beforeMonsters: beforeMonsters,
    onEnter: onEnter,
    pack: pack,
    restore: restore
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Sites;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
