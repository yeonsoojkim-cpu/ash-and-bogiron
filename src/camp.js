(function (root) {
  'use strict';

  // The Hunters' Camp (floor 11). The Captain calls an order one turn before it is carried out:
  // hurt him in between and nobody hears the end of it. A hunter is chained to a cart. Free them and
  // they come along with a crossbow as far as the forge gate; or, with the Captain dead, leave them
  // the key and take the crossbow and supplies.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Content = NS.Content || (req ? req('./content.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var Forest = NS.Forest || (req ? req('./forest.js') : null);
  var Elites = NS.Elites || (req ? req('./elites.js') : null);
  var Props = NS.Props || (req ? req('./props.js') : null);
  var Sites = NS.Sites || (req ? req('./sites.js') : null);

  // Tunable numbers (all in one place)
  var CONFIG = {
    floor: 11,
    w: 7,
    h: 5,
    minStartDistance: 9,
    hunters: 2,
    hounds: 1,
    postRange: 2, // how far outside the camp its people stand
    earshot: 9, // steps the Captain's voice carries
    orderCooldown: 3,
    brokenCooldown: 3, // after a blow that cuts an order short
    coins: 15,
    potions: 1, // in his pack
    freeCost: 1, // potions
    ally: { bolts: 10, damage: 14, range: 6, reload: 2 },
    supplies: { oils: 1, bolts: 3 }
  };

  // ---- Building ----

  function campSites(map) {
    var dist = MapGen.bfsDistances(map.tiles, map.width, map.height, map.startPos.x, map.startPos.y);
    var out = [];
    for (var y = 1; y + CONFIG.h < map.height; y++) {
      for (var x = 1; x + CONFIG.w < map.width; x++) {
        var r = { x: x, y: y, w: CONFIG.w, h: CONFIG.h, score: 0 };
        var near = 999;
        for (var ty = y; ty < y + r.h; ty++) {
          for (var tx = x; tx < x + r.w; tx++) {
            if (Props.isFree(map, tx, ty) && dist[ty * map.width + tx] > 0) {
              r.score++;
              near = Math.min(near, dist[ty * map.width + tx]);
            }
          }
        }
        var ends = [map.startPos, map.stairsPos].some(function (p) { return p && Props.inRect(r, p.x, p.y); });
        if (!ends && near >= CONFIG.minStartDistance && near < 999) out.push(r);
      }
    }
    return out.sort(function (a, b) { return b.score - a.score; });
  }

  function makeHunter(floor) {
    return function (kind, id, x, y) {
      var m = Forest.makeForestMonster(kind, id, x, y, floor, false);
      m.posted = true;
      return m;
    };
  }

  function buildCamp(state, map, floor, rng) {
    if (floor !== CONFIG.floor) return;
    var sites = campSites(map);
    if (!sites.length) return;
    var site = rng.pick(sites.slice(0, 5));
    function inside(x, y) { return Props.inRect(site, x, y); }
    function near(x, y) {
      return Props.inRect({ x: site.x - CONFIG.postRange, y: site.y - CONFIG.postRange, w: site.w + CONFIG.postRange * 2, h: site.h + CONFIG.postRange * 2 }, x, y);
    }
    var cart = Props.findSpot(map, rng, inside);
    if (!cart) return;
    map.camp = { x: site.x, y: site.y, w: site.w, h: site.h };
    Props.add(map, 'captive', cart.x, cart.y);
    var make = makeHunter(floor);
    // One body fewer elsewhere for every one in the camp
    Sites.repost(map, 'captain', 1, rng, make, inside);
    Sites.repost(map, 'bounty', CONFIG.hunters, rng, make, near);
    Sites.repost(map, 'hound', CONFIG.hounds, rng, make, near);
    map.monsters.forEach(function (m) { delete m.posted; });
  }

  Props.addBuilder({ name: 'camp', build: buildCamp });

  // ---- The Captain ----

  function getCaptain(state) {
    return state.map.monsters.filter(function (m) { return m.kind === 'captain' && m.hp > 0; })[0] || null;
  }

  function followers(state, captain, kind) {
    return state.map.monsters.filter(function (m) {
      return m.hp > 0 && m.kind === kind && !m.pack && Math.abs(m.x - captain.x) + Math.abs(m.y - captain.y) <= CONFIG.earshot;
    });
  }

  function greet(state, captain, hooks) {
    captain.greeted = true;
    if (state.kit === 'swordsman') {
      hooks.addLog(state, 'log.captain_greet_swordsman', {}, 'story');
      hooks.addLog(state, 'log.captain_reply_swordsman', {}, 'story');
    } else {
      hooks.addLog(state, 'log.captain_greet', {}, 'story');
    }
  }

  function captainAct(state, m, events, isPinned, hooks) {
    var p = state.player;
    var seen = hooks.isVisible(state, m.x, m.y);
    if (!m.greeted && seen) greet(state, m, hooks);

    if (m.order) {
      var order = m.order;
      m.order = null;
      m.orderCooldown = CONFIG.orderCooldown;
      followers(state, m, order === 'loose' ? 'bounty' : 'hound').forEach(function (f) {
        f.awake = true;
        if (order === 'loose') {
          if (f.aim) return;
          f.reloading = false;
          // Anyone still to move this turn has moved now, so the shot itself stays a turn away
          if (state.map.monsters.indexOf(f) > state.map.monsters.indexOf(m)) f.energy -= 100;
        }
        hooks.act(state, f, events);
      });
      return;
    }
    m.orderCooldown = Math.max(0, (m.orderCooldown || 0) - 1);

    var dist = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
    if (dist === 1) {
      hooks.monsterMeleePlayer(state, m, events);
      return;
    }
    var hunters = followers(state, m, 'bounty');
    var hounds = followers(state, m, 'hound');
    if (seen && m.orderCooldown === 0 && (hunters.length || hounds.length)) {
      m.order = hunters.length && (!hounds.length || m.lastOrder !== 'loose') ? 'loose' : 'hounds';
      m.lastOrder = m.order;
      hooks.addLog(state, 'log.captain_order_' + m.order, hooks.monsterParams(m), 'warn');
      hooks.pushEvent(events, 'captain_order', { monsterId: m.id, x: m.x, y: m.y, order: m.order });
      return;
    }
    // With people left to send he waits for you to come to him
    if (isPinned || ((hunters.length || hounds.length) && dist <= 4)) return;
    hooks.stepMonsterToward(state, m, p.x, p.y, false);
  }

  // A blow lands before the order is out
  function onCaptainHurt(state, m, events, hooks) {
    if (!m.order) return;
    m.order = null;
    m.orderCooldown = CONFIG.brokenCooldown;
    hooks.addLog(state, 'log.captain_cut_short', {}, 'good');
    hooks.pushEvent(events, 'float_text', { x: m.x, y: m.y, textKey: 'canvas.cut_short', tone: 'good' });
  }

  function onCaptainDeath(state, m, hooks) {
    state.story.captainDead = true;
    state.player.coins = (state.player.coins || 0) + CONFIG.coins;
    state.player.potions += CONFIG.potions;
    hooks.addLog(state, 'log.captain_dead', { coins: CONFIG.coins, potions: CONFIG.potions }, 'level');
  }

  // ---- The chained hunter ----

  Props.register('captive', {
    getOffer: function (state) {
      var p = state.player;
      var dead = !!state.story.captainDead;
      var a = CONFIG.ally;
      var s = CONFIG.supplies;
      return {
        choices: [
          {
            id: 'free',
            params: { cost: CONFIG.freeCost },
            disabled: p.potions < CONFIG.freeCost,
            blocked: p.potions < CONFIG.freeCost ? { key: 'prop.captive.no_potion' } : null,
            result: { key: 'prop.captive.free.result', params: { bolts: a.bolts, damage: a.damage } }
          },
          {
            id: 'key',
            disabled: !dead,
            blocked: dead ? null : { key: 'prop.captive.no_key' },
            result: { key: 'prop.captive.key.result', params: { damage: 3, oils: s.oils, bolts: s.bolts } }
          }
        ]
      };
    },
    choose: function (state, prop, id, events, hooks) {
      var p = state.player;
      prop.used = true;
      state.story.captiveFreed = true;
      if (id === 'free') {
        p.potions -= CONFIG.freeCost;
        state.map.ally = { x: prop.x, y: prop.y, bolts: CONFIG.ally.bolts, wait: 1 };
        hooks.addLog(state, 'log.captive_free', {}, 'story');
        return;
      }
      var s = CONFIG.supplies;
      p.oils += s.oils;
      p.bolts += s.bolts;
      p.upgrades = p.upgrades || {};
      p.upgrades.crossbow = (p.upgrades.crossbow || 0) + 1;
      hooks.addLog(state, 'log.captive_key', {}, 'story');
      hooks.addLog(state, 'log.captive_smith', {}, 'story');
      hooks.addLog(state, 'log.captive_supplies', { oils: s.oils, bolts: s.bolts }, 'good');
    }
  });

  // First monster on a clear straight line that the hunter can see too
  function findTarget(state, ally, hooks) {
    var best = null;
    state.map.monsters.forEach(function (m) {
      if (m.hp <= 0 || m.intangibleTurns > 0 || !hooks.isMonsterVisible(state, m)) return;
      var line = hooks.isAlignedClearLine(state.map, ally.x, ally.y, m.x, m.y, 1, CONFIG.ally.range);
      if (!line) return;
      for (var i = 1; i < line.dist; i++) {
        var x = ally.x + line.dx * i;
        var y = ally.y + line.dy * i;
        if ((state.player.x === x && state.player.y === y) || hooks.monsterAt(state, x, y)) return;
      }
      if (!best || m.hp < best.m.hp) best = { m: m, line: line };
    });
    return best;
  }

  // The freed hunter: after everybody else has moved. Keeps low, so nobody strikes them, and gives
  // way to anyone who wants their tile
  function allyAct(state, events, hooks) {
    var a = state.map.ally;
    if (!a || state.status !== 'playing') return;
    var p = state.player;
    if ((a.x === p.x && a.y === p.y) || hooks.monsterAt(state, a.x, a.y)) {
      var free = Props.nearestOpen(state, a.x, a.y, 1);
      if (free) {
        a.x = free.x;
        a.y = free.y;
      }
      return;
    }
    if (a.wait > 0) a.wait -= 1;
    var shot = a.bolts > 0 && !a.wait ? findTarget(state, a, hooks) : null;
    if (shot) {
      var m = shot.m;
      var dmg = Math.max(1, CONFIG.ally.damage - Elites.getArmorBonus(m));
      a.bolts -= 1;
      a.wait = CONFIG.ally.reload;
      hooks.pushEvent(events, 'projectile', {
        projKind: 'bolt', boltType: 'normal', fromX: a.x, fromY: a.y, toX: m.x, toY: m.y,
        dx: shot.line.dx, dy: shot.line.dy, tiles: [{ x: m.x, y: m.y }], hit: true
      });
      m.hp = Math.max(0, m.hp - dmg);
      m.awake = true;
      hooks.pushEvent(events, 'monster_hit', { monsterId: m.id, kind: m.kind, x: m.x, y: m.y, size: 1, amount: dmg, effective: false });
      var params = hooks.monsterParams(m);
      params.amount = dmg;
      params.bolts = a.bolts;
      hooks.addLog(state, a.bolts ? 'log.ally_shot' : 'log.ally_last_shot', params, 'combat');
      if (m.hp <= 0) hooks.handleMonsterDeath(state, m, events, { grantXp: true, countKill: true, fromX: a.x, fromY: a.y });
      else hooks.onMonsterDamagedNonFatal(state, m, events);
      return;
    }
    if (Math.abs(a.x - p.x) + Math.abs(a.y - p.y) > 2) {
      var body = { id: 'ally', kind: 'ally', x: a.x, y: a.y, hp: 1 };
      hooks.stepMonsterToward(state, body, p.x, p.y, false);
      a.x = body.x;
      a.y = body.y;
    }
  }

  // ---- Called by the engine ----

  function onEnter(state, addLog) {
    if (state.map.camp) addLog(state, 'log.camp_here', {}, 'story');
  }

  // Leaving a floor: the freed hunter stops at the forge gate
  function onLeaveFloor(state, addLog) {
    if (!state.map.ally) return;
    addLog(state, 'log.captive_gate', {}, 'story');
    addLog(state, 'log.captive_smith', {}, 'story');
  }

  Object.assign(Sites.STORY, { captainDead: 'flag', captiveFreed: 'flag' });

  Sites.addSaver({
    pack: function (map, out) {
      if (map.camp) out.camp = Object.assign({}, map.camp);
      if (map.ally) out.ally = Object.assign({}, map.ally);
    },
    restore: function (raw, map) {
      var camp = Sites.cleanRect(raw.camp, map.width, map.height);
      if (camp) map.camp = camp;
      var a = raw.ally;
      if (a && [a.x, a.y, a.bolts, a.wait].every(Sites.isInt) && MapGen.inBounds(a.x, a.y, map.width, map.height) && a.bolts >= 0) {
        map.ally = { x: a.x, y: a.y, bolts: Math.min(a.bolts, CONFIG.ally.bolts), wait: Math.max(0, a.wait) };
      }
    }
  });

  NS.Camp = {
    CONFIG: CONFIG,
    getCaptain: getCaptain,
    captainAct: captainAct,
    onCaptainHurt: onCaptainHurt,
    onCaptainDeath: onCaptainDeath,
    allyAct: allyAct,
    onEnter: onEnter,
    onLeaveFloor: onLeaveFloor
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Camp;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
