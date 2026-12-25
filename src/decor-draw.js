(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Decor = NS.Decor || (typeof require === 'function' ? require('./decor.js') : null);
  var Sprites = NS.Sprites || (typeof require === 'function' ? require('./sprites.js') : null);

  var TILE_SIZE = 48;
  var glowCanvases = null;

  function getSprites() {
    return NS.Sprites || Sprites;
  }

  function getDecor() {
    return NS.Decor || Decor;
  }

  function createGlowSprite(size, stops) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var gctx = c.getContext('2d');
    if (!gctx || typeof gctx.createRadialGradient !== 'function') return null;
    var half = size * 0.5;
    var grad = gctx.createRadialGradient(half, half, 2, half, half, half);
    for (var i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
    return c;
  }

  function ensureGlowCanvases() {
    if (glowCanvases !== null) return glowCanvases;
    glowCanvases = {
      warm: createGlowSprite(168, [
        [0, 'rgba(255, 205, 118, 0.42)'],
        [0.35, 'rgba(255, 146, 52, 0.22)'],
        [0.7, 'rgba(220, 92, 24, 0.08)'],
        [1, 'rgba(180, 64, 10, 0)']
      ]),
      green: createGlowSprite(156, [
        [0, 'rgba(165, 250, 158, 0.36)'],
        [0.38, 'rgba(82, 212, 118, 0.18)'],
        [0.72, 'rgba(42, 148, 86, 0.06)'],
        [1, 'rgba(24, 96, 58, 0)']
      ]),
      faint: createGlowSprite(84, [
        [0, 'rgba(148, 242, 198, 0.24)'],
        [0.45, 'rgba(72, 188, 152, 0.1)'],
        [1, 'rgba(32, 118, 96, 0)']
      ])
    };
    return glowCanvases;
  }

  // --- Scenery Piece Drawing (optional SpriteData sprite + canvas fallbacks) ---

  function drawTorchFlameAndSparks(ctx, cx, cy, now, phase, reduced) {
    var flicker = reduced ? 0 : Math.sin(now * 0.017 + phase) * 1.4 + Math.sin(now * 0.031 + phase * 1.7) * 0.7;
    var hScale = reduced ? 1 : 0.92 + 0.14 * Math.sin(now * 0.023 + phase * 1.3);

    ctx.save();
    // Outer orange flame
    ctx.fillStyle = 'rgba(245, 116, 28, 0.9)';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 2);
    ctx.quadraticCurveTo(cx - 5.5, cy - 3.5 * hScale, cx + flicker * 0.7, cy - 11.5 * hScale);
    ctx.quadraticCurveTo(cx + 5.5, cy - 3.5 * hScale, cx, cy + 2);
    ctx.closePath();
    ctx.fill();

    // Inner bright yellow flame
    ctx.fillStyle = 'rgba(255, 224, 112, 0.95)';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 1);
    ctx.quadraticCurveTo(cx - 2.8, cy - 2.5 * hScale, cx + flicker * 0.45, cy - 7.5 * hScale);
    ctx.quadraticCurveTo(cx + 2.8, cy - 2.5 * hScale, cx, cy + 1);
    ctx.closePath();
    ctx.fill();

    // Hot white-gold core
    ctx.fillStyle = 'rgba(255, 250, 210, 0.9)';
    ctx.beginPath();
    ctx.arc(cx + flicker * 0.2, cy - 2.2, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Few rising sparks (suppressed in reduced motion)
    if (!reduced) {
      for (var s = 0; s < 3; s++) {
        var u = ((now * 0.00095 + phase * 0.37 + s * 0.33) % 1);
        var sx = cx + Math.sin(u * 6.5 + phase + s * 2.1) * 4.5;
        var sy = cy - 6 - u * 16;
        var sa = (1 - u) * 0.85;
        ctx.fillStyle = s === 0
          ? 'rgba(255, 232, 130, ' + sa.toFixed(2) + ')'
          : 'rgba(255, 156, 56, ' + sa.toFixed(2) + ')';
        ctx.fillRect(Math.round(sx), Math.round(sy), 1.6, 1.6);
      }
    }
    ctx.restore();
  }

  function drawCellBlinkingEyes(ctx, px, py, now, phase, reduced) {
    // Periodic blink: closed for ~0.22s every ~5.4s
    var cycle = (now * 0.001 + phase * 1.9) % 5.4;
    if (!reduced && cycle < 0.22) return;
    ctx.save();
    ctx.fillStyle = 'rgba(222, 198, 128, 0.62)';
    ctx.fillRect(px + 20, py + 22, 2.2, 1.8);
    ctx.fillRect(px + 26, py + 22, 2.2, 1.8);
    ctx.restore();
  }

  function drawDungeonWallFallback(ctx, piece, px, py, vis, now, reduced) {
    var k = piece.kind;
    ctx.save();
    if (k === 'd_torch') {
      // Iron wall bracket + unlit wooden torch head (~34px tall)
      ctx.fillStyle = '#2d2b2a';
      ctx.fillRect(px + 21, py + 28, 6, 11);
      ctx.fillStyle = '#474340';
      ctx.fillRect(px + 19, py + 31, 10, 3);
      // Wooden torch shaft
      ctx.fillStyle = '#5c4128';
      ctx.fillRect(px + 22, py + 18, 4, 16);
      // Iron cup & charred head
      ctx.fillStyle = '#383432';
      ctx.fillRect(px + 20, py + 15, 8, 4);
      ctx.fillStyle = '#4e3722';
      ctx.fillRect(px + 21, py + 11, 6, 5);
      ctx.restore();
      return { flameX: px + 24, flameY: py + 11 };
    }

    if (k === 'd_cell' || k === 'd_cell_bones') {
      // Barred iron cell front, exactly 1 tile wide
      ctx.fillStyle = 'rgba(6, 5, 5, 0.88)';
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 47);
      ctx.lineTo(px + 4, py + 16);
      ctx.quadraticCurveTo(px + 24, py + 3, px + 44, py + 16);
      ctx.lineTo(px + 44, py + 47);
      ctx.closePath();
      ctx.fill();

      // Stone arch trim
      ctx.strokeStyle = 'rgba(92, 82, 70, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Skeleton hunched inside cell for d_cell_bones
      if (k === 'd_cell_bones') {
        ctx.fillStyle = 'rgba(182, 172, 148, 0.62)';
        ctx.beginPath();
        ctx.arc(px + 25, py + 29, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(18, 16, 14, 0.85)';
        ctx.fillRect(px + 23, py + 28, 1.5, 1.5);
        ctx.fillRect(px + 26, py + 28, 1.5, 1.5);
        ctx.strokeStyle = 'rgba(170, 160, 136, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px + 18, py + 43);
        ctx.lineTo(px + 24, py + 35);
        ctx.lineTo(px + 31, py + 43);
        ctx.moveTo(px + 21, py + 39);
        ctx.lineTo(px + 28, py + 39);
        ctx.stroke();
      }

      // Vertical iron bars & horizontal crossbar
      ctx.fillStyle = '#3c3e42';
      for (var bx = 9; bx <= 39; bx += 7.5) {
        ctx.fillRect(px + bx - 1, py + 11, 2.2, 36);
      }
      ctx.fillStyle = '#4c4f54';
      ctx.fillRect(px + 4, py + 24, 40, 2.6);
      ctx.fillRect(px + 4, py + 44, 40, 2.6);
      ctx.restore();
      return null;
    }

    if (k === 'd_chains') {
      ctx.strokeStyle = '#5c6066';
      ctx.lineWidth = 1.8;
      // Wall bolt ring
      ctx.beginPath();
      ctx.arc(px + 24, py + 12, 3.2, 0, Math.PI * 2);
      ctx.stroke();
      // Left & right hanging chain links
      for (var side = -1; side <= 1; side += 2) {
        var cx = px + 24 + side * 7;
        for (var l = 0; l < 4; l++) {
          ctx.beginPath();
          ctx.ellipse(cx + (l === 0 ? -side * 2 : 0), py + 17 + l * 5, 1.7, 2.8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Shackle cuff
        ctx.beginPath();
        ctx.arc(cx, py + 38, 3.8, -0.3, Math.PI * 1.15);
        ctx.stroke();
      }
      ctx.restore();
      return null;
    }

    if (k === 'd_skulls') {
      // Recessed stone niche
      ctx.fillStyle = 'rgba(10, 8, 7, 0.78)';
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 36);
      ctx.lineTo(px + 10, py + 18);
      ctx.quadraticCurveTo(px + 24, py + 8, px + 38, py + 18);
      ctx.lineTo(px + 38, py + 36);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(98, 86, 72, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // 3 stacked weathered skulls
      var skulls = [[18, 30], [30, 30], [24, 22]];
      for (var si = 0; si < skulls.length; si++) {
        var sx = px + skulls[si][0];
        var sy = py + skulls[si][1];
        ctx.fillStyle = '#afa48e';
        ctx.beginPath();
        ctx.arc(sx, sy, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#181412';
        ctx.fillRect(sx - 2.3, sy - 0.8, 1.6, 1.6);
        ctx.fillRect(sx + 0.8, sy - 0.8, 1.6, 1.6);
      }
      ctx.restore();
      return null;
    }

    if (k === 'd_banner') {
      // Wooden cross-rod
      ctx.fillStyle = '#4a3827';
      ctx.fillRect(px + 11, py + 8, 26, 3);
      // Faded tattered cloth banner
      ctx.fillStyle = piece.variant === 1 ? '#4d3b2b' : '#592929';
      ctx.strokeStyle = 'rgba(138, 114, 84, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 11);
      ctx.lineTo(px + 34, py + 11);
      ctx.lineTo(px + 33, py + 38);
      ctx.lineTo(px + 27, py + 32);
      ctx.lineTo(px + 23, py + 41);
      ctx.lineTo(px + 18, py + 34);
      ctx.lineTo(px + 14, py + 39);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Subtle faded emblem stripe
      ctx.fillStyle = 'rgba(176, 148, 98, 0.35)';
      ctx.fillRect(px + 22, py + 14, 4, 15);
      ctx.restore();
      return null;
    }

    ctx.restore();
    return null;
  }

  function drawDungeonFloorFallback(ctx, piece, px, py) {
    var k = piece.kind;
    ctx.save();

    if (k === 'd_barrel') {
      // Pushed up against wall above (py - 8 .. py + 23), lower half clear
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 22, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a3d24';
      ctx.strokeStyle = '#24170c';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 8, 10.5, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Lid & iron hoops
      ctx.fillStyle = '#6c4b2d';
      ctx.beginPath();
      ctx.ellipse(px + 24, py - 3, 8.5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#3b3e42';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 4);
      ctx.quadraticCurveTo(px + 24, py + 7, px + 34, py + 4);
      ctx.moveTo(px + 14.5, py + 13);
      ctx.quadraticCurveTo(px + 24, py + 16, px + 33.5, py + 13);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (k === 'd_crate') {
      // Pushed up against wall above (py - 6 .. py + 23), lower half clear
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fillRect(px + 12, py + 19, 24, 5);
      ctx.fillStyle = '#5e452b';
      ctx.strokeStyle = '#23180e';
      ctx.lineWidth = 1.4;
      ctx.fillRect(px + 13, py - 5, 22, 26);
      ctx.strokeRect(px + 13, py - 5, 22, 26);
      ctx.fillStyle = '#705434';
      ctx.fillRect(px + 14, py - 4, 20, 6);
      ctx.strokeStyle = '#332415';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(px + 13, py + 2);
      ctx.lineTo(px + 35, py + 2);
      ctx.moveTo(px + 15, py + 4);
      ctx.lineTo(px + 33, py + 19);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (k === 'd_rack') {
      // Old timber weapon rack against wall (py - 11 .. py + 23)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(px + 8, py + 19, 32, 4);
      ctx.fillStyle = '#4f3822';
      ctx.fillRect(px + 10, py - 6, 3.5, 26);
      ctx.fillRect(px + 34.5, py - 6, 3.5, 26);
      ctx.fillRect(px + 9, py + 4, 30, 3);
      ctx.fillRect(px + 9, py + 15, 30, 3);
      // Old rusted spear & blade leaning in rack
      ctx.strokeStyle = '#6c5a46';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + 17, py + 19);
      ctx.lineTo(px + 19, py - 10);
      ctx.stroke();
      ctx.fillStyle = '#7e8790';
      ctx.beginPath();
      ctx.moveTo(px + 19, py - 13);
      ctx.lineTo(px + 16.5, py - 7);
      ctx.lineTo(px + 21.5, py - 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#788088';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(px + 28, py + 18);
      ctx.lineTo(px + 28, py - 4);
      ctx.stroke();
      ctx.strokeStyle = '#5c4b36';
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 13);
      ctx.lineTo(px + 32, py + 13);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (k === 'd_bones') {
      ctx.strokeStyle = 'rgba(178, 168, 146, 0.62)';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 29);
      ctx.lineTo(px + 31, py + 23);
      ctx.moveTo(px + 18, py + 21);
      ctx.lineTo(px + 29, py + 33);
      ctx.stroke();
      ctx.fillStyle = 'rgba(176, 166, 144, 0.58)';
      ctx.beginPath();
      ctx.arc(px + 32, py + 31, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (k === 'd_rubble') {
      ctx.fillStyle = 'rgba(84, 76, 66, 0.68)';
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 32);
      ctx.lineTo(px + 19, py + 25);
      ctx.lineTo(px + 26, py + 28);
      ctx.lineTo(px + 24, py + 34);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(104, 94, 82, 0.62)';
      ctx.fillRect(px + 27, py + 31, 6, 4);
      ctx.fillRect(px + 19, py + 20, 4, 3);
      ctx.fillRect(px + 12, py + 25, 3, 3);
      ctx.restore();
      return;
    }

    if (k === 'd_straw') {
      ctx.strokeStyle = 'rgba(154, 128, 74, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      var wisps = [
        [10, 22, 27, 19],
        [14, 27, 35, 25],
        [12, 32, 31, 35],
        [18, 21, 33, 31],
        [16, 35, 28, 26]
      ];
      ctx.beginPath();
      for (var wi = 0; wi < wisps.length; wi++) {
        ctx.moveTo(px + wisps[wi][0], py + wisps[wi][1]);
        ctx.lineTo(px + wisps[wi][2], py + wisps[wi][3]);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (k === 'd_cobweb') {
      var isRight = piece.corner === 'tr';
      var ox = isRight ? px + TILE_SIZE - 1 : px + 1;
      var oy = py + 1;
      var sx = isRight ? -1 : 1;
      ctx.strokeStyle = 'rgba(196, 200, 206, 0.32)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      // Radial spokes
      var spokes = [
        [20, 1],
        [17, 9],
        [12, 15],
        [4, 19]
      ];
      for (var sp = 0; sp < spokes.length; sp++) {
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + sx * spokes[sp][0], oy + spokes[sp][1]);
      }
      // Concentric web threads
      var rings = [6, 11, 16];
      for (var r = 0; r < rings.length; r++) {
        var rad = rings[r];
        ctx.moveTo(ox + sx * rad, oy + 1);
        ctx.quadraticCurveTo(ox + sx * (rad * 0.55), oy + rad * 0.55, ox + sx * 1, oy + rad);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  function drawMarshFallback(ctx, piece, px, py, vis, now, reduced) {
    var k = piece.kind;
    ctx.save();

    if (k === 'd_cattail') {
      var sway = vis && !reduced ? Math.sin(now * 0.0022 + piece.phase) * 2.2 : 0;
      var blades = [
        [16, 38, 12, 14],
        [22, 39, 20, 10],
        [28, 39, 31, 13],
        [33, 37, 37, 18]
      ];
      ctx.lineCap = 'round';
      for (var b = 0; b < blades.length; b++) {
        ctx.strokeStyle = b % 2 === 0 ? 'rgba(72, 106, 56, 0.85)' : 'rgba(94, 124, 66, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + blades[b][0], py + blades[b][1]);
        ctx.quadraticCurveTo(
          px + (blades[b][0] + blades[b][2]) * 0.5 + sway * 0.4,
          py + 26,
          px + blades[b][2] + sway,
          py + blades[b][3]
        );
        ctx.stroke();
      }
      // Two dark-brown cattail heads
      ctx.fillStyle = '#5c3c22';
      ctx.fillRect(px + 18.5 + sway, py + 12, 3.2, 8);
      ctx.fillRect(px + 29.5 + sway, py + 15, 3.2, 7.5);
      ctx.restore();
      return;
    }

    if (k === 'd_stump') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 36, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4d3b2b';
      ctx.strokeStyle = '#1e160f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 12, py + 35);
      ctx.lineTo(px + 15, py + 21);
      ctx.lineTo(px + 33, py + 21);
      ctx.lineTo(px + 36, py + 35);
      ctx.lineTo(px + 30, py + 33);
      ctx.lineTo(px + 24, py + 37);
      ctx.lineTo(px + 18, py + 33);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Pale wood cut top & moss patch
      ctx.fillStyle = '#755f46';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 21, 9, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(78, 122, 62, 0.72)';
      ctx.beginPath();
      ctx.ellipse(px + 17, py + 31, 4, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (k === 'd_mushrooms') {
      var caps = [
        [17, 33, 4.5, 5],
        [25, 30, 5.5, 7],
        [32, 34, 3.8, 4.5]
      ];
      for (var mi = 0; mi < caps.length; mi++) {
        var mx = px + caps[mi][0];
        var my = py + caps[mi][1];
        var mr = caps[mi][2];
        var mh = caps[mi][3];
        ctx.fillStyle = '#9aa896';
        ctx.fillRect(mx - 1.3, my - mh, 2.6, mh);
        ctx.fillStyle = vis ? '#79c9a8' : '#4a6b5e';
        ctx.beginPath();
        ctx.ellipse(mx, my - mh, mr, mr * 0.58, 0, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (k === 'd_lily') {
      var bob = vis && !reduced ? Math.sin(now * 0.0024 + piece.phase) * 1.6 : 0;
      var ly = py + 26 + bob;
      // Main notched lily pad
      ctx.fillStyle = '#316140';
      ctx.strokeStyle = '#1b3a25';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px + 22, ly);
      ctx.arc(px + 22, ly, 9.5, 0.25, Math.PI * 1.92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Smaller companion pad
      ctx.fillStyle = '#3b704a';
      ctx.beginPath();
      ctx.moveTo(px + 33, ly + 6);
      ctx.arc(px + 33, ly + 6, 5.5, 1.3, Math.PI * 2.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (piece.variant === 0) {
        ctx.fillStyle = '#d4d8b8';
        ctx.beginPath();
        ctx.arc(px + 21, ly - 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (k === 'd_boat') {
      var bBob = vis && !reduced ? Math.sin(now * 0.0018 + piece.phase) * 1.2 : 0;
      var by = py + 26 + bBob;
      // 2 tiles wide (px + 6 .. px + 90), half-sunken weathered rowing boat
      ctx.fillStyle = 'rgba(6, 18, 24, 0.45)';
      ctx.beginPath();
      ctx.ellipse(px + 48, by + 9, 36, 9, 0.06, 0, Math.PI * 2);
      ctx.fill();

      // Hull body
      ctx.fillStyle = '#4a3a2a';
      ctx.strokeStyle = '#1d1610';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 10, by - 2);
      ctx.quadraticCurveTo(px + 48, by - 14, px + 84, by + 3);
      ctx.quadraticCurveTo(px + 68, by + 15, px + 26, by + 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dark waterlogged interior & ribs
      ctx.fillStyle = '#1b2c30';
      ctx.beginPath();
      ctx.moveTo(px + 18, by);
      ctx.quadraticCurveTo(px + 48, by - 8, px + 75, by + 3);
      ctx.quadraticCurveTo(px + 60, by + 10, px + 28, by + 8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#634f3a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + 33, by - 3);
      ctx.lineTo(px + 31, by + 8);
      ctx.moveTo(px + 50, by - 4);
      ctx.lineTo(px + 48, by + 9);
      ctx.stroke();

      // Water ripple lapping over sunken right bow
      ctx.strokeStyle = 'rgba(136, 212, 214, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 58, by + 7);
      ctx.quadraticCurveTo(px + 72, by + 4, px + 86, by + 8);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (k === 'd_lantern') {
      // Crooked thin wooden post (distinct from straight thick mooring bollard) with hanging green lantern
      ctx.strokeStyle = '#3b2e22';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 20, py + 39);
      ctx.quadraticCurveTo(px + 17, py + 23, px + 23, py + 9);
      ctx.lineTo(px + 32, py + 12);
      ctx.stroke();
      // Hanging wire & small green lantern
      ctx.strokeStyle = '#5e5a4c';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px + 31, py + 12);
      ctx.lineTo(px + 31, py + 16);
      ctx.stroke();
      ctx.fillStyle = vis ? '#7ee894' : '#3a5e44';
      ctx.strokeStyle = '#2a2a24';
      ctx.lineWidth = 1.2;
      ctx.fillRect(px + 28, py + 16, 6, 8);
      ctx.strokeRect(px + 28, py + 16, 6, 8);
      if (vis) {
        ctx.fillStyle = '#e8ffd8';
        ctx.fillRect(px + 30, py + 18, 2, 4);
      }
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  function drawForestFallback(ctx, piece, px, py, vis, now, reduced) {
    var k = piece.kind;
    ctx.save();

    if (k === 'd_burnt_stump') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 37, 13, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#262220';
      ctx.strokeStyle = '#121010';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 13, py + 36);
      ctx.lineTo(px + 16, py + 19);
      ctx.lineTo(px + 22, py + 23);
      ctx.lineTo(px + 28, py + 17);
      ctx.lineTo(px + 33, py + 22);
      ctx.lineTo(px + 35, py + 36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Charred crack with subtle warm ember inside
      if (vis) {
        var ep = reduced ? 0.65 : 0.45 + 0.35 * Math.sin(now * 0.005 + piece.phase);
        ctx.strokeStyle = 'rgba(235, 108, 36, ' + ep.toFixed(2) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 23, py + 25);
        ctx.lineTo(px + 25, py + 33);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (k === 'd_ash_heap') {
      ctx.fillStyle = 'rgba(20, 18, 17, 0.35)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 34, 15, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5c5854';
      ctx.strokeStyle = '#2d2a28';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 34);
      ctx.quadraticCurveTo(px + 24, py + 18, px + 38, py + 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7c7772';
      ctx.beginPath();
      ctx.ellipse(px + 22, py + 29, 7, 3.2, -0.15, 0, Math.PI * 2);
      ctx.fill();
      if (vis) {
        ctx.fillStyle = 'rgba(255, 142, 54, 0.72)';
        ctx.fillRect(px + 20, py + 28, 2, 2);
        ctx.fillRect(px + 28, py + 31, 1.8, 1.8);
      }
      ctx.restore();
      return;
    }

    if (k === 'd_anvil') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 38, 17, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Heavy iron base
      ctx.fillStyle = '#36393f';
      ctx.strokeStyle = '#121316';
      ctx.lineWidth = 1.5;
      ctx.fillRect(px + 13, py + 30, 22, 8);
      ctx.strokeRect(px + 13, py + 30, 22, 8);
      // Waist
      ctx.fillStyle = '#2c2f34';
      ctx.fillRect(px + 17, py + 23, 14, 8);
      ctx.strokeRect(px + 17, py + 23, 14, 8);
      // Horn & flat face
      ctx.fillStyle = '#4e545d';
      ctx.beginPath();
      ctx.moveTo(px + 7, py + 19);
      ctx.lineTo(px + 16, py + 15);
      ctx.lineTo(px + 39, py + 15);
      ctx.lineTo(px + 37, py + 24);
      ctx.lineTo(px + 15, py + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Highlight on top face
      ctx.fillStyle = '#8b95a3';
      ctx.fillRect(px + 17, py + 16, 20, 2.5);
      ctx.restore();
      return;
    }

    if (k === 'd_gibbet') {
      var sway = vis && !reduced ? Math.sin(now * 0.002 + piece.phase) * 1.4 : 0;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px + 20, py + 40, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Charred gallows post
      ctx.strokeStyle = '#382f28';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(px + 15, py + 40);
      ctx.lineTo(px + 15, py + 7);
      ctx.lineTo(px + 32, py + 7);
      ctx.moveTo(px + 15, py + 14);
      ctx.lineTo(px + 22, py + 7);
      ctx.stroke();
      // Hanging iron cage
      ctx.strokeStyle = '#6c737c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 30, py + 7);
      ctx.lineTo(px + 30 + sway, py + 15);
      ctx.stroke();
      ctx.strokeRect(px + 25 + sway, py + 15, 10, 13);
      ctx.beginPath();
      ctx.moveTo(px + 28 + sway, py + 15);
      ctx.lineTo(px + 28 + sway, py + 28);
      ctx.moveTo(px + 32 + sway, py + 15);
      ctx.lineTo(px + 32 + sway, py + 28);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (k === 'd_cart') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 36, 17, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Broken charred cart bed
      ctx.fillStyle = '#3b3026';
      ctx.strokeStyle = '#18130f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 8, py + 28);
      ctx.lineTo(px + 36, py + 20);
      ctx.lineTo(px + 39, py + 29);
      ctx.lineTo(px + 11, py + 35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Broken spoked wheel
      ctx.strokeStyle = '#5a4938';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(px + 24, py + 31, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px + 16, py + 31);
      ctx.lineTo(px + 32, py + 31);
      ctx.moveTo(px + 24, py + 23);
      ctx.lineTo(px + 24, py + 39);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  function tryDrawScenerySprite(ctx, piece, px, py, backingScale, vis, now, reduced) {
    var S = getSprites();
    if (!S || !S.isReady || !S.isReady(piece.kind)) return null;
    var metrics = S.getSpriteMetrics(piece.kind);
    if (!metrics) return null;

    var anchorX = px + TILE_SIZE * 0.5;
    var anchorY = py + TILE_SIZE - 6;
    var rot = 0;
    var dy = 0;

    if (piece.layer === 'wall') {
      anchorY = piece.kind === 'd_torch' ? py + 41 : py + TILE_SIZE;
    } else if (piece.layer === 'floor_tall') {
      // Pushed up against wall above so lower half of tile stays clear
      anchorY = py + 23;
    } else if (piece.kind === 'd_boat') {
      anchorX = px + TILE_SIZE;
      anchorY = py + 38;
      if (vis && !reduced) dy = Math.sin(now * 0.0018 + piece.phase) * 1.2;
    } else if (piece.kind === 'd_lily') {
      anchorY = py + 36;
      if (vis && !reduced) dy = Math.sin(now * 0.0024 + piece.phase) * 1.6;
    } else if (piece.kind === 'd_cattail') {
      anchorY = py + 39;
      if (vis && !reduced) rot = Math.sin(now * 0.0022 + piece.phase) * 0.045;
    } else {
      anchorY = py + 40;
    }

    var res = S.drawSingleSprite(ctx, piece.kind, anchorX, anchorY, {
      backingScale: backingScale,
      transform: { dy: dy, rotation: rot }
    });
    if (!res) return null;
    if (piece.kind === 'd_torch') {
      return { flameX: anchorX, flameY: res.topY + 5 };
    }
    if (piece.kind === 'd_lantern') {
      return { glowX: anchorX + 11, glowY: res.topY + 34 };
    }
    return { drew: true };
  }

  // Draws all visible/explored scenery in view, then additive glows clipped strictly to visible tiles.
  function drawSceneryAndGlows(ctx, state, startCol, endCol, startRow, endRow, camX, camY, now, opts) {
    var D = getDecor();
    if (!D || !state || !state.map) return;
    var map = state.map;
    var w = map.width;
    var decor = D.getDecorForMap(map, state.floor, state.seed);
    if (!decor || !decor.pieces || decor.pieces.length === 0) return;

    var reduced = !!(opts && opts.reducedMotion);
    var backingScale = (opts && opts.backingScale) || 2;
    var isMarsh = !!(opts && opts.isMarsh);
    var isForest = !!(opts && opts.isForest) || !!decor.isForest;
    var flickerGlobal = opts && typeof opts.flicker === 'number' ? opts.flicker : 1;
    var visionRadius = (opts && opts.visionRadius) || 6;

    var glows = [];

    for (var i = 0; i < decor.pieces.length; i++) {
      var p = decor.pieces[i];
      var spanW = p.spanW || 1;
      // Viewport cull (include 1-tile padding for tall pieces / 2-tile boats)
      if (p.x + spanW - 1 < startCol - 1 || p.x > endCol + 1 || p.y < startRow - 1 || p.y > endRow + 1) {
        continue;
      }
      // Dynamic check (critical for Floor 9 floods changing tiles!)
      if (!D.isPieceValidAt(p, map)) continue;

      var tileIdx = p.y * w + p.x;
      var vis = state.visible[tileIdx] === 1;
      var exp = map.explored[tileIdx] === 1;

      if (spanW === 2) {
        var tileIdx2 = p.y * w + (p.x + 1);
        var vis2 = state.visible[tileIdx2] === 1;
        var exp2 = map.explored[tileIdx2] === 1;
        // Never draw a 2-tile piece if either tile is unexplored
        if ((!vis && !exp) || (!vis2 && !exp2)) continue;
        vis = vis || vis2;
      } else {
        if (!vis && !exp) continue;
      }

      var px = p.x * TILE_SIZE - camX;
      var py = p.y * TILE_SIZE - camY;

      var light = 0;
      if (vis) {
        var d = state.distMap ? state.distMap[tileIdx] : 1;
        var minLight = isMarsh || isForest ? 0.34 : 0.22;
        light = Math.max(minLight, Math.min(1, (1 - d / (visionRadius + 1.6)) * flickerGlobal));
      }

      // Lower contrast than items & creatures; dimmed when seen but out of sight
      var pieceAlpha = opts && opts.newLook ? (vis ? 0.95 : 0.8) : (vis ? (0.58 + 0.30 * light) : 0.32);

      ctx.save();
      ctx.globalAlpha *= pieceAlpha;

      var spriteInfo = tryDrawScenerySprite(ctx, p, px, py, backingScale, vis, now, reduced);
      var flamePos = null;
      if (!spriteInfo) {
        if (p.layer === 'wall') {
          flamePos = drawDungeonWallFallback(ctx, p, px, py, vis, now, reduced);
        } else if (decor.isForest) {
          drawForestFallback(ctx, p, px, py, vis, now, reduced);
        } else if (!decor.isMarsh) {
          drawDungeonFloorFallback(ctx, p, px, py);
        } else {
          drawMarshFallback(ctx, p, px, py, vis, now, reduced);
        }
      } else if (spriteInfo.flameX !== undefined) {
        flamePos = spriteInfo;
      }

      ctx.restore();

      // Canvas overlays on top of sprite or fallback (only when currently visible!)
      if (vis) {
        if (p.kind === 'd_torch' && flamePos) {
          drawTorchFlameAndSparks(ctx, flamePos.flameX, flamePos.flameY, now, p.phase, reduced);
          glows.push({
            type: 'warm',
            x: flamePos.flameX,
            y: flamePos.flameY + 8,
            radius: 82,
            phase: p.phase
          });
        } else if (p.kind === 'd_cell' && p.hasEyes) {
          drawCellBlinkingEyes(ctx, px, py, now, p.phase, reduced);
        } else if (p.kind === 'd_lantern') {
          glows.push({
            type: 'green',
            x: spriteInfo && spriteInfo.glowX !== undefined ? spriteInfo.glowX : px + 31,
            y: spriteInfo && spriteInfo.glowY !== undefined ? spriteInfo.glowY : py + 20,
            radius: 74,
            phase: p.phase
          });
        } else if (p.kind === 'd_mushrooms') {
          glows.push({
            type: 'faint',
            x: px + 24,
            y: py + 28,
            radius: 40,
            phase: p.phase
          });
        }
      }
    }

    // Additive glows directly after scenery, strictly clipped to visible tiles so zero glow leaks into unexplored tiles
    if (glows.length === 0 || (opts && opts.newLook)) return;
    var canvases = ensureGlowCanvases();
    if (!canvases) return;

    ctx.save();
    if (typeof ctx.clip === 'function') {
      ctx.beginPath();
      for (var gy = startRow; gy <= endRow; gy++) {
        for (var gx = startCol; gx <= endCol; gx++) {
          if (state.visible[gy * w + gx] === 1) {
            var rx = gx * TILE_SIZE - camX;
            var ry = gy * TILE_SIZE - camY;
            ctx.moveTo(rx, ry);
            ctx.lineTo(rx + TILE_SIZE, ry);
            ctx.lineTo(rx + TILE_SIZE, ry + TILE_SIZE);
            ctx.lineTo(rx, ry + TILE_SIZE);
            ctx.closePath();
          }
        }
      }
      ctx.clip();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (var gi = 0; gi < glows.length; gi++) {
      var gl = glows[gi];
      var gImg = canvases[gl.type];
      if (!gImg) continue;
      var gf = reduced
        ? 1
        : 0.88 + 0.12 * Math.sin(now * 0.011 + gl.phase) + 0.05 * Math.sin(now * 0.029 + gl.phase * 2.1);
      var rad = gl.radius * (reduced ? 1 : 0.97 + 0.04 * Math.sin(now * 0.015 + gl.phase));
      ctx.globalAlpha = Math.max(0.2, Math.min(1, gf)) * (gl.type === 'warm' ? 1 : 0.5);
      ctx.drawImage(gImg, gl.x - rad, gl.y - rad, rad * 2, rad * 2);
    }
    ctx.restore();
  }

  NS.DecorDraw = {
    drawSceneryAndGlows: drawSceneryAndGlows
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.DecorDraw;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
