(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var Route = NS.Route || (typeof require === 'function' ? require('./route.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Curses = NS.Curses || (typeof require === 'function' ? require('./curses.js') : null);

  function ensureUpgrades(player) {
    if (!player.upgrades || typeof player.upgrades !== 'object') {
      player.upgrades = {
        steel: 0,
        silver: 0,
        armor: 0,
        crossbow: 0,
        antler_charm: 0
      };
    }
    return player.upgrades;
  }

  var SECOND_VILLAGE_EXTRA_CAP_KEYS = {
    steel: true,
    silver: true,
    armor: true,
    crossbow: true
  };

  function getItemMaxPerRun(state, item) {
    if (!item || typeof item.maxPerRun !== 'number') return null;
    var villageArea =
      state && state.village && typeof state.village.areaIndex === 'number'
        ? state.village.areaIndex
        : state && typeof state.areaIndex === 'number'
          ? state.areaIndex
          : 0;
    if (villageArea >= 1 && item.upgradeKey && SECOND_VILLAGE_EXTRA_CAP_KEYS[item.upgradeKey]) {
      return item.maxPerRun + 1;
    }
    return item.maxPerRun;
  }

  function isItemUnlocked(state, item) {
    if (!item || !item.requiresUnlock) return true;
    var unlocked = state && Array.isArray(state.unlocked) ? state.unlocked : [];
    return unlocked.indexOf(item.requiresUnlock) !== -1;
  }

  function getOwnedCount(state, item) {
    if (!state || !state.player || !item) return 0;
    var p = state.player;
    if (item.upgradeKey) {
      var upg = ensureUpgrades(p);
      return upg[item.upgradeKey] || 0;
    }
    if (item.effect && item.effect.rest) {
      return state.village && state.village.rested ? 1 : 0;
    }
    if (item.effect && item.effect.potions) {
      return p.potions || 0;
    }
    if (item.effect && item.effect.boltsFire) {
      return p.boltsFire || 0;
    }
    if (item.effect && item.effect.boltsBarbed) {
      return p.boltsBarbed || 0;
    }
    return 0;
  }

  // The Iron Price curse raises the Smith's and the Herbalist's prices; the inn stays as it is
  function getPrice(state, item) {
    var base = item.price || 0;
    return item.place === 'inn' ? base : Curses.getShopPrice(base, state);
  }

  function canBuyItem(state, itemId) {
    if (!state || state.status !== 'village' || !state.player) {
      return { ok: false, reason: 'not_in_village', owned: 0, max: null, price: 0, item: null };
    }
    var item = Content.getShopItemById(itemId);
    if (!item) {
      return { ok: false, reason: 'unknown_item', owned: 0, max: null, price: 0, item: null };
    }

    var p = state.player;
    var owned = getOwnedCount(state, item);
    var maxPerRun = getItemMaxPerRun(state, item);
    var max = typeof maxPerRun === 'number' ? maxPerRun : item.carryLimit || null;
    var price = getPrice(state, item);

    if (!isItemUnlocked(state, item)) {
      return { ok: false, reason: 'locked', owned: owned, max: max, price: price, item: item };
    }

    if (item.effect && item.effect.rest) {
      var needsRest =
        p.hp < p.maxHp ||
        (p.toxicity || 0) > 0 ||
        p.stamina < p.maxStamina ||
        (p.rootedTurns || 0) > 0;
      if (!needsRest) {
        return { ok: false, reason: 'already_rested', owned: owned, max: 1, price: 0, item: item };
      }
      return { ok: true, reason: null, owned: owned, max: 1, price: 0, item: item };
    }

    if (typeof maxPerRun === 'number' && owned >= maxPerRun) {
      return { ok: false, reason: 'maxed', owned: owned, max: maxPerRun, price: price, item: item };
    }

    if (item.effect && item.effect.boltsFire) {
      var fireCap = item.carryLimit || Engine.MAX_SPECIAL_BOLTS;
      if ((p.boltsFire || 0) + item.effect.boltsFire > fireCap) {
        return { ok: false, reason: 'carry_limit', owned: p.boltsFire || 0, max: fireCap, price: price, item: item };
      }
    }

    if (item.effect && item.effect.boltsBarbed) {
      var barbedCap = item.carryLimit || Engine.MAX_SPECIAL_BOLTS;
      if ((p.boltsBarbed || 0) + item.effect.boltsBarbed > barbedCap) {
        return { ok: false, reason: 'carry_limit', owned: p.boltsBarbed || 0, max: barbedCap, price: price, item: item };
      }
    }

    if ((p.coins || 0) < price) {
      return { ok: false, reason: 'no_coins', owned: owned, max: max, price: price, item: item };
    }

    return { ok: true, reason: null, owned: owned, max: max, price: price, item: item };
  }

  function buyShopItem(state, itemId) {
    var check = canBuyItem(state, itemId);
    if (!check.ok) {
      return { ok: false, reason: check.reason, item: check.item };
    }

    var item = check.item;
    var p = state.player;
    var price = check.price;
    if ((p.coins || 0) < price) {
      return { ok: false, reason: 'no_coins', item: item };
    }
    p.coins = Math.max(0, (p.coins || 0) - price);

    var eff = item.effect || {};
    if (eff.rest) {
      p.hp = p.maxHp;
      p.toxicity = 0;
      p.stamina = p.maxStamina;
      p.rootedTurns = 0;
      if (state.village) {
        state.village.rested = true;
      }
      Engine.addLog(state, 'log.village_rest', {}, 'good');
      return { ok: true, reason: null, item: item };
    }

    if (item.upgradeKey) {
      var upg = ensureUpgrades(p);
      upg[item.upgradeKey] = (upg[item.upgradeKey] || 0) + 1;
    }

    if (eff.maxHp) {
      p.maxHp += eff.maxHp;
    }
    if (eff.heal) {
      p.hp = Math.min(p.maxHp, p.hp + eff.heal);
    }
    if (eff.potions) {
      p.potions = (p.potions || 0) + eff.potions;
    }
    if (eff.boltsFire) {
      p.boltsFire = (p.boltsFire || 0) + eff.boltsFire;
    }
    if (eff.boltsBarbed) {
      p.boltsBarbed = (p.boltsBarbed || 0) + eff.boltsBarbed;
    }

    Engine.addLog(
      state,
      'log.village_buy',
      { shopItemId: item.id, price: price },
      'good'
    );

    return { ok: true, reason: null, item: item };
  }

  function getShopItemsForPlace(state, place, options) {
    options = options || {};
    var includeLocked = !!options.includeLocked;
    var out = [];
    for (var i = 0; i < Content.SHOP.length; i++) {
      var item = Content.SHOP[i];
      if (item.place !== place) continue;
      if (!includeLocked && !isItemUnlocked(state, item)) continue;
      var status = canBuyItem(state, item.id);
      out.push({
        item: item,
        ok: status.ok,
        reason: status.reason,
        owned: status.owned,
        max: status.max,
        price: status.price
      });
    }
    return out;
  }

  function hasAffordablePurchase(state) {
    if (!state || state.status !== 'village') return false;
    for (var i = 0; i < Content.SHOP.length; i++) {
      var item = Content.SHOP[i];
      if (!isItemUnlocked(state, item)) continue;
      if (canBuyItem(state, item.id).ok) {
        return true;
      }
    }
    return false;
  }

  function hasNextArea(state, options) {
    var areas = Engine.getAreas(state, options && options.areas);
    var curIdx = state && typeof state.areaIndex === 'number' ? state.areaIndex : 0;
    return curIdx + 1 < areas.length;
  }

  function leaveVillage(state, options) {
    options = options || {};
    if (!state || state.status !== 'village') {
      return { ok: false, reason: 'not_in_village' };
    }

    var areas = Engine.getAreas(state, options.areas);
    if (options.areas && options.areas.length > 0) {
      state.areas = options.areas;
    }
    var curIdx = typeof state.areaIndex === 'number' ? state.areaIndex : 0;
    var nextArea = areas[curIdx + 1] || null;

    if (!nextArea) {
      state.village = null;
      state.status = 'victory';
      return { ok: true, outcome: 'victory', floor: state.floor, coins: state.player.coins || 0 };
    }

    var routeApi = NS.Route || Route;
    var hasRouteCfg = !!(routeApi && routeApi.getAreaRouteConfig(nextArea.id));
    var chosenRoute = 'safe';
    if (hasRouteCfg) {
      if (options.route === 'risky' || options.route === 'safe') {
        chosenRoute = options.route;
      } else {
        chosenRoute = routeApi.getRouteForArea(state, nextArea.id);
      }
      routeApi.setRouteForArea(state, nextArea.id, chosenRoute);
    }

    state.areaIndex = curIdx + 1;
    state.areaKills = 0;
    state.floor = nextArea.firstFloor;
    state.village = null;
    state.pendingRoute = null;
    state.pendingRoots = [];
    state.pendingAims = [];
    state.pendingBursts = [];
    state.pendingFloods = [];
    state.pendingBells = [];
    state.player.rootedTurns = 0;
    state.status = 'playing';

    state.map = Engine.buildFloorForState(state, state.floor, areas);
    state.player.x = state.map.startPos.x;
    state.player.y = state.map.startPos.y;
    Engine.recomputeFov(state);

    if (hasRouteCfg) {
      Engine.addLog(state, 'log.route.' + nextArea.id + '.' + chosenRoute, {}, 'story');
    }
    var noteKey =
      state.floor - 1 < Content.FLOOR_NOTES.length
        ? 'floor.note.' + (state.floor - 1)
        : 'floor.note.default';
    Engine.addLog(state, noteKey, {}, 'story');
    if (NS.Hints && NS.Hints.applyRunHints) {
      NS.Hints.applyRunHints(state, Engine.addLog);
    }
    Engine.enterFloor(state);

    return {
      ok: true,
      outcome: 'next_area',
      floor: state.floor,
      areaIndex: state.areaIndex,
      route: chosenRoute
    };
  }

  NS.Village = {
    getItemMaxPerRun: getItemMaxPerRun,
    isItemUnlocked: isItemUnlocked,
    getOwnedCount: getOwnedCount,
    canBuyItem: canBuyItem,
    buyShopItem: buyShopItem,
    getShopItemsForPlace: getShopItemsForPlace,
    hasAffordablePurchase: hasAffordablePurchase,
    hasNextArea: hasNextArea,
    leaveVillage: leaveVillage
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Village;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
