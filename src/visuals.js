(function (root) {
  'use strict';

  // Approved visual layer: wall-blocked coloured light, cold remembered rooms, directional shadows,
  // ash deaths, white->hot hit flashes, sized damage numbers, heavy-blow impact rings, bright aim
  // tile corners, thinner marsh fog kept off tiles that matter, and seen-only falling ash.
  // Purely visual: reads game state, never mutates it, and never touches state.rng.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var TILE_SIZE = 48;

  var MODES = ['full', 'light', 'off'];
  var DEFAULT_DESKTOP_MODE = 'full';
  var DEFAULT_PHONE_MODE = 'light';

  // vis = ambient light in sight, exp = cold remembered room, player = hunter's torch (RGB factors)
  var AREAS = {
    bog_ruins: { vis: [0.17, 0.22, 0.34], exp: [0.33, 0.41, 0.56], player: [1.02, 0.76, 0.46], reach: 1.0 },
    drowned_marsh: { vis: [0.40, 0.52, 0.55], exp: [0.33, 0.42, 0.50], player: [0.60, 0.50, 0.32], reach: 1.0 },
    ash_forest: { vis: [0.42, 0.42, 0.50], exp: [0.33, 0.35, 0.44], player: [0.72, 0.52, 0.32], reach: 1.0 },
    counting_house: { vis: [0.40, 0.36, 0.30], exp: [0.36, 0.35, 0.36], player: [0.86, 0.66, 0.42], reach: 1.0 }
  };

  var TORCH = { rgb: [1.30, 0.78, 0.34], r: 4.4 };
  var CANDLE = { rgb: [0.95, 0.60, 0.28], r: 2.5 };
  var LANTERN = { rgb: [0.35, 0.95, 0.50], r: 3.2 };
  var SHROOM = { rgb: [0.12, 0.42, 0.32], r: 1.7 };
  var FIRE = { rgb: [1.50, 0.72, 0.24], r: 4.2 };
  var FORGE = { rgb: [1.15, 0.52, 0.20], r: 3.4 };

  var AIM_COLORS = {
    ferry_hook: '130,205,255',
    bounty_bolt: '255,104,50',
    smith_shackle: '226,196,140',
    toad_tongue: '255,96,150'
  };

  // Asked many times a frame: the browser's query object stays live, so it is made only once
  var motionQuery = null;
  var motionFrom = null;
  function osPrefersReducedMotion() {
    try {
      if (typeof root === 'undefined' || !root.matchMedia) return false;
      if (motionFrom !== root.matchMedia) {
        motionQuery = root.matchMedia('(prefers-reduced-motion: reduce)');
        motionFrom = root.matchMedia;
      }
      return !!(motionQuery && motionQuery.matches);
    } catch (err) {
      return false;
    }
  }

  function defaultModeFor(isPhone) {
    return isPhone ? DEFAULT_PHONE_MODE : DEFAULT_DESKTOP_MODE;
  }

  function cleanSettings(raw, isPhone) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var mode = MODES.indexOf(r.mode) !== -1 ? r.mode : defaultModeFor(!!isPhone);
    return {
      mode: mode,
      reducedMotion: !!r.reducedMotion
    };
  }

  function isReducedMotion(settings) {
    return !!(settings && settings.reducedMotion) || osPrefersReducedMotion();
  }

  function nextMode(mode) {
    var i = MODES.indexOf(mode);
    return MODES[(i + 1) % MODES.length];
  }

  // Heavy blow threshold tuned per class and difficulty (player_hit scales with maxHp;
  // monster_hit scales with the hunter's current melee attack so each class feels right).
  function heavyMonsterThreshold(state) {
    var baseAtk = 7;
    if (state && state.player && NS.Engine && NS.Engine.getStats) {
      baseAtk = NS.Engine.getStats(state.player).meleeDamage || 7;
    }
    return Math.max(12, Math.min(18, Math.round(baseAtk * 1.6)));
  }

  function isHeavy(ev, state) {
    if (!ev) return false;
    if (ev.type === 'player_hit') {
      var maxHp = state && state.player && state.player.maxHp ? state.player.maxHp : 42;
      return ev.amount / maxHp >= 0.2;
    }
    if (ev.type === 'monster_hit') {
      return !!ev.heavy || ev.amount >= heavyMonsterThreshold(state);
    }
    return false;
  }

  // Shake only when it matters: a hard blow, losing 20%+ health, or a boss falling.
  function feelForTurn(events, state) {
    var out = { mag: 0, shakeMs: 0, freezeMs: 0 };
    var list = events || [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (isHeavy(e, state)) {
        out.mag = Math.max(out.mag, 5);
        out.shakeMs = Math.max(out.shakeMs, 190);
        out.freezeMs = Math.max(out.freezeMs, 60);
      }
      if (e.type === 'monster_die' && e.countKill !== false) {
        out.freezeMs = Math.max(out.freezeMs, 35);
        if (e.isBoss) {
          out.mag = 8;
          out.shakeMs = 420;
          out.freezeMs = 140;
        }
      }
    }
    return out;
  }

  function flashAlpha(a) {
    return a > 0.5 ? 0.96 : a * 1.1;
  }

  function flashColor(a, c) {
    return a > 0.5 ? '#ffffff' : c === '#8fd14f' ? c : '#e2542c';
  }

  function h01(n) {
    var s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function smooth(v) {
    v = clamp(v, 0, 1);
    return v * v * (3 - 2 * v);
  }

  // Collects all tiles currently under any warning (aims, roots, wisp bursts, smith slams, floods, bells).
  function collectWarnedTiles(state) {
    var out = [];
    if (!state) return out;
    var i, j, t;
    var aims = state.pendingAims || [];
    for (i = 0; i < aims.length; i++) {
      var preview = NS.Engine && NS.Engine.getAimPreview ? NS.Engine.getAimPreview(state, aims[i]) : null;
      var aTiles = preview ? preview.tiles : aims[i].tiles || [];
      for (j = 0; j < aTiles.length; j++) out.push(aTiles[j]);
    }
    var roots = state.pendingRoots || [];
    for (i = 0; i < roots.length; i++) {
      var rTiles = roots[i].tiles && roots[i].tiles.length ? roots[i].tiles : [roots[i]];
      for (j = 0; j < rTiles.length; j++) out.push(rTiles[j]);
    }
    var bursts = state.pendingBursts || [];
    for (i = 0; i < bursts.length; i++) {
      var bTiles = bursts[i].tiles || [];
      for (j = 0; j < bTiles.length; j++) out.push(bTiles[j]);
    }
    var floods = state.pendingFloods || [];
    for (i = 0; i < floods.length; i++) {
      var patches = floods[i].patches || [];
      for (j = 0; j < patches.length; j++) {
        var patch = patches[j] || [];
        for (var k = 0; k < patch.length; k++) out.push(patch[k]);
      }
      if (floods[i].tiles) {
        for (j = 0; j < floods[i].tiles.length; j++) out.push(floods[i].tiles[j]);
      }
    }
    var bells = state.pendingBells || [];
    for (i = 0; i < bells.length; i++) {
      t = bells[i];
      if (t && typeof t.x === 'number' && typeof t.y === 'number') out.push(t);
    }
    return out;
  }

  function createLayer() {
    var vseed = 1337;
    function vrnd(a, b) {
      vseed = (vseed * 1664525 + 1013904223) >>> 0;
      return a + (vseed / 4294967296) * (b - a);
    }

    var env = null;
    var scenery = null;
    var dyn = [];
    var sparks = [];
    var bursts = [];
    var cvs = {};
    var geo = { key: '' };
    var grid = { cols: 0, rows: 0, step: 0, gw: 0, gh: 0 };
    var lum = null;
    var warned = null;
    var lightCache = { key: '', time: -1 };
    var grassCache = { key: '', map: null };

    function canDrawOffscreen() {
      return typeof document !== 'undefined' && !!document.createElement;
    }

    function ensureCanvas(name, w, h, needImageData) {
      if (!canDrawOffscreen()) return null;
      var entry = cvs[name];
      if (!entry) {
        var c = document.createElement('canvas');
        var g = c && c.getContext ? c.getContext('2d') : null;
        if (!g || (needImageData && (!g.createImageData || !g.putImageData))) return null;
        entry = { c: c, g: g, d: null };
        cvs[name] = entry;
      }
      if (entry.c.width !== w || entry.c.height !== h) {
        entry.c.width = w;
        entry.c.height = h;
        entry.d = needImageData ? entry.g.createImageData(w, h) : null;
      } else if (needImageData && !entry.d) {
        entry.d = entry.g.createImageData(w, h);
      }
      return entry;
    }

    function ensureGrid(viewW, viewH, step) {
      var cols = Math.ceil(viewW / TILE_SIZE) + 3;
      var rows = Math.ceil(viewH / TILE_SIZE) + 3;
      var gw = cols * step;
      var gh = rows * step;
      if (grid.cols !== cols || grid.rows !== rows || grid.step !== step) {
        grid.cols = cols;
        grid.rows = rows;
        grid.step = step;
        grid.gw = gw;
        grid.gh = gh;
        lum = new Float32Array(cols * rows);
        warned = new Uint8Array(cols * rows);
        geo.key = '';
        lightCache.key = '';
      }
      return grid;
    }

    function flick(now, ph, reduced) {
      if (reduced) return 1;
      var t = now * 0.001;
      var n =
        Math.sin(t * 7.3 + ph) * 0.4 +
        Math.sin(t * 12.7 + ph * 2.3) * 0.3 +
        Math.sin(t * 3.1 + ph * 1.7) * 0.3;
      var dip = Math.max(0, Math.sin(t * 1.9 + ph * 3.1) - 0.86) * 1.1;
      return 1 + n * 0.07 - dip;
    }

    function addReach(l, map) {
      var w = map.width;
      var TI = NS.MapGen.TILE;
      l.seen = NS.FOV.computeFov(w, map.height, l.tx, l.ty, Math.ceil(l.def.r) + 1, function (x, y) {
        return map.tiles[y * w + x] === TI.WALL;
      }).visible;
    }

    function getScenery(state) {
      var map = state.map;
      var doorKey = state.isTutorial && state.tutorial ? String(state.tutorial.stepIndex) : '';
      // Shelves burn down, braziers go out and the desk candle turns green
      if (map.office) doorKey = [map.office.green, map.office.shelves.length, map.office.braziers.map(function (b) { return b.out > 0; })].join();
      if (scenery && scenery.map === map && scenery.doorKey === doorKey) return scenery;
      var w = map.width;
      var h = map.height;
      var TI = NS.MapGen.TILE;
      var s = { map: map, doorKey: doorKey, lights: [], candles: [] };
      var decor = NS.Decor && NS.Decor.getDecorForMap ? NS.Decor.getDecorForMap(map, state.floor, state.seed) : null;
      var used = {};
      var pieces = (decor && decor.pieces) || [];
      for (var pi = 0; pi < pieces.length; pi++) {
        var p = pieces[pi];
        used[p.x + ',' + p.y] = 1;
        var m = NS.Sprites && NS.Sprites.getSpriteMetrics ? NS.Sprites.getSpriteMetrics(p.kind) : null;
        if (p.kind === 'd_torch') {
          var dirs = [[0, 1], [0, 0], [-1, 0], [1, 0], [0, -1]];
          var open = [0, 0];
          for (var di = 0; di < dirs.length; di++) {
            var ox = p.x + dirs[di][0];
            var oy = p.y + dirs[di][1];
            if (ox >= 0 && oy >= 0 && ox < w && oy < h && map.tiles[oy * w + ox] !== TI.WALL) {
              open = dirs[di];
              break;
            }
          }
          s.lights.push({
            kind: 'torch',
            def: TORCH,
            ox: p.x,
            oy: p.y,
            tx: p.x + open[0],
            ty: p.y + open[1],
            wx: p.x * TILE_SIZE + 24,
            wy: p.y * TILE_SIZE + 41 - (m ? m.footY : 32) + 5,
            ph: p.phase || p.x
          });
        } else if (p.kind === 'd_skulls') {
          s.lights.push({
            kind: 'candle',
            def: CANDLE,
            ox: p.x,
            oy: p.y,
            tx: p.x,
            ty: Math.min(h - 1, p.y + 1),
            wx: p.x * TILE_SIZE + 24,
            wy: p.y * TILE_SIZE + 20,
            ph: p.phase || p.x
          });
        } else if (p.kind === 'd_lantern') {
          s.lights.push({
            kind: 'lantern',
            def: LANTERN,
            tx: p.x,
            ty: p.y,
            wx: p.x * TILE_SIZE + 35,
            wy: p.y * TILE_SIZE + 12,
            ph: p.phase || 1
          });
        } else if (p.kind === 'd_mushrooms') {
          s.lights.push({
            kind: 'shroom',
            def: SHROOM,
            tx: p.x,
            ty: p.y,
            wx: p.x * TILE_SIZE + 24,
            wy: p.y * TILE_SIZE + 28,
            ph: p.phase || 1
          });
        }
      }
      var house = map.office;
      if (house) {
        house.decor.filter(function (d) { return d.lamp; }).concat(house.braziers.filter(function (b) { return !b.out; })).forEach(function (l) {
          s.lights.push({ kind: 'lantern', def: { rgb: [1.05, 0.72, 0.38], r: 4.2 }, tx: l.x, ty: Math.min(h - 1, l.y + 1), wx: l.x * TILE_SIZE + 24, wy: l.y * TILE_SIZE + 10, ph: l.x });
        });
        if (house.desk) {
          s.lights.push({ kind: 'lantern', def: house.green ? { rgb: [0.4, 1.05, 0.6], r: 7 } : { rgb: [1.1, 0.8, 0.45], r: 6 }, tx: house.desk.x, ty: house.desk.y + 1, wx: house.desk.x * TILE_SIZE + 24, wy: house.desk.y * TILE_SIZE, ph: 2 });
        }
      }
      var items = map.items || [];
      for (var ii = 0; ii < items.length; ii++) used[items[ii].x + ',' + items[ii].y] = 1;

      // Subtle deterministic wall candles in bog ruins (never on Strongroom walls or tutorial; no drips/puddles)
      var sr = map.strongroom;
      if ((!map.areaId || map.areaId === 'bog_ruins') && !state.isTutorial) {
        for (var y = 1; y < h - 1; y++) {
          for (var x = 1; x < w - 1; x++) {
            if (map.tiles[y * w + x] !== TI.FLOOR || used[x + ',' + y]) continue;
            if (sr && x >= sr.x - 1 && x <= sr.x + (NS.Strongroom ? NS.Strongroom.WIDTH : 4) && y >= sr.y - 1 && y <= sr.y + 1) {
              continue;
            }
            if (map.tiles[(y - 1) * w + x] !== TI.WALL) continue;
            if (used[x + ',' + (y - 1)]) continue;
            var roll = h01(x * 31 + y * 57);
            if (roll >= 0.16) continue;
            var farEnough = true;
            for (var li = 0; li < s.lights.length; li++) {
              if (Math.abs(s.lights[li].tx - x) + Math.abs(s.lights[li].ty - y) < 4) {
                farEnough = false;
                break;
              }
            }
            if (farEnough) {
              var c = {
                kind: 'candle',
                def: CANDLE,
                ox: x,
                oy: y - 1,
                tx: x,
                ty: y,
                wx: x * TILE_SIZE + 24,
                wy: y * TILE_SIZE - 17,
                ph: x * 3.7 + y
              };
              s.lights.push(c);
              s.candles.push(c);
            }
          }
        }
      }
      for (var k = 0; k < s.lights.length; k++) addReach(s.lights[k], map);
      scenery = s;
      return s;
    }

    function buildGeometry(e, c0, r0, lights) {
      var map = e.state.map;
      var w = map.width;
      var h = map.height;
      var st = e.state;
      var step = grid.step;
      var gw = grid.gw;
      var gh = grid.gh;
      var doorKey = st.isTutorial && st.tutorial ? st.tutorial.stepIndex : 0;
      var key = [e.areaId, st.floor, st.seed, st.turns, st.player.x, st.player.y, c0, r0, lights.length, step, gw, gh, doorKey].join('|');
      if (geo.key === key && geo.map === map) return;
      geo.key = key;
      geo.map = map;
      var n = gw * gh;
      if (!geo.edge || geo.edge.length !== n) {
        geo.edge = new Float32Array(n);
        geo.sight = new Float32Array(n);
        geo.wx = new Float32Array(n);
        geo.wy = new Float32Array(n);
      }
      geo.lights = [];
      var TI = NS.MapGen.TILE;

      function tileIdx(x, y) {
        return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
      }
      function known(x, y) {
        var idx = tileIdx(x, y);
        return idx >= 0 && (st.visible[idx] === 1 || map.explored[idx] === 1);
      }
      function wall(x, y) {
        var idx = tileIdx(x, y);
        return idx < 0 || map.tiles[idx] === TI.WALL;
      }
      function soft(gridArr, tx, ty, sx, sy, wx, wy) {
        var ownIdx = tileIdx(tx, ty);
        var own = ownIdx >= 0 && gridArr[ownIdx] ? 1 : 0;
        var ownWall = wall(tx, ty);
        function v(x, y) {
          var idx = tileIdx(x, y);
          return idx < 0 || (!ownWall && wall(x, y)) ? own : gridArr[idx] ? 1 : 0;
        }
        var a = own * (1 - wx) + v(tx + sx, ty) * wx;
        var b = v(tx, ty + sy) * (1 - wx) + v(tx + sx, ty + sy) * wx;
        return a * (1 - wy) + b * wy;
      }

      for (var li = 0; li < lights.length; li++) {
        var L0 = lights[li];
        if (L0.tx > c0 - 6 && L0.tx < c0 + grid.cols + 6 && L0.ty > r0 - 6 && L0.ty < r0 + grid.rows + 6) {
          geo.lights.push({ l: L0, f: new Float32Array(n) });
        }
      }

      for (var py = 0, o = 0; py < gh; py++) {
        var ty = r0 + Math.floor(py / step);
        var fy = ((py % step) + 0.5) / step;
        var sy = fy < 0.5 ? -1 : 1;
        var ey = Math.min(fy, 1 - fy);
        for (var px = 0; px < gw; px++, o++) {
          var tx = c0 + Math.floor(px / step);
          var fx = ((px % step) + 0.5) / step;
          var sx = fx < 0.5 ? -1 : 1;
          var ex = Math.min(fx, 1 - fx);
          var X = (geo.wx[o] = tx + fx);
          var Y = (geo.wy[o] = ty + fy);
          if (!known(tx, ty)) {
            geo.edge[o] = 0;
            geo.sight[o] = 0;
            continue;
          }
          var ed = 1;
          if (!known(tx + sx, ty)) ed = Math.min(ed, ex);
          if (!known(tx, ty + sy)) ed = Math.min(ed, ey);
          if (!known(tx + sx, ty + sy)) ed = Math.min(ed, Math.sqrt(ex * ex + ey * ey));
          geo.edge[o] = smooth((ed - 0.06) / 0.4);
          geo.sight[o] = smooth(soft(st.visible, tx, ty, sx, sy, 0.5 - ex, 0.5 - ey));
          for (var i = 0; i < geo.lights.length; i++) {
            var L = geo.lights[i].l;
            var dx = X - L.wx / TILE_SIZE;
            var dy = (Y - L.wy / TILE_SIZE - (L.kind === 'torch' ? 0.5 : 0)) * 1.12;
            var q = 1 - (dx * dx + dy * dy) / (L.def.r * L.def.r);
            geo.lights[i].f[o] = q > 0 ? q * q * smooth(soft(L.seen, tx, ty, sx, sy, 0.5 - ex, 0.5 - ey)) : 0;
          }
        }
      }
    }

    function dynamicLights(e) {
      var out = [];
      var cones = (e.effects && e.effects.cones) || [];
      for (var ci = 0; ci < cones.length; ci++) {
        var c = cones[ci];
        var age = (e.now - c.start) / c.duration;
        if (age < 0 || age >= 1) continue;
        var k = Math.sin(Math.min(1, age * 1.4 + 0.15) * Math.PI);
        out.push({ x: c.originX + 0.5 + (c.dx || 0) * 1.4, y: c.originY + 0.5 + (c.dy || 0) * 1.4, r: 6, rgb: FIRE.rgb, k: k });
      }
      var monsters = (e.state.map && e.state.map.monsters) || [];
      for (var mi = 0; mi < monsters.length; mi++) {
        var m = monsters[mi];
        if (m.hp <= 0) continue;
        if (m.burnTurns > 0) {
          out.push({ x: m.x + 0.5, y: m.y + 0.5, r: 3, rgb: FIRE.rgb, k: 0.75 * flick(e.now, m.x * 3 + m.y, e.reduced) });
        } else if (m.kind === 'smith' && !(NS.Smith && NS.Smith.isSmithCooled(m))) {
          out.push({ x: m.x + 1, y: m.y + 1, r: FORGE.r, rgb: FORGE.rgb, k: 0.52 * flick(e.now, 2.3, e.reduced) });
        }
      }
      var maxFires = e.lightMode ? 6 : 10;
      var fires = e.fires || [];
      for (var fi = 0; fi < fires.length && fi < maxFires; fi++) {
        var f = fires[fi];
        out.push({ x: f.x + 0.5, y: f.y + 0.5, r: 3.4, rgb: FIRE.rgb, k: 0.55 * flick(e.now, f.x * 5 + f.y, e.reduced) });
      }
      if (!e.reduced) {
        dyn = dyn.filter(function (d) { return e.now - d.t < d.ms; });
        for (var di = 0; di < dyn.length; di++) {
          var d = dyn[di];
          var a = (e.now - d.t) / d.ms;
          if (a >= 0) out.push({ x: d.x, y: d.y, r: d.r, rgb: d.rgb, k: d.k * (1 - a) * (1 - a) });
        }
      } else {
        dyn = [];
      }
      return out;
    }

    function fillWarned(state, c0, r0) {
      warned.fill(0);
      var list = collectWarnedTiles(state);
      for (var i = 0; i < list.length; i++) {
        var c = list[i].x - c0;
        var r = list[i].y - r0;
        if (c >= 0 && r >= 0 && c < grid.cols && r < grid.rows) {
          warned[r * grid.cols + c] = 1;
        }
      }
    }

    function paintLight(ctx, e) {
      var st = e.state;
      var A = AREAS[e.areaId] || AREAS.bog_ruins;
      var step = e.lightMode ? 2 : 6;
      ensureGrid(e.viewW, e.viewH, step);
      var gw = grid.gw;
      var gh = grid.gh;
      var cols = grid.cols;
      var rows = grid.rows;
      var low = ensureCanvas('low', gw, gh, true);
      if (!low) return false;
      var high = e.lightMode ? null : ensureCanvas('high', gw, gh, true);

      var c0 = Math.floor(e.camX / TILE_SIZE) - 1;
      var r0 = Math.floor(e.camY / TILE_SIZE) - 1;
      buildGeometry(e, c0, r0, scenery.lights);
      fillWarned(st, c0, r0);

      var ds = dynamicLights(e);
      var pxRounded = Math.round(e.playerX);
      var pyRounded = Math.round(e.playerY);
      var cacheKey = [geo.key, pxRounded, pyRounded, ds.length, e.lightMode ? 1 : 0, e.reduced ? 1 : 0].join('|');
      var refreshMs = e.reduced ? 1e9 : e.lightMode ? 80 : 0;
      var needCompute =
        lightCache.key !== cacheKey ||
        ds.length > 0 ||
        lightCache.time < 0 ||
        e.now < lightCache.time ||
        (refreshMs === 0 && !e.reduced) ||
        e.now - lightCache.time >= refreshMs;

      if (needCompute) {
        lightCache.key = cacheKey;
        lightCache.time = e.now;
        var a = low.d.data;
        var b = high ? high.d.data : null;
        var pf = flick(e.now, 0.4, e.reduced);
        var pr = (e.visionRadius + 1.4) * A.reach * (0.985 + 0.015 * pf);
        var ppx = e.playerX / TILE_SIZE + 0.5;
        var ppy = e.playerY / TILE_SIZE + 0.45;
        var ls = [];
        for (var gi = 0; gi < geo.lights.length; gi++) {
          var g0 = geo.lights[gi];
          var lk =
            g0.l.kind === 'lantern' || g0.l.kind === 'shroom'
              ? 1 + (flick(e.now * 0.35, g0.l.ph, e.reduced) - 1) * 0.8
              : flick(e.now, g0.l.ph, e.reduced);
          ls.push({ f: g0.f, r: g0.l.def.rgb[0] * lk, g: g0.l.def.rgb[1] * lk, b: g0.l.def.rgb[2] * lk });
        }
        lum.fill(0);
        var invStepSq = 1 / (step * step);
        var boost = e.lightMode ? 1.07 : 1;
        for (var o = 0, p = 0; o < gw * gh; o++, p += 4) {
          a[p + 3] = 255;
          if (b) b[p + 3] = 255;
          var ed = geo.edge[o];
          if (ed === 0) {
            a[p] = a[p + 1] = a[p + 2] = 0;
            if (b) b[p] = b[p + 1] = b[p + 2] = 128;
            continue;
          }
          var s = geo.sight[o];
          var X = geo.wx[o];
          var Y = geo.wy[o];
          var dx = X - ppx;
          var dy = Y - ppy;
          var q = 1 - (dx * dx + dy * dy) / (pr * pr);
          var k = q > 0 ? q * q * pf : 0;
          var R = A.vis[0] + A.player[0] * k;
          var G = A.vis[1] + A.player[1] * k;
          var B = A.vis[2] + A.player[2] * k;
          for (var i = 0; i < ls.length; i++) {
            var f = ls[i].f[o];
            if (f > 0) {
              R += ls[i].r * f;
              G += ls[i].g * f;
              B += ls[i].b * f;
            }
          }
          for (var j = 0; j < ds.length; j++) {
            var D = ds[j];
            var ex = X - D.x;
            var ey = Y - D.y;
            var z = 1 - (ex * ex + ey * ey) / (D.r * D.r);
            if (z > 0) {
              z *= z * D.k;
              R += D.rgb[0] * z;
              G += D.rgb[1] * z;
              B += D.rgb[2] * z;
            }
          }
          R = (A.exp[0] * (1 - s) + R * s) * ed;
          G = (A.exp[1] * (1 - s) + G * s) * ed;
          B = (A.exp[2] * (1 - s) + B * s) * ed;
          var ti = Math.floor(Math.floor(o / gw) / step) * cols + Math.floor((o % gw) / step);
          if (warned[ti]) {
            var gy = clamp((R + G + B) / 3, 0.3, 0.72) * 0.68;
            R = gy * 1.06;
            G = gy * 0.95;
            B = gy * 0.84;
          }
          a[p] = R * boost * 255;
          a[p + 1] = G * boost * 255;
          a[p + 2] = B * boost * 255;
          if (b) {
            b[p] = 128 + Math.max(0, R - 1) * 84;
            b[p + 1] = 128 + Math.max(0, G - 1) * 84;
            b[p + 2] = 128 + Math.max(0, B - 1) * 84;
          }
          lum[ti] += (R * 0.4 + G * 0.45 + B * 0.15) * invStepSq;
        }
        low.g.putImageData(low.d, 0, 0);
        if (high) high.g.putImageData(high.d, 0, 0);
      }

      var x0 = c0 * TILE_SIZE - e.camX;
      var y0 = r0 * TILE_SIZE - e.camY;
      e.c0 = c0;
      e.r0 = r0;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(low.c, x0, y0, cols * TILE_SIZE, rows * TILE_SIZE);
      if (high) {
        ctx.globalCompositeOperation = 'overlay';
        ctx.drawImage(high.c, x0, y0, cols * TILE_SIZE, rows * TILE_SIZE);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgb(5,7,12)';
      ctx.fillRect(0, 0, e.viewW, e.viewH);
      ctx.restore();
      return true;
    }

    function glowSprite(name, rgb) {
      if (!cvs[name]) {
        var entry = ensureCanvas(name, 128, 128, false);
        if (!entry) return null;
        var g = entry.g;
        var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (var i = 0; i <= 8; i++) {
          gr.addColorStop(i / 8, 'rgba(' + rgb + ',' + Math.pow(1 - i / 8, 2.4).toFixed(3) + ')');
        }
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
      }
      return cvs[name] ? cvs[name].c : null;
    }

    function inSight(e, tx, ty) {
      var m = e.state.map;
      return tx >= 0 && ty >= 0 && tx < m.width && ty < m.height && e.state.visible[ty * m.width + tx] === 1;
    }

    function inSeen(e, tx, ty) {
      var m = e.state.map;
      if (tx < 0 || ty < 0 || tx >= m.width || ty >= m.height) return 0;
      var idx = ty * m.width + tx;
      if (e.state.visible[idx] === 1) return 2;
      if (m.explored[idx] === 1) return 1;
      return 0;
    }

    function drawCandles(ctx, e, flames) {
      var list = scenery.candles;
      for (var ci = 0; ci < list.length; ci++) {
        var c = list[ci];
        var idx = c.oy * e.state.map.width + c.ox;
        var vis = e.state.visible[idx] === 1;
        if (!vis && !e.state.map.explored[idx]) continue;
        var x = c.wx - e.camX;
        var y = c.wy - e.camY;
        if (x < -40 || x > e.viewW + 40 || y < -40 || y > e.viewH + 40) continue;
        if (!flames) {
          ctx.fillStyle = '#3a3027';
          ctx.fillRect(x - 12, y + 9, 24, 4);
          ctx.fillStyle = '#5e4f40';
          ctx.fillRect(x - 12, y + 9, 24, 1.2);
        }
        var sticks = [[-7, 9, 7], [0, 9, 11], [7, 9, 5]];
        for (var n = 0; n < sticks.length; n++) {
          var k = sticks[n];
          var bx = x + k[0];
          var by = y + k[1];
          if (!flames) {
            ctx.fillStyle = '#b9a98b';
            ctx.fillRect(bx - 2, by - k[2], 4, k[2]);
            ctx.fillStyle = '#7d6c55';
            ctx.fillRect(bx + 1, by - k[2], 1, k[2]);
            ctx.fillStyle = 'rgba(185,169,139,0.55)';
            ctx.fillRect(bx - 3.5, by - 1, 7, 2);
          } else if (vis) {
            var f = e.reduced ? 0 : Math.sin(e.now * 0.013 + c.ph + n * 2) * 0.7;
            ctx.fillStyle = '#ffb14a';
            ctx.beginPath();
            ctx.ellipse(bx + f * 0.5, by - k[2] - 3, 1.6, 3.4 + f * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff3c4';
            ctx.beginPath();
            ctx.ellipse(bx + f * 0.3, by - k[2] - 2.2, 0.8, 1.8, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    function drawFlames(ctx, e) {
      var gwarm = glowSprite('gwarm', '255,150,58');
      var ggreen = glowSprite('ggreen', '110,240,150');
      var ghot = glowSprite('ghot', '255,226,160');
      if (!gwarm || !ggreen || !ghot) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var list = scenery.lights;
      for (var i = 0; i < list.length; i++) {
        var l = list[i];
        if (!inSight(e, l.ox === undefined ? l.tx : l.ox, l.oy === undefined ? l.ty : l.oy)) continue;
        var x = l.wx - e.camX;
        var y = l.wy - e.camY;
        if (x < -90 || x > e.viewW + 90 || y < -90 || y > e.viewH + 90) continue;
        var f = flick(e.now, l.ph, e.reduced);
        var warm = l.kind === 'torch' || l.kind === 'candle';
        var img = warm ? gwarm : ggreen;
        var r = (l.kind === 'torch' ? 62 : l.kind === 'lantern' ? 48 : 26) * f;
        ctx.globalAlpha = (l.kind === 'torch' ? 0.5 : l.kind === 'lantern' ? 0.5 : l.kind === 'candle' ? 0.42 : 0.22) * f;
        ctx.drawImage(img, x - r, y - r - 3, r * 2, r * 2);
        if (l.kind === 'torch') {
          ctx.globalAlpha = 0.85 * f;
          ctx.drawImage(ghot, x - 13, y - 18, 26, 26);
        }
      }
      ctx.restore();
    }

    function noiseCloud() {
      if (cvs.fog) return cvs.fog.c;
      var fw = 384;
      var fh = 192;
      var k = ensureCanvas('fog', fw, fh, true);
      if (!k) return null;
      var d = k.d.data;
      function layer(x, y, n) {
        var m = n / 2;
        var X = (x / fw) * n;
        var Y = (y / fh) * m;
        var x0 = Math.floor(X);
        var y0 = Math.floor(Y);
        var u = smooth(X - x0);
        var v = smooth(Y - y0);
        function g(i, j) {
          return h01((i % n) * 17 + (j % m) * 131 + n);
        }
        return (g(x0, y0) * (1 - u) + g(x0 + 1, y0) * u) * (1 - v) + (g(x0, y0 + 1) * (1 - u) + g(x0 + 1, y0 + 1) * u) * v;
      }
      for (var y = 0; y < fh; y++) {
        for (var x = 0; x < fw; x++) {
          var n = layer(x, y, 6) * 0.55 + layer(x, y, 14) * 0.3 + layer(x, y, 32) * 0.15;
          var o = (y * fw + x) * 4;
          d[o] = 178;
          d[o + 1] = 204;
          d[o + 2] = 196;
          d[o + 3] = 255 * smooth((n - 0.36) / 0.42);
        }
      }
      k.g.putImageData(k.d, 0, 0);
      return k.c;
    }

    function fogHoleSprite() {
      if (cvs.fogHole) return cvs.fogHole.c;
      var entry = ensureCanvas('fogHole', 64, 64, false);
      if (!entry) return null;
      var g = entry.g;
      var gr = g.createRadialGradient(32, 32, 8, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(0.6, 'rgba(0,0,0,0.85)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      return entry.c;
    }

    // Thinner marsh fog, drawn into a half-res buffer and punched cleanly off tiles that matter
    // (player, monsters, items, stairs, posts, troughs, gas, fire, warnings) before lighting.
    function drawMarshFog(ctx, e) {
      if (e.lightMode || e.areaId !== 'drowned_marsh') return;
      var img = noiseCloud();
      var hole = fogHoleSprite();
      if (!img || !hole) return;
      var fw = Math.max(1, Math.ceil(e.viewW * 0.5));
      var fh = Math.max(1, Math.ceil(e.viewH * 0.5));
      var buf = ensureCanvas('fogBuf', fw, fh, false);
      if (!buf) return;
      var g = buf.g;
      g.save();
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, fw, fh);
      g.scale(0.5, 0.5);
      var t = e.reduced ? 0 : e.now;
      var layers = [
        [1, 0.010, 0.20, 1.35],
        [0.7, -0.006, 0.12, 0.9]
      ];
      for (var li = 0; li < layers.length; li++) {
        var l = layers[li];
        var w = 768 * l[3];
        var h = 384 * l[3];
        var ox = (((t * l[1] - e.camX * l[0]) % w) + w) % w - w;
        var oy = (((-e.camY * l[0]) % h) + h) % h - h;
        g.globalAlpha = l[2];
        for (var x = ox; x < e.viewW; x += w) {
          for (var y = oy; y < e.viewH; y += h) {
            g.drawImage(img, x, y, w, h);
          }
        }
      }

      // Punch fog off every tile that matters so visibility never softens on gameplay elements
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = 1;
      function clearTile(tx, ty, radiusPx) {
        var cx = tx * TILE_SIZE - e.camX + 24;
        var cy = ty * TILE_SIZE - e.camY + 24;
        if (cx < -radiusPx || cx > e.viewW + radiusPx || cy < -radiusPx || cy > e.viewH + radiusPx) return;
        g.drawImage(hole, cx - radiusPx, cy - radiusPx, radiusPx * 2, radiusPx * 2);
      }

      var st = e.state;
      var map = st.map;
      var TI = NS.MapGen.TILE;
      clearTile(st.player.x, st.player.y, 68);

      var monsters = map.monsters || [];
      for (var mi = 0; mi < monsters.length; mi++) {
        var m = monsters[mi];
        if (m.hp <= 0) continue;
        var sz = NS.MapGen.getMonsterSize(m);
        clearTile(m.x + (sz - 1) * 0.5, m.y + (sz - 1) * 0.5, sz > 1 ? 82 : 54);
      }
      var items = map.items || [];
      for (var ii = 0; ii < items.length; ii++) clearTile(items[ii].x, items[ii].y, 44);

      if (map.stairsPos) clearTile(map.stairsPos.x, map.stairsPos.y, 48);

      var startCol = Math.max(0, Math.floor(e.camX / TILE_SIZE) - 1);
      var endCol = Math.min(map.width - 1, Math.floor((e.camX + e.viewW) / TILE_SIZE) + 1);
      var startRow = Math.max(0, Math.floor(e.camY / TILE_SIZE) - 1);
      var endRow = Math.min(map.height - 1, Math.floor((e.camY + e.viewH) / TILE_SIZE) + 1);
      for (var ry = startRow; ry <= endRow; ry++) {
        for (var rx = startCol; rx <= endCol; rx++) {
          var idx = ry * map.width + rx;
          if ((map.gas && map.gas[idx] === 1) || map.tiles[idx] === TI.POST || map.tiles[idx] === TI.STAIRS) {
            clearTile(rx, ry, 48);
          }
        }
      }
      var warnList = collectWarnedTiles(st);
      for (var wi = 0; wi < warnList.length; wi++) {
        clearTile(warnList[wi].x, warnList[wi].y, 50);
      }
      g.restore();

      ctx.save();
      ctx.drawImage(buf.c, 0, 0, e.viewW, e.viewH);
      ctx.restore();
    }

    // Crisp dry-grass perimeter drawn after lighting in Ash Forest so edges are at least as clear as v28.
    // Cached per (map, turns, cam, view) so Bezier outlines are never re-stroked on idle frames.
    function drawDryGrassEdges(ctx, e) {
      if (e.areaId !== 'ash_forest' || !e.grassShape || !e.grassShape.loops || e.grassShape.loops.length === 0) return;
      var seen = e.seenTiles || [];
      if (seen.length === 0) return;
      var Shoreline = NS.Shoreline;
      if (!Shoreline) return;

      var buf = ensureCanvas('grassEdge', e.viewW, e.viewH, false);
      if (!buf) return;
      var st = e.state;
      var gKey = [st.floor, st.turns, st.player.x, st.player.y, Math.round(e.camX), Math.round(e.camY), e.viewW, e.viewH, e.grassShape.loops.length].join('|');
      if (grassCache.key !== gKey || grassCache.map !== st.map) {
        grassCache.key = gKey;
        grassCache.map = st.map;
        var g = buf.g;
        g.clearRect(0, 0, e.viewW, e.viewH);
        var map = st.map;
        var mw = map.width;
        var mh = map.height;
        function isKnownTile(tx, ty) {
          if (tx < 0 || ty < 0 || tx >= mw || ty >= mh) return false;
          var idx = ty * mw + tx;
          return st.visible[idx] === 1 || map.explored[idx] === 1;
        }
        [false, true].forEach(function (dim) {
          var part = [];
          for (var i = 0; i < seen.length; i++) {
            if (seen[i].dim === dim) part.push(seen[i]);
          }
          if (part.length === 0) return;
          g.save();
          g.beginPath();
          for (var j = 0; j < part.length; j++) {
            var pt = part[j];
            var insL = isKnownTile(pt.x - 1, pt.y) ? 0 : 10;
            var insR = isKnownTile(pt.x + 1, pt.y) ? 0 : 10;
            var insT = isKnownTile(pt.x, pt.y - 1) ? 0 : 10;
            var insB = isKnownTile(pt.x, pt.y + 1) ? 0 : 10;
            g.rect(pt.px + insL, pt.py + insT, TILE_SIZE - insL - insR, TILE_SIZE - insT - insB);
          }
          g.clip();
          g.translate(-e.camX, -e.camY);
          g.lineJoin = 'round';
          if (!dim) {
            g.strokeStyle = 'rgba(16, 12, 8, 0.44)';
            g.lineWidth = 5;
            Shoreline.stroke(g, e.grassShape);
            g.strokeStyle = 'rgba(214, 188, 118, 0.52)';
            g.lineWidth = 2.4;
            Shoreline.stroke(g, e.grassShape);
          } else {
            g.strokeStyle = 'rgba(126, 122, 96, 0.34)';
            g.lineWidth = 2;
            Shoreline.stroke(g, e.grassShape);
          }
          g.restore();
        });
      }
      ctx.drawImage(buf.c, 0, 0, e.viewW, e.viewH);
    }

    // Bright pulsing corners on aimed tiles; game's own dashed line and damage tag sit on top.
    function drawAims(ctx, e) {
      var aims = e.state.pendingAims || [];
      if (aims.length === 0) return;
      var pulse = e.reduced ? 0.72 : 0.5 + 0.5 * Math.sin(e.now * 0.0085);
      ctx.save();
      for (var ai = 0; ai < aims.length; ai++) {
        var a = aims[ai];
        var preview = NS.Engine && NS.Engine.getAimPreview ? NS.Engine.getAimPreview(e.state, a) : null;
        var tiles = preview ? preview.tiles : a.tiles || [];
        var rgb = AIM_COLORS[a.kind] || '255,190,48';
        for (var ti = 0; ti < tiles.length; ti++) {
          var t = tiles[ti];
          if (!inSight(e, t.x, t.y)) continue;
          var x = t.x * TILE_SIZE - e.camX;
          var y = t.y * TILE_SIZE - e.camY;
          ctx.fillStyle = 'rgba(' + rgb + ',' + (0.14 + 0.09 * pulse).toFixed(2) + ')';
          ctx.fillRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.64 + 0.30 * pulse).toFixed(2) + ')';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          var corners = [[4, 4, 1, 1], [44, 4, -1, 1], [4, 44, 1, -1], [44, 44, -1, -1]];
          for (var c = 0; c < 4; c++) {
            var cc = corners[c];
            ctx.moveTo(x + cc[0] + cc[2] * 11, y + cc[1]);
            ctx.lineTo(x + cc[0], y + cc[1]);
            ctx.lineTo(x + cc[0], y + cc[1] + cc[3] * 11);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function ground(ctx, e) {
      env = e;
      getScenery(e.state);
      var ruins = e.areaId === 'bog_ruins';
      if (ruins) {
        drawCandles(ctx, e, false);
      } else {
        drawMarshFog(ctx, e);
      }
      var lit = paintLight(ctx, e);
      if (lit) {
        drawFlames(ctx, e);
        if (ruins) drawCandles(ctx, e, true);
        if (e.areaId === 'ash_forest') drawDryGrassEdges(ctx, e);
      }
      drawAims(ctx, e);
      return lit;
    }

    // ---------- creatures in the light ----------
    function lumAt(wx, wy) {
      if (!env || env.c0 === undefined || !lum) return 1;
      var c = Math.floor(wx / TILE_SIZE) - env.c0;
      var r = Math.floor((wy - 4) / TILE_SIZE) - env.r0;
      return c < 0 || r < 0 || c >= grid.cols || r >= grid.rows ? 1 : lum[r * grid.cols + c];
    }

    function entityShade(wx, wy) {
      if (!env || env.lightMode) return 0;
      return clamp(0.34 - lumAt(wx, wy) * 0.42, 0, 0.20);
    }

    function castShadow(ctx, fx, fy, camX, camY, size) {
      if (!env || env.lightMode || !ctx || typeof ctx.createLinearGradient !== 'function') return;
      var best = null;
      var bk = 0.05;
      var mapW = env.state.map.width;
      var ftx = Math.floor(fx / TILE_SIZE);
      var fty = Math.floor(fy / TILE_SIZE);
      var fIdx = fty * mapW + ftx;
      function test(x, y, r, k) {
        var dx = fx - x;
        var dy = fy - y;
        var d = Math.sqrt(dx * dx + dy * dy);
        var v = k * Math.pow(Math.max(0, 1 - d / (r * TILE_SIZE)), 1.5);
        if (v > bk && d > 10) {
          bk = v;
          best = [dx / d, dy / d, d];
        }
      }
      var gLights = geo.lights || [];
      for (var i = 0; i < gLights.length; i++) {
        var l = gLights[i].l;
        if (l.kind !== 'shroom' && fIdx >= 0 && l.seen[fIdx]) {
          test(l.wx, l.wy + 20, l.def.r, l.kind === 'torch' ? 1.2 : 0.7);
        }
      }
      test(env.playerX + 24, env.playerY + 40, 6, 0.8);
      if (!best) return;
      var len = (15 + Math.min(20, best[2] * 0.1)) * size;
      ctx.save();
      ctx.translate(fx - camX, fy - camY);
      ctx.rotate(Math.atan2(best[1] * 0.75, best[0]));
      var gr = ctx.createLinearGradient(0, 0, len * 2, 0);
      gr.addColorStop(0, 'rgba(0,0,0,' + Math.min(0.55, 0.28 + bk * 0.5).toFixed(2) + ')');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(len * 0.85, 0, len, 7.5 * size, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---------- hits ----------
    function onEvent(ev, now, state, reduced, lightMode) {
      if (ev.type === 'descend') {
        sparks = [];
        bursts = [];
        dyn = [];
        return;
      }
      if (ev.type !== 'monster_hit' && ev.type !== 'player_hit') return;
      if (reduced || ev.kind === 'toxic') return;
      var delay = ev.flightTiles > 0 ? Math.min(160, ev.flightTiles * 25) : 70;
      var heavy = isHeavy(ev, state);
      var sz = ev.size || 1;
      var x = ev.x * TILE_SIZE + sz * 24;
      var y = ev.y * TILE_SIZE + sz * 24 - 4;
      var fx = typeof ev.fromX === 'number' ? x - (ev.fromX * TILE_SIZE + 24) : 1;
      var fy = typeof ev.fromY === 'number' ? y - (ev.fromY * TILE_SIZE + 24) : 0;
      var ang = Math.atan2(fy, fx);
      var mine = ev.type === 'monster_hit';

      // Toned down: contact star + impact ring ONLY on heavy blows!
      if (heavy) {
        bursts.push({
          x: x - Math.cos(ang) * 8,
          y: y - Math.sin(ang) * 8,
          a: ang,
          t: now + delay,
          ms: 230,
          r: 27,
          mine: mine
        });
      }
      dyn.push({
        x: x / TILE_SIZE,
        y: y / TILE_SIZE,
        r: heavy ? 3.4 : 2.1,
        rgb: mine ? [1, 0.8, 0.5] : [1, 0.3, 0.18],
        k: heavy ? 0.88 : 0.42,
        t: now + delay,
        ms: heavy ? 250 : 150
      });
      var sparkCount = heavy ? (lightMode ? 8 : 14) : (lightMode ? 3 : 5);
      for (var i = 0; i < sparkCount; i++) {
        var a = ang + vrnd(-0.75, 0.75);
        var v = vrnd(60, heavy ? 225 : 140);
        sparks.push({
          x: x,
          y: y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 30,
          g: 260,
          t: now + delay,
          ms: vrnd(170, heavy ? 440 : 290),
          s: vrnd(1.2, 2.3),
          c: mine ? (i % 2 ? '255,214,140' : '255,244,214') : (i % 2 ? '255,92,70' : '200,40,34')
        });
      }
    }

    function drawNumber(ctx, flt, label, now, camX, camY, font, viewW, viewH, state) {
      if (flt.kind !== 'monster_hit' && flt.kind !== 'player_hit') return false;
      var still = env && env.reduced;
      var t = now - flt.start;
      var u = t / flt.duration;
      var heavy = isHeavy({ type: flt.kind, amount: flt.amount }, state);
      var weak = flt.kind === 'monster_hit' && !flt.effective;
      var size = weak ? 15 : 17 + clamp((flt.amount - 5) * 0.45, 0, 8) + (heavy ? 2 : 0);
      var pop = still ? 1 : t < 70 ? 0.6 + (t / 70) * 0.95 : t < 190 ? 1.55 - ((t - 70) / 120) * 0.55 : 1;
      var side = env ? clamp(flt.x * TILE_SIZE - env.playerX, -1, 1) : 0;
      var x = flt.x * TILE_SIZE - camX + 24 + side * 20;
      var y = flt.y * TILE_SIZE - camY - 12 - (still ? 0 : 24 * (1 - Math.pow(1 - u, 3)));
      ctx.save();
      ctx.globalAlpha = clamp((1 - u) * 2.4, 0, 1);
      ctx.font = '900 ' + Math.round(size) + 'px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      var hw = (ctx.measureText(label).width * pop) / 2;
      ctx.translate(clamp(x, hw + 8, viewW - hw - 8), clamp(y, 18, viewH - 14));
      ctx.scale(pop, pop);
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(8,5,4,0.94)';
      ctx.strokeText(label, 0, 1);
      ctx.fillStyle =
        !still && t < 60
          ? '#ffffff'
          : weak
            ? '#b9b2a6'
            : flt.kind === 'player_hit'
              ? flt.color
              : heavy
                ? '#ffb03a'
                : '#fff1cc';
      ctx.fillText(label, 0, 0);
      ctx.restore();
      return true;
    }

    // Bodies crumble to grey ash from the top down, leaving a brief fading pile.
    function drawAshDeath(ctx, ent, camX, camY, now, scale) {
      var c = ent.corpse;
      var S = NS.Sprites;
      if (!env || env.reduced || !S || !canDrawOffscreen()) return false;
      var cellSize = env.lightMode ? (c.isBoss ? 8 : 6) : (c.isBoss ? 5 : 3);
      if (!c.ash) {
        var sel = S.selectMonsterSprite(c.kind, { enraged: c.phase === 2 });
        var m = sel && sel.name ? S.getSpriteMetrics(sel.name) : null;
        var src = m && S.getScaledSprite(sel.name, m.drawW, m.drawH, scale, ent.facing < 0);
        if (!src) return false;
        var g = document.createElement('canvas');
        g.width = src.width;
        g.height = src.height;
        var gc = g.getContext('2d');
        if (!gc) return false;
        gc.drawImage(src, 0, 0);
        gc.globalCompositeOperation = 'source-atop';
        gc.fillStyle = 'rgba(126,120,113,0.8)';
        gc.fillRect(0, 0, g.width, g.height);
        var cells = [];
        var nx = Math.ceil(m.drawW / cellSize);
        var ny = Math.ceil(m.drawH / cellSize);
        for (var j = 0; j < ny; j++) {
          for (var i = 0; i < nx; i++) {
            cells.push({
              i: i,
              j: j,
              at: 0.14 + (j / ny) * 0.4 + vrnd(0, 0.13),
              vx: c.knockDx * vrnd(4, 30) + vrnd(-7, 7),
              vy: vrnd(-26, -4),
              s: vrnd(0.75, 1.2)
            });
          }
        }
        c.ash = {
          src: src,
          grey: g,
          m: m,
          cell: cellSize,
          cells: cells,
          px: ent.facing < 0 ? m.drawW - m.footX : m.footX
        };
      }
      var A = c.ash;
      var m2 = A.m;
      var cell = A.cell;
      var u = (now - c.start) / c.duration;
      var k = c.pack ? 0.8 : 1;
      var grey = smooth(u / 0.2);
      var ms = c.duration;
      var pileScale = (c.isBoss ? 1.85 : 1) * k;

      ctx.save();
      ctx.translate(ent.footX - camX, ent.footY - camY);
      ctx.globalAlpha = smooth((u - 0.3) / 0.25) * smooth((1 - u) / 0.22) * 0.85;
      ctx.fillStyle = '#4d4945';
      ctx.beginPath();
      ctx.ellipse(c.knockDx * 3, 0, 15 * pileScale, 4.6 * pileScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7d766e';
      ctx.beginPath();
      ctx.ellipse(c.knockDx * 3 - 1, -1.8, 10 * pileScale, 2.9 * pileScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.scale(k, k);

      var q = A.src.width / m2.drawW;
      var white = u < 0.07;
      for (var ci = 0; ci < A.cells.length; ci++) {
        var p = A.cells[ci];
        var x = p.i * cell - A.px;
        var y = p.j * cell - m2.footY;
        var w = cell;
        var over = ((u - p.at) * ms) / 1000;
        var sx = p.i * cell * q;
        var sy = p.j * cell * q;
        var sw = Math.min(cell * q, A.src.width - sx);
        var sh = Math.min(cell * q, A.src.height - sy);
        if (sw <= 0 || sh <= 0) continue;
        if (over <= 0) {
          if (grey < 1) {
            ctx.globalAlpha = 1;
            ctx.drawImage(A.src, sx, sy, sw, sh, x, y, sw / q, sh / q);
          }
          ctx.globalAlpha = grey;
          ctx.drawImage(A.grey, sx, sy, sw, sh, x, y, sw / q, sh / q);
          continue;
        }
        var life = over / 0.5;
        if (life >= 1) continue;
        ctx.globalAlpha = 1 - life * life;
        w = cell * p.s * (1 - life * 0.5);
        ctx.drawImage(A.grey, sx, sy, sw, sh, x + p.vx * over, Math.min(-1, y + p.vy * over + 95 * over * over), w, w);
      }
      if (white) {
        ctx.globalAlpha = 0.9 * (1 - u / 0.07);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(A.src, -A.px, -m2.footY, m2.drawW, m2.drawH);
        ctx.drawImage(A.src, -A.px, -m2.footY, m2.drawW, m2.drawH);
      }
      ctx.restore();

      if (!c.embers) {
        c.embers = true;
        var eCount = env.lightMode ? (c.isBoss ? 12 : 6) : (c.isBoss ? 22 : 12);
        for (var e = 0; e < eCount; e++) {
          sparks.push({
            x: ent.footX + vrnd(-12, 12) * pileScale,
            y: ent.footY - vrnd(6, 40) * pileScale,
            vx: c.knockDx * vrnd(2, 20),
            vy: vrnd(-34, -12),
            g: -8,
            t: c.start + vrnd(180, 650),
            ms: vrnd(400, 800),
            s: vrnd(1, 1.9),
            c: e % 3 ? '255,140,52' : '255,214,130'
          });
        }
      }
      return true;
    }

    function drawBursts(ctx, camX, camY, now) {
      bursts = bursts.filter(function (b) { return now - b.t < b.ms; });
      for (var bi = 0; bi < bursts.length; bi++) {
        var b = bursts[bi];
        var u = (now - b.t) / b.ms;
        if (u < 0) continue;
        ctx.save();
        ctx.translate(b.x - camX, b.y - camY);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1 - u * u;
        ctx.fillStyle = b.mine ? '#fff0cf' : '#ff6a52';
        ctx.rotate(b.a);
        var r = b.r * (0.5 + 0.5 * Math.sqrt(u));
        var th = 5 * (1 - u);
        for (var i = 0; i < 4; i++) {
          var L = i % 2 ? r * 0.55 : r * 1.15;
          ctx.save();
          ctx.rotate(Math.PI * 0.62 + (i * Math.PI) / 2);
          ctx.beginPath();
          ctx.moveTo(0, -th);
          ctx.lineTo(L, 0);
          ctx.lineTo(0, th);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.strokeStyle = b.mine ? 'rgba(255,196,110,0.7)' : 'rgba(255,90,70,0.7)';
        ctx.lineWidth = 2.5 * (1 - u);
        ctx.beginPath();
        ctx.arc(0, 0, 8 + 26 * Math.sqrt(u), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawSparks(ctx, camX, camY, now) {
      sparks = sparks.filter(function (s) { return now - s.t < s.ms; });
      if (sparks.length > 220) sparks.splice(0, sparks.length - 220);
      if (sparks.length === 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < sparks.length; i++) {
        var s = sparks[i];
        var t = (now - s.t) / 1000;
        if (t < 0) continue;
        var a = 1 - (now - s.t) / s.ms;
        var x = s.x + s.vx * t - camX;
        var y = s.y + s.vy * t + s.g * t * t * 0.5 - camY;
        ctx.fillStyle = 'rgba(' + s.c + ',' + a.toFixed(2) + ')';
        ctx.fillRect(x - s.s / 2, y - s.s / 2, s.s, s.s);
      }
      ctx.restore();
    }

    // Rising torch embers (no player-floating embers!) + falling ash strictly on seen ground.
    function air(ctx, camX, camY, now) {
      var e = env;
      if (!e || e.reduced) {
        sparks = [];
        bursts = [];
        return;
      }
      var i, u, x, y;
      if (e.areaId === 'bog_ruins' && scenery && scenery.lights.length > 0) {
        var perTorch = e.lightMode ? 3 : 6;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (var li = 0; li < scenery.lights.length; li++) {
          var l = scenery.lights[li];
          if (l.kind !== 'torch' || !inSight(e, l.ox, l.oy)) continue;
          for (i = 0; i < perTorch; i++) {
            var per = 2400 + h01(i * 7 + l.ph) * 2200;
            var k = Math.floor((now + i * 911) / per);
            u = ((now + i * 911) % per) / per;
            var r = h01(k * 13 + i * 5 + l.ph);
            x = l.wx - camX + (r - 0.5) * 12 + Math.sin(u * 5 + r * 9) * 7 + u * (r - 0.4) * 50;
            y = l.wy - camY - 6 - u * (48 + r * 60);
            ctx.fillStyle =
              'rgba(255,' +
              Math.round(200 - u * 90) +
              ',' +
              Math.round(110 - u * 80) +
              ',' +
              (Math.sin(Math.min(1, u * 1.25) * Math.PI) * 0.9).toFixed(2) +
              ')';
            ctx.fillRect(x, y, 1.9 - u * 0.8, 1.9 - u * 0.8);
          }
        }
        ctx.restore();
      }
      if (e.areaId === 'ash_forest') {
        var ashCount = e.lightMode ? 32 : 76;
        var spanW = e.viewW + 20;
        var spanH = e.viewH + 20;
        for (i = 0; i < ashCount; i++) {
          var near = i % 3 === 0;
          var sp = near ? 0.03 : 0.017;
          var par = near ? 1.15 : 0.9;
          x = ((((h01(i) * 1000 + now * sp * 0.35 + Math.sin(now * 0.0008 + i) * 14 - camX * par) % spanW) + spanW) % spanW) - 10;
          y = ((((h01(i + 300) * 900 + now * sp - camY * par) % spanH) + spanH) % spanH) - 10;
          // No ash over unexplored ground!
          var seenState = inSeen(e, Math.floor((x + camX) / TILE_SIZE), Math.floor((y + camY) / TILE_SIZE));
          if (seenState === 0) continue;
          var gCol = 150 + Math.round(h01(i + 77) * 60);
          var sz = near ? 2.5 : 1.7;
          var alpha = (near ? 0.52 : 0.36) * (seenState === 1 ? 0.42 : 1);
          ctx.fillStyle = 'rgba(' + gCol + ',' + (gCol - 4) + ',' + (gCol - 10) + ',' + alpha.toFixed(2) + ')';
          ctx.beginPath();
          ctx.ellipse(x, y, sz, sz * 0.6, now * 0.0012 + i, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      drawSparks(ctx, camX, camY, now);
      drawBursts(ctx, camX, camY, now);
    }

    function reset() {
      sparks = [];
      bursts = [];
      dyn = [];
      scenery = null;
      geo.key = '';
      lightCache.key = '';
      lightCache.time = -1;
      grassCache.key = '';
      grassCache.map = null;
    }

    return {
      ground: ground,
      air: air,
      entityShade: entityShade,
      castShadow: castShadow,
      onEvent: onEvent,
      drawNumber: drawNumber,
      drawAshDeath: drawAshDeath,
      reset: reset
    };
  }

  NS.Visuals = {
    MODES: MODES,
    DEFAULT_DESKTOP_MODE: DEFAULT_DESKTOP_MODE,
    DEFAULT_PHONE_MODE: DEFAULT_PHONE_MODE,
    DEATH_MS: 1100,
    LUNGE: 1.5,
    osPrefersReducedMotion: osPrefersReducedMotion,
    defaultModeFor: defaultModeFor,
    cleanSettings: cleanSettings,
    isReducedMotion: isReducedMotion,
    nextMode: nextMode,
    heavyMonsterThreshold: heavyMonsterThreshold,
    isHeavy: isHeavy,
    feelForTurn: feelForTurn,
    flashAlpha: flashAlpha,
    flashColor: flashColor,
    collectWarnedTiles: collectWarnedTiles,
    createLayer: createLayer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Visuals;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
