(function (root) {
  'use strict';

  // The look line: what one visible monster is, and how many blows settle the matter either way.
  // Pure rules, no DOM. Works on copies only, so looking never changes the run.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Content = NS.Content || (req ? req('./content.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Elites = NS.Elites || (req ? req('./elites.js') : null);
  var ForestRules = NS.ForestRules || (req ? req('./forest-rules.js') : null);

  var MAX_BLOWS = 999;
  var LOW_HEALTH_PERCENT = 35;

  function copy(obj) {
    return Object.assign({}, obj);
  }

  // A scratch state for damage only: no monsters, no log, no shared player
  function scratch(state) {
    var sim = copy(state);
    sim.player = copy(state.player);
    sim.player.oilCharges = copy(state.player.oilCharges);
    sim.log = [];
    sim.runStats = null;
    sim.map = copy(state.map);
    sim.map.monsters = [];
    return sim;
  }

  // Landed blows with the blade in hand. `fading`: timed openings (burning, pinned, stuck on a
  // post, cooled by water) only help the first blow.
  function countBlows(state, monster, hp, fading) {
    var sim = scratch(state);
    var foe = copy(monster);
    foe.hp = hp;
    var blows = 0;
    while (foe.hp > 0 && blows < MAX_BLOWS) {
      var calc = Engine.computePlayerMeleeDamage(sim, foe);
      foe.hp -= calc.damage;
      Engine.spendMeleeBonuses(sim, foe, calc);
      blows++;
      if (fading) foe.burnTurns = foe.pinnedTurns = foe.stuckTurns = foe.cooledTurns = 0;
    }
    return blows;
  }

  function blowsToKill(state, monster) {
    var counts = [countBlows(state, monster, monster.hp, false), countBlows(state, monster, monster.hp, true)];
    var burn = Math.min(monster.hp - 1, (monster.burnTurns || 0) * Engine.BURN_DAMAGE);
    if (burn > 0) counts.push(countBlows(state, monster, monster.hp - burn, false));
    var affix = Elites.getAffix(monster);
    var most = Math.max.apply(null, counts);
    return {
      min: Math.min.apply(null, counts),
      max: most,
      // Blood-drinkers heal between blows, so the count can only be a floor
      open: most > 1 && (monster.kind === 'leech' || !!(affix && affix.healOnHit))
    };
  }

  // Every way this monster can hurt the hunter by itself, before armour
  function listAttacks(monster) {
    var spec = Content.MONSTERS[monster.kind] || {};
    var forest = Content.FOREST_CONFIG;
    var melee = { raw: monster.atk, kind: 'melee' };
    switch (monster.kind) {
      case 'slinger':
        return [{ raw: monster.atk, kind: 'ranged' }, { raw: spec.weakAtk, kind: 'melee' }];
      case 'bounty':
        return [{ raw: spec.boltDamage, kind: 'ranged' }, { raw: spec.weakAtk, kind: 'melee' }];
      case 'wisp':
        return [{ raw: spec.burstDamage, kind: 'wisp_burst', marshBlast: true }, { raw: spec.weakAtk, kind: 'melee' }];
      case 'leech':
        return [melee, { raw: spec.drainDamage, kind: 'drain' }];
      case 'toad':
        return [melee, { raw: spec.tongueDamage, kind: 'ranged' }];
      case 'boss':
        return [melee, { raw: spec.rootDamage, kind: 'root' }];
      case 'ferryman':
        return [melee, { raw: spec.hookDamage, kind: 'ranged' }];
      case 'smith':
        return [melee, { raw: forest.smithSlamDamage, kind: 'slam' }, { raw: forest.smithShackleDamage, kind: 'ranged' }];
      case 'pressman':
        return [melee, { raw: spec.slamDamage, kind: 'slam' }];
      case 'seal_bearer':
        return [melee, { raw: spec.splashDamage, kind: 'slam' }];
      case 'bailiff':
        return [melee, { raw: spec.stampDamage, kind: 'slam' }, { raw: spec.candleDamage, kind: 'slam' }, { raw: spec.boltDamage, kind: 'ranged' }];
      default:
        return [melee];
    }
  }

  // Runs the real damage rules (armour, gear, difficulty, Stubborn) until the copy falls
  function countWounds(state, monster, attack) {
    var sim = scratch(state);
    // A brace only holds on the turn the hunter waits, so the next blow does not meet it
    sim.player.braceTurns = 0;
    var foe = copy(monster);
    var cause = { key: 'death.monster', params: {} };
    var blows = 0;
    while (sim.status !== 'dead' && blows < MAX_BLOWS) {
      var dealt = Engine.damagePlayer(sim, attack.raw, cause, [], { kind: attack.kind, marshBlast: attack.marshBlast });
      if (attack.kind === 'melee') Engine.applyEliteStrike(sim, foe, dealt, cause, []);
      blows++;
    }
    return blows;
  }

  function blowsToDie(state, monster) {
    var counts = listAttacks(monster).map(function (attack) {
      return countWounds(state, monster, attack);
    });
    return { min: Math.min.apply(null, counts), max: Math.max.apply(null, counts), open: false };
  }

  // Null for anything the hunter cannot see
  function describe(state, monster) {
    if (!state || state.status !== 'playing' || !monster || !Engine.isMonsterVisible(state, monster)) return null;
    return {
      id: monster.id,
      kind: monster.kind,
      bossIndex: monster.bossIndex,
      name: monster.name,
      elite: Elites.getAffix(monster) ? monster.elite : null,
      hp: monster.hp,
      maxHp: monster.maxHp,
      toKill: blowsToKill(state, monster),
      toDie: blowsToDie(state, monster)
    };
  }

  function formatRange(range) {
    if (range.open) return range.min + '+';
    return range.min === range.max ? String(range.min) : range.min + '–' + range.max;
  }

  // Visible monsters, nearest first
  function listVisible(state) {
    var p = state.player;
    return state.map.monsters
      .filter(function (m) {
        return Engine.isMonsterVisible(state, m);
      })
      .sort(function (a, b) {
        return MapGen.distanceToMonster(a, p.x, p.y) - MapGen.distanceToMonster(b, p.x, p.y);
      });
  }

  // Next monster id for the look key; null after the last one
  function nextId(state, currentId) {
    var list = listVisible(state);
    var at = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === currentId) at = i;
    }
    return at + 1 < list.length ? list[at + 1].id : null;
  }

  function findVisible(state, id) {
    return (
      listVisible(state).filter(function (m) {
        return m.id === id;
      })[0] || null
    );
  }

  function findVisibleAt(state, x, y) {
    var m = Engine.isVisible(state, x, y) ? Engine.monsterAt(state, x, y) : null;
    return m && Engine.isMonsterVisible(state, m) ? m : null;
  }

  function isLowHealth(player) {
    return player.hp * 100 <= player.maxHp * LOW_HEALTH_PERCENT;
  }

  // Total health toxicity will drain before fading back to the safe threshold.
  function pendingToxicityDamage(toxicity, stats) {
    var tox = Math.max(0, Math.floor(toxicity || 0));
    var thresh = stats && typeof stats.toxThreshold === 'number' ? stats.toxThreshold : 60;
    var decay = Math.max(1, stats && typeof stats.toxDecay === 'number' ? stats.toxDecay : 3);
    var total = 0;
    while (tox > thresh) {
      var excess = tox - thresh;
      total += Math.max(2, Math.floor(excess / 10) + 1);
      tox = Math.max(0, tox - decay);
    }
    return total;
  }

  function playerToxicSpent(state) {
    if (!state || !state.player || !Engine) return 0;
    return pendingToxicityDamage(state.player.toxicity, Engine.getStats(state.player));
  }

  // Total health burning will drain from a monster before the flames go out.
  function monsterBurnSpent(monster) {
    if (!monster || monster.hp <= 0 || (monster.burnTurns || 0) <= 0) return 0;
    if (ForestRules && ForestRules.isFireImmune(monster)) return 0;
    var ticks = monster.burnTurns;
    if (monster.kind === 'smith') {
      ticks = Math.min(ticks, monster.cooledTurns || 0);
    }
    var perTurn = Engine && Engine.BURN_DAMAGE ? Engine.BURN_DAMAGE : 3;
    return Math.max(0, ticks) * perTurn;
  }

  // What drinking a potion right now really leaves you with after its toxicity finishes ticking.
  function potionPreview(state) {
    if (!state || !state.player || state.status !== 'playing' || !Engine) return null;
    var p = state.player;
    var stats = Engine.getStats(p);
    var beforeToxDmg = pendingToxicityDamage(p.toxicity, stats);
    var beforeKept = Math.max(0, p.hp - beforeToxDmg);
    var healedHp = Math.min(p.maxHp, p.hp + stats.potionHeal);
    var healed = healedHp - p.hp;
    var afterTox = Math.min(stats.maxTox, p.toxicity + stats.potionTox);
    var toxLoss = pendingToxicityDamage(afterTox, stats);
    var keptHp = Math.max(0, healedHp - toxLoss);
    return {
      hp: p.hp,
      maxHp: p.maxHp,
      healed: healed,
      healedHp: healedHp,
      afterTox: afterTox,
      toxLoss: toxLoss,
      keptHp: keptHp,
      netFromHp: keptHp - p.hp,
      netGain: keptHp - beforeKept,
      overLimit: afterTox > stats.toxThreshold,
      fatal: keptHp <= 0 && toxLoss > 0
    };
  }

  // The hunter's own bar: once hurt, while toxic, or while there is something in sight that could hurt
  function showPlayerBar(state) {
    if (!state || state.status === 'dead' || state.status === 'victory') return false;
    return state.player.hp < state.player.maxHp || playerToxicSpent(state) > 0 || listVisible(state).length > 0;
  }

  function potionWarns(state) {
    return !!state && state.status === 'playing' && state.player.potions > 0 && isLowHealth(state.player);
  }

  NS.Look = {
    isLowHealth: isLowHealth,
    pendingToxicityDamage: pendingToxicityDamage,
    playerToxicSpent: playerToxicSpent,
    monsterBurnSpent: monsterBurnSpent,
    potionPreview: potionPreview,
    showPlayerBar: showPlayerBar,
    potionWarns: potionWarns,
    describe: describe,
    formatRange: formatRange,
    listAttacks: listAttacks,
    nextId: nextId,
    findVisible: findVisible,
    findVisibleAt: findVisibleAt,
    listVisible: listVisible
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Look;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
