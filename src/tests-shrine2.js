(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Skills = NS.Skills || (req ? req('./skills.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Shrine2 = NS.Shrine2 || (req ? req('./shrine2.js') : null);
  var Village = NS.Village || (req ? req('./village.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);

  var KITS = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  // A real new game moved to floor 10; the altar never looks at the map
  function atAltar(kit) {
    var s = Engine.createGame('shrine2-test', {
      unlocked: ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'],
      kit: kit || 'prisoner'
    });
    eq(s.kit, kit || 'prisoner', 'kit');
    s.floor = 10;
    return s;
  }

  function opened(kit) {
    var s = atAltar(kit);
    eq(!!Shrine2.openShrine2(s), true, 'altar opens');
    return s;
  }

  function allUpgradeIds(kit) {
    var out = [];
    Skills.UPGRADES[Skills.SKILLS[kit].id].forEach(function (tier) {
      tier.forEach(function (u) { out.push(u.id); });
    });
    return out;
  }

  // The second village, one step before the forest
  function atSecondVillage(road) {
    var s = Engine.createGame('to-the-forest');
    s.floor = 9;
    s.areaIndex = 1;
    s.status = 'village';
    s.village = { areaIndex: 1 };
    eq(Village.leaveVillage(s, { route: road }).ok, true, 'leaves');
    return s;
  }

  function reload(s) {
    return Save.deserializeState(JSON.stringify(Save.serializeState(s)));
  }

  var TESTS = [
    {
      name: 'In play: arriving from the village pays the risky road, opens the altar once, and both survive saving',
      run: function () {
        ['safe', 'risky'].forEach(function (road) {
          var s = atSecondVillage(road);
          var paid = road === 'risky' ? 1 : 0;
          eq(s.status, 'shrine2', road + ' altar');
          eq(s.player.steelBonus || 0, paid, road + ' temper');
          eq(Engine.getStats(s.player).silverDamage, 7 + paid, road + ' silver damage');
          eq(Engine.stepTurn(s, { type: 'wait' }).acted, false, 'no turn while it is open');
          s = reload(s);
          eq(s.status, 'shrine2', 'reloaded open');
          eq(s.riskyForestRewarded, road === 'risky', 'reward flag');
          eq(s.pendingShrine2.choices.length, 3, 'cards rebuilt');
          eq(Engine.chooseShrine2(s, 0).ok, true, 'choice');
          s = reload(s);
          eq(s.status, 'playing', 'play goes on');
          eq(s.shrine2Used, true, 'used');
          eq(Engine.getStats(s.player).steelDamage, 9 + paid, 'temper reaches the sword');
          Engine.enterFloor(s);
          eq(s.status, 'playing', 'never twice');
          eq(s.player.steelBonus, 2 + paid, 'never paid twice');
        });
      }
    },
    {
      name: 'In play: the pact upgrade works beside the one already picked in its tier',
      run: function () {
        var s = atSecondVillage('safe');
        s.skillUpgrades = ['chain_two', 'chain_stun'];
        var step1 = Engine.chooseShrine2(s, 1);
        eq(step1.pendingPick, true, 'enters 2-option pact pick');
        eq(step1.options.join(), 'chain_barbs,chain_free', 'offers both remaining upgrades');
        eq(s.status, 'shrine2', 'still in altar until option picked');
        eq(Engine.chooseShrine2(s, 0).details.upgradeId, 'chain_barbs', 'granted option 0');
        eq(Skills.getUpgrades(s).length, 3, 'all owned');
        var sk = Skills.getSkill(s);
        eq([sk.range, sk.targets, sk.stunTurns, sk.damageMult].join(), '5,2,2,1', 'all in effect');
      }
    },
    {
      name: 'Saves: older saves have no new fields and load as before, on floor 10 without an altar',
      run: function () {
        var s = Engine.createGame('old-save');
        s.floor = 10;
        s.areaIndex = 2;
        s.map = Engine.buildFloorForState(s, 10);
        var raw = Save.serializeState(s);
        ['curses', 'shrine2Used', 'pendingShrine2', 'riskyForestRewarded'].forEach(function (k) {
          eq(k in raw, false, k + ' is only written when used');
        });
        raw.map.monsters.forEach(function (m) {
          ['elite', 'eliteArmor', 'eliteCoins', 'fireImmune'].forEach(function (k) { delete m[k]; });
        });
        var back = Save.deserializeState(JSON.stringify(raw));
        eq(back.status, 'playing', 'status');
        eq(back.curses.length, 0, 'curses');
        eq(Engine.stepTurn(back, { type: 'wait' }).acted, true, 'plays');
        eq(back.status === 'shrine2', false, 'no altar mid-floor');
        raw.status = 'shrine2';
        eq(Save.deserializeState(JSON.stringify(raw)), null, 'broken altar save refused');
      }
    },
    {
      name: 'Ash Altar: offered on floor 10 only, never in the tutorial',
      run: function () {
        var s = atAltar();
        for (var f = 1; f <= 12; f++) {
          s.floor = f;
          eq(Shrine2.shouldOfferShrine2(s), f === 10, 'floor ' + f);
        }
        s.floor = 9;
        eq(Shrine2.openShrine2(s), null, 'does not open on floor 9');
        eq(s.status, 'playing', 'status untouched');
        s.floor = 10;
        s.isTutorial = true;
        eq(Shrine2.shouldOfferShrine2(s), false, 'tutorial');
        eq(Shrine2.shouldOfferShrine2(null), false, 'no state');
      }
    },
    {
      name: 'Ash Altar: opens once per run and returns to play after a choice',
      run: function () {
        var s = atAltar();
        eq(Shrine2.chooseShrine2(s, 2).reason, 'not_in_shrine2', 'nothing to choose before opening');
        var offer = Shrine2.openShrine2(s);
        eq(s.status, 'shrine2', 'status');
        eq(s.pendingShrine2, offer, 'pending');
        eq(Shrine2.shouldOfferShrine2(s), false, 'not offered while open');
        eq(Shrine2.chooseShrine2(s, 3).reason, 'invalid_choice', 'bad index');
        eq(s.status, 'shrine2', 'still open after a bad index');
        var turns = s.turns;
        eq(Shrine2.chooseShrine2(s, 2).ok, true, 'choice');
        eq(s.turns, turns, 'no turn passes');
        eq(s.status, 'playing', 'back to play');
        eq(s.shrine2Used, true, 'used');
        eq(s.pendingShrine2, null, 'pending cleared');
        eq(Shrine2.shouldOfferShrine2(s), false, 'not offered again');
        eq(Shrine2.openShrine2(s), null, 'does not open again');
        eq(Shrine2.chooseShrine2(s, 2).ok, false, 'no second choice');
      }
    },
    {
      name: 'Ash Altar: the offer has three cards in order and building it changes nothing',
      run: function () {
        var s = atAltar();
        var before = JSON.stringify([s.player, s.skillUpgrades, s.status]);
        var offer = Shrine2.buildShrine2Offer(s);
        eq(offer.floor, 10, 'floor');
        eq(
          offer.choices.map(function (c) { return c.id; }).join(),
          'blood_temper,ashen_pact,smuggler_stash',
          'cards'
        );
        eq(JSON.stringify([s.player, s.skillUpgrades, s.status]), before, 'state unchanged');
      }
    },
    {
      name: 'Blood Temper: -8 max HP, +2 to both blades, HP cut down to the new max',
      run: function () {
        var s = atAltar();
        s.player.maxHp = 42;
        s.player.hp = 42;
        s.player.steelBonus = 1;
        Shrine2.openShrine2(s);
        var res = Shrine2.chooseShrine2(s, 0);
        eq(res.choiceId, 'blood_temper', 'id');
        eq(s.player.maxHp, 34, 'max HP');
        eq(s.player.hp, 34, 'HP');
        eq(s.player.steelBonus, 3, 'steel stacks');
        eq(s.player.silverBonus, 2, 'silver');
        eq(res.details.maxHpAfter, 34, 'details');

        s = atAltar();
        s.player.maxHp = 42;
        s.player.hp = 10;
        Shrine2.openShrine2(s);
        Shrine2.chooseShrine2(s, 0);
        eq(s.player.hp, 10, 'low HP is not touched');
      }
    },
    {
      name: 'Blood Temper: allowed down to exactly 15 max HP, refused below',
      run: function () {
        var s = atAltar();
        s.player.maxHp = 23;
        s.player.hp = 23;
        Shrine2.openShrine2(s);
        eq(Shrine2.chooseShrine2(s, 0).ok, true, '23 is enough');
        eq(s.player.maxHp, 15, 'floor');

        s = atAltar();
        s.player.maxHp = 22;
        s.player.hp = 20;
        var offer = Shrine2.openShrine2(s);
        eq(offer.choices[0].disabled, true, 'card disabled');
        eq(Shrine2.chooseShrine2(s, 0).reason, 'disabled', 'refused');
        eq(s.player.maxHp, 22, 'nothing paid');
        eq(s.player.steelBonus || 0, 0, 'nothing gained');
        eq(s.status, 'shrine2', 'still open');
        eq(Shrine2.chooseShrine2(s, 2).ok, true, 'another card still works');
      }
    },
    {
      name: 'Ashen Pact: +35 toxicity stops 5 short of the threshold and never lowers it',
      run: function () {
        [[0, 35], [20, 55], [40, 55], [55, 55], [70, 70]].forEach(function (c) {
          var s = opened();
          s.player.toxicity = c[0];
          eq(Shrine2.chooseShrine2(s, 1, 0).ok, true, 'pact');
          eq(s.player.toxicity, c[1], 'from ' + c[0]);
        });
        var iron = opened();
        iron.player.perks.push('iron_stomach');
        iron.player.toxicity = 60;
        Shrine2.chooseShrine2(iron, 1, 0);
        eq(iron.player.toxicity, 75, 'Iron Stomach raises the clamp with the threshold');
      }
    },
    {
      name: 'Ashen Pact: offers up to 2 remaining upgrades to choose from, backs out cleanly, and falls back for 1 or 0',
      run: function () {
        KITS.forEach(function (kit) {
          var ids = allUpgradeIds(kit);
          var s = atAltar(kit);
          var stamina = s.player.maxStamina;
          // 0 owned -> offers both upgrades of tier 0
          eq(Shrine2.buildShrine2Offer(s).choices[1].upgradeOptions.join(), [ids[0], ids[1]].join(), kit + ' 0 owned: tier 0 pair');
          // 1 owned in tier 0 -> empty tier 1 comes first
          s.skillUpgrades = [ids[1]];
          eq(Shrine2.buildShrine2Offer(s).choices[1].upgradeOptions.join(), [ids[2], ids[3]].join(), kit + ' empty tier first');
          // 2 owned across both tiers -> offers both passed-over upgrades, can pick second one OR back out
          s.skillUpgrades = [ids[0], ids[3]];
          var offer = Shrine2.openShrine2(s);
          eq(offer.choices[1].upgradeOptions.join(), [ids[1], ids[2]].join(), kit + ' both passed-over offered');
          var enterPick = Shrine2.chooseShrine2(s, 1);
          eq(enterPick.pendingPick, true, kit + ' enters pact_pick');
          eq(s.player.toxicity, 0, kit + ' no toxicity before committing');
          // Save/load preserves pact_pick stage
          var reloaded = reload(s);
          eq(reloaded.status, 'shrine2', kit + ' reloaded shrine2');
          eq(reloaded.pendingShrine2.stage, 'pact_pick', kit + ' reloaded stage');
          // Back out to main altar without paying anything
          eq(Shrine2.backFromPactPick(reloaded), true, kit + ' backs out');
          eq(reloaded.pendingShrine2.stage, 'main', kit + ' back to main');
          // Re-enter pact_pick and pick the SECOND option (index 1 -> ids[2])
          Shrine2.chooseShrine2(reloaded, 1);
          var res = Shrine2.chooseShrine2(reloaded, 1);
          eq(res.ok, true, kit + ' chose option 1');
          eq(res.details.upgradeId, ids[2], kit + ' granted second option');
          eq(reloaded.skillUpgrades.join(), [ids[0], ids[3], ids[2]].join(), kit + ' owned');
          eq(reloaded.player.maxStamina, stamina, kit + ' no stamina bonus');

          // 3 owned (1 remaining) -> commits immediately in 1 step
          var oneLeft = atAltar(kit);
          oneLeft.skillUpgrades = [ids[0], ids[1], ids[2]];
          var oneOffer = Shrine2.openShrine2(oneLeft);
          eq(oneOffer.choices[1].upgradeOptions.join(), ids[3], kit + ' 1 remaining');
          var oneRes = Shrine2.chooseShrine2(oneLeft, 1);
          eq(oneRes.ok && !oneRes.pendingPick, true, kit + ' 1 remaining commits immediately');
          eq(oneRes.details.upgradeId, ids[3], kit + ' granted final upgrade');
          eq(oneLeft.status, 'playing', kit + ' returned to playing');
        });
      }
    },
    {
      name: 'Ashen Pact: with every upgrade owned gives +2 max stamina and a full refill',
      run: function () {
        KITS.forEach(function (kit) {
          var s = atAltar(kit);
          var max = s.player.maxStamina;
          s.skillUpgrades = allUpgradeIds(kit);
          s.player.stamina = 1;
          eq(Shrine2.openShrine2(s).choices[1].upgradeId, null, kit + ' no upgrade named');
          eq(Shrine2.chooseShrine2(s, 1).ok, true, kit + ' pact');
          eq(s.player.maxStamina, max + 2, kit + ' max stamina');
          eq(s.player.stamina, max + 2, kit + ' refilled');
          eq(s.player.toxicity, 35, kit + ' toxicity still paid');
          eq(s.skillUpgrades.length, 4, kit + ' no duplicate upgrade');
        });
      }
    },
    {
      name: "Smuggler's Stash: potion, oil and special bolts, capped at 9 of each",
      run: function () {
        [[0, 2], [7, 9], [8, 9], [9, 9]].forEach(function (c) {
          var s = opened();
          var p = s.player;
          p.potions = 1;
          p.oils = 0;
          p.boltsFire = c[0];
          p.boltsBarbed = 9 - c[0];
          var hp = p.maxHp;
          eq(Shrine2.chooseShrine2(s, 2).choiceId, 'smuggler_stash', 'id');
          eq(p.potions, 2, 'potions');
          eq(p.oils, 1, 'oils');
          eq(p.boltsFire, c[1], 'fire bolts from ' + c[0]);
          eq(p.boltsBarbed, Math.min(9, 11 - c[0]), 'barbed bolts from ' + (9 - c[0]));
          eq(p.maxHp, hp, 'no cost');
          eq(p.toxicity, 0, 'no toxicity');
        });
      }
    },
    {
      name: 'Burned wood: pays oil, fire bolts and a temper exactly once',
      run: function () {
        var s = atAltar();
        s.routes = { ash_forest: 'risky' };
        s.player.oils = 1;
        s.player.boltsFire = 3;
        var res = Shrine2.grantRiskyForestReward(s);
        eq(JSON.stringify(res), JSON.stringify({ granted: true, oil: 1, fireBolts: 2, temper: 1 }), 'summary');
        eq(s.player.oils, 2, 'oil');
        eq(s.player.boltsFire, 5, 'fire bolts');
        eq(s.player.steelBonus, 1, 'steel');
        eq(s.player.silverBonus, 1, 'silver');
        eq(s.riskyForestRewarded, true, 'flag');
        var after = JSON.stringify(s.player);
        eq(Shrine2.grantRiskyForestReward(s).granted, false, 'second call');
        eq(JSON.stringify(s.player), after, 'second call changes nothing');

        s = atAltar();
        s.routes = { ash_forest: 'risky' };
        s.player.boltsFire = 8;
        eq(Shrine2.grantRiskyForestReward(s).fireBolts, 1, 'summary counts what fit');
        eq(s.player.boltsFire, 9, 'cap');
      }
    },
    {
      name: 'Burned wood: nothing on the safe road, another area, another floor or in the tutorial',
      run: function () {
        function refused(label, change) {
          var s = atAltar();
          s.routes = { ash_forest: 'risky' };
          change(s);
          var before = JSON.stringify(s.player);
          eq(Shrine2.grantRiskyForestReward(s).granted, false, label);
          eq(JSON.stringify(s.player), before, label + ' player');
          eq(!!s.riskyForestRewarded, false, label + ' flag');
        }
        refused('safe road', function (s) { s.routes.ash_forest = 'safe'; });
        refused('no road', function (s) { s.routes = {}; });
        refused('marsh only', function (s) { s.routes = { drowned_marsh: 'risky' }; });
        refused('floor 9', function (s) { s.floor = 9; });
        refused('tutorial', function (s) { s.isTutorial = true; });
      }
    },
    {
      name: 'Ashen Pact pick modal subtitle matches 2-card UI in EN and KO',
      run: function () {
        var en = I18n.t('en', 'shrine2.pact_pick.subtitle');
        var ko = I18n.t('ko', 'shrine2.pact_pick.subtitle');
        eq(en !== 'shrine2.pact_pick.subtitle' && en.indexOf('3') === -1, true, 'EN pact_pick subtitle omits key 3');
        eq(ko !== 'shrine2.pact_pick.subtitle' && ko.indexOf('3') === -1, true, 'KO pact_pick subtitle omits key 3');
        eq(/[A-Za-z]{2,}/.test(ko), false, 'KO pact_pick subtitle has no leaked English');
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

  NS.TestsShrine2 = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsShrine2;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
