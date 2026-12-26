(function (root) {
  'use strict';

  // Village checkpoints and the score table. No page access here: rules and storage only.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Curses = NS.Curses || (req ? req('./curses.js') : null);

  var CHECKPOINT_KEY = 'ash_bogiron_checkpoint_v1';
  var CHECKPOINT_PREF_KEY = 'ash_bogiron_checkpoint_on_v1';
  var SCORES_KEY = 'ash_bogiron_scores_v1';
  var NAME_KEY = 'ash_bogiron_player_name_v1';

  var SCORE_CONFIG = {
    perFloor: 1000, // one more cleared floor always beats any turn bonus
    turnBonusMax: 999,
    parTurnsPerFloor: 100, // at this pace the turn bonus is half of its maximum
    tableSize: 10,
    nameLength: 12
  };
  var BOARDS = ['single', 'checkpoint'];

  function getStore(override) {
    if (override !== undefined) return override;
    try {
      return root.localStorage || null;
    } catch (err) {
      return null;
    }
  }

  function read(key, override) {
    try {
      var store = getStore(override);
      return store ? store.getItem(key) : null;
    } catch (err) {
      return null;
    }
  }

  function write(key, value, override) {
    try {
      var store = getStore(override);
      if (!store) return false;
      store.setItem(key, value);
      return true;
    } catch (err) {
      return false;
    }
  }

  function num(n) {
    return typeof n === 'number' && isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  // --- Checkpoints ---

  function loadCheckpointsOn(override) {
    return read(CHECKPOINT_PREF_KEY, override) === '1';
  }

  function saveCheckpointsOn(on, override) {
    return write(CHECKPOINT_PREF_KEY, on ? '1' : '0', override);
  }

  function clearCheckpoint(override) {
    write(CHECKPOINT_KEY, '', override);
  }

  function readCheckpoint(state, override) {
    if (!state || !state.checkpoints) return null;
    try {
      var data = JSON.parse(read(CHECKPOINT_KEY, override) || 'null');
      if (!data || !data.meta || data.seed !== state.seed || data.meta.runId !== state.runId) return null;
      return Save.deserializeState(data) ? data : null;
    } catch (err) {
      return null;
    }
  }

  // Called on every save; stores one snapshot per village, on arrival and before any purchase
  function captureCheckpoint(state, override) {
    if (!state || !state.checkpoints || state.isTutorial || state.status !== 'village') return false;
    if (state.checkpointFloor === state.floor) return false;
    var before = state.checkpointFloor;
    state.checkpointFloor = state.floor;
    var ok = write(CHECKPOINT_KEY, JSON.stringify(Save.serializeState(state)), override);
    if (ok) Engine.addLog(state, 'log.checkpoint_saved', {}, 'good');
    else state.checkpointFloor = before;
    return ok;
  }

  // After a death: turns the village snapshot into the saved run. False when there is none.
  function prepareRetry(state, override) {
    if (!state || state.status !== 'dead') return false;
    var data = readCheckpoint(state, override);
    if (!data) return false;
    data.meta.retries = num(state.retries) + 1;
    // Turns lost in failed tries still count towards the score
    data.meta.spentTurns = num(state.spentTurns) + Math.max(0, state.turns - data.turns);
    data.meta.meritPaid = num(state.meritPaid);
    return write(Save.SAVE_STORAGE_KEY, JSON.stringify(data), override);
  }

  // --- Score ---

  function getClearedFloors(state) {
    var done = state.status === 'victory' || state.status === 'village' || state.status === 'route';
    return Math.max(0, done ? state.floor : state.floor - 1);
  }

  // Remembers the turn count at the moment a new floor is cleared, so dying later costs nothing
  function noteProgress(state) {
    if (!state || state.isTutorial) return null;
    var cleared = getClearedFloors(state);
    if (!state.scoreMark || cleared > state.scoreMark.cleared) {
      state.scoreMark = { cleared: cleared, turns: num(state.turns) + num(state.spentTurns) };
    }
    return state.scoreMark;
  }

  // Contract curses raise the whole score on Normal runs
  function computeScore(cleared, turns, curses, difficulty) {
    var floors = num(cleared);
    if (floors === 0) return 0;
    var par = floors * SCORE_CONFIG.parTurnsPerFloor;
    var base = floors * SCORE_CONFIG.perFloor + Math.round((SCORE_CONFIG.turnBonusMax * par) / (par + num(turns)));
    return Math.round(base * Curses.getScoreMultiplier({ curses: curses, difficulty: difficulty }));
  }

  function cleanName(name) {
    return String(name || '').replace(/\s+/g, ' ').trim().slice(0, SCORE_CONFIG.nameLength);
  }

  function loadName(override) {
    return cleanName(read(NAME_KEY, override));
  }

  // Normal runs always rank above Easy runs, matching the best-run policy
  function compareEntries(a, b) {
    var diffOrder = (a && a.difficulty === 'easy' ? 1 : 0) - (b && b.difficulty === 'easy' ? 1 : 0);
    return diffOrder || b.score - a.score || a.turns - b.turns || a.at - b.at;
  }

  function loadScores(override) {
    var out = { single: [], checkpoint: [] };
    var raw = null;
    try {
      raw = JSON.parse(read(SCORES_KEY, override) || 'null');
    } catch (err) {
      raw = null;
    }
    BOARDS.forEach(function (board) {
      var list = raw && Array.isArray(raw[board]) ? raw[board] : [];
      out[board] = list
        .filter(function (e) {
          return e && typeof e === 'object' && num(e.cleared) > 0;
        })
        .map(function (e) {
          var curses = Curses.sanitizeCurses(e.curses);
          var diff = e.difficulty === 'easy' ? 'easy' : 'normal';
          var entry = {
            id: String(e.id || ''),
            name: cleanName(e.name),
            score: computeScore(e.cleared, e.turns, curses, diff),
            cleared: num(e.cleared),
            turns: num(e.turns),
            difficulty: diff,
            kit: typeof e.kit === 'string' ? e.kit : 'prisoner',
            victory: !!e.victory,
            retries: num(e.retries),
            at: num(e.at)
          };
          if (curses.length > 0) entry.curses = curses;
          return entry;
        })
        .sort(compareEntries)
        .slice(0, SCORE_CONFIG.tableSize);
    });
    return out;
  }

  // One line per run on each board: a better retry replaces the earlier line
  function recordScore(state, now, override) {
    var mark = noteProgress(state);
    if (!mark) return null;
    var board = num(state.retries) > 0 ? 'checkpoint' : 'single';
    var curses = Curses.getActiveCurses(state);
    var diff = state.difficulty === 'easy' ? 'easy' : 'normal';
    var entry = {
      id: state.runId || state.seed,
      name: loadName(override),
      score: computeScore(mark.cleared, mark.turns, curses, diff),
      cleared: mark.cleared,
      turns: mark.turns,
      difficulty: diff,
      kit: state.kit || 'prisoner',
      victory: state.status === 'victory' || !!(state.story && state.story.trapdoor), // a Floor 12 win stays one
      retries: num(state.retries),
      at: num(now)
    };
    if (curses.length > 0) entry.curses = curses;
    var result = { board: board, id: entry.id, score: entry.score, rank: 0 };
    if (entry.score === 0) return result;
    var scores = loadScores(override);
    var old = scores[board].filter(function (e) {
      return e.id === entry.id;
    })[0];
    if (!old || compareEntries(entry, old) < 0) {
      scores[board] = scores[board]
        .filter(function (e) {
          return e.id !== entry.id;
        })
        .concat(entry)
        .sort(compareEntries)
        .slice(0, SCORE_CONFIG.tableSize);
      write(SCORES_KEY, JSON.stringify(scores), override);
    }
    scores[board].forEach(function (e, i) {
      if (e.id === entry.id) result.rank = i + 1;
    });
    return result;
  }

  // Also renames the line of the run that just ended, if there is one
  function saveName(name, last, override) {
    var clean = cleanName(name);
    write(NAME_KEY, clean, override);
    if (last && last.rank > 0) {
      var scores = loadScores(override);
      scores[last.board].forEach(function (e) {
        if (e.id === last.id) e.name = clean;
      });
      write(SCORES_KEY, JSON.stringify(scores), override);
    }
    return clean;
  }

  NS.Records = {
    CHECKPOINT_KEY: CHECKPOINT_KEY,
    SCORES_KEY: SCORES_KEY,
    SCORE_CONFIG: SCORE_CONFIG,
    BOARDS: BOARDS,
    loadCheckpointsOn: loadCheckpointsOn,
    saveCheckpointsOn: saveCheckpointsOn,
    clearCheckpoint: clearCheckpoint,
    captureCheckpoint: captureCheckpoint,
    prepareRetry: prepareRetry,
    noteProgress: noteProgress,
    computeScore: computeScore,
    loadScores: loadScores,
    recordScore: recordScore,
    loadName: loadName,
    saveName: saveName
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Records;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
