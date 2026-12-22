(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var STORAGE_KEY = 'ash_bogiron_best_run_v1';
  var MINIMAP_STORAGE_KEY = 'ash_bogiron_minimap_v1';
  var UNLOCKS_STORAGE_KEY = 'ash_bogiron_unlocks_v1';
  var memoryFallback = null;
  var minimapFallback = true;
  var unlocksFallback = [];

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
    var winScore = run.victory ? 1000000 : 0;
    var floorScore = (run.floor || 0) * 10000;
    var killScore = (run.kills || 0) * 100;
    var efficiency = run.victory ? Math.max(0, 500 - (run.turns || 0)) : 0;
    return winScore + floorScore + killScore + efficiency;
  }

  function loadBestRun(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return memoryFallback;
    try {
      var raw = store.getItem(STORAGE_KEY);
      if (!raw) return memoryFallback;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryFallback = parsed;
        return parsed;
      }
    } catch (err) {
      return memoryFallback;
    }
    return memoryFallback;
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
    rankRun: rankRun,
    loadBestRun: loadBestRun,
    saveRunResult: saveRunResult,
    loadMinimapVisible: loadMinimapVisible,
    saveMinimapVisible: saveMinimapVisible,
    loadUnlocks: loadUnlocks,
    grantUnlock: grantUnlock,
    hasUnlock: hasUnlock
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
