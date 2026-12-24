(function (root) {
  'use strict';

  // Floor 10 Ash Altar (second grim shrine) and the burned_wood road reward. Pure rules, no DOM.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Skills = NS.Skills || (typeof require === 'function' ? require('./skills.js') : null);
  var Route = NS.Route || (typeof require === 'function' ? require('./route.js') : null);

  var SHRINED_FLOOR = 10;

  // Tunable Ash Altar numbers (all in one place)
  var SHRINE2_CONFIG = {
    triggerFloor: SHRINED_FLOOR,
    maxSpecialBolts: 9,
    temperMaxHpCost: 8,
    temperMinMaxHp: 15,
    temperDamage: 2,
    pactToxicity: 35,
    pactToxMargin: 5,
    pactMaxStamina: 2,
    stashPotions: 1,
    stashOils: 1,
    stashFireBolts: 2,
    stashBarbedBolts: 2
  };

  var RISKY_FOREST_CONFIG = {
    areaId: 'ash_forest',
    oils: 1,
    fireBolts: 2,
    temper: 1
  };

  // Looked up at call time: the engine may itself load this file, so it is not required at the top.
  function getToxThreshold(player) {
    var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
    return Engine.getStats(player).toxThreshold;
  }

  // Adds up to the carry cap; a quiver already over the cap is left alone.
  function addSpecialBolts(count, gain) {
    return Math.max(count, Math.min(SHRINE2_CONFIG.maxSpecialBolts, count + gain));
  }

  function getSkillTiers(state) {
    if (Skills.getTiers) return Skills.getTiers(state);
    var base = Skills.SKILLS[state.kit || 'prisoner'] || Skills.SKILLS.prisoner;
    return Skills.UPGRADES[base.id];
  }

  /**
   * Up to 2 remaining unowned skill upgrades Ashen Pact can offer.
   * Empty tiers come first, then options passed over in earlier tiers.
   */
  function pickPactUpgradeIds(state) {
    var owned = Array.isArray(state.skillUpgrades) ? state.skillUpgrades : [];
    var emptyTier = [];
    var passedOver = [];
    var tiers = getSkillTiers(state);
    for (var i = 0; i < tiers.length; i++) {
      var unowned = tiers[i].filter(function (u) {
        return owned.indexOf(u.id) === -1;
      });
      if (unowned.length === tiers[i].length) {
        for (var a = 0; a < unowned.length; a++) emptyTier.push(unowned[a].id);
      } else {
        for (var b = 0; b < unowned.length; b++) passedOver.push(unowned[b].id);
      }
    }
    return emptyTier.concat(passedOver).slice(0, 2);
  }

  function pickPactUpgradeId(state) {
    var opts = pickPactUpgradeIds(state);
    return opts.length > 0 ? opts[0] : null;
  }

  function shouldOfferShrine2(state) {
    if (!state || state.isTutorial) return false;
    return state.floor === SHRINED_FLOOR && !state.shrine2Used && !state.pendingShrine2;
  }

  /**
   * Builds the 3 altar cards with exact before/after numbers for the player's present state.
   * Changes nothing.
   */
  function buildShrine2Offer(state) {
    if (!state || !state.player) return null;
    var cfg = SHRINE2_CONFIG;
    var p = state.player;

    // 1. Blood Temper
    var temperDisabled = p.maxHp - cfg.temperMaxHpCost < cfg.temperMinMaxHp;
    var maxHpAfter = Math.min(p.maxHp, Math.max(cfg.temperMinMaxHp, p.maxHp - cfg.temperMaxHpCost));
    var steelBefore = p.steelBonus || 0;
    var silverBefore = p.silverBonus || 0;

    // 2. Ashen Pact (never lowers toxicity that is already past the clamp)
    var toxBefore = p.toxicity || 0;
    var toxCap = Math.max(0, getToxThreshold(p) - cfg.pactToxMargin);
    var toxAfter = Math.max(toxBefore, Math.min(toxCap, toxBefore + cfg.pactToxicity));
    var upgradeOptions = pickPactUpgradeIds(state);
    var upgradeId = upgradeOptions.length > 0 ? upgradeOptions[0] : null;
    var maxStaminaAfter = upgradeId ? p.maxStamina : p.maxStamina + cfg.pactMaxStamina;

    // 3. Smuggler's Stash
    var potBefore = p.potions || 0;
    var oilBefore = p.oils || 0;
    var fireBefore = p.boltsFire || 0;
    var barbedBefore = p.boltsBarbed || 0;

    return {
      floor: SHRINED_FLOOR,
      stage: (state.pendingShrine2 && state.pendingShrine2.stage) || 'main',
      choices: [
        {
          index: 0,
          id: 'blood_temper',
          disabled: temperDisabled,
          preview: {
            maxHpBefore: p.maxHp,
            maxHpAfter: maxHpAfter,
            hpBefore: p.hp,
            hpAfter: Math.min(p.hp, maxHpAfter),
            steelBonusBefore: steelBefore,
            steelBonusAfter: steelBefore + cfg.temperDamage,
            silverBonusBefore: silverBefore,
            silverBonusAfter: silverBefore + cfg.temperDamage
          }
        },
        {
          index: 1,
          id: 'ashen_pact',
          disabled: false,
          upgradeId: upgradeId,
          upgradeOptions: upgradeOptions,
          preview: {
            toxBefore: toxBefore,
            toxAfter: toxAfter,
            maxStaminaBefore: p.maxStamina,
            maxStaminaAfter: maxStaminaAfter,
            staminaBefore: p.stamina,
            staminaAfter: upgradeId ? p.stamina : maxStaminaAfter
          }
        },
        {
          index: 2,
          id: 'smuggler_stash',
          disabled: false,
          preview: {
            potBefore: potBefore,
            potAfter: potBefore + cfg.stashPotions,
            oilBefore: oilBefore,
            oilAfter: oilBefore + cfg.stashOils,
            boltsFireBefore: fireBefore,
            boltsFireAfter: addSpecialBolts(fireBefore, cfg.stashFireBolts),
            boltsBarbedBefore: barbedBefore,
            boltsBarbedAfter: addSpecialBolts(barbedBefore, cfg.stashBarbedBolts),
            maxSpecialBolts: cfg.maxSpecialBolts
          }
        }
      ]
    };
  }

  // Opens the altar, or returns null when it is not on offer.
  function openShrine2(state) {
    if (!shouldOfferShrine2(state)) return null;
    var offer = buildShrine2Offer(state);
    if (!offer) return null;
    state.pendingShrine2 = offer;
    state.status = 'shrine2';
    return offer;
  }

  /**
   * Resolves an altar choice (0 = Blood Temper, 1 = Ashen Pact, 2 = Smuggler's Stash).
   * When Ashen Pact has 2 unowned skill upgrades and no subIndex is given, enters the
   * 2-card 'pact_pick' step (still status 'shrine2', no toxicity paid yet) where index 0 or 1
   * commits the chosen upgrade. Passing subIndex resolves directly in one call.
   */
  function chooseShrine2(state, index, subIndex) {
    if (!state || state.status !== 'shrine2' || !state.pendingShrine2 || !state.player) {
      return { ok: false, reason: 'not_in_shrine2' };
    }
    // Rebuilt from the state, so a reloaded save only has to keep that the altar is open
    var offer = buildShrine2Offer(state);
    var p = state.player;

    if (state.pendingShrine2.stage === 'pact_pick') {
      var pactChoice = offer.choices[1];
      var chosenUp = pactChoice.upgradeOptions[index];
      if (!chosenUp) {
        return { ok: false, reason: 'invalid_choice' };
      }
      var pactDetails = pactChoice.preview;
      pactDetails.upgradeId = chosenUp;
      p.toxicity = pactDetails.toxAfter;
      p.maxStamina = pactDetails.maxStaminaAfter;
      p.stamina = pactDetails.staminaAfter;
      state.skillUpgrades = (state.skillUpgrades || []).concat(chosenUp);
      state.shrine2Used = true;
      state.pendingShrine2 = null;
      state.status = 'playing';
      return { ok: true, choiceId: 'ashen_pact', details: pactDetails };
    }

    var choice = offer.choices[index];
    if (!choice) {
      return { ok: false, reason: 'invalid_choice' };
    }
    if (choice.disabled) {
      return { ok: false, reason: 'disabled' };
    }

    var details = choice.preview;

    if (choice.id === 'blood_temper') {
      p.maxHp = details.maxHpAfter;
      p.hp = details.hpAfter;
      p.steelBonus = details.steelBonusAfter;
      p.silverBonus = details.silverBonusAfter;
    } else if (choice.id === 'ashen_pact') {
      var opts = choice.upgradeOptions || [];
      if (opts.length > 1) {
        if (subIndex === undefined || subIndex === null) {
          state.pendingShrine2 = offer;
          state.pendingShrine2.stage = 'pact_pick';
          return { ok: true, choiceId: 'ashen_pact', pendingPick: true, options: opts.slice(), details: details };
        }
        var picked = opts[subIndex];
        if (!picked) {
          return { ok: false, reason: 'invalid_choice' };
        }
        details.upgradeId = picked;
        p.toxicity = details.toxAfter;
        p.maxStamina = details.maxStaminaAfter;
        p.stamina = details.staminaAfter;
        state.skillUpgrades = (state.skillUpgrades || []).concat(picked);
      } else {
        details.upgradeId = choice.upgradeId;
        p.toxicity = details.toxAfter;
        p.maxStamina = details.maxStaminaAfter;
        p.stamina = details.staminaAfter;
        if (choice.upgradeId) {
          state.skillUpgrades = (state.skillUpgrades || []).concat(choice.upgradeId);
        }
      }
    } else if (choice.id === 'smuggler_stash') {
      p.potions = details.potAfter;
      p.oils = details.oilAfter;
      p.boltsFire = details.boltsFireAfter;
      p.boltsBarbed = details.boltsBarbedAfter;
    }

    state.shrine2Used = true;
    state.pendingShrine2 = null;
    state.status = 'playing';

    return { ok: true, choiceId: choice.id, details: details };
  }

  function backFromPactPick(state) {
    if (!state || state.status !== 'shrine2' || !state.pendingShrine2 || state.pendingShrine2.stage !== 'pact_pick') {
      return false;
    }
    state.pendingShrine2.stage = 'main';
    return true;
  }

  /**
   * Pays the burned_wood road's supplies once, on arriving at floor 10.
   * `fireBolts` in the summary is the number that actually fit in the quiver.
   */
  function grantRiskyForestReward(state) {
    if (!state || !state.player || state.isTutorial || state.riskyForestRewarded) return { granted: false };
    if (state.floor !== SHRINED_FLOOR) return { granted: false };
    if (Route.getRouteForArea(state, RISKY_FOREST_CONFIG.areaId) !== 'risky') return { granted: false };

    var p = state.player;
    var fireBefore = p.boltsFire || 0;
    p.oils = (p.oils || 0) + RISKY_FOREST_CONFIG.oils;
    p.boltsFire = addSpecialBolts(fireBefore, RISKY_FOREST_CONFIG.fireBolts);
    p.steelBonus = (p.steelBonus || 0) + RISKY_FOREST_CONFIG.temper;
    p.silverBonus = (p.silverBonus || 0) + RISKY_FOREST_CONFIG.temper;
    state.riskyForestRewarded = true;

    return {
      granted: true,
      oil: RISKY_FOREST_CONFIG.oils,
      fireBolts: p.boltsFire - fireBefore,
      temper: RISKY_FOREST_CONFIG.temper
    };
  }

  NS.Shrine2 = {
    SHRINED_FLOOR: SHRINED_FLOOR,
    SHRINE2_CONFIG: SHRINE2_CONFIG,
    RISKY_FOREST_CONFIG: RISKY_FOREST_CONFIG,
    pickPactUpgradeIds: pickPactUpgradeIds,
    shouldOfferShrine2: shouldOfferShrine2,
    buildShrine2Offer: buildShrine2Offer,
    openShrine2: openShrine2,
    chooseShrine2: chooseShrine2,
    backFromPactPick: backFromPactPick,
    grantRiskyForestReward: grantRiskyForestReward
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Shrine2;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
