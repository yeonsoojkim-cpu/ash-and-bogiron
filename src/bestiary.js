(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);

  var ORDER = [
    'drowned',
    'wolf',
    'wraith',
    'slinger',
    'boss',
    'leech',
    'toad',
    'wisp',
    'ferryman',
    'hound',
    'bounty',
    'captain',
    'cinder',
    'smith',
    'copyist',
    'pressman',
    'seal_bearer',
    'bailiff'
  ];

  var META = {
    drowned: {
      kind: 'drowned',
      locKey: 'bestiary.loc.drowned',
      attackKey: 'bestiary.attack.drowned',
      tipKey: 'tip.death_drowned'
    },
    wolf: {
      kind: 'wolf',
      locKey: 'bestiary.loc.wolf',
      attackKey: 'bestiary.attack.wolf',
      tipKey: 'tip.death_wolf'
    },
    wraith: {
      kind: 'wraith',
      locKey: 'bestiary.loc.wraith',
      attackKey: 'bestiary.attack.wraith',
      tipKey: 'tip.death_wraith'
    },
    slinger: {
      kind: 'slinger',
      locKey: 'bestiary.loc.slinger',
      attackKey: 'bestiary.attack.slinger',
      tipKey: 'tip.death_slinger'
    },
    boss: {
      kind: 'boss',
      locKey: 'bestiary.loc.boss',
      attackKey: 'bestiary.attack.boss',
      tipKey: 'tip.death_boss'
    },
    leech: {
      kind: 'leech',
      locKey: 'bestiary.loc.leech',
      attackKey: 'bestiary.attack.leech',
      tipKey: 'tip.death_leech'
    },
    toad: {
      kind: 'toad',
      locKey: 'bestiary.loc.toad',
      attackKey: 'bestiary.attack.toad',
      tipKey: 'tip.death_toad'
    },
    wisp: {
      kind: 'wisp',
      locKey: 'bestiary.loc.wisp',
      attackKey: 'bestiary.attack.wisp',
      tipKey: 'tip.death_wisp'
    },
    ferryman: {
      kind: 'ferryman',
      locKey: 'bestiary.loc.ferryman',
      attackKey: 'bestiary.attack.ferryman',
      tipKey: 'tip.death_ferryman'
    },
    hound: {
      kind: 'hound',
      locKey: 'bestiary.loc.hound',
      attackKey: 'bestiary.attack.hound',
      tipKey: 'tip.death_hound'
    },
    bounty: {
      kind: 'bounty',
      locKey: 'bestiary.loc.bounty',
      attackKey: 'bestiary.attack.bounty',
      tipKey: 'tip.death_bounty'
    },
    captain: {
      kind: 'captain',
      locKey: 'bestiary.loc.captain',
      attackKey: 'bestiary.attack.captain',
      tipKey: 'tip.death_captain'
    },
    cinder: {
      kind: 'cinder',
      locKey: 'bestiary.loc.cinder',
      attackKey: 'bestiary.attack.cinder',
      tipKey: 'tip.death_cinder'
    },
    smith: {
      kind: 'smith',
      locKey: 'bestiary.loc.smith',
      attackKey: 'bestiary.attack.smith',
      tipKey: 'tip.death_smith'
    },
    copyist: {
      kind: 'copyist',
      locKey: 'bestiary.loc.copyist',
      attackKey: 'bestiary.attack.copyist',
      tipKey: 'tip.death_copyist'
    },
    pressman: {
      kind: 'pressman',
      locKey: 'bestiary.loc.pressman',
      attackKey: 'bestiary.attack.pressman',
      tipKey: 'tip.death_pressman'
    },
    seal_bearer: {
      kind: 'seal_bearer',
      locKey: 'bestiary.loc.seal_bearer',
      attackKey: 'bestiary.attack.seal_bearer',
      tipKey: 'tip.death_seal_bearer'
    },
    bailiff: {
      kind: 'bailiff',
      locKey: 'bestiary.loc.bailiff',
      attackKey: 'bestiary.attack.bailiff',
      tipKey: 'tip.death_bailiff'
    }
  };

  function isValidKind(kind) {
    return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(META, kind);
  }

  function createEmptyData() {
    return {};
  }

  function sanitizeData(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (var i = 0; i < ORDER.length; i++) {
      var kind = ORDER[i];
      var e = raw[kind];
      if (!e || typeof e !== 'object') continue;
      var kills = Math.max(0, parseInt(e.kills, 10) || 0);
      var deaths = Math.max(0, parseInt(e.deaths, 10) || 0);
      var seen = !!(e.seen || kills > 0 || deaths > 0);
      if (seen || kills > 0 || deaths > 0) {
        out[kind] = { seen: seen, kills: kills, deaths: deaths };
      }
    }
    return out;
  }

  function cloneData(data) {
    return sanitizeData(data);
  }

  function ensureEntry(data, kind) {
    if (!data[kind]) {
      data[kind] = { seen: false, kills: 0, deaths: 0 };
    }
    return data[kind];
  }

  /**
   * Knowledge tier for a monster:
   * 0 = never seen (silhouette + ???)
   * 1 = seen in a real run (picture, name, sword [1]/[2], habitat)
   * 2 = killed at least once or killed the player (also HP, attack details, concrete tip)
   */
  function getKnowledgeLevel(data, kind) {
    if (!data || !isValidKind(kind)) return 0;
    var e = data[kind];
    if (!e) return 0;
    if ((e.kills || 0) > 0 || (e.deaths || 0) > 0) return 2;
    if (e.seen) return 1;
    return 0;
  }

  function getEntryStats(data, kind) {
    var e = data && data[kind] ? data[kind] : null;
    return {
      seen: !!(e && (e.seen || e.kills > 0 || e.deaths > 0)),
      kills: e ? Math.max(0, parseInt(e.kills, 10) || 0) : 0,
      deaths: e ? Math.max(0, parseInt(e.deaths, 10) || 0) : 0,
      level: getKnowledgeLevel(data, kind)
    };
  }

  function countKnown(data) {
    var count = 0;
    for (var i = 0; i < ORDER.length; i++) {
      if (getKnowledgeLevel(data, ORDER[i]) >= 1) count++;
    }
    return count;
  }

  function countStudied(data) {
    var count = 0;
    for (var i = 0; i < ORDER.length; i++) {
      if (getKnowledgeLevel(data, ORDER[i]) >= 2) count++;
    }
    return count;
  }

  function getMonsterDetails(data, kind) {
    if (!isValidKind(kind)) return null;
    var spec = Content && Content.MONSTERS ? Content.MONSTERS[kind] : null;
    var meta = META[kind];
    var stats = getEntryStats(data, kind);
    var sword = spec && spec.category === 'cursed' ? 'silver' : 'steel';
    var swordKey = sword === 'silver' ? '2' : '1';

    var attackParams = {};
    if (spec) {
      attackParams.atk = spec.atk;
      if (typeof spec.weakAtk === 'number') attackParams.weakAtk = spec.weakAtk;
      if (typeof spec.aimRange === 'number') attackParams.aimRange = spec.aimRange;
      if (typeof spec.rootDamage === 'number') attackParams.rootDamage = spec.rootDamage;
      if (typeof spec.drainDamage === 'number') attackParams.drainDamage = spec.drainDamage;
      if (typeof spec.tongueDamage === 'number') attackParams.tongueDamage = spec.tongueDamage;
      if (typeof spec.tongueMinRange === 'number') attackParams.tongueMin = spec.tongueMinRange;
      if (typeof spec.tongueMaxRange === 'number') attackParams.tongueMax = spec.tongueMaxRange;
      if (typeof spec.burstDamage === 'number') attackParams.burstDamage = spec.burstDamage;
      if (typeof spec.hookDamage === 'number') attackParams.hookDamage = spec.hookDamage;
      if (typeof spec.hookMinRange === 'number') attackParams.hookMin = spec.hookMinRange;
      if (typeof spec.hookMaxRange === 'number') attackParams.hookMax = spec.hookMaxRange;
      if (typeof spec.stuckTurns === 'number') attackParams.stuckTurns = spec.stuckTurns;
      if (typeof spec.boltDamage === 'number') attackParams.boltDamage = spec.boltDamage;
      if (typeof spec.trailCooldown === 'number') attackParams.trailCd = spec.trailCooldown;
      if (typeof spec.weakAtk === 'number') attackParams.knifeDamage = spec.weakAtk;
      if (typeof spec.reviveTurns === 'number') attackParams.reviveTurns = spec.reviveTurns;
      if (typeof spec.slamDamage === 'number') attackParams.slamDamage = spec.slamDamage;
      ['splashDamage', 'stampDamage', 'candleDamage'].forEach(function (k) { if (typeof spec[k] === 'number') attackParams[k] = spec[k]; });
      if (typeof spec.shackleDamage === 'number') attackParams.shackleDamage = spec.shackleDamage;
      if (typeof spec.shackleMinRange === 'number') attackParams.shackleMin = spec.shackleMinRange;
      if (typeof spec.shackleMaxRange === 'number') attackParams.shackleMax = spec.shackleMaxRange;
      if (typeof spec.cooledTurnsP1 === 'number') attackParams.cooledTurns = spec.cooledTurnsP1;
      if (typeof spec.stunActions === 'number') attackParams.stunActions = spec.stunActions;
    }

    return {
      kind: kind,
      level: stats.level,
      seen: stats.seen,
      kills: stats.kills,
      deaths: stats.deaths,
      glyph: spec ? spec.glyph : '?',
      category: spec ? spec.category : 'cursed',
      sword: sword,
      swordKey: swordKey,
      hp: spec ? spec.hp : 0,
      atk: spec ? spec.atk : 0,
      speed: spec ? spec.speed : 100,
      locKey: meta.locKey,
      attackKey: meta.attackKey,
      attackParams: attackParams,
      tipKey: meta.tipKey
    };
  }

  function recordSeen(data, kind) {
    if (!data || !isValidKind(kind)) return false;
    var e = ensureEntry(data, kind);
    if (e.seen) return false;
    e.seen = true;
    return true;
  }

  function recordKill(data, kind) {
    if (!data || !isValidKind(kind)) return false;
    var e = ensureEntry(data, kind);
    e.seen = true;
    e.kills = (e.kills || 0) + 1;
    return true;
  }

  function recordDeath(data, kind) {
    if (!data || !isValidKind(kind)) return false;
    var e = ensureEntry(data, kind);
    e.seen = true;
    e.deaths = (e.deaths || 0) + 1;
    return true;
  }

  function extractKillerKind(causeInfo) {
    if (!causeInfo || typeof causeInfo !== 'object') return null;
    var params = causeInfo.params || {};
    if (isValidKind(params.monsterKind)) return params.monsterKind;
    var key = causeInfo.key || '';
    if (key === 'death.ferryman_hook' || key === 'death.ferryman_melee') return 'ferryman';
    if (key === 'death.ferryman_drowned') return 'drowned';
    if (key === 'death.leech_drain') return 'leech';
    if (key === 'death.toad_tongue') return 'toad';
    if (key === 'death.wisp_burst') return 'wisp';
    if (key === 'death.slinger_shot') return 'slinger';
    if (key === 'death.root') return 'boss';
    if (key === 'death.bounty_bolt') return 'bounty';
    if (key === 'death.smith_slam' || key === 'death.smith_shackle' || key === 'death.smith_melee') return 'smith';
    return null;
  }

  /**
   * Pure update against an in-memory bestiary data object.
   * Returns { changed, newlySeen, killsRecorded, deathRecorded }.
   * Never records anything during the tutorial.
   */
  function applyStateAndEvents(data, state, events, isMonsterVisibleFn) {
    var result = {
      changed: false,
      newlySeen: [],
      killsRecorded: [],
      deathRecorded: null
    };
    if (!data || !state || state.isTutorial) return result;

    var visFn =
      typeof isMonsterVisibleFn === 'function'
        ? isMonsterVisibleFn
        : NS.Engine
          ? NS.Engine.isMonsterVisible
          : null;

    // 1. Visible monsters -> seen
    if (state.map && Array.isArray(state.map.monsters) && visFn) {
      for (var i = 0; i < state.map.monsters.length; i++) {
        var m = state.map.monsters[i];
        if (!m || m.hp <= 0 || !isValidKind(m.kind)) continue;
        if (visFn(state, m)) {
          if (recordSeen(data, m.kind)) {
            result.changed = true;
            result.newlySeen.push(m.kind);
          }
        }
      }
    }

    // 2. Monster deaths in events -> kills (player kills, and aimed shots that felled another monster)
    if (Array.isArray(events)) {
      for (var ei = 0; ei < events.length; ei++) {
        var ev = events[ei];
        if (ev && ev.type === 'monster_die' && ev.countKill !== false && isValidKind(ev.kind)) {
          var wasSeen = !!(data[ev.kind] && data[ev.kind].seen);
          recordKill(data, ev.kind);
          result.changed = true;
          result.killsRecorded.push(ev.kind);
          if (!wasSeen) {
            result.newlySeen.push(ev.kind);
          }
        }
      }
    }

    // 3. Player death -> deaths (once per run)
    if (state.status === 'dead' && !state.bestiaryDeathRecorded) {
      var killerKind = extractKillerKind(state.causeOfDeathInfo);
      if (killerKind) {
        var wasSeenBeforeDeath = !!(data[killerKind] && data[killerKind].seen);
        recordDeath(data, killerKind);
        state.bestiaryDeathRecorded = true;
        result.changed = true;
        result.deathRecorded = killerKind;
        if (!wasSeenBeforeDeath) {
          result.newlySeen.push(killerKind);
        }
      }
    }

    return result;
  }

  /**
   * Synchronizes sightings, kills, and player death with storage.
   * Writes storage ONLY when something actually changed.
   * Adds one short log line per monster seen for the first time.
   */
  function syncTurnToStorage(state, events, storageOverride, hooks) {
    if (!state || state.isTutorial) {
      return { changed: false, newlySeen: [], killsRecorded: [], deathRecorded: null, data: null };
    }
    var storeApi = NS.Storage || Storage;
    var data = storeApi ? cloneData(storeApi.loadBestiary(storageOverride)) : createEmptyData();
    var visFn = hooks && hooks.isMonsterVisible ? hooks.isMonsterVisible : null;
    var res = applyStateAndEvents(data, state, events, visFn);

    if (res.changed && storeApi) {
      storeApi.saveBestiary(data, storageOverride);
    }

    var addLogFn = hooks && hooks.addLog ? hooks.addLog : NS.Engine ? NS.Engine.addLog : null;
    if (addLogFn && res.newlySeen.length > 0) {
      for (var i = 0; i < res.newlySeen.length; i++) {
        addLogFn(state, 'log.bestiary_added', { monsterKind: res.newlySeen[i] }, 'info');
      }
    }

    res.data = data;
    return res;
  }

  NS.Bestiary = {
    ORDER: ORDER,
    TOTAL: ORDER.length,
    isValidKind: isValidKind,
    createEmptyData: createEmptyData,
    sanitizeData: sanitizeData,
    cloneData: cloneData,
    getKnowledgeLevel: getKnowledgeLevel,
    getEntryStats: getEntryStats,
    countKnown: countKnown,
    countStudied: countStudied,
    getMonsterDetails: getMonsterDetails,
    recordSeen: recordSeen,
    recordKill: recordKill,
    recordDeath: recordDeath,
    extractKillerKind: extractKillerKind,
    applyStateAndEvents: applyStateAndEvents,
    syncTurnToStorage: syncTurnToStorage
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Bestiary;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
