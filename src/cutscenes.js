(function (root) {
  'use strict';

  // Story cut panels at run start (Floor 1), stage transitions (Floors 6, 10, 12, 15), the trapdoor
  // under the forge and the Bailiff's half-way turn.
  // Pure rules & data only — no DOM, no RNG usage, never blocks headless Engine turns.
  var NS = (root.AshBogiron = root.AshBogiron || {});

  var STAGES = ['act1_start', 'act2_marsh', 'act3_forest', 'act4_forge', 'trapdoor', 'audit', 'audit_turn'];
  var STAGE_FLOORS = {
    act1_start: 1,
    act2_marsh: 6,
    act3_forest: 10,
    act4_forge: 12,
    trapdoor: 12,
    audit: 15,
    audit_turn: 15
  };
  var FLOOR_TO_STAGE = {
    1: 'act1_start',
    6: 'act2_marsh',
    10: 'act3_forest',
    12: 'act4_forge',
    15: 'audit'
  };
  var KITS = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];

  var PORTRAITS = {
    prisoner: 'assets/portraits/prisoner.jpg',
    swordsman: 'assets/portraits/swordsman.jpg',
    firekeeper: 'assets/portraits/firekeeper.jpg',
    crossbowman: 'assets/portraits/rogue.jpg',
    ferryman: 'assets/portraits/ferryman.jpg',
    smith: 'assets/portraits/smith.jpg',
    bailiff: 'assets/portraits/bailiff.jpg'
  };

  // The Floor 1 opening is a three-scene intro, two beats each. Later stages stay single panels.
  var INTRO_STAGE = 'act1_start';
  var INTRO_SCENES = ['before', 'contract', 'descent'];
  var INTRO_PLACES = {
    prisoner: 'courtyard',
    swordsman: 'battlefield',
    firekeeper: 'shrine',
    crossbowman: 'bridge'
  };

  // Optional widescreen paintings (16:9). Each covers the built-in SVG once it has loaded;
  // null or a missing file leaves the SVG showing. A 'kit.scene' key (for example
  // 'prisoner.contract') wins over the shared backdrop key.
  var BACKDROP_IMAGES = {
    courtyard: 'assets/intros/prisoner_past.webp',
    battlefield: 'assets/intros/swordsman_past.webp',
    shrine: 'assets/intros/firekeeper_past.webp',
    bridge: 'assets/intros/rogue_past.webp',
    contract: 'assets/intros/iron_contract.webp',
    descent: 'assets/intros/keep_descent.webp',
    trapdoor: 'assets/intros/act4_trapdoor.webp'
  };

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function normalizeKitId(kitId) {
    return KITS.indexOf(kitId) !== -1 ? kitId : 'prisoner';
  }

  function isValidStage(stageId) {
    return STAGES.indexOf(stageId) !== -1;
  }

  function getStageForFloor(floor) {
    return has(FLOOR_TO_STAGE, floor) ? FLOOR_TO_STAGE[floor] : null;
  }

  function getPortraitUrl(speakerId) {
    return has(PORTRAITS, speakerId) ? PORTRAITS[speakerId] : PORTRAITS.prisoner;
  }

  function getBackdropImage(kitId, sceneId, backdropId) {
    var own = kitId + '.' + sceneId;
    if (has(BACKDROP_IMAGES, own) && BACKDROP_IMAGES[own]) return BACKDROP_IMAGES[own];
    return (has(BACKDROP_IMAGES, backdropId) && BACKDROP_IMAGES[backdropId]) || null;
  }

  function buildIntroScenes(kit) {
    return INTRO_SCENES.map(function (sceneId, si) {
      var backdrop = sceneId === 'before' ? INTRO_PLACES[kit] : sceneId;
      var isContract = sceneId === 'contract';
      var lineBase = 'cutscene.intro.' + kit + '.' + sceneId + '.';
      return {
        id: sceneId,
        index: si,
        titleKey: 'cutscene.intro.title.' + sceneId,
        placeKey: 'cutscene.intro.place.' + backdrop,
        backdrop: backdrop,
        backdropImage: getBackdropImage(kit, sceneId, backdrop),
        // These paintings already show the hero, so the portrait steps aside for them
        heroInPainting: sceneId === 'before',
        beats: [
          {
            // The narrator sets the scene; the contract is read out over the smith it names
            index: si * 2,
            scene: si,
            speaker: isContract ? 'smith' : kit,
            speakerKey: isContract ? 'cutscene.speaker.pardon' : 'cutscene.speaker.narrator',
            portrait: getPortraitUrl(isContract ? 'smith' : kit),
            portraitKey: isContract ? 'cutscene.speaker.smith' : 'kit.' + kit + '.name',
            lineKey: lineBase + '0',
            role: 'narrator'
          },
          {
            index: si * 2 + 1,
            scene: si,
            speaker: kit,
            speakerKey: 'kit.' + kit + '.name',
            portrait: getPortraitUrl(kit),
            portraitKey: 'kit.' + kit + '.name',
            lineKey: lineBase + '1',
            role: 'player'
          }
        ]
      };
    });
  }

  function sanitizeSeen(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (var i = 0; i < STAGES.length; i++) {
      var id = STAGES[i];
      if (raw[id]) out[id] = true;
    }
    return out;
  }

  function hasSeen(state, stageId) {
    if (!state || !state.seenCutscenes || !isValidStage(stageId)) return false;
    return !!state.seenCutscenes[stageId];
  }

  function markSeen(state, stageId) {
    if (!state || !isValidStage(stageId)) return false;
    if (!state.seenCutscenes || typeof state.seenCutscenes !== 'object') {
      state.seenCutscenes = {};
    }
    state.seenCutscenes[stageId] = true;
    return true;
  }

  function shouldTrigger(state, floorOverride) {
    if (!state || state.isTutorial) return null;
    if (
      state.status === 'dead' ||
      state.status === 'victory' ||
      state.status === 'village' ||
      state.status === 'route'
    ) {
      return null;
    }
    var floor = typeof floorOverride === 'number' ? floorOverride : state.floor;
    var stageId = getStageForFloor(floor);
    if (state.map && state.map.office && state.map.office.green) stageId = 'audit_turn';
    if (state.status === 'prop' && NS.Props) {
      var prop = NS.Props.pending(state);
      if (prop && prop.kind === 'trapdoor') stageId = 'trapdoor';
    }
    if (!stageId) return null;
    if (hasSeen(state, stageId)) return null;
    // Do not pop the Floor 1 opening monologue when resuming a legacy save already mid-floor
    if (stageId === 'act1_start' && (state.turns || 0) > 0) return null;
    return stageId;
  }

  function buildCutscene(stageId, kitId, story) {
    if (!isValidStage(stageId)) return null;
    var kit = normalizeKitId(kitId);
    var playerPortrait = getPortraitUrl(kit);
    var playerSpeakerKey = 'kit.' + kit + '.name';
    var beats = [];

    var scenes = null;

    if (stageId === INTRO_STAGE) {
      scenes = buildIntroScenes(kit);
      beats = scenes.reduce(function (all, scene) {
        return all.concat(scene.beats);
      }, []);
    } else if (stageId === 'act2_marsh') {
      beats = [
        {
          index: 0,
          speaker: 'ferryman',
          speakerKey: 'cutscene.speaker.ferryman',
          portrait: getPortraitUrl('ferryman'),
          lineKey: 'cutscene.act2_marsh.ferryman.' + kit,
          role: 'boss'
        },
        {
          index: 1,
          speaker: kit,
          speakerKey: playerSpeakerKey,
          portrait: playerPortrait,
          lineKey: 'cutscene.act2_marsh.' + kit,
          role: 'player'
        }
      ];
    } else if (stageId === 'act3_forest') {
      beats = [
        {
          index: 0,
          speaker: kit,
          speakerKey: playerSpeakerKey,
          portrait: playerPortrait,
          lineKey: 'cutscene.act3_forest.' + kit + '.0',
          role: 'player'
        },
        {
          index: 1,
          speaker: kit,
          speakerKey: playerSpeakerKey,
          portrait: playerPortrait,
          lineKey: 'cutscene.act3_forest.' + kit + '.1',
          role: 'player'
        }
      ];
    } else if (stageId === 'act4_forge') {
      beats = [
        {
          index: 0,
          speaker: 'smith',
          speakerKey: 'cutscene.speaker.smith',
          portrait: getPortraitUrl('smith'),
          lineKey: 'cutscene.act4_forge.smith.' + kit,
          role: 'boss'
        },
        {
          index: 1,
          speaker: kit,
          speakerKey: playerSpeakerKey,
          portrait: playerPortrait,
          lineKey: 'cutscene.act4_forge.' + kit + (kit === 'swordsman' && story && story.captainDead ? '.captain_dead' : ''),
          role: 'player'
        }
      ];
    } else {
      var hero = function (lineKey) {
        return { speaker: kit, speakerKey: playerSpeakerKey, portrait: playerPortrait, portraitKey: playerSpeakerKey, lineKey: lineKey, role: 'player' };
      };
      var bailiff = function (lineKey) {
        return { speaker: 'bailiff', speakerKey: 'cutscene.speaker.bailiff', portrait: getPortraitUrl('bailiff'), lineKey: lineKey, role: 'boss' };
      };
      if (stageId === 'audit') {
        beats = [bailiff('cutscene.audit.bailiff.0'), bailiff('cutscene.audit.bailiff.1'), hero('cutscene.audit.' + kit)];
      } else if (stageId === 'audit_turn') {
        beats = [hero('cutscene.audit_turn.hero'), bailiff('cutscene.audit_turn.bailiff')];
      } else {
        var narrator = hero('cutscene.trapdoor.narrator');
        narrator.speakerKey = 'cutscene.speaker.narrator';
        narrator.role = 'narrator';
        beats = [narrator, hero('cutscene.trapdoor.' + kit)];
        scenes = [{
          id: 'trapdoor',
          index: 0,
          titleKey: 'cutscene.trapdoor.title',
          placeKey: 'cutscene.trapdoor.place',
          backdrop: 'trapdoor',
          backdropImage: getBackdropImage(kit, 'trapdoor', 'trapdoor'),
          heroInPainting: false,
          beats: beats
        }];
      }
      beats.forEach(function (b, i) {
        b.index = i;
        b.scene = 0;
      });
    }

    return {
      id: stageId,
      floor: STAGE_FLOORS[stageId],
      kit: kit,
      stageKey: 'cutscene.stage.' + stageId,
      scenes: scenes,
      beats: beats
    };
  }

  // Playback position. A replay from the title screen never touches a run.
  function createPlayback(stageId, kitId, isReplay, story) {
    var cutscene = buildCutscene(stageId, kitId, story);
    if (!cutscene) return null;
    return { cutscene: cutscene, index: 0, done: false, replay: !!isReplay };
  }

  function currentBeat(playback) {
    return playback.cutscene.beats[playback.index];
  }

  function currentScene(playback) {
    var scenes = playback.cutscene.scenes;
    return scenes ? scenes[currentBeat(playback).scene] : null;
  }

  // Returns true while there is another beat to show
  function advance(playback) {
    if (playback.done) return false;
    if (playback.index + 1 >= playback.cutscene.beats.length) {
      playback.done = true;
      return false;
    }
    playback.index += 1;
    return true;
  }

  function skip(playback) {
    playback.done = true;
  }

  function getProgress(playback) {
    var scenes = playback.cutscene.scenes;
    return {
      scene: scenes ? currentBeat(playback).scene + 1 : 1,
      scenes: scenes ? scenes.length : 1,
      beat: playback.index + 1,
      beats: playback.cutscene.beats.length
    };
  }

  NS.Cutscenes = {
    STAGES: STAGES,
    STAGE_FLOORS: STAGE_FLOORS,
    KITS: KITS,
    INTRO_STAGE: INTRO_STAGE,
    INTRO_SCENES: INTRO_SCENES,
    BACKDROP_IMAGES: BACKDROP_IMAGES,
    PORTRAITS: PORTRAITS,
    normalizeKitId: normalizeKitId,
    isValidStage: isValidStage,
    getStageForFloor: getStageForFloor,
    getPortraitUrl: getPortraitUrl,
    sanitizeSeen: sanitizeSeen,
    hasSeen: hasSeen,
    markSeen: markSeen,
    shouldTrigger: shouldTrigger,
    buildCutscene: buildCutscene,
    createPlayback: createPlayback,
    currentBeat: currentBeat,
    currentScene: currentScene,
    advance: advance,
    skip: skip,
    getProgress: getProgress
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Cutscenes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
