(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  var MAX_PARTICLES = 150;
  var MOVE_MS = {
    hunter: 120,
    drowned: 130,
    wolf: 90,
    wraith: 120,
    slinger: 115,
    boss: 145,
    ferryman: 145,
    leech: 95,
    toad: 135,
    wisp: 110,
    hound: 92,
    bounty: 115,
    cinder: 120,
    smith: 145
  };
  var ATTACK_MS = 180;
  var SHOOT_MS = 220;
  var HURT_MS = 200;
  var DEATH_MS = {
    normal: 350,
    boss: 900
  };
  var CAST_MS = 260;

  var HUNTER_OVERLAYS_BEFORE_SWORD = [
    'bog_boots',
    'waders',
    'boarhide_vest',
    'ash_cloak',
    'bog_lantern',
    'silver_medallion',
    'salt_charm',
    'beaked_mask'
  ];
  var HUNTER_OVERLAYS_AFTER_SWORD = [
    'whetstone_gloves'
  ];

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function computeBackingScale(dpr) {
    var ratio = typeof dpr === 'number' && isFinite(dpr) && dpr > 0 ? dpr : 1;
    return clamp(Math.ceil(ratio * 1.5), 2, 3);
  }

  function hashString(str) {
    var s = String(str || '');
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  function getSpriteData() {
    return NS.SpriteData && typeof NS.SpriteData === 'object' ? NS.SpriteData : null;
  }

  function getSpriteEntry(name, spriteData) {
    var data = spriteData || getSpriteData();
    if (!data || !data.sprites || !name) return null;
    var entry = data.sprites[name];
    if (!entry || !entry.file || !(entry.w > 0) || !(entry.h > 0)) return null;
    return entry;
  }

  function getSpriteUrl(name, spriteData) {
    var data = spriteData || getSpriteData();
    var entry = getSpriteEntry(name, data);
    if (!entry) return null;
    var base = typeof data.base === 'string' ? data.base : 'assets/sprites/';
    var ver = data.version !== undefined && data.version !== null ? '?v=' + data.version : '';
    return base + entry.file + ver;
  }

  // --- Image loader & pre-scaled offscreen canvas cache ---
  var loadRecords = {};
  var scaledCache = {};
  var loaderStarted = false;
  var scratchCanvas = null;
  var scratchCtx = null;

  function loadSprite(name, spriteData) {
    if (loadRecords[name]) return loadRecords[name];
    var url = getSpriteUrl(name, spriteData);
    if (!url || typeof Image === 'undefined') return null;

    var rec = {
      name: name,
      url: url,
      img: null,
      status: 'loading'
    };
    loadRecords[name] = rec;

    try {
      var img = new Image();
      rec.img = img;
      img.onload = function () {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          rec.status = 'ready';
        } else {
          rec.status = 'error';
        }
      };
      img.onerror = function () {
        rec.status = 'error';
      };
      img.src = url;
    } catch (err) {
      rec.status = 'error';
    }
    return rec;
  }

  function initLoader(spriteDataOverride) {
    var data = spriteDataOverride || getSpriteData();
    if (!data || !data.sprites) return false;
    loaderStarted = true;
    var names = Object.keys(data.sprites);
    for (var i = 0; i < names.length; i++) {
      loadSprite(names[i], data);
    }
    return true;
  }

  function ensureLoaded() {
    if (!loaderStarted && getSpriteData()) {
      initLoader();
    }
  }

  function isReady(name) {
    ensureLoaded();
    var data = getSpriteData();
    if (!getSpriteEntry(name, data)) return false;
    var rec = loadRecords[name];
    if (!rec || rec.status !== 'ready' || !rec.img) return false;
    return rec.img.complete && rec.img.naturalWidth > 0;
  }

  function getImage(name) {
    return isReady(name) ? loadRecords[name].img : null;
  }

  function createOffscreenCanvas(w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function getScratchCanvas(pxW, pxH) {
    var w = Math.max(1, Math.ceil(pxW));
    var h = Math.max(1, Math.ceil(pxH));
    if (!scratchCanvas) {
      scratchCanvas = createOffscreenCanvas(w, h);
      if (!scratchCanvas) return null;
      scratchCtx = scratchCanvas.getContext('2d');
    } else if (scratchCanvas.width < w || scratchCanvas.height < h) {
      scratchCanvas.width = Math.max(scratchCanvas.width, w);
      scratchCanvas.height = Math.max(scratchCanvas.height, h);
      scratchCtx = scratchCanvas.getContext('2d');
    }
    if (!scratchCtx) return null;
    scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
    scratchCtx.globalCompositeOperation = 'source-over';
    scratchCtx.globalAlpha = 1;
    scratchCtx.clearRect(0, 0, w, h);
    return { canvas: scratchCanvas, ctx: scratchCtx, w: w, h: h };
  }

  function getScaledSprite(name, drawW, drawH, backingScale, flipped) {
    var img = getImage(name);
    if (!img) return null;
    var scale = backingScale || 2;
    var pxW = Math.max(1, Math.round(drawW * scale));
    var pxH = Math.max(1, Math.round(drawH * scale));
    var key = name + '|' + pxW + 'x' + pxH + '|' + (flipped ? 'L' : 'R');
    if (scaledCache[key]) return scaledCache[key];

    var off = createOffscreenCanvas(pxW, pxH);
    if (!off) return null;
    var octx = off.getContext('2d');
    if (!octx) return null;
    octx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in octx) {
      octx.imageSmoothingQuality = 'high';
    }
    if (flipped) {
      octx.translate(pxW, 0);
      octx.scale(-1, 1);
    }
    octx.drawImage(img, 0, 0, pxW, pxH);
    scaledCache[key] = off;
    return off;
  }

  function clearCache() {
    scaledCache = {};
  }

  // --- Pure sprite & pose selection with full fallbacks ---

  function selectMonsterSprite(kind, opts, isAvailableFn) {
    opts = opts || {};
    var avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    var attacking = !!opts.attacking;
    var enraged = !!opts.enraged;
    var cooled = !!opts.cooled;

    if (kind === 'smith') {
      if (cooled && attacking) {
        if (avail('smith_cool_atk')) return { name: 'smith_cool_atk', fallbackGlow: false };
        if (avail('smith_cool')) return { name: 'smith_cool', fallbackGlow: false };
        if (avail('smith_atk')) return { name: 'smith_atk', fallbackGlow: false };
        if (avail('smith')) return { name: 'smith', fallbackGlow: false };
        return { name: null, fallbackGlow: false };
      }
      if (cooled) {
        if (avail('smith_cool')) return { name: 'smith_cool', fallbackGlow: false };
        if (avail('smith')) return { name: 'smith', fallbackGlow: false };
        return { name: null, fallbackGlow: false };
      }
      if (attacking) {
        if (avail('smith_atk')) return { name: 'smith_atk', fallbackGlow: false };
        if (avail('smith')) return { name: 'smith', fallbackGlow: false };
        return { name: null, fallbackGlow: false };
      }
      if (avail('smith')) return { name: 'smith', fallbackGlow: false };
      return { name: null, fallbackGlow: false };
    }

    if (kind === 'boss' || kind === 'ferryman') {
      var prefix = kind;
      if (enraged && attacking) {
        if (avail(prefix + '_rage_atk')) return { name: prefix + '_rage_atk', fallbackGlow: false };
        if (avail(prefix + '_atk')) return { name: prefix + '_atk', fallbackGlow: true };
        if (avail(prefix + '_rage')) return { name: prefix + '_rage', fallbackGlow: false };
        if (avail(prefix)) return { name: prefix, fallbackGlow: true };
        return { name: null, fallbackGlow: false };
      }
      if (enraged) {
        if (avail(prefix + '_rage')) return { name: prefix + '_rage', fallbackGlow: false };
        if (avail(prefix)) return { name: prefix, fallbackGlow: true };
        return { name: null, fallbackGlow: false };
      }
      if (attacking) {
        if (avail(prefix + '_atk')) return { name: prefix + '_atk', fallbackGlow: false };
        if (avail(prefix)) return { name: prefix, fallbackGlow: false };
        return { name: null, fallbackGlow: false };
      }
      if (avail(prefix)) return { name: prefix, fallbackGlow: false };
      return { name: null, fallbackGlow: false };
    }

    if (attacking) {
      var atkName = kind + '_atk';
      if (avail(atkName)) return { name: atkName, fallbackGlow: false };
      if (avail(kind)) return { name: kind, fallbackGlow: false };
      return { name: null, fallbackGlow: false };
    }

    if (avail(kind)) return { name: kind, fallbackGlow: false };
    return { name: null, fallbackGlow: false };
  }

  function getHunterDirection(facing) {
    if (facing && facing.dx === 0 && facing.dy < 0) return 'up';
    if (facing && facing.dx === 0 && facing.dy > 0) return 'down';
    return 'side';
  }

  function selectHunterSprite(dirOrAvailFn, isAvailableFn) {
    var avail;
    var dir = 'side';
    if (typeof dirOrAvailFn === 'function' || dirOrAvailFn === undefined || dirOrAvailFn === null) {
      avail = typeof dirOrAvailFn === 'function' ? dirOrAvailFn : isReady;
    } else {
      dir = typeof dirOrAvailFn === 'string' ? dirOrAvailFn : getHunterDirection(dirOrAvailFn);
      avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    }
    if (dir === 'up' && avail('hunter_up')) return 'hunter_up';
    if (dir === 'down' && avail('hunter_down')) return 'hunter_down';
    return avail('hunter') ? 'hunter' : null;
  }

  // Each starting class has its own body and its own fitted gear; the prisoner is the plain 'hunter'
  var KIT_LOOKS = { swordsman: 'swordsman', firekeeper: 'firekeeper', crossbowman: 'rogue' };

  function getHunterLook(kit) {
    return Object.prototype.hasOwnProperty.call(KIT_LOOKS, kit) ? KIT_LOOKS[kit] : 'hunter';
  }

  function selectHunterOverlays(gearList, dirOrAvailFn, isAvailableFn, look) {
    var avail;
    var dir = 'side';
    if (typeof dirOrAvailFn === 'function' || dirOrAvailFn === undefined || dirOrAvailFn === null) {
      avail = typeof dirOrAvailFn === 'function' ? dirOrAvailFn : isReady;
    } else {
      dir = typeof dirOrAvailFn === 'string' ? dirOrAvailFn : getHunterDirection(dirOrAvailFn);
      avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    }
    var prefix = (look || 'hunter') + (dir === 'up' ? '_up_' : dir === 'down' ? '_down_' : '_');
    var owned = {};
    if (gearList && gearList.length) {
      for (var i = 0; i < gearList.length; i++) {
        owned[gearList[i]] = true;
      }
    }
    var beforeSword = [];
    for (var b = 0; b < HUNTER_OVERLAYS_BEFORE_SWORD.length; b++) {
      var bId = HUNTER_OVERLAYS_BEFORE_SWORD[b];
      var bName = prefix + bId;
      if (owned[bId] && avail(bName)) {
        beforeSword.push(bName);
      }
    }
    var afterSword = [];
    for (var a = 0; a < HUNTER_OVERLAYS_AFTER_SWORD.length; a++) {
      var aId = HUNTER_OVERLAYS_AFTER_SWORD[a];
      var aName = prefix + aId;
      if (owned[aId] && avail(aName)) {
        afterSword.push(aName);
      }
    }
    return {
      beforeSword: beforeSword,
      afterSword: afterSword
    };
  }

  function selectHunterPose(facing, gearList, isAvailableFn, look) {
    var avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    // Until a class picture has loaded, the prisoner stands in
    if (!look || !avail(look)) look = 'hunter';
    var requestedDir = typeof facing === 'string' ? facing : getHunterDirection(facing);
    var spriteName = null;
    var resolvedDir = requestedDir;

    if (requestedDir === 'up' && avail(look + '_up')) {
      spriteName = look + '_up';
      resolvedDir = 'up';
    } else if (requestedDir === 'down' && avail(look + '_down')) {
      spriteName = look + '_down';
      resolvedDir = 'down';
    } else if (avail(look)) {
      spriteName = look;
      resolvedDir = 'side';
    } else {
      spriteName = null;
      resolvedDir = requestedDir;
    }

    var overlays = spriteName
      ? selectHunterOverlays(gearList, resolvedDir, avail, look)
      : { beforeSword: [], afterSword: [] };

    // Gauntlets replace the prisoner's shackles: same body without the dangling chains
    if (spriteName && overlays.afterSword.length > 0 && avail(spriteName + '_unchained')) {
      spriteName += '_unchained';
    }

    return {
      look: look,
      requestedDir: requestedDir,
      resolvedDir: resolvedDir,
      spriteName: spriteName,
      overlays: overlays
    };
  }

  function getHunterHands(resolvedDir, entry, spriteData, look) {
    var data = spriteData || getSpriteData();
    var dir = resolvedDir === 'up' || resolvedDir === 'down' ? resolvedDir : 'side';
    var handsDef = null;
    var lookHands = look && data && data.looks && data.looks[look];
    if (lookHands) {
      handsDef = lookHands[dir];
    } else if (dir === 'up' || dir === 'down') {
      handsDef = data && data.dirs && data.dirs[dir] && data.dirs[dir].hands ? data.dirs[dir].hands : null;
    } else {
      handsDef = data && data.hands ? data.hands : null;
    }

    var w = entry && entry.w > 0 ? entry.w : 165;
    var h = entry && entry.h > 0 ? entry.h : 230;
    var footX = entry && typeof entry.footX === 'number' ? entry.footX : w * 0.5;
    var footY = entry && typeof entry.footY === 'number' ? entry.footY : h;

    var defaultFront =
      dir === 'up'
        ? { x: footX + w * 0.30, y: footY - h * 0.35 }
        : dir === 'down'
          ? { x: footX + w * 0.30, y: footY - h * 0.32 }
          : { x: footX + w * 0.37, y: footY - h * 0.31 };
    var defaultBack =
      dir === 'up'
        ? { x: footX - w * 0.30, y: footY - h * 0.32 }
        : dir === 'down'
          ? { x: footX - w * 0.30, y: footY - h * 0.32 }
          : { x: footX - w * 0.30, y: footY - h * 0.30 };

    return {
      front:
        handsDef && handsDef.front && typeof handsDef.front.x === 'number' && typeof handsDef.front.y === 'number'
          ? { x: handsDef.front.x, y: handsDef.front.y }
          : defaultFront,
      back:
        handsDef && handsDef.back && typeof handsDef.back.x === 'number' && typeof handsDef.back.y === 'number'
          ? { x: handsDef.back.x, y: handsDef.back.y }
          : defaultBack
    };
  }

  // The hand that holds the weapon: a steel fist once the gauntlets are painted on, else the class's own
  function selectFistSprite(look, afterSword, isAvailableFn) {
    var avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    var gloved = (afterSword || []).some(function (name) {
      return name.slice(-17) === '_whetstone_gloves';
    });
    var name = 'fist_' + (gloved ? 'steel' : look || 'hunter');
    return avail(name) ? name : null;
  }

  function selectSwordSprite(blade, isAvailableFn) {
    var avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    var name = blade === 'silver' ? 'sword_silver' : 'sword_steel';
    return avail(name) ? name : null;
  }

  function selectCrossbowSprite(isAvailableFn) {
    var avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    return avail('crossbow') ? 'crossbow' : null;
  }

  function selectItemSprite(item, isAvailableFn) {
    if (!item) return null;
    var avail = typeof isAvailableFn === 'function' ? isAvailableFn : isReady;
    var name = null;
    if (item.type === 'potion') {
      name = 'item_potion';
    } else if (item.type === 'oil') {
      name = 'item_oil';
    } else if (item.type === 'bolts') {
      if (item.boltType === 'fire') {
        name = 'item_bolts_fire';
      } else if (item.boltType === 'barbed') {
        name = 'item_bolts_barbed';
      } else {
        name = 'item_bolts';
      }
    } else if (item.type === 'gear' && item.gearId) {
      name = 'item_' + item.gearId;
    }
    return name && avail(name) ? name : null;
  }

  // --- Pure animation functions (no canvas / DOM) ---

  function computeIdleTransform(kind, nowMs, opts) {
    opts = opts || {};
    var enraged = !!opts.enraged;
    var isBossKind = kind === 'boss' || kind === 'ferryman' || kind === 'smith';
    var basePose = isBossKind && enraged ? 'rage' : 'idle';
    if (opts.reducedMotion) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: basePose
      };
    }

    var tNow = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : 0;
    var phase = typeof opts.phaseOffset === 'number' ? opts.phaseOffset : 0;
    var sleeping = !!opts.sleeping;

    if (kind === 'wraith' || kind === 'wisp' || kind === 'cinder') {
      var wSpeed = sleeping ? 0.002 : 0.004;
      var wt = tNow * wSpeed + phase;
      return {
        dx: Math.sin(wt * 0.65) * 2.0,
        dy: -3.2 + Math.sin(wt) * 2.8,
        scaleX: 1,
        scaleY: 1,
        rotation: Math.sin(wt * 0.65) * 0.035,
        alpha: 1,
        pose: 'idle'
      };
    }

    if (isBossKind) {
      var bSpeed = sleeping ? 0.0014 : enraged ? 0.0032 : 0.0022;
      var bt = tNow * bSpeed + phase;
      var bAmp = enraged ? 0.028 : 0.022;
      var bs = Math.sin(bt);
      return {
        dx: 0,
        dy: 0,
        scaleX: 1 - bAmp * 0.45 * bs,
        scaleY: 1 + bAmp * bs,
        rotation: Math.sin(bt * 0.7) * (enraged ? 0.03 : 0.02),
        alpha: 1,
        pose: basePose
      };
    }

    var speed = sleeping ? 0.0016 : kind === 'wolf' ? 0.0042 : 0.003;
    var amp = sleeping ? 0.018 : 0.025;
    var s = Math.sin(tNow * speed + phase);
    return {
      dx: 0,
      dy: 0,
      scaleX: 1 - amp * 0.45 * s,
      scaleY: 1 + amp * s,
      rotation: 0,
      alpha: 1,
      pose: 'idle'
    };
  }

  function computeMoveTransform(kind, elapsedMs, opts) {
    opts = opts || {};
    var durationMs = opts.durationMs > 0 ? opts.durationMs : MOVE_MS[kind] || 120;
    if (opts.reducedMotion) {
      return {
        progress: 1,
        dx: 0,
        dy: 0,
        hopY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        done: true
      };
    }

    var elapsed = typeof elapsedMs === 'number' && isFinite(elapsedMs) ? elapsedMs : 0;
    if (elapsed <= 0) {
      return {
        progress: 0,
        dx: 0,
        dy: 0,
        hopY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        done: false
      };
    }
    if (elapsed >= durationMs) {
      return {
        progress: 1,
        dx: 0,
        dy: 0,
        hopY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        done: true
      };
    }

    var u = elapsed / durationMs;
    var progress = 1 - (1 - u) * (1 - u);
    var arc = Math.sin(u * Math.PI);
    var hopY = 0;
    var scaleX = 1;
    var scaleY = 1;

    if (kind === 'wraith' || kind === 'wisp' || kind === 'cinder') {
      hopY = 0;
    } else if (kind === 'wolf' || kind === 'hound') {
      hopY = -arc * 3.8;
      scaleX = 1 + arc * 0.05;
      scaleY = 1 - arc * 0.03;
    } else if (kind === 'boss' || kind === 'ferryman' || kind === 'smith') {
      hopY = -arc * 3.2;
      var thump = Math.sin(u * Math.PI * 2);
      scaleY = 1 - thump * 0.025;
      scaleX = 1 + thump * 0.015;
    } else {
      hopY = -arc * 5.5;
      scaleY = 1 + arc * 0.035;
      scaleX = 1 - arc * 0.018;
    }

    return {
      progress: progress,
      dx: 0,
      dy: hopY,
      hopY: hopY,
      scaleX: scaleX,
      scaleY: scaleY,
      rotation: 0,
      alpha: 1,
      pose: 'move',
      done: false
    };
  }

  function computeAttackTransform(kind, elapsedMs, dir, opts) {
    opts = opts || {};
    var durationMs = opts.durationMs > 0 ? opts.durationMs : ATTACK_MS;
    var elapsed = typeof elapsedMs === 'number' && isFinite(elapsedMs) ? elapsedMs : 0;

    if (elapsed <= 0) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        swordAngleOffset: 0,
        trailAlpha: 0,
        done: false
      };
    }
    if (elapsed >= durationMs) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        swordAngleOffset: 0,
        trailAlpha: 0,
        done: true
      };
    }

    if (opts.reducedMotion) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'atk',
        swordAngleOffset: 0,
        trailAlpha: 0,
        done: false
      };
    }

    var u = elapsed / durationMs;
    var lunge =
      u < 0.35
        ? Math.sin((u / 0.35) * (Math.PI * 0.5))
        : Math.cos(((u - 0.35) / 0.65) * (Math.PI * 0.5));

    var rawDx = dir && typeof dir.dx === 'number' ? dir.dx : 0;
    var rawDy = dir && typeof dir.dy === 'number' ? dir.dy : 0;
    if (rawDx === 0 && rawDy === 0) {
      rawDx = opts.facingSign && opts.facingSign < 0 ? -1 : 1;
    }
    var len = Math.sqrt(rawDx * rawDx + rawDy * rawDy) || 1;
    var nx = rawDx / len;
    var ny = rawDy / len;

    var dist = (kind === 'wolf' || kind === 'hound') ? 14 : (kind === 'boss' || kind === 'ferryman' || kind === 'smith') ? 13 : 11;
    var isVertical = Math.abs(nx) < 0.01 && Math.abs(ny) > 0.01;
    var leanSign = nx !== 0 ? (nx > 0 ? 1 : -1) : (opts.facingSign && opts.facingSign < 0 ? -1 : 1);

    // Hunter sword swing: ~100 degree arc (-30 deg windup to +70 deg follow-through), starts & ends at 0
    var swordAngleOffset = 0;
    var trailAlpha = 0;
    if (kind === 'hunter') {
      var windupMax = -0.5235987756; // -30 deg
      var slashMax = 1.2217304764; // +70 deg (total arc = 100 deg)
      if (u < 0.2) {
        var wu = u / 0.2;
        swordAngleOffset = windupMax * Math.sin(wu * Math.PI * 0.5);
      } else if (u < 0.58) {
        var su = (u - 0.2) / 0.38;
        var sEase = 1 - (1 - su) * (1 - su);
        swordAngleOffset = windupMax + (slashMax - windupMax) * sEase;
      } else {
        var ru = (u - 0.58) / 0.42;
        var rEase = ru * ru * (3 - 2 * ru);
        swordAngleOffset = slashMax * (1 - rEase);
      }
      if (u >= 0.18 && u <= 0.72) {
        trailAlpha = Math.sin(((u - 0.18) / 0.54) * Math.PI) * 0.85;
      }
    }

    return {
      dx: nx * dist * lunge,
      dy: ny * dist * lunge,
      scaleX: isVertical ? 1 - lunge * 0.03 : 1 + lunge * 0.06,
      scaleY: isVertical ? 1 + lunge * 0.06 : 1 - lunge * 0.04,
      rotation: isVertical ? 0 : leanSign * lunge * 0.08,
      alpha: 1,
      pose: 'atk',
      swordAngleOffset: swordAngleOffset,
      trailAlpha: trailAlpha,
      done: false
    };
  }

  function computeHurtTransform(kind, elapsedMs, dir, opts) {
    opts = opts || {};
    var durationMs = opts.durationMs > 0 ? opts.durationMs : HURT_MS;
    var elapsed = typeof elapsedMs === 'number' && isFinite(elapsedMs) ? elapsedMs : 0;

    if (elapsed <= 0) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        flashAlpha: 0,
        pose: 'idle',
        done: false
      };
    }
    if (elapsed >= durationMs) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        flashAlpha: 0,
        pose: 'idle',
        done: true
      };
    }

    var u = elapsed / durationMs;
    var flashAlpha = Math.max(0, 1 - u);
    if (opts.reducedMotion) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        flashAlpha: flashAlpha,
        pose: 'hurt',
        done: false
      };
    }

    var shake = Math.sin(u * Math.PI * 5) * 4.2 * (1 - u);
    var knockDir = dir && typeof dir.dx === 'number' && dir.dx !== 0 ? (dir.dx > 0 ? 1 : -1) : 0;
    var knockDirY = dir && typeof dir.dy === 'number' && dir.dy !== 0 ? (dir.dy > 0 ? 1 : -1) : 0;
    var knock = knockDir * Math.sin(u * Math.PI) * 2.5;
    var knockY = knockDirY * Math.sin(u * Math.PI) * 2.5;
    return {
      dx: shake + knock,
      dy: knockY,
      scaleX: 1,
      scaleY: 1 - Math.sin(u * Math.PI) * 0.04,
      rotation: shake * 0.012,
      alpha: 1,
      flashAlpha: flashAlpha,
      pose: 'hurt',
      done: false
    };
  }

  function computeDeathTransform(kind, elapsedMs, dir, opts) {
    opts = opts || {};
    var isBossKind = kind === 'boss' || kind === 'ferryman' || kind === 'smith';
    var durationMs =
      opts.durationMs > 0
        ? opts.durationMs
        : isBossKind
          ? DEATH_MS.boss
          : DEATH_MS.normal;
    var elapsed = typeof elapsedMs === 'number' && isFinite(elapsedMs) ? elapsedMs : 0;
    var reduced = !!opts.reducedMotion;
    var dirSign = dir && typeof dir.dx === 'number' && dir.dx < 0 ? -1 : 1;
    var maxSink = isBossKind ? 18 : 10;
    var maxTilt = 0.72;

    if (elapsed <= 0) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        done: false
      };
    }
    if (elapsed >= durationMs) {
      return {
        dx: reduced ? 0 : dirSign * 4,
        dy: reduced ? 0 : maxSink,
        scaleX: reduced ? 1 : 1.06,
        scaleY: reduced ? 1 : 0.72,
        rotation: reduced ? 0 : dirSign * maxTilt,
        alpha: 0,
        pose: 'death',
        done: true
      };
    }

    var u = elapsed / durationMs;
    if (reduced) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: Math.max(0, 1 - u),
        pose: 'death',
        done: false
      };
    }

    var ease = u * u;
    return {
      dx: dirSign * ease * 4,
      dy: maxSink * ease,
      scaleX: 1 + ease * 0.06,
      scaleY: 1 - ease * 0.28,
      rotation: dirSign * maxTilt * ease,
      alpha: Math.max(0, 1 - u),
      pose: 'death',
      done: false
    };
  }

  function computeCastTransform(elapsedMs, opts) {
    opts = opts || {};
    var durationMs = opts.durationMs > 0 ? opts.durationMs : CAST_MS;
    var elapsed = typeof elapsedMs === 'number' && isFinite(elapsedMs) ? elapsedMs : 0;
    if (elapsed <= 0) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        done: false
      };
    }
    if (elapsed >= durationMs) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        done: true
      };
    }
    if (opts.reducedMotion) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'cast',
        done: false
      };
    }
    var u = elapsed / durationMs;
    var arc = Math.sin(u * Math.PI);
    var fdx = opts.dir && typeof opts.dir.dx === 'number' ? opts.dir.dx : 0;
    var fdy = opts.dir && typeof opts.dir.dy === 'number' ? opts.dir.dy : 0;
    return {
      dx: fdx * arc * 3.2,
      dy: -arc * 4.5 + fdy * arc * 2.5,
      scaleX: 1 - arc * 0.02,
      scaleY: 1 + arc * 0.05,
      rotation: 0,
      alpha: 1,
      pose: 'cast',
      done: false
    };
  }

  function computeShootTransform(elapsedMs, dir, opts) {
    opts = opts || {};
    var durationMs = opts.durationMs > 0 ? opts.durationMs : SHOOT_MS;
    var elapsed = typeof elapsedMs === 'number' && isFinite(elapsedMs) ? elapsedMs : 0;

    if (elapsed <= 0) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        showCrossbow: false,
        done: false
      };
    }
    if (elapsed >= durationMs) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'idle',
        showCrossbow: false,
        done: true
      };
    }

    if (opts.reducedMotion) {
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        alpha: 1,
        pose: 'shoot',
        showCrossbow: true,
        done: false
      };
    }

    var u = elapsed / durationMs;
    var recoil =
      u < 0.25
        ? Math.sin((u / 0.25) * (Math.PI * 0.5))
        : Math.cos(((u - 0.25) / 0.75) * (Math.PI * 0.5));

    var rawDx = dir && typeof dir.dx === 'number' ? dir.dx : 0;
    var rawDy = dir && typeof dir.dy === 'number' ? dir.dy : 0;
    if (rawDx === 0 && rawDy === 0) {
      rawDx = opts.facingSign && opts.facingSign < 0 ? -1 : 1;
    }
    var len = Math.sqrt(rawDx * rawDx + rawDy * rawDy) || 1;
    var nx = rawDx / len;
    var ny = rawDy / len;
    var isVertical = Math.abs(nx) < 0.01 && Math.abs(ny) > 0.01;
    var leanSign = nx !== 0 ? (nx > 0 ? 1 : -1) : (opts.facingSign && opts.facingSign < 0 ? -1 : 1);

    return {
      dx: -nx * 5.2 * recoil,
      dy: -ny * 4.2 * recoil,
      scaleX: 1 - recoil * 0.03,
      scaleY: 1 + recoil * 0.025,
      rotation: isVertical ? 0 : -leanSign * recoil * 0.055,
      alpha: 1,
      pose: 'shoot',
      showCrossbow: true,
      done: false
    };
  }

  function computeAnimation(animKind, entityKind, elapsedMs, dir, opts) {
    if (animKind === 'idle') return computeIdleTransform(entityKind, elapsedMs, opts);
    if (animKind === 'move') return computeMoveTransform(entityKind, elapsedMs, opts);
    if (animKind === 'attack') return computeAttackTransform(entityKind, elapsedMs, dir, opts);
    if (animKind === 'shoot') return computeShootTransform(elapsedMs, dir, opts);
    if (animKind === 'hurt') return computeHurtTransform(entityKind, elapsedMs, dir, opts);
    if (animKind === 'death') return computeDeathTransform(entityKind, elapsedMs, dir, opts);
    if (animKind === 'cast') return computeCastTransform(elapsedMs, opts);
    return {
      dx: 0,
      dy: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      alpha: 1,
      pose: 'idle',
      done: true
    };
  }

  function sortRenderables(list) {
    if (!list || !list.length) return [];
    return list.slice().sort(function (a, b) {
      var dy = (a.footY || 0) - (b.footY || 0);
      if (Math.abs(dy) > 0.001) return dy;
      var db = (a.layerBias || 0) - (b.layerBias || 0);
      if (db !== 0) return db;
      var dx = (a.footX || 0) - (b.footX || 0);
      if (Math.abs(dx) > 0.001) return dx;
      var ka = String(a.sortKey || '');
      var kb = String(b.sortKey || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }

  // --- Metrics & Canvas draw helpers ---

  function getSpriteMetrics(name, cssHOverride, spriteData) {
    var entry = getSpriteEntry(name, spriteData);
    if (!entry) return null;
    var defaultH = name && (name.indexOf('boss') === 0 || name.indexOf('ferryman') === 0 || name.indexOf('smith') === 0) ? 150 : 48;
    var cssH = cssHOverride > 0 ? cssHOverride : entry.cssH > 0 ? entry.cssH : defaultH;
    var scale = cssH / entry.h;
    var drawW = entry.w * scale;
    var drawH = cssH;
    var footX = (typeof entry.footX === 'number' ? entry.footX : entry.w * 0.5) * scale;
    var footY = (typeof entry.footY === 'number' ? entry.footY : entry.h) * scale;
    return {
      entry: entry,
      scale: scale,
      drawW: drawW,
      drawH: drawH,
      footX: footX,
      footY: footY
    };
  }

  function drawSingleSprite(ctx, name, footX, footY, opts) {
    opts = opts || {};
    var metrics = getSpriteMetrics(name, opts.cssHOverride);
    if (!metrics) return null;
    var flipped = !!opts.flipped;
    var backingScale = opts.backingScale || 2;
    var cached = getScaledSprite(name, metrics.drawW, metrics.drawH, backingScale, flipped);
    if (!cached) return null;

    var pivotX = flipped ? metrics.drawW - metrics.footX : metrics.footX;
    var pivotY = metrics.footY;
    var tr = opts.transform || {};
    var dx = tr.dx || 0;
    var dy = tr.dy || 0;
    var sx = tr.scaleX !== undefined ? tr.scaleX : 1;
    var sy = tr.scaleY !== undefined ? tr.scaleY : 1;
    var rot = tr.rotation || 0;
    var alpha = (tr.alpha !== undefined ? tr.alpha : 1) * (opts.alpha !== undefined ? opts.alpha : 1);

    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.translate(footX + dx, footY + dy);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

    if (opts.tintColor && opts.tintMode === 'replace') {
      var scratch = getScratchCanvas(cached.width, cached.height);
      if (scratch) {
        scratch.ctx.drawImage(cached, 0, 0);
        scratch.ctx.globalCompositeOperation = 'source-atop';
        scratch.ctx.fillStyle = opts.tintColor;
        scratch.ctx.fillRect(0, 0, cached.width, cached.height);
        ctx.drawImage(
          scratch.canvas,
          0,
          0,
          cached.width,
          cached.height,
          -pivotX,
          -pivotY,
          metrics.drawW,
          metrics.drawH
        );
      } else {
        ctx.drawImage(cached, -pivotX, -pivotY, metrics.drawW, metrics.drawH);
      }
    } else {
      ctx.drawImage(cached, -pivotX, -pivotY, metrics.drawW, metrics.drawH);
      if (opts.tintColor && opts.tintAlpha > 0) {
        var tintScratch = getScratchCanvas(cached.width, cached.height);
        if (tintScratch) {
          tintScratch.ctx.drawImage(cached, 0, 0);
          tintScratch.ctx.globalCompositeOperation = 'source-atop';
          tintScratch.ctx.fillStyle = opts.tintColor;
          tintScratch.ctx.fillRect(0, 0, cached.width, cached.height);
          ctx.save();
          ctx.globalAlpha *= clamp(opts.tintAlpha, 0, 1);
          ctx.drawImage(
            tintScratch.canvas,
            0,
            0,
            cached.width,
            cached.height,
            -pivotX,
            -pivotY,
            metrics.drawW,
            metrics.drawH
          );
          ctx.restore();
        }
      }
    }

    ctx.restore();
    return {
      topY: footY + dy - pivotY * sy,
      drawW: metrics.drawW,
      drawH: metrics.drawH
    };
  }

  // Start preloading on page load without blocking game startup
  if (typeof Image !== 'undefined' && getSpriteData()) {
    initLoader();
  }

  NS.Sprites = {
    MAX_PARTICLES: MAX_PARTICLES,
    MOVE_MS: MOVE_MS,
    ATTACK_MS: ATTACK_MS,
    SHOOT_MS: SHOOT_MS,
    HURT_MS: HURT_MS,
    DEATH_MS: DEATH_MS,
    CAST_MS: CAST_MS,
    HUNTER_OVERLAYS_BEFORE_SWORD: HUNTER_OVERLAYS_BEFORE_SWORD,
    HUNTER_OVERLAYS_AFTER_SWORD: HUNTER_OVERLAYS_AFTER_SWORD,
    clamp: clamp,
    computeBackingScale: computeBackingScale,
    hashString: hashString,
    getSpriteData: getSpriteData,
    getSpriteEntry: getSpriteEntry,
    getSpriteUrl: getSpriteUrl,
    initLoader: initLoader,
    ensureLoaded: ensureLoaded,
    isReady: isReady,
    getImage: getImage,
    getScaledSprite: getScaledSprite,
    getScratchCanvas: getScratchCanvas,
    clearCache: clearCache,
    selectMonsterSprite: selectMonsterSprite,
    getHunterDirection: getHunterDirection,
    selectHunterSprite: selectHunterSprite,
    selectHunterOverlays: selectHunterOverlays,
    selectHunterPose: selectHunterPose,
    getHunterLook: getHunterLook,
    getHunterHands: getHunterHands,
    selectFistSprite: selectFistSprite,
    selectSwordSprite: selectSwordSprite,
    selectCrossbowSprite: selectCrossbowSprite,
    selectItemSprite: selectItemSprite,
    computeIdleTransform: computeIdleTransform,
    computeMoveTransform: computeMoveTransform,
    computeAttackTransform: computeAttackTransform,
    computeShootTransform: computeShootTransform,
    computeHurtTransform: computeHurtTransform,
    computeDeathTransform: computeDeathTransform,
    computeCastTransform: computeCastTransform,
    computeAnimation: computeAnimation,
    sortRenderables: sortRenderables,
    getSpriteMetrics: getSpriteMetrics,
    drawSingleSprite: drawSingleSprite
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Sprites;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
