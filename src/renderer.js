(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  var TILE_SIZE = 48;
  var MINIMAP_TILE = 4;
  var SLIDE_MS = 120;
  var CANVAS_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", Consolas, monospace';

  function computeCamera(playerX, playerY, mapW, mapH, viewW, viewH, tile) {
    var worldW = mapW * tile;
    var worldH = mapH * tile;
    var targetX = (playerX + 0.5) * tile - viewW / 2;
    var targetY = (playerY + 0.5) * tile - viewH / 2;
    var maxX = Math.max(0, worldW - viewW);
    var maxY = Math.max(0, worldH - viewH);
    var x = Math.max(0, Math.min(maxX, targetX));
    var y = Math.max(0, Math.min(maxY, targetY));
    return {
      x: Math.round(x),
      y: Math.round(y)
    };
  }

  function prefersReducedMotion() {
    try {
      return !!(
        typeof root !== 'undefined' &&
        root.matchMedia &&
        root.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (err) {
      return false;
    }
  }

  function createRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var effects = {
      floats: [],
      flashes: [],
      cones: [],
      snaps: [],
      shake: null
    };

    var cam = {
      initialized: false,
      floor: -1,
      fromX: 0,
      fromY: 0,
      toX: 0,
      toY: 0,
      pFromX: 0,
      pFromY: 0,
      pToX: 0,
      pToY: 0,
      start: 0,
      duration: SLIDE_MS,
      lastHoriz: 1
    };

    function t(lang, key, params) {
      return NS.I18n ? NS.I18n.t(lang, key, params) : key;
    }

    function snapCamera(state) {
      if (!state || !state.map) {
        cam.initialized = false;
        return;
      }
      var target = computeCamera(
        state.player.x,
        state.player.y,
        state.map.width,
        state.map.height,
        canvas.width,
        canvas.height,
        TILE_SIZE
      );
      cam.initialized = true;
      cam.floor = state.floor;
      cam.fromX = target.x;
      cam.fromY = target.y;
      cam.toX = target.x;
      cam.toY = target.y;
      cam.pFromX = state.player.x * TILE_SIZE;
      cam.pFromY = state.player.y * TILE_SIZE;
      cam.pToX = state.player.x * TILE_SIZE;
      cam.pToY = state.player.y * TILE_SIZE;
      cam.start = 0;
      if (state.player.facing && state.player.facing.dx !== 0) {
        cam.lastHoriz = state.player.facing.dx > 0 ? 1 : -1;
      } else {
        cam.lastHoriz = 1;
      }
    }

    function sampleCamera(state, now) {
      var target = computeCamera(
        state.player.x,
        state.player.y,
        state.map.width,
        state.map.height,
        canvas.width,
        canvas.height,
        TILE_SIZE
      );
      var targetPx = state.player.x * TILE_SIZE;
      var targetPy = state.player.y * TILE_SIZE;

      if (state.player.facing && state.player.facing.dx !== 0) {
        cam.lastHoriz = state.player.facing.dx > 0 ? 1 : -1;
      }

      if (!cam.initialized || cam.floor !== state.floor || prefersReducedMotion()) {
        snapCamera(state);
        return {
          camX: cam.toX,
          camY: cam.toY,
          playerWorldX: cam.pToX,
          playerWorldY: cam.pToY
        };
      }

      var elapsed = Math.max(0, now - cam.start);
      var rawProgress = cam.duration > 0 ? Math.min(1, elapsed / cam.duration) : 1;
      var ease = 1 - (1 - rawProgress) * (1 - rawProgress);
      var curCamX = cam.fromX + (cam.toX - cam.fromX) * ease;
      var curCamY = cam.fromY + (cam.toY - cam.fromY) * ease;
      var curPx = cam.pFromX + (cam.pToX - cam.pFromX) * ease;
      var curPy = cam.pFromY + (cam.pToY - cam.pFromY) * ease;

      if (target.x !== cam.toX || target.y !== cam.toY || targetPx !== cam.pToX || targetPy !== cam.pToY) {
        cam.fromX = curCamX;
        cam.fromY = curCamY;
        cam.toX = target.x;
        cam.toY = target.y;
        cam.pFromX = curPx;
        cam.pFromY = curPy;
        cam.pToX = targetPx;
        cam.pToY = targetPy;
        cam.start = now;
        cam.duration = SLIDE_MS;
      }

      var curElapsed = Math.max(0, now - cam.start);
      var p = cam.duration > 0 ? Math.min(1, curElapsed / cam.duration) : 1;
      var e = 1 - (1 - p) * (1 - p);

      return {
        camX: Math.round(cam.fromX + (cam.toX - cam.fromX) * e),
        camY: Math.round(cam.fromY + (cam.toY - cam.fromY) * e),
        playerWorldX: Math.round(cam.pFromX + (cam.pToX - cam.pFromX) * e),
        playerWorldY: Math.round(cam.pFromY + (cam.pToY - cam.pFromY) * e)
      };
    }

    function spawnEvents(events, state) {
      var now = performance.now();
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        var sz = ev.size || 1;
        if (ev.type === 'descend') {
          if (state) snapCamera(state);
        } else if (ev.type === 'monster_hit') {
          effects.flashes.push({
            x: ev.x,
            y: ev.y,
            size: sz,
            color: ev.fire ? '#ff8b3d' : ev.effective ? '#f4e0b5' : '#96a0ab',
            start: now,
            duration: 240
          });
          effects.floats.push({
            x: ev.x + (sz - 1) * 0.5,
            y: ev.y,
            kind: 'monster_hit',
            amount: ev.amount,
            effective: ev.effective,
            color: ev.fire ? '#ff9f4d' : ev.effective ? '#fff0c4' : '#b2bcc7',
            start: now,
            duration: 720
          });
        } else if (ev.type === 'player_hit') {
          effects.flashes.push({
            x: ev.x,
            y: ev.y,
            size: 1,
            color: ev.kind === 'toxic' ? '#8fd14f' : '#e04840',
            start: now,
            duration: 280
          });
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'player_hit',
            amount: ev.amount,
            hitKind: ev.kind,
            color: ev.kind === 'toxic' ? '#a6e665' : '#ff6b63',
            start: now,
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
        } else if (ev.type === 'pickup') {
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'pickup',
            textKey: ev.textKey,
            slotKey: ev.slotKey || null,
            color: '#f2cc6d',
            start: now,
            duration: 740
          });
        } else if (ev.type === 'float_text') {
          effects.floats.push({
            x: ev.x + (sz - 1) * 0.5,
            y: ev.y,
            kind: 'key',
            textKey: ev.textKey,
            text: ev.text || '',
            color: ev.tone === 'mist' ? '#b8d7f0' : ev.tone === 'good' ? '#8ce399' : '#f2c15b',
            start: now,
            duration: 680
          });
        } else if (ev.type === 'fire_cone') {
          effects.cones.push({
            tiles: ev.tiles || [],
            start: now,
            duration: 380
          });
        } else if (ev.type === 'root_snap') {
          effects.snaps.push({
            x: ev.x,
            y: ev.y,
            start: now,
            duration: 440
          });
        } else if (ev.type === 'boss_phase2') {
          effects.flashes.push({
            x: ev.x,
            y: ev.y,
            size: sz,
            color: '#ff642e',
            start: now,
            duration: 380
          });
          if (!prefersReducedMotion()) {
            effects.shake = { start: now, duration: 340, mag: 6 };
          }
        }
      }
    }

    function resolveFloatText(flt, lang) {
      if (flt.kind === 'monster_hit') {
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
        return t(lang, flt.textKey || 'canvas.pickup_potion');
      }
      if (flt.textKey) {
        return t(lang, flt.textKey);
      }
      return flt.text || '';
    }

    function clearEffects() {
      effects.floats = [];
      effects.flashes = [];
      effects.cones = [];
      effects.snaps = [];
      effects.shake = null;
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

      // Detailed stone masonry blocks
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

      // Subtle bevel & moss speckles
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

      // Flagstone grout
      ctx.fillStyle = 'rgba(12, 9, 6, 0.36)';
      ctx.fillRect(px, py, TILE_SIZE, 1);
      ctx.fillRect(px, py, 1, TILE_SIZE);
      if (hash % 3 === 0) {
        ctx.fillRect(px + 24, py + 1, 1, 22);
      }
      // Mud / pebble detail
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
      // Dark pit opening
      ctx.fillStyle = '#0a0806';
      ctx.fillRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
      ctx.strokeStyle = exploredOnly ? '#5e6573' : '#c9a664';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
      // Descending stone steps
      for (var s = 0; s < 5; s++) {
        var inset = 8 + s * 3;
        var stepW = TILE_SIZE - inset * 2;
        ctx.fillStyle = exploredOnly
          ? 'rgb(' + (92 - s * 10) + ',' + (98 - s * 10) + ',' + (112 - s * 10) + ')'
          : 'rgb(' + (212 - s * 22) + ',' + (182 - s * 20) + ',' + (120 - s * 16) + ')';
        ctx.fillRect(px + inset, py + 8 + s * 6, stepW, 4);
      }
      // Bright downward chevron
      ctx.fillStyle = exploredOnly ? '#a4adbd' : '#fff2c2';
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 41);
      ctx.lineTo(px + 15, py + 31);
      ctx.lineTo(px + 33, py + 31);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawItem(item, px, py) {
      ctx.save();
      // Subtle floor halo so loot reads cleanly on dark stone
      ctx.fillStyle = 'rgba(240, 210, 145, 0.12)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 36, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (item.type === 'potion') {
        // Ruby potion bottle with cork and glass highlight
        ctx.fillStyle = '#c83d46';
        ctx.strokeStyle = '#f5dec9';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(px + 24, py + 29, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Bottle neck & cork
        ctx.fillStyle = '#d9c5a6';
        ctx.fillRect(px + 20, py + 13, 8, 7);
        ctx.strokeRect(px + 20, py + 13, 8, 7);
        ctx.fillStyle = '#8b5e34';
        ctx.fillRect(px + 21, py + 10, 6, 4);
        // Glass specular shine
        ctx.fillStyle = 'rgba(255, 240, 230, 0.7)';
        ctx.beginPath();
        ctx.arc(px + 20, py + 25, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.type === 'oil') {
        // Tall amber oil flask with wax seal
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
        // Neck + dark stopper
        ctx.fillStyle = '#6f481b';
        ctx.fillRect(px + 21, py + 12, 6, 7);
        ctx.strokeRect(px + 21, py + 12, 6, 7);
        // Golden liquid shimmer band
        ctx.fillStyle = '#f6cc68';
        ctx.fillRect(px + 18, py + 24, 12, 4);
      } else if (item.type === 'gear') {
        var gid = item.gearId;
        if (gid === 'boarhide_vest') {
          // Bulky studded brown vest icon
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
          // Brass studs
          ctx.fillStyle = '#e5be72';
          var studs = [[18, 22], [30, 22], [18, 30], [30, 30], [24, 26]];
          for (var s = 0; s < studs.length; s++) {
            ctx.fillRect(px + studs[s][0] - 1, py + studs[s][1] - 1, 3, 3);
          }
        } else if (gid === 'salt_charm') {
          // Pale braided salt pouch on cord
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
          // Salt cross weave
          ctx.strokeStyle = '#a4947a';
          ctx.beginPath();
          ctx.moveTo(px + 19, py + 24);
          ctx.lineTo(px + 29, py + 32);
          ctx.moveTo(px + 29, py + 24);
          ctx.lineTo(px + 19, py + 32);
          ctx.stroke();
        } else if (gid === 'flint_ring') {
          // Ring band with glowing orange ember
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
          // Pair of light-grey gauntlets
          ctx.fillStyle = '#c4cdd4';
          ctx.strokeStyle = '#2a3138';
          ctx.lineWidth = 1.6;
          // Left glove
          ctx.fillRect(px + 11, py + 18, 10, 17);
          ctx.strokeRect(px + 11, py + 18, 10, 17);
          ctx.fillRect(px + 19, py + 23, 4, 7);
          ctx.strokeRect(px + 19, py + 23, 4, 7);
          // Right glove
          ctx.fillRect(px + 27, py + 15, 10, 17);
          ctx.strokeRect(px + 27, py + 15, 10, 17);
          ctx.fillRect(px + 25, py + 20, 4, 7);
          ctx.strokeRect(px + 25, py + 20, 4, 7);
        } else if (gid === 'bog_boots') {
          // Pair of tall olive-brown boots
          ctx.fillStyle = '#627543';
          ctx.strokeStyle = '#e5ebd2';
          ctx.lineWidth = 1.5;
          // Left boot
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
          // Right boot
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
        } else {
          // Silver-etched medallion on chain with star glint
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
          // 4-point silver glint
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

    function drawCornerBadge(px, py, sizePx, text, bg, fg) {
      ctx.save();
      var bw = 13;
      var bh = 13;
      ctx.fillStyle = bg;
      ctx.fillRect(px + sizePx - bw - 2, py + 2, bw, bh);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(px + sizePx - bw - 1.5, py + 2.5, bw - 1, bh - 1);
      ctx.fillStyle = fg;
      ctx.font = 'bold 9.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px + sizePx - bw / 2 - 2, py + 9);
      ctx.restore();
    }

    function drawStateTag(centerX, topY, bottomY, text, bg, fg) {
      ctx.save();
      ctx.font = 'bold 10.5px ' + CANVAS_FONT;
      var w = Math.max(32, Math.ceil(ctx.measureText(text).width) + 10);
      var h = 15;
      var x = Math.round(centerX - w / 2);
      if (x < 3) x = 3;
      if (x + w > canvas.width - 3) x = canvas.width - 3 - w;
      var y = Math.round(topY - h - 2);
      if (y < 3) y = Math.round(bottomY + 2);
      if (y + h > canvas.height - 3) y = canvas.height - 3 - h;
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

    function drawDrowned(m, px, py, lang) {
      ctx.save();
      // Ground puddle shadow
      ctx.fillStyle = 'rgba(20, 38, 32, 0.55)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 42, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Heavy legs
      ctx.fillStyle = '#3b5248';
      ctx.strokeStyle = '#cfe0d4';
      ctx.lineWidth = 1.4;
      ctx.fillRect(px + 14, py + 31, 7, 11);
      ctx.strokeRect(px + 14, py + 31, 7, 11);
      ctx.fillRect(px + 27, py + 31, 7, 11);
      ctx.strokeRect(px + 27, py + 31, 7, 11);

      // Hunched bloated mire torso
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

      // Long heavy dangling arms with claws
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

      // Drooping waterlogged head & sunken eyes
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
      // Tattered rag & dripping algae
      ctx.strokeStyle = '#2d4037';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 15, py + 26);
      ctx.lineTo(px + 33, py + 28);
      ctx.stroke();

      drawCornerBadge(px, py, TILE_SIZE, 'D', '#1a2822', '#cde6d8');
      if (m.energy >= 50) {
        drawStateTag(px + 24, py, py + TILE_SIZE, t(lang, 'canvas.ready'), '#2a1d14', '#f2bf66');
      }
      ctx.restore();
    }

    function drawWolf(m, px, py, lang) {
      ctx.save();
      // Ground shadow
      ctx.fillStyle = 'rgba(10, 8, 6, 0.5)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 41, 17, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = m.fleeing ? '#b69c73' : '#967c5e';
      ctx.strokeStyle = '#efe2cd';
      ctx.lineWidth = 1.6;

      // Tail (tucked when fleeing, raised when hunting)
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

      // Muscular body + legs
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 24);
      ctx.quadraticCurveTo(px + 20, py + 19, px + 31, py + 19);
      ctx.lineTo(px + 35, py + 12); // back ear
      ctx.lineTo(px + 37, py + 18);
      ctx.lineTo(px + 44, py + 22); // snout
      ctx.lineTo(px + 42, py + 26); // jaw
      ctx.lineTo(px + 36, py + 27);
      ctx.lineTo(px + 36, py + 40); // front leg
      ctx.lineTo(px + 31, py + 40);
      ctx.lineTo(px + 30, py + 31);
      ctx.lineTo(px + 19, py + 31);
      ctx.lineTo(px + 17, py + 40); // hind leg
      ctx.lineTo(px + 11, py + 40);
      ctx.lineTo(px + 12, py + 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Neck ruff fur detail
      ctx.fillStyle = '#735c43';
      ctx.beginPath();
      ctx.moveTo(px + 26, py + 20);
      ctx.lineTo(px + 32, py + 28);
      ctx.lineTo(px + 25, py + 29);
      ctx.closePath();
      ctx.fill();

      // Amber eye + white fang
      ctx.fillStyle = '#ffd052';
      ctx.fillRect(px + 35, py + 20, 3, 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px + 40, py + 25, 2, 2);

      drawCornerBadge(px, py, TILE_SIZE, 'W', '#261e16', '#f2dec0');
      if (m.fleeing) {
        drawStateTag(px + 24, py, py + TILE_SIZE, t(lang, 'canvas.flee'), '#3d2a12', '#ffd166');
      }
      ctx.restore();
    }

    function drawWraith(m, px, py, now, lang) {
      ctx.save();
      var isMist = m.intangibleTurns > 0;
      var bob = Math.sin(now * 0.0055 + m.x) * 2.5;

      // Eerie glow beneath
      ctx.fillStyle = isMist ? 'rgba(140, 200, 240, 0.14)' : 'rgba(130, 195, 235, 0.25)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 41, 13, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = isMist ? 0.48 : 0.94;
      ctx.fillStyle = isMist ? 'rgba(155, 205, 235, 0.26)' : '#6e95ae';
      ctx.strokeStyle = '#dff3ff';
      ctx.lineWidth = 1.8;
      if (isMist) ctx.setLineDash([5, 3]);

      // Floating hooded shroud with tattered wisps
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 6 + bob);
      ctx.quadraticCurveTo(px + 37, py + 11 + bob, px + 36, py + 37 + bob);
      ctx.lineTo(px + 31, py + 32 + bob);
      ctx.lineTo(px + 28, py + 41 + bob);
      ctx.lineTo(px + 24, py + 34 + bob);
      ctx.lineTo(px + 19, py + 41 + bob);
      ctx.lineTo(px + 16, py + 32 + bob);
      ctx.lineTo(px + 12, py + 37 + bob);
      ctx.quadraticCurveTo(px + 11, py + 11 + bob, px + 24, py + 6 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner dark cowl & glowing hollow eye slits
      ctx.fillStyle = '#11202b';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 17 + bob, 6.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7f4ff';
      ctx.fillRect(px + 20, py + 15 + bob, 3, 2.5);
      ctx.fillRect(px + 26, py + 15 + bob, 3, 2.5);

      // Spectral reaching wisps
      ctx.strokeStyle = '#c5e8ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 23 + bob);
      ctx.lineTo(px + 7, py + 27 + bob);
      ctx.moveTo(px + 34, py + 23 + bob);
      ctx.lineTo(px + 41, py + 27 + bob);
      ctx.stroke();

      ctx.globalAlpha = 1;
      drawCornerBadge(px, py, TILE_SIZE, 'R', '#152530', '#d4f0ff');
      if (isMist) {
        drawStateTag(px + 24, py, py + TILE_SIZE, t(lang, 'canvas.mist'), '#132a38', '#bfe6ff');
      }
      ctx.restore();
    }

    function drawBoss(m, px, py, now) {
      ctx.save();
      var sizePx = TILE_SIZE * 2; // 96x96
      var isP2 = m.phase === 2;
      var sway = prefersReducedMotion() ? 0 : Math.sin(now * 0.0028) * 2.2;

      // Massive dark root shadow under the 2x2 base
      ctx.fillStyle = isP2 ? 'rgba(90, 26, 12, 0.55)' : 'rgba(12, 10, 8, 0.65)';
      ctx.beginPath();
      ctx.ellipse(px + 48, py + 84, 38, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tangled spreading root feet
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

      // Outer bark highlight on root feet
      ctx.strokeStyle = isP2 ? '#b8683a' : '#8d6c47';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Towering gnarled bark cloak / trunk body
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

      // Mossy shoulder mantle
      ctx.fillStyle = isP2 ? '#613c26' : '#4a5f3b';
      ctx.beginPath();
      ctx.moveTo(px + 22 + sway * 0.7, py + 42);
      ctx.quadraticCurveTo(px + 48 + sway, py + 32, px + 74 + sway * 0.7, py + 42);
      ctx.lineTo(px + 70 + sway * 0.5, py + 52);
      ctx.quadraticCurveTo(px + 48 + sway * 0.5, py + 46, px + 26 + sway * 0.5, py + 52);
      ctx.closePath();
      ctx.fill();

      // Gnarled reaching branches / arms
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

      // Vertical bark ridges & blazing Phase 2 cracks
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
        // Inner bright white-gold crack core in Phase 2
        ctx.strokeStyle = '#ffe588';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 48 + sway * 0.5, py + 47);
        ctx.lineTo(px + 44, py + 64);
        ctx.stroke();
      }

      // Hollow wooden skull/mask head
      ctx.fillStyle = '#332418';
      ctx.strokeStyle = isP2 ? '#ffbd75' : '#e6cea0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px + 48 + sway, py + 32, 13, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Grand crown of branching antlers (right antler visibly broken in Phase 2!)
      ctx.strokeStyle = '#e5cfa0';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      // Left antler (always intact)
      ctx.beginPath();
      ctx.moveTo(px + 40 + sway, py + 24);
      ctx.lineTo(px + 26 + sway, py + 11);
      ctx.lineTo(px + 13 + sway, py + 5);
      ctx.moveTo(px + 26 + sway, py + 11);
      ctx.lineTo(px + 22 + sway, py + 2);
      ctx.moveTo(px + 33 + sway, py + 17);
      ctx.lineTo(px + 15 + sway, py + 18);
      ctx.stroke();

      // Right antler (snapped jagged stump in Phase 2!)
      ctx.beginPath();
      ctx.moveTo(px + 56 + sway, py + 24);
      if (isP2) {
        ctx.lineTo(px + 68 + sway, py + 14);
        ctx.lineTo(px + 72 + sway, py + 17); // jagged broken snap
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

      // Glowing eyes
      ctx.fillStyle = isP2 ? '#ff4920' : '#ffcf54';
      ctx.beginPath();
      ctx.ellipse(px + 43 + sway, py + 32, 3.5, 2.5, 0, 0, Math.PI * 2);
      ctx.ellipse(px + 53 + sway, py + 32, 3.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff9d6';
      ctx.fillRect(px + 42 + sway, py + 31, 2, 2);
      ctx.fillRect(px + 52 + sway, py + 31, 2, 2);

      // Rising fiery embers in Phase 2
      if (isP2) {
        var reduced = prefersReducedMotion();
        for (var e = 0; e < 5; e++) {
          var phase = reduced ? e * 0.2 : ((now * 0.0014 + e * 0.23) % 1);
          var ex = px + 22 + e * 13 + Math.sin(phase * 6 + e) * 4;
          var ey = py + 76 - phase * 62;
          ctx.fillStyle = e % 2 === 0 ? 'rgba(255, 130, 45, ' + (1 - phase).toFixed(2) + ')' : 'rgba(255, 224, 110, ' + (1 - phase).toFixed(2) + ')';
          ctx.fillRect(Math.round(ex), Math.round(ey), 3, 3);
        }
      }

      drawCornerBadge(px, py, sizePx, 'B', '#331c10', '#ffe08a');
      ctx.restore();
    }

    function drawMonster(m, px, py, now, lang) {
      if (m.isBoss) {
        drawBoss(m, px, py, now);
        return;
      }

      if (m.kind === 'drowned') {
        drawDrowned(m, px, py, lang);
      } else if (m.kind === 'wolf') {
        drawWolf(m, px, py, lang);
      } else if (m.kind === 'wraith') {
        drawWraith(m, px, py, now, lang);
      }

      // Health bar underneath wounded normal monsters
      if (m.hp < m.maxHp) {
        var ratio = Math.max(0, m.hp / m.maxHp);
        ctx.fillStyle = '#140f0c';
        ctx.fillRect(px + 6, py + TILE_SIZE - 6, TILE_SIZE - 12, 4);
        ctx.fillStyle = '#d65047';
        ctx.fillRect(px + 6, py + TILE_SIZE - 6, Math.round((TILE_SIZE - 12) * ratio), 4);
      }
    }

    function hasGearItem(player, id) {
      return player.gear.indexOf(id) !== -1;
    }

    function drawPlayer(state, px, py, now, lang) {
      var p = state.player;
      var hasVest = hasGearItem(p, 'boarhide_vest');
      var hasCharm = hasGearItem(p, 'salt_charm');
      var hasRing = hasGearItem(p, 'flint_ring');
      var hasGloves = hasGearItem(p, 'whetstone_gloves');
      var hasBoots = hasGearItem(p, 'bog_boots');
      var hasMedallion = hasGearItem(p, 'silver_medallion');
      var isSilver = p.blade === 'silver';
      var isOiled = p.oilCharges[p.blade] > 0;

      ctx.save();

      // 1. Facing chevron on tile edge (world space, NOT flipped)
      var fdx = p.facing.dx || 0;
      var fdy = p.facing.dy || 0;
      var chx = px + 24 + fdx * 21;
      var chy = py + 24 + fdy * 21;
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

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.beginPath();
      ctx.ellipse(px + 24, py + 43, 13, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flip horizontally according to last horizontal facing (+1 right, -1 left)
      ctx.save();
      ctx.translate(px + 24, py);
      ctx.scale(cam.lastHoriz, 1);
      ctx.translate(-24, 0);

      // 2. Boots / Legs (tall green-brown bog_boots vs plain dark boots)
      if (hasBoots) {
        ctx.fillStyle = '#5c723d';
        ctx.strokeStyle = '#dce6c8';
        ctx.lineWidth = 1.4;
        ctx.fillRect(15, 31, 7, 12);
        ctx.strokeRect(15, 31, 7, 12);
        ctx.fillRect(25, 31, 7, 12);
        ctx.strokeRect(25, 31, 7, 12);
        // Boot cuffs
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

      // 3. Base hooded cloak & tunic
      ctx.fillStyle = '#363029';
      ctx.strokeStyle = '#e8d7bc';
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

      // 4. Boarhide vest (bulky brown studded chestplate + wider shoulder pads)
      if (hasVest) {
        ctx.fillStyle = '#7c4c29';
        ctx.strokeStyle = '#f2d9b6';
        ctx.lineWidth = 1.5;
        // Wider shoulder pads
        ctx.beginPath();
        ctx.ellipse(13, 19, 6, 4.5, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(35, 19, 6, 4.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Studded brigandine chest
        ctx.fillRect(14, 17, 20, 15);
        ctx.strokeRect(14, 17, 20, 15);
        ctx.fillStyle = '#e5be72';
        ctx.fillRect(17, 20, 2.5, 2.5);
        ctx.fillRect(28, 20, 2.5, 2.5);
        ctx.fillRect(17, 27, 2.5, 2.5);
        ctx.fillRect(28, 27, 2.5, 2.5);
      }

      // Belt across waist
      ctx.fillStyle = '#241910';
      ctx.fillRect(13, 30, 22, 3);
      ctx.fillStyle = '#bfa065';
      ctx.fillRect(22, 30, 4, 3);

      // 5. Salt-Woven Charm hanging prominently from the belt on left hip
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

      // 6. Silver-Etched Medallion on chest (drawn ON TOP of tunic/vest!)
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
        // Crisp white glint
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(24, 19.5);
        ctx.lineTo(24, 28.5);
        ctx.moveTo(19.5, 24);
        ctx.lineTo(28.5, 24);
        ctx.stroke();
      }

      // Hood & face
      ctx.fillStyle = '#473e34';
      ctx.strokeStyle = '#efe0c6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(24, 12, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e7c99e';
      ctx.fillRect(22, 10, 5, 5);
      ctx.fillStyle = '#1d1610';
      ctx.fillRect(25, 11.5, 1.8, 1.8);

      // 7. Off-hand (left side) & Sword-hand (right side) — gauntlets when whetstone_gloves worn
      var handFill = hasGloves ? '#cbd4db' : '#d6b38b';
      var handStroke = hasGloves ? '#313a42' : '#5a432c';
      // Off-hand
      ctx.fillStyle = handFill;
      ctx.strokeStyle = handStroke;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(11, 27, hasGloves ? 4.3 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Sword-hand
      ctx.beginPath();
      ctx.arc(36, 28, hasGloves ? 4.3 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 8. Flint-Spark Ring: glowing orange spark at off-hand
      if (hasRing) {
        var sparkPulse = prefersReducedMotion() ? 1 : 0.8 + 0.25 * Math.sin(now * 0.015);
        ctx.fillStyle = 'rgba(255, 120, 30, 0.42)';
        ctx.beginPath();
        ctx.arc(9, 26, 6.5 * sparkPulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff8024';
        ctx.beginPath();
        ctx.arc(9, 26, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff2a8';
        ctx.beginPath();
        ctx.arc(9, 26, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 9. Active blade: Steel (broad dark iron + flat guard) vs Silver (bright blue-silver + ornate crescent guard)
      if (isSilver) {
        // Silver blade
        ctx.strokeStyle = '#385873';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(36, 27);
        ctx.lineTo(44, 7);
        ctx.stroke();
        ctx.strokeStyle = '#e6f6ff';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(36, 27);
        ctx.lineTo(44, 7);
        ctx.stroke();
        // Ornate crescent silver crossguard
        ctx.strokeStyle = '#92cdf2';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(37, 25, 5, Math.PI * 0.15, Math.PI * 1.15);
        ctx.stroke();
      } else {
        // Steel broadblade
        ctx.strokeStyle = '#1f2429';
        ctx.lineWidth = 5.4;
        ctx.beginPath();
        ctx.moveTo(36, 28);
        ctx.lineTo(43, 11);
        ctx.stroke();
        ctx.strokeStyle = '#adb7c2';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(36, 28);
        ctx.lineTo(43, 11);
        ctx.stroke();
        // Flat steel crossguard
        ctx.strokeStyle = '#7e8894';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(32, 24);
        ctx.lineTo(41, 28);
        ctx.stroke();
      }

      // Oil sheen along the active blade when oiled
      if (isOiled) {
        var oilAlpha = prefersReducedMotion() ? 0.85 : 0.6 + 0.35 * Math.sin(now * 0.01);
        ctx.strokeStyle = 'rgba(255, 195, 65, ' + oilAlpha.toFixed(2) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(37, 24);
        ctx.lineTo(43.5, isSilver ? 8 : 11);
        ctx.stroke();
        ctx.fillStyle = '#ffe58c';
        ctx.fillRect(40, 14, 2.5, 2.5);
        ctx.fillRect(38, 20, 2, 2);
      }

      ctx.restore(); // end horizontal flip

      // 10. Rooted briar bands across boots
      if (p.rootedTurns > 0) {
        ctx.strokeStyle = '#e3a54b';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(px + 8, py + 39);
        ctx.lineTo(px + 40, py + 34);
        ctx.moveTo(px + 8, py + 34);
        ctx.lineTo(px + 40, py + 40);
        ctx.stroke();
        drawStateTag(
          px + 24,
          py,
          py + TILE_SIZE,
          t(lang, 'canvas.root_turns', { turns: p.rootedTurns }),
          '#3b240e',
          '#ffd26e'
        );
      }

      ctx.restore();
    }

    function drawRootWarningTile(px, py, turnsRemaining, now, lang, showTag) {
      var pulse = prefersReducedMotion() ? 0.8 : 0.55 + 0.45 * Math.sin(now * 0.012);
      var urgent = turnsRemaining <= 1;
      ctx.save();
      ctx.fillStyle = urgent
        ? 'rgba(225, 102, 34, ' + (0.26 + 0.22 * pulse).toFixed(2) + ')'
        : 'rgba(218, 160, 44, ' + (0.18 + 0.16 * pulse).toFixed(2) + ')';
      ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.strokeStyle = urgent ? '#ffbe55' : '#ffe182';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 3]);
      ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.setLineDash([]);

      // Crossed thorns
      ctx.strokeStyle = urgent ? '#f5883b' : '#e6b84c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px + 8, py + 8);
      ctx.lineTo(px + TILE_SIZE - 8, py + TILE_SIZE - 8);
      ctx.moveTo(px + TILE_SIZE - 8, py + 8);
      ctx.lineTo(px + 8, py + TILE_SIZE - 8);
      ctx.stroke();

      // Clear turn countdown numeral right in the tile center
      ctx.font = 'bold 16px ' + CANVAS_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#120a05';
      ctx.fillText(String(turnsRemaining), px + TILE_SIZE / 2 + 1, py + TILE_SIZE / 2 + 1);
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

        // If any part of monster is on-screen, no arrow needed
        if (sx + sw > 0 && sx < canvas.width && sy + sh > 0 && sy < canvas.height) {
          continue;
        }

        var cx = canvas.width / 2;
        var cy = canvas.height / 2;
        var tx = sx + sw / 2;
        var ty = sy + sh / 2;
        var dx = tx - cx;
        var dy = ty - cy;
        if (dx === 0 && dy === 0) continue;

        var halfW = canvas.width / 2 - margin;
        var halfH = canvas.height / 2 - margin;
        var scaleX = dx !== 0 ? Math.abs(halfW / dx) : 1e9;
        var scaleY = dy !== 0 ? Math.abs(halfH / dy) : 1e9;
        var scale = Math.min(scaleX, scaleY);
        var ax = cx + dx * scale;
        var ay = cy + dy * scale;
        var angle = Math.atan2(dy, dx);

        var color = m.isBoss
          ? '#ffad3b'
          : m.kind === 'wraith'
            ? '#9ed5f5'
            : m.kind === 'wolf'
              ? '#dbb079'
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

    function drawMinimap(state, camX, camY, playerScreenX, playerScreenY) {
      var map = state.map;
      var MapGen = NS.MapGen;
      var mmW = map.width * MINIMAP_TILE;
      var mmH = map.height * MINIMAP_TILE;
      var pad = 4;
      var boxW = mmW + pad * 2;
      var boxH = mmH + pad * 2;

      var rightX = canvas.width - boxW - 10;
      var topY = 10;

      // Move minimap to top-left if player sprite would be underneath it
      var underTopRight =
        playerScreenX + TILE_SIZE > rightX - 6 &&
        playerScreenX < rightX + boxW + 6 &&
        playerScreenY + TILE_SIZE > topY - 6 &&
        playerScreenY < topY + boxH + 6;
      var boxX = underTopRight ? 10 : rightX;
      var ox = boxX + pad;
      var oy = topY + pad;

      ctx.save();
      ctx.fillStyle = 'rgba(11, 9, 7, 0.8)';
      ctx.fillRect(boxX, topY, boxW, boxH);
      ctx.strokeStyle = '#6c5840';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX + 0.5, topY + 0.5, boxW - 1, boxH - 1);

      // Explored terrain only (never show unexplored tiles)
      for (var y = 0; y < map.height; y++) {
        for (var x = 0; x < map.width; x++) {
          var i = y * map.width + x;
          if (!map.explored[i]) continue;
          var tile = map.tiles[i];
          var vis = state.visible[i] === 1;
          if (tile === MapGen.TILE.WALL) {
            ctx.fillStyle = vis ? '#544a3d' : '#35312c';
          } else if (tile === MapGen.TILE.STAIRS) {
            ctx.fillStyle = '#f5d06b';
          } else {
            ctx.fillStyle = vis ? '#2f281f' : '#1b1a1d';
          }
          ctx.fillRect(ox + x * MINIMAP_TILE, oy + y * MINIMAP_TILE, MINIMAP_TILE, MINIMAP_TILE);
        }
      }

      // Remembered items on explored tiles
      for (var ii = 0; ii < map.items.length; ii++) {
        var it = map.items[ii];
        if (!map.explored[it.y * map.width + it.x]) continue;
        ctx.fillStyle =
          it.type === 'potion' ? '#e05860' : it.type === 'oil' ? '#e5ab3c' : '#70c8de';
        ctx.fillRect(ox + it.x * MINIMAP_TILE + 1, oy + it.y * MINIMAP_TILE + 1, 2, 2);
      }

      // Currently visible monsters only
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

      // Player (bright)
      ctx.fillStyle = '#fff9d9';
      ctx.fillRect(
        ox + state.player.x * MINIMAP_TILE,
        oy + state.player.y * MINIMAP_TILE,
        MINIMAP_TILE,
        MINIMAP_TILE
      );

      // Camera view rectangle
      var vx = ox + Math.round((camX / TILE_SIZE) * MINIMAP_TILE);
      var vy = oy + Math.round((camY / TILE_SIZE) * MINIMAP_TILE);
      var vw = Math.round((canvas.width / TILE_SIZE) * MINIMAP_TILE);
      var vh = Math.round((canvas.height / TILE_SIZE) * MINIMAP_TILE);
      ctx.strokeStyle = 'rgba(240, 205, 135, 0.78)';
      ctx.lineWidth = 1;
      ctx.strokeRect(vx + 0.5, vy + 0.5, vw - 1, vh - 1);

      ctx.restore();
    }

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

      var barW = 440;
      var barH = 38;
      var x = Math.round((canvas.width - barW) / 2);
      // Place at bottom by default; move to top-center if player is near the bottom so it never hides player
      var placeTop = playerScreenY + TILE_SIZE > canvas.height - barH - 22;
      var y = placeTop ? 12 : canvas.height - barH - 10;

      var bossName = NS.I18n
        ? NS.I18n.resolveMonsterName(lang, 'boss', boss.bossIndex, boss.name)
        : boss.name;
      var isP2 = boss.phase === 2;
      var titleText = isP2
        ? bossName + ' — ' + t(lang, 'canvas.boss_phase2')
        : bossName;
      var ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));

      ctx.save();
      ctx.fillStyle = 'rgba(15, 11, 8, 0.88)';
      ctx.fillRect(x, y, barW, barH);
      ctx.strokeStyle = isP2 ? '#ff8542' : '#c99c4e';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 0.5, y + 0.5, barW - 1, barH - 1);

      ctx.font = 'bold 12px ' + CANVAS_FONT;
      ctx.fillStyle = isP2 ? '#ffc18c' : '#f5ddb0';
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
      ctx.fillStyle = isP2 ? '#e04f26' : '#c96f2d';
      ctx.fillRect(trackX, trackY, Math.round(trackW * ratio), trackH);

      // 50% Phase 2 threshold tick
      ctx.fillStyle = '#ffe599';
      ctx.fillRect(trackX + Math.round(trackW * 0.5), trackY, 2, trackH);
      ctx.strokeStyle = '#4c3b29';
      ctx.lineWidth = 1;
      ctx.strokeRect(trackX + 0.5, trackY + 0.5, trackW - 1, trackH - 1);
      ctx.restore();
    }

    function render(state, now, lang, options) {
      if (!state || !state.map) return;
      now = now || performance.now();
      lang = lang || 'en';
      options = options || {};
      var showMinimap = options.showMinimap !== false;

      var map = state.map;
      var w = map.width;
      var h = map.height;
      var MapGen = NS.MapGen;
      var stats = NS.Engine.getStats(state.player);
      var flicker = prefersReducedMotion()
        ? 1
        : 0.96 + 0.04 * Math.sin(now * 0.008) + 0.02 * Math.sin(now * 0.021);

      var view = sampleCamera(state, now);
      var shakeX = 0;
      var shakeY = 0;
      if (effects.shake) {
        var sAge = (now - effects.shake.start) / effects.shake.duration;
        if (sAge >= 1) {
          effects.shake = null;
        } else {
          var decay = (1 - sAge) * effects.shake.mag;
          shakeX = Math.round(Math.sin(now * 0.09) * decay);
          shakeY = Math.round(Math.cos(now * 0.13) * decay);
        }
      }

      var camX = view.camX + shakeX;
      var camY = view.camY + shakeY;

      ctx.fillStyle = '#0d0c0a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Visible tile range only
      var startCol = Math.max(0, Math.floor(camX / TILE_SIZE));
      var endCol = Math.min(w - 1, Math.floor((camX + canvas.width - 1) / TILE_SIZE));
      var startRow = Math.max(0, Math.floor(camY / TILE_SIZE));
      var endRow = Math.min(h - 1, Math.floor((camY + canvas.height - 1) / TILE_SIZE));

      // 1. Tiles in view
      for (var y = startRow; y <= endRow; y++) {
        for (var x = startCol; x <= endCol; x++) {
          var i = y * w + x;
          var vis = state.visible[i] === 1;
          var exp = map.explored[i] === 1;
          if (!vis && !exp) continue;

          var px = x * TILE_SIZE - camX;
          var py = y * TILE_SIZE - camY;
          var tile = map.tiles[i];
          var hash = (x * 73 + y * 37) & 31;

          var light = 0;
          if (vis) {
            var d = state.distMap[i];
            light = Math.max(0.18, Math.min(1, (1 - d / (stats.visionRadius + 1.4)) * flicker));
          }

          if (tile === MapGen.TILE.WALL) {
            drawWall(px, py, light, !vis, hash);
          } else if (tile === MapGen.TILE.STAIRS) {
            drawStairs(px, py, light, !vis);
          } else {
            drawFloor(px, py, light, !vis, hash);
          }
        }
      }

      // 2. Items in view
      for (var ii = 0; ii < map.items.length; ii++) {
        var it = map.items[ii];
        if (it.x < startCol || it.x > endCol || it.y < startRow || it.y > endRow) continue;
        var itIdx = it.y * w + it.x;
        var ix = it.x * TILE_SIZE - camX;
        var iy = it.y * TILE_SIZE - camY;
        if (state.visible[itIdx]) {
          drawItem(it, ix, iy);
        } else if (map.explored[itIdx]) {
          ctx.save();
          ctx.globalAlpha = 0.38;
          drawItem(it, ix, iy);
          ctx.restore();
        }
      }

      // 3. Pending boss root warnings (all warned tiles, with turns remaining)
      for (var rt = 0; rt < state.pendingRoots.length; rt++) {
        var trap = state.pendingRoots[rt];
        var trapTiles = trap.tiles && trap.tiles.length > 0 ? trap.tiles : [{ x: trap.x, y: trap.y }];
        for (var tt = 0; tt < trapTiles.length; tt++) {
          var trt = trapTiles[tt];
          if (trt.x < startCol - 1 || trt.x > endCol + 1 || trt.y < startRow - 1 || trt.y > endRow + 1) continue;
          var isCenter = trt.x === trap.x && trt.y === trap.y;
          drawRootWarningTile(
            trt.x * TILE_SIZE - camX,
            trt.y * TILE_SIZE - camY,
            trap.turnsRemaining,
            now,
            lang,
            isCenter
          );
        }
      }

      // 4. Fire cone animations (in camera coordinates)
      var activeCones = [];
      for (var fc = 0; fc < effects.cones.length; fc++) {
        var cone = effects.cones[fc];
        var age = (now - cone.start) / cone.duration;
        if (age >= 1) continue;
        activeCones.push(cone);
        ctx.save();
        for (var ct = 0; ct < cone.tiles.length; ct++) {
          var tilePos = cone.tiles[ct];
          var cx = tilePos.x * TILE_SIZE - camX;
          var cy = tilePos.y * TILE_SIZE - camY;
          ctx.fillStyle = 'rgba(245, 118, 38, ' + ((1 - age) * 0.72).toFixed(2) + ')';
          ctx.fillRect(cx + 4, cy + 4, TILE_SIZE - 8, TILE_SIZE - 8);
          ctx.fillStyle = 'rgba(255, 226, 120, ' + ((1 - age) * 0.68).toFixed(2) + ')';
          ctx.fillRect(cx + 12, cy + 12, TILE_SIZE - 24, TILE_SIZE - 24);
        }
        ctx.restore();
      }
      effects.cones = activeCones;

      // 5. Root snap bursts
      var activeSnaps = [];
      for (var rs = 0; rs < effects.snaps.length; rs++) {
        var snap = effects.snaps[rs];
        var sAge = (now - snap.start) / snap.duration;
        if (sAge >= 1) continue;
        activeSnaps.push(snap);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 178, 72, ' + (1 - sAge).toFixed(2) + ')';
        ctx.lineWidth = 4;
        ctx.strokeRect(
          snap.x * TILE_SIZE - camX + 2,
          snap.y * TILE_SIZE - camY + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4
        );
        ctx.restore();
      }
      effects.snaps = activeSnaps;

      // 6. Monsters (seen if ANY body tile is visible)
      for (var mi = 0; mi < map.monsters.length; mi++) {
        var m = map.monsters[mi];
        if (m.hp <= 0) continue;
        if (!NS.Engine.isMonsterVisible(state, m)) continue;
        var sz = MapGen.getMonsterSize(m);
        if (
          m.x + sz - 1 < startCol ||
          m.x > endCol ||
          m.y + sz - 1 < startRow ||
          m.y > endRow
        ) {
          continue;
        }
        drawMonster(m, m.x * TILE_SIZE - camX, m.y * TILE_SIZE - camY, now, lang);
      }

      // 7. Player (moves synchronized with camera)
      var playerScreenX = view.playerWorldX - camX;
      var playerScreenY = view.playerWorldY - camY;
      drawPlayer(state, playerScreenX, playerScreenY, now, lang);

      // 8. Hit flashes
      var activeFlashes = [];
      for (var fl = 0; fl < effects.flashes.length; fl++) {
        var flash = effects.flashes[fl];
        var fAge = (now - flash.start) / flash.duration;
        if (fAge >= 1) continue;
        activeFlashes.push(flash);
        var fSz = (flash.size || 1) * TILE_SIZE;
        ctx.save();
        ctx.globalAlpha = (1 - fAge) * 0.58;
        ctx.fillStyle = flash.color;
        ctx.fillRect(flash.x * TILE_SIZE - camX, flash.y * TILE_SIZE - camY, fSz, fSz);
        ctx.restore();
      }
      effects.flashes = activeFlashes;

      // 9. Warm torchlight vignette centered on player screen position
      var plx = playerScreenX + TILE_SIZE / 2;
      var ply = playerScreenY + TILE_SIZE / 2;
      var glowRadius = (stats.visionRadius + 1.5) * TILE_SIZE;
      var grad = ctx.createRadialGradient(plx, ply, TILE_SIZE * 0.4, plx, ply, glowRadius);
      grad.addColorStop(0, 'rgba(255, 200, 110, 0.09)');
      grad.addColorStop(0.65, 'rgba(220, 145, 55, 0.035)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 10. Floating damage numbers & status popups (larger scale, clamped inside view)
      var activeFloats = [];
      for (var ft = 0; ft < effects.floats.length; ft++) {
        var flt = effects.floats[ft];
        var tAge = (now - flt.start) / flt.duration;
        if (tAge >= 1) continue;
        activeFloats.push(flt);
        var label = resolveFloatText(flt, lang);
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1 - tAge) * 1.45);
        ctx.font = 'bold 15px ' + CANVAS_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var halfTextW = Math.ceil(ctx.measureText(label).width / 2);
        var fx = Math.round(flt.x * TILE_SIZE - camX + TILE_SIZE / 2);
        var fy = Math.round(flt.y * TILE_SIZE - camY - tAge * 26 + 10);
        fx = Math.max(halfTextW + 8, Math.min(canvas.width - halfTextW - 8, fx));
        fy = Math.max(16, Math.min(canvas.height - 12, fy));
        ctx.fillStyle = '#0c0907';
        ctx.fillText(label, fx + 1.5, fy + 1.5);
        ctx.fillStyle = flt.color;
        ctx.fillText(label, fx, fy);
        ctx.restore();
      }
      effects.floats = activeFloats;

      // 11. Off-screen danger arrows for visible monsters outside camera view
      drawOffscreenArrows(state, camX, camY);

      // 12. Boss health bar when boss is visible
      drawBossBar(state, playerScreenY, lang);

      // 13. Minimap overlay
      if (showMinimap) {
        drawMinimap(state, view.camX, view.camY, playerScreenX, playerScreenY);
      }
    }

    return {
      render: render,
      spawnEvents: spawnEvents,
      clearEffects: clearEffects,
      snapCamera: snapCamera
    };
  }

  NS.Renderer = {
    TILE_SIZE: TILE_SIZE,
    MINIMAP_TILE: MINIMAP_TILE,
    computeCamera: computeCamera,
    createRenderer: createRenderer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Renderer;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
