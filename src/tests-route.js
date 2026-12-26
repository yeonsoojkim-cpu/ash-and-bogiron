(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);
  var Input = NS.Input || (typeof require === 'function' ? require('./input.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Marsh = NS.Marsh || (typeof require === 'function' ? require('./marsh.js') : null);
  var Route = NS.Route || (typeof require === 'function' ? require('./route.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Village = NS.Village || (typeof require === 'function' ? require('./village.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error(
        (msg ? msg + ': ' : '') +
          'expected ' +
          JSON.stringify(expected) +
          ', got ' +
          JSON.stringify(actual)
      );
    }
  }

  function makeMockStore() {
    var data = {};
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
      setItem: function (k, v) {
        data[k] = String(v);
      },
      removeItem: function (k) {
        delete data[k];
      }
    };
  }

  function snapshotMap(m) {
    return JSON.stringify({
      floor: m.floor,
      areaId: m.areaId || null,
      tiles: Array.from(m.tiles),
      gas: m.gas ? Array.from(m.gas) : null,
      grass: m.grass ? Array.from(m.grass) : null,
      fire: m.fire ? Array.from(m.fire) : null,
      startPos: m.startPos,
      stairsPos: m.stairsPos,
      bossPos: m.bossPos,
      troughs: m.troughs || null,
      items: m.items.map(function (it) {
        return [it.id, it.type, it.gearId || null, it.x, it.y, it.count || 0, it.boltType || ''];
      }),
      monsters: m.monsters.map(function (mo) {
        return [mo.id, mo.kind, mo.x, mo.y, mo.hp, mo.maxHp, mo.atk, mo.speed, mo.xp, !!mo.veteran];
      })
    });
  }

  function enterVillageState(seed, areaIndex) {
    var st = Engine.createGame(seed);
    if (areaIndex === 0) {
      st.floor = 5;
      st.areaIndex = 0;
      st.areaKills = 4;
      st.status = 'village';
      st.village = {
        areaIndex: 0,
        contractCoins: 42,
        killCoins: 4,
        routeBonusCoins: 0,
        totalEarned: 46,
        rested: false,
        areaUnlockId: 'antler_charm',
        earnedUnlockId: null
      };
      st.player.coins = 46;
    } else {
      st.floor = 9;
      st.areaIndex = 1;
      st.areaKills = 6;
      st.bossesSlain = 1;
      st.status = 'village';
      st.village = {
        areaIndex: 1,
        contractCoins: 60,
        killCoins: 6,
        routeBonusCoins: 0,
        totalEarned: 66,
        rested: false,
        areaUnlockId: 'lantern_glass',
        earnedUnlockId: null
      };
      st.player.coins = 66;
    }
    return st;
  }

  var TESTS = [
    {
      name: 'Safe road identical to v14 over 200 seeds for floors 6-12 (maps, monsters, items, perk choices, RNG state)',
      run: function () {
        for (var s = 1; s <= 200; s++) {
          var seed = 'ROUTE-SAFE-' + s;
          var gMissing = Engine.createGame(seed);
          var gSafe = Engine.createGame(seed);
          gSafe.routes = { drowned_marsh: 'safe', ash_forest: 'safe' };

          // Advance through floors 1-5 first so spawnedGearIds & floorSeeds match a real run
          for (var fPre = 2; fPre <= 5; fPre++) {
            Engine.buildFloorForState(gMissing, fPre);
            Engine.buildFloorForState(gSafe, fPre);
          }

          for (var f = 6; f <= 12; f++) {
            var mMissing = Engine.buildFloorForState(gMissing, f);
            var mSafe = Engine.buildFloorForState(gSafe, f);
            assertEqual(
              snapshotMap(mSafe),
              snapshotMap(mMissing),
              seed + ' F' + f + ' safe road must match missing-route floor identically'
            );
            assertEqual(
              gSafe.rng.getState(),
              gMissing.rng.getState(),
              seed + ' F' + f + ' RNG state must match'
            );
          }

          // Perk choices on Floor 6 must be identical
          gMissing.floor = 6;
          gSafe.floor = 6;
          gMissing.player.xp = gMissing.player.nextXp - 1;
          gSafe.player.xp = gSafe.player.nextXp - 1;
          gMissing.player.blade = 'steel';
          gSafe.player.blade = 'steel';
          var wm = MapGen.makeMonster('wolf', 'sw_m', gMissing.player.x + 1, gMissing.player.y, 6);
          var ws = MapGen.makeMonster('wolf', 'sw_s', gSafe.player.x + 1, gSafe.player.y, 6);
          wm.hp = 1;
          ws.hp = 1;
          gMissing.map.tiles[MapGen.idx(gMissing.player.x + 1, gMissing.player.y, gMissing.map.width)] = MapGen.TILE.FLOOR;
          gSafe.map.tiles[MapGen.idx(gSafe.player.x + 1, gSafe.player.y, gSafe.map.width)] = MapGen.TILE.FLOOR;
          gMissing.map.monsters = [wm];
          gSafe.map.monsters = [ws];
          Engine.stepTurn(gMissing, { type: 'move', dx: 1, dy: 0 });
          Engine.stepTurn(gSafe, { type: 'move', dx: 1, dy: 0 });
          var pM = (gMissing.pendingPerks || []).map(function (p) { return p.id; }).join(',');
          var pS = (gSafe.pendingPerks || []).map(function (p) { return p.id; }).join(',');
          assertEqual(pS, pM, seed + ' perk choices must match identically on safe road');
        }
      }
    },
    {
      name: 'Risky road over 200 seeds (floors 6-12): exact counts, valid dry reachable tiles, start distances, <=1 shooter, spread, no duplicate relics, added potions, identical main RNG',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var CFG = Route.ROUTE_CONFIG;
        var seenSpreadCount = 0;

        for (var s = 1; s <= 200; s++) {
          var seed = 'ROUTE-RISK-' + s;
          var gSafe = Engine.createGame(seed);
          var gRisky = Engine.createGame(seed);
          gSafe.routes = { drowned_marsh: 'safe', ash_forest: 'safe' };
          gRisky.routes = { drowned_marsh: 'risky', ash_forest: 'risky' };

          // Run floors 1-5 identically on both so spawnedGearIds is realistic
          var seenRelicsRisky = {};
          function recordGear(map, label) {
            for (var ii = 0; ii < map.items.length; ii++) {
              var it = map.items[ii];
              if (it.type === 'gear' && it.gearId) {
                assert(!seenRelicsRisky[it.gearId], seed + ' ' + label + ' duplicated relic ' + it.gearId);
                seenRelicsRisky[it.gearId] = true;
              }
            }
          }
          recordGear(gRisky.map, 'F1');
          for (var fPre = 2; fPre <= 5; fPre++) {
            Engine.buildFloorForState(gSafe, fPre);
            var mPreR = Engine.buildFloorForState(gRisky, fPre);
            recordGear(mPreR, 'F' + fPre);
          }

          for (var f = 6; f <= 12; f++) {
            // Build a reference normal floor from the EXACT same pre-floor state as gRisky
            // so we verify risky takes the finished normal floor and ONLY ADDS to it.
            var gRef = Engine.createGame(seed);
            gRef.rng.setState(gRisky.rng.getState());
            gRef.floorSeeds = gRisky.floorSeeds.slice();
            gRef.spawnedGearIds = Object.assign({}, gRisky.spawnedGearIds);
            gRef.player.gear = gRisky.player.gear.slice();
            gRef.routes = { drowned_marsh: 'safe', ash_forest: 'safe' };

            var mNormal = Engine.buildFloorForState(gRef, f);
            var mSafe = Engine.buildFloorForState(gSafe, f);
            var mRisky = Engine.buildFloorForState(gRisky, f);

            // Main RNG state MUST stay identical on both roads across the entire run!
            assertEqual(
              gRisky.rng.getState(),
              gSafe.rng.getState(),
              seed + ' F' + f + ' main RNG state diverged between safe and risky roads'
            );
            assertEqual(
              gRisky.rng.getState(),
              gRef.rng.getState(),
              seed + ' F' + f + ' main RNG state diverged from pre-floor normal reference'
            );

            // Boss floors (9 & 12) must be completely identical on both roads!
            if (f === 9 || f === 12) {
              assertEqual(
                snapshotMap(mRisky),
                snapshotMap(mSafe),
                seed + ' F' + f + ' boss floor must be unchanged on risky road'
              );
              continue;
            }

            // Record every relic spawned on risky floor and verify never duplicated across F1-F12
            recordGear(mRisky, 'F' + f);

            // Verify tiles, gas, grass, startPos, stairsPos are untouched from finished normal floor
            assertEqual(
              JSON.stringify(Array.from(mRisky.tiles)),
              JSON.stringify(Array.from(mNormal.tiles)),
              seed + ' F' + f + ' tiles unchanged from finished normal floor'
            );
            assertEqual(
              JSON.stringify(mRisky.startPos),
              JSON.stringify(mNormal.startPos),
              seed + ' F' + f + ' startPos unchanged'
            );
            assertEqual(
              JSON.stringify(mRisky.stairsPos),
              JSON.stringify(mNormal.stairsPos),
              seed + ' F' + f + ' stairsPos unchanged'
            );

            // Exact monster count: +2 on F6-8 & F10-11
            var expectedExtraMonsters = 2;
            assertEqual(
              mRisky.monsters.length,
              mNormal.monsters.length + expectedExtraMonsters,
              seed + ' F' + f + ' exact added monster count'
            );

            // Every original normal monster is preserved untouched at the front of mRisky.monsters
            var baseMonsterIds = {};
            var baseTemplates = {};
            for (var bm = 0; bm < mNormal.monsters.length; bm++) {
              var bMon = mNormal.monsters[bm];
              assertEqual(mRisky.monsters[bm].id, bMon.id, seed + ' F' + f + ' normal monster preserved');
              baseMonsterIds[bMon.id] = true;
              var tk = bMon.kind + ':' + (bMon.veteran ? '1' : '0');
              baseTemplates[tk] = bMon;
            }

            var walkDist = Marsh.bfsGrid(
              mRisky.tiles,
              mRisky.width,
              mRisky.height,
              mRisky.startPos.x,
              mRisky.startPos.y,
              MapGen.isWalkableTile
            );

            // Check added monsters
            var itemCoordMap = {};
            for (var ic = 0; ic < mRisky.items.length; ic++) {
              itemCoordMap[mRisky.items[ic].x + ',' + mRisky.items[ic].y] = true;
            }
            var monsterCoordCounts = {};
            for (var mc = 0; mc < mRisky.monsters.length; mc++) {
              var mk = mRisky.monsters[mc].x + ',' + mRisky.monsters[mc].y;
              monsterCoordCounts[mk] = (monsterCoordCounts[mk] || 0) + 1;
              assertEqual(monsterCoordCounts[mk], 1, seed + ' F' + f + ' monster overlap at ' + mk);
            }

            var addedMons = mRisky.monsters.filter(function (m) {
              return !baseMonsterIds[m.id];
            });
            assertEqual(addedMons.length, expectedExtraMonsters, seed + ' F' + f + ' identified 2 added monsters');

            var addedShooters = 0;
            for (var am = 0; am < addedMons.length; am++) {
              var mon = addedMons[am];
              var mIdx = MapGen.idx(mon.x, mon.y, mRisky.width);
              assertEqual(mRisky.tiles[mIdx], MapGen.TILE.FLOOR, seed + ' F' + f + ' added monster must be on dry FLOOR');
              assert(walkDist[mIdx] >= CFG.minMonsterStartDist, seed + ' F' + f + ' added monster start dist ' + walkDist[mIdx] + ' < 7');
              assert(!itemCoordMap[mon.x + ',' + mon.y], seed + ' F' + f + ' added monster must not be on an item');
              assert(
                !(mRisky.stairsPos && mon.x === mRisky.stairsPos.x && mon.y === mRisky.stairsPos.y),
                seed + ' F' + f + ' added monster must not be on stairs'
              );
              var refKey = mon.kind + ':' + (mon.veteran ? '1' : '0');
              var ref = baseTemplates[refKey];
              assert(!!ref, seed + ' F' + f + ' added monster kind/veteran ' + refKey + ' not present on normal floor');
              assertEqual(mon.maxHp, ref.maxHp, seed + ' F' + f + ' added monster maxHp matches floor');
              assertEqual(mon.atk, ref.atk, seed + ' F' + f + ' added monster atk matches floor');
              assertEqual(mon.xp, ref.xp, seed + ' F' + f + ' added monster xp matches floor');
              if (mon.kind === 'slinger' || mon.kind === 'bounty') addedShooters++;
            }
            assert(addedShooters <= 1, seed + ' F' + f + ' added shooters ' + addedShooters + ' > 1');
            var spread =
              Math.abs(addedMons[0].x - addedMons[1].x) +
              Math.abs(addedMons[0].y - addedMons[1].y);
            assert(spread >= 2, seed + ' F' + f + ' added monsters must not be stacked/adjacent');
            if (spread >= CFG.minAddedMonsterSpread) seenSpreadCount++;

            // Exact item counts:
            // F7, F10, F11: +1 potion; F6 & F8: +0 items
            var expectedExtraItems = f === 7 || f === 10 || f === 11 ? 1 : 0;
            assertEqual(
              mRisky.items.length,
              mNormal.items.length + expectedExtraItems,
              seed + ' F' + f + ' exact added item count'
            );

            if (expectedExtraItems === 1) {
              var extraIt = mRisky.items[mRisky.items.length - 1];
              var eIdx = MapGen.idx(extraIt.x, extraIt.y, mRisky.width);
              assertEqual(mRisky.tiles[eIdx], MapGen.TILE.FLOOR, seed + ' F' + f + ' added item on dry FLOOR');
              assert(walkDist[eIdx] > 0, seed + ' F' + f + ' added item reachable');
              assertEqual(extraIt.type, 'potion', seed + ' F' + f + ' added item must be a potion');
            }
          }
        }
        assertEqual(seenSpreadCount, 200 * 5, 'All added monster pairs across 200 seeds x 5 floors spread apart cleanly');
      }
    },
    {
      name: '40 silver bonus paid with boss reward on arrival at second village, exactly once, and not on safe road',
      run: function () {
        // 1. Risky marsh: beating Ferryman pays 60 + kills + 40 silver
        var stRisk = Engine.createGame('SILVER-RISK-1');
        stRisk.routes = { drowned_marsh: 'risky' };
        stRisk.floor = 9;
        stRisk.areaIndex = 1;
        stRisk.areaKills = 4;
        stRisk.player.coins = 10;
        stRisk.map = Engine.buildFloorForState(stRisk, 9);
        var fmR = stRisk.map.monsters[0];
        stRisk.player.x = fmR.x - 1;
        stRisk.player.y = fmR.y;
        stRisk.player.blade = 'silver';
        fmR.hp = 2;
        Engine.recomputeFov(stRisk);

        var resR = Engine.stepTurn(stRisk, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stRisk.status, 'village', 'Risky Ferryman kill enters second village');
        assertEqual(stRisk.village.contractCoins, 60, 'Boss reward is 60');
        assertEqual(stRisk.village.killCoins, 5, 'Kills is 4 + 1');
        assertEqual(stRisk.village.routeBonusCoins, 40, 'Route bonus is 40 silver');
        assertEqual(stRisk.village.totalEarned, 105, 'Total earned is 60 + 5 + 40 = 105');
        assertEqual(stRisk.player.coins, 115, 'Player coins increased by 105 (10 -> 115)');
        assertEqual(stRisk.routeBonusPaid.drowned_marsh, true, 'Bonus marked as paid');
        var vEv = resR.events.filter(function (e) { return e.type === 'village_enter'; })[0];
        assert(vEv && vEv.routeBonusCoins === 40, 'village_enter event carries routeBonusCoins = 40');

        // Attempting to claim again pays 0 (paid exactly once!)
        assertEqual(Route.claimVillageBonusCoins(stRisk, 'drowned_marsh'), 0, 'Cannot pay 40 silver a second time');
        assertEqual(stRisk.player.coins, 115, 'Coins unchanged after second claim attempt');

        // Reloading save in second village preserves breakdown & still cannot double-pay
        var store = makeMockStore();
        assertEqual(Save.saveGame(stRisk, store), true);
        var loaded = Save.loadGame(store);
        assertEqual(loaded.village.routeBonusCoins, 40, 'Reloaded village keeps routeBonusCoins = 40');
        assertEqual(loaded.routeBonusPaid.drowned_marsh, true, 'Reloaded state keeps routeBonusPaid flag');
        assertEqual(Route.claimVillageBonusCoins(loaded, 'drowned_marsh'), 0, 'Reloaded state cannot double-pay 40 silver');

        // 2. Safe marsh: beating Ferryman pays 60 + kills + 0
        var stSafe = Engine.createGame('SILVER-SAFE-1');
        stSafe.routes = { drowned_marsh: 'safe' };
        stSafe.floor = 9;
        stSafe.areaIndex = 1;
        stSafe.areaKills = 4;
        stSafe.player.coins = 10;
        stSafe.map = Engine.buildFloorForState(stSafe, 9);
        var fmS = stSafe.map.monsters[0];
        stSafe.player.x = fmS.x - 1;
        stSafe.player.y = fmS.y;
        stSafe.player.blade = 'silver';
        fmS.hp = 2;
        Engine.recomputeFov(stSafe);
        Engine.stepTurn(stSafe, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stSafe.village.routeBonusCoins, 0, 'Safe road pays 0 route bonus');
        assertEqual(stSafe.village.totalEarned, 65, 'Safe road total earned is 60 + 5 = 65');
        assertEqual(stSafe.player.coins, 75, 'Safe road player coins is 10 + 65 = 75');
      }
    },
    {
      name: 'Choice flow: open, back to village unchanged, pick safe/risky, keyboard 1/2/Esc, taken routes & direct leaveVillage default safe',
      run: function () {
        // 1. Village 1 -> open route choice -> back -> village unchanged -> open -> pick risky (1)
        var st1 = enterVillageState('CHOICE-1', 0);
        assertEqual(Route.getTakenRoutes(st1).length, 0, 'No roads taken before leaving any village');
        var coinsBefore = st1.player.coins;
        var villageSnap = JSON.stringify(st1.village);

        var open1 = Route.openRouteChoice(st1);
        assertEqual(open1.ok, true, 'Open route choice from Village 1');
        assertEqual(st1.status, 'route', 'Status switches to route');
        assertEqual(st1.pendingRoute.areaId, 'drowned_marsh', 'Pending area is drowned_marsh');
        var ch1 = Route.getRouteChoices(st1);
        assertEqual(ch1.length, 2, 'Two road cards offered');
        assertEqual(ch1[0].id, 'safe');
        assertEqual(ch1[1].id, 'risky');

        // Back returns to village with nothing changed
        var cancel1 = Route.cancelRouteChoice(st1);
        assertEqual(cancel1.ok, true, 'Cancel route choice');
        assertEqual(st1.status, 'village', 'Back restores village status');
        assertEqual(st1.pendingRoute, null, 'pendingRoute cleared');
        assertEqual(st1.player.coins, coinsBefore, 'Coins unchanged on back');
        assertEqual(JSON.stringify(st1.village), villageSnap, 'Village data unchanged on back');
        assertEqual(Route.getTakenRoutes(st1).length, 0, 'No road recorded on back');

        // Open again and pick risky (index 1)
        Route.openRouteChoice(st1);
        var pick1 = Route.chooseRoute(st1, 1);
        assertEqual(pick1.ok, true, 'Pick risky marsh road');
        assertEqual(pick1.outcome, 'next_area');
        assertEqual(st1.status, 'playing', 'Transitions to playing');
        assertEqual(st1.floor, 6, 'Arrives on Floor 6');
        assertEqual(st1.routes.drowned_marsh, 'risky', 'Records risky for drowned_marsh');
        assert(
          st1.log.some(function (l) { return l.key === 'log.route.drowned_marsh.risky'; }),
          'Short arrival log line added for flooded pits'
        );
        var taken1 = Route.getTakenRoutes(st1);
        assertEqual(taken1.length, 1, '1 road taken');
        assertEqual(taken1[0].nameKey, 'route.drowned_marsh.risky.name');

        // 2. Village 2 -> open -> pick safe (index 0)
        var st2 = enterVillageState('CHOICE-2', 1);
        st2.routes = { drowned_marsh: 'risky' };
        assertEqual(Route.openRouteChoice(st2).ok, true, 'Open route choice from Village 2');
        assertEqual(st2.pendingRoute.areaId, 'ash_forest', 'Pending area is ash_forest');
        var pick2 = Route.chooseRoute(st2, 0);
        assertEqual(pick2.ok, true, 'Pick safe forest road');
        assertEqual(st2.floor, 10, 'Arrives on Floor 10');
        assertEqual(st2.routes.ash_forest, 'safe', 'Records safe for ash_forest');
        assert(
          st2.log.some(function (l) { return l.key === 'log.route.ash_forest.safe'; }),
          'Short arrival log line added for charcoal road'
        );
        var taken2 = Route.getTakenRoutes(st2);
        assertEqual(taken2.length, 2, '2 roads taken');
        assertEqual(taken2[0].nameKey, 'route.drowned_marsh.risky.name');
        assertEqual(taken2[1].nameKey, 'route.ash_forest.safe.name');

        // 3. Direct Village.leaveVillage still works and defaults to safe
        var stLegacy = enterVillageState('CHOICE-LEGACY', 0);
        var legacyRes = Village.leaveVillage(stLegacy);
        assertEqual(legacyRes.ok, true, 'Direct leaveVillage succeeds');
        assertEqual(legacyRes.outcome, 'next_area');
        assertEqual(stLegacy.floor, 6);
        assertEqual(stLegacy.routes.drowned_marsh, 'safe', 'Direct leaveVillage defaults to safe');

        // 4. Input mapping for route screen: 1, 2, Numpad1, Numpad2, Esc, ignore 3
        var routeCtx = { screen: 'route', helpOpen: false, bestiaryOpen: false, inTextInput: false };
        var k1 = Input.mapKeyEvent({ code: 'Digit1', key: '1' }, routeCtx);
        assert(k1 && k1.type === 'choose_route' && k1.index === 0, 'Digit1 chooses safe (0)');
        var k2 = Input.mapKeyEvent({ code: 'Digit2', key: '2' }, routeCtx);
        assert(k2 && k2.type === 'choose_route' && k2.index === 1, 'Digit2 chooses risky (1)');
        var np1 = Input.mapKeyEvent({ code: 'Numpad1', key: '1' }, routeCtx);
        assert(np1 && np1.type === 'choose_route' && np1.index === 0, 'Numpad1 chooses safe (0)');
        var np2 = Input.mapKeyEvent({ code: 'Numpad2', key: '2' }, routeCtx);
        assert(np2 && np2.type === 'choose_route' && np2.index === 1, 'Numpad2 chooses risky (1)');
        var kEsc = Input.mapKeyEvent({ code: 'Escape', key: 'Escape' }, routeCtx);
        assert(kEsc && kEsc.type === 'cancel_route', 'Escape cancels route choice back to village');
        assertEqual(Input.mapKeyEvent({ code: 'Digit3', key: '3' }, routeCtx), null, 'Digit3 ignored on 2-card route screen');
      }
    },
    {
      name: 'Save round trips (routes & open choice) and v14 saves load as safe on every floor and in both villages',
      run: function () {
        var store = makeMockStore();

        // 1. Round trip with open route choice (status === 'route')
        var stOpen = enterVillageState('SAVE-ROUTE-OPEN', 0);
        Route.openRouteChoice(stOpen);
        assertEqual(Save.saveGame(stOpen, store), true, 'Save while route choice open succeeds');
        var loadedOpen = Save.loadGame(store);
        assert(!!loadedOpen, 'Load while route choice open succeeds');
        assertEqual(loadedOpen.status, 'route', 'Restored status is route');
        assertEqual(loadedOpen.pendingRoute.areaId, 'drowned_marsh', 'Restored pendingRoute.areaId');
        assert(loadedOpen.village !== null && loadedOpen.village.contractCoins === 42, 'Restored village preserved for Back button');
        // Back still works cleanly after reload
        assertEqual(Route.cancelRouteChoice(loadedOpen).ok, true, 'Cancel works after reload');
        assertEqual(loadedOpen.status, 'village', 'Back after reload returns to village');

        // 2. Round trip mid-run with risky routes chosen
        Route.openRouteChoice(loadedOpen);
        Route.chooseRoute(loadedOpen, 1); // risky marsh
        assertEqual(Save.saveGame(loadedOpen, store), true, 'Save on risky F6 succeeds');
        var loadedF6 = Save.loadGame(store);
        assertEqual(loadedF6.routes.drowned_marsh, 'risky', 'Restored risky marsh route');
        assertEqual(Route.getRouteForArea(loadedF6, 'drowned_marsh'), 'risky');
        assertEqual(Route.getRouteForArea(loadedF6, 'ash_forest'), 'safe');

        // 3. v14 saves (no routes, no pendingRoute, no routeBonusPaid, no village.routeBonusCoins) load as safe on every floor and in both villages!
        var floorsToCheck = [1, 3, 5, 6, 7, 8, 9, 10, 11, 12];
        for (var fi = 0; fi < floorsToCheck.length; fi++) {
          var fl = floorsToCheck[fi];
          var g14 = Engine.createGame('V14-SAVE-F' + fl);
          g14.floor = fl;
          g14.areaIndex = fl >= 10 ? 2 : fl >= 6 ? 1 : 0;
          g14.map = Engine.buildFloorForState(g14, fl);
          g14.player.x = g14.map.startPos.x;
          g14.player.y = g14.map.startPos.y;
          var raw14 = Save.serializeState(g14);
          delete raw14.routes;
          delete raw14.pendingRoute;
          delete raw14.routeBonusPaid;
          var restored14 = Save.deserializeState(JSON.stringify(raw14));
          assert(!!restored14, 'v14 save on F' + fl + ' loads cleanly');
          assertEqual(Route.getRouteForArea(restored14, 'drowned_marsh'), 'safe', 'v14 F' + fl + ' marsh defaults safe');
          assertEqual(Route.getRouteForArea(restored14, 'ash_forest'), 'safe', 'v14 F' + fl + ' forest defaults safe');
        }

        // v14 saves in both villages
        for (var vi = 0; vi <= 1; vi++) {
          var gv14 = enterVillageState('V14-VILLAGE-' + vi, vi);
          var rawV = Save.serializeState(gv14);
          delete rawV.routes;
          delete rawV.pendingRoute;
          delete rawV.routeBonusPaid;
          delete rawV.village.routeBonusCoins;
          var restoredV = Save.deserializeState(JSON.stringify(rawV));
          assert(!!restoredV, 'v14 save in village ' + vi + ' loads cleanly');
          assertEqual(restoredV.status, 'village', 'v14 village status preserved');
          assertEqual(restoredV.village.routeBonusCoins, 0, 'v14 village routeBonusCoins defaults to 0');
          assertEqual(Route.getRouteForArea(restoredV, 'drowned_marsh'), 'safe', 'v14 village ' + vi + ' marsh safe');
          assertEqual(Route.getRouteForArea(restoredV, 'ash_forest'), 'safe', 'v14 village ' + vi + ' forest safe');
        }
      }
    },
    {
      name: '100 random runs on the risky road (marsh & forest) without crash or overlap',
      run: function () {
        var actions = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'fire' },
          { type: 'crossbow' },
          { type: 'swap_blade', blade: 'steel' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'potion' },
          { type: 'oil' },
          { type: 'stairs' }
        ];

        for (var r = 1; r <= 100; r++) {
          var rng = RNG.createRng('RISKY-FUZZ-ACT-' + r);
          var startVillageIdx = r % 2 === 0 ? 1 : 0; // 50 risky marsh runs + 50 risky forest runs
          var st = enterVillageState('RISKY-FUZZ-' + r, startVillageIdx);
          st.player.hp = 140;
          st.player.maxHp = 140;
          assertEqual(Route.openRouteChoice(st).ok, true);
          assertEqual(Route.chooseRoute(st, 1).ok, true); // pick risky!

          for (var step = 0; step < 30; step++) {
            if (st.status === 'dead' || st.status === 'victory' || st.status === 'village') break;
            if (st.status === 'levelup') {
              Engine.choosePerk(st, 0);
              continue;
            }
            if (st.status !== 'playing') break;

            // Halfway through, step to stairs so F7 / F11 risky floors also get played
            if (step === 15 && st.map.stairsPos) {
              st.player.x = st.map.stairsPos.x;
              st.player.y = st.map.stairsPos.y;
              Engine.stepTurn(st, { type: 'stairs' });
              continue;
            }

            var act = actions[rng.int(0, actions.length - 1)];
            Engine.stepTurn(st, act);

            var w = st.map.width;
            var h = st.map.height;
            assert(MapGen.inBounds(st.player.x, st.player.y, w, h), 'Run ' + r + ' player OOB');
            assert(
              MapGen.isWalkableTile(st.map.tiles[st.player.y * w + st.player.x]),
              'Run ' + r + ' player on non-walkable tile'
            );
            var occ = {};
            occ[st.player.x + ',' + st.player.y] = 'player';
            for (var mi = 0; mi < st.map.monsters.length; mi++) {
              var m = st.map.monsters[mi];
              if (m.hp <= 0) continue;
              var body = MapGen.monsterBodyTiles(m);
              for (var bi = 0; bi < body.length; bi++) {
                var bt = body[bi];
                assert(MapGen.inBounds(bt.x, bt.y, w, h), 'Run ' + r + ' monster OOB');
                var k = bt.x + ',' + bt.y;
                assert(!occ[k], 'Run ' + r + ' entity overlap at ' + k);
                occ[k] = m.id;
              }
            }
          }
        }
      }
    },
    {
      name: 'KO/EN complete with no English words in KO, and both road choice screens fit 1280x720',
      run: function () {
        var enKeys = Object.keys(I18n.STRINGS.en).sort();
        var koKeys = Object.keys(I18n.STRINGS.ko).sort();
        assertEqual(JSON.stringify(enKeys), JSON.stringify(koKeys), 'EN and KO keys must match');

        var allowed = { Ash: true, Bogiron: true, WASD: true, Space: true, Enter: true };
        function checkKo(text, label) {
          assert(typeof text === 'string' && text.trim().length > 0, label + ' non-empty');
          assert(!/\{[^}]+\}/.test(text), label + ' unresolved placeholder: ' + text);
          var words = text.match(/[A-Za-z]{2,}/g) || [];
          for (var wi = 0; wi < words.length; wi++) {
            assert(allowed[words[wi]], label + ' leaked English "' + words[wi] + '" in: ' + text);
          }
        }

        // Check all route, breakdown, end-row, and log keys in both EN and KO
        var sampleChecks = [
          ['village.breakdown_boss_base', { contract: 60, kills: 8 }],
          ['village.breakdown_route', { road: '잠긴 구덩이', bonus: 25, total: 93 }],
          ['end.roads_taken', {}],
          ['route.tag_safer', {}],
          ['route.tag_riskier', {}],
          ['route.subtitle', {}],
          ['route.back_btn', {}],
          ['log.route.drowned_marsh.safe', {}],
          ['log.route.drowned_marsh.risky', {}],
          ['log.route.ash_forest.safe', {}],
          ['log.route.ash_forest.risky', {}]
        ];
        for (var si = 0; si < sampleChecks.length; si++) {
          var sk = sampleChecks[si][0];
          var sp = sampleChecks[si][1];
          var enStr = I18n.t('en', sk, sp);
          var koStr = I18n.t('ko', sk, sp);
          assert(enStr && !/\{[^}]+\}/.test(enStr), 'EN unresolved in ' + sk);
          checkKo(koStr, 'KO ' + sk);
        }

        // Verify both choice screens (drowned_marsh & ash_forest) in EN and KO fit cleanly inside 1280x720
        var areas = ['drowned_marsh', 'ash_forest'];
        var langs = ['en', 'ko'];
        for (var ai = 0; ai < areas.length; ai++) {
          var areaId = areas[ai];
          var choices = Route.getRouteChoicesForArea(areaId);
          assertEqual(choices.length, 2, areaId + ' offers exactly 2 cards');

          for (var li = 0; li < langs.length; li++) {
            var lang = langs[li];
            var titleText = I18n.t(lang, 'route.' + areaId + '.title');
            var storyText = I18n.t(lang, 'route.' + areaId + '.story');
            assert(titleText.length > 0 && titleText.length <= 48, lang + ' ' + areaId + ' title compact');
            assert(storyText.length > 0 && storyText.length <= 120, lang + ' ' + areaId + ' story compact');
            if (lang === 'ko') {
              checkKo(titleText, 'KO title ' + areaId);
              checkKo(storyText, 'KO story ' + areaId);
            }

            // Estimate vertical height inside .route-modal (720px max-width, 2 side-by-side ~320px cards)
            var maxCardHeight = 0;
            for (var ci = 0; ci < choices.length; ci++) {
              var ch = choices[ci];
              var cTag = I18n.t(lang, ch.tagKey);
              var cTitle = I18n.t(lang, ch.titleKey);
              var cStory = I18n.t(lang, ch.storyKey);
              if (lang === 'ko') {
                checkKo(cTag, 'KO tag ' + areaId + '.' + ch.id);
                checkKo(cTitle, 'KO name ' + areaId + '.' + ch.id);
                checkKo(cStory, 'KO story ' + areaId + '.' + ch.id);
              }
              var charsPerLine = lang === 'ko' ? 20 : 38;
              var storyLines = Math.ceil(cStory.length / charsPerLine);
              var effectLines = 0;
              for (var ei = 0; ei < ch.effects.length; ei++) {
                var efText = I18n.t(lang, ch.effects[ei].key, ch.effects[ei].params);
                assert(efText && !/\{[^}]+\}/.test(efText), lang + ' unresolved effect ' + ch.effects[ei].key);
                if (lang === 'ko') checkKo(efText, 'KO effect ' + ch.effects[ei].key);
                effectLines += Math.ceil(efText.length / charsPerLine);
              }
              // Card height = padding(24) + head(18) + title(22) + story + preview box + gaps
              var cardH = 24 + 18 + 22 + storyLines * 18 + 16 + effectLines * 17 + 24;
              if (cardH > maxCardHeight) maxCardHeight = cardH;
            }
            // Modal height = modal padding(32) + header(72) + cards + footer(44)
            var modalH = 32 + 72 + maxCardHeight + 44;
            assert(
              modalH <= 640,
              lang + ' ' + areaId + ' route choice modal estimated height ' + modalH + 'px must fit easily in 720px viewport'
            );
          }
        }
      }
    }
  ];

  function runAllTests() {
    var results = [];
    var passed = 0;
    var failed = 0;
    for (var i = 0; i < TESTS.length; i++) {
      var t = TESTS[i];
      var t0 = Date.now();
      try {
        if (t.plainFloors) NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = false;
        try {
          t.run();
        } finally {
          NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = true;
        }
        passed++;
        results.push({ name: t.name, ok: true, ms: Date.now() - t0 });
      } catch (err) {
        failed++;
        results.push({
          name: t.name,
          ok: false,
          ms: Date.now() - t0,
          error: err && err.message ? err.message : String(err)
        });
      }
    }
    return {
      total: TESTS.length,
      passed: passed,
      failed: failed,
      results: results
    };
  }

  NS.TestsRoute = {
    TESTS: TESTS,
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsRoute;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
