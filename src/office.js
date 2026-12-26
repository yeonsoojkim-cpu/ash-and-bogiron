(function (root) {
  'use strict';

  // Act IV, the Counting House (floors 13-15): what is special about its floors, its people and its
  // things. Wax seals (silver cracks, fire melts), paper that burns, braziers, ink, the Copyist, the
  // Pressman and the Seal-Bearer, and everything that can be walked up to. The Bailiff is in bailiff.js.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Content = NS.Content || (req ? req('./content.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Marsh = NS.Marsh || (req ? req('./marsh.js') : null);
  var Forest = NS.Forest || (req ? req('./forest.js') : null);
  var Ferryman = NS.Ferryman || (req ? req('./ferryman.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Sites = NS.Sites || (req ? req('./sites.js') : null);

  // Tunable numbers (all in one place; monster numbers are in content.js)
  var CONFIG = {
    rest: { hpShare: 0.35 }, // the cooled trough by the trapdoor
    wax: { steelShare: 0.5, crackBonus: 4, cap: 1, bearerCap: 2 },
    paper: { turns: 3, playerDamage: 6, monsterDamage: 9 },
    brazier: { outTurns: 12 },
    ink: { turns: 14, moveCost: 2 },
    copyist: { sealEvery: 3, range: 5, keepAway: 3 },
    pressman: { cooldown: 3 },
    bearer: { cooldown: 4, root: 1 },
    pinDamage: 3, // Red-Ink Ledger Pin
    cage: { coins: 12, potions: 1 },
    vaults: { foes: ['copyist', 'copyist', 'pressman', 'pressman', 'pressman', 'pressman', 'pressman', 'wraith', 'wraith', 'bounty', 'bounty', 'hound', 'hound'], potions: 2, oils: 1, bolts: 3 },
    foundry: { foes: ['seal_bearer', 'seal_bearer', 'seal_bearer', 'seal_bearer', 'pressman', 'pressman', 'pressman', 'pressman', 'copyist', 'copyist', 'chute'], potions: 1, oils: 1, bolts: 3 },
    minFoeSteps: 9
  };
  var T = MapGen.TILE;
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var UNLOCK_ID = 'act4'; // in the player's unlocks from the first Floor 12 win on
  // Blows marked on the floor that belong to this act (state.pendingBursts[].kind)
  var BURSTS = ['press_slam', 'wax_splash', 'stamp_slam', 'candle_toss', 'subpoena_side'];

  function has(list, x, y) {
    for (var i = 0; list && i < list.length; i++) if (list[i].x === x && list[i].y === y) return list[i];
    return null;
  }

  function office(state) {
    return state.map.office || null;
  }

  function hasGear(state, id) {
    return state.player.gear.indexOf(id) >= 0;
  }

  // ---- Building ----

  function emptyOffice() {
    return { shelves: [], stacks: [], braziers: [], vats: [], ash: [], ink: [], decor: [], desk: null, green: false };
  }

  function blankMap(floor) {
    var w = MapGen.MAP_WIDTH;
    var h = MapGen.MAP_HEIGHT;
    return {
      floor: floor, areaId: 'counting_house', width: w, height: h,
      tiles: new Uint8Array(w * h), explored: new Uint8Array(w * h), rooms: [],
      startPos: null, stairsPos: null, bossPos: null, items: [], monsters: [], office: emptyOffice()
    };
  }

  function set(map, x, y, tile) {
    map.tiles[y * map.width + x] = tile;
  }

  function carve(map, x1, y1, x2, y2) {
    for (var y = y1; y <= y2; y++) for (var x = x1; x <= x2; x++) set(map, x, y, T.FLOOR);
  }

  // Something solid you can see and not shoot over
  function stand(map, list, x, y, extra) {
    set(map, x, y, T.TROUGH);
    var o = Object.assign({ x: x, y: y }, extra);
    map.office[list].push(o);
    return o;
  }

  function makeFoe(kind, id, x, y, floor) {
    var m = kind === 'wisp' ? Marsh.makeMarshMonster(kind, id, x, y, floor, false) : Forest.makeForestMonster(kind, id, x, y, floor, false);
    if (kind === 'seal_bearer') setWax(m, CONFIG.wax.bearerCap);
    return m;
  }

  function placeFoes(map, rng, kinds) {
    kinds.forEach(function (kind, i) {
      var at = null;
      [CONFIG.minFoeSteps, 5].some(function (min) {
        at = Props.findSpot(map, rng, function (x, y, steps) {
          return steps >= min && map.monsters.every(function (m) { return Math.abs(m.x - x) + Math.abs(m.y - y) >= 3; });
        });
        return !!at;
      });
      if (at) map.monsters.push(makeFoe(kind, 'm_' + map.floor + '_' + (i + 1), at.x, at.y, map.floor));
    });
  }

  function addItem(map, at, item) {
    if (!at) return;
    map.items.push(Object.assign({ id: 'item_' + map.floor + '_' + (map.items.length + 1), gearId: null, x: at.x, y: at.y }, item));
  }

  var ITEMS = {
    potion: { type: 'potion', name: 'Bitterroot Draught', glyph: '!' },
    oil: { type: 'oil', name: 'Tallow Blade-Oil', glyph: '%' },
    bolts: { type: 'bolts', name: 'Crossbow Bolts', glyph: '/', count: 3 },
    fire: { type: 'bolts', boltType: 'fire', name: 'Fire Bolts', glyph: '/', count: 3 }
  };

  function placeItems(map, rng, c, near) {
    var list = [];
    for (var p = 0; p < c.potions; p++) list.push('potion');
    for (var o = 0; o < c.oils; o++) list.push('oil');
    list.push('bolts');
    list.forEach(function (k) {
      addItem(map, Props.findSpot(map, rng, near || function (x, y, steps) { return steps >= 5; }), ITEMS[k]);
    });
  }

  // Floor 13: long shelves with gaps make crossing aisles; two of the blocks are cleared for reading
  function buildVaults(rng, floor) {
    var map = blankMap(floor);
    var x1 = 3;
    var x2 = 32;
    var y1 = 3;
    var y2 = 18;
    carve(map, x1, y1, x2, y2);
    map.startPos = { x: x1, y: rng.int(y1 + 6, y1 + 8) };
    map.stairsPos = { x: x2, y: rng.int(y1 + 1, y2 - 1) };
    var bays = [
      { x: rng.int(7, 10), y: rng.int(4, 5), w: 6, h: 6 },
      { x: rng.int(20, 23), y: rng.int(10, 11), w: 6, h: 6 }
    ];
    [5, 8, 11, 14, 17].forEach(function (y) {
      var x = x1 + 2 + rng.int(0, 1);
      while (x <= x2 - 2) {
        var run = rng.int(3, 6);
        for (var k = 0; k < run && x <= x2 - 2; k++, x++) {
          if (bays.some(function (b) { return Props.inRect(b, x, y); })) continue;
          set(map, x, y, T.WALL);
          map.office.shelves.push({ x: x, y: y, burn: 0 });
        }
        x += rng.int(1, 2);
      }
    });
    set(map, map.stairsPos.x, map.stairsPos.y, T.STAIRS);
    bays.forEach(function (b) {
      [[b.x, b.y], [b.x + b.w - 1, b.y + b.h - 1]].forEach(function (c) {
        if (Props.isFree(map, c[0], c[1]) && Props.keepsWayOpen(map, c[0], c[1])) stand(map, 'decor', c[0], c[1], { kind: 'd_floor_lamp', lamp: true });
      });
    });
    var byShelf = function (x, y, steps) { return steps >= 6 && map.tiles[(y - 1) * map.width + x] === T.WALL; };
    var cage = Props.findSpot(map, rng, function (x, y, steps) { return steps >= 16 && (y === y1 || y === y2 || x === x2); });
    if (cage) Props.add(map, 'filing_cage', cage.x, cage.y);
    ['cedar_drawer', 'tax_slips', 'tax_slips'].forEach(function (kind) {
      var at = Props.findSpot(map, rng, function (x, y, steps) {
        return byShelf(x, y, steps) && Props.list(map).every(function (p) { return Math.abs(p.x - x) + Math.abs(p.y - y) >= 7; });
      }) || Props.findSpot(map, rng, byShelf);
      if (at) Props.add(map, kind, at.x, at.y);
    });
    placeFoes(map, rng, CONFIG.vaults.foes);
    // The hired hunter watches the cage
    var guard = map.monsters.filter(function (m) { return m.kind === 'bounty'; })[0];
    var post = cage && guard && Props.findSpot(map, rng, function (x, y, steps) {
      var far = Math.abs(cage.x - x) + Math.abs(cage.y - y);
      return steps >= CONFIG.minFoeSteps && far >= 2 && far <= 4;
    });
    if (post) {
      guard.x = post.x;
      guard.y = post.y;
    }
    placeItems(map, rng, CONFIG.vaults);
    return map;
  }

  // Floor 14: two lanes of vats with a bridge between them, a brazier at either end of it, the ore
  // chute, the old post by the way in, and a side room nobody guards
  function buildFoundry(rng, floor, options) {
    var map = blankMap(floor);
    var x1 = 3;
    var x2 = 32;
    var y1 = 5;
    var y2 = 18;
    carve(map, x1, y1, x2, y2);
    map.startPos = { x: x1, y: rng.int(10, 12) };
    map.stairsPos = { x: x2, y: rng.pick([rng.int(6, 8), rng.int(15, 17)]) };
    set(map, map.stairsPos.x, map.stairsPos.y, T.STAIRS);
    [8, 14].forEach(function (y) {
      var gap = rng.int(13, 21);
      for (var x = 8; x <= 27; x++) {
        if (x === gap || x === gap + 1) continue;
        stand(map, 'vats', x, y);
        stand(map, 'vats', x, y + 1);
      }
    });
    stand(map, 'braziers', 8, 10, { out: 0 });
    stand(map, 'braziers', 27, 13, { out: 0 });
    var side = rng.int(6, 26);
    carve(map, side - 2, 1, side + 2, 3);
    set(map, side, 4, T.FLOOR);
    map.office.room = { x: side - 2, y: 1, w: 5, h: 3 };
    Props.add(map, 'dead_drawer', side, 1);
    var chute = side < 16 ? rng.int(side + 5, 29) : rng.int(6, side - 5);
    stand(map, 'decor', chute, y1, { kind: 'd_ore_chute', wide: 2 });
    Props.add(map, 'bog_post', x1 + 3, map.startPos.y - 1);
    var kinds = CONFIG.foundry.foes.map(function (k) { return k === 'chute' ? rng.pick(['hound', 'wisp']) : k; });
    placeFoes(map, rng, kinds);
    // Nobody waits in the side room, and the thing from the chute stays by it
    var last = map.monsters[map.monsters.length - 1];
    map.monsters.forEach(function (m) {
      var near = m === last;
      if (!near && m.y > 4) return;
      var at = Props.findSpot(map, rng, function (x, y, steps) {
        return y > y1 && steps >= CONFIG.minFoeSteps && (!near || Math.abs(x - chute) + Math.abs(y - y1) <= 6);
      });
      if (at) {
        m.x = at.x;
        m.y = at.y;
      }
    });
    placeItems(map, rng, CONFIG.foundry, function (x, y, steps) { return y > 4 && steps >= 5; });
    var byVat = function (x, y) { return y >= 10 && y <= 13 && x >= 12 && x <= 24; };
    addItem(map, Props.findSpot(map, rng, byVat), ITEMS.oil);
    addItem(map, Props.findSpot(map, rng, byVat), ITEMS[options.kit === 'crossbowman' ? 'fire' : 'potion']);
    return map;
  }

  // Floor 15: a small clean room. A desk, a chair, four stacks of duplicates and two braziers
  function buildAudit(rng, floor) {
    var map = blankMap(floor);
    var x1 = 9;
    var x2 = 26;
    var y1 = 4;
    var y2 = 17;
    carve(map, x1, y1, x2, y2);
    map.startPos = { x: x1 + 1, y: rng.int(9, 12) };
    var boss = Forest.makeForestMonster('bailiff', 'm_' + floor + '_1', 21, 8, floor, false);
    Object.assign(boss, { isBoss: true, size: 2, phase: 1, aim: null });
    setWax(boss, CONFIG.wax.bearerCap);
    map.bossPos = { x: boss.x, y: boss.y };
    map.office.desk = { x: 21, y: 11 };
    [20, 21, 22].forEach(function (x) { set(map, x, 11, T.TROUGH); });
    map.office.decor.push({ kind: 'd_straw_chair', x: 23, y: 9 });
    [[11, 6], [24, 6], [11, 14], [24, 14]].forEach(function (c) {
      stand(map, 'stacks', c[0] + (c[0] < 16 ? rng.int(0, 2) : 0), c[1] + (c[0] < 16 && c[1] > 10 ? rng.int(0, 1) : 0), { burn: 0 });
    });
    stand(map, 'braziers', rng.int(16, 17), 7, { out: 0 });
    stand(map, 'braziers', rng.int(16, 17), 14, { out: 0 });
    map.monsters.push(boss);
    placeItems(map, rng, { potions: 2, oils: 1 }, function (x) { return x <= x1 + 6; });
    return map;
  }

  function generateFloor(rng, floor, options) {
    if (floor === 13) return buildVaults(rng, floor);
    if (floor === 14) return buildFoundry(rng, floor, options || {});
    return buildAudit(rng, floor);
  }

  // ---- Wax ----

  // While the seal holds, silver is the right blade; under it is the creature it always was
  function syncWax(m) {
    if (typeof m.wax !== 'number') return;
    var spec = Content.MONSTERS[m.kind];
    m.category = m.wax > 0 ? 'cursed' : spec ? spec.category : m.category;
  }

  function setWax(m, layers) {
    m.wax = layers;
    syncWax(m);
  }

  function isWaxed(m) {
    return (m.wax || 0) > 0;
  }

  function waxCap(m) {
    if (m.kind === 'bailiff') return m.phase === 2 ? 1 : CONFIG.wax.bearerCap;
    return m.kind === 'seal_bearer' ? CONFIG.wax.bearerCap : CONFIG.wax.cap;
  }

  // Everything this act changes about a blow, after the usual blade rules. opts.blade for melee,
  // opts.fire for fire, neither for a bolt
  function modifyDamage(state, damage, m, opts) {
    var d = damage;
    if (isWaxed(m)) {
      if (opts.blade === 'silver') d += CONFIG.wax.crackBonus;
      else if (!opts.blade && !opts.fire) d = Math.floor(d * CONFIG.wax.steelShare);
      if (!opts.fire && hasGear(state, 'red_ink_pin')) d += CONFIG.pinDamage;
    }
    if (m.kind === 'bailiff' && m.phase === 2) d -= intactStacks(state);
    return Math.max(1, d);
  }

  function shiftSeal(m, by) {
    m.wax = Math.max(0, m.wax - by);
    if (!m.wax) m.cracked = true;
    syncWax(m);
  }

  // A silver blow takes a layer with it. Used by the look line too, so it only touches the monster
  function onBladeLanded(state, m, blade) {
    if (isWaxed(m) && blade === 'silver') shiftSeal(m, 1 + (hasGear(state, 'wax_scraper') ? 1 : 0));
  }

  function showSeal(state, m, melted, events, hooks) {
    var gone = !isWaxed(m);
    hooks.addLog(state, melted ? 'log.wax_melts' : gone ? 'log.wax_off' : 'log.wax_cracks', hooks.monsterParams(m), 'good');
    hooks.pushEvent(events, 'wax_crack', { monsterId: m.id, x: m.x, y: m.y, size: MapGen.getMonsterSize(m), gone: gone });
    hooks.pushEvent(events, 'float_text', {
      x: m.x, y: m.y, size: MapGen.getMonsterSize(m), textKey: gone ? 'canvas.wax_off' : 'canvas.wax_cracks', tone: 'good'
    });
  }

  function meltWax(state, m, events, hooks) {
    if (!isWaxed(m)) return false;
    shiftSeal(m, m.wax);
    if (m.hp > 0) showSeal(state, m, true, events, hooks);
    return true;
  }

  // A bundle of tax slips flares up: every seal close by runs
  function meltNear(state, x, y, range, events, hooks) {
    state.map.monsters.slice().forEach(function (m) {
      if (m.hp > 0 && MapGen.distanceToMonster(m, x, y) <= range) meltWax(state, m, events, hooks);
    });
  }

  // After a blow that did not kill: say what it did to the seal, and let the smith's file bite
  function afterStrike(state, m, waxBefore, blade, events, hooks) {
    if (waxBefore > (m.wax || 0)) showSeal(state, m, false, events, hooks);
    else if (m.cracked && blade === 'steel' && hasGear(state, 'smith_file')) {
      m.cracked = false;
      m.stagger = 1;
      hooks.addLog(state, 'log.file_stagger', hooks.monsterParams(m), 'good');
      hooks.pushEvent(events, 'float_text', { x: m.x, y: m.y, size: MapGen.getMonsterSize(m), textKey: 'canvas.staggered', tone: 'good' });
    }
  }

  // ---- Paper, braziers and ink ----

  function intactStacks(state) {
    var o = office(state);
    return o ? o.stacks.filter(function (s) { return !s.burn && !s.gone; }).length : 0;
  }

  function igniteAt(state, x, y, events, hooks) {
    var o = office(state);
    if (!o) return false;
    var spill = has(o.ink, x, y);
    if (spill) o.ink.splice(o.ink.indexOf(spill), 1);
    var bowl = has(o.braziers, x, y);
    if (bowl && bowl.out > 0) {
      bowl.out = 0;
      hooks.addLog(state, 'log.brazier_lit', {}, 'fire');
    }
    var stack = has(o.stacks, x, y);
    var paper = has(o.shelves, x, y) || (stack && !stack.gone ? stack : null);
    if (!paper || paper.burn) return !!spill;
    paper.burn = CONFIG.paper.turns;
    paper.fresh = true;
    hooks.addLog(state, stack ? 'log.stack_burns' : 'log.shelf_burns', { left: intactStacks(state) }, 'fire');
    hooks.pushEvent(events, 'paper_ignite', { x: x, y: y, stack: !!stack });
    hooks.pushEvent(events, 'float_text', { x: x, y: y, textKey: 'canvas.paper_burns', tone: 'fire' });
    if (stack && NS.Ledger) NS.Ledger.note(state, 'audit.stack_burn');
    return true;
  }

  function onFire(state, tiles, events, hooks) {
    if (!office(state)) return;
    tiles.forEach(function (t) { igniteAt(state, t.x, t.y, events, hooks); });
  }

  // Shelves are walls to a flame, so the cone never lists them; this says which ones it licks
  function isPaperWall(state, x, y) {
    var o = office(state);
    return !!(o && has(o.shelves, x, y));
  }

  function scorch(state, spots, events, hooks) {
    var c = CONFIG.paper;
    var p = state.player;
    function touches(size, bx, by) {
      return spots.some(function (s) {
        return Math.max(bx - s.x, 0, s.x - bx - size + 1) + Math.max(by - s.y, 0, s.y - by - size + 1) <= 1;
      });
    }
    if (state.status === 'playing' && touches(1, p.x, p.y)) {
      var amount = hooks.damagePlayer(state, c.playerDamage, { key: 'death.paper_fire', params: { floor: state.floor } }, events, { kind: 'ground_fire', groundFire: true });
      hooks.addLog(state, 'log.paper_burns_you', { amount: amount }, 'danger');
    }
    state.map.monsters.slice().forEach(function (m) {
      var size = MapGen.getMonsterSize(m);
      if (m.hp <= 0 || !touches(size, m.x, m.y) || (NS.ForestRules && NS.ForestRules.isFireImmune(m))) return;
      meltWax(state, m, events, hooks);
      m.hp = Math.max(0, m.hp - c.monsterDamage);
      m.awake = true;
      var params = hooks.monsterParams(m);
      params.amount = c.monsterDamage;
      hooks.addLog(state, 'log.paper_burns_monster', params, 'fire');
      hooks.pushEvent(events, 'monster_hit', { monsterId: m.id, kind: m.kind, x: m.x, y: m.y, size: size, amount: c.monsterDamage, effective: true, fire: true, groundFire: true });
      var alive = state.status === 'playing' || state.status === 'levelup';
      if (m.hp <= 0) hooks.handleMonsterDeath(state, m, events, { grantXp: alive, countKill: alive, source: 'ground_fire' });
      else hooks.onMonsterDamagedNonFatal(state, m, events);
    });
  }

  function endOfTurn(state, events, hooks) {
    var o = office(state);
    if (!o) return;
    var hot = [];
    o.shelves.concat(o.stacks).forEach(function (s) {
      if (!s.burn) return;
      if (s.fresh) {
        s.fresh = false; // a turn to step back
        return;
      }
      hot.push({ x: s.x, y: s.y });
      s.burn -= 1;
      if (s.burn) return;
      s.gone = true;
      set(state.map, s.x, s.y, T.FLOOR);
      o.ash.push({ x: s.x, y: s.y, stack: o.stacks.indexOf(s) >= 0 });
    });
    if (hot.length) scorch(state, hot, events, hooks);
    o.shelves = o.shelves.filter(function (s) { return !s.gone; });
    o.braziers.forEach(function (b) {
      if (b.out > 0) {
        b.out -= 1;
        return;
      }
      state.map.monsters.forEach(function (m) {
        if (b.out || m.hp <= 0 || !m.awake || !isWaxed(m) || !nearBody(m, b.x, b.y)) return;
        meltWax(state, m, events, hooks);
        b.out = CONFIG.brazier.outTurns;
        hooks.addLog(state, 'log.brazier_out', {}, 'info');
      });
    });
    o.ink.forEach(function (s) { s.left -= 1; });
    o.ink = o.ink.filter(function (s) { return s.left > 0; });
  }

  // Side by side or corner to corner
  function nearBody(m, x, y) {
    var s = MapGen.getMonsterSize(m);
    return x >= m.x - 1 && x <= m.x + s && y >= m.y - 1 && y <= m.y + s;
  }

  function spillInk(state, x, y) {
    var o = office(state);
    if (!o || state.map.tiles[y * state.map.width + x] !== T.FLOOR) return;
    var old = has(o.ink, x, y);
    if (old) old.left = CONFIG.ink.turns;
    else o.ink.push({ x: x, y: y, left: CONFIG.ink.turns });
  }

  function hasInkAt(map, x, y) {
    return !!(map.office && has(map.office.ink, x, y));
  }

  // Once on each floor the brass token pays for a root or for sticky boots
  function tokenPays(state, events, hooks) {
    var o = office(state);
    if (!o || o.token || !hasGear(state, 'brass_token')) return false;
    o.token = true;
    hooks.addLog(state, 'log.token_pays', {}, 'good');
    hooks.pushEvent(events, 'float_text', { x: state.player.x, y: state.player.y, textKey: 'canvas.fare_paid', tone: 'good' });
    return true;
  }

  // What the step onto this tile costs in turns
  function onPlayerStep(state, events, hooks) {
    var o = office(state);
    var spill = o && has(o.ink, state.player.x, state.player.y);
    if (!spill) return 1;
    o.ink.splice(o.ink.indexOf(spill), 1);
    if (!o.sleeve && hasGear(state, 'dry_sleeve')) {
      o.sleeve = true;
      hooks.addLog(state, 'log.sleeve_dry', {}, 'good');
      return 1;
    }
    if (tokenPays(state, events, hooks)) return 1;
    hooks.addLog(state, 'log.ink_step', {}, 'warn');
    return CONFIG.ink.moveCost;
  }

  function rootPlayer(state, turns, events, hooks) {
    if (state.status !== 'playing' || tokenPays(state, events, hooks)) return;
    var cut = NS.Engine.getStats(state.player).rootReduction || 0;
    state.player.rootedTurns = Math.max(state.player.rootedTurns || 0, Math.max(1, turns - cut));
  }

  // ---- Marked blows ----

  function findBurst(state, m) {
    return (state.pendingBursts || []).filter(function (b) { return b.monsterId === m.id; })[0] || null;
  }

  function clearBursts(state, m) {
    state.pendingBursts = (state.pendingBursts || []).filter(function (b) { return b.monsterId !== m.id; });
  }

  function mark(state, m, kind, x, y, tiles, turns, events, hooks) {
    if (!state.pendingBursts) state.pendingBursts = [];
    state.pendingBursts.push({ kind: kind, monsterId: m.id, x: x, y: y, tiles: tiles, turnsRemaining: turns });
    hooks.pushEvent(events, 'office_mark', { monsterId: m.id, kind: kind, x: x, y: y, tiles: tiles });
    hooks.addLog(state, 'log.' + kind + '_warn', hooks.monsterParams(m), 'warn');
  }

  function openTiles(map, list) {
    return list.filter(function (t) {
      return MapGen.inBounds(t.x, t.y, map.width, map.height) && map.tiles[t.y * map.width + t.x] !== T.WALL;
    });
  }

  // Lands a marked blow; true when it hit the hunter
  function land(state, m, burst, damage, events, hooks) {
    var p = state.player;
    var size = MapGen.getMonsterSize(m);
    hooks.pushEvent(events, 'monster_attack', { monsterId: m.id, kind: m.kind, x: m.x, y: m.y, size: size, targetX: burst.x, targetY: burst.y, dx: burst.x - m.x, dy: burst.y - m.y });
    hooks.pushEvent(events, 'office_blow', { monsterId: m.id, kind: burst.kind, x: burst.x, y: burst.y, tiles: burst.tiles });
    if (state.status !== 'playing' || !has(burst.tiles, p.x, p.y)) return false;
    var params = hooks.monsterParams(m);
    params.floor = state.floor;
    var amount = hooks.damagePlayer(state, damage, { key: 'death.monster', params: params }, events, { kind: 'slam', attackerId: m.id, fromX: burst.x, fromY: burst.y });
    var line = hooks.monsterParams(m);
    line.amount = amount;
    hooks.addLog(state, 'log.' + burst.kind + '_hit', line, 'danger');
    return true;
  }

  // ---- The people of the house ----

  function distTo(state, m) {
    return MapGen.distanceToMonster(m, state.player.x, state.player.y);
  }

  function findClient(state, m) {
    var best = null;
    state.map.monsters.forEach(function (o) {
      if (o === m || o.hp <= 0 || !o.awake || o.kind === 'copyist' || (o.wax || 0) >= waxCap(o)) return;
      var far = MapGen.distanceToMonster(o, m.x, m.y);
      if (far > CONFIG.copyist.range) return;
      // Whoever is closest to the hunter needs it most
      if (!best || distTo(state, o) < distTo(state, best)) best = o;
    });
    return best;
  }

  function copyistAct(state, m, events, isPinned, hooks) {
    var p = state.player;
    if (m.order) {
      var client = state.map.monsters.filter(function (o) { return o.id === m.order && o.hp > 0; })[0];
      m.order = null;
      m.sealCooldown = CONFIG.copyist.sealEvery;
      if (!client) return;
      setWax(client, Math.min(waxCap(client), (client.wax || 0) + 1));
      client.cracked = false;
      hooks.addLog(state, 'log.copyist_seals', Object.assign(hooks.monsterParams(client), {}), 'warn');
      hooks.pushEvent(events, 'wax_seal', { monsterId: client.id, x: client.x, y: client.y, size: MapGen.getMonsterSize(client) });
      return;
    }
    m.sealCooldown = Math.max(0, (m.sealCooldown || 0) - 1);
    var next = m.sealCooldown === 0 ? findClient(state, m) : null;
    if (next) {
      m.order = next.id;
      hooks.addLog(state, 'log.copyist_order', hooks.monsterParams(next), 'warn');
      hooks.pushEvent(events, 'copyist_order', { monsterId: m.id, x: m.x, y: m.y });
      return;
    }
    var dist = distTo(state, m);
    if (dist <= CONFIG.copyist.keepAway && !isPinned) {
      var x = m.x;
      var y = m.y;
      hooks.stepMonsterAway(state, m, p.x, p.y);
      if (m.x !== x || m.y !== y) return;
    }
    if (dist === 1) hooks.monsterMeleePlayer(state, m, events);
  }

  // A blow on the clerk's wrist: the stamp comes down on nothing
  function onCopyistHurt(state, m, events, hooks) {
    if (!m.order) return;
    m.order = null;
    m.sealCooldown = CONFIG.copyist.sealEvery;
    hooks.addLog(state, 'log.copyist_cut_short', {}, 'good');
    hooks.pushEvent(events, 'float_text', { x: m.x, y: m.y, textKey: 'canvas.cut_short', tone: 'good' });
  }

  function pressmanAct(state, m, events, isPinned, hooks) {
    var p = state.player;
    var burst = findBurst(state, m);
    if (burst) {
      clearBursts(state, m);
      m.slamCooldown = CONFIG.pressman.cooldown;
      land(state, m, burst, Content.MONSTERS.pressman.slamDamage, events, hooks);
      spillInk(state, burst.x, burst.y);
      return;
    }
    m.slamCooldown = Math.max(0, (m.slamCooldown || 0) - 1);
    if (distTo(state, m) === 1) {
      if (m.slamCooldown) hooks.monsterMeleePlayer(state, m, events);
      else mark(state, m, 'press_slam', p.x, p.y, [{ x: p.x, y: p.y }], 1, events, hooks);
    } else if (!isPinned) {
      hooks.stepMonsterToward(state, m, p.x, p.y, false);
    }
  }

  // The tile in front and the three behind it: a step to the side up close, a step back from further off
  function splashTiles(map, m, dx, dy) {
    var x = m.x + dx;
    var y = m.y + dy;
    if (!openTiles(map, [{ x: x, y: y }]).length) return [];
    return openTiles(map, [
      { x: x, y: y }, { x: x + dx, y: y + dy }, { x: x + dx + dy, y: y + dy + dx }, { x: x + dx - dy, y: y + dy - dx }
    ]);
  }

  function bearerAct(state, m, events, isPinned, hooks) {
    var p = state.player;
    var spec = Content.MONSTERS.seal_bearer;
    var burst = findBurst(state, m);
    if (burst) {
      clearBursts(state, m);
      m.slamCooldown = CONFIG.bearer.cooldown;
      if (land(state, m, burst, spec.splashDamage, events, hooks)) rootPlayer(state, CONFIG.bearer.root, events, hooks);
      return;
    }
    m.slamCooldown = Math.max(0, (m.slamCooldown || 0) - 1);
    var dist = distTo(state, m);
    if (!m.slamCooldown && dist <= 2) {
      var dirs = DIRS.map(function (d) { return splashTiles(state.map, m, d[0], d[1]); }).filter(function (t) { return has(t, p.x, p.y); });
      if (dirs.length) {
        mark(state, m, 'wax_splash', p.x, p.y, dirs[0], 1, events, hooks);
        return;
      }
    }
    if (dist === 1) hooks.monsterMeleePlayer(state, m, events);
    else if (!isPinned) hooks.stepMonsterToward(state, m, p.x, p.y, false);
  }

  var ACTS = { copyist: copyistAct, pressman: pressmanAct, seal_bearer: bearerAct };

  function act(state, m, events, isPinned, hooks) {
    if (!ACTS[m.kind]) return false;
    ACTS[m.kind](state, m, events, isPinned, hooks);
    return true;
  }

  // Before anyone's turn: a staggered foe loses it
  function losesTurn(m) {
    if (!(m.stagger > 0)) return false;
    m.stagger -= 1;
    return true;
  }

  // ---- Things to walk up to ----

  // The Smith is dead and someone has beaten him before: the way on lies under his ashes
  function openTrapdoor(state, x, y, events, hooks) {
    var at = Props.nearestOpen(state, x, y, 1, MapGen.isDryTile) || { x: x, y: y };
    // Nothing on this floor can hurt anyone any more
    if (state.map.fire) state.map.fire.fill(0);
    state.player.toxicity = 0;
    state.story.smithDead = true;
    Props.open(state, Props.add(state.map, 'trapdoor', at.x, at.y));
    hooks.addLog(state, 'log.trapdoor_here', {}, 'story');
  }

  function restHeal(state) {
    var p = state.player;
    return Math.min(p.maxHp - p.hp, Math.round(p.maxHp * CONFIG.rest.hpShare));
  }

  Props.register('trapdoor', {
    must: true,
    getOffer: function (state) {
      return {
        lines: [{ key: 'prop.trapdoor.rule', params: {} }],
        choices: [
          { id: 'open', result: { key: restHeal(state) > 0 ? 'prop.trapdoor.open.result' : 'prop.trapdoor.open.result_full', params: { hp: restHeal(state) } } },
          { id: 'walk', result: { key: 'prop.trapdoor.walk.result', params: {} } }
        ]
      };
    },
    choose: function (state, prop, id, events, hooks) {
      var p = state.player;
      if (id === 'walk') {
        prop.used = true;
        hooks.finishRun(state, 'smith', events);
        return;
      }
      prop.used = true;
      p.hp += restHeal(state);
      p.toxicity = 0;
      p.stamina = p.maxStamina;
      state.story.trapdoor = true;
      state.areaIndex = Content.HOUSE_AREA.index;
      hooks.addLog(state, 'log.trapdoor_rest', {}, 'good');
      hooks.descend(state, events);
    }
  });

  // One of these, then the drawer is shut
  function relicDrawer(kind, relics, lines) {
    Props.register(kind, {
      getOffer: function (state) {
        return {
          lines: lines || [],
          choices: relics.map(function (id) {
            var owned = hasGear(state, id);
            return { id: 'take', gearId: id, disabled: owned, tag: 'slot.' + Content.getGearById(id).slotKey };
          })
        };
      },
      choose: function (state, prop, id, events, hooks, index) {
        var gear = relics[index];
        prop.used = true;
        Sites.giveGear(state, gear);
        hooks.addLog(state, 'log.' + kind + '_take', { gearId: gear }, 'level');
        hooks.pushEvent(events, 'pickup', { x: prop.x, y: prop.y, itemType: 'gear', gearId: gear, slotKey: Content.getGearById(gear).slotKey, textKey: 'canvas.pickup_gear' });
      }
    });
  }

  relicDrawer('cedar_drawer', ['red_ink_pin', 'dry_sleeve']);
  relicDrawer('dead_drawer', ['wax_scraper', 'brass_token', 'smith_file'], [
    { key: 'prop.dead_drawer.rule', params: {} },
    { key: 'prop.dead_drawer.receipt', params: {} }
  ]);

  Props.register('bog_post', {
    getOffer: function () {
      return { lines: [{ key: 'prop.bog_post.hint', params: {} }], choices: [] };
    }
  });

  Props.register('filing_cage', {
    getOffer: function () {
      return { choices: [{ id: 'open', result: { key: 'prop.filing_cage.open.result', params: CONFIG.cage } }] };
    },
    choose: function (state, prop, id, events, hooks) {
      prop.used = true;
      state.player.coins = (state.player.coins || 0) + CONFIG.cage.coins;
      state.player.potions += CONFIG.cage.potions;
      hooks.addLog(state, 'log.filing_cage_open', CONFIG.cage, 'good');
    }
  });

  // ---- Called by the engine ----

  function onEnter(state, addLog) {
    if (!state.map.office || state.floor !== 13) return;
    addLog(state, 'log.vaults_beat', {}, 'story');
    addLog(state, 'log.vaults_paper', {}, 'info');
  }

  // The Smith is dead for good once the trapdoor is open: whatever happens below, that win counts
  function hasWon(state) {
    return state.status === 'victory' || !!(state.story && state.story.trapdoor);
  }

  function onMonsterGone(state, m) {
    if (state.map.office) clearBursts(state, m);
  }

  Object.assign(Sites.STORY, { trapdoorKnown: 'flag', trapdoor: 'flag', smithDead: 'flag' });

  // ---- Saves ----

  function cleanList(raw, map, extra) {
    return (Array.isArray(raw) ? raw : []).filter(function (o) {
      return o && Sites.isInt(o.x) && Sites.isInt(o.y) && MapGen.inBounds(o.x, o.y, map.width, map.height);
    }).map(function (o) {
      return Object.assign({ x: o.x, y: o.y }, extra(o));
    });
  }

  function count(v) {
    return Sites.isInt(v) && v > 0 ? v : 0;
  }

  Sites.addSaver({
    pack: function (map, out) {
      if (map.office) out.office = JSON.parse(JSON.stringify(map.office));
    },
    restore: function (raw, map) {
      var o = raw.office;
      if (!o || typeof o !== 'object') return;
      function paper(s) {
        return { burn: Math.min(count(s.burn), CONFIG.paper.turns), fresh: !!s.fresh, gone: !!s.gone };
      }
      var clean = emptyOffice();
      clean.shelves = cleanList(o.shelves, map, paper);
      clean.stacks = cleanList(o.stacks, map, paper);
      clean.braziers = cleanList(o.braziers, map, function (b) { return { out: count(b.out) }; });
      clean.vats = cleanList(o.vats, map, function () { return {}; });
      clean.ash = cleanList(o.ash, map, function (a) { return { stack: !!a.stack }; });
      clean.ink = cleanList(o.ink, map, function (i) { return { left: Math.max(1, count(i.left)) }; });
      clean.decor = cleanList(o.decor, map, function (d) { return { kind: String(d.kind), lamp: !!d.lamp, wide: count(d.wide) || 1 }; });
      clean.desk = cleanList([o.desk], map, function () { return {}; })[0] || null;
      ['green', 'sleeve', 'token'].forEach(function (k) { if (o[k]) clean[k] = true; });
      var room = Sites.cleanRect(o.room, map.width, map.height);
      if (room) clean.room = room;
      map.office = clean;
    }
  });

  NS.Office = {
    CONFIG: CONFIG,
    BURSTS: BURSTS,
    generateFloor: generateFloor,
    makeFoe: makeFoe,
    has: has,
    setWax: setWax,
    isWaxed: isWaxed,
    waxCap: waxCap,
    syncWax: syncWax,
    modifyDamage: modifyDamage,
    onBladeLanded: onBladeLanded,
    afterStrike: afterStrike,
    meltWax: meltWax,
    meltNear: meltNear,
    intactStacks: intactStacks,
    igniteAt: igniteAt,
    onFire: onFire,
    isPaperWall: isPaperWall,
    endOfTurn: endOfTurn,
    spillInk: spillInk,
    hasInkAt: hasInkAt,
    onPlayerStep: onPlayerStep,
    rootPlayer: rootPlayer,
    findBurst: findBurst,
    clearBursts: clearBursts,
    mark: mark,
    land: land,
    openTiles: openTiles,
    act: act,
    losesTurn: losesTurn,
    onCopyistHurt: onCopyistHurt,
    openTrapdoor: openTrapdoor,
    onEnter: onEnter,
    hasWon: hasWon,
    UNLOCK_ID: UNLOCK_ID,
    onMonsterGone: onMonsterGone
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Office;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
