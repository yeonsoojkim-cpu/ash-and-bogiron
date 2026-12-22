(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  // 8 octant multipliers for recursive shadowcasting
  var MULT = [
    [1, 0, 0, -1, -1, 0, 0, 1],
    [0, 1, -1, 0, 0, -1, 1, 0],
    [0, 1, 1, 0, 0, -1, -1, 0],
    [1, 0, 0, 1, -1, 0, 0, -1]
  ];

  function computeFov(width, height, originX, originY, radius, isOpaque) {
    var visible = new Uint8Array(width * height);
    var distMap = new Float32Array(width * height);
    for (var i = 0; i < distMap.length; i++) distMap[i] = 999;

    function mark(x, y) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      var dx = x - originX;
      var dy = y - originY;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= radius + 0.35) {
        var idx = y * width + x;
        visible[idx] = 1;
        distMap[idx] = d;
      }
    }

    function castLight(row, startSlope, endSlope, xx, xy, yx, yy) {
      if (startSlope < endSlope) return;
      var nextStart = startSlope;
      for (var j = row; j <= radius; j++) {
        var dx = -j - 1;
        var dy = -j;
        var blocked = false;
        while (dx <= 0) {
          dx += 1;
          var mapX = originX + dx * xx + dy * xy;
          var mapY = originY + dx * yx + dy * yy;
          var lSlope = (dx - 0.5) / (dy + 0.5);
          var rSlope = (dx + 0.5) / (dy - 0.5);
          if (startSlope < rSlope) {
            continue;
          } else if (endSlope > lSlope) {
            break;
          }
          if (dx * dx + dy * dy <= (radius + 0.35) * (radius + 0.35)) {
            mark(mapX, mapY);
          }
          var opaque =
            mapX < 0 ||
            mapY < 0 ||
            mapX >= width ||
            mapY >= height ||
            isOpaque(mapX, mapY);
          if (blocked) {
            if (opaque) {
              nextStart = rSlope;
            } else {
              blocked = false;
              startSlope = nextStart;
            }
          } else if (opaque && j < radius) {
            blocked = true;
            castLight(j + 1, startSlope, lSlope, xx, xy, yx, yy);
            nextStart = rSlope;
          }
        }
        if (blocked) break;
      }
    }

    mark(originX, originY);
    for (var oct = 0; oct < 8; oct++) {
      castLight(1, 1.0, 0.0, MULT[0][oct], MULT[1][oct], MULT[2][oct], MULT[3][oct]);
    }

    return {
      visible: visible,
      distMap: distMap
    };
  }

  NS.FOV = {
    computeFov: computeFov
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.FOV;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
