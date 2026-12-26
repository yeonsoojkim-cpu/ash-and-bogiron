(function (root) {
  'use strict';

  // The Village Heard: how the last run ended, how many times the hunter has died, and which line
  // the village has for it. Kept under its own key, so saved runs stay as they are.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  var STORAGE_KEY = 'ash_bogiron_heard_v1';
  var SPEAKERS = ['inn', 'smith', 'herbalist'];
  var STORY_STEPS = 10;
  var memory = null;

  function clean(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var n = Math.floor(r.deathCount);
    var last = r.lastRun && typeof r.lastRun === 'object' && typeof r.lastRun.outcome === 'string' ? r.lastRun : null;
    return { deathCount: n > 0 && isFinite(n) ? n : 0, lastRun: last };
  }

  function storage(override) {
    if (override !== undefined) return override;
    try {
      return root.localStorage || null;
    } catch (err) {
      return null;
    }
  }

  function load(override) {
    var store = storage(override);
    if (!store) return clean(memory);
    try {
      var raw = store.getItem(STORAGE_KEY);
      return clean(raw ? JSON.parse(raw) : override === undefined ? memory : null);
    } catch (err) {
      return clean(override === undefined ? memory : null);
    }
  }

  function save(data, override) {
    if (override === undefined) memory = data;
    var store = storage(override);
    if (!store) return;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      // Storage full or blocked: the village forgets when the page closes
    }
  }

  function causeOf(state) {
    var info = state.causeOfDeathInfo;
    if (!info || !info.key) return '';
    if (info.key === 'death.toxicity') return 'toxicity';
    if (info.key === 'death.paper_fire') return 'paper_fire';
    return (info.params && info.params.monsterKind) || info.key;
  }

  function areaOf(floor) {
    return floor >= 13 ? 'house' : floor >= 10 ? 'forest' : floor >= 6 ? 'marsh' : 'ruins';
  }

  // A finished run. Every death counts once; a win below floor 12 leaves the village nothing to say.
  function recordRun(state, override) {
    var data = load(override);
    var floor = state.floor || 1;
    var dead = state.status === 'dead';
    var outcome = dead ? 'death' : floor >= 15 ? 'win15' : floor >= 12 ? 'win12' : 'win';
    if (dead) data.deathCount += 1;
    data.lastRun = { outcome: outcome, cause: dead ? causeOf(state) : '', floor: floor, area: areaOf(floor) };
    save(data, override);
    return data;
  }

  // First match wins
  function trigger(last) {
    if (!last) return null;
    if (last.outcome === 'win15') return 'win15';
    if (last.outcome === 'win12') return 'win12';
    if (last.outcome !== 'death') return null;
    var floor = last.floor;
    if (last.cause === 'toxicity') return 'toxicity';
    if (floor === 15) return 'boss_bailiff';
    if (floor === 13 || floor === 14 || last.cause === 'paper_fire') return 'house';
    if (floor === 12) return 'boss_smith';
    if (last.cause === 'captain') return 'boss_captain';
    if (floor === 10 || floor === 11) return 'forest';
    if (floor === 9) return 'boss_ferryman';
    if (floor >= 6 && floor <= 8) return 'marsh';
    if (floor === 5) return 'boss_old_wood';
    return 'ruins';
  }

  // { who, key } for the one rumor of this visit, or null
  function rumor(data) {
    var id = trigger(data.lastRun);
    if (!id) return null;
    var who = SPEAKERS[data.deathCount % SPEAKERS.length];
    return { who: who, key: 'heard.' + id + '.' + who };
  }

  function storyKey(data) {
    if (data.lastRun && data.lastRun.outcome === 'win15') return 'village.story.won15';
    return data.deathCount > 0 ? 'village.story.' + Math.min(data.deathCount, STORY_STEPS) : null;
  }

  NS.VillageHeard = {
    STORAGE_KEY: STORAGE_KEY,
    SPEAKERS: SPEAKERS,
    load: load,
    recordRun: recordRun,
    trigger: trigger,
    rumor: rumor,
    storyKey: storyKey
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.VillageHeard;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
