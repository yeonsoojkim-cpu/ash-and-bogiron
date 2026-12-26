(function (root) {
  'use strict';

  // The stages and walk-up objects: props.js, sites.js, camp.js, curios.js
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Content = NS.Content || (req ? req('./content.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Input = NS.Input || (req ? req('./input.js') : null);
  var Touch = NS.Touch || (req ? req('./touch.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Sites = NS.Sites || (req ? req('./sites.js') : null);
  var Ferryman = NS.Ferryman || (req ? req('./ferryman.js') : null);
  var Camp = NS.Camp || (req ? req('./camp.js') : null);
  var Curios = NS.Curios || (req ? req('./curios.js') : null);
  var Themes = NS.Themes || (req ? req('./themes.js') : null);
  var Cutscenes = NS.Cutscenes || (req ? req('./cutscenes.js') : null);
  if (!NS.StageText && req) req('./i18n-stages.js');
  var T = MapGen.TILE;

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  function onFloor(seed, floor, opts) {
    var s = Engine.createGame(seed, opts);
    s.floor = floor;
    s.areaIndex = floor < 6 ? 0 : floor < 10 ? 1 : 2;
    s.waypointDone = true;
    s.map = Engine.buildFloorForState(s, floor);
    s.player.x = s.map.startPos.x;
    s.player.y = s.map.startPos.y;
    s.player.hp = s.player.maxHp = 500;
    Engine.recomputeFov(s);
    return s;
  }

  // Standing beside the object with nobody else about
  function beside(s, prop) {
    s.map.monsters = s.map.monsters.filter(function (m) { return m.isBoss; });
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) {
      var x = prop.x + d[0];
      var y = prop.y + d[1];
      if (!MapGen.isWalkableTile(s.map.tiles[y * s.map.width + x]) || Props.solidAt(s.map, x, y)) return false;
      s.player.x = x;
      s.player.y = y;
      return true;
    });
    Engine.recomputeFov(s);
    return { type: 'move', dx: prop.x - s.player.x, dy: prop.y - s.player.y };
  }

  function reload(s) {
    var back = Save.deserializeState(JSON.stringify(Save.serializeState(s)));
    ok(back, 'save loads');
    return back;
  }

  function wait(s, turns) {
    for (var i = 0; i < turns; i++) Engine.stepTurn(s, { type: 'wait' });
  }

  function logged(s, key) {
    return s.log.some(function (l) { return l.key === key; });
  }

  // Everything that could be reached still can, with every object standing where it is
  function checkOpen(s, tag) {
    var m = s.map;
    var tiles = m.tiles.slice();
    Props.list(m).forEach(function (p) {
      ok(MapGen.isDryTile(tiles[p.y * m.width + p.x]), tag + ' ' + p.kind + ' stands on dry ground');
      if (!p.used) tiles[p.y * m.width + p.x] = T.WALL;
    });
    var before = MapGen.bfsDistances(m.tiles, m.width, m.height, m.startPos.x, m.startPos.y);
    var after = MapGen.bfsDistances(tiles, m.width, m.height, m.startPos.x, m.startPos.y);
    for (var i = 0; i < tiles.length; i++) {
      if (before[i] >= 0 && tiles[i] !== T.WALL) ok(after[i] >= 0, tag + ' tile ' + i + ' cut off');
    }
  }

  var TESTS = [
    {
      name: 'Props: walking into one opens its card for free, leaving is free, and a reload closes it',
      run: function () {
        var s = onFloor('PROP-1', 8);
        var step = beside(s, Props.find(s.map, 'scale'));
        var turns = s.turns;
        eq(Engine.stepTurn(s, step).acted, false, 'no turn');
        eq(s.status, 'prop', 'open');
        eq(s.turns, turns, 'turns');
        eq(reload(s).status, 'playing', 'reload');
        ok(Props.leave(s), 'leave');
        eq(s.status, 'playing', 'left');
        eq(Engine.stepTurn(s, { type: 'prop', index: 0 }).acted, false, 'no choice without a card');
        Engine.stepTurn(s, step);
        eq(Engine.stepTurn(s, { type: 'wait' }).acted, false, 'nothing else while the card is open');
        eq(Engine.stepTurn(s, { type: 'prop', index: 9 }).acted, false, 'no such choice');
        eq(s.status, 'prop', 'still open');
        eq(Engine.stepTurn(s, { type: 'prop', index: 0 }).acted, true, 'choosing is the turn');
        eq(s.turns, turns + 1, 'one turn');
        var ctx = { screen: 'prop' };
        eq(Input.mapKeyEvent({ code: 'Escape', key: 'Escape' }, ctx).type, 'leave_strongroom', 'Esc');
        eq(Input.mapKeyEvent({ code: 'Digit2', key: '2' }, ctx).index, 1, 'key 2');
      }
    },
    {
      name: 'Props: fingers walk up to one, never through it, and a held stick stops',
      run: function () {
        var s = onFloor('PROP-2', 8);
        var p = Props.find(s.map, 'scale');
        var step = beside(s, p);
        s.map.explored.fill(1);
        eq(Touch.planTap(s, p.x, p.y).kind, 'step', 'tap beside');
        eq(Touch.canHold(s, step.dx, step.dy), false, 'held stick');
        s.player.x -= step.dx * 2;
        Engine.recomputeFov(s);
        var plan = Touch.planTap(s, p.x, p.y);
        ok(plan.path && !plan.path.some(function (t) { return t.x === p.x && t.y === p.y; }), 'path stops next to it');
      }
    },
    {
      name: 'Props: odd save data is dropped and the rest survives',
      run: function () {
        var s = onFloor('PROP-3', 8);
        var raw = JSON.parse(JSON.stringify(Save.serializeState(s)));
        raw.map.props.push({ id: 'x', kind: 'constructor', x: 2, y: 2 }, { id: 'y', kind: 'scale', x: 900, y: 2 }, null, { id: 'z', kind: 'scale', x: 3, y: 3, relic: 'nope' });
        raw.map.sites.house.w = 9999;
        var back = Save.deserializeState(JSON.stringify(raw));
        ok(back, 'loads');
        eq(Props.list(back.map).length, Props.list(s.map).length, 'props');
        ok(!back.map.house, 'broken house');
      }
    },
    {
      name: 'Weighing House: one on every floor 8, one unowned relic, slingers outside, nothing cut off (120 seeds)',
      run: function () {
        var c = Sites.CONFIG.house;
        for (var i = 0; i < 120; i++) {
          var tag = 'HOUSE-' + i;
          var s = onFloor(tag, 8);
          var p = Props.find(s.map, 'scale');
          ok(p && s.map.house, tag + ' built');
          ok(Content.getGearById(p.relic) && s.player.gear.indexOf(p.relic) < 0, tag + ' relic');
          eq(p.x, s.map.house.x + (c.w >> 1), tag + ' middle');
          ok(s.map.monsters.filter(function (m) { return m.kind === 'slinger'; }).length >= 1, tag + ' slingers');
          eq(s.map.monsters.some(function (m) { return m.x === p.x && m.y === p.y; }), false, tag + ' free pan');
          checkOpen(s, tag);
          eq(JSON.stringify(onFloor(tag, 8).map.props), JSON.stringify(s.map.props), tag + ' same seed');
        }
        eq(!!onFloor('HOUSE-1', 7).map.house, false, 'only floor 8');
      }
    },
    {
      name: 'Weighing House: lifting the relic floods the boards in two waves on the turns the card names, and the Drowned rise',
      run: function () {
        var c = Sites.CONFIG.house;
        for (var i = 0; i < 25; i++) {
          var s = onFloor('TIP-' + i, 8);
          var p = Props.find(s.map, 'scale');
          var h = s.map.house;
          Engine.stepTurn(s, beside(s, p));
          var id = p.relic;
          Engine.stepTurn(s, { type: 'prop', index: 0 });
          ok(s.player.gear.indexOf(id) >= 0, 'relic taken');
          eq(s.map.tiles[h.y * s.map.width + h.x], T.FLOOR, 'dry at first');
          wait(s, c.rimTurns - 1);
          eq(h.wave, 0, 'not yet');
          s = reload(s);
          h = s.map.house;
          wait(s, 1);
          eq(h.wave, 1, 'rim');
          var drowned = s.map.monsters.filter(function (m) { return m.kind === 'drowned'; });
          eq(drowned.length, c.rising[0], 'first Drowned');
          ok(drowned.every(function (m) { return m.xp === 0 && m.noCoin; }), 'worth nothing');
          wait(s, c.middleTurns - c.rimTurns);
          eq(h.wave, 2, 'all');
          eq(s.pendingFloods.length, 0, 'over');
          var dry = 0;
          for (var y = h.y; y < h.y + h.h; y++) for (var x = h.x; x < h.x + h.w; x++) if (s.map.tiles[y * s.map.width + x] === T.FLOOR) dry++;
          ok(dry < 14, 'boards under water, dry left ' + dry);
          var way = Touch && NS.Marsh.bfsGrid(s.map.tiles, s.map.width, s.map.height, s.map.startPos.x, s.map.startPos.y, MapGen.isDryTile);
          var was = onFloor('TIP-' + i, 8);
          var before = NS.Marsh.bfsGrid(was.map.tiles, was.map.width, was.map.height, was.map.startPos.x, was.map.startPos.y, MapGen.isDryTile);
          var st = s.map.stairsPos.y * s.map.width + s.map.stairsPos.x;
          if (before[st] >= 0) ok(way[st] >= 0, 'dry way to the stairs kept');
        }
      }
    },
    {
      name: 'Weighing House: leaving the relic leaves the house dry',
      run: function () {
        var s = onFloor('LEAVE-1', 8);
        Engine.stepTurn(s, beside(s, Props.find(s.map, 'scale')));
        Props.leave(s);
        wait(s, 8);
        eq(s.map.house.wave, 0, 'no flood');
        eq(s.player.gear.length, 0, 'no relic');
      }
    },
    {
      name: 'Candle Vigil: one on every floor 7 with three candles, nothing cut off (120 seeds)',
      run: function () {
        for (var i = 0; i < 120; i++) {
          var tag = 'VIGIL-' + i;
          var s = onFloor(tag, 7);
          ok(Props.find(s.map, 'marfa') && s.map.vigil, tag + ' built');
          eq(Sites.litCandles(s).length, 3, tag + ' candles');
          s.map.vigil.candles.forEach(function (c) { eq(s.map.tiles[c.y * s.map.width + c.x], T.FLOOR, tag + ' candle on dry ground'); });
          checkOpen(s, tag);
        }
      }
    },
    {
      name: 'Candle Vigil: guests put candles out after a warning turn, and what still burns when the bell stops is the reward',
      run: function () {
        var c = Sites.CONFIG.vigil;
        var kept = 0;
        for (var i = 0; i < 20; i++) {
          var s = onFloor('BELL-' + i, 7);
          Engine.stepTurn(s, beside(s, Props.find(s.map, 'marfa')));
          var hold = i % 2 === 0;
          Engine.stepTurn(s, { type: 'prop', index: 0 });
          eq(s.map.vigil.left, c.turns, 'the full count');
          var hp = s.player.hp;
          for (var t = 0; t < c.turns; t++) {
            if (t === 6) s = reload(s);
            eq(s.map.vigil.left, c.turns - t, 'counts down');
            var lit = Sites.litCandles(s).length;
            var warned = s.map.monsters.some(function (m) { return m.reaching; });
            // Every other run nobody ever gets there
            if (hold) s.map.monsters = s.map.monsters.filter(function (m) { return !m.guest; });
            Engine.stepTurn(s, { type: 'wait' });
            if (Sites.litCandles(s).length < lit) ok(warned, 'warned first');
            if (!s.map.vigil.on) break;
          }
          eq(s.map.vigil.on, false, 'over');
          eq(s.story.vigil, true, 'remembered');
          eq(s.story.rested || 0, Sites.litCandles(s).length, 'reward');
          eq(s.map.monsters.some(function (m) { return m.guest && m.hp > 0; }), false, 'guests go home');
          eq(s.player.hp, hp, 'they leave you alone');
          if (hold) eq(s.story.rested, 3, 'all three');
          else if (s.story.rested) kept++;
          eq(reload(s).story.rested || 0, s.story.rested || 0, 'saved');
        }
        ok(kept < 10, 'doing nothing costs candles');
      }
    },
    {
      name: 'Candle Vigil: each digger at rest leaves one bell unanswered, and no more',
      run: function () {
        var s = onFloor('REST', 9);
        s.story.rested = 2;
        eq(Sites.answersNoBell(s), true, 'first');
        eq(Sites.answersNoBell(s), true, 'second');
        eq(Sites.answersNoBell(s), false, 'third rises');
      }
    },
    {
      name: 'The fare: out of the purse, the rest out of the pay, never twice, and too late once he is up',
      run: function () {
        var cost = Sites.CONFIG.fare.cost;
        [0, 10, cost, cost + 30].forEach(function (coins) {
          var s = onFloor('FARE-' + coins, 9);
          checkOpen(s, 'fare');
          s.player.coins = coins;
          Engine.stepTurn(s, beside(s, Props.find(s.map, 'fare')));
          eq(s.status, 'prop', 'card');
          Engine.stepTurn(s, { type: 'prop', index: 0 });
          eq(s.player.coins, Math.max(0, coins - cost), 'purse');
          s = reload(s);
          eq(s.story.farePaid, true, 'paid');
          eq(s.story.fareOwed || 0, Math.max(0, cost - coins), 'owed');
          eq(Sites.settleFare(s, 500), Math.max(0, cost - coins), 'settled');
          eq(Sites.settleFare(s, 500), 0, 'once');
          // Half dead he still keeps the water where it is
          var boss = s.map.monsters.filter(function (m) { return m.kind === 'ferryman'; })[0];
          boss.hp = 5;
          eq(Ferryman.onFerrymanPhase2(s, boss, [], { addLog: function () {}, pushEvent: function () {}, monsterParams: function () { return {}; } }), false, 'no rising water');
          eq(boss.phase === 2, false, 'phase');
        });
        var late = onFloor('FARE-LATE', 9);
        late.map.monsters[0].awake = true;
        wait(late, 1);
        eq(Props.find(late.map, 'fare').used, true, 'late');
        eq(!!late.story.farePaid, false, 'not paid');
      }
    },
    {
      name: 'Hunters\' Camp: a Captain, hunters, a hound and a captive on every floor 11, no extra bodies, nothing cut off (120 seeds)',
      run: function () {
        for (var i = 0; i < 120; i++) {
          var tag = 'CAMP-' + i;
          var s = onFloor(tag, 11);
          ok(s.map.camp && Props.find(s.map, 'captive'), tag + ' camp');
          var c = Camp.getCaptain(s);
          ok(c && Props.inRect(s.map.camp, c.x, c.y), tag + ' captain at home');
          eq(c.isBoss, false, tag + ' no area boss');
          ['bounty', 'hound', 'cinder'].forEach(function (k) {
            ok(s.map.monsters.some(function (m) { return m.kind === k; }), tag + ' ' + k);
          });
          checkOpen(s, tag);
          Props.CONFIG.enabled = false;
          var bare = onFloor(tag, 11).map.monsters.length;
          Props.CONFIG.enabled = true;
          eq(s.map.monsters.length, bare, tag + ' as many as before');
        }
      }
    },
    {
      name: 'Captain: an order comes one turn ahead, is carried out, and a blow cuts it short',
      run: function () {
        function scene() {
          var s = onFloor('ORDER', 11);
          var c = Camp.getCaptain(s);
          var h = s.map.monsters.filter(function (m) { return m.kind === 'bounty'; })[0];
          s.map.monsters = [c, h];
          // An open lane: hunter five tiles off in line, the Captain beside it
          for (var x = 2; x < 14; x++) for (var y = 2; y < 6; y++) s.map.tiles[y * s.map.width + x] = T.FLOOR;
          if (s.map.grass) s.map.grass.fill(0);
          s.map.props = [];
          s.map.items = [];
          s.player.x = 3; s.player.y = 3;
          h.x = 7; h.y = 3; c.x = 6; c.y = 5;
          h.awake = c.awake = true;
          Engine.recomputeFov(s);
          return { s: s, c: c, h: h };
        }
        var a = scene();
        a.h.reloading = true;
        wait(a.s, 1);
        eq(a.c.order, 'loose', 'called');
        ok(logged(a.s, 'log.captain_greet'), 'greets');
        eq(!!a.h.aim, false, 'nobody aims yet');
        var back = reload(a.s);
        eq(Camp.getCaptain(back).order, 'loose', 'saved');
        wait(a.s, 1);
        ok(a.h.aim, 'the hunter aims');
        eq(a.c.order, null, 'done');
        var b = scene();
        b.h.reloading = true;
        wait(b.s, 1);
        b.s.player.x = b.c.x; b.s.player.y = b.c.y - 1;
        Engine.stepTurn(b.s, { type: 'move', dx: 0, dy: 1 });
        ok(logged(b.s, 'log.captain_cut_short'), 'cut short');
        eq(b.c.order, null, 'no order');
        b.c.hp = 1;
        var coins = b.s.player.coins;
        Engine.stepTurn(b.s, { type: 'move', dx: 0, dy: 1 });
        eq(b.s.story.captainDead, true, 'dead');
        eq(b.s.status !== 'village' && b.s.status !== 'victory', true, 'the run goes on');
        ok(b.s.player.coins >= coins + Camp.CONFIG.coins, 'coins');
      }
    },
    {
      name: 'Captive: free for a potion or leave the Captain\'s key, each with its own help',
      run: function () {
        var s = onFloor('CAPTIVE', 11);
        s.player.potions = 0;
        Engine.stepTurn(s, beside(s, Props.find(s.map, 'captive')));
        eq(Engine.stepTurn(s, { type: 'prop', index: 0 }).acted, false, 'no potion');
        eq(Engine.stepTurn(s, { type: 'prop', index: 1 }).acted, false, 'no key');
        s.player.potions = 2;
        Engine.stepTurn(s, { type: 'prop', index: 0 });
        eq(s.player.potions, 1, 'paid');
        ok(s.map.ally, 'comes along');
        s = reload(s);
        eq(s.map.ally.bolts, Camp.CONFIG.ally.bolts, 'saved');
        s.floor = 11;
        s.player.x = s.map.stairsPos.x;
        s.player.y = s.map.stairsPos.y;
        Engine.stepTurn(s, { type: 'stairs' });
        eq(s.floor, 12, 'down');
        ok(!s.map.ally && logged(s, 'log.captive_gate'), 'stops at the gate');

        var k = onFloor('CAPTIVE-2', 11);
        k.story.captainDead = true;
        var bolts = Engine.getStats(k.player).crossbowDamage;
        Engine.stepTurn(k, beside(k, Props.find(k.map, 'captive')));
        Engine.stepTurn(k, { type: 'prop', index: 1 });
        eq(Engine.getStats(k.player).crossbowDamage, bolts + 3, 'crossbow');
        ok(!k.map.ally, 'alone');
        eq(k.story.captiveFreed, true, 'free all the same');
      }
    },
    {
      name: 'Captive: shoots only what is in a clear line, runs out of bolts, keeps up, and is never in the way',
      run: function () {
        var shots = 0;
        for (var i = 0; i < 12; i++) {
          var s = onFloor('ALLY-' + i, 11);
          s.player.hp = s.player.maxHp = 9999;
          s.map.ally = { x: s.player.x, y: s.player.y, bolts: 6, wait: 0 };
          for (var t = 0; t < 150 && s.status === 'playing'; t++) {
            var before = s.map.ally.bolts;
            var goal = s.map.monsters[0];
            var step = goal && Engine.stepTurn(s, { type: 'move', dx: Math.sign(goal.x - s.player.x) || 0, dy: goal.x === s.player.x ? Math.sign(goal.y - s.player.y) : 0 });
            if (!step || !step.acted) Engine.stepTurn(s, { type: 'move', dx: 0, dy: t % 2 ? 1 : -1 });
            if (s.map.ally.bolts < before) shots++;
            ok(s.map.ally.bolts >= 0, 'bolts');
            ok(MapGen.isWalkableTile(s.map.tiles[s.map.ally.y * s.map.width + s.map.ally.x]), 'on the floor');
            ok(!(s.map.ally.x === s.player.x && s.map.ally.y === s.player.y), 'not on top of you');
          }
        }
        ok(shots > 0, 'shoots at all');
      }
    },
    {
      name: 'Floor 12: the Swordsman mentions the Captain only once he is dead',
      run: function () {
        function line(kit, story) { return Cutscenes.buildCutscene('act4_forge', kit, story).beats[1].lineKey; }
        eq(line('swordsman', { captainDead: true }), 'cutscene.act4_forge.swordsman.captain_dead', 'dead');
        eq(line('swordsman', {}), 'cutscene.act4_forge.swordsman', 'alive');
        eq(line('prisoner', { captainDead: true }), 'cutscene.act4_forge.prisoner', 'others');
      }
    },
    {
      name: 'Curios: two different ones on every normal floor, none on boss floors, nothing cut off (40 seeds)',
      run: function () {
        for (var i = 0; i < 40; i++) {
          for (var f = 1; f <= 12; f++) {
            var tag = 'CURIO-' + i;
            var s = onFloor(tag, f);
            var got = Props.list(s.map).filter(function (p) { return Curios.CONFIG.kinds[p.kind]; });
            eq(got.length, f === 5 || f === 9 || f === 12 ? 0 : 2, tag + ' floor ' + f);
            if (got.length) ok(got[0].kind !== got[1].kind, tag + ' different');
            checkOpen(s, tag + ' floor ' + f);
          }
        }
      }
    },
    {
      name: 'Curios: odds before anything is spent, sure results are sure, gambles match their odds, nothing kills',
      run: function () {
        Object.keys(Curios.CONFIG.kinds).forEach(function (kind) {
          var def = Curios.CONFIG.kinds[kind];
          function scene(seed, setup) {
            var s = onFloor(seed, 7);
            s.map.props = [];
            s.map.monsters = [];
            var at = Props.nearestOpen(s, s.player.x, s.player.y, 1);
            Props.add(s.map, kind, at.x, at.y);
            s.player.toxicity = 30;
            s.player.coins = 0;
            s.player.hp = 1;
            s.player.oils = 1;
            if (setup) setup(s.player);
            Engine.stepTurn(s, { type: 'move', dx: at.x - s.player.x, dy: at.y - s.player.y });
            eq(s.status, 'prop', kind + ' opens');
            return s;
          }
          var s = scene('SURE', function (p) { if (def.sure.cost === 'silver' || def.sure.cost === 'steel') p.blade = def.sure.cost; });
          var offer = Props.getOffer(s);
          eq(Props.odds(offer.choices[1]), 60, kind + ' odds shown');
          ok(!offer.choices[0].disabled, kind + ' sure is open');
          Engine.stepTurn(s, { type: 'prop', index: 0 });
          ok(logged(s, 'log.' + kind + '.sure'), kind + ' sure');
          eq(s.player.coins, def.sure.gives.coins || 0, kind + ' coins');
          eq(s.map.props[0].used, true, kind + ' once only');
          var poor = scene('POOR', function (p) { p.oils = 0; p.stamina = 0; p.blade = def.sure.cost === 'silver' ? 'steel' : 'silver'; });
          ok(Props.getOffer(poor).choices[0].disabled, kind + ' shortcut needs its supply');
          eq(Engine.stepTurn(poor, { type: 'prop', index: 0 }).acted, false, kind + ' cannot be forced');
          var won = 0;
          for (var i = 0; i < 100; i++) {
            var g = scene('G' + i);
            Engine.stepTurn(g, { type: 'prop', index: 1 });
            if (logged(g, 'log.' + kind + '.good')) won++;
            else if (def.bad.rise) ok(g.map.monsters.some(function (m) { return m.kind === def.bad.rise && !m.xp; }), kind + ' rises');
            ok(g.player.hp >= 1, kind + ' does not kill');
          }
          ok(won > 45 && won < 75, kind + ' won ' + won);
        });
      }
    },
    {
      name: 'Themes: one floor per area, never the same theme twice, the same for the same seed, announced on arrival (300 seeds)',
      run: function () {
        var seen = {};
        for (var i = 0; i < 300; i++) {
          var plan = Themes.plan('THEME-' + i);
          var floors = Object.keys(plan).map(Number);
          eq(floors.length, 3, 'three areas');
          ok(floors[0] >= 2 && floors[0] <= 4 && floors[1] >= 6 && floors[1] <= 8 && floors[2] >= 10 && floors[2] <= 11, 'one each ' + floors);
          var names = floors.map(function (f) { return plan[f]; });
          eq(new Set(names).size, 3, 'no repeats ' + names);
          names.forEach(function (n) { seen[n] = true; });
          eq(JSON.stringify(Themes.plan('THEME-' + i)), JSON.stringify(plan), 'same seed');
        }
        eq(Object.keys(seen).length, 4, 'all four turn up');
        Object.keys(seen).forEach(function (n) {
          ['en', 'ko'].forEach(function (lang) {
            ['theme.' + n + '.name', 'theme.' + n + '.desc', 'ledger.theme.' + n].forEach(function (k) { ok(I18n.STRINGS[lang][k], lang + ' ' + k); });
          });
        });
      }
    },
    {
      name: 'Themes: the flood keeps every dry way open, gas doubles, winter packs are wolves, and nothing else moves (60 seeds)',
      run: function () {
        function bare(tag, f) {
          Themes.CONFIG.enabled = false;
          try { return onFloor(tag, f); } finally { Themes.CONFIG.enabled = true; }
        }
        var gasBefore = 0;
        var gasAfter = 0;
        for (var i = 0; i < 60; i++) {
          var tag = 'THEMED-' + i;
          var plan = Themes.plan(tag);
          Object.keys(plan).forEach(function (key) {
            var f = +key;
            var s = onFloor(tag, f);
            var b = bare(tag, f);
            eq(s.map.theme, plan[f], tag + ' marked');
            eq(reload(s).map.theme, plan[f], tag + ' saved');
            checkOpen(s, tag + ' floor ' + f);
            if (plan[f] === 'flooded') {
              ok(s.map.tiles.filter(function (t) { return t === T.WATER; }).length >= 15, tag + ' pools');
              eq(s.map.items.filter(function (it) { return it.type === 'potion'; }).length, b.map.items.filter(function (it) { return it.type === 'potion'; }).length + 1, tag + ' one more potion');
              var dry = MapGen.bfsDistances(s.map.tiles.map(function (t) { return t === T.WATER ? T.WALL : t; }), s.map.width, s.map.height, s.map.startPos.x, s.map.startPos.y);
              s.map.items.concat([s.map.stairsPos]).forEach(function (p) { ok(dry[p.y * s.map.width + p.x] >= 0, tag + ' dry way'); });
            } else if (plan[f] === 'bad_air') {
              gasBefore += b.map.gas.reduce(function (a, g) { return a + g; }, 0);
              gasAfter += s.map.gas.reduce(function (a, g) { return a + g; }, 0);
            } else if (plan[f] === 'wolf_winter') {
              ok(s.map.monsters.filter(function (m) { return m.pack; }).every(function (m) { return m.kind === 'wolf'; }), tag + ' wolves');
            }
          });
        }
        ok(gasAfter > gasBefore * 1.7 && gasAfter <= gasBefore * 2.1, 'gas ' + gasBefore + ' to ' + gasAfter);
      }
    },
    {
      name: 'Themes: the dark costs two steps of sight and pays per kill; pelts sell once',
      run: function () {
        var s = onFloor('DARK', 3);
        var foe = { kind: 'drowned', x: 1, y: 1 };
        var hooks = { pushEvent: function () {} };
        s.map.theme = null;
        eq(Themes.getSight(s, 6), 6, 'plain');
        s.map.theme = 'dark';
        eq(Themes.getSight(s, 6), 4, 'dark');
        s.player.coins = 0;
        Themes.onKill(s, foe, [], hooks);
        eq(s.player.coins, 1, 'coin');
        Themes.onKill(s, { kind: 'drowned', noCoin: true }, [], hooks);
        eq(s.player.coins, 1, 'none for the summoned');
        s.map.theme = 'wolf_winter';
        Themes.onKill(s, { kind: 'wolf' }, [], hooks);
        Themes.onKill(s, { kind: 'wolf' }, [], hooks);
        Themes.onKill(s, foe, [], hooks);
        s = reload(s);
        eq(s.story.pelts, 2, 'two pelts');
        eq(Themes.sellPelts(s), 4, 'sold');
        eq(Themes.sellPelts(s), 0, 'once');
      }
    },
    {
      name: 'Stages: every card, choice and log line has text in both languages',
      run: function () {
        Object.keys(NS.Props.kinds()).forEach(function (kind) {
          ['title', 'story', 'leave'].forEach(function (k) {
            ['en', 'ko'].forEach(function (lang) {
              var key = 'prop.' + kind + '.' + k;
              ok(I18n.STRINGS[lang][key], lang + ' ' + key);
            });
          });
        });
        ['en', 'ko'].forEach(function (lang) {
          ok(NS.StageText.PHONE[lang]['prop.subtitle'], 'phone ' + lang);
        });
      }
    }
  ];

  function runAllTests() {
    var out = { total: 0, passed: 0, failed: 0, results: [] };
    TESTS.forEach(function (t) {
      var start = Date.now();
      var r = { name: t.name, ok: true };
      try {
        t.run();
        out.passed++;
      } catch (err) {
        r.ok = false;
        r.error = err && err.message ? err.message : String(err);
        out.failed++;
      }
      r.ms = Date.now() - start;
      out.total++;
      out.results.push(r);
    });
    return out;
  }

  NS.TestsStages = { TESTS: TESTS, runAllTests: runAllTests, onFloor: onFloor, beside: beside, reload: reload, wait: wait, logged: logged, eq: eq, ok: ok, checkOpen: checkOpen };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsStages;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
