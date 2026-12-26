(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);

  // Tunable wayside shrine numbers (all in one place)
  var WAYPOINT_CONFIG = {
    triggerFloor: 3,
    restHeal: 20,
    suppliesPotions: 1,
    suppliesOils: 1,
    suppliesBolts: 3,
    maxNormalBolts: 10,
    offeringMaxHpCost: 6
  };

  function getEligibleOfferingRelics(state) {
    if (!state || !state.player || !Content || !Content.GEAR) return [];
    var owned = {};
    var gear = state.player.gear || [];
    for (var i = 0; i < gear.length; i++) {
      owned[gear[i]] = true;
    }
    var spawned = state.spawnedGearIds || {};
    var out = [];
    for (var g = 0; g < Content.GEAR.length; g++) {
      var def = Content.GEAR[g];
      if (!def.marshOnly && !def.forestOnly && !def.officeOnly && !owned[def.id] && !spawned[def.id]) {
        out.push(def);
      }
    }
    return out;
  }

  /**
   * Picks one non-marsh relic using its own RNG created from the seed text,
   * so the main run RNG stream is completely untouched.
   */
  function pickOfferingRelicId(state) {
    var candidates = getEligibleOfferingRelics(state);
    if (candidates.length === 0) return null;
    var wRng = RNG.createRng(String(state.seed || 'BOG-101') + ':waypoint:f' + WAYPOINT_CONFIG.triggerFloor);
    var picked = wRng.pick(candidates);
    return picked ? picked.id : null;
  }

  function shouldTriggerWaypoint(state) {
    if (!state || state.isTutorial) return false;
    if (state.waypointDone) return false;
    return state.floor === WAYPOINT_CONFIG.triggerFloor;
  }

  function openWaypoint(state) {
    if (!state) return null;
    var relicId = pickOfferingRelicId(state);
    var pending = {
      floor: state.floor,
      relicId: relicId
    };
    state.pendingWaypoint = pending;
    state.status = 'waypoint';
    return pending;
  }

  /**
   * Computes the 3 wayside choice descriptors with exact before/after numbers
   * for the player's present state.
   */
  function getWaypointChoices(state) {
    if (!state || !state.player) return [];
    var p = state.player;
    var pending = state.pendingWaypoint || { floor: state.floor, relicId: null };
    var maxBolts = WAYPOINT_CONFIG.maxNormalBolts;

    // 1. Rest
    var hpBefore = p.hp;
    var hpAfterRest = Math.min(p.maxHp, p.hp + WAYPOINT_CONFIG.restHeal);
    var toxBefore = p.toxicity || 0;

    // 2. Supplies
    var potBefore = p.potions || 0;
    var potAfter = potBefore + WAYPOINT_CONFIG.suppliesPotions;
    var oilBefore = p.oils || 0;
    var oilAfter = oilBefore + WAYPOINT_CONFIG.suppliesOils;
    var boltsBefore = p.bolts || 0;
    var boltsAfter = Math.min(maxBolts, boltsBefore + WAYPOINT_CONFIG.suppliesBolts);

    // 3. Offering
    var relicDef = pending.relicId && Content ? Content.getGearById(pending.relicId) : null;
    var relicDisabled = !relicDef;
    var maxHpBefore = p.maxHp;
    var maxHpAfterCost = Math.max(1, maxHpBefore - WAYPOINT_CONFIG.offeringMaxHpCost);
    var hpAfterCost = Math.min(hpBefore, maxHpAfterCost);
    var relicHpBonus = relicDef && relicDef.effects && relicDef.effects.maxHp ? relicDef.effects.maxHp : 0;
    var maxHpFinal = maxHpAfterCost + relicHpBonus;
    var hpFinal = Math.min(maxHpFinal, hpAfterCost + relicHpBonus);

    return [
      {
        index: 0,
        id: 'rest',
        disabled: false,
        preview: {
          hpBefore: hpBefore,
          hpAfter: hpAfterRest,
          maxHp: p.maxHp,
          toxBefore: toxBefore,
          toxAfter: 0
        }
      },
      {
        index: 1,
        id: 'supplies',
        disabled: false,
        preview: {
          potBefore: potBefore,
          potAfter: potAfter,
          oilBefore: oilBefore,
          oilAfter: oilAfter,
          boltsBefore: boltsBefore,
          boltsAfter: boltsAfter,
          maxBolts: maxBolts
        }
      },
      {
        index: 2,
        id: 'offering',
        disabled: relicDisabled,
        relicId: relicDef ? relicDef.id : null,
        relic: relicDef,
        preview: {
          maxHpBefore: maxHpBefore,
          maxHpAfterCost: maxHpAfterCost,
          maxHpFinal: maxHpFinal,
          hpBefore: hpBefore,
          hpAfterCost: hpAfterCost,
          hpFinal: hpFinal,
          relicHpBonus: relicHpBonus
        }
      }
    ];
  }

  /**
   * Resolves a wayside shrine choice (0 = Rest, 1 = Supplies, 2 = Offering).
   * No turn passes and no monster acts.
   */
  function chooseWaypoint(state, index, hooks) {
    if (!state || state.status !== 'waypoint' || !state.pendingWaypoint || !state.player) {
      return { ok: false, reason: 'not_in_waypoint' };
    }
    var choices = getWaypointChoices(state);
    var choice = choices[index];
    if (!choice) {
      return { ok: false, reason: 'invalid_choice' };
    }
    if (choice.disabled) {
      return { ok: false, reason: 'disabled' };
    }

    var p = state.player;
    var addLogFn = hooks && hooks.addLog ? hooks.addLog : NS.Engine ? NS.Engine.addLog : null;
    var recomputeFovFn =
      hooks && hooks.recomputeFov ? hooks.recomputeFov : NS.Engine ? NS.Engine.recomputeFov : null;

    if (choice.id === 'rest') {
      var prevHp = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + WAYPOINT_CONFIG.restHeal);
      var healed = p.hp - prevHp;
      p.toxicity = 0;
      if (addLogFn) {
        addLogFn(state, 'log.waypoint_rest', { healed: healed }, 'good');
      }
    } else if (choice.id === 'supplies') {
      p.potions = (p.potions || 0) + WAYPOINT_CONFIG.suppliesPotions;
      p.oils = (p.oils || 0) + WAYPOINT_CONFIG.suppliesOils;
      var beforeB = p.bolts || 0;
      p.bolts = Math.min(WAYPOINT_CONFIG.maxNormalBolts, beforeB + WAYPOINT_CONFIG.suppliesBolts);
      var gainedB = p.bolts - beforeB;
      if (addLogFn) {
        addLogFn(
          state,
          'log.waypoint_supplies',
          {
            potions: WAYPOINT_CONFIG.suppliesPotions,
            oils: WAYPOINT_CONFIG.suppliesOils,
            bolts: gainedB
          },
          'good'
        );
      }
    } else if (choice.id === 'offering') {
      var relic = choice.relic;
      p.maxHp = Math.max(1, p.maxHp - WAYPOINT_CONFIG.offeringMaxHpCost);
      p.hp = Math.min(p.hp, p.maxHp);
      if (relic) {
        if (p.gear.indexOf(relic.id) === -1) {
          p.gear.push(relic.id);
        }
        if (!state.spawnedGearIds) state.spawnedGearIds = {};
        state.spawnedGearIds[relic.id] = true;
        if (relic.effects && relic.effects.maxHp) {
          p.maxHp += relic.effects.maxHp;
          p.hp = Math.min(p.maxHp, p.hp + relic.effects.maxHp);
        }
        if (addLogFn) {
          addLogFn(
            state,
            'log.waypoint_offering',
            { gearId: relic.id, cost: WAYPOINT_CONFIG.offeringMaxHpCost },
            'level'
          );
        }
      }
    }

    state.waypointDone = true;
    state.pendingWaypoint = null;
    state.status = 'playing';

    if (recomputeFovFn) {
      recomputeFovFn(state);
    }

    return { ok: true, choice: choice };
  }

  NS.Waypoint = {
    WAYPOINT_CONFIG: WAYPOINT_CONFIG,
    getEligibleOfferingRelics: getEligibleOfferingRelics,
    pickOfferingRelicId: pickOfferingRelicId,
    shouldTriggerWaypoint: shouldTriggerWaypoint,
    openWaypoint: openWaypoint,
    getWaypointChoices: getWaypointChoices,
    chooseWaypoint: chooseWaypoint
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Waypoint;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
