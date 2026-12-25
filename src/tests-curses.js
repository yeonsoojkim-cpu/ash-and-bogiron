(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Storage = NS.Storage || (req ? req('./storage.js') : null);
  var Records = NS.Records || (req ? req('./records.js') : null);
  var Curses = NS.Curses || (req ? req('./curses.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Village = NS.Village || (req ? req('./village.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Progress = NS.Progress || (req ? req('./progress.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);

  var ALL = ['blood_moon', 'thin_air', 'cursed_packs', 'iron_price'];

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function near(a, b, msg) {
    if (!(Math.abs(a - b) < 1e-9)) throw new Error((msg || '') + ': expected ' + b + ', got ' + a);
  }

  function makeStore() {
    var data = {};
    return {
      data: data,
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; }
    };
  }

  function makeBoss() {
    return { isBoss: true, hp: 66, maxHp: 66, atk: 9 };
  }

  // Every rule a curse can change, as one comparable line
  function rules(state) {
    var b = Curses.applyBossCurse(makeBoss(), state);
    return [
      b.maxHp, b.hp, b.atk, Curses.getBossPhaseThreshold(state),
      Curses.getStaminaRegen(state, false), Curses.getStaminaRegen(state, true),
      Curses.getPackLeaderCount(state), Curses.getShopPrice(30, state)
    ].join();
  }

  var PLAIN = '66,66,9,0.5,1,2,0,30';


  // A real run on an emptied floor 1 room, hunter in the open
  function arena(kit, opts) {
    var s = Engine.createGame('ARENA', Object.assign({
      unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
      kit: kit || 'prisoner'
    }, opts));
    s.map.monsters = [];
    s.map.items = [];
    for (var y = 1; y < s.map.height - 1; y++) {
      for (var x = 1; x < s.map.width - 1; x++) s.map.tiles[y * s.map.width + x] = MapGen.TILE.FLOOR;
    }
    s.player.x = 8;
    s.player.y = 8;
    s.player.hp = s.player.maxHp = 200;
    Engine.recomputeFov(s);
    return s;
  }

  function put(s, kind, x, y, extra) {
    var m = Object.assign(MapGen.makeMonster(kind, 'it_' + s.map.monsters.length, x, y, 1), { hp: 90, maxHp: 90, awake: true, energy: -900 }, extra);
    s.map.monsters.push(m);
    return m;
  }

  var HIT = { type: 'move', dx: 1, dy: 0 };
  var WAIT = { type: 'wait' };

  var TESTS = [
    {
      name: 'In play: Blood Moon strengthens all three bosses and starts phase two at 60%',
      run: function () {
        [5, 9, 12].forEach(function (floor) {
          function boss(curses) {
            var s = Engine.createGame('MOON', { curses: curses });
            s.floor = floor;
            s.areaIndex = floor === 5 ? 0 : floor === 9 ? 1 : 2;
            s.map = Engine.buildFloorForState(s, floor);
            var b = s.map.monsters.filter(function (m) { return m.isBoss; })[0];
            return { s: s, b: b };
          }
          var plain = boss([]).b;
          var cursed = boss(['blood_moon']);
          eq(cursed.b.maxHp, plain.maxHp + Math.round(plain.maxHp * 0.2), floor + ' health');
          eq(cursed.b.hp, cursed.b.maxHp, floor + ' full');
          eq(cursed.b.atk, plain.atk + 1, floor + ' attack');
          [['blood_moon'], []].forEach(function (list) {
            var x = boss(list);
            x.s.player.x = x.b.x - 1;
            x.s.player.y = x.b.y;
            x.s.player.hp = x.s.player.maxHp = 500;
            x.b.hp = Math.floor(x.b.maxHp * 0.6) + 1;
            Engine.recomputeFov(x.s);
            Engine.stepTurn(x.s, HIT);
            eq(x.b.phase, list.length ? 2 : 1, floor + ' phase ' + list);
            var back = Save.deserializeState(JSON.stringify(Save.serializeState(x.s)));
            eq(back.curses.join(), list.join(), 'curses saved');
            eq(!!back.map.monsters.filter(function (m) { return m.isBoss; })[0].bloodMoonApplied, list.length > 0, 'boss mark saved');
          });
        });
      }
    },
    {
      name: 'In play: Thin Air halves regeneration, wait base is 1, and Hearthblood still adds +1 on wait',
      run: function () {
        function gained(curses, action, turns, perks) {
          var s = arena('prisoner', { curses: curses });
          s.player.stamina = 0;
          s.player.perks = perks || [];
          for (var i = 0; i < turns; i++) Engine.stepTurn(s, typeof action === 'function' ? action(i) : action);
          return s.player.stamina;
        }
        var walk = function (i) { return { type: 'move', dx: i % 2 ? -1 : 1, dy: 0 }; };
        eq(gained([], walk, 4), 4, 'normal');
        eq(gained(['thin_air'], walk, 4), 2, 'thin air');
        eq(gained([], WAIT, 1), 2, 'normal wait');
        eq(gained(['thin_air'], WAIT, 1), 1, 'thin air wait');
        eq(gained(['thin_air'], WAIT, 1, ['hearthblood']), 2, 'hearthblood still adds +1 on wait');
        eq(gained([], WAIT, 1, ['hearthblood']), 3, 'normal wait with hearthblood');
      }
    },
    {
      name: 'In play: Iron Price is what the shop shows and takes; the inn stays free',
      run: function () {
        var s = arena('prisoner', { curses: ['iron_price'] });
        s.status = 'village';
        s.village = { areaIndex: 0 };
        s.player.coins = 47;
        eq(Village.canBuyItem(s, 'steel_edge').reason, 'no_coins', '47 is short of 48');
        s.player.coins = 48;
        eq(Village.canBuyItem(s, 'steel_edge').price, 48, 'shown');
        eq(Village.buyShopItem(s, 'steel_edge').ok, true, 'bought');
        eq(s.player.coins, 0, 'taken');
        s.player.hp = 10;
        Village.getShopItemsForPlace(s, 'inn').forEach(function (e) {
          eq(e.price, e.item.price || 0, 'inn');
        });
      }
    },
    {
      name: 'In play: scores and merit grow with curses, stay put without, and survive the table',
      run: function () {
        function end(curses) {
          var store = makeStore();
          var s = Engine.createGame('END', { curses: curses });
          s.floor = 5;
          s.kills = 10;
          s.bossesSlain = 1;
          s.turns = 300;
          s.status = 'dead';
          var merit = Progress.awardRunMerit(s, store);
          Records.recordScore(s, 1, store);
          return { merit: merit, row: Records.loadScores(store).single[0] };
        }
        var plain = end([]);
        var cursed = end(ALL);
        eq(plain.merit.earned, 110, 'plain merit');
        eq(plain.merit.breakdown.cursePoints, 0, 'no curse points');
        eq(cursed.merit.earned, 198, '+80%');
        eq(cursed.merit.breakdown.cursePoints, 88, 'curse points');
        eq(plain.row.score, Records.computeScore(4, 300), 'plain score');
        eq('curses' in plain.row, false, 'plain row unchanged');
        eq(cursed.row.score, Math.round(plain.row.score * 1.6), '+60%');
        eq(cursed.row.curses.length, 4, 'row keeps its curses');
      }
    },
    {
      name: 'In play: random runs with every curse on every floor and class never break, saving as they go',
      run: function () {
        var acts = [HIT, { type: 'move', dx: -1, dy: 0 }, { type: 'move', dx: 0, dy: 1 }, { type: 'move', dx: 0, dy: -1 }, WAIT, { type: 'fire' }, { type: 'skill' }, { type: 'crossbow' }, { type: 'oil' }];
        ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'].forEach(function (kit, k) {
          for (var floor = 1; floor <= 12; floor++) {
            var s = Engine.createGame('CR-' + kit + floor, { unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'], kit: kit, curses: ALL });
            s.floor = floor;
            s.areaIndex = floor < 6 ? 0 : floor < 10 ? 1 : 2;
            s.routes = { ash_forest: 'risky' };
            s.map = Engine.buildFloorForState(s, floor);
            s.player.x = s.map.startPos.x;
            s.player.y = s.map.startPos.y;
            s.player.hp = s.player.maxHp = 400;
            Engine.recomputeFov(s);
            Engine.enterFloor(s);
            eq(s.status, floor === 10 ? 'shrine2' : 'playing', 'arrival on floor ' + floor);
            for (var i = 0; i < 120; i++) {
              if (s.status === 'shrine2') Engine.chooseShrine2(s, k % 3);
              else if (s.status === 'levelup') Engine.choosePerk(s, 0);
              else if (s.status !== 'playing') break;
              else Engine.stepTurn(s, acts[(i * 7 + floor + k + (i >> 3)) % acts.length]);
              if (i % 40 === 0 && s.status !== 'dead') {
                // Loading may fill in defaults once; after that nothing may change
                var once = JSON.stringify(Save.serializeState(Save.deserializeState(JSON.stringify(Save.serializeState(s)))));
                eq(JSON.stringify(Save.serializeState(Save.deserializeState(once))) === once, true, kit + ' save on floor ' + floor);
                s = Save.deserializeState(once);
              }
              eq(isFinite(s.player.hp) && isFinite(s.player.stamina) && s.player.stamina >= 0, true, 'numbers');
            }
          }
        });
      }
    },
    {
      name: 'Narrative: curse omens log once on Floor 1 for single or multiple curses, and never when uncursed',
      run: function () {
        var plain = Engine.createGame('OMEN-0');
        eq(plain.log.filter(function (l) { return /^log\.curse_omen_/.test(l.key); }).length, 0, 'no omen without curses');

        ALL.forEach(function (id) {
          var s = Engine.createGame('OMEN-' + id, { curses: [id] });
          var omens = s.log.filter(function (l) { return /^log\.curse_omen_/.test(l.key); });
          eq(omens.length, 1, 'exactly one omen for ' + id);
          eq(omens[0].key, 'log.curse_omen_one', 'single omen key');
          ['en', 'ko'].forEach(function (lang) {
            var line = I18n.resolveLogEntry(lang, omens[0]);
            eq(line.indexOf('{'), -1, lang + ' resolved ' + id);
            eq(line.indexOf(I18n.t(lang, 'curse.' + id + '.omen')) !== -1, true, lang + ' includes omen ' + id);
          });
        });

        var multi = Engine.createGame('OMEN-ALL', { curses: ALL });
        var mOmens = multi.log.filter(function (l) { return /^log\.curse_omen_/.test(l.key); });
        eq(mOmens.length, 1, 'no log spam with 4 curses');
        eq(mOmens[0].key, 'log.curse_omen_many', 'multi omen key');
        var loaded = Save.deserializeState(JSON.stringify(Save.serializeState(multi)));
        var loadedOmen = loaded.log.filter(function (l) { return l.key === 'log.curse_omen_many'; })[0];
        ['en', 'ko'].forEach(function (lang) {
          var line = I18n.resolveLogEntry(lang, loadedOmen);
          eq(line.indexOf('{'), -1, lang + ' multi resolved');
          ALL.forEach(function (id) {
            eq(line.indexOf(I18n.t(lang, 'curse.' + id + '.name')) !== -1, true, lang + ' lists ' + id);
          });
        });
      }
    },
    {
      name: 'Narrative: class-reactive beats at First Village, Floor 12 Shackle Smith, and Final Victory plus village bridges',
      run: function () {
        var kits = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];
        ['en', 'ko'].forEach(function (lang) {
          var seenVillage = {};
          var seenSmith = {};
          var seenWin = {};
          kits.forEach(function (kit) {
            var vLine = I18n.t(lang, 'village.kit.' + kit);
            var sLine = I18n.t(lang, 'log.smith_intro.' + kit);
            var wLine = I18n.t(lang, 'end.victory_forest_kit.' + kit);
            eq(vLine !== 'village.kit.' + kit && !seenVillage[vLine], true, lang + ' unique village ' + kit);
            eq(sLine !== 'log.smith_intro.' + kit && !seenSmith[sLine], true, lang + ' unique smith ' + kit);
            eq(wLine !== 'end.victory_forest_kit.' + kit && !seenWin[wLine], true, lang + ' unique victory ' + kit);
            seenVillage[vLine] = seenSmith[sLine] = seenWin[wLine] = true;
          });
          // All 5 contract extra gift acknowledgements resolve cleanly
          var seenGift = {};
          for (var gi = 0; gi < 5; gi++) {
            var emp = I18n.t(lang, 'contract.employer.0');
            var gLine = I18n.t(lang, 'village.gift_note.' + gi, { employer: emp });
            eq(gLine.indexOf('{'), -1, lang + ' gift_note ' + gi);
            eq(gLine.indexOf(emp) !== -1 && !seenGift[gLine], true, lang + ' unique gift_note ' + gi);
            seenGift[gLine] = true;
          }
          // Second village bridges directly to the dated wanted poster
          var farSub = I18n.t(lang, 'village.far_landing_subtitle');
          if (lang === 'en') {
            eq(/poster/i.test(farSub) && /day before you escaped/i.test(farSub), true, 'EN far landing bridge');
          } else {
            eq(farSub.indexOf('수배서') !== -1 && farSub.indexOf('전날') !== -1, true, 'KO far landing bridge');
          }
        });

        // Floor 12 enterFloor no longer logs log.smith_intro.* (one greeting in cutscene.act4_forge.smith.*)
        kits.forEach(function (kit) {
          var s = Engine.createGame('F12-' + kit, {
            unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
            kit: kit
          });
          s.floor = 12;
          s.areaIndex = 2;
          s.map = Engine.buildFloorForState(s, 12);
          Engine.enterFloor(s);
          Engine.enterFloor(s);
          var intros = s.log.filter(function (l) { return /^log\.smith_intro\./.test(l.key); });
          eq(intros.length, 0, kit + ' no separate smith intro log on floor 12');
        });

        // log.contract_accepted resolves {boss} in EN and KO, and v24 saves without bossIndex backfill cleanly
        var run = Engine.createGame('STORY-CONTRACT');
        var accepted = run.log.filter(function (l) { return l.key === 'log.contract_accepted'; })[0];
        eq(typeof accepted.params.bossIndex, 'number', 'contract_accepted carries bossIndex');
        ['en', 'ko'].forEach(function (lang) {
          var line = I18n.resolveLogEntry(lang, accepted);
          eq(line.indexOf('{'), -1, lang + ' contract_accepted resolved: ' + line);
          eq(I18n.t(lang, 'log.boss_defeated_after').indexOf('log.'), -1, lang + ' floor 5 after line');
          eq(I18n.t(lang, 'log.smith_phase2').indexOf('{'), -1, lang + ' smith halfway line');
          eq(I18n.t(lang, 'end.victory_forest_flavor').indexOf('end.'), -1, lang + ' ending line');
        });
        // Korean bailiff wording is consistently 집행관
        eq(I18n.t('ko', 'contract.boss.2'), '이끼뿔 집행관', 'KO boss 2 uses 집행관');
        eq(I18n.t('ko', 'cutscene.intro.firekeeper.before.1').indexOf('집행관') !== -1, true, 'KO firekeeper before.1 uses 집행관');
        eq(I18n.t('ko', 'cutscene.intro.firekeeper.before.1').indexOf('포졸'), -1, 'KO firekeeper before.1 drops 포졸');
        // v24 save without bossIndex on log.contract_accepted still loads and resolves {boss}
        var rawSave = JSON.parse(JSON.stringify(Save.serializeState(run)));
        rawSave.log.forEach(function (le) { if (le.key === 'log.contract_accepted') delete le.params.bossIndex; });
        var loadedV24 = Save.deserializeState(JSON.stringify(rawSave));
        eq(loadedV24 !== null, true, 'v24 save deserializes');
        var loadedAccepted = loadedV24.log.filter(function (l) { return l.key === 'log.contract_accepted'; })[0];
        eq(I18n.resolveLogEntry('en', loadedAccepted).indexOf('{'), -1, 'v24 save EN contract_accepted resolves');
        eq(I18n.resolveLogEntry('ko', loadedAccepted).indexOf('{'), -1, 'v24 save KO contract_accepted resolves');
      }
    },
    {
      name: 'Text: both languages have the same keys and placeholders, and the new Korean has no English',
      run: function () {
        var en = I18n.STRINGS.en;
        var ko = I18n.STRINGS.ko;
        eq(Object.keys(ko).sort().join(), Object.keys(en).sort().join(), 'keys');
        Object.keys(en).filter(function (k) {
          return /^(passive|curse|elite|shrine2|log\.(elite|shrine2|risky|curse_omen|smith_intro|cistern_|wet_blocks_fire|charcoal_ward_stamina)|title\.(curse|kit_passive)|hud\.pill_(curses|elite|braced|last_ditch|soaked|tongs_swap)|end\.(curse|merit_curse|victory_forest_kit)|scores\.curse|route\.eff_forest|help\.rule_(passives|elites|curses|shrine2|cistern)|village\.(kit|gift_note|far_landing_subtitle)|gear\.(quenched_tongs|charcoal_ward)|slot\.(tool|ward)|canvas\.soaked)/.test(k);
        }).forEach(function (k) {
          eq(I18n.extractPlaceholders(ko[k]).join(), I18n.extractPlaceholders(en[k]).join(), k);
          eq(ko[k].replace(/\{[^}]*\}/g, '').match(/[A-Za-z]{2,}/), null, k);
        });
        eq(I18n.resolveLogEntry('en', { key: 'log.shrine2_pact_skill', params: { tox: 35, skillUpId: 'chain_two' } }).indexOf('{'), -1, 'skill name filled in');
        eq(I18n.resolveLogEntry('ko', { key: 'log.elite_coins', params: { eliteId: 'armored', coins: 4 } }).indexOf('{'), -1, 'elite name filled in');
      }
    },
    {
      name: 'Curses: four curses with unique ids and text',
      run: function () {
        eq(Curses.CURSES.map(function (c) { return c.id; }).join(), ALL.join(), 'ids');
        Curses.CURSES.forEach(function (c) {
          eq(!!(c.name && c.desc && c.omen), true, 'text ' + c.id);
          eq(Curses.getCurseById(c.id), c, 'lookup ' + c.id);
        });
        eq(Curses.getCurseById('nope'), null, 'unknown');
      }
    },
    {
      name: 'Curses: missing, empty or broken state.curses changes nothing',
      run: function () {
        var states = [undefined, null, {}, { curses: null }, { curses: [] }, { curses: 'iron_price' },
          { curses: { iron_price: true } }, { curses: ['nope', 3, null, '__proto__'] }];
        states.forEach(function (s, i) {
          eq(Curses.getActiveCurses(s).length, 0, 'active ' + i);
          eq(Curses.hasCurse(s, 'blood_moon'), false, 'has ' + i);
          eq(rules(s), PLAIN, 'rules ' + i);
          eq(Curses.getScoreMultiplier(s), 1, 'score ' + i);
          eq(Curses.getMeritMultiplier(s), 1, 'merit ' + i);
        });
        eq(Curses.getStaminaRegen({ turns: 3 }, false), 1, 'odd turn');
        var boss = makeBoss();
        Curses.applyBossCurse(boss, {});
        eq('bloodMoonApplied' in boss, false, 'boss untouched');
        eq(Curses.applyBossCurse(null, { curses: ALL }), null, 'no boss');
      }
    },
    {
      name: 'Curses: each one alone changes only its own rules',
      run: function () {
        var want = {
          blood_moon: '79,79,10,0.6,1,2,0,30',
          thin_air: '66,66,9,0.5,0,1,0,30',
          cursed_packs: '66,66,9,0.5,1,2,1,30',
          iron_price: '66,66,9,0.5,1,2,0,41'
        };
        ALL.forEach(function (id) {
          eq(rules({ curses: [id], turns: 1 }), want[id], id);
        });
      }
    },
    {
      name: 'Curses: all four stack',
      run: function () {
        var s = { curses: ALL.slice(), turns: 1 };
        eq(rules(s), '79,79,10,0.6,0,1,1,41', 'rules');
        eq(s.curses.join(), ALL.join(), 'state not changed');
      }
    },
    {
      name: 'Curses: score and merit multipliers grow per curse and ignore repeats',
      run: function () {
        var score = [1, 1.15, 1.3, 1.45, 1.6];
        var merit = [1, 1.2, 1.4, 1.6, 1.8];
        for (var n = 0; n <= 4; n++) {
          var s = { curses: ALL.slice(0, n) };
          near(Curses.getScoreMultiplier(s), score[n], 'score ' + n);
          near(Curses.getMeritMultiplier(s), merit[n], 'merit ' + n);
        }
        var twice = { curses: ['thin_air', 'thin_air', 'nope'] };
        eq(Curses.getActiveCurses(twice).join(), 'thin_air', 'active');
        near(Curses.getScoreMultiplier(twice), 1.15, 'repeat score');
        near(Curses.getMeritMultiplier(twice), 1.2, 'repeat merit');
      }
    },
    {
      name: 'Blood Moon: the boss is changed once, and a wound stays the same size',
      run: function () {
        var s = { curses: ['blood_moon'] };
        var b = { hp: 50, maxHp: 88, atk: 9 };
        eq(Curses.applyBossCurse(b, s), b, 'same boss');
        Curses.applyBossCurse(b, s);
        eq(b.maxHp, 106, 'max health'); // 17.6 rounds to 18
        eq(b.hp, 68, 'health');
        eq(b.atk, 10, 'attack');
        eq(b.bloodMoonApplied, true, 'mark');
        eq(Curses.applyBossCurse({ hp: 62, maxHp: 62, atk: 1 }, s).maxHp, 74, 'rounds down'); // 12.4
      }
    },
    {
      name: 'Thin Air: stamina on even turns only, waiting always gives 1',
      run: function () {
        var s = { curses: ['thin_air'] };
        eq(Curses.getStaminaRegen(s, false), 1, 'no turn count');
        var total = 0;
        for (s.turns = 0; s.turns < 10; s.turns++) {
          var gain = Curses.getStaminaRegen(s, false);
          eq(gain, s.turns % 2 === 0 ? 1 : 0, 'turn ' + s.turns);
          eq(Curses.getStaminaRegen(s, true), 1, 'wait ' + s.turns);
          total += gain;
        }
        eq(total, 5, 'half rate');
      }
    },
    {
      name: 'Iron Price: prices go up 35%, rounded up exactly',
      run: function () {
        var s = { curses: ['iron_price'] };
        var want = { 0: 0, 1: 2, 10: 14, 20: 27, 25: 34, 40: 54, 60: 81, 100: 135 };
        Object.keys(want).forEach(function (p) {
          eq(Curses.getShopPrice(Number(p), s), want[p], 'price ' + p);
        });
        // Whole results must never gain a coin from decimal error
        for (var n = 1; n <= 100; n++) eq(Curses.getShopPrice(n * 20, s), n * 27, 'price ' + n * 20);
      }
    },
    {
      name: 'Curses storage: round trip, clean-up and broken data',
      run: function () {
        var store = makeStore();
        eq(Curses.loadSelectedCurses(store).length, 0, 'empty');
        eq(Curses.saveSelectedCurses(ALL, store), true, 'saved');
        eq(Curses.loadSelectedCurses(store).join(), ALL.join(), 'round trip');
        Curses.saveSelectedCurses(['iron_price', 'nope', 'iron_price', 7, 'thin_air'], store);
        eq(store.data.ash_bogiron_curses_v1, '["iron_price","thin_air"]', 'cleaned on save');
        store.setItem(Curses.CURSES_STORAGE_KEY, '["thin_air","old_curse","thin_air",null]');
        eq(Curses.loadSelectedCurses(store).join(), 'thin_air', 'cleaned on load');
        ['[1,{', '{"a":1}', '"thin_air"', 'null'].forEach(function (raw) {
          store.setItem(Curses.CURSES_STORAGE_KEY, raw);
          eq(Curses.loadSelectedCurses(store).length, 0, 'broken ' + raw);
        });
        Curses.saveSelectedCurses(ALL, store);
        Curses.saveSelectedCurses(null, store);
        eq(Curses.loadSelectedCurses(store).length, 0, 'cleared');
      }
    },
    {
      name: 'Curses storage: works from memory without storage, and survives a failing one',
      run: function () {
        var before = Curses.loadSelectedCurses(null);
        try {
          eq(Curses.saveSelectedCurses(['thin_air', 'thin_air'], null), false, 'not stored');
          var got = Curses.loadSelectedCurses(null);
          eq(got.join(), 'thin_air', 'kept in memory');
          got.push('iron_price');
          eq(Curses.loadSelectedCurses(null).join(), 'thin_air', 'memory is a copy');
          eq(Curses.loadSelectedCurses(makeStore()).length, 0, 'memory does not leak into a store');
        } finally {
          Curses.saveSelectedCurses(before, null);
        }
        var bad = {
          getItem: function () { throw new Error('blocked'); },
          setItem: function () { throw new Error('full'); }
        };
        eq(Curses.saveSelectedCurses(ALL, bad), false, 'failed save');
        eq(Curses.loadSelectedCurses(bad).length, 0, 'failed load');
      }
    },
    {
      name: 'Curses: Easy runs keep merit multiplier but get no curse score multiplier',
      run: function () {
        var easy = { curses: ALL, difficulty: 'easy' };
        near(Curses.getScoreMultiplier(easy), 1, 'easy score multiplier');
        near(Curses.getMeritMultiplier(easy), 1.8, 'easy merit multiplier');
      }
    },
    {
      name: 'Curses unlock: locked until floor 12 is beaten on Normal',
      run: function () {
        var store = makeStore();
        eq(Curses.isUnlocked(store), false, 'new player');
        Storage.grantUnlock('kit_swordsman', store);
        eq(Curses.isUnlocked(store), false, 'other unlock');
        [[12, false, 'normal'], [11, true, 'normal'], [12, true, 'easy']].forEach(function (r) {
          store.setItem(Storage.STORAGE_KEY, JSON.stringify({ floor: r[0], victory: r[1], difficulty: r[2] }));
          eq(Curses.isUnlocked(store), false, 'best run ' + r.join());
        });
        store.setItem(Records.SCORES_KEY, JSON.stringify({ single: [{ id: 'a', cleared: 11, turns: 900, difficulty: 'normal' }] }));
        eq(Curses.isUnlocked(store), false, 'eleven floors cleared');
        store.setItem(Records.SCORES_KEY, JSON.stringify({ single: [{ id: 'b', cleared: 12, turns: 900, difficulty: 'easy' }] }));
        eq(Curses.isUnlocked(store), false, 'easy floor 12 does not unlock curses');
      }
    },
    {
      name: 'Curses unlock: opened by a Normal floor 12 best run, either score board, or the unlock itself',
      run: function () {
        var best = makeStore();
        best.setItem(Storage.STORAGE_KEY, JSON.stringify({ floor: 12, victory: true }));
        eq(Curses.isUnlocked(best), true, 'legacy best run (normal)');
        Records.BOARDS.forEach(function (board) {
          var store = makeStore();
          var state = {
            runId: 'win', status: 'victory', floor: 12, turns: 1500, difficulty: 'normal',
            retries: board === 'checkpoint' ? 1 : 0
          };
          eq(Records.recordScore(state, 1, store).board, board, 'board');
          store.setItem(Storage.STORAGE_KEY, JSON.stringify({ floor: 3, victory: false, difficulty: 'normal' }));
          eq(Curses.isUnlocked(store), true, 'scores ' + board);
        });
        var granted = makeStore();
        Storage.grantUnlock('victory_f12', granted);
        eq(Curses.isUnlocked(granted), true, 'unlock');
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

  NS.TestsCurses = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsCurses;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
