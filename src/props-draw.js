(function (root) {
  'use strict';

  // Draws the walk-up objects (props.js) and the ground of the stages they belong to.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var TILE = 48;

  // Object -> its own picture, then the older picture that stands in while that one is missing.
  // To swap art, replace the file or the first name; nothing else depends on it.
  var ART = {
    scale: ['p_scale', 'd_rack'],
    marfa: ['p_marfa'],
    fare: ['p_fare'],
    captive: ['p_captive'],
    captive_gone: ['p_cart'],
    ally: ['p_ally'],
    tallow_saint: ['p_tallow_saint'],
    sealed_coffin: ['p_sealed_coffin'],
    rusted_strongbox: ['p_rusted_strongbox'],
    toll_basket: ['p_toll_basket'],
    ash_jar: ['p_ash_jar'],
    trapdoor: ['p_trapdoor'],
    cedar_drawer: ['d_drawer'],
    dead_drawer: ['d_drawer'],
    bog_post: ['d_bog_post'],
    filing_cage: ['d_filing_cage'],
    tax_slips: ['d_tax_slips'],
    audit_desk: ['p_none'], // the desk is already there
    shelf: ['d_shelf'],
    shelf_burning: ['d_shelf_burning'],
    stack: ['d_dup_stack'],
    stack_burning: ['d_dup_stack_burning'],
    brazier: ['d_brazier'],
    brazier_out: ['d_brazier_out'],
    desk: ['d_desk'],
    candle: ['p_candle'],
    candle_out: ['p_candle_out']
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

  // Worn chapel flagstones with a broken wall line around them
  function drawChapel(ctx, state, camX, camY) {
    var r = state.map.chapel;
    eachTile(state, r, camX, camY, function (x, y, px, py, lit) {
      ctx.save();
      ctx.globalAlpha = lit ? 0.9 : 0.38;
      ctx.fillStyle = (x + y) % 2 ? '#3f4240' : '#393c3b';
      ctx.fillRect(px, py, TILE, TILE);
      ctx.strokeStyle = 'rgba(12,14,13,0.7)';
      ctx.lineWidth = 1.5;
      var cut = 14 + ((x * 13 + y * 7) % 20);
      ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
      ctx.beginPath();
      ctx.moveTo(px + cut, py);
      ctx.lineTo(px + cut, py + TILE);
      ctx.stroke();
      ctx.fillStyle = 'rgba(92,118,78,0.22)';
      ctx.fillRect(px + ((x * 23 + y * 31) % 34), py + ((x * 11 + y * 17) % 34), 12, 8);
      // Rubble where the walls stood
      ctx.fillStyle = '#5a5c56';
      for (var k = 0; k < 3; k++) {
        var q = ((x * 37 + y * 53 + k * 19) % 36) + 4;
        var s = 5 + ((x + y + k) % 3) * 2;
        if (y === r.y && x !== r.x + 2) ctx.fillRect(px + q, py + 1 + k, s, 5);
        if (y === r.y + r.h - 1 && x !== r.x + 2) ctx.fillRect(px + q, py + TILE - 7 - k, s, 5);
        if (x === r.x && y !== r.y + 2) ctx.fillRect(px + 1 + k, py + q, 5, s);
        if (x === r.x + r.w - 1 && y !== r.y + 2) ctx.fillRect(px + TILE - 7 - k, py + q, 5, s);
      }
      ctx.restore();
    });
  }

  // A piece of the camp's own picture, if it has loaded
  function campPiece(ctx, name, x, y, scale, lit) {
    var S = NS.Sprites;
    if (!S || !S.isReady(name)) return false;
    S.drawSingleSprite(ctx, name, x, y, { backingScale: scale, alpha: lit ? 1 : 0.4 });
    return true;
  }

  // Trodden ground, a fire fed with wanted posters, and bedrolls around it
  function drawCamp(ctx, state, camX, camY, now, scale) {
    var r = state.map.camp;
    var mx = r.x + (r.w >> 1);
    var my = r.y + (r.h >> 1);
    eachTile(state, r, camX, camY, function (x, y, px, py, lit) {
      if (state.map.tiles[y * state.map.width + x] !== NS.MapGen.TILE.FLOOR) return;
      var spot = (x * 7 + y * 13) % 11;
      ctx.save();
      ctx.globalAlpha = lit ? 1 : 0.4;
      var g = ctx.createRadialGradient(px + 24, py + 24, 4, px + 24, py + 24, 40);
      g.addColorStop(0, 'rgba(96,72,48,0.34)');
      g.addColorStop(1, 'rgba(96,72,48,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - 16, py - 16, 80, 80);
      if (x === mx && y === my && campPiece(ctx, 'p_campfire', px + 24, py + 42, scale, lit)) {
        if (lit) glow(ctx, px + 24, py + 24, 70, '255,140,54', 0.26 + 0.05 * Math.sin(now * 0.011));
      } else if (x === mx && y === my) {
        ctx.fillStyle = '#1b1512';
        ctx.beginPath();
        ctx.ellipse(px + 24, py + 27, 17, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        for (var k = 0; k < 8; k++) {
          var a = k * Math.PI / 4;
          ctx.fillStyle = k % 2 ? '#6b675f' : '#55524b';
          ctx.beginPath();
          ctx.ellipse(px + 24 + Math.cos(a) * 16, py + 27 + Math.sin(a) * 10, 4.5, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#cbb68a';
        ctx.fillRect(px + 14, py + 22, 8, 6);
        ctx.fillRect(px + 25, py + 28, 9, 6);
        if (lit) {
          glow(ctx, px + 24, py + 22, 70, '255,140,54', 0.34);
          var f = Math.sin(now * 0.011) * 2;
          [['#ff7a24', 9, 20], ['#ffc35a', 5, 12]].forEach(function (c) {
            ctx.fillStyle = c[0];
            ctx.beginPath();
            ctx.moveTo(px + 24 + f, py + 30 - c[2] - f);
            ctx.quadraticCurveTo(px + 24 + c[1] + 2, py + 26, px + 24, py + 31);
            ctx.quadraticCurveTo(px + 24 - c[1] - 2, py + 26, px + 24 + f, py + 30 - c[2] - f);
            ctx.fill();
          });
        }
      } else if ((spot === 1 || spot === 6) && campPiece(ctx, 'p_bedroll', px + 24, py + 40, scale, lit)) {
        // painted
      } else if (spot === 4 && campPiece(ctx, 'p_poster', px + 22, py + 36, scale, lit)) {
        // painted
      } else if (spot === 1 || spot === 6) {
        ctx.translate(px + 24, py + 26);
        ctx.rotate(spot === 1 ? 0.2 : -0.25);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(-18, -7, 38, 18);
        ctx.fillStyle = spot === 1 ? '#5a4632' : '#4a4d42';
        ctx.fillRect(-19, -9, 38, 17);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(-19, 4, 38, 4);
        ctx.fillStyle = '#8a7a60';
        ctx.fillRect(-19, -9, 9, 17);
      } else if (spot === 4) {
        ctx.translate(px + 22, py + 26);
        ctx.rotate(-0.4);
        ctx.fillStyle = '#b8a67c';
        ctx.fillRect(-7, -9, 14, 18);
        ctx.fillStyle = '#4a3a28';
        ctx.fillRect(-4, -6, 8, 6);
        ctx.fillRect(-5, 3, 10, 1.5);
      }
      ctx.restore();
    });
  }

  function drawFlat(ctx, state, name, x, y, camX, camY, scale, centred) {
    var s = seen(state, x, y);
    if (!s || !NS.Sprites || !NS.Sprites.isReady(name)) return false;
    ctx.save();
    if (s === 1) ctx.globalAlpha = 0.4;
    NS.Sprites.drawSingleSprite(ctx, name, x * TILE + 24 - camX, (centred ? y * TILE + 26 : (y + 1) * TILE) - camY, { backingScale: scale });
    ctx.restore();
    return s === 2;
  }

  // Counting House: vats, ink, ash, and the light under lamps, fires and the desk candle
  function drawOffice(ctx, state, camX, camY, now, scale) {
    var o = state.map.office;
    o.vats.forEach(function (v) {
      var wave = Math.floor(now / 900 + v.x * 0.37 + v.y * 0.61) % 2;
      if (!drawFlat(ctx, state, wave ? 'd_wax_vat_b' : 'd_wax_vat', v.x, v.y, camX, camY, scale)) return;
      if ((v.x + v.y) % 3 === 0) glow(ctx, v.x * TILE + 24 - camX, v.y * TILE + 24 - camY, 60, '255,84,40', 0.12);
    });
    o.ash.forEach(function (a) { drawFlat(ctx, state, a.stack ? 'd_dup_stack_ash' : 'd_shelf_ash', a.x, a.y, camX, camY, scale); });
    o.ink.forEach(function (i) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.35 + i.left * 0.16);
      drawFlat(ctx, state, 'd_ink_spill', i.x, i.y, camX, camY, scale, true);
      ctx.restore();
    });
    function light(x, y, r, rgb, a) {
      if (seen(state, x, y) !== 2) return;
      glow(ctx, x * TILE + 24 - camX, y * TILE + 30 - camY, r, rgb, a);
    }
    o.decor.forEach(function (d) { if (d.lamp) light(d.x, d.y, 150, '255,206,120', 0.26); });
    o.braziers.forEach(function (b) { if (!b.out) light(b.x, b.y, 120, '255,140,54', 0.3); });
    o.shelves.concat(o.stacks).forEach(function (s) { if (s.burn) light(s.x, s.y, 110, '255,120,40', 0.42); });
    if (o.desk) light(o.desk.x, o.desk.y, 190, o.green ? '92,245,140' : '255,200,110', 0.26);
  }

  function drawGround(ctx, state, camX, camY, now, scale) {
    if (state.map.office) drawOffice(ctx, state, camX, camY, now, scale);
    if (state.map.house) drawHouse(ctx, state, camX, camY);
    if (state.map.chapel) drawChapel(ctx, state, camX, camY);
    if (state.map.camp) drawCamp(ctx, state, camX, camY, now, scale);
  }

  // Everything standing: for the renderer's depth sorting
  function listStanding(state) {
    var out = NS.Props.list(state.map).filter(function (p) {
      return !p.gone && seen(state, p.x, p.y);
    }).map(function (p) {
      return { kind: p.kind === 'captive' && p.used ? 'captive_gone' : p.kind, x: p.x, y: p.y, used: p.used, prop: p };
    });
    var o = state.map.office;
    if (o) {
      var put = function (kind, x, y) {
        if (seen(state, x, y)) out.push({ kind: kind, x: x, y: y, plain: true });
      };
      o.shelves.forEach(function (s) { put(s.burn ? 'shelf_burning' : 'shelf', s.x, s.y); });
      o.stacks.forEach(function (s) { if (!s.gone) put(s.burn ? 'stack_burning' : 'stack', s.x, s.y); });
      o.braziers.forEach(function (b) { put(b.out ? 'brazier_out' : 'brazier', b.x, b.y); });
      o.decor.forEach(function (d) { put(d.kind, d.wide === 2 && d.kind === 'bailiff_down' ? d.x + 0.5 : d.x, d.y); });
      if (o.desk) put('desk', o.desk.x, o.desk.y);
    }
    var v = state.map.vigil;
    (v ? v.candles : []).forEach(function (c) {
      if (seen(state, c.x, c.y)) out.push({ kind: c.lit ? 'candle' : 'candle_out', x: c.x, y: c.y, plain: true });
    });
    var a = state.map.ally;
    if (a) {
      var at = glide(a);
      out.push({ kind: 'ally', x: at.x, y: at.y, plain: true, body: true });
    }
    return out;
  }

  // The freed hunter walks between tiles instead of jumping
  var walker = null;
  function glide(a) {
    var now = Date.now();
    var w = walker;
    if (!w || w.of !== a.x + ',' + a.y) {
      var from = w && Math.abs(w.x - a.x) + Math.abs(w.y - a.y) < 3 ? { x: w.x, y: w.y } : { x: a.x, y: a.y };
      w = walker = { of: a.x + ',' + a.y, from: from, at: now, x: from.x, y: from.y };
    }
    var u = Math.min(1, (now - w.at) / 130);
    w.x = w.from.x + (a.x - w.from.x) * u;
    w.y = w.from.y + (a.y - w.from.y) * u;
    return w;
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

  function drawCandleShape(ctx, used, now, lit, reduced) {
    ctx.fillStyle = '#2c2620';
    ctx.beginPath();
    ctx.ellipse(0, -1, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9c79a';
    ctx.fillRect(-4, -24, 8, 23);
    ctx.fillStyle = '#b8a272';
    ctx.fillRect(2, -20, 2, 19);
    ctx.fillStyle = '#e8dcb8';
    ctx.fillRect(-5, -25, 5, 6);
    ctx.fillStyle = '#1a1410';
    ctx.fillRect(-0.5, -28, 1.5, 4);
    if (!lit) return;
    var f = reduced ? 0 : Math.sin(now * 0.013) * 1.4;
    glow(ctx, 0, -30, 58, '255,190,96', 0.36);
    ctx.fillStyle = '#ff9a34';
    ctx.beginPath();
    ctx.moveTo(f * 0.6, -42 - f);
    ctx.quadraticCurveTo(6, -32, 0, -26);
    ctx.quadraticCurveTo(-6, -32, f * 0.6, -42 - f);
    ctx.fill();
    ctx.fillStyle = '#fff0b8';
    ctx.beginPath();
    ctx.ellipse(0, -30, 1.8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // A bent old woman in a shawl, holding a taper
  function drawMarfaShape(ctx) {
    ctx.fillStyle = '#2d2a33';
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.quadraticCurveTo(-15, -34, -5, -46);
    ctx.lineTo(7, -46);
    ctx.quadraticCurveTo(16, -30, 15, 0);
    ctx.fill();
    ctx.fillStyle = '#5b3d38';
    ctx.beginPath();
    ctx.moveTo(-11, -26);
    ctx.quadraticCurveTo(-10, -56, 2, -57);
    ctx.quadraticCurveTo(13, -54, 13, -26);
    ctx.quadraticCurveTo(2, -18, -11, -26);
    ctx.fill();
    ctx.fillStyle = '#c9a98a';
    ctx.beginPath();
    ctx.ellipse(4, -46, 5.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawFareShape(ctx, used) {
    ctx.fillStyle = '#3a2c1d';
    ctx.fillRect(-3, -50, 6, 50);
    ctx.fillStyle = '#4b3a26';
    ctx.fillRect(-13, -46, 26, 20);
    ctx.strokeStyle = '#8b7a55';
    ctx.lineWidth = 2;
    ctx.strokeRect(-13, -46, 26, 20);
    ctx.fillStyle = used ? '#8b7a55' : '#0d0a07';
    ctx.fillRect(-7, -41, 14, 3);
  }

  function drawPerson(ctx, coat, hood) {
    ctx.fillStyle = '#2a2119';
    ctx.fillRect(-8, -12, 6, 12);
    ctx.fillRect(2, -12, 6, 12);
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(-12, -10);
    ctx.quadraticCurveTo(-13, -34, -6, -38);
    ctx.lineTo(6, -38);
    ctx.quadraticCurveTo(13, -34, 12, -10);
    ctx.fill();
    ctx.fillStyle = hood;
    ctx.beginPath();
    ctx.ellipse(0, -43, 8.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c69c78';
    ctx.beginPath();
    ctx.ellipse(1, -42, 5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCartShape(ctx) {
    ctx.fillStyle = '#4a3826';
    ctx.fillRect(-22, -22, 44, 14);
    ctx.fillStyle = '#5b4630';
    ctx.fillRect(-22, -22, 44, 3);
    ctx.strokeStyle = '#2e2217';
    ctx.lineWidth = 3;
    [-12, 12].forEach(function (x) {
      ctx.beginPath();
      ctx.arc(x, -7, 7, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  // Simple boxes and jars until their pictures are there: [width, height, colour, lid, band]
  function thing(w, h, body, lid, band) {
    return function (ctx, used) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2 + 3, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = body;
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.fillStyle = used ? '#0f0c09' : lid;
      ctx.fillRect(-w / 2 - 1, -h - 3, w + 2, 7);
      ctx.fillStyle = band;
      ctx.fillRect(-w / 2, -h * 0.55, w, 3);
      ctx.strokeStyle = '#120d09';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-w / 2, -h, w, h);
    };
  }

  var SHAPES = {
    // An iron lid in the ash, with light in its seams
    trapdoor: function (ctx, used, now, prop, reduced) {
      var p = reduced ? 0.6 : 0.5 + 0.25 * Math.sin(now * 0.003);
      glow(ctx, 0, -14, 70, '255,140,54', 0.3 * p + 0.12);
      ctx.fillStyle = '#6a625a';
      ctx.beginPath();
      ctx.ellipse(0, -12, 27, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,150,60,' + (0.55 + 0.4 * p) + ')';
      ctx.fillRect(-19, -25, 38, 25);
      ctx.fillStyle = '#2b2724';
      ctx.fillRect(-17, -23, 34, 21);
      ctx.fillStyle = '#3d3833';
      ctx.fillRect(-17, -23, 34, 4);
      ctx.strokeStyle = '#8c8074';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -11, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#6f665d';
      [[-14, -20], [12, -20], [-14, -6], [12, -6]].forEach(function (r) { ctx.fillRect(r[0], r[1], 2.5, 2.5); });
    },
    tallow_saint: thing(14, 30, '#c9b98a', '#7f9468', '#5b6b48'),
    sealed_coffin: thing(38, 18, '#6b4f33', '#7d5d3d', '#17120f'),
    rusted_strongbox: thing(26, 18, '#7a4a30', '#8c5838', '#4a2a1a'),
    toll_basket: thing(26, 17, '#8a7443', '#5a4a2a', '#4a3c20'),
    ash_jar: thing(20, 20, '#9a6a48', '#2a2522', '#6f4a30'),
    captive: function (ctx) {
      drawCartShape(ctx);
      drawPerson(ctx, '#54606a', '#3d474f');
      ctx.strokeStyle = '#a9adb0';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.quadraticCurveTo(-16, 2, -18, -10);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    captive_gone: drawCartShape,
    ally: function (ctx) {
      drawPerson(ctx, '#54606a', '#3d474f');
      ctx.fillStyle = '#6d5236';
      ctx.fillRect(4, -27, 17, 3);
      ctx.fillRect(16, -33, 2.5, 15);
    },
    scale: drawScaleShape,
    marfa: drawMarfaShape,
    fare: drawFareShape,
    candle: function (ctx, used, now, prop, reduced) { drawCandleShape(ctx, used, now, true, reduced); },
    candle_out: function (ctx, used, now) { drawCandleShape(ctx, used, now, false); }
  };

  // What the stage is counting, said above the one who counts it
  function getTags(state, lang) {
    var out = [];
    var a = state.map.ally;
    if (a) {
      var at = glide(a);
      out.push({ x: at.x, y: at.y, text: NS.I18n.t(lang, 'canvas.ally', { bolts: a.bolts }), bg: '#1c2f3d', fg: '#bfe0f5' });
    }
    var v = state.map.vigil;
    if (v && v.on) {
      var m = NS.Props.find(state.map, 'marfa');
      out.push({ x: m.x, y: m.y, text: NS.I18n.t(lang, 'canvas.vigil', { turns: v.left }), bg: '#3d2a12', fg: '#ffd98a' });
    }
    return out;
  }

  // One object, its feet at the bottom middle of its tile
  function drawStanding(ctx, state, item, camX, camY, now, backingScale, reduced) {
    var fx = item.x * TILE + TILE / 2 - camX;
    var fy = (item.y + 1) * TILE - 5 - camY;
    var lit = seen(state, Math.round(item.x), Math.round(item.y)) === 2;
    var near = !item.used && !item.plain && Math.abs(item.x - state.player.x) + Math.abs(item.y - state.player.y) === 1;
    var name = spriteFor(item.kind);
    ctx.save();
    if (!lit) ctx.globalAlpha = 0.45;
    // A ring on the ground says "this one can be touched"
    if (!item.used && !item.plain && lit) {
      var pulse = reduced ? 0.7 : 0.55 + 0.3 * Math.sin(now * 0.004);
      ctx.strokeStyle = 'rgba(245, 208, 107, ' + (near ? 0.95 : pulse * 0.6).toFixed(2) + ')';
      ctx.lineWidth = near ? 2.5 : 1.6;
      ctx.beginPath();
      ctx.ellipse(fx, fy - 2, 20, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (name && lit && item.kind === 'candle') glow(ctx, fx, fy - 30, 58, '255,190,96', 0.36);
    if (name && lit && item.kind === 'trapdoor') glow(ctx, fx, fy - 14, 70, '255,140,54', reduced ? 0.3 : 0.27 + 0.08 * Math.sin(now * 0.003));
    if (name) {
      NS.Sprites.drawSingleSprite(ctx, name, fx, fy, {
        backingScale: backingScale,
        tintColor: item.used && item.kind !== 'marfa' ? '#14100c' : null,
        tintAlpha: item.used && item.kind !== 'marfa' ? 0.45 : 0
      });
    } else if (SHAPES[item.kind]) {
      ctx.translate(fx, fy);
      SHAPES[item.kind](ctx, item.used, now, item.prop, reduced);
    }
    ctx.restore();
    if (item.kind === 'desk' && NS.Sprites && NS.Sprites.isReady('d_desk_candle')) {
      NS.Sprites.drawSingleSprite(ctx, state.map.office.green ? 'd_desk_candle_green' : 'd_desk_candle', fx + 4, fy - 72, { backingScale: backingScale, alpha: lit ? 1 : 0.45 });
    }
    if (item.prop && item.prop.relic && !item.used && lit) {
      return { gearId: item.prop.relic, x: fx - 24, y: fy - 62 };
    }
    return null;
  }

  NS.PropsDraw = {
    ART: ART,
    drawGround: drawGround,
    listStanding: listStanding,
    getTags: getTags,
    drawStanding: drawStanding
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.PropsDraw;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
