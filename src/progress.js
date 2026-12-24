(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Curses = NS.Curses || (typeof require === 'function' ? require('./curses.js') : null);

  // Tunable progression numbers (all in one place)
  var MERIT_CONFIG = {
    perFloor: 10,
    perKill: 2,
    perBoss: 40,
    // Level 1 opens on the first finished run regardless of score; levels 2-6 require these totals.
    track: [
      {
        level: 1,
        threshold: 0,
        firstRunUnlock: true,
        id: 'kit_swordsman',
        kind: 'kit',
        kitId: 'swordsman'
      },
      {
        level: 2,
        threshold: 60,
        firstRunUnlock: false,
        id: 'kit_firekeeper',
        kind: 'kit',
        kitId: 'firekeeper'
      },
      {
        level: 3,
        threshold: 130,
        firstRunUnlock: false,
        id: 'kit_crossbowman',
        kind: 'kit',
        kitId: 'crossbowman'
      },
      {
        level: 4,
        threshold: 220,
        firstRunUnlock: false,
        id: 'perk_ember_mark',
        kind: 'perk',
        perkId: 'ember_mark'
      },
      {
        level: 5,
        threshold: 330,
        firstRunUnlock: false,
        id: 'perk_turning_blade',
        kind: 'perk',
        perkId: 'turning_blade'
      },
      {
        level: 6,
        threshold: 460,
        firstRunUnlock: false,
        id: 'perk_hunters_rhythm',
        kind: 'perk',
        perkId: 'hunters_rhythm'
      }
    ]
  };

  var DEFAULT_KIT_ID = 'prisoner';

  var KITS = [
    {
      id: 'prisoner',
      requiresUnlock: null,
      hp: 42,
      easyHp: 63,
      maxStamina: 10,
      baseDamage: 7,
      potions: 2,
      oils: 2,
      crossbowLoaded: true,
      loadedBolt: 'normal',
      bolts: 5,
      boltsFire: 0,
      boltsBarbed: 0
    },
    {
      id: 'swordsman',
      requiresUnlock: 'kit_swordsman',
      hp: 42,
      easyHp: 63,
      maxStamina: 10,
      baseDamage: 8,
      potions: 2,
      oils: 3,
      crossbowLoaded: false,
      loadedBolt: null,
      bolts: 0,
      boltsFire: 0,
      boltsBarbed: 0
    },
    {
      id: 'firekeeper',
      requiresUnlock: 'kit_firekeeper',
      hp: 42,
      easyHp: 63,
      maxStamina: 13,
      baseDamage: 7,
      potions: 3,
      oils: 0,
      crossbowLoaded: true,
      loadedBolt: 'normal',
      bolts: 2,
      boltsFire: 0,
      boltsBarbed: 0
    },
    {
      id: 'crossbowman',
      requiresUnlock: 'kit_crossbowman',
      hp: 42,
      easyHp: 63,
      maxStamina: 10,
      baseDamage: 6,
      potions: 2,
      oils: 0,
      crossbowLoaded: true,
      loadedBolt: 'normal',
      bolts: 10,
      boltsFire: 3,
      boltsBarbed: 3
    }
  ];

  function getKitById(kitId) {
    if (typeof kitId !== 'string') return null;
    for (var i = 0; i < KITS.length; i++) {
      if (KITS[i].id === kitId) return KITS[i];
    }
    return null;
  }

  function isKitUnlocked(kitId, unlockedList) {
    var kit = getKitById(kitId);
    if (!kit) return false;
    if (!kit.requiresUnlock) return true;
    var list = Array.isArray(unlockedList) ? unlockedList : [];
    return list.indexOf(kit.requiresUnlock) !== -1;
  }

  function resolveStartingKit(kitId, unlockedList) {
    var kit = getKitById(kitId);
    if (!kit || !isKitUnlocked(kit.id, unlockedList)) {
      return KITS[0];
    }
    return kit;
  }

  function getTrackEntryById(unlockId) {
    for (var i = 0; i < MERIT_CONFIG.track.length; i++) {
      if (MERIT_CONFIG.track[i].id === unlockId) return MERIT_CONFIG.track[i];
    }
    return null;
  }

  function getTrackEntryForKit(kitId) {
    for (var i = 0; i < MERIT_CONFIG.track.length; i++) {
      if (MERIT_CONFIG.track[i].kitId === kitId) return MERIT_CONFIG.track[i];
    }
    return null;
  }

  function computeRunMerit(run) {
    if (!run) {
      return {
        floors: 0,
        kills: 0,
        bosses: 0,
        floorPoints: 0,
        killPoints: 0,
        bossPoints: 0,
        total: 0
      };
    }
    var floors = Math.max(0, parseInt(run.floor, 10) || 0);
    var kills = Math.max(0, parseInt(run.kills, 10) || 0);
    var bosses = Math.max(0, parseInt(run.bossesSlain, 10) || 0);
    var floorPoints = floors * MERIT_CONFIG.perFloor;
    var killPoints = kills * MERIT_CONFIG.perKill;
    var bossPoints = bosses * MERIT_CONFIG.perBoss;
    return {
      floors: floors,
      kills: kills,
      bosses: bosses,
      floorPoints: floorPoints,
      killPoints: killPoints,
      bossPoints: bossPoints,
      total: floorPoints + killPoints + bossPoints
    };
  }

  function getEligibleTrackUnlocks(totalMerit, runsFinished) {
    var merit = Math.max(0, parseInt(totalMerit, 10) || 0);
    var runs = Math.max(0, parseInt(runsFinished, 10) || 0);
    var out = [];
    for (var i = 0; i < MERIT_CONFIG.track.length; i++) {
      var entry = MERIT_CONFIG.track[i];
      var qualifies = entry.firstRunUnlock ? runs >= 1 : merit >= entry.threshold;
      if (qualifies) {
        out.push(entry);
      }
    }
    return out;
  }

  function getTrackProgress(totalMerit, runsFinished, unlockedList) {
    var merit = Math.max(0, parseInt(totalMerit, 10) || 0);
    var runs = Math.max(0, parseInt(runsFinished, 10) || 0);
    var list = Array.isArray(unlockedList) ? unlockedList : [];
    var track = MERIT_CONFIG.track;
    var nextEntry = null;
    var prevThreshold = 0;
    var unlockedCount = 0;

    for (var i = 0; i < track.length; i++) {
      var entry = track[i];
      var opened =
        list.indexOf(entry.id) !== -1 ||
        (entry.firstRunUnlock ? runs >= 1 : merit >= entry.threshold);
      if (opened) {
        unlockedCount++;
        prevThreshold = entry.threshold;
      } else if (!nextEntry) {
        nextEntry = entry;
      }
    }

    var complete = !nextEntry;
    var missing = nextEntry
      ? nextEntry.firstRunUnlock
        ? 0
        : Math.max(0, nextEntry.threshold - merit)
      : 0;

    return {
      merit: merit,
      runsFinished: runs,
      unlockedCount: unlockedCount,
      totalLevels: track.length,
      complete: complete,
      nextEntry: nextEntry,
      prevThreshold: prevThreshold,
      nextThreshold: nextEntry ? nextEntry.threshold : track[track.length - 1].threshold,
      missing: missing
    };
  }

  function awardRunMerit(state, storageOverride) {
    if (!state || state.isTutorial) return null;
    if (state.status !== 'dead' && state.status !== 'victory') return null;
    if (state.meritAwarded) return null;

    var storeApi = NS.Storage || Storage;
    var before = storeApi
      ? storeApi.loadMerit(storageOverride)
      : { merit: 0, runsFinished: 0 };
    var beforeMerit = Math.max(0, parseInt(before.merit, 10) || 0);
    var beforeRuns = Math.max(0, parseInt(before.runsFinished, 10) || 0);

    var breakdown = computeRunMerit({
      floor: state.floor,
      kills: state.kills,
      bossesSlain: state.bossesSlain || 0
    });

    var cursed = Math.round(breakdown.total * Curses.getMeritMultiplier(state));
    breakdown.cursePoints = cursed - breakdown.total;
    breakdown.total = cursed;

    // Tries after a checkpoint only earn what goes beyond the run's best so far
    var alreadyPaid = Math.max(0, parseInt(state.meritPaid, 10) || 0);
    var earned = Math.max(0, breakdown.total - alreadyPaid);
    state.meritPaid = Math.max(alreadyPaid, breakdown.total);
    var afterMerit = beforeMerit + earned;
    var afterRuns = beforeRuns + (state.retries > 0 ? 0 : 1);

    state.meritAwarded = true;

    if (storeApi) {
      storeApi.saveMerit({ merit: afterMerit, runsFinished: afterRuns }, storageOverride);
    }

    var eligible = getEligibleTrackUnlocks(afterMerit, afterRuns);
    var newUnlocks = [];
    for (var i = 0; i < eligible.length; i++) {
      var entry = eligible[i];
      if (storeApi) {
        var grantRes = storeApi.grantUnlock(entry.id, storageOverride);
        if (grantRes && grantRes.isNew) {
          newUnlocks.push(entry);
        }
      } else {
        newUnlocks.push(entry);
      }
    }

    var currentUnlocks = storeApi ? storeApi.loadUnlocks(storageOverride) : [];
    var progressAfter = getTrackProgress(afterMerit, afterRuns, currentUnlocks);

    var barFromPct = 0;
    var barToPct = 100;
    if (!progressAfter.complete && progressAfter.nextEntry) {
      var nextT = progressAfter.nextEntry.threshold;
      if (nextT > 0) {
        barFromPct = Math.max(0, Math.min(100, (beforeMerit / nextT) * 100));
        barToPct = Math.max(0, Math.min(100, (afterMerit / nextT) * 100));
      }
    }

    var summary = {
      earned: earned,
      alreadyPaid: alreadyPaid,
      breakdown: breakdown,
      beforeMerit: beforeMerit,
      afterMerit: afterMerit,
      beforeRuns: beforeRuns,
      afterRuns: afterRuns,
      newUnlocks: newUnlocks,
      progress: progressAfter,
      barFromPct: barFromPct,
      barToPct: barToPct
    };
    state.lastMeritSummary = summary;
    return summary;
  }

  NS.Progress = {
    MERIT_CONFIG: MERIT_CONFIG,
    DEFAULT_KIT_ID: DEFAULT_KIT_ID,
    KITS: KITS,
    getKitById: getKitById,
    isKitUnlocked: isKitUnlocked,
    resolveStartingKit: resolveStartingKit,
    getTrackEntryById: getTrackEntryById,
    getTrackEntryForKit: getTrackEntryForKit,
    computeRunMerit: computeRunMerit,
    getEligibleTrackUnlocks: getEligibleTrackUnlocks,
    getTrackProgress: getTrackProgress,
    awardRunMerit: awardRunMerit
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Progress;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
