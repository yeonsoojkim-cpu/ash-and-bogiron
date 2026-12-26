(function (root) {
  'use strict';

  // Small packs of weaker monsters that fill the bigger maps. Added after a floor is built,
  // with their own random stream, so maps, items and the main monsters stay exactly the same.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var RNG = NS.RNG || (req ? req('./rng.js') : null);
  var Content = NS.Content || (req ? req('./content.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Marsh = NS.Marsh || (req ? req('./marsh.js') : null);
  var Forest = NS.Forest || (req ? req('./forest.js') : null);

  var CONFIG = {
    enabled: true,
    size: 3,
    hpMult: 0.4,
    atkMult: 0.45,
    xpMult: 0.4,
    healPerKill: 2,
    riskyHealPerKill: 4,
    minStartDist: 9,
    minPackSpread: 7,
    riskyExtra: 1,
    easyFewer: 1,
    floors: { 3: 1, 4: 1, 6: 2, 7: 2, 8: 2, 10: 4, 11: 4, 13: 3, 14: 3 },
    kinds: {
      bog_ruins: ['wolf', 'drowned'],
      drowned_marsh: ['drowned', 'wolf', 'leech'],
      ash_forest: ['wolf', 'cinder', 'hound'],
      counting_house: ['wraith', 'hound']
    }
  };

  function areaIdForFloor(state, floor) {
    var areas = state && state.areas && state.areas.length ? state.areas : Content ? Content.AREAS : null;
    if (areas && Content && Content.getAreaForFloor) {
      var a = Content.getAreaForFloor(floor, areas);
      if (a && a.id) return a.id;
    }
    if (floor >= 10) return 'ash_forest';
    if (floor >= 6) return 'drowned_marsh';
    return 'bog_ruins';
  }

  function packOffsetForFloor(state, areaId, floor) {
    var offset = 0;
    var floors = Object.keys(CONFIG.floors)
      .map(Number)
      .sort(function (a, b) {
        return a - b;
      });
    for (var i = 0; i < floors.length; i++) {
      var f = floors[i];
      if (f >= floor) break;
      if (areaIdForFloor(state, f) === areaId) {
        offset += countForFloor(state, areaId, f);
      }
    }
    return offset;
  }

  // Shuffled deck per area: every kind appears once before reshuffling, and the next deck never
  // starts with the kind that ended the last one. Deterministic from seed; average mix stays equal.
  function dealKinds(seed, areaId, startIndex, count) {
    var kinds = CONFIG.kinds[areaId];
    if (!kinds || kinds.length === 0 || count <= 0) return [];
    var rng = RNG.createRng(String(seed || 'BOG-101') + ':packs:deck:' + areaId);
    var out = [];
    var deck = [];
    var lastKind = null;
    var total = Math.max(0, startIndex || 0) + count;
    for (var i = 0; i < total; i++) {
      if (deck.length === 0) {
        deck = rng.shuffle(kinds);
        if (lastKind !== null && deck.length > 1 && deck[0] === lastKind) {
          var swapIdx = rng.int(1, deck.length - 1);
          var tmp = deck[0];
          deck[0] = deck[swapIdx];
          deck[swapIdx] = tmp;
        }
      }
      var next = deck.shift();
      lastKind = next;
      if (i >= (startIndex || 0)) {
        out.push(next);
      }
    }
    return out;
  }

  function countForFloor(state, areaId, floor) {
    var n = CONFIG.floors[floor] || 0;
    if (!CONFIG.enabled || n === 0) return 0;
    if (state.routes && state.routes[areaId] === 'risky') n += CONFIG.riskyExtra;
    if (state.difficulty === 'easy') n -= CONFIG.easyFewer;
    return Math.max(0, n);
  }

  // Health the hunter gets back for each pack monster
  function healForKill(state, areaId) {
    var risky = state.routes && state.routes[areaId] === 'risky';
    return risky ? CONFIG.riskyHealPerKill : CONFIG.healPerKill;
  }

  function makePackMonster(map, areaId, kind, id, x, y, floor) {
    var m;
    if (areaId === 'drowned_marsh') {
      m = Marsh.makeMarshMonster(kind, id, x, y, floor, false);
    } else if (areaId === 'ash_forest' || areaId === 'counting_house') {
      m = Forest.makeForestMonster(kind, id, x, y, floor, false);
    } else {
      m = MapGen.makeMonster(kind, id, x, y, floor);
    }
    m.hp = m.maxHp = Math.max(1, Math.round(m.maxHp * CONFIG.hpMult));
    m.atk = Math.max(1, Math.round(m.atk * CONFIG.atkMult));
    m.xp = Math.max(1, Math.round(m.xp * CONFIG.xpMult));
    m.pack = true;
    return m;
  }

  // Returns the monsters it added
  function applyToFloor(state, map, areaId, floor) {
    var added = [];
    var count = state && map ? countForFloor(state, areaId, floor) : 0;
    var kinds = CONFIG.kinds[areaId];
    if (!count || !kinds) return added;

    var rng = RNG.createRng(String(state.seed || 'BOG-101') + ':packs:f' + floor);
    var w = map.width;
    var h = map.height;
    var dist = Marsh.bfsGrid(map.tiles, w, h, map.startPos.x, map.startPos.y, MapGen.isWalkableTile);
    var taken = {};
    map.items.forEach(function (it) {
      taken[it.x + ',' + it.y] = true;
    });
    map.monsters.forEach(function (m) {
      MapGen.monsterBodyTiles(m).forEach(function (b) {
        taken[b.x + ',' + b.y] = true;
      });
    });
    var free = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var i = MapGen.idx(x, y, w);
        // The quiet side room of the foundry stays quiet
        if (map.office && map.office.room && x >= map.office.room.x && x < map.office.room.x + map.office.room.w && y <= map.office.room.y + map.office.room.h) continue;
        if (map.tiles[i] === MapGen.TILE.FLOOR && dist[i] >= CONFIG.minStartDist && !taken[x + ',' + y]) {
          free.push({ x: x, y: y });
        }
      }
    }

    var offset = packOffsetForFloor(state, areaId, floor);
    var dealtKinds = dealKinds(state.seed, areaId, offset, count);
    var centres = [];
    for (var p = 0; p < count; p++) {
      var spots = [];
      // A pack needs room for everyone within two tiles of its leader
      for (var tries = 0; tries < 60 && spots.length < CONFIG.size && free.length > 0; tries++) {
        var c = rng.pick(free);
        var spread = tries < 40 ? CONFIG.minPackSpread : 0;
        var tooClose = centres.some(function (o) {
          return Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < spread;
        });
        if (tooClose) continue;
        var here = dist[MapGen.idx(c.x, c.y, w)];
        spots = free
          .filter(function (f) {
            // Similar walking distance keeps a pack from being split by a wall
            return (
              Math.max(Math.abs(f.x - c.x), Math.abs(f.y - c.y)) <= 2 &&
              Math.abs(dist[MapGen.idx(f.x, f.y, w)] - here) <= 4
            );
          })
          .sort(function (a, b) {
            return Math.abs(a.x - c.x) + Math.abs(a.y - c.y) - Math.abs(b.x - c.x) - Math.abs(b.y - c.y);
          })
          .slice(0, CONFIG.size);
      }
      if (spots.length < CONFIG.size) break;
      centres.push(spots[0]);
      var kind = dealtKinds[p] || rng.pick(kinds);
      if (NS.Themes) kind = NS.Themes.packKind(map, kind);
      for (var s = 0; s < spots.length; s++) {
        var mon = makePackMonster(map, areaId, kind, 'm_' + floor + '_p' + (p + 1) + '_' + (s + 1), spots[s].x, spots[s].y, floor);
        map.monsters.push(mon);
        added.push(mon);
        free.splice(free.indexOf(spots[s]), 1);
      }
    }
    return added;
  }

  NS.Packs = {
    CONFIG: CONFIG,
    countForFloor: countForFloor,
    healForKill: healForKill,
    dealKinds: dealKinds,
    applyToFloor: applyToFloor
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Packs;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
