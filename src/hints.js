(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var MarshRules = NS.MarshRules || (typeof require === 'function' ? require('./marsh-rules.js') : null);
  var ForestRules = NS.ForestRules || (typeof require === 'function' ? require('./forest-rules.js') : null);
  var Smith = NS.Smith || (typeof require === 'function' ? require('./smith.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Skills = NS.Skills || (typeof require === 'function' ? require('./skills.js') : null);
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);

  /**
   * Returns a sword key-cap hint ({ key: '1'|'2', blade: 'steel'|'silver' })
   * for an awake enemy within 2 tiles when the held sword is the wrong one.
   * Returns null when hints are disabled, in tutorial, enemy is asleep/far,
   * or the held blade is already effective.
   */
  function getEnemySwordHint(state, monster, hintsEnabled) {
    if (hintsEnabled === false) return null;
    if (!state || !state.player || state.isTutorial) return null;
    if (!monster || monster.hp <= 0 || !monster.awake) return null;

    var dist = MapGen.distanceToMonster(monster, state.player.x, state.player.y);
    if (dist > 2) return null;

    if (monster.kind === 'smith' && (NS.Smith || Smith)) {
      (NS.Smith || Smith).syncSmithCategory(monster);
    }

    if (Engine.isBladeEffective(state.player.blade, monster.category)) {
      return null;
    }

    if (monster.category === 'cursed') {
      return { key: '2', blade: 'silver' };
    }
    return { key: '1', blade: 'steel' };
  }

  /**
   * Checks one-time-per-run forest hints (first seen grass, first standing in fire,
   * first bounty hunter aim, first ash pile, first cooled smith) and logs each once.
   * Returns an array of newly triggered hint keys.
   */
  function applyRunHints(state, addLogFn) {
    var triggered = [];
    if (!state || state.isTutorial || state.status !== 'playing' || !state.map || !state.player) {
      return triggered;
    }
    if (!state.hintFlags || typeof state.hintFlags !== 'object') {
      state.hintFlags = { wrongBladeExplained: false };
    }
    var flags = state.hintFlags;
    var map = state.map;
    var p = state.player;
    var logFn = typeof addLogFn === 'function' ? addLogFn : Engine ? Engine.addLog : null;

    function emit(flagName, logKey) {
      if (flags[flagName]) return;
      flags[flagName] = true;
      triggered.push(logKey);
      if (logFn) {
        logFn(state, logKey, {}, 'warn');
      }
    }

    // 1. First time seeing dry grass
    if (!flags.seenGrass && map.grass && state.visible) {
      for (var gi = 0; gi < map.grass.length; gi++) {
        if (map.grass[gi] === 1 && state.visible[gi] === 1) {
          emit('seenGrass', 'hint.forest_grass');
          break;
        }
      }
    }

    // 2. First time standing in burning ground
    if (!flags.stoodInFire && map.fire && map.fire[MapGen.idx(p.x, p.y, map.width)] > 0) {
      emit('stoodInFire', 'hint.forest_fire');
    }

    // 3. First time seeing a bounty hunter aim
    if (!flags.seenBountyAim && Array.isArray(state.pendingAims)) {
      for (var ai = 0; ai < state.pendingAims.length; ai++) {
        if (state.pendingAims[ai].kind === 'bounty_bolt') {
          emit('seenBountyAim', 'hint.forest_bounty_aim');
          break;
        }
      }
    }

    // 4. First time seeing an ash pile
    if (!flags.seenAshPile && Array.isArray(map.ashPiles) && map.ashPiles.length > 0) {
      for (var pi = 0; pi < map.ashPiles.length; pi++) {
        var pile = map.ashPiles[pi];
        if (state.visible && state.visible[MapGen.idx(pile.x, pile.y, map.width)] === 1) {
          emit('seenAshPile', 'hint.forest_ash_pile');
          break;
        }
      }
    }

    // 5. First time seeing the Shackle Smith (first sight hint) & first time cooled
    if (Array.isArray(map.monsters)) {
      for (var mi = 0; mi < map.monsters.length; mi++) {
        var m = map.monsters[mi];
        if (m.hp <= 0 || m.kind !== 'smith') continue;
        if (!flags.seenSmith && Engine && Engine.isMonsterVisible(state, m)) {
          emit('seenSmith', 'hint.forest_smith_sight');
        }
        if (!flags.seenCooledSmith && (m.cooledTurns || 0) > 0) {
          emit('seenCooledSmith', 'hint.forest_smith_cooled');
        }
      }
    }

    return triggered;
  }

  /**
   * Live guide for the third boss. Returns null, or { step: 1-4, cooledTurns, needSteel }:
   * 1 stand next to a full trough, 2 wait for his mark, 3 get off the marked ground, 4 hit him while cooled.
   */
  function getSmithGuide(state) {
    if (!state || state.status !== 'playing' || !state.map || !state.player || !state.map.troughs) return null;
    var p = state.player;
    var boss = null;
    for (var i = 0; i < state.map.monsters.length; i++) {
      var m = state.map.monsters[i];
      if (m.kind === 'smith' && m.hp > 0) boss = m;
    }
    if (!boss || !(boss.awake || Engine.isMonsterVisible(state, boss))) return null;
    var step = 1;
    if ((boss.cooledTurns || 0) > 0) {
      step = 4;
    } else if (
      (state.pendingBursts || []).some(function (b) {
        return b.kind === 'smith_slam';
      })
    ) {
      step = 3;
    } else if (
      state.map.troughs.some(function (tr) {
        return !(tr.refillTurns > 0) && Math.max(Math.abs(tr.x - p.x), Math.abs(tr.y - p.y)) === 1;
      })
    ) {
      step = 2;
    }
    return { step: step, cooledTurns: boss.cooledTurns || 0, needSteel: p.blade !== 'steel' };
  }

  // The same card for the Bailiff: wax off, steel on, and the stacks that keep feeding him
  function getBailiffGuide(state) {
    if (!state || state.status !== 'playing' || !state.map || !state.map.office) return null;
    var boss = NS.Bailiff && NS.Bailiff.find(state);
    if (!boss || !(boss.awake || Engine.isMonsterVisible(state, boss))) return null;
    var p = state.player;
    var stacks = state.map.office.stacks.filter(function (s) { return !s.burn && !s.gone; });
    var baiting = (state.pendingBursts || []).some(function (b) {
      return b.kind === 'candle_toss' && stacks.some(function (s) { return b.tiles.some(function (t) { return t.x === s.x && t.y === s.y; }); });
    }) || stacks.some(function (s) { return Math.max(Math.abs(s.x - p.x), Math.abs(s.y - p.y)) === 1; });
    return { step: baiting ? 3 : NS.Office.isWaxed(boss) ? 1 : 2, left: stacks.length };
  }

  /**
   * Counts distinct visible living non-mist monsters that would be hit by
   * Hearthspark fire right now.
   */
  function countVisibleEnemiesInFireCone(state) {
    if (!state || !state.map || !state.player) return 0;
    var cone = Engine.getFireConeTiles(state);
    if (!cone || cone.length === 0) return 0;

    var seen = {};
    var count = 0;
    for (var i = 0; i < cone.length; i++) {
      var m = Engine.monsterAt(state, cone[i].x, cone[i].y);
      if (!m || m.hp <= 0 || seen[m.id]) continue;
      if ((m.intangibleTurns || 0) > 0) continue;
      if (!Engine.isMonsterVisible(state, m)) continue;
      seen[m.id] = true;
      count++;
    }
    return count;
  }

  /**
   * Picks at most one contextual HUD hint pill for the real game:
   * 1. Low health (<= 35%) with potions and safe toxicity -> Press Q to heal
   * 2. Fire (floors 1-3 only): >= 2 visible enemies in fire cone & enough stamina -> F: burn N enemies
   */
  function getHudHintPill(state, hintsEnabled) {
    if (hintsEnabled === false) return null;
    if (!state || state.status !== 'playing' || state.isTutorial || !state.player) {
      return null;
    }

    var p = state.player;
    var stats = Engine.getStats(p);

    // 1. Low health pill (at 35% or less, with potions and safe toxicity)
    if (
      p.hp > 0 &&
      p.hp <= p.maxHp * 0.35 &&
      (p.potions || 0) > 0 &&
      p.toxicity <= stats.toxThreshold &&
      p.toxicity + stats.potionTox <= stats.toxThreshold
    ) {
      return {
        id: 'low_hp',
        key: 'hint.pill_heal',
        params: {}
      };
    }

    // 2. Fire pill (floors 1-3 only, >= 2 visible enemies in cone right now, enough stamina, safe)
    if (
      state.floor >= 1 &&
      state.floor <= 3 &&
      p.stamina >= stats.fireCost &&
      (!MarshRules || MarshRules.canCastFireHere(state)) &&
      (!MarshRules || !MarshRules.wouldFireHurtPlayerWithGas(state))
    ) {
      var hits = countVisibleEnemiesInFireCone(state);
      if (hits >= 2) {
        return {
          id: 'fire_multi',
          key: 'hint.pill_fire',
          params: { count: hits }
        };
      }
    }

    // 3. Class skill pill (floors 1-3): several enemies in reach, or one the chain can drag in
    if (Skills && state.floor >= 1 && state.floor <= 3) {
      var sk = Skills.getStatus(state, Engine);
      if (sk && !sk.reason) {
        var far =
          sk.id === 'chain' &&
          Math.abs(sk.aim.targets[0].x - p.x) + Math.abs(sk.aim.targets[0].y - p.y) > 1;
        if (far || sk.targets >= 2) {
          return { id: 'skill', key: 'hint.pill_skill_' + sk.id, params: { count: sk.targets } };
        }
      }
    }

    return null;
  }

  /**
   * Picks one concrete death tip based on what happened in the run.
   * Covers: toxicity, marked tile (root), gas, slinger shot, Ferryman, boss,
   * leech, toad, wisp, wrong sword mostly used vs killer, unused potions,
   * surrounded (fight in corridor), plus killer-specific fallback.
   */
  function pickDeathTip(state) {
    if (!state) {
      return { id: 'generic', key: 'tip.death_generic', params: {} };
    }
    var causeInfo = state.causeOfDeathInfo || null;
    var causeKey = causeInfo && causeInfo.key ? causeInfo.key : '';
    var causeParams = causeInfo && causeInfo.params ? causeInfo.params : {};
    var killerKind = causeParams.monsterKind || null;
    var runStats = state.runStats || {};
    var wrongMap = runStats.wrongHitsByKind || {};
    var rightMap = runStats.rightHitsByKind || {};
    var adjAtDeath = runStats.adjacentAtDeath || 0;

    // 1. Direct hazard / special-attack causes
    if (causeKey === 'death.toxicity') {
      return { id: 'toxicity', key: 'tip.death_toxicity', params: {} };
    }
    if (causeKey === 'death.root') {
      return { id: 'marked_tile', key: 'tip.death_marked_tile', params: {} };
    }
    if (causeKey === 'death.gas') {
      return { id: 'gas', key: 'tip.death_gas', params: {} };
    }
    if (causeKey === 'death.ground_fire' || causeKey === 'death.paper_fire') {
      return { id: 'ground_fire', key: 'tip.death_ground_fire', params: {} };
    }
    if (causeKey === 'death.wisp_burst') {
      return { id: 'wisp', key: 'tip.death_wisp', params: {} };
    }
    if (causeKey === 'death.slinger_shot') {
      return { id: 'slinger', key: 'tip.death_slinger', params: {} };
    }
    if (causeKey === 'death.bounty_bolt' || killerKind === 'bounty') {
      return { id: 'bounty', key: 'tip.death_bounty', params: {} };
    }
    if (
      causeKey === 'death.smith_slam' ||
      causeKey === 'death.smith_shackle' ||
      causeKey === 'death.smith_melee' ||
      killerKind === 'smith'
    ) {
      return { id: 'smith', key: 'tip.death_smith', params: {} };
    }
    // Newer foes all follow one naming rule
    if (Content.MONSTERS[killerKind] && Content.MONSTERS[killerKind].look) {
      return { id: killerKind, key: 'tip.death_' + killerKind, params: {} };
    }
    if (killerKind === 'hound') {
      return { id: 'hound', key: 'tip.death_hound', params: {} };
    }
    if (killerKind === 'cinder') {
      return { id: 'cinder', key: 'tip.death_cinder', params: {} };
    }
    if (
      causeKey === 'death.ferryman_hook' ||
      causeKey === 'death.ferryman_melee' ||
      causeKey === 'death.ferryman_drowned' ||
      killerKind === 'ferryman'
    ) {
      return { id: 'ferryman', key: 'tip.death_ferryman', params: {} };
    }
    if (causeKey === 'death.leech_drain' || killerKind === 'leech') {
      return { id: 'leech', key: 'tip.death_leech', params: {} };
    }
    if (causeKey === 'death.toad_tongue' || killerKind === 'toad') {
      return { id: 'toad', key: 'tip.death_toad', params: {} };
    }
    if (killerKind === 'boss') {
      return { id: 'boss', key: 'tip.death_boss', params: {} };
    }
    if (killerKind === 'wisp') {
      return { id: 'wisp', key: 'tip.death_wisp', params: {} };
    }

    // 2. Killer was mostly hit with the wrong sword
    if (killerKind) {
      var wrongHits = wrongMap[killerKind] || 0;
      var rightHits = rightMap[killerKind] || 0;
      if (wrongHits > 0 && wrongHits >= rightHits) {
        var mSpec = Content && Content.MONSTERS ? Content.MONSTERS[killerKind] : null;
        var isCursed = mSpec ? mSpec.category === 'cursed' : false;
        return {
          id: isCursed ? 'wrong_sword_silver' : 'wrong_sword_steel',
          key: isCursed ? 'tip.death_wrong_sword_silver' : 'tip.death_wrong_sword_steel',
          params: {
            monsterKind: killerKind,
            bossIndex: typeof causeParams.bossIndex === 'number' ? causeParams.bossIndex : null,
            monsterFallback: causeParams.monsterFallback || null
          }
        };
      }
    }

    // 3. Died with unused potions (while not already over toxicity threshold)
    var p = state.player || null;
    if (p && (p.potions || 0) > 0) {
      var stats = Engine.getStats(p);
      if (p.toxicity <= stats.toxThreshold) {
        return {
          id: 'unused_potions',
          key: 'tip.death_unused_potions',
          params: { count: p.potions }
        };
      }
    }

    // 4. Surrounded by 2+ enemies at death
    if (adjAtDeath >= 2) {
      return { id: 'surrounded', key: 'tip.death_surrounded', params: {} };
    }

    // 5. Killer-type specific tips
    if (killerKind === 'wraith') {
      return { id: 'wraith', key: 'tip.death_wraith', params: {} };
    }
    if (killerKind === 'drowned') {
      return { id: 'drowned', key: 'tip.death_drowned', params: {} };
    }
    if (killerKind === 'wolf') {
      return { id: 'wolf', key: 'tip.death_wolf', params: {} };
    }
    if (killerKind === 'slinger') {
      return { id: 'slinger', key: 'tip.death_slinger', params: {} };
    }

    return { id: 'generic', key: 'tip.death_generic', params: {} };
  }

  function formatDeathTip(lang, tip) {
    if (!tip || !I18n) return '';
    var p = tip.params || {};
    var resolved = {};
    for (var k in p) {
      if (Object.prototype.hasOwnProperty.call(p, k)) {
        resolved[k] = p[k];
      }
    }
    if (p.monsterKind) {
      resolved.monster = I18n.resolveMonsterName(
        lang,
        p.monsterKind,
        p.bossIndex,
        p.monsterFallback
      );
    }
    return I18n.t(lang, tip.key, resolved);
  }

  NS.Hints = {
    getSmithGuide: getSmithGuide,
    getBailiffGuide: getBailiffGuide,
    getEnemySwordHint: getEnemySwordHint,
    applyRunHints: applyRunHints,
    countVisibleEnemiesInFireCone: countVisibleEnemiesInFireCone,
    getHudHintPill: getHudHintPill,
    pickDeathTip: pickDeathTip,
    formatDeathTip: formatDeathTip
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Hints;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
