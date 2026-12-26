(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var RNG = NS.RNG || (typeof require === 'function' ? require('./rng.js') : null);
  var Content = NS.Content || (typeof require === 'function' ? require('./content.js') : null);
  var MapGen = NS.MapGen || (typeof require === 'function' ? require('./mapgen.js') : null);
  var Engine = NS.Engine || (typeof require === 'function' ? require('./engine.js') : null);
  var Storage = NS.Storage || (typeof require === 'function' ? require('./storage.js') : null);
  var Save = NS.Save || (typeof require === 'function' ? require('./save.js') : null);

  var MAP_WIDTH = 33;
  var MAP_HEIGHT = 21;
  var TUTORIAL_SEED = 'ESCAPE-TUTORIAL';

  // Hand-made 7-room chain ("The Escape") joined by short passages closed by barred doors.
  // Top row (W->E): Room 0 (Move) -> Room 1 (Attack) -> Room 2 (Right Sword) -> Room 3 (Heal)
  // Bottom row (E->W): Room 4 (Fire) -> Room 5 (Crossbow) -> Room 6 (Stairs, south of Room 5)
  var ROOMS = [
    {
      index: 0,
      id: 'move',
      x: 2, y: 2, w: 5, h: 5,
      entry: { x: 3, y: 4 },
      target: { x: 5, y: 4 },
      door: { x: 7, y: 4, passageX: 8, passageY: 4 }
    },
    {
      index: 1,
      id: 'attack',
      x: 9, y: 2, w: 6, h: 5,
      entry: { x: 9, y: 4 },
      monsterPos: { x: 12, y: 4 },
      door: { x: 15, y: 4, passageX: 16, passageY: 4 }
    },
    {
      index: 2,
      id: 'sword',
      x: 17, y: 2, w: 6, h: 5,
      entry: { x: 17, y: 4 },
      monsterPos: { x: 20, y: 4 },
      door: { x: 23, y: 4, passageX: 24, passageY: 4 }
    },
    {
      index: 3,
      id: 'heal',
      x: 25, y: 2, w: 6, h: 5,
      entry: { x: 25, y: 4 },
      door: { x: 27, y: 7, passageX: 27, passageY: 8 }
    },
    {
      index: 4,
      id: 'fire',
      x: 24, y: 9, w: 5, h: 5,
      entry: { x: 27, y: 9 },
      fireSpot: { x: 28, y: 10 },
      waterTiles: [
        { x: 29, y: 10 },
        { x: 29, y: 11 }
      ],
      wolfPositions: [
        { x: 30, y: 10 },
        { x: 30, y: 11 }
      ],
      door: { x: 23, y: 11, passageX: 22, passageY: 11 }
    },
    {
      index: 5,
      id: 'crossbow',
      x: 18, y: 9, w: 4, h: 5,
      entry: { x: 21, y: 11 },
      shootSpot: { x: 18, y: 11 },
      waterTiles: [
        { x: 15, y: 10 }, { x: 16, y: 10 }, { x: 17, y: 10 },
        { x: 15, y: 11 }, { x: 16, y: 11 }, { x: 17, y: 11 },
        { x: 15, y: 12 }, { x: 16, y: 12 }, { x: 17, y: 12 }
      ],
      targetPos: { x: 14, y: 11 },
      door: { x: 19, y: 14, passageX: 19, passageY: 15 }
    },
    {
      index: 6,
      id: 'stairs',
      x: 16, y: 16, w: 7, h: 4,
      entry: { x: 19, y: 16 },
      stairsPos: { x: 19, y: 18 },
      door: null
    }
  ];

  function idx(x, y) {
    return y * MAP_WIDTH + x;
  }

  function isInsideRoom(room, x, y) {
    return x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
  }

  function makeTutorialMonster(id, kind, x, y, hp, atk, speed) {
    var m = MapGen.makeMonster(kind, id, x, y, 1);
    m.hp = hp;
    m.maxHp = hp;
    m.atk = atk;
    m.speed = speed;
    m.xp = 0;
    m.awake = false;
    m.energy = 0;
    m.fleeing = false;
    m.noFlee = kind === 'wolf';
    m.noCoin = true;
    return m;
  }

  function findMonsterById(state, id) {
    if (!state || !state.map || !Array.isArray(state.map.monsters)) return null;
    for (var i = 0; i < state.map.monsters.length; i++) {
      if (state.map.monsters[i].id === id && state.map.monsters[i].hp > 0) {
        return state.map.monsters[i];
      }
    }
    return null;
  }

  function buildTutorialMap() {
    var T = MapGen.TILE;
    var tiles = new Uint8Array(MAP_WIDTH * MAP_HEIGHT); // 0 = WALL
    var explored = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
    var mapRooms = [];

    for (var ri = 0; ri < ROOMS.length; ri++) {
      var r = ROOMS[ri];
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) {
          tiles[idx(x, y)] = T.FLOOR;
        }
      }
      mapRooms.push({ x: r.x, y: r.y, w: r.w, h: r.h });

      // Carve passage tile beyond each closed barred door (door tile itself starts WALL until unlocked)
      if (r.door) {
        tiles[idx(r.door.passageX, r.door.passageY)] = T.FLOOR;
      }

      // Room 4 water trough & wolf alcove
      if (r.waterTiles) {
        for (var wi = 0; wi < r.waterTiles.length; wi++) {
          tiles[idx(r.waterTiles[wi].x, r.waterTiles[wi].y)] = T.WATER;
        }
      }
      if (r.wolfPositions) {
        for (var wpi = 0; wpi < r.wolfPositions.length; wpi++) {
          tiles[idx(r.wolfPositions[wpi].x, r.wolfPositions[wpi].y)] = T.FLOOR;
        }
      }
      if (r.targetPos) {
        tiles[idx(r.targetPos.x, r.targetPos.y)] = T.FLOOR;
      }
      if (r.stairsPos) {
        tiles[idx(r.stairsPos.x, r.stairsPos.y)] = T.STAIRS;
      }
    }

    var monsters = [
      // Room 1 (Attack): 14 HP = 2 hits with steel (7+7), 14-7=7 > ceil(14*0.4)=6 so it never flees!
      makeTutorialMonster('tut_wolf_1', 'wolf', ROOMS[1].monsterPos.x, ROOMS[1].monsterPos.y, 14, 3, 100),
      // Room 2 (Right Sword): Drowned One, 14 HP = 2 hits with silver, weak (2 dmg) with steel
      makeTutorialMonster('tut_drowned', 'drowned', ROOMS[2].monsterPos.x, ROOMS[2].monsterPos.y, 14, 4, 50),
      // Room 4 (Fire): two wolves side-by-side behind 1-tile water trough, 8 HP = 1 fire cast burns & kills both!
      makeTutorialMonster('tut_fire_wolf_1', 'wolf', ROOMS[4].wolfPositions[0].x, ROOMS[4].wolfPositions[0].y, 8, 3, 100),
      makeTutorialMonster('tut_fire_wolf_2', 'wolf', ROOMS[4].wolfPositions[1].x, ROOMS[4].wolfPositions[1].y, 8, 3, 100),
      // Room 5 (Crossbow): target across 3-tile water gap, 18 HP = 2 bolts (shoot, reload, shoot)
      makeTutorialMonster('tut_xbow_target', 'wolf', ROOMS[5].targetPos.x, ROOMS[5].targetPos.y, 18, 3, 100)
    ];

    return {
      floor: 1,
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      tiles: tiles,
      explored: explored,
      rooms: mapRooms,
      startPos: { x: ROOMS[0].entry.x, y: ROOMS[0].entry.y },
      stairsPos: { x: ROOMS[6].stairsPos.x, y: ROOMS[6].stairsPos.y },
      bossPos: null,
      items: [],
      monsters: monsters
    };
  }

  function createTutorialState() {
    var rng = RNG.createRng(TUTORIAL_SEED);
    var contract = Content.generateContract(rng);
    var doors = [];
    for (var i = 0; i < ROOMS.length; i++) {
      if (ROOMS[i].door) {
        doors.push({
          roomIndex: i,
          x: ROOMS[i].door.x,
          y: ROOMS[i].door.y,
          open: false
        });
      }
    }

    var state = {
      seed: TUTORIAL_SEED,
      rng: rng,
      difficulty: 'normal',
      isTutorial: true,
      floorSeeds: [TUTORIAL_SEED + ':f1'],
      contract: contract,
      areaIndex: 0,
      areaKills: 0,
      floor: 1,
      turns: 0,
      kills: 0,
      status: 'playing', // 'playing' | 'tutorial_complete'
      causeOfDeath: null,
      causeOfDeathInfo: null,
      hintFlags: { wrongBladeExplained: true },
      runStats: { wrongHitsByKind: {}, rightHitsByKind: {}, adjacentAtDeath: 0 },
      spawnedGearIds: {},
      unlocked: [],
      village: null,
      pendingPerks: null,
      pendingRoots: [],
      pendingAims: [],
      pendingBursts: [],
      pendingFloods: [],
      story: {},
      pendingBells: [],
      log: [],
      player: {
        x: ROOMS[0].entry.x,
        y: ROOMS[0].entry.y,
        hp: 42,
        maxHp: 42,
        stamina: 10,
        maxStamina: 10,
        toxicity: 0,
        level: 1,
        xp: 0,
        nextXp: 9999,
        blade: 'steel',
        oilCharges: { steel: 0, silver: 0 },
        potions: 0,
        oils: 0,
        crossbowLoaded: false,
        loadedBolt: null,
        selectedBolt: 'normal',
        bolts: 0,
        boltsFire: 0,
        boltsBarbed: 0,
        coins: 0,
        upgrades: {
          steel: 0,
          silver: 0,
          armor: 0,
          crossbow: 0,
          antler_charm: 0
        },
        baseDamage: 7,
        baseArmor: 0,
        facing: { dx: 1, dy: 0 },
        rootedTurns: 0,
        gear: [],
        perks: []
      },
      tutorial: {
        stepIndex: 0,
        done: [false, false, false, false, false, false, false],
        doors: doors,
        sawWeakHit: false,
        room4Entered: false,
        room5Entered: false,
        room6Entered: false,
        extraHintKey: null,
        completed: false,
        resets: 0
      },
      map: buildTutorialMap(),
      visible: null,
      distMap: null
    };

    Engine.recomputeFov(state);
    Engine.addLog(state, 'tut.log.start', {}, 'story');
    return state;
  }

  function findClosedDoorAt(state, x, y) {
    if (!state || !state.tutorial || !state.tutorial.doors) return null;
    var doors = state.tutorial.doors;
    for (var i = 0; i < doors.length; i++) {
      if (!doors[i].open && doors[i].x === x && doors[i].y === y) {
        return doors[i];
      }
    }
    return null;
  }

  function openRoomDoor(state, roomIndex, events) {
    var tut = state.tutorial;
    tut.done[roomIndex] = true;
    tut.extraHintKey = null;

    var door = null;
    for (var i = 0; i < tut.doors.length; i++) {
      if (tut.doors[i].roomIndex === roomIndex) {
        door = tut.doors[i];
        break;
      }
    }
    if (door && !door.open) {
      door.open = true;
      state.map.tiles[idx(door.x, door.y)] = MapGen.TILE.FLOOR;
      Engine.recomputeFov(state);
      Engine.addLog(state, 'tut.log.door_open', { step: roomIndex + 1 }, 'good');
      events.push({
        type: 'tutorial_door_open',
        roomIndex: roomIndex,
        x: door.x,
        y: door.y
      });
      events.push({
        type: 'float_text',
        x: door.x,
        y: door.y,
        textKey: 'canvas.door_open',
        tone: 'good'
      });
    }

    // Advance stepIndex to the next unfinished room
    var next = roomIndex + 1;
    while (next < ROOMS.length && tut.done[next]) next++;
    tut.stepIndex = Math.min(ROOMS.length - 1, next);
  }

  function respawnMonsterInRoom(state, id, kind, prefX, prefY, hp, atk, speed) {
    // Remove any dead/existing copy with same id
    state.map.monsters = state.map.monsters.filter(function (m) {
      return m.id !== id;
    });
    var sx = prefX;
    var sy = prefY;
    if (
      (state.player.x === sx && state.player.y === sy) ||
      Engine.monsterAt(state, sx, sy)
    ) {
      var offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]];
      for (var i = 0; i < offsets.length; i++) {
        var cx = prefX + offsets[i][0];
        var cy = prefY + offsets[i][1];
        if (
          MapGen.inBounds(cx, cy, state.map.width, state.map.height) &&
          state.map.tiles[idx(cx, cy)] === MapGen.TILE.FLOOR &&
          !(state.player.x === cx && state.player.y === cy) &&
          !Engine.monsterAt(state, cx, cy)
        ) {
          sx = cx;
          sy = cy;
          break;
        }
      }
    }
    var fresh = makeTutorialMonster(id, kind, sx, sy, hp, atk, speed);
    state.map.monsters.push(fresh);
    return fresh;
  }

  function resetCurrentRoom(state, events) {
    var tut = state.tutorial;
    var step = tut.stepIndex;
    var room = ROOMS[step] || ROOMS[0];
    var p = state.player;

    state.status = 'playing';
    state.causeOfDeath = null;
    state.causeOfDeathInfo = null;
    p.rootedTurns = 0;
    p.toxicity = 0;
    p.stamina = p.maxStamina;
    p.x = room.entry.x;
    p.y = room.entry.y;
    p.facing = { dx: step >= 4 ? -1 : 1, dy: 0 };
    if (step === 4) p.facing = { dx: 1, dy: 0 };
    tut.resets = (tut.resets || 0) + 1;

    if (step === 3) {
      p.hp = Math.round(p.maxHp * 0.4);
      p.potions = Math.max(1, p.potions);
    } else {
      p.hp = p.maxHp;
    }

    if (step === 1 && !tut.done[1]) {
      respawnMonsterInRoom(state, 'tut_wolf_1', 'wolf', ROOMS[1].monsterPos.x, ROOMS[1].monsterPos.y, 14, 3, 100);
    } else if (step === 2 && !tut.done[2]) {
      respawnMonsterInRoom(state, 'tut_drowned', 'drowned', ROOMS[2].monsterPos.x, ROOMS[2].monsterPos.y, 14, 4, 50);
    } else if (step === 4 && !tut.done[4]) {
      respawnMonsterInRoom(state, 'tut_fire_wolf_1', 'wolf', ROOMS[4].wolfPositions[0].x, ROOMS[4].wolfPositions[0].y, 8, 3, 100);
      respawnMonsterInRoom(state, 'tut_fire_wolf_2', 'wolf', ROOMS[4].wolfPositions[1].x, ROOMS[4].wolfPositions[1].y, 8, 3, 100);
    } else if (step === 5 && !tut.done[5]) {
      respawnMonsterInRoom(state, 'tut_xbow_target', 'wolf', ROOMS[5].targetPos.x, ROOMS[5].targetPos.y, 18, 3, 100);
      p.crossbowLoaded = true;
      p.loadedBolt = 'normal';
      p.bolts = Math.max(3, p.bolts);
    }

    tut.extraHintKey = 'tut.hint.room_reset';
    Engine.recomputeFov(state);
    Engine.addLog(state, 'tut.log.room_reset', {}, 'good');
    events.push({
      type: 'float_text',
      x: p.x,
      y: p.y,
      textKey: 'canvas.tut_reset',
      tone: 'good'
    });
  }

  function applyRoomEntryTriggers(state, events) {
    var tut = state.tutorial;
    var p = state.player;

    // Room 3 (Heal): wounds from the escape (~40% HP), potion in hand
    if (!tut.room4Entered && isInsideRoom(ROOMS[3], p.x, p.y)) {
      tut.room4Entered = true;
      p.hp = Math.min(p.hp, Math.round(p.maxHp * 0.4));
      p.toxicity = 0;
      p.potions = Math.max(1, p.potions);
      tut.extraHintKey = null;
      Engine.addLog(state, 'tut.log.enter_heal', {}, 'story');
      events.push({
        type: 'player_hit',
        x: p.x,
        y: p.y,
        amount: Math.max(1, p.maxHp - p.hp),
        kind: 'melee'
      });
    }

    // Room 4 (Fire): full stamina for burning both wolves
    if (!tut.room5Entered && isInsideRoom(ROOMS[4], p.x, p.y)) {
      tut.room5Entered = true;
      p.stamina = p.maxStamina;
      tut.extraHintKey = null;
      Engine.addLog(state, 'tut.log.enter_fire', {}, 'story');
    }

    // Room 5 (Crossbow): loaded crossbow + spare bolts
    if (!tut.room6Entered && isInsideRoom(ROOMS[5], p.x, p.y)) {
      tut.room6Entered = true;
      p.crossbowLoaded = true;
      p.loadedBolt = 'normal';
      p.selectedBolt = 'normal';
      p.bolts = Math.max(3, p.bolts);
      tut.extraHintKey = null;
      Engine.addLog(state, 'tut.log.enter_crossbow', {}, 'story');
    }
  }

  function holdWaitingMonsters(state) {
    var held = [];
    var p = state.player;
    var ids = ['tut_wolf_1', 'tut_drowned'];
    for (var i = 0; i < ids.length; i++) {
      var m = findMonsterById(state, ids[i]);
      if (!m) continue;
      var dist = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
      if (m.hp === m.maxHp && dist > 2) {
        held.push(m);
        m.energy = -1000;
        m.awake = false;
      }
    }
    return held;
  }

  function releaseHeldMonsters(held, player) {
    for (var i = 0; i < held.length; i++) {
      var m = held[i];
      if (m.hp <= 0) continue;
      var dist = Math.abs(m.x - player.x) + Math.abs(m.y - player.y);
      if (m.hp === m.maxHp && dist > 2) {
        m.awake = false;
        m.energy = 0;
      } else {
        m.energy = 0;
      }
    }
  }

  function stepTurn(state, action) {
    if (!state || !state.isTutorial || !state.tutorial || state.status !== 'playing') {
      return { acted: false, events: [], completed: false };
    }
    var tut = state.tutorial;
    var p = state.player;
    var map = state.map;

    // Class skills start with the real contract
    if (action.type === 'skill') return { acted: false, events: [], completed: false };

    // Room 6 (Stairs): standing on stairs and pressing E completes the tutorial
    if (action.type === 'stairs') {
      if (
        p.x === ROOMS[6].stairsPos.x &&
        p.y === ROOMS[6].stairsPos.y &&
        map.tiles[idx(p.x, p.y)] === MapGen.TILE.STAIRS
      ) {
        tut.done[6] = true;
        tut.completed = true;
        tut.extraHintKey = null;
        state.status = 'tutorial_complete';
        Engine.addLog(state, 'tut.log.escaped', {}, 'victory');
        return {
          acted: true,
          completed: true,
          events: [{ type: 'tutorial_complete', x: p.x, y: p.y }]
        };
      }
      if (tut.stepIndex === 6) {
        tut.extraHintKey = 'tut.hint.walk_to_stairs';
      } else {
        tut.extraHintKey = 'tut.hint.no_stairs_yet';
      }
      return { acted: false, events: [], completed: false };
    }

    // Intercept moves into flooded gaps or locked barred doors
    if (action.type === 'move') {
      var dx = action.dx || 0;
      var dy = action.dy || 0;
      var nx = p.x + dx;
      var ny = p.y + dy;
      if (MapGen.inBounds(nx, ny, map.width, map.height)) {
        if (map.tiles[idx(nx, ny)] === MapGen.TILE.WATER) {
          if (dx !== 0 || dy !== 0) p.facing = { dx: dx, dy: dy };
          tut.extraHintKey =
            tut.stepIndex === 4
              ? 'tut.hint.water_fire'
              : tut.stepIndex === 5
                ? 'tut.hint.water_crossbow'
                : 'tut.hint.water_blocked';
          return { acted: false, events: [], completed: false };
        }
        if (findClosedDoorAt(state, nx, ny)) {
          if (dx !== 0 || dy !== 0) p.facing = { dx: dx, dy: dy };
          tut.extraHintKey = 'tut.hint.door_locked';
          return { acted: false, events: [], completed: false };
        }
      }

      // Room 2 (Right Sword): prevent accidentally killing the drowned one with steel
      if (!tut.done[2] && p.blade === 'steel') {
        var bumped = Engine.monsterAt(state, nx, ny);
        if (bumped && bumped.id === 'tut_drowned' && bumped.hp <= 2) {
          bumped.hp = 4;
        }
      }
    }

    // Pre-action resource refills so a player who already drained resources can never get stuck
    if (action.type === 'potion' && !tut.done[3] && tut.room4Entered && p.potions <= 0) {
      p.potions = 1;
      p.toxicity = 0;
    }
    if (action.type === 'fire' && !tut.done[4] && tut.room5Entered && p.stamina < Engine.getStats(p).fireCost) {
      p.stamina = p.maxStamina;
    }
    if (action.type === 'crossbow' && !tut.done[5] && tut.room6Entered && !p.crossbowLoaded && p.bolts <= 0) {
      p.bolts = 3;
    }

    // Keep Room 1 wolf & Room 2 drowned waiting until player gets close (<= 2 tiles)
    var held = holdWaitingMonsters(state);
    var prevStep = tut.stepIndex;
    var drownedAliveBefore = !!findMonsterById(state, 'tut_drowned');
    var bladeBefore = p.blade;

    var res = Engine.stepTurn(state, action);
    releaseHeldMonsters(held, p);

    // Keep the tutorial Room 1 wolf standing its ground so beginners never have to chase a fleeing wolf
    var tutWolf = findMonsterById(state, 'tut_wolf_1');
    if (tutWolf && tutWolf.fleeing) {
      tutWolf.fleeing = false;
    }

    // Never allow level-up or XP gain in tutorial
    p.xp = 0;
    state.pendingPerks = null;
    if (state.status === 'levelup') {
      state.status = 'playing';
    }

    // Never allow death in tutorial: reset the present room gently
    if (state.status === 'dead' || p.hp <= 0) {
      resetCurrentRoom(state, res.events);
      return { acted: res.acted, events: res.events, completed: false };
    }

    // Room entry triggers (Heal, Fire, Crossbow)
    applyRoomEntryTriggers(state, res.events);

    // Check task completion for each room
    var justCompleted = false;

    // Room 0 (Move): step onto the marked tile (5, 4)
    if (!tut.done[0] && p.x === ROOMS[0].target.x && p.y === ROOMS[0].target.y) {
      openRoomDoor(state, 0, res.events);
      justCompleted = true;
    }

    // Room 1 (Attack): kill the weak wolf
    if (!tut.done[1] && !findMonsterById(state, 'tut_wolf_1')) {
      openRoomDoor(state, 1, res.events);
      justCompleted = true;
    }

    // Room 2 (Right Sword): hit once with steel (optional if already holding silver), kill with silver
    if (!tut.done[2]) {
      for (var ei = 0; ei < res.events.length; ei++) {
        var ev = res.events[ei];
        if (ev.type === 'monster_hit' && ev.monsterId === 'tut_drowned' && !ev.effective) {
          tut.sawWeakHit = true;
        }
      }
      var drownedAliveNow = !!findMonsterById(state, 'tut_drowned');
      if (drownedAliveBefore && !drownedAliveNow) {
        if (action.type === 'move' && bladeBefore === 'silver') {
          openRoomDoor(state, 2, res.events);
          justCompleted = true;
        } else {
          // Killed without silver (e.g., via fire): respawn so the silver task can be completed cleanly
          respawnMonsterInRoom(
            state,
            'tut_drowned',
            'drowned',
            ROOMS[2].monsterPos.x,
            ROOMS[2].monsterPos.y,
            14,
            4,
            50
          );
          tut.sawWeakHit = true;
          tut.extraHintKey = 'tut.hint.need_silver';
        }
      }
    }

    // Room 3 (Heal): drink a potion after entering Room 3
    if (!tut.done[3] && tut.room4Entered) {
      if (action.type === 'potion' && res.acted) {
        openRoomDoor(state, 3, res.events);
        justCompleted = true;
      } else if (p.potions <= 0) {
        p.potions = 1;
        p.toxicity = 0;
        tut.extraHintKey = 'tut.hint.potion_refill';
      }
    }

    // Room 4 (Fire): burn both wolves side-by-side ahead; refill stamina if wasted
    if (!tut.done[4] && tut.room5Entered) {
      var w1 = findMonsterById(state, 'tut_fire_wolf_1');
      var w2 = findMonsterById(state, 'tut_fire_wolf_2');
      if (!w1 && !w2) {
        openRoomDoor(state, 4, res.events);
        justCompleted = true;
      } else {
        var fireCost = Engine.getStats(p).fireCost;
        if (p.stamina < fireCost) {
          p.stamina = p.maxStamina;
          tut.extraHintKey = 'tut.hint.fire_refill';
          Engine.addLog(state, 'tut.log.fire_refill', {}, 'good');
        }
      }
    }

    // Room 5 (Crossbow): shoot & reload to kill target across water gap; refill bolts if empty
    if (!tut.done[5] && tut.room6Entered) {
      if (!findMonsterById(state, 'tut_xbow_target')) {
        openRoomDoor(state, 5, res.events);
        justCompleted = true;
      } else if (!p.crossbowLoaded && p.bolts <= 0) {
        p.bolts = 3;
        tut.extraHintKey = 'tut.hint.bolts_refill';
        Engine.addLog(state, 'tut.log.bolts_refill', {}, 'good');
      }
    }

    // Kind extra hints for wrong attempts (only if we didn't just complete the room or refill)
    if (!justCompleted && tut.stepIndex === prevStep) {
      assignWrongAttemptHint(state, action, res);
    }

    return { acted: res.acted, events: res.events, completed: false };
  }

  function assignWrongAttemptHint(state, action, res) {
    var tut = state.tutorial;
    var p = state.player;
    var step = tut.stepIndex;

    // Clear stale hint when player makes clean progress (e.g. moves, swaps to needed blade, reloads)
    if (step === 0) {
      if (action.type !== 'move') {
        tut.extraHintKey = 'tut.hint.move_only';
      } else {
        tut.extraHintKey = null;
      }
      return;
    }

    if (step === 1) {
      if (p.blade === 'silver') {
        tut.extraHintKey = 'tut.hint.use_steel';
      } else if (action.type === 'wait' || action.type === 'crossbow' || action.type === 'fire' || action.type === 'potion' || action.type === 'oil') {
        tut.extraHintKey = 'tut.hint.bump_wolf';
      } else if (action.type === 'move' && res.acted) {
        tut.extraHintKey = null;
      }
      return;
    }

    if (step === 2) {
      if (tut.sawWeakHit && p.blade === 'steel') {
        if (action.type !== 'swap_blade') {
          tut.extraHintKey = 'tut.hint.swap_silver';
        }
      } else if (action.type === 'swap_blade' && p.blade === 'silver') {
        tut.extraHintKey = null;
      } else if (action.type === 'wait' || action.type === 'crossbow' || action.type === 'fire') {
        tut.extraHintKey = 'tut.hint.bump_drowned';
      } else if (action.type === 'move' && res.acted && p.blade === 'silver') {
        tut.extraHintKey = null;
      }
      return;
    }

    if (step === 3 && tut.room4Entered) {
      if (action.type !== 'potion') {
        tut.extraHintKey = 'tut.hint.press_q';
      }
      return;
    }

    if (step === 4 && tut.room5Entered) {
      if (action.type === 'fire') {
        // Fired without finishing both wolves -> nudge toward the spot facing east
        if (tut.extraHintKey !== 'tut.hint.fire_refill') {
          tut.extraHintKey = 'tut.hint.face_fire';
        }
      } else if (action.type === 'crossbow' || action.type === 'wait' || action.type === 'potion' || action.type === 'oil') {
        tut.extraHintKey = 'tut.hint.face_fire';
      } else if (action.type === 'move' && res.acted) {
        tut.extraHintKey = null;
      }
      return;
    }

    if (step === 5 && tut.room6Entered) {
      if (action.type === 'fire') {
        tut.extraHintKey = 'tut.hint.too_far_fire';
      } else if (action.type === 'crossbow') {
        var hitTarget = false;
        for (var i = 0; i < res.events.length; i++) {
          if (res.events[i].type === 'monster_hit' && res.events[i].monsterId === 'tut_xbow_target') {
            hitTarget = true;
          }
        }
        if (hitTarget) {
          tut.extraHintKey = 'tut.hint.reload_x';
        } else if (p.crossbowLoaded) {
          // Just reloaded
          tut.extraHintKey = null;
        } else if (tut.extraHintKey !== 'tut.hint.bolts_refill') {
          tut.extraHintKey = 'tut.hint.aim_xbow';
        }
      } else if (action.type === 'wait' || action.type === 'potion' || action.type === 'oil') {
        tut.extraHintKey = p.crossbowLoaded ? 'tut.hint.aim_xbow' : 'tut.hint.reload_x';
      } else if (action.type === 'move' && res.acted) {
        tut.extraHintKey = null;
      }
      return;
    }

    if (step === 6) {
      if (p.x === ROOMS[6].stairsPos.x && p.y === ROOMS[6].stairsPos.y) {
        tut.extraHintKey = 'tut.hint.press_e';
      } else if (action.type !== 'move') {
        tut.extraHintKey = 'tut.hint.walk_to_stairs';
      } else {
        tut.extraHintKey = null;
      }
    }
  }

  // Extra hints that would only say the main line again
  var REPEATS = {
    'tut.step.2_swap': 'tut.hint.swap_silver',
    'tut.step.3': 'tut.hint.press_q',
    'tut.step.5_reload': 'tut.hint.reload_x',
    'tut.step.6_press': 'tut.hint.press_e'
  };

  /**
   * Returns current guidance data for the overlay panel (no DOM).
   */
  function getGuidance(state) {
    if (!state || !state.isTutorial || !state.tutorial) return null;
    var tut = state.tutorial;
    var p = state.player;
    var step = tut.stepIndex;

    var textKey = 'tut.step.0';
    var keyCaps = ['↑↓←→', 'WASD'];

    if (step === 0) {
      textKey = 'tut.step.0';
      keyCaps = ['↑↓←→', 'WASD'];
    } else if (step === 1) {
      textKey = isInsideRoom(ROOMS[1], p.x, p.y) ? 'tut.step.1' : 'tut.step.1_enter';
      keyCaps = ['↑↓←→', 'WASD'];
    } else if (step === 2) {
      if (!isInsideRoom(ROOMS[2], p.x, p.y)) {
        textKey = 'tut.step.2_enter';
        keyCaps = ['↑↓←→'];
      } else if (p.blade === 'silver') {
        textKey = 'tut.step.2_silver';
        keyCaps = ['2', '↑↓←→'];
      } else if (tut.sawWeakHit) {
        textKey = 'tut.step.2_swap';
        keyCaps = ['2'];
      } else {
        textKey = 'tut.step.2_hit';
        keyCaps = ['↑↓←→'];
      }
    } else if (step === 3) {
      textKey = tut.room4Entered ? 'tut.step.3' : 'tut.step.3_enter';
      keyCaps = tut.room4Entered ? ['Q'] : ['↑↓←→'];
    } else if (step === 4) {
      textKey = tut.room5Entered ? 'tut.step.4' : 'tut.step.4_enter';
      keyCaps = tut.room5Entered ? ['F', 'Space'] : ['↑↓←→'];
    } else if (step === 5) {
      if (!tut.room6Entered) {
        textKey = 'tut.step.5_enter';
        keyCaps = ['↑↓←→'];
      } else if (!p.crossbowLoaded) {
        textKey = 'tut.step.5_reload';
        keyCaps = ['X'];
      } else {
        textKey = 'tut.step.5';
        keyCaps = ['X'];
      }
    } else {
      textKey =
        p.x === ROOMS[6].stairsPos.x && p.y === ROOMS[6].stairsPos.y
          ? 'tut.step.6_press'
          : 'tut.step.6';
      keyCaps = ['E'];
    }

    return {
      stepIndex: step,
      stepNumber: step + 1,
      totalSteps: ROOMS.length,
      roomId: ROOMS[step] ? ROOMS[step].id : 'stairs',
      keyCaps: keyCaps,
      textKey: textKey,
      extraHintKey: REPEATS[textKey] === tut.extraHintKey ? null : tut.extraHintKey
    };
  }

  // The door marker only shows while the player is still in the room it leads out of.
  function doorMarker(room, p) {
    return isInsideRoom(room, p.x, p.y) ? { x: room.door.x, y: room.door.y, kind: 'door' } : null;
  }

  /**
   * Returns the active soft pulsing marker target { x, y, kind } for the renderer.
   */
  function getActiveMarker(state) {
    if (!state || !state.isTutorial || !state.tutorial || state.status !== 'playing') return null;
    var tut = state.tutorial;
    var p = state.player;
    var step = tut.stepIndex;

    if (step === 0) {
      return { x: ROOMS[0].target.x, y: ROOMS[0].target.y, kind: 'tile' };
    }
    if (step === 1) {
      if (!isInsideRoom(ROOMS[1], p.x, p.y)) {
        return doorMarker(ROOMS[0], p);
      }
      var wolf = findMonsterById(state, 'tut_wolf_1');
      return wolf ? { x: wolf.x, y: wolf.y, kind: 'enemy' } : null;
    }
    if (step === 2) {
      if (!isInsideRoom(ROOMS[2], p.x, p.y)) {
        return doorMarker(ROOMS[1], p);
      }
      var dr = findMonsterById(state, 'tut_drowned');
      return dr ? { x: dr.x, y: dr.y, kind: 'enemy' } : null;
    }
    if (step === 3) {
      if (!tut.room4Entered) {
        return doorMarker(ROOMS[2], p);
      }
      return { x: p.x, y: p.y, kind: 'tile' };
    }
    if (step === 4) {
      if (!tut.room5Entered) {
        return doorMarker(ROOMS[3], p);
      }
      if (!(p.x === 28 && (p.y === 10 || p.y === 11))) {
        return { x: ROOMS[4].fireSpot.x, y: ROOMS[4].fireSpot.y, kind: 'tile' };
      }
      var fw = findMonsterById(state, 'tut_fire_wolf_1') || findMonsterById(state, 'tut_fire_wolf_2');
      return fw ? { x: fw.x, y: fw.y, kind: 'enemy' } : null;
    }
    if (step === 5) {
      if (!tut.room6Entered) {
        return doorMarker(ROOMS[4], p);
      }
      if (p.y !== 11 || p.x > 20) {
        return { x: ROOMS[5].shootSpot.x, y: ROOMS[5].shootSpot.y, kind: 'tile' };
      }
      var xt = findMonsterById(state, 'tut_xbow_target');
      return xt ? { x: xt.x, y: xt.y, kind: 'enemy' } : null;
    }
    if (!isInsideRoom(ROOMS[6], p.x, p.y)) {
      return doorMarker(ROOMS[5], p);
    }
    return { x: ROOMS[6].stairsPos.x, y: ROOMS[6].stairsPos.y, kind: 'stairs' };
  }

  /**
   * Decides whether pressing Start/Enter on the title screen should enter the tutorial.
   * First time ever (nothing stored) -> true.
   * After finished or skipped, OR if player already has a best run or saved game -> false.
   * Safe when storage is null or throws.
   */
  function shouldAutoStartTutorial(options) {
    options = options || {};
    var hasStoreOverride = Object.prototype.hasOwnProperty.call(options, 'storage');
    var store = hasStoreOverride ? options.storage : undefined;

    if (typeof options.tutorialDone === 'boolean') {
      if (options.tutorialDone) return false;
    } else if (Storage && Storage.loadTutorialDone(store)) {
      return false;
    }

    if (typeof options.hasBestRun === 'boolean') {
      if (options.hasBestRun) return false;
    } else if (hasStoreOverride) {
      if (store) {
        try {
          var rawBest = store.getItem(Storage.STORAGE_KEY);
          if (rawBest && JSON.parse(rawBest)) return false;
        } catch (err) {
          // Unavailable storage -> treat as no best run
        }
      }
    } else if (Storage && Storage.hasStoredBestRun()) {
      return false;
    }

    if (typeof options.hasSave === 'boolean') {
      if (options.hasSave) return false;
    } else if (Save) {
      try {
        if (Save.getSaveSummary(store) !== null) return false;
      } catch (err2) {
        // Unavailable storage -> treat as no save
      }
    }

    return true;
  }

  NS.Tutorial = {
    MAP_WIDTH: MAP_WIDTH,
    MAP_HEIGHT: MAP_HEIGHT,
    ROOMS: ROOMS,
    TUTORIAL_SEED: TUTORIAL_SEED,
    createTutorialState: createTutorialState,
    stepTurn: stepTurn,
    resetCurrentRoom: resetCurrentRoom,
    findClosedDoorAt: findClosedDoorAt,
    getGuidance: getGuidance,
    getActiveMarker: getActiveMarker,
    shouldAutoStartTutorial: shouldAutoStartTutorial
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Tutorial;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
