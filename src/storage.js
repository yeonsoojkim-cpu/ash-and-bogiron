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
  var MERIT_STORAGE_KEY = 'ash_bogiron_merit_v1';
  var SELECTED_KIT_KEY = 'ash_bogiron_kit_v1';
  var BESTIARY_STORAGE_KEY = 'ash_bogiron_bestiary_v1';
  var SOUND_STORAGE_KEY = 'ash_bogiron_sound_v1';
  var VISUALS_STORAGE_KEY = 'ash_bogiron_visuals_v1';
  var soundFallback = { on: true, volume: 100, music: 60, fx: 60 };
  var visualsFallback = null;
  var memoryFallback = null;
  var minimapFallback = true;
  var unlocksFallback = [];
  var tutorialDoneFallback = false;
  var hintsEnabledFallback = true;
  var difficultyFallback = 'normal';
  var earlyDeathsFallback = 0;
  var meritFallback = { merit: 0, runsFinished: 0 };
  var selectedKitFallback = 'prisoner';
  var bestiaryFallback = {};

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

  function cleanSound(raw) {
    function vol(v, dflt) {
      return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : dflt;
    }
    var r = raw && typeof raw === 'object' ? raw : {};
    return { on: r.on !== false, volume: vol(r.volume, 100), music: vol(r.music, 60), fx: vol(r.fx, 60) };
  }

  function loadSound(storageOverride) {
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return cleanSound(soundFallback);
    try {
      var raw = store.getItem(SOUND_STORAGE_KEY);
      return cleanSound(raw ? JSON.parse(raw) : null);
    } catch (err) {
      return cleanSound(null);
    }
  }

  function saveSound(settings, storageOverride) {
    soundFallback = cleanSound(settings);
    var store = storageOverride !== undefined ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(SOUND_STORAGE_KEY, JSON.stringify(soundFallback));
      return true;
    } catch (err) {
      return false;
    }
  }

  function cleanVisuals(raw, isPhone) {
    if (NS.Visuals && NS.Visuals.cleanSettings) return NS.Visuals.cleanSettings(raw, isPhone);
    var r = raw && typeof raw === 'object' ? raw : {};
    var defMode = isPhone ? 'light' : 'full';
    var mode = r.mode === 'full' || r.mode === 'light' || r.mode === 'off' ? r.mode : defMode;
    return { mode: mode, reducedMotion: !!r.reducedMotion };
  }

  function loadVisuals(isPhone, storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) return cleanVisuals(hasOverride ? null : visualsFallback, isPhone);
    try {
      var raw = store.getItem(VISUALS_STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      var clean = cleanVisuals(parsed, isPhone);
      if (!hasOverride && parsed) visualsFallback = clean;
      return clean;
    } catch (err) {
      return cleanVisuals(null, isPhone);
    }
  }

  function saveVisuals(settings, storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var clean = cleanVisuals(settings, false);
    if (!hasOverride) visualsFallback = clean;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) return false;
    try {
      store.setItem(VISUALS_STORAGE_KEY, JSON.stringify(clean));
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
    var hasOverride = storageOverride !== undefined;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) return unlocksFallback.slice();
    try {
      var raw = store.getItem(UNLOCKS_STORAGE_KEY);
      if (!raw) return hasOverride ? [] : unlocksFallback.slice();
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        var clean = normalizeUnlocksList(parsed);
        if (!hasOverride) {
          unlocksFallback = clean;
        }
        return clean.slice();
      }
    } catch (err) {
      return hasOverride ? [] : unlocksFallback.slice();
    }
    return hasOverride ? [] : unlocksFallback.slice();
  }

  function grantUnlock(unlockId, storageOverride) {
    if (typeof unlockId !== 'string' || !unlockId) {
      return { unlocks: loadUnlocks(storageOverride), isNew: false };
    }
    var hasOverride = storageOverride !== undefined;
    var current = loadUnlocks(storageOverride);
    var isNew = current.indexOf(unlockId) === -1;
    if (isNew) {
      current.push(unlockId);
      var store = hasOverride ? storageOverride : safeGetLocalStorage();
      if (!hasOverride || !store) {
        unlocksFallback = current.slice();
      }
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

  function sanitizeMeritRecord(obj) {
    if (!obj || typeof obj !== 'object') {
      return { merit: 0, runsFinished: 0 };
    }
    var m = parseInt(obj.merit, 10);
    var r = parseInt(obj.runsFinished, 10);
    return {
      merit: !isNaN(m) && isFinite(m) && m > 0 ? m : 0,
      runsFinished: !isNaN(r) && isFinite(r) && r > 0 ? r : 0
    };
  }

  function loadMerit(storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) {
      return { merit: meritFallback.merit, runsFinished: meritFallback.runsFinished };
    }
    try {
      var raw = store.getItem(MERIT_STORAGE_KEY);
      if (!raw) {
        return hasOverride
          ? { merit: 0, runsFinished: 0 }
          : { merit: meritFallback.merit, runsFinished: meritFallback.runsFinished };
      }
      var parsed = JSON.parse(raw);
      var clean = sanitizeMeritRecord(parsed);
      if (!hasOverride) {
        meritFallback = {
          merit: Math.max(meritFallback.merit, clean.merit),
          runsFinished: Math.max(meritFallback.runsFinished, clean.runsFinished)
        };
        return { merit: meritFallback.merit, runsFinished: meritFallback.runsFinished };
      }
      return clean;
    } catch (err) {
      return hasOverride
        ? { merit: 0, runsFinished: 0 }
        : { merit: meritFallback.merit, runsFinished: meritFallback.runsFinished };
    }
  }

  function saveMerit(record, storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var current = loadMerit(storageOverride);
    var incoming = sanitizeMeritRecord(record);
    var merged = {
      merit: Math.max(current.merit, incoming.merit),
      runsFinished: Math.max(current.runsFinished, incoming.runsFinished)
    };
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!hasOverride || !store) {
      meritFallback = {
        merit: Math.max(meritFallback.merit, merged.merit),
        runsFinished: Math.max(meritFallback.runsFinished, merged.runsFinished)
      };
    }
    if (!store) return false;
    try {
      store.setItem(MERIT_STORAGE_KEY, JSON.stringify(merged));
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadSelectedKit(storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) return selectedKitFallback;
    try {
      var raw = store.getItem(SELECTED_KIT_KEY);
      if (typeof raw === 'string' && raw.length > 0) {
        if (!hasOverride) selectedKitFallback = raw;
        return raw;
      }
      return hasOverride ? 'prisoner' : selectedKitFallback;
    } catch (err) {
      return hasOverride ? 'prisoner' : selectedKitFallback;
    }
  }

  function saveSelectedKit(kitId, storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var val = typeof kitId === 'string' && kitId.length > 0 ? kitId : 'prisoner';
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!hasOverride || !store) {
      selectedKitFallback = val;
    }
    if (!store) return false;
    try {
      store.setItem(SELECTED_KIT_KEY, val);
      return true;
    } catch (err) {
      return false;
    }
  }

  function sanitizeBestiaryMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var e = raw[k];
      if (!e || typeof e !== 'object') continue;
      var kills = parseInt(e.kills, 10);
      var deaths = parseInt(e.deaths, 10);
      kills = !isNaN(kills) && isFinite(kills) && kills > 0 ? kills : 0;
      deaths = !isNaN(deaths) && isFinite(deaths) && deaths > 0 ? deaths : 0;
      var seen = !!(e.seen || kills > 0 || deaths > 0);
      if (seen) {
        out[k] = { seen: true, kills: kills, deaths: deaths };
      }
    }
    return out;
  }

  function loadBestiary(storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) return sanitizeBestiaryMap(bestiaryFallback);
    try {
      var raw = store.getItem(BESTIARY_STORAGE_KEY);
      if (!raw) {
        return hasOverride ? {} : sanitizeBestiaryMap(bestiaryFallback);
      }
      var parsed = JSON.parse(raw);
      var clean = sanitizeBestiaryMap(parsed);
      if (!hasOverride) {
        bestiaryFallback = clean;
      }
      return clean;
    } catch (err) {
      return hasOverride ? {} : sanitizeBestiaryMap(bestiaryFallback);
    }
  }

  function saveBestiary(data, storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var clean = sanitizeBestiaryMap(data);
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!hasOverride || !store) {
      bestiaryFallback = sanitizeBestiaryMap(clean);
    }
    if (!store) return false;
    try {
      store.setItem(BESTIARY_STORAGE_KEY, JSON.stringify(clean));
      return true;
    } catch (err) {
      return false;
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
    MERIT_STORAGE_KEY: MERIT_STORAGE_KEY,
    SELECTED_KIT_KEY: SELECTED_KIT_KEY,
    BESTIARY_STORAGE_KEY: BESTIARY_STORAGE_KEY,
    SOUND_STORAGE_KEY: SOUND_STORAGE_KEY,
    VISUALS_STORAGE_KEY: VISUALS_STORAGE_KEY,
    loadSound: loadSound,
    saveSound: saveSound,
    loadVisuals: loadVisuals,
    saveVisuals: saveVisuals,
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
    recordRunForEasyOffer: recordRunForEasyOffer,
    loadMerit: loadMerit,
    saveMerit: saveMerit,
    loadSelectedKit: loadSelectedKit,
    saveSelectedKit: saveSelectedKit,
    loadBestiary: loadBestiary,
    saveBestiary: saveBestiary
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
