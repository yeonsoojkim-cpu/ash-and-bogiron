(function (root) {
  'use strict';

  // Things on the floor the hunter can walk up to: the crooked scale, Marfa, the Ferryman's fare,
  // the chained hunter, searchable objects. Walking into one opens a card and costs no turn;
  // choosing costs one. The stages themselves live in sites.js, curios.js and office.js and
  // register their kinds here. Each floor uses its own RNG stream, so the generators are untouched.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Strongroom = NS.Strongroom || (typeof require === 'function' ? require('./strongroom.js') : null);

  var CONFIG = { enabled: true };
  var kinds = {};
  var builders = [];
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  // def.getOffer(state, prop) -> { story, params, lines, choices: [{ id, disabled, tag, params }] }
  // def.choose(state, prop, choiceId, events, hooks) runs as the turn; def.fields: names kept in saves
  function register(kind, def) {
    kinds[kind] = def;
  }

  function addBuilder(fn) {
    builders.push(fn);
  }

  function applyToFloor(state, map, floor) {
    if (!CONFIG.enabled) return;
    builders.forEach(function (b) {
      b.build(state, map, floor, RNG.createRng(String(state.seed) + ':' + b.name + ':f' + floor));
    });
  }

  function list(map) {
    return (map && map.props) || [];
  }

  function find(map, kind) {
    return list(map).filter(function (p) {
      return p.kind === kind;
    })[0] || null;
  }

  function add(map, kind, x, y, extra) {
    if (!map.props) map.props = [];
    var prop = { id: 'prop_' + kind + '_' + map.props.length, kind: kind, x: x, y: y, used: false };
    for (var k in extra || {}) prop[k] = extra[k];
    map.props.push(prop);
    return prop;
  }

  // A used object no longer stands in the way
  function solidAt(map, x, y) {
    var all = map && map.props;
    if (!all) return null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].x === x && all[i].y === y && !all[i].used) return all[i];
    }
    return null;
  }

  // ---- Placing ----

  function reach(map, sx, sy, allow, blocked) {
    var w = map.width;
    var seen = new Uint8Array(w * map.height);
    var queue = [sy * w + sx];
    var count = 1;
    seen[queue[0]] = 1;
    for (var h = 0; h < queue.length; h++) {
      var x = queue[h] % w;
      var y = (queue[h] / w) | 0;
      for (var d = 0; d < 4; d++) {
        var nx = x + DIRS[d][0];
        var ny = y + DIRS[d][1];
        if (!MapGen.inBounds(nx, ny, w, map.height)) continue;
        var i = ny * w + nx;
        if (seen[i] || i === blocked || !allow(map.tiles[i]) || solidAt(map, nx, ny)) continue;
        seen[i] = 1;
        count++;
        queue.push(i);
      }
    }
    return { seen: seen, count: count };
  }

  // Would everything still be reachable, dry-shod too, with something standing on this tile?
  function keepsWayOpen(map, x, y) {
    var s = map.startPos;
    var i = y * map.width + x;
    return [MapGen.isWalkableTile, MapGen.isDryTile].every(function (allow) {
      var before = reach(map, s.x, s.y, allow, -1);
      return !before.seen[i] || reach(map, s.x, s.y, allow, i).count === before.count - 1;
    });
  }

  function isFree(map, x, y) {
    if (!MapGen.inBounds(x, y, map.width, map.height)) return false;
    if (map.tiles[y * map.width + x] !== MapGen.TILE.FLOOR) return false;
    if (x === map.startPos.x && y === map.startPos.y) return false;
    if (map.stairsPos && x === map.stairsPos.x && y === map.stairsPos.y) return false;
    if (map.strongroom && Strongroom.isRoomTile(map, x, y - 1)) return false;
    if ([map.house, map.chapel].some(function (r) { return r && inRect(r, x, y); })) return false;
    return !solidAt(map, x, y) &&
      !(map.items || []).some(function (it) { return it.x === x && it.y === y; }) &&
      !(map.cisterns || []).some(function (c) { return c.x === x && c.y === y; }) &&
      !map.monsters.some(function (m) { return m.hp > 0 && MapGen.monsterOccupies(m, x, y); });
  }

  function inRect(r, x, y) {
    return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  }

  // A random free floor tile that passes `ok(x, y, stepsFromStart)` and blocks nothing
  function findSpot(map, rng, ok) {
    var dist = MapGen.bfsDistances(map.tiles, map.width, map.height, map.startPos.x, map.startPos.y);
    var spots = [];
    for (var y = 1; y < map.height - 1; y++) {
      for (var x = 1; x < map.width - 1; x++) {
        var steps = dist[y * map.width + x];
        if (steps > 0 && isFree(map, x, y) && ok(x, y, steps)) spots.push({ x: x, y: y });
      }
    }
    spots = rng.shuffle(spots);
    for (var i = 0; i < spots.length; i++) {
      if (keepsWayOpen(map, spots[i].x, spots[i].y)) return spots[i];
    }
    return null;
  }

  // Closest free floor tile to a place, for something set down or somebody arriving
  function nearestOpen(state, x, y, minFromPlayer, allow) {
    var map = state.map;
    var best = null;
    for (var ty = 1; ty < map.height - 1; ty++) {
      for (var tx = 1; tx < map.width - 1; tx++) {
        var tile = map.tiles[ty * map.width + tx];
        if (!(allow || MapGen.isWalkableTile)(tile) || solidAt(map, tx, ty)) continue;
        if (Math.abs(tx - state.player.x) + Math.abs(ty - state.player.y) < minFromPlayer) continue;
        if (map.monsters.some(function (m) { return m.hp > 0 && MapGen.monsterOccupies(m, tx, ty); })) continue;
        var far = Math.abs(tx - x) + Math.abs(ty - y);
        if (!best || far < best.far) best = { x: tx, y: ty, far: far };
      }
    }
    return best;
  }

  // ---- The card ----

  function pending(state) {
    var id = state.pendingProp;
    return list(state.map).filter(function (p) {
      return p.id === id && !p.used;
    })[0] || null;
  }

  function open(state, prop) {
    if (state.status !== 'playing' || !prop || prop.used || !kinds[prop.kind]) return false;
    state.pendingProp = prop.id;
    state.status = 'prop';
    return true;
  }

  // A card the run cannot go on without comes back after a level-up or a reload
  function reopen(state) {
    var prop = list(state.map).filter(function (p) {
      return !p.used && kinds[p.kind] && kinds[p.kind].must;
    })[0];
    return open(state, prop);
  }

  function leave(state) {
    if (state.status !== 'prop') return false;
    var prop = pending(state);
    state.status = 'playing';
    state.pendingProp = null;
    if (prop && kinds[prop.kind].onLeave) kinds[prop.kind].onLeave(state, prop);
    return true;
  }

  function getOffer(state) {
    var prop = pending(state);
    if (!prop) return null;
    var offer = kinds[prop.kind].getOffer(state, prop);
    offer.kind = prop.kind;
    offer.id = prop.id;
    return offer;
  }

  // Runs as a turn from engine.js: { type: 'prop', index }
  function choose(state, index, events, hooks) {
    var offer = state.status === 'prop' ? getOffer(state) : null;
    var pick = offer && offer.choices[index];
    if (!pick || pick.disabled) return false;
    var prop = pending(state);
    state.status = 'playing';
    state.pendingProp = null;
    kinds[prop.kind].choose(state, prop, pick.id, events, hooks, index);
    return true;
  }

  function odds(choice) {
    return typeof choice.chance === 'number' ? Math.round(choice.chance * 100) : null;
  }

  // ---- Saves ----

  function pack(map) {
    return list(map).map(function (p) {
      var out = { id: p.id, kind: p.kind, x: p.x, y: p.y, used: !!p.used };
      (kinds[p.kind].fields || []).forEach(function (f) {
        if (p[f] !== undefined && p[f] !== null) out[f] = p[f];
      });
      return out;
    });
  }

  // Anything odd in a save is left out: a missing object never breaks a run
  function restore(raw, width, height) {
    if (!Array.isArray(raw)) return null;
    var ids = {};
    var out = [];
    raw.forEach(function (p) {
      if (!p || typeof p !== 'object' || typeof p.id !== 'string' || ids[p.id] || !Object.prototype.hasOwnProperty.call(kinds, p.kind)) return;
      if (Math.floor(p.x) !== p.x || Math.floor(p.y) !== p.y || !MapGen.inBounds(p.x, p.y, width, height)) return;
      var prop = { id: p.id, kind: p.kind, x: p.x, y: p.y, used: !!p.used };
      (kinds[p.kind].fields || []).forEach(function (f) {
        var v = p[f];
        if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && isFinite(v))) prop[f] = v;
      });
      if (kinds[p.kind].isValid && !kinds[p.kind].isValid(prop)) return;
      ids[p.id] = true;
      out.push(prop);
    });
    return out;
  }

  NS.Props = {
    CONFIG: CONFIG,
    kinds: function () {
      return kinds;
    },
    register: register,
    addBuilder: addBuilder,
    applyToFloor: applyToFloor,
    list: list,
    find: find,
    add: add,
    solidAt: solidAt,
    inRect: inRect,
    isFree: isFree,
    keepsWayOpen: keepsWayOpen,
    findSpot: findSpot,
    nearestOpen: nearestOpen,
    pending: pending,
    open: open,
    leave: leave,
    reopen: reopen,
    getOffer: getOffer,
    choose: choose,
    odds: odds,
    pack: pack,
    restore: restore
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Props;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
