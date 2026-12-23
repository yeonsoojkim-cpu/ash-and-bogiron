(function (root) {
  'use strict';

  // Turns groups of map tiles (water, reeds, gas) into one smooth, slightly wavy outline.
  // Looks only: rules keep using the tiles themselves.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var SIZE = 48;
  var CORNER = 46; // largest corner rounding in px; short edges share their length
  var STEP = 8; // distance between outline points in px

  // Smooth position-based offset, so neighbouring outlines always agree.
  function wave(x, y, amp) {
    return {
      x: amp * (Math.sin(y * 0.061 + x * 0.013) * 0.6 + Math.sin(y * 0.139 + x * 0.047 + 1.7) * 0.4),
      y: amp * (Math.sin(x * 0.057 + y * 0.017 + 0.9) * 0.6 + Math.sin(x * 0.131 - y * 0.041 + 2.3) * 0.4)
    };
  }

  // Cells: 1 in the group, 0 not. Unknown cells copy the majority of their known
  // neighbours, so the outline never gives away what lies there.
  function buildMask(map, visible, inGroup) {
    var w = map.width;
    var h = map.height;
    var mask = new Uint8Array(w * h);
    function known(i) {
      return (visible && visible[i] === 1) || !map.explored || map.explored[i] === 1;
    }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = y * w + x;
        if (known(i)) {
          mask[i] = inGroup(i) ? 1 : 0;
          continue;
        }
        var yes = 0;
        var no = 0;
        if (x > 0 && known(i - 1)) inGroup(i - 1) ? yes++ : no++;
        if (x < w - 1 && known(i + 1)) inGroup(i + 1) ? yes++ : no++;
        if (y > 0 && known(i - w)) inGroup(i - w) ? yes++ : no++;
        if (y < h - 1 && known(i + w)) inGroup(i + w) ? yes++ : no++;
        mask[i] = yes > 0 && yes >= no ? 1 : 0;
      }
    }
    return mask;
  }

  // Corner lists of all closed outlines, group on the right-hand side of travel.
  // Cells touching only at a corner stay separate (nobody can walk diagonally).
  function traceLoops(mask, w, h) {
    function at(x, y) {
      // The map border repeats outwards so shapes run off the edge of the map.
      var cx = x < 0 ? 0 : x >= w ? w - 1 : x;
      var cy = y < 0 ? 0 : y >= h ? h - 1 : y;
      if (x < -1 || y < -1 || x > w || y > h) return 0;
      return mask[cy * w + cx];
    }
    var DX = [1, 0, -1, 0];
    var DY = [0, 1, 0, -1];
    var stride = w + 4;
    var out = {}; // vertex -> directions leaving it
    var order = [];
    function add(x, y, d) {
      var k = (y + 1) * stride + x + 1;
      if (!out[k]) out[k] = [];
      out[k].push(d);
      order.push([x, y, d]);
    }
    for (var y = -1; y <= h; y++) {
      for (var x = -1; x <= w; x++) {
        if (!at(x, y)) continue;
        if (!at(x, y - 1)) add(x, y, 0);
        if (!at(x + 1, y)) add(x + 1, y, 1);
        if (!at(x, y + 1)) add(x + 1, y + 1, 2);
        if (!at(x - 1, y)) add(x, y + 1, 3);
      }
    }
    var loops = [];
    for (var s = 0; s < order.length; s++) {
      var sx = order[s][0];
      var sy = order[s][1];
      var sd = order[s][2];
      var startList = out[(sy + 1) * stride + sx + 1];
      var at0 = startList.indexOf(sd);
      if (at0 === -1) continue; // already part of a loop
      startList.splice(at0, 1);
      var pts = [];
      var cxv = sx;
      var cyv = sy;
      var dir = sd;
      for (;;) {
        cxv += DX[dir];
        cyv += DY[dir];
        var next = -1;
        if (cxv === sx && cyv === sy && (dir + 1) % 4 === sd) {
          next = sd; // closed with a right turn, as separate diagonal cells need
        } else {
          var list = out[(cyv + 1) * stride + cxv + 1] || [];
          var tries = [(dir + 1) % 4, dir, (dir + 3) % 4];
          for (var t = 0; t < 3; t++) {
            var li = list.indexOf(tries[t]);
            if (li !== -1) {
              next = tries[t];
              list.splice(li, 1);
              break;
            }
          }
          if (next === -1) next = sd; // back at the start
        }
        if (next !== dir) pts.push({ x: cxv * SIZE, y: cyv * SIZE, din: dir, dout: next });
        dir = next;
        if (cxv === sx && cyv === sy && next === sd) break;
      }
      loops.push(pts);
    }
    return loops;
  }

  // Rounded, gently wavy points along one corner list.
  function smoothLoop(corners, amp) {
    var DX = [1, 0, -1, 0];
    var DY = [0, 1, 0, -1];
    var n = corners.length;
    var cut = [];
    var len = [];
    var i;
    for (i = 0; i < n; i++) {
      var b = corners[(i + 1) % n];
      len.push(Math.abs(b.x - corners[i].x) + Math.abs(b.y - corners[i].y));
    }
    for (i = 0; i < n; i++) cut.push(Math.min(CORNER, len[i] / 2, len[(i + n - 1) % n] / 2));
    var pts = [];
    function push(x, y) {
      var o = wave(x, y, amp);
      pts.push({ x: x + o.x, y: y + o.y });
    }
    for (i = 0; i < n; i++) {
      var c = corners[i];
      var r = cut[i];
      // Quarter circle from the incoming to the outgoing edge
      var ox = c.x - DX[c.din] * r + DX[c.dout] * r;
      var oy = c.y - DY[c.din] * r + DY[c.dout] * r;
      var arcSteps = Math.max(3, Math.round((r * 1.571) / STEP));
      for (var a = 0; a < arcSteps; a++) {
        var ang = (a / arcSteps) * Math.PI * 0.5;
        push(
          ox - DX[c.dout] * r * Math.cos(ang) + DX[c.din] * r * Math.sin(ang),
          oy - DY[c.dout] * r * Math.cos(ang) + DY[c.din] * r * Math.sin(ang)
        );
      }
      // Straight part up to the next corner
      var straight = len[i] - r - cut[(i + 1) % n];
      var steps = Math.max(1, Math.round(straight / STEP));
      for (var q = 0; q < steps; q++) {
        var dist = r + (straight * q) / steps;
        push(c.x + DX[c.dout] * dist, c.y + DY[c.dout] * dist);
      }
    }
    return pts;
  }

  function tracePoints(target, loops) {
    for (var l = 0; l < loops.length; l++) {
      var p = loops[l];
      var n = p.length;
      target.moveTo((p[n - 1].x + p[0].x) / 2, (p[n - 1].y + p[0].y) / 2);
      for (var i = 0; i < n; i++) {
        var q = p[(i + 1) % n];
        target.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + q.x) / 2, (p[i].y + q.y) / 2);
      }
      target.closePath();
    }
  }

  function sameMask(a, b) {
    if (!a || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // Keeps one outline per kind and rebuilds it only when its tiles change.
  function createCache() {
    var store = {};
    return function get(kind, map, visible, inGroup, amp) {
      var mask = buildMask(map, visible, inGroup);
      var e = store[kind];
      if (e && e.w === map.width && sameMask(e.mask, mask)) return e;
      var loops = traceLoops(mask, map.width, map.height).map(function (l) {
        return smoothLoop(l, amp);
      });
      e = store[kind] = { w: map.width, h: map.height, mask: mask, loops: loops, path: null };
      if (typeof Path2D === 'function') {
        e.path = new Path2D();
        tracePoints(e.path, loops);
      }
      return e;
    };
  }

  function clip(ctx, shape) {
    if (shape.path) ctx.clip(shape.path);
    else {
      ctx.beginPath();
      tracePoints(ctx, shape.loops);
      ctx.clip();
    }
  }

  function stroke(ctx, shape) {
    if (shape.path) ctx.stroke(shape.path);
    else {
      ctx.beginPath();
      tracePoints(ctx, shape.loops);
      ctx.stroke();
    }
  }

  // True when the outline can reach into this tile (group tile or one of its 8 neighbours).
  function touches(shape, x, y) {
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        var nx = x + dx;
        var ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= shape.w || ny >= shape.h) continue;
        if (shape.mask[ny * shape.w + nx]) return true;
      }
    }
    return false;
  }

  NS.Shoreline = {
    SIZE: SIZE,
    CORNER: CORNER,
    buildMask: buildMask,
    traceLoops: traceLoops,
    smoothLoop: smoothLoop,
    createCache: createCache,
    clip: clip,
    stroke: stroke,
    touches: touches
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Shoreline;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
