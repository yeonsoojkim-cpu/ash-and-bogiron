(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);
  var Input = NS.Input || (typeof require === 'function' ? require('./input.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var Progress = NS.Progress || (typeof require === 'function' ? require('./progress.js') : null);
  var Waypoint = NS.Waypoint || (typeof require === 'function' ? require('./waypoint.js') : null);
  var Bestiary = NS.Bestiary || (typeof require === 'function' ? require('./bestiary.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);
  var Tutorial = NS.Tutorial || (typeof require === 'function' ? require('./tutorial.js') : null);
  var Renderer = NS.Renderer || (typeof require === 'function' ? require('./renderer.js') : null);

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error(
        (message ? message + ': ' : '') +
          'expected ' +
          JSON.stringify(expected) +
          ', got ' +
          JSON.stringify(actual)
      );
    }
  }

  function makeMockStore(initial) {
    var data = initial ? Object.assign({}, initial) : {};
    var writes = 0;
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
      setItem: function (k, v) {
        writes++;
        data[k] = String(v);
      },
      removeItem: function (k) {
        writes++;
        delete data[k];
      },
      getWrites: function () {
        return writes;
      },
      dump: function () {
        return Object.assign({}, data);
      }
    };
  }

  function makeThrowingStore() {
    return {
      getItem: function () {
        throw new Error('Storage blocked');
      },
      setItem: function () {
        throw new Error('Storage full or blocked');
      },
      removeItem: function () {
        throw new Error('Storage blocked');
      }
    };
  }

  function makeMockCanvas() {
    var noop = function () {};
    var mockGrad = { addColorStop: noop };
    var mockCtx = {
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      setTransform: noop,
      fillRect: noop,
      rect: noop,
      strokeRect: noop,
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      ellipse: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      setLineDash: noop,
      fillText: noop,
      strokeText: noop,
      drawImage: noop,
      measureText: function (s) {
        return { width: String(s || '').length * 8 };
      },
      createRadialGradient: function () {
        return mockGrad;
      }
    };
    return {
      width: 864,
      height: 528,
      getContext: function () {
        return mockCtx;
      }
    };
  }

  function setupArena(seed, options) {
    var state = Engine.createGame(seed || 'PROG-ARENA', options || {});
    var w = 15;
    var h = 11;
    var tiles = new Uint8Array(w * h);
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        tiles[MapGen.idx(x, y, w)] = MapGen.TILE.FLOOR;
      }
    }
    state.map = {
      floor: state.floor,
      width: w,
      height: h,
      tiles: tiles,
      explored: new Uint8Array(w * h),
      rooms: [{ x: 1, y: 1, w: w - 2, h: h - 2 }],
      startPos: { x: 3, y: 5 },
      stairsPos: null,
      bossPos: null,
      items: [],
      monsters: []
    };
    state.player.x = 3;
    state.player.y = 5;
    state.pendingRoots = [];
    state.pendingAims = [];
    state.pendingBursts = [];
    Engine.recomputeFov(state);
    return state;
  }

  var TESTS = [
    {
      name: 'Merit: sums, thresholds, several levels in one run, first-run guarantee, no double award, no tutorial/abandon, broken storage',
      run: function () {
        // 1. Merit formula: 10/floor + 2/kill + 40/boss
        var calc = Progress.computeRunMerit({ floor: 5, kills: 17, bossesSlain: 1 });
        assertEqual(calc.floorPoints, 50, '5 floors = 50');
        assertEqual(calc.killPoints, 34, '17 kills = 34');
        assertEqual(calc.bossPoints, 40, '1 boss = 40');
        assertEqual(calc.total, 124, 'Total 124');

        // 2. First-run guarantee: even Floor 1, 0 kills, 0 bosses (10 merit) unlocks Level 1 (Swordsman)
        var store1 = makeMockStore();
        var run1 = Engine.createGame('MERIT-1');
        run1.status = 'dead';
        run1.floor = 1;
        run1.kills = 0;
        run1.bossesSlain = 0;
        var res1 = Progress.awardRunMerit(run1, store1);
        assert(res1 !== null, 'First finished run awards merit');
        assertEqual(res1.earned, 10, 'Floor 1 with 0 kills gives 10 merit');
        assertEqual(res1.newUnlocks.length, 1, 'Level 1 unlocked on first run');
        assertEqual(res1.newUnlocks[0].id, 'kit_swordsman', 'Level 1 is Swordsman');
        assertEqual(res1.progress.nextEntry.id, 'kit_firekeeper', 'Next is Fire-keeper');
        assertEqual(res1.progress.missing, 50, '50 merit missing for Fire-keeper (60 - 10)');
        assert(Storage.hasUnlock('kit_swordsman', store1), 'Unlock persisted via existing unlock list');

        // 3. No double award on the same finished run
        var dup = Progress.awardRunMerit(run1, store1);
        assertEqual(dup, null, 'Second awardRunMerit call must return null');
        assertEqual(Storage.loadMerit(store1).merit, 10, 'Merit total unchanged on duplicate call');
        assertEqual(Storage.loadMerit(store1).runsFinished, 1, 'Runs count unchanged on duplicate call');

        // 4. Easy mode earns merit identically to Normal
        var runEasy = Engine.createGame('MERIT-EASY', { difficulty: 'easy' });
        runEasy.status = 'dead';
        runEasy.floor = 3;
        runEasy.kills = 10;
        runEasy.bossesSlain = 0;
        var resEasy = Progress.awardRunMerit(runEasy, store1);
        assertEqual(resEasy.earned, 50, 'Easy run: 30 + 20 = 50 merit');
        assertEqual(resEasy.afterMerit, 60, 'Total merit reaches exact threshold 60');
        assertEqual(resEasy.newUnlocks.length, 1, 'Exact threshold 60 unlocks Level 2');
        assertEqual(resEasy.newUnlocks[0].id, 'kit_firekeeper', 'Level 2 is Fire-keeper');

        // 5. One big run opens several levels at once (60 -> 460+: unlocks levels 3, 4, 5, 6 in one run!)
        var bigStore = makeMockStore();
        var bigRun = Engine.createGame('MERIT-BIG');
        bigRun.status = 'victory';
        bigRun.floor = 9;
        bigRun.kills = 65;
        bigRun.bossesSlain = 2; // 90 + 130 + 80 = 300 -> unlocks levels 1, 2, 3, 4 (threshold 220)!
        var bigRes = Progress.awardRunMerit(bigRun, bigStore);
        assertEqual(bigRes.earned, 300, 'Big run earns 300 merit');
        assertEqual(
          bigRes.newUnlocks.map(function (u) { return u.id; }).join(','),
          'kit_swordsman,kit_firekeeper,kit_crossbowman,perk_ember_mark',
          'Single run opens levels 1-4 in exact order'
        );
        assertEqual(bigRes.progress.complete, false, 'Not yet complete at 300');
        assertEqual(bigRes.progress.nextEntry.id, 'perk_turning_blade', 'Next unlock is Turning Blade');
        assertEqual(bigRes.progress.missing, 30, '30 merit missing for 330');

        // Finish track (300 + 160 = 460 -> unlocks levels 5 & 6 -> Track complete!)
        var bigRun2 = Engine.createGame('MERIT-BIG-2');
        bigRun2.status = 'victory';
        bigRun2.floor = 8;
        bigRun2.kills = 20;
        bigRun2.bossesSlain = 1; // 80 + 40 + 40 = 160 -> 460!
        var bigRes2 = Progress.awardRunMerit(bigRun2, bigStore);
        assertEqual(bigRes2.afterMerit, 460, 'Reaches 460');
        assertEqual(
          bigRes2.newUnlocks.map(function (u) { return u.id; }).join(','),
          'perk_turning_blade,perk_hunters_rhythm',
          'Opens levels 5 & 6'
        );
        assertEqual(bigRes2.progress.complete, true, 'Track complete at 460');

        // 6. Merit never shrinks
        Storage.saveMerit({ merit: 10, runsFinished: 0 }, bigStore);
        assertEqual(Storage.loadMerit(bigStore).merit, 460, 'Merit must never shrink');
        assertEqual(Storage.loadMerit(bigStore).runsFinished, 2, 'runsFinished must never shrink');

        // 7. No award from tutorial or abandoned/in-progress runs
        var tutState = Tutorial.createTutorialState();
        tutState.status = 'victory';
        var tutStore = makeMockStore();
        assertEqual(Progress.awardRunMerit(tutState, tutStore), null, 'Tutorial must never award merit');
        assertEqual(tutStore.getWrites(), 0, 'Tutorial must not write storage');

        var abandonedStatuses = ['playing', 'levelup', 'waypoint', 'village'];
        for (var i = 0; i < abandonedStatuses.length; i++) {
          var ab = Engine.createGame('ABANDON-' + i);
          ab.status = abandonedStatuses[i];
          ab.floor = 5;
          ab.kills = 20;
          assertEqual(Progress.awardRunMerit(ab, tutStore), null, 'Status ' + abandonedStatuses[i] + ' gives no merit');
        }
        assertEqual(tutStore.getWrites(), 0, 'Abandoned runs must not write storage');

        // 8. Broken, corrupt, and missing storage handled safely without throwing
        var corruptStore = makeMockStore();
        corruptStore.setItem(Storage.MERIT_STORAGE_KEY, '{not-json');
        corruptStore.setItem(Storage.UNLOCKS_STORAGE_KEY, 'not-an-array');
        assertEqual(Storage.loadMerit(corruptStore).merit, 0, 'Corrupt merit falls back to 0');
        assertEqual(Storage.loadUnlocks(corruptStore).length, 0, 'Corrupt unlocks falls back to []');

        corruptStore.setItem(Storage.MERIT_STORAGE_KEY, JSON.stringify({ merit: -50, runsFinished: 'bad' }));
        assertEqual(Storage.loadMerit(corruptStore).merit, 0, 'Negative merit sanitized to 0');
        assertEqual(Storage.loadMerit(corruptStore).runsFinished, 0, 'Bad runsFinished sanitized to 0');

        var throwStore = makeThrowingStore();
        var throwRun = Engine.createGame('MERIT-THROW');
        throwRun.status = 'dead';
        var throwRes = Progress.awardRunMerit(throwRun, throwStore);
        assert(throwRes !== null && throwRes.earned === 10, 'Throwing storage still computes merit safely');

        var nullRun = Engine.createGame('MERIT-NULL');
        nullRun.status = 'dead';
        var nullRes = Progress.awardRunMerit(nullRun, null);
        assert(nullRes !== null && nullRes.earned === 10, 'Missing (null) storage works safely');
      }
    },
    {
      name: 'Starting kits: exact starts, locked/unknown fallback, Easy mode with every kit, save round trip & old save',
      run: function () {
        var allKitUnlocks = ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'];

        // 1. Default Prisoner
        var pGame = Engine.createGame('KIT-P', { unlocked: allKitUnlocks, kit: 'prisoner' });
        assertEqual(pGame.kit, 'prisoner');
        assertEqual(pGame.player.hp, 42);
        assertEqual(pGame.player.maxHp, 42);
        assertEqual(pGame.player.stamina, 10);
        assertEqual(pGame.player.maxStamina, 10);
        assertEqual(pGame.player.baseDamage, 7);
        assertEqual(pGame.player.potions, 2);
        assertEqual(pGame.player.oils, 2);
        assertEqual(pGame.player.crossbowLoaded, true);
        assertEqual(pGame.player.loadedBolt, 'normal');
        assertEqual(pGame.player.bolts, 5);
        assertEqual(pGame.player.boltsFire, 0);
        assertEqual(pGame.player.boltsBarbed, 0);

        // 2. Swordsman: base damage 8, 3 oils; crossbow unloaded with 0 bolts
        var sGame = Engine.createGame('KIT-S', { unlocked: allKitUnlocks, kit: 'swordsman' });
        assertEqual(sGame.kit, 'swordsman');
        assertEqual(sGame.player.hp, 42);
        assertEqual(sGame.player.maxStamina, 10);
        assertEqual(sGame.player.baseDamage, 8);
        assertEqual(sGame.player.potions, 2);
        assertEqual(sGame.player.oils, 3);
        assertEqual(sGame.player.crossbowLoaded, false);
        assertEqual(sGame.player.loadedBolt, null);
        assertEqual(sGame.player.bolts, 0);
        assertEqual(sGame.player.boltsFire, 0);
        assertEqual(sGame.player.boltsBarbed, 0);

        // 3. Fire-keeper: 13 max stamina, 3 potions; 0 oils, 2 bolts
        var fGame = Engine.createGame('KIT-F', { unlocked: allKitUnlocks, kit: 'firekeeper' });
        assertEqual(fGame.kit, 'firekeeper');
        assertEqual(fGame.player.hp, 42);
        assertEqual(fGame.player.stamina, 13);
        assertEqual(fGame.player.maxStamina, 13);
        assertEqual(fGame.player.baseDamage, 7);
        assertEqual(fGame.player.potions, 3);
        assertEqual(fGame.player.oils, 0);
        assertEqual(fGame.player.crossbowLoaded, true);
        assertEqual(fGame.player.bolts, 2);

        // 4. Crossbowman: 10 bolts, 3 fire bolts, 3 barbed bolts; base damage 6, 0 oils
        var cGame = Engine.createGame('KIT-C', { unlocked: allKitUnlocks, kit: 'crossbowman' });
        assertEqual(cGame.kit, 'crossbowman');
        assertEqual(cGame.player.hp, 42);
        assertEqual(cGame.player.maxStamina, 10);
        assertEqual(cGame.player.baseDamage, 6);
        assertEqual(cGame.player.potions, 2);
        assertEqual(cGame.player.oils, 0);
        assertEqual(cGame.player.crossbowLoaded, true);
        assertEqual(cGame.player.bolts, 10);
        assertEqual(cGame.player.boltsFire, 3);
        assertEqual(cGame.player.boltsBarbed, 3);

        // 5. Locked & unknown kits fall back to prisoner
        var lockedS = Engine.createGame('KIT-LOCKED', { unlocked: [], kit: 'swordsman' });
        assertEqual(lockedS.kit, 'prisoner', 'Locked kit falls back to prisoner');
        assertEqual(lockedS.player.baseDamage, 7, 'Locked kit uses prisoner stats');
        assertEqual(lockedS.player.bolts, 5, 'Locked kit uses prisoner bolts');

        var unkGame = Engine.createGame('KIT-UNK', { unlocked: allKitUnlocks, kit: 'necromancer' });
        assertEqual(unkGame.kit, 'prisoner', 'Unknown kit falls back to prisoner');

        // 6. Easy mode gives 63 HP with every kit while preserving kit specifics
        var kitIds = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];
        for (var i = 0; i < kitIds.length; i++) {
          var eg = Engine.createGame('KIT-EASY-' + i, {
            unlocked: allKitUnlocks,
            kit: kitIds[i],
            difficulty: 'easy'
          });
          assertEqual(eg.kit, kitIds[i], 'Easy preserves kit ' + kitIds[i]);
          assertEqual(eg.player.hp, 63, 'Easy gives 63 HP for ' + kitIds[i]);
          assertEqual(eg.player.maxHp, 63, 'Easy gives 63 max HP for ' + kitIds[i]);
        }

        // 7. Save round trip preserves kit; old save without kit loads as prisoner
        var store = makeMockStore();
        assertEqual(Save.saveGame(cGame, store), true, 'Crossbowman save succeeds');
        assertEqual(Save.getSaveSummary(store).kit, 'crossbowman', 'Save summary includes kit');
        var loadedC = Save.loadGame(store);
        assertEqual(loadedC.kit, 'crossbowman', 'Restored kit matches crossbowman');
        assertEqual(loadedC.player.boltsFire, 3, 'Restored fire bolts');
        assertEqual(loadedC.player.boltsBarbed, 3, 'Restored barbed bolts');

        var legacyPayload = Save.serializeState(pGame);
        delete legacyPayload.kit;
        var legacyLoaded = Save.deserializeState(JSON.stringify(legacyPayload));
        assert(legacyLoaded !== null, 'Legacy save without kit deserializes');
        assertEqual(legacyLoaded.kit, 'prisoner', 'Legacy save without kit defaults to prisoner');
      }
    },
    {
      name: 'New perks: Ember Mark, Turning Blade, Hunter\'s Rhythm bonuses, expiry, bosses, pre-reduction, save round trip & lock gating',
      run: function () {
        // 1. Locked perks NEVER enter the pool; unlocked perks DO enter the pool
        var lockedIds = { ember_mark: true, turning_blade: true, hunters_rhythm: true };
        var stLocked = setupArena('PERK-LOCK-1', { unlocked: [] });
        // Give player all 10 base perks -> on floor 1, 0 perks remain when new 3 are locked!
        stLocked.player.perks = Content.PERKS.filter(function (pk) {
          return !pk.minFloor && !pk.requiresUnlock;
        }).map(function (pk) { return pk.id; });
        stLocked.player.xp = stLocked.player.nextXp - 1;
        var fodderL = MapGen.makeMonster('wolf', 'pl_w', 4, 5, 1);
        fodderL.hp = 1;
        stLocked.map.monsters = [fodderL];
        Engine.stepTurn(stLocked, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stLocked.status, 'playing', 'Locked perks must not appear in level-up pool');

        // Same setup with all 3 perks unlocked -> offers exactly those 3 perks!
        var stUnlocked = setupArena('PERK-UNLOCK-1', {
          unlocked: ['perk_ember_mark', 'perk_turning_blade', 'perk_hunters_rhythm']
        });
        stUnlocked.player.perks = stLocked.player.perks.slice();
        stUnlocked.player.xp = stUnlocked.player.nextXp - 1;
        var fodderU = MapGen.makeMonster('wolf', 'pu_w', 4, 5, 1);
        fodderU.hp = 1;
        stUnlocked.map.monsters = [fodderU];
        Engine.stepTurn(stUnlocked, { type: 'move', dx: 1, dy: 0 });
        assertEqual(stUnlocked.status, 'levelup', 'Unlocked perks enter pool');
        assertEqual(stUnlocked.pendingPerks.length, 3, 'All 3 unlocked perks offered');
        for (var p = 0; p < stUnlocked.pendingPerks.length; p++) {
          assert(lockedIds[stUnlocked.pendingPerks[p].id], 'Offered perk is one of the 3 unlocked');
        }

        // 2. Ember Mark: fire marks for 3 turns, +7 melee (pre-reduction), +7 bolt, consumes mark, expires after 3 turns, counts for boss
        var stEm = setupArena('PERK-EMBER');
        stEm.player.perks = ['ember_mark'];
        stEm.player.facing = { dx: 1, dy: 0 };
        var boss = MapGen.makeMonster('boss', 'em_boss', 5, 5, 5, 'Old Snag-Crown', 0);
        boss.hp = 90;
        boss.rootCooldown = 99;
        boss.summonCooldown = 99;
        stEm.map.monsters = [boss];
        Engine.recomputeFov(stEm);

        Engine.stepTurn(stEm, { type: 'fire' }); // fire deals 8 -> 82 HP, marks boss for 3 turns!
        assertEqual(boss.emberMarkTurns, 3, 'Fire applies 3-turn Ember Mark on boss');

        // Wrong blade (steel vs cursed boss): raw 7 + 7 = 14 -> floor(14 * 0.35) = 4 (vs floor(7 * 0.35) = 2)
        stEm.player.blade = 'steel';
        assertEqual(Engine.computePlayerMeleeDamage(stEm, boss).damage, 4, 'Ember Mark applies BEFORE wrong-blade reduction');
        // Right blade (silver vs cursed boss): 7 + 7 = 14
        stEm.player.blade = 'silver';
        assertEqual(Engine.computePlayerMeleeDamage(stEm, boss).damage, 14, 'Ember Mark adds +7 on right blade vs boss');

        // Move next to boss and hit with melee -> consumes mark!
        boss.x = 4;
        boss.y = 5;
        var hpBeforeEmMelee = boss.hp;
        Engine.stepTurn(stEm, { type: 'move', dx: 1, dy: 0 });
        assertEqual(hpBeforeEmMelee - boss.hp, 14, 'Melee hit deals 7+7=14 on marked boss');
        assertEqual(boss.emberMarkTurns, 0, 'Melee hit consumes Ember Mark');

        // Test Ember Mark + Crossbow bolt (+7, consumes mark)
        boss.emberMarkTurns = 3;
        boss.x = 6;
        boss.y = 5;
        stEm.player.facing = { dx: 1, dy: 0 };
        stEm.player.crossbowLoaded = true;
        stEm.player.loadedBolt = 'normal';
        var hpBeforeBolt = boss.hp;
        Engine.stepTurn(stEm, { type: 'crossbow' });
        assertEqual(hpBeforeBolt - boss.hp, 16, 'Bolt deals 9+7=16 on marked boss');
        assertEqual(boss.emberMarkTurns, 0, 'Bolt hit consumes Ember Mark');

        // Test Ember Mark expiry after 3 turns + Save round trip
        var stEmExp = setupArena('PERK-EMBER-EXP');
        stEmExp.player.perks = ['ember_mark'];
        stEmExp.player.facing = { dx: 1, dy: 0 };
        var dr = MapGen.makeMonster('drowned', 'em_dr', 5, 5, 1);
        dr.hp = 50;
        dr.maxHp = 50;
        stEmExp.map.monsters = [dr];
        Engine.stepTurn(stEmExp, { type: 'fire' });
        assertEqual(dr.emberMarkTurns, 3, 'Turn 0: mark is 3');
        var emStore = makeMockStore();
        Save.saveGame(stEmExp, emStore);
        var loadedEm = Save.loadGame(emStore);
        assertEqual(loadedEm.map.monsters[0].emberMarkTurns, 3, 'Save round trip preserves emberMarkTurns');
        Engine.stepTurn(loadedEm, { type: 'wait' });
        assertEqual(loadedEm.map.monsters[0].emberMarkTurns, 2, 'Turn 1 wait: mark 3 -> 2');
        Engine.stepTurn(loadedEm, { type: 'wait' });
        assertEqual(loadedEm.map.monsters[0].emberMarkTurns, 1, 'Turn 2 wait: mark 2 -> 1');
        Engine.stepTurn(loadedEm, { type: 'wait' });
        assertEqual(loadedEm.map.monsters[0].emberMarkTurns, 0, 'Turn 3 wait: mark expired');

        // 3. Turning Blade: swap blade -> 2-turn window, +7 pre-reduction, consumed on first melee, expires after 2 turns, saved
        var stTb = setupArena('PERK-TURN');
        stTb.player.hp = 200;
        stTb.player.maxHp = 200;
        stTb.player.perks = ['turning_blade'];
        stTb.player.blade = 'steel';
        var tbBoss = MapGen.makeMonster('boss', 'tb_boss', 5, 5, 5, 'Old Snag-Crown', 0);
        tbBoss.hp = 90;
        tbBoss.rootCooldown = 99;
        tbBoss.summonCooldown = 99;
        stTb.map.monsters = [tbBoss];
        Engine.stepTurn(stTb, { type: 'swap_blade', blade: 'silver' });
        assertEqual(stTb.player.swapBonusTurns, 2, 'Swapping blades sets swapBonusTurns = 2');

        // Save round trip of swapBonusTurns
        var tbStore = makeMockStore();
        Save.saveGame(stTb, tbStore);
        var loadedTb = Save.loadGame(tbStore);
        assertEqual(loadedTb.player.swapBonusTurns, 2, 'Save round trip preserves swapBonusTurns');

        // Wrong-blade pre-reduction check: silver vs wolf (raw 7+7=14 -> floor(14*0.35)=4)
        var tbWolf = MapGen.makeMonster('wolf', 'tb_w', 8, 5, 1);
        assertEqual(Engine.computePlayerMeleeDamage(loadedTb, tbWolf).damage, 4, 'Turning Blade applies BEFORE wrong-blade reduction');

        // Turn 1 wait -> swapBonusTurns = 1; Turn 2 melee hits boss for 7+7=14 and consumes buff!
        Engine.stepTurn(loadedTb, { type: 'wait' });
        assertEqual(loadedTb.player.swapBonusTurns, 1, '1 turn left after 1 wait');
        var b2 = loadedTb.map.monsters[0];
        b2.x = loadedTb.player.x + 1;
        b2.y = loadedTb.player.y;
        var tbHpBefore = b2.hp;
        Engine.stepTurn(loadedTb, { type: 'move', dx: 1, dy: 0 });
        assertEqual(tbHpBefore - b2.hp, 14, 'Melee hit on turn 2 deals +7 vs boss');
        assertEqual(loadedTb.player.swapBonusTurns || 0, 0, 'Melee hit consumes Turning Blade');

        // Expiry check: swap, wait 2 turns -> expired
        Engine.stepTurn(loadedTb, { type: 'swap_blade', blade: 'steel' });
        assertEqual(loadedTb.player.swapBonusTurns, 2);
        Engine.stepTurn(loadedTb, { type: 'wait' });
        assertEqual(loadedTb.player.swapBonusTurns, 1);
        Engine.stepTurn(loadedTb, { type: 'wait' });
        assertEqual(loadedTb.player.swapBonusTurns || 0, 0, 'Turning Blade expires after 2 turns');

        // 4. Hunter's Rhythm: bolt kill reloads for free if bolt left; does not reload if 0 bolts left or non-lethal
        var stHr = setupArena('PERK-RHYTHM');
        stHr.player.perks = ['hunters_rhythm'];
        stHr.player.facing = { dx: 1, dy: 0 };
        stHr.player.crossbowLoaded = true;
        stHr.player.loadedBolt = 'normal';
        stHr.player.bolts = 2;
        var wKill = MapGen.makeMonster('wolf', 'hr_w1', 5, 5, 1);
        wKill.hp = 5;
        stHr.map.monsters = [wKill];
        var turnsBeforeHr = stHr.turns;
        Engine.stepTurn(stHr, { type: 'crossbow' });
        assertEqual(stHr.turns, turnsBeforeHr + 1, 'Shot took only 1 turn (reload was free)');
        assertEqual(stHr.player.crossbowLoaded, true, 'Hunter\'s Rhythm reloaded crossbow for free on bolt kill');
        assertEqual(stHr.player.bolts, 1, 'Free reload consumed 1 bolt from quiver');

        // Non-lethal hit does NOT reload
        var wSurv = MapGen.makeMonster('drowned', 'hr_d1', 5, 5, 1);
        wSurv.hp = 20;
        stHr.map.monsters = [wSurv];
        Engine.stepTurn(stHr, { type: 'crossbow' });
        assertEqual(wSurv.hp, 8, 'Hunter\'s Rhythm bolt deals 9+3=12');
        assertEqual(stHr.player.crossbowLoaded, false, 'Non-lethal bolt hit must not trigger free reload');

        // Bolt kill with 0 bolts left does NOT reload
        stHr.player.crossbowLoaded = true;
        stHr.player.loadedBolt = 'normal';
        stHr.player.bolts = 0;
        stHr.player.boltsFire = 0;
        stHr.player.boltsBarbed = 0;
        var wLast = MapGen.makeMonster('wolf', 'hr_w2', 5, 5, 1);
        wLast.hp = 5;
        stHr.map.monsters = [wLast];
        Engine.stepTurn(stHr, { type: 'crossbow' });
        assertEqual(stHr.player.crossbowLoaded, false, 'With 0 bolts left, crossbow stays unloaded');
      }
    },
    {
      name: 'Wayside shrine (Floor 3): once only, all 3 choices, reload while open, no turn passing, old save on F3, no double relics over 300 seeds',
      run: function () {
        function descendToFloor3(seed) {
          var g = Engine.createGame(seed);
          // Floor 1 -> Floor 2
          g.player.x = g.map.stairsPos.x;
          g.player.y = g.map.stairsPos.y;
          Engine.stepTurn(g, { type: 'stairs' });
          assertEqual(g.floor, 2);
          assertEqual(g.status, 'playing', 'Floor 2 does not trigger waypoint');
          // Floor 2 -> Floor 3
          g.player.x = g.map.stairsPos.x;
          g.player.y = g.map.stairsPos.y;
          Engine.stepTurn(g, { type: 'stairs' });
          assertEqual(g.floor, 3);
          assertEqual(g.status, 'waypoint', 'Arriving on floor 3 opens waypoint');
          return g;
        }

        // 1. Choice 0: Rest (heal 20, toxicity 0, no turn passes, no monster acts)
        var gRest = descendToFloor3('WP-REST-1');
        gRest.player.hp = 15;
        gRest.player.toxicity = 50;
        var restChoices = Waypoint.getWaypointChoices(gRest);
        assertEqual(restChoices[0].preview.hpBefore, 15);
        assertEqual(restChoices[0].preview.hpAfter, 35);
        assertEqual(restChoices[0].preview.toxBefore, 50);
        var turnsBeforeRest = gRest.turns;
        var monSnapshot = JSON.stringify(gRest.map.monsters.map(function (m) { return [m.x, m.y, m.energy]; }));
        var rRes = Engine.chooseWaypoint(gRest, 0);
        assertEqual(rRes.ok, true);
        assertEqual(gRest.status, 'playing');
        assertEqual(gRest.player.hp, 35, 'Rest heals 20 (15 -> 35)');
        assertEqual(gRest.player.toxicity, 0, 'Rest clears toxicity to 0');
        assertEqual(gRest.turns, turnsBeforeRest, 'No turn passes on waypoint choice');
        assertEqual(
          JSON.stringify(gRest.map.monsters.map(function (m) { return [m.x, m.y, m.energy]; })),
          monSnapshot,
          'No monster acts on waypoint choice'
        );
        // Once only: descending to floor 4 never triggers waypoint again
        gRest.player.x = gRest.map.stairsPos.x;
        gRest.player.y = gRest.map.stairsPos.y;
        Engine.stepTurn(gRest, { type: 'stairs' });
        assertEqual(gRest.floor, 4);
        assertEqual(gRest.status, 'playing', 'Floor 4 does not open waypoint');

        // 2. Choice 1: Supplies (+1 potion, +1 oil, +3 bolts respecting 10 cap)
        var gSup = descendToFloor3('WP-SUP-1');
        gSup.player.potions = 1;
        gSup.player.oils = 2;
        gSup.player.bolts = 9; // cap 10 -> gains only 1
        var supChoices = Waypoint.getWaypointChoices(gSup);
        assertEqual(supChoices[1].preview.boltsAfter, 10, 'Supplies preview respects 10-bolt cap');
        Engine.chooseWaypoint(gSup, 1);
        assertEqual(gSup.player.potions, 2, '+1 potion');
        assertEqual(gSup.player.oils, 3, '+1 oil');
        assertEqual(gSup.player.bolts, 10, 'Bolts capped at 10');

        // 3. Choice 2: Offering (-6 maxHp, hp capped, relic granted & counted as spawned) + Reload while open!
        var gOff = descendToFloor3('WP-OFF-1');
        gOff.player.hp = 42;
        gOff.player.maxHp = 42;
        var store = makeMockStore();
        assertEqual(Save.saveGame(gOff, store), true, 'Save while waypoint open succeeds');
        var reloadedOff = Save.loadGame(store);
        assert(reloadedOff !== null, 'Reload while waypoint open succeeds');
        assertEqual(reloadedOff.status, 'waypoint', 'Reloaded status is waypoint');
        assertEqual(
          reloadedOff.pendingWaypoint.relicId,
          gOff.pendingWaypoint.relicId,
          'Reloaded waypoint preserves exact relicId'
        );

        var offeredId = reloadedOff.pendingWaypoint.relicId;
        assert(offeredId !== null, 'Offering has an unowned unspawned non-marsh relic');
        var offeredDef = Content.getGearById(offeredId);
        var offRes = Engine.chooseWaypoint(reloadedOff, 2);
        assertEqual(offRes.ok, true);
        var expectedMax = 36 + (offeredDef.effects && offeredDef.effects.maxHp ? offeredDef.effects.maxHp : 0);
        assertEqual(reloadedOff.player.maxHp, expectedMax, 'Offering applies -6 max HP (plus any relic maxHp)');
        assert(reloadedOff.player.hp <= reloadedOff.player.maxHp, 'HP capped at new maxHp');
        assert(reloadedOff.player.gear.indexOf(offeredId) !== -1, 'Relic added to player gear');
        assertEqual(reloadedOff.spawnedGearIds[offeredId], true, 'Relic marked as spawned');

        // 4. Disabled Offering when all non-marsh relics already owned/spawned
        var gNoRelic = descendToFloor3('WP-NORELIC');
        for (var gi = 0; gi < Content.GEAR.length; gi++) {
          if (!Content.GEAR[gi].marshOnly) {
            gNoRelic.spawnedGearIds[Content.GEAR[gi].id] = true;
          }
        }
        Waypoint.openWaypoint(gNoRelic);
        var noRelChoices = Waypoint.getWaypointChoices(gNoRelic);
        assertEqual(noRelChoices[2].disabled, true, 'Offering disabled when no non-marsh relics remain');
        assertEqual(Engine.chooseWaypoint(gNoRelic, 2).ok, false, 'Choosing disabled Offering is rejected');
        assertEqual(gNoRelic.status, 'waypoint', 'Remains on waypoint after disabled choice');

        // 5. Old save already on floor 3 (without waypointDone) never gets the choice
        var oldOnF3 = Engine.createGame('WP-OLD-F3');
        oldOnF3.floor = 3;
        oldOnF3.map = Engine.buildFloorForState(oldOnF3, 3);
        oldOnF3.player.x = oldOnF3.map.startPos.x;
        oldOnF3.player.y = oldOnF3.map.startPos.y;
        var rawOld = Save.serializeState(oldOnF3);
        delete rawOld.waypointDone;
        delete rawOld.pendingWaypoint;
        var loadedOldF3 = Save.deserializeState(JSON.stringify(rawOld));
        assertEqual(loadedOldF3.waypointDone, true, 'Old save already on floor 3 marks waypointDone = true');
        assertEqual(loadedOldF3.status, 'playing', 'Old save on floor 3 does not open waypoint');

        // 6. Relic never doubled across floors 1-5 over 300 seeds when taking Offering!
        for (var s = 1; s <= 300; s++) {
          var g300 = Engine.createGame('WP-RELIC-300-' + s);
          var seenRelics = {};
          function recordMapRelics(map, floorLabel) {
            for (var ii = 0; ii < map.items.length; ii++) {
              var it = map.items[ii];
              if (it.type === 'gear' && it.gearId) {
                assert(!seenRelics[it.gearId], 'Seed ' + s + ' doubled relic ' + it.gearId + ' on ' + floorLabel);
                seenRelics[it.gearId] = true;
              }
            }
          }
          recordMapRelics(g300.map, 'F1');

          // Descend F1 -> F2 -> F3
          g300.player.x = g300.map.stairsPos.x;
          g300.player.y = g300.map.stairsPos.y;
          Engine.stepTurn(g300, { type: 'stairs' });
          recordMapRelics(g300.map, 'F2');

          g300.player.x = g300.map.stairsPos.x;
          g300.player.y = g300.map.stairsPos.y;
          Engine.stepTurn(g300, { type: 'stairs' });
          recordMapRelics(g300.map, 'F3');
          assertEqual(g300.status, 'waypoint', 'Seed ' + s + ' opened waypoint on F3');

          var offRelicId = g300.pendingWaypoint.relicId;
          assert(offRelicId && !seenRelics[offRelicId], 'Seed ' + s + ' offered already-spawned relic ' + offRelicId);
          seenRelics[offRelicId] = true;
          var chRes = Engine.chooseWaypoint(g300, 2);
          assertEqual(chRes.ok, true, 'Seed ' + s + ' Offering succeeded');

          // Descend F3 -> F4 -> F5 and ensure offered relic never appears again!
          g300.player.x = g300.map.stairsPos.x;
          g300.player.y = g300.map.stairsPos.y;
          Engine.stepTurn(g300, { type: 'stairs' });
          recordMapRelics(g300.map, 'F4');

          g300.player.x = g300.map.stairsPos.x;
          g300.player.y = g300.map.stairsPos.y;
          Engine.stepTurn(g300, { type: 'stairs' });
          recordMapRelics(g300.map, 'F5');
        }
      }
    },
    {
      name: 'Bestiary: knowledge levels (unseen/seen/killed/killed-by), live stats, write-only-on-change & no tutorial entries',
      run: function () {
        assertEqual(Bestiary.ORDER.length, 18, 'Bestiary covers all 18 monsters');
        var store = makeMockStore();

        // 1. Fresh bestiary: all 13 unseen (level 0), known 0 / 13
        var data0 = Storage.loadBestiary(store);
        assertEqual(Bestiary.countKnown(data0), 0, 'Starts at 0 / 13 known');
        for (var i = 0; i < Bestiary.ORDER.length; i++) {
          assertEqual(Bestiary.getKnowledgeLevel(data0, Bestiary.ORDER[i]), 0);
        }

        // 2. Seeing a monster in a real run -> level 1, logs bestiary_added once, writes storage once
        var st = setupArena('BEST-1');
        var wolf = MapGen.makeMonster('wolf', 'b_w1', 5, 5, 1);
        st.map.monsters = [wolf];
        Engine.recomputeFov(st);

        var s1 = Bestiary.syncTurnToStorage(st, [], store);
        assertEqual(s1.changed, true, 'First sighting marks changed');
        assertEqual(s1.newlySeen.join(','), 'wolf', 'Wolf newly seen');
        assertEqual(store.getWrites(), 1, 'Storage written once on first sighting');
        assert(
          st.log.some(function (l) { return l.key === 'log.bestiary_added' && l.params.monsterKind === 'wolf'; }),
          'Short log line added on first sight'
        );

        var det1 = Bestiary.getMonsterDetails(Storage.loadBestiary(store), 'wolf');
        assertEqual(det1.level, 1, 'Seen wolf is level 1');
        assertEqual(det1.swordKey, '1', 'Wolf weak to Steel [1]');
        assertEqual(det1.hp, Content.MONSTERS.wolf.hp, 'HP read live from Content.MONSTERS');
        assertEqual(Bestiary.countKnown(Storage.loadBestiary(store)), 1, 'Known 1 / 9');

        // Second turn seeing the same wolf -> NO storage write!
        var s2 = Bestiary.syncTurnToStorage(st, [], store);
        assertEqual(s2.changed, false, 'No change on repeat sighting');
        assertEqual(store.getWrites(), 1, 'Storage NOT written when nothing changed');

        // 3. Killing the wolf -> level 2, kills = 1
        wolf.hp = 1;
        st.player.blade = 'steel';
        st.player.x = 4;
        st.player.y = 5;
        var killRes = Engine.stepTurn(st, { type: 'move', dx: 1, dy: 0 });
        var s3 = Bestiary.syncTurnToStorage(st, killRes.events, store);
        assertEqual(s3.changed, true, 'Kill updates bestiary');
        assertEqual(store.getWrites(), 2, 'Storage written on kill');
        var det2 = Bestiary.getMonsterDetails(Storage.loadBestiary(store), 'wolf');
        assertEqual(det2.level, 2, 'Killed wolf reaches level 2');
        assertEqual(det2.kills, 1, 'Wolf kills = 1');
        assertEqual(det2.deaths, 0, 'Wolf deaths = 0');

        // 4. Being killed by a drowned one -> level 2, deaths = 1
        var stDie = setupArena('BEST-DIE');
        stDie.player.hp = 1;
        var dr = MapGen.makeMonster('drowned', 'b_dr', 4, 5, 1);
        dr.awake = true;
        dr.energy = 50;
        stDie.map.monsters = [dr];
        Engine.recomputeFov(stDie);
        var dieRes = Engine.stepTurn(stDie, { type: 'wait' });
        assertEqual(stDie.status, 'dead');
        Bestiary.syncTurnToStorage(stDie, dieRes.events, store);
        var detDr = Bestiary.getMonsterDetails(Storage.loadBestiary(store), 'drowned');
        assertEqual(detDr.level, 2, 'Killed by drowned reaches level 2');
        assertEqual(detDr.swordKey, '2', 'Drowned weak to Silver [2]');
        assertEqual(detDr.deaths, 1, 'Drowned deaths = 1');
        assertEqual(Bestiary.countKnown(Storage.loadBestiary(store)), 2, 'Known 2 / 9');

        // 5. Tutorial NEVER adds bestiary entries or writes storage
        var tutStore = makeMockStore();
        var tut = Tutorial.createTutorialState();
        var tSync = Bestiary.syncTurnToStorage(tut, [{ type: 'monster_die', kind: 'wolf', countKill: true }], tutStore);
        assertEqual(tSync.changed, false, 'Tutorial never records bestiary');
        assertEqual(tutStore.getWrites(), 0, 'Tutorial never writes bestiary storage');
      }
    },
    {
      name: 'Unchanged floors, monsters, items and perk choices for a default player over 200 seeds compared with pre-edit baseline',
      plainFloors: true, // checks the floors underneath, without the added packs
      run: function () {
        var parts = [];
        for (var s = 1; s <= 200; s++) {
          var seed = 'V12-BASE-' + s;
          var g = Engine.createGame(seed);
          var floorData = [];
          for (var f = 1; f <= 9; f++) {
            var m = f === 1 ? g.map : Engine.buildFloorForState(g, f);
            floorData.push({
              f: f,
              t: RNG.hashSeed(JSON.stringify(Array.from(m.tiles))),
              g: m.gas ? RNG.hashSeed(JSON.stringify(Array.from(m.gas))) : 0,
              s: m.startPos,
              st: m.stairsPos,
              b: m.bossPos,
              i: m.items.map(function (it) { return [it.type, it.gearId, it.x, it.y, it.count || 0, it.boltType || '']; }),
              m: m.monsters.map(function (mo) { return [mo.kind, mo.x, mo.y, mo.hp, mo.atk, !!mo.veteran]; })
            });
          }
          var gp1 = Engine.createGame(seed);
          gp1.player.xp = gp1.player.nextXp - 1;
          gp1.player.blade = 'steel';
          var w1 = MapGen.makeMonster('wolf', 'b_w1', gp1.player.x + 1, gp1.player.y, 1);
          w1.hp = 1;
          gp1.map.tiles[MapGen.idx(gp1.player.x + 1, gp1.player.y, gp1.map.width)] = MapGen.TILE.FLOOR;
          gp1.map.monsters = [w1];
          Engine.stepTurn(gp1, { type: 'move', dx: 1, dy: 0 });
          var perksF1 = gp1.pendingPerks ? gp1.pendingPerks.map(function (pk) { return pk.id; }) : [];

          g.floor = 6;
          g.player.xp = g.player.nextXp - 1;
          g.player.blade = 'steel';
          var w6 = MapGen.makeMonster('wolf', 'b_w6', g.player.x + 1, g.player.y, 6);
          w6.hp = 1;
          g.map.tiles[MapGen.idx(g.player.x + 1, g.player.y, g.map.width)] = MapGen.TILE.FLOOR;
          g.map.monsters = [w6];
          Engine.stepTurn(g, { type: 'move', dx: 1, dy: 0 });
          var perksF6 = g.pendingPerks ? g.pendingPerks.map(function (pk) { return pk.id; }) : [];

          parts.push(RNG.hashSeed(JSON.stringify({
            // v24 changed only the first contract's pay (42 -> 30); undo that so the old baseline still proves the rest
            c: JSON.parse(JSON.stringify(g.contract).replace('30 chipped', '42 chipped').replace('"rewardCoins":30', '"rewardCoins":42')),
            fl: floorData,
            p1: perksF1,
            p6: perksF6
          })));
        }
        var currentHash = RNG.hashSeed(JSON.stringify(parts));
        assertEqual(
          currentHash,
          339594457,
          '200-seed default player contract/maps/monsters/items/perk choices hash must match pre-edit baseline'
        );
      }
    },
    {
      name: '200 random-input runs without a crash, choosing at waypoints at random (across all kits & unlocked perks)',
      run: function () {
        var allUnlocks = [
          'kit_swordsman',
          'kit_firekeeper',
          'kit_crossbowman',
          'perk_ember_mark',
          'perk_turning_blade',
          'perk_hunters_rhythm'
        ];
        var kitIds = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];
        var actions = [
          { type: 'move', dx: 1, dy: 0 },
          { type: 'move', dx: -1, dy: 0 },
          { type: 'move', dx: 0, dy: 1 },
          { type: 'move', dx: 0, dy: -1 },
          { type: 'wait' },
          { type: 'swap_blade', blade: 'steel' },
          { type: 'swap_blade', blade: 'silver' },
          { type: 'potion' },
          { type: 'oil' },
          { type: 'fire' },
          { type: 'crossbow' },
          { type: 'stairs' }
        ];
        var waypointsResolved = 0;

        for (var r = 0; r < 200; r++) {
          var seed = 'V12-FUZZ-' + r;
          var kit = kitIds[r % kitIds.length];
          var diff = r % 3 === 0 ? 'easy' : 'normal';
          var st = Engine.createGame(seed, { unlocked: allUnlocks, kit: kit, difficulty: diff });
          var fuzzRng = RNG.createRng('FUZZ-ACT-' + r);

          // On half the runs, also advance to floor 2 stairs partway through so floor 3 waypoints are heavily exercised!
          for (var step = 0; step < 75; step++) {
            if (st.status === 'dead' || st.status === 'victory' || st.status === 'village') break;

            if (st.status === 'levelup') {
              var pIdx = fuzzRng.int(0, st.pendingPerks.length - 1);
              assertEqual(Engine.choosePerk(st, pIdx).ok, true, 'Fuzz levelup choice');
              continue;
            }
            if (st.status === 'waypoint') {
              var wpChoices = Waypoint.getWaypointChoices(st).filter(function (c) { return !c.disabled; });
              assert(wpChoices.length >= 2, 'At least 2 waypoint choices enabled');
              var pickedWp = fuzzRng.pick(wpChoices);
              var wpRes = Engine.chooseWaypoint(st, pickedWp.index);
              assertEqual(wpRes.ok, true, 'Fuzz waypoint choice succeeded on run ' + r);
              waypointsResolved++;
              continue;
            }

            // Force stair descent on steps 15 and 30 on odd runs to guarantee lots of floor 3 waypoints
            if ((step === 15 || step === 30) && st.map.stairsPos && st.floor < 3) {
              st.player.x = st.map.stairsPos.x;
              st.player.y = st.map.stairsPos.y;
              Engine.stepTurn(st, { type: 'stairs' });
              continue;
            }

            if (fuzzRng.chance(0.08)) {
              Engine.cycleBoltType(st);
            } else {
              Engine.stepTurn(st, fuzzRng.pick(actions));
            }
          }
          assert(st.player.hp >= 0 && st.player.hp <= st.player.maxHp, 'Valid HP bounds on run ' + r);
        }
        assert(waypointsResolved >= 90, 'Expected many floor-3 waypoints exercised (got ' + waypointsResolved + ')');
      }
    },
    {
      name: 'KO/EN keys complete with no English left in KO + input mapping for waypoint & bestiary',
      run: function () {
        var enKeys = Object.keys(I18n.STRINGS.en).sort();
        var koKeys = Object.keys(I18n.STRINGS.ko).sort();
        assertEqual(JSON.stringify(enKeys), JSON.stringify(koKeys), 'EN and KO keys must match');

        var allowed = ['Ash & Bogiron', 'WASD', 'Space', 'Enter'];
        function checkKo(text, label) {
          assert(typeof text === 'string' && text.trim().length > 0, label + ' non-empty');
          assert(!/\{[^}]+\}/.test(text), label + ' unresolved placeholder: ' + text);
          var cleaned = text;
          for (var a = 0; a < allowed.length; a++) {
            cleaned = cleaned.split(allowed[a]).join('');
          }
          var bad = cleaned.match(/[A-Za-z]{2,}/g);
          assert(!bad, label + ' leaked English ' + JSON.stringify(bad) + ' in: ' + text);
        }

        // Check every single static KO string
        for (var i = 0; i < koKeys.length; i++) {
          var k = koKeys[i];
          var v = I18n.STRINGS.ko[k];
          if (I18n.extractPlaceholders(v).length === 0) {
            checkKo(v, 'Static KO ' + k);
          }
        }

        // Check every new parameterized string in both EN and KO
        var samples = [
          ['hud.pill_turn_blade', { turns: 2 }],
          ['title.kit_locked_merit', { current: 20, target: 60 }],
          ['best.line_kit', { kit: '검객', tag: '청부 완수', kills: 12, turns: 150, seed: '101' }],
          ['best.line_easy_kit', { kit: '불지기', tag: '지하 3층에서 사망', kills: 8, turns: 90, seed: '202' }],
          ['end.merit_earned', { total: 84 }],
          ['end.merit_breakdown', { floors: 50, kills: 34, bosses: 0 }],
          ['end.merit_next', { name: '불지기 시작 장비', missing: 20 }],
          ['end.merit_unlocked', { name: '검객 시작 장비', desc: '설명' }],
          ['canvas.mark_turns', { turns: 3 }],
          ['waypoint.rest.preview', { hpBefore: 21, hpAfter: 41, maxHp: 42, toxBefore: 30 }],
          ['waypoint.supplies.preview', { potBefore: 2, potAfter: 3, oilBefore: 1, oilAfter: 2, boltsBefore: 5, boltsAfter: 8, maxBolts: 10 }],
          ['waypoint.offering.preview', { maxBefore: 42, maxAfter: 36, hpBefore: 42, hpAfter: 36 }],
          ['waypoint.offering.relic_line', { name: '부싯돌 반지', summary: '효과' }],
          ['bestiary.known_count', { known: 4, total: 9 }],
          ['bestiary.record_val', { kills: 5, deaths: 1 }],
          ['log.ember_mark_applied', { monsterKind: 'drowned' }],
          ['log.hunters_rhythm_reload', { boltType: 'fire', bolts: 2 }],
          ['log.waypoint_rest', { healed: 20 }],
          ['log.waypoint_supplies', { potions: 1, oils: 1, bolts: 3 }],
          ['log.waypoint_offering', { gearId: 'flint_ring', cost: 6 }],
          ['log.bestiary_added', { monsterKind: 'ferryman' }]
        ];
        for (var si = 0; si < samples.length; si++) {
          var sk = samples[si][0];
          var sp = samples[si][1];
          var enOut = sk.indexOf('log.') === 0
            ? I18n.resolveLogEntry('en', { key: sk, params: sp })
            : I18n.t('en', sk, sp);
          var koOut = sk.indexOf('log.') === 0
            ? I18n.resolveLogEntry('ko', { key: sk, params: sp })
            : I18n.t('ko', sk, sp);
          assert(enOut && !/\{[^}]+\}/.test(enOut), 'EN unresolved in ' + sk + ': ' + enOut);
          checkKo(koOut, 'Param KO ' + sk);
        }

        // Check all 9 bestiary attack descriptions with live numbers from Content.MONSTERS
        var emptyB = Bestiary.createEmptyData();
        for (var bi = 0; bi < Bestiary.ORDER.length; bi++) {
          var bDet = Bestiary.getMonsterDetails(emptyB, Bestiary.ORDER[bi]);
          var enAtk = I18n.t('en', bDet.attackKey, bDet.attackParams);
          var koAtk = I18n.t('ko', bDet.attackKey, bDet.attackParams);
          assert(enAtk && !/\{[^}]+\}/.test(enAtk), 'EN attack unresolved for ' + bDet.kind);
          checkKo(koAtk, 'Bestiary attack KO ' + bDet.kind);
        }

        // Input mapping: waypoint 1/2/3 & Esc ignored; bestiary Esc & arrows/WASD
        var wpCtx = { screen: 'waypoint', helpOpen: false, bestiaryOpen: false, inTextInput: false };
        assertEqual(Input.mapKeyEvent({ code: 'Digit1', key: '1' }, wpCtx).type, 'choose_waypoint');
        assertEqual(Input.mapKeyEvent({ code: 'Digit2', key: '2' }, wpCtx).index, 1);
        assertEqual(Input.mapKeyEvent({ code: 'Numpad3', key: '3' }, wpCtx).index, 2);
        assertEqual(Input.mapKeyEvent({ code: 'Escape', key: 'Escape' }, wpCtx), null, 'Waypoint cannot be skipped with Esc');

        var bestCtx = { screen: 'title', helpOpen: false, bestiaryOpen: true, inTextInput: false };
        assertEqual(Input.mapKeyEvent({ code: 'Escape', key: 'Escape' }, bestCtx).type, 'close_bestiary');
        assertEqual(Input.mapKeyEvent({ code: 'ArrowRight', key: 'ArrowRight' }, bestCtx).dx, 1);
        assertEqual(Input.mapKeyEvent({ code: 'KeyW', key: 'ㅈ' }, bestCtx).dy, -1);
      }
    },
    {
      name: 'Renderer smoke for Ember Mark signs, merit bar values, and waypoint/bestiary overlay data',
      run: function () {
        var canvas = makeMockCanvas();
        var renderer = Renderer.createRenderer(canvas);
        var st = setupArena('RENDER-V12', {
          unlocked: ['kit_crossbowman', 'perk_ember_mark', 'perk_turning_blade'],
          kit: 'crossbowman'
        });
        st.player.perks = ['ember_mark', 'turning_blade'];
        st.player.swapBonusTurns = 2;

        var dr = MapGen.makeMonster('drowned', 'rv_dr', 5, 5, 1);
        dr.emberMarkTurns = 3;
        dr.burnTurns = 2;
        dr.pinnedTurns = 1;
        var boss = MapGen.makeMonster('boss', 'rv_boss', 7, 4, 5, 'Old Snag-Crown', 0);
        boss.emberMarkTurns = 2;
        st.map.monsters = [dr, boss];
        Engine.recomputeFov(st);

        renderer.snapCamera(st);
        renderer.spawnEvents([
          { type: 'float_text', x: dr.x, y: dr.y, textKey: 'canvas.marked', tone: 'fire' }
        ], st);
        renderer.render(st, 1000, 'en', { showMinimap: true, hintsEnabled: true });
        renderer.render(st, 1120, 'ko', { showMinimap: true, hintsEnabled: true });

        // Merit bar percentage & waypoint card previews smoke
        var mStore = makeMockStore();
        st.status = 'dead';
        st.floor = 3;
        st.kills = 5;
        var mSum = Progress.awardRunMerit(st, mStore);
        assert(mSum.barToPct > mSum.barFromPct, 'Merit bar fills forward');

        var wpState = Engine.createGame('RENDER-WP');
        wpState.floor = 3;
        Waypoint.openWaypoint(wpState);
        var wpCards = Waypoint.getWaypointChoices(wpState);
        assertEqual(wpCards.length, 3, 'Waypoint produces 3 cards');
      }
    }
  ];

  function runAllTests() {
    var results = [];
    var passed = 0;
    var failed = 0;
    for (var i = 0; i < TESTS.length; i++) {
      var t = TESTS[i];
      var start = Date.now();
      try {
        if (t.plainFloors) NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = false;
        try {
          t.run();
        } finally {
          NS.Packs.CONFIG.enabled = NS.Elites.CONFIG.enabled = NS.Strongroom.STRONGROOM_CONFIG.enabled = NS.Props.CONFIG.enabled = NS.Themes.CONFIG.enabled = true;
        }
        passed++;
        results.push({ name: t.name, ok: true, ms: Date.now() - start });
      } catch (err) {
        failed++;
        results.push({
          name: t.name,
          ok: false,
          ms: Date.now() - start,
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

  NS.TestsProgress = {
    TESTS: TESTS,
    runAllTests: runAllTests
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsProgress;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
