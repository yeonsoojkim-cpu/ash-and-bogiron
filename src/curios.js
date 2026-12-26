(function (root) {
  'use strict';

  // Things worth touching: two searchable objects on every normal floor. The right supply or blade
  // gives a sure result, bare hands gamble, and the card shows the odds before anything is spent.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Sites = NS.Sites || (req ? req('./sites.js') : null);

  // Tunable numbers. sure.cost: 'stamina' (one Hearthspark), 'oil', or a blade that must be drawn.
  // Results: coins, hp, tox (change), cleanse, rise (a monster that climbs out), unseal (melts wax
  // within that many tiles). The Counting House places its own (office.js), so it has no pool
  var CONFIG = {
    perFloor: 2,
    minStartDistance: 5,
    minSpread: 7,
    pools: {
      bog_ruins: ['tallow_saint', 'sealed_coffin', 'rusted_strongbox'],
      drowned_marsh: ['tallow_saint', 'sealed_coffin', 'toll_basket'],
      ash_forest: ['rusted_strongbox', 'ash_jar']
    },
    kinds: {
      tallow_saint: { needsTox: true, sure: { cost: 'stamina', gives: { cleanse: true } }, chance: 0.6, good: { tox: -20 }, bad: { tox: 12 } },
      sealed_coffin: { sure: { cost: 'silver', gives: { coins: 4 } }, chance: 0.6, good: { coins: 9 }, bad: { rise: 'drowned' } },
      rusted_strongbox: { sure: { cost: 'oil', gives: { coins: 12 } }, chance: 0.6, good: { coins: 8 }, bad: { hp: -4 } },
      toll_basket: { sure: { cost: 'steel', gives: { hp: 4, coins: 1 } }, chance: 0.6, good: { coins: 8 }, bad: { hp: -3, tox: 8 } },
      tax_slips: { sure: { cost: 'stamina', gives: { coins: 5, unseal: 6 } }, chance: 0.6, good: { coins: 9 }, bad: { hp: -3 } },
      ash_jar: { sure: { cost: 'stamina', gives: { coins: 5 } }, chance: 0.6, good: { coins: 9 }, bad: { tox: 12 } }
    }
  };

  function getPool(state, map, floor) {
    var area = NS.Content.getAreaForFloor(floor);
    if (!area || map.monsters.some(function (m) { return m.isBoss; })) return [];
    return CONFIG.pools[area.id] || [];
  }

  function buildCurios(state, map, floor, rng) {
    var pool = rng.shuffle(getPool(state, map, floor).slice());
    var placed = [];
    for (var i = 0; i < CONFIG.perFloor && pool.length; i++) {
      var kind = pool[i % pool.length];
      var spread = CONFIG.minSpread;
      var at = null;
      // Against a wall and well apart if the floor allows it
      [true, false].some(function (byWall) {
        at = Props.findSpot(map, rng, function (x, y, steps) {
          if (steps < CONFIG.minStartDistance) return false;
          if (byWall && map.tiles[(y - 1) * map.width + x] !== MapGen.TILE.WALL) return false;
          return placed.every(function (p) { return Math.abs(p.x - x) + Math.abs(p.y - y) >= (byWall ? spread : 2); });
        });
        return !!at;
      });
      if (!at) return;
      placed.push(at);
      Props.add(map, kind, at.x, at.y);
    }
  }

  // One line that names what a result does
  function describe(gives) {
    if (gives.cleanse) return { key: 'curio.gives.cleanse', params: {} };
    if (gives.rise) return { key: 'curio.gives.' + gives.rise, params: {} };
    if (gives.unseal) return { key: 'curio.gives.unseal', params: { coins: gives.coins } };
    var kind = ['coins', 'hp', 'tox'].filter(function (k) { return gives[k]; }).map(function (k) {
      return k + (gives[k] < 0 ? '_down' : '');
    }).join('_');
    return { key: 'curio.gives.' + kind, params: { coins: gives.coins || 0, hp: Math.abs(gives.hp || 0), tox: Math.abs(gives.tox || 0) } };
  }

  function getBlock(state, def) {
    var p = state.player;
    if (def.needsTox && !(p.toxicity > 0)) return { key: 'curio.need.tox', params: {} };
    return null;
  }

  function getCostBlock(state, cost) {
    var p = state.player;
    var spark = NS.Engine.getStats(p).fireCost;
    if (cost === 'stamina' && p.stamina < spark) return { key: 'curio.need.stamina', params: { cost: spark } };
    if (cost === 'oil' && p.oils < 1) return { key: 'curio.need.oil', params: {} };
    if ((cost === 'silver' || cost === 'steel') && p.blade !== cost) return { key: 'curio.need.' + cost, params: {} };
    return null;
  }

  function apply(state, prop, gives, events, hooks) {
    var p = state.player;
    if (gives.cleanse) p.toxicity = 0;
    if (gives.tox) p.toxicity = Math.max(0, Math.min(p.maxToxicity || 100, p.toxicity + gives.tox));
    if (gives.coins) {
      p.coins = (p.coins || 0) + gives.coins;
      hooks.addLog(state, 'log.curio_coins', { coins: gives.coins }, 'good');
    }
    if (gives.hp > 0) {
      var healed = Math.min(gives.hp, p.maxHp - p.hp);
      p.hp += healed;
      if (healed) hooks.pushEvent(events, 'heal', { x: p.x, y: p.y, amount: healed });
    } else if (gives.hp < 0) {
      // A cut hand hurts but never ends a run
      var lost = Math.min(-gives.hp, p.hp - 1);
      p.hp -= lost;
      if (lost) hooks.pushEvent(events, 'player_hit', { x: p.x, y: p.y, amount: lost, kind: 'curio', attackerId: null, fromX: prop.x, fromY: prop.y, flightTiles: 0 });
    }
    if (gives.unseal) NS.Office.meltNear(state, prop.x, prop.y, gives.unseal, events, hooks);
    if (gives.rise) Sites.rise(state, gives.rise, prop.x, prop.y, 1, null, events, hooks);
  }

  function registerKind(kind, def) {
    Props.register(kind, {
      getOffer: function (state) {
        var block = getBlock(state, def);
        var cost = block || getCostBlock(state, def.sure.cost);
        var spark = NS.Engine.getStats(state.player).fireCost;
        var sure = describe(def.sure.gives);
        sure.params.cost = spark;
        return {
          choices: [
            { id: 'sure', tag: 'curio.tag.sure', disabled: !!cost, blocked: cost, params: { cost: spark }, result: { key: sure.key, params: sure.params } },
            { id: 'gamble', tag: 'curio.tag.gamble', disabled: !!block, blocked: block, chance: def.chance, good: describe(def.good), bad: describe(def.bad) }
          ]
        };
      },
      choose: function (state, prop, id, events, hooks) {
        var p = state.player;
        prop.used = true;
        if (id === 'sure') {
          if (def.sure.cost === 'stamina') p.stamina -= NS.Engine.getStats(p).fireCost;
          if (def.sure.cost === 'oil') p.oils -= 1;
          hooks.addLog(state, 'log.' + kind + '.sure', {}, 'good');
          apply(state, prop, def.sure.gives, events, hooks);
          return;
        }
        var won = state.rng.chance(def.chance);
        hooks.addLog(state, 'log.' + kind + (won ? '.good' : '.bad'), {}, won ? 'good' : 'danger');
        apply(state, prop, won ? def.good : def.bad, events, hooks);
      }
    });
  }

  Object.keys(CONFIG.kinds).forEach(function (kind) {
    registerKind(kind, CONFIG.kinds[kind]);
  });
  Props.addBuilder({ name: 'curios', build: buildCurios });

  NS.Curios = { CONFIG: CONFIG, registerKind: registerKind };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Curios;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
