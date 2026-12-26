(function (root) {
  'use strict';

  // How figures walk from tile to tile. Only for show: the rules move a figure at once, and this
  // decides where it is drawn until it catches up. Nothing here is saved, waited for or random.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  // Two clocks. The figure reaches its tile quickly, so nothing waits on the walk; the legs take
  // longer, so the step can still be seen.
  var GLIDE_MS = 120; // time on the way, soft at the end
  var GLIDE = {
    drowned: 130, wolf: 90, wraith: 120, slinger: 115, boss: 145, ferryman: 145, leech: 95,
    toad: 135, wisp: 110, hound: 92, bounty: 115, cinder: 120, smith: 145, bailiff: 145
  };
  var REST_MS = 200; // the legs' step from standing still
  var REST_KNEE = 0.6;
  var MAX_MS = 200; // the legs' step while walking on
  var KNEE = 0.75;
  var OVERLAP = 1.1; // a step of the legs outlasts the gap between steps a little, so they never stop in between
  var PAUSE_MS = 400; // longer than this between turns means standing still
  var LEG_MS = 110; // feet never go faster than this per tile, or they would only flicker
  var LEAN_MS = 55;

  // Leg length on screen (map pixels above the foot line), measured below hems and hanging hands
  var LEGS = {
    hunter: 15,
    swordsman: 17,
    firekeeper: 24,
    rogue: 23,
    drowned: 20,
    slinger: 21,
    bounty: 15,
    wolf: 21,
    hound: 27,
    boss: 30,
    ferryman: 24,
    smith: 34,
    copyist: 9,
    pressman: 16,
    seal: 15, // seal_bearer
    bailiff: 29
  };
  var FLOATS = { wraith: true, wisp: true, cinder: true };
  var BOSSES = { boss: true, ferryman: true, smith: true, bailiff: true };
  var FOUR_LEGS = { wolf: true, hound: true };

  // Even speed up to the knee, then a soft stop. Starts at full speed, so a key press shows at once.
  function strideProgress(u, knee) {
    if (!(u > 0)) return 0;
    if (u >= 1) return 1;
    var speed = 2 / (1 + knee);
    if (u <= knee) return speed * u;
    var left = 1 - u;
    return 1 - (speed * left * left) / (2 * (1 - knee));
  }

  // One clock for everybody: whoever moves in the same turn starts and arrives together
  function createStride() {
    return { key: null, at: -1e9, ms: REST_MS, knee: REST_KNEE };
  }

  function noteTurn(stride, key, now) {
    if (key === stride.key) return;
    var gap = now - stride.at;
    var walking = gap >= 0 && gap < PAUSE_MS;
    stride.at = stride.key === null ? -1e9 : now; // the first look at a run is not a step
    stride.key = key;
    stride.ms = walking ? Math.max(LEG_MS, Math.min(MAX_MS, gap * OVERLAP)) : REST_MS;
    stride.knee = walking ? KNEE : REST_KNEE;
  }

  // ---- One walking figure. Positions are in map pixels. ----

  function place(w, x, y) {
    w.worldX = w.fromX = w.toX = x;
    w.worldY = w.fromY = w.toY = y;
    w.moveStart = 0;
    w.moveDuration = 0;
    w.dirX = w.dirY = 0;
    w.feet = w.feetFrom = w.feetTo = 0;
    w.feetMs = 0;
    w.feetKnee = REST_KNEE;
    w.lean = 0;
    w.leanAt = 0;
    return w;
  }

  function createWalker(x, y) {
    return place({}, x, y);
  }

  function glide(w, x, y, now, ms, knee) {
    w.fromX = w.worldX;
    w.fromY = w.worldY;
    w.toX = x;
    w.toY = y;
    w.moveStart = now;
    w.moveDuration = ms;
    w.knee = knee;
  }

  function walkTo(w, x, y, now, stride, kind) {
    advance(w, now); // the old step up to this very moment, or every new step would lose a frame
    var dx = x - w.toX;
    var dy = y - w.toY;
    glide(w, x, y, now, GLIDE[kind] || GLIDE_MS, 0);
    // Sideways wins on a diagonal: the pictures lean and step sideways better
    w.dirX = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
    w.dirY = w.dirX ? 0 : Math.sign(dy);
    w.feetFrom = w.feet;
    // Feet always come to rest on a whole number: one tile is one step, left and right in turn
    if (w.feetTo - w.feet < 0.5) w.feetTo += 1;
    w.feetMs = stride.ms;
    w.feetKnee = stride.knee;
  }

  // Dragged or pushed: the feet do not step
  function slideTo(w, fromX, fromY, x, y, now, ms) {
    place(w, fromX, fromY);
    glide(w, x, y, now, ms, 0);
  }

  function advance(w, now) {
    var age = Math.max(0, now - w.moveStart);
    if (w.moveDuration > 0) {
      var p = strideProgress(age / w.moveDuration, w.knee);
      w.worldX = w.fromX + (w.toX - w.fromX) * p;
      w.worldY = w.fromY + (w.toY - w.fromY) * p;
      if (p === 1) w.moveDuration = 0;
    }
    if (w.feetMs > 0) {
      w.feet = w.feetFrom + (w.feetTo - w.feetFrom) * strideProgress(age / w.feetMs, w.feetKnee);
      if (age >= w.feetMs) {
        w.feet = w.feetFrom = w.feetTo = w.feetTo % 2;
        w.feetMs = 0;
      }
    }
    var dt = w.leanAt > 0 ? Math.max(0, now - w.leanAt) : 0;
    w.leanAt = now;
    var want = w.feetMs > 0 ? w.dirX : 0;
    w.lean += (want - w.lean) * (1 - Math.exp(-dt / LEAN_MS));
    if (!want && Math.abs(w.lean) < 0.02) w.lean = 0;
  }

  // How the figure is held right now, or null at rest
  function pose(kind, w) {
    if (!(w.feetMs > 0) && !w.lean) return null;
    var swing = w.feetMs > 0 ? Math.sin(w.feet * Math.PI) : 0;
    var up = Math.abs(swing);
    var out = { hopY: 0, scaleX: 1, scaleY: 1, rotation: 0, swing: swing, dirX: w.dirX };
    if (FLOATS[kind]) {
      out.rotation = w.lean * 0.16 + swing * 0.04;
    } else if (kind === 'toad') {
      out.hopY = -9.5 * up;
      out.scaleY = 1 + 0.1 * up;
      out.scaleX = 1 - 0.05 * up;
      out.rotation = w.lean * 0.1;
    } else if (kind === 'leech') {
      out.scaleX = 1 + 0.16 * up;
      out.scaleY = 1 - 0.15 * up;
      out.rotation = w.lean * 0.14;
    } else if (FOUR_LEGS[kind]) {
      out.hopY = -3.8 * up;
      out.rotation = w.lean * 0.05 + swing * 0.07;
    } else if (BOSSES[kind]) {
      out.hopY = -4.5 * up;
      out.rotation = w.lean * 0.05 + swing * 0.055;
    } else {
      out.hopY = -3.8 * up;
      out.rotation = w.lean * 0.15 + swing * (w.dirX ? 0.03 : 0.09);
    }
    return out;
  }

  // ---- Drawing: the one standing picture, cut at the hem, with each leg swung from the hip ----

  // 'hunter_down_unchained' -> 'hunter'
  function legsOf(name) {
    if (/_atk$/.test(name)) return null; // another stance
    var key = String(name || '').split('_')[0];
    return LEGS[key] ? key : null;
  }

  // Same as one drawImage of the whole picture, except for the legs while they are moving
  function drawFigure(ctx, img, srcW, srcH, pivotX, pivotY, w, h, name, walk) {
    var key = walk && Math.abs(walk.swing) > 0.02 ? legsOf(name) : null;
    if (!key || !ctx.transform) {
      ctx.drawImage(img, 0, 0, srcW, srcH, -pivotX, -pivotY, w, h);
      return;
    }
    var len = LEGS[key];
    var big = BOSSES[key] ? 2 : 1;
    var kx = srcW / w;
    var ky = srcH / h;
    // Whole picture pixels, so the cut leaves no seam
    var hipSrc = Math.round((pivotY - len) * ky);
    var hipY = hipSrc / ky - pivotY;
    var cutSrc = Math.round(pivotX * kx); // between the feet
    var reach = walk.dirX ? walk.swing * walk.dirX * (FOUR_LEGS[key] ? 8 : 9) * (big > 1 ? 1.7 : 1) : 0;
    for (var side = 0; side < 2; side++) {
      var sign = side === 0 ? 1 : -1;
      // The leg coming forward is lifted, the other one stays planted while the body rises over it
      var lift = Math.max(0, sign * walk.swing) * (walk.dirX ? 7.5 : 8.5) * big + walk.hopY;
      var sy = 1 - lift / len;
      var shear = (sign * reach) / len;
      var s0 = side === 0 ? 0 : cutSrc;
      var s1 = side === 0 ? cutSrc : srcW;
      ctx.save();
      ctx.transform(1, 0, shear, sy, -shear * hipY, hipY * (1 - sy));
      ctx.drawImage(img, s0, hipSrc, s1 - s0, srcH - hipSrc, s0 / kx - pivotX, hipY, (s1 - s0) / kx, h - hipSrc / ky);
      ctx.restore();
    }
    // The body last, one picture pixel longer, so it covers the hips
    var bodySrc = Math.min(srcH, hipSrc + 1);
    ctx.drawImage(img, 0, 0, srcW, bodySrc, -pivotX, -pivotY, w, bodySrc / ky);
  }

  function isFloating(kind) {
    return !!FLOATS[kind];
  }

  // Small foot dust and water splashes for a walking step; null when reduced-effects or floating.
  function stepBurst(opts) {
    if (!opts || opts.reducedMotion || opts.mode === 'off') return null;
    if (FLOATS[opts.kind]) return null;
    if (opts.mode === 'light' && !opts.isPlayer) return null;
    var light = opts.mode === 'light';
    if (opts.inWater) {
      return {
        type: 'splash',
        count: opts.isPlayer ? (light ? 2 : 4) : 2,
        colors: ['#a6dfe8', '#dcf6fa', '#69aab8'],
        gravity: 165,
        speedMin: 22,
        speedMax: 54,
        sizeMin: 1.5,
        sizeMax: 2.8,
        durMin: 170,
        durMax: 300,
        ring: !!(opts.isPlayer && !light)
      };
    }
    var colors =
      opts.areaId === 'ash_forest'
        ? ['#999086', '#bdb4a8', '#6e6760']
        : opts.areaId === 'drowned_marsh'
          ? ['#778062', '#5c634b', '#939b7c']
          : ['#9b8b74', '#756856', '#b8a88e'];
    return {
      type: 'dust',
      count: opts.isPlayer ? (light ? 2 : 3) : 1,
      colors: colors,
      gravity: 26,
      speedMin: 10,
      speedMax: 28,
      sizeMin: 1.6,
      sizeMax: 3.0,
      durMin: 160,
      durMax: 280,
      ring: false
    };
  }

  NS.Walk = {
    GLIDE_MS: GLIDE_MS,
    REST_MS: REST_MS,
    MAX_MS: MAX_MS,
    LEG_MS: LEG_MS,
    strideProgress: strideProgress,
    createStride: createStride,
    noteTurn: noteTurn,
    createWalker: createWalker,
    place: place,
    walkTo: walkTo,
    slideTo: slideTo,
    advance: advance,
    pose: pose,
    legsOf: legsOf,
    isFloating: isFloating,
    stepBurst: stepBurst,
    drawFigure: drawFigure
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Walk;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
