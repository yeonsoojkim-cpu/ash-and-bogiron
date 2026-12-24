(function (root) {
  'use strict';

  // Contract Curses: optional, stackable handicaps that raise score and merit.
  // No page access here: rules and storage only.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Storage = NS.Storage || (req ? req('./storage.js') : null);

  var CURSES_STORAGE_KEY = 'ash_bogiron_curses_v1';
  var UNLOCK_ID = 'victory_f12';
  var selectedFallback = [];

  // Tunable curse numbers (all in one place)
  var CURSE_CONFIG = {
    unlockFloor: 12,
    scorePerCurse: 0.15,
    meritPerCurse: 0.2,
    bossHpBonus: 0.2,
    bossAtkBonus: 1,
    bossPhaseThreshold: 0.5,
    bossPhaseThresholdCursed: 0.6,
    pricePercent: 135, // whole percent keeps the rounding exact
    packLeaders: 1
  };

  var CURSES = [
    {
      id: 'blood_moon',
      name: 'Blood Moon',
      omen: 'Old wives bar the shutters when the bog-moon turns rust-red; what sleeps under roots wakes hungry.',
      desc: 'Bosses have +20% health and +1 attack, and enrage at 60% health instead of 50%.'
    },
    {
      id: 'thin_air',
      name: 'Thin Air',
      omen: 'Peat-smoke hangs low with no wind to carry it; even a tallow wick gasps for breath.',
      desc: 'Stamina returns only every second turn, and waiting restores 1 (+perk bonus).'
    },
    {
      id: 'cursed_packs',
      name: 'Cursed Packs',
      omen: 'When strays run behind a crowned beast, the bailiff\'s hound stays under the porch.',
      desc: 'Every monster pack is led by an elite.'
    },
    {
      id: 'iron_price',
      name: 'Iron Price',
      omen: 'A bad omen makes honest smiths weigh every groat twice and still frown.',
      desc: 'The Village Smith and Herbalist charge 35% more coins.'
    }
  ];

  function getCurseById(id) {
    for (var i = 0; i < CURSES.length; i++) {
      if (CURSES[i].id === id) return CURSES[i];
    }
    return null;
  }

  // Known ids only, each once, in the order given
  function sanitizeCurses(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (id, i) {
      return getCurseById(id) !== null && list.indexOf(id) === i;
    });
  }

  // --- Storage ---

  function safeGetLocalStorage() {
    try {
      return root.localStorage || null;
    } catch (err) {
      return null;
    }
  }

  function loadSelectedCurses(storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!store) return selectedFallback.slice();
    try {
      var raw = store.getItem(CURSES_STORAGE_KEY);
      if (!raw) return hasOverride ? [] : selectedFallback.slice();
      var clean = sanitizeCurses(JSON.parse(raw));
      if (!hasOverride) selectedFallback = clean.slice();
      return clean;
    } catch (err) {
      return hasOverride ? [] : selectedFallback.slice();
    }
  }

  function saveSelectedCurses(ids, storageOverride) {
    var hasOverride = storageOverride !== undefined;
    var clean = sanitizeCurses(ids);
    var store = hasOverride ? storageOverride : safeGetLocalStorage();
    if (!hasOverride || !store) selectedFallback = clean;
    if (!store) return false;
    try {
      store.setItem(CURSES_STORAGE_KEY, JSON.stringify(clean));
      return true;
    } catch (err) {
      return false;
    }
  }

  // Looked up on use: records.js needs engine.js, which may itself need this file
  function getRecords() {
    return NS.Records || (req ? req('./records.js') : null);
  }

  function isNormalDifficulty(record) {
    return !record || record.difficulty !== 'easy';
  }

  // Curses open once the player has ever beaten the last floor on Normal
  function isUnlocked(storageOverride) {
    var storeApi = NS.Storage || Storage;
    if (storeApi) {
      if (storeApi.loadUnlocks(storageOverride).indexOf(UNLOCK_ID) !== -1) return true;
      var best = storeApi.loadBestRun(storageOverride);
      if (best && best.victory && best.floor >= CURSE_CONFIG.unlockFloor && isNormalDifficulty(best)) return true;
    }
    var Records = getRecords();
    if (!Records) return false;
    var scores = Records.loadScores(storageOverride);
    return Records.BOARDS.some(function (board) {
      return scores[board].some(function (e) {
        return e.cleared >= CURSE_CONFIG.unlockFloor && isNormalDifficulty(e);
      });
    });
  }

  // --- Gameplay ---

  function getActiveCurses(state) {
    return sanitizeCurses(state && state.curses);
  }

  function hasCurse(state, id) {
    return getActiveCurses(state).indexOf(id) !== -1;
  }

  // Curse score bonuses apply on Normal runs only (Easy runs still gain merit)
  function getScoreMultiplier(state) {
    if (state && state.difficulty === 'easy') return 1;
    return 1 + CURSE_CONFIG.scorePerCurse * getActiveCurses(state).length;
  }

  function getMeritMultiplier(state) {
    return 1 + CURSE_CONFIG.meritPerCurse * getActiveCurses(state).length;
  }

  function getShopPrice(basePrice, state) {
    if (!hasCurse(state, 'iron_price')) return basePrice;
    return Math.ceil((basePrice * CURSE_CONFIG.pricePercent) / 100);
  }

  // extraWaitBonus preserves wait perks (e.g. Hearthblood +1) even under Thin Air
  function getStaminaRegen(state, isWait, extraWaitBonus) {
    var bonus = isWait && extraWaitBonus > 0 ? extraWaitBonus : 0;
    if (!hasCurse(state, 'thin_air')) return (isWait ? 2 : 1) + bonus;
    if (isWait) return 1 + bonus;
    return (state.turns || 0) % 2 === 0 ? 1 : 0;
  }

  // Elite leaders that each monster pack must have
  function getPackLeaderCount(state) {
    return hasCurse(state, 'cursed_packs') ? CURSE_CONFIG.packLeaders : 0;
  }

  // Changes the boss once; calling it again does nothing
  function applyBossCurse(boss, state) {
    if (!boss || boss.bloodMoonApplied || !hasCurse(state, 'blood_moon')) return boss;
    var bonus = Math.round(boss.maxHp * CURSE_CONFIG.bossHpBonus);
    boss.maxHp += bonus;
    boss.hp += bonus;
    boss.atk += CURSE_CONFIG.bossAtkBonus;
    boss.bloodMoonApplied = true;
    return boss;
  }

  function getBossPhaseThreshold(state) {
    return hasCurse(state, 'blood_moon')
      ? CURSE_CONFIG.bossPhaseThresholdCursed
      : CURSE_CONFIG.bossPhaseThreshold;
  }

  NS.Curses = {
    CURSES_STORAGE_KEY: CURSES_STORAGE_KEY,
    UNLOCK_ID: UNLOCK_ID,
    CURSE_CONFIG: CURSE_CONFIG,
    CURSES: CURSES,
    getCurseById: getCurseById,
    sanitizeCurses: sanitizeCurses,
    loadSelectedCurses: loadSelectedCurses,
    saveSelectedCurses: saveSelectedCurses,
    isUnlocked: isUnlocked,
    getActiveCurses: getActiveCurses,
    hasCurse: hasCurse,
    getScoreMultiplier: getScoreMultiplier,
    getMeritMultiplier: getMeritMultiplier,
    getShopPrice: getShopPrice,
    getStaminaRegen: getStaminaRegen,
    getPackLeaderCount: getPackLeaderCount,
    applyBossCurse: applyBossCurse,
    getBossPhaseThreshold: getBossPhaseThreshold
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Curses;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
