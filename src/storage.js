(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var STORAGE_KEY = 'ash_bogiron_best_run_v1';
  var MINIMAP_STORAGE_KEY = 'ash_bogiron_minimap_v1';
  var UNLOCKS_STORAGE_KEY = 'ash_bogiron_unlocks_v1';
  var TUTORIAL_DONE_KEY = 'ash_bogiron_tutorial_done_v1';
  var HINTS_ENABLED_KEY = 'ash_bogiron_hints_v1';
  var DIFFICULTY_KEY = 'ash_bogiron_difficulty_v1';
  var EARLY_DEATHS_KEY = 'ash_bogiron_early_deaths_v1';
  var memoryFallback = null;
  var minimapFallback = true;
  var unlocksFallback = [];
  var tutorialDoneFallback = false;
  var hintsEnabledFallback = true;
  var difficultyFallback = 'normal';
  var earlyDeathsFallback = 0;

  function loadMinimapVisible(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return minimapFallback;
    try {
      var raw = store.getItem(MINIMAP_STORAGE_KEY);
      if (raw === '0' || raw === 'false') {
        minimapFallback = false;
        return false;
      }
      if (raw === '1' || raw === 'true') {
        minimapFallback = true;
        return true;
      }
    } catch (err) {
      return minimapFallback;
    }
    return minimapFallback;
  }

  function saveMinimapVisible(visible, storageOverride) {
    minimapFallback = !!visible;
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(MINIMAP_STORAGE_KEY, minimapFallback ? '1' : '0');
      return true;
    } catch (err) {
      return false;
    }
  }

  function rankRun(run) {
    if (!run) return -1;
    // A Normal best run always ranks above an Easy one (old records without difficulty are Normal)
    var diffScore = run.difficulty === 'easy' ? 0 : 10000000;
    var winScore = run.victory ? 1000000 : 0;
    var floorScore = (run.floor || 0) * 10000;
    var killScore = (run.kills || 0) * 100;
    var efficiency = run.victory ? Math.max(0, 500 - (run.turns || 0)) : 0;
    return diffScore + winScore + floorScore + killScore + efficiency;
  }

  function loadBestRun(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return memoryFallback;
    try {
      var raw = store.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryFallback = parsed;
        return parsed;
      }
    } catch (err) {
      return memoryFallback;
    }
    return null;
  }

  function saveRunResult(run, storageOverride) {
    var current = loadBestRun(storageOverride);
    var isNewBest = !current || rankRun(run) > rankRun(current);
    var best = isNewBest ? run : current;
    memoryFallback = best;

    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (store && isNewBest) {
      try {
        store.setItem(STORAGE_KEY, JSON.stringify(best));
      } catch (err) {
        // Storage unavailable or quota exceeded; keep working with memoryFallback
      }
    }
    return {
      best: best,
      isNewBest: isNewBest
    };
  }

  function normalizeUnlocksList(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      if (typeof id === 'string' && id.length > 0 && !seen[id]) {
        seen[id] = true;
        out.push(id);
      }
    }
    return out;
  }

  function loadUnlocks(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return unlocksFallback.slice();
    try {
      var raw = store.getItem(UNLOCKS_STORAGE_KEY);
      if (!raw) return unlocksFallback.slice();
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        unlocksFallback = normalizeUnlocksList(parsed);
        return unlocksFallback.slice();
      }
    } catch (err) {
      return unlocksFallback.slice();
    }
    return unlocksFallback.slice();
  }

  function grantUnlock(unlockId, storageOverride) {
    if (typeof unlockId !== 'string' || !unlockId) {
      return { unlocks: loadUnlocks(storageOverride), isNew: false };
    }
    var current = loadUnlocks(storageOverride);
    var isNew = current.indexOf(unlockId) === -1;
    if (isNew) {
      current.push(unlockId);
      unlocksFallback = current.slice();
      var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
      if (store) {
        try {
          store.setItem(UNLOCKS_STORAGE_KEY, JSON.stringify(current));
        } catch (err) {
          // Storage unavailable or full; keep working with unlocksFallback
        }
      }
    }
    return {
      unlocks: current.slice(),
      isNew: isNew
    };
  }

  function hasUnlock(unlockId, storageOverride) {
    return loadUnlocks(storageOverride).indexOf(unlockId) !== -1;
  }

  function loadTutorialDone(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return tutorialDoneFallback;
    try {
      var raw = store.getItem(TUTORIAL_DONE_KEY);
      if (raw === '1' || raw === 'true') {
        tutorialDoneFallback = true;
        return true;
      }
      if (raw === '0' || raw === 'false') {
        tutorialDoneFallback = false;
        return false;
      }
    } catch (err) {
      return tutorialDoneFallback;
    }
    return false;
  }

  function saveTutorialDone(done, storageOverride) {
    tutorialDoneFallback = !!done;
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(TUTORIAL_DONE_KEY, tutorialDoneFallback ? '1' : '0');
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadHintsEnabled(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return hintsEnabledFallback;
    try {
      var raw = store.getItem(HINTS_ENABLED_KEY);
      if (raw === '0' || raw === 'false') {
        hintsEnabledFallback = false;
        return false;
      }
      if (raw === '1' || raw === 'true') {
        hintsEnabledFallback = true;
        return true;
      }
    } catch (err) {
      return hintsEnabledFallback;
    }
    return true;
  }

  function saveHintsEnabled(enabled, storageOverride) {
    hintsEnabledFallback = !!enabled;
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(HINTS_ENABLED_KEY, hintsEnabledFallback ? '1' : '0');
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadDifficulty(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return difficultyFallback;
    try {
      var raw = store.getItem(DIFFICULTY_KEY);
      if (raw === 'easy' || raw === 'normal') {
        difficultyFallback = raw;
        return raw;
      }
    } catch (err) {
      return difficultyFallback;
    }
    return 'normal';
  }

  function saveDifficulty(diff, storageOverride) {
    difficultyFallback = diff === 'easy' ? 'easy' : 'normal';
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(DIFFICULTY_KEY, difficultyFallback);
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadEarlyNormalDeaths(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return earlyDeathsFallback;
    try {
      var raw = store.getItem(EARLY_DEATHS_KEY);
      if (raw !== null && raw !== undefined && raw !== '') {
        var n = parseInt(raw, 10);
        if (!isNaN(n) && n >= 0) {
          earlyDeathsFallback = n;
          return n;
        }
      }
    } catch (err) {
      return earlyDeathsFallback;
    }
    return 0;
  }

  function saveEarlyNormalDeaths(count, storageOverride) {
    earlyDeathsFallback = Math.max(0, parseInt(count, 10) || 0);
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(EARLY_DEATHS_KEY, String(earlyDeathsFallback));
      return true;
    } catch (err) {
      return false;
    }
  }

  function recordRunForEasyOffer(run, storageOverride) {
    var cur = loadEarlyNormalDeaths(storageOverride);
    var isEarlyNormalDeath =
      !!(run && !run.victory && run.difficulty !== 'easy' && (run.floor || 1) <= 2);
    var next = isEarlyNormalDeath ? cur + 1 : 0;
    saveEarlyNormalDeaths(next, storageOverride);
    return next;
  }

  function hasStoredBestRun(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return memoryFallback !== null;
    try {
      var raw = store.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      return !!(parsed && typeof parsed === 'object');
    } catch (err) {
      return memoryFallback !== null;
    }
  }

  function safeGetLocalStorage() {
    try {
      if (typeof root !== 'undefined' && root.localStorage) {
        return root.localStorage;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  NS.Storage = {
    STORAGE_KEY: STORAGE_KEY,
    MINIMAP_STORAGE_KEY: MINIMAP_STORAGE_KEY,
    UNLOCKS_STORAGE_KEY: UNLOCKS_STORAGE_KEY,
    TUTORIAL_DONE_KEY: TUTORIAL_DONE_KEY,
    HINTS_ENABLED_KEY: HINTS_ENABLED_KEY,
    DIFFICULTY_KEY: DIFFICULTY_KEY,
    EARLY_DEATHS_KEY: EARLY_DEATHS_KEY,
    rankRun: rankRun,
    loadBestRun: loadBestRun,
    hasStoredBestRun: hasStoredBestRun,
    saveRunResult: saveRunResult,
    loadMinimapVisible: loadMinimapVisible,
    saveMinimapVisible: saveMinimapVisible,
    loadUnlocks: loadUnlocks,
    grantUnlock: grantUnlock,
    hasUnlock: hasUnlock,
    loadTutorialDone: loadTutorialDone,
    saveTutorialDone: saveTutorialDone,
    loadHintsEnabled: loadHintsEnabled,
    saveHintsEnabled: saveHintsEnabled,
    loadDifficulty: loadDifficulty,
    saveDifficulty: saveDifficulty,
    loadEarlyNormalDeaths: loadEarlyNormalDeaths,
    saveEarlyNormalDeaths: saveEarlyNormalDeaths,
    recordRunForEasyOffer: recordRunForEasyOffer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
