(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Cutscenes = NS.Cutscenes || (req ? req('./cutscenes.js') : null);
  var Art = NS.CutsceneArt || (req ? req('./cutscene-art.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var Save = NS.Save || (req ? req('./save.js') : null);
  var Tutorial = NS.Tutorial || (req ? req('./tutorial.js') : null);
  var Village = NS.Village || (req ? req('./village.js') : null);

  function eq(a, b, msg) {
    if (a !== b) {
      throw new Error((msg || 'assertEqual') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
    }
  }

  function ok(cond, msg) {
    if (!cond) throw new Error(msg || 'assertion failed');
  }

  function reload(s) {
    return Save.deserializeState(JSON.stringify(Save.serializeState(s)));
  }

  var ALL_UNLOCKS = ['kit_swordsman', 'kit_firekeeper', 'kit_crossbowman'];

  var TESTS = [
    {
      name: 'Cutscenes: all 4 classes x 7 stages produce valid scripts and portrait swaps',
      run: function () {
        ok(Cutscenes, 'Cutscenes module loaded');
        eq(Cutscenes.KITS.length, 4, '4 classes');
        eq(Cutscenes.STAGES.length, 7, '7 stages');
        eq(Cutscenes.buildCutscene('not_a_stage', 'prisoner'), null, 'unknown stage returns null');
        eq(Cutscenes.buildCutscene('act1_start', 'mystery_kit').kit, 'prisoner', 'unknown kit falls back');

        for (var si = 0; si < Cutscenes.STAGES.length; si++) {
          var stageId = Cutscenes.STAGES[si];
          for (var ki = 0; ki < Cutscenes.KITS.length; ki++) {
            var kit = Cutscenes.KITS[ki];
            var scene = Cutscenes.buildCutscene(stageId, kit);
            ok(scene, stageId + '/' + kit + ' built');
            eq(scene.id, stageId, 'id');
            eq(scene.kit, kit, 'kit');
            var isIntro = stageId === Cutscenes.INTRO_STAGE;
            eq(scene.beats.length, isIntro ? 6 : stageId === 'audit' ? 3 : 2, stageId + '/' + kit + ' beat count');
            eq(!!scene.scenes, isIntro || stageId === 'trapdoor', 'only the opening and the trapdoor have scenes');
            if (isIntro) continue; // covered by the intro tests below

            if (stageId === 'act2_marsh') {
              eq(scene.beats[0].speaker, 'ferryman', 'marsh beat 0 is ferryman');
              eq(scene.beats[0].role, 'boss', 'marsh beat 0 boss role');
              eq(scene.beats[1].speaker, kit, 'marsh beat 1 is player kit');
              eq(scene.beats[1].role, 'player', 'marsh beat 1 player role');
              ok(scene.beats[0].portrait !== scene.beats[1].portrait, 'marsh swaps portrait');
            } else if (stageId === 'act4_forge') {
              eq(scene.beats[0].speaker, 'smith', 'forge beat 0 is smith');
              eq(scene.beats[0].role, 'boss', 'forge beat 0 boss role');
              eq(scene.beats[1].speaker, kit, 'forge beat 1 is player kit');
              eq(scene.beats[1].role, 'player', 'forge beat 1 player role');
              ok(scene.beats[0].portrait !== scene.beats[1].portrait, 'forge swaps portrait');
            } else if (stageId === 'audit' || stageId === 'audit_turn') {
              eq(scene.beats.map(function (b) { return b.role; }).join(), stageId === 'audit' ? 'boss,boss,player' : 'player,boss', stageId + ' speakers');
              ok(scene.beats[0].portrait !== scene.beats[scene.beats.length - 1].portrait, stageId + ' swaps portrait');
            } else if (stageId === 'trapdoor') {
              eq(scene.beats[0].role, 'narrator', 'the narrator finds the trapdoor');
              eq(scene.beats[1].role, 'player', 'then the hero speaks');
              ok(scene.scenes[0].backdropImage, 'over its own painting');
            } else {
              eq(scene.beats[0].speaker, kit, stageId + ' beat 0 is player kit');
              eq(scene.beats[1].speaker, kit, stageId + ' beat 1 is player kit');
              eq(scene.beats[0].role, 'player', stageId + ' beat 0 player role');
              eq(scene.beats[1].role, 'player', stageId + ' beat 1 player role');
            }
          }
        }
      }
    },
    {
      name: 'Cutscenes: EN and KO i18n keys are complete, class-distinct, and Korean has no leaked English',
      run: function () {
        var chromeKeys = [
          'cutscene.speaker.ferryman',
          'cutscene.speaker.smith',
          'cutscene.next',
          'cutscene.continue',
          'cutscene.skip',
          'cutscene.hint'
        ];
        for (var ci = 0; ci < chromeKeys.length; ci++) {
          var ck = chromeKeys[ci];
          var enC = I18n.t('en', ck);
          var koC = I18n.t('ko', ck);
          ok(enC && enC !== ck, 'EN missing chrome key ' + ck);
          ok(koC && koC !== ck, 'KO missing chrome key ' + ck);
          ok(!/[A-Za-z]{2,}/.test(koC), 'KO leaked English in ' + ck + ': ' + koC);
        }

        for (var si = 0; si < Cutscenes.STAGES.length; si++) {
          var stageId = Cutscenes.STAGES[si];
          var stageKey = 'cutscene.stage.' + stageId;
          var enStage = I18n.t('en', stageKey);
          var koStage = I18n.t('ko', stageKey);
          ok(enStage && enStage !== stageKey, 'EN missing ' + stageKey);
          ok(koStage && koStage !== stageKey, 'KO missing ' + stageKey);
          ok(!/[A-Za-z]{2,}/.test(koStage), 'KO leaked English in ' + stageKey + ': ' + koStage);

          var seenEn = {};
          var seenKo = {};
          for (var ki = 0; ki < Cutscenes.KITS.length; ki++) {
            var kit = Cutscenes.KITS[ki];
            var scene = Cutscenes.buildCutscene(stageId, kit);
            var pairEn = [];
            var pairKo = [];
            for (var bi = 0; bi < scene.beats.length; bi++) {
              var b = scene.beats[bi];
              var spEn = I18n.t('en', b.speakerKey);
              var spKo = I18n.t('ko', b.speakerKey);
              var lnEn = I18n.t('en', b.lineKey);
              var lnKo = I18n.t('ko', b.lineKey);
              ok(spEn && spEn !== b.speakerKey, 'EN missing speaker ' + b.speakerKey);
              ok(spKo && spKo !== b.speakerKey, 'KO missing speaker ' + b.speakerKey);
              ok(lnEn && lnEn !== b.lineKey, 'EN missing line ' + b.lineKey);
              ok(lnKo && lnKo !== b.lineKey, 'KO missing line ' + b.lineKey);
              ok(!/[A-Za-z]{2,}/.test(lnKo), 'KO leaked English in ' + b.lineKey + ': ' + lnKo);
              ok(/[\uAC00-\uD7A3]/.test(lnKo), 'KO has Hangul in ' + b.lineKey);
              pairEn.push(lnEn);
              pairKo.push(lnKo);
            }
            var sigEn = pairEn.join(' || ');
            var sigKo = pairKo.join(' || ');
            if (stageId === 'audit_turn') continue; // the bog's terms are the same for everyone
            ok(!seenEn[sigEn], 'EN lines distinct per class for ' + stageId + '/' + kit);
            ok(!seenKo[sigKo], 'KO lines distinct per class for ' + stageId + '/' + kit);
            seenEn[sigEn] = true;
            seenKo[sigKo] = true;
          }
        }
      }
    },
    {
      name: 'Intro: 4 classes x 3 scenes x 2 beats, in order, with backdrops, art and portraits',
      run: function () {
        var before = {};
        eq(Cutscenes.INTRO_SCENES.join(), 'before,contract,descent', 'scene order');
        Cutscenes.KITS.forEach(function (kit) {
          var cut = Cutscenes.buildCutscene('act1_start', kit);
          eq(cut.scenes.length, 3, kit + ' scenes');
          eq(cut.beats.length, 6, kit + ' beats');
          cut.scenes.forEach(function (scene, si) {
            eq(scene.id, Cutscenes.INTRO_SCENES[si], kit + ' scene id');
            eq(scene.heroInPainting, scene.id === 'before', kit + '/' + scene.id + ' heroInPainting flag');
            eq(scene.beats.length, 2, kit + '/' + scene.id + ' beats');
            scene.beats.forEach(function (b, bi) {
              eq(cut.beats[si * 2 + bi], b, 'flat order matches scenes');
              eq(b.index, si * 2 + bi, 'beat index');
              eq(b.scene, si, 'beat scene');
              eq(b.role, bi === 0 ? 'narrator' : 'player', 'narration, then the hero speaks');
              eq(b.lineKey, 'cutscene.intro.' + kit + '.' + scene.id + '.' + bi, 'line key');
            });
            eq(scene.beats[1].portrait, Cutscenes.PORTRAITS[kit], 'hero portrait');
            var svg = Art.backdropSvg(scene.backdrop);
            ok(/^<svg[\s\S]+<\/svg>$/.test(svg), 'SVG fallback for ' + scene.backdrop);
            ok(!/NaN|undefined/.test(svg + Art.motionHtml(scene.backdrop)), 'clean SVG for ' + scene.backdrop);
            eq(svg, Art.backdropSvg(scene.backdrop), 'backdrop is the same every time');
          });
          eq(cut.scenes[1].beats[0].portrait, Cutscenes.PORTRAITS.smith, 'the smith shows on the contract');
          ok(!before[cut.scenes[0].backdrop], kit + ' has its own past');
          before[cut.scenes[0].backdrop] = true;
          eq(cut.scenes[1].backdrop, 'contract', 'contract backdrop');
          eq(cut.scenes[2].backdrop, 'descent', 'descent backdrop');
        });
        eq(Art.backdropSvg('nowhere'), '', 'unknown backdrop');
      }
    },
    {
      name: 'Intro: painted backdrops are optional, can be set per class, and wired files exist',
      run: function () {
        var images = Cutscenes.BACKDROP_IMAGES;
        var saved = images.contract;
        function contractArt(kit) {
          return Cutscenes.buildCutscene('act1_start', kit).scenes[1].backdropImage;
        }
        try {
          images.contract = null;
          eq(contractArt('prisoner'), null, 'no painting falls back to SVG');
          images.contract = 'shared.webp';
          images['prisoner.contract'] = 'own.webp';
          eq(contractArt('prisoner'), 'own.webp', 'class painting wins');
          eq(contractArt('swordsman'), 'shared.webp', 'others use the shared one');
        } finally {
          images.contract = saved;
          delete images['prisoner.contract'];
        }
        var fs = req ? req('fs') : null;
        var seenPastArt = {};
        Cutscenes.KITS.forEach(function (kit) {
          var pastImg = Cutscenes.buildCutscene('act1_start', kit).scenes[0].backdropImage;
          ok(pastImg && !seenPastArt[pastImg], kit + ' has a distinct Scene 1 backdrop image');
          seenPastArt[pastImg] = true;
        });
        Object.keys(images).forEach(function (key) {
          ok(Art.IDS.indexOf(key) !== -1, 'known backdrop ' + key);
          if (images[key] && fs) {
            var abs = req('path').resolve(__dirname, '..', images[key]);
            ok(fs.existsSync(abs), 'missing ' + images[key]);
            ok(fs.statSync(abs).size > 10000, 'backdrop file non-empty: ' + images[key]);
          }
        });
      }
    },
    {
      name: 'Intro: EN and KO copy is complete, distinct, concise and covers the contract terms',
      run: function () {
        var keys = ['narrator', 'pardon'].map(function (k) { return 'cutscene.speaker.' + k; });
        keys = keys.concat(['cutscene.begin', 'cutscene.replay_done', 'cutscene.replay_btn', 'cutscene.intro.hint', 'cutscene.intro.progress']);
        var lines = [];
        Cutscenes.KITS.forEach(function (kit) {
          Cutscenes.buildCutscene('act1_start', kit).scenes.forEach(function (scene) {
            keys.push(scene.titleKey, scene.placeKey);
            scene.beats.forEach(function (b) {
              keys.push(b.speakerKey, b.portraitKey);
              lines.push(b.lineKey);
            });
          });
        });
        eq(lines.length, 24, '4 classes x 6 beats');
        var seen = {};
        keys.concat(lines).forEach(function (key) {
          var en = I18n.t('en', key, { scene: 1, scenes: 3, beat: 1, beats: 6 });
          var ko = I18n.t('ko', key, { scene: 1, scenes: 3, beat: 1, beats: 6 });
          ok(en && en !== key, 'EN missing ' + key);
          ok(ko && ko !== key && /[\uAC00-\uD7A3]/.test(ko), 'KO missing ' + key);
          ok(!/[A-Za-z]{2,}/.test(ko), 'KO leaked English in ' + key);
          ok(!/[{}]/.test(en + ko), 'unfilled placeholder in ' + key);
          if (lines.indexOf(key) === -1) return;
          ok(en.length <= 215 && ko.length <= 110, 'too long: ' + key + ' ' + en.length + '/' + ko.length);
          ok(!seen[en] && !seen[ko], 'line reused: ' + key);
          seen[en] = seen[ko] = true;
        });
        eq(I18n.t('en', 'cutscene.intro.progress', { scene: 1, scenes: 3, beat: 1, beats: 6 }), 'Scene 1/3 · Beat 1/6', 'counter');
        Cutscenes.KITS.forEach(function (kit) {
          var key = 'cutscene.intro.' + kit + '.contract.0';
          ok(/twelve floors/i.test(I18n.t('en', key)) && /Shackle Smith/.test(I18n.t('en', key)) && /sign/i.test(I18n.t('en', key)), 'EN terms for ' + kit);
          ok(/열두 층/.test(I18n.t('ko', key)) && /족쇄 대장장이/.test(I18n.t('ko', key)) && /서명/.test(I18n.t('ko', key)), 'KO terms for ' + kit);
          ok(/iron grate/.test(I18n.t('en', 'cutscene.intro.' + kit + '.descent.0')), 'grate shuts for ' + kit);
        });
      }
    },
    {
      name: 'Intro: advance walks all 6 beats, skip ends at any beat, progress counts scenes',
      run: function () {
        Cutscenes.KITS.forEach(function (kit) {
          var p = Cutscenes.createPlayback('act1_start', kit);
          var trail = [];
          do {
            var at = Cutscenes.getProgress(p);
            trail.push(at.scene + '/' + at.scenes + ':' + at.beat + '/' + at.beats);
            eq(Cutscenes.currentScene(p).index, at.scene - 1, 'scene follows beat');
          } while (Cutscenes.advance(p));
          eq(trail.join(' '), '1/3:1/6 1/3:2/6 2/3:3/6 2/3:4/6 3/3:5/6 3/3:6/6', kit + ' trail');
          eq(p.done, true, 'finished');
          eq(p.index, 5, 'stays on the last beat');
          eq(Cutscenes.advance(p), false, 'nothing after the end');
        });
        for (var stop = 0; stop < 6; stop++) {
          var q = Cutscenes.createPlayback('act1_start', 'prisoner', true);
          for (var i = 0; i < stop; i++) Cutscenes.advance(q);
          Cutscenes.skip(q);
          eq(q.done, true, 'skipped at ' + stop);
          eq(Cutscenes.advance(q), false, 'skip ends the whole intro');
        }
        eq(q.replay, true, 'replay flag kept');
        var panel = Cutscenes.createPlayback('act2_marsh', 'prisoner');
        eq(Cutscenes.currentScene(panel), null, 'later stages stay plain panels');
        eq(Cutscenes.getProgress(panel).beats, 2, 'panel beats');
        eq(Cutscenes.createPlayback('nope', 'prisoner'), null, 'unknown stage');
      }
    },
    {
      name: 'Intro: once seen, no class replays it after a save reload, and a new run plays it again',
      run: function () {
        Cutscenes.KITS.forEach(function (kit) {
          var s = Engine.createGame('intro-' + kit, { unlocked: ALL_UNLOCKS, kit: kit });
          eq(Cutscenes.shouldTrigger(s), 'act1_start', kit + ' new run plays the intro');
          Cutscenes.markSeen(s, 'act1_start');
          var again = reload(reload(s));
          eq(again.kit, kit, 'kit kept');
          eq(again.turns, 0, 'still on the first turn');
          eq(Cutscenes.shouldTrigger(again), null, kit + ' reload never replays');
          eq(Cutscenes.shouldTrigger(Engine.createGame('intro-2', { unlocked: ALL_UNLOCKS, kit: kit })), 'act1_start', 'next run plays it');
        });
      }
    },
    {
      name: 'Cutscenes: all 6 portrait asset paths are valid and exist on disk in CLI runs',
      run: function () {
        var speakers = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman', 'ferryman', 'smith'];
        var fs = null;
        var path = null;
        if (req) {
          try {
            fs = req('fs');
            path = req('path');
          } catch (e) {
            fs = null;
          }
        }
        var rootDir = path && typeof __dirname === 'string' ? path.resolve(__dirname, '..') : null;
        for (var i = 0; i < speakers.length; i++) {
          var sp = speakers[i];
          var rel = Cutscenes.getPortraitUrl(sp);
          ok(/^assets\/portraits\/[a-z0-9_-]+\.(jpg|jpeg|webp|png)$/i.test(rel), 'valid relative path for ' + sp + ': ' + rel);
          if (fs && rootDir) {
            var abs = path.join(rootDir, rel);
            ok(fs.existsSync(abs), 'portrait file exists: ' + abs);
            var stat = fs.statSync(abs);
            ok(stat.size > 10000, 'portrait file non-empty (' + stat.size + ' bytes): ' + rel);
          }
        }
      }
    },
    {
      name: 'Cutscenes: floor trigger gating, tutorial skip, legacy mid-Floor-1 skip, and Floor 10 shrine2 overlay',
      run: function () {
        var s = Engine.createGame('cutscene-gate', { unlocked: ALL_UNLOCKS, kit: 'swordsman' });
        eq(Cutscenes.shouldTrigger(s), 'act1_start', 'fresh floor 1 triggers act1_start');

        // Legacy save already mid-floor 1 should not replay opening monologue
        s.turns = 3;
        eq(Cutscenes.shouldTrigger(s), null, 'mid-floor 1 does not trigger act1_start');
        s.turns = 0;

        Cutscenes.markSeen(s, 'act1_start');
        eq(Cutscenes.hasSeen(s, 'act1_start'), true, 'marked seen');
        eq(Cutscenes.shouldTrigger(s), null, 'seen stage does not retrigger');

        // Non-transition floors never trigger
        [2, 3, 4, 5, 7, 8, 9, 11].forEach(function (fl) {
          s.floor = fl;
          eq(Cutscenes.shouldTrigger(s), null, 'floor ' + fl + ' has no cutscene');
        });

        // Floor 6 Marsh
        s.floor = 6;
        eq(Cutscenes.shouldTrigger(s), 'act2_marsh', 'floor 6 triggers act2_marsh');
        s.status = 'village';
        eq(Cutscenes.shouldTrigger(s), null, 'village status suppresses cutscene');
        s.status = 'playing';
        Cutscenes.markSeen(s, 'act2_marsh');
        eq(Cutscenes.shouldTrigger(s), null, 'marsh seen once');

        // Floor 10 Ash Forest (fires even when status is shrine2 so panel shows above Ash Altar)
        var s10 = Engine.createGame('cutscene-f10', { unlocked: ALL_UNLOCKS, kit: 'firekeeper' });
        s10.floor = 9;
        s10.areaIndex = 1;
        s10.status = 'village';
        s10.village = { areaIndex: 1 };
        eq(Village.leaveVillage(s10, { route: 'safe' }).ok, true, 'leave village 2');
        eq(s10.floor, 10, 'arrived floor 10');
        eq(s10.status, 'shrine2', 'ash altar active on floor 10');
        eq(Cutscenes.shouldTrigger(s10), 'act3_forest', 'floor 10 shrine2 triggers act3_forest');

        // Floor 12 Final Forge
        s.floor = 12;
        s.status = 'playing';
        eq(Cutscenes.shouldTrigger(s), 'act4_forge', 'floor 12 triggers act4_forge');
        s.status = 'dead';
        eq(Cutscenes.shouldTrigger(s), null, 'dead suppresses cutscene');
        s.status = 'victory';
        eq(Cutscenes.shouldTrigger(s), null, 'victory suppresses cutscene');

        // Tutorial never triggers cutscenes
        var tut = Tutorial.createTutorialState();
        eq(Cutscenes.shouldTrigger(tut), null, 'tutorial never triggers cutscenes');
      }
    },
    {
      name: 'Cutscenes: save/load persists seenCutscenes cleanly and prevents replays',
      run: function () {
        var fresh = Engine.createGame('cutscene-save-fresh', { unlocked: ALL_UNLOCKS, kit: 'crossbowman' });
        var rawFresh = Save.serializeState(fresh);
        eq('seenCutscenes' in rawFresh, false, 'untouched run omits seenCutscenes for legacy save cleanliness');

        Cutscenes.markSeen(fresh, 'act1_start');
        Cutscenes.markSeen(fresh, 'act2_marsh');
        fresh.seenCutscenes.bogus_stage = true; // should be sanitized out

        var rawMarked = Save.serializeState(fresh);
        ok(rawMarked.seenCutscenes && rawMarked.seenCutscenes.act1_start === true, 'serialized act1_start');
        ok(rawMarked.seenCutscenes && rawMarked.seenCutscenes.act2_marsh === true, 'serialized act2_marsh');
        eq('bogus_stage' in rawMarked.seenCutscenes, false, 'sanitizes unknown stage ids');

        var restored = reload(fresh);
        ok(restored, 'deserialized cleanly');
        eq(Cutscenes.hasSeen(restored, 'act1_start'), true, 'restored act1_start');
        eq(Cutscenes.hasSeen(restored, 'act2_marsh'), true, 'restored act2_marsh');
        eq(Cutscenes.hasSeen(restored, 'act3_forest'), false, 'unseen act3_forest');
        eq(Cutscenes.shouldTrigger(restored, 1), null, 'reloaded run does not replay act1_start');
        eq(Cutscenes.shouldTrigger(restored, 6), null, 'reloaded run does not replay act2_marsh');
        eq(Cutscenes.shouldTrigger(restored, 10), 'act3_forest', 'reloaded run still triggers unseen act3_forest');
        eq(Cutscenes.shouldTrigger(restored, 12), 'act4_forge', 'reloaded run still triggers unseen act4_forge');
      }
    },
    {
      name: 'Cutscenes: headless Engine turns remain completely unaffected on cutscene floors',
      run: function () {
        var s = Engine.createGame('cutscene-headless', { unlocked: ALL_UNLOCKS, kit: 'prisoner' });
        eq(Cutscenes.shouldTrigger(s), 'act1_start', 'floor 1 cutscene pending in UI');
        var res = Engine.stepTurn(s, { type: 'wait' });
        eq(res.acted, true, 'headless engine still advances turns normally');
        eq(s.turns, 1, 'turn incremented');

        s.floor = 12;
        s.areaIndex = 2;
        s.map = Engine.buildFloorForState(s, 12);
        s.player.x = s.map.startPos.x;
        s.player.y = s.map.startPos.y;
        Engine.recomputeFov(s);
        eq(Cutscenes.shouldTrigger(s), 'act4_forge', 'floor 12 cutscene pending in UI');
        var res12 = Engine.stepTurn(s, { type: 'wait' });
        eq(res12.acted, true, 'headless floor 12 turn still advances normally');
      }
    }
  ];

  function runAllTests() {
    var results = TESTS.map(function (t) {
      var t0 = Date.now();
      try {
        t.run();
        return { name: t.name, ok: true, ms: Date.now() - t0 };
      } catch (err) {
        return { name: t.name, ok: false, ms: Date.now() - t0, error: String((err && err.message) || err) };
      }
    });
    var passed = results.filter(function (r) {
      return r.ok;
    }).length;
    return { total: results.length, passed: passed, failed: results.length - passed, results: results };
  }

  NS.TestsCutscenes = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsCutscenes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
