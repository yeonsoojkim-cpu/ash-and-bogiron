(function (root) {
  'use strict';

  // The marsh stages. Weighing House (floor 8): the crown's ore scale on stilts with one relic in
  // the pan. Lift it and the boards flood in two waves and the Drowned Ones come up. Leaving it is free.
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
      guards: 2, // Bog Slingers posted outside, taken from the floor's own monsters
      guardRange: 5,
      rimTurns: 2, // the outer boards go under first
      middleTurns: 4,
      rising: [2, 2] // Drowned Ones coming up with each wave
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

  // ---- Weighing House ----

  function houseSites(map) {
    var c = CONFIG.house;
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

  function buildHouse(state, map, floor, rng) {
    var c = CONFIG.house;
    if (floor !== c.floor) return;
    var relic = Strongroom.pickRelics(state, map, floor, rng)[0];
    var sites = houseSites(map);
    if (!relic || !sites.length) return;
    var site = rng.pick(sites.slice(0, 6));
    for (var y = site.y; y < site.y + c.h; y++) {
      for (var x = site.x; x < site.x + c.w; x++) {
        map.tiles[y * map.width + x] = MapGen.TILE.FLOOR;
        if (map.gas) map.gas[y * map.width + x] = 0;
      }
    }
    var mid = { x: site.x + (c.w >> 1), y: site.y + (c.h >> 1) };
    // Nobody sleeps on the scale
    map.monsters.forEach(function (m) {
      if (MapGen.monsterOccupies(m, mid.x, mid.y)) m.x += 1;
    });
    map.house = { x: site.x, y: site.y, w: c.w, h: c.h, wave: 0 };
    Props.add(map, 'scale', mid.x, mid.y, { relic: relic });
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

  // ---- Called by the engine ----

  // Before the monsters move. True when this floor's floods are ours and not the Ferryman's
  function beforeMonsters(state, events, hooks) {
    if (state.map.house) tickHouse(state, events, hooks);
    return !!state.map.house;
  }

  function onEnter(state, addLog) {
    if (Props.find(state.map, 'scale')) addLog(state, 'log.scale_here', {}, 'story');
  }

  // ---- Saves ----

  function isInt(n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
  }

  function cleanRect(r, width, height) {
    if (!r || typeof r !== 'object' || ![r.x, r.y, r.w, r.h].every(isInt)) return null;
    if (r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1 || r.x + r.w > width || r.y + r.h > height) return null;
    return { x: r.x, y: r.y, w: r.w, h: r.h };
  }

  function pack(map) {
    var out = {};
    if (map.house) out.house = Object.assign({}, map.house);
    if (map.risen) out.risen = map.risen;
    return out;
  }

  function restore(raw, map) {
    if (!raw || typeof raw !== 'object') return;
    var house = cleanRect(raw.house, map.width, map.height);
    if (house) {
      house.wave = isInt(raw.house.wave) ? raw.house.wave : 0;
      map.house = house;
    }
    if (isInt(raw.risen) && raw.risen > 0) map.risen = raw.risen;
  }

  NS.Sites = {
    CONFIG: CONFIG,
    giveGear: giveGear,
    repost: repost,
    rise: rise,
    beforeMonsters: beforeMonsters,
    onEnter: onEnter,
    pack: pack,
    restore: restore
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Sites;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
