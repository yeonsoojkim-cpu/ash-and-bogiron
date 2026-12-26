(function (root) {
  'use strict';

  // Bailiff's Strongroom: a barred room set into solid wall, three relics, one may leave,
  // and at the end an empty shelf that already carries the hunter's name.
  // Runs after the floor generators on its own RNG stream, and never changes a map tile,
  // so it cannot block the stairs or shut anyone in.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);

  // Tunable numbers (all in one place)
  var STRONGROOM_CONFIG = {
    enabled: true,
    floor: 4,
    relics: 3,
    minRelics: 2, // one relic is no choice, so no room is built
    oilCost: 1,
    minStartDistance: 6,
    maxDetour: 14, // extra steps off the way from the start to the stairs
    wraithDistance: 10, // prefers a spot this close to one of the floor's own wraiths
    // Relics left lying on the ground of these floors; other floors keep theirs
    looseByFloor: { 1: 2, 2: 1, 3: 1, 4: 0, 5: 0, 8: 0 }
  };
  var WIDTH = 4; // three relics and the empty shelf

  function thinLooseRelics(map, floor) {
    var keep = STRONGROOM_CONFIG.looseByFloor[floor];
    if (keep === undefined) return;
    map.items = map.items.filter(function (it) {
      return it.type !== 'gear' || keep-- > 0;
    });
  }

  // Relics neither carried nor lying on this floor.
  // Later areas' relics only fill the gaps.
  function pickRelics(state, map, floor, rng) {
    var out = {};
    state.player.gear.forEach(function (id) {
      out[id] = true;
    });
    map.items.forEach(function (it) {
      if (it.gearId) out[it.gearId] = true;
    });
    var near = [];
    var later = [];
    rng.shuffle(Content.GEAR.filter(function (g) { return !g.officeOnly; })).forEach(function (g) {
      if (out[g.id]) return;
      ((g.marshOnly && floor < 6) || (g.forestOnly && floor < 10) ? later : near).push(g.id);
    });
    return near.concat(later).slice(0, STRONGROOM_CONFIG.relics);
  }

  // Every 4x2 block of solid wall with a reachable floor tile under each front tile
  function findSites(map) {
    var T = MapGen.TILE;
    var w = map.width;
    var h = map.height;
    var from = MapGen.bfsDistances(map.tiles, w, h, map.startPos.x, map.startPos.y);
    var stairs = map.stairsPos;
    var back = stairs ? MapGen.bfsDistances(map.tiles, w, h, stairs.x, stairs.y) : null;
    var sites = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 0; x + WIDTH <= w; x++) {
        var fits = true;
        for (var c = 0; c < WIDTH && fits; c++) {
          var under = (y + 1) * w + x + c;
          fits =
            map.tiles[y * w + x + c] === T.WALL &&
            map.tiles[(y - 1) * w + x + c] === T.WALL &&
            map.tiles[under] === T.FLOOR &&
            from[under] >= STRONGROOM_CONFIG.minStartDistance;
        }
        if (!fits) continue;
        var mid = (y + 1) * w + x + 1;
        var detour = back ? from[mid] + back[mid] - back[map.startPos.y * w + map.startPos.x] : 0;
        sites.push({ x: x, y: y, detour: detour });
      }
    }
    return sites;
  }

  function placeStrongroom(state, map, floor) {
    if (floor !== STRONGROOM_CONFIG.floor) return;
    var rng = RNG.createRng(String(state.seed) + ':strongroom:f' + floor);
    var sites = findSites(map);
    var close = sites.filter(function (s) {
      return s.detour <= STRONGROOM_CONFIG.maxDetour;
    });
    var relics = pickRelics(state, map, floor, rng);
    if (!sites.length || relics.length < STRONGROOM_CONFIG.minRelics) return;
    if (close.length) sites = close;
    var haunted = sites.filter(function (s) {
      return map.monsters.some(function (m) {
        return m.kind === 'wraith' && Math.abs(m.x - s.x - 1) + Math.abs(m.y - s.y - 1) <= STRONGROOM_CONFIG.wraithDistance;
      });
    });
    var site = rng.pick(haunted.length ? haunted : sites);
    map.strongroom = { x: site.x, y: site.y, relics: relics, taken: null };
  }

  function applyToFloor(state, map, floor) {
    if (!STRONGROOM_CONFIG.enabled) return;
    thinLooseRelics(map, floor);
    placeStrongroom(state, map, floor);
  }

  // Is this tile part of the barred front (or of the room drawn behind it)?
  function isRoomTile(map, x, y) {
    var r = map && map.strongroom;
    return !!r && x >= r.x && x < r.x + WIDTH && (y === r.y || y === r.y - 1);
  }

  function isAtBars(state) {
    var r = state.map && state.map.strongroom;
    return !!r && state.player.y === r.y + 1 && isRoomTile(state.map, state.player.x, r.y);
  }

  function open(state) {
    if (state.status !== 'playing' || !isAtBars(state)) return false;
    state.status = 'strongroom';
    return true;
  }

  function leave(state) {
    if (state.status !== 'strongroom') return false;
    state.status = 'playing';
    return true;
  }

  function getOffer(state) {
    var r = state.map && state.map.strongroom;
    if (!r) return null;
    return {
      cost: STRONGROOM_CONFIG.oilCost,
      oils: state.player.oils,
      canPay: state.player.oils >= STRONGROOM_CONFIG.oilCost,
      relics: r.relics.slice(),
      taken: r.taken
    };
  }

  // Pays, takes one, and shuts the others away: marked as spawned, they never turn up again
  function choose(state, index) {
    if (state.status !== 'strongroom') return { ok: false, reason: 'not_in_strongroom' };
    var offer = getOffer(state);
    var id = offer && offer.relics[index];
    if (!id) return { ok: false, reason: 'invalid_choice' };
    if (offer.taken) return { ok: false, reason: 'already_taken' };
    if (!offer.canPay) return { ok: false, reason: 'no_oil' };
    var p = state.player;
    p.oils -= offer.cost;
    p.gear.push(id);
    var hp = Content.getGearById(id).effects.maxHp || 0;
    p.maxHp += hp;
    p.hp += hp;
    state.map.strongroom.taken = id;
    offer.relics.forEach(function (other) {
      state.spawnedGearIds[other] = true;
    });
    state.status = 'playing';
    return { ok: true, relicId: id, cost: offer.cost };
  }

  // Damaged or foreign save data simply means no room
  function restoreRoom(raw, width, height) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.relics)) return null;
    if (Math.floor(raw.x) !== raw.x || Math.floor(raw.y) !== raw.y) return null;
    if (raw.x < 0 || raw.x + WIDTH > width || raw.y < 1 || raw.y >= height - 1) return null;
    var relics = raw.relics.filter(function (id, i) {
      return typeof id === 'string' && !!Content.getGearById(id) && raw.relics.indexOf(id) === i;
    });
    if (!relics.length || relics.length > STRONGROOM_CONFIG.relics || relics.length !== raw.relics.length) return null;
    return { x: raw.x, y: raw.y, relics: relics, taken: relics.indexOf(raw.taken) >= 0 ? raw.taken : null };
  }

  NS.Strongroom = {
    STRONGROOM_CONFIG: STRONGROOM_CONFIG,
    WIDTH: WIDTH,
    applyToFloor: applyToFloor,
    findSites: findSites,
    pickRelics: pickRelics,
    isRoomTile: isRoomTile,
    isAtBars: isAtBars,
    open: open,
    leave: leave,
    getOffer: getOffer,
    choose: choose,
    restoreRoom: restoreRoom
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Strongroom;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
