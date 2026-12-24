(function (root) {
  'use strict';

  // One always-on passive per starting class. Pure rules, no DOM.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  var DEFAULT_KIT_ID = 'prisoner';
  var KILL_STAMINA = 2;
  var PASSIVES = {
    // Prisoner: hits harder at half health or less
    prisoner: { id: 'last_ditch', meleeBonus: 3, hpFraction: 0.5 },
    // Swordsman: waiting braces for one blow and powers up the next strike; oils last longer
    swordsman: { id: 'iron_stance', meleeBonus: 3, meleeReduction: 3, braceTurns: 1, oilBonusCharges: 2 },
    // Fire-keeper: ground fire hurts half as much, her burns last longer
    firekeeper: { id: 'emberborn', groundFireMult: 0.5, extraBurnTurns: 1 },
    // Rogue: punishes burning, pinned or marked enemies
    crossbowman: { id: 'shadow_aim', meleeBonus: 3, boltBonus: 3, staminaOnHit: 1 }
  };
  // Pack monsters give less stamina back, so a pack cannot pay for endless fire
  var PACK_KILL_STAMINA = 1;

  // Unknown or missing kits count as the prisoner
  function getPassive(kitId) {
    return Object.prototype.hasOwnProperty.call(PASSIVES, kitId) ? PASSIVES[kitId] : PASSIVES[DEFAULT_KIT_ID];
  }

  function statePassive(state) {
    return getPassive(state && state.kit);
  }

  function hasPassive(state, kitId) {
    return statePassive(state) === PASSIVES[kitId];
  }

  // Engine stats may leave out the maximums; the player always has them
  function getMax(stats, player, key) {
    return stats && typeof stats[key] === 'number' ? stats[key] : player[key];
  }

  function isDebuffed(m) {
    return !!m && (m.burnTurns > 0 || m.pinnedTurns > 0 || m.emberMarkTurns > 0);
  }

  function isBraced(state) {
    return hasPassive(state, 'swordsman') && !!state.player && state.player.braceTurns > 0;
  }

  function isLastDitchActive(state, stats) {
    var player = state && state.player;
    if (!player || !hasPassive(state, 'prisoner')) return false;
    return player.hp <= Math.floor(getMax(stats, player, 'maxHp') * PASSIVES.prisoner.hpFraction);
  }

  function getMeleeBonus(state, target, stats) {
    var player = state && state.player;
    if (!player) return 0;
    var passive = statePassive(state);
    var active = false;
    if (passive === PASSIVES.prisoner) {
      active = isLastDitchActive(state, stats);
    } else if (passive === PASSIVES.swordsman) {
      active = isBraced(state);
    } else if (passive === PASSIVES.crossbowman) {
      active = isDebuffed(target);
    }
    return active ? passive.meleeBonus : 0;
  }

  // Call after a melee strike lands its bonus
  function consumeMeleeBrace(state) {
    if (!isBraced(state)) return false;
    state.player.braceTurns = 0;
    return true;
  }

  function getBoltBonus(state, target) {
    return hasPassive(state, 'crossbowman') && isDebuffed(target) ? PASSIVES.crossbowman.boltBonus : 0;
  }

  // Returns 1 whenever the passive triggers, even if stamina is already full
  function onCrossbowHit(state, target, stats) {
    if (!hasPassive(state, 'crossbowman') || !state.player || !isDebuffed(target)) return 0;
    var player = state.player;
    var gain = PASSIVES.crossbowman.staminaOnHit;
    player.stamina = Math.min(getMax(stats, player, 'maxStamina'), player.stamina + gain);
    return gain;
  }

  function getOilBonusCharges(state) {
    return hasPassive(state, 'swordsman') ? PASSIVES.swordsman.oilBonusCharges : 0;
  }

  function onWait(state) {
    if (!hasPassive(state, 'swordsman') || !state.player) return false;
    state.player.braceTurns = PASSIVES.swordsman.braceTurns;
    return true;
  }

  function tickBrace(state) {
    var player = state && state.player;
    if (player && player.braceTurns > 0) player.braceTurns = Math.max(0, player.braceTurns - 1);
  }

  // The caller keeps the final damage at 1 or more
  function getIncomingMeleeReduction(state) {
    return isBraced(state) ? PASSIVES.swordsman.meleeReduction : 0;
  }

  function adjustGroundFireDamage(state, dmg) {
    return hasPassive(state, 'firekeeper') ? Math.ceil(dmg * PASSIVES.firekeeper.groundFireMult) : dmg;
  }

  function getExtraBurnTurns(state) {
    return hasPassive(state, 'firekeeper') ? PASSIVES.firekeeper.extraBurnTurns : 0;
  }

  // Applies to every class. Live and saved monsters carry the flag as `pack`; `isPack` works too.
  function getKillStaminaRefund(state, monster) {
    return monster && (monster.isPack || monster.pack) ? PACK_KILL_STAMINA : KILL_STAMINA;
  }

  NS.Passives = {
    PASSIVES: PASSIVES,
    getPassive: getPassive,
    isLastDitchActive: isLastDitchActive,
    getMeleeBonus: getMeleeBonus,
    consumeMeleeBrace: consumeMeleeBrace,
    getBoltBonus: getBoltBonus,
    onCrossbowHit: onCrossbowHit,
    getOilBonusCharges: getOilBonusCharges,
    onWait: onWait,
    tickBrace: tickBrace,
    getIncomingMeleeReduction: getIncomingMeleeReduction,
    adjustGroundFireDamage: adjustGroundFireDamage,
    getExtraBurnTurns: getExtraBurnTurns,
    getKillStaminaRefund: getKillStaminaRefund
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Passives;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
