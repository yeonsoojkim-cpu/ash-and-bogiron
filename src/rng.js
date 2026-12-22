(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  function hashSeed(seed) {
    var str = String(seed === undefined || seed === null ? '0' : seed);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    // Final avalanche mix (xmur3 style)
    h ^= h >>> 16;
    h = Math.imul(h, 2246822507) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 3266489909) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }

  function createRng(seed, initialState) {
    var hasInitial = typeof initialState === 'number' && isFinite(initialState);
    var state = hasInitial ? (initialState >>> 0) : hashSeed(seed);
    if (!hasInitial && state === 0) state = 0x9e3779b9;

    function nextUint32() {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }

    function next() {
      return nextUint32() / 4294967296;
    }

    function int(min, max) {
      if (max <= min) return min;
      var span = max - min + 1;
      return min + (nextUint32() % span);
    }

    function chance(prob) {
      return next() < prob;
    }

    function pick(list) {
      if (!list || list.length === 0) return undefined;
      return list[int(0, list.length - 1)];
    }

    function shuffle(list) {
      var arr = list.slice();
      for (var i = arr.length - 1; i > 0; i--) {
        var j = int(0, i);
        var tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    }

    function getState() {
      return state;
    }

    function setState(nextState) {
      state = nextState >>> 0;
    }

    return {
      seed: String(seed),
      next: next,
      nextUint32: nextUint32,
      int: int,
      chance: chance,
      pick: pick,
      shuffle: shuffle,
      getState: getState,
      setState: setState
    };
  }

  function fromState(seed, savedState) {
    return createRng(seed, savedState);
  }

  NS.RNG = {
    hashSeed: hashSeed,
    createRng: createRng,
    fromState: fromState
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.RNG;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
