(function (root) {
  'use strict';

  // Touch rules for phones. Pure: reads the run, never changes it, no DOM.
  //
  // One rule for the grid:
  //   next to the hunter  -> step there, or strike what stands there
  //   a monster out of reach -> look at it, never walk to it
  //   anywhere else       -> walk there over known, safe ground; one step per tap while a foe is in sight
  // A walk never enters marked, burning or gassed tiles, a line being aimed at, or a tile next to a foe.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Look = NS.Look || (req ? req('./look.js') : null);
  var Skills = NS.Skills || (req ? req('./skills.js') : null);
  var MarshRules = NS.MarshRules || (req ? req('./marsh-rules.js') : null);
  var ForestRules = NS.ForestRules || (req ? req('./forest-rules.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Strongroom = NS.Strongroom || (req ? req('./strongroom.js') : null);
  var Passives = NS.Passives || (req ? req('./passives.js') : null);

  var DIRS = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 }
  ];
  var CONFIG = {
    holdMs: 380, // press and hold to inspect
    slopPx: 14, // a finger that slides further than this was not a tap
    bouncePx: 24,
    bounceMs: 60, // a second touch this soon, in the same place, is the same tap
    armMs: 4000, // how long "tap again" waits
    walkMs: 135, // pace of a walk
    waterCost: 6,
    stickPx: 132,
    stickMinPx: 84,
    stickOn: 0.34, // how far (part of the radius) a tilt has to go to count, and where it ends again
    stickOff: 0.22,
    stickHoldMs: 300, // a tilt shorter than this is exactly one turn
    stickRepeatMs: 185, // pace while held
    stickTurnMs: 120, // shortest gap between two directions, so a sloppy diagonal is one step and not two
    stickAlertMs: 350 // after a fright, sliding on to another direction this soon is not an order
  };

  // ---- Danger the player can already see on screen ----

  function hasTile(list, x, y) {
    return (list || []).some(function (t) {
      return t.x === x && t.y === y;
    });
  }

  function stopsShot(map, x, y) {
    if (!MapGen.inBounds(x, y, map.width, map.height)) return true;
    var t = map.tiles[MapGen.idx(x, y, map.width)];
    return t === MapGen.TILE.WALL || t === MapGen.TILE.POST || t === MapGen.TILE.TROUGH;
  }

  // The whole aimed line up to the first thing standing in it. The hunter does not shorten it:
  // stepping back along the line is still being shot.
  function inAimedLine(state, x, y) {
    return (state.pendingAims || []).some(function (aim) {
      var shooter = state.map.monsters.filter(function (m) {
        return m.id === aim.monsterId && m.hp > 0;
      })[0];
      if (!shooter) return false;
      for (var i = 0; i < (aim.tiles || []).length; i++) {
        var t = aim.tiles[i];
        if (stopsShot(state.map, t.x, t.y)) return false;
        if (t.x === x && t.y === y) return Engine.isVisible(state, x, y);
        var occ = Engine.monsterAt(state, t.x, t.y);
        if (occ && occ.id !== shooter.id && !(occ.intangibleTurns > 0)) return false;
      }
      return false;
    });
  }

  // null, 'marked', 'aimed', 'fire' or 'flood'
  function dangerAt(state, x, y) {
    var map = state.map;
    var marked = (state.pendingRoots || []).concat(state.pendingBursts || []).some(function (trap) {
      return hasTile(trap.tiles && trap.tiles.length ? trap.tiles : [trap], x, y);
    });
    if (marked) return 'marked';
    if (inAimedLine(state, x, y)) return 'aimed';
    if (ForestRules && (ForestRules.hasFireAt(map, x, y) || ForestRules.willGrassCatchAt(map, x, y))) return 'fire';
    var flooding = (state.pendingFloods || []).some(function (fl) {
      return (fl.patches || []).some(function (patch) {
        return hasTile(patch, x, y);
      });
    });
    if (NS.Office && NS.Office.hasInkAt(map, x, y)) return 'ink';
    return flooding ? 'flood' : null;
  }

  function visibleMonsters(state) {
    return Look.listVisible(state);
  }

  function nextToMonster(monsters, x, y) {
    return monsters.some(function (m) {
      return MapGen.distanceToMonster(m, x, y) <= 1;
    });
  }

  function isKnownFloor(state, x, y) {
    var map = state.map;
    if (!MapGen.inBounds(x, y, map.width, map.height)) return false;
    var i = MapGen.idx(x, y, map.width);
    return map.explored[i] === 1 && MapGen.isWalkableTile(map.tiles[i]) && !Props.solidAt(map, x, y);
  }

  function waterTurns(state, x, y) {
    return MarshRules ? MarshRules.getPlayerWaterMoveCost(state, x, y) : 1;
  }

  function inWater(state) {
    var p = state.player;
    return state.map.tiles[MapGen.idx(p.x, p.y, state.map.width)] === MapGen.TILE.WATER;
  }

  // ---- Walking ----

  // Cheapest known route from the hunter to every tile. `careful` leaves out everything dangerous.
  function flood(state, careful) {
    var map = state.map;
    var p = state.player;
    var foes = visibleMonsters(state);
    var start = MapGen.idx(p.x, p.y, map.width);
    var cost = {};
    var from = {};
    var open = [{ i: start, c: 0 }];
    cost[start] = 0;
    while (open.length > 0) {
      var at = 0;
      for (var k = 1; k < open.length; k++) if (open[k].c < open[at].c) at = k;
      var cur = open.splice(at, 1)[0];
      if (cur.c > cost[cur.i]) continue;
      var cx = cur.i % map.width;
      var cy = Math.floor(cur.i / map.width);
      for (var d = 0; d < 4; d++) {
        var x = cx + DIRS[d].dx;
        var y = cy + DIRS[d].dy;
        if (!isKnownFloor(state, x, y)) continue;
        var i = MapGen.idx(x, y, map.width);
        var isWater = map.tiles[i] === MapGen.TILE.WATER;
        if (isWater && state.isTutorial) continue;
        var slow = waterTurns(state, x, y) > 1;
        if (careful) {
          if (dangerAt(state, x, y) || nextToMonster(foes, x, y)) continue;
          if (MarshRules && MarshRules.hasGasAt(map, x, y)) continue;
          if (slow && foes.length > 0) continue;
        } else if (Engine.isVisible(state, x, y) && Engine.monsterAt(state, x, y)) {
          continue;
        }
        var c = cur.c + (slow ? CONFIG.waterCost : 1);
        if (cost[i] === undefined || c < cost[i]) {
          cost[i] = c;
          from[i] = cur.i;
          open.push({ i: i, c: c });
        }
      }
    }
    return { cost: cost, from: from, start: start };
  }

  function pathTo(state, route, goal) {
    var w = state.map.width;
    var out = [];
    for (var i = goal; i !== route.start; i = route.from[i]) out.unshift({ x: i % w, y: Math.floor(i / w) });
    return out;
  }

  // Closest reachable tile to somewhere that cannot be stood on or is not known yet
  function closestTo(state, route, x, y) {
    var w = state.map.width;
    var best = null;
    Object.keys(route.cost).forEach(function (key) {
      var i = +key;
      var far = Math.abs((i % w) - x) + Math.abs(Math.floor(i / w) - y);
      if (!best || far < best.far || (far === best.far && route.cost[i] < best.cost)) {
        best = { i: i, far: far, cost: route.cost[i] };
      }
    });
    return best;
  }

  function planWalk(state, x, y) {
    var p = state.player;
    var map = state.map;
    if ((p.rootedTurns || 0) > 0) return { kind: 'refuse', reason: 'rooted' };
    var route = flood(state, true);
    var inside = MapGen.inBounds(x, y, map.width, map.height);
    var goal = inside ? MapGen.idx(x, y, map.width) : -1;
    if (inside && isKnownFloor(state, x, y)) {
      if (route.cost[goal] === undefined) {
        var anyWay = flood(state, false).cost[goal] !== undefined;
        return { kind: 'refuse', reason: anyWay ? 'danger' : 'no_way' };
      }
    } else {
      var near = closestTo(state, route, x, y);
      var known = inside && map.explored[goal] === 1;
      var now = Math.abs(p.x - x) + Math.abs(p.y - y);
      // A wall is only a target when there is ground right beside it
      if (!near || near.far >= now || (known && near.far > 2)) return { kind: 'refuse', reason: 'no_way' };
      goal = near.i;
    }
    var path = pathTo(state, route, goal);
    if (path.length === 0) return { kind: 'none' };
    var step = { dx: path[0].x - p.x, dy: path[0].y - p.y };
    if (visibleMonsters(state).length > 0) {
      return { kind: 'step', dx: step.dx, dy: step.dy, path: [path[0]], single: true };
    }
    var end = path[path.length - 1];
    var straight = Math.abs(end.x - p.x) + Math.abs(end.y - p.y);
    // A long way round is easy to ask for by accident
    if (path.length > straight * 2 + 10) return { kind: 'confirm', reason: 'long', then: { kind: 'walk', path: path }, turns: path.length };
    return { kind: 'walk', path: path };
  }

  // What a tap on a map tile means right now
  function planTap(state, x, y) {
    if (!state || state.status !== 'playing') return { kind: 'none' };
    var p = state.player;
    var dx = x - p.x;
    var dy = y - p.y;
    if (dx === 0 && dy === 0) return { kind: 'none', reason: 'self' };

    var foe = Look.findVisibleAt(state, x, y);
    if (foe) {
      for (var i = 0; i < 4; i++) {
        var d = DIRS[i];
        if (Engine.monsterAt(state, p.x + d.dx, p.y + d.dy) === foe) {
          return { kind: 'attack', dx: d.dx, dy: d.dy, id: foe.id };
        }
      }
      return { kind: 'inspect', id: foe.id };
    }
    if (Strongroom && Strongroom.isRoomTile(state.map, x, y)) {
      if (Strongroom.isAtBars(state)) return { kind: 'step', dx: 0, dy: -1 };
      var room = state.map.strongroom;
      if (state.map.explored[MapGen.idx(x, room.y, state.map.width)] === 1) {
        return planWalk(state, x, room.y + 1);
      }
    }
    // A thing on the floor: walk up to it, then into it
    if (Math.abs(dx) + Math.abs(dy) !== 1) return planWalk(state, x, y);

    return planStep(state, dx, dy);
  }

  // One step (or strike) to a neighbour, asking first where a step costs more than it seems to
  function planStep(state, dx, dy) {
    var p = state.player;
    var x = p.x + dx;
    var y = p.y + dy;
    var step = { kind: 'step', dx: dx, dy: dy };
    if (Look.findVisibleAt(state, x, y)) return { kind: 'attack', dx: dx, dy: dy };
    if (!isKnownFloor(state, x, y) || (p.rootedTurns || 0) > 0) return step; // costs nothing, the game says why
    var danger = dangerAt(state, x, y);
    if (danger) return { kind: 'confirm', reason: danger, then: step };
    if (!state.isTutorial && !inWater(state) && waterTurns(state, x, y) > 1) {
      return { kind: 'confirm', reason: 'water', then: step };
    }
    return step;
  }

  // ---- A walk stops as soon as anything worth a decision happens ----

  function snapshot(state) {
    return {
      status: state.status,
      floor: state.floor,
      hp: state.player.hp,
      x: state.player.x,
      y: state.player.y,
      items: state.map.items.length,
      foes: visibleMonsters(state).length,
      coins: state.player.coins || 0
    };
  }

  function shouldStop(before, after, expected) {
    if (after.status !== 'playing' || after.floor !== before.floor) return 'screen';
    if (after.hp < before.hp) return 'hurt';
    if (after.foes > 0) return 'foe';
    if (after.x !== expected.x || after.y !== expected.y) return 'blocked';
    if (after.items !== before.items) return 'item';
    return null;
  }

  // ---- The stick: one tilt is one turn, holding it repeats plain steps only ----

  // May a held stick take this step by itself? Never a strike, a bump, a question, gas or a tile next to a foe.
  function canHold(state, dx, dy) {
    var x = state.player.x + dx;
    var y = state.player.y + dy;
    return (
      isKnownFloor(state, x, y) &&
      planStep(state, dx, dy).kind === 'step' &&
      !(MarshRules && MarshRules.hasGasAt(state.map, x, y)) &&
      !nextToMonster(visibleMonsters(state), x, y)
    );
  }

  // Blows announced on ground the hunter can see
  function warnings(state) {
    return []
      .concat(state.pendingRoots || [], state.pendingBursts || [], state.pendingAims || [])
      .map(function (w) {
        return w.tiles && w.tiles.length ? w.tiles : [w];
      })
      .filter(function (tiles) {
        return tiles.some(function (t) {
          return Engine.isVisible(state, t.x, t.y);
        });
      })
      .map(function (tiles) {
        return tiles
          .map(function (t) {
            return t.x + ',' + t.y;
          })
          .join(' ');
      });
  }

  function stickSnapshot(state) {
    var s = snapshot(state);
    s.seen = visibleMonsters(state).map(function (m) {
      return m.id;
    });
    s.warnings = warnings(state);
    return s;
  }

  function hasNew(before, after) {
    return after.some(function (v) {
      return before.indexOf(v) === -1;
    });
  }

  // Why a held stick lets go after a turn. `expected` is the tile stepped to, or null for a strike.
  function stickStop(before, after, expected) {
    if (after.status !== 'playing' || after.floor !== before.floor) return 'screen';
    if (after.hp < before.hp) return 'hurt';
    if (hasNew(before.seen, after.seen)) return 'foe';
    if (hasNew(before.warnings, after.warnings)) return 'warning';
    if (!expected) return 'struck';
    if (after.x !== expected.x || after.y !== expected.y) return 'blocked';
    return null;
  }

  // Follows one finger on the stick and says when a turn is due. Knows nothing about the run.
  function createStick() {
    var s = null; // { id, cx, cy, r, x, y, dir, fresh, halted, nextAt, lastAt, lockUntil }

    function aimed(x, y) {
      var ax = Math.abs(x);
      var ay = Math.abs(y);
      var far = Math.sqrt(x * x + y * y) / s.r;
      if (far < (s.dir < 0 ? CONFIG.stickOn : CONFIG.stickOff)) return -1;
      // The direction already held wins near the diagonals
      var side = s.dir < 0 ? ax >= ay : s.dir % 2 === 1 ? ax * 1.3 >= ay : ax > ay * 1.3;
      return side ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0;
    }

    function track(x, y, now) {
      s.x = x - s.cx;
      s.y = y - s.cy;
      var dir = aimed(s.x, s.y);
      if (dir === s.dir) return;
      s.dir = dir;
      s.fresh = dir >= 0 && now >= s.lockUntil;
      s.halted = dir >= 0 && !s.fresh;
      if (dir < 0) s.lockUntil = 0;
    }

    return {
      down: function (id, cx, cy, r, x, y, now) {
        if (s) return;
        s = { id: id, cx: cx, cy: cy, r: r, x: 0, y: 0, dir: -1, fresh: false, halted: false, nextAt: 0, lastAt: -1e9, lockUntil: 0 };
        track(x, y, now);
      },
      move: function (id, x, y, now) {
        if (s && s.id === id) track(x, y, now);
      },
      up: function (id) {
        if (s && s.id === id) s = null;
      },
      // { dx, dy, held } when a turn is due. Answer with done() or halt().
      due: function (now) {
        if (!s || s.dir < 0 || s.halted || now < (s.fresh ? s.lastAt + CONFIG.stickTurnMs : s.nextAt)) return null;
        return { dx: DIRS[s.dir].dx, dy: DIRS[s.dir].dy, held: !s.fresh };
      },
      done: function (now, stop) {
        if (!s) return;
        var first = s.fresh;
        s.fresh = false;
        s.halted = !!stop;
        s.lastAt = now;
        s.nextAt = now + (first ? CONFIG.stickHoldMs : CONFIG.stickRepeatMs);
        if (stop === 'hurt' || stop === 'foe' || stop === 'warning') s.lockUntil = now + CONFIG.stickAlertMs;
      },
      // Nothing more until the next tilt
      halt: function () {
        if (!s) return;
        s.fresh = false;
        s.halted = true;
      },
      // Forget the finger: it has to be lifted and put down again
      drop: function () {
        s = null;
      },
      view: function () {
        if (!s) return null;
        var far = Math.max(1, Math.sqrt(s.x * s.x + s.y * s.y) / (s.r * 0.6));
        return { x: s.x / far, y: s.y / far, dir: s.dir, halted: s.halted };
      }
    };
  }

  // As big as it can be without lying over the hunter in the middle or the 8 tiles around
  function stickSize(frameW, frameH, tile) {
    var room = Math.min(Math.max(frameW, frameH) / 2 - tile * 1.5 - 8, frameH * 0.55); // little of a very low view
    return Math.floor(Math.max(CONFIG.stickMinPx, Math.min(CONFIG.stickPx, room)));
  }

  // ---- A second finger ----

  // Browsers give no click to a second finger, so a button under one is read by hand.
  // press() makes the click; a click the browser adds after all is then told apart by echo().
  function createSecondFinger() {
    var down = {}; // button under each finger, by pointer
    var last = null;
    return {
      down: function (id, button) {
        down[id] = button;
      },
      // The button to press, if the finger lifted on the one it came down on
      up: function (id, under, now) {
        var button = down[id];
        delete down[id];
        if (!button || !under || !button.contains(under)) return null;
        last = { button: button, at: now };
        return button;
      },
      cancel: function (id) {
        delete down[id];
      },
      // True once for a real (trusted) click on a button just pressed this way
      echo: function (target, trusted, now) {
        if (!trusted || !last || now - last.at > 400 || !last.button.contains(target)) return false;
        last = null;
        return true;
      }
    };
  }

  // ---- Which controls ----

  var MODES = ['touch', 'stick', 'both'];

  // From what is stored. `ask` until a choice has been made; players from before the choice keep what
  // they had marked (the stick turned off meant touch) and their side.
  function readControls(mode, side) {
    var chosen = MODES.indexOf(mode) !== -1;
    return {
      mode: chosen ? mode : side === 'off' ? 'touch' : 'both',
      side: side === 'right' ? 'right' : 'left',
      ask: !chosen
    };
  }

  // With the joystick alone a tap on the map never moves or strikes; looking at a monster stays
  function tapAllowed(mode, kind) {
    return mode !== 'stick' || kind === 'inspect';
  }

  // ---- Buttons ----

  // 'act' now, 'aim' first, or 'arm' (tap again). Whatever spends an item or stamina takes two taps;
  // what the rules would refuse anyway goes straight through so the game can say why.
  function planButton(state, id) {
    if (!state || state.status !== 'playing') return { kind: 'none' };
    var p = state.player;
    var stats = Engine.getStats(p);
    if (id === 'crossbow') return { kind: p.crossbowLoaded ? 'aim' : 'act' };
    if (id === 'fire') {
      // The tutorial refills stamina by itself, so there it can always be aimed
      var canCast = state.isTutorial || (p.stamina >= stats.fireCost && (!MarshRules || MarshRules.canCastFireHere(state)));
      return { kind: canCast ? 'aim' : 'act' };
    }
    if (id === 'skill') {
      var st = Skills.getStatus(state, Engine);
      return st && !st.reason ? { kind: 'arm', aim: st.aim } : { kind: 'act' };
    }
    if (id === 'potion') {
      if (p.potions <= 0 || p.hp >= p.maxHp) return { kind: 'act' };
      var preview = Look && Look.potionPreview ? Look.potionPreview(state) : null;
      return {
        kind: 'arm',
        reason: p.toxicity + stats.potionTox > stats.toxThreshold ? 'toxic' : 'potion',
        preview: preview
      };
    }
    if (id === 'oil') {
      var fullOil = stats.oilHits + (Passives ? Passives.getOilBonusCharges(state) : 0);
      if (p.oils <= 0 || (p.oilCharges[p.blade] || 0) >= fullOil) return { kind: 'act' };
      return { kind: 'arm', reason: (p.oilCharges[p.blade] || 0) > 0 ? 'oiled' : 'oil' };
    }
    return { kind: 'act' };
  }

  // ---- Aiming the crossbow and the fire ----

  function targetsOn(state, tiles) {
    var out = [];
    tiles.forEach(function (t) {
      var m = Engine.monsterAt(state, t.x, t.y);
      if (m && !(m.intangibleTurns > 0) && out.indexOf(m) === -1 && Engine.isMonsterVisible(state, m)) out.push(m);
    });
    return out;
  }

  // Tiles a bolt flies over, ending at the first foe it would hit
  function boltTiles(state, dx, dy) {
    var range = Engine.getStats(state.player).crossbowRange;
    var out = [];
    for (var s = 1; s <= range; s++) {
      var x = state.player.x + dx * s;
      var y = state.player.y + dy * s;
      if (stopsShot(state.map, x, y)) break;
      out.push({ x: x, y: y });
      if (targetsOn(state, [{ x: x, y: y }]).length > 0) break;
    }
    return out;
  }

  function fireTiles(state, dx, dy) {
    var stats = Engine.getStats(state.player);
    var map = state.map;
    return Engine.computeFireTiles(state.player.x, state.player.y, dx, dy, stats.fireRange, stats.fireWide, function (x, y) {
      return !MapGen.inBounds(x, y, map.width, map.height) || map.tiles[MapGen.idx(x, y, map.width)] === MapGen.TILE.WALL;
    });
  }

  function listAims(state, weapon) {
    return DIRS.map(function (d) {
      var tiles = weapon === 'fire' ? fireTiles(state, d.dx, d.dy) : boltTiles(state, d.dx, d.dy);
      var burns = weapon === 'fire' || state.player.loadedBolt === 'fire';
      return {
        dx: d.dx,
        dy: d.dy,
        tiles: tiles,
        targets: targetsOn(state, tiles).map(function (m) {
          return m.id;
        }),
        hurtsYou: !!(
          burns &&
          ((MarshRules && MarshRules.wouldFireHurtPlayerWithGas(state, tiles)) ||
            (ForestRules && ForestRules.wouldFireCatchNearPlayer(state, tiles)))
        )
      };
    });
  }

  // Most foes first, then the shorter shot, then the way the hunter already faces
  function pickAim(state, aims) {
    var f = state.player.facing || { dx: 1, dy: 0 };
    var order = aims.slice().sort(function (a, b) {
      var facing = function (o) {
        return o.dx === f.dx && o.dy === f.dy ? 1 : 0;
      };
      if (a.targets.length !== b.targets.length) return b.targets.length - a.targets.length;
      if (a.targets.length > 0 && a.tiles.length !== b.tiles.length) return a.tiles.length - b.tiles.length;
      return facing(b) - facing(a);
    });
    return aims.indexOf(order[0]);
  }

  // Which of the four aims a tapped tile asks for; -1 on the hunter
  function aimFromTap(state, aims, x, y) {
    var dx = x - state.player.x;
    var dy = y - state.player.y;
    if (dx === 0 && dy === 0) return -1;
    var foe = Look.findVisibleAt(state, x, y);
    for (var i = 0; i < aims.length; i++) {
      if (foe ? aims[i].targets.indexOf(foe.id) !== -1 : hasTile(aims[i].tiles, x, y)) return i;
    }
    var side = Math.abs(dx) >= Math.abs(dy);
    for (var k = 0; k < aims.length; k++) {
      if (side ? aims[k].dx === Math.sign(dx) : aims[k].dy === Math.sign(dy)) return k;
    }
    return -1;
  }

  // ---- One finger: tap, hold, or neither ----

  function createGesture() {
    var touch = null; // { id, x, y, at, dead, held }
    var fingers = 0;
    var last = null;
    return {
      down: function (id, x, y, now) {
        fingers++;
        if (fingers > 1) {
          // A second finger is a grip or a pinch, never an order
          if (touch) touch.dead = true;
          return;
        }
        var bounce = last && now - last.at < CONFIG.bounceMs && Math.abs(last.x - x) + Math.abs(last.y - y) < CONFIG.bouncePx;
        touch = { id: id, x: x, y: y, at: now, dead: !!bounce, held: false };
      },
      move: function (id, x, y) {
        if (!touch || touch.id !== id) return;
        if (Math.abs(touch.x - x) > CONFIG.slopPx || Math.abs(touch.y - y) > CONFIG.slopPx) touch.dead = true;
      },
      // Call while the finger rests: gives { type: 'hold', x, y } once
      hold: function (now) {
        if (!touch || touch.dead || touch.held || now - touch.at < CONFIG.holdMs) return null;
        touch.held = true;
        return { type: 'hold', x: touch.x, y: touch.y };
      },
      up: function (id, x, y, now) {
        fingers = Math.max(0, fingers - 1);
        if (!touch || touch.id !== id) return null;
        var t = touch;
        touch = null;
        if (!t.dead) last = { x: x, y: y, at: now }; // a bounce never holds back the tap after it
        if (t.dead || t.held || now - t.at >= CONFIG.holdMs) return null;
        if (Math.abs(t.x - x) > CONFIG.slopPx || Math.abs(t.y - y) > CONFIG.slopPx) return null;
        return { type: 'tap', x: t.x, y: t.y };
      },
      cancel: function () {
        fingers = Math.max(0, fingers - 1);
        touch = null;
      },
      isDown: function () {
        return !!touch && !touch.dead;
      }
    };
  }

  // ---- Android back button: always closes the topmost thing, never throws a run away ----

  function planBack(ui) {
    if (ui.sheet) return 'close_sheet';
    if (ui.aiming || ui.armed || ui.walking) return 'cancel';
    if (ui.layer) return 'close_layer'; // help, bestiary, scores, a story panel or an open question
    if (ui.screen === 'title') return 'leave';
    if (ui.screen === 'end') return 'title';
    return 'menu';
  }

  // ---- Fitting the space there is, whatever the phone is called ----

  // tall: everything stacked, buttons under the thumbs (phones held upright, folded phones)
  // wide: the view between two columns (phones on their side)
  // square: a big view with the controls below in two halves (open foldables, tablets)
  function chooseLayout(w, h) {
    var kind = w >= 600 && h >= 480 ? 'square' : w >= 560 && w > h * 1.1 ? 'wide' : 'tall';
    return {
      kind: kind,
      compact: kind === 'tall' ? h < 540 : kind === 'wide' && h < 340, // split screen, or a small phone with the address bar
      roomy: w >= 560, // menus and cards may stand side by side
      low: h < 480
    };
  }

  // The view in map pixels for a frame on the screen, and how big a tile then is
  function computeView(frameW, frameH, zoom, tilePx) {
    var z = zoom || 1;
    var tile = Math.max(30, Math.min(52 * Math.max(1, z), Math.min(frameW / 9.4, frameH / 8.6) * z));
    var scale = tilePx / tile;
    return { w: Math.round(frameW * scale), h: Math.round(frameH * scale), tile: tile };
  }

  NS.Touch = {
    CONFIG: CONFIG,
    MODES: MODES,
    readControls: readControls,
    tapAllowed: tapAllowed,
    dangerAt: dangerAt,
    planTap: planTap,
    planStep: planStep,
    canHold: canHold,
    stickSnapshot: stickSnapshot,
    stickStop: stickStop,
    createStick: createStick,
    createSecondFinger: createSecondFinger,
    stickSize: stickSize,
    planButton: planButton,
    snapshot: snapshot,
    shouldStop: shouldStop,
    listAims: listAims,
    pickAim: pickAim,
    aimFromTap: aimFromTap,
    createGesture: createGesture,
    planBack: planBack,
    chooseLayout: chooseLayout,
    computeView: computeView
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Touch;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
