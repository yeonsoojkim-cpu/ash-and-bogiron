(function (root) {
  'use strict';

  // Elite monsters: a few normal monsters per floor get one visible affix, better stats and
  // a coin bonus. Picked with their own random stream, so state.rng is never touched.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var RNG = NS.RNG || (req ? req('./rng.js') : null);

  var AFFIXES = {
    armored: { id: 'armored', name: 'Armored', eliteArmor: 2, hpMult: 1.2, xpMult: 1.5, coins: 4 },
    hasted: { id: 'hasted', name: 'Hasted', speedMult: 1.25, atkBonus: 1, xpMult: 1.5, coins: 4 },
    smoldering: { id: 'smoldering', name: 'Smoldering', fireImmune: true, extraFireDmg: 3, xpMult: 1.5, coins: 5 },
    leeching: { id: 'leeching', name: 'Leeching', hpMult: 1.15, healOnHit: 3, xpMult: 1.5, coins: 5 }
  };
  var AFFIX_IDS = ['armored', 'hasted', 'smoldering', 'leeching'];

  var CONFIG = {
    enabled: true,
    // Floors left out (1 and the boss floors 5, 9, 12) never get elites
    floors: { 2: 1, 3: 1, 4: 1, 6: 2, 7: 2, 8: 2, 10: 2, 11: 2, 13: 2, 14: 2 },
    easyFloors: { 2: 0 },
    // A leech's speed is reset every turn from the water around it, so hasted would do nothing;
    // an ember hound is already immune to fire, so smoldering would waste half its identity.
    excluded: { leech: ['hasted'], hound: ['smoldering'] }
  };

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isBoss(monster) {
    return !!monster.isBoss || monster.kind === 'boss';
  }

  function isPackMonster(monster) {
    return !!(monster.pack || monster.isPack);
  }

  function getAffix(monster) {
    return monster && monster.elite && has(AFFIXES, monster.elite) ? AFFIXES[monster.elite] : null;
  }

  // Returns true when the monster became an elite
  function applyAffix(monster, affixId) {
    if (!monster || !has(AFFIXES, affixId) || isBoss(monster) || monster.elite) return false;
    var a = AFFIXES[affixId];
    monster.elite = affixId;
    if (a.hpMult) {
      var gain = Math.round(monster.maxHp * a.hpMult) - monster.maxHp;
      monster.maxHp += gain;
      monster.hp += gain;
    }
    if (a.atkBonus) monster.atk += a.atkBonus;
    if (a.speedMult) monster.speed = Math.round(monster.speed * a.speedMult);
    monster.xp = Math.round(monster.xp * a.xpMult);
    monster.eliteCoins = a.coins;
    if (a.eliteArmor) monster.eliteArmor = a.eliteArmor;
    if (a.fireImmune) monster.fireImmune = true;
    return true;
  }

  function countForFloor(state, floorNum) {
    if (!state || state.isTutorial || !has(CONFIG.floors, floorNum)) return 0;
    if (state.difficulty === 'easy' && has(CONFIG.easyFloors, floorNum)) return CONFIG.easyFloors[floorNum];
    return CONFIG.floors[floorNum];
  }

  // Packs.applyToFloor names its monsters m_<floor>_p<pack>_<member>
  function packKey(monster) {
    if (monster.packId !== undefined && monster.packId !== null) return 'id:' + monster.packId;
    var match = /^(.*_p\d+)_\d+$/.exec(String(monster.id));
    return match ? match[1] : 'pack';
  }

  function groupPacks(monsters) {
    var packs = [];
    var byKey = {};
    monsters.forEach(function (m) {
      if (!isPackMonster(m)) return;
      var key = packKey(m);
      if (!has(byKey, key)) {
        byKey[key] = [];
        packs.push(byKey[key]);
      }
      byKey[key].push(m);
    });
    return packs;
  }

  function pickAffixId(rng, monster) {
    var banned = has(CONFIG.excluded, monster.kind) ? CONFIG.excluded[monster.kind] : [];
    return rng.pick(
      AFFIX_IDS.filter(function (id) {
        return banned.indexOf(id) === -1;
      })
    );
  }

  // Returns the monsters it promoted. opts.map is for a map that is not on state yet;
  // opts.cursedPacks also promotes the leader of every pack.
  // Running it again on the same floor adds nothing.
  function applyElitesToFloor(state, floorNum, opts) {
    var promoted = [];
    var map = (opts && opts.map) || (state && state.map);
    if (!CONFIG.enabled || !state || state.isTutorial || !has(CONFIG.floors, floorNum)) return promoted;
    if (!map || !Array.isArray(map.monsters)) return promoted;

    var rng = RNG.createRng(RNG.hashSeed(String(state.seed) + ':elites:' + floorNum));

    function canPromote(m) {
      return !isBoss(m) && !m.elite && m.hp > 0;
    }

    function promote(m) {
      if (applyAffix(m, pickAffixId(rng, m))) promoted.push(m);
    }

    var normal = map.monsters.filter(function (m) {
      return !isPackMonster(m);
    });
    var already = normal.filter(function (m) {
      return !!m.elite;
    }).length;
    var count = Math.max(0, countForFloor(state, floorNum) - already);
    rng.shuffle(normal.filter(canPromote)).slice(0, count).forEach(promote);

    if (opts && opts.cursedPacks) {
      groupPacks(map.monsters).forEach(function (pack) {
        var hasElite = pack.some(function (m) {
          return !!m.elite;
        });
        var leader = pack.filter(canPromote)[0];
        if (!hasElite && leader) promote(leader);
      });
    }
    return promoted;
  }

  function getArmorBonus(monster) {
    return (monster && monster.eliteArmor) || 0;
  }

  // Heals the monster itself, but only reports fire damage: the engine applies it to the
  // player, so death and its cause stay in one place. Returns {} when nothing happens.
  function onEliteMeleeHitPlayer(state, monster, dealtDmg) {
    var a = getAffix(monster);
    if (!a || !(dealtDmg > 0) || monster.hp <= 0) return {};
    if (a.healOnHit) {
      var before = monster.hp;
      monster.hp = Math.min(monster.maxHp, monster.hp + a.healOnHit);
      return { healed: monster.hp - before };
    }
    if (a.extraFireDmg) return { extraFireDmg: a.extraFireDmg };
    return {};
  }

  function getBonusCoins(monster) {
    return monster && monster.elite ? monster.eliteCoins || 0 : 0;
  }

  NS.Elites = {
    AFFIXES: AFFIXES,
    AFFIX_IDS: AFFIX_IDS,
    CONFIG: CONFIG,
    applyAffix: applyAffix,
    countForFloor: countForFloor,
    applyElitesToFloor: applyElitesToFloor,
    getAffix: getAffix,
    getArmorBonus: getArmorBonus,
    onEliteMeleeHitPlayer: onEliteMeleeHitPlayer,
    getBonusCoins: getBonusCoins
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Elites;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
