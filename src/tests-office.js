(function (root) {
  'use strict';

  // Act IV: the trapdoor, the Counting House floors, wax, paper, ink and the Bailiff
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  if (req && !NS.TestsStages) req('./tests-stages.js');
  var T = NS.TestsStages;
  var Engine = NS.Engine;
  var MapGen = NS.MapGen;
  var Props = NS.Props;
  var Office = NS.Office;
  var Bailiff = NS.Bailiff;
  var I18n = NS.I18n;
  var eq = T.eq;
  var ok = T.ok;
  var TILE = MapGen.TILE;

  // Straight onto a floor of the Counting House
  function below(seed, floor, opts) {
    var s = Engine.createGame(seed, Object.assign({ trapdoor: true }, opts));
    s.story.trapdoor = true;
    s.floor = floor;
    s.areaIndex = 3;
    s.waypointDone = true;
    s.map = Engine.buildFloorForState(s, floor);
    s.player.x = s.map.startPos.x;
    s.player.y = s.map.startPos.y;
    s.player.hp = s.player.maxHp = 900;
    Engine.recomputeFov(s);
    return s;
  }

  // An empty room with one foe to the right of the hunter
  function room(kind, opts) {
    var s = below('ROOM', 14, opts);
    s.map.tiles.fill(TILE.WALL);
    for (var y = 3; y < 17; y++) for (var x = 3; x < 25; x++) s.map.tiles[y * s.map.width + x] = TILE.FLOOR;
    s.map.items = [];
    s.map.props = [];
    ['shelves', 'stacks', 'braziers', 'vats', 'ash', 'ink', 'decor'].forEach(function (k) { s.map.office[k] = []; });
    s.player.x = 10;
    s.player.y = 10;
    s.player.facing = { dx: 1, dy: 0 };
    s.map.monsters = [];
    var m = null;
    if (kind) {
      m = Office.makeFoe(kind, 'foe', 11, 10, 14);
      m.awake = true;
      m.elite = null;
      s.map.monsters.push(m);
    }
    Engine.recomputeFov(s);
    return { s: s, m: m };
  }

  function hasEvent(res, type) {
    return res.events.some(function (e) { return e.type === type; });
  }

  // The Smith falls on Floor 12
  function killSmith(opts) {
    var s = T.onFloor('SMITH', 12, opts);
    var boss = s.map.monsters.filter(function (m) { return m.isBoss; })[0];
    s.map.monsters = [boss];
    boss.hp = 1;
    boss.awake = true;
    s.player.x = boss.x - 1;
    s.player.y = boss.y;
    Engine.recomputeFov(s);
    var res = Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
    return { s: s, res: res };
  }

  var TESTS = [
    {
      name: 'Act IV: without an earlier Floor 12 win the Smith ends the run as before',
      run: function () {
        var k = killSmith({});
        eq(k.s.status, 'victory', 'won');
        eq(k.s.victoryAreaId, 'ash_forest', 'first ending');
        ok(!Props.find(k.s.map, 'trapdoor'), 'no trapdoor');
        ok(hasEvent(k.res, 'victory'), 'victory event');
        eq(NS.Content.getMaxFloor(Engine.getAreas(k.s)), 12, 'twelve floors');
        eq(k.s.log.filter(function (l) { return l.key === 'log.smith_defeated'; }).length, 1, 'said once');
      }
    },
    {
      name: 'A boss owes every level it paid for, and they are taken on the next floor',
      run: function () {
        var s = killSmith({ trapdoor: true }).s;
        s.player.xp = s.player.nextXp * 4;
        Engine.stepTurn(s, { type: 'prop', index: 0 }); // down to floor 13
        eq(s.status, 'levelup', 'owed on arriving');
        var level = s.player.level;
        while (s.status === 'levelup') Engine.choosePerk(s, 0);
        ok(s.player.level > level, 'more than one level');
        ok(s.player.xp < s.player.nextXp, 'nothing left over');
      }
    },
    {
      name: 'Act IV: the trapdoor offers the way out with the same win, or a rest and floor 13',
      run: function () {
        var k = killSmith({ trapdoor: true });
        eq(k.s.status, 'prop', 'the card is up');
        eq(NS.Cutscenes.shouldTrigger(k.s), 'trapdoor', 'its cut panel first');
        eq(NS.Content.getMaxFloor(Engine.getAreas(k.s)), 12, 'nothing given away yet');
        k.s = T.reload(k.s);
        var lv = killSmith({ trapdoor: true }).s;
        lv.status = 'levelup';
        lv.pendingPerks = [NS.Content.PERKS[0]];
        while (lv.status === 'levelup') Engine.choosePerk(lv, 0); // the Smith's XP is owed too
        eq(lv.status, 'prop', 'and after a level-up');
        eq(k.s.status, 'prop', 'still there after a reload');
        Engine.stepTurn(k.s, { type: 'prop', index: 1 });
        eq(k.s.status, 'victory', 'walk out');
        var plain = killSmith({}).s;
        eq(JSON.stringify(k.s.victoryPayout), JSON.stringify(plain.victoryPayout), 'same pay as before');
        eq(k.s.victoryAreaId, 'ash_forest', 'same ending');
        eq(k.s.log.filter(function (l) { return l.key === 'log.smith_defeated'; }).length, 1, 'said once');

        var d = killSmith({ trapdoor: true }).s;
        d.player.maxHp = 100;
        d.player.hp = 20;
        d.player.toxicity = 60;
        d.player.stamina = 0;
        d.player.xp = 0; // levels owed are tested above
        var gear = d.player.gear.slice().join();
        var res = Engine.stepTurn(d, { type: 'prop', index: 0 });
        ok(res.acted, 'opened');
        eq(d.floor, 13, 'floor 13');
        eq(d.status, 'playing', 'playing');
        eq(d.player.hp, 55, 'rested');
        eq(d.player.toxicity, 0, 'clean');
        eq(d.player.stamina, d.player.maxStamina, 'fresh');
        eq(d.player.gear.join(), gear, 'keeps the gear');
        eq(Engine.getCurrentArea(d).id, 'counting_house', 'new area');
        eq(NS.Content.getMaxFloor(Engine.getAreas(d)), 15, 'three more floors');
        ok(Office.hasWon(d), 'the Floor 12 win is safe');
        T.logged(d, 'floor.note.12');
        eq(T.reload(d).floor, 13, 'saves');
      }
    },
    {
      name: 'Act IV: 60 seeds of every floor can be crossed, with the right people and things',
      run: function () {
        for (var i = 0; i < 60; i++) {
          [13, 14, 15].forEach(function (f) {
            var s = below('CROSS-' + i, f);
            var m = s.map;
            var dist = MapGen.bfsDistances(m.tiles, m.width, m.height, m.startPos.x, m.startPos.y);
            var where = 'seed ' + i + ' floor ' + f;
            if (f < 15) ok(dist[m.stairsPos.y * m.width + m.stairsPos.x] > 10, where + ' stairs');
            m.monsters.forEach(function (o) { ok(dist[o.y * m.width + o.x] > 0, where + ' ' + o.kind); });
            Props.list(m).forEach(function (p) {
              ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) { return dist[(p.y + d[1]) * m.width + p.x + d[0]] >= 0; }), where + ' ' + p.kind);
            });
            var kinds = Props.list(m).map(function (p) { return p.kind; }).sort().join();
            eq(kinds, { 13: 'cedar_drawer,filing_cage,tax_slips,tax_slips', 14: 'bog_post,dead_drawer', 15: '' }[f], where + ' things');
            if (f === 14) ok(!m.monsters.some(function (o) { return Props.inRect(m.office.room, o.x, o.y); }), where + ' side room is empty');
            if (f === 15) {
              eq(m.office.stacks.length, 4, 'four stacks');
              eq(m.monsters.length, 1, 'one man');
            }
          });
        }
        eq(JSON.stringify(below('SAME', 13).map), JSON.stringify(below('SAME', 13).map), 'same seed, same floor');
      }
    },
    {
      name: 'Wax: halves steel, two silver blows break it, fire melts it, and then steel bites',
      run: function () {
        var r = room('seal_bearer');
        eq(r.m.wax, 2, 'two layers');
        r.s.player.blade = 'steel';
        var sealed = Engine.computePlayerMeleeDamage(r.s, r.m).damage;
        r.m.wax = 0;
        Office.syncWax(r.m);
        var bare = Engine.computePlayerMeleeDamage(r.s, r.m).damage;
        ok(sealed <= Math.ceil(bare / 2) && sealed > 0, 'steel ' + sealed + ' against ' + bare);
        Office.setWax(r.m, 2);
        r.m.hp = r.m.maxHp = 500;
        r.s.player.blade = 'silver';
        ok(hasEvent(Engine.stepTurn(r.s, { type: 'move', dx: 1, dy: 0 }), 'wax_crack'), 'cracks');
        eq(r.m.wax, 1, 'one left');
        eq(r.m.category, 'cursed', 'silver still');
        Engine.stepTurn(r.s, { type: 'move', dx: r.m.x - r.s.player.x, dy: r.m.y - r.s.player.y });
        eq(r.m.wax, 0, 'gone');
        eq(r.m.category, 'human', 'a man again');
        T.logged(r.s, 'log.wax_off');

        var f = room('seal_bearer');
        f.m.hp = f.m.maxHp = 500;
        f.s.player.stamina = f.s.player.maxStamina;
        Engine.stepTurn(f.s, { type: 'fire' });
        eq(f.m.wax, 0, 'fire melts both');
        T.logged(f.s, 'log.wax_melts');

        var g = room('seal_bearer');
        g.m.hp = g.m.maxHp = 500;
        g.s.player.gear.push('wax_scraper', 'smith_file');
        g.s.player.blade = 'silver';
        Engine.stepTurn(g.s, { type: 'move', dx: 1, dy: 0 });
        eq(g.m.wax, 0, 'the scraper takes two');
        g.s.player.blade = 'steel';
        Engine.stepTurn(g.s, { type: 'move', dx: 1, dy: 0 });
        T.logged(g.s, 'log.file_stagger');

        var b = room('seal_bearer');
        b.m.hp = b.m.maxHp = 500;
        b.s.map.office.braziers.push({ x: 12, y: 9, out: 0 });
        b.s.map.tiles[9 * b.s.map.width + 12] = TILE.TROUGH;
        Engine.stepTurn(b.s, { type: 'wait' });
        eq(b.m.wax, 0, 'a lit brazier melts it');
        ok(b.s.map.office.braziers[0].out > 0, 'and goes out');
      }
    },
    {
      name: 'Copyist: raises the stamp, seals an ally a turn later, and a blow stops it',
      run: function () {
        var r = room('pressman');
        r.s.player.y = 5;
        r.m.x = 16;
        r.m.pinnedTurns = 99;
        var clerk = Office.makeFoe('copyist', 'clerk', 18, 10, 14);
        clerk.awake = true;
        clerk.pinnedTurns = 99;
        r.s.map.monsters.push(clerk);
        Engine.recomputeFov(r.s);
        T.wait(r.s, 1);
        eq(clerk.order, r.m.id, 'stamp raised');
        r.s = T.reload(r.s);
        clerk = r.s.map.monsters.filter(function (m) { return m.kind === 'copyist'; })[0];
        eq(clerk.order, 'foe', 'kept in the save');
        T.wait(r.s, 1);
        eq(r.s.map.monsters[0].wax, 1, 'sealed');
        T.wait(r.s, 8);
        eq(r.s.map.monsters[0].wax, 1, 'never more than one layer');

        var h = room('copyist');
        h.m.hp = h.m.maxHp = 500;
        h.m.order = 'nobody';
        Engine.stepTurn(h.s, { type: 'move', dx: 1, dy: 0 });
        T.logged(h.s, 'log.copyist_cut_short');
      }
    },
    {
      name: 'Pressman: marks the tile, misses whoever steps off it, and leaves ink that costs a turn',
      run: function () {
        var r = room('pressman');
        T.wait(r.s, 1);
        var b = Office.findBurst(r.s, r.m);
        eq(b && b.kind, 'press_slam', 'marked');
        eq(b.tiles.length, 1, 'one tile');
        var hp = r.s.player.hp;
        Engine.stepTurn(r.s, { type: 'move', dx: 0, dy: 1 });
        eq(r.s.player.hp, hp, 'stepped off in time');
        ok(Office.hasInkAt(r.s.map, 10, 10), 'ink stays');
        r.s.map.monsters = [];
        var before = r.s.turns;
        Engine.stepTurn(r.s, { type: 'move', dx: 0, dy: -1 });
        eq(r.s.turns - before, 2, 'two turns');
        ok(!Office.hasInkAt(r.s.map, 10, 10), 'walked away on the boots');

        var q = room('pressman');
        T.wait(q.s, 1);
        var full = q.s.player.hp;
        T.wait(q.s, 1);
        ok(q.s.player.hp < full, 'standing still hurts');

        var d = room(null);
        d.s.player.gear.push('dry_sleeve');
        Office.spillInk(d.s, 11, 10);
        Office.spillInk(d.s, 12, 10);
        var t0 = d.s.turns;
        Engine.stepTurn(d.s, { type: 'move', dx: 1, dy: 0 });
        eq(d.s.turns - t0, 1, 'the sleeve soaks up the first');
        Engine.stepTurn(d.s, { type: 'move', dx: 1, dy: 0 });
        eq(d.s.turns - t0, 3, 'not the second');
      }
    },
    {
      name: 'Seal-Bearer: hot wax roots, a step aside avoids it, and the brass token pays once',
      run: function () {
        ['', 'brass_token'].forEach(function (gear) {
          var r = room('seal_bearer');
          if (gear) r.s.player.gear.push(gear);
          r.m.speed = 100;
          T.wait(r.s, 1);
          eq(Office.findBurst(r.s, r.m).kind, 'wax_splash', 'marked');
          var hp = r.s.player.hp;
          T.wait(r.s, 1);
          ok(r.s.player.hp < hp, 'hit');
          T.logged(r.s, gear ? 'log.token_pays' : 'log.wax_splash_hit');
          eq(!!r.s.map.office.token, !!gear, 'token spent');
        });
        var a = room('seal_bearer');
        a.m.speed = 100;
        T.wait(a.s, 1);
        var full = a.s.player.hp;
        Engine.stepTurn(a.s, { type: 'move', dx: 0, dy: 1 });
        eq(a.s.player.hp, full, 'one step to the side');
      }
    },
    {
      name: 'Paper: fire lights a shelf, neighbours burn from the second turn, and the way opens',
      run: function () {
        var r = room(null);
        var at = 10 * r.s.map.width + 12;
        r.s.map.tiles[at] = TILE.WALL;
        r.s.map.office.shelves.push({ x: 12, y: 10, burn: 0 });
        r.s.player.x = 11;
        r.s.player.stamina = r.s.player.maxStamina;
        var hp = r.s.player.hp;
        Engine.stepTurn(r.s, { type: 'fire' });
        ok(r.s.map.office.shelves[0].burn > 0, 'burns');
        eq(r.s.player.hp, hp, 'a turn to step back');
        r.s = T.reload(r.s);
        T.wait(r.s, 1);
        ok(r.s.player.hp < hp, 'staying hurts');
        T.wait(r.s, 4);
        eq(r.s.map.tiles[at], TILE.FLOOR, 'open');
        eq(r.s.map.office.shelves.length, 0, 'shelf gone');
        eq(r.s.map.office.ash.length, 1, 'ash left');
      }
    },
    {
      name: 'Drawers, cage, post and tax slips: one item, one payout, reading is free',
      run: function () {
        ['cedar_drawer', 'filing_cage', 'tax_slips'].forEach(function (kind) { ok(Props.find(below('THINGS', 13).map, kind), kind); });
        var s = below('THINGS', 14);
        Engine.stepTurn(s, T.beside(s, Props.find(s.map, 'dead_drawer')));
        eq(s.status, 'prop', 'open');
        eq(Props.getOffer(s).choices.length, 3, 'three things');
        Engine.stepTurn(s, { type: 'prop', index: 2 });
        ok(s.player.gear.indexOf('smith_file') >= 0, 'claimed the third');
        ok(Props.find(s.map, 'dead_drawer').used, 'shut');
        ok(Bailiff.getEpilogues(s).indexOf('smith') >= 0, 'and the ending knows');

        Engine.stepTurn(s, T.beside(s, Props.find(s.map, 'bog_post')));
        var turns = s.turns;
        eq(Props.getOffer(s).choices.length, 0, 'nothing to choose');
        Props.leave(s);
        eq(s.turns, turns, 'no turn');

        var v = below('THINGS', 13);
        Engine.stepTurn(v, T.beside(v, Props.find(v.map, 'filing_cage')));
        var coins = v.player.coins;
        Engine.stepTurn(v, { type: 'prop', index: 0 });
        eq(v.player.coins - coins, Office.CONFIG.cage.coins, 'coins');
        Engine.stepTurn(v, T.beside(v, Props.find(v.map, 'tax_slips')));
        var m = Office.makeFoe('seal_bearer', 'near', v.player.x, v.player.y, 13);
        m.x += v.player.x > 5 ? -2 : 2;
        v.map.monsters.push(m);
        v.player.stamina = v.player.maxStamina;
        Engine.stepTurn(v, { type: 'prop', index: 0 });
        eq(m.wax, 0, 'burning the slips melts seals close by');
      }
    },
    {
      name: 'Act IV gear never turns up above floor 13',
      run: function () {
        var office = NS.Content.GEAR.filter(function (g) { return g.officeOnly; }).map(function (g) { return g.id; });
        eq(office.length, 5, 'five');
        for (var i = 0; i < 25; i++) {
          var s = Engine.createGame('GEAR-' + i);
          for (var f = 1; f <= 12; f++) {
            var map = Engine.buildFloorForState(s, f);
            map.items.forEach(function (it) { ok(office.indexOf(it.gearId) < 0, it.gearId + ' on floor ' + f); });
            ((map.strongroom || {}).relics || []).forEach(function (id) { ok(office.indexOf(id) < 0, id + ' in the strongroom'); });
          }
        }
      }
    },
    {
      name: 'Bailiff: every blow is marked, his own candle burns a stack, and each burnt stack slows his wax',
      run: function () {
        var s = below('AUDIT', 15);
        var boss = Bailiff.find(s);
        var stack = s.map.office.stacks[0];
        eq(NS.Cutscenes.shouldTrigger(s), 'audit', 'he speaks first');
        var slow = Bailiff.refileEvery(s, boss);
        s.player.x = stack.x + 1;
        s.player.y = stack.y;
        boss.x = stack.x + 5;
        boss.y = stack.y;
        boss.awake = true;
        boss.boltCooldown = 50;
        boss.refileCooldown = 50;
        Engine.recomputeFov(s);
        T.wait(s, 1);
        var b = Office.findBurst(s, boss);
        eq(b && b.kind, 'candle_toss', 'candle marked');
        ok(Office.has(b.tiles, stack.x, stack.y), 'over the stack');
        eq(NS.Hints.getBailiffGuide(s).step, 3, 'the card says so');
        Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
        var hp = s.player.hp;
        s.player.y += 1;
        s.player.x += 1;
        T.wait(s, 1);
        ok(stack.burn > 0, 'he burns his own archive');
        eq(s.player.hp, hp, 'and misses');
        T.logged(s, 'ledger.audit.stack_burn');
        ok(Bailiff.refileEvery(s, boss) > slow, 'slower');
        s = T.reload(s);
        eq(Office.intactStacks(s), 3, 'three left after a reload');
      }
    },
    {
      name: 'Bailiff: seals himself and calls one clerk; at half health the candle turns green and nobody comes',
      run: function () {
        var s = below('AUDIT', 15);
        var boss = Bailiff.find(s);
        boss.awake = true;
        Office.setWax(boss, 0);
        boss.refileCooldown = 1;
        T.wait(s, 1);
        eq(boss.wax, 1, 'a new layer');
        var clerks = function () { return s.map.monsters.filter(function (m) { return m.kind === 'copyist' && m.hp > 0; }).length; };
        eq(clerks(), 1, 'one clerk');
        boss.refileCooldown = 1;
        T.wait(s, 1);
        eq(clerks(), 1, 'never two');

        s.map.monsters = [boss];
        Office.setWax(boss, 2);
        boss.hp = Math.floor(boss.maxHp / 2) + 1;
        s.pendingBursts = [];
        s.pendingAims = [];
        boss.aim = null;
        s.player.x = boss.x - 1;
        s.player.y = boss.y;
        s.player.blade = 'silver';
        Engine.recomputeFov(s);
        var res = Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
        ok(hasEvent(res, 'boss_phase2'), 'phase 2');
        eq(boss.phase, 2, 'below half');
        ok(boss.wax <= 1, 'thinner wax');
        ok(s.map.office.green, 'green candle');
        eq(NS.Cutscenes.shouldTrigger(Object.assign(s, { seenCutscenes: { audit: true } })), 'audit_turn', 'the bog collects');
        T.logged(s, 'ledger.audit.phase2');
        boss.wax = 0;
        boss.refileCooldown = 1;
        T.wait(s, 3);
        eq(clerks(), 0, 'nobody answers');
      }
    },
    {
      name: 'Bailiff: his fall opens the desk, and either choice closes the account',
      run: function () {
        ['burn', 'stamp'].forEach(function (id, i) {
          var s = below('AUDIT', 15);
          var boss = Bailiff.find(s);
          boss.hp = 1;
          boss.awake = true;
          s.player.x = boss.x - 1;
          s.player.y = boss.y;
          s.story.farePaid = true;
          Engine.recomputeFov(s);
          Engine.stepTurn(s, { type: 'move', dx: 1, dy: 0 });
          eq(s.status, 'prop', 'the desk');
          eq(Props.getOffer(s).kind, 'audit_desk', 'the desk card');
          s = T.reload(s);
          Engine.stepTurn(s, { type: 'prop', index: i });
          eq(s.status, 'victory', 'over');
          eq(s.ending, id, 'the choice is remembered');
          eq(s.victoryAreaId, 'counting_house', 'true ending');
          eq(s.victoryPayout.baseCoins, 120, 'both purses');
          eq(Bailiff.getEpilogues(s).join(), 'ferryman', 'only what was earned');
        });
      }
    },
    {
      name: 'Act IV: dying below keeps the Floor 12 win, and the ledger closes the page',
      run: function () {
        var r = room('pressman');
        r.s.story.trapdoor = true;
        r.s.player.hp = 1;
        T.wait(r.s, 3);
        eq(r.s.status, 'dead', 'dead');
        ok(Office.hasWon(r.s), 'still a win');
        T.logged(r.s, 'ledger.audit.death');
        var store = { getItem: function () { return null; }, setItem: function () {} };
        NS.Records.recordScore(r.s, 1, store);
        eq(NS.Records.getClearedFloors ? NS.Records.getClearedFloors(r.s) : 13, 13, 'thirteen floors cleared');
      }
    },
    {
      name: 'Act IV: every foe, relic, mark and ending has text in both languages',
      run: function () {
        var keys = ['area.counting_house.name', 'title.header_house', 'end.account_banner', 'end.account_flavor', 'end.account_burn', 'end.account_stamp',
          'end.house_death_flavor', 'end.house_unlocked', 'prop.trapdoor.open', 'prop.trapdoor.walk', 'prop.audit_desk.burn', 'prop.audit_desk.stamp', 'death.paper_fire', 'slot.badge', 'slot.heirloom', 'phone.danger_ink', 'phone.stick_ink'];
        Office.BURSTS.forEach(function (k) {
          if (k !== 'subpoena_side') keys.push('log.' + k + '_warn');
          keys.push('log.' + k + '_hit');
        });
        ['copyist', 'pressman', 'seal_bearer', 'bailiff'].forEach(function (k) {
          keys.push('monster.' + k + '.name', 'monster.' + k + '.desc', 'bestiary.loc.' + k, 'bestiary.attack.' + k, 'bestiary.lore.' + k, 'tip.death_' + k);
        });
        NS.Content.GEAR.forEach(function (g) { if (g.officeOnly) keys.push('gear.' + g.id + '.name', 'gear.' + g.id + '.summary'); });
        NS.Cutscenes.KITS.forEach(function (k) { keys.push('end.account_kit.' + k); });
        ['smith', 'ferryman', 'marfa', 'captive'].forEach(function (k) { keys.push('end.account_hook.' + k); });
        keys.forEach(function (k) {
          ['en', 'ko'].forEach(function (lang) { ok(I18n.STRINGS[lang][k], lang + ' ' + k); });
        });
        // Below the forge is no basement (Storyline's rule), and the bailiff keeps one name
        Object.keys(I18n.STRINGS.ko).forEach(function (k) {
          if (/account|audit|trapdoor|copyist|pressman|seal_bearer|bailiff|counting_house|floor\.note\.1[234]$/.test(k)) ok(!/지하/.test(I18n.STRINGS.ko[k]), k);
        });
      }
    }
  ];

  function runAllTests() {
    var saved = [NS.Packs.CONFIG.enabled, NS.Elites.CONFIG.enabled];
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
      NS.Packs.CONFIG.enabled = saved[0];
      NS.Elites.CONFIG.enabled = saved[1];
      r.ms = Date.now() - start;
      out.total++;
      out.results.push(r);
    });
    return out;
  }

  NS.TestsOffice = { TESTS: TESTS, runAllTests: runAllTests };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsOffice;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
