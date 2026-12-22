(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var STORAGE_KEY = 'ash_bogiron_best_run_v1';
  var memoryFallback = null;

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
    rankRun: rankRun,
    loadBestRun: loadBestRun,
    saveRunResult: saveRunResult
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
