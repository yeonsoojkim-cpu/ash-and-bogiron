(function (root) {
  'use strict';

  // Painted-looking SVG backdrops for the class intros. Returns markup strings only:
  // no DOM, and its own little number sequence so the game's RNG is never touched.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  var W = 1280;
  var H = 720;

  function sequence(seed) {
    var s = seed;
    return function (min, max) {
      s = (s * 16807) % 2147483647;
      return min + ((s - 1) / 2147483646) * (max - min);
    };
  }

  function n(v) {
    return Math.round(v * 10) / 10;
  }

  function repeat(count, fn) {
    var out = '';
    for (var i = 0; i < count; i++) out += fn(i);
    return out;
  }

  function linear(id, stops) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' + stopList(stops) + '</linearGradient>';
  }

  function radial(id, stops) {
    return '<radialGradient id="' + id + '">' + stopList(stops) + '</radialGradient>';
  }

  // Each stop is [offset, colour, opacity]
  function stopList(stops) {
    return stops
      .map(function (s) {
        return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '" stop-opacity="' + (s[2] === undefined ? 1 : s[2]) + '"/>';
      })
      .join('');
  }

  function rect(x, y, w, h, fill, extra) {
    return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" fill="' + fill + '" ' + (extra || '') + '/>';
  }

  function oval(cx, cy, rx, ry, fill, extra) {
    return '<ellipse cx="' + n(cx) + '" cy="' + n(cy) + '" rx="' + n(rx) + '" ry="' + n(ry) + '" fill="' + fill + '" ' + (extra || '') + '/>';
  }

  function path(d, fill, extra) {
    return '<path d="' + d + '" fill="' + fill + '" ' + (extra || '') + '/>';
  }

  function stroke(d, colour, width, extra) {
    return path(d, 'none', 'stroke="' + colour + '" stroke-width="' + width + '" stroke-linecap="round" ' + (extra || ''));
  }

  // Uneven ground or treeline running the full width
  function ridge(r, y, rough, step) {
    var d = 'M-20 ' + (H + 20) + ' L-20 ' + n(y);
    for (var x = 0; x <= W + step; x += step) d += ' L' + n(x) + ' ' + n(y + r(-rough, rough));
    return d + ' L' + (W + 60) + ' ' + (H + 20) + ' Z';
  }

  function stoneRows(r, x, y, w, h, rows, tones) {
    var rowH = h / rows;
    var out = '';
    for (var i = 0; i < rows; i++) {
      var px = x - r(0, 50);
      while (px < x + w) {
        var bw = r(54, 108);
        out += rect(px + 2, y + i * rowH + 2, bw - 4, rowH - 4, tones[Math.floor(r(0, tones.length - 0.01))], 'rx="5" opacity="' + n(r(0.5, 0.95)) + '"');
        px += bw;
      }
    }
    return out;
  }

  function bareTree(r, x, y, h, colour) {
    var out = stroke('M' + x + ' ' + y + ' Q' + n(x + r(-14, 14)) + ' ' + n(y - h * 0.5) + ' ' + n(x + r(-10, 10)) + ' ' + n(y - h), colour, n(h / 26));
    return (
      out +
      repeat(7, function (i) {
        var by = y - h * (0.36 + i * 0.09);
        var dir = i % 2 ? 1 : -1;
        var len = h * r(0.14, 0.27);
        return stroke('M' + x + ' ' + n(by) + ' q' + n(dir * len * 0.5) + ' ' + n(-len * 0.2) + ' ' + n(dir * len) + ' ' + n(-len * 0.8), colour, n(h / 70));
      })
    );
  }

  function candle(x, y, h, id) {
    return (
      oval(x, y - h - 14, 120, 120, 'url(#' + id + '-glow)') +
      path('M' + (x - 13) + ' ' + y + ' L' + (x - 12) + ' ' + (y - h) + ' Q' + x + ' ' + (y - h - 7) + ' ' + (x + 12) + ' ' + (y - h) + ' L' + (x + 14) + ' ' + y + ' Z', '#cdb487') +
      path('M' + (x + 2) + ' ' + y + ' L' + (x + 3) + ' ' + (y - h) + ' L' + (x + 12) + ' ' + (y - h) + ' L' + (x + 14) + ' ' + y + ' Z', '#7d6240', 'opacity="0.6"') +
      path('M' + x + ' ' + (y - h - 34) + ' Q' + (x + 11) + ' ' + (y - h - 12) + ' ' + x + ' ' + (y - h - 3) + ' Q' + (x - 11) + ' ' + (y - h - 12) + ' ' + x + ' ' + (y - h - 34), '#ffd98a') +
      oval(x, y - h - 10, 3, 7, '#fff6d8')
    );
  }

  var PAINTERS = {
    // Rain-drenched debtors' yard: wall, gallows-like scale, one lit window, puddles
    courtyard: function (r, id) {
      return {
        defs:
          linear(id + '-sky', [[0, '#1b262d'], [0.55, '#46555a'], [1, '#2a3235']]) +
          radial(id + '-glow', [[0, '#ffbf62', 0.75], [0.35, '#d9832f', 0.28], [1, '#d9832f', 0]]),
        back:
          rect(0, 0, W, H, 'url(#' + id + '-sky)') +
          repeat(9, function () {
            return oval(r(0, W), r(10, 170), r(150, 300), r(24, 60), r(0, 1) > 0.5 ? '#121b20' : '#5f6e70', 'opacity="0.32" filter="url(#' + id + '-soft)"');
          }),
        paint:
          path('M640 500 L640 210 L690 160 L760 210 L760 120 L820 60 L884 120 L884 210 L1010 230 L1010 500 Z', '#1d262a') +
          path('M0 210 L300 190 L640 236 L640 520 L0 540 Z', '#232c2f') +
          stoneRows(r, 0, 236, 640, 270, 7, ['#2c3639', '#343f41', '#262f32']) +
          path('M1010 180 L1280 130 L1280 560 L1010 520 Z', '#192124') +
          stoneRows(r, 1016, 226, 270, 290, 7, ['#222b2e', '#2a3437', '#1c2427']) +
          oval(822, 176, 130, 130, 'url(#' + id + '-glow)') +
          path('M806 200 L806 166 Q822 146 838 166 L838 200 Z', '#ffc266') +
          stroke('M822 156 L822 200 M806 180 L838 180', '#33241a', 3) +
          path('M676 500 L676 380 Q730 316 784 380 L784 500 Z', '#0b1012') +
          repeat(5, function (i) {
            return rect(688 + i * 20, 352, 5, 150, '#3b474a');
          }) +
          rect(0, 498, W, 230, '#232b2c') +
          repeat(46, function () {
            return oval(r(0, W), r(515, 710), r(24, 74), r(6, 15), r(0, 1) > 0.5 ? '#2f393a' : '#1a2122', 'opacity="0.75"');
          }) +
          oval(850, 566, 200, 22, '#7d8c8d', 'opacity="0.42"') +
          oval(824, 566, 62, 11, '#d99a4c', 'opacity="0.5"') +
          oval(1120, 640, 170, 20, '#6b7a7c', 'opacity="0.32"') +
          // The crown's ore scale
          stroke('M1010 552 L1010 280', '#120d09', 15) +
          stroke('M890 322 L1130 270', '#1b130c', 11) +
          stroke('M890 322 L862 420 M890 322 L922 420 M1130 270 L1100 358 M1130 270 L1162 358', '#33383a', 3) +
          path('M848 418 L936 418 Q892 456 848 418', '#1d1510') +
          path('M1086 356 L1176 356 Q1131 394 1086 356', '#1d1510') +
          path('M858 418 L874 394 L896 386 L918 400 L926 418 Z', '#5d3a24') +
          rect(1112, 318, 38, 38, '#31383b') +
          path('M958 566 L1062 566 L1044 544 L976 544 Z', '#120d09'),
        front: repeat(90, function () {
          var x = r(-40, W);
          var y = r(-40, H);
          var l = r(26, 64);
          return stroke('M' + n(x) + ' ' + n(y) + ' l' + n(-l * 0.2) + ' ' + n(l), '#b9c9cc', n(r(0.7, 1.5)), 'opacity="' + n(r(0.1, 0.35)) + '"');
        })
      };
    },

    // The morning after: pale sun, fog banks, leaning spears and a torn banner
    battlefield: function (r, id) {
      return {
        defs:
          linear(id + '-sky', [[0, '#414642'], [0.45, '#8f8b78'], [0.7, '#a59d85'], [1, '#4b4a3f']]) +
          radial(id + '-glow', [[0, '#fff0c4', 0.85], [0.25, '#efd9a2', 0.45], [1, '#cdbb8c', 0]]),
        back:
          rect(0, 0, W, H, 'url(#' + id + '-sky)') +
          oval(900, 250, 330, 270, 'url(#' + id + '-glow)') +
          oval(900, 250, 36, 36, '#fff3d2', 'opacity="0.8"') +
          repeat(8, function () {
            return oval(r(0, W), r(20, 200), r(170, 330), r(20, 48), '#30342f', 'opacity="0.24" filter="url(#' + id + '-soft)"');
          }),
        paint:
          path(ridge(r, 372, 16, 64), '#7a7866', 'opacity="0.75"') +
          bareTree(r, 560, 400, 150, '#67675a') +
          bareTree(r, 1190, 404, 200, '#5b5c50') +
          path(ridge(r, 432, 13, 52), '#58594c') +
          oval(700, 452, 460, 30, '#c9c2a8', 'opacity="0.42" filter="url(#' + id + '-soft)"') +
          repeat(17, function (i) {
            var x = 480 + i * 48 + r(-16, 16);
            var lean = r(-46, 46);
            var h = r(90, 190);
            var y = r(468, 520);
            return (
              stroke('M' + n(x) + ' ' + n(y) + ' l' + n(lean) + ' ' + n(-h), '#2b2a23', n(r(3, 5))) +
              path('M' + n(x + lean - 6) + ' ' + n(y - h) + ' l' + n(6 + lean * 0.12) + ' -26 l6 26 Z', '#53564f')
            );
          }) +
          stroke('M1040 540 L1068 214', '#1f1b16', 8) +
          path('M1068 220 Q1120 236 1170 222 Q1190 262 1166 292 L1150 280 L1138 322 L1112 296 L1092 340 L1058 324 Z', '#5e2420') +
          path('M1068 220 Q1100 232 1122 230 L1100 300 L1090 338 L1058 324 Z', '#7a332a', 'opacity="0.7"') +
          path(ridge(r, 520, 12, 44), '#34352c') +
          oval(960, 540, 520, 26, '#b7b199', 'opacity="0.36" filter="url(#' + id + '-soft)"') +
          // A round shield and a helm left in the mud
          oval(786, 566, 58, 25, '#1f1c17') +
          oval(786, 561, 52, 21, '#59492f') +
          oval(786, 559, 13, 6, '#8b8268') +
          path('M1140 586 Q1144 542 1180 542 Q1214 546 1214 588 Z', '#3f423d') +
          stroke('M1178 544 L1176 586', '#646860', 5) +
          path(ridge(r, 606, 10, 36), '#1f2019') +
          repeat(120, function () {
            var x = r(0, W);
            var y = r(600, 700);
            return stroke('M' + n(x) + ' ' + n(y) + ' q' + n(r(-7, 7)) + ' -14 ' + n(r(-14, 14)) + ' ' + n(r(-36, -18)), r(0, 1) > 0.5 ? '#3d3d2f' : '#15160f', 2);
          }),
        front: repeat(5, function (i) {
          return oval(160 + i * 280, 420 + r(-30, 60), 300, 36, '#d5cfb7', 'opacity="0.17" filter="url(#' + id + '-soft)"');
        })
      };
    },

    // Burners' ash shrine: charred birches, a stone arch over live coals, drifts of ash
    shrine: function (r, id) {
      return {
        defs:
          linear(id + '-sky', [[0, '#120d10'], [0.55, '#3a1d18'], [1, '#1a100d']]) +
          radial(id + '-glow', [[0, '#ffb04a', 0.95], [0.25, '#ee6a1f', 0.52], [0.6, '#a3300f', 0.18], [1, '#a3300f', 0]]),
        back:
          rect(0, 0, W, H, 'url(#' + id + '-sky)') +
          repeat(10, function () {
            return oval(r(200, W), r(30, 260), r(130, 270), r(28, 66), r(0, 1) > 0.5 ? '#65291b' : '#0d090b', 'opacity="0.36" filter="url(#' + id + '-soft)"');
          }) +
          oval(890, 430, 520, 390, 'url(#' + id + '-glow)', 'opacity="0.75"'),
        paint:
          repeat(17, function (i) {
            var x = 20 + i * 78 + r(-22, 22);
            return bareTree(r, n(x), 500, r(250, 440), i % 3 ? '#1b1110' : '#2c1a16');
          }) +
          path(ridge(r, 492, 9, 40), '#241713') +
          // Standing stones and lintel
          path('M728 540 L742 288 L812 276 L820 540 Z', '#33241f') +
          path('M962 540 L968 276 L1042 290 L1054 540 Z', '#2b1e1a') +
          path('M700 288 L716 226 L1060 214 L1082 282 L892 270 Z', '#3d2c25') +
          path('M820 540 L812 276 L826 290 L832 540 Z M962 540 L968 276 L956 292 L950 540 Z', '#c8622a', 'opacity="0.62"') +
          stroke('M770 340 l22 26 l-22 26 l-22 -26 Z M1006 340 l22 26 l-22 26 l-22 -26 Z', '#8e4a28', 4) +
          oval(891, 246, 17, 17, '#140c0a') +
          oval(891, 246, 8, 8, '#e0762b') +
          // Fire bowl
          oval(891, 470, 190, 170, 'url(#' + id + '-glow)') +
          path('M850 484 Q846 420 878 380 Q884 420 896 404 Q900 364 890 336 Q934 380 928 428 Q944 416 940 398 Q966 446 930 486 Z', '#e8651d') +
          path('M866 484 Q866 438 888 414 Q894 440 908 420 Q928 456 914 486 Z', '#ffb648') +
          path('M880 484 Q880 458 893 446 Q908 466 902 486 Z', '#fff0b8') +
          path('M824 480 L958 480 Q944 540 891 542 Q838 540 824 480', '#1c1210') +
          stroke('M826 482 L956 482', '#e48538', 5) +
          path('M600 572 Q740 512 890 534 Q1050 516 1230 580 L1280 720 L520 720 Z', '#5c514b') +
          path('M640 584 Q760 536 890 550 Q1020 536 1150 584 Q900 610 640 584', '#8b7a6d', 'opacity="0.7"') +
          path(ridge(r, 606, 10, 42), '#1f1613') +
          repeat(34, function () {
            return oval(r(600, 1200), r(560, 690), r(2, 6), r(1.5, 3), r(0, 1) > 0.4 ? '#ff8f36' : '#ffd072', 'opacity="' + n(r(0.4, 0.95)) + '"');
          }),
        front: repeat(46, function () {
          return oval(r(520, 1260), r(60, 500), r(1, 3), r(1, 3), '#ffab52', 'opacity="' + n(r(0.3, 0.9)) + '"');
        })
      };
    },

    // Moonlit toll-bridge: arches over black water, the toll-house, lanterns at both ends
    bridge: function (r, id) {
      return {
        defs:
          linear(id + '-sky', [[0, '#0b1424'], [0.6, '#2a4260'], [1, '#1a2a3d']]) +
          radial(id + '-glow', [[0, '#ffcf7a', 0.9], [0.3, '#dd8a35', 0.32], [1, '#dd8a35', 0]]) +
          radial(id + '-moon', [[0, '#e9f1ff', 0.75], [0.25, '#a9c3e6', 0.32], [1, '#7f9fca', 0]]),
        back:
          rect(0, 0, W, H, 'url(#' + id + '-sky)') +
          repeat(50, function () {
            return oval(r(0, W), r(0, 260), 1.2, 1.2, '#dbe7fa', 'opacity="' + n(r(0.2, 0.8)) + '"');
          }) +
          oval(740, 150, 330, 330, 'url(#' + id + '-moon)') +
          oval(740, 150, 56, 56, '#e8edf0') +
          oval(724, 138, 15, 11, '#c3ccd4', 'opacity="0.6"') +
          oval(756, 168, 19, 12, '#c9d1d8', 'opacity="0.6"') +
          oval(860, 186, 250, 17, '#17263a', 'opacity="0.75" filter="url(#' + id + '-soft)"') +
          oval(560, 122, 210, 14, '#22354e', 'opacity="0.7" filter="url(#' + id + '-soft)"'),
        paint:
          path(ridge(r, 330, 26, 34), '#16263a') +
          rect(0, 458, W, 270, '#0d1826') +
          repeat(34, function () {
            var w = r(16, 74);
            return oval(740 + r(-90, 90), r(470, 660), w, 2.4, '#c4d8ef', 'opacity="' + n(r(0.16, 0.6)) + '"');
          }) +
          // Bridge deck with three arches
          path(
            'M330 356 Q800 292 1280 344 L1280 560 L1212 560 L1212 480 Q1150 384 1088 480 L1088 570 L1010 570 L1010 474 Q930 364 850 474 L850 570 L770 570 L770 480 Q700 384 630 480 L630 570 L548 570 L548 500 Q480 410 410 500 L330 540 Z',
            '#1f2b38'
          ) +
          path('M330 356 Q800 292 1280 344 L1280 362 Q800 310 330 374 Z', '#7189a3') +
          repeat(48, function () {
            var x = r(560, 1260);
            return rect(x, r(372, 398), r(22, 44), 11, r(0, 1) > 0.5 ? '#2c3b4b' : '#17212c', 'rx="3" opacity="0.8"');
          }) +
          repeat(20, function (i) {
            var x = 360 + i * 48;
            return stroke('M' + x + ' ' + n(352 - Math.sin((x - 330) / 302) * 28) + ' l0 -34', '#121b26', 6);
          }) +
          stroke('M330 324 Q800 256 1280 312', '#121b26', 6) +
          // Toll-house
          path('M1096 326 L1096 206 L1220 200 L1220 326 Z', '#16202b') +
          path('M1070 214 L1156 124 L1250 206 Z', '#0d141d') +
          rect(1132, 238, 34, 40, '#ffbd5c') +
          stroke('M1149 238 L1149 278 M1132 258 L1166 258', '#1a1512', 3) +
          stroke('M1082 316 L880 246', '#4d3a2c', 9) +
          stroke('M1034 299 L1000 288 M960 274 L926 262', '#b7a68a', 9) +
          // Lanterns closing in from both ends
          [[520, 282], [1050, 256], [464, 292]]
            .map(function (p) {
              return (
                oval(p[0], p[1], 92, 92, 'url(#' + id + '-glow)') +
                rect(p[0] - 6, p[1] - 9, 12, 18, '#ffdf98', 'rx="3"') +
                stroke('M' + p[0] + ' ' + (p[1] - 10) + ' q9 -12 18 0', '#0c1118', 3) +
                path('M' + (p[0] + 14) + ' ' + (p[1] + 48) + ' q-2 -52 12 -58 q-7 -16 7 -19 q14 3 7 19 q15 8 12 58 Z', '#0a1018')
              );
            })
            .join('') +
          oval(520, 520, 50, 5, '#e8a24e', 'opacity="0.4"') +
          oval(1050, 526, 60, 5, '#e8a24e', 'opacity="0.45"') +
          path(ridge(r, 622, 14, 38), '#070d15') +
          repeat(70, function () {
            var x = r(0, W);
            return stroke('M' + n(x) + ' 650 q' + n(r(-8, 8)) + ' -40 ' + n(r(-20, 20)) + ' ' + n(r(-108, -50)), '#070d15', 3);
          }),
        front: repeat(4, function (i) {
          return oval(260 + i * 300, 476 + r(-10, 34), 280, 20, '#8fa9c8', 'opacity="0.17" filter="url(#' + id + '-soft)"');
        })
      };
    },

    // Candlelit table: the parchment, its iron-black seal, and an empty signature line
    contract: function (r, id) {
      return {
        defs:
          linear(id + '-sky', [[0, '#0d0907'], [1, '#2a1a10']]) +
          linear(id + '-page', [[0, '#dcc493'], [0.7, '#c1a169'], [1, '#8f703f']]) +
          radial(id + '-glow', [[0, '#ffcf7d', 0.85], [0.3, '#e08d37', 0.36], [1, '#a8571b', 0]]),
        back: rect(0, 0, W, H, 'url(#' + id + '-sky)') + oval(860, 250, 640, 430, 'url(#' + id + '-glow)', 'opacity="0.55"'),
        paint:
          repeat(8, function (i) {
            return (
              path('M0 ' + (190 + i * 70) + ' L1280 ' + (174 + i * 70) + ' L1280 ' + (240 + i * 70) + ' L0 ' + (257 + i * 70) + ' Z', i % 2 ? '#3a2416' : '#432b1a') +
              repeat(6, function () {
                var x = r(0, 1100);
                var y = 200 + i * 70 + r(0, 44);
                return stroke('M' + n(x) + ' ' + n(y) + ' q' + n(r(60, 130)) + ' ' + n(r(-9, 9)) + ' ' + n(r(150, 260)) + ' -3', '#24150c', n(r(1, 2.6)), 'opacity="0.7"');
              })
            );
          }) +
          path('M628 118 L1080 88 L1118 566 L650 600 Z', '#0c0705', 'opacity="0.6" transform="translate(14 18)"') +
          path('M628 118 Q850 84 1080 88 Q1092 330 1118 566 Q880 578 650 600 Q646 360 628 118 Z', 'url(#' + id + '-page)') +
          path('M628 118 Q664 112 690 108 Q672 140 634 158 Z M1118 566 Q1080 568 1052 570 Q1078 540 1113 520 Z', '#77592f', 'opacity="0.8"') +
          repeat(9, function () {
            return oval(r(670, 1080), r(130, 540), r(12, 42), r(8, 26), '#87683a', 'opacity="0.2"');
          }) +
          '<g transform="rotate(-3.6 870 340)">' +
          stroke('M770 146 q22 -18 40 0 t40 0 t40 0 t40 0 t40 0', '#38200f', 7) +
          repeat(9, function (i) {
            var y = 190 + i * 24;
            var end = i === 8 ? 880 : 1052 - r(0, 40);
            var d = 'M684 ' + y;
            for (var x = 684; x < end; x += 13) d += ' q3 ' + n(r(-9, -3)) + ' 6 0 t6 ' + n(r(-1, 1));
            return stroke(d, '#4a2e18', 2.3, 'opacity="0.86"');
          }) +
          // Left blank on purpose
          stroke('M690 494 L904 494', '#4a2e18', 2.4) +
          stroke('M694 474 l13 15 M707 474 l-13 15', '#6f2017', 3.4) +
          '</g>' +
          // Iron-wax seal pressed with a shackle
          path('M974 470 Q978 424 1024 426 Q1076 420 1080 468 Q1094 506 1056 524 Q1022 540 992 520 Q958 508 974 470', '#15151a') +
          oval(1026, 474, 38, 37, '#292a31') +
          stroke('M1010 484 a18 18 0 1 1 32 0 M1004 485 L1048 485', '#737784', 6) +
          stroke('M990 450 q14 -20 36 -20', '#8d93a0', 3, 'opacity="0.8"') +
          // Quill, unused and dry
          path('M1118 420 Q1190 300 1240 158 Q1262 250 1206 338 Q1166 396 1118 420', '#8c8273') +
          stroke('M1098 452 Q1180 330 1240 162', '#2b221a', 4) +
          candle(560, 330, 118, id) +
          candle(1196, 560, 84, id) +
          oval(560, 332, 44, 11, '#1b110a', 'opacity="0.75"'),
        front: ''
      };
    },

    // Looking up the shaft: wet steps going down and the iron grate shut over grey light
    descent: function (r, id) {
      var bars = '';
      for (var i = 0; i < 9; i++) bars += rect(722 + i * 38, 42, 11, 186, '#0b0d0e') + rect(724 + i * 38, 42, 3, 186, '#77858a', 'opacity="0.65"');
      return {
        defs:
          linear(id + '-sky', [[0, '#12171a'], [1, '#06080a']]) +
          linear(id + '-beam', [[0, '#cfe0e2', 0.5], [0.6, '#8ca5aa', 0.14], [1, '#8ca5aa', 0]]) +
          radial(id + '-glow', [[0, '#ffc068', 0.85], [0.3, '#cf7527', 0.3], [1, '#cf7527', 0]]) +
          radial(id + '-day', [[0, '#e2eded', 0.8], [0.5, '#8fa5a9', 0.3], [1, '#8fa5a9', 0]]),
        back: rect(0, 0, W, H, 'url(#' + id + '-sky)'),
        paint:
          stoneRows(r, 0, 0, W, 560, 11, ['#1c2427', '#232c2f', '#171e21', '#29332f']) +
          path('M0 0 L640 0 L560 720 L0 720 Z', '#05070a', 'opacity="0.42"') +
          oval(890, 130, 390, 290, 'url(#' + id + '-day)', 'opacity="0.7"') +
          path('M690 20 L1090 20 L1090 250 L690 250 Z', '#0a0d0f') +
          path('M712 40 L1068 40 L1068 230 L712 230 Z', '#a9babb') +
          path('M712 40 L1068 40 L1068 104 Q960 78 870 108 Q790 126 712 96 Z', '#6d7f84', 'opacity="0.8"') +
          bars +
          repeat(3, function (k) {
            return rect(708, 78 + k * 54, 364, 13, '#101415') + rect(708, 79 + k * 54, 364, 3, '#66747a', 'opacity="0.6"');
          }) +
          rect(1046, 118, 42, 48, '#191512', 'rx="4"') +
          stroke('M1056 120 q11 -30 22 0', '#4c5659', 6) +
          oval(1067, 141, 4, 6, '#050505') +
          repeat(8, function (k) {
            var y = 296 + k * 48;
            var x = 740 - k * 40;
            var w = 300 + k * 72;
            return (
              path('M' + x + ' ' + y + ' L' + (x + w) + ' ' + y + ' L' + (x + w + 22) + ' ' + (y + 20) + ' L' + (x - 22) + ' ' + (y + 20) + ' Z', '#4a575a', 'opacity="' + n(1 - k * 0.1) + '"') +
              rect(x - 22, y + 20, w + 44, 30, '#151b1d')
            );
          }) +
          path('M712 230 L1068 230 L1240 700 L560 700 Z', 'url(#' + id + '-beam)') +
          // Wall chain, and one guttering torch
          repeat(9, function (k) {
            return oval(1156 + (k % 2) * 2, 160 + k * 25, k % 2 ? 4 : 9, 15, 'none', 'stroke="#4d585b" stroke-width="4"');
          }) +
          oval(572, 296, 190, 190, 'url(#' + id + '-glow)') +
          stroke('M572 392 L572 312', '#2b1c12', 13) +
          path('M555 316 Q551 276 574 238 Q580 266 590 260 Q600 294 588 318 Z', '#e77a26') +
          path('M564 316 Q564 290 575 270 Q586 294 581 317 Z', '#ffd987') +
          repeat(20, function () {
            var x = r(640, 1230);
            var y = r(270, 420);
            return stroke('M' + n(x) + ' ' + n(y) + ' l0 ' + n(r(20, 70)), '#92a7ab', 1.4, 'opacity="0.22"');
          }),
        front: repeat(26, function () {
          var x = r(720, 1062);
          return stroke('M' + n(x) + ' ' + n(r(230, 560)) + ' l0 ' + n(r(10, 28)), '#d6e5e7', 1.3, 'opacity="0.42"');
        })
      };
    }
  };

  // Under the forge: an iron lid in the ash, lit from below
  PAINTERS.trapdoor = function (r, id) {
    return {
      defs: radial(id + '-glow', [[0, '#ff9a3c', 0.75], [1, '#ff7a24', 0]]),
      back: rect(0, 0, W, H, '#17130f'),
      paint: stoneRows(r, 0, 0, W, H, 9, ['#26211c', '#2c2620', '#201b17']),
      front: oval(780, 480, 380, 190, '#4a433c') + oval(780, 480, 360, 200, 'url(#' + id + '-glow)') +
        path('M620 420 L920 420 L980 560 L570 560 Z', '#332d28', 'stroke="#ffb45a" stroke-width="5"') +
        oval(776, 490, 34, 16, 'none', 'stroke="#8c8074" stroke-width="8"')
    };
  };
  var IDS = Object.keys(PAINTERS);
  // Moving layer laid over each still
  var MOTION = {
    courtyard: 'rain',
    battlefield: 'mist',
    shrine: 'embers',
    bridge: 'mist',
    contract: 'flicker',
    descent: 'rain'
  };

  function backdropSvg(backdropId) {
    if (IDS.indexOf(backdropId) === -1) return '';
    var id = 'bd-' + backdropId;
    var art = PAINTERS[backdropId](sequence(7919 + IDS.indexOf(backdropId) * 104729), id);
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' +
      '<defs>' +
      art.defs +
      // Ragged brush edges, soft fog, and a canvas grain
      '<filter id="' + id + '-brush" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency="0.022 0.04" numOctaves="3" seed="4" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="13" xChannelSelector="R" yChannelSelector="G"/></filter>' +
      '<filter id="' + id + '-soft" x="-30%" y="-150%" width="160%" height="400%"><feGaussianBlur stdDeviation="17"/></filter>' +
      '<filter id="' + id + '-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.11" numOctaves="4" seed="9"/><feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.38  1.5 0 0 0 -0.55"/></filter>' +
      '</defs>' +
      art.back +
      '<g filter="url(#' + id + '-brush)">' +
      art.paint +
      '</g>' +
      art.front +
      '<rect width="' + W + '" height="' + H + '" filter="url(#' + id + '-grain)" opacity="0.34" style="mix-blend-mode:overlay"/>' +
      '</svg>'
    );
  }

  function motionHtml(backdropId) {
    var kind = MOTION[backdropId];
    if (!kind) return '';
    var r = sequence(4243);
    var inner = '';
    if (kind === 'rain') {
      // Two identical halves, so the loop has no seam
      var drops = repeat(70, function () {
        var x = r(0, W);
        var y = r(0, H - 60);
        var l = r(22, 54);
        return stroke('M' + n(x) + ' ' + n(y) + ' l' + n(-l * 0.1) + ' ' + n(l), '#c6d6d9', 1.2, 'opacity="' + n(r(0.15, 0.45)) + '"');
      });
      inner =
        '<svg viewBox="0 0 ' + W + ' ' + H * 2 + '" preserveAspectRatio="none" aria-hidden="true"><g>' + drops + '</g><g transform="translate(0 ' + H + ')">' + drops + '</g></svg>';
    } else if (kind === 'embers') {
      inner = repeat(18, function () {
        return '<i style="left:' + n(r(46, 96)) + '%;animation-delay:-' + n(r(0, 9)) + 's;animation-duration:' + n(r(6, 11)) + 's"></i>';
      });
    } else {
      inner = '<i></i><i></i>';
    }
    return '<div class="intro-motion intro-motion-' + kind + '" aria-hidden="true">' + inner + '</div>';
  }

  NS.CutsceneArt = {
    IDS: IDS,
    backdropSvg: backdropSvg,
    motionHtml: motionHtml
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.CutsceneArt;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
