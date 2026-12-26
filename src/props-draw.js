(function (root) {
  'use strict';

  // Draws the walk-up objects (props.js) and the ground of the stages they belong to.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var TILE = 48;

  // Object -> its own picture, then the older picture that stands in while that one is missing.
  // To swap art, replace the file or the first name; nothing else depends on it.
  var ART = {
    scale: ['p_scale', 'd_rack']
  };

  function spriteFor(name) {
    var S = NS.Sprites;
    var names = ART[name] || [name];
    for (var i = 0; S && i < names.length; i++) if (S.isReady(names[i])) return names[i];
    return null;
  }

  function seen(state, x, y) {
    var i = y * state.map.width + x;
    return state.visible[i] === 1 ? 2 : state.map.explored[i] === 1 ? 1 : 0;
  }

  function glow(ctx, x, y, r, rgb, a) {
    var g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function eachTile(state, r, camX, camY, paint) {
    for (var y = r.y; y < r.y + r.h; y++) {
      for (var x = r.x; x < r.x + r.w; x++) {
        var s = seen(state, x, y);
        if (!s) continue;
        var px = x * TILE - camX;
        var py = y * TILE - camY;
        if (px < -TILE || py < -TILE || px > 2000 || py > 2000) continue;
        paint(x, y, px, py, s === 2);
      }
    }
  }

  // Planks over the ground, with posts in the water along the rim
  function drawHouse(ctx, state, camX, camY) {
    var r = state.map.house;
    var FLOOR = NS.MapGen.TILE.FLOOR;
    eachTile(state, r, camX, camY, function (x, y, px, py, lit) {
      if (state.map.tiles[y * state.map.width + x] !== FLOOR) return;
      ctx.save();
      ctx.globalAlpha = lit ? 0.92 : 0.4;
      for (var b = 0; b < 3; b++) {
        // Long planks: each row of boards has its joints every third tile
        var row = y * 3 + b;
        var joint = (x + row * 2) % 3 === 0;
        var plank = (Math.floor((x + row * 2) / 3) * 7 + row * 5) % 4;
        ctx.fillStyle = ['#4d3a28', '#463424', '#54402c', '#41301f'][plank];
        ctx.fillRect(px, py + b * 16, TILE, 16);
        ctx.fillStyle = 'rgba(255,220,160,0.05)';
        ctx.fillRect(px, py + b * 16 + 1, TILE, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.fillRect(px, py + b * 16 + 14.5, TILE, 1.5);
        if (joint) {
          ctx.fillRect(px, py + b * 16, 1.5, 15);
          ctx.fillStyle = '#1d150d';
          ctx.fillRect(px + 5, py + b * 16 + 6, 2, 2);
        }
      }
      if (y === r.y + r.h - 1) {
        ctx.fillStyle = '#2b1f14';
        ctx.fillRect(px, py + TILE - 5, TILE, 5);
        if ((x - r.x) % 2 === 0) {
          ctx.fillStyle = '#3a2a1b';
          ctx.fillRect(px + 19, py + TILE - 5, 9, 14);
        }
      }
      ctx.restore();
    });
  }

  function drawGround(ctx, state, camX, camY, now) {
    if (state.map.house) drawHouse(ctx, state, camX, camY);
  }

  // Everything standing: for the renderer's depth sorting
  function listStanding(state) {
    return NS.Props.list(state.map).filter(function (p) {
      return !p.gone && seen(state, p.x, p.y);
    }).map(function (p) {
      return { kind: p.kind, x: p.x, y: p.y, used: p.used, prop: p };
    });
  }

  function drawScaleShape(ctx, used) {
    ctx.fillStyle = '#3b2c1c';
    ctx.fillRect(-3, -58, 6, 58);
    ctx.fillRect(-16, -4, 32, 5);
    ctx.save();
    ctx.translate(0, -54);
    ctx.rotate(used ? -0.28 : 0.1);
    ctx.fillStyle = '#7c6a4c';
    ctx.fillRect(-24, -2, 48, 4);
    [-22, 22].forEach(function (x) {
      ctx.strokeStyle = '#a08a62';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - 8, 24);
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 8, 24);
      ctx.stroke();
      ctx.fillStyle = '#6b5f4c';
      ctx.fillRect(x - 10, 24, 20, 4);
    });
    ctx.restore();
  }

  var SHAPES = {
    scale: drawScaleShape
  };

  // One object, its feet at the bottom middle of its tile
  function drawStanding(ctx, state, item, camX, camY, now, backingScale, reduced) {
    var fx = item.x * TILE + TILE / 2 - camX;
    var fy = (item.y + 1) * TILE - 5 - camY;
    var lit = seen(state, item.x, item.y) === 2;
    var near = !item.used && Math.abs(item.x - state.player.x) + Math.abs(item.y - state.player.y) === 1;
    var name = spriteFor(item.kind);
    ctx.save();
    if (!lit) ctx.globalAlpha = 0.45;
    // A ring on the ground says "this one can be touched"
    if (!item.used && lit) {
      var pulse = reduced ? 0.7 : 0.55 + 0.3 * Math.sin(now * 0.004);
      ctx.strokeStyle = 'rgba(245, 208, 107, ' + (near ? 0.95 : pulse * 0.6).toFixed(2) + ')';
      ctx.lineWidth = near ? 2.5 : 1.6;
      ctx.beginPath();
      ctx.ellipse(fx, fy - 2, 20, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (name) {
      NS.Sprites.drawSingleSprite(ctx, name, fx, fy, {
        backingScale: backingScale,
        tintColor: item.used ? '#14100c' : null,
        tintAlpha: item.used ? 0.45 : 0
      });
    } else if (SHAPES[item.kind]) {
      ctx.translate(fx, fy);
      SHAPES[item.kind](ctx, item.used, now, item.prop);
    }
    ctx.restore();
    if (item.prop && item.prop.relic && !item.used && lit) {
      return { gearId: item.prop.relic, x: fx - 24, y: fy - 62 };
    }
    return null;
  }

  NS.PropsDraw = {
    ART: ART,
    drawGround: drawGround,
    listStanding: listStanding,
    drawStanding: drawStanding
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.PropsDraw;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
