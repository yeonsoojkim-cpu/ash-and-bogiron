(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Skills = NS.Skills || (req ? req('./skills.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Input = NS.Input || (req ? req('./input.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Tutorial = NS.Tutorial || (req ? req('./tutorial.js') : null);
  var Feel = NS.Feel || (req ? req('./feel.js') : null);
  var Sprites = NS.Sprites || (req ? req('./sprites.js') : null);
  if (req) {
    req('./sprite-data.js');
    req('./sprite-looks.js');
  }
  var Packs = NS.Packs || (req ? req('./packs.js') : null);
  var Hints = NS.Hints || (req ? req('./hints.js') : null);
  var Smith = NS.Smith || (req ? req('./smith.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  // Open 15x15 room, hunter in the middle facing right, no other monsters or items
  function arena(kit) {
    var s = Engine.createGame('skill-test', {
      unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
      kit: kit
    });
    eq(s.kit, kit, 'kit');
    var m = s.map;
    for (var y = 0; y < m.height; y++) {
      for (var x = 0; x < m.width; x++) {
        var inside = x > 0 && y > 0 && x < 15 && y < 15 && x < m.width - 1 && y < m.height - 1;
        m.tiles[MapGen.idx(x, y, m.width)] = inside ? MapGen.TILE.FLOOR : MapGen.TILE.WALL;
      }
    }
    m.monsters = [];
    m.items = [];
    s.player.x = 7;
    s.player.y = 7;
    s.player.facing = { dx: 1, dy: 0 };
    s.player.nextXp = 99999;
    Engine.recomputeFov(s);
    return s;
  }

  function put(s, kind, x, y, hp, extra) {
    var m = {
      id: 't' + s.map.monsters.length, kind: kind, name: kind, category: kind === 'drowned' ? 'cursed' : 'beast',
      x: x, y: y, hp: hp, maxHp: hp, atk: 3, speed: 100, energy: 0, xp: 5, awake: true, intangibleTurns: 0, size: 1, noFlee: true
    };
    for (var k in extra || {}) m[k] = extra[k];
    s.map.monsters.push(m);
    return m;
  }

  var Z = { type: 'skill' };

  var TESTS = [
    {
      name: 'Skills: Prisoner chain drags an enemy in, stops it for a turn, costs 3',
      run: function () {
        var s = arena('prisoner');
        var w = put(s, 'wolf', 11, 7, 60);
        var hp = s.player.hp;
        eq(Engine.stepTurn(s, Z).acted, true, 'acted');
        eq(w.x + ',' + w.y, '8,7', 'dragged next to hunter');
        eq(s.player.hp, hp, 'no bite this turn');
        ['en', 'ko'].forEach(function (l) {
          eq(I18n.t(l, 'canvas.skill_stun').indexOf('{'), -1, 'stun label');
        });
        eq(s.player.stamina, 7, 'cost and no regeneration');
        Engine.stepTurn(s, { type: 'wait' });
        eq(s.player.hp < hp, true, 'bites on the next turn');
      }
    },
    {
      name: 'Skills: Chain cancels an aimed shot; bosses are hit but not moved',
      run: function () {
        var s = arena('prisoner');
        var b = put(s, 'slinger', 11, 7, 60);
        b.aim = { monsterId: b.id, tiles: [{ x: 7, y: 7 }], dx: -1, dy: 0, fromX: 11, fromY: 7, kind: 'slinger_stone' };
        s.pendingAims.push(b.aim);
        Engine.stepTurn(s, Z);
        eq(s.pendingAims.length, 0, 'aim gone');
        eq(b.x, 8, 'dragged');
        var s2 = arena('prisoner');
        var boss = put(s2, 'boss', 10, 7, 90, { isBoss: true, category: 'cursed', energy: -500 });
        Engine.stepTurn(s2, Z);
        eq(boss.x, 10, 'boss stays');
        eq(boss.hp < 90, true, 'boss hurt');
      }
    },
    {
      name: 'Skills: Swordsman slash hits three tiles, pushes back, aims itself, costs 4',
      run: function () {
        var s = arena('swordsman');
        var ms = [put(s, 'wolf', 6, 6, 60), put(s, 'wolf', 6, 7, 60), put(s, 'wolf', 6, 8, 60)];
        ms.forEach(function (m) {
          m.energy = -500;
        });
        var res = Engine.stepTurn(s, Z);
        eq(s.player.facing.dx, -1, 'turned to the pack');
        eq(
          ms.map(function (m) {
            return m.x;
          }).join(),
          '5,5,5',
          'pushed back'
        );
        eq(60 - ms[1].hp, Math.round(Engine.getStats(s.player).meleeDamage * 0.9), '90% damage');
        eq(s.player.stamina, 6, 'cost');
        eq(res.events.filter(function (e) { return e.type === 'monster_hit'; }).length, 3, 'three hits');
      }
    },
    {
      name: 'Skills: Fire-keeper ring burns all around and leaves dry grass alone',
      run: function () {
        var s = arena('firekeeper');
        var ms = [put(s, 'wolf', 6, 6, 60), put(s, 'wolf', 8, 8, 60), put(s, 'wolf', 9, 7, 60)];
        ms.forEach(function (m) {
          m.energy = -500;
        });
        var res = Engine.stepTurn(s, Z);
        eq(ms[0].burnTurns, 2, 'burns: 1 turn, +1 from Emberborn');
        eq(ms[1].hp, 60 - Math.round(Engine.getStats(s.player).fireDamage * 0.6), 'fire damage');
        eq(ms[2].hp, 60, 'two tiles away is safe');
        eq(s.player.stamina, 6, '13 - 7');
        eq(res.events.some(function (e) { return e.type === Engine.EVENT_FIRE_AT; }), false, 'lights nothing');
      }
    },
    {
      name: 'Skills: Crossbowman fan fires three bolts without spending or dropping any',
      run: function () {
        var s = arena('crossbowman');
        var ms = [put(s, 'wolf', 10, 7, 60), put(s, 'wolf', 10, 5, 60), put(s, 'wolf', 10, 9, 60)];
        ms.forEach(function (m) {
          m.energy = -500;
        });
        Engine.stepTurn(s, Z);
        ms.forEach(function (m) {
          eq(m.hp < 60, true, m.id + ' hit');
        });
        eq([s.player.bolts, s.player.boltsFire, s.player.boltsBarbed].join(), '10,3,3', 'quiver untouched');
        eq(s.player.crossbowLoaded, true, 'crossbow stays loaded');
        eq(s.map.items.length, 0, 'no free bolts to pick up');
        // Works with an empty quiver and an empty crossbow, again and again, for stamina only
        s.player.crossbowLoaded = false;
        s.player.loadedBolt = null;
        s.player.bolts = s.player.boltsFire = s.player.boltsBarbed = 0;
        for (var i = 0; i < 5; i++) {
          var hp = ms[0].hp = 60;
          ms[0].energy = -500;
          s.player.stamina = 10;
          eq(Engine.stepTurn(s, Z).acted, true, 'no bolts needed');
          eq(ms[0].hp < hp, true, 'still hits');
          eq(s.player.stamina, 5, 'five stamina');
        }
        eq(s.player.bolts + s.map.items.length, 0, 'made no bolts');
      }
    },
    {
      name: 'Skills: nothing in reach or too tired costs no turn; kills give 2 stamina',
      run: function () {
        ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit) {
          var s = arena(kit);
          var sta = s.player.stamina;
          eq(Engine.stepTurn(s, Z).acted, false, kit + ' empty');
          eq(s.player.stamina + ',' + s.turns, sta + ',0', kit + ' free');
          put(s, 'wolf', 8, 7, 60);
          s.player.stamina = 2;
          eq(Engine.stepTurn(s, Z).acted, false, kit + ' tired');
        });
        var k = arena('prisoner');
        put(k, 'wolf', 8, 7, 1);
        k.player.stamina = 5;
        Engine.stepTurn(k, { type: 'move', dx: 1, dy: 0 });
        eq(k.player.stamina, 8, '5 + 2 for the kill + 1 for the turn');
      }
    },
    {
      name: 'Skills: Z key, saved runs, tutorial and both languages',
      run: function () {
        eq(Input.mapKeyEvent({ code: 'KeyZ', key: 'ㅋ' }, { screen: 'playing' }).action.type, 'skill', 'Z');
        var data = {};
        var store = {
          getItem: function (k) {
            return k in data ? data[k] : null;
          },
          setItem: function (k, v) {
            data[k] = String(v);
          }
        };
        var s = arena('swordsman');
        Save.saveGame(s, store);
        eq(Skills.getSkill(Save.loadGame(store)).id, 'slash', 'saved');
        var t = Tutorial.createTutorialState();
        eq(Tutorial.stepTurn(t, Z).acted, false, 'tutorial');
        ['chain', 'slash', 'ring', 'volley'].forEach(function (id) {
          ['skill.' + id + '.name', 'skill.' + id + '.desc', 'log.skill_' + id, 'hint.pill_skill_' + id].forEach(function (key) {
            eq(I18n.t('en', key) !== key && I18n.t('ko', key) !== key, true, key);
          });
        });
      }
    },
    {
      name: 'Packs: added to finished floors over 60 seeds without touching anything else',
      run: function () {
        function build(seed, floor, on, road, diff) {
          Packs.CONFIG.enabled = on;
          NS.Props.CONFIG.enabled = false; // the stages move some of the floor's monsters about
          var g = Engine.createGame(seed, { difficulty: diff });
          g.routes = { drowned_marsh: road, ash_forest: road };
          var m = Engine.buildFloorForState(g, floor);
          Packs.CONFIG.enabled = NS.Props.CONFIG.enabled = true;
          return { g: g, m: m };
        }
        var full = 0;
        var asked = 0;
        for (var s = 0; s < 60; s++) {
          [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].forEach(function (f) {
            var road = s % 2 ? 'risky' : 'safe';
            var diff = s % 5 === 0 ? 'easy' : 'normal';
            var off = build('pk' + s, f, false, road, diff);
            var on = build('pk' + s, f, true, road, diff);
            var n = off.m.monsters.length;
            eq(JSON.stringify(on.m.monsters.slice(0, n)), JSON.stringify(off.m.monsters), 'main monsters');
            eq(JSON.stringify(on.m.items), JSON.stringify(off.m.items), 'items');
            eq(JSON.stringify(Array.from(on.m.tiles)), JSON.stringify(Array.from(off.m.tiles)), 'tiles');
            eq(on.g.rng.getState(), off.g.rng.getState(), 'main random stream');
            var extra = on.m.monsters.slice(n);
            asked += Packs.countForFloor(on.g, Engine.getCurrentArea({ floor: f, areaIndex: f < 6 ? 0 : f < 10 ? 1 : 2 }).id, f) * 3;
            full += extra.length;
            if ([1, 2, 5, 9, 12].indexOf(f) !== -1) eq(extra.length, 0, 'no packs on F' + f);
            var seen = {};
            on.m.monsters.forEach(function (m) {
              MapGen.monsterBodyTiles(m).forEach(function (b) {
                eq(!seen[b.x + ',' + b.y], true, 'overlap F' + f);
                seen[b.x + ',' + b.y] = true;
              });
            });
            extra.forEach(function (m) {
              eq(m.pack && m.hp === m.maxHp && m.hp > 0, true, 'pack monster');
              eq(on.m.tiles[MapGen.idx(m.x, m.y, on.m.width)], MapGen.TILE.FLOOR, 'dry floor');
            });
          });
        }
        eq(full >= asked * 0.97, true, 'nearly every pack fits: ' + full + '/' + asked);
        var r = build('pkr', 7, true, 'risky');
        eq(r.m.monsters.filter(function (m) { return m.pack; }).length, 9, 'riskier road: three packs');
        eq(build('pkr', 7, true, 'safe', 'easy').m.monsters.filter(function (m) { return m.pack; }).length, 3, 'easy: one pack');
        r.g.map = r.m;
        r.g.floor = 7;
        r.g.areaIndex = 1;
        r.g.player.x = r.m.startPos.x;
        r.g.player.y = r.m.startPos.y;
        Engine.recomputeFov(r.g);
        var back = Save.deserializeState(JSON.stringify(Save.serializeState(r.g)));
        back = back.state || back;
        eq(back.map.monsters.filter(function (m) { return m.pack; }).length, 9, 'saved');
      }
    },
    {
      name: 'Packs: a kill gives back 2 health, never above the maximum; other kills do not',
      run: function () {
        function kill(hp, pack) {
          var s = arena('swordsman');
          var m = put(s, 'wolf', 8, 7, 1);
          m.pack = pack;
          s.player.hp = hp;
          Engine.recomputeFov(s);
          var ev = Engine.stepTurn(s, Z).events;
          return [s.player.hp - hp, ev.filter(function (e) { return e.type === 'heal'; }).length];
        }
        var max = arena('swordsman').player.maxHp;
        eq(kill(10, true).join(), '2,1', 'pack kill');
        eq(kill(max - 1, true).join(), '1,1', 'capped');
        eq(kill(max, true).join(), '0,0', 'full');
        eq(kill(10, false).join(), '0,0', 'normal kill');
        eq(Packs.healForKill({ routes: { ash_forest: 'risky' } }, 'ash_forest'), 4, 'risky road');
        eq(Packs.healForKill({ routes: { ash_forest: 'risky' } }, 'drowned_marsh'), 2, 'other area');
      }
    },
    {
      name: 'Shuffle the Packs: deck deals every kind before repeating, seeded, balanced across seeds, and normal bolts survive 1 of every 2',
      run: function () {
        // 1. Pack deck properties per area across 120 seeds
        Object.keys(Packs.CONFIG.kinds).forEach(function (areaId) {
          var kinds = Packs.CONFIG.kinds[areaId];
          var counts = {};
          kinds.forEach(function (k) { counts[k] = 0; });
          for (var s = 0; s < 120; s++) {
            var dealt = Packs.dealKinds('DECK-' + s, areaId, 0, kinds.length * 4);
            var again = Packs.dealKinds('DECK-' + s, areaId, 0, kinds.length * 4);
            eq(dealt.join(), again.join(), areaId + ' deterministic');
            for (var d = 0; d < 4; d++) {
              var slice = dealt.slice(d * kinds.length, (d + 1) * kinds.length);
              var seen = {};
              slice.forEach(function (k) {
                eq(!seen[k], true, areaId + ' deck ' + d + ' repeats ' + k);
                seen[k] = true;
                counts[k]++;
              });
              eq(Object.keys(seen).length, kinds.length, areaId + ' full deck');
            }
            for (var i = 1; i < dealt.length; i++) {
              eq(dealt[i] !== dealt[i - 1], true, areaId + ' no back-to-back repeat at ' + i);
            }
          }
          // Every kind appears the exact same number of times over full decks
          kinds.forEach(function (k) {
            eq(counts[k], 120 * 4, areaId + ' exact balanced average for ' + k);
          });
        });

        // 2. Multi-floor run: Bog Ruins F3+F4 are distinct; Drowned Marsh F6+F7+F8 cover all 3 kinds twice
        var g = Engine.createGame('DECK-RUN-1');
        var f3 = Engine.buildFloorForState(g, 3);
        var f4 = Engine.buildFloorForState(g, 4);
        var k3 = f3.monsters.filter(function (m) { return m.pack; })[0];
        var k4 = f4.monsters.filter(function (m) { return m.pack; })[0];
        eq(!!(k3 && k4 && k3.kind !== k4.kind), true, 'Bog Ruins F3 and F4 packs have different kinds');

        var f6 = Engine.buildFloorForState(g, 6);
        var f7 = Engine.buildFloorForState(g, 7);
        var f8 = Engine.buildFloorForState(g, 8);
        function packKindsOf(map) {
          var byPack = {};
          map.monsters.forEach(function (m) {
            if (!m.pack) return;
            var pid = m.id.split('_').slice(0, 3).join('_');
            byPack[pid] = m.kind;
          });
          return Object.keys(byPack).sort().map(function (k) { return byPack[k]; });
        }
        var marshKinds = packKindsOf(f6).concat(packKindsOf(f7), packKindsOf(f8));
        if (marshKinds.length === 6) {
          var firstThree = marshKinds.slice(0, 3).sort().join(',');
          var nextThree = marshKinds.slice(3, 6).sort().join(',');
          eq(firstThree, 'drowned,leech,wolf', 'Marsh first 3 packs cover every kind');
          eq(nextThree, 'drowned,leech,wolf', 'Marsh next 3 packs cover every kind');
        }

        // 3. Normal bolts: exactly 1 of every 2 survives, seeded, balanced 50/50 first-shot, survives save mid-pair
        var firstSurvivals = 0;
        for (var bs = 0; bs < 60; bs++) {
          var st = arena('prisoner');
          st.seed = 'BOLT-DECK-' + bs;
          st.rng = NS.RNG.createRng(st.seed);
          st.player.x = 2;
          st.player.y = 7;
          st.player.facing = { dx: 1, dy: 0 };
          var results = [];
          for (var shot = 0; shot < 12; shot++) {
            st.player.crossbowLoaded = true;
            st.player.loadedBolt = 'normal';
            st.map.items = [];
            Engine.stepTurn(st, { type: 'crossbow' });
            results.push(st.map.items.length > 0 ? 1 : 0);
          }
          if (results[0]) firstSurvivals++;
          for (var pair = 0; pair < 6; pair++) {
            eq(results[pair * 2] + results[pair * 2 + 1], 1, 'seed ' + bs + ' pair ' + pair + ' must have exact 1 survivor');
          }
          // Same seed gives identical sequence
          var st2 = arena('prisoner');
          st2.seed = 'BOLT-DECK-' + bs;
          st2.rng = NS.RNG.createRng(st2.seed);
          st2.player.x = 2;
          st2.player.y = 7;
          st2.player.facing = { dx: 1, dy: 0 };
          var results2 = [];
          for (var shot2 = 0; shot2 < 12; shot2++) {
            st2.player.crossbowLoaded = true;
            st2.player.loadedBolt = 'normal';
            st2.map.items = [];
            Engine.stepTurn(st2, { type: 'crossbow' });
            results2.push(st2.map.items.length > 0 ? 1 : 0);
          }
          eq(results2.join(), results.join(), 'normal bolt deck is deterministic for seed ' + bs);
        }
        eq(firstSurvivals >= 18 && firstSurvivals <= 42, true, 'first-shot split stays balanced around 50%: ' + firstSurvivals + '/60');

        // Mid-pair save/reload preserves the remaining card
        var sv = arena('prisoner');
        sv.player.x = 2;
        sv.player.y = 7;
        sv.player.facing = { dx: 1, dy: 0 };
        sv.player.crossbowLoaded = true;
        sv.player.loadedBolt = 'normal';
        sv.map.items = [];
        Engine.stepTurn(sv, { type: 'crossbow' });
        var shotOneSurvived = sv.map.items.length > 0 ? 1 : 0;
        var reloaded = Save.deserializeState(JSON.stringify(Save.serializeState(sv)));
        reloaded.player.crossbowLoaded = true;
        reloaded.player.loadedBolt = 'normal';
        reloaded.map.items = [];
        Engine.stepTurn(reloaded, { type: 'crossbow' });
        var shotTwoSurvived = reloaded.map.items.length > 0 ? 1 : 0;
        eq(shotOneSurvived + shotTwoSurvived, 1, 'mid-pair save/reload completes exact 1-of-2 pair');
      }
    },
    {
      name: 'Skill upgrades: one choice of two after each of the first two area bosses, kept in the save',
      run: function () {
        ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit) {
          var s = arena(kit);
          eq(Skills.getOffer(s), null, 'not while playing');
          eq(Skills.chooseUpgrade(s, 0).ok, false, 'refused while playing');
          s.status = 'village';
          s.village = { areaIndex: 0 };
          var first = Skills.getOffer(s);
          eq(first.tier + ':' + first.options.length, '0:2', 'first choice');
          eq(Skills.chooseUpgrade(s, 5).ok, false, 'no such card');
          eq(Skills.chooseUpgrade(s, 1).id, first.options[1].id, 'picked');
          eq(Skills.getOffer(s), null, 'only one in the first village');
          s.areaIndex = 1;
          eq(Skills.getOffer(s).tier, 1, 'second village');
          Skills.chooseUpgrade(s, 0);
          eq(Skills.getOffer(s), null, 'done');
          s.areaIndex = 0;
          var back = Save.deserializeState(JSON.stringify(Save.serializeState(s)));
          back = back.state || back;
          eq(back.skillUpgrades.join(), s.skillUpgrades.join(), 'saved');
          var plain = JSON.parse(JSON.stringify(Save.serializeState(s)));
          delete plain.skillUpgrades;
          var old = Save.deserializeState(JSON.stringify(plain));
          eq((old.state || old).skillUpgrades.length, 0, 'older saves still load');
          first.options.concat(Skills.UPGRADES[Skills.getSkill(s).id][1]).forEach(function (u) {
            ['en', 'ko'].forEach(function (lang) {
              ['name', 'desc'].forEach(function (part) {
                var key = 'skillup.' + u.id + '.' + part;
                eq(I18n.t(lang, key) !== key && I18n.t(lang, key).length > 1, true, lang + ' ' + key);
              });
            });
          });
        });
        eq(Skills.SKILLS.swordsman.damageMult, 0.9, 'the base skill is never changed');
      }
    },
    {
      name: 'Skill upgrades: every one of the sixteen does what its card says',
      run: function () {
        function go(kit, ups, setup) {
          var s = arena(kit);
          s.skillUpgrades = ups;
          s.player.maxHp = 100;
          s.player.hp = 50;
          var ms = setup(s);
          Engine.recomputeFov(s);
          var before = s.player.stamina;
          var r = Engine.stepTurn(s, Z);
          eq(r.acted, true, ups + ' used');
          return { s: s, ms: ms, spent: before - s.player.stamina, events: r.events };
        }
        function at(list, hp) {
          return function (s) {
            return list.map(function (p) { return put(s, 'bounty', p[0], p[1], hp || 200, { speed: 1 }); });
          };
        }
        function lost(m) { return m.maxHp - m.hp; }
        var r = go('prisoner', ['chain_two'], at([[10, 7], [12, 7]]));
        eq(r.ms.map(function (m) { return m.x; }).join(), '8,9', 'two dragged from five tiles');
        var weak = lost(go('prisoner', [], at([[10, 7]])).ms[0]);
        eq(lost(go('prisoner', ['chain_barbs'], at([[10, 7]])).ms[0]) > weak * 1.4, true, 'barbs');
        var e1 = go('prisoner', [], at([[10, 7]])).ms[0].energy;
        eq(go('prisoner', ['chain_stun'], at([[10, 7]])).ms[0].energy < e1, true, 'two turns');
        eq(go('prisoner', ['chain_free'], at([[10, 7]], 1)).spent <= 0, true, 'refund');
        eq(go('prisoner', ['chain_free'], at([[10, 7]])).spent, 3, 'no kill, no refund');

        var round = [[8, 7], [6, 7], [6, 6], [7, 8]];
        r = go('swordsman', ['slash_circle'], at(round));
        eq(r.ms.every(function (m) { return lost(m) > 0; }), true, 'all around');
        eq(r.ms[1].x + ',' + r.ms[2].x + ',' + r.ms[2].y, '5,5,5', 'pushed outward');
        weak = lost(go('swordsman', [], at([[8, 7]])).ms[0]);
        eq(lost(go('swordsman', ['slash_heavy'], at([[8, 7]])).ms[0]) > weak * 1.1, true, 'heavy');
        eq(go('swordsman', ['slash_stun'], at([[8, 7]])).ms[0].energy <= 0, true, 'stagger');
        eq(go('swordsman', ['slash_heal'], at([[8, 7], [8, 6]])).s.player.hp, 52, 'two hits, two health');

        eq(lost(go('firekeeper', ['ring_wide'], at([[9, 7], [9, 9], [8, 7]])).ms[1]) > 0, true, 'two tiles');
        r = go('firekeeper', ['ring_burn'], at([[8, 7]]));
        eq(r.ms[0].burnTurns, 3, 'burn: 2 turns, +1 from Emberborn');
        eq(go('firekeeper', [], at([[8, 7]])).spent - go('firekeeper', ['ring_cheap'], at([[8, 7]])).spent, 1, 'cheaper');
        eq(go('firekeeper', ['ring_push'], at([[8, 7]])).ms[0].x, 9, 'thrown back');

        r = go('crossbowman', ['volley_pierce'], at([[9, 7], [11, 7]]));
        eq(lost(r.ms[0]) > 0 && lost(r.ms[0]) === lost(r.ms[1]), true, 'pierced');
        eq(lost(go('crossbowman', [], at([[9, 7], [11, 7]])).ms[1]), 0, 'not without it');
        weak = lost(go('crossbowman', [], at([[9, 7]])).ms[0]);
        eq(lost(go('crossbowman', ['volley_heavy'], at([[9, 7]])).ms[0]) > weak * 1.15, true, 'heavier');
        eq(go('crossbowman', ['volley_pin'], at([[9, 7]])).ms[0].pinnedTurns > 0, true, 'pinned');
        eq(go('crossbowman', [], at([[9, 7]])).spent - go('crossbowman', ['volley_thrift'], at([[9, 7]])).spent, 1, 'light trigger');
      }
    },
    {
      name: 'Skill upgrades: bosses are hit but never stopped, pinned or moved; walls stop the wide ring',
      run: function () {
        [['prisoner', ['chain_two', 'chain_stun']], ['swordsman', ['slash_circle', 'slash_stun']], ['firekeeper', ['ring_wide', 'ring_push']], ['crossbowman', ['volley_pierce', 'volley_pin']]].forEach(function (c) {
          var s = arena(c[0]);
          s.skillUpgrades = c[1];
          var b = put(s, 'boss', 8, 7, 500, { isBoss: true, bossIndex: 0, size: 2, phase: 1, speed: 1 });
          Engine.recomputeFov(s);
          eq(Engine.stepTurn(s, Z).acted, true, c[0]);
          eq(b.hp < 500, true, c[0] + ' hurts');
          eq(b.x + ',' + b.y + ',' + !(b.pinnedTurns > 0) + ',' + (b.energy >= 0), '8,7,true,true', c[0] + ' boss unmoved');
        });
        var f = arena('firekeeper');
        f.skillUpgrades = ['ring_wide'];
        for (var y = 5; y <= 9; y++) f.map.tiles[MapGen.idx(8, y, f.map.width)] = MapGen.TILE.WALL;
        put(f, 'wolf', 9, 7, 50);
        Engine.recomputeFov(f);
        eq(Engine.stepTurn(f, Z).acted, false, 'nothing through a wall');
      }
    },
    {
      name: 'Hit feedback: bigger turns shake more, streaks count and end, the clock always catches up',
      run: function () {
        var die = { type: 'monster_die' };
        var one = Feel.forTurn([die], 42);
        var two = Feel.forTurn([die, die], 42);
        var boss = Feel.forTurn([{ type: 'monster_die', isBoss: true }], 42);
        eq(Feel.forTurn([], 42).mag + Feel.forTurn([{ type: 'monster_hit' }], 42).freezeMs, 0, 'quiet turn');
        eq(one.mag < two.mag && two.mag < boss.mag && boss.freezeMs <= 170, true, 'order');
        eq(Feel.forTurn([{ type: 'player_hit', amount: 12 }], 42).mag > Feel.forTurn([{ type: 'player_hit', amount: 6 }], 42).mag, true, 'hurt');
        eq(Feel.forTurn([{ type: 'monster_die', countKill: false }], 42).mag, 0, 'an ash pile is not a kill');
        var st = Feel.nextStreak(null, [die], 10);
        st = Feel.nextStreak(st, [], 12);
        st = Feel.nextStreak(st, [die, die], 13);
        eq(st.count, 3, 'streak');
        eq(Feel.nextStreak(st, [die], 17).count, 1, 'ended');
        eq(Feel.nextStreak(st, [die], 2).count, 1, 'new run');
        var c = Feel.createClock();
        eq(c.read(1000), 1000, 'runs');
        c.freeze(1000, 50, 100);
        eq([c.read(1040), c.read(1100), c.read(1149), c.read(1150), c.read(1250)].join(), '1040,1050,1050,1050,1150', 'stops and goes on');
        c.freeze(1300, 50, 100);
        c.freeze(1360, 50, 100);
        eq(c.read(1500), 1300, 'freezes never pile up');
      }
    },
    {
      name: 'Class looks: every class has its own body, hands and fitted gear from all three sides',
      run: function () {
        var data = NS.SpriteData;
        var have = function (n) { return !!data.sprites[n]; };
        var gear = ['boarhide_vest', 'whetstone_gloves', 'bog_boots', 'waders', 'salt_charm', 'bog_lantern', 'silver_medallion', 'beaked_mask', 'ash_cloak'];
        eq(Sprites.getHunterLook('prisoner') + Sprites.getHunterLook(undefined) + Sprites.getHunterLook('toString'), 'hunterhunterhunter', 'prisoner by default');
        ['swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit) {
          var look = Sprites.getHunterLook(kit);
          [[1, 0, ''], [0, 1, '_down'], [0, -1, '_up']].forEach(function (d) {
            var pose = Sprites.selectHunterPose({ dx: d[0], dy: d[1] }, gear, have, look);
            eq(pose.spriteName, look + d[2], kit + ' body');
            var layers = pose.overlays.beforeSword.concat(pose.overlays.afterSword);
            eq(layers.length, d[2] === '_up' ? 8 : 9, kit + d[2] + ' layers');
            layers.forEach(function (n) {
              var a = data.sprites[n];
              var b = data.sprites[pose.spriteName];
              eq([a.w, a.h, a.footX, a.footY].join(), [b.w, b.h, b.footX, b.footY].join(), n + ' lines up');
            });
            var hands = Sprites.getHunterHands(pose.resolvedDir, data.sprites[pose.spriteName], data, look);
            eq(hands.front.x > hands.back.x && hands.front.x <= data.sprites[pose.spriteName].w, true, 'hands');
          });
          eq(Sprites.selectHunterPose({ dx: 1, dy: 0 }, [], function (n) { return n === 'hunter'; }, look).spriteName, 'hunter', 'stand-in while loading');
        });
      }
    },
    {
      name: 'Grip: every class has a closed fist that sits on the sword hand, steel when gauntlets are worn',
      run: function () {
        var data = NS.SpriteData;
        var have = function (n) { return !!data.sprites[n]; };
        ['hunter', 'swordsman', 'firekeeper', 'rogue'].forEach(function (look) {
          [[1, 0], [0, 1], [0, -1]].forEach(function (d) {
            [[], ['whetstone_gloves']].forEach(function (gear) {
              var pose = Sprites.selectHunterPose({ dx: d[0], dy: d[1] }, gear, have, look);
              var fist = Sprites.selectFistSprite(pose.look, pose.overlays.afterSword, have);
              eq(fist, gear.length ? 'fist_steel' : 'fist_' + look, 'fist');
              var body = data.sprites[pose.spriteName];
              var hand = Sprites.getHunterHands(pose.resolvedDir, body, data, look).front;
              eq(hand.x > body.footX && hand.x < body.w && hand.y > body.h * 0.55 && hand.y < body.h * 0.7, true, look + ' hand');
              var f = data.sprites[fist];
              eq(Math.abs(f.w / 2 - f.footX) < 4 && Math.abs(f.h / 2 - f.footY) < 4, true, 'handle runs through the fist');
            });
          });
        });
        eq(Sprites.selectFistSprite('rogue', [], function () { return false; }), null, 'nothing while loading');
      }
    },
    {
      name: 'Boss guide: following its four steps really cools the smith',
      run: function () {
        var s = Engine.createGame('guide', { unlocked: ['kit_firekeeper'], kit: 'firekeeper' });
        s.floor = 12;
        s.areaIndex = 2;
        s.map = Engine.buildFloorForState(s, 12);
        var boss = s.map.monsters[0];
        var tr = s.map.troughs[0];
        s.player.hp = s.player.maxHp = 500;
        s.player.x = s.map.startPos.x;
        s.player.y = s.map.startPos.y;
        boss.awake = true;
        Engine.recomputeFov(s);
        eq(Hints.getSmithGuide(s).step, 1, 'far from water');
        // Step 1: a free tile beside the trough with room to walk away sideways
        var W = s.map.width;
        var spot = null;
        var free = function (x, y) {
          return s.map.tiles[MapGen.idx(x, y, W)] === MapGen.TILE.FLOOR && !Engine.monsterAt(s, x, y);
        };
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          var x = tr.x + d[0];
          var y = tr.y + d[1];
          if (!spot && free(x, y) && free(x + d[0], y + d[1]) && free(x + 2 * d[0], y + 2 * d[1])) {
            spot = { x: x, y: y, d: d };
          }
        });
        s.player.x = spot.x;
        s.player.y = spot.y;
        boss.x = spot.x + (spot.d[0] ? 0 : 2);
        boss.y = spot.y + (spot.d[0] ? 2 : 0);
        Engine.recomputeFov(s);
        eq(Hints.getSmithGuide(s).step, 2, 'beside water');
        for (var i = 0; i < 12 && Hints.getSmithGuide(s).step === 2; i++) Engine.stepTurn(s, { type: 'wait' });
        eq(Hints.getSmithGuide(s).step, 3, 'he marked the ground');
        for (var k = 0; k < 3 && Hints.getSmithGuide(s).step === 3; k++) {
          Engine.stepTurn(s, { type: 'move', dx: spot.d[0], dy: spot.d[1] });
        }
        var g = Hints.getSmithGuide(s);
        eq(g.step, 4, 'cooled');
        eq(Smith.isSmithCooled(boss), true, 'really cooled');
        eq(g.cooledTurns > 0, true, 'turns left');
        boss.hp = 0;
        eq(Hints.getSmithGuide(s), null, 'gone with the boss');
      }
    },
    {
      name: 'Skills: Fire Ring is refused, free of charge, when nothing around can burn',
      run: function () {
        var s = arena('firekeeper');
        put(s, 'hound', 8, 7, 60);
        eq(Engine.stepTurn(s, Z).acted, false, 'only a hound');
        eq(s.player.stamina, 13, 'free');
        put(s, 'wolf', 6, 7, 60);
        eq(Engine.stepTurn(s, Z).acted, true, 'a wolf too');
      }
    },
    {
      name: 'Skills: 80 random fights per class never stack monsters or break numbers',
      run: function () {
        ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit) {
          for (var g = 0; g < 80; g++) {
            var s = Engine.createGame('sk' + g, {
              unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'], kit: kit
            });
            if (g % 3) {
              s.floor = g % 3 === 1 ? 6 + (g % 4) : 10 + (g % 3);
              s.areaIndex = g % 3 === 1 ? 1 : 2;
              s.map = Engine.buildFloorForState(s, s.floor);
              s.player.x = s.map.startPos.x;
              s.player.y = s.map.startPos.y;
              s.player.hp = s.player.maxHp = 300;
              Engine.recomputeFov(s);
            }
            for (var i = 0; i < 60; i++) {
              if (s.status === 'levelup') Engine.choosePerk(s, 0);
              if (s.status !== 'playing') break;
              if (i % 4 === 0) s.player.stamina = s.player.maxStamina;
              var r = Engine.stepTurn(s, Z);
              if (!r.acted) {
                var d = [[1, 0], [-1, 0], [0, 1], [0, -1]][(i * 7 + g) % 4];
                if (!s.player.crossbowLoaded && i % 2) Engine.stepTurn(s, { type: 'crossbow' });
                else Engine.stepTurn(s, { type: 'move', dx: d[0], dy: d[1] });
              }
              var seen = {};
              s.map.monsters.forEach(function (m) {
                if (m.hp <= 0) return;
                var key = m.x + ',' + m.y;
                eq(!seen[key] && !(m.x === s.player.x && m.y === s.player.y), true, kit + ' stacked ' + key);
                seen[key] = true;
                eq(isFinite(m.energy) && isFinite(m.hp), true, 'numbers');
              });
              eq(s.player.stamina >= 0 && s.player.stamina <= s.player.maxStamina && s.player.bolts >= 0, true, 'limits');
            }
          }
        });
      }
    }
  ];

  function runAllTests() {
    var results = TESTS.map(function (t) {
      var t0 = Date.now();
      try {
        t.run();
        return { name: t.name, ok: true, ms: Date.now() - t0 };
      } catch (err) {
        return { name: t.name, ok: false, ms: Date.now() - t0, error: String((err && err.message) || err) };
      }
    });
    var passed = results.filter(function (r) {
      return r.ok;
    }).length;
    return { total: results.length, passed: passed, failed: results.length - passed, results: results };
  }

  NS.TestsSkills = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsSkills;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
