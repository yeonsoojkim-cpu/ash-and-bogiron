(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  var TILE_SIZE = 24;
  var CANVAS_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", Consolas, monospace';

  function createRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var effects = {
      floats: [],
      flashes: [],
      cones: [],
      snaps: []
    };

    function t(lang, key, params) {
      return NS.I18n ? NS.I18n.t(lang, key, params) : key;
    }

    function spawnEvents(events) {
      var now = performance.now();
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        if (ev.type === 'monster_hit') {
          effects.flashes.push({
            x: ev.x,
            y: ev.y,
            color: ev.fire ? '#ff8b3d' : ev.effective ? '#f4e0b5' : '#96a0ab',
            start: now,
            duration: 240
          });
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'monster_hit',
            amount: ev.amount,
            effective: ev.effective,
            color: ev.fire ? '#ff9f4d' : ev.effective ? '#fff0c4' : '#b2bcc7',
            start: now,
            duration: 680
          });
        } else if (ev.type === 'player_hit') {
          effects.flashes.push({
            x: ev.x,
            y: ev.y,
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
            duration: 720
          });
        } else if (ev.type === 'heal') {
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'heal',
            amount: ev.amount,
            color: '#7fe089',
            start: now,
            duration: 700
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
            duration: 700
          });
        } else if (ev.type === 'float_text') {
          effects.floats.push({
            x: ev.x,
            y: ev.y,
            kind: 'key',
            textKey: ev.textKey,
            text: ev.text || '',
            color: ev.tone === 'mist' ? '#b8d7f0' : ev.tone === 'good' ? '#8ce399' : '#f2c15b',
            start: now,
            duration: 650
          });
        } else if (ev.type === 'fire_cone') {
          effects.cones.push({
            tiles: ev.tiles || [],
            start: now,
            duration: 360
          });
        } else if (ev.type === 'root_snap') {
          effects.snaps.push({
            x: ev.x,
            y: ev.y,
            start: now,
            duration: 420
          });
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
    }

    function drawWall(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#1b1d22';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = '#262930';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        return;
      }

      var r = Math.round(34 + 44 * light);
      var g = Math.round(30 + 36 * light);
      var b = Math.round(25 + 24 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Masonry brick lines for texture (non-color wall distinction)
      ctx.strokeStyle = 'rgba(12, 10, 8, ' + (0.45 + 0.25 * light).toFixed(2) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, py + 8);
      ctx.lineTo(px + TILE_SIZE, py + 8);
      ctx.moveTo(px, py + 16);
      ctx.lineTo(px + TILE_SIZE, py + 16);
      ctx.moveTo(px + (hash % 2 === 0 ? 11 : 6), py);
      ctx.lineTo(px + (hash % 2 === 0 ? 11 : 6), py + 8);
      ctx.moveTo(px + (hash % 2 === 0 ? 17 : 15), py + 8);
      ctx.lineTo(px + (hash % 2 === 0 ? 17 : 15), py + 16);
      ctx.moveTo(px + 9, py + 16);
      ctx.lineTo(px + 9, py + TILE_SIZE);
      ctx.stroke();

      // Subtle top stone highlight
      ctx.fillStyle = 'rgba(245, 210, 140, ' + (0.12 * light).toFixed(2) + ')';
      ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, 2);
    }

    function drawFloor(px, py, light, exploredOnly, hash) {
      if (exploredOnly) {
        ctx.fillStyle = '#131418';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (hash % 5 === 0) {
          ctx.fillStyle = '#1d2027';
          ctx.fillRect(px + 10, py + 11, 2, 2);
        }
        return;
      }

      var r = Math.round(24 + 48 * light);
      var g = Math.round(21 + 37 * light);
      var b = Math.round(17 + 22 * light);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Flagstone / mud speckles
      ctx.fillStyle = 'rgba(15, 11, 8, 0.35)';
      ctx.fillRect(px, py, TILE_SIZE, 1);
      ctx.fillRect(px, py, 1, TILE_SIZE);
      if (hash % 4 === 0) {
        ctx.fillStyle = 'rgba(220, 175, 105, ' + (0.14 * light).toFixed(2) + ')';
        ctx.fillRect(px + 5 + (hash % 11), py + 6 + ((hash * 3) % 10), 2, 2);
      }
    }

    function drawStairs(px, py, light, exploredOnly) {
      drawFloor(px, py, light, exploredOnly, 1);
      var alpha = exploredOnly ? 0.55 : 0.95;
      ctx.save();
      ctx.fillStyle = exploredOnly ? '#6c7380' : '#d6b879';
      ctx.strokeStyle = '#120f0b';
      ctx.globalAlpha = alpha;
      // Stepped descending staircase silhouette
      for (var s = 0; s < 4; s++) {
        var stepW = TILE_SIZE - 4 - s * 4;
        ctx.fillRect(px + 2 + s * 2, py + 4 + s * 4, stepW, 3);
      }
      // Downward chevron
      ctx.fillStyle = exploredOnly ? '#9da6b5' : '#fff2c2';
      ctx.beginPath();
      ctx.moveTo(px + 12, py + 21);
      ctx.lineTo(px + 7, py + 15);
      ctx.lineTo(px + 17, py + 15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawItem(item, px, py) {
      ctx.save();
      if (item.type === 'potion') {
        // Round flask silhouette
        ctx.fillStyle = '#c8424b';
        ctx.strokeStyle = '#f3d7c0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px + 12, py + 15, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e5cfa8';
        ctx.fillRect(px + 10, py + 6, 4, 4);
        ctx.fillStyle = '#fff5e0';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('!', px + 12, py + 18);
      } else if (item.type === 'oil') {
        // Tall oil vial silhouette
        ctx.fillStyle = '#c99330';
        ctx.strokeStyle = '#f5dfb2';
        ctx.lineWidth = 1.2;
        ctx.fillRect(px + 8, py + 8, 8, 12);
        ctx.strokeRect(px + 8, py + 8, 8, 12);
        ctx.fillStyle = '#7c5321';
        ctx.fillRect(px + 10, py + 5, 4, 3);
        ctx.fillStyle = '#1c140c';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('%', px + 12, py + 17);
      } else {
        // Diamond gear emblem
        ctx.fillStyle = '#6db5c7';
        ctx.strokeStyle = '#edf8fc';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(px + 12, py + 4);
        ctx.lineTo(px + 20, py + 12);
        ctx.lineTo(px + 12, py + 20);
        ctx.lineTo(px + 4, py + 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#11191d';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(item.glyph || 'G', px + 12, py + 15);
      }
      ctx.restore();
    }

    function drawCornerBadge(px, py, text, bg, fg) {
      ctx.save();
      ctx.fillStyle = bg;
      ctx.fillRect(px + TILE_SIZE - 10, py + 1, 9, 9);
      ctx.fillStyle = fg;
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px + TILE_SIZE - 5.5, py + 5.8);
      ctx.restore();
    }

    function drawStateTag(px, py, text, bg, fg) {
      ctx.save();
      ctx.font = 'bold 8.5px ' + CANVAS_FONT;
      var w = Math.max(24, Math.ceil(ctx.measureText(text).width) + 6);
      var x = px + TILE_SIZE / 2 - w / 2;
      if (x < 1) x = 1;
      if (x + w > canvas.width - 1) x = canvas.width - 1 - w;
      var y = py - 10;
      if (y < 1) y = py + TILE_SIZE + 1;
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, 10);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 9);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + 5.4);
      ctx.restore();
    }

    function drawMonster(m, px, py, now, lang) {
      ctx.save();

      if (m.kind === 'drowned') {
        // Hunched broad mire-corpse silhouette
        ctx.fillStyle = '#5c7c6d';
        ctx.strokeStyle = '#d3e5d7';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px + 5, py + 21);
        ctx.lineTo(px + 4, py + 11);
        ctx.quadraticCurveTo(px + 10, py + 4, px + 16, py + 8);
        ctx.lineTo(px + 20, py + 13);
        ctx.lineTo(px + 18, py + 21);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Drooping head + hollow eyes
        ctx.fillStyle = '#131d19';
        ctx.fillRect(px + 10, py + 9, 2, 2);
        ctx.fillRect(px + 14, py + 9, 2, 2);
        drawCornerBadge(px, py, 'D', '#1a2822', '#cde6d8');
        if (m.energy >= 50) {
          drawStateTag(px, py, t(lang, 'canvas.ready'), '#2a1d14', '#f2bf66');
        }
      } else if (m.kind === 'wolf') {
        // Low canine silhouette with ears & tail
        ctx.fillStyle = m.fleeing ? '#b59c72' : '#9c8364';
        ctx.strokeStyle = '#efe2cd';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px + 3, py + 16);
        ctx.lineTo(px + 6, py + 12);
        ctx.lineTo(px + 14, py + 11);
        ctx.lineTo(px + 16, py + 6); // ear
        ctx.lineTo(px + 18, py + 10);
        ctx.lineTo(px + 22, py + 12); // snout
        ctx.lineTo(px + 19, py + 15);
        ctx.lineTo(px + 18, py + 21);
        ctx.lineTo(px + 15, py + 21);
        ctx.lineTo(px + 14, py + 16);
        ctx.lineTo(px + 9, py + 16);
        ctx.lineTo(px + 8, py + 21);
        ctx.lineTo(px + 5, py + 21);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawCornerBadge(px, py, 'W', '#261e16', '#f2dec0');
        if (m.fleeing) {
          drawStateTag(px, py, t(lang, 'canvas.flee'), '#3d2a12', '#ffd166');
        }
      } else if (m.kind === 'wraith') {
        var isMist = m.intangibleTurns > 0;
        var bob = Math.sin(now * 0.006 + m.x) * 1.5;
        ctx.globalAlpha = isMist ? 0.5 : 0.94;
        ctx.fillStyle = isMist ? 'rgba(155, 205, 235, 0.25)' : '#7da3ba';
        ctx.strokeStyle = '#e0f3ff';
        ctx.lineWidth = 1.3;
        if (isMist) ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(px + 12, py + 3 + bob);
        ctx.quadraticCurveTo(px + 20, py + 7 + bob, px + 19, py + 20 + bob);
        ctx.lineTo(px + 15, py + 17 + bob);
        ctx.lineTo(px + 12, py + 21 + bob);
        ctx.lineTo(px + 9, py + 17 + bob);
        ctx.lineTo(px + 5, py + 20 + bob);
        ctx.quadraticCurveTo(px + 4, py + 7 + bob, px + 12, py + 3 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        // Eyes
        ctx.fillStyle = '#0f1b24';
        ctx.fillRect(px + 9, py + 9 + bob, 2, 2);
        ctx.fillRect(px + 13, py + 9 + bob, 2, 2);
        ctx.globalAlpha = 1;
        drawCornerBadge(px, py, 'R', '#152530', '#d4f0ff');
        if (isMist) {
          drawStateTag(px, py, t(lang, 'canvas.mist'), '#132a38', '#bfe6ff');
        }
      } else if (m.isBoss) {
        // Tall antlered forest spirit silhouette
        ctx.strokeStyle = '#e5cfa0';
        ctx.lineWidth = 1.6;
        // Antlers
        ctx.beginPath();
        ctx.moveTo(px + 9, py + 8);
        ctx.lineTo(px + 4, py + 2);
        ctx.moveTo(px + 6, py + 5);
        ctx.lineTo(px + 2, py + 6);
        ctx.moveTo(px + 15, py + 8);
        ctx.lineTo(px + 20, py + 2);
        ctx.moveTo(px + 18, py + 5);
        ctx.lineTo(px + 22, py + 6);
        ctx.stroke();

        // Bark-cloak body
        ctx.fillStyle = '#6c5238';
        ctx.strokeStyle = '#f3d9a4';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(px + 12, py + 6);
        ctx.lineTo(px + 18, py + 12);
        ctx.lineTo(px + 20, py + 22);
        ctx.lineTo(px + 4, py + 22);
        ctx.lineTo(px + 6, py + 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing amber core eyes
        ctx.fillStyle = '#ffd05c';
        ctx.fillRect(px + 9, py + 11, 2, 2);
        ctx.fillRect(px + 13, py + 11, 2, 2);
        drawCornerBadge(px, py, 'B', '#331c10', '#ffe08a');
      }

      // Health bar underneath wounded monsters
      if (m.hp < m.maxHp) {
        var ratio = Math.max(0, m.hp / m.maxHp);
        ctx.fillStyle = '#140f0c';
        ctx.fillRect(px + 2, py + TILE_SIZE - 4, TILE_SIZE - 4, 3);
        ctx.fillStyle = m.isBoss ? '#f0a23b' : '#d65047';
        ctx.fillRect(px + 2, py + TILE_SIZE - 4, Math.round((TILE_SIZE - 4) * ratio), 3);
      }

      ctx.restore();
    }

    function drawPlayer(state, px, py, lang) {
      var p = state.player;
      ctx.save();

      // Facing direction chevron on tile edge so fire cone direction is unmistakable
      var fdx = p.facing.dx || 0;
      var fdy = p.facing.dy || 0;
      var cx = px + 12 + fdx * 11;
      var cy = py + 12 + fdy * 11;
      ctx.fillStyle = '#f5c767';
      ctx.beginPath();
      ctx.moveTo(cx + fdx * 3, cy + fdy * 3);
      ctx.lineTo(cx - fdx * 2 - fdy * 3, cy - fdy * 2 + fdx * 3);
      ctx.lineTo(cx - fdx * 2 + fdy * 3, cy - fdy * 2 - fdx * 3);
      ctx.closePath();
      ctx.fill();

      // Hooded hunter cloak
      ctx.fillStyle = '#3b332b';
      ctx.strokeStyle = '#f2dfc0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 12, py + 4);
      ctx.lineTo(px + 18, py + 10);
      ctx.lineTo(px + 19, py + 21);
      ctx.lineTo(px + 5, py + 21);
      ctx.lineTo(px + 6, py + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hood opening
      ctx.fillStyle = '#e7c99e';
      ctx.fillRect(px + 10, py + 8, 4, 4);

      // Held blade silhouette: steel (straight grey) vs silver (bright crescent guard)
      var isSilver = p.blade === 'silver';
      ctx.strokeStyle = isSilver ? '#dff2ff' : '#b2bcc6';
      ctx.lineWidth = isSilver ? 2 : 1.7;
      ctx.beginPath();
      ctx.moveTo(px + 17, py + 17);
      ctx.lineTo(px + 22, py + 7);
      ctx.stroke();
      if (isSilver) {
        // Crescent crossguard on silver blade
        ctx.strokeStyle = '#9fd3f5';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px + 18, py + 15, 3, Math.PI * 0.2, Math.PI * 1.2);
        ctx.stroke();
      }

      // Rooted briar bands across boots
      if (p.rootedTurns > 0) {
        ctx.strokeStyle = '#e3a54b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 3, py + 19);
        ctx.lineTo(px + 21, py + 16);
        ctx.moveTo(px + 3, py + 16);
        ctx.lineTo(px + 21, py + 20);
        ctx.stroke();
        drawStateTag(px, py, t(lang, 'canvas.root_turns', { turns: p.rootedTurns }), '#3b240e', '#ffd26e');
      }

      ctx.restore();
    }

    function drawRootWarning(trap, px, py, now, lang) {
      var pulse = 0.55 + 0.45 * Math.sin(now * 0.012);
      ctx.save();
      ctx.fillStyle = 'rgba(218, 128, 38, ' + (0.22 + 0.2 * pulse).toFixed(2) + ')';
      ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeStyle = '#ffd36b';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 2]);
      ctx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.setLineDash([]);

      // Crossed thorn lines + exclamation mark
      ctx.strokeStyle = '#f5a13b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 4);
      ctx.lineTo(px + 20, py + 20);
      ctx.moveTo(px + 20, py + 4);
      ctx.lineTo(px + 4, py + 20);
      ctx.stroke();

      drawStateTag(px, py, t(lang, 'canvas.root_warn'), '#4a1e0d', '#ffe07d');
      ctx.restore();
    }

    function render(state, now, lang) {
      if (!state || !state.map) return;
      now = now || performance.now();
      lang = lang || 'en';
      var map = state.map;
      var w = map.width;
      var h = map.height;
      var MapGen = NS.MapGen;
      var stats = NS.Engine.getStats(state.player);
      var flicker = 0.96 + 0.04 * Math.sin(now * 0.008) + 0.02 * Math.sin(now * 0.021);

      ctx.fillStyle = '#0d0c0a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 1. Tiles
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var i = y * w + x;
          var vis = state.visible[i] === 1;
          var exp = map.explored[i] === 1;
          if (!vis && !exp) continue;

          var px = x * TILE_SIZE;
          var py = y * TILE_SIZE;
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

      // 2. Items (visible or remembered on explored tiles)
      for (var ii = 0; ii < map.items.length; ii++) {
        var it = map.items[ii];
        var itIdx = it.y * w + it.x;
        if (state.visible[itIdx]) {
          drawItem(it, it.x * TILE_SIZE, it.y * TILE_SIZE);
        } else if (map.explored[itIdx]) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          drawItem(it, it.x * TILE_SIZE, it.y * TILE_SIZE);
          ctx.restore();
        }
      }

      // 3. Pending boss root warnings (always clearly visible!)
      for (var rt = 0; rt < state.pendingRoots.length; rt++) {
        var trap = state.pendingRoots[rt];
        drawRootWarning(trap, trap.x * TILE_SIZE, trap.y * TILE_SIZE, now, lang);
      }

      // 4. Fire cone animations
      var activeCones = [];
      for (var fc = 0; fc < effects.cones.length; fc++) {
        var cone = effects.cones[fc];
        var age = (now - cone.start) / cone.duration;
        if (age >= 1) continue;
        activeCones.push(cone);
        ctx.save();
        for (var ct = 0; ct < cone.tiles.length; ct++) {
          var tilePos = cone.tiles[ct];
          ctx.fillStyle = 'rgba(245, 118, 38, ' + ((1 - age) * 0.72).toFixed(2) + ')';
          ctx.fillRect(tilePos.x * TILE_SIZE + 2, tilePos.y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = 'rgba(255, 226, 120, ' + ((1 - age) * 0.65).toFixed(2) + ')';
          ctx.fillRect(tilePos.x * TILE_SIZE + 6, tilePos.y * TILE_SIZE + 6, TILE_SIZE - 12, TILE_SIZE - 12);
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
        ctx.lineWidth = 3;
        ctx.strokeRect(
          snap.x * TILE_SIZE + 1,
          snap.y * TILE_SIZE + 1,
          TILE_SIZE - 2,
          TILE_SIZE - 2
        );
        ctx.restore();
      }
      effects.snaps = activeSnaps;

      // 6. Monsters (only in active FOV)
      for (var mi = 0; mi < map.monsters.length; mi++) {
        var m = map.monsters[mi];
        if (m.hp <= 0) continue;
        if (state.visible[m.y * w + m.x]) {
          drawMonster(m, m.x * TILE_SIZE, m.y * TILE_SIZE, now, lang);
        }
      }

      // 7. Player
      drawPlayer(state, state.player.x * TILE_SIZE, state.player.y * TILE_SIZE, lang);

      // 8. Hit flashes
      var activeFlashes = [];
      for (var fl = 0; fl < effects.flashes.length; fl++) {
        var flash = effects.flashes[fl];
        var fAge = (now - flash.start) / flash.duration;
        if (fAge >= 1) continue;
        activeFlashes.push(flash);
        ctx.save();
        ctx.globalAlpha = (1 - fAge) * 0.65;
        ctx.fillStyle = flash.color;
        ctx.fillRect(flash.x * TILE_SIZE, flash.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      }
      effects.flashes = activeFlashes;

      // 9. Warm torchlight vignette centered on player
      var plx = (state.player.x + 0.5) * TILE_SIZE;
      var ply = (state.player.y + 0.5) * TILE_SIZE;
      var glowRadius = (stats.visionRadius + 1.5) * TILE_SIZE;
      var grad = ctx.createRadialGradient(plx, ply, TILE_SIZE * 0.4, plx, ply, glowRadius);
      grad.addColorStop(0, 'rgba(255, 200, 110, 0.08)');
      grad.addColorStop(0.65, 'rgba(220, 145, 55, 0.03)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 10. Floating damage numbers & status popups
      var activeFloats = [];
      for (var ft = 0; ft < effects.floats.length; ft++) {
        var flt = effects.floats[ft];
        var tAge = (now - flt.start) / flt.duration;
        if (tAge >= 1) continue;
        activeFloats.push(flt);
        var label = resolveFloatText(flt, lang);
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1 - tAge) * 1.4);
        ctx.font = 'bold 11px ' + CANVAS_FONT;
        ctx.textAlign = 'center';
        var fx = flt.x * TILE_SIZE + TILE_SIZE / 2;
        var fy = flt.y * TILE_SIZE - tAge * 18 + 6;
        ctx.fillStyle = '#0c0907';
        ctx.fillText(label, fx + 1, fy + 1);
        ctx.fillStyle = flt.color;
        ctx.fillText(label, fx, fy);
        ctx.restore();
      }
      effects.floats = activeFloats;
    }

    return {
      render: render,
      spawnEvents: spawnEvents,
      clearEffects: clearEffects
    };
  }

  NS.Renderer = {
    TILE_SIZE: TILE_SIZE,
    createRenderer: createRenderer
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
