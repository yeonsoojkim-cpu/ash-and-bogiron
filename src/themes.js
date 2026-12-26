(function (root) {
  'use strict';

  // Themed floors: one floor in every area has something wrong with it, never the same thing twice
  // in a run. The Bailiff's Ledger says which on arrival. Chosen from the seed alone, with its own
  // random stream, so the generators and every other floor stay as they were.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var RNG = NS.RNG || (req ? req('./rng.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Marsh = NS.Marsh || (req ? req('./marsh.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Sites = NS.Sites || (req ? req('./sites.js') : null);

  // Tunable numbers (all in one place)
  var CONFIG = {
    enabled: true,
    // Floors a theme may fall on, and the area's own theme; "dark" fits anywhere
    areas: {
      bog_ruins: { floors: [2, 3, 4], own: 'flooded' },
      drowned_marsh: { floors: [6, 7, 8], own: 'bad_air' },
      ash_forest: { floors: [10, 11], own: 'wolf_winter' }
    },
    darkChance: 0.34,
    flooded: { pools: 5, size: [9, 15], startGap: 3, potions: 1 },
    dark: { sight: 2, coins: 1 }, // steps of sight lost, coins paid for each kill
    bad_air: { times: 2, startGap: 4 },
    wolf_winter: { peltCoins: 2 }
  };

  // The themes of a whole run: { floor: theme }
  function plan(seed) {
    var rng = RNG.createRng(String(seed) + ':themes');
    var out = {};
    var darkUsed = false;
    Object.keys(CONFIG.areas).forEach(function (id) {
      var a = CONFIG.areas[id];
      var floor = rng.pick(a.floors);
      var dark = rng.chance(CONFIG.darkChance) && !darkUsed;
      if (dark) darkUsed = true;
      out[floor] = dark ? 'dark' : a.own;
    });
    return out;
  }

  function themeFor(state, floor) {
    return (CONFIG.enabled && !state.isTutorial && plan(state.seed)[floor]) || null;
  }

  // Pools of deep water. The start, the stairs and everything lying about stay dry, and so does
  // every place that was dry to walk to
  function flood(map, rng) {
    var c = CONFIG.flooded;
    var T = MapGen.TILE;
    var w = map.width;
    var keep = {};
    [map.stairsPos].concat(map.items).forEach(function (p) { if (p) keep[p.y * w + p.x] = true; });
    map.monsters.forEach(function (m) { keep[m.y * w + m.x] = true; });
    function canWet(i) {
      var x = i % w;
      var y = (i / w) | 0;
      return map.tiles[i] === T.FLOOR && !keep[i] &&
        Math.abs(x - map.startPos.x) + Math.abs(y - map.startPos.y) > c.startGap;
    }
    var floors = [];
    for (var i = 0; i < map.tiles.length; i++) if (canWet(i)) floors.push(i);
    for (var p = 0; p < c.pools && floors.length; p++) {
      var pool = [rng.pick(floors)];
      var size = rng.int(c.size[0], c.size[1]);
      for (var tries = 0; tries < 160 && pool.length < size; tries++) {
        var from = rng.pick(pool);
        var next = from + rng.pick([1, -1, w, -w]);
        if (pool.indexOf(next) < 0 && canWet(next)) pool.push(next);
      }
      pool.forEach(function (t) {
        if (!canWet(t)) return;
        map.tiles[t] = T.WATER;
        if (!allDryReach(map, t)) map.tiles[t] = T.FLOOR;
      });
    }
  }

  // Can every dry tile still be walked to without getting wet?
  function allDryReach(map, wet) {
    var dist = Marsh.bfsGrid(map.tiles, map.width, map.height, map.startPos.x, map.startPos.y, MapGen.isDryTile);
    return [1, -1, map.width, -map.width].every(function (d) {
      return !MapGen.isDryTile(map.tiles[wet + d]) || dist[wet + d] >= 0;
    });
  }

  function addPotion(map, rng) {
    var at = Props.findSpot(map, rng, function (x, y, steps) { return steps >= 6; });
    if (at) map.items.push({ id: 'item_theme_potion', type: 'potion', gearId: null, name: 'Bitterroot Draught', glyph: '!', x: at.x, y: at.y });
  }

  // The clouds grow until there is twice as much gas
  function thicken(map, rng) {
    if (!map.gas) return;
    var c = CONFIG.bad_air;
    var w = map.width;
    var have = [];
    for (var i = 0; i < map.gas.length; i++) if (map.gas[i]) have.push(i);
    var goal = have.length * c.times;
    var dist = MapGen.bfsDistances(map.tiles, w, map.height, map.startPos.x, map.startPos.y);
    for (var tries = 0; tries < 2000 && have.length && have.length < goal; tries++) {
      var at = rng.pick(have) + rng.pick([1, -1, w, -w]);
      if (map.gas[at] || !MapGen.isWalkableTile(map.tiles[at]) || map.tiles[at] === MapGen.TILE.STAIRS) continue;
      if (dist[at] <= c.startGap) continue;
      map.gas[at] = 1;
      have.push(at);
    }
  }

  // Before packs, elites, rooms and objects are added, so all of them fit the changed floor
  function applyToFloor(state, map, floor) {
    var theme = themeFor(state, floor);
    if (!theme || map.monsters.some(function (m) { return m.isBoss; })) return;
    var rng = RNG.createRng(String(state.seed) + ':theme:f' + floor);
    map.theme = theme;
    if (theme === 'flooded') {
      flood(map, rng);
      for (var p = 0; p < CONFIG.flooded.potions; p++) addPotion(map, rng);
    } else if (theme === 'bad_air') {
      thicken(map, rng);
    }
  }

  function packKind(map, kind) {
    return map.theme === 'wolf_winter' ? 'wolf' : kind;
  }

  function getSight(state, radius) {
    return state.map.theme === 'dark' ? Math.max(3, radius - CONFIG.dark.sight) : radius;
  }

  function onKill(state, monster, events, hooks) {
    var theme = state.map.theme;
    if (theme === 'dark' && !monster.noCoin) {
      state.player.coins = (state.player.coins || 0) + CONFIG.dark.coins;
      hooks.pushEvent(events, 'float_text', { x: monster.x, y: monster.y, textKey: 'canvas.dark_coin', tone: 'good' });
    } else if (theme === 'wolf_winter' && monster.kind === 'wolf' && !monster.noCoin) {
      state.story.pelts = (state.story.pelts || 0) + 1;
      hooks.pushEvent(events, 'float_text', { x: monster.x, y: monster.y, textKey: 'canvas.pelt', tone: 'good' });
    }
  }

  // Coins for the pelts, once: at the next village, or on the way home
  function sellPelts(state) {
    var coins = (state.story.pelts || 0) * CONFIG.wolf_winter.peltCoins;
    delete state.story.pelts;
    return coins;
  }

  Sites.STORY.pelts = 'count';
  Sites.addSaver({
    pack: function (map, out) {
      if (map.theme) out.theme = map.theme;
    },
    restore: function (raw, map) {
      if (['flooded', 'dark', 'bad_air', 'wolf_winter'].indexOf(raw.theme) >= 0) map.theme = raw.theme;
    }
  });

  NS.Themes = {
    CONFIG: CONFIG,
    plan: plan,
    themeFor: themeFor,
    applyToFloor: applyToFloor,
    packKind: packKind,
    getSight: getSight,
    onKill: onKill,
    sellPelts: sellPelts
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Themes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
