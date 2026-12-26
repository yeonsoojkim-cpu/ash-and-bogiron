(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Sprites = NS.Sprites || (typeof require === 'function' ? require('./sprites.js') : null);
  var DecorDraw = NS.DecorDraw || (typeof require === 'function' ? require('./decor-draw.js') : null);
  var Walk = NS.Walk || (typeof require === 'function' ? require('./walk.js') : null);
  var Visuals = NS.Visuals || (typeof require === 'function' ? require('./visuals.js') : null);
  if (!NS.PropsDraw && typeof require === 'function') require('./props-draw.js');
  if (!NS.Props && typeof require === 'function') require('./props.js');
  if (!NS.Themes && typeof require === 'function') require('./themes.js');

  var LOGICAL_W = 864;
  var LOGICAL_H = 528;
  var TILE_SIZE = 48;
  var MINIMAP_TILE = 4;
  var TILE_TEXTURE_SPAN = 4;
  var PUSH_MS = 110;
  var FOOT_OFFSET_Y = 5;
  var ITEM_ICON_H = 34;
  var SWORD_REST_RAD = (38 * Math.PI) / 180;
  var CANVAS_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", Consolas, monospace';

  // padTop / padBottom: how far the view may slide past the map edge, for notices that cover part of it
  function cameraTarget(playerX, playerY, mapW, mapH, viewW, viewH, tile, padTop, padBottom) {
    var targetX = (playerX + 0.5) * tile - viewW / 2;
    var targetY = (playerY + 0.5) * tile - viewH / 2;
    var maxX = Math.max(0, mapW * tile - viewW);
    var minY = 0 - (padTop || 0);
    var maxY = Math.max(0, mapH * tile - viewH + (padBottom || 0));
    return {
      x: Math.max(0, Math.min(maxX, targetX)),
      y: Math.max(minY, Math.min(maxY, targetY))
    };
  }

  function computeCamera(playerX, playerY, mapW, mapH, viewW, viewH, tile, padTop, padBottom) {
    var target = cameraTarget(playerX, playerY, mapW, mapH, viewW, viewH, tile, padTop, padBottom);
    return { x: Math.round(target.x), y: Math.round(target.y) };
  }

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

  // Badge, colours and stand-in picture of the newer foes
  function lookOf(kind) {
    var spec = NS.Content && NS.Content.MONSTERS[kind];
    return (spec && spec.look) || null;
  }

  function getSpritesApi() {
    return NS.Sprites || Sprites;
  }

  var Shoreline = NS.Shoreline || (typeof require === 'function' ? require('./shoreline.js') : null);
  function getDecorDrawApi() {
    return NS.DecorDraw || DecorDraw;
  }

  function getVisualsApi() {
    return NS.Visuals || Visuals;
  }

  function getAreaId(map, floor) {
    if (map && map.areaId) return map.areaId;
    if (floor > 12) return 'counting_house';
    if (floor >= 10) return 'ash_forest';
    if (floor >= 6) return 'drowned_marsh';
    return 'bog_ruins';
  }

  function createRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var backingScale = 2;
    var V = getVisualsApi();
    var visualSettings = V ? V.cleanSettings(null, false) : { mode: 'off', reducedMotion: false };
    var visualLayer = V ? V.createLayer() : null;

    function prefersReducedMotion() {
      return !!(visualSettings && visualSettings.reducedMotion) || osPrefersReducedMotion();
    }
    var isReducedMotion = prefersReducedMotion;

    function visualsOn() {
      return !!(visualLayer && visualSettings && visualSettings.mode !== 'off');
    }

    function isLightMode() {
      return !!(visualSettings && visualSettings.mode === 'light');
    }

    function setVisuals(next) {
      var api = getVisualsApi();
      var cleaned = api ? api.cleanSettings(next, false) : { mode: 'off', reducedMotion: !!(next && next.reducedMotion) };
      if (cleaned.mode !== visualSettings.mode && groundLayer) {
        groundLayer.map = null;
      }
      visualSettings = cleaned;
      if (visualLayer) visualLayer.reset();
    }

    function getVisuals() {
      return { mode: visualSettings.mode, reducedMotion: visualSettings.reducedMotion };
    }

    var effects = {
      floats: [],
      flashes: [],
      cones: [],
      snaps: [],
      projectiles: [],
      particles: [],
      corpses: [],
      pickups: [],
      rings: [],
      gasBlasts: [],
      wispBursts: [],
      slamBursts: [],
      slashes: [],
      bellWaves: [],
      floodSplashes: [],
      doorFlashes: [],
      shake: null
    };
    var Feel = NS.Feel || require('./feel.js');
    var clock = Feel.createClock();
    var streak = null; // { count, turn, grew, shownAt }

    var monsterVisuals = {};
    var playerAnim = {
      attack: null,
      shoot: null,
      hurt: null,
      cast: null
    };
    var trackedFloor = -1;
    var lastFrameTime = 0;

    var cam = {
      initialized: false,
      floor: -1,
      x: 0,
      y: 0,
      lastHoriz: 1
    };
    var hunterWalk = Walk.createWalker(0, 0);
    var hunterBlowAt = -1e9;
    var stride = Walk.createStride();

    var GROUND_MARGIN = 32;
    var GROUND_REFRESH_MS = 100;
    var GROUND_W = LOGICAL_W + GROUND_MARGIN * 2;
    var GROUND_H = LOGICAL_H + GROUND_MARGIN * 2;
    var padTop = 0;
    var padBottom = 0;
    var screenScale = 0; // screen pixels per map pixel, where a phone says so (0 = no limit)
    var groundLayer = null;
    var MASK_STEPS = 6; // light samples per tile side
    var lightMask = null; // small dark picture stretched smooth over the ground
    var lightMaskOn = false;

    // On a computer that stays slow, draw at a lower resolution instead of stuttering.
    // Each new floor tries full resolution again, and a dense screen never goes below 2x (1x looks blurry there).
    var SLOW_FRAME_MS = 28;
    var SLOW_FRAME_COUNT = 60;
    var scaleDrop = 0;
    var paceLast = 0;
    var paceSum = 0;
    var paceCount = 0;
    var paceMin = Infinity;
    var paceMap = null;
    var appleTouch = !!(root && root.navigator && /iP(hone|ad|od)/.test(root.navigator.userAgent));

    function watchPace(now, map) {
      if (map !== paceMap) {
        paceMap = map;
        scaleDrop = paceSum = paceCount = 0;
        paceMin = Infinity;
      }
      var gap = now - paceLast;
      paceLast = now;
      // Ignore pauses such as a hidden tab
      if (!(gap > 0 && gap < 250)) return;
      paceSum += gap;
      paceMin = Math.min(paceMin, gap);
      paceCount++;
      if (paceCount < SLOW_FRAME_COUNT) return;
      var mean = paceSum / paceCount;
      // An iPhone in Low Power Mode shows every frame 1/30 s apart, however little there is to draw
      var capped = appleTouch && paceMin > 29 && mean < 37;
      if (mean > SLOW_FRAME_MS && !capped && backingScale > 1) scaleDrop++;
      paceSum = 0;
      paceCount = 0;
      paceMin = Infinity;
    }

    // Offscreen copy of the marsh and forest ground; null where the browser can't make one
    function getGroundLayer() {
      if (typeof document === 'undefined' || !document.createElement || !ctx.drawImage) return null;
      if (!groundLayer) {
        var c = document.createElement('canvas');
        var g = c && c.getContext ? c.getContext('2d') : null;
        if (!g || !g.setTransform || !g.clearRect) return null;
        groundLayer = { canvas: c, ctx: g, map: null, turns: -1, scale: 0, time: 0, camX: 0, camY: 0 };
      }
      var gw = Math.ceil(GROUND_W * backingScale);
      var gh = Math.ceil(GROUND_H * backingScale);
      if (groundLayer.canvas.width !== gw || groundLayer.canvas.height !== gh) {
        groundLayer.canvas.width = gw;
        groundLayer.canvas.height = gh;
        groundLayer.ctx.imageSmoothingEnabled = true;
        groundLayer.ctx.imageSmoothingQuality = 'high';
        groundLayer.map = null;
      }
      return groundLayer;
    }

    // Null where the browser can't make one: the ground then keeps its plain square shading
    function getLightMask(cols, rows) {
      if (!lightMask) {
        if (typeof document === 'undefined' || !document.createElement || !ctx.drawImage) return null;
        var c = document.createElement('canvas');
        var g = c && c.getContext ? c.getContext('2d') : null;
        if (!g || !g.createImageData || !g.putImageData) return null;
        lightMask = { canvas: c, ctx: g, data: null };
      }
      if (!lightMask.data || lightMask.canvas.width !== cols * MASK_STEPS || lightMask.canvas.height !== rows * MASK_STEPS) {
        lightMask.canvas.width = cols * MASK_STEPS;
        lightMask.canvas.height = rows * MASK_STEPS;
        lightMask.dark = new Float32Array(cols * rows);
        lightMask.data = lightMask.ctx.createImageData(cols * MASK_STEPS, rows * MASK_STEPS);
      }
      return lightMask;
    }

    // Soft falloff between tiles, and a soft edge that is fully dark where the known map ends
    function drawLightMask(mask, state, camX, camY, tileLight, areaId) {
      var map = state.map;
      var cols = mask.canvas.width / MASK_STEPS;
      var rows = mask.canvas.height / MASK_STEPS;
      var c0 = Math.floor(camX / TILE_SIZE) - 1;
      var r0 = Math.floor(camY / TILE_SIZE) - 1;
      var isDungeon = areaId !== 'drowned_marsh' && areaId !== 'ash_forest';
      var rgb = areaId === 'drowned_marsh' ? [10, 17, 13] : isDungeon ? [13, 12, 10] : [21, 19, 18];
      var dark = mask.dark; // per tile, -1 = unknown
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var x = c0 + c;
          var y = r0 + r;
          var v = -1;
          if (x >= 0 && y >= 0 && x < map.width && y < map.height) {
            var i = y * map.width + x;
            if (state.visible[i] === 1) v = isDungeon ? 0.62 * (1 - tileLight(x, y, i)) : 0;
            else if (map.explored[i] === 1) v = isDungeon ? 0.78 : 0;
          }
          dark[r * cols + c] = v;
        }
      }
      function at(cc, rr) {
        return cc < 0 || rr < 0 || cc >= cols || rr >= rows ? -1 : dark[rr * cols + cc];
      }
      var d = mask.data.data;
      var o = 0;
      for (var py = 0; py < rows * MASK_STEPS; py++) {
        var tr = Math.floor(py / MASK_STEPS);
        var fy = ((py % MASK_STEPS) + 0.5) / MASK_STEPS;
        var sy = fy < 0.5 ? -1 : 1;
        var ey = fy < 0.5 ? fy : 1 - fy; // distance to the nearer edge
        for (var px = 0; px < cols * MASK_STEPS; px++, o += 4) {
          var tc = Math.floor(px / MASK_STEPS);
          var own = dark[tr * cols + tc];
          var alpha = 1;
          if (own >= 0) {
            var fx = ((px % MASK_STEPS) + 0.5) / MASK_STEPS;
            var sx = fx < 0.5 ? -1 : 1;
            var ex = fx < 0.5 ? fx : 1 - fx;
            var h = at(tc + sx, tr);
            var v2 = at(tc, tr + sy);
            var q = at(tc + sx, tr + sy);
            var edge = 1;
            if (h < 0) edge = Math.min(edge, ex);
            if (v2 < 0) edge = Math.min(edge, ey);
            if (q < 0) edge = Math.min(edge, Math.sqrt(ex * ex + ey * ey));
            var wx = 0.5 - ex;
            var wy = 0.5 - ey;
            var top = own * (1 - wx) + (h < 0 ? own : h) * wx;
            var bottom = (v2 < 0 ? own : v2) * (1 - wx) + (q < 0 ? own : q) * wx;
            alpha = top * (1 - wy) + bottom * wy;
            var e = Math.max(0, Math.min(1, (edge - 0.06) / 0.4));
            alpha = 1 - (1 - alpha) * e * e * (3 - 2 * e);
          }
          d[o] = rgb[0];
          d[o + 1] = rgb[1];
          d[o + 2] = rgb[2];
          d[o + 3] = Math.round(alpha * 255);
        }
      }
      mask.ctx.putImageData(mask.data, 0, 0);
      ctx.drawImage(mask.canvas, c0 * TILE_SIZE - camX, r0 * TILE_SIZE - camY, cols * TILE_SIZE, rows * TILE_SIZE);
    }

    function syncBackingStore() {
      var S = getSpritesApi();
      var dpr = typeof root !== 'undefined' && root.devicePixelRatio ? root.devicePixelRatio : 1;
      var nextScale = S ? S.computeBackingScale(dpr) : Math.max(2, Math.min(3, Math.ceil(dpr * 1.5)));
      nextScale = Math.max(dpr > 1 ? 2 : 1, nextScale - scaleDrop);
      // Pixels finer than the screen's own cannot be seen and only cost time and battery. A tile must stay a
      // whole number of pixels, or thin seams show between tiles. Only worth it for a real saving: a scale
      // just under a whole one draws slower than the whole one (measured on the Fold's inner screen size).
      if (screenScale > 0) {
        var fit = Math.ceil(screenScale * TILE_SIZE - 0.001) / TILE_SIZE;
        if (fit <= nextScale * 0.9) nextScale = fit;
      }
      // The margin of the ground's offscreen copy must be whole pixels too
      GROUND_MARGIN = Number.isInteger(32 * nextScale) ? 32 : TILE_SIZE;
      GROUND_W = LOGICAL_W + GROUND_MARGIN * 2;
      GROUND_H = LOGICAL_H + GROUND_MARGIN * 2;
      var targetW = Math.round(LOGICAL_W * nextScale);
      var targetH = Math.round(LOGICAL_H * nextScale);
      if (backingScale !== nextScale || canvas.width !== targetW || canvas.height !== targetH) {
        backingScale = nextScale;
        canvas.width = targetW;
        canvas.height = targetH;
      }
      if (ctx && ctx.setTransform) {
        ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
      }
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) {
          ctx.imageSmoothingQuality = 'high';
        }
      }
    }

    syncBackingStore();

    function t(lang, key, params) {
      return NS.I18n ? NS.I18n.t(lang, key, params) : key;
    }

    function spawnParticle(p) {
      if (isReducedMotion()) return;
      var S = getSpritesApi();
      var maxP = S && S.MAX_PARTICLES ? S.MAX_PARTICLES : 150;
      if (effects.particles.length >= maxP) {
        effects.particles.shift();
      }
      effects.particles.push(p);
    }

    function spawnBurstParticles(worldX, worldY, count, now, cfg) {
      if (isReducedMotion()) return;
      for (var i = 0; i < count; i++) {
        var angle = cfg.angleMin + Math.random() * (cfg.angleMax - cfg.angleMin);
        var speed = cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin);
        var color = cfg.colors[i % cfg.colors.length];
        spawnParticle({
          x: worldX + (Math.random() - 0.5) * (cfg.spreadX || 12),
          y: worldY + (Math.random() - 0.5) * (cfg.spreadY || 12),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gravity: cfg.gravity || 0,
          size: cfg.sizeMin + Math.random() * (cfg.sizeMax - cfg.sizeMin),
          color: color,
          start: now,
          duration: cfg.durMin + Math.random() * (cfg.durMax - cfg.durMin),
          shape: cfg.shape || 'square'
        });
      }
    }

    // Where the view wants to be for a hunter drawn at this point of the map (in pixels)
    function cameraFor(state, worldX, worldY) {
      return cameraTarget(
        worldX / TILE_SIZE,
        worldY / TILE_SIZE,
        state.map.width,
        state.map.height,
        LOGICAL_W,
        LOGICAL_H,
        TILE_SIZE,
        padTop,
        padBottom
      );
    }

    function snapCamera(state) {
      if (!state || !state.map) {
        cam.initialized = false;
        trackedFloor = -1;
        monsterVisuals = {};
        return;
      }
      Walk.place(hunterWalk, state.player.x * TILE_SIZE, state.player.y * TILE_SIZE);
      stride.key = null; // arriving somewhere is not a step
      var target = cameraFor(state, hunterWalk.worldX, hunterWalk.worldY);
      cam.initialized = true;
      cam.floor = state.floor;
      trackedFloor = state.floor;
      cam.x = target.x;
      cam.y = target.y;
      if (state.player.facing && state.player.facing.dx !== 0) {
        cam.lastHoriz = state.player.facing.dx > 0 ? 1 : -1;
      } else {
        cam.lastHoriz = 1;
      }
      monsterVisuals = {};
      playerAnim.attack = null;
      playerAnim.shoot = null;
      playerAnim.hurt = null;
      playerAnim.cast = null;
    }

    // Whole screen pixels keep the tiles free of seams, and are finer than map pixels
    function toScreenPixel(v) {
      return Math.round(v * backingScale) / backingScale;
    }

    function isTileWater(map, x, y) {
      if (!map || !NS.MapGen || !NS.MapGen.inBounds(x, y, map.width, map.height)) return false;
      return map.tiles[NS.MapGen.idx(x, y, map.width)] === NS.MapGen.TILE.WATER;
    }

    function spawnFootstepEffect(state, fromTx, fromTy, toTx, toTy, kind, now, isPlayer, size) {
      if (!state || !state.map || !Walk || !Walk.stepBurst) return;
      var inWater = isTileWater(state.map, toTx, toTy) || isTileWater(state.map, fromTx, fromTy);
      var spec = Walk.stepBurst({
        kind: kind,
        inWater: inWater,
        areaId: getAreaId(state.map, state.floor),
        mode: visualSettings.mode,
        reducedMotion: isReducedMotion(),
        isPlayer: !!isPlayer
      });
      if (!spec) return;
      var sz = size || 1;
      var dx = Math.sign(toTx - fromTx);
      var dy = Math.sign(toTy - fromTy);
      var fx = (fromTx + sz * 0.5) * TILE_SIZE + dx * TILE_SIZE * 0.28;
      var fy = (fromTy + sz) * TILE_SIZE - FOOT_OFFSET_Y + dy * TILE_SIZE * 0.22;
      var baseAngle = dx > 0 ? -Math.PI * 0.78 : dx < 0 ? -Math.PI * 0.22 : -Math.PI * 0.5;
      var spread = spec.type === 'splash' ? 0.65 : 0.45;
      spawnBurstParticles(fx, fy, spec.count, now, {
        angleMin: baseAngle - spread,
        angleMax: baseAngle + spread,
        speedMin: spec.speedMin,
        speedMax: spec.speedMax,
        gravity: spec.gravity,
        sizeMin: spec.sizeMin,
        sizeMax: spec.sizeMax,
        durMin: spec.durMin,
        durMax: spec.durMax,
        spreadX: sz * 10,
        spreadY: 3,
        colors: spec.colors,
        shape: 'circle'
      });
      if (spec.ring) {
        effects.rings.push({
          worldX: (toTx + 0.5) * TILE_SIZE,
          worldY: (toTy + 1) * TILE_SIZE - FOOT_OFFSET_Y,
          start: now,
          duration: 280,
          water: true
        });
      }
    }

    // Moves the drawn hunter and the view on to this moment
    function sampleCamera(state, now) {
      var toX = state.player.x * TILE_SIZE;
      var toY = state.player.y * TILE_SIZE;

      if (state.player.facing && state.player.facing.dx !== 0) {
        cam.lastHoriz = state.player.facing.dx > 0 ? 1 : -1;
      }

      Walk.noteTurn(stride, [state.floor, state.turns, state.player.x, state.player.y].join(), now);
      var prevTx = Math.round(hunterWalk.toX / TILE_SIZE);
      var prevTy = Math.round(hunterWalk.toY / TILE_SIZE);
      var jump = Math.abs(toX - hunterWalk.toX) + Math.abs(toY - hunterWalk.toY);
      if (!cam.initialized || cam.floor !== state.floor || isReducedMotion() || jump > 2 * TILE_SIZE) {
        snapCamera(state);
      } else if (jump > 0) {
        Walk.walkTo(hunterWalk, toX, toY, now, stride);
        spawnFootstepEffect(state, prevTx, prevTy, state.player.x, state.player.y, 'hunter', now, true, 1);
      }
      Walk.advance(hunterWalk, now);
      // Walking on cuts the blow short
      var blow = playerAnim.attack;
      if (blow && (blow.tileX !== state.player.x || blow.tileY !== state.player.y)) playerAnim.attack = null;

      var want = cameraFor(state, hunterWalk.worldX, hunterWalk.worldY);
      cam.x = want.x;
      cam.y = want.y;

      return {
        camX: toScreenPixel(cam.x),
        camY: toScreenPixel(cam.y),
        playerWorldX: toScreenPixel(hunterWalk.worldX),
        playerWorldY: toScreenPixel(hunterWalk.worldY)
      };
    }

    function ensureMonsterVisual(id, x, y, facing) {
      if (!id) return null;
      if (!monsterVisuals[id]) {
        var v = Walk.createWalker(x * TILE_SIZE, y * TILE_SIZE);
        v.facing = facing || 1;
        v.seenLastFrame = false;
        v.attack = null;
        v.blowAt = -1e9;
        v.hurt = null;
        v.dustSpawned = true;
        v.lastEmberAt = 0;
        monsterVisuals[id] = v;
      }
      return monsterVisuals[id];
    }

    // Starts the hunter's blow and says how long until it lands
    function hunterBlow(state, now, reduced, attack) {
      var S = getSpritesApi();
      var timing = S.attackTiming('hunter', now - hunterBlowAt);
      hunterBlowAt = now;
      attack.start = now;
      attack.duration = timing.duration;
      attack.wind = timing.wind;
      attack.tileX = state ? state.player.x : 0;
      attack.tileY = state ? state.player.y : 0;
      playerAnim.attack = attack;
      return reduced ? 0 : timing.impact;
    }

    // A monster_attack followed by its projectile is a shot, not a swing
    function isShot(events, at) {
      for (var j = at + 1; j < events.length && events[j].type !== 'monster_attack'; j++) {
        if (events[j].type === 'projectile') return true;
      }
      return false;
    }

    // A short curved streak on the side the blow goes to, while it strikes
    function drawSwipe(attack, cx, cy, ahead, r, half, color, now) {
      var u = (now - attack.start - attack.wind) / 130;
      if (!(u > 0 && u < 1)) return;
      var ang = Math.atan2(attack.dy, attack.dx);
      var side = attack.dx < 0 ? -1 : 1;
      var from = ang - side * half;
      var to = from + side * 2 * half * Math.min(1, u / 0.4);
      var tail = from + side * 2 * half * Math.max(0, u - 0.4);
      var x = cx + Math.cos(ang) * ahead;
      var y = cy + Math.sin(ang) * ahead;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - u) * 2.2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y, r, tail, to, side < 0);
      ctx.strokeStyle = 'rgba(12, 8, 6, 0.6)';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }

    function drawSwipes(camX, camY, shown, hunterX, hunterY, now) {
      if (!visualsOn() || isReducedMotion()) return;
      if (playerAnim.attack) {
        drawSwipe(playerAnim.attack, hunterX + TILE_SIZE * 0.5, hunterY + TILE_SIZE * 0.5, 17, 30, 1.05, '#f4f8ff', now);
      }
      for (var id in monsterVisuals) {
        var mv = monsterVisuals[id];
        if (!mv.attack || mv.attack.ranged || !shown[id]) continue;
        // kept short of the hunter, so several blows at once stay apart and leave the face clear
        var half = mv.attack.size * TILE_SIZE * 0.5;
        drawSwipe(mv.attack, mv.worldX - camX + half, mv.worldY - camY + half, 4, half + 2, 0.75, '#ffb866', now);
      }
    }

    function spawnEvents(events, state) {
      var realNow = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      var now = clock.read(realNow);
      var S = getSpritesApi();
      var reduced = isReducedMotion();
      var useVis = visualsOn();
      var lightM = isLightMode();

      // Blows land when the strike does, not when the key is pressed. Only drawing waits.
      var mineLag = 0; // the hunter's melee blow
      var foeLag = 0; // a monster's blow, taken by the next hit on the hunter
      var shakeLag = 0;

      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        var sz = ev.size || 1;
        var lag = ev.type === 'monster_hit' || ev.type === 'monster_die' ? foeLag || mineLag : ev.type === 'player_hit' ? foeLag : 0;
        if (ev.type === 'monster_hit' || ev.type === 'player_hit') shakeLag = Math.max(shakeLag, lag);
        // the sparks already wait 70 ms for a melee hit of their own accord
        if (useVis) visualLayer.onEvent(ev, now + (ev.flightTiles > 0 ? lag : Math.max(0, lag - 70)), state, reduced, lightM);

        if (ev.type === 'descend') {
          effects.cones = [];
          effects.slashes = [];
          effects.snaps = [];
          effects.projectiles = [];
          effects.corpses = [];
          effects.pickups = [];
          effects.particles = [];
          effects.flashes = [];
          effects.gasBlasts = [];
          effects.wispBursts = [];
          effects.slamBursts = [];
          effects.bellWaves = [];
          effects.floodSplashes = [];
          effects.doorFlashes = [];
          if (state) snapCamera(state);
        } else if (ev.type === 'entity_slide') {
          if (!reduced && state && state.map) {
            if (ev.entity === 'player') {
              Walk.slideTo(
                hunterWalk,
                ev.fromX * TILE_SIZE,
                ev.fromY * TILE_SIZE,
                ev.toX * TILE_SIZE,
                ev.toY * TILE_SIZE,
                now,
                PUSH_MS
              );
            } else if (ev.entity === 'monster' && ev.monsterId) {
              var mvSl = ensureMonsterVisual(ev.monsterId, ev.fromX, ev.fromY, 1);
              if (mvSl) {
                Walk.slideTo(
                  mvSl,
                  ev.fromX * TILE_SIZE,
                  ev.fromY * TILE_SIZE,
                  ev.toX * TILE_SIZE,
                  ev.toY * TILE_SIZE,
                  now,
                  PUSH_MS
                );
                mvSl.seenLastFrame = true;
              }
            }
          }
        } else if (ev.type === 'gas_explode') {
          effects.gasBlasts.push({
            tiles: ev.tiles || [],
            blastTiles: ev.blastTiles || [],
            start: now,
            duration: reduced ? 240 : 420
          });
          if (!reduced) {
            effects.shake = { start: now, duration: 220, mag: 5 };
            var gTiles = ev.tiles || [];
            var gStep = gTiles.length > 10 ? 2 : 1;
            for (var gi = 0; gi < gTiles.length; gi += gStep) {
              spawnBurstParticles(
                gTiles[gi].x * TILE_SIZE + 24,
                gTiles[gi].y * TILE_SIZE + 24,
                4,
                now,
                {
                  angleMin: -Math.PI,
                  angleMax: Math.PI,
                  speedMin: 30,
                  speedMax: 95,
                  gravity: -20,
                  sizeMin: 2.2,
                  sizeMax: 5,
                  durMin: 220,
                  durMax: 450,
                  spreadX: 20,
                  spreadY: 20,
                  colors: ['#b5f25c', '#ff9b38', '#ffe478', '#5cc44b'],
                  shape: 'circle'
                }
              );
            }
          }
        } else if (ev.type === 'office_blow') {
          var hotBlow = ev.kind === 'wax_splash' || ev.kind === 'candle_toss';
          effects.slamBursts.push({ x: ev.x, y: ev.y, tiles: ev.tiles || [], hot: hotBlow, stamp: !hotBlow && ev.kind !== 'subpoena_side', start: now + foeLag, duration: reduced ? 240 : 420 });
          if (!reduced && !hotBlow) effects.shake = { start: now + foeLag, duration: 180, mag: ev.kind === 'stamp_slam' ? 5 : 3 };
        } else if (ev.type === 'smith_slam') {
          effects.slamBursts.push({
            x: ev.x,
            y: ev.y,
            tiles: ev.tiles || [],
            hot: !!ev.hot,
            start: now + foeLag,
            duration: reduced ? 240 : 420
          });
          if (!reduced) {
            effects.shake = { start: now + foeLag, duration: 240, mag: 6 };
            spawnBurstParticles(
              ev.x * TILE_SIZE + 24,
              ev.y * TILE_SIZE + 24,
              22,
              now + foeLag,
              {
                angleMin: -Math.PI,
                angleMax: Math.PI,
                speedMin: 40,
                speedMax: 125,
                gravity: 25,
                sizeMin: 2.2,
                sizeMax: 5.2,
                durMin: 220,
                durMax: 480,
                spreadX: 44,
                spreadY: 44,
                colors: ev.hot ? ['#ff6b1a', '#ffb84d', '#ffe88a', '#9c8c7c'] : ['#b0c4d4', '#8d9ca8', '#e6f2fa'],
                shape: 'square'
              }
            );
          }
        } else if (ev.type === 'trough_burst') {
          if (!reduced) {
            var burstList = Array.isArray(ev.troughs) && ev.troughs.length > 0
              ? ev.troughs
              : (typeof ev.x === 'number' && typeof ev.y === 'number' ? [{ x: ev.x, y: ev.y }] : []);
            for (var tb = 0; tb < burstList.length; tb++) {
              spawnBurstParticles(
                burstList[tb].x * TILE_SIZE + 24,
                burstList[tb].y * TILE_SIZE + 22,
                24,
                now,
                {
                  angleMin: -Math.PI,
                  angleMax: Math.PI,
                  speedMin: 32,
                  speedMax: 105,
                  gravity: -28,
                  sizeMin: 2.5,
                  sizeMax: 6,
                  durMin: 320,
                  durMax: 680,
                  spreadX: 24,
                  spreadY: 20,
                  colors: ['#9ce2ff', '#d9f4ff', '#ffffff', '#6eb8db'],
                  shape: 'circle'
                }
              );
            }
          }
        } else if (ev.type === 'grass_ignite') {
          if (!reduced) {
            spawnBurstParticles(
              ev.x * TILE_SIZE + 24,
              ev.y * TILE_SIZE + 28,
              4,
              now,
              {
                angleMin: -Math.PI * 0.9,
                angleMax: -Math.PI * 0.1,
                speedMin: 16,
                speedMax: 48,
                gravity: -24,
                sizeMin: 2,
                sizeMax: 3.8,
                durMin: 200,
                durMax: 380,
                spreadX: 20,
                spreadY: 16,
                colors: ['#ff7b24', '#ffc74d', '#fff0a8'],
                shape: 'circle'
              }
            );
          }
        } else if (ev.type === 'wisp_burst') {
          effects.wispBursts.push({
            x: ev.x,
            y: ev.y,
            tiles: ev.tiles || [],
            start: now,
            duration: reduced ? 220 : 380
          });
          if (!reduced) {
            spawnBurstParticles(
              ev.x * TILE_SIZE + 24,
              ev.y * TILE_SIZE + 24,
              18,
              now,
              {
                angleMin: -Math.PI,
                angleMax: Math.PI,
                speedMin: 35,
                speedMax: 115,
                gravity: -12,
                sizeMin: 2,
                sizeMax: 4.5,
                durMin: 220,
                durMax: 420,
                spreadX: 34,
                spreadY: 34,
                colors: ['#5ef2e6', '#b8fff8', '#6ec6ff', '#ffffff'],
                shape: 'sparkle'
              }
            );
          }
        } else if (ev.type === 'blade_swap') {
          playerAnim.attack = null;
          playerAnim.shoot = null;
          if (state && !reduced) {
            var swapX = state.player.x * TILE_SIZE + TILE_SIZE * 0.5;
            var swapY = state.player.y * TILE_SIZE + TILE_SIZE * 0.45;
            spawnBurstParticles(swapX, swapY, 5, now, {
              angleMin: -Math.PI,
              angleMax: Math.PI,
              speedMin: 18,
              speedMax: 45,
              gravity: 10,
              sizeMin: 1.8,
              sizeMax: 3.2,
              durMin: 180,
              durMax: 300,
              spreadX: 10,
              spreadY: 10,
              colors: ev.blade === 'silver' ? ['#e6f6ff', '#8bcaf5'] : ['#d4dce3', '#f0dfb4'],
              shape: 'circle'
            });
          }
        } else if (ev.type === 'player_attack') {
          if (ev.dx !== 0) {
            cam.lastHoriz = ev.dx > 0 ? 1 : -1;
          }
          var atkHasDir = typeof ev.dx === 'number' || typeof ev.dy === 'number';
          playerAnim.shoot = null;
          mineLag = hunterBlow(state, now, reduced, {
            dx: atkHasDir ? (ev.dx || 0) : cam.lastHoriz,
            dy: atkHasDir ? (ev.dy || 0) : 0,
            blade: ev.blade || (state ? state.player.blade : 'steel'),
            oiled: !!ev.oiled
          });
        } else if (ev.type === 'skill_used') {
          if (ev.dx !== 0 && ev.skill !== 'ring') cam.lastHoriz = ev.dx > 0 ? 1 : -1;
          if (ev.skill === 'slash' || ev.skill === 'chain') {
            playerAnim.shoot = null;
            mineLag = hunterBlow(state, now, reduced, { dx: ev.dx, dy: ev.dy, blade: ev.blade, oiled: false });
          }
          if (ev.skill === 'ring') {
            playerAnim.cast = { start: now, duration: S ? S.CAST_MS : 260, dx: cam.lastHoriz, dy: 0 };
            effects.cones.push({
              tiles: ev.tiles, originX: ev.x, originY: ev.y, dx: 0, dy: 0, start: now, duration: 420
            });
          }
          if (ev.skill === 'slash' || ev.skill === 'ring') {
            effects.slashes.push({
              x: ev.x, y: ev.y, ang: Math.atan2(ev.dy, ev.dx), ring: ev.skill === 'ring', silver: ev.blade === 'silver',
              around: !!ev.around, radius: ev.radius || 1,
              start: now, duration: ev.skill === 'ring' ? 420 : 260
            });
          }
          if (!reduced) {
            for (var sk = 0; ev.skill === 'ring' && sk < 28; sk++) {
              var ra = (sk / 28) * Math.PI * 2;
              spawnBurstParticles((ev.x + 0.5) * TILE_SIZE, (ev.y + 0.5) * TILE_SIZE, 1, now, {
                angleMin: ra - 0.1, angleMax: ra + 0.1, speedMin: 110, speedMax: 190, gravity: -20,
                sizeMin: 2.2, sizeMax: 4.5, durMin: 260, durMax: 440, spreadX: 6, spreadY: 6,
                colors: ['#ff7b24', '#ffc74d', '#fff0a8'], shape: 'circle'
              });
            }
          }
        } else if (ev.type === 'player_shoot') {
          if (ev.dx !== 0) {
            cam.lastHoriz = ev.dx > 0 ? 1 : -1;
          }
          var shootHasDir = typeof ev.dx === 'number' || typeof ev.dy === 'number';
          playerAnim.attack = null;
          playerAnim.shoot = {
            start: now,
            duration: S && S.SHOOT_MS ? S.SHOOT_MS : 220,
            dx: shootHasDir ? (ev.dx || 0) : cam.lastHoriz,
            dy: shootHasDir ? (ev.dy || 0) : 0
          };
        } else if (ev.type === 'projectile') {
          var projTiles = ev.tiles || [];
          var projDur = reduced
            ? 140
            : Math.min(160, Math.max(25, Math.max(1, projTiles.length) * 25));
          effects.projectiles.push({
            projKind: ev.projKind || 'bolt',
            boltType: ev.boltType || 'normal',
            fromX: ev.fromX,
            fromY: ev.fromY,
            toX: ev.toX,
            toY: ev.toY,
            dx: ev.dx || (ev.dy ? 0 : 1),
            dy: ev.dy || 0,
            tiles: projTiles,
            hit: !!ev.hit,
            reduced: reduced,
            start: now + foeLag, // a monster shoots at the end of its wind-up
            duration: projDur
          });
        } else if (ev.type === 'monster_attack') {
          var maFacing = Math.abs(ev.dx || 0) > 0.01 ? (ev.dx > 0 ? 1 : -1) : 1;
          var mvAtk = ensureMonsterVisual(ev.monsterId, ev.x, ev.y, maFacing);
          if (mvAtk) {
            if (Math.abs(ev.dx || 0) > 0.01) mvAtk.facing = maFacing;
            var timing = S.attackTiming(ev.kind, now - mvAtk.blowAt);
            mvAtk.blowAt = now;
            mvAtk.attack = {
              start: now,
              duration: timing.duration,
              wind: timing.wind,
              dx: ev.dx || (ev.dy ? 0 : maFacing),
              dy: ev.dy || 0,
              tileX: ev.x,
              tileY: ev.y,
              size: sz,
              ranged: isShot(events, i)
            };
            foeLag = reduced ? 0 : timing.impact;
          }
        } else if (ev.type === 'monster_hit') {
          var hitColor = ev.fire
            ? '#ff8b3d'
            : ev.projKind === 'bolt'
              ? '#ffe6ad'
              : ev.projKind === 'stone'
                ? '#e6c082'
                : ev.effective
                  ? '#f4e0b5'
                  : '#96a0ab';
          var mHitDelay =
            lag + (!reduced && ev.flightTiles > 0 ? Math.min(160, ev.flightTiles * 25) : 0);
          var mcx = ev.x + (sz - 1) * 0.5;
          var mcy = ev.y + (sz - 1) * 0.5;
          var knockDx = typeof ev.fromX === 'number' ? mcx - ev.fromX : 0;
          var knockDy = typeof ev.fromY === 'number' ? mcy - ev.fromY : 0;
          if (ev.monsterId) {
            var mvHit = ensureMonsterVisual(ev.monsterId, ev.x, ev.y, knockDx < 0 ? 1 : -1);
            if (mvHit) {
              mvHit.hurt = {
                start: now + mHitDelay,
                duration: 240,
                color: hitColor,
                dx: knockDx,
                dy: knockDy
              };
            }
          }
          effects.flashes.push({
            entityId: ev.monsterId || null,
            x: ev.x,
            y: ev.y,
            size: sz,
            color: hitColor,
            start: now + mHitDelay,
            duration: 240
          });
          effects.floats.push({
            x: ev.x + (sz - 1) * 0.5,
            y: ev.y,
            kind: 'monster_hit',
            amount: ev.amount,
            effective: ev.effective,
            recommendedKey: ev.recommendedKey || null,
            color: ev.fire ? '#ff9f4d' : ev.effective ? '#fff0c4' : '#f2c15b',
            start: now + mHitDelay,
            duration: 780
          });
        } else if (ev.type === 'monster_die') {
          var dieSz = ev.size || (ev.isBoss ? 2 : 1);
          var mvDie = ev.monsterId ? monsterVisuals[ev.monsterId] : null;
          var dieWx = mvDie ? mvDie.worldX : ev.x * TILE_SIZE;
          var dieWy = mvDie ? mvDie.worldY : ev.y * TILE_SIZE;
          var dieCenterX = dieWx + (dieSz * TILE_SIZE) / 2;
          var dieCenterY = dieWy + (dieSz * TILE_SIZE) / 2;
          var dieFacing = mvDie
            ? mvDie.facing
            : typeof ev.fromX === 'number' && ev.fromX < ev.x
              ? -1
              : 1;
          var dieKnock =
            typeof ev.fromX === 'number' ? ev.x + (dieSz - 1) * 0.5 - ev.fromX : 1;
          var dieDur = ev.isBoss
            ? S ? S.DEATH_MS.boss : 900
            : S ? S.DEATH_MS.normal : 350;
          if (useVis && !reduced) {
            var visApi = getVisualsApi();
            dieDur = Math.max(dieDur, visApi ? visApi.DEATH_MS : 1100);
          }

          effects.corpses.push({
            id: ev.monsterId || 'corpse_' + now + '_' + i,
            kind: ev.kind,
            isBoss: !!ev.isBoss,
            pack: !!ev.pack,
            size: dieSz,
            phase: ev.phase || 1,
            intangibleTurns: ev.intangibleTurns || 0,
            worldX: dieWx,
            worldY: dieWy,
            facing: dieFacing,
            start: now + lag, // stays standing until the blow lands
            duration: dieDur,
            knockDx: dieKnock >= 0 ? 1 : -1,
            hurt: mvDie && mvDie.hurt ? mvDie.hurt : { start: now + lag, duration: 180, color: '#f4e0b5', dx: dieKnock }
          });

          if (!reduced && !useVis) {
            if (ev.isBoss) {
              spawnBurstParticles(dieCenterX, dieCenterY, 46, now + lag, {
                angleMin: -Math.PI,
                angleMax: Math.PI,
                speedMin: 26,
                speedMax: 115,
                gravity: -18,
                sizeMin: 2.5,
                sizeMax: 6,
                durMin: 480,
                durMax: 920,
                spreadX: 44,
                spreadY: 44,
                colors: ['#ff8833', '#ffd26b', '#8d8072', '#52473c', '#c7baa8'],
                shape: 'square'
              });
            } else {
              spawnBurstParticles(dieCenterX, dieCenterY, 14, now + lag, {
                angleMin: -Math.PI * 0.9,
                angleMax: -Math.PI * 0.1,
                speedMin: 18,
                speedMax: 58,
                gravity: -14,
                sizeMin: 2,
                sizeMax: 4,
                durMin: 260,
                durMax: 480,
                spreadX: 18,
                spreadY: 16,
                colors: ev.kind === 'wraith' ? ['#b8e2fa', '#78a5bf', '#e2f5ff'] : ev.kind === 'cinder' ? ['#d4cec6', '#9a9288', '#ff9d47'] : ['#a8a095', '#6e665c', '#d4ccc0'],
                shape: 'square'
              });
            }
          }
        } else if (ev.type === 'player_hit') {
          var pColor = ev.kind === 'toxic' ? '#8fd14f' : ev.kind === 'fire' ? '#ff8b3d' : '#e04840';
          var pDelay =
            lag + (!reduced && ev.flightTiles > 0 ? Math.min(160, ev.flightTiles * 25) : 0);
          foeLag = 0;
          var pKnock = typeof ev.fromX === 'number' ? ev.x - ev.fromX : 0;
          var pKnockY = typeof ev.fromY === 'number' ? ev.y - ev.fromY : 0;
          playerAnim.hurt = {
            start: now + pDelay,
            duration: 280,
            color: pColor,
            dx: pKnock,
            dy: pKnockY
          };
          effects.flashes.push({
            isPlayer: true,
            x: ev.x,
            y: ev.y,
            size: 1,
            color: pColor,
            start: now + pDelay,
            duration: 280
          });
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'player_hit',
            amount: ev.amount,
            hitKind: ev.kind,
            color: ev.kind === 'toxic' ? '#a6e665' : ev.kind === 'fire' ? '#ff9f4d' : '#ff6b63',
            start: now + pDelay,
            duration: 760
          });
        } else if (ev.type === 'heal') {
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'heal',
            amount: ev.amount,
            color: '#7fe089',
            start: now,
            duration: 740
          });
          if (!reduced) {
            spawnBurstParticles(ev.x * TILE_SIZE + 24, ev.y * TILE_SIZE + 28, 16, now, {
              angleMin: -Math.PI * 0.85,
              angleMax: -Math.PI * 0.15,
              speedMin: 20,
              speedMax: 56,
              gravity: -18,
              sizeMin: 2.2,
              sizeMax: 4.2,
              durMin: 360,
              durMax: 660,
              spreadX: 20,
              spreadY: 16,
              colors: ['#6be888', '#a6f59e', '#e84c57', '#ff9ca3'],
              shape: 'sparkle'
            });
          }
        } else if (ev.type === 'pickup') {
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'pickup',
            textKey: ev.textKey,
            slotKey: ev.slotKey || null,
            amount: ev.amount || 1,
            color: '#f2cc6d',
            start: now,
            duration: 740
          });
          effects.pickups.push({
            item: {
              type: ev.itemType || (ev.slotKey ? 'gear' : 'potion'),
              gearId: ev.gearId || null
            },
            fromX: ev.x * TILE_SIZE,
            fromY: ev.y * TILE_SIZE,
            start: now,
            duration: 280
          });
          if (!reduced) {
            spawnBurstParticles(ev.x * TILE_SIZE + 24, ev.y * TILE_SIZE + 28, 8, now, {
              angleMin: -Math.PI,
              angleMax: Math.PI,
              speedMin: 18,
              speedMax: 52,
              gravity: -10,
              sizeMin: 2,
              sizeMax: 3.5,
              durMin: 220,
              durMax: 420,
              spreadX: 12,
              spreadY: 10,
              colors: ['#ffe28a', '#f2b84b', '#fff6d6'],
              shape: 'sparkle'
            });
          }
        } else if (ev.type === 'levelup') {
          var lx = (typeof ev.x === 'number' ? ev.x : state ? state.player.x : 0) * TILE_SIZE + 24;
          var ly = (typeof ev.y === 'number' ? ev.y : state ? state.player.y : 0) * TILE_SIZE + TILE_SIZE - 8;
          effects.rings.push({
            worldX: lx,
            worldY: ly,
            start: now,
            duration: 620
          });
          if (!reduced) {
            spawnBurstParticles(lx, ly - 10, 18, now, {
              angleMin: -Math.PI,
              angleMax: Math.PI,
              speedMin: 28,
              speedMax: 78,
              gravity: -24,
              sizeMin: 2.2,
              sizeMax: 4.5,
              durMin: 380,
              durMax: 680,
              spreadX: 16,
              spreadY: 14,
              colors: ['#ffe88a', '#f5c249', '#fff8d4'],
              shape: 'sparkle'
            });
          }
        } else if (ev.type === 'float_text') {
          effects.floats.push({
            x: ev.x + (sz - 1) * 0.5,
            y: ev.y,
            kind: 'key',
            textKey: ev.textKey,
            text: ev.text || '',
            color:
              ev.tone === 'mist'
                ? '#b8d7f0'
                : ev.tone === 'fire'
                  ? '#ff9c4d'
                  : ev.tone === 'good'
                    ? '#8ce399'
                    : '#f2c15b',
            start: now,
            duration: 680
          });
        } else if (ev.type === 'fire_cone') {
          var ox = typeof ev.originX === 'number' ? ev.originX : state ? state.player.x : 0;
          var oy = typeof ev.originY === 'number' ? ev.originY : state ? state.player.y : 0;
          var fdx = typeof ev.dx === 'number' ? ev.dx : state ? state.player.facing.dx : 1;
          var fdy = typeof ev.dy === 'number' ? ev.dy : state ? state.player.facing.dy : 0;
          playerAnim.cast = {
            start: now,
            duration: S ? S.CAST_MS : 260,
            dx: fdx,
            dy: fdy
          };
          effects.cones.push({
            tiles: ev.tiles || [],
            originX: ox,
            originY: oy,
            dx: fdx,
            dy: fdy,
            start: now,
            duration: 420
          });
          if (!reduced && ev.tiles && ev.tiles.length > 0) {
            var baseAng = Math.atan2(fdy, fdx);
            var perTile = ev.tiles.length > 10 ? 2 : 3;
            for (var ct = 0; ct < ev.tiles.length; ct++) {
              var ft = ev.tiles[ct];
              spawnBurstParticles(ft.x * TILE_SIZE + 24, ft.y * TILE_SIZE + 26, perTile, now, {
                angleMin: baseAng - 0.8,
                angleMax: baseAng + 0.8,
                speedMin: 35,
                speedMax: 95,
                gravity: -28,
                sizeMin: 2,
                sizeMax: 4,
                durMin: 220,
                durMax: 420,
                spreadX: 20,
                spreadY: 20,
                colors: ['#ff7b24', '#ffc74d', '#fff0a8'],
                shape: 'circle'
              });
            }
          }
        } else if (ev.type === 'root_snap') {
          effects.snaps.push({
            x: ev.x,
            y: ev.y,
            start: now,
            duration: 460,
            seed: (ev.x * 31 + ev.y * 17) & 255
          });
          if (!reduced) {
            spawnBurstParticles(ev.x * TILE_SIZE + 24, ev.y * TILE_SIZE + 38, 8, now, {
              angleMin: -Math.PI * 0.82,
              angleMax: -Math.PI * 0.18,
              speedMin: 38,
              speedMax: 88,
              gravity: 145,
              sizeMin: 2.2,
              sizeMax: 4.5,
              durMin: 260,
              durMax: 460,
              spreadX: 24,
              spreadY: 6,
              colors: ['#8c5b2b', '#c9883a', '#4a3018', '#e6b85c'],
              shape: 'square'
            });
          }
        } else if (ev.type === 'bell_ring') {
          var bSz = ev.size || 2;
          effects.bellWaves.push({
            worldX: ev.x * TILE_SIZE + (bSz * TILE_SIZE) * 0.5,
            worldY: ev.y * TILE_SIZE + (bSz * TILE_SIZE) * 0.5,
            start: now,
            duration: reduced ? 320 : 680
          });
        } else if (ev.type === 'tutorial_door_open') {
          effects.doorFlashes.push({
            x: ev.x,
            y: ev.y,
            start: now,
            duration: reduced ? 320 : 620
          });
          if (!reduced) {
            spawnBurstParticles(ev.x * TILE_SIZE + 24, ev.y * TILE_SIZE + 24, 16, now, {
              angleMin: -Math.PI,
              angleMax: Math.PI,
              speedMin: 24,
              speedMax: 80,
              gravity: -14,
              sizeMin: 2.2,
              sizeMax: 4.5,
              durMin: 260,
              durMax: 540,
              spreadX: 18,
              spreadY: 18,
              colors: ['#ffe88a', '#f5c249', '#fff8d4', '#8ce399'],
              shape: 'sparkle'
            });
          }
        } else if (ev.type === 'flood_resolve') {
          effects.floodSplashes.push({
            tiles: ev.tiles || [],
            start: now,
            duration: reduced ? 240 : 460
          });
        } else if (ev.type === 'boss_phase2') {
          var isFerryP2 = ev.kind === 'ferryman';
          var p2FlashColor = isFerryP2 ? '#52e876' : '#ff642e';
          if (ev.monsterId) {
            var mvP2 = ensureMonsterVisual(ev.monsterId, ev.x, ev.y, 1);
            if (mvP2) {
              mvP2.hurt = { start: now, duration: 380, color: p2FlashColor, dx: 0 };
            }
          }
          effects.flashes.push({
            entityId: ev.monsterId || null,
            x: ev.x,
            y: ev.y,
            size: sz,
            color: p2FlashColor,
            start: now,
            duration: 380
          });
          if (!reduced) {
            effects.shake = { start: now, duration: 340, mag: 6 };
            spawnBurstParticles(
              ev.x * TILE_SIZE + (sz * TILE_SIZE) / 2,
              ev.y * TILE_SIZE + (sz * TILE_SIZE) / 2,
              22,
              now,
              {
                angleMin: -Math.PI,
                angleMax: Math.PI,
                speedMin: 35,
                speedMax: 105,
                gravity: -25,
                sizeMin: 2.5,
                sizeMax: 5,
                durMin: 380,
                durMax: 720,
                spreadX: 36,
                spreadY: 36,
                colors: isFerryP2
                  ? ['#4ae874', '#9eff8a', '#e6ffd4']
                  : ['#ff5924', '#ff9d3b', '#ffe388'],
                shape: 'circle'
              }
            );
          }
        }
      }
      applyFeel(events, state, now, realNow, reduced, shakeLag);
    }

    function resolveFloatText(flt, lang) {
      if (flt.kind === 'monster_hit') {
        if (!flt.effective && flt.recommendedKey) {
          return '-' + flt.amount + ' ' + t(lang, 'canvas.weak_swap', { key: flt.recommendedKey });
        }
        return '-' + flt.amount + (flt.effective ? '' : ' ' + t(lang, 'canvas.weak'));
      }
      if (flt.kind === 'player_hit') {
        return '-' + flt.amount + (flt.hitKind === 'toxic' ? ' ' + t(lang, 'canvas.tox') : '');
      }
      if (flt.kind === 'heal') {
        return t(lang, 'canvas.heal', { amount: flt.amount });
      }
      if (flt.kind === 'pickup') {
        if (flt.slotKey) {
          return t(lang, 'canvas.pickup_gear', { slot: t(lang, 'slot.' + flt.slotKey) });
        }
        return t(lang, flt.textKey || 'canvas.pickup_potion', { amount: flt.amount || 1 });
      }
      if (flt.textKey) {
        return t(lang, flt.textKey);
      }
      return flt.text || '';
    }

    // Shake, a short freeze on big hits, and the kill streak. Runs after a turn's events are drawn in.
    function applyFeel(events, state, now, realNow, reduced, lag) {
      if (!state || !state.player) return;
      var next = Feel.nextStreak(streak, events, state.turns || 0);
      next.shownAt = next.grew ? now : streak ? streak.shownAt : 0;
      streak = next;
      if (reduced) return;
      var feel = visualsOn() && getVisualsApi() ? getVisualsApi().feelForTurn(events, state) : Feel.forTurn(events, state.player.maxHp);
      if (feel.mag > 0 && !(effects.shake && effects.shake.mag > feel.mag)) {
        effects.shake = { start: now + lag, duration: feel.shakeMs, mag: feel.mag };
      }
      if (feel.freezeMs > 0) clock.freeze(realNow, 60 + lag, feel.freezeMs);
    }

    function drawStreak(now, lang) {
      if (!streak || streak.count < 2) return;
      var age = now - streak.shownAt;
      if (age < 0 || age > 1500) return;
      var pop = isReducedMotion() ? 0 : Math.max(0, 1 - age / 160);
      var size = Math.round(Math.min(34, 20 + streak.count * 2) * (1 + pop * 0.45));
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1500 - age) / 400);
      ctx.font = 'bold ' + size + 'px ' + CANVAS_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var label = t(lang, 'canvas.streak', { count: streak.count });
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0c0907';
      ctx.strokeText(label, LOGICAL_W * 0.58, 40);
      ctx.fillStyle = streak.count >= 6 ? '#ff7a45' : streak.count >= 4 ? '#ffb347' : '#ffe28a';
      ctx.fillText(label, LOGICAL_W * 0.58, 40);
      ctx.restore();
    }

    function clearEffects() {
      streak = null;
      effects.floats = [];
      effects.flashes = [];
      effects.cones = [];
      effects.slashes = [];
      effects.snaps = [];
      effects.projectiles = [];
      effects.particles = [];
      effects.corpses = [];
      effects.pickups = [];
      effects.rings = [];
      effects.gasBlasts = [];
      effects.wispBursts = [];
      effects.slamBursts = [];
      effects.bellWaves = [];
      effects.floodSplashes = [];
      effects.doorFlashes = [];
      effects.shake = null;
      monsterVisuals = {};
      playerAnim.attack = null;
      playerAnim.shoot = null;
      playerAnim.hurt = null;
      playerAnim.cast = null;
      trackedFloor = -1;
      lastFrameTime = 0;
      if (visualLayer) visualLayer.reset();
    }

    function drawSoftShadow(cx, cy, rx, ry, alpha) {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, ' + (alpha !== undefined ? alpha : 0.44).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(1.5, ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    var shapeCache = Shoreline.createCache();

    // Painted tiles: each texture covers 4x4 map tiles. Returns false until the image is ready.
    function drawPaintedTile(name, px, py, tx, ty, light, exploredOnly) {
      var S = getSpritesApi();
      if (!S || !S.getScaledSprite) return false;
      var span = TILE_SIZE * TILE_TEXTURE_SPAN;
      var tex = S.getScaledSprite(name, span, span, backingScale, false);
      if (!tex) return false;
      var srcSize = tex.width / TILE_TEXTURE_SPAN;
      ctx.drawImage(
        tex,
        (tx % TILE_TEXTURE_SPAN) * srcSize, (ty % TILE_TEXTURE_SPAN) * srcSize, srcSize, srcSize,
        px, py, TILE_SIZE, TILE_SIZE
      );
      shadeTile(px, py, light, exploredOnly);
      return true;
    }

    function shadeTile(px, py, light, exploredOnly, areaMode) {
      var isMarsh = areaMode === true || areaMode === 'drowned_marsh';
      var isForest = areaMode === 'ash_forest';
      if (lightMaskOn && !isMarsh && !isForest) return;
      if (visualsOn()) return;
      if (exploredOnly) {
        ctx.fillStyle = isMarsh
          ? 'rgba(9, 17, 15, 0.72)'
          : isForest
            ? 'rgba(18, 16, 15, 0.68)'
            : 'rgba(13, 15, 21, 0.8)';
      } else {
        ctx.fillStyle = isMarsh
          ? 'rgba(7, 14, 9, ' + (0.44 * (1 - light)).toFixed(3) + ')'
          : isForest
            ? 'rgba(16, 13, 12, ' + (0.38 * (1 - light)).toFixed(3) + ')'
            : 'rgba(10, 7, 4, ' + (0.56 * (1 - light)).toFixed(3) + ')';
      }
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    }

    function drawPaintedTileShaded(name, px, py, tx, ty, light, exploredOnly, areaMode) {
      var S = getSpritesApi();
      if (!S || !S.getScaledSprite) return false;
      var span = TILE_SIZE * TILE_TEXTURE_SPAN;
      var tex = S.getScaledSprite(name, span, span, backingScale, false);
      if (!tex) return false;
      var srcSize = tex.width / TILE_TEXTURE_SPAN;
      ctx.drawImage(
        tex,
        (tx % TILE_TEXTURE_SPAN) * srcSize, (ty % TILE_TEXTURE_SPAN) * srcSize, srcSize, srcSize,
        px, py, TILE_SIZE, TILE_SIZE
      );
      shadeTile(px, py, light, exploredOnly, areaMode);
      return true;
    }

    function drawPaintedWall(px, py, tx, ty, light, exploredOnly, openBelow, areaMode) {
      var isMarsh = areaMode === true || areaMode === 'drowned_marsh';
      var isForest = areaMode === 'ash_forest';
      var texName = isMarsh ? 't_reeds' : isForest ? 't_trees' : 't_wall';
      if (!drawPaintedTileShaded(texName, px, py, tx, ty, light, exploredOnly, areaMode)) return false;
      if (openBelow) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 3);
      } else {
        ctx.fillStyle = isMarsh ? 'rgba(6, 12, 8, 0.34)' : isForest ? 'rgba(12, 10, 9, 0.34)' : 'rgba(8, 6, 5, 0.42)';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
      return true;
    }

    var houseFloor = 0;
    var BURST_TAGS = { wax_splash: 'hud.pill_wax_warn', candle_toss: 'hud.pill_candle_warn', subpoena_side: 'hud.pill_subpoena_warn', press_slam: 'hud.pill_stamp_warn', stamp_slam: 'hud.pill_stamp_warn' };

    // Swept limestone in the vaults, sooty stone in the foundry, oak boards in the study
    function getHouseFloor(tx, ty) {
      if (houseFloor === 14) return 't_foundry';
      if (houseFloor === 15) return 't_study';
      return (Math.floor(tx / TILE_TEXTURE_SPAN) + Math.floor(ty / TILE_TEXTURE_SPAN)) % 2 ? 't_vault_b' : 't_vault';
    }

    function drawPaintedFloor(px, py, tx, ty, light, exploredOnly, wallAbove, areaMode) {
      var isMarsh = areaMode === true || areaMode === 'drowned_marsh';
      var isForest = areaMode === 'ash_forest';
      var texName = isMarsh ? 't_marsh' : isForest ? 't_forest' : areaMode === 'counting_house' ? getHouseFloor(tx, ty) : 't_floor';
      if (!drawPaintedTileShaded(texName, px, py, tx, ty, light, exploredOnly, areaMode)) return false;
      if (wallAbove) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.fillRect(px, py, TILE_SIZE, 10);
        ctx.fillRect(px, py, TILE_SIZE, 5);
      }
      return true;
    }

    function drawForestFloor(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#181615';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(46, 42, 39, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        return;
      }
      var r = Math.round(38 + 48 * light);
      var g = Math.round(35 + 44 * light);
      var b = Math.round(33 + 38 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Subtle warm-grey ash streaks and charred flecks
      if (hash % 3 === 0) {
        ctx.fillStyle = 'rgba(182, 172, 160, ' + (0.14 * light).toFixed(2) + ')';
        ctx.fillRect(px + 6 + (hash % 20), py + 10 + ((hash * 5) % 22), 14, 3);
      }
      if (hash % 4 === 2) {
        ctx.fillStyle = 'rgba(18, 15, 14, ' + (0.28 * light).toFixed(2) + ')';
        ctx.fillRect(px + 12 + ((hash * 3) % 18), py + 26 + (hash % 12), 8, 4);
      }
      if (hash % 5 === 1) {
        ctx.fillStyle = 'rgba(210, 195, 175, ' + (0.11 * light).toFixed(2) + ')';
        ctx.fillRect(px + 20 + (hash % 14), py + 8 + ((hash * 7) % 26), 4, 2);
      }
    }

    function drawForestTreesWall(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#1a1716';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = '#292422';
        ctx.fillRect(px + 10 + (hash % 8), py + 6, 12, TILE_SIZE - 10);
        ctx.fillRect(px + 26 - (hash % 6), py + 12, 10, TILE_SIZE - 14);
        return;
      }
      var r = Math.round(24 + 28 * light);
      var g = Math.round(21 + 24 * light);
      var b = Math.round(20 + 21 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Charred tree trunks and splintered boughs
      for (var t = 0; t < 2; t++) {
        var tx = px + 8 + t * 20 + ((hash + t * 5) % 7) - 3;
        var tw = 11 + ((hash + t) % 4);
        var topY = py + 2 + ((hash + t * 3) % 7);
        ctx.fillStyle = 'rgb(' + Math.round(38 + 34 * light) + ',' + Math.round(33 + 29 * light) + ',' + Math.round(30 + 24 * light) + ')';
        ctx.fillRect(tx, topY, tw, TILE_SIZE - topY);
        ctx.fillStyle = 'rgba(18, 14, 12, 0.55)';
        ctx.fillRect(tx + tw - 3, topY, 3, TILE_SIZE - topY);
        ctx.fillStyle = 'rgba(195, 178, 155, ' + (0.16 * light).toFixed(2) + ')';
        ctx.fillRect(tx + 1, topY + 2, 2, TILE_SIZE - topY - 4);
        // Dark canopy / charred branch stub
        ctx.strokeStyle = 'rgba(54, 46, 40, ' + (0.7 + 0.25 * light).toFixed(2) + ')';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tx + tw * 0.5, topY + 12);
        ctx.lineTo(tx + (t === 0 ? -5 : tw + 6), topY + 4);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10, 8, 7, 0.36)';
      ctx.fillRect(px, py + TILE_SIZE - 4, TILE_SIZE, 4);
    }

    function drawDryGrassTile(px, py, tx, ty, light, exploredOnly, hash, now) {
      if (drawPaintedTileShaded('t_grass', px, py, tx, ty, light, exploredOnly, 'ash_forest')) {
        return;
      }
      if (exploredOnly) {
        ctx.fillStyle = '#252118';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(92, 82, 56, 0.45)';
        ctx.lineWidth = 1.2;
        for (var eg = 0; eg < 4; eg++) {
          var ex = px + 8 + eg * 10;
          ctx.beginPath();
          ctx.moveTo(ex, py + 34);
          ctx.lineTo(ex + 2, py + 22);
          ctx.stroke();
        }
        return;
      }
      var r = Math.round(62 + 64 * light);
      var g = Math.round(54 + 54 * light);
      var b = Math.round(34 + 30 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Dry straw/grass blade tufts
      var sway = prefersReducedMotion() ? 0 : Math.sin(now * 0.0022 + tx * 0.7 + ty * 1.1) * 1.4;
      for (var bi = 0; bi < 6; bi++) {
        var bx = px + 6 + bi * 7 + ((hash + bi * 3) % 4);
        var by = py + 16 + ((hash + bi * 11) % 24);
        var h = 9 + ((hash + bi) % 5);
        ctx.strokeStyle = bi % 2 === 0
          ? 'rgba(196, 174, 112, ' + (0.55 + 0.35 * light).toFixed(2) + ')'
          : 'rgba(156, 134, 82, ' + (0.55 + 0.35 * light).toFixed(2) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + sway * 0.6, by - h * 0.55, bx + sway + (bi % 2 === 0 ? -2.5 : 2.5), by - h);
        ctx.stroke();
      }
    }

    // Burning ground is drawn in two passes so neighbouring tiles melt into one fire:
    // first the soft glowing beds of all tiles, then the flames.
    function drawBurningGroundBed(px, py, tx, ty, turnsLeft, now) {
      var hash = (tx * 37 + ty * 59) & 31;
      var pulse = prefersReducedMotion() ? 0.85 : 0.76 + 0.24 * Math.sin(now * 0.009 + hash);
      var k = turnsLeft >= 2 ? 1 : 0.75;
      var cx = px + TILE_SIZE / 2;
      var cy = py + TILE_SIZE / 2;
      var bed = ctx.createRadialGradient(cx, cy, 4, cx, cy, 37);
      bed.addColorStop(0, 'rgba(255, 150, 48, ' + (0.72 * pulse * k).toFixed(2) + ')');
      bed.addColorStop(0.5, 'rgba(206, 66, 16, ' + (0.62 * k).toFixed(2) + ')');
      bed.addColorStop(0.78, 'rgba(92, 26, 8, ' + (0.42 * k).toFixed(2) + ')');
      bed.addColorStop(1, 'rgba(40, 12, 6, 0)');
      ctx.fillStyle = bed;
      ctx.fillRect(cx - 38, cy - 38, 76, 76);
    }

    function drawBurningGroundTile(px, py, tx, ty, turnsLeft, now) {
      var reduced = prefersReducedMotion();
      var hash = (tx * 37 + ty * 59) & 31;
      var strong = turnsLeft >= 2;
      ctx.save();
      // A back row and a front row of tongues, scattered so that no grid shows
      for (var fi = 0; fi < 6; fi++) {
        var back = fi < 3;
        if (!strong && fi % 3 === 1) continue;
        var r1 = ((hash * 7 + fi * 13) % 11) - 5;
        var r2 = ((hash * 5 + fi * 17) % 9) - 4;
        var bx = px + (back ? 6 : 14) + (fi % 3) * 16 + r1;
        var by = py + (back ? 25 : 43) + r2;
        var ph = now * 0.011 + hash + fi * 1.9;
        var sw = reduced ? 0 : Math.sin(ph) * 3.4;
        var fh = (strong ? 25 : 17) + ((hash + fi * 5) % 8) + (reduced ? 0 : Math.cos(ph * 1.4) * 3.5);
        var hw = strong ? 9 : 7;
        var layers = [
          ['rgba(226, 74, 18, 0.62)', 1, 1],
          ['rgba(255, 146, 40, 0.80)', 0.68, 0.74],
          ['rgba(255, 232, 138, 0.92)', 0.34, 0.46]
        ];
        for (var li = 0; li < layers.length; li++) {
          var w = hw * layers[li][1];
          var h = fh * layers[li][2];
          ctx.fillStyle = layers[li][0];
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.bezierCurveTo(bx - w * 1.5, by - h * 0.12, bx - w * 0.55, by - h * 0.6, bx + sw * layers[li][2], by - h);
          ctx.bezierCurveTo(bx + w * 0.75, by - h * 0.55, bx + w * 1.5, by - h * 0.12, bx, by);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function drawGrassWillCatchEdge(px, py, tx, ty, now) {
      var reduced = prefersReducedMotion();
      var pulse = reduced ? 0.85 : 0.55 + 0.45 * Math.sin(now * 0.012 + tx + ty);
      ctx.save();
      // Dark backing stroke keeps the catching-grass warning crisp even beside bright firelight
      ctx.strokeStyle = 'rgba(16, 8, 4, 0.78)';
      ctx.lineWidth = 4.6;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

      // Glowing amber-orange edge + dashed perimeter + corner spark diamonds (non-color readable!)
      ctx.strokeStyle = 'rgba(255, 166, 52, ' + (0.72 + 0.28 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.setLineDash([]);

      // Inner warm glow border
      ctx.strokeStyle = 'rgba(255, 228, 128, ' + (0.4 + 0.3 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px + 5.5, py + 5.5, TILE_SIZE - 11, TILE_SIZE - 11);

      // Corner ember spark pips (shape cue independent of color)
      ctx.fillStyle = 'rgba(255, 232, 138, ' + (0.78 + 0.22 * pulse).toFixed(2) + ')';
      ctx.strokeStyle = 'rgba(16, 8, 4, 0.85)';
      ctx.lineWidth = 1.2;
      var corners = [[px + 7, py + 7], [px + TILE_SIZE - 7, py + 7], [px + 7, py + TILE_SIZE - 7], [px + TILE_SIZE - 7, py + TILE_SIZE - 7]];
      for (var c = 0; c < corners.length; c++) {
        var cx = corners[c][0];
        var cy = corners[c][1];
        ctx.beginPath();
        ctx.moveTo(cx, cy - 3.4);
        ctx.lineTo(cx + 3.4, cy);
        ctx.lineTo(cx, cy + 3.4);
        ctx.lineTo(cx - 3.4, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawWaterTrough(px, py, light, exploredOnly, refillTurns, now) {
      var S = getSpritesApi();
      var isEmpty = refillTurns > 0;
      var sprName = isEmpty ? 'd_trough_empty' : 'd_trough';
      ctx.save();
      if (exploredOnly) ctx.globalAlpha = 0.5;
      drawSoftShadow(px + 24, py + 41, 17, 5, exploredOnly ? 0.25 : 0.48);

      var drewSprite = false;
      if (S && S.isReady && S.isReady(sprName)) {
        var res = S.drawSingleSprite(ctx, sprName, px + 24, py + 43, {
          backingScale: backingScale
        });
        if (res) drewSprite = true;
      }

      if (!drewSprite) {
        var l = exploredOnly ? 0.3 : Math.max(0.4, light);
        var stoneR = Math.round(74 + 44 * l);
        var stoneG = Math.round(70 + 40 * l);
        var stoneB = Math.round(66 + 36 * l);
        // Stone / iron-banded trough body
        ctx.fillStyle = 'rgb(' + stoneR + ',' + stoneG + ',' + stoneB + ')';
        ctx.strokeStyle = '#181412';
        ctx.lineWidth = 1.8;
        ctx.fillRect(px + 6, py + 14, 36, 26);
        ctx.strokeRect(px + 6, py + 14, 36, 26);

        // Iron corner bands
        ctx.fillStyle = '#3c4248';
        ctx.fillRect(px + 6, py + 24, 36, 3);
        ctx.fillRect(px + 6, py + 34, 36, 3);

        // Basin interior
        if (!isEmpty) {
          var shimmer = prefersReducedMotion() ? 0 : Math.sin(now * 0.005 + px * 0.1) * 2;
          ctx.fillStyle = '#2a7da6';
          ctx.fillRect(px + 9, py + 16, 30, 12);
          ctx.fillStyle = '#6ec8ed';
          ctx.fillRect(px + 11, py + 17, 26, 6);
          ctx.fillStyle = 'rgba(220, 248, 255, 0.78)';
          ctx.fillRect(px + 14 + shimmer, py + 19, 10, 2);
          ctx.fillRect(px + 24 - shimmer, py + 23, 8, 1.8);
          ctx.strokeStyle = '#a8e4ff';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + 9.5, py + 16.5, 29, 11);
        } else {
          ctx.fillStyle = '#1b1816';
          ctx.fillRect(px + 9, py + 16, 30, 12);
          ctx.strokeStyle = '#47403a';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(px + 14, py + 18);
          ctx.lineTo(px + 22, py + 26);
          ctx.moveTo(px + 31, py + 17);
          ctx.lineTo(px + 26, py + 25);
          ctx.stroke();
        }
      }

      // Countdown badge on empty refilling trough
      if (isEmpty && !exploredOnly) {
        ctx.fillStyle = 'rgba(18, 28, 36, 0.9)';
        ctx.strokeStyle = '#7ec8eb';
        ctx.lineWidth = 1.2;
        ctx.fillRect(px + 15, py + 4, 18, 14);
        ctx.strokeRect(px + 15.5, py + 4.5, 17, 13);
        ctx.fillStyle = '#cbeeff';
        ctx.font = 'bold 10.5px ' + CANVAS_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(refillTurns), px + 24, py + 11.5);
      }
      ctx.restore();
    }

    function drawAshPile(pile, px, py, now, exploredOnly) {
      var S = getSpritesApi();
      var reduced = prefersReducedMotion();
      ctx.save();
      if (exploredOnly) ctx.globalAlpha = 0.45;
      var drewSprite = false;
      if (S && S.isReady && S.isReady('cinder_pile')) {
        var res = S.drawSingleSprite(ctx, 'cinder_pile', px + 24, py + 41, {
          backingScale: backingScale
        });
        if (res) drewSprite = true;
      }
      if (!drewSprite) {
        // Charred ash mound with glowing embers inside
        ctx.fillStyle = 'rgba(14, 12, 11, 0.55)';
        ctx.beginPath();
        ctx.ellipse(px + 24, py + 38, 16, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#6e6964';
        ctx.strokeStyle = '#c4bcb4';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px + 9, py + 37);
        ctx.quadraticCurveTo(px + 16, py + 22, px + 24, py + 21);
        ctx.quadraticCurveTo(px + 33, py + 22, px + 39, py + 37);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing ember eye/core inside ash
        var emberA = reduced ? 0.8 : 0.55 + 0.45 * Math.sin(now * 0.01 + pile.x * 2);
        ctx.fillStyle = 'rgba(255, 142, 62, ' + emberA.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(px + 24, py + 31, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 232, 150, ' + emberA.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(px + 24, py + 31, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Always show turn counter on the pile
      if (!exploredOnly) {
        var turns = Math.max(1, pile.turnsRemaining || 1);
        ctx.fillStyle = 'rgba(24, 18, 16, 0.92)';
        ctx.strokeStyle = turns <= 1 ? '#ff9d4d' : '#d8cfc6';
        ctx.lineWidth = 1.3;
        ctx.fillRect(px + 15, py + 8, 18, 15);
        ctx.strokeRect(px + 15.5, py + 8.5, 17, 14);
        ctx.fillStyle = turns <= 1 ? '#ffe08a' : '#f2ece4';
        ctx.font = 'bold 11px ' + CANVAS_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(turns), px + 24, py + 16);
      }
      ctx.restore();
    }

    function drawWaterHighlights(px, py, tx, ty, light, now) {
      var reduced = prefersReducedMotion();
      var phase = reduced ? 0 : now * 0.0022 + tx * 0.9 + ty * 1.3;
      var shift1 = reduced ? 0 : Math.sin(phase) * 4;
      var shift2 = reduced ? 0 : Math.cos(phase * 0.8 + 1.1) * 4;
      var alpha = (0.14 + 0.16 * light).toFixed(2);
      ctx.fillStyle = 'rgba(138, 222, 230, ' + alpha + ')';
      ctx.fillRect(px + 8 + shift1, py + 13, 14, 2);
      ctx.fillRect(px + 22 + shift2, py + 28, 16, 2);
      ctx.fillStyle = 'rgba(190, 245, 240, ' + (0.08 + 0.1 * light).toFixed(2) + ')';
      ctx.fillRect(px + 14 - shift2 * 0.6, py + 38, 10, 1.5);
    }

    function drawDeepWater(px, py, tx, ty, light, exploredOnly, now) {
      if (drawPaintedTileShaded('t_water', px, py, tx, ty, light, exploredOnly, true)) {
        if (!exploredOnly) {
          drawWaterHighlights(px, py, tx, ty, light, now);
        }
        return;
      }
      if (exploredOnly) {
        ctx.fillStyle = '#0d1b22';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = 'rgba(42, 86, 104, 0.28)';
        ctx.fillRect(px + 9, py + 15, 13, 2);
        ctx.fillRect(px + 23, py + 31, 14, 2);
        return;
      }
      var r = Math.round(12 + 16 * light);
      var g = Math.round(32 + 46 * light);
      var b = Math.round(42 + 54 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      drawWaterHighlights(px, py, tx, ty, light, now);
    }

    function drawReedsWall(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#131d16';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = '#223326';
        ctx.lineWidth = 1.5;
        for (var er = 0; er < 4; er++) {
          var ex = px + 7 + er * 11 + ((hash + er) % 3);
          ctx.beginPath();
          ctx.moveTo(ex, py + TILE_SIZE - 2);
          ctx.lineTo(ex + (er % 2 === 0 ? -2 : 2), py + 6);
          ctx.stroke();
        }
        return;
      }
      var r = Math.round(20 + 26 * light);
      var g = Math.round(34 + 44 * light);
      var b = Math.round(20 + 22 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Dense reed stalks and cattail heads
      for (var i = 0; i < 6; i++) {
        var bx = px + 5 + i * 7.5 + ((hash + i * 3) % 3) - 1;
        var lean = ((hash + i) % 3 - 1) * 2.5;
        var topY = py + 3 + ((hash + i * 5) % 9);
        ctx.strokeStyle = i % 2 === 0
          ? 'rgba(84, 128, 68, ' + (0.58 + 0.34 * light).toFixed(2) + ')'
          : 'rgba(118, 148, 82, ' + (0.5 + 0.36 * light).toFixed(2) + ')';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(bx, py + TILE_SIZE);
        ctx.quadraticCurveTo(bx + lean * 0.5, py + 24, bx + lean, topY);
        ctx.stroke();
        if ((hash + i) % 4 === 0) {
          ctx.fillStyle = 'rgba(92, 62, 34, ' + (0.72 + 0.25 * light).toFixed(2) + ')';
          ctx.fillRect(bx + lean - 1.5, topY + 2, 3.2, 8);
        }
      }
      ctx.fillStyle = 'rgba(10, 16, 10, 0.35)';
      ctx.fillRect(px, py + TILE_SIZE - 4, TILE_SIZE, 4);
    }

    function drawMarshFloor(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#121814';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(32, 48, 38, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        return;
      }
      var r = Math.round(28 + 44 * light);
      var g = Math.round(35 + 48 * light);
      var b = Math.round(24 + 28 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Mud mottling and small sedge tufts
      if (hash % 3 === 0) {
        ctx.fillStyle = 'rgba(16, 24, 16, ' + (0.28 * light).toFixed(2) + ')';
        ctx.fillRect(px + 6 + (hash % 18), py + 12 + ((hash * 3) % 20), 12, 6);
      }
      if (hash % 4 === 1) {
        ctx.strokeStyle = 'rgba(112, 152, 84, ' + (0.45 * light).toFixed(2) + ')';
        ctx.lineWidth = 1.3;
        var tx = px + 10 + (hash % 24);
        var ty = py + 24 + ((hash * 5) % 16);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - 3, ty - 6);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + 3, ty - 5);
        ctx.stroke();
      }
    }

    function drawMooringPost(px, py, light, exploredOnly) {
      ctx.save();
      if (exploredOnly) {
        ctx.globalAlpha = 0.5;
      }
      var l = exploredOnly ? 0.28 : Math.max(0.35, light);
      // Ground shadow
      drawSoftShadow(px + 25, py + 41, 13, 4.5, exploredOnly ? 0.25 : 0.48);

      // Timber bollard extending slightly taller than one tile (~54px tall, top at py - 12)
      var topY = py - 12;
      var botY = py + 41;
      var postX = px + 17;
      var postW = 14;
      var postH = botY - topY;

      var r = Math.round(78 + 46 * l);
      var g = Math.round(64 + 34 * l);
      var b = Math.round(48 + 22 * l);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.strokeStyle = exploredOnly ? '#383028' : '#18120c';
      ctx.lineWidth = 1.6;
      ctx.fillRect(postX, topY, postW, postH);
      ctx.strokeRect(postX, topY, postW, postH);

      // Weathered beveled top cap & wood grain highlights
      ctx.fillStyle = 'rgb(' + Math.min(255, r + 32) + ',' + Math.min(255, g + 26) + ',' + Math.min(255, b + 18) + ')';
      ctx.fillRect(postX + 1, topY + 1, postW - 2, 5);
      ctx.fillStyle = 'rgba(235, 212, 174, ' + (0.22 * l).toFixed(2) + ')';
      ctx.fillRect(postX + 2, topY + 6, 3, postH - 9);
      ctx.fillStyle = 'rgba(18, 12, 8, 0.35)';
      ctx.fillRect(postX + postW - 4, topY + 6, 3, postH - 8);
      ctx.strokeStyle = 'rgba(30, 22, 14, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(postX + 6, topY + 8);
      ctx.lineTo(postX + 6, botY - 5);
      ctx.moveTo(postX + 10, topY + 11);
      ctx.lineTo(postX + 10, botY - 7);
      ctx.stroke();

      // Coiled hemp rope around the upper-middle of the post
      ctx.strokeStyle = exploredOnly ? '#6d5e42' : '#c9ae78';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (var ri = 0; ri < 3; ri++) {
        var ry = py + 5 + ri * 4.5;
        ctx.beginPath();
        ctx.moveTo(postX - 1.5, ry);
        ctx.quadraticCurveTo(postX + postW * 0.5, ry + 2.5, postX + postW + 1.5, ry - 0.5);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(36, 26, 14, 0.55)';
      ctx.lineWidth = 0.9;
      for (var ri2 = 0; ri2 < 3; ri2++) {
        var ry2 = py + 6.5 + ri2 * 4.5;
        ctx.beginPath();
        ctx.moveTo(postX - 1, ry2);
        ctx.lineTo(postX + postW + 1, ry2 - 0.5);
        ctx.stroke();
      }

      // Bolted iron mooring ring hanging from the post
      ctx.fillStyle = '#474f57';
      ctx.strokeStyle = '#121518';
      ctx.lineWidth = 1.2;
      ctx.fillRect(postX + postW - 2, py + 19, 5, 5);
      ctx.strokeRect(postX + postW - 2, py + 19, 5, 5);
      ctx.strokeStyle = exploredOnly ? '#5d6872' : '#aebcc7';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(postX + postW + 4, py + 25, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#14181c';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(postX + postW + 4, py + 25, 5.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    // Water closing over the feet: a soft oval pool with a slowly breathing ripple
    function drawWaterSubmergeStrip(px, py, now) {
      var wave = prefersReducedMotion() ? 0 : Math.sin(now * 0.003 + px * 0.08) * 1.4;
      ctx.save();
      ctx.fillStyle = 'rgba(16, 50, 60, 0.72)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 42, 19, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 216, 214, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 42, 20 + wave, 6.6 + wave * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function drawPaintedStairs(px, py, light, exploredOnly) {
      var S = getSpritesApi();
      var img = S && S.getScaledSprite ? S.getScaledSprite('t_stairs', TILE_SIZE, TILE_SIZE, backingScale, false) : null;
      if (!img) return false;
      ctx.drawImage(img, px, py, TILE_SIZE, TILE_SIZE);
      shadeTile(px, py, exploredOnly ? 0 : Math.max(0.6, light), false);
      ctx.strokeStyle = exploredOnly ? '#5e6573' : '#c9a664';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      return true;
    }

    function drawWall(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#191b20';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = '#252931';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        ctx.beginPath();
        ctx.moveTo(px, py + 16.5);
        ctx.lineTo(px + TILE_SIZE, py + 16.5);
        ctx.moveTo(px, py + 32.5);
        ctx.lineTo(px + TILE_SIZE, py + 32.5);
        ctx.stroke();
        return;
      }

      var r = Math.round(32 + 46 * light);
      var g = Math.round(28 + 38 * light);
      var b = Math.round(23 + 25 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      ctx.strokeStyle = 'rgba(10, 8, 6, ' + (0.48 + 0.25 * light).toFixed(2) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py + 16);
      ctx.lineTo(px + TILE_SIZE, py + 16);
      ctx.moveTo(px, py + 32);
      ctx.lineTo(px + TILE_SIZE, py + 32);
      var v1 = hash % 2 === 0 ? 22 : 14;
      var v2 = hash % 3 === 0 ? 34 : 28;
      ctx.moveTo(px + v1, py);
      ctx.lineTo(px + v1, py + 16);
      ctx.moveTo(px + v2, py + 16);
      ctx.lineTo(px + v2, py + 32);
      ctx.moveTo(px + 18, py + 32);
      ctx.lineTo(px + 18, py + TILE_SIZE);
      ctx.stroke();

      ctx.fillStyle = 'rgba(245, 210, 140, ' + (0.14 * light).toFixed(2) + ')';
      ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, 3);
      ctx.fillRect(px + 1, py + 17, TILE_SIZE - 2, 1.5);
      if (hash % 5 === 0) {
        ctx.fillStyle = 'rgba(78, 108, 72, ' + (0.28 * light).toFixed(2) + ')';
        ctx.fillRect(px + 6, py + 33, 8, 4);
      }
    }

    function drawFloor(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#121317';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(30, 34, 42, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        return;
      }

      var r = Math.round(22 + 50 * light);
      var g = Math.round(19 + 38 * light);
      var b = Math.round(16 + 23 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      ctx.fillStyle = 'rgba(12, 9, 6, 0.36)';
      ctx.fillRect(px, py, TILE_SIZE, 1);
      ctx.fillRect(px, py, 1, TILE_SIZE);
      if (hash % 3 === 0) {
        ctx.fillRect(px + 24, py + 1, 1, 22);
      }
      if (hash % 4 === 0) {
        ctx.fillStyle = 'rgba(220, 175, 105, ' + (0.14 * light).toFixed(2) + ')';
        ctx.fillRect(px + 9 + (hash % 21), py + 10 + ((hash * 5) % 24), 3, 2);
      }
      if (hash % 7 === 0) {
        ctx.fillStyle = 'rgba(14, 11, 8, ' + (0.3 * light).toFixed(2) + ')';
        ctx.fillRect(px + 12 + (hash % 17), py + 28, 7, 3);
      }
    }

    function drawStairs(px, py, light, exploredOnly) {
      drawFloor(px, py, light, exploredOnly, 1);
      ctx.save();
      ctx.globalAlpha = exploredOnly ? 0.55 : 0.96;
      ctx.fillStyle = '#0a0806';
      ctx.fillRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
      ctx.strokeStyle = exploredOnly ? '#5e6573' : '#c9a664';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
      for (var s = 0; s < 5; s++) {
        var inset = 8 + s * 3;
        var stepW = TILE_SIZE - inset * 2;
        ctx.fillStyle = exploredOnly
          ? 'rgb(' + (92 - s * 10) + ',' + (98 - s * 10) + ',' + (112 - s * 10) + ')'
          : 'rgb(' + (212 - s * 22) + ',' + (182 - s * 20) + ',' + (120 - s * 16) + ')';
        ctx.fillRect(px + inset, py + 8 + s * 6, stepW, 4);
      }
      ctx.fillStyle = exploredOnly ? '#a4adbd' : '#fff2c2';
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 41);
      ctx.lineTo(px + 15, py + 31);
      ctx.lineTo(px + 33, py + 31);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawItemFallback(item, px, py) {
      ctx.save();
      ctx.fillStyle = 'rgba(240, 210, 145, 0.12)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 36, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (item.type === 'potion') {
        ctx.fillStyle = '#c83d46';
        ctx.strokeStyle = '#f5dec9';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(px + 24, py + 29, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d9c5a6';
        ctx.fillRect(px + 20, py + 13, 8, 7);
        ctx.strokeRect(px + 20, py + 13, 8, 7);
        ctx.fillStyle = '#8b5e34';
        ctx.fillRect(px + 21, py + 10, 6, 4);
        ctx.fillStyle = 'rgba(255, 240, 230, 0.7)';
        ctx.beginPath();
        ctx.arc(px + 20, py + 25, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.type === 'oil') {
        ctx.fillStyle = '#c78c28';
        ctx.strokeStyle = '#f7e4bc';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(px + 17, py + 19);
        ctx.lineTo(px + 31, py + 19);
        ctx.lineTo(px + 33, py + 37);
        ctx.lineTo(px + 15, py + 37);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#6f481b';
        ctx.fillRect(px + 21, py + 12, 6, 7);
        ctx.strokeRect(px + 21, py + 12, 6, 7);
        ctx.fillStyle = '#f6cc68';
        ctx.fillRect(px + 18, py + 24, 12, 4);
      } else if (item.type === 'bolts') {
        // Bundle of crossbow bolts: angled wooden shafts, steel tips, pale fletching, leather strap
        var boltTipColor =
          item.boltType === 'fire'
            ? '#ff9342'
            : item.boltType === 'barbed'
              ? '#9ed4f5'
              : '#d4dee8';
        var strapColor =
          item.boltType === 'fire'
            ? '#e85f24'
            : item.boltType === 'barbed'
              ? '#5a9bc4'
              : '#d9a441';
        var offsets = [-4, 0, 4];
        for (var bi = 0; bi < offsets.length; bi++) {
          var ox = offsets[bi];
          ctx.strokeStyle = '#8b5e34';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(px + 15 + ox, py + 35);
          ctx.lineTo(px + 30 + ox, py + 14);
          ctx.stroke();

          // Arrowhead
          ctx.fillStyle = boltTipColor;
          ctx.strokeStyle = '#252b32';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + 32 + ox, py + 11);
          ctx.lineTo(px + 27 + ox, py + 15);
          ctx.lineTo(px + 31 + ox, py + 17);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Pale fletching
          ctx.strokeStyle = '#efe2c8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px + 17 + ox, py + 32);
          ctx.lineTo(px + 13 + ox, py + 33);
          ctx.moveTo(px + 15 + ox, py + 35);
          ctx.lineTo(px + 17 + ox, py + 37);
          ctx.stroke();
        }
        // Leather tie strap across bundle
        ctx.strokeStyle = strapColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(px + 18, py + 24);
        ctx.lineTo(px + 29, py + 28);
        ctx.stroke();
      } else if (item.type === 'gear') {
        var gid = item.gearId;
        if (gid === 'boarhide_vest') {
          ctx.fillStyle = '#7c4c2a';
          ctx.strokeStyle = '#efd8b8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(px + 11, py + 14);
          ctx.lineTo(px + 19, py + 12);
          ctx.lineTo(px + 24, py + 17);
          ctx.lineTo(px + 29, py + 12);
          ctx.lineTo(px + 37, py + 14);
          ctx.lineTo(px + 34, py + 37);
          ctx.lineTo(px + 14, py + 37);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#e5be72';
          var studs = [[18, 22], [30, 22], [18, 30], [30, 30], [24, 26]];
          for (var s = 0; s < studs.length; s++) {
            ctx.fillRect(px + studs[s][0] - 1, py + studs[s][1] - 1, 3, 3);
          }
        } else if (gid === 'salt_charm') {
          ctx.strokeStyle = '#d4c8ad';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px + 24, py + 14, 5, Math.PI, 0);
          ctx.stroke();
          ctx.fillStyle = '#ece6d5';
          ctx.strokeStyle = '#8b7b62';
          ctx.beginPath();
          ctx.moveTo(px + 19, py + 19);
          ctx.lineTo(px + 29, py + 19);
          ctx.lineTo(px + 33, py + 34);
          ctx.lineTo(px + 24, py + 38);
          ctx.lineTo(px + 15, py + 34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#a4947a';
          ctx.beginPath();
          ctx.moveTo(px + 19, py + 24);
          ctx.lineTo(px + 29, py + 32);
          ctx.moveTo(px + 29, py + 24);
          ctx.lineTo(px + 19, py + 32);
          ctx.stroke();
        } else if (gid === 'flint_ring') {
          ctx.strokeStyle = '#d6b06b';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(px + 24, py + 28, 9, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ff7b24';
          ctx.beginPath();
          ctx.arc(px + 24, py + 18, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff0a6';
          ctx.beginPath();
          ctx.arc(px + 24, py + 17, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (gid === 'whetstone_gloves') {
          ctx.fillStyle = '#c4cdd4';
          ctx.strokeStyle = '#2a3138';
          ctx.lineWidth = 1.6;
          ctx.fillRect(px + 11, py + 18, 10, 17);
          ctx.strokeRect(px + 11, py + 18, 10, 17);
          ctx.fillRect(px + 19, py + 23, 4, 7);
          ctx.strokeRect(px + 19, py + 23, 4, 7);
          ctx.fillRect(px + 27, py + 15, 10, 17);
          ctx.strokeRect(px + 27, py + 15, 10, 17);
          ctx.fillRect(px + 25, py + 20, 4, 7);
          ctx.strokeRect(px + 25, py + 20, 4, 7);
        } else if (gid === 'bog_boots') {
          ctx.fillStyle = '#627543';
          ctx.strokeStyle = '#e5ebd2';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px + 12, py + 13);
          ctx.lineTo(px + 20, py + 13);
          ctx.lineTo(px + 20, py + 31);
          ctx.lineTo(px + 24, py + 34);
          ctx.lineTo(px + 24, py + 37);
          ctx.lineTo(px + 11, py + 37);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px + 26, py + 11);
          ctx.lineTo(px + 34, py + 11);
          ctx.lineTo(px + 34, py + 29);
          ctx.lineTo(px + 38, py + 32);
          ctx.lineTo(px + 38, py + 35);
          ctx.lineTo(px + 25, py + 35);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (gid === 'waders') {
          ctx.fillStyle = '#3f5243';
          ctx.strokeStyle = '#cfe0d2';
          ctx.lineWidth = 1.5;
          ctx.fillRect(px + 14, py + 11, 20, 12);
          ctx.strokeRect(px + 14, py + 11, 20, 12);
          ctx.fillRect(px + 14, py + 23, 8, 15);
          ctx.strokeRect(px + 14, py + 23, 8, 15);
          ctx.fillRect(px + 26, py + 23, 8, 15);
          ctx.strokeRect(px + 26, py + 23, 8, 15);
          ctx.fillStyle = '#8aa88e';
          ctx.fillRect(px + 14, py + 11, 20, 3);
        } else if (gid === 'beaked_mask') {
          ctx.fillStyle = '#d9cfb8';
          ctx.strokeStyle = '#473e30';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px + 21, py + 22, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px + 24, py + 20);
          ctx.lineTo(px + 39, py + 28);
          ctx.lineTo(px + 24, py + 31);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#243a36';
          ctx.beginPath();
          ctx.arc(px + 20, py + 20, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (gid === 'bog_lantern') {
          ctx.strokeStyle = '#c4a66a';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(px + 24, py + 12, 4, Math.PI, 0);
          ctx.stroke();
          ctx.fillStyle = '#3d3324';
          ctx.fillRect(px + 17, py + 15, 14, 4);
          ctx.fillRect(px + 17, py + 34, 14, 4);
          ctx.fillStyle = '#9ef08a';
          ctx.strokeStyle = '#e6d6a6';
          ctx.lineWidth = 1.4;
          ctx.fillRect(px + 18, py + 19, 12, 15);
          ctx.strokeRect(px + 18, py + 19, 12, 15);
          ctx.fillStyle = '#f2ffcf';
          ctx.beginPath();
          ctx.arc(px + 24, py + 26, 3.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (gid === 'ash_cloak') {
          ctx.fillStyle = '#5a5450';
          ctx.strokeStyle = '#dfd6cc';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(px + 18, py + 12);
          ctx.lineTo(px + 30, py + 12);
          ctx.lineTo(px + 37, py + 36);
          ctx.lineTo(px + 24, py + 39);
          ctx.lineTo(px + 11, py + 36);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#d98a4a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px + 13, py + 34);
          ctx.lineTo(px + 24, py + 37);
          ctx.lineTo(px + 35, py + 34);
          ctx.stroke();
          ctx.fillStyle = '#d9a441';
          ctx.beginPath();
          ctx.arc(px + 24, py + 16, 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (gid === 'quenched_tongs') {
          // Crossed smithy tongs with pale blue-silver quenched jaws
          ctx.strokeStyle = '#4e565e';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(px + 14, py + 37);
          ctx.lineTo(px + 29, py + 16);
          ctx.moveTo(px + 34, py + 37);
          ctx.lineTo(px + 19, py + 16);
          ctx.stroke();
          ctx.strokeStyle = '#9fd4ec';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(px + 19, py + 16);
          ctx.lineTo(px + 15, py + 11);
          ctx.lineTo(px + 22, py + 12);
          ctx.moveTo(px + 29, py + 16);
          ctx.lineTo(px + 33, py + 11);
          ctx.lineTo(px + 26, py + 12);
          ctx.stroke();
          ctx.fillStyle = '#d4e9f5';
          ctx.beginPath();
          ctx.arc(px + 24, py + 23, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (gid === 'charcoal_ward') {
          // Stitched ash-pouch amulet with a warm ember knot
          ctx.fillStyle = '#3b3735';
          ctx.strokeStyle = '#a89f96';
          ctx.lineWidth = 1.7;
          ctx.beginPath();
          ctx.moveTo(px + 20, py + 12);
          ctx.lineTo(px + 28, py + 12);
          ctx.lineTo(px + 35, py + 25);
          ctx.lineTo(px + 31, py + 37);
          ctx.lineTo(px + 17, py + 37);
          ctx.lineTo(px + 13, py + 25);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f09446';
          ctx.beginPath();
          ctx.arc(px + 24, py + 26, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffe29a';
          ctx.beginPath();
          ctx.arc(px + 24, py + 26, 1.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = '#bcd3e6';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(px + 16, py + 11);
          ctx.lineTo(px + 24, py + 21);
          ctx.lineTo(px + 32, py + 11);
          ctx.stroke();
          ctx.fillStyle = '#d9edff';
          ctx.strokeStyle = '#6d8ca6';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(px + 24, py + 28, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(px + 24, py + 22);
          ctx.lineTo(px + 24, py + 34);
          ctx.moveTo(px + 18, py + 28);
          ctx.lineTo(px + 30, py + 28);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function drawItem(item, px, py, now, animateBob) {
      var S = getSpritesApi();
      var reduced = prefersReducedMotion();
      var bob = animateBob && !reduced
        ? Math.sin(now * 0.004 + (item.x || 0) * 1.7 + (item.y || 0) * 2.3) * 2.2
        : 0;
      var spriteName = S ? S.selectItemSprite(item) : null;
      if (spriteName) {
        var shadowScale = 1 - Math.max(0, -bob) * 0.04;
        drawSoftShadow(px + 24, py + 40, 12 * shadowScale, 4 * shadowScale, 0.38);
        var entry = S.getSpriteEntry(spriteName);
        var iconH = entry && entry.cssH > 0 ? entry.cssH : ITEM_ICON_H;
        S.drawSingleSprite(ctx, spriteName, px + 24, py + 39 + bob, {
          backingScale: backingScale,
          cssHOverride: iconH
        });
        return;
      }

      ctx.save();
      if (bob !== 0) ctx.translate(0, bob);
      drawItemFallback(item, px, py);
      ctx.restore();
    }

    function drawSwordKeyBadge(anchorLeftX, badgeTopY, keyChar, blade) {
      ctx.save();
      var bw = 14;
      var bh = 12;
      var x = Math.round(anchorLeftX);
      var y = Math.round(badgeTopY);
      if (x + bw > LOGICAL_W - 2) x = Math.round(anchorLeftX - 28);
      if (x < 2) x = 2;
      if (y < 2) y = 2;
      if (y + bh > LOGICAL_H - 2) y = LOGICAL_H - 2 - bh;
      var isSilver = blade === 'silver';
      var bg = isSilver ? '#15283b' : '#262b30';
      var fg = isSilver ? '#cbe2f5' : '#d2dae0';
      var border = isSilver ? '#8ec5f2' : '#b0b8c0';
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.1;
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = fg;
      ctx.font = 'bold 9.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(keyChar, x + bw / 2, y + bh / 2 + 0.5);
      ctx.restore();
    }

    function drawTutorialBarredDoor(px, py, light, exploredOnly) {
      ctx.save();
      ctx.globalAlpha = exploredOnly ? 0.55 : 1;
      // Dark stone archway behind bars
      ctx.fillStyle = exploredOnly ? '#101216' : '#161310';
      ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.strokeStyle = exploredOnly ? '#434a57' : '#8a7355';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      // Heavy iron bars
      var barCol = exploredOnly ? '#535b66' : '#96a2ad';
      ctx.fillStyle = barCol;
      for (var bx = 9; bx <= 39; bx += 7.5) {
        ctx.fillRect(px + bx - 1.2, py + 4, 2.4, TILE_SIZE - 8);
      }
      // Crossbars & lock plate
      ctx.fillStyle = exploredOnly ? '#40464f' : '#6f7982';
      ctx.fillRect(px + 4, py + 15, TILE_SIZE - 8, 3);
      ctx.fillRect(px + 4, py + 31, TILE_SIZE - 8, 3);
      ctx.fillStyle = exploredOnly ? '#6d5e42' : '#d9a441';
      ctx.fillRect(px + 20, py + 20, 8, 9);
      ctx.restore();
    }

    // Bailiff's Strongroom: a dry barred alcove, three shelves of tagged goods and one empty space
    function drawStrongroom(state, camX, camY) {
      var room = state.map.strongroom;
      if (!room) return;
      var cols = NS.Strongroom.WIDTH;
      var w = state.map.width;
      var seen = false;
      var known = false;
      for (var i = 0; i < cols; i++) {
        var t = room.y * w + room.x + i;
        seen = seen || state.visible[t] === 1;
        known = known || state.map.explored[t] === 1;
      }
      if (!seen && !known) return;
      var W = TILE_SIZE * cols;
      var H = TILE_SIZE * 2;
      var step = (W - 12) / cols;
      var atBars = NS.Strongroom.isAtBars(state);
      ctx.save();
      ctx.translate(room.x * TILE_SIZE - camX, (room.y - 1) * TILE_SIZE - camY);
      // Stone frame, back wall, swept boards
      ctx.fillStyle = '#3b342b';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1d1711';
      ctx.fillRect(6, 10, W - 12, H - 14);
      ctx.fillStyle = '#3a2d1f';
      ctx.fillRect(6, H - 20, W - 12, 16);
      for (var s = 0; s < cols; s++) {
        var sx = 6 + s * step;
        var id = room.relics[s];
        var last = s === cols - 1;
        // Upper shelf with a tagged bundle, lower shelf for the relic
        ctx.fillStyle = '#6b4f30';
        ctx.fillRect(sx + 3, 30, step - 6, 4);
        ctx.fillRect(sx + 3, H - 24, step - 6, 5);
        if (!last) {
          ctx.fillStyle = '#4f4333';
          ctx.fillRect(sx + 9, 19, 17, 11);
        }
        if (last || (id && room.taken !== id && !room.taken)) {
          // Paper tag; the empty space has the old, yellowed one
          ctx.fillStyle = last ? '#c9a04a' : '#d9d2bf';
          ctx.fillRect(sx + step / 2 - 8, H - 22, 16, 8);
          ctx.fillStyle = last ? '#6f5320' : '#7d7666';
          ctx.fillRect(sx + step / 2 - 5, H - 19, 10, 1.5);
        }
        if (last || !id || room.taken === id) continue;
        if (room.taken) {
          ctx.fillStyle = '#4b5158';
          ctx.fillRect(sx + 3, 36, step - 6, H - 58);
          ctx.fillStyle = '#343a40';
          for (var sy = 42; sy < H - 26; sy += 7) ctx.fillRect(sx + 3, sy, step - 6, 2);
        } else {
          drawItem({ type: 'gear', gearId: id, glyph: '?', x: 0, y: 0 }, sx + step / 2 - 24, H - 64, 0, false);
        }
      }
      // Bars and lock; after the claim only the lock plate is gone
      ctx.fillStyle = '#8b96a0';
      for (var bx = 6 + step; bx < W - 10; bx += step) ctx.fillRect(bx - 1.5, 10, 3, H - 14);
      ctx.globalAlpha = 0.55;
      for (var tx = 6 + step / 2; tx < W; tx += step) ctx.fillRect(tx - 1, 10, 2, H - 14);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#66707a';
      ctx.fillRect(6, 13, W - 12, 3);
      ctx.fillRect(6, H - 9, W - 12, 3);
      if (!room.taken) {
        ctx.fillStyle = '#d9a441';
        ctx.fillRect(W / 2 - 6, H - 44, 12, 12);
        ctx.fillStyle = '#2a1d0c';
        ctx.fillRect(W / 2 - 1, H - 40, 2, 5);
      }
      ctx.strokeStyle = atBars ? '#f5d06b' : '#8a7355';
      ctx.lineWidth = atBars ? 3 : 2;
      ctx.strokeRect(5, 9, W - 10, H - 12);
      if (!seen) {
        ctx.fillStyle = 'rgba(10, 9, 8, 0.55)';
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    function drawTutorialMarker(state, camX, camY, now) {
      if (!state || !state.isTutorial || !NS.Tutorial || !NS.Tutorial.getActiveMarker) return;
      var marker = NS.Tutorial.getActiveMarker(state);
      if (!marker) return;
      var mIdx = marker.y * state.map.width + marker.x;
      if (!state.visible[mIdx] && !state.map.explored[mIdx]) return;

      var reduced = prefersReducedMotion();
      var pulse = reduced ? 0.72 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.0065));
      var px = marker.x * TILE_SIZE - camX;
      var py = marker.y * TILE_SIZE - camY;
      var cx = px + TILE_SIZE * 0.5;
      var cy = py + TILE_SIZE * 0.5;
      var isEnemy = marker.kind === 'enemy';
      var isDoor = marker.kind === 'door';
      var rgb = isEnemy ? '255, 198, 92' : isDoor ? '138, 232, 152' : '245, 212, 108';

      ctx.save();
      ctx.fillStyle = 'rgba(' + rgb + ', ' + (0.14 + 0.16 * pulse).toFixed(2) + ')';
      ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.strokeStyle = 'rgba(' + rgb + ', ' + (0.55 + 0.4 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 2.2;
      var inset = 3 + (reduced ? 0 : (1 - pulse) * 3);
      ctx.strokeRect(px + inset, py + inset, TILE_SIZE - inset * 2, TILE_SIZE - inset * 2);
      ctx.beginPath();
      ctx.arc(cx, cy, 10 + (reduced ? 2 : pulse * 5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function drawDoorFlashes(camX, camY, now) {
      if (!effects.doorFlashes || effects.doorFlashes.length === 0) return;
      var active = [];
      for (var i = 0; i < effects.doorFlashes.length; i++) {
        var df = effects.doorFlashes[i];
        var age = (now - df.start) / df.duration;
        if (age >= 1 || age < 0) continue;
        active.push(df);
        var fade = 1 - age;
        var px = df.x * TILE_SIZE - camX;
        var py = df.y * TILE_SIZE - camY;
        ctx.save();
        ctx.fillStyle = 'rgba(170, 245, 165, ' + (fade * 0.55).toFixed(2) + ')';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(255, 240, 160, ' + (fade * 0.92).toFixed(2) + ')';
        ctx.lineWidth = 3 * fade + 1;
        ctx.beginPath();
        ctx.arc(px + 24, py + 24, 10 + age * 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      effects.doorFlashes = active;
    }

    // Elites: each affix has its own colour, foot-ring pattern, and head emblem shape so
    // affixes stay readable even without colour.
    var ELITE_MARKERS = {
      armored: { color: '#b8d0e6', shape: 'shield', ring: 'double', mark: '◈' },
      hasted: { color: '#ffe14d', shape: 'bolt', ring: 'dashed', mark: '»' },
      smoldering: { color: '#ff7a2e', shape: 'flame', ring: 'spiked', mark: '▲' },
      leeching: { color: '#f05ad0', shape: 'drop', ring: 'concentric', mark: '♦' }
    };

    function getEliteMarker(affixId) {
      return Object.prototype.hasOwnProperty.call(ELITE_MARKERS, affixId)
        ? ELITE_MARKERS[affixId]
        : { color: '#ffffff', shape: 'crown', ring: 'solid', mark: '★' };
    }

    function drawEliteRing(x, y, affixId) {
      var marker = getEliteMarker(affixId);
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = marker.color;
      ctx.beginPath();
      ctx.ellipse(x, y - 2, 21, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (marker.ring === 'dashed' && typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([6, 4]);
      }
      ctx.beginPath();
      ctx.ellipse(x, y - 2, 21, 10, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#120d0a';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = marker.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

      if (marker.ring === 'double') {
        // Armored: heavy inner bezel ring
        ctx.beginPath();
        ctx.ellipse(x, y - 2, 16, 7.2, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#120d0a';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.strokeStyle = marker.color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (marker.ring === 'concentric') {
        // Leeching: inner siphon dot-ring
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.ellipse(x, y - 2, 15, 6.8, 0, 0, Math.PI * 2);
        ctx.strokeStyle = marker.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
      } else if (marker.ring === 'spiked') {
        // Smoldering: 6 ember barbs around the outer edge
        ctx.strokeStyle = '#120d0a';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (var si = 0; si < 6; si++) {
          var ang = (si * Math.PI) / 3;
          ctx.moveTo(x + Math.cos(ang) * 20, y - 2 + Math.sin(ang) * 9.5);
          ctx.lineTo(x + Math.cos(ang) * 25, y - 2 + Math.sin(ang) * 12.2);
        }
        ctx.stroke();
        ctx.strokeStyle = marker.color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawEliteCrown(x, y, affixId) {
      var marker = getEliteMarker(affixId);
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#120d0a';
      ctx.fillStyle = marker.color;

      if (marker.shape === 'shield') {
        // Armored: heater shield with dark inner plate cross
        ctx.beginPath();
        [[-6, -6], [6, -6], [6, 0], [0, 7], [-6, 0]].forEach(function (pt, i) {
          if (i) ctx.lineTo(x + pt[0], y + pt[1]);
          else ctx.moveTo(x + pt[0], y + pt[1]);
        });
        ctx.closePath();
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x, y + 4);
        ctx.moveTo(x - 3.5, y - 1);
        ctx.lineTo(x + 3.5, y - 1);
        ctx.strokeStyle = '#120d0a';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (marker.shape === 'bolt') {
        // Hasted: twin speed chevrons (>>)
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 5);
        ctx.lineTo(x - 1, y);
        ctx.lineTo(x - 6, y + 5);
        ctx.moveTo(x + 1, y - 5);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x + 1, y + 5);
        ctx.lineWidth = 4.4;
        ctx.strokeStyle = '#120d0a';
        ctx.stroke();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = marker.color;
        ctx.stroke();
      } else if (marker.shape === 'flame') {
        // Smoldering: pointed flame silhouette with dark inner core
        ctx.beginPath();
        [[0, -7], [5, -1], [6, 3], [3, 6], [-3, 6], [-6, 3], [-5, -1]].forEach(function (pt, i) {
          if (i) ctx.lineTo(x + pt[0], y + pt[1]);
          else ctx.moveTo(x + pt[0], y + pt[1]);
        });
        ctx.closePath();
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
        ctx.beginPath();
        [[0, -2], [2.5, 2], [0, 4.5], [-2.5, 2]].forEach(function (pt, i) {
          if (i) ctx.lineTo(x + pt[0], y + pt[1]);
          else ctx.moveTo(x + pt[0], y + pt[1]);
        });
        ctx.closePath();
        ctx.fillStyle = '#120d0a';
        ctx.fill();
      } else if (marker.shape === 'drop') {
        // Leeching: blood-drop diamond with dark hollow center
        ctx.beginPath();
        [[0, -7], [5.5, 1.5], [3.5, 6], [-3.5, 6], [-5.5, 1.5]].forEach(function (pt, i) {
          if (i) ctx.lineTo(x + pt[0], y + pt[1]);
          else ctx.moveTo(x + pt[0], y + pt[1]);
        });
        ctx.closePath();
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y + 2, 1.9, 0, Math.PI * 2);
        ctx.fillStyle = '#120d0a';
        ctx.fill();
      } else {
        ctx.beginPath();
        [[-7, 5], [-7, -4], [-3, 0], [0, -6], [3, 0], [7, -4], [7, 5]].forEach(function (pt, i) {
          if (i) ctx.lineTo(x + pt[0], y + pt[1]);
          else ctx.moveTo(x + pt[0], y + pt[1]);
        });
        ctx.closePath();
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawHeadBadge(centerX, topY, text, bg, fg) {
      ctx.save();
      var bw = 12;
      var bh = 12;
      var x = Math.round(centerX - bw / 2);
      var y = Math.round(topY - bh - 2);
      if (x < 2) x = 2;
      if (x + bw > LOGICAL_W - 2) x = LOGICAL_W - 2 - bw;
      if (y < 2) y = 2;
      if (y + bh > LOGICAL_H - 2) y = LOGICAL_H - 2 - bh;
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = fg;
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + bw / 2, y + bh / 2 + 0.5);
      ctx.restore();
      return y;
    }

    function drawStateTag(centerX, topY, bottomY, text, bg, fg) {
      ctx.save();
      ctx.font = 'bold 10.5px ' + CANVAS_FONT;
      var w = Math.max(32, Math.ceil(ctx.measureText(text).width) + 10);
      var h = 15;
      var x = Math.round(centerX - w / 2);
      if (x < 3) x = 3;
      if (x + w > LOGICAL_W - 3) x = LOGICAL_W - 3 - w;
      var y = Math.round(topY - h - 2);
      if (y < 3) y = Math.round(bottomY + 2);
      if (y + h > LOGICAL_H - 3) y = LOGICAL_H - 3 - h;
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
      ctx.restore();
    }

    function drawDrownedFallback(m, px, py) {
      ctx.save();
      ctx.fillStyle = 'rgba(20, 38, 32, 0.55)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 42, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3b5248';
      ctx.strokeStyle = '#cfe0d4';
      ctx.lineWidth = 1.4;
      ctx.fillRect(px + 14, py + 31, 7, 11);
      ctx.strokeRect(px + 14, py + 31, 7, 11);
      ctx.fillRect(px + 27, py + 31, 7, 11);
      ctx.strokeRect(px + 27, py + 31, 7, 11);

      ctx.fillStyle = '#537364';
      ctx.strokeStyle = '#d3e5d7';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 11, py + 34);
      ctx.lineTo(px + 9, py + 19);
      ctx.quadraticCurveTo(px + 18, py + 8, px + 31, py + 12);
      ctx.lineTo(px + 39, py + 21);
      ctx.lineTo(px + 35, py + 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#476558';
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 20);
      ctx.lineTo(px + 5, py + 34);
      ctx.lineTo(px + 11, py + 36);
      ctx.lineTo(px + 15, py + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + 37, py + 20);
      ctx.lineTo(px + 42, py + 35);
      ctx.lineTo(px + 36, py + 36);
      ctx.lineTo(px + 33, py + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#668978';
      ctx.beginPath();
      ctx.arc(px + 24, py + 15, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111a16';
      ctx.fillRect(px + 20, py + 13, 3, 3);
      ctx.fillRect(px + 26, py + 13, 3, 3);
      ctx.fillStyle = '#9dd4b8';
      ctx.fillRect(px + 21, py + 14, 1, 1);
      ctx.fillRect(px + 27, py + 14, 1, 1);
      ctx.strokeStyle = '#2d4037';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 15, py + 26);
      ctx.lineTo(px + 33, py + 28);
      ctx.stroke();
      ctx.restore();
    }

    function drawWolfFallback(m, px, py) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 8, 6, 0.5)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 41, 17, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = m.fleeing ? '#b69c73' : '#967c5e';
      ctx.strokeStyle = '#efe2cd';
      ctx.lineWidth = 1.6;

      ctx.beginPath();
      if (m.fleeing) {
        ctx.moveTo(px + 10, py + 27);
        ctx.quadraticCurveTo(px + 5, py + 33, px + 7, py + 39);
        ctx.lineTo(px + 11, py + 35);
      } else {
        ctx.moveTo(px + 11, py + 25);
        ctx.quadraticCurveTo(px + 3, py + 19, px + 6, py + 14);
        ctx.lineTo(px + 13, py + 22);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px + 10, py + 24);
      ctx.quadraticCurveTo(px + 20, py + 19, px + 31, py + 19);
      ctx.lineTo(px + 35, py + 12);
      ctx.lineTo(px + 37, py + 18);
      ctx.lineTo(px + 44, py + 22);
      ctx.lineTo(px + 42, py + 26);
      ctx.lineTo(px + 36, py + 27);
      ctx.lineTo(px + 36, py + 40);
      ctx.lineTo(px + 31, py + 40);
      ctx.lineTo(px + 30, py + 31);
      ctx.lineTo(px + 19, py + 31);
      ctx.lineTo(px + 17, py + 40);
      ctx.lineTo(px + 11, py + 40);
      ctx.lineTo(px + 12, py + 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#735c43';
      ctx.beginPath();
      ctx.moveTo(px + 26, py + 20);
      ctx.lineTo(px + 32, py + 28);
      ctx.lineTo(px + 25, py + 29);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffd052';
      ctx.fillRect(px + 35, py + 20, 3, 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px + 40, py + 25, 2, 2);
      ctx.restore();
    }

    function drawWraithFallback(m, px, py) {
      ctx.save();
      var isMist = m.intangibleTurns > 0;
      ctx.fillStyle = isMist ? 'rgba(140, 200, 240, 0.14)' : 'rgba(130, 195, 235, 0.25)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 41, 13, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha *= isMist ? 0.48 : 0.94;
      ctx.fillStyle = isMist ? 'rgba(155, 205, 235, 0.26)' : '#6e95ae';
      ctx.strokeStyle = '#dff3ff';
      ctx.lineWidth = 1.8;
      if (isMist) ctx.setLineDash([5, 3]);

      ctx.beginPath();
      ctx.moveTo(px + 24, py + 6);
      ctx.quadraticCurveTo(px + 37, py + 11, px + 36, py + 37);
      ctx.lineTo(px + 31, py + 32);
      ctx.lineTo(px + 28, py + 41);
      ctx.lineTo(px + 24, py + 34);
      ctx.lineTo(px + 19, py + 41);
      ctx.lineTo(px + 16, py + 32);
      ctx.lineTo(px + 12, py + 37);
      ctx.quadraticCurveTo(px + 11, py + 11, px + 24, py + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#11202b';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 17, 6.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7f4ff';
      ctx.fillRect(px + 20, py + 15, 3, 2.5);
      ctx.fillRect(px + 26, py + 15, 3, 2.5);

      ctx.strokeStyle = '#c5e8ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 23);
      ctx.lineTo(px + 7, py + 27);
      ctx.moveTo(px + 34, py + 23);
      ctx.lineTo(px + 41, py + 27);
      ctx.stroke();
      ctx.restore();
    }

    function drawSlingerFallback(m, px, py, now) {
      var aiming = !!m.aim;
      ctx.save();
      ctx.fillStyle = 'rgba(18, 14, 10, 0.52)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 42, 14, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.fillStyle = '#3f3526';
      ctx.strokeStyle = '#d9c6a3';
      ctx.lineWidth = 1.3;
      ctx.fillRect(px + 16, py + 32, 6, 10);
      ctx.strokeRect(px + 16, py + 32, 6, 10);
      ctx.fillRect(px + 26, py + 32, 6, 10);
      ctx.strokeRect(px + 26, py + 32, 6, 10);

      // Hunched ochre/moss bog-cloak
      ctx.fillStyle = aiming ? '#7d5b2b' : '#635334';
      ctx.strokeStyle = aiming ? '#ffe08a' : '#e6d4b5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 12, py + 34);
      ctx.lineTo(px + 13, py + 17);
      ctx.quadraticCurveTo(px + 24, py + 9, px + 34, py + 16);
      ctx.lineTo(px + 36, py + 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hood & glowing amber eyes
      ctx.fillStyle = '#473c26';
      ctx.beginPath();
      ctx.arc(px + 24, py + 15, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#14110b';
      ctx.beginPath();
      ctx.ellipse(px + 26, py + 15, 4.5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = aiming ? '#ffdf6b' : '#e8a845';
      ctx.fillRect(px + 24, py + 14, 2.2, 2.2);
      ctx.fillRect(px + 28, py + 14, 2.2, 2.2);

      // Sling arm & leather sling (raised and taut/whirling when aiming)
      ctx.strokeStyle = '#d9b578';
      ctx.lineWidth = 2;
      if (aiming) {
        var spin = prefersReducedMotion() ? 0 : Math.sin(now * 0.025) * 4;
        ctx.beginPath();
        ctx.moveTo(px + 32, py + 21);
        ctx.lineTo(px + 40, py + 12 + spin * 0.4);
        ctx.lineTo(px + 42, py + 20 + spin);
        ctx.stroke();
        ctx.fillStyle = '#e8d8ba';
        ctx.beginPath();
        ctx.arc(px + 42, py + 20 + spin, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(px + 32, py + 24);
        ctx.quadraticCurveTo(px + 39, py + 30, px + 36, py + 36);
        ctx.stroke();
        ctx.fillStyle = '#b5a892';
        ctx.beginPath();
        ctx.arc(px + 36, py + 36, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawLeechFallback(m, px, py, now) {
      var reduced = prefersReducedMotion();
      var wiggle = reduced ? 0 : Math.sin(now * 0.012) * 2;
      ctx.save();
      drawSoftShadow(px + 24, py + 41, 15, 4.5, 0.48);

      // Segmented glossy dark crimson-olive leech body
      ctx.fillStyle = m.latched ? '#6b222a' : '#3a422b';
      ctx.strokeStyle = m.latched ? '#ff99a4' : '#c7d4a9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 36);
      ctx.quadraticCurveTo(px + 16, py + 14 + wiggle, px + 29, py + 17);
      ctx.quadraticCurveTo(px + 40, py + 20 - wiggle, px + 39, py + 31);
      ctx.quadraticCurveTo(px + 33, py + 39, px + 18, py + 39);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Segment ridges
      ctx.strokeStyle = 'rgba(20, 14, 12, 0.55)';
      ctx.lineWidth = 1.4;
      for (var s = 0; s < 4; s++) {
        var sx = px + 16 + s * 5;
        ctx.beginPath();
        ctx.moveTo(sx, py + 22 + s);
        ctx.lineTo(sx - 2, py + 36);
        ctx.stroke();
      }

      // Crimson sucker mouth
      ctx.fillStyle = '#b82e3b';
      ctx.strokeStyle = '#ffd1d6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px + 35, py + 25, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#26080b';
      ctx.beginPath();
      ctx.arc(px + 36, py + 25, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawToadFallback(m, px, py, now) {
      var aiming = !!m.aim;
      var reduced = prefersReducedMotion();
      var puff = aiming ? (reduced ? 2.5 : 2 + Math.sin(now * 0.018) * 1.6) : 0;
      ctx.save();
      drawSoftShadow(px + 24, py + 42, 18, 5.5, 0.54);

      // Wide bloated toad body
      ctx.fillStyle = '#4e5d38';
      ctx.strokeStyle = aiming ? '#ff99bd' : '#d8e3be';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 28, 17 + puff * 0.5, 13 + puff * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Webbed squat feet
      ctx.fillStyle = '#3b4729';
      ctx.fillRect(px + 9, py + 36, 9, 5);
      ctx.fillRect(px + 30, py + 36, 9, 5);

      // Inflated throat sac (bright rose-pink when aiming tongue!)
      ctx.fillStyle = aiming ? '#e8789e' : '#a8a27c';
      ctx.strokeStyle = aiming ? '#ffd9e6' : '#57523a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(px + 29, py + 30, 8 + puff, 6 + puff * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bulging amber eyes on top
      ctx.fillStyle = '#5a6b41';
      ctx.beginPath();
      ctx.arc(px + 18, py + 15, 4.5, 0, Math.PI * 2);
      ctx.arc(px + 30, py + 15, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffcc47';
      ctx.beginPath();
      ctx.arc(px + 18, py + 15, 2.7, 0, Math.PI * 2);
      ctx.arc(px + 30, py + 15, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14110b';
      ctx.fillRect(px + 17, py + 14.5, 3, 1.4);
      ctx.fillRect(px + 29, py + 14.5, 3, 1.4);
      ctx.restore();
    }

    function drawWispFallback(m, px, py, now) {
      var reduced = prefersReducedMotion();
      var pulse = reduced ? 1 : 0.86 + 0.16 * Math.sin(now * 0.01);
      ctx.save();
      drawSoftShadow(px + 24, py + 41, 10, 3.2, 0.24);

      // Outer eerie teal-cyan marsh-fire glow
      var grad = ctx.createRadialGradient(px + 24, py + 23, 2, px + 24, py + 23, 18 * pulse);
      grad.addColorStop(0, 'rgba(220, 255, 250, 0.96)');
      grad.addColorStop(0.45, 'rgba(72, 224, 208, 0.72)');
      grad.addColorStop(1, 'rgba(42, 148, 172, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px + 24, py + 23, 18 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Flame-drop silhouette
      ctx.fillStyle = '#62e8dc';
      ctx.strokeStyle = '#e0fffb';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 7);
      ctx.quadraticCurveTo(px + 36, py + 18, px + 33, py + 29);
      ctx.quadraticCurveTo(px + 24, py + 37, px + 15, py + 29);
      ctx.quadraticCurveTo(px + 12, py + 18, px + 24, py + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Core & hollow eyes
      ctx.fillStyle = '#e8fffd';
      ctx.beginPath();
      ctx.arc(px + 24, py + 23, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14343b';
      ctx.fillRect(px + 20.5, py + 21.5, 2.2, 2.4);
      ctx.fillRect(px + 25.5, py + 21.5, 2.2, 2.4);
      ctx.restore();
    }

    function drawBossFallback(m, px, py, now) {
      ctx.save();
      var isP2 = m.phase === 2;
      var sway = prefersReducedMotion() ? 0 : Math.sin(now * 0.0028) * 2.2;

      ctx.fillStyle = isP2 ? 'rgba(90, 26, 12, 0.55)' : 'rgba(12, 10, 8, 0.65)';
      ctx.beginPath();
      ctx.ellipse(px + 48, py + 84, 38, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#533b25';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 34, py + 72);
      ctx.quadraticCurveTo(px + 20, py + 80, px + 10, py + 88);
      ctx.moveTo(px + 42, py + 76);
      ctx.quadraticCurveTo(px + 36, py + 84, px + 30, py + 91);
      ctx.moveTo(px + 54, py + 76);
      ctx.quadraticCurveTo(px + 60, py + 84, px + 66, py + 91);
      ctx.moveTo(px + 62, py + 72);
      ctx.quadraticCurveTo(px + 76, py + 80, px + 86, py + 88);
      ctx.stroke();

      ctx.strokeStyle = isP2 ? '#b8683a' : '#8d6c47';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = isP2 ? '#4d3222' : '#58422c';
      ctx.strokeStyle = isP2 ? '#ffb973' : '#e8cf9d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + 48 + sway, py + 24);
      ctx.lineTo(px + 72 + sway * 0.7, py + 40);
      ctx.lineTo(px + 78, py + 78);
      ctx.lineTo(px + 62, py + 83);
      ctx.lineTo(px + 48, py + 78);
      ctx.lineTo(px + 34, py + 83);
      ctx.lineTo(px + 18, py + 78);
      ctx.lineTo(px + 24 + sway * 0.7, py + 40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isP2 ? '#613c26' : '#4a5f3b';
      ctx.beginPath();
      ctx.moveTo(px + 22 + sway * 0.7, py + 42);
      ctx.quadraticCurveTo(px + 48 + sway, py + 32, px + 74 + sway * 0.7, py + 42);
      ctx.lineTo(px + 70 + sway * 0.5, py + 52);
      ctx.quadraticCurveTo(px + 48 + sway * 0.5, py + 46, px + 26 + sway * 0.5, py + 52);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#6c5135';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(px + 24 + sway * 0.6, py + 46);
      ctx.lineTo(px + 10 + sway, py + 58);
      ctx.lineTo(px + 7 + sway, py + 68);
      ctx.moveTo(px + 72 + sway * 0.6, py + 46);
      ctx.lineTo(px + 86 + sway, py + 58);
      ctx.lineTo(px + 89 + sway, py + 68);
      ctx.stroke();

      ctx.strokeStyle = isP2 ? '#ff6a26' : '#352617';
      ctx.lineWidth = isP2 ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 48 + sway * 0.5, py + 46);
      ctx.lineTo(px + 44, py + 64);
      ctx.lineTo(px + 49, py + 76);
      ctx.moveTo(px + 36 + sway * 0.4, py + 52);
      ctx.lineTo(px + 33, py + 72);
      ctx.moveTo(px + 60 + sway * 0.4, py + 52);
      ctx.lineTo(px + 63, py + 72);
      ctx.stroke();

      if (isP2) {
        ctx.strokeStyle = '#ffe588';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 48 + sway * 0.5, py + 47);
        ctx.lineTo(px + 44, py + 64);
        ctx.stroke();
      }

      ctx.fillStyle = '#332418';
      ctx.strokeStyle = isP2 ? '#ffbd75' : '#e6cea0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px + 48 + sway, py + 32, 13, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#e5cfa0';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 40 + sway, py + 24);
      ctx.lineTo(px + 26 + sway, py + 11);
      ctx.lineTo(px + 13 + sway, py + 5);
      ctx.moveTo(px + 26 + sway, py + 11);
      ctx.lineTo(px + 22 + sway, py + 2);
      ctx.moveTo(px + 33 + sway, py + 17);
      ctx.lineTo(px + 15 + sway, py + 18);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px + 56 + sway, py + 24);
      if (isP2) {
        ctx.lineTo(px + 68 + sway, py + 14);
        ctx.lineTo(px + 72 + sway, py + 17);
        ctx.moveTo(px + 62 + sway, py + 19);
        ctx.lineTo(px + 75 + sway, py + 20);
      } else {
        ctx.lineTo(px + 70 + sway, py + 11);
        ctx.lineTo(px + 83 + sway, py + 5);
        ctx.moveTo(px + 70 + sway, py + 11);
        ctx.lineTo(px + 74 + sway, py + 2);
        ctx.moveTo(px + 63 + sway, py + 17);
        ctx.lineTo(px + 81 + sway, py + 18);
      }
      ctx.stroke();

      ctx.fillStyle = isP2 ? '#ff4920' : '#ffcf54';
      ctx.beginPath();
      ctx.ellipse(px + 43 + sway, py + 32, 3.5, 2.5, 0, 0, Math.PI * 2);
      ctx.ellipse(px + 53 + sway, py + 32, 3.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff9d6';
      ctx.fillRect(px + 42 + sway, py + 31, 2, 2);
      ctx.fillRect(px + 52 + sway, py + 31, 2, 2);

      if (isP2 && !prefersReducedMotion()) {
        for (var e = 0; e < 5; e++) {
          var phase = (now * 0.0014 + e * 0.23) % 1;
          var ex = px + 22 + e * 13 + Math.sin(phase * 6 + e) * 4;
          var ey = py + 76 - phase * 62;
          ctx.fillStyle = e % 2 === 0
            ? 'rgba(255, 130, 45, ' + (1 - phase).toFixed(2) + ')'
            : 'rgba(255, 224, 110, ' + (1 - phase).toFixed(2) + ')';
          ctx.fillRect(Math.round(ex), Math.round(ey), 3, 3);
        }
      }
      ctx.restore();
    }

    function drawFerrymanFallback(m, px, py, now) {
      ctx.save();
      var isP2 = m.phase === 2;
      var reduced = prefersReducedMotion();
      var sway = reduced ? 0 : Math.sin(now * 0.0024) * 2;

      // Ground / water shadow
      ctx.fillStyle = isP2 ? 'rgba(20, 74, 42, 0.55)' : 'rgba(8, 16, 20, 0.65)';
      ctx.beginPath();
      ctx.ellipse(px + 48, py + 85, 36, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Long ragged waterlogged boatman cloak
      ctx.fillStyle = isP2 ? '#1f332c' : '#232e33';
      ctx.strokeStyle = isP2 ? '#8ef5a0' : '#c6dce6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + 48 + sway, py + 20);
      ctx.lineTo(px + 72 + sway * 0.6, py + 36);
      ctx.lineTo(px + 78, py + 82);
      ctx.lineTo(px + 64, py + 78);
      ctx.lineTo(px + 54, py + 86);
      ctx.lineTo(px + 42, py + 79);
      ctx.lineTo(px + 30, py + 86);
      ctx.lineTo(px + 18, py + 80);
      ctx.lineTo(px + 24 + sway * 0.6, py + 36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Heavy layered oilskin mantle over shoulders
      ctx.fillStyle = '#314045';
      ctx.beginPath();
      ctx.moveTo(px + 22 + sway * 0.7, py + 38);
      ctx.quadraticCurveTo(px + 48 + sway, py + 28, px + 74 + sway * 0.7, py + 38);
      ctx.lineTo(px + 68 + sway * 0.4, py + 52);
      ctx.quadraticCurveTo(px + 48 + sway * 0.4, py + 47, px + 28 + sway * 0.4, py + 52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deep shadowed hood & wide ferryman brim
      ctx.fillStyle = '#182124';
      ctx.strokeStyle = isP2 ? '#9af7ab' : '#cfe3ec';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px + 48 + sway, py + 24, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + 33 + sway, py + 24);
      ctx.quadraticCurveTo(px + 48 + sway, py + 4, px + 63 + sway, py + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Shadowed face & glowing eyes
      ctx.fillStyle = '#0a1012';
      ctx.beginPath();
      ctx.ellipse(px + 48 + sway, py + 32, 10, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isP2 ? '#78ff8c' : '#9eeeff';
      ctx.fillRect(px + 42 + sway, py + 30, 3.5, 2.5);
      ctx.fillRect(px + 51 + sway, py + 30, 3.5, 2.5);

      // Rusted iron bell hanging at belt
      ctx.fillStyle = '#8a7a56';
      ctx.strokeStyle = '#e5d4a6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 44, py + 57);
      ctx.lineTo(px + 52, py + 57);
      ctx.lineTo(px + 55, py + 67);
      ctx.lineTo(px + 41, py + 67);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Iron pole & chained hook on right side
      ctx.strokeStyle = '#8b99a3';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(px + 75, py + 84);
      ctx.lineTo(px + 79 + sway, py + 12);
      ctx.stroke();
      ctx.strokeStyle = '#dceaf2';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(px + 79 + sway, py + 13, 7, Math.PI * 0.9, Math.PI * 2.15);
      ctx.stroke();

      // Lantern on left side (shattered & blazing green fire in Phase 2)
      var lx = px + 18 + sway * 0.5;
      var ly = py + 54;
      var glowR = isP2 ? 22 : 13;
      var lGrad = ctx.createRadialGradient(lx, ly, 2, lx, ly, glowR);
      lGrad.addColorStop(0, isP2 ? 'rgba(180, 255, 160, 0.92)' : 'rgba(170, 245, 210, 0.8)');
      lGrad.addColorStop(0.5, isP2 ? 'rgba(65, 232, 108, 0.5)' : 'rgba(72, 196, 152, 0.35)');
      lGrad.addColorStop(1, 'rgba(40, 180, 90, 0)');
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      ctx.arc(lx, ly, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isP2 ? '#8aff8f' : '#96f0c8';
      ctx.strokeStyle = '#3d4a44';
      ctx.lineWidth = 1.6;
      ctx.fillRect(lx - 5, ly - 7, 10, 14);
      ctx.strokeRect(lx - 5, ly - 7, 10, 14);
      if (isP2) {
        ctx.strokeStyle = '#183820';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(lx - 4, ly - 6);
        ctx.lineTo(lx + 1, ly + 1);
        ctx.lineTo(lx + 5, ly - 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawHoundFallback(m, px, py, now) {
      var reduced = prefersReducedMotion();
      var flicker = reduced ? 1 : 0.78 + 0.22 * Math.sin(now * 0.016);
      ctx.save();
      drawSoftShadow(px + 24, py + 41, 17, 4.5, 0.52);

      // Fiery ember tail
      ctx.strokeStyle = '#ff7b24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px + 11, py + 25);
      ctx.quadraticCurveTo(px + 4, py + 18, px + 7, py + 12);
      ctx.stroke();

      // Charred dark hound body
      ctx.fillStyle = '#3a2b26';
      ctx.strokeStyle = '#ffad66';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 25);
      ctx.quadraticCurveTo(px + 20, py + 18, px + 31, py + 19);
      ctx.lineTo(px + 35, py + 12);
      ctx.lineTo(px + 37, py + 18);
      ctx.lineTo(px + 44, py + 22);
      ctx.lineTo(px + 42, py + 26);
      ctx.lineTo(px + 36, py + 27);
      ctx.lineTo(px + 36, py + 40);
      ctx.lineTo(px + 31, py + 40);
      ctx.lineTo(px + 30, py + 31);
      ctx.lineTo(px + 19, py + 31);
      ctx.lineTo(px + 17, py + 40);
      ctx.lineTo(px + 11, py + 40);
      ctx.lineTo(px + 12, py + 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing ember spine & mane
      ctx.strokeStyle = 'rgba(255, 130, 36, ' + flicker.toFixed(2) + ')';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(px + 13, py + 22);
      ctx.lineTo(px + 20, py + 19);
      ctx.lineTo(px + 29, py + 19);
      ctx.stroke();

      // Bright ember eyes & glowing jaws
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(px + 35, py + 20, 3, 2.5);
      ctx.fillStyle = '#ff6b1a';
      ctx.fillRect(px + 39, py + 24.5, 3, 1.8);
      ctx.restore();
    }

    function drawBountyFallback(m, px, py) {
      var aiming = !!m.aim;
      var reloading = !!m.reloading;
      ctx.save();
      drawSoftShadow(px + 24, py + 42, 14, 4.5, 0.52);

      // Boots
      ctx.fillStyle = '#241e1a';
      ctx.strokeStyle = '#b0a292';
      ctx.lineWidth = 1.2;
      ctx.fillRect(px + 16, py + 33, 6, 9);
      ctx.strokeRect(px + 16, py + 33, 6, 9);
      ctx.fillRect(px + 26, py + 33, 6, 9);
      ctx.strokeRect(px + 26, py + 33, 6, 9);

      // Dark crown-coat & crimson scarf
      ctx.fillStyle = '#3b3330';
      ctx.strokeStyle = aiming ? '#ff9f66' : '#e0d2c0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 13, py + 35);
      ctx.lineTo(px + 14, py + 17);
      ctx.quadraticCurveTo(px + 24, py + 11, px + 34, py + 17);
      ctx.lineTo(px + 35, py + 35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crimson collar scarf
      ctx.fillStyle = '#9e2e2b';
      ctx.fillRect(px + 17, py + 16, 14, 4);

      // Wide-brimmed hat & shadowed face
      ctx.fillStyle = '#2a221d';
      ctx.strokeStyle = '#d9c8b4';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 11, 13, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(px + 18, py + 5, 12, 6);
      ctx.strokeRect(px + 18, py + 5, 12, 6);

      ctx.fillStyle = '#d9b892';
      ctx.fillRect(px + 20, py + 12, 8, 4.5);
      ctx.fillStyle = '#1a120e';
      ctx.fillRect(px + 25, py + 13, 2, 2);

      // Crossbow (raised with glowing fire bolt when aiming, lowered when reloading)
      ctx.strokeStyle = '#785030';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      if (aiming) {
        ctx.moveTo(px + 28, py + 22);
        ctx.lineTo(px + 42, py + 22);
      } else if (reloading) {
        ctx.moveTo(px + 24, py + 26);
        ctx.lineTo(px + 34, py + 34);
      } else {
        ctx.moveTo(px + 28, py + 24);
        ctx.lineTo(px + 40, py + 27);
      }
      ctx.stroke();
      if (aiming) {
        ctx.fillStyle = '#ff6b1a';
        ctx.beginPath();
        ctx.arc(px + 43, py + 22, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe680';
        ctx.beginPath();
        ctx.arc(px + 43, py + 22, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawCinderFallback(m, px, py, now) {
      var reduced = prefersReducedMotion();
      var pulse = reduced ? 0.85 : 0.65 + 0.35 * Math.sin(now * 0.011);
      ctx.save();
      ctx.fillStyle = 'rgba(180, 170, 160, 0.18)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 41, 13, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ash-grey spectral shroud
      ctx.fillStyle = m.revived ? '#7c7470' : '#96908c';
      ctx.strokeStyle = '#ece6de';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 6);
      ctx.quadraticCurveTo(px + 37, py + 12, px + 36, py + 37);
      ctx.lineTo(px + 31, py + 32);
      ctx.lineTo(px + 28, py + 40);
      ctx.lineTo(px + 24, py + 34);
      ctx.lineTo(px + 19, py + 40);
      ctx.lineTo(px + 16, py + 32);
      ctx.lineTo(px + 12, py + 37);
      ctx.quadraticCurveTo(px + 11, py + 12, px + 24, py + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing cinder heart inside chest
      ctx.fillStyle = 'rgba(255, 134, 48, ' + (0.55 + 0.4 * pulse).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(px + 24, py + 26, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Hollow soot face & ember eyes
      ctx.fillStyle = '#1c1816';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 16, 6.2, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffbf66';
      ctx.fillRect(px + 20, py + 14.5, 3, 2.5);
      ctx.fillRect(px + 26, py + 14.5, 3, 2.5);
      ctx.restore();
    }

    function drawSmithFallback(m, px, py, now) {
      var cooled = NS.Smith && NS.Smith.isSmithCooled(m);
      var isP2 = m.phase === 2;
      var reduced = prefersReducedMotion();
      var sway = reduced ? 0 : Math.sin(now * 0.0026) * 1.8;
      var pulse = reduced ? 0.85 : 0.72 + 0.28 * Math.sin(now * 0.009);

      ctx.save();
      // Shadow
      ctx.fillStyle = cooled ? 'rgba(18, 34, 48, 0.58)' : 'rgba(92, 28, 10, 0.58)';
      ctx.beginPath();
      ctx.ellipse(px + 48, py + 85, 38, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Heavy boots
      ctx.fillStyle = '#242120';
      ctx.strokeStyle = cooled ? '#8ab8d4' : '#e0b080';
      ctx.lineWidth = 1.8;
      ctx.fillRect(px + 28, py + 72, 15, 14);
      ctx.strokeRect(px + 28, py + 72, 15, 14);
      ctx.fillRect(px + 53, py + 72, 15, 14);
      ctx.strokeRect(px + 53, py + 72, 15, 14);

      // Broad iron-clad torso & leather forge apron
      ctx.fillStyle = cooled ? '#3a4a58' : '#4a2e24';
      ctx.strokeStyle = cooled ? '#9ed4f2' : '#ffbd75';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(px + 48 + sway, py + 22);
      ctx.lineTo(px + 76 + sway * 0.6, py + 34);
      ctx.lineTo(px + 78, py + 76);
      ctx.lineTo(px + 18, py + 76);
      ctx.lineTo(px + 20 + sway * 0.6, py + 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Furnace chest glow (molten when Hot, quenched slate-blue when Cooled)
      if (!cooled) {
        var fGrad = ctx.createRadialGradient(px + 48 + sway * 0.4, py + 48, 4, px + 48 + sway * 0.4, py + 48, 24);
        fGrad.addColorStop(0, 'rgba(255, 240, 150, ' + (0.9 * pulse).toFixed(2) + ')');
        fGrad.addColorStop(0.5, 'rgba(255, 118, 32, ' + (0.72 * pulse).toFixed(2) + ')');
        fGrad.addColorStop(1, 'rgba(180, 42, 10, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(px + 48 + sway * 0.4, py + 48, 24, 0, Math.PI * 2);
        ctx.fill();

        // Glowing hot cracks across torso
        ctx.strokeStyle = isP2 ? '#fff0a0' : '#ff8c2e';
        ctx.lineWidth = isP2 ? 2.6 : 2;
        ctx.beginPath();
        ctx.moveTo(px + 34, py + 42);
        ctx.lineTo(px + 48, py + 52);
        ctx.lineTo(px + 62, py + 42);
        ctx.moveTo(px + 48, py + 52);
        ctx.lineTo(px + 48, py + 70);
        ctx.stroke();
      } else {
        // Quenched steel plates & rising steam puffs
        ctx.strokeStyle = '#7eb4d4';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(px + 34, py + 42, 28, 24);
        if (!reduced) {
          for (var sp = 0; sp < 3; sp++) {
            var sph = (now * 0.0014 + sp * 0.33) % 1;
            var sx = px + 34 + sp * 14 + Math.sin(sph * 5 + sp) * 4;
            var sy = py + 54 - sph * 34;
            ctx.fillStyle = 'rgba(210, 238, 252, ' + ((1 - sph) * 0.55).toFixed(2) + ')';
            ctx.beginPath();
            ctx.arc(sx, sy, 4 + sph * 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Iron visor helm
      ctx.fillStyle = cooled ? '#2c3a46' : '#33221c';
      ctx.strokeStyle = cooled ? '#a6d8f5' : '#ffcf88';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px + 48 + sway, py + 24, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Visor slit & glowing eyes
      ctx.fillStyle = '#0e0b0a';
      ctx.fillRect(px + 38 + sway, py + 21, 20, 6);
      ctx.fillStyle = cooled ? '#8ed4ff' : '#ff942e';
      ctx.fillRect(px + 41 + sway, py + 22.5, 4.5, 3);
      ctx.fillRect(px + 50.5 + sway, py + 22.5, 4.5, 3);

      // Great forge hammer on right side (molten head when Hot, dark steel when Cooled)
      ctx.strokeStyle = '#6c4d32';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(px + 75, py + 76);
      ctx.lineTo(px + 80 + sway, py + 18);
      ctx.stroke();
      ctx.fillStyle = cooled ? '#5b6c7a' : '#ff7b24';
      ctx.strokeStyle = cooled ? '#b6d8eb' : '#ffe490';
      ctx.lineWidth = 2;
      ctx.fillRect(px + 66 + sway, py + 10, 26, 13);
      ctx.strokeRect(px + 66 + sway, py + 10, 26, 13);

      // Hanging chain shackle on left arm
      ctx.strokeStyle = '#9aa8b4';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px + 20, py + 48);
      ctx.lineTo(px + 12, py + 68);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(px + 12, py + 72, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function hasGearItem(player, id) {
      return player.gear.indexOf(id) !== -1;
    }

    function drawFacingChevron(px, py, facing, alpha) {
      var fdx = facing && facing.dx ? facing.dx : 0;
      var fdy = facing && facing.dy ? facing.dy : 0;
      if (fdx === 0 && fdy === 0) return;
      var chx = px + 24 + fdx * 21;
      var chy = py + 24 + fdy * 21;
      ctx.save();
      if (typeof alpha === 'number') {
        ctx.globalAlpha *= alpha;
      }
      ctx.fillStyle = '#f5c767';
      ctx.strokeStyle = '#140f0b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(chx + fdx * 4, chy + fdy * 4);
      ctx.lineTo(chx - fdx * 3 - fdy * 5, chy - fdy * 3 + fdx * 5);
      ctx.lineTo(chx - fdx * 3 + fdy * 5, chy - fdy * 3 - fdx * 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function drawRootBands(px, py, footY) {
      var by = footY - 4;
      ctx.save();
      ctx.strokeStyle = '#e3a54b';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(px + 8, by);
      ctx.lineTo(px + 40, by - 5);
      ctx.moveTo(px + 8, by - 5);
      ctx.lineTo(px + 40, by + 1);
      ctx.stroke();
      ctx.restore();
    }

    function drawFlintRingSpark(x, y, now, reduced) {
      var sparkPulse = reduced ? 1 : 0.8 + 0.25 * Math.sin(now * 0.016) + 0.12 * Math.sin(now * 0.037);
      ctx.save();
      var grad = ctx.createRadialGradient(x, y, 0.5, x, y, 8.5 * sparkPulse);
      grad.addColorStop(0, 'rgba(255, 244, 175, 0.95)');
      grad.addColorStop(0.35, 'rgba(255, 132, 36, 0.72)');
      grad.addColorStop(1, 'rgba(255, 92, 20, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 8.5 * sparkPulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff5b8';
      ctx.beginPath();
      ctx.arc(x, y, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawSwordTrail(hx, hy, dirSign, blade, oiled, trailAlpha, radius, dirMode) {
      if (trailAlpha <= 0.02 || prefersReducedMotion()) return;
      ctx.save();
      ctx.translate(hx, hy);
      var startAng;
      var endAng;
      var ccw;
      if (dirMode === 'up') {
        // Sweep overhead from right-up to left-up
        startAng = -Math.PI * 0.18;
        endAng = -Math.PI * 0.88;
        ccw = true;
      } else if (dirMode === 'down') {
        // Sweep across front/bottom from right-front to left-front
        startAng = -Math.PI * 0.05;
        endAng = Math.PI * 0.72;
        ccw = false;
      } else {
        // Blade points up (-PI/2), tilted by dirSign * (SWORD_REST_RAD + offset)
        startAng = -Math.PI * 0.5 + dirSign * (SWORD_REST_RAD - 0.52);
        endAng = -Math.PI * 0.5 + dirSign * (SWORD_REST_RAD + 1.22);
        ccw = dirSign < 0;
      }
      var outerColor = oiled
        ? 'rgba(255, 195, 65, ' + (trailAlpha * 0.58).toFixed(2) + ')'
        : blade === 'silver'
          ? 'rgba(180, 232, 255, ' + (trailAlpha * 0.55).toFixed(2) + ')'
          : 'rgba(232, 238, 245, ' + (trailAlpha * 0.48).toFixed(2) + ')';
      var innerColor = oiled
        ? 'rgba(255, 240, 170, ' + (trailAlpha * 0.75).toFixed(2) + ')'
        : 'rgba(255, 255, 255, ' + (trailAlpha * 0.65).toFixed(2) + ')';

      ctx.lineCap = 'round';
      ctx.strokeStyle = outerColor;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, radius, startAng, endAng, ccw);
      ctx.stroke();

      ctx.strokeStyle = innerColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 1.5, startAng, endAng, ccw);
      ctx.stroke();
      ctx.restore();
    }

    function drawFallbackSwordAtHand(hx, hy, dirSign, angle, isSilver, isOiled, now, reduced) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(angle);
      if (isOiled) {
        var oa = reduced ? 0.55 : 0.42 + 0.22 * Math.sin(now * 0.01);
        ctx.strokeStyle = 'rgba(255, 185, 50, ' + oa.toFixed(2) + ')';
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -2);
        ctx.lineTo(0, -26);
        ctx.stroke();
      }
      if (isSilver) {
        ctx.strokeStyle = '#385873';
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.lineTo(0, -25);
        ctx.stroke();
        ctx.strokeStyle = '#e6f6ff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.lineTo(0, -25);
        ctx.stroke();
        ctx.strokeStyle = '#92cdf2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-5, -2);
        ctx.quadraticCurveTo(0, -5, 5, -2);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#1f2429';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.lineTo(0, -22);
        ctx.stroke();
        ctx.strokeStyle = '#adb7c2';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.lineTo(0, -22);
        ctx.stroke();
        ctx.strokeStyle = '#7e8894';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-5, -2);
        ctx.lineTo(5, -2);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawFallbackCrossbowAtHand(hx, hy, dirSign, angle) {
      ctx.save();
      ctx.translate(hx, hy);
      if (angle) ctx.rotate(angle);
      if (dirSign < 0) ctx.scale(-1, 1);

      // Wooden stock (grip at 0,0; points right +x)
      ctx.fillStyle = '#6b4222';
      ctx.strokeStyle = '#1e140c';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-10, -2.5, 24, 5);
      ctx.strokeRect(-10, -2.5, 24, 5);

      // Iron bow prod at front
      ctx.strokeStyle = '#bcc7d1';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(10, -10);
      ctx.quadraticCurveTo(15, 0, 10, 10);
      ctx.stroke();

      // Bowstring
      ctx.strokeStyle = '#efe0be';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(10, -9);
      ctx.lineTo(3, 0);
      ctx.lineTo(10, 9);
      ctx.stroke();

      // Steel bolt tip
      ctx.strokeStyle = '#e5eef5';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(3, 0);
      ctx.lineTo(17, 0);
      ctx.stroke();
      ctx.restore();
    }

    function drawPlayerFallback(p, px, py, now, swordAngleOffset, trailAlpha, reduced, shootInfo) {
      var hasVest = hasGearItem(p, 'boarhide_vest');
      var hasCharm = hasGearItem(p, 'salt_charm');
      var hasRing = hasGearItem(p, 'flint_ring');
      var hasGloves = hasGearItem(p, 'whetstone_gloves');
      var hasBoots = hasGearItem(p, 'bog_boots');
      var hasWaders = hasGearItem(p, 'waders');
      var hasMask = hasGearItem(p, 'beaked_mask');
      var hasLantern = hasGearItem(p, 'bog_lantern');
      var hasMedallion = hasGearItem(p, 'silver_medallion');
      var hasAshCloak = hasGearItem(p, 'ash_cloak');
      var isSilver = p.blade === 'silver';
      var isOiled = p.oilCharges[p.blade] > 0;

      ctx.save();
      ctx.translate(px + 24, py);
      ctx.scale(cam.lastHoriz, 1);
      ctx.translate(-24, 0);

      if (hasWaders) {
        ctx.fillStyle = '#3b4e42';
        ctx.strokeStyle = '#cde0d1';
        ctx.lineWidth = 1.4;
        ctx.fillRect(14, 29, 8, 14);
        ctx.strokeRect(14, 29, 8, 14);
        ctx.fillRect(25, 29, 8, 14);
        ctx.strokeRect(25, 29, 8, 14);
      } else if (hasBoots) {
        ctx.fillStyle = '#5c723d';
        ctx.strokeStyle = '#dce6c8';
        ctx.lineWidth = 1.4;
        ctx.fillRect(15, 31, 7, 12);
        ctx.strokeRect(15, 31, 7, 12);
        ctx.fillRect(25, 31, 7, 12);
        ctx.strokeRect(25, 31, 7, 12);
        ctx.fillStyle = '#7c8f55';
        ctx.fillRect(14, 31, 9, 3);
        ctx.fillRect(24, 31, 9, 3);
      } else {
        ctx.fillStyle = '#26201a';
        ctx.strokeStyle = '#998b78';
        ctx.lineWidth = 1.1;
        ctx.fillRect(16, 35, 6, 8);
        ctx.strokeRect(16, 35, 6, 8);
        ctx.fillRect(25, 35, 6, 8);
        ctx.strokeRect(25, 35, 6, 8);
      }

      ctx.fillStyle = hasAshCloak ? '#59534e' : '#363029';
      ctx.strokeStyle = hasAshCloak ? '#f0d7b8' : '#e8d7bc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(24, 6);
      ctx.lineTo(34, 16);
      ctx.lineTo(35, 35);
      ctx.lineTo(13, 35);
      ctx.lineTo(14, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (hasAshCloak) {
        ctx.strokeStyle = '#d98a4a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(14, 33);
        ctx.lineTo(34, 33);
        ctx.stroke();
      }

      if (hasVest) {
        ctx.fillStyle = '#7c4c29';
        ctx.strokeStyle = '#f2d9b6';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(13, 19, 6, 4.5, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(35, 19, 6, 4.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(14, 17, 20, 15);
        ctx.strokeRect(14, 17, 20, 15);
        ctx.fillStyle = '#e5be72';
        ctx.fillRect(17, 20, 2.5, 2.5);
        ctx.fillRect(28, 20, 2.5, 2.5);
        ctx.fillRect(17, 27, 2.5, 2.5);
        ctx.fillRect(28, 27, 2.5, 2.5);
      }

      ctx.fillStyle = '#241910';
      ctx.fillRect(13, 30, 22, 3);
      ctx.fillStyle = '#bfa065';
      ctx.fillRect(22, 30, 4, 3);

      if (hasCharm) {
        ctx.strokeStyle = '#e3d9c3';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(16, 32);
        ctx.lineTo(14, 36);
        ctx.stroke();
        ctx.fillStyle = '#f2ecdc';
        ctx.strokeStyle = '#7c6e58';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(11, 35);
        ctx.lineTo(17, 35);
        ctx.lineTo(18, 41);
        ctx.lineTo(14, 43);
        ctx.lineTo(10, 41);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      if (hasMedallion) {
        ctx.strokeStyle = '#cfe6f7';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(19, 16);
        ctx.lineTo(24, 23);
        ctx.lineTo(29, 16);
        ctx.stroke();
        ctx.fillStyle = '#e6f5ff';
        ctx.strokeStyle = '#5d819e';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(24, 24, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(24, 19.5);
        ctx.lineTo(24, 28.5);
        ctx.moveTo(19.5, 24);
        ctx.lineTo(28.5, 24);
        ctx.stroke();
      }

      if (hasLantern) {
        ctx.fillStyle = '#9ef08a';
        ctx.strokeStyle = '#dfd0a0';
        ctx.lineWidth = 1.1;
        ctx.fillRect(29, 31, 5, 7);
        ctx.strokeRect(29, 31, 5, 7);
        ctx.fillStyle = '#f2ffcf';
        ctx.fillRect(30.5, 33, 2, 3);
      }

      ctx.fillStyle = '#473e34';
      ctx.strokeStyle = '#efe0c6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(24, 12, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (hasMask) {
        ctx.fillStyle = '#ded4bc';
        ctx.strokeStyle = '#4c4335';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(22, 10);
        ctx.lineTo(34, 13.5);
        ctx.lineTo(22, 15.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#243a36';
        ctx.fillRect(24, 11, 2, 2);
      } else {
        ctx.fillStyle = '#e7c99e';
        ctx.fillRect(22, 10, 5, 5);
        ctx.fillStyle = '#1d1610';
        ctx.fillRect(25, 11.5, 1.8, 1.8);
      }

      var handFill = hasGloves ? '#cbd4db' : '#d6b38b';
      var handStroke = hasGloves ? '#313a42' : '#5a432c';
      ctx.fillStyle = handFill;
      ctx.strokeStyle = handStroke;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(11, 27, hasGloves ? 4.3 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(36, 28, hasGloves ? 4.3 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (hasRing) {
        drawFlintRingSpark(9, 26, now, reduced);
      }

      if (shootInfo && shootInfo.showCrossbow) {
        var fbCrossAngle = 0;
        if (shootInfo.dy < 0) fbCrossAngle = -Math.PI * 0.5;
        else if (shootInfo.dy > 0) fbCrossAngle = Math.PI * 0.5;
        drawFallbackCrossbowAtHand(36, 27, 1, fbCrossAngle);
      } else {
        if (trailAlpha > 0.02) {
          drawSwordTrail(36, 27, 1, p.blade, isOiled, trailAlpha, 22, 'side');
        }
        drawFallbackSwordAtHand(36, 27, 1, SWORD_REST_RAD + swordAngleOffset, isSilver, isOiled, now, reduced);
      }

      ctx.restore();
    }

    function drawPlayerFallbackUp(p, px, py, now, swordAngleOffset, trailAlpha, reduced, shootInfo) {
      var hasVest = hasGearItem(p, 'boarhide_vest');
      var hasCharm = hasGearItem(p, 'salt_charm');
      var hasRing = hasGearItem(p, 'flint_ring');
      var hasGloves = hasGearItem(p, 'whetstone_gloves');
      var hasBoots = hasGearItem(p, 'bog_boots');
      var hasWaders = hasGearItem(p, 'waders');
      var hasLantern = hasGearItem(p, 'bog_lantern');
      var hasAshCloak = hasGearItem(p, 'ash_cloak');
      var isSilver = p.blade === 'silver';
      var isOiled = p.oilCharges[p.blade] > 0;

      ctx.save();
      ctx.translate(px, py);

      // 1. Weapon BEHIND body when facing up (point up beside right shoulder, or crossbow pointing up)
      if (shootInfo && shootInfo.showCrossbow) {
        drawFallbackCrossbowAtHand(34, 24, 1, -Math.PI * 0.5);
      } else {
        var upSwordAngle = 0.2 - swordAngleOffset * 0.95;
        if (trailAlpha > 0.02) {
          drawSwordTrail(34, 24, 1, p.blade, isOiled, trailAlpha, 22, 'up');
        }
        drawFallbackSwordAtHand(34, 24, 1, upSwordAngle, isSilver, isOiled, now, reduced);
      }

      // 2. Boots / legs from behind
      if (hasWaders) {
        ctx.fillStyle = '#3b4e42';
        ctx.strokeStyle = '#cde0d1';
        ctx.lineWidth = 1.4;
        ctx.fillRect(15, 29, 7, 14);
        ctx.strokeRect(15, 29, 7, 14);
        ctx.fillRect(26, 29, 7, 14);
        ctx.strokeRect(26, 29, 7, 14);
      } else if (hasBoots) {
        ctx.fillStyle = '#5c723d';
        ctx.strokeStyle = '#dce6c8';
        ctx.lineWidth = 1.4;
        ctx.fillRect(15, 31, 7, 12);
        ctx.strokeRect(15, 31, 7, 12);
        ctx.fillRect(26, 31, 7, 12);
        ctx.strokeRect(26, 31, 7, 12);
      } else {
        ctx.fillStyle = '#26201a';
        ctx.strokeStyle = '#998b78';
        ctx.lineWidth = 1.1;
        ctx.fillRect(16, 35, 6, 8);
        ctx.strokeRect(16, 35, 6, 8);
        ctx.fillRect(26, 35, 6, 8);
        ctx.strokeRect(26, 35, 6, 8);
      }

      // 3. Back of cloak & shoulders
      ctx.fillStyle = hasAshCloak ? '#59534e' : '#312b25';
      ctx.strokeStyle = hasAshCloak ? '#f0d7b8' : '#e8d7bc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(24, 7);
      ctx.lineTo(35, 16);
      ctx.lineTo(36, 36);
      ctx.lineTo(12, 36);
      ctx.lineTo(13, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (hasAshCloak) {
        ctx.strokeStyle = '#d98a4a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(13, 34);
        ctx.lineTo(35, 34);
        ctx.stroke();
      }

      // Subtle back cloak fold
      ctx.strokeStyle = 'rgba(20, 16, 12, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(24, 16);
      ctx.lineTo(24, 34);
      ctx.stroke();

      if (hasVest) {
        ctx.fillStyle = '#7c4c29';
        ctx.strokeStyle = '#f2d9b6';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(13, 19, 5.5, 4, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(35, 19, 5.5, 4, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(15, 17, 18, 13);
        ctx.strokeRect(15, 17, 18, 13);
      }

      // Belt across back
      ctx.fillStyle = '#241910';
      ctx.fillRect(13, 30, 22, 3);

      if (hasCharm) {
        ctx.fillStyle = '#e8e2d0';
        ctx.strokeStyle = '#7c6e58';
        ctx.lineWidth = 1;
        ctx.fillRect(14, 33, 5, 6);
        ctx.strokeRect(14, 33, 5, 6);
      }
      if (hasLantern) {
        ctx.fillStyle = '#9ef08a';
        ctx.strokeStyle = '#dfd0a0';
        ctx.lineWidth = 1.1;
        ctx.fillRect(29, 31, 5, 7);
        ctx.strokeRect(29, 31, 5, 7);
      }

      // 4. Hood viewed from behind (no face!)
      ctx.fillStyle = '#423930';
      ctx.strokeStyle = '#efe0c6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(24, 12, 6.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hood crown seam
      ctx.strokeStyle = 'rgba(20, 15, 10, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(24, 6);
      ctx.quadraticCurveTo(25, 12, 24, 18);
      ctx.stroke();

      // 5. Hands at sides (back hand = left)
      var handFill = hasGloves ? '#cbd4db' : '#d6b38b';
      var handStroke = hasGloves ? '#313a42' : '#5a432c';
      ctx.fillStyle = handFill;
      ctx.strokeStyle = handStroke;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(12, 27, hasGloves ? 4.1 : 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(36, 26, hasGloves ? 4.1 : 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (hasRing) {
        drawFlintRingSpark(10, 26, now, reduced);
      }

      ctx.restore();
    }

    function drawPlayerFallbackDown(p, px, py, now, swordAngleOffset, trailAlpha, reduced, shootInfo) {
      var hasVest = hasGearItem(p, 'boarhide_vest');
      var hasCharm = hasGearItem(p, 'salt_charm');
      var hasRing = hasGearItem(p, 'flint_ring');
      var hasGloves = hasGearItem(p, 'whetstone_gloves');
      var hasBoots = hasGearItem(p, 'bog_boots');
      var hasWaders = hasGearItem(p, 'waders');
      var hasMask = hasGearItem(p, 'beaked_mask');
      var hasLantern = hasGearItem(p, 'bog_lantern');
      var hasMedallion = hasGearItem(p, 'silver_medallion');
      var hasAshCloak = hasGearItem(p, 'ash_cloak');
      var isSilver = p.blade === 'silver';
      var isOiled = p.oilCharges[p.blade] > 0;

      ctx.save();
      ctx.translate(px, py);

      // 1. Boots / legs from front
      if (hasWaders) {
        ctx.fillStyle = '#3b4e42';
        ctx.strokeStyle = '#cde0d1';
        ctx.lineWidth = 1.4;
        ctx.fillRect(15, 29, 7, 14);
        ctx.strokeRect(15, 29, 7, 14);
        ctx.fillRect(26, 29, 7, 14);
        ctx.strokeRect(26, 29, 7, 14);
      } else if (hasBoots) {
        ctx.fillStyle = '#5c723d';
        ctx.strokeStyle = '#dce6c8';
        ctx.lineWidth = 1.4;
        ctx.fillRect(15, 31, 7, 12);
        ctx.strokeRect(15, 31, 7, 12);
        ctx.fillRect(26, 31, 7, 12);
        ctx.strokeRect(26, 31, 7, 12);
        ctx.fillStyle = '#7c8f55';
        ctx.fillRect(14, 31, 9, 3);
        ctx.fillRect(25, 31, 9, 3);
      } else {
        ctx.fillStyle = '#26201a';
        ctx.strokeStyle = '#998b78';
        ctx.lineWidth = 1.1;
        ctx.fillRect(16, 35, 6, 8);
        ctx.strokeRect(16, 35, 6, 8);
        ctx.fillRect(26, 35, 6, 8);
        ctx.strokeRect(26, 35, 6, 8);
      }

      // 2. Front cloak & torso
      ctx.fillStyle = hasAshCloak ? '#59534e' : '#363029';
      ctx.strokeStyle = hasAshCloak ? '#f0d7b8' : '#e8d7bc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(24, 6);
      ctx.lineTo(35, 16);
      ctx.lineTo(35, 35);
      ctx.lineTo(13, 35);
      ctx.lineTo(13, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (hasVest) {
        ctx.fillStyle = '#7c4c29';
        ctx.strokeStyle = '#f2d9b6';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(13, 19, 5.5, 4, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(35, 19, 5.5, 4, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(15, 17, 18, 14);
        ctx.strokeRect(15, 17, 18, 14);
        ctx.fillStyle = '#e5be72';
        ctx.fillRect(18, 20, 2.3, 2.3);
        ctx.fillRect(28, 20, 2.3, 2.3);
        ctx.fillRect(18, 26, 2.3, 2.3);
        ctx.fillRect(28, 26, 2.3, 2.3);
      }

      // Belt & buckle
      ctx.fillStyle = '#241910';
      ctx.fillRect(13, 30, 22, 3);
      ctx.fillStyle = '#bfa065';
      ctx.fillRect(22, 30, 4, 3);

      if (hasCharm) {
        ctx.fillStyle = '#f2ecdc';
        ctx.strokeStyle = '#7c6e58';
        ctx.lineWidth = 1.1;
        ctx.fillRect(13, 34, 6, 7);
        ctx.strokeRect(13, 34, 6, 7);
      }

      if (hasMedallion) {
        ctx.fillStyle = '#e6f5ff';
        ctx.strokeStyle = '#5d819e';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(24, 23, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      if (hasLantern) {
        ctx.fillStyle = '#9ef08a';
        ctx.strokeStyle = '#dfd0a0';
        ctx.lineWidth = 1.1;
        ctx.fillRect(29, 31, 5, 7);
        ctx.strokeRect(29, 31, 5, 7);
      }

      // 3. Hood & front face (two eyes or front beaked mask)
      ctx.fillStyle = '#473e34';
      ctx.strokeStyle = '#efe0c6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(24, 12, 6.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (hasMask) {
        ctx.fillStyle = '#ded4bc';
        ctx.strokeStyle = '#4c4335';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(19, 10);
        ctx.lineTo(29, 10);
        ctx.lineTo(24, 20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#243a36';
        ctx.fillRect(20.5, 11, 2, 2);
        ctx.fillRect(25.5, 11, 2, 2);
      } else {
        ctx.fillStyle = '#e7c99e';
        ctx.beginPath();
        ctx.arc(24, 13, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d1610';
        ctx.fillRect(21.2, 11.5, 1.8, 1.8);
        ctx.fillRect(25.2, 11.5, 1.8, 1.8);
      }

      // 4. Hands (back hand = left, sword hand = right)
      var handFill = hasGloves ? '#cbd4db' : '#d6b38b';
      var handStroke = hasGloves ? '#313a42' : '#5a432c';
      ctx.fillStyle = handFill;
      ctx.strokeStyle = handStroke;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(12, 27, hasGloves ? 4.1 : 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(36, 28, hasGloves ? 4.1 : 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (hasRing) {
        drawFlintRingSpark(10, 26, now, reduced);
      }

      // 5. Weapon IN FRONT of body on the right-hand side as painted
      if (shootInfo && shootInfo.showCrossbow) {
        drawFallbackCrossbowAtHand(36, 28, 1, Math.PI * 0.5);
      } else {
        var downSwordAngle = 0.42 + swordAngleOffset * 1.05;
        if (trailAlpha > 0.02) {
          drawSwordTrail(36, 28, 1, p.blade, isOiled, trailAlpha, 22, 'down');
        }
        drawFallbackSwordAtHand(36, 28, 1, downSwordAngle, isSilver, isOiled, now, reduced);
      }

      ctx.restore();
    }

    function computeCombinedTransform(kind, now, opts) {
      var S = getSpritesApi();
      var reduced = !!opts.reducedMotion;
      var idle = S
        ? S.computeIdleTransform(kind, now, {
            phaseOffset: opts.phaseOffset || 0,
            sleeping: !!opts.sleeping,
            enraged: !!opts.enraged,
            reducedMotion: reduced
          })
        : { dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotation: 0, alpha: 1, pose: 'idle' };

      var dx = idle.dx;
      var dy = idle.dy;
      var sx = idle.scaleX;
      var sy = idle.scaleY;
      var rot = idle.rotation;
      var alpha = idle.alpha;
      var pose = idle.pose;
      var swordAngleOffset = 0;
      var trailAlpha = 0;
      var flashAlpha = 0;
      var flashColor = null;
      var hopY = 0;
      var showCrossbow = false;

      if (opts.walk) {
        hopY = opts.walk.hopY;
        dy += hopY;
        sx *= opts.walk.scaleX;
        sy *= opts.walk.scaleY;
        rot += opts.walk.rotation;
      }

      if (opts.attack && S) {
        var atkTr = S.computeAttackTransform(kind, now - opts.attack.start, opts.attack, {
          durationMs: opts.attack.duration,
          windMs: opts.attack.wind,
          reducedMotion: reduced,
          facingSign: opts.facingSign
        });
        if (!atkTr.done) {
          var reach = visualsOn() && getVisualsApi() ? getVisualsApi().LUNGE : 1;
          dx += atkTr.dx * reach;
          dy += atkTr.dy * reach;
          sx *= atkTr.scaleX;
          sy *= atkTr.scaleY;
          rot += atkTr.rotation;
          swordAngleOffset = atkTr.swordAngleOffset || 0;
          trailAlpha = atkTr.trailAlpha || 0;
          if (atkTr.pose === 'atk') pose = 'atk';
        }
      }

      if (opts.shoot && S && S.computeShootTransform) {
        var shTr = S.computeShootTransform(now - opts.shoot.start, opts.shoot, {
          durationMs: opts.shoot.duration,
          reducedMotion: reduced,
          facingSign: opts.facingSign
        });
        if (!shTr.done) {
          dx += shTr.dx;
          dy += shTr.dy;
          sx *= shTr.scaleX;
          sy *= shTr.scaleY;
          rot += shTr.rotation;
          showCrossbow = !!shTr.showCrossbow;
        }
      }

      if (opts.cast && S) {
        var castTr = S.computeCastTransform(now - opts.cast.start, {
          durationMs: opts.cast.duration,
          reducedMotion: reduced,
          dir: opts.cast
        });
        if (!castTr.done) {
          dx += castTr.dx || 0;
          dy += castTr.dy;
          sx *= castTr.scaleX;
          sy *= castTr.scaleY;
        }
      }

      if (opts.hurt && S) {
        var hurtTr = S.computeHurtTransform(kind, now - opts.hurt.start, opts.hurt, {
          durationMs: opts.hurt.duration,
          reducedMotion: reduced
        });
        if (!hurtTr.done) {
          dx += hurtTr.dx;
          dy += hurtTr.dy;
          sy *= hurtTr.scaleY;
          rot += hurtTr.rotation;
          flashAlpha = hurtTr.flashAlpha;
          flashColor = opts.hurt.color || '#ffffff';
        }
      }

      if (opts.death && S) {
        var deathTr = S.computeDeathTransform(
          kind,
          now - opts.death.start,
          { dx: opts.death.knockDx || 1, dy: 0 },
          { durationMs: opts.death.duration, reducedMotion: reduced }
        );
        dx = deathTr.dx;
        dy = deathTr.dy;
        sx = deathTr.scaleX;
        sy = deathTr.scaleY;
        rot = deathTr.rotation;
        alpha = deathTr.alpha;
        pose = 'idle';
      }

      return {
        dx: dx,
        dy: dy,
        hopY: hopY,
        scaleX: sx,
        scaleY: sy,
        rotation: rot,
        alpha: alpha,
        pose: pose,
        swordAngleOffset: swordAngleOffset,
        trailAlpha: trailAlpha,
        flashAlpha: flashAlpha,
        flashColor: flashColor,
        showCrossbow: showCrossbow
      };
    }

    // By where a figure is drawn, so nobody sinks before reaching the water
    function isWaterAt(state, worldX, worldY) {
      var map = state && state.map;
      var x = Math.round(worldX / TILE_SIZE);
      var y = Math.round(worldY / TILE_SIZE);
      return (
        !!map &&
        NS.MapGen.inBounds(x, y, map.width, map.height) &&
        map.tiles[NS.MapGen.idx(x, y, map.width)] === NS.MapGen.TILE.WATER
      );
    }

    function drawPlayerEntity(state, px, py, now, lang) {
      var p = state.player;
      var S = getSpritesApi();
      var reduced = prefersReducedMotion();

      if (playerAnim.attack && now - playerAnim.attack.start >= playerAnim.attack.duration) {
        playerAnim.attack = null;
      }
      if (playerAnim.shoot && now - playerAnim.shoot.start >= playerAnim.shoot.duration) {
        playerAnim.shoot = null;
      }
      if (playerAnim.hurt && now - playerAnim.hurt.start >= playerAnim.hurt.duration) {
        playerAnim.hurt = null;
      }
      if (playerAnim.cast && now - playerAnim.cast.start >= playerAnim.cast.duration) {
        playerAnim.cast = null;
      }

      var walk = reduced ? null : Walk.pose('hunter', hunterWalk);
      var tr = computeCombinedTransform('hunter', now, {
        reducedMotion: reduced,
        facingSign: cam.lastHoriz,
        walk: walk,
        attack: playerAnim.attack,
        shoot: playerAnim.shoot,
        hurt: playerAnim.hurt,
        cast: playerAnim.cast
      });

      var inWater = isWaterAt(state, hunterWalk.worldX, hunterWalk.worldY);
      var waterSinkY = inWater ? 4 : 0;

      var footX = px + TILE_SIZE * 0.5;
      var footY = py + TILE_SIZE - FOOT_OFFSET_Y + waterSinkY;

      var pose = S && S.selectHunterPose
        ? S.selectHunterPose(p.facing, p.gear, null, S.getHunterLook(state.kit))
        : {
            requestedDir: 'side',
            resolvedDir: 'side',
            spriteName: S ? S.selectHunterSprite() : null,
            overlays: S ? S.selectHunterOverlays(p.gear) : { beforeSword: [], afterSword: [] }
          };
      var hunterName = pose.spriteName;
      var resolvedDir = pose.resolvedDir;
      var requestedDir = pose.requestedDir;
      var usedSprite = false;
      var headTopY = py;

      // Pre-check if sprite canvas is ready so we know whether direction is visually clear without the arrow
      var metrics = hunterName && S ? S.getSpriteMetrics(hunterName) : null;
      var isUp = resolvedDir === 'up';
      var isDown = resolvedDir === 'down';
      var isSide = !isUp && !isDown;
      var flipped = isSide ? (cam.lastHoriz < 0) : false;
      var bodyCanvas = metrics && S
        ? S.getScaledSprite(hunterName, metrics.drawW, metrics.drawH, backingScale, flipped)
        : null;

      // Show a fainter facing arrow only when facing up/down fell back to the side sprite (otherwise direction is clear)
      if (bodyCanvas && requestedDir !== resolvedDir) {
        drawFacingChevron(px, py, p.facing, 0.65);
      }

      var hopShrink = 1 - Math.min(0.28, Math.max(0, -tr.hopY) * 0.04);
      if (!inWater) {
        drawSoftShadow(footX + tr.dx * 0.35, footY, 13 * hopShrink, 4.2 * hopShrink, 0.46);
      }

      if (hunterName && S && metrics && bodyCanvas) {
        usedSprite = true;
        var dirSign = flipped ? -1 : 1;
        var data = S.getSpriteData();
        var pivotX = flipped ? metrics.drawW - metrics.footX : metrics.footX;
        var pivotY = metrics.footY;
        var overlays = pose.overlays;
        // Is this piece already in the picture (any class, any direction)? If not, a simple shape is drawn
        var gearPainted = function (id) {
          return overlays.beforeSword.some(function (name) {
            return name.slice(-id.length - 1) === '_' + id;
          });
        };
        var hands = S.getHunterHands
          ? S.getHunterHands(resolvedDir, metrics.entry, data, pose.look)
          : {
              front: data && data.hands && data.hands.front ? data.hands.front : null,
              back: data && data.hands && data.hands.back ? data.hands.back : null
            };
        var frontDef = hands.front;
        var backDef = hands.back;
        var fx = frontDef
          ? (isSide ? dirSign : 1) * (frontDef.x - metrics.entry.footX) * metrics.scale
          : (isSide ? dirSign : 1) * 11;
        var fy = frontDef
          ? (frontDef.y - metrics.entry.footY) * metrics.scale
          : -20;
        var bx = backDef
          ? (isSide ? dirSign : 1) * (backDef.x - metrics.entry.footX) * metrics.scale
          : -(isSide ? dirSign : 1) * 11;
        var by = backDef
          ? (backDef.y - metrics.entry.footY) * metrics.scale
          : -20;
        var isOiled = p.oilCharges[p.blade] > 0;
        var swordName = S.selectSwordSprite(p.blade);
        var swordAngle = isUp
          ? 0.59 - tr.swordAngleOffset * 0.95
          : isDown
            ? 0.66 + tr.swordAngleOffset * 1.05
            : dirSign * (SWORD_REST_RAD + tr.swordAngleOffset);
        var trailMode = isUp ? 'up' : isDown ? 'down' : 'side';

        // The closed fist turns with the weapon, so the hand always stays on the handle
        var fistName = S.selectFistSprite ? S.selectFistSprite(pose.look, overlays.afterSword) : null;
        var drawFist = function () {
          var fMetrics = fistName ? S.getSpriteMetrics(fistName) : null;
          if (!fMetrics) return;
          // Aiming a crossbow away from the viewer turns it a quarter left: mirror the fist to keep the wrist at the arm
          var fistFlipped = isSide ? flipped : isUp && tr.showCrossbow;
          var fCanvas = S.getScaledSprite(fistName, fMetrics.drawW, fMetrics.drawH, backingScale, fistFlipped);
          if (!fCanvas) return;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(tr.showCrossbow ? weaponAngle : swordAngle);
          ctx.drawImage(
            fCanvas,
            fistFlipped ? fMetrics.footX - fMetrics.drawW : -fMetrics.footX,
            -fMetrics.footY,
            fMetrics.drawW,
            fMetrics.drawH
          );
          ctx.restore();
        };
        var weaponAngle = 0;

        var drawActiveWeapon = function () {
          if (tr.showCrossbow) {
            var shootDy = playerAnim.shoot ? playerAnim.shoot.dy : 0;
            var crossAngle = 0;
            if (isUp) {
              crossAngle = -Math.PI * 0.5;
            } else if (isDown) {
              crossAngle = Math.PI * 0.5;
            } else {
              if (shootDy < 0) crossAngle = flipped ? Math.PI * 0.5 : -Math.PI * 0.5;
              else if (shootDy > 0) crossAngle = flipped ? -Math.PI * 0.5 : Math.PI * 0.5;
            }
            weaponAngle = crossAngle;
            var crossName = S.selectCrossbowSprite ? S.selectCrossbowSprite() : null;
            var drewCrossSprite = false;
            if (crossName) {
              var cMetrics = S.getSpriteMetrics(crossName);
              var cFlipped = isSide ? flipped : false;
              var cCanvas = cMetrics
                ? S.getScaledSprite(crossName, cMetrics.drawW, cMetrics.drawH, backingScale, cFlipped)
                : null;
              if (cMetrics && cCanvas) {
                drewCrossSprite = true;
                var cgDef = data && data.crossbow;
                var cgxPx = cgDef && typeof cgDef.gripX === 'number' ? cgDef.gripX : cMetrics.entry.w * 0.42;
                var cgyPx = cgDef && typeof cgDef.gripY === 'number' ? cgDef.gripY : cMetrics.entry.h * 0.5;
                var cgx = (cFlipped ? cMetrics.entry.w - cgxPx : cgxPx) * cMetrics.scale;
                var cgy = cgyPx * cMetrics.scale;
                ctx.save();
                ctx.translate(fx, fy);
                if (crossAngle) ctx.rotate(crossAngle);
                ctx.drawImage(cCanvas, -cgx, -cgy, cMetrics.drawW, cMetrics.drawH);
                ctx.restore();
              }
            }
            if (!drewCrossSprite) {
              drawFallbackCrossbowAtHand(fx, fy, isSide ? dirSign : 1, crossAngle);
            }
          } else if (swordName) {
            var sMetrics = S.getSpriteMetrics(swordName);
            var sFlipped = isSide ? flipped : false;
            var sCanvas = sMetrics
              ? S.getScaledSprite(swordName, sMetrics.drawW, sMetrics.drawH, backingScale, sFlipped)
              : null;
            if (sMetrics && sCanvas) {
              var gripDef = data && data.swords && data.swords[p.blade];
              var gxPx = gripDef && typeof gripDef.gripX === 'number' ? gripDef.gripX : sMetrics.entry.w * 0.5;
              var gyPx = gripDef && typeof gripDef.gripY === 'number' ? gripDef.gripY : sMetrics.entry.h * 0.82;
              var gx = (sFlipped ? sMetrics.entry.w - gxPx : gxPx) * sMetrics.scale;
              var gy = gyPx * sMetrics.scale;

              if (tr.trailAlpha > 0.02) {
                drawSwordTrail(fx, fy, isSide ? dirSign : 1, p.blade, isOiled, tr.trailAlpha, Math.max(18, gy * 0.85), trailMode);
              }

              ctx.save();
              ctx.translate(fx, fy);
              ctx.rotate(swordAngle);
              if (isOiled) {
                var oilPulse = reduced ? 0.52 : 0.42 + 0.2 * Math.sin(now * 0.01);
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 185, 50, ' + oilPulse.toFixed(2) + ')';
                ctx.lineWidth = Math.max(3, sMetrics.drawW * 0.36);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(0, -(gy - sMetrics.drawH * 0.66)); // above the guard: the hilt stays in plain sight
                ctx.lineTo(0, -gy + 4);
                ctx.stroke();
                ctx.restore();
              }
              ctx.drawImage(sCanvas, -gx, -gy, sMetrics.drawW, sMetrics.drawH);
              if (isOiled) {
                var sScratch = S.getScratchCanvas(sCanvas.width, sCanvas.height);
                if (sScratch) {
                  sScratch.ctx.drawImage(sCanvas, 0, 0);
                  sScratch.ctx.globalCompositeOperation = 'source-atop';
                  sScratch.ctx.fillStyle = '#ffbe42';
                  sScratch.ctx.fillRect(0, 0, sCanvas.width, sCanvas.height * 0.7); // the blade only
                  sScratch.ctx.globalCompositeOperation = 'destination-out';
                  sScratch.ctx.fillRect(0, sCanvas.height * 0.7, sCanvas.width, sCanvas.height * 0.3);
                  ctx.save();
                  ctx.globalAlpha *= reduced ? 0.34 : 0.26 + 0.14 * Math.sin(now * 0.01);
                  ctx.drawImage(
                    sScratch.canvas,
                    0,
                    0,
                    sCanvas.width,
                    sCanvas.height,
                    -gx,
                    -gy,
                    sMetrics.drawW,
                    sMetrics.drawH
                  );
                  ctx.restore();
                }
              }
              ctx.restore();
            }
          } else {
            if (tr.trailAlpha > 0.02) {
              drawSwordTrail(fx, fy, isSide ? dirSign : 1, p.blade, isOiled, tr.trailAlpha, 22, trailMode);
            }
            drawFallbackSwordAtHand(fx, fy, isSide ? dirSign : 1, swordAngle, p.blade === 'silver', isOiled, now, reduced);
          }
        };

        ctx.save();
        ctx.translate(footX + tr.dx, footY + tr.dy);
        if (tr.rotation) ctx.rotate(tr.rotation);
        if (tr.scaleX !== 1 || tr.scaleY !== 1) ctx.scale(tr.scaleX, tr.scaleY);

        // Body, clothes and hit flash all swing the same legs
        var paintLayer = function (img, name) {
          Walk.drawFigure(ctx, img, bodyCanvas.width, bodyCanvas.height, pivotX, pivotY, metrics.drawW, metrics.drawH, name, walk);
        };

        // When facing up, weapon (sword or upward shot) is drawn BEHIND the body
        if (isUp) {
          drawActiveWeapon();
        }

        // 1. Body
        paintLayer(bodyCanvas, hunterName);

        // 2. Overlays before sword (same layer order in every direction; missing overlays skipped silently)
        var ovCanvasesBefore = [];
        for (var ob = 0; ob < overlays.beforeSword.length; ob++) {
          var bc = S.getScaledSprite(
            overlays.beforeSword[ob],
            metrics.drawW,
            metrics.drawH,
            backingScale,
            flipped
          );
          if (bc) {
            ovCanvasesBefore.push(bc);
            paintLayer(bc, hunterName);
          }
        }

        // 3. Active weapon in front of body for side & down directions
        if (!isUp) {
          drawActiveWeapon();
        }

        // 4. Overlays after sword (whetstone_gloves)
        var ovCanvasesAfter = [];
        for (var oa = 0; oa < overlays.afterSword.length; oa++) {
          var ac = S.getScaledSprite(
            overlays.afterSword[oa],
            metrics.drawW,
            metrics.drawH,
            backingScale,
            flipped
          );
          if (ac) {
            ovCanvasesAfter.push(ac);
            paintLayer(ac, hunterName);
          }
        }

        // The hand always goes over the sleeve: every body picture ends at the wrist, facing up too
        drawFist();

        // 5. Flint-spark ring glow at hands.back of that direction
        if (hasGearItem(p, 'flint_ring')) {
          drawFlintRingSpark(bx, by, now, reduced);
        }
        // Side-only canvas fallbacks for marsh gear when side overlays are absent (never mixed into up/down)
        if (isSide) {
          if (hasGearItem(p, 'waders') && !gearPainted('waders')) {
            ctx.fillStyle = 'rgba(54, 78, 62, 0.88)';
            ctx.strokeStyle = '#bed4c2';
            ctx.lineWidth = 1;
            ctx.fillRect(-9, -15, 7, 13);
            ctx.strokeRect(-9, -15, 7, 13);
            ctx.fillRect(2, -15, 7, 13);
            ctx.strokeRect(2, -15, 7, 13);
          }
          if (hasGearItem(p, 'bog_lantern') && !gearPainted('bog_lantern')) {
            var lx = -dirSign * 9;
            var ly = -24;
            ctx.fillStyle = '#9ef08a';
            ctx.strokeStyle = '#e0cf9c';
            ctx.lineWidth = 1;
            ctx.fillRect(lx - 3, ly - 4, 6, 8);
            ctx.strokeRect(lx - 3, ly - 4, 6, 8);
            ctx.fillStyle = '#f2ffcf';
            ctx.fillRect(lx - 1, ly - 2, 2, 4);
          }
          if (hasGearItem(p, 'beaked_mask') && !gearPainted('beaked_mask')) {
            ctx.fillStyle = '#ded4bc';
            ctx.strokeStyle = '#473e30';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(dirSign * 1, -metrics.drawH * 0.78);
            ctx.lineTo(dirSign * 11, -metrics.drawH * 0.73);
            ctx.lineTo(dirSign * 1, -metrics.drawH * 0.69);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          if (hasGearItem(p, 'ash_cloak') && !gearPainted('ash_cloak')) {
            ctx.fillStyle = 'rgba(92, 85, 80, 0.88)';
            ctx.strokeStyle = '#d98a4a';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(-dirSign * 4, -metrics.drawH * 0.66);
            ctx.lineTo(-dirSign * 13, -metrics.drawH * 0.24);
            ctx.lineTo(-dirSign * 3, -metrics.drawH * 0.2);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }

        // 6. Sprite-shaped hit flash (source-atop on offscreen scratch canvas)
        if (tr.flashAlpha > 0.02 && tr.flashColor) {
          var hScratch = S.getScratchCanvas(bodyCanvas.width, bodyCanvas.height);
          if (hScratch) {
            hScratch.ctx.drawImage(bodyCanvas, 0, 0);
            for (var fb = 0; fb < ovCanvasesBefore.length; fb++) {
              hScratch.ctx.drawImage(ovCanvasesBefore[fb], 0, 0);
            }
            for (var fa = 0; fa < ovCanvasesAfter.length; fa++) {
              hScratch.ctx.drawImage(ovCanvasesAfter[fa], 0, 0);
            }
            hScratch.ctx.globalCompositeOperation = 'source-atop';
            var visApiP = visualsOn() ? getVisualsApi() : null;
            hScratch.ctx.fillStyle = visApiP ? visApiP.flashColor(tr.flashAlpha, tr.flashColor) : tr.flashColor;
            hScratch.ctx.fillRect(0, 0, bodyCanvas.width, bodyCanvas.height);
            ctx.save();
            ctx.globalAlpha *= visApiP ? visApiP.flashAlpha(tr.flashAlpha) : Math.min(1, tr.flashAlpha * 0.72);
            paintLayer(hScratch.canvas, hunterName);
            ctx.restore();
          }
        }

        ctx.restore();
        headTopY = footY + tr.dy - pivotY * tr.scaleY;
      }

      if (!usedSprite) {
        ctx.save();
        ctx.translate(footX + tr.dx, footY + tr.dy);
        if (tr.rotation) ctx.rotate(tr.rotation);
        if (tr.scaleX !== 1 || tr.scaleY !== 1) ctx.scale(tr.scaleX, tr.scaleY);
        ctx.translate(-TILE_SIZE * 0.5, -(TILE_SIZE - FOOT_OFFSET_Y));
        var fbShootInfo = tr.showCrossbow
          ? { showCrossbow: true, dy: playerAnim.shoot ? playerAnim.shoot.dy : 0 }
          : null;
        if (requestedDir === 'up') {
          drawPlayerFallbackUp(p, 0, 0, now, tr.swordAngleOffset, tr.trailAlpha, reduced, fbShootInfo);
        } else if (requestedDir === 'down') {
          drawPlayerFallbackDown(p, 0, 0, now, tr.swordAngleOffset, tr.trailAlpha, reduced, fbShootInfo);
        } else {
          drawPlayerFallback(p, 0, 0, now, tr.swordAngleOffset, tr.trailAlpha, reduced, fbShootInfo);
        }
        ctx.restore();
        headTopY = py + tr.dy;
      }

      if (inWater) {
        drawWaterSubmergeStrip(px, py, now);
      }

      if (p.rootedTurns > 0) {
        drawRootBands(px, py, footY);
      }

      return {
        usedSprite: usedSprite,
        headTopY: headTopY,
        footX: footX,
        footY: footY,
        bottomY: py + TILE_SIZE,
        rootedTurns: p.rootedTurns
      };
    }

    // The iron-wax seal on the ground around whoever wears one: whole at full strength, split when a layer is gone
    function drawWaxSeal(m, x, y, now) {
      var S = getSpritesApi();
      var name = m.wax < (NS.Office ? NS.Office.waxCap(m) : 1) ? 'fx_wax_seal_cracked' : 'fx_wax_seal';
      if (!S || !S.isReady(name)) return;
      var size = m.isBoss ? 1.45 : 0.86;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size * 0.5);
      ctx.globalAlpha *= prefersReducedMotion() ? 0.95 : 0.86 + 0.14 * Math.sin(now * 0.004);
      S.drawSingleSprite(ctx, name, 0, 0, { backingScale: backingScale });
      ctx.restore();
    }

    function drawMonsterEntity(item, camX, camY, now, state) {
      var m = item.monster;
      var mv = item.visual;
      var corpse = item.corpse;
      var S = getSpritesApi();
      var reduced = prefersReducedMotion();
      var sz = item.size;
      var px = item.worldX - camX;
      var py = item.worldY - camY;
      var inWater =
        !corpse &&
        sz === 1 &&
        m.kind !== 'wisp' &&
        m.kind !== 'wraith' &&
        isWaterAt(state, item.worldX, item.worldY);
      var waterSinkY = inWater ? 4 : 0;
      var footX = px + (sz * TILE_SIZE) * 0.5;
      var footY = py + sz * TILE_SIZE - FOOT_OFFSET_Y + waterSinkY;
      var facing = item.facing || 1;
      var flipped = facing < 0;

      if (mv && mv.attack && now - mv.attack.start >= mv.attack.duration) {
        mv.attack = null;
      }
      if (mv && mv.hurt && now - mv.hurt.start >= mv.hurt.duration) {
        mv.hurt = null;
      }

      var phaseOffset = S ? (S.hashString(item.id) % 628) / 100 : 0;
      var enraged = !!(m.isBoss && m.phase === 2);

      var walk = mv && !reduced ? Walk.pose(m.kind, mv) : null;
      var tr = computeCombinedTransform(m.kind, now, {
        phaseOffset: phaseOffset,
        sleeping: !corpse && !m.awake,
        enraged: enraged,
        reducedMotion: reduced,
        facingSign: facing,
        walk: walk,
        attack: mv ? mv.attack : null,
        hurt: corpse ? corpse.hurt : mv ? mv.hurt : null,
        death: corpse
      });

      // Pack monsters are weaker, and drawn smaller so you can tell
      if (m.pack || (corpse && corpse.pack)) {
        tr.scaleX *= 0.8;
        tr.scaleY *= 0.8;
      }

      var isMist = m.kind === 'wraith' && m.intangibleTurns > 0;
      var isSmithCooled = m.kind === 'smith' && NS.Smith && NS.Smith.isSmithCooled(m);
      var marked = !corpse && state.map.office ? NS.Office.findBurst(state, m) : null;
      var isAiming = !!marked || !corpse && (m.kind === 'slinger' || m.kind === 'toad' || m.kind === 'ferryman' || m.kind === 'bounty' || m.kind === 'smith' || !!lookOf(m.kind)) && !!(m.aim || m.order || m.windup);
      var selected = S
        ? S.selectMonsterSprite(m.kind, {
            attacking: !corpse && (tr.pose === 'atk' || isAiming),
            enraged: enraged,
            throwing: !corpse && (!!m.aim || !!marked && marked.kind === 'candle_toss'),
            cracked: !corpse && m.kind === 'seal_bearer' && !(m.wax > 0),
            cooled: isSmithCooled
          })
        : { name: null, fallbackGlow: false };

      var usedSprite = false;
      var headTopY = py;

      if (selected.name && S) {
        var metrics = S.getSpriteMetrics(selected.name);
        if (metrics) {
          usedSprite = true;

          // Soft oval shadow at feet
          var hopShrink = 1 - Math.min(0.28, Math.max(0, -tr.hopY) * 0.04);
          var shadowRx = (m.isBoss ? 36 : 15) * hopShrink;
          var shadowRy = (m.isBoss ? 10 : 4.5) * hopShrink;
          var shadowAlpha = (m.kind === 'wraith' ? 0.25 : 0.48) * tr.alpha;
          drawSoftShadow(footX + tr.dx * 0.35, footY, shadowRx, shadowRy, shadowAlpha);

          // Boss aura glow (Smith hot/cooled, Ferryman green P2, Boss 1 orange P2)
          if (m.wax > 0 && !corpse) drawWaxSeal(m, footX + tr.dx, footY - 3, now);
          if (m.isBoss && (m.kind === 'smith' || enraged || selected.fallbackGlow)) {
            var pulse = reduced ? 0.85 : 0.72 + 0.28 * Math.sin(now * 0.008);
            var glowAlpha = (selected.fallbackGlow ? 0.42 : 0.3) * pulse * tr.alpha;
            ctx.save();
            var gx = footX + tr.dx;
            var gy = footY + tr.dy - metrics.drawH * 0.48;
            var gr = Math.max(metrics.drawW, metrics.drawH) * 0.58;
            var rad = ctx.createRadialGradient(gx, gy, gr * 0.15, gx, gy, gr);
            if (m.kind === 'smith' && isSmithCooled) {
              rad.addColorStop(0, 'rgba(128, 204, 248, ' + (glowAlpha * 0.85).toFixed(2) + ')');
              rad.addColorStop(0.55, 'rgba(62, 134, 186, ' + (glowAlpha * 0.45).toFixed(2) + ')');
              rad.addColorStop(1, 'rgba(62, 134, 186, 0)');
            } else if (m.kind === 'ferryman' || m.kind === 'bailiff') {
              rad.addColorStop(0, 'rgba(92, 245, 128, ' + glowAlpha.toFixed(2) + ')');
              rad.addColorStop(0.55, 'rgba(38, 178, 92, ' + (glowAlpha * 0.55).toFixed(2) + ')');
              rad.addColorStop(1, 'rgba(38, 178, 92, 0)');
            } else {
              rad.addColorStop(0, 'rgba(255, 118, 36, ' + glowAlpha.toFixed(2) + ')');
              rad.addColorStop(0.55, 'rgba(220, 56, 18, ' + (glowAlpha * 0.55).toFixed(2) + ')');
              rad.addColorStop(1, 'rgba(220, 56, 18, 0)');
            }
            ctx.fillStyle = rad;
            ctx.beginPath();
            ctx.arc(gx, gy, gr, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          var drawAlpha = isMist ? tr.alpha * 0.5 : tr.alpha;
          var baseTint = isMist ? '#9ed8ff' : null;
          var baseTintAlpha = isMist ? 0.48 : 0;
          if (visualsOn() && !isMist) {
            var shade = visualLayer.entityShade(item.footX, item.footY);
            if (shade > 0.005) {
              baseTint = '#0a1020';
              baseTintAlpha = shade;
            }
          }

          var res = S.drawSingleSprite(ctx, selected.name, footX, footY, {
            backingScale: backingScale,
            flipped: flipped,
            transform: {
              dx: tr.dx,
              dy: tr.dy,
              scaleX: tr.scaleX,
              scaleY: tr.scaleY,
              rotation: tr.rotation,
              alpha: drawAlpha
            },
            tintColor: baseTint,
            tintAlpha: baseTintAlpha,
            walk: walk
          });

          // Sprite-shaped hit flash (source-atop)
          if (tr.flashAlpha > 0.02 && tr.flashColor) {
            var visApiM = visualsOn() ? getVisualsApi() : null;
            S.drawSingleSprite(ctx, selected.name, footX, footY, {
              backingScale: backingScale,
              flipped: flipped,
              transform: {
                dx: tr.dx,
                dy: tr.dy,
                scaleX: tr.scaleX,
                scaleY: tr.scaleY,
                rotation: tr.rotation,
                alpha: visApiM ? visApiM.flashAlpha(tr.flashAlpha) : Math.min(1, tr.flashAlpha * 0.72 * tr.alpha)
              },
              tintColor: visApiM ? visApiM.flashColor(tr.flashAlpha, tr.flashColor) : tr.flashColor,
              tintMode: 'replace',
              walk: walk
            });
          }

          if (res) {
            headTopY = res.topY;
          }
        }
      }

      if (!usedSprite) {
        ctx.save();
        ctx.globalAlpha *= Math.max(0, Math.min(1, tr.alpha));
        ctx.translate(footX + tr.dx, footY + tr.dy);
        if (tr.rotation) ctx.rotate(tr.rotation);
        if (tr.scaleX !== 1 || tr.scaleY !== 1) ctx.scale(tr.scaleX, tr.scaleY);
        if (flipped && !m.isBoss) {
          ctx.scale(-1, 1);
        }
        ctx.translate(-(sz * TILE_SIZE) * 0.5, -(sz * TILE_SIZE - FOOT_OFFSET_Y));
        if (m.kind === 'ferryman') {
          drawFerrymanFallback(m, 0, 0, now);
        } else if (m.kind === 'smith') {
          drawSmithFallback(m, 0, 0, now);
        } else if (m.isBoss) {
          drawBossFallback(m, 0, 0, now);
        } else if (m.kind === 'drowned') {
          drawDrownedFallback(m, 0, 0);
        } else if (m.kind === 'wolf') {
          drawWolfFallback(m, 0, 0);
        } else if (m.kind === 'wraith') {
          drawWraithFallback(m, 0, 0);
        } else if (m.kind === 'slinger') {
          drawSlingerFallback(m, 0, 0, now);
        } else if (m.kind === 'leech') {
          drawLeechFallback(m, 0, 0, now);
        } else if (m.kind === 'toad') {
          drawToadFallback(m, 0, 0, now);
        } else if (m.kind === 'wisp') {
          drawWispFallback(m, 0, 0, now);
        } else if (m.kind === 'hound') {
          drawHoundFallback(m, 0, 0, now);
        } else if (m.kind === 'bounty') {
          drawBountyFallback(m, 0, 0);
        } else if (m.kind === 'cinder') {
          drawCinderFallback(m, 0, 0, now);
        }
        ctx.restore();
        headTopY = py + tr.dy;
      }

      if (inWater) {
        drawWaterSubmergeStrip(px, py, now);
      }

      return {
        usedSprite: usedSprite,
        headTopY: headTopY,
        footX: footX + tr.dx,
        footY: footY,
        bottomY: py + sz * TILE_SIZE,
        px: px,
        py: py,
        size: sz
      };
    }

    function updateMonsterVisuals(state, now) {
      var MapGen = NS.MapGen;
      var S = getSpritesApi();
      var reduced = prefersReducedMotion();

      if (trackedFloor !== state.floor) {
        monsterVisuals = {};
        trackedFloor = state.floor;
      }

      var aliveIds = {};
      var list = state.map.monsters;
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.hp <= 0) continue;
        aliveIds[m.id] = true;

        var vis = NS.Engine.isMonsterVisible(state, m);
        var sz = MapGen.getMonsterSize(m);
        var targetWx = m.x * TILE_SIZE;
        var targetWy = m.y * TILE_SIZE;
        var mcx = m.x + (sz - 1) * 0.5;
        var existing = monsterVisuals[m.id];

        var facing = existing ? existing.facing : 1;
        var aiming = !!m.aim && (m.kind === 'slinger' || m.kind === 'toad' || m.kind === 'ferryman' || m.kind === 'bounty' || m.kind === 'smith' || m.kind === 'bailiff');
        if (aiming && m.aim.dx !== 0) {
          facing = m.aim.dx > 0 ? 1 : -1;
        } else if (m.kind === 'ferryman' && m.stuckPost && m.stuckPost.x !== mcx) {
          facing = m.stuckPost.x > mcx ? 1 : -1;
        } else if (state.player.x > mcx + 0.01) {
          facing = 1;
        } else if (state.player.x < mcx - 0.01) {
          facing = -1;
        }

        if (!existing) {
          existing = ensureMonsterVisual(m.id, m.x, m.y, facing);
          existing.seenLastFrame = vis;
        } else {
          var jump = Math.abs(targetWx - existing.toX) + Math.abs(targetWy - existing.toY);
          // Out of sight nothing is animated, but whoever steps into view walks in
          if (reduced || jump > 2 * TILE_SIZE || !(existing.seenLastFrame || vis)) {
            Walk.place(existing, targetWx, targetWy);
          } else if (jump > 0) {
            var prevMx = Math.round(existing.toX / TILE_SIZE);
            var prevMy = Math.round(existing.toY / TILE_SIZE);
            Walk.walkTo(existing, targetWx, targetWy, now, stride, m.kind);
            if (vis && !m.isBoss) {
              spawnFootstepEffect(state, prevMx, prevMy, m.x, m.y, m.kind, now, false, sz);
            }
            existing.dustSpawned = false;
            if (existing.attack && (existing.attack.tileX !== m.x || existing.attack.tileY !== m.y)) existing.attack = null;
          }
          var wasMoving = existing.moveDuration > 0;
          Walk.advance(existing, now);
          if (!aiming && !existing.attack && existing.moveDuration > 0 && existing.dirX) facing = existing.dirX;
          if (wasMoving && existing.moveDuration === 0) {
            if (m.isBoss && !existing.dustSpawned && vis && !reduced) {
              existing.dustSpawned = true;
              spawnBurstParticles(
                existing.worldX + TILE_SIZE,
                existing.worldY + TILE_SIZE * 2 - FOOT_OFFSET_Y,
                6,
                now,
                {
                  angleMin: -Math.PI * 0.95,
                  angleMax: -Math.PI * 0.05,
                  speedMin: 14,
                  speedMax: 42,
                  gravity: 16,
                  sizeMin: 2.5,
                  sizeMax: 5,
                  durMin: 200,
                  durMax: 360,
                  spreadX: 36,
                  spreadY: 4,
                  colors: ['#8a7962', '#615444', '#b09e82'],
                  shape: 'circle'
                }
              );
            }
          }

          existing.facing = facing;
          existing.seenLastFrame = vis;
        }

        // Boss drifting embers (Hot Smith always radiates sparks; Ferryman green P2; Boss 1 orange P2)
        var emitBossEmbers = m.isBoss && vis && !reduced && (m.phase === 2 || (m.kind === 'smith' && !(NS.Smith && NS.Smith.isSmithCooled(m))));
        if (emitBossEmbers) {
          if (now - existing.lastEmberAt >= 95) {
            existing.lastEmberAt = now;
            var isFerryE = m.kind === 'ferryman' || m.kind === 'bailiff';
            spawnParticle({
              x: existing.worldX + 18 + Math.random() * 60,
              y: existing.worldY + 34 + Math.random() * 48,
              vx: (Math.random() - 0.5) * 18,
              vy: -(24 + Math.random() * 34),
              gravity: -6,
              size: 2 + Math.random() * 2.2,
              color: isFerryE
                ? (Math.random() < 0.5 ? '#52f078' : '#c6ff8c')
                : (Math.random() < 0.5 ? '#ff842b' : '#ffe07d'),
              start: now,
              duration: 550 + Math.random() * 450,
              shape: 'circle'
            });
          }
        }
      }

      var keys = Object.keys(monsterVisuals);
      for (var k = 0; k < keys.length; k++) {
        if (!aliveIds[keys[k]]) {
          delete monsterVisuals[keys[k]];
        }
      }
    }

    // Green with a pale rim, so it is never taken for a monster's red bar
    function drawPlayerBar(state, px, py) {
      if (!NS.Look || !NS.Look.showPlayerBar(state)) return;
      var p = state.player;
      var barW = TILE_SIZE - 12;
      var x = Math.round(px + (TILE_SIZE - barW) / 2);
      var y = Math.round(py + TILE_SIZE - FOOT_OFFSET_Y + 1);
      // Under an aimed shot the damage label sits at the feet: stay above it
      var aimed = (state.pendingAims || []).some(function (aim) {
        var preview = NS.Engine.getAimPreview(state, aim);
        return !!preview && !!preview.damage && !preview.monster;
      });
      // A monster standing right below wears its badge there, so climb over that too
      var below = NS.Engine.monsterAt(state, p.x, p.y + 1);
      if (aimed) y -= below && NS.Engine.isMonsterVisible(state, below) ? 26 : 8;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 6, 4, 0.92)';
      ctx.fillRect(x - 2, y - 2, barW + 4, 9);
      ctx.fillStyle = '#f4e6c4';
      ctx.fillRect(x - 1, y - 1, barW + 2, 7);
      ctx.fillStyle = '#140f0c';
      ctx.fillRect(x, y, barW, 5);
      var fillW = Math.round(barW * Math.max(0, Math.min(1, p.hp / p.maxHp)));
      ctx.fillStyle = NS.Look.isLowHealth(p) ? '#ffb02e' : '#55d46a';
      ctx.fillRect(x, y, fillW, 5);
      var toxSpent = NS.Look.playerToxicSpent ? NS.Look.playerToxicSpent(state) : 0;
      if (toxSpent > 0 && fillW > 0) {
        var safeHp = Math.max(0, p.hp - toxSpent);
        var safeW = Math.round(barW * (safeHp / p.maxHp));
        if (safeW >= fillW) safeW = fillW - 1;
        ctx.fillStyle = 'rgba(12, 14, 10, 0.62)';
        ctx.fillRect(x + safeW, y, fillW - safeW, 5);
        if (safeW > 0) {
          ctx.fillStyle = 'rgba(220, 255, 160, 0.55)';
          ctx.fillRect(x + safeW, y, 1, 5);
        }
      }
      ctx.restore();
    }

    // Marks whoever each aimed shot would hit, with the damage it would really do
    function drawAimVictims(state, camX, camY, lang) {
      var victims = [];
      (state.pendingAims || []).forEach(function (aim) {
        var preview = NS.Engine.getAimPreview(state, aim);
        if (!preview || !preview.damage) return;
        var body = preview.monster || state.player;
        var victim = victims.filter(function (v) { return v.body === body; })[0];
        if (!victim) {
          victim = { body: body, size: preview.monster ? NS.MapGen.getMonsterSize(body) : 1, hits: [], total: 0 };
          victims.push(victim);
        }
        victim.hits.push('-' + preview.damage);
        victim.total += preview.damage;
      });

      victims.forEach(function (v) {
        var isPlayer = v.body === state.player;
        var px = v.body.x * TILE_SIZE - camX;
        var py = v.body.y * TILE_SIZE - camY;
        var span = v.size * TILE_SIZE;
        var color = isPlayer ? '#ff7a66' : '#ffd970';
        drawCornerMarks(px, py, span, color);
        var label = v.hits.join(' ') + (v.total >= v.body.hp ? ' ' + t(lang, 'canvas.aim_lethal') : '');
        ctx.save();
        ctx.font = 'bold 13px ' + CANVAS_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var boxW = Math.ceil(ctx.measureText(label).width) + 12;
        var cx = Math.max(boxW / 2 + 12, Math.min(LOGICAL_W - boxW / 2 - 12, px + span / 2));
        var cy = Math.max(12, Math.min(LOGICAL_H - 12, py + span + 4));
        ctx.fillStyle = 'rgba(20, 12, 8, 0.92)';
        ctx.fillRect(cx - boxW / 2, cy - 9, boxW, 18);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - boxW / 2, cy - 9, boxW, 18);
        ctx.fillStyle = color;
        ctx.fillText(label, cx, cy + 0.5);
        ctx.restore();
      });
    }

    function drawCornerMarks(px, py, span, color) {
      var arm = 11;
      var a = 2;
      var b = span - 2;
      ctx.save();
      ctx.translate(px, py);
      ctx.beginPath();
      [[a, a, 1, 1], [b, a, -1, 1], [a, b, 1, -1], [b, b, -1, -1]].forEach(function (c) {
        ctx.moveTo(c[0] + c[2] * arm, c[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0], c[1] + c[3] * arm);
      });
      ctx.strokeStyle = 'rgba(14, 10, 6, 0.85)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    function drawSlingerAimLines(state, camX, camY, now) {
      var aims = state.pendingAims;
      if (!aims || aims.length === 0) return;
      var map = state.map;
      var w = map.width;
      var reduced = prefersReducedMotion();
      var pulse = reduced ? 0.72 : 0.45 + 0.45 * Math.sin(now * 0.0085);

      ctx.save();
      for (var ai = 0; ai < aims.length; ai++) {
        var aim = aims[ai];
        var preview = NS.Engine.getAimPreview(state, aim);
        // Ends at the first creature the shot would hit
        var tiles = preview ? preview.tiles : [];
        if (tiles.length === 0) continue;

        // Gather visible tiles along the aimed line (even if slinger itself is out of sight)
        var visTiles = [];
        for (var ti = 0; ti < tiles.length; ti++) {
          var tPos = tiles[ti];
          if (!NS.MapGen.inBounds(tPos.x, tPos.y, w, map.height)) continue;
          if (state.visible[tPos.y * w + tPos.x] !== 1) continue;
          visTiles.push({ x: tPos.x, y: tPos.y, idx: ti });
        }
        if (visTiles.length === 0) continue;

        var isTongue = aim.kind === 'toad_tongue';
        var isHook = aim.kind === 'ferry_hook';
        var isBountyBolt = aim.kind === 'bounty_bolt';
        var isShackle = aim.kind === 'smith_shackle' || aim.kind === 'subpoena';
        // 1. Softly pulsing tiles
        for (var vi = 0; vi < visTiles.length; vi++) {
          var vt = visTiles[vi];
          var tx = vt.x * TILE_SIZE - camX;
          var ty = vt.y * TILE_SIZE - camY;
          ctx.fillStyle = isHook
            ? 'rgba(116, 194, 238, ' + (0.16 + 0.14 * pulse).toFixed(2) + ')'
            : isBountyBolt
              ? 'rgba(242, 82, 34, ' + (0.16 + 0.14 * pulse).toFixed(2) + ')'
              : isShackle
                ? 'rgba(196, 162, 108, ' + (0.16 + 0.14 * pulse).toFixed(2) + ')'
                : isTongue
                  ? 'rgba(235, 86, 138, ' + (0.14 + 0.12 * pulse).toFixed(2) + ')'
                  : 'rgba(245, 184, 52, ' + (0.12 + 0.12 * pulse).toFixed(2) + ')';
          ctx.fillRect(tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          ctx.strokeStyle = isHook
            ? 'rgba(182, 228, 255, ' + (0.34 + 0.22 * pulse).toFixed(2) + ')'
            : isBountyBolt
              ? 'rgba(255, 146, 84, ' + (0.36 + 0.22 * pulse).toFixed(2) + ')'
              : isShackle
                ? 'rgba(226, 204, 166, ' + (0.34 + 0.22 * pulse).toFixed(2) + ')'
                : isTongue
                  ? 'rgba(255, 138, 178, ' + (0.28 + 0.18 * pulse).toFixed(2) + ')'
                  : 'rgba(255, 206, 84, ' + (0.22 + 0.16 * pulse).toFixed(2) + ')';
          ctx.lineWidth = 1;
          ctx.strokeRect(tx + 4.5, ty + 4.5, TILE_SIZE - 9, TILE_SIZE - 9);
        }

        // 2. Dashed amber line connecting consecutive visible segments
        var slingerVis =
          NS.MapGen.inBounds(aim.fromX, aim.fromY, w, map.height) &&
          state.visible[aim.fromY * w + aim.fromX] === 1;
        var ang = Math.atan2(aim.dy, aim.dx);
        var half = TILE_SIZE * 0.5;

        var segStart = 0;
        while (segStart < visTiles.length) {
          var segEnd = segStart;
          while (
            segEnd + 1 < visTiles.length &&
            visTiles[segEnd + 1].idx === visTiles[segEnd].idx + 1
          ) {
            segEnd++;
          }
          var firstT = visTiles[segStart];
          var lastT = visTiles[segEnd];

          var x1 = firstT.x * TILE_SIZE - camX + half;
          var y1 = firstT.y * TILE_SIZE - camY + half;
          if (firstT.idx === 0 && slingerVis) {
            x1 = aim.fromX * TILE_SIZE - camX + half + aim.dx * 10;
            y1 = aim.fromY * TILE_SIZE - camY + half + aim.dy * 10;
          } else {
            x1 -= aim.dx * (half - 4);
            y1 -= aim.dy * (half - 4);
          }

          var x2 = lastT.x * TILE_SIZE - camX + half + aim.dx * 12;
          var y2 = lastT.y * TILE_SIZE - camY + half + aim.dy * 12;

          // Dark backing stroke for contrast on bright/painted flagstones
          ctx.strokeStyle = 'rgba(14, 10, 6, 0.72)';
          ctx.lineWidth = 5;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          // Dashed aim line
          ctx.strokeStyle = isHook
            ? 'rgba(164, 222, 252, ' + (0.84 + 0.16 * pulse).toFixed(2) + ')'
            : isBountyBolt
              ? 'rgba(255, 114, 56, ' + (0.84 + 0.16 * pulse).toFixed(2) + ')'
              : isShackle
                ? 'rgba(222, 198, 152, ' + (0.82 + 0.16 * pulse).toFixed(2) + ')'
                : isTongue
                  ? 'rgba(255, 118, 166, ' + (0.8 + 0.18 * pulse).toFixed(2) + ')'
                  : 'rgba(255, 198, 72, ' + (0.78 + 0.2 * pulse).toFixed(2) + ')';
          ctx.lineWidth = (isHook || isShackle) ? 2.8 : 2.4;
          ctx.setLineDash((isHook || isShackle) ? [6, 4] : [7, 5]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Small directional arrowhead at the tip of the visible segment
          ctx.save();
          ctx.translate(x2, y2);
          ctx.rotate(ang);
          ctx.fillStyle = isHook
            ? '#ccecff'
            : isBountyBolt
              ? '#ff9852'
              : isShackle
                ? '#e8d7b2'
                : isTongue
                  ? '#ff99bd'
                  : '#ffd970';
          ctx.strokeStyle = '#140e07';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.lineTo(-5, -5.5);
          ctx.lineTo(-2.5, 0);
          ctx.lineTo(-5, 5.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          segStart = segEnd + 1;
        }
      }
      ctx.restore();
    }

    function drawProjectiles(camX, camY, now) {
      if (!effects.projectiles || effects.projectiles.length === 0) return;
      var active = [];
      var reduced = prefersReducedMotion();

      for (var i = 0; i < effects.projectiles.length; i++) {
        var pr = effects.projectiles[i];
        var age = (now - pr.start) / pr.duration;
        if (age >= 1 || pr.start - now > 1000) continue;
        active.push(pr);
        if (age < 0) continue;

        var sx = pr.fromX * TILE_SIZE - camX + TILE_SIZE * 0.5;
        var sy = pr.fromY * TILE_SIZE - camY + TILE_SIZE * 0.48;
        var ex = pr.toX * TILE_SIZE - camX + TILE_SIZE * 0.5;
        var ey = pr.toY * TILE_SIZE - camY + TILE_SIZE * 0.48;
        if (pr.tiles.length === 0) {
          ex = sx + pr.dx * 18;
          ey = sy + pr.dy * 18;
        }
        var isBolt = pr.projKind === 'bolt' || pr.projKind === 'bounty_bolt';
        var isTongue = pr.projKind === 'tongue';
        var isHookProj = pr.projKind === 'hook' || pr.projKind === 'shackle';
        var bType = pr.projKind === 'bounty_bolt' ? 'fire' : (pr.boltType || 'normal');

        ctx.save();
        if (isHookProj) {
          var hAlpha = Math.max(0, 1 - age * 0.85);
          var hReach = reduced
            ? 1
            : pr.hitPost
              ? Math.min(1, age * 1.8)
              : Math.sin(age * Math.PI);
          var hxEnd = sx + (ex - sx) * hReach;
          var hyEnd = sy + (ey - sy) * hReach;
          ctx.strokeStyle = 'rgba(14, 18, 22, ' + (hAlpha * 0.8).toFixed(2) + ')';
          ctx.lineWidth = 6.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(hxEnd, hyEnd);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(176, 206, 224, ' + (0.45 + hAlpha * 0.55).toFixed(2) + ')';
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 3]);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(hxEnd, hyEnd);
          ctx.stroke();
          ctx.setLineDash([]);
          var hAng = Math.atan2(pr.dy, pr.dx);
          ctx.translate(hxEnd, hyEnd);
          ctx.rotate(hAng);
          ctx.strokeStyle = '#e2f4ff';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-4, 0);
          ctx.lineTo(5, 0);
          ctx.arc(3, 5, 5, -Math.PI * 0.5, Math.PI * 0.65);
          ctx.stroke();
          ctx.restore();
          continue;
        }
        if (isTongue) {
          var tAlpha = Math.max(0, 1 - age);
          var reach = reduced ? 1 : Math.sin(age * Math.PI);
          var txEnd = sx + (ex - sx) * reach;
          var tyEnd = sy + (ey - sy) * reach;
          ctx.strokeStyle = 'rgba(22, 8, 12, ' + (tAlpha * 0.7).toFixed(2) + ')';
          ctx.lineWidth = 6.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(txEnd, tyEnd);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(240, 108, 152, ' + (0.4 + tAlpha * 0.6).toFixed(2) + ')';
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(txEnd, tyEnd);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255, 182, 206, ' + (0.5 + tAlpha * 0.5).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(txEnd, tyEnd, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }
        if (reduced || pr.reduced) {
          // Reduced motion: no flight, just a clean fading line along the trajectory
          var lineAlpha = Math.max(0, 1 - age);
          ctx.strokeStyle = isBolt
            ? bType === 'fire'
              ? 'rgba(255, 138, 48, ' + (lineAlpha * 0.9).toFixed(2) + ')'
              : bType === 'barbed'
                ? 'rgba(150, 210, 245, ' + (lineAlpha * 0.88).toFixed(2) + ')'
                : 'rgba(245, 224, 166, ' + (lineAlpha * 0.85).toFixed(2) + ')'
            : 'rgba(238, 182, 92, ' + (lineAlpha * 0.85).toFixed(2) + ')';
          ctx.lineWidth = isBolt ? 2.2 : 2.6;
          ctx.setLineDash(isBolt ? [] : [5, 3]);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
          continue;
        }

        var cx = sx + (ex - sx) * age;
        var cy = sy + (ey - sy) * age;
        var totalDx = ex - sx;
        var totalDy = ey - sy;
        var totalLen = Math.sqrt(totalDx * totalDx + totalDy * totalDy) || 1;
        var trailLen = Math.min(totalLen * age, TILE_SIZE * 2.1);
        var tailX = cx - (totalDx / totalLen) * trailLen;
        var tailY = cy - (totalDy / totalLen) * trailLen;

        // Thin motion trail
        ctx.strokeStyle = isBolt
          ? bType === 'fire'
            ? 'rgba(255, 132, 42, 0.78)'
            : bType === 'barbed'
              ? 'rgba(155, 212, 245, 0.7)'
              : 'rgba(255, 238, 190, 0.62)'
          : 'rgba(235, 194, 126, 0.56)';
        ctx.lineWidth = isBolt ? (bType === 'fire' ? 2.6 : 1.8) : 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(cx, cy);
        ctx.stroke();

        var ang = Math.atan2(pr.dy, pr.dx);
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        if (isBolt) {
          // Crossbow bolt: dark shaft, pale fletching, specialized head
          ctx.strokeStyle = '#3a2414';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(-10, 0);
          ctx.lineTo(6, 0);
          ctx.stroke();

          ctx.strokeStyle = '#d4b078';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-9, 0);
          ctx.lineTo(4, 0);
          ctx.stroke();

          if (bType === 'fire') {
            ctx.fillStyle = '#ff6b1a';
            ctx.beginPath();
            ctx.arc(6, 0, 5.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffe27a';
            ctx.beginPath();
            ctx.arc(7, 0, 2.6, 0, Math.PI * 2);
            ctx.fill();
          } else if (bType === 'barbed') {
            ctx.fillStyle = '#bfe4fa';
            ctx.beginPath();
            ctx.moveTo(10, 0);
            ctx.lineTo(2, -4.5);
            ctx.lineTo(4.5, -1);
            ctx.lineTo(0, -3.5);
            ctx.lineTo(2.5, 0);
            ctx.lineTo(0, 3.5);
            ctx.lineTo(4.5, 1);
            ctx.lineTo(2, 4.5);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillStyle = '#eef5fb';
            ctx.beginPath();
            ctx.moveTo(9, 0);
            ctx.lineTo(2, -3);
            ctx.lineTo(3.5, 0);
            ctx.lineTo(2, 3);
            ctx.closePath();
            ctx.fill();
          }

          ctx.strokeStyle = '#f5e8cc';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(-7, 0);
          ctx.lineTo(-11, -3);
          ctx.moveTo(-7, 0);
          ctx.lineTo(-11, 3);
          ctx.stroke();
        } else {
          // Sling stone: heavy dark-grey/ochre rock with glint
          ctx.fillStyle = '#5c544a';
          ctx.strokeStyle = '#181410';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(0, 0, 5.2, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#e6d7b8';
          ctx.beginPath();
          ctx.arc(1.2, -1.2, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      effects.projectiles = active;
    }

    // Everything a smooth outline can touch is drawn through it as a clip, tile by tile,
    // so each tile keeps its own light.
    function insideShape(shape, seenTiles, camX, camY, drawTile) {
      ctx.save();
      ctx.translate(-camX, -camY);
      Shoreline.clip(ctx, shape);
      ctx.translate(camX, camY);
      for (var i = 0; i < seenTiles.length; i++) {
        if (Shoreline.touches(shape, seenTiles[i].x, seenTiles[i].y)) drawTile(seenTiles[i]);
      }
      ctx.restore();
    }

    function strokeShape(shape, camX, camY, style, width) {
      ctx.save();
      ctx.translate(-camX, -camY);
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      Shoreline.stroke(ctx, shape);
      ctx.restore();
    }

    // Outlines are only drawn over tiles the player has seen.
    function clipToSeen(seenTiles) {
      ctx.beginPath();
      for (var i = 0; i < seenTiles.length; i++) {
        ctx.rect(seenTiles[i].px, seenTiles[i].py, TILE_SIZE, TILE_SIZE);
      }
      ctx.clip();
    }

    function drawMarshShapes(state, seenTiles, camX, camY, now, waterOnly) {
      var map = state.map;
      var tiles = map.tiles;
      var T = NS.MapGen.TILE;
      if (seenTiles.length === 0) return;
      var water = shapeCache('water', map, state.visible, function (i) { return tiles[i] === T.WATER; }, 5);
      var reeds = waterOnly ? { loops: [] } : shapeCache('reeds', map, state.visible, function (i) { return tiles[i] === T.WALL; }, 5);

      ctx.save();
      clipToSeen(seenTiles);
      if (water.loops.length > 0) {
        strokeShape(water, camX, camY, 'rgba(14, 17, 9, 0.30)', 17);
        strokeShape(water, camX, camY, 'rgba(12, 16, 10, 0.50)', 8);
        insideShape(water, seenTiles, camX, camY, function (t) {
          drawDeepWater(t.px, t.py, t.x, t.y, t.light, t.dim, now);
        });
        // Darker towards the shore, then a thin wet line, both dimmed out of sight
        [false, true].forEach(function (dim) {
          var part = seenTiles.filter(function (t) { return t.dim === dim; });
          if (part.length === 0) return;
          ctx.save();
          clipToSeen(part);
          ctx.translate(-camX, -camY);
          Shoreline.clip(ctx, water);
          ctx.translate(camX, camY);
          strokeShape(water, camX, camY, dim ? 'rgba(4, 12, 14, 0.22)' : 'rgba(4, 14, 17, 0.36)', 18);
          strokeShape(water, camX, camY, dim ? 'rgba(72, 122, 134, 0.20)' : 'rgba(170, 224, 214, 0.30)', 3);
          ctx.restore();
        });
      }
      if (reeds.loops.length > 0) {
        strokeShape(reeds, camX, camY, 'rgba(3, 7, 4, 0.26)', 16);
        strokeShape(reeds, camX, camY, 'rgba(3, 7, 4, 0.34)', 7);
        insideShape(reeds, seenTiles, camX, camY, function (t) {
          var open = tiles[t.i] !== T.WALL || (t.y + 1 < map.height && tiles[t.i + map.width] !== T.WALL);
          if (!drawPaintedTileShaded('t_reeds', t.px, t.py, t.x, t.y, t.light, t.dim, 'drowned_marsh')) {
            drawReedsWall(t.px, t.py, t.light, t.dim, t.hash);
          } else if (!open) {
            ctx.fillStyle = 'rgba(6, 12, 8, 0.34)';
            ctx.fillRect(t.px, t.py, TILE_SIZE, TILE_SIZE);
          }
        });
      }
      ctx.restore();
    }

    function drawForestShapes(state, seenTiles, camX, camY, now) {
      var map = state.map;
      var tiles = map.tiles;
      var T = NS.MapGen.TILE;
      if (seenTiles.length === 0) return;
      var grass = map.grass;
      var grassShape = grass
        ? shapeCache('grass', map, state.visible, function (i) { return grass[i] === 1; }, 4)
        : { loops: [] };
      var trees = shapeCache('trees', map, state.visible, function (i) { return tiles[i] === T.WALL; }, 5);

      ctx.save();
      clipToSeen(seenTiles);
      // Soft irregular dry grass patches (drawn like rounded water, never squares)
      if (grassShape.loops && grassShape.loops.length > 0) {
        strokeShape(grassShape, camX, camY, 'rgba(28, 22, 14, 0.30)', 10);
        insideShape(grassShape, seenTiles, camX, camY, function (t) {
          drawDryGrassTile(t.px, t.py, t.x, t.y, t.light, t.dim, t.hash, now);
        });
        strokeShape(grassShape, camX, camY, 'rgba(182, 158, 96, 0.28)', 2.5);
      }
      // Smooth irregular charred tree clumps
      if (trees.loops && trees.loops.length > 0) {
        strokeShape(trees, camX, camY, 'rgba(6, 5, 4, 0.32)', 16);
        strokeShape(trees, camX, camY, 'rgba(6, 5, 4, 0.44)', 7);
        insideShape(trees, seenTiles, camX, camY, function (t) {
          var open = tiles[t.i] !== T.WALL || (t.y + 1 < map.height && tiles[t.i + map.width] !== T.WALL);
          if (!drawPaintedTileShaded('t_trees', t.px, t.py, t.x, t.y, t.light, t.dim, 'ash_forest')) {
            drawForestTreesWall(t.px, t.py, t.light, t.dim, t.hash);
          } else if (!open) {
            ctx.fillStyle = 'rgba(12, 10, 9, 0.34)';
            ctx.fillRect(t.px, t.py, TILE_SIZE, TILE_SIZE);
          }
        });
      }
      ctx.restore();
    }

    function drawCharcoalCisterns(state, seenTiles, camX, camY, now) {
      var map = state.map;
      if (!map || !Array.isArray(map.cisterns) || map.cisterns.length === 0) return;

      // 1. Subtle 3x3 damp ash firebreak halo around each cistern
      for (var stIdx = 0; stIdx < seenTiles.length; stIdx++) {
        var st = seenTiles[stIdx];
        if (!NS.ForestRules || !NS.ForestRules.isCisternWetAt(map, st.x, st.y)) continue;
        ctx.save();
        ctx.fillStyle = st.dim ? 'rgba(46, 86, 104, 0.14)' : 'rgba(66, 128, 152, 0.22)';
        ctx.fillRect(st.px + 1, st.py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        if (!st.dim) {
          ctx.strokeStyle = 'rgba(130, 198, 224, 0.24)';
          ctx.lineWidth = 1;
          ctx.strokeRect(st.px + 1.5, st.py + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
        }
        ctx.restore();
      }

      // 2. Sunken stone rainwater cistern on the center tile
      var pulse = prefersReducedMotion() ? 0 : Math.sin(now / 520) * 1.2;
      for (var ci = 0; ci < map.cisterns.length; ci++) {
        var cs = map.cisterns[ci];
        var idxC = cs.y * map.width + cs.x;
        var vis = state.visible[idxC] === 1;
        var exp = map.explored[idxC] === 1;
        if (!vis && !exp) continue;
        var px = cs.x * TILE_SIZE - camX;
        var py = cs.y * TILE_SIZE - camY;
        if (px + TILE_SIZE < 0 || px > LOGICAL_W || py + TILE_SIZE < 0 || py > LOGICAL_H) continue;

        ctx.save();
        if (!vis) ctx.globalAlpha = 0.55;
        var cx = px + TILE_SIZE / 2;
        var cy = py + TILE_SIZE / 2 + 1;

        // Outer stone curb
        ctx.fillStyle = '#50585e';
        ctx.strokeStyle = '#181c20';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 18, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner bevel
        ctx.strokeStyle = '#8b969e';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 1, 16, 12, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Dark rainwater basin
        ctx.fillStyle = '#1c5368';
        ctx.beginPath();
        ctx.ellipse(cx, cy, 13.5, 9.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Shimmering water ripples
        ctx.strokeStyle = '#7ad4ed';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 7 + pulse, 4.2 + pulse * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#bfefff';
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 2, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    function drawForestFireAndAshPiles(state, seenTiles, camX, camY, now) {
      var map = state.map;
      if (!map) return;
      drawCharcoalCisterns(state, seenTiles, camX, camY, now);
      var fire = map.fire;
      var grass = map.grass;
      if (fire) {
        for (var b = 0; b < seenTiles.length; b++) {
          var bt = seenTiles[b];
          if (!bt.dim && fire[bt.i] > 0) drawBurningGroundBed(bt.px, bt.py, bt.x, bt.y, fire[bt.i], now);
        }
      }
      if (fire || grass) {
        for (var i = 0; i < seenTiles.length; i++) {
          var t = seenTiles[i];
          if (t.dim) continue;
          if (fire && fire[t.i] > 0) {
            drawBurningGroundTile(t.px, t.py, t.x, t.y, fire[t.i], now);
          } else if (
            grass &&
            grass[t.i] === 1 &&
            NS.ForestRules &&
            NS.ForestRules.willGrassCatchAt &&
            NS.ForestRules.willGrassCatchAt(map, t.x, t.y)
          ) {
            drawGrassWillCatchEdge(t.px, t.py, t.x, t.y, now);
          }
        }
      }
      if (map.ashPiles && map.ashPiles.length > 0) {
        for (var p = 0; p < map.ashPiles.length; p++) {
          var pile = map.ashPiles[p];
          var pi = pile.y * map.width + pile.x;
          var vis = state.visible[pi] === 1;
          var exp = map.explored[pi] === 1;
          if (!vis && !exp) continue;
          var px = pile.x * TILE_SIZE - camX;
          var py = pile.y * TILE_SIZE - camY;
          if (px + TILE_SIZE < 0 || px > LOGICAL_W || py + TILE_SIZE < 0 || py > LOGICAL_H) continue;
          drawAshPile(pile, px, py, now, !vis);
        }
      }
    }

    function drawSlamBursts(camX, camY, now) {
      if (!effects.slamBursts || effects.slamBursts.length === 0) return;
      var active = [];
      for (var i = 0; i < effects.slamBursts.length; i++) {
        var sb = effects.slamBursts[i];
        var age = (now - sb.start) / sb.duration;
        if (age >= 1 || sb.start - now > 1000) continue;
        active.push(sb);
        if (age < 0) continue;
        var fade = 1 - age;
        ctx.save();
        var Sb = getSpritesApi();
        if (sb.stamp && Sb && Sb.isReady('fx_stamp_burst')) {
          ctx.save();
          ctx.globalAlpha *= Math.min(1, fade * 1.6);
          ctx.translate(sb.x * TILE_SIZE - camX + 24, sb.y * TILE_SIZE - camY + 26);
          ctx.scale(0.6 + age * 0.5, 0.6 + age * 0.5);
          Sb.drawSingleSprite(ctx, 'fx_stamp_burst', 0, 0, { backingScale: backingScale });
          ctx.restore();
        }
        for (var ti = 0; ti < sb.tiles.length; ti++) {
          var tp = sb.tiles[ti];
          var px = tp.x * TILE_SIZE - camX;
          var py = tp.y * TILE_SIZE - camY;
          ctx.fillStyle = sb.hot
            ? 'rgba(255, 114, 34, ' + (fade * 0.62).toFixed(2) + ')'
            : 'rgba(176, 206, 226, ' + (fade * 0.54).toFixed(2) + ')';
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = sb.hot
            ? 'rgba(255, 224, 128, ' + (fade * 0.88).toFixed(2) + ')'
            : 'rgba(232, 246, 255, ' + (fade * 0.85).toFixed(2) + ')';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        }
        ctx.restore();
      }
      effects.slamBursts = active;
    }

    function drawForestDuskEmbers(state, camX, camY, now) {
      if (isReducedMotion()) return;
      var map = state && state.map;
      ctx.save();
      for (var i = 0; i < 16; i++) {
        var seed = i * 97 + 13;
        var period = 7200 + (i % 5) * 1400;
        var u = ((now + seed * 313) % period) / period;
        var ex = ((seed * 53) % LOGICAL_W) + Math.sin(u * Math.PI * 2 + i) * 28;
        var ey = LOGICAL_H + 10 - u * (LOGICAL_H + 24);
        if (map) {
          var tx = Math.floor((ex + camX) / TILE_SIZE);
          var ty = Math.floor((ey + camY) / TILE_SIZE);
          if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
          var tidx = ty * map.width + tx;
          if (!state.visible[tidx] && !map.explored[tidx]) continue;
        }
        var alpha = Math.sin(u * Math.PI) * 0.52;
        var sz = i % 3 === 0 ? 2.6 : 1.9;
        ctx.fillStyle = i % 2 === 0
          ? 'rgba(255, 158, 72, ' + alpha.toFixed(2) + ')'
          : 'rgba(240, 212, 165, ' + (alpha * 0.8).toFixed(2) + ')';
        ctx.fillRect(Math.round(ex), Math.round(ey), sz, sz);
      }
      ctx.restore();
    }

    function drawBogGas(state, seenTiles, camX, camY, now) {
      var map = state.map;
      if (!map || !map.gas || seenTiles.length === 0) return;
      var gas = map.gas;
      var reduced = prefersReducedMotion();
      var cloud = shapeCache('gas', map, state.visible, function (i) { return gas[i] === 1; }, 3);
      if (cloud.loops.length === 0) return;

      ctx.save();
      clipToSeen(seenTiles);
      insideShape(cloud, seenTiles, camX, camY, function (t) {
        ctx.fillStyle = t.dim ? 'rgba(116, 198, 72, 0.11)' : 'rgba(116, 198, 72, 0.25)';
        ctx.fillRect(t.px, t.py, TILE_SIZE, TILE_SIZE);
      });
      insideShape(cloud, seenTiles, camX, camY, function (t) {
        if (t.dim || gas[t.i] !== 1) return;
        var phase = reduced ? 0 : now * 0.0014 + t.x * 0.8 + t.y * 1.1;
        var driftX = reduced ? 0 : Math.sin(phase) * 3.5;
        var driftY = reduced ? 0 : Math.cos(phase * 0.7) * 2.5;
        ctx.fillStyle = 'rgba(164, 232, 104, 0.24)';
        ctx.beginPath();
        ctx.ellipse(t.px + 18 + driftX, t.py + 20 + driftY, 13, 9, 0, 0, Math.PI * 2);
        ctx.ellipse(t.px + 31 - driftX * 0.7, t.py + 31 - driftY * 0.7, 11, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(218, 255, 158, 0.4)';
        ctx.beginPath();
        ctx.arc(t.px + 14 + driftX, t.py + 14 - driftY, 1.8, 0, Math.PI * 2);
        ctx.arc(t.px + 33 - driftX, t.py + 26 + driftY, 1.6, 0, Math.PI * 2);
        ctx.fill();
      });
      strokeShape(cloud, camX, camY, 'rgba(170, 238, 114, 0.12)', 7);
      strokeShape(cloud, camX, camY, 'rgba(170, 238, 114, 0.30)', 2);
      ctx.restore();
    }

    function drawGasBlasts(camX, camY, now) {
      if (!effects.gasBlasts || effects.gasBlasts.length === 0) return;
      var active = [];
      for (var i = 0; i < effects.gasBlasts.length; i++) {
        var b = effects.gasBlasts[i];
        var age = (now - b.start) / b.duration;
        if (age >= 1 || age < 0) continue;
        active.push(b);
        var fade = 1 - age;

        ctx.save();
        for (var bt = 0; bt < b.blastTiles.length; bt++) {
          var tp = b.blastTiles[bt];
          var bx = tp.x * TILE_SIZE - camX;
          var by = tp.y * TILE_SIZE - camY;
          ctx.fillStyle = 'rgba(182, 235, 78, ' + (fade * 0.34).toFixed(2) + ')';
          ctx.fillRect(bx + 2, by + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }
        for (var ct = 0; ct < b.tiles.length; ct++) {
          var cp = b.tiles[ct];
          var cx = cp.x * TILE_SIZE - camX;
          var cy = cp.y * TILE_SIZE - camY;
          ctx.fillStyle = 'rgba(255, 166, 48, ' + (fade * 0.65).toFixed(2) + ')';
          ctx.fillRect(cx + 2, cy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = 'rgba(245, 255, 178, ' + (fade * 0.55).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(cx + 24, cy + 24, 8 + age * 14, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      effects.gasBlasts = active;
    }

    function drawWispBurstWarningsUnder(state, startCol, endCol, startRow, endRow, camX, camY, now) {
      var bursts = state.pendingBursts;
      if (!bursts || bursts.length === 0) return;
      var pulse = prefersReducedMotion() ? 0.78 : 0.5 + 0.45 * Math.sin(now * 0.011);
      ctx.save();
      for (var bi = 0; bi < bursts.length; bi++) {
        var isSlam = !!bursts[bi].kind; // everything but a wisp's fire
        var tiles = bursts[bi].tiles || [];
        for (var ti = 0; ti < tiles.length; ti++) {
          var tp = tiles[ti];
          if (tp.x < startCol - 1 || tp.x > endCol + 1 || tp.y < startRow - 1 || tp.y > endRow + 1) continue;
          var px = tp.x * TILE_SIZE - camX;
          var py = tp.y * TILE_SIZE - camY;
          if (isSlam) {
            ctx.fillStyle = 'rgba(235, 84, 28, ' + (0.24 + 0.18 * pulse).toFixed(2) + ')';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            ctx.strokeStyle = 'rgba(255, 178, 72, ' + (0.45 + 0.24 * pulse).toFixed(2) + ')';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(px + 10, py + 10);
            ctx.lineTo(px + TILE_SIZE - 10, py + TILE_SIZE - 10);
            ctx.moveTo(px + TILE_SIZE - 10, py + 10);
            ctx.lineTo(px + 10, py + TILE_SIZE - 10);
            ctx.stroke();
          } else {
            ctx.fillStyle = 'rgba(54, 218, 206, ' + (0.18 + 0.16 * pulse).toFixed(2) + ')';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            ctx.strokeStyle = 'rgba(130, 250, 240, ' + (0.35 + 0.2 * pulse).toFixed(2) + ')';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 11, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    function drawWispBurstWarningsOver(state, startCol, endCol, startRow, endRow, camX, camY, lang) {
      var bursts = state.pendingBursts;
      if (!bursts || bursts.length === 0) return;
      ctx.save();
      for (var bi = 0; bi < bursts.length; bi++) {
        var br = bursts[bi];
        var isSlam = !!br.kind;
        var tiles = br.tiles || [];
        var turns = br.turnsRemaining || 1;
        for (var ti = 0; ti < tiles.length; ti++) {
          var tp = tiles[ti];
          if (tp.x < startCol - 1 || tp.x > endCol + 1 || tp.y < startRow - 1 || tp.y > endRow + 1) continue;
          var px = tp.x * TILE_SIZE - camX;
          var py = tp.y * TILE_SIZE - camY;
          ctx.strokeStyle = isSlam ? '#ff9d3b' : '#6cf7eb';
          ctx.lineWidth = isSlam ? 2.4 : 2.1;
          ctx.setLineDash([5, 3]);
          ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          ctx.setLineDash([]);

          if (tp.x === br.x && tp.y === br.y) {
            ctx.font = 'bold 16px ' + CANVAS_FONT;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = isSlam ? 'rgba(28, 10, 4, 0.94)' : 'rgba(8, 22, 24, 0.92)';
            ctx.lineWidth = 3.5;
            ctx.strokeText(String(turns), px + TILE_SIZE / 2, py + TILE_SIZE / 2);
            ctx.fillStyle = isSlam ? '#ffe496' : '#d4fffb';
            ctx.fillText(String(turns), px + TILE_SIZE / 2, py + TILE_SIZE / 2);
            drawStateTag(
              px + TILE_SIZE / 2,
              py,
              py + TILE_SIZE,
              t(lang, isSlam ? BURST_TAGS[br.kind] || 'canvas.slam_warn' : 'canvas.burst_warn', { turns: turns }),
              isSlam ? '#4a1808' : '#0d3438',
              isSlam ? '#ffd670' : '#8afff5'
            );
          }
        }
      }
      ctx.restore();
    }

    function drawFerrymanStuckChains(state, camX, camY) {
      if (!state || !state.map || !state.map.monsters) return;
      for (var i = 0; i < state.map.monsters.length; i++) {
        var m = state.map.monsters[i];
        if (m.hp <= 0 || m.kind !== 'ferryman' || !(m.stuckTurns > 0) || !m.stuckPost) continue;
        if (!NS.Engine.isMonsterVisible(state, m)) continue;
        var mv = monsterVisuals[m.id];
        var mwx = mv ? mv.worldX : m.x * TILE_SIZE;
        var mwy = mv ? mv.worldY : m.y * TILE_SIZE;
        var sx = mwx + TILE_SIZE - camX;
        var sy = mwy + TILE_SIZE - camY;
        var px = m.stuckPost.x * TILE_SIZE - camX + TILE_SIZE * 0.5;
        var py = m.stuckPost.y * TILE_SIZE - camY + TILE_SIZE * 0.5;

        ctx.save();
        ctx.strokeStyle = 'rgba(12, 16, 20, 0.85)';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(px, py);
        ctx.stroke();

        ctx.strokeStyle = '#b9d4e6';
        ctx.lineWidth = 2.8;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.setLineDash([]);

        // Hook clasp around post
        ctx.strokeStyle = '#e6f5ff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawBellEffectsAndWarnings(state, startCol, endCol, startRow, endRow, camX, camY, now, lang) {
      var reduced = prefersReducedMotion();

      // 1. Expanding brass/seafoam ring wave from Ferryman when ringing bell
      if (effects.bellWaves && effects.bellWaves.length > 0) {
        var activeWaves = [];
        for (var bw = 0; bw < effects.bellWaves.length; bw++) {
          var wave = effects.bellWaves[bw];
          var age = (now - wave.start) / wave.duration;
          if (age >= 1 || age < 0) continue;
          activeWaves.push(wave);
          var fade = 1 - age;
          var rx = wave.worldX - camX;
          var ry = wave.worldY - camY;
          var radius = reduced ? 64 : 24 + age * 155;
          ctx.save();
          ctx.strokeStyle = 'rgba(168, 224, 214, ' + (fade * 0.65).toFixed(2) + ')';
          ctx.lineWidth = 3.5 * (1 - age * 0.5);
          ctx.beginPath();
          ctx.arc(rx, ry, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(235, 224, 174, ' + (fade * 0.5).toFixed(2) + ')';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(rx, ry, radius * 0.72, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        effects.bellWaves = activeWaves;
      }

      // 2. Visible water ripple warning on each pending bell tile
      var bells = state.pendingBells;
      if (!bells || bells.length === 0) return;
      ctx.save();
      for (var bi = 0; bi < bells.length; bi++) {
        var bl = bells[bi];
        if (bl.x < startCol - 1 || bl.x > endCol + 1 || bl.y < startRow - 1 || bl.y > endRow + 1) continue;
        var cx = bl.x * TILE_SIZE - camX + TILE_SIZE * 0.5;
        var cy = bl.y * TILE_SIZE - camY + TILE_SIZE * 0.5;
        var p1 = reduced ? 0.45 : (now * 0.0022 + bi * 0.35) % 1;
        var p2 = reduced ? 0.8 : (p1 + 0.5) % 1;

        ctx.fillStyle = 'rgba(128, 228, 220, 0.2)';
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(190, 250, 240, ' + ((1 - p1) * 0.9).toFixed(2) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 6 + p1 * 15, (6 + p1 * 15) * 0.65, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(140, 232, 224, ' + ((1 - p2) * 0.75).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 6 + p2 * 15, (6 + p2 * 15) * 0.65, 0, 0, Math.PI * 2);
        ctx.stroke();

        drawStateTag(
          cx,
          bl.y * TILE_SIZE - camY,
          (bl.y + 1) * TILE_SIZE - camY,
          t(lang, 'canvas.bell_warn'),
          '#112e33',
          '#a6f7ed'
        );
      }
      ctx.restore();
    }

    function drawFloodWarningsUnder(state, startCol, endCol, startRow, endRow, camX, camY, now) {
      var floods = state.pendingFloods;
      if (!floods || floods.length === 0) return;
      var reduced = prefersReducedMotion();
      var pulse = reduced ? 0.78 : 0.52 + 0.44 * Math.sin(now * 0.01);
      ctx.save();
      for (var fi = 0; fi < floods.length; fi++) {
        var fl = floods[fi];
        var urgent = (fl.turnsRemaining || 1) <= 1;
        var patches = fl.patches || [];
        for (var p = 0; p < patches.length; p++) {
          var patch = patches[p];
          for (var ti = 0; ti < patch.length; ti++) {
            var tp = patch[ti];
            if (tp.x < startCol - 1 || tp.x > endCol + 1 || tp.y < startRow - 1 || tp.y > endRow + 1) continue;
            var px = tp.x * TILE_SIZE - camX;
            var py = tp.y * TILE_SIZE - camY;
            ctx.fillStyle = urgent
              ? 'rgba(42, 148, 214, ' + (0.28 + 0.2 * pulse).toFixed(2) + ')'
              : 'rgba(46, 128, 196, ' + (0.2 + 0.16 * pulse).toFixed(2) + ')';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            // Wavy surge lines inside the marked patch
            ctx.strokeStyle = 'rgba(148, 224, 255, ' + (0.4 + 0.22 * pulse).toFixed(2) + ')';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(px + 7, py + 17);
            ctx.quadraticCurveTo(px + 24, py + 12, px + 41, py + 17);
            ctx.moveTo(px + 7, py + 31);
            ctx.quadraticCurveTo(px + 24, py + 36, px + 41, py + 31);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    function drawFloodWarningsOver(state, startCol, endCol, startRow, endRow, camX, camY, lang) {
      var floods = state.pendingFloods;
      if (!floods || floods.length === 0) return;
      ctx.save();
      for (var fi = 0; fi < floods.length; fi++) {
        var fl = floods[fi];
        var turns = fl.turnsRemaining || 1;
        var urgent = turns <= 1;
        var patches = fl.patches || [];
        for (var p = 0; p < patches.length; p++) {
          var patch = patches[p];
          for (var ti = 0; ti < patch.length; ti++) {
            var tp = patch[ti];
            if (tp.x < startCol - 1 || tp.x > endCol + 1 || tp.y < startRow - 1 || tp.y > endRow + 1) continue;
            var px = tp.x * TILE_SIZE - camX;
            var py = tp.y * TILE_SIZE - camY;
            ctx.strokeStyle = urgent ? '#8ae2ff' : '#66c2f0';
            ctx.lineWidth = 2.2;
            ctx.setLineDash([5, 3]);
            ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
            ctx.setLineDash([]);

            ctx.font = 'bold 15px ' + CANVAS_FONT;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(8, 20, 32, 0.92)';
            ctx.lineWidth = 3.2;
            ctx.strokeText(String(turns), px + TILE_SIZE / 2, py + TILE_SIZE / 2);
            ctx.fillStyle = '#d4f4ff';
            ctx.fillText(String(turns), px + TILE_SIZE / 2, py + TILE_SIZE / 2);

            if (ti === 0) {
              drawStateTag(
                px + TILE_SIZE / 2,
                py,
                py + TILE_SIZE,
                t(lang, 'canvas.flood_warn', { turns: turns }),
                '#0f2c42',
                '#9be6ff'
              );
            }
          }
        }
      }
      ctx.restore();
    }

    function drawFloodSplashes(camX, camY, now) {
      if (!effects.floodSplashes || effects.floodSplashes.length === 0) return;
      var active = [];
      for (var i = 0; i < effects.floodSplashes.length; i++) {
        var sp = effects.floodSplashes[i];
        var age = (now - sp.start) / sp.duration;
        if (age >= 1 || age < 0) continue;
        active.push(sp);
        var fade = 1 - age;
        ctx.save();
        for (var ti = 0; ti < sp.tiles.length; ti++) {
          var tp = sp.tiles[ti];
          var px = tp.x * TILE_SIZE - camX;
          var py = tp.y * TILE_SIZE - camY;
          ctx.fillStyle = 'rgba(116, 214, 248, ' + (fade * 0.5).toFixed(2) + ')';
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = 'rgba(218, 248, 255, ' + (fade * 0.85).toFixed(2) + ')';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(px + 24, py + 24, 6 + age * 16, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      effects.floodSplashes = active;
    }

    function drawWispBursts(camX, camY, now) {
      if (!effects.wispBursts || effects.wispBursts.length === 0) return;
      var active = [];
      for (var i = 0; i < effects.wispBursts.length; i++) {
        var wb = effects.wispBursts[i];
        var age = (now - wb.start) / wb.duration;
        if (age >= 1 || age < 0) continue;
        active.push(wb);
        var fade = 1 - age;
        ctx.save();
        for (var ti = 0; ti < wb.tiles.length; ti++) {
          var tp = wb.tiles[ti];
          var px = tp.x * TILE_SIZE - camX;
          var py = tp.y * TILE_SIZE - camY;
          ctx.fillStyle = 'rgba(92, 245, 232, ' + (fade * 0.56).toFixed(2) + ')';
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = 'rgba(225, 255, 252, ' + (fade * 0.85).toFixed(2) + ')';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        }
        ctx.restore();
      }
      effects.wispBursts = active;
    }

    function drawRootWarningUnder(px, py, turnsRemaining, now) {
      var pulse = prefersReducedMotion() ? 0.8 : 0.55 + 0.45 * Math.sin(now * 0.012);
      var urgent = turnsRemaining <= 1;
      ctx.save();
      ctx.fillStyle = urgent
        ? 'rgba(225, 102, 34, ' + (0.26 + 0.22 * pulse).toFixed(2) + ')'
        : 'rgba(218, 160, 44, ' + (0.18 + 0.16 * pulse).toFixed(2) + ')';
      ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);

      ctx.strokeStyle = urgent ? '#f5883b' : '#e6b84c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 8, py + 8);
      ctx.lineTo(px + TILE_SIZE - 8, py + TILE_SIZE - 8);
      ctx.moveTo(px + TILE_SIZE - 8, py + 8);
      ctx.lineTo(px + 8, py + TILE_SIZE - 8);
      ctx.stroke();
      ctx.restore();
    }

    function drawRootWarningOver(px, py, turnsRemaining, lang, showTag) {
      var urgent = turnsRemaining <= 1;
      ctx.save();
      ctx.strokeStyle = urgent ? '#ffbe55' : '#ffe182';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 3]);
      ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.setLineDash([]);

      // Crisp turn countdown numeral always readable on top of sprites
      ctx.font = 'bold 16px ' + CANVAS_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(12, 8, 4, 0.92)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(String(turnsRemaining), px + TILE_SIZE / 2, py + TILE_SIZE / 2);
      ctx.fillStyle = '#fff0b3';
      ctx.fillText(String(turnsRemaining), px + TILE_SIZE / 2, py + TILE_SIZE / 2);

      if (showTag) {
        drawStateTag(
          px + TILE_SIZE / 2,
          py,
          py + TILE_SIZE,
          t(lang, 'canvas.root_warn', { turns: turnsRemaining }),
          urgent ? '#521d0c' : '#3d2a0d',
          '#ffe07d'
        );
      }
      ctx.restore();
    }

    // Wide Slash: a crescent sweeping across three tiles. Fire Ring: a circle racing outward.
    function drawSlashes(camX, camY, now) {
      if (effects.slashes.length === 0) return;
      var reduced = prefersReducedMotion();
      effects.slashes = effects.slashes.filter(function (s) {
        return now - s.start < s.duration;
      });
      effects.slashes.forEach(function (s) {
        var age = Math.max(0, (now - s.start) / s.duration);
        var grow = reduced ? 1 : 1 - Math.pow(1 - age, 3);
        ctx.save();
        ctx.translate((s.x + 0.5) * TILE_SIZE - camX, (s.y + 0.5) * TILE_SIZE - camY);
        ctx.globalAlpha = 1 - age * age;
        if (s.ring) {
          ctx.strokeStyle = '#ffb347';
          ctx.lineWidth = 9 * (1 - age) + 2;
          ctx.beginPath();
          ctx.arc(0, 0, TILE_SIZE * (0.3 + (s.radius + 0.25) * grow), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.rotate(s.ang);
          var from = -1.15;
          var to = from + (s.around ? 6.1 : 2.3) * grow;
          var r = TILE_SIZE * 1.45;
          ctx.fillStyle = s.silver ? '#cfeaff' : '#fff1cc';
          ctx.shadowColor = s.silver ? '#7cc4ff' : '#ffb648';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(0, 0, r, from, to);
          // A full circle keeps an even band; the normal swing is a crescent
          if (s.around) ctx.arc(0, 0, r * 0.74, to, from, true);
          else ctx.arc(-TILE_SIZE * 0.32, 0, r * 0.98, to * 0.94, from * 0.94, true);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      });
    }

    function drawFireCones(camX, camY, now) {
      var reduced = prefersReducedMotion();
      var activeCones = [];
      for (var fc = 0; fc < effects.cones.length; fc++) {
        var cone = effects.cones[fc];
        var rawAge = (now - cone.start) / cone.duration;
        if (rawAge >= 1 || rawAge < 0) continue;
        activeCones.push(cone);

        ctx.save();
        for (var ct = 0; ct < cone.tiles.length; ct++) {
          var tilePos = cone.tiles[ct];
          var dist =
            Math.abs(tilePos.x - cone.originX) + Math.abs(tilePos.y - cone.originY);
          var delay = reduced ? 0 : Math.min(130, Math.max(0, dist - 1) * 26);
          var localDur = Math.max(120, cone.duration - delay);
          var localAge = (now - cone.start - delay) / localDur;
          if (localAge < 0 || localAge >= 1) continue;

          var fade = 1 - localAge;
          var cx = tilePos.x * TILE_SIZE - camX;
          var cy = tilePos.y * TILE_SIZE - camY;
          var tileHash = (tilePos.x * 29 + tilePos.y * 53) & 31;

          // Tile coverage glow so affected tiles are unmistakably clear
          ctx.fillStyle = 'rgba(245, 106, 28, ' + (fade * 0.44).toFixed(2) + ')';
          ctx.fillRect(cx + 2, cy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = 'rgba(255, 198, 88, ' + (fade * 0.55).toFixed(2) + ')';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(cx + 3, cy + 3, TILE_SIZE - 6, TILE_SIZE - 6);

          // Layered flickering flame tongues covering the tile
          var tongues = 3;
          for (var ti = 0; ti < tongues; ti++) {
            var baseX = cx + 11 + ti * 13 + ((tileHash + ti * 7) % 5) - 2;
            var baseY = cy + TILE_SIZE - 6;
            var flickerPhase = reduced ? ti * 1.1 : now * 0.025 + tileHash + ti * 2.1;
            var sway = reduced ? 0 : Math.sin(flickerPhase) * 3.5;
            var height = (22 + ((ti + tileHash) % 2) * 10 + (reduced ? 0 : Math.cos(flickerPhase * 1.3) * 4)) * (0.45 + 0.55 * fade);
            var halfW = 8.5 * (0.55 + 0.45 * fade);

            // Outer orange flame
            ctx.fillStyle = 'rgba(245, 112, 32, ' + (fade * 0.85).toFixed(2) + ')';
            ctx.beginPath();
            ctx.moveTo(baseX, baseY);
            ctx.quadraticCurveTo(baseX - halfW, baseY - height * 0.45, baseX + sway, baseY - height);
            ctx.quadraticCurveTo(baseX + halfW, baseY - height * 0.45, baseX, baseY);
            ctx.closePath();
            ctx.fill();

            // Inner bright gold core
            ctx.fillStyle = 'rgba(255, 224, 112, ' + (fade * 0.82).toFixed(2) + ')';
            ctx.beginPath();
            ctx.moveTo(baseX, baseY - 2);
            ctx.quadraticCurveTo(baseX - halfW * 0.52, baseY - height * 0.36, baseX + sway * 0.6, baseY - height * 0.66);
            ctx.quadraticCurveTo(baseX + halfW * 0.52, baseY - height * 0.36, baseX, baseY - 2);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
      }
      effects.cones = activeCones;
    }

    function drawRootSnaps(camX, camY, now) {
      var activeSnaps = [];
      for (var rs = 0; rs < effects.snaps.length; rs++) {
        var snap = effects.snaps[rs];
        var sAge = (now - snap.start) / snap.duration;
        if (sAge >= 1 || sAge < 0) continue;
        activeSnaps.push(snap);

        var sx = snap.x * TILE_SIZE - camX;
        var sy = snap.y * TILE_SIZE - camY;
        var rise = sAge < 0.28 ? sAge / 0.28 : 1 - (sAge - 0.28) / 0.72 * 0.35;
        var alpha = sAge < 0.5 ? 1 : Math.max(0, 1 - (sAge - 0.5) / 0.5);

        ctx.save();
        ctx.globalAlpha = alpha;
        // Ground crack burst ring
        ctx.strokeStyle = 'rgba(255, 178, 72, ' + (alpha * 0.85).toFixed(2) + ')';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(sx + 3, sy + 3, TILE_SIZE - 6, TILE_SIZE - 6);

        // Thorny roots bursting up from the tile
        var stalks = [
          { bx: 11, tx: 7, h: 34, bend: -5 },
          { bx: 19, tx: 16, h: 42, bend: 4 },
          { bx: 26, tx: 29, h: 40, bend: -4 },
          { bx: 35, tx: 40, h: 32, bend: 5 }
        ];
        ctx.lineCap = 'round';
        for (var st = 0; st < stalks.length; st++) {
          var k = stalks[st];
          var curH = k.h * rise;
          var baseY = sy + TILE_SIZE - 4;
          var tipY = baseY - curH;
          var midX = sx + (k.bx + k.tx) * 0.5 + k.bend * rise;
          var midY = baseY - curH * 0.55;

          ctx.strokeStyle = '#3b2412';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(sx + k.bx, baseY);
          ctx.quadraticCurveTo(midX, midY, sx + k.tx, tipY);
          ctx.stroke();

          ctx.strokeStyle = '#c9883a';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(sx + k.bx, baseY);
          ctx.quadraticCurveTo(midX, midY, sx + k.tx, tipY);
          ctx.stroke();

          // Small thorns
          if (rise > 0.35) {
            ctx.strokeStyle = '#f2c166';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(midX, midY);
            ctx.lineTo(midX + (st % 2 === 0 ? -5 : 5), midY - 4);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      effects.snaps = activeSnaps;
    }

    function drawPickups(camX, camY, playerWorldX, playerWorldY, now) {
      var active = [];
      for (var i = 0; i < effects.pickups.length; i++) {
        var pk = effects.pickups[i];
        var u = (now - pk.start) / pk.duration;
        if (u >= 1 || u < 0) continue;
        active.push(pk);

        var ease = 1 - (1 - u) * (1 - u);
        var wx = pk.fromX + (playerWorldX - pk.fromX) * ease;
        var wy = pk.fromY + (playerWorldY - pk.fromY) * ease - Math.sin(u * Math.PI) * 16;
        var scale = 1 - u * 0.3;

        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - u);
        ctx.translate(wx - camX + 24, wy - camY + 24);
        ctx.scale(scale, scale);
        ctx.translate(-24, -24);
        drawItem(pk.item, 0, 0, now, false);
        ctx.restore();
      }
      effects.pickups = active;
    }

    function drawRings(camX, camY, now) {
      var active = [];
      for (var i = 0; i < effects.rings.length; i++) {
        var r = effects.rings[i];
        var u = (now - r.start) / r.duration;
        if (u >= 1 || u < 0) continue;
        active.push(r);

        var ease = 1 - (1 - u) * (1 - u);
        var alpha = Math.max(0, 1 - u);
        var rx = r.worldX - camX;
        var ry = r.worldY - camY;

        ctx.save();
        if (r.water) {
          var wr = 5 + ease * 13;
          ctx.strokeStyle = 'rgba(176, 232, 240, ' + (alpha * 0.45).toFixed(2) + ')';
          ctx.lineWidth = 1.8 * (1 - u * 0.5);
          ctx.beginPath();
          ctx.ellipse(rx, ry, wr, wr * 0.48, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          continue;
        }
        var radius = prefersReducedMotion() ? 24 : 10 + ease * 36;
        ctx.strokeStyle = 'rgba(255, 215, 96, ' + (alpha * 0.45).toFixed(2) + ')';
        ctx.lineWidth = 6 * (1 - u * 0.5);
        ctx.beginPath();
        ctx.ellipse(rx, ry, radius, radius * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 245, 185, ' + (alpha * 0.9).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rx, ry, radius, radius * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      effects.rings = active;
    }

    function updateAndDrawParticles(camX, camY, now, dt) {
      if (prefersReducedMotion()) {
        effects.particles = [];
        return;
      }
      var active = [];
      for (var i = 0; i < effects.particles.length; i++) {
        var p = effects.particles[i];
        var age = (now - p.start) / p.duration;
        if (age >= 1 || p.start - now > 1000) continue;
        if (age < 0) {
          active.push(p);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        active.push(p);

        var sx = p.x - camX;
        var sy = p.y - camY;
        if (sx < -12 || sx > LOGICAL_W + 12 || sy < -12 || sy > LOGICAL_H + 12) continue;

        var alpha = Math.max(0, 1 - age);
        var sz = Math.max(1, p.size * (1 - age * 0.45));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(sx, sy, sz * 0.55, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'sparkle') {
          ctx.beginPath();
          ctx.moveTo(sx, sy - sz);
          ctx.lineTo(sx + sz * 0.45, sy);
          ctx.lineTo(sx, sy + sz);
          ctx.lineTo(sx - sz * 0.45, sy);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
        }
        ctx.restore();
      }
      effects.particles = active;
    }

    function drawOffscreenArrows(state, camX, camY) {
      var list = state.map.monsters;
      var MapGen = NS.MapGen;
      var margin = 16;

      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.hp <= 0) continue;
        if (!NS.Engine.isMonsterVisible(state, m)) continue;

        var sz = MapGen.getMonsterSize(m);
        var sx = m.x * TILE_SIZE - camX;
        var sy = m.y * TILE_SIZE - camY;
        var sw = sz * TILE_SIZE;
        var sh = sz * TILE_SIZE;

        if (sx + sw > 0 && sx < LOGICAL_W && sy + sh > 0 && sy < LOGICAL_H) {
          continue;
        }

        var cx = LOGICAL_W / 2;
        var cy = LOGICAL_H / 2;
        var tx = sx + sw / 2;
        var ty = sy + sh / 2;
        var dx = tx - cx;
        var dy = ty - cy;
        if (dx === 0 && dy === 0) continue;

        var halfW = LOGICAL_W / 2 - margin;
        var halfH = LOGICAL_H / 2 - margin;
        var scaleX = dx !== 0 ? Math.abs(halfW / dx) : 1e9;
        var scaleY = dy !== 0 ? Math.abs(halfH / dy) : 1e9;
        var scale = Math.min(scaleX, scaleY);
        var ax = cx + dx * scale;
        var ay = cy + dy * scale;
        var angle = Math.atan2(dy, dx);

        var color = lookOf(m.kind)
          ? lookOf(m.kind).arrow
          : m.kind === 'smith'
          ? (NS.Smith && NS.Smith.isSmithCooled(m) ? '#82c4e8' : '#ff7b24')
          : m.isBoss
            ? '#ffad3b'
            : m.kind === 'wraith'
              ? '#9ed5f5'
              : m.kind === 'slinger'
                ? '#f0ba54'
                : m.kind === 'wolf'
                  ? '#dbb079'
                  : m.kind === 'leech'
                    ? '#d96b75'
                    : m.kind === 'toad'
                      ? '#e87ca0'
                      : m.kind === 'wisp'
                        ? '#62e8dc'
                        : m.kind === 'hound'
                          ? '#ff8b3d'
                          : m.kind === 'bounty'
                            ? '#e85a4a'
                            : m.kind === 'cinder'
                              ? '#d2ccc4'
                              : '#7ec2a1';

        ctx.save();
        ctx.translate(Math.round(ax), Math.round(ay));
        ctx.rotate(angle);
        ctx.fillStyle = color;
        ctx.strokeStyle = '#0e0b08';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // `corner`: draw at this spot instead of the view's top right corner
    function drawMinimap(state, camX, camY, playerScreenX, playerScreenY, corner) {
      var map = state.map;
      var MapGen = NS.MapGen;
      var mmW = map.width * MINIMAP_TILE;
      var mmH = map.height * MINIMAP_TILE;
      var pad = 4;
      var boxW = mmW + pad * 2;
      var boxH = mmH + pad * 2;

      var rightX = LOGICAL_W - boxW - 10;
      var topY = 10;

      var underTopRight =
        playerScreenX + TILE_SIZE > rightX - 6 &&
        playerScreenX < rightX + boxW + 6 &&
        playerScreenY + TILE_SIZE > topY - 6 &&
        playerScreenY < topY + boxH + 6;
      var boxX = underTopRight ? 10 : rightX;
      var ox = boxX + pad;
      if (corner) {
        boxX = corner.x;
        topY = corner.y;
        ox = boxX + pad;
      }
      var oy = topY + pad;

      ctx.save();
      ctx.fillStyle = 'rgba(11, 9, 7, 0.8)';
      ctx.fillRect(boxX, topY, boxW, boxH);
      ctx.strokeStyle = '#6c5840';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX + 0.5, topY + 0.5, boxW - 1, boxH - 1);

      var mmAreaId = getAreaId(map, state.floor);
      var isMarshMm = mmAreaId === 'drowned_marsh';
      var isForestMm = mmAreaId === 'ash_forest';
      var roomRow = map.strongroom ? map.strongroom.y : -1;
      for (var y = 0; y < map.height; y++) {
        for (var x = 0; x < map.width; x++) {
          var i = y * map.width + x;
          if (!map.explored[i]) continue;
          var tile = map.tiles[i];
          var vis = state.visible[i] === 1;
          if (y === roomRow && x >= map.strongroom.x && x < map.strongroom.x + NS.Strongroom.WIDTH) {
            ctx.fillStyle = map.strongroom.taken ? '#7d6a48' : '#d9a441';
          } else if (tile === MapGen.TILE.WALL) {
            ctx.fillStyle = isMarshMm
              ? (vis ? '#394c34' : '#222e20')
              : map.office && NS.Office.isPaperWall(state, x, y)
                ? (vis ? '#a07444' : '#6a5236')
              : isForestMm
                ? (vis ? '#4a433d' : '#2b2724')
                : (vis ? '#544a3d' : '#35312c');
          } else if (tile === MapGen.TILE.STAIRS) {
            ctx.fillStyle = '#f5d06b';
          } else if (tile === MapGen.TILE.POST) {
            ctx.fillStyle = vis ? '#d4a66a' : '#876a44';
          } else if (tile === MapGen.TILE.TROUGH) {
            ctx.fillStyle = map.office ? (NS.Office.has(map.office.vats, x, y) ? '#7a2420' : '#8a6a44') : vis ? '#56b4dc' : '#2d627a';
          } else if (tile === MapGen.TILE.WATER) {
            ctx.fillStyle = vis ? '#1f5a6e' : '#13303d';
          } else {
            ctx.fillStyle = isMarshMm
              ? (vis ? '#2a3324' : '#181e18')
              : isForestMm
                ? (vis ? '#332f2b' : '#1f1c1a')
                : (vis ? '#2f281f' : '#1b1a1d');
          }
          ctx.fillRect(ox + x * MINIMAP_TILE, oy + y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
          if (map.grass && map.grass[i] === 1) {
            ctx.fillStyle = vis ? 'rgba(176, 152, 88, 0.52)' : 'rgba(104, 92, 56, 0.35)';
            ctx.fillRect(ox + x * MINIMAP_TILE, oy + y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
          }
          if (map.fire && map.fire[i] > 0) {
            ctx.fillStyle = vis ? '#ff7b24' : 'rgba(210, 96, 32, 0.55)';
            ctx.fillRect(ox + x * MINIMAP_TILE, oy + y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
          }
          if (map.gas && map.gas[i] === 1) {
            ctx.fillStyle = vis ? 'rgba(132, 224, 78, 0.7)' : 'rgba(84, 146, 52, 0.42)';
            ctx.fillRect(ox + x * MINIMAP_TILE, oy + y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
          }
        }
      }

      if (Array.isArray(map.cisterns)) {
        for (var mci = 0; mci < map.cisterns.length; mci++) {
          var mcs = map.cisterns[mci];
          if (!map.explored[mcs.y * map.width + mcs.x]) continue;
          ctx.fillStyle = '#62d6f0';
          ctx.fillRect(ox + mcs.x * MINIMAP_TILE, oy + mcs.y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
        }
      }

      for (var ii = 0; ii < map.items.length; ii++) {
        var it = map.items[ii];
        if (!map.explored[it.y * map.width + it.x]) continue;
        ctx.fillStyle =
          it.type === 'potion'
            ? '#e05860'
            : it.type === 'oil'
              ? '#e5ab3c'
              : it.type === 'bolts'
                ? '#d8c27a'
                : '#70c8de';
        ctx.fillRect(ox + it.x * MINIMAP_TILE + 1, oy + it.y * MINIMAP_TILE + 1, 2, 2);
      }

      NS.Props.list(map).forEach(function (thing) {
        if (thing.used || !map.explored[thing.y * map.width + thing.x]) return;
        ctx.fillStyle = '#f5d06b';
        ctx.fillRect(ox + thing.x * MINIMAP_TILE, oy + thing.y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
      });

      for (var mi = 0; mi < map.monsters.length; mi++) {
        var m = map.monsters[mi];
        if (m.hp <= 0) continue;
        if (!NS.Engine.isMonsterVisible(state, m)) continue;
        var sz = MapGen.getMonsterSize(m);
        ctx.fillStyle = m.isBoss ? '#ffad3b' : '#e85a50';
        ctx.fillRect(
          ox + m.x * MINIMAP_TILE,
          oy + m.y * MINIMAP_TILE,
          sz * MINIMAP_TILE,
          sz * MINIMAP_TILE
        );
      }

      ctx.fillStyle = '#fff9d9';
      ctx.fillRect(
        ox + state.player.x * MINIMAP_TILE,
        oy + state.player.y * MINIMAP_TILE,
        MINIMAP_TILE,
        MINIMAP_TILE
      );

      var vx = ox + Math.round((camX / TILE_SIZE) * MINIMAP_TILE);
      var vy = oy + Math.round((camY / TILE_SIZE) * MINIMAP_TILE);
      var vw = Math.round((LOGICAL_W / TILE_SIZE) * MINIMAP_TILE);
      var vh = Math.round((LOGICAL_H / TILE_SIZE) * MINIMAP_TILE);
      ctx.strokeStyle = 'rgba(240, 205, 135, 0.78)';
      ctx.lineWidth = 1;
      ctx.strokeRect(vx + 0.5, vy + 0.5, vw - 1, vh - 1);

      ctx.restore();
    }

    // The same map on another canvas, `size` screen pixels per map tile
    function drawMapTo(target, state, size) {
      var keep = ctx;
      var scale = size / MINIMAP_TILE;
      ctx = target;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      var view = cameraFor(state, state.player.x * TILE_SIZE, state.player.y * TILE_SIZE);
      drawMinimap(state, view.x, view.y, 0, 0, { x: 0, y: 0 });
      ctx = keep;
    }

    var lastView = null;

    function drawBossBar(state, playerScreenY, lang) {
      var boss = null;
      for (var i = 0; i < state.map.monsters.length; i++) {
        var m = state.map.monsters[i];
        if (m.isBoss && m.hp > 0 && NS.Engine.isMonsterVisible(state, m)) {
          boss = m;
          break;
        }
      }
      if (!boss) return;

      var barW = Math.min(440, LOGICAL_W - 16);
      var barH = 38;
      var x = Math.round((LOGICAL_W - barW) / 2);
      var placeTop = playerScreenY + TILE_SIZE > LOGICAL_H - barH - 22;
      var y = placeTop ? 12 + padTop : LOGICAL_H - barH - 10;

      var bossName = NS.I18n
        ? NS.I18n.resolveMonsterName(lang, boss.kind, boss.bossIndex, boss.name)
        : boss.name;
      var isP2 = boss.phase === 2;
      var isFerryBar = boss.kind === 'ferryman' || boss.kind === 'bailiff'; // both turn green
      var isSmithBar = boss.kind === 'smith';
      var isSmithCooledBar = isSmithBar && NS.Smith && NS.Smith.isSmithCooled(boss);
      var titleText = isSmithBar
        ? bossName + ' — ' + (isSmithCooledBar
            ? t(lang, 'canvas.smith_bar_cooled', { turns: boss.cooledTurns })
            : t(lang, 'canvas.smith_bar_hot'))
        : boss.kind === 'bailiff'
          ? bossName + ' — ' + (boss.wax > 0 ? t(lang, 'canvas.bailiff_bar_waxed', { n: boss.wax }) : t(lang, 'canvas.bailiff_bar_bare')) +
            (NS.Office.intactStacks(state) ? ' · ' + t(lang, 'canvas.bailiff_stacks', { left: NS.Office.intactStacks(state) }) : '')
        : isP2
          ? bossName + ' — ' + t(lang, 'canvas.boss_phase2')
          : bossName;
      var ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));

      ctx.save();
      ctx.fillStyle = 'rgba(15, 11, 8, 0.88)';
      ctx.fillRect(x, y, barW, barH);
      ctx.strokeStyle = isSmithBar
        ? (isSmithCooledBar ? '#7ec8eb' : '#ff8542')
        : isP2
          ? (isFerryBar ? '#52e876' : '#ff8542')
          : '#c99c4e';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 0.5, y + 0.5, barW - 1, barH - 1);

      ctx.font = 'bold 12px ' + CANVAS_FONT;
      ctx.fillStyle = isSmithBar
        ? (isSmithCooledBar ? '#bce8ff' : '#ffc18c')
        : isP2
          ? (isFerryBar ? '#a6ffb8' : '#ffc18c')
          : '#f5ddb0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(titleText, x + 10, y + 12);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#e8d9bd';
      ctx.fillText(boss.hp + ' / ' + boss.maxHp, x + barW - 10, y + 12);

      var trackX = x + 10;
      var trackY = y + 22;
      var trackW = barW - 20;
      var trackH = 10;
      ctx.fillStyle = '#0c0907';
      ctx.fillRect(trackX, trackY, trackW, trackH);
      var bossFillW = Math.round(trackW * ratio);
      ctx.fillStyle = isSmithBar
        ? (isSmithCooledBar ? '#4794c4' : '#e05824')
        : isP2
          ? (isFerryBar ? '#32b85c' : '#e04f26')
          : (isFerryBar ? '#3d8f96' : '#c96f2d');
      ctx.fillRect(trackX, trackY, bossFillW, trackH);
      var bossBurnSpent = NS.Look && NS.Look.monsterBurnSpent ? NS.Look.monsterBurnSpent(boss) : 0;
      if (bossBurnSpent > 0 && bossFillW > 0) {
        var bossSafeHp = Math.max(0, boss.hp - bossBurnSpent);
        var bossSafeW = Math.round(trackW * (bossSafeHp / boss.maxHp));
        if (bossSafeW >= bossFillW) bossSafeW = bossFillW - 1;
        ctx.fillStyle = 'rgba(18, 8, 6, 0.58)';
        ctx.fillRect(trackX + bossSafeW, trackY, bossFillW - bossSafeW, trackH);
        if (bossSafeW > 0) {
          ctx.fillStyle = 'rgba(255, 190, 110, 0.55)';
          ctx.fillRect(trackX + bossSafeW, trackY, 1, trackH);
        }
      }

      ctx.fillStyle = '#ffe599';
      ctx.fillRect(trackX + Math.round(trackW * NS.Curses.getBossPhaseThreshold(state)), trackY, 2, trackH);
      ctx.strokeStyle = '#4c3b29';
      ctx.lineWidth = 1;
      ctx.strokeRect(trackX + 0.5, trackY + 0.5, trackW - 1, trackH - 1);
      ctx.restore();
    }

    // Phones choose their own view size (in map pixels); everything else keeps 864x528
    function setView(w, h, top, bottom, pixels) {
      screenScale = pixels > 0 ? pixels : 0;
      LOGICAL_W = NS.Renderer.LOGICAL_W = w;
      LOGICAL_H = NS.Renderer.LOGICAL_H = h;
      padTop = top || 0;
      padBottom = bottom || 0;
      cam.initialized = false;
      syncBackingStore();
    }

    // Lets the touch layer draw on top of the finished frame
    function drawOver(paint) {
      if (lastView) paint(ctx, lastView, TILE_SIZE);
    }

    // Map tile under a point of the view, as last drawn
    function tileAtPoint(x, y) {
      if (!lastView) return null;
      return { x: Math.floor((x + lastView.camX) / TILE_SIZE), y: Math.floor((y + lastView.camY) / TILE_SIZE) };
    }

    function render(state, now, lang, options) {
      if (!state || !state.map) return;
      now = clock.read(now || (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()));
      lang = lang || 'en';
      options = options || {};
      var showMinimap = options.showMinimap !== false && !state.isTutorial;
      var hintsEnabled = options.hintsEnabled !== false;
      var bossGuide = hintsEnabled && NS.Hints && NS.Hints.getSmithGuide ? NS.Hints.getSmithGuide(state) : null;
      var guideTroughs = !!bossGuide && bossGuide.step === 1;

      houseFloor = state.floor;
      watchPace(now, state.map);
      syncBackingStore();
      var S = getSpritesApi();
      if (S && S.ensureLoaded) S.ensureLoaded();

      var dt = lastFrameTime > 0 ? Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000)) : 0;
      lastFrameTime = now;

      var map = state.map;
      var w = map.width;
      var h = map.height;
      var MapGen = NS.MapGen;
      var stats = NS.Engine.getStats(state.player);
      var useVis = visualsOn();
      var reduced = isReducedMotion();
      var flicker = reduced
        ? 1
        : 0.96 + 0.04 * Math.sin(now * 0.008) + 0.02 * Math.sin(now * 0.021);

      var view = sampleCamera(state, now);
      lastView = view;
      updateMonsterVisuals(state, now);

      var shakeX = 0;
      var shakeY = 0;
      if (effects.shake) {
        var sAge = (now - effects.shake.start) / effects.shake.duration;
        if (sAge >= 1 || effects.shake.start - now > 1000 || reduced) {
          effects.shake = null;
        } else if (sAge >= 0) {
          var decay = (1 - sAge) * effects.shake.mag;
          shakeX = Math.round(Math.sin(now * 0.09) * decay);
          shakeY = Math.round(Math.cos(now * 0.13) * decay);
        }
      }

      var camX = toScreenPixel(view.camX + shakeX);
      var camY = toScreenPixel(view.camY + shakeY);

      var areaId = getAreaId(map, state.floor);
      var isMarsh = areaId === 'drowned_marsh';
      var isForest = areaId === 'ash_forest';
      ctx.fillStyle = isMarsh ? '#0a110d' : isForest ? '#151312' : '#0d0c0a';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      var startCol = Math.max(0, Math.floor(camX / TILE_SIZE));
      var endCol = Math.min(w - 1, Math.floor((camX + LOGICAL_W - 1) / TILE_SIZE));
      var startRow = Math.max(0, Math.floor(camY / TILE_SIZE));
      var endRow = Math.min(h - 1, Math.floor((camY + LOGICAL_H - 1) / TILE_SIZE));

      // Collect visible burning tiles in/near viewport so fire casts light on surrounding ground
      var burningLights = [];
      if (map.fire) {
        var fMinX = Math.max(0, startCol - 2);
        var fMaxX = Math.min(w - 1, endCol + 2);
        var fMinY = Math.max(0, startRow - 2);
        var fMaxY = Math.min(h - 1, endRow + 2);
        for (var fy = fMinY; fy <= fMaxY; fy++) {
          for (var fx = fMinX; fx <= fMaxX; fx++) {
            if (map.fire[fy * w + fx] > 0) {
              burningLights.push({ x: fx, y: fy });
            }
          }
        }
      }

      // 1. Ground in view (mooring posts & water troughs draw ground here and props in Y-sorted pass)
      var DD = getDecorDrawApi();
      var visiblePosts = [];
      var visibleTroughs = [];
      var troughMap = {};
      if (map.troughs) {
        for (var tri = 0; tri < map.troughs.length; tri++) {
          var trObj = map.troughs[tri];
          troughMap[trObj.x + ',' + trObj.y] = trObj;
        }
      }
      var seenTiles = [];
      function tileLight(x, y, i) {
        var minLight = isForest ? 0.36 : isMarsh ? 0.32 : 0.18;
        var light = Math.max(minLight, Math.min(1, (1 - state.distMap[i] / (NS.Themes.getSight(state, stats.visionRadius) + 1.6)) * flicker));
        for (var bl = 0; bl < burningLights.length; bl++) {
          var bd = Math.abs(burningLights[bl].x - x) + Math.abs(burningLights[bl].y - y);
          if (bd <= 2) {
            var fBoost = bd === 0 ? 1 : bd === 1 ? 0.86 : 0.68;
            if (fBoost > light) light = fBoost;
          }
        }
        return light;
      }
      function scanGround(gx, gy, c0, c1, r0, r1, paint, seen, posts, troughs) {
        for (var y = r0; y <= r1; y++) {
          for (var x = c0; x <= c1; x++) {
            var i = y * w + x;
            var vis = state.visible[i] === 1;
            var exp = map.explored[i] === 1;
            if (!vis && !exp) continue;

            var px = x * TILE_SIZE - gx;
            var py = y * TILE_SIZE - gy;
            var tile = map.tiles[i];
            var hash = (x * 73 + y * 37) & 31;

            var light = vis ? tileLight(x, y, i) : 0;
            if (isMarsh || isForest || map.theme === 'flooded') {
              seen.push({ x: x, y: y, i: i, px: px, py: py, light: light, dim: !vis, hash: hash });
            }

            if (tile === MapGen.TILE.POST) {
              posts.push({ x: x, y: y, light: light, exploredOnly: !vis });
            } else if (tile === MapGen.TILE.TROUGH && !map.office) {
              var trRec = troughMap[x + ',' + y];
              troughs.push({
                x: x,
                y: y,
                light: light,
                exploredOnly: !vis,
                refillTurns: trRec ? trRec.refillTurns || 0 : 0
              });
            }
            if (!paint) continue;

            // A paper shelf is a wall to the rules and a piece of furniture to the eye
            var shelf = tile === MapGen.TILE.WALL && !!map.office && NS.Office.isPaperWall(state, x, y);
            if (tile === MapGen.TILE.WALL && !isMarsh && !isForest && !shelf) {
              var below = y + 1 < h ? map.tiles[i + w] : MapGen.TILE.WALL;
              if (!drawPaintedWall(px, py, x, y, light, !vis, below !== MapGen.TILE.WALL, areaId)) {
                drawWall(px, py, light, !vis, hash);
              }
              if (state.isTutorial && NS.Tutorial && NS.Tutorial.findClosedDoorAt(state, x, y)) {
                drawTutorialBarredDoor(px, py, light, !vis);
              }
            } else if (tile === MapGen.TILE.STAIRS) {
              if (!drawPaintedStairs(px, py, light, !vis)) drawStairs(px, py, light, !vis);
            } else if (!isMarsh && !map.theme && tile === MapGen.TILE.WATER) {
              drawDeepWater(px, py, x, y, light, !vis, now);
              ctx.strokeStyle = !vis ? 'rgba(20, 38, 46, 0.5)' : 'rgba(14, 24, 28, 0.65)';
              ctx.lineWidth = 1.5;
              ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
            } else {
              // Marsh water/reeds and Forest grass/trees get plain ground here; their smooth shapes follow below
              var wallAbove = !isMarsh && !isForest && y > 0 && map.tiles[i - w] === MapGen.TILE.WALL && !(map.office && NS.Office.isPaperWall(state, x, y - 1));
              if (!drawPaintedFloor(px, py, x, y, light, !vis, wallAbove, areaId)) {
                if (isMarsh) drawMarshFloor(px, py, light, !vis, hash);
                else if (isForest) drawForestFloor(px, py, light, !vis, hash);
                else drawFloor(px, py, light, !vis, hash);
              }
            }
          }
        }
        if (!paint) return;
        if (isMarsh || map.theme === 'flooded') drawMarshShapes(state, seen, gx, gy, now, !isMarsh);
        if (isForest) drawForestShapes(state, seen, gx, gy, now);
      }

      var layer = isMarsh || isForest || map.theme === 'flooded' ? getGroundLayer() : null;
      var mask = getLightMask(Math.ceil(LOGICAL_W / TILE_SIZE) + 3, Math.ceil(LOGICAL_H / TILE_SIZE) + 3);
      lightMaskOn = !!mask;
      scanGround(camX, camY, startCol, endCol, startRow, endRow, !layer, seenTiles, visiblePosts, visibleTroughs);
      if (layer) {
        // Rounded shores are costly to clip, so this ground is painted once and reused for a moment
        if (
          layer.map !== map ||
          layer.turns !== state.turns ||
          layer.scale !== backingScale ||
          now < layer.time ||
          now - layer.time >= GROUND_REFRESH_MS ||
          Math.abs(camX - layer.camX) > GROUND_MARGIN ||
          Math.abs(camY - layer.camY) > GROUND_MARGIN
        ) {
          layer.map = map;
          layer.turns = state.turns;
          layer.scale = backingScale;
          layer.time = now;
          layer.camX = camX;
          layer.camY = camY;
          var gx = camX - GROUND_MARGIN;
          var gy = camY - GROUND_MARGIN;
          var viewCtx = ctx;
          ctx = layer.ctx;
          try {
            ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
            ctx.clearRect(0, 0, GROUND_W, GROUND_H);
            scanGround(
              gx,
              gy,
              Math.max(0, Math.floor(gx / TILE_SIZE)),
              Math.min(w - 1, Math.floor((gx + GROUND_W - 1) / TILE_SIZE)),
              Math.max(0, Math.floor(gy / TILE_SIZE)),
              Math.min(h - 1, Math.floor((gy + GROUND_H - 1) / TILE_SIZE)),
              true,
              [],
              [],
              []
            );
          } finally {
            ctx = viewCtx;
          }
        }
        // Whole device pixels and no smoothing: an exact copy, and much faster
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          layer.canvas,
          Math.round((layer.camX - camX - GROUND_MARGIN) * backingScale) / backingScale,
          Math.round((layer.camY - camY - GROUND_MARGIN) * backingScale) / backingScale,
          layer.canvas.width / backingScale,
          layer.canvas.height / backingScale
        );
        ctx.imageSmoothingEnabled = true;
      }

      if (mask && !useVis) drawLightMask(mask, state, camX, camY, tileLight, areaId);

      // 1a. Scenery & additive glows (directly after ground & water, under gas, fire, items, warnings, creatures)
      if (DD && DD.drawSceneryAndGlows) {
        DD.drawSceneryAndGlows(ctx, state, startCol, endCol, startRow, endRow, camX, camY, now, {
          reducedMotion: reduced,
          backingScale: backingScale,
          isMarsh: isMarsh,
          areaId: areaId,
          flicker: flicker,
          visionRadius: NS.Themes.getSight(state, stats.visionRadius),
          newLook: useVis
        });
      }
      if (useVis) {
        var grassShapeForVis =
          isForest && map.grass
            ? shapeCache('grass', map, state.visible, function (idx) { return map.grass[idx] === 1; }, 4)
            : null;
        var litOk = visualLayer.ground(ctx, {
          state: state,
          camX: camX,
          camY: camY,
          now: now,
          areaId: areaId,
          effects: effects,
          fires: burningLights,
          playerX: view.playerWorldX,
          playerY: view.playerWorldY,
          visionRadius: NS.Themes.getSight(state, stats.visionRadius),
          reduced: reduced,
          lightMode: isLightMode(),
          viewW: LOGICAL_W,
          viewH: LOGICAL_H,
          seenTiles: seenTiles,
          grassShape: grassShapeForVis
        });
        if (!litOk && mask) drawLightMask(mask, state, camX, camY, tileLight, areaId);
      }

      // 1b. Bog gas clouds (marsh) & burning ground / catching edges / ash piles (forest)
      drawBogGas(state, seenTiles, camX, camY, now);
      if (isForest) drawForestFireAndAshPiles(state, seenTiles, camX, camY, now);

      drawStrongroom(state, camX, camY);
      NS.PropsDraw.drawGround(ctx, state, camX, camY, now, backingScale);

      // 2. Items in view
      for (var ii = 0; ii < map.items.length; ii++) {
        var it = map.items[ii];
        if (it.x < startCol || it.x > endCol || it.y < startRow || it.y > endRow) continue;
        var itIdx = it.y * w + it.x;
        var ix = it.x * TILE_SIZE - camX;
        var iy = it.y * TILE_SIZE - camY;
        if (state.visible[itIdx]) {
          drawItem(it, ix, iy, now, true);
        } else if (map.explored[itIdx]) {
          ctx.save();
          ctx.globalAlpha = 0.38;
          drawItem(it, ix, iy, now, false);
          ctx.restore();
        }
      }

      // 3. Pending boss root warning floor fills & slinger aim lines (under entities)
      for (var rt = 0; rt < state.pendingRoots.length; rt++) {
        var trap = state.pendingRoots[rt];
        var trapTiles = trap.tiles && trap.tiles.length > 0 ? trap.tiles : [{ x: trap.x, y: trap.y }];
        for (var tt = 0; tt < trapTiles.length; tt++) {
          var trt = trapTiles[tt];
          if (trt.x < startCol - 1 || trt.x > endCol + 1 || trt.y < startRow - 1 || trt.y > endRow + 1) continue;
          drawRootWarningUnder(
            trt.x * TILE_SIZE - camX,
            trt.y * TILE_SIZE - camY,
            trap.turnsRemaining,
            now
          );
        }
      }
      drawSlingerAimLines(state, camX, camY, now);
      drawWispBurstWarningsUnder(state, startCol, endCol, startRow, endRow, camX, camY, now);
      drawFloodWarningsUnder(state, startCol, endCol, startRow, endRow, camX, camY, now);

      // 3b. Tutorial soft pulsing marker & door-open flash
      drawTutorialMarker(state, camX, camY, now);
      drawDoorFlashes(camX, camY, now);

      // 4. Fire cone, gas blast, flood splash, wisp burst & smith slam animations
      drawFireCones(camX, camY, now);
      drawGasBlasts(camX, camY, now);
      drawFloodSplashes(camX, camY, now);
      drawWispBursts(camX, camY, now);
      drawSlamBursts(camX, camY, now);

      // 5. Level-up golden rings (under hunter feet)
      drawRings(camX, camY, now);

      // 6. Y-sorted entities: corpses, living visible monsters, and hunter
      var renderables = [];
      var activeCorpses = [];
      for (var ci = 0; ci < effects.corpses.length; ci++) {
        var cp = effects.corpses[ci];
        var cAge = (now - cp.start) / cp.duration;
        if (cAge >= 1 || cp.start - now > 1000) continue;
        activeCorpses.push(cp);
        renderables.push({
          type: 'corpse',
          id: cp.id,
          sortKey: 'c_' + cp.id,
          layerBias: -1,
          monster: cp,
          corpse: cp,
          visual: null,
          size: cp.size,
          worldX: cp.worldX,
          worldY: cp.worldY,
          facing: cp.facing,
          footX: cp.worldX + cp.size * TILE_SIZE * 0.5,
          footY: cp.worldY + cp.size * TILE_SIZE - FOOT_OFFSET_Y
        });
      }
      effects.corpses = activeCorpses;

      for (var mi = 0; mi < map.monsters.length; mi++) {
        var m = map.monsters[mi];
        if (m.hp <= 0) continue;
        if (!NS.Engine.isMonsterVisible(state, m)) continue;
        var sz = MapGen.getMonsterSize(m);
        var mv = monsterVisuals[m.id];
        var mwx = mv ? mv.worldX : m.x * TILE_SIZE;
        var mwy = mv ? mv.worldY : m.y * TILE_SIZE;
        if (
          mwx + sz * TILE_SIZE < camX - TILE_SIZE ||
          mwx > camX + LOGICAL_W + TILE_SIZE ||
          mwy + sz * TILE_SIZE < camY - TILE_SIZE ||
          mwy > camY + LOGICAL_H + TILE_SIZE
        ) {
          continue;
        }
        renderables.push({
          type: 'monster',
          id: m.id,
          sortKey: 'm_' + m.id,
          layerBias: 0,
          monster: m,
          corpse: null,
          visual: mv,
          size: sz,
          worldX: mwx,
          worldY: mwy,
          facing: mv ? mv.facing : 1,
          footX: mwx + sz * TILE_SIZE * 0.5,
          footY: mwy + sz * TILE_SIZE - FOOT_OFFSET_Y
        });
      }

      for (var pvi = 0; pvi < visiblePosts.length; pvi++) {
        var vp = visiblePosts[pvi];
        renderables.push({
          type: 'post',
          id: 'post_' + vp.x + '_' + vp.y,
          sortKey: 'z_post_' + vp.y + '_' + vp.x,
          layerBias: -0.5,
          post: vp,
          footX: vp.x * TILE_SIZE + TILE_SIZE * 0.5,
          footY: (vp.y + 1) * TILE_SIZE - FOOT_OFFSET_Y
        });
      }
      for (var tvi = 0; tvi < visibleTroughs.length; tvi++) {
        var vt = visibleTroughs[tvi];
        renderables.push({
          type: 'trough',
          id: 'trough_' + vt.x + '_' + vt.y,
          sortKey: 'z_trough_' + vt.y + '_' + vt.x,
          layerBias: -0.5,
          trough: vt,
          footX: vt.x * TILE_SIZE + TILE_SIZE * 0.5,
          footY: (vt.y + 1) * TILE_SIZE - FOOT_OFFSET_Y
        });
      }

      NS.PropsDraw.listStanding(state).forEach(function (thing) {
        renderables.push({
          type: 'prop',
          id: 'prop_' + thing.x + '_' + thing.y,
          sortKey: 'z_prop_' + thing.y + '_' + thing.x,
          layerBias: -0.5,
          thing: thing,
          footX: thing.x * TILE_SIZE + TILE_SIZE * 0.5,
          footY: (thing.y + 1) * TILE_SIZE - FOOT_OFFSET_Y
        });
      });

      var playerScreenX = Math.round(view.playerWorldX - camX);
      var playerScreenY = Math.round(view.playerWorldY - camY);
      renderables.push({
        type: 'player',
        id: 'player',
        sortKey: 'p_player',
        layerBias: 1,
        footX: view.playerWorldX + TILE_SIZE * 0.5,
        footY: view.playerWorldY + TILE_SIZE - FOOT_OFFSET_Y
      });

      var sorted = S && S.sortRenderables ? S.sortRenderables(renderables) : renderables;
      var spriteRenderedIds = {};
      var playerUsedSprite = false;
      var monsterOverlays = [];
      var playerOverlay = null;

      for (var ri = 0; ri < sorted.length; ri++) {
        var ent = sorted[ri];
        if (ent.type === 'post') {
          drawMooringPost(
            ent.post.x * TILE_SIZE - camX,
            ent.post.y * TILE_SIZE - camY,
            ent.post.light,
            ent.post.exploredOnly
          );
        } else if (ent.type === 'prop') {
          var shown = NS.PropsDraw.drawStanding(ctx, state, ent.thing, camX, camY, now, backingScale, reduced);
          if (shown) drawItem({ type: 'gear', gearId: shown.gearId, glyph: '?', x: 0, y: 0 }, shown.x, shown.y, now, false);
        } else if (ent.type === 'trough') {
          drawWaterTrough(
            ent.trough.x * TILE_SIZE - camX,
            ent.trough.y * TILE_SIZE - camY,
            ent.trough.light,
            ent.trough.exploredOnly,
            ent.trough.refillTurns,
            now
          );
          if (guideTroughs && !(ent.trough.refillTurns > 0) && !ent.trough.exploredOnly) {
            // Boss guide step 1: show which troughs are full
            var gPulse = reduced ? 0.8 : 0.6 + 0.4 * Math.sin(now * 0.006);
            ctx.save();
            ctx.strokeStyle = 'rgba(126, 212, 255, ' + gPulse.toFixed(2) + ')';
            ctx.lineWidth = 3;
            ctx.strokeRect(ent.trough.x * TILE_SIZE - camX + 2, ent.trough.y * TILE_SIZE - camY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            ctx.restore();
          }
        } else if (useVis && ent.type === 'corpse' && now >= ent.corpse.start && visualLayer.drawAshDeath(ctx, ent, camX, camY, now, backingScale)) {
          spriteRenderedIds[ent.id] = true;
        } else if (ent.type === 'player') {
          if (useVis) visualLayer.castShadow(ctx, ent.footX, ent.footY, camX, camY, 1);
          playerOverlay = drawPlayerEntity(
            state,
            view.playerWorldX - camX,
            view.playerWorldY - camY,
            now,
            lang
          );
          playerUsedSprite = playerOverlay.usedSprite;
        } else {
          if (ent.type === 'monster' && ent.monster.elite) drawEliteRing(ent.footX - camX, ent.footY - camY, ent.monster.elite);
          if (useVis && ent.type === 'monster') visualLayer.castShadow(ctx, ent.footX, ent.footY, camX, camY, ent.size);
          var mInfo = drawMonsterEntity(ent, camX, camY, now, state);
          if (mInfo.usedSprite) {
            spriteRenderedIds[ent.id] = true;
          }
          if (ent.type === 'monster') {
            monsterOverlays.push({ monster: ent.monster, info: mInfo });
          }
        }
      }

      // 7. Stuck chains, bell waves/ripples, root snap bursts & flying projectiles
      drawFerrymanStuckChains(state, camX, camY);
      drawBellEffectsAndWarnings(state, startCol, endCol, startRow, endRow, camX, camY, now, lang);
      drawRootSnaps(camX, camY, now);
      drawSlashes(camX, camY, now);
      drawProjectiles(camX, camY, now);

      // 8. Flying picked-up items
      drawPickups(camX, camY, view.playerWorldX, view.playerWorldY, now);

      // 9. Particles (ash, embers, dust, sparks, sparkles)
      updateAndDrawParticles(camX, camY, now, dt);
      if (useVis) visualLayer.air(ctx, camX, camY, now);
      drawSwipes(camX, camY, spriteRenderedIds, view.playerWorldX - camX, view.playerWorldY - camY, now);

      // 10. Fallback square hit flashes (ONLY for entities drawn without sprites!)
      var activeFlashes = [];
      for (var fl = 0; fl < effects.flashes.length; fl++) {
        var flash = effects.flashes[fl];
        var fAge = (now - flash.start) / flash.duration;
        if (fAge >= 1 || flash.start - now > 1000) continue;
        activeFlashes.push(flash);
        if (fAge < 0) continue;

        var handledBySprite =
          (flash.isPlayer && playerUsedSprite) ||
          (flash.entityId && spriteRenderedIds[flash.entityId]);
        if (handledBySprite) continue;

        var fSz = (flash.size || 1) * TILE_SIZE;
        ctx.save();
        ctx.globalAlpha = (1 - fAge) * 0.58;
        ctx.fillStyle = flash.color;
        ctx.fillRect(flash.x * TILE_SIZE - camX, flash.y * TILE_SIZE - camY, fSz, fSz);
        ctx.restore();
      }
      effects.flashes = activeFlashes;

      // 11. Unobstructed entity HUD pass: HP bars at feet, small badges above head, state tags
      var reducedHud = reduced;
      // Before the monsters' tags, so every warning, aim mark and look bracket stays on top
      drawPlayerBar(state, view.playerWorldX - camX, view.playerWorldY - camY);
      NS.PropsDraw.getTags(state, lang).forEach(function (tag) {
        var tagX = tag.x * TILE_SIZE + TILE_SIZE * 0.5 - camX;
        var tagY = tag.y * TILE_SIZE - camY;
        drawStateTag(tagX, tagY - 8, tagY + TILE_SIZE, tag.text, tag.bg, tag.fg);
      });
      for (var mo = 0; mo < monsterOverlays.length; mo++) {
        var mObj = monsterOverlays[mo].monster;
        var inf = monsterOverlays[mo].info;

        // Clear small status markers on burning / pinned monsters (respects reduced motion)
        if ((mObj.pinnedTurns || 0) > 0) {
          var pinSpan = mObj.isBoss ? 22 : 13;
          var pyBase = inf.footY - 2;
          ctx.save();
          ctx.strokeStyle = '#141a21';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(inf.footX - pinSpan, pyBase - 5);
          ctx.lineTo(inf.footX + pinSpan, pyBase + 2);
          ctx.moveTo(inf.footX + pinSpan, pyBase - 5);
          ctx.lineTo(inf.footX - pinSpan, pyBase + 2);
          ctx.stroke();
          ctx.strokeStyle = '#a9d5f2';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(inf.footX - pinSpan, pyBase - 5);
          ctx.lineTo(inf.footX + pinSpan, pyBase + 2);
          ctx.moveTo(inf.footX + pinSpan, pyBase - 5);
          ctx.lineTo(inf.footX - pinSpan, pyBase + 2);
          ctx.stroke();
          ctx.restore();
        }

        if ((mObj.burnTurns || 0) > 0) {
          var flX = inf.footX + (mObj.isBoss ? 24 : 13);
          var flY = inf.footY - (mObj.isBoss ? 28 : 16);
          var flScale = reducedHud ? 1 : 0.88 + 0.16 * Math.sin(now * 0.018 + mo);
          ctx.save();
          ctx.translate(flX, flY);
          ctx.scale(flScale, flScale);
          ctx.fillStyle = '#ff6b1a';
          ctx.beginPath();
          ctx.moveTo(0, -9);
          ctx.quadraticCurveTo(6, -2, 0, 5);
          ctx.quadraticCurveTo(-6, -2, 0, -9);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffe585';
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.quadraticCurveTo(3, -1, 0, 3);
          ctx.quadraticCurveTo(-3, -1, 0, -5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        if ((mObj.emberMarkTurns || 0) > 0) {
          var emX = inf.footX - (mObj.isBoss ? 24 : 13);
          var emY = inf.footY - (mObj.isBoss ? 28 : 16);
          var emScale = reducedHud ? 1 : 0.9 + 0.14 * Math.sin(now * 0.014 + mo * 1.7);
          ctx.save();
          ctx.translate(emX, emY);
          ctx.scale(emScale, emScale);
          ctx.fillStyle = '#3b1206';
          ctx.strokeStyle = '#ff7d24';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(6, 0);
          ctx.lineTo(0, 7);
          ctx.lineTo(-6, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffe48f';
          ctx.beginPath();
          ctx.moveTo(0, -3.5);
          ctx.lineTo(3, 0);
          ctx.lineTo(0, 3.5);
          ctx.lineTo(-3, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Health bar at feet for wounded or burning non-boss monsters (always on top of sprites)
        var monBurnSpent = !mObj.isBoss && NS.Look && NS.Look.monsterBurnSpent ? NS.Look.monsterBurnSpent(mObj) : 0;
        if (!mObj.isBoss && (mObj.hp < mObj.maxHp || monBurnSpent > 0)) {
          var hpRatio = Math.max(0, mObj.hp / mObj.maxHp);
          var barW = TILE_SIZE - 12;
          var bx = Math.round(inf.footX - barW / 2);
          var by = Math.round(inf.footY + 1);
          var fillW = Math.round(barW * hpRatio);
          ctx.fillStyle = '#140f0c';
          ctx.fillRect(bx, by, barW, 4);
          ctx.fillStyle = '#d65047';
          ctx.fillRect(bx, by, fillW, 4);
          if (monBurnSpent > 0 && fillW > 0) {
            var monSafeHp = Math.max(0, mObj.hp - monBurnSpent);
            var monSafeW = Math.round(barW * (monSafeHp / mObj.maxHp));
            if (monSafeW >= fillW) monSafeW = fillW - 1;
            ctx.fillStyle = '#5c1c15';
            ctx.fillRect(bx + monSafeW, by, fillW - monSafeW, 4);
            if (monSafeW > 0) {
              ctx.fillStyle = 'rgba(255, 186, 102, 0.55)';
              ctx.fillRect(bx + monSafeW, by, 1, 4);
            }
          }
        }

        // Small letter badge above the head so it doesn't cover the art
        var smithCooledHud = mObj.kind === 'smith' && NS.Smith && NS.Smith.isSmithCooled(mObj);
        var look = lookOf(mObj.kind);
        var badgeChar = look
          ? NS.Content.MONSTERS[mObj.kind].glyph
          : mObj.kind === 'ferryman'
          ? 'N'
          : mObj.kind === 'smith'
            ? 'M'
            : mObj.isBoss
              ? 'B'
              : mObj.kind === 'drowned'
                ? 'D'
                : mObj.kind === 'wolf'
                  ? 'W'
                  : mObj.kind === 'slinger'
                    ? 'S'
                    : mObj.kind === 'leech'
                      ? 'L'
                      : mObj.kind === 'toad'
                        ? 'T'
                        : mObj.kind === 'wisp'
                          ? 'F'
                          : mObj.kind === 'hound'
                            ? 'H'
                            : mObj.kind === 'bounty'
                              ? 'U'
                              : mObj.kind === 'cinder'
                                ? 'G'
                                : 'R';
        var badgeBg = look
          ? look.bg
          : mObj.kind === 'ferryman'
          ? '#112e30'
          : mObj.kind === 'smith'
            ? (smithCooledHud ? '#162d3d' : '#4a1b0c')
            : mObj.isBoss
              ? '#331c10'
              : mObj.kind === 'drowned'
                ? '#1a2822'
                : mObj.kind === 'wolf'
                  ? '#261e16'
                  : mObj.kind === 'slinger'
                    ? '#2d210f'
                    : mObj.kind === 'leech'
                      ? '#38151a'
                      : mObj.kind === 'toad'
                        ? '#381728'
                        : mObj.kind === 'wisp'
                          ? '#103236'
                          : mObj.kind === 'hound'
                            ? '#3d1c0c'
                            : mObj.kind === 'bounty'
                              ? '#381818'
                              : mObj.kind === 'cinder'
                                ? '#2b2826'
                                : '#152530';
        var badgeFg = look
          ? look.fg
          : mObj.kind === 'ferryman'
          ? '#9ef5b4'
          : mObj.kind === 'smith'
            ? (smithCooledHud ? '#9edcff' : '#ffcf70')
            : mObj.isBoss
              ? '#ffe08a'
              : mObj.kind === 'drowned'
                ? '#cde6d8'
                : mObj.kind === 'wolf'
                  ? '#f2dec0'
                  : mObj.kind === 'slinger'
                    ? '#ffd978'
                    : mObj.kind === 'leech'
                      ? '#ffb3ba'
                      : mObj.kind === 'toad'
                        ? '#ffb0cd'
                        : mObj.kind === 'wisp'
                          ? '#8ffcf2'
                          : mObj.kind === 'hound'
                            ? '#ffb36b'
                            : mObj.kind === 'bounty'
                              ? '#ffad9e'
                              : mObj.kind === 'cinder'
                                ? '#ede6dd'
                                : '#d4f0ff';
        var badgeTop = drawHeadBadge(inf.footX, inf.headTopY, badgeChar, badgeBg, badgeFg);

        if (mObj.elite) drawEliteCrown(inf.footX - 17, badgeTop + 7, mObj.elite);

        // Wrong-sword key cap hint beside letter badge (never covers badge, HP bar, or warnings)
        if (NS.Hints && NS.Hints.getEnemySwordHint) {
          var swordHint = NS.Hints.getEnemySwordHint(state, mObj, hintsEnabled);
          if (swordHint) {
            drawSwordKeyBadge(inf.footX + 8, badgeTop, options.swordMarks ? options.swordMarks[swordHint.blade] : swordHint.key, swordHint.blade);
          }
        }

        // State tags above the badge
        var tagTop = badgeTop;
        if (mObj.kind === 'smith') {
          if ((mObj.stunTurns || 0) > 0) {
            drawStateTag(
              inf.footX,
              tagTop,
              inf.bottomY,
              t(lang, 'canvas.stunned', { turns: mObj.stunTurns }),
              '#173347',
              '#b3e6ff'
            );
            tagTop -= 17;
          }
          if (smithCooledHud) {
            drawStateTag(
              inf.footX,
              tagTop,
              inf.bottomY,
              t(lang, 'canvas.cooled', { turns: mObj.cooledTurns }),
              '#142d3e',
              '#9edcff'
            );
            tagTop -= 17;
          } else if (mObj.aim) {
            drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.shackle_aim'), '#3d2810', '#ffe0a3');
            tagTop -= 17;
          } else {
            drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.hot'), '#4a1b0c', '#ffbd66');
            tagTop -= 17;
          }
        } else if (mObj.kind === 'ferryman' && (mObj.stuckTurns || 0) > 0) {
          drawStateTag(
            inf.footX,
            tagTop,
            inf.bottomY,
            t(lang, 'canvas.stuck_turns', { turns: mObj.stuckTurns }),
            '#183d20',
            '#a6ffad'
          );
          tagTop -= 17;
        } else if (mObj.kind === 'ferryman' && mObj.aim) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.hook_aim'), '#142f42', '#a8e2ff');
          tagTop -= 17;
        } else if (mObj.kind === 'copyist' && mObj.order) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.sealing'), '#52180c', '#ffd98a');
          tagTop -= 17;
        } else if (mObj.kind === 'bailiff' && mObj.aim) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.subpoena'), '#3d2810', '#ffe0a3');
          tagTop -= 17;
        } else if (mObj.wax > 0) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.wax', { n: mObj.wax }), '#1a0f12', '#ff9a8a');
          tagTop -= 17;
        } else if (mObj.kind === 'captain' && mObj.order) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.order_' + mObj.order), '#52180c', '#ffd98a');
          tagTop -= 17;
        } else if (mObj.reaching) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.reaching'), '#523008', '#ffe169');
          tagTop -= 17;
        } else if (mObj.kind === 'bounty' && mObj.aim) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.bounty_aim'), '#52180c', '#ffaa66');
          tagTop -= 17;
        } else if (mObj.kind === 'bounty' && mObj.reloading) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.reloading'), '#2b241d', '#dfd1bd');
          tagTop -= 17;
        } else if (mObj.kind === 'leech' && mObj.latched) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.latched'), '#59141c', '#ffb5bd');
          tagTop -= 17;
        } else if (mObj.kind === 'toad' && mObj.aim) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.tongue'), '#57152e', '#ffadc9');
          tagTop -= 17;
        } else if (mObj.kind === 'slinger' && mObj.aim) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, '!', '#523008', '#ffe169');
          tagTop -= 17;
        } else if (mObj.kind === 'drowned' && mObj.energy >= 50) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.ready'), '#2a1d14', '#f2bf66');
          tagTop -= 17;
        } else if (mObj.kind === 'wolf' && mObj.fleeing) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.flee'), '#3d2a12', '#ffd166');
          tagTop -= 17;
        } else if (mObj.kind === 'wraith' && mObj.intangibleTurns > 0) {
          drawStateTag(inf.footX, tagTop, inf.bottomY, t(lang, 'canvas.mist'), '#132a38', '#bfe6ff');
          tagTop -= 17;
        }

        // Burn, Pin & Ember Mark status tags
        var isBurning = (mObj.burnTurns || 0) > 0;
        var isPinned = (mObj.pinnedTurns || 0) > 0;
        var isMarked = (mObj.emberMarkTurns || 0) > 0;
        if (isBurning && isPinned) {
          var combined =
            t(lang, 'canvas.burn_turns', { turns: mObj.burnTurns }) +
            ' · ' +
            t(lang, 'canvas.pin_turns', { turns: mObj.pinnedTurns });
          drawStateTag(inf.footX, tagTop, inf.bottomY, combined, '#451d0d', '#ffd480');
          tagTop -= 17;
        } else if (isBurning) {
          drawStateTag(
            inf.footX,
            tagTop,
            inf.bottomY,
            t(lang, 'canvas.burn_turns', { turns: mObj.burnTurns }),
            '#4a1c0a',
            '#ffad4d'
          );
          tagTop -= 17;
        } else if (isPinned) {
          drawStateTag(
            inf.footX,
            tagTop,
            inf.bottomY,
            t(lang, 'canvas.pin_turns', { turns: mObj.pinnedTurns }),
            '#1d2a38',
            '#c5e2f7'
          );
          tagTop -= 17;
        }
        if (isMarked) {
          drawStateTag(
            inf.footX,
            tagTop,
            inf.bottomY,
            t(lang, 'canvas.mark_turns', { turns: mObj.emberMarkTurns }),
            '#4a1f08',
            '#ffd87a'
          );
        }
      }

      if (playerOverlay && playerOverlay.rootedTurns > 0) {
        drawStateTag(
          playerOverlay.footX,
          playerOverlay.headTopY,
          playerOverlay.bottomY,
          t(lang, 'canvas.root_turns', { turns: playerOverlay.rootedTurns }),
          '#3b240e',
          '#ffd26e'
        );
      } else if (playerOverlay && NS.MarshRules && NS.MarshRules.hasLatchedLeech(state)) {
        drawStateTag(
          playerOverlay.footX,
          playerOverlay.headTopY,
          playerOverlay.bottomY,
          t(lang, 'canvas.latched'),
          '#59141c',
          '#ffb5bd'
        );
      }

      // 12. Root & wisp burst warning borders, countdown numerals, and tags ON TOP
      for (var rto = 0; rto < state.pendingRoots.length; rto++) {
        var trapO = state.pendingRoots[rto];
        var trapTilesO = trapO.tiles && trapO.tiles.length > 0 ? trapO.tiles : [{ x: trapO.x, y: trapO.y }];
        for (var tto = 0; tto < trapTilesO.length; tto++) {
          var trtO = trapTilesO[tto];
          if (trtO.x < startCol - 1 || trtO.x > endCol + 1 || trtO.y < startRow - 1 || trtO.y > endRow + 1) continue;
          var isCenter = trtO.x === trapO.x && trtO.y === trapO.y;
          drawRootWarningOver(
            trtO.x * TILE_SIZE - camX,
            trtO.y * TILE_SIZE - camY,
            trapO.turnsRemaining,
            lang,
            isCenter
          );
        }
      }
      drawWispBurstWarningsOver(state, startCol, endCol, startRow, endRow, camX, camY, lang);
      drawFloodWarningsOver(state, startCol, endCol, startRow, endRow, camX, camY, lang);

      // 13. Ambient dusk/torchlight vignette (classic mode only) & drifting forest embers
      if (!useVis) {
        var plx = playerScreenX + TILE_SIZE / 2;
        var ply = playerScreenY + TILE_SIZE / 2;
        var glowRadius = (NS.Themes.getSight(state, stats.visionRadius) + 1.5) * TILE_SIZE;
        var grad = ctx.createRadialGradient(plx, ply, TILE_SIZE * 0.4, plx, ply, glowRadius);
        if (isMarsh) {
          grad.addColorStop(0, 'rgba(185, 232, 155, 0.11)');
          grad.addColorStop(0.65, 'rgba(95, 165, 110, 0.045)');
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        } else if (isForest) {
          grad.addColorStop(0, 'rgba(242, 204, 154, 0.095)');
          grad.addColorStop(0.65, 'rgba(176, 146, 122, 0.04)');
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        } else {
          grad.addColorStop(0, 'rgba(255, 200, 110, 0.09)');
          grad.addColorStop(0.65, 'rgba(220, 145, 55, 0.035)');
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }
      if (isForest) {
        drawForestDuskEmbers(state, camX, camY, now);
      }

      // 13b. The monster being looked at, then whoever the aimed shots would hit
      var looked = options.lookId && NS.Look ? NS.Look.findVisible(state, options.lookId) : null;
      if (looked) {
        drawCornerMarks(
          looked.x * TILE_SIZE - camX,
          looked.y * TILE_SIZE - camY,
          NS.MapGen.getMonsterSize(looked) * TILE_SIZE,
          '#e8dcc4'
        );
      }
      drawAimVictims(state, camX, camY, lang);

      // 14. Floating damage numbers & status popups
      var activeFloats = [];
      for (var ft = 0; ft < effects.floats.length; ft++) {
        var flt = effects.floats[ft];
        var tAge = (now - flt.start) / flt.duration;
        if (tAge >= 1 || flt.start - now > 1000) continue;
        activeFloats.push(flt);
        if (tAge < 0) continue;
        var label = resolveFloatText(flt, lang);
        if (useVis && visualLayer.drawNumber(ctx, flt, label, now, camX, camY, CANVAS_FONT, LOGICAL_W, LOGICAL_H, state)) continue;
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1 - tAge) * 1.45);
        var big = flt.kind === 'monster_hit' || flt.kind === 'player_hit' ? Math.max(0, Math.min(9, (flt.amount - 8) * 0.6)) : 0;
        ctx.font = 'bold ' + Math.round(15 + big) + 'px ' + CANVAS_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var halfTextW = Math.ceil(ctx.measureText(label).width / 2);
        var fx = Math.round(flt.x * TILE_SIZE - camX + TILE_SIZE / 2);
        var fy = Math.round(flt.y * TILE_SIZE - camY - tAge * 26 + 10);
        fx = Math.max(halfTextW + 8, Math.min(LOGICAL_W - halfTextW - 8, fx));
        fy = Math.max(16, Math.min(LOGICAL_H - 12, fy));
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(12, 9, 7, 0.88)';
        ctx.strokeText(label, fx, fy + 0.5);
        ctx.fillStyle = flt.color;
        ctx.fillText(label, fx, fy);
        ctx.restore();
      }
      effects.floats = activeFloats;
      drawStreak(now, lang);

      // 15. Off-screen danger arrows
      drawOffscreenArrows(state, camX, camY);

      // 16. Boss health bar
      drawBossBar(state, playerScreenY, lang);

      // 17. Minimap overlay
      if (showMinimap) {
        drawMinimap(state, view.camX, view.camY, playerScreenX, playerScreenY);
      }
    }

    return {
      render: render,
      tileAtPoint: tileAtPoint,
      spawnEvents: spawnEvents,
      clearEffects: clearEffects,
      snapCamera: snapCamera,
      setView: setView,
      setVisuals: setVisuals,
      getVisuals: getVisuals,
      drawMapTo: drawMapTo,
      drawOver: drawOver
    };
  }

  var ELITE_MARKER_SHAPES = {
    armored: { color: '#b8d0e6', shape: 'shield', ring: 'double', mark: '◈' },
    hasted: { color: '#ffe14d', shape: 'bolt', ring: 'dashed', mark: '»' },
    smoldering: { color: '#ff7a2e', shape: 'flame', ring: 'spiked', mark: '▲' },
    leeching: { color: '#f05ad0', shape: 'drop', ring: 'concentric', mark: '♦' }
  };

  NS.Renderer = {
    LOGICAL_W: LOGICAL_W,
    LOGICAL_H: LOGICAL_H,
    TILE_SIZE: TILE_SIZE,
    MINIMAP_TILE: MINIMAP_TILE,
    ELITE_MARKERS: ELITE_MARKER_SHAPES,
    computeCamera: computeCamera,
    createRenderer: createRenderer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Renderer;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
