(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  function generateRandomSeedLabel() {
    var words = ['MIRE', 'BOG', 'PEAT', 'ASH', 'SALT', 'IRON', 'BARK', 'SOOT', 'CROW'];
    var idx = Math.floor(Math.random() * words.length);
    var num = 100 + Math.floor(Math.random() * 899);
    return words[idx] + '-' + num;
  }

  function initApp() {
    var canvas = document.getElementById('game-canvas');
    var renderer = NS.Renderer.createRenderer(canvas);
    var shelfRead = false; // the strongroom's empty shelf, looked at since the bars were reached
    var lookPoint = null; // pointer over the view, in view pixels
    var lookKeyId = null; // monster picked with [L]
    var lookId = null; // monster being looked at
    var lookSeen = '';
    var potionHover = false;
    var potionArmed = null;
    var phonePotionPreview = false;
    var keyPacer = NS.Input && NS.Input.createKeyPacer ? NS.Input.createKeyPacer() : null;
    var I18n = NS.I18n;

    var els = {
      titleOverlay: document.getElementById('title-overlay'),
      brandSub: document.getElementById('brand-sub'),
      titleSub: document.getElementById('title-sub'),
      langToggleTop: document.getElementById('lang-toggle-top'),
      langToggleTitle: document.getElementById('lang-toggle-title'),
      contractTitle: document.getElementById('contract-title'),
      contractSummary: document.getElementById('contract-summary'),
      contractMeta: document.getElementById('contract-meta'),
      contractBest: document.getElementById('contract-best'),
      seedInput: document.getElementById('seed-input'),
      startBtn: document.getElementById('start-btn'),
      titleFront: document.getElementById('title-front'),
      titleSetup: document.getElementById('title-setup'),
      newHuntBtn: document.getElementById('new-hunt-btn'),
      setupBackBtn: document.getElementById('setup-back-btn'),
      setupContract: document.getElementById('setup-contract'),
      tutorialBtn: document.getElementById('tutorial-btn'),
      rerollBtn: document.getElementById('reroll-btn'),
      diffNormalBtn: document.getElementById('diff-normal-btn'),
      diffEasyBtn: document.getElementById('diff-easy-btn'),
      diffDesc: document.getElementById('diff-desc'),
      kitButtons: document.getElementById('kit-buttons'),
      kitDesc: document.getElementById('kit-desc'),
      kitPortrait: document.getElementById('kit-portrait'),
      titleBestiaryBtn: document.getElementById('title-bestiary-btn'),
      titleHintsBtn: document.getElementById('title-hints-btn'),
      titleEffectsBtn: document.getElementById('title-effects-btn'),
      titleMotionBtn: document.getElementById('title-motion-btn'),
      continueWrap: document.getElementById('continue-wrap'),
      continueBtn: document.getElementById('continue-btn'),
      continueMeta: document.getElementById('continue-meta'),
      overwriteConfirm: document.getElementById('overwrite-confirm'),
      overwriteMsg: document.getElementById('overwrite-msg'),
      overwriteConfirmBtn: document.getElementById('overwrite-confirm-btn'),
      overwriteCancelBtn: document.getElementById('overwrite-cancel-btn'),

      headerRuin: document.getElementById('header-ruin'),
      headerSeed: document.getElementById('header-seed'),
      helpToggleBtn: document.getElementById('help-toggle-btn'),
      newRunBtn: document.getElementById('new-run-btn'),

      summaryStrip: document.getElementById('summary-strip'),
      summaryCoinsCell: document.getElementById('summary-coins-cell'),
      statFloor: document.getElementById('stat-floor'),
      statTurn: document.getElementById('stat-turn'),
      statKills: document.getElementById('stat-kills'),
      statCoins: document.getElementById('stat-coins'),

      hpText: document.getElementById('hp-text'),
      hpFill: document.getElementById('hp-fill'),
      hpGain: document.getElementById('hp-gain'),
      hpSpent: document.getElementById('hp-spent'),
      hpTrack: document.getElementById('hp-fill') ? document.getElementById('hp-fill').parentElement : null,
      staText: document.getElementById('sta-text'),
      staFill: document.getElementById('sta-fill'),
      toxText: document.getElementById('tox-text'),
      toxFill: document.getElementById('tox-fill'),
      toxMark: document.getElementById('tox-mark'),
      toxBadge: document.getElementById('tox-badge'),
      xpText: document.getElementById('xp-text'),
      xpFill: document.getElementById('xp-fill'),

      bladeSteel: document.getElementById('blade-steel'),
      bladeSilver: document.getElementById('blade-silver'),
      steelOil: document.getElementById('steel-oil'),
      silverOil: document.getElementById('silver-oil'),

      btnCrossbow: document.getElementById('btn-crossbow'),
      crossbowStatus: document.getElementById('crossbow-status'),
      btnBoltCycle: document.getElementById('btn-bolt-cycle'),
      boltCycleStatus: document.getElementById('bolt-cycle-status'),
      btnPotion: document.getElementById('btn-potion'),
      btnOil: document.getElementById('btn-oil'),
      btnFire: document.getElementById('btn-fire'),
      btnSkill: document.getElementById('btn-skill'),
      skillName: document.getElementById('skill-name'),
      skillCost: document.getElementById('skill-cost'),
      kitSkill: document.getElementById('kit-skill'),
      kitPassive: document.getElementById('kit-passive'),
      curseButtons: document.getElementById('curse-buttons'),
      curseBonus: document.getElementById('curse-bonus'),
      btnStairs: document.getElementById('btn-stairs'),
      potionCount: document.getElementById('potion-count'),
      oilCount: document.getElementById('oil-count'),
      fireCostLabel: document.getElementById('fire-cost-label'),

      lookLine: document.getElementById('look-line'),
      statusPills: document.getElementById('status-pills'),
      gearList: document.getElementById('gear-list'),
      perkList: document.getElementById('perk-list'),
      legendBar: document.getElementById('legend-bar'),
      messageLog: document.getElementById('message-log'),

      perkOverlay: document.getElementById('perk-overlay'),
      perkCards: document.getElementById('perk-cards'),
      perkTitle: document.getElementById('perk-title'),
      perkSubtitle: document.getElementById('perk-subtitle'),

      waypointOverlay: document.getElementById('waypoint-overlay'),
      waypointCards: document.getElementById('waypoint-cards'),
      waypointTitle: document.getElementById('waypoint-title'),
      waypointStory: document.getElementById('waypoint-story'),
      waypointSub: document.getElementById('waypoint-sub'),

      routeOverlay: document.getElementById('route-overlay'),
      routeTitle: document.getElementById('route-title'),
      routeStory: document.getElementById('route-story'),
      routeCards: document.getElementById('route-cards'),
      routeBackBtn: document.getElementById('route-back-btn'),

      bestiaryOverlay: document.getElementById('bestiary-overlay'),
      bestiaryKnownBadge: document.getElementById('bestiary-known-badge'),
      bestiaryCloseBtn: document.getElementById('bestiary-close-btn'),
      bestiaryGrid: document.getElementById('bestiary-grid'),
      bestiaryDetail: document.getElementById('bestiary-detail'),

      villageOverlay: document.getElementById('village-overlay'),
      villageBox: document.getElementById('village-box'),
      villageBg: document.getElementById('village-bg'),
      villageTitle: document.getElementById('village-title'),
      villageSubtitle: document.querySelector('.village-subtitle'),
      villageCoins: document.getElementById('village-coins'),
      villageBreakdown: document.getElementById('village-breakdown'),
      villageUnlockBanner: document.getElementById('village-unlock-banner'),
      villageSummary: document.getElementById('village-summary'),
      npcPortraitInn: document.getElementById('npc-portrait-inn'),
      npcPortraitSmith: document.getElementById('npc-portrait-smith'),
      npcPortraitHerbalist: document.getElementById('npc-portrait-herbalist'),
      villageItemsInn: document.getElementById('village-items-inn'),
      villageItemsSmith: document.getElementById('village-items-smith'),
      villageItemsHerbalist: document.getElementById('village-items-herbalist'),
      villageLeaveBtn: document.getElementById('village-leave-btn'),
      villageLeaveConfirm: document.getElementById('village-leave-confirm'),
      villageLeaveConfirmYes: document.getElementById('village-leave-confirm-yes'),
      villageLeaveConfirmNo: document.getElementById('village-leave-confirm-no'),

      helpOverlay: document.getElementById('help-overlay'),
      helpCloseBtn: document.getElementById('help-close-btn'),
      helpHintsBtn: document.getElementById('help-hints-btn'),
      helpEffectsBtn: document.getElementById('help-effects-btn'),
      helpMotionBtn: document.getElementById('help-motion-btn'),
      helpBestiaryBtn: document.getElementById('help-bestiary-btn'),
      helpTab0: document.getElementById('help-tab-0'),
      helpTab1: document.getElementById('help-tab-1'),
      helpTab2: document.getElementById('help-tab-2'),
      helpPage0: document.getElementById('help-page-0'),
      helpPage1: document.getElementById('help-page-1'),
      helpPage2: document.getElementById('help-page-2'),

      tutorialPanel: document.getElementById('tutorial-panel'),
      tutProgress: document.getElementById('tut-progress'),
      tutKeycaps: document.getElementById('tut-keycaps'),
      tutInstruction: document.getElementById('tut-instruction'),
      tutExtraHint: document.getElementById('tut-extra-hint'),
      tutSkipBtn: document.getElementById('tut-skip-btn'),
      tutSkipConfirm: document.getElementById('tut-skip-confirm'),
      tutSkipYesBtn: document.getElementById('tut-skip-yes-btn'),
      tutSkipNoBtn: document.getElementById('tut-skip-no-btn'),

      tutorialCompleteOverlay: document.getElementById('tutorial-complete-overlay'),
      tutBeginGameBtn: document.getElementById('tut-begin-game-btn'),
      tutBackTitleBtn: document.getElementById('tut-back-title-btn'),

      endOverlay: document.getElementById('end-overlay'),
      endBanner: document.getElementById('end-banner'),
      endArt: document.getElementById('end-art'),
      endFlavor: document.getElementById('end-flavor'),
      endTipBox: document.getElementById('end-tip-box'),
      endTipText: document.getElementById('end-tip-text'),
      endStats: document.getElementById('end-stats'),
      endMerit: document.getElementById('end-merit'),
      meritEarnedText: document.getElementById('merit-earned-text'),
      meritBreakdownText: document.getElementById('merit-breakdown-text'),
      meritBarWrap: document.getElementById('merit-bar-wrap'),
      meritBarFill: document.getElementById('merit-bar-fill'),
      meritNextText: document.getElementById('merit-next-text'),
      meritCompleteText: document.getElementById('merit-complete-text'),
      meritUnlocksList: document.getElementById('merit-unlocks-list'),
      endBest: document.getElementById('end-best'),
      endRestartBtn: document.getElementById('end-restart-btn'),
      endTryEasyBtn: document.getElementById('end-try-easy-btn'),
      endTutorialBtn: document.getElementById('end-tutorial-btn'),
      endTitleBtn: document.getElementById('end-title-btn'),
      endRetryBtn: document.getElementById('end-retry-btn'),
      endCheckpointHint: document.getElementById('end-checkpoint-hint'),
      checkpointBtn: document.getElementById('title-checkpoint-btn'),
      scoresOverlay: document.getElementById('scores-overlay'),
      scoresTable: document.getElementById('scores-table'),
      scoresRule: document.getElementById('scores-rule'),
      scoresName: document.getElementById('scores-name-input'),

      cutsceneOverlay: document.getElementById('cutscene-overlay'),
      cutscenePortrait: document.getElementById('cutscene-portrait'),
      cutsceneStage: document.getElementById('cutscene-stage'),
      cutsceneBeat: document.getElementById('cutscene-beat'),
      cutsceneSpeaker: document.getElementById('cutscene-speaker'),
      cutsceneText: document.getElementById('cutscene-text'),
      cutsceneHint: document.getElementById('cutscene-hint'),
      cutsceneNextBtn: document.getElementById('cutscene-next-btn'),
      cutsceneSkipBtn: document.getElementById('cutscene-skip-btn'),
      introStage: document.getElementById('intro-stage'),
      introTitle: document.getElementById('intro-title'),
      introPlace: document.getElementById('intro-place'),
      introDots: document.getElementById('intro-dots'),
      replayIntroBtn: document.getElementById('replay-intro-btn')
    };

    var currentLang = I18n.detectInitialLanguage();
    var showMinimap = NS.Storage.loadMinimapVisible();
    var selectedDifficulty = NS.Storage.loadDifficulty();
    var selectedKit = NS.Progress
      ? NS.Progress.resolveStartingKit(NS.Storage.loadSelectedKit(), NS.Storage.loadUnlocks()).id
      : 'prisoner';
    var lockedKitHintId = null;
    var hintsEnabled = NS.Storage.loadHintsEnabled();
    var checkpointsOn = NS.Records.loadCheckpointsOn();
    var scoresOpen = false;
    var scoresBoard = 'single';
    var lastScore = null; // table line of the run that just ended
    var retryReady = false;
    var cursesJustUnlocked = false;
    var houseJustUnlocked = false;
    // What a marked blow of the Counting House is called above the map (office.js, bailiff.js)
    var HOUSE_PILLS = {
      press_slam: 'hud.pill_stamp_warn', stamp_slam: 'hud.pill_stamp_warn', wax_splash: 'hud.pill_wax_warn',
      candle_toss: 'hud.pill_candle_warn', subpoena_side: 'hud.pill_subpoena_warn'
    };
    var previewSeed = generateRandomSeedLabel();
    var state = null;
    var helpOpen = false;
    var helpTab = 0;
    var bestiaryOpen = false;
    var bestiarySelectedIdx = 0;
    var runRecorded = false;
    var lastSavedBest = null;
    var lastMeritSummary = null;
    var lastEarlyDeaths = 0;
    var villageDelayTimer = null;
    var villageTransitionPending = false;
    var leaveConfirmOpen = false;
    var pendingNewSeed = null;
    var pendingTitleSeed = null;
    var titleStep = 'front'; // 'setup' while a new hunt is being prepared
    var setupOpenedAt = 0;
    var tutSkipConfirmOpen = false;
    var walkOn = null; // the walk under way on a computer
    var walkAsk = null; // the tile waiting for its second click
    var walkNoteTimer = null;
    var walkStoppedByPress = false;

    function nowMs() {
      return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    }
    var activeCutscene = null;
    var cutsceneOpenedAt = 0;
    var shownIntroScene = '';
    var cutsceneSwapTimer = null;
    var lastCutscenePortrait = '';

    var soundSettings = NS.Storage.loadSound();
    var isPhoneDevice = !!(NS.Phone && NS.Phone.isPhone && NS.Phone.isPhone());
    var visualSettings = NS.Storage.loadVisuals(isPhoneDevice);
    var musicSlider = document.getElementById('sound-music');
    var fxSlider = document.getElementById('sound-fx');
    var volumeBars = [document.getElementById('volume-top'), document.getElementById('volume-title')];

    var osMotionQuery = null; // live, so it is made only once
    function prefersReducedMotion() {
      if (visualSettings && visualSettings.reducedMotion) return true;
      try {
        if (!osMotionQuery && typeof window !== 'undefined' && window.matchMedia) {
          osMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        }
        return !!(osMotionQuery && osMotionQuery.matches);
      } catch (err) {
        return false;
      }
    }

    function applyVisualSettings() {
      if (renderer.setVisuals) renderer.setVisuals(visualSettings);
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.classList.toggle('reduced-motion', prefersReducedMotion());
      }
    }
    applyVisualSettings();
    try {
      if (typeof window !== 'undefined' && window.matchMedia) {
        var motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (motionMq && motionMq.addEventListener) {
          motionMq.addEventListener('change', function () {
            applyVisualSettings();
            updateSettingsUI();
          });
        }
      }
    } catch (err) {
      // Ignore matchMedia listener issues
    }

    function cancelVillageDelay() {
      if (villageDelayTimer !== null) {
        clearTimeout(villageDelayTimer);
        villageDelayTimer = null;
      }
      villageTransitionPending = false;
    }

    function applyOptionalVillageArt() {
      if (!NS.Sprites || !NS.Sprites.getSpriteUrl) return;
      var bgUrl = NS.Sprites.getSpriteUrl('village');
      if (els.villageBg) {
        if (bgUrl) {
          var bgImg = new Image();
          bgImg.onload = function () {
            if (bgImg.naturalWidth > 0) {
              els.villageBg.style.backgroundImage = 'url("' + bgUrl + '")';
            }
          };
          bgImg.onerror = function () {
            els.villageBg.style.backgroundImage = '';
          };
          bgImg.src = bgUrl;
        } else {
          els.villageBg.style.backgroundImage = '';
        }
      }

      var portraits = [
        [els.npcPortraitInn, 'npc_inn'],
        [els.npcPortraitSmith, 'npc_smith'],
        [els.npcPortraitHerbalist, 'npc_herbalist']
      ];
      for (var i = 0; i < portraits.length; i++) {
        var imgEl = portraits[i][0];
        var spriteName = portraits[i][1];
        if (!imgEl) continue;
        var pUrl = NS.Sprites.getSpriteUrl(spriteName);
        if (!pUrl) {
          imgEl.classList.add('hidden');
          continue;
        }
        (function (el, url) {
          el.onload = function () {
            if (el.naturalWidth > 0) {
              el.classList.remove('hidden');
            } else {
              el.classList.add('hidden');
            }
          };
          el.onerror = function () {
            el.classList.add('hidden');
          };
          el.src = url;
        })(imgEl, pUrl);
      }
    }

    function updateTitleSaveUI() {
      var summary = NS.Save ? NS.Save.getSaveSummary() : null;
      if (els.continueWrap && els.continueMeta) {
        if (summary) {
          var metaKey = summary.difficulty === 'easy' ? 'title.continue_meta_easy' : 'title.continue_meta';
          els.continueMeta.textContent = t(metaKey, {
            floor: summary.floor,
            level: summary.level,
            seed: summary.seed
          });
          els.continueWrap.classList.remove('hidden');
        } else {
          els.continueWrap.classList.add('hidden');
        }
      }
      if (!summary && els.overwriteConfirm) {
        els.overwriteConfirm.classList.add('hidden');
        pendingNewSeed = null;
      } else if (summary && els.overwriteConfirm && !els.overwriteConfirm.classList.contains('hidden')) {
        els.overwriteMsg.textContent = t('title.overwrite_prompt', {
          floor: summary.floor,
          level: summary.level,
          seed: summary.seed
        });
      }
    }

    function updateSettingsUI() {
      var isEasy = selectedDifficulty === 'easy';
      if (els.tutorialBtn) {
        var isNew = !NS.Storage.loadTutorialDone();
        els.tutorialBtn.textContent = t(isNew ? 'title.tutorial_btn_new' : 'title.tutorial_btn');
        els.tutorialBtn.classList.toggle('tut-recommended', isNew);
      }
      if (els.diffNormalBtn) {
        els.diffNormalBtn.classList.toggle('active', !isEasy);
        els.diffNormalBtn.setAttribute('aria-pressed', !isEasy ? 'true' : 'false');
      }
      if (els.diffEasyBtn) {
        els.diffEasyBtn.classList.toggle('active', isEasy);
        els.diffEasyBtn.setAttribute('aria-pressed', isEasy ? 'true' : 'false');
      }
      if (els.diffDesc) {
        els.diffDesc.textContent =
          t(isEasy ? 'title.diff_easy_desc' : 'title.diff_normal_desc') +
          (checkpointsOn ? ' ' + t('title.checkpoint_desc') : '');
      }
      els.checkpointBtn.textContent = t(checkpointsOn ? 'title.hints_on' : 'title.hints_off');
      els.checkpointBtn.classList.toggle('active', checkpointsOn);
      els.checkpointBtn.setAttribute('aria-pressed', checkpointsOn ? 'true' : 'false');
      var hintBtns = [els.titleHintsBtn, els.helpHintsBtn];
      for (var i = 0; i < hintBtns.length; i++) {
        var b = hintBtns[i];
        if (!b) continue;
        b.textContent = t(hintsEnabled ? 'title.hints_on' : 'title.hints_off');
        b.classList.toggle('active', hintsEnabled);
        b.setAttribute('aria-pressed', hintsEnabled ? 'true' : 'false');
      }
      var effBtns = [els.titleEffectsBtn, els.helpEffectsBtn];
      var effOn = visualSettings.mode !== 'off';
      for (var ei = 0; ei < effBtns.length; ei++) {
        var eb = effBtns[ei];
        if (!eb) continue;
        eb.textContent = t('title.effects_' + visualSettings.mode);
        eb.classList.toggle('active', effOn);
        eb.setAttribute('aria-pressed', effOn ? 'true' : 'false');
      }
      var motBtns = [els.titleMotionBtn, els.helpMotionBtn];
      var motOn = prefersReducedMotion();
      for (var mi = 0; mi < motBtns.length; mi++) {
        var mb = motBtns[mi];
        if (!mb) continue;
        mb.textContent = t(motOn ? 'title.hints_on' : 'title.hints_off');
        mb.classList.toggle('active', motOn);
        mb.setAttribute('aria-pressed', motOn ? 'true' : 'false');
      }
    }

    function updateSoundUI() {
      ['sound-toggle-top', 'sound-toggle-title'].forEach(function (id) {
        var b = document.getElementById(id);
        if (!b) return;
        b.textContent = t(soundSettings.on ? 'ui.sound_on' : 'ui.sound_off');
        b.setAttribute('aria-pressed', soundSettings.on ? 'true' : 'false');
      });
      volumeBars.forEach(function (bar) {
        if (!bar) return;
        // The bar drops to zero while sound is off
        bar.value = soundSettings.on ? soundSettings.volume : 0;
      });
      if (musicSlider) musicSlider.value = soundSettings.music;
      if (fxSlider) fxSlider.value = soundSettings.fx;
    }

    function changeSound(patch) {
      for (var k in patch) soundSettings[k] = patch[k];
      NS.Storage.saveSound(soundSettings);
      NS.Sound.setSettings(soundSettings);
      NS.Sound.unlock();
      updateSoundUI();
    }

    function toggleSound() {
      // Switching on from a zeroed bar must be audible
      changeSound({ on: !soundSettings.on, volume: soundSettings.volume || 50 });
    }

    function setDifficultyChoice(diff) {
      selectedDifficulty = diff === 'easy' ? 'easy' : 'normal';
      NS.Storage.saveDifficulty(selectedDifficulty);
      updateSettingsUI();
      updateCurseUI();
    }

    function toggleHintsSetting() {
      hintsEnabled = !hintsEnabled;
      NS.Storage.saveHintsEnabled(hintsEnabled);
      updateSettingsUI();
      if (state) updateHud();
    }

    function cycleVisualEffects() {
      var next = NS.Visuals && NS.Visuals.nextMode
        ? NS.Visuals.nextMode(visualSettings.mode)
        : (visualSettings.mode === 'full' ? 'light' : visualSettings.mode === 'light' ? 'off' : 'full');
      visualSettings = { mode: next, reducedMotion: visualSettings.reducedMotion };
      NS.Storage.saveVisuals(visualSettings);
      applyVisualSettings();
      updateSettingsUI();
    }

    function toggleReducedMotionSetting() {
      visualSettings = { mode: visualSettings.mode, reducedMotion: !visualSettings.reducedMotion };
      NS.Storage.saveVisuals(visualSettings);
      applyVisualSettings();
      updateSettingsUI();
    }

    function t(key, params) {
      return I18n.t(currentLang, key, params);
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function updateKitUI() {
      if (!NS.Progress || !els.kitButtons) return;
      var unlocks = NS.Storage.loadUnlocks();
      var resolved = NS.Progress.resolveStartingKit(selectedKit, unlocks);
      selectedKit = resolved.id;

      var html = '';
      for (var i = 0; i < NS.Progress.KITS.length; i++) {
        var kit = NS.Progress.KITS[i];
        var unlocked = NS.Progress.isKitUnlocked(kit.id, unlocks);
        var isActive = unlocked && kit.id === selectedKit;
        var cls = 'btn kit-btn' + (isActive ? ' active' : '') + (unlocked ? '' : ' kit-locked');
        html +=
          '<button class="' +
          cls +
          '" type="button" data-kit-id="' +
          escapeHtml(kit.id) +
          '" aria-pressed="' +
          (isActive ? 'true' : 'false') +
          '"' +
          (unlocked ? '' : ' aria-disabled="true"') +
          '>' +
          (unlocked ? '' : '<span class="kit-lock-icon" aria-hidden="true">🔒</span>') +
          '<span>' +
          escapeHtml(t('kit.' + kit.id + '.name')) +
          '</span></button>';
      }
      els.kitButtons.innerHTML = html;

      if (els.kitDesc) {
        if (lockedKitHintId && !NS.Progress.isKitUnlocked(lockedKitHintId, unlocks)) {
          var entry = NS.Progress.getTrackEntryForKit(lockedKitHintId);
          var meritRec = NS.Storage.loadMerit();
          if (entry && entry.firstRunUnlock) {
            els.kitDesc.textContent = t('title.kit_locked_first');
          } else if (entry) {
            els.kitDesc.textContent = t('title.kit_locked_merit', {
              current: meritRec.merit,
              target: entry.threshold
            });
          } else {
            els.kitDesc.textContent = t('kit.' + selectedKit + '.desc') + ' ' + t('kit.' + selectedKit + '.story');
          }
          els.kitDesc.classList.add('kit-desc-locked');
        } else {
          lockedKitHintId = null;
          els.kitDesc.textContent = t('kit.' + selectedKit + '.desc') + ' ' + t('kit.' + selectedKit + '.story');
          els.kitDesc.classList.remove('kit-desc-locked');
        }
      }
      // A locked class keeps its story for when it is earned
      if (els.replayIntroBtn) els.replayIntroBtn.classList.toggle('hidden', !!lockedKitHintId);
      if (els.kitPortrait) {
        var look = NS.Sprites.getHunterLook(lockedKitHintId || selectedKit);
        els.kitPortrait.src = 'assets/sprites/portrait_' + look + '.webp';
        els.kitPortrait.classList.toggle('kit-portrait-locked', !!lockedKitHintId);
      }
      if (els.kitSkill) {
        // A locked class still shows what its skill would do
        var kitSkill = NS.Skills.SKILLS[lockedKitHintId || selectedKit];
        var skillId = kitSkill.id;
        els.kitSkill.textContent = t('title.kit_skill', {
          name: t('skill.' + skillId + '.name'),
          desc: t('skill.' + skillId + '.desc', { cost: kitSkill.cost || 7 })
        });
      }
      if (els.kitPassive) {
        var passiveId = NS.Passives.getPassive(lockedKitHintId || selectedKit).id;
        els.kitPassive.textContent = t('title.kit_passive', {
          name: t('passive.' + passiveId + '.name'),
          desc: t('passive.' + passiveId + '.desc')
        });
      }
    }

    // Curses only count once they are unlocked, whatever is stored
    function getChosenCurses() {
      return NS.Curses.isUnlocked() ? NS.Curses.loadSelectedCurses() : [];
    }

    function percentOver(multiplier) {
      return Math.round((multiplier - 1) * 100);
    }

    function kitNarrativeId(kitId) {
      return kitId === 'swordsman' || kitId === 'firekeeper' || kitId === 'crossbowman' ? kitId : 'prisoner';
    }

    function updateCurseUI() {
      var open = NS.Curses.isUnlocked();
      var chosen = getChosenCurses();
      els.curseButtons.classList.toggle('hidden', !open);
      els.curseBonus.classList.toggle('active', chosen.length > 0);
      if (!open) {
        els.curseBonus.textContent = '🔒 ' + t('title.curses_locked');
        return;
      }
      els.curseBonus.textContent = chosen.length
        ? selectedDifficulty === 'easy'
          ? t('title.curses_bonus_easy', {
              merit: percentOver(NS.Curses.getMeritMultiplier({ curses: chosen }))
            })
          : t('title.curses_bonus', {
              score: percentOver(NS.Curses.getScoreMultiplier({ curses: chosen, difficulty: selectedDifficulty })),
              merit: percentOver(NS.Curses.getMeritMultiplier({ curses: chosen }))
            })
        : t('title.curses_none');
      els.curseButtons.innerHTML = NS.Curses.CURSES.map(function (c) {
        var on = chosen.indexOf(c.id) !== -1;
        var tip = t('curse.' + c.id + '.omen') + '\n' + t('curse.' + c.id + '.desc');
        return (
          '<button class="btn kit-btn curse-btn' + (on ? ' active' : '') + '" type="button" data-curse-id="' + c.id +
          '" aria-pressed="' + on + '" title="' + escapeHtml(tip) + '">' +
          escapeHtml(t('curse.' + c.id + '.name')) + '</button>'
        );
      }).join('');
    }

    function toggleCurse(id) {
      var chosen = getChosenCurses();
      var next = chosen.filter(function (c) {
        return c !== id;
      });
      if (next.length === chosen.length) next.push(id);
      NS.Curses.saveSelectedCurses(next);
      updateCurseUI();
      var btn = els.curseButtons.querySelector('[data-curse-id="' + id + '"]');
      if (btn) btn.focus();
    }

    function selectKitChoice(kitId) {
      if (!NS.Progress) return;
      var unlocks = NS.Storage.loadUnlocks();
      if (!NS.Progress.isKitUnlocked(kitId, unlocks)) {
        lockedKitHintId = kitId;
        updateKitUI();
        return;
      }
      lockedKitHintId = null;
      selectedKit = kitId;
      NS.Storage.saveSelectedKit(selectedKit);
      updateKitUI();
    }

    function syncBestiary(curState, events) {
      if (!NS.Bestiary || !curState || curState.isTutorial) return;
      NS.Bestiary.syncTurnToStorage(curState, events || []);
    }

    function renderBestiary() {
      if (!NS.Bestiary || !els.bestiaryGrid || !els.bestiaryDetail) return;
      var data = NS.Storage.loadBestiary();
      var order = NS.Bestiary.ORDER;
      if (bestiarySelectedIdx < 0 || bestiarySelectedIdx >= order.length) {
        bestiarySelectedIdx = 0;
      }

      if (els.bestiaryKnownBadge) {
        els.bestiaryKnownBadge.textContent = t('bestiary.known_count', {
          known: NS.Bestiary.countKnown(data),
          total: NS.Bestiary.TOTAL
        });
      }

      var gridHtml = '';
      for (var i = 0; i < order.length; i++) {
        var kind = order[i];
        var det = NS.Bestiary.getMonsterDetails(data, kind);
        var unseen = det.level === 0;
        var isSel = i === bestiarySelectedIdx;
        var sprUrl = NS.Sprites && NS.Sprites.getSpriteUrl ? NS.Sprites.getSpriteUrl(kind) : null;
        var artHtml = sprUrl
          ? '<img class="bestiary-sprite' +
            (unseen ? ' bestiary-silhouette' : '') +
            '" src="' +
            escapeHtml(sprUrl) +
            '" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'inline\';" />' +
            '<span class="bestiary-glyph' +
            (unseen ? ' bestiary-silhouette-glyph' : '') +
            '" style="display:none">' +
            escapeHtml(det.glyph) +
            '</span>'
          : '<span class="bestiary-glyph' +
            (unseen ? ' bestiary-silhouette-glyph' : '') +
            '">' +
            escapeHtml(det.glyph) +
            '</span>';
        var label = unseen ? t('bestiary.unknown_name') : t('monster.' + kind + '.name');
        gridHtml +=
          '<button class="bestiary-cell' +
          (isSel ? ' selected' : '') +
          (unseen ? ' unseen' : '') +
          '" type="button" role="option" aria-selected="' +
          (isSel ? 'true' : 'false') +
          '" data-bestiary-idx="' +
          i +
          '">' +
          '<div class="bestiary-cell-art">' +
          artHtml +
          '</div>' +
          '<span class="bestiary-cell-name">' +
          escapeHtml(label) +
          '</span></button>';
      }
      els.bestiaryGrid.innerHTML = gridHtml;

      var selKind = order[bestiarySelectedIdx];
      var sel = NS.Bestiary.getMonsterDetails(data, selKind);
      var selUnseen = sel.level === 0;
      var selSprUrl = NS.Sprites && NS.Sprites.getSpriteUrl ? NS.Sprites.getSpriteUrl(selKind) : null;
      var selArtHtml = selSprUrl
        ? '<img class="bestiary-sprite' +
          (selUnseen ? ' bestiary-silhouette' : '') +
          '" src="' +
          escapeHtml(selSprUrl) +
          '" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'inline\';" />' +
          '<span class="bestiary-glyph' +
          (selUnseen ? ' bestiary-silhouette-glyph' : '') +
          '" style="display:none">' +
          escapeHtml(sel.glyph) +
          '</span>'
        : '<span class="bestiary-glyph' +
          (selUnseen ? ' bestiary-silhouette-glyph' : '') +
          '">' +
          escapeHtml(sel.glyph) +
          '</span>';

      var selName = selUnseen ? t('bestiary.unknown_name') : t('monster.' + selKind + '.name');
      var detailHtml =
        '<div class="bestiary-detail-top">' +
        '<div class="bestiary-detail-art">' +
        selArtHtml +
        '</div>' +
        '<div class="bestiary-detail-head">' +
        '<h2>' +
        escapeHtml(selName) +
        '</h2>' +
        '<div class="bestiary-detail-record">' +
        escapeHtml(t('bestiary.label_record')) +
        ': ' +
        escapeHtml(t('bestiary.record_val', { kills: sel.kills, deaths: sel.deaths })) +
        '</div>' +
        '</div></div>';

      if (sel.level === 0) {
        detailHtml += '<div class="bestiary-note">' + escapeHtml(t('bestiary.unseen_hint')) + '</div>';
      } else {
        var swordStr =
          selKind === 'smith'
            ? t('bestiary.sword_smith')
            : selKind === 'bounty' || selKind === 'captain'
              ? t('bestiary.sword_steel_human')
              : selKind === 'seal_bearer' || selKind === 'bailiff'
                ? t('bestiary.sword_wax')
              : sel.sword === 'silver'
                ? t('bestiary.sword_silver')
                : t('bestiary.sword_steel');
        detailHtml +=
          '<div class="bestiary-info-row">' +
          '<span class="bestiary-info-label">' +
          escapeHtml(t('bestiary.label_sword')) +
          '</span>' +
          '<span class="bestiary-info-val">' +
          escapeHtml(swordStr) +
          '</span></div>' +
          '<div class="bestiary-info-row">' +
          '<span class="bestiary-info-label">' +
          escapeHtml(t('bestiary.label_habitat')) +
          '</span>' +
          '<span class="bestiary-info-val">' +
          escapeHtml(t(sel.locKey)) +
          '</span></div>';

        if (sel.level >= 2) {
          detailHtml +=
            '<div class="bestiary-info-row">' +
            '<span class="bestiary-info-label">' +
            escapeHtml(t('bestiary.label_hp')) +
            '</span>' +
            '<span class="bestiary-info-val">' +
            escapeHtml(String(sel.hp)) +
            '</span></div>' +
            '<div class="bestiary-info-row">' +
            '<span class="bestiary-info-label">' +
            escapeHtml(t('bestiary.label_attacks')) +
            '</span>' +
            '<span class="bestiary-info-val">' +
            escapeHtml(t(sel.attackKey, sel.attackParams)) +
            '</span></div>' +
            '<div class="bestiary-lore">' +
            escapeHtml(t('bestiary.lore.' + selKind)) +
            '</div>' +
            '<div class="bestiary-tip-box"><strong>' +
            escapeHtml(t('bestiary.label_tip')) +
            ':</strong> ' +
            escapeHtml(t(sel.tipKey)) +
            '</div>';
        } else {
          detailHtml +=
            '<div class="bestiary-note">' + escapeHtml(t('bestiary.seen_more_hint')) + '</div>';
        }
      }

      els.bestiaryDetail.innerHTML = detailHtml;
    }

    function renderScores() {
      var list = NS.Records.loadScores()[scoresBoard];
      var tabs = els.scoresOverlay.querySelectorAll('[data-score-board]');
      for (var i = 0; i < tabs.length; i++) {
        var on = tabs[i].getAttribute('data-score-board') === scoresBoard;
        tabs[i].classList.toggle('active', on);
        tabs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      els.scoresRule.textContent =
        t('scores.rule', { floor: NS.Records.SCORE_CONFIG.perFloor, bonus: NS.Records.SCORE_CONFIG.turnBonusMax }) +
        ' ' + t('scores.curse_rule', { pct: percentOver(NS.Curses.getScoreMultiplier({ curses: ['blood_moon'] })) }) +
        ' ' + t('scores.local');
      if (list.length === 0) {
        els.scoresTable.innerHTML = '<div class="empty-note">' + escapeHtml(t('scores.empty')) + '</div>';
        return;
      }
      var head = ['rank', 'name', 'score', 'floor', 'turns', 'kit']
        .map(function (c) {
          return '<th>' + escapeHtml(t('scores.col_' + c)) + '</th>';
        })
        .join('');
      var rows = list
        .map(function (e, idx) {
          var tags = [];
          if (e.difficulty === 'easy') tags.push(t('scores.easy'));
          if (e.retries > 0) tags.push(t('scores.retries', { n: e.retries }));
          if (e.curses) tags.push(t('scores.curses', { n: e.curses.length }));
          var mine = lastScore && lastScore.board === scoresBoard && lastScore.id === e.id;
          var cells = [
            String(idx + 1),
            e.name || t('scores.name_placeholder'),
            e.score.toLocaleString('en-US'),
            e.victory ? t('scores.cleared_all') : t('scores.floor_val', { n: e.cleared }),
            String(e.turns),
            t('kit.' + (NS.Progress.getKitById(e.kit) ? e.kit : 'prisoner') + '.name') +
              (tags.length ? ' · ' + tags.join(' · ') : '')
          ];
          return (
            '<tr' + (mine ? ' class="score-mine"' : '') + '>' +
            cells
              .map(function (c) {
                return '<td>' + escapeHtml(c) + '</td>';
              })
              .join('') +
            '</tr>'
          );
        })
        .join('');
      els.scoresTable.innerHTML = '<table><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table>';
    }

    function openScores() {
      scoresOpen = true;
      scoresBoard = lastScore ? lastScore.board : 'single';
      els.scoresName.value = NS.Records.loadName();
      renderScores();
      els.scoresOverlay.classList.remove('hidden');
    }

    function closeScores() {
      scoresOpen = false;
      els.scoresOverlay.classList.add('hidden');
    }

    function openBestiary() {
      if (!els.bestiaryOverlay) return;
      bestiaryOpen = true;
      renderBestiary();
      els.bestiaryOverlay.classList.remove('hidden');
      var selBtn = els.bestiaryGrid ? els.bestiaryGrid.querySelector('.bestiary-cell.selected') : null;
      if (selBtn && typeof selBtn.focus === 'function') selBtn.focus();
    }

    function closeBestiary() {
      if (!els.bestiaryOverlay) return;
      bestiaryOpen = false;
      els.bestiaryOverlay.classList.add('hidden');
    }

    function moveBestiarySelection(dx, dy) {
      var cols = 4;
      var total = NS.Bestiary ? NS.Bestiary.TOTAL : 13;
      if (dx !== 0) {
        bestiarySelectedIdx = (bestiarySelectedIdx + dx + total) % total;
        renderBestiary();
        return;
      }
      var row = Math.floor(bestiarySelectedIdx / cols);
      var col = bestiarySelectedIdx % cols;
      var rows = Math.ceil(total / cols);
      var next = bestiarySelectedIdx;
      for (var step = 1; step <= rows; step++) {
        var nr = (row + dy * step + rows * 2) % rows;
        var cand = nr * cols + col;
        if (cand >= 0 && cand < total) {
          next = cand;
          break;
        }
      }
      bestiarySelectedIdx = next;
      renderBestiary();
    }

    function formatBestRun(best) {
      if (!best) return t('best.none');
      var tag = best.victory
        ? t('best.cleared')
        : t('best.fallen', { floor: best.floor || 1 });
      var hasCustomKit = !!(best.kit && best.kit !== 'prisoner' && NS.Progress && NS.Progress.getKitById(best.kit));
      var key = hasCustomKit
        ? best.difficulty === 'easy'
          ? 'best.line_easy_kit'
          : 'best.line_kit'
        : best.difficulty === 'easy'
          ? 'best.line_easy'
          : 'best.line';
      return t(key, {
        tag: tag,
        kit: hasCustomKit ? t('kit.' + best.kit + '.name') : '',
        kills: best.kills || 0,
        turns: best.turns || 0,
        seed: best.seed || '—'
      });
    }

    function updateLangToggleButtons() {
      var buttons = [els.langToggleTop, els.langToggleTitle];
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        if (!btn) continue;
        btn.setAttribute('aria-label', t('ui.lang_aria'));
        var koSpan = btn.querySelector('[data-lang-opt="ko"]');
        var enSpan = btn.querySelector('[data-lang-opt="en"]');
        if (koSpan) koSpan.classList.toggle('lang-active', currentLang === 'ko');
        if (enSpan) enSpan.classList.toggle('lang-active', currentLang === 'en');
      }
    }

    function applyStaticTranslations() {
      document.documentElement.lang = currentLang;
      document.title = t('page.title');

      var nodes = document.querySelectorAll('[data-i18n]');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].textContent = t(nodes[i].getAttribute('data-i18n'));
      }
      var placeholders = document.querySelectorAll('[data-i18n-placeholder]');
      for (var p = 0; p < placeholders.length; p++) {
        placeholders[p].setAttribute(
          'placeholder',
          t(placeholders[p].getAttribute('data-i18n-placeholder'))
        );
      }
      var titles = document.querySelectorAll('[data-i18n-title]');
      for (var ti = 0; ti < titles.length; ti++) {
        titles[ti].setAttribute('title', t(titles[ti].getAttribute('data-i18n-title')));
      }
      var arias = document.querySelectorAll('[data-i18n-aria]');
      for (var ai = 0; ai < arias.length; ai++) {
        arias[ai].setAttribute('aria-label', t(arias[ai].getAttribute('data-i18n-aria')));
      }

      if (els.brandSub) {
        els.brandSub.textContent = currentLang === 'ko' ? t('game.title_sub') : '';
        els.brandSub.classList.toggle('hidden', currentLang !== 'ko');
      }
      if (els.titleSub) {
        els.titleSub.textContent = t('game.title_sub');
      }
      if (!state) {
        els.headerRuin.textContent = t('ui.contract_pending');
        els.headerSeed.textContent = t('ui.seed_label', { seed: '—' });
      }
      updateLangToggleButtons();
      updateSettingsUI();
      updateSoundUI();
      updateKitUI();
      updateCurseUI();
    }

    function updateContractPreview(seedStr) {
      previewSeed = seedStr || generateRandomSeedLabel();
      var rng = NS.RNG.createRng(previewSeed);
      var rawContract = NS.Content.generateContract(rng);
      var contract = I18n.resolveContract(currentLang, rawContract);
      els.contractTitle.textContent = contract.title;
      els.contractSummary.textContent = contract.summary;
      els.contractMeta.innerHTML =
        '<span><strong>' +
        escapeHtml(t('title.employer')) +
        '</strong> ' +
        escapeHtml(contract.employer) +
        '</span>' +
        '<span><strong>' +
        escapeHtml(t('title.site')) +
        '</strong> ' +
        escapeHtml(contract.ruin) +
        '</span>' +
        '<span><strong>' +
        escapeHtml(t('title.quarry')) +
        '</strong> ' +
        escapeHtml(contract.bossName) +
        '</span>' +
        '<span><strong>' +
        escapeHtml(t('title.pay')) +
        '</strong> ' +
        escapeHtml(contract.reward) +
        '</span>' +
        '<span class="contract-gift"><strong>' +
        escapeHtml(t('title.gift')) +
        '</strong> ' +
        escapeHtml(
          NS.Content.REWARD_GIFTS[rawContract.rewardIndex]
            ? t('title.gift_when', { gift: t('contract.gift.' + rawContract.rewardIndex) })
            : t('contract.gift.' + rawContract.rewardIndex)
        ) +
        '</span>';
      els.contractBest.textContent = formatBestRun(NS.Storage.loadBestRun());
      // The setup step shows what a reroll or a typed seed changes
      els.setupContract.textContent = [
        contract.title,
        t('title.quarry') + ' ' + contract.bossName,
        t('title.pay') + ' ' + contract.reward,
        t('title.gift') + ' ' + t('contract.gift.' + rawContract.rewardIndex)
      ].join(' · ');
    }

    function renderEndScreen(animateMeritBar) {
      if (!state || (state.status !== 'dead' && state.status !== 'victory')) return;
      var isWin = state.status === 'victory';
      var isHouseWin = isWin && !!state.ending;
      var isForestWin = isWin && !isHouseWin && (state.victoryAreaId === 'ash_forest' || state.floor >= 10);
      var isMarshWin = isWin && !isForestWin && (state.victoryAreaId === 'drowned_marsh' || state.floor >= 6);
      var contract = I18n.resolveContract(currentLang, state.contract);

      els.endBanner.textContent = isHouseWin
        ? t('end.account_banner')
        : isForestWin
        ? t('end.victory_forest_banner')
        : isMarshWin
          ? t('end.victory_marsh_banner')
          : isWin
            ? t('end.victory_banner')
            : t('end.death_banner');
      els.endBanner.className = 'end-banner ' + (isWin ? 'end-win' : 'end-loss');
      if (els.endArt) els.endArt.classList.toggle('hidden', !isHouseWin);
      if (isHouseWin && els.endArt && !els.endArt.getAttribute('src')) els.endArt.src = 'assets/intros/end_account_closed.webp';
      var wonBelow = !isWin && NS.Office.hasWon(state);
      els.endFlavor.classList.toggle('end-story', isHouseWin);
      els.endFlavor.textContent = isHouseWin
        ? [t('end.account_' + state.ending), t('end.account_flavor'), t('end.account_kit.' + kitNarrativeId(state.kit))]
            .concat(NS.Bailiff.getEpilogues(state).map(function (id) { return t('end.account_hook.' + id); })).join('\n')
        : wonBelow
          ? t('end.house_death_flavor')
        : isForestWin
        ? t('end.victory_forest_flavor') + ' ' + t('end.victory_forest_kit.' + kitNarrativeId(state.kit))
        : isMarshWin
          ? t('end.victory_marsh_flavor')
          : isWin
            ? t('end.victory_flavor', {
                boss: contract.bossName,
                employer: contract.employer,
                reward: contract.reward
              })
            : t(state.floor > 5 ? 'end.death_flavor_far' : 'end.death_flavor', { ruin: contract.ruin });

      var causeText = I18n.resolveCauseOfDeath(
        currentLang,
        state.causeOfDeathInfo,
        state.causeOfDeath
      );
      var payout = state.victoryPayout || null;
      var payoutRow =
        isWin && payout
          ? '<div class="end-row end-row-full"><span>' +
            escapeHtml(t('end.boss_payout')) +
            '</span><strong>' +
            escapeHtml(
              t('end.boss_payout_val', {
                base: payout.baseCoins || 60,
                kills: payout.killCoins || 0,
                total: payout.totalEarned || 0
              })
            ) +
            '</strong></div>' +
            (payout.peltCoins
              ? '<div class="end-row end-row-full"><span>' + escapeHtml(t('end.pelts')) + '</span><strong>' + escapeHtml(t('end.coins_val', { coins: payout.peltCoins })) + '</strong></div>'
              : '') +
            (payout.earnedUnlockId
              ? '<div class="end-row end-row-full"><span>' +
                escapeHtml(t('end.unlock_earned')) +
                '</span><strong>' +
                escapeHtml(
                  t('end.unlock_earned_val', {
                    name: t('shop.' + payout.earnedUnlockId + '.name'),
                    summary: t('shop.' + payout.earnedUnlockId + '.effect')
                  })
                ) +
                '</strong></div>'
              : '')
          : '';
      var causeRow = isWin
        ? payoutRow +
          (payout
            ? ''
            : '<div class="end-row end-row-full"><span>' +
              escapeHtml(t('end.pay')) +
              '</span><strong>' +
              escapeHtml(contract.reward) +
              '</strong></div>') +
          '<div class="end-row"><span>' +
          escapeHtml(t('end.coins_left')) +
          '</span><strong>' +
          escapeHtml(t('end.coins_val', { coins: state.player.coins || 0 })) +
          '</strong></div>'
        : '<div class="end-row end-row-full"><span>' +
          escapeHtml(t('end.cause')) +
          '</span><strong>' +
          escapeHtml(causeText) +
          '</strong></div>';

      var maxFloorDisplay = NS.Content.getMaxFloor(NS.Engine.getAreas(state));
      var diffLabel = state.difficulty === 'easy' ? t('end.diff_easy') : t('end.diff_normal');
      var kitRow =
        state.kit && state.kit !== 'prisoner'
          ? '<div class="end-row"><span>' +
            escapeHtml(t('end.kit')) +
            '</span><strong>' +
            escapeHtml(t('kit.' + state.kit + '.name')) +
            '</strong></div>'
          : '';
      var runCurses = NS.Curses.getActiveCurses(state);
      var curseText = runCurses
        .map(function (id) {
          return t('curse.' + id + '.name');
        })
        .concat(cursesJustUnlocked ? [t('end.curses_unlocked')] : [])
        .join(' · ');
      var houseRow = houseJustUnlocked
        ? '<div class="end-row end-row-full"><strong>' + escapeHtml(t('end.house_unlocked')) + '</strong></div>'
        : '';
      var curseRow = curseText
        ? '<div class="end-row end-row-full"><span>' + escapeHtml(t('end.curses')) + '</span><strong>' + escapeHtml(curseText) + '</strong></div>'
        : '';
      var takenRoutes = NS.Route ? NS.Route.getTakenRoutes(state) : [];
      var routesRow =
        takenRoutes.length > 0
          ? '<div class="end-row end-row-full"><span>' +
            escapeHtml(t('end.roads_taken')) +
            '</span><strong>' +
            escapeHtml(
              takenRoutes
                .map(function (r) {
                  return t(r.nameKey);
                })
                .join(' · ')
            ) +
            '</strong></div>'
          : '';
      var scoreRow = '';
      if (lastScore) {
        var scoreText = lastScore.score > 0
          ? t('end.score_val', {
              score: lastScore.score.toLocaleString('en-US'),
              cleared: state.scoreMark.cleared,
              turns: state.scoreMark.turns
            }) + (lastScore.rank > 0 ? ' · ' + t('end.score_rank', { rank: lastScore.rank }) : '')
          : t('end.score_none');
        scoreRow =
          '<div class="end-row end-row-full end-score"><span>' + escapeHtml(t('end.score')) +
          '</span><strong>' + escapeHtml(scoreText) + '</strong></div>';
      }
      els.endStats.innerHTML =
        scoreRow +
        '<div class="end-row"><span>' +
        escapeHtml(t('end.difficulty')) +
        '</span><strong>' +
        escapeHtml(diffLabel) +
        '</strong></div>' +
        '<div class="end-row"><span>' +
        escapeHtml(t('end.seed')) +
        '</span><strong>' +
        escapeHtml(state.seed) +
        '</strong></div>' +
        '<div class="end-row"><span>' +
        escapeHtml(t('end.floor_reached')) +
        '</span><strong>' +
        state.floor +
        ' / ' +
        maxFloorDisplay +
        '</strong></div>' +
        '<div class="end-row"><span>' +
        escapeHtml(t('end.kills')) +
        '</span><strong>' +
        state.kills +
        '</strong></div>' +
        '<div class="end-row"><span>' +
        escapeHtml(t('end.turns')) +
        '</span><strong>' +
        state.turns +
        '</strong></div>' +
        kitRow +
        curseRow +
        houseRow +
        routesRow +
        causeRow;

      if (els.endTipBox && els.endTipText) {
        if (!isWin && NS.Hints && NS.Hints.pickDeathTip) {
          var tip = NS.Hints.pickDeathTip(state);
          els.endTipText.textContent = NS.Hints.formatDeathTip(currentLang, tip);
          els.endTipBox.classList.remove('hidden');
        } else {
          els.endTipBox.classList.add('hidden');
        }
      }

      if (els.endMerit && lastMeritSummary) {
        var ms = lastMeritSummary;
        els.meritEarnedText.textContent = t('end.merit_earned', { total: ms.earned });
        els.meritBreakdownText.textContent = t('end.merit_breakdown', {
          floors: ms.breakdown.floorPoints,
          kills: ms.breakdown.killPoints,
          bosses: ms.breakdown.bossPoints
        });
        if (ms.breakdown.cursePoints > 0) {
          els.meritBreakdownText.textContent += t('end.merit_curses', { points: ms.breakdown.cursePoints });
        }

        if (ms.alreadyPaid > 0) {
          els.meritBreakdownText.textContent = t('end.merit_retry', { earned: ms.earned, paid: ms.alreadyPaid });
        }

        if (ms.progress.complete) {
          els.meritBarWrap.classList.add('hidden');
          els.meritCompleteText.textContent = t('end.merit_complete');
          els.meritCompleteText.classList.remove('hidden');
        } else {
          els.meritCompleteText.classList.add('hidden');
          els.meritBarWrap.classList.remove('hidden');
          var nextId = ms.progress.nextEntry.id;
          els.meritNextText.textContent = t('end.merit_next', {
            name: t('unlock.' + nextId + '.name'),
            missing: ms.progress.missing
          });
          var shouldAnim = animateMeritBar !== false && !prefersReducedMotion();
          if (shouldAnim) {
            els.meritBarFill.style.transition = 'none';
            els.meritBarFill.style.width = ms.barFromPct.toFixed(1) + '%';
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                if (!els.meritBarFill) return;
                els.meritBarFill.style.transition = 'width 0.55s ease-out';
                els.meritBarFill.style.width = ms.barToPct.toFixed(1) + '%';
              });
            });
          } else {
            els.meritBarFill.style.transition = 'none';
            els.meritBarFill.style.width = ms.barToPct.toFixed(1) + '%';
          }
        }

        if (ms.newUnlocks && ms.newUnlocks.length > 0) {
          var uHtml = '';
          for (var ui = 0; ui < ms.newUnlocks.length; ui++) {
            var uId = ms.newUnlocks[ui].id;
            uHtml +=
              '<div class="merit-unlock-item">' +
              escapeHtml(
                t('end.merit_unlocked', {
                  name: t('unlock.' + uId + '.name'),
                  desc: t('unlock.' + uId + '.desc')
                })
              ) +
              '</div>';
          }
          els.meritUnlocksList.innerHTML = uHtml;
          els.meritUnlocksList.classList.remove('hidden');
        } else {
          els.meritUnlocksList.innerHTML = '';
          els.meritUnlocksList.classList.add('hidden');
        }

        els.endMerit.classList.remove('hidden');
      } else if (els.endMerit) {
        els.endMerit.classList.add('hidden');
      }

      if (els.endTryEasyBtn) {
        var offerEasy = !isWin && state.difficulty !== 'easy' && lastEarlyDeaths >= 2;
        els.endTryEasyBtn.classList.toggle('hidden', !offerEasy);
      }
      if (els.endTutorialBtn) {
        // People who played before the tutorial existed and still die early
        var offerTutorial = !isWin && state.floor <= 2 && !NS.Storage.loadTutorialDone();
        els.endTutorialBtn.classList.toggle('hidden', !offerTutorial);
      }

      els.endRetryBtn.classList.toggle('hidden', !retryReady);
      els.endRestartBtn.textContent = t(retryReady ? 'end.restart_plain' : 'end.restart');
      els.endRestartBtn.classList.toggle('btn-primary', !retryReady);
      els.endCheckpointHint.classList.toggle('hidden', isWin || !!state.checkpoints || state.floor < 6);

      var bestLine = formatBestRun(lastSavedBest ? lastSavedBest.best : NS.Storage.loadBestRun());
      els.endBest.textContent =
        lastSavedBest && lastSavedBest.isNewBest
          ? t('best.new_record', { line: bestLine })
          : bestLine;
      els.endOverlay.classList.remove('hidden');
    }

    // One rumor about the last run under one keeper, and the village's own story line
    function renderVillageHeard() {
      var data = NS.VillageHeard.load();
      var rumor = NS.VillageHeard.rumor(data);
      NS.VillageHeard.SPEAKERS.forEach(function (who) {
        var el = document.getElementById('village-heard-' + who);
        if (!el) return;
        var mine = !!rumor && rumor.who === who;
        el.textContent = mine ? t('heard.line', { line: t(rumor.key) }) : '';
        el.classList.toggle('hidden', !mine);
      });
      var storyEl = document.getElementById('village-story');
      if (!storyEl) return;
      var key = NS.VillageHeard.storyKey(data);
      storyEl.textContent = key ? t(key) : '';
      storyEl.classList.toggle('hidden', !key);
    }

    function renderVillageScreen() {
      if (!state || state.status !== 'village' || !els.villageOverlay) return;
      var p = state.player;
      var contract = I18n.resolveContract(currentLang, state.contract);
      var vInfo = state.village || { areaIndex: 0, contractCoins: 0, killCoins: 0, totalEarned: 0 };
      var isSecondVillage = (vInfo.areaIndex || 0) >= 1;

      els.villageTitle.textContent = isSecondVillage
        ? t('village.far_landing_title')
        : contract.village;
      if (els.villageSubtitle) {
        if (isSecondVillage) {
          els.villageSubtitle.textContent = t('village.far_landing_subtitle');
        } else {
          var giftIdx =
            state.contract && typeof state.contract.rewardIndex === 'number' &&
            state.contract.rewardIndex >= 0 && state.contract.rewardIndex < NS.Content.REWARD_GIFTS.length
              ? state.contract.rewardIndex
              : 3;
          els.villageSubtitle.textContent =
            t('village.subtitle') + ' ' + t('village.gift_note.' + giftIdx, { employer: contract.employer });
        }
      }
      els.villageCoins.textContent = t('village.coins_val', { coins: p.coins || 0 });
      var routeBonus = vInfo.routeBonusCoins || 0;
      if (routeBonus > 0) {
        var bonusArea = NS.Content.getAreaByIndex(vInfo.areaIndex || 0, NS.Engine.getAreas(state));
        var bonusRoadName = bonusArea ? t('route.' + bonusArea.id + '.risky.name') : '';
        els.villageBreakdown.innerHTML =
          '<div>' +
          escapeHtml(
            t('village.breakdown_boss_base', {
              contract: vInfo.contractCoins || 0,
              kills: vInfo.killCoins || 0
            })
          ) +
          '</div><div class="village-breakdown-route">' +
          escapeHtml(
            t('village.breakdown_route', {
              road: bonusRoadName,
              bonus: routeBonus,
              total: vInfo.totalEarned || 0
            })
          ) +
          '</div>';
      } else {
        els.villageBreakdown.textContent = t(
          isSecondVillage ? 'village.breakdown_boss' : 'village.breakdown',
          {
            contract: vInfo.contractCoins || 0,
            kills: vInfo.killCoins || 0,
            total: vInfo.totalEarned || 0
          }
        );
      }
      if (vInfo.fareCoins) {
        els.villageBreakdown.innerHTML += '<div class="village-breakdown-route">' +
          escapeHtml(t('village.breakdown_fare', { owed: vInfo.fareCoins })) + '</div>';
      }

      if (vInfo.earnedUnlockId && els.villageUnlockBanner) {
        els.villageUnlockBanner.textContent = t('village.unlock_banner', {
          name: t('shop.' + vInfo.earnedUnlockId + '.name'),
          summary: t('shop.' + vInfo.earnedUnlockId + '.effect')
        });
        els.villageUnlockBanner.classList.remove('hidden');
      } else if (els.villageUnlockBanner) {
        els.villageUnlockBanner.classList.add('hidden');
      }

      // Hunter summary
      var upg = p.upgrades || {};
      var upgParts = [];
      var bladeStats = NS.Engine.getStats(p);
      if (bladeStats.steelBonus > 0) upgParts.push(t('village.upg_steel', { val: bladeStats.steelBonus }));
      if (bladeStats.silverBonus > 0) upgParts.push(t('village.upg_silver', { val: bladeStats.silverBonus }));
      if (upg.armor > 0) upgParts.push(t('village.upg_armor', { val: upg.armor }));
      if (upg.crossbow > 0) upgParts.push(t('village.upg_crossbow', { val: upg.crossbow * 3 }));
      if (upg.antler_charm > 0) upgParts.push(t('village.upg_antler_charm'));
      if (upg.lantern_glass > 0) upgParts.push(t('village.upg_lantern_glass'));

      var upgText =
        upgParts.length > 0
          ? t('village.summary_upgrades', { list: upgParts.join(', ') })
          : t('village.summary_upgrades_none');

      var summaryChips = [
        t('village.summary_hp', { hp: p.hp, maxHp: p.maxHp }),
        t('village.summary_potions', { count: p.potions || 0 }),
        t('village.summary_oils', { count: p.oils || 0 }),
        t('village.summary_bolts', {
          normal: p.bolts || 0,
          fire: p.boltsFire || 0,
          barbed: p.boltsBarbed || 0
        }),
        upgText
      ];
      if (!isSecondVillage && NS.Content.REWARD_GIFTS[state.contract.rewardIndex]) {
        summaryChips.push(t('contract.gift.' + state.contract.rewardIndex));
      }
      if (state.checkpoints) summaryChips.push(t('village.checkpoint_chip'));
      els.villageSummary.innerHTML = summaryChips
        .map(function (txt) {
          return '<span class="village-summary-chip">' + escapeHtml(txt) + '</span>';
        })
        .join('');

      function renderPlace(container, placeName) {
        if (!container) return;
        var entries = NS.Village.getShopItemsForPlace(state, placeName);
        var html = '';
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          var item = e.item;
          var nameText = t('shop.' + item.id + '.name');
          var effText = t('shop.' + item.id + '.effect');
          var priceText =
            e.price === 0 ? t('village.price_free') : t('village.price_coins', { price: e.price });
          var ownedText =
            e.max !== null
              ? t('village.owned_of_max', { owned: e.owned, max: e.max })
              : t('village.owned_count', { owned: e.owned });
          var reasonText = e.ok ? '' : t('village.reason_' + e.reason);

          html +=
            '<button class="shop-item-btn" type="button" data-shop-id="' +
            escapeHtml(item.id) +
            '"' +
            (e.ok ? '' : ' disabled') +
            '>' +
            '<div class="shop-item-top">' +
            '<span class="shop-item-name">' +
            escapeHtml(nameText) +
            '</span>' +
            '<span class="shop-item-price">' +
            escapeHtml(priceText) +
            '</span>' +
            '</div>' +
            '<div class="shop-item-effect">' +
            escapeHtml(effText) +
            '</div>' +
            '<div class="shop-item-meta">' +
            '<span class="shop-item-owned">' +
            escapeHtml(ownedText) +
            '</span>' +
            (reasonText
              ? '<span class="shop-item-reason">' + escapeHtml(reasonText) + '</span>'
              : '') +
            '</div>' +
            '</button>';
        }
        container.innerHTML = html;
      }

      ['inn', 'smith', 'herbalist'].forEach(function (who) {
        var sayEl = document.getElementById('village-say-' + who);
        if (!sayEl) return;
        if (!isSecondVillage && who === 'smith') {
          sayEl.textContent = t('village.kit.' + kitNarrativeId(state.kit));
        } else {
          sayEl.textContent = t('village.say.' + who + '.' + (isSecondVillage ? 2 : 1));
        }
      });

      renderVillageHeard();

      renderPlace(els.villageItemsInn, 'inn');
      renderPlace(els.villageItemsSmith, 'smith');
      renderPlace(els.villageItemsHerbalist, 'herbalist');

      var hasNext = NS.Village.hasNextArea(state);
      els.villageLeaveBtn.textContent = hasNext
        ? t('village.leave_next')
        : t('village.leave_victory');
      if (leaveConfirmOpen && !NS.Village.hasAffordablePurchase(state)) {
        leaveConfirmOpen = false;
      }
      els.villageLeaveConfirm.classList.toggle('hidden', !leaveConfirmOpen);
      els.villageLeaveBtn.classList.toggle('hidden', leaveConfirmOpen);

      els.villageOverlay.classList.remove('hidden');
      var offer = getSkillOffer();
      if (offer) renderSkillOffer(offer);
    }

    function setLanguage(nextLang, persist) {
      currentLang = nextLang === 'ko' ? 'ko' : 'en';
      if (persist) {
        I18n.saveLanguage(currentLang);
      }
      applyStaticTranslations();
      updateContractPreview(els.seedInput.value.trim() || previewSeed);
      updateTitleSaveUI();
      if (bestiaryOpen) {
        renderBestiary();
      }
      if (scoresOpen) renderScores();
      if (state) {
        updateHud();
        if (state.status === 'village' && !villageTransitionPending) {
          renderVillageScreen();
        }
        if (state.status === 'dead' || state.status === 'victory') {
          renderEndScreen(false);
        }
      }
      if (activeCutscene) {
        renderCutscene(false);
      }
    }

    function handleLangToggleClick(ev) {
      var targetSpan = ev.target.closest('[data-lang-opt]');
      var desired;
      if (targetSpan) {
        var opt = targetSpan.getAttribute('data-lang-opt');
        desired = opt === currentLang ? (currentLang === 'ko' ? 'en' : 'ko') : opt;
      } else {
        desired = currentLang === 'ko' ? 'en' : 'ko';
      }
      setLanguage(desired, true);
    }

    // After an area boss: pick one of two upgrades for the class skill, shown over the village
    function getSkillOffer() {
      return villageTransitionPending ? null : NS.Skills.getOffer(state);
    }

    function renderPerkOverlayTitle(offer) {
      var name = offer ? t('skill.' + NS.Skills.getSkill(state).id + '.name') : '';
      els.perkTitle.textContent = offer ? t('skillup.title', { name: name }) : t('levelup.title');
      els.perkSubtitle.textContent = offer ? t('skillup.subtitle') : t('levelup.subtitle');
    }

    function renderSkillOffer(offer) {
      renderPerkOverlayTitle(offer);
      els.perkCards.innerHTML = offer.options
        .map(function (u, i) {
          return (
            '<button class="perk-card skill-card" type="button" data-perk-index="' + i + '">' +
            '<div class="perk-card-head"><span class="perk-key">[' + (i + 1) + ']</span><span class="perk-tag">' +
            escapeHtml(t('skillup.tag')) + '</span></div>' +
            '<div class="perk-card-title">' + escapeHtml(t('skillup.' + u.id + '.name')) + '</div>' +
            '<div class="perk-card-desc">' + escapeHtml(t('skillup.' + u.id + '.desc')) + '</div></button>'
          );
        })
        .join('');
      els.perkOverlay.classList.remove('hidden');
    }

    function updateBossGuide() {
      var box = document.getElementById('boss-guide');
      if (!box) return;
      var g = state && hintsEnabled ? NS.Hints.getSmithGuide(state) : null;
      var b = state && hintsEnabled ? NS.Hints.getBailiffGuide(state) : null;
      if (b) {
        box.classList.remove('hidden');
        var bHtml = '<div class="boss-guide-title">' + escapeHtml(t('boss.bailiff.title')) + '</div>' + [1, 2, 3].map(function (i) {
          return '<div class="boss-guide-step' + (i === b.step ? ' now' : '') + '"><span>' + i + '</span><span>' + escapeHtml(t('boss.bailiff.' + i)) + '</span></div>';
        }).join('') + '<div class="boss-guide-note">' + escapeHtml(t(b.left ? 'boss.bailiff.note' : 'boss.bailiff.done', { left: b.left })) + '</div>';
        if (box.innerHTML !== bHtml) box.innerHTML = bHtml;
        return;
      }
      box.classList.toggle('hidden', !g);
      if (!g) return;
      var html = '<div class="boss-guide-title">' + escapeHtml(t('boss.smith.title')) + '</div>';
      for (var i = 1; i <= 4; i++) {
        html +=
          '<div class="boss-guide-step' + (i === g.step ? ' now' : '') + '"><span>' + i + '</span><span>' +
          escapeHtml(t('boss.smith.' + i)) + '</span></div>';
      }
      var note = g.step !== 4 ? 'hot' : g.needSteel ? 'swap' : 'cooled';
      html += '<div class="boss-guide-note">' + escapeHtml(t('boss.smith.' + note, { turns: g.cooledTurns })) + '</div>';
      if (box.innerHTML !== html) box.innerHTML = html;
    }

    function updateTutorialPanel() {
      if (!els.tutorialPanel) return;
      if (!state || !state.isTutorial || state.status !== 'playing' || !NS.Tutorial) {
        els.tutorialPanel.classList.add('hidden');
        return;
      }
      var g = NS.Tutorial.getGuidance(state);
      if (!g) {
        els.tutorialPanel.classList.add('hidden');
        return;
      }
      els.tutorialPanel.classList.remove('hidden');
      if (els.tutProgress) {
        els.tutProgress.textContent = t('tut.progress', {
          step: g.stepNumber,
          total: g.totalSteps
        });
      }
      if (els.tutKeycaps) {
        var kHtml = '';
        for (var i = 0; i < g.keyCaps.length; i++) {
          kHtml += '<kbd class="tut-kbd">' + escapeHtml(g.keyCaps[i]) + '</kbd>';
        }
        els.tutKeycaps.innerHTML = kHtml;
      }
      if (els.tutInstruction) {
        els.tutInstruction.textContent = t(g.textKey);
      }
      if (els.tutExtraHint) {
        if (g.extraHintKey) {
          els.tutExtraHint.textContent = t(g.extraHintKey);
          els.tutExtraHint.classList.remove('hidden');
        } else {
          els.tutExtraHint.classList.add('hidden');
        }
      }
      if (els.tutSkipConfirm) {
        els.tutSkipConfirm.classList.toggle('hidden', !tutSkipConfirmOpen);
      }

      // Dock panel away from the hunter's surroundings
      var cam = NS.Renderer.computeCamera(
        state.player.x,
        state.player.y,
        state.map.width,
        state.map.height,
        NS.Renderer.LOGICAL_W,
        NS.Renderer.LOGICAL_H,
        NS.Renderer.TILE_SIZE
      );
      var playerScreenY = state.player.y * NS.Renderer.TILE_SIZE - cam.y;
      els.tutorialPanel.classList.toggle('dock-top', playerScreenY > NS.Renderer.LOGICAL_H * 0.52);
    }

    function setHeroPainted(painted) {
      if (els.cutsceneOverlay) {
        els.cutsceneOverlay.classList.toggle('hero-painted', !!painted);
      }
      if (els.cutscenePortrait && els.cutscenePortrait.parentElement) {
        els.cutscenePortrait.parentElement.setAttribute('aria-hidden', painted ? 'true' : 'false');
      }
    }

    function clearCutsceneOverlay() {
      if (cutsceneSwapTimer !== null) {
        clearTimeout(cutsceneSwapTimer);
        cutsceneSwapTimer = null;
      }
      activeCutscene = null;
      shownIntroScene = '';
      lastCutscenePortrait = '';
      if (els.introStage) {
        Array.prototype.forEach.call(els.introStage.children, function (layer) {
          layer.classList.remove('active');
          layer.innerHTML = '';
        });
      }
      if (els.cutscenePortrait) {
        els.cutscenePortrait.classList.remove('swapping');
      }
      setHeroPainted(false);
      if (els.cutsceneOverlay) {
        els.cutsceneOverlay.classList.remove('is-intro');
        els.cutsceneOverlay.classList.add('hidden');
      }
    }

    // Fades the next backdrop in over the current one. A painting, when there is one, covers the SVG.
    function showIntroBackdrop(scene) {
      var layers = els.introStage ? els.introStage.children : [];
      if (layers.length < 2 || !NS.CutsceneArt) return;
      var key = activeCutscene.cutscene.kit + '.' + scene.id;
      if (shownIntroScene === key) return;
      shownIntroScene = key;
      var next = layers[0].classList.contains('active') ? layers[1] : layers[0];
      var prev = next === layers[0] ? layers[1] : layers[0];
      next.innerHTML = NS.CutsceneArt.backdropSvg(scene.backdrop) + NS.CutsceneArt.motionHtml(scene.backdrop);
      setHeroPainted(!!(scene.backdropImage && scene.heroInPainting));
      if (scene.backdropImage) {
        var painting = new Image();
        painting.className = 'intro-painting';
        painting.alt = '';
        painting.onload = function () {
          painting.classList.add('ready');
        };
        painting.onerror = function () {
          painting.remove();
          if (shownIntroScene === key) setHeroPainted(false);
        };
        next.insertBefore(painting, next.querySelector('.intro-motion'));
        painting.src = scene.backdropImage;
      }
      // Layout has to settle at opacity 0 or the fade is skipped
      void next.offsetWidth;
      next.classList.add('active');
      prev.classList.remove('active');
    }

    function renderIntroChrome(scene) {
      els.cutsceneOverlay.classList.toggle('is-intro', !!scene);
      if (!scene) {
        setHeroPainted(false);
        return;
      }
      var progress = NS.Cutscenes.getProgress(activeCutscene);
      showIntroBackdrop(scene);
      els.introTitle.textContent = t(scene.titleKey);
      els.introPlace.textContent = t(scene.placeKey);
      els.introDots.innerHTML = activeCutscene.cutscene.beats
        .map(function (b, i) {
          var cls = (i <= activeCutscene.index ? 'done' : '') + (i === activeCutscene.index ? ' now' : '') + (i && b.scene !== activeCutscene.cutscene.beats[i - 1].scene ? ' chapter' : '');
          return '<i class="' + cls.trim() + '"></i>';
        })
        .join('');
      els.cutsceneBeat.textContent = t('cutscene.intro.progress', progress);
      els.cutsceneHint.textContent = t('cutscene.intro.hint');
    }

    function renderCutscene(animateSwap) {
      if (!activeCutscene || !els.cutsceneOverlay) return;
      var beats = activeCutscene.cutscene.beats;
      var beatIndex = activeCutscene.index;
      var beat = NS.Cutscenes.currentBeat(activeCutscene);
      var introScene = NS.Cutscenes.currentScene(activeCutscene);
      var speakerName = t(beat.speakerKey);
      if (els.cutsceneStage) {
        els.cutsceneStage.textContent = t(activeCutscene.cutscene.stageKey);
      }
      if (els.cutsceneBeat) {
        els.cutsceneBeat.textContent = (beatIndex + 1) + ' / ' + beats.length;
      }
      if (els.cutsceneSpeaker) {
        els.cutsceneSpeaker.textContent = speakerName;
        els.cutsceneSpeaker.classList.toggle('boss-speaker', beat.role === 'boss');
      }
      if (els.cutsceneText) {
        els.cutsceneText.textContent = t(beat.lineKey);
        els.cutsceneText.classList.toggle('narration', beat.role === 'narrator');
        if (animateSwap) {
          els.cutsceneText.classList.remove('beat-in');
          void els.cutsceneText.offsetWidth;
          els.cutsceneText.classList.add('beat-in');
        }
      }
      if (els.cutsceneHint) {
        els.cutsceneHint.textContent = t('cutscene.hint');
      }
      if (els.cutsceneSkipBtn) {
        els.cutsceneSkipBtn.textContent = t('cutscene.skip');
      }
      var isLast = beatIndex >= beats.length - 1;
      var lastKey = !introScene ? 'cutscene.continue' : activeCutscene.replay ? 'cutscene.replay_done' : 'cutscene.begin';
      if (els.cutsceneNextBtn) {
        els.cutsceneNextBtn.textContent = t(isLast ? lastKey : 'cutscene.next');
      }
      var wasPortraitHidden = els.cutsceneOverlay.classList.contains('hero-painted');
      renderIntroChrome(introScene);
      if (els.cutscenePortrait) {
        var nextSrc = beat.portrait || '';
        var changed = !!(lastCutscenePortrait && nextSrc && lastCutscenePortrait !== nextSrc);
        els.cutscenePortrait.alt = beat.portraitKey ? t(beat.portraitKey) : speakerName;
        if (cutsceneSwapTimer !== null) {
          clearTimeout(cutsceneSwapTimer);
          cutsceneSwapTimer = null;
        }
        if (animateSwap && changed && !wasPortraitHidden && !prefersReducedMotion()) {
          els.cutscenePortrait.classList.add('swapping');
          cutsceneSwapTimer = setTimeout(function () {
            cutsceneSwapTimer = null;
            if (els.cutscenePortrait) {
              els.cutscenePortrait.src = nextSrc;
              els.cutscenePortrait.classList.remove('swapping');
            }
          }, 110);
        } else {
          els.cutscenePortrait.classList.remove('swapping');
          if (els.cutscenePortrait.getAttribute('src') !== nextSrc) {
            els.cutscenePortrait.src = nextSrc;
          }
        }
        lastCutscenePortrait = nextSrc;
      }
      if (beats.length > beatIndex + 1) {
        var upcomingSrc = beats[beatIndex + 1].portrait;
        if (upcomingSrc && upcomingSrc !== beat.portrait) {
          var preloadImg = new Image();
          preloadImg.src = upcomingSrc;
        }
      }
    }

    function openCutscene(stageId, replayKit) {
      if (!NS.Cutscenes || !els.cutsceneOverlay || (!state && !replayKit)) return false;
      var playback = NS.Cutscenes.createPlayback(stageId, replayKit || state.kit, !!replayKit, replayKit ? null : state.story);
      if (!playback) return false;
      clearCutsceneOverlay();
      activeCutscene = playback;
      cutsceneOpenedAt = Date.now();
      if (stageId === NS.Cutscenes.INTRO_STAGE && !playback.replay) {
        // Saved as soon as it opens, so reloading halfway through never plays it again
        NS.Cutscenes.markSeen(state, stageId);
        persistCurrentRun();
      }
      (playback.cutscene.scenes || []).forEach(function (scene) {
        if (scene.backdropImage) new Image().src = scene.backdropImage;
      });
      renderCutscene(false);
      els.cutsceneOverlay.classList.remove('hidden');
      if (els.cutsceneNextBtn && typeof els.cutsceneNextBtn.focus === 'function') {
        els.cutsceneNextBtn.focus();
      }
      return true;
    }

    function closeCutscene() {
      if (!activeCutscene) return;
      var finished = activeCutscene;
      NS.Cutscenes.skip(finished);
      clearCutsceneOverlay();
      if (finished.replay) {
        if (els.replayIntroBtn) els.replayIntroBtn.focus();
        return;
      }
      if (state) {
        NS.Cutscenes.markSeen(state, finished.cutscene.id);
        persistCurrentRun();
        updateHud();
      }
    }

    function advanceCutscene() {
      if (!activeCutscene) return;
      if (NS.Cutscenes.advance(activeCutscene)) renderCutscene(true);
      else closeCutscene();
    }

    function maybeOpenCutscene() {
      if (!state || activeCutscene || !NS.Cutscenes || !els.cutsceneOverlay) return false;
      var stageId = NS.Cutscenes.shouldTrigger(state);
      if (!stageId) return false;
      return openCutscene(stageId);
    }

    function startTutorial(seedForAfter) {
      if (!NS.Tutorial) return;
      cancelVillageDelay();
      clearCutsceneOverlay();
      var chosenSeed = seedForAfter;
      if (!chosenSeed) {
        var typed = els.seedInput.value.trim();
        chosenSeed = typed || previewSeed || generateRandomSeedLabel();
      }
      pendingTitleSeed = chosenSeed;
      pendingNewSeed = null;
      leaveConfirmOpen = false;
      tutSkipConfirmOpen = false;
      helpOpen = false;
      runRecorded = false;
      lastSavedBest = null;

      state = NS.Tutorial.createTutorialState();
      renderer.clearEffects();
      renderer.snapCamera(state);

      els.titleOverlay.classList.add('hidden');
      if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      els.endOverlay.classList.add('hidden');
      els.helpOverlay.classList.add('hidden');
      els.perkOverlay.classList.add('hidden');
      if (els.routeOverlay) els.routeOverlay.classList.add('hidden');
      if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
      if (els.tutorialCompleteOverlay) els.tutorialCompleteOverlay.classList.add('hidden');

      updateHud();
    }

    function finishOrSkipTutorial(goStraightToGame) {
      NS.Storage.saveTutorialDone(true);
      tutSkipConfirmOpen = false;
      if (els.tutorialPanel) els.tutorialPanel.classList.add('hidden');
      if (els.tutorialCompleteOverlay) els.tutorialCompleteOverlay.classList.add('hidden');
      var seedToUse = pendingTitleSeed || generateRandomSeedLabel();
      if (goStraightToGame) {
        var existingSave = NS.Save ? NS.Save.getSaveSummary() : null;
        // A saved run is only ever replaced through the title screen's own question
        if (existingSave) {
          showTitleScreen();
          return;
        }
        startNewRun(seedToUse, selectedDifficulty);
      } else {
        showTitleScreen();
      }
    }

    function requestNewRun(explicitSeed) {
      var chosenSeed = explicitSeed;
      if (!chosenSeed) {
        var typed = els.seedInput.value.trim();
        chosenSeed = typed || previewSeed || generateRandomSeedLabel();
      }
      // First time ever (nothing stored): pressing Start / Enter goes to the tutorial
      if (
        !els.titleOverlay.classList.contains('hidden') &&
        NS.Tutorial &&
        NS.Tutorial.shouldAutoStartTutorial()
      ) {
        startTutorial(chosenSeed);
        return;
      }
      var existing = NS.Save ? NS.Save.getSaveSummary() : null;
      if (existing && !els.titleOverlay.classList.contains('hidden')) {
        pendingNewSeed = chosenSeed;
        els.overwriteMsg.textContent = t('title.overwrite_prompt', {
          floor: existing.floor,
          level: existing.level,
          seed: existing.seed
        });
        els.overwriteConfirm.classList.remove('hidden');
        // Cancel holds the focus, so that pressing Enter again never erases the saved run
        if (els.overwriteCancelBtn) els.overwriteCancelBtn.focus();
        return;
      }
      startNewRun(chosenSeed, selectedDifficulty);
    }

    // Act IV opens on runs after a first Floor 12 win; wins from before it existed count too
    function knowsHouse(unlocked) {
      var best = NS.Storage.loadBestRun();
      var scores = NS.Records.loadScores();
      return unlocked.indexOf(NS.Office.UNLOCK_ID) !== -1 || NS.Curses.isUnlocked() ||
        !!(best && best.victory && best.floor >= 12) ||
        scores.single.concat(scores.checkpoint).some(function (e) { return e.victory && e.cleared >= 12; });
    }

    function startNewRun(explicitSeed, difficultyOverride) {
      cancelVillageDelay();
      clearCutsceneOverlay();
      var chosenSeed = explicitSeed;
      if (!chosenSeed) {
        var typed = els.seedInput.value.trim();
        chosenSeed = typed || previewSeed || generateRandomSeedLabel();
      }
      var diff = difficultyOverride === 'easy' || difficultyOverride === 'normal'
        ? difficultyOverride
        : selectedDifficulty;
      pendingNewSeed = null;
      leaveConfirmOpen = false;
      tutSkipConfirmOpen = false;
      var unlocked = NS.Storage.loadUnlocks();
      var kitId = NS.Progress ? NS.Progress.resolveStartingKit(selectedKit, unlocked).id : 'prisoner';
      selectedKit = kitId;
      state = NS.Engine.createGame(chosenSeed, { unlocked: unlocked, difficulty: diff, kit: kitId, curses: getChosenCurses(), trapdoor: knowsHouse(unlocked) });
      state.runId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      state.checkpoints = checkpointsOn;
      NS.Records.clearCheckpoint();
      runRecorded = false;
      lastSavedBest = null;
      lastMeritSummary = null;
      lastScore = null;
      retryReady = false;
      helpOpen = false;
      bestiaryOpen = false;
      renderer.clearEffects();
      renderer.snapCamera(state);

      syncBestiary(state, []);

      if (NS.Save) {
        NS.Save.saveGame(state);
      }

      els.titleOverlay.classList.add('hidden');
      if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      els.endOverlay.classList.add('hidden');
      els.helpOverlay.classList.add('hidden');
      els.perkOverlay.classList.add('hidden');
      if (els.waypointOverlay) els.waypointOverlay.classList.add('hidden');
      if (els.routeOverlay) els.routeOverlay.classList.add('hidden');
      if (els.bestiaryOverlay) els.bestiaryOverlay.classList.add('hidden');
      if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
      if (els.tutorialPanel) els.tutorialPanel.classList.add('hidden');
      if (els.tutorialCompleteOverlay) els.tutorialCompleteOverlay.classList.add('hidden');

      updateHud();
      maybeOpenCutscene();
    }

    function continueSavedRun() {
      if (!NS.Save) return;
      var restored = NS.Save.loadGame();
      if (!restored) {
        updateTitleSaveUI();
        return;
      }
      cancelVillageDelay();
      clearCutsceneOverlay();
      pendingNewSeed = null;
      leaveConfirmOpen = false;
      state = restored;
      if (state.kit && NS.Progress && NS.Progress.getKitById(state.kit)) {
        selectedKit = state.kit;
      }
      runRecorded = false;
      lastSavedBest = null;
      lastMeritSummary = null;
      lastScore = null;
      retryReady = false;
      helpOpen = false;
      bestiaryOpen = false;
      renderer.clearEffects();
      renderer.snapCamera(state);
      syncBestiary(state, []);

      els.titleOverlay.classList.add('hidden');
      if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      els.endOverlay.classList.add('hidden');
      els.helpOverlay.classList.add('hidden');
      els.perkOverlay.classList.add('hidden');
      if (els.waypointOverlay) els.waypointOverlay.classList.add('hidden');
      if (els.routeOverlay) els.routeOverlay.classList.add('hidden');
      if (els.bestiaryOverlay) els.bestiaryOverlay.classList.add('hidden');
      if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
      if (els.tutorialPanel) els.tutorialPanel.classList.add('hidden');
      if (els.tutorialCompleteOverlay) els.tutorialCompleteOverlay.classList.add('hidden');

      updateHud();
      if (state.status === 'village') {
        renderVillageScreen();
        focusFirstVillageControl();
      } else {
        maybeOpenCutscene();
      }
    }

    function setTitleStep(step) {
      titleStep = step;
      els.titleOverlay.classList.toggle('setup', step === 'setup');
      els.titleFront.classList.toggle('hidden', step === 'setup');
      els.titleSetup.classList.toggle('hidden', step !== 'setup');
      els.titleOverlay.querySelector('.modal-box').scrollTop = 0;
    }

    function openSetup() {
      setTitleStep('setup');
      setupOpenedAt = Date.now();
      els.startBtn.focus({ preventScroll: true });
    }

    // Back keeps the seed and every choice
    function closeSetup() {
      pendingNewSeed = null;
      els.overwriteConfirm.classList.add('hidden');
      setTitleStep('front');
      els.newHuntBtn.focus({ preventScroll: true });
    }

    function showTitleScreen() {
      setTitleStep('front');
      cancelVillageDelay();
      clearCutsceneOverlay();
      leaveConfirmOpen = false;
      tutSkipConfirmOpen = false;
      bestiaryOpen = false;
      lockedKitHintId = null;
      pendingNewSeed = null;
      previewSeed = generateRandomSeedLabel();
      els.seedInput.value = '';
      updateContractPreview(previewSeed);
      if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      updateTitleSaveUI();
      updateSettingsUI();
      updateKitUI();
      updateCurseUI();
      els.endOverlay.classList.add('hidden');
      els.perkOverlay.classList.add('hidden');
      if (els.waypointOverlay) els.waypointOverlay.classList.add('hidden');
      if (els.routeOverlay) els.routeOverlay.classList.add('hidden');
      if (els.bestiaryOverlay) els.bestiaryOverlay.classList.add('hidden');
      els.helpOverlay.classList.add('hidden');
      if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
      if (els.tutorialPanel) els.tutorialPanel.classList.add('hidden');
      if (els.tutorialCompleteOverlay) els.tutorialCompleteOverlay.classList.add('hidden');
      els.titleOverlay.classList.remove('hidden');
    }

    function focusFirstVillageControl() {
      if (!els.villageOverlay || els.villageOverlay.classList.contains('hidden')) return;
      var firstBtn = els.villageOverlay.querySelector('button:not(:disabled):not(.hidden)');
      if (firstBtn && typeof firstBtn.focus === 'function') {
        firstBtn.focus();
      }
    }

    function showShrine(prefix, cardsHtml, isTwoCol) {
      els.waypointTitle.textContent = t(prefix + '.title');
      els.waypointStory.textContent = t(prefix + '.story');
      if (els.waypointSub) {
        var subKey = prefix.indexOf('prop.') === 0 ? 'prop' : isTwoCol ? 'shrine2.pact_pick' : prefix === 'strongroom' ? prefix : 'waypoint';
        els.waypointSub.textContent = t(subKey + '.subtitle');
      }
      els.waypointCards.classList.toggle('two-col', !!isTwoCol);
      els.waypointCards.innerHTML = cardsHtml;
      els.waypointOverlay.classList.remove('hidden');
    }

    // The card of a thing on the floor (props.js): what it says, what each choice does, and the odds
    function showPropCard() {
      var offer = NS.Props.getOffer(state);
      if (!offer) {
        NS.Props.leave(state);
        els.waypointOverlay.classList.add('hidden');
        return;
      }
      var base = 'prop.' + offer.kind;
      function line(l) {
        return escapeHtml(I18n.resolveLogEntry(currentLang, { key: l.key, params: l.params }));
      }
      var cards = (offer.lines || []).map(function (l) {
        return '<p class="prop-line">' + line(l) + '</p>';
      }).join('');
      cards += offer.choices.map(function (c, i) {
        var pct = NS.Props.odds(c);
        var gear = c.gearId ? I18n.resolveGear(currentLang, c.gearId) : null;
        var result = c.blocked
          ? line(c.blocked)
          : pct === null
            ? c.result ? line(c.result) : ''
            : '<div class="prop-odds"><b class="prop-good">' + pct + '%</b> ' + line(c.good) + '</div>' +
              '<div class="prop-odds"><b class="prop-bad">' + (100 - pct) + '%</b> ' + line(c.bad) + '</div>';
        return (
          '<button class="perk-card" type="button" data-waypoint-index="' + i + '"' + (c.disabled ? ' disabled' : '') + '>' +
          '<div class="perk-card-head"><span class="perk-key">[' + (i + 1) + ']</span>' +
          (c.tag ? '<span class="perk-tag">' + escapeHtml(t(c.tag)) + '</span>' : '') + '</div>' +
          '<div class="perk-card-title">' + escapeHtml(t(base + '.' + c.id, Object.assign({ gear: gear ? gear.name : '' }, c.params))) + '</div>' +
          (gear ? '<div class="waypoint-relic-box">' + escapeHtml(gear.summary) + '</div>' : '') +
          (result ? '<div class="waypoint-card-preview">' + result + '</div>' : '') + '</button>'
        );
      }).join('');
      cards += '<button class="perk-card prop-leave" type="button" data-prop-leave="1">' +
        '<div class="perk-card-head"><span class="perk-key">[' + (offer.choices.length + 1) + ']</span></div>' +
        '<div class="perk-card-title">' + escapeHtml(t(base + '.leave')) + '</div></button>';
      showShrine(base, cards, offer.choices.length === 1);
      els.waypointStory.textContent = t(offer.story || base + '.story', offer.params);
    }

    function buildStrongroomCards() {
      var offer = NS.Strongroom.getOffer(state);
      var price = t(offer.canPay ? 'strongroom.price' : 'strongroom.no_oil', { cost: offer.cost, oils: offer.oils });
      var cards = offer.relics.map(function (id, i) {
        var text = I18n.resolveGear(currentLang, id);
        var line = !offer.taken ? price : t(offer.taken === id ? 'strongroom.taken' : 'strongroom.locked');
        return (
          '<button class="perk-card" type="button" data-waypoint-index="' + i + '"' + (offer.canPay && !offer.taken ? '' : ' disabled') + '>' +
          '<div class="perk-card-head"><span class="perk-key">[' + (i + 1) + ']</span><span class="perk-tag">' +
          escapeHtml(t('slot.' + NS.Content.getGearById(id).slotKey)) + '</span></div>' +
          '<div class="perk-card-title">' + escapeHtml(text.name) + '</div>' +
          '<div class="waypoint-relic-box">' + escapeHtml(text.summary) + '</div>' +
          '<div class="waypoint-card-preview">' + escapeHtml(line) + '</div></button>'
        );
      }).join('');
      var kit = state.kit || 'prisoner';
      return (
        '<p class="strongroom-rule">' + escapeHtml(t('strongroom.rule')) + '</p>' + cards +
        '<button class="perk-card strongroom-shelf" type="button" data-strongroom-shelf="1">' +
        '<span class="perk-key">[4]</span><span>' +
        escapeHtml(shelfRead ? t('strongroom.shelf_read', { name: t('kit.' + kit + '.name') }) : t('strongroom.shelf')) +
        '</span></button>' +
        '<div class="shrine-back-wrap"><button class="btn shrine-back-btn" type="button" data-strongroom-leave="1">' +
        escapeHtml(t('strongroom.leave')) + '</button></div>'
      );
    }

    function buildAltarCards() {
      return NS.Shrine2.buildShrine2Offer(state).choices.map(function (ch) {
        var key = 'shrine2.' + ch.id;
        var line = '';
        var extraBox = '';
        if (ch.disabled) {
          line = t(key + '.none');
        } else if (ch.id === 'blood_temper') {
          line = t(key + '.preview', Object.assign({ gain: ch.preview.steelBonusAfter - ch.preview.steelBonusBefore }, ch.preview));
        } else if (ch.id === 'ashen_pact') {
          var opts = ch.upgradeOptions || [];
          if (opts.length > 1) {
            line = t(key + '.preview_choose', ch.preview);
            extraBox =
              '<div class="waypoint-relic-box">' +
              escapeHtml(t(key + '.choose_two', {
                a: t('skillup.' + opts[0] + '.name'),
                b: t('skillup.' + opts[1] + '.name')
              })) + '</div>';
          } else if (opts.length === 1) {
            line = t(key + '.preview', ch.preview);
            extraBox =
              '<div class="waypoint-relic-box">' +
              escapeHtml(t(key + '.skill_line', {
                name: t('skillup.' + opts[0] + '.name'),
                desc: t('skillup.' + opts[0] + '.desc')
              })) + '</div>';
          } else {
            line = t(key + '.preview_stamina', ch.preview);
          }
        } else {
          line = t(key + '.preview', ch.preview);
        }
        return (
          '<button class="perk-card" type="button" data-waypoint-index="' + ch.index + '"' + (ch.disabled ? ' disabled' : '') + '>' +
          '<div class="perk-card-head"><span class="perk-key">[' + (ch.index + 1) + ']</span><span class="perk-tag">' +
          escapeHtml(t(key + '.tag')) + '</span></div>' +
          '<div class="perk-card-title">' + escapeHtml(t(key + '.title')) + '</div>' +
          '<div class="perk-card-desc">' + escapeHtml(t(key + '.desc')) + '</div>' +
          extraBox +
          '<div class="waypoint-card-preview">' + escapeHtml(line) + '</div></button>'
        );
      }).join('');
    }

    function buildAltarPactPickCards() {
      var offer = NS.Shrine2.buildShrine2Offer(state);
      var pact = offer.choices[1];
      var cards = (pact.upgradeOptions || []).map(function (upId, idx) {
        return (
          '<button class="perk-card" type="button" data-waypoint-index="' + idx + '">' +
          '<div class="perk-card-head"><span class="perk-key">[' + (idx + 1) + ']</span><span class="perk-tag">' +
          escapeHtml(t('shrine2.ashen_pact.tag')) + '</span></div>' +
          '<div class="perk-card-title">' + escapeHtml(t('skillup.' + upId + '.name')) + '</div>' +
          '<div class="perk-card-desc">' + escapeHtml(t('skillup.' + upId + '.desc')) + '</div>' +
          '<div class="waypoint-card-preview">' + escapeHtml(t('shrine2.ashen_pact.preview', pact.preview)) + '</div></button>'
        );
      }).join('');
      return (
        cards +
        '<div class="shrine-back-wrap"><button class="btn shrine-back-btn" type="button" data-shrine2-back="1">' +
        escapeHtml(t('shrine2.pact_pick.back')) + '</button></div>'
      );
    }

    function updateHud() {
      if (!state) return;
      var p = state.player;
      var stats = NS.Engine.getStats(p);
      var contract = I18n.resolveContract(currentLang, state.contract);

      var curArea = NS.Engine.getCurrentArea(state);
      var areaId = curArea ? curArea.id : (state.floor >= 10 ? 'ash_forest' : state.floor >= 6 ? 'drowned_marsh' : 'bog_ruins');
      var isMarsh = areaId === 'drowned_marsh';
      var isForest = areaId === 'ash_forest';
      var isHouse = areaId === 'counting_house';
      els.headerRuin.textContent = state.isTutorial
        ? t('tut.header_bar')
        : isHouse
        ? t('title.header_house', { first: curArea.firstFloor, last: curArea.lastFloor })
        : isForest
          ? t('title.header_forest', { first: curArea ? curArea.firstFloor : 10, last: curArea ? curArea.lastFloor : 12 })
          : isMarsh
            ? t('title.header_marsh', { first: curArea ? curArea.firstFloor : 6, last: curArea ? curArea.lastFloor : 9 })
            : t('title.header_ruin', {
                ruin: contract.ruin,
                boss: contract.bossName
              });
      els.headerSeed.textContent = state.isTutorial
        ? t('tut.title')
        : t('ui.seed_label', { seed: state.seed });

      var hudMaxFloor = NS.Content.getMaxFloor(NS.Engine.getAreas(state));
      els.statFloor.textContent = state.isTutorial
        ? (state.tutorial ? (state.tutorial.stepIndex + 1) + ' / 7' : '1 / 7')
        : state.floor + ' / ' + hudMaxFloor;
      els.statFloor.previousElementSibling.textContent = t(state.isTutorial ? 'hud.step' : 'hud.floor');
      els.statTurn.textContent = String(state.turns);
      els.statKills.textContent = String(state.kills);

      var showCoins = (p.coins || 0) > 0 || state.status === 'village';
      if (els.summaryCoinsCell && els.statCoins && els.summaryStrip) {
        els.statCoins.textContent = String(p.coins || 0);
        els.summaryCoinsCell.classList.toggle('hidden', !showCoins);
        els.summaryStrip.classList.toggle('has-coins', showCoins);
      }

      // Bars
      updateHpBar();

      els.staText.textContent = p.stamina + ' / ' + p.maxStamina;
      els.staFill.style.width =
        Math.max(0, Math.min(100, (p.stamina / p.maxStamina) * 100)) + '%';

      var toxPct = Math.max(0, Math.min(100, (p.toxicity / stats.maxTox) * 100));
      var threshPct = Math.max(0, Math.min(100, (stats.toxThreshold / stats.maxTox) * 100));
      els.toxText.textContent = p.toxicity + ' / ' + stats.maxTox;
      els.toxFill.style.width = toxPct + '%';
      els.toxMark.style.left = threshPct + '%';

      var isToxic = p.toxicity > stats.toxThreshold;
      els.toxBadge.textContent = isToxic
        ? t('hud.tox_toxic')
        : p.toxicity > 0
          ? t('hud.tox_fading')
          : t('hud.tox_clear');
      els.toxBadge.className = 'badge ' + (isToxic ? 'badge-danger' : 'badge-muted');

      els.xpText.textContent = t(state.isTutorial ? 'hud.level_only' : 'hud.xp_value', {
        level: p.level,
        xp: Math.min(p.xp, p.nextXp),
        nextXp: p.nextXp
      });
      els.xpFill.style.width = Math.max(0, Math.min(100, (p.xp / p.nextXp) * 100)) + '%';

      // Blades
      els.bladeSteel.classList.toggle('active-blade', p.blade === 'steel');
      els.bladeSilver.classList.toggle('active-blade', p.blade === 'silver');
      els.steelOil.textContent =
        p.oilCharges.steel > 0
          ? t('hud.oil_charges', { count: p.oilCharges.steel })
          : t('hud.oil_dry');
      els.silverOil.textContent =
        p.oilCharges.silver > 0
          ? t('hud.oil_charges', { count: p.oilCharges.silver })
          : t('hud.oil_dry');

      // Satchel & Crossbow
      if (els.btnCrossbow && els.crossbowStatus) {
        var hasSpecial = NS.Engine.hasAnySpecialBolts(p);
        var selType = p.selectedBolt || 'normal';
        var selCount = NS.Engine.getBoltCount(p, selType);
        var selMax = NS.Engine.getBoltMax(selType);
        var totalBolts = (p.bolts || 0) + (p.boltsFire || 0) + (p.boltsBarbed || 0);

        if (!hasSpecial) {
          var xbowKey = p.crossbowLoaded
            ? 'hud.xbow_ready'
            : p.bolts > 0
              ? 'hud.xbow_reload'
              : 'hud.xbow_empty';
          els.crossbowStatus.textContent = t(xbowKey, {
            bolts: p.bolts,
            max: stats.maxBolts
          });
          if (els.btnBoltCycle) {
            els.btnBoltCycle.classList.add('hidden');
          }
        } else {
          if (p.crossbowLoaded) {
            var loadedType = p.loadedBolt || 'normal';
            els.crossbowStatus.textContent = t('hud.xbow_ready_typed', {
              type: t('hud.bolt_' + loadedType),
              bolts: NS.Engine.getBoltCount(p, loadedType),
              max: NS.Engine.getBoltMax(loadedType)
            });
          } else if (totalBolts > 0) {
            els.crossbowStatus.textContent = t('hud.xbow_reload_typed', {
              type: t('hud.bolt_' + selType),
              bolts: selCount,
              max: selMax
            });
          } else {
            els.crossbowStatus.textContent = t('hud.xbow_empty', { max: stats.maxBolts });
          }
          if (els.btnBoltCycle && els.boltCycleStatus) {
            els.boltCycleStatus.textContent = t('hud.bolt_cycle_val', {
              type: t('hud.bolt_' + selType),
              bolts: selCount,
              max: selMax
            });
            els.btnBoltCycle.classList.remove('hidden');
            els.btnBoltCycle.disabled = state.status !== 'playing' || totalBolts <= 0;
          }
        }

        els.btnCrossbow.classList.toggle('crossbow-loaded', !!p.crossbowLoaded);
        els.btnCrossbow.disabled =
          state.status !== 'playing' || (!p.crossbowLoaded && totalBolts <= 0);
      }
      els.potionCount.textContent = String(p.potions);
      els.oilCount.textContent = String(p.oils);
      els.fireCostLabel.textContent = t('hud.fire_cost', { cost: stats.fireCost });
      els.btnPotion.disabled = p.potions <= 0 || state.status !== 'playing';
      els.btnPotion.classList.toggle('low-health', NS.Look.potionWarns(state));
      var potPv = p.potions > 0 && p.hp < p.maxHp ? NS.Look.potionPreview(state) : null;
      els.btnPotion.title = potPv ? formatPotionText(potPv, false) : '';
      if (potionArmed && (state.status !== 'playing' || p.potions <= 0 || p.hp >= p.maxHp || potionArmed.turnKey !== state.seed + '/' + state.turns)) {
        clearPotionArm();
      }
      els.btnPotion.classList.toggle('btn-armed', !!potionArmed);
      els.btnOil.disabled = p.oils <= 0 || state.status !== 'playing';
      els.btnFire.disabled = p.stamina < stats.fireCost || state.status !== 'playing';
      if (els.btnSkill) {
        var skill = NS.Skills.getStatus(state, NS.Engine);
        els.btnSkill.classList.toggle('hidden', !skill);
        if (skill) {
          els.skillName.textContent = t('hud.btn_skill', { name: t('skill.' + skill.id + '.name') });
          els.skillCost.textContent = t('hud.fire_cost', { cost: skill.cost });
          els.btnSkill.title = [t('skill.' + skill.id + '.desc', { cost: skill.cost })]
            .concat(NS.Skills.getUpgrades(state).map(function (u) {
              return '★ ' + t('skillup.' + u.id + '.name') + ': ' + t('skillup.' + u.id + '.desc');
            }))
            .join('\n');
          els.btnSkill.disabled = state.status !== 'playing' || (!!skill.reason && skill.reason !== 'no_target');
          els.btnSkill.classList.toggle('skill-ready', !skill.reason && state.status === 'playing');
        }
      }
      var onStairs =
        state.map.tiles[NS.MapGen.idx(p.x, p.y, state.map.width)] === NS.MapGen.TILE.STAIRS;
      els.btnStairs.disabled = !onStairs || state.status !== 'playing';
      els.btnStairs.classList.toggle('stairs-ready', onStairs);

      // Status pills (Easy tag, stats, danger warnings first, then at most one hint pill)
      var pills = [];
      if (!state.isTutorial && state.difficulty === 'easy') {
        pills.push('<span class="pill pill-easy">' + escapeHtml(t('hud.pill_easy')) + '</span>');
      }
      if (state.map.theme) {
        pills.push('<span class="pill pill-warn" title="' + escapeHtml(t('theme.' + state.map.theme + '.desc')) + '">' + escapeHtml(t('theme.' + state.map.theme + '.name')) + '</span>');
      }
      pills.push('<span class="pill">' + escapeHtml(t('hud.pill_atk', { val: stats.meleeDamage })) + '</span>');
      pills.push('<span class="pill">' + escapeHtml(t('hud.pill_arm', { val: stats.armor })) + '</span>');
      var hudCurses = NS.Curses.getActiveCurses(state);
      if (hudCurses.length > 0) {
        var curseTips = hudCurses.map(function (id) {
          return t('curse.' + id + '.name') + ': ' + t('curse.' + id + '.desc') + ' (' + t('curse.' + id + '.omen') + ')';
        });
        pills.push(
          '<span class="pill pill-danger" title="' + escapeHtml(curseTips.join('\n')) + '">' +
            escapeHtml(t('hud.pill_curses', { count: hudCurses.length })) + '</span>'
        );
      }
      if (NS.Passives.isLastDitchActive && NS.Passives.isLastDitchActive(state, stats)) {
        pills.push(
          '<span class="pill pill-buff">' +
            escapeHtml(t('hud.pill_last_ditch', { bonus: NS.Passives.PASSIVES.prisoner.meleeBonus })) +
            '</span>'
        );
      }
      if (NS.Passives.getIncomingMeleeReduction(state) > 0) {
        pills.push('<span class="pill pill-buff">' + escapeHtml(t('hud.pill_braced')) + '</span>');
      }
      // One line per kind of elite in sight, so its rule is known before the fight
      var seenAffixes = {};
      var eliteMarkers = (NS.Renderer && NS.Renderer.ELITE_MARKERS) || {};
      state.map.monsters.forEach(function (m) {
        if (!NS.Elites.getAffix(m) || seenAffixes[m.elite] || !NS.Engine.isMonsterVisible(state, m)) return;
        seenAffixes[m.elite] = true;
        var mark = (eliteMarkers[m.elite] && eliteMarkers[m.elite].mark) || '★';
        pills.push(
          '<span class="pill pill-warn">' +
            escapeHtml(t('hud.pill_elite', { mark: mark, name: t('elite.' + m.elite + '.name'), desc: t('elite.' + m.elite + '.desc') })) +
            '</span>'
        );
      });
      if ((p.wetTurns || 0) > 0) {
        pills.push(
          '<span class="pill pill-buff">' +
            escapeHtml(t('hud.pill_soaked', { turns: p.wetTurns })) +
            '</span>'
        );
      }
      if ((p.swapBonusTurns || 0) > 0) {
        var hasTurnPerk = p.perks.indexOf('turning_blade') !== -1;
        var swapExtra = (hasTurnPerk ? NS.Engine.TURNING_BLADE_BONUS : 0) + (stats.swapMeleeBonus || 0);
        if (stats.swapMeleeBonus > 0) {
          pills.push(
            '<span class="pill pill-buff">' +
              escapeHtml(t('hud.pill_tongs_swap', { bonus: swapExtra, turns: p.swapBonusTurns })) +
              '</span>'
          );
        } else if (hasTurnPerk) {
          pills.push(
            '<span class="pill pill-buff">' +
              escapeHtml(t('hud.pill_turn_blade', { turns: p.swapBonusTurns })) +
              '</span>'
          );
        }
      }
      if (p.rootedTurns > 0) {
        pills.push(
          '<span class="pill pill-warn">' +
            escapeHtml(t('hud.pill_rooted', { turns: p.rootedTurns })) +
            '</span>'
        );
      }
      if (isToxic) {
        pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_toxic')) + '</span>');
      }
      if (state.pendingRoots.length > 0) {
        pills.push(
          '<span class="pill pill-warn">' +
            escapeHtml(t('hud.pill_root_warn', { turns: state.pendingRoots[0].turnsRemaining })) +
            '</span>'
        );
      }
      if (state.pendingAims && state.pendingAims.length > 0) {
        var playerSlingerAimed = false;
        var playerTongueAimed = false;
        var playerHookAimed = false;
        var playerBountyAimed = false;
        var playerShackleAimed = false;
        for (var ai = 0; ai < state.pendingAims.length; ai++) {
          var aObj = state.pendingAims[ai];
          var aimPreview = NS.Engine.getAimPreview(state, aObj);
          if (!aimPreview || aimPreview.hitType !== 'player') continue;
          if (aObj.kind === 'toad_tongue') playerTongueAimed = true;
          else if (aObj.kind === 'ferry_hook') playerHookAimed = true;
          else if (aObj.kind === 'bounty_bolt') playerBountyAimed = true;
          else if (aObj.kind === 'smith_shackle') playerShackleAimed = true;
          else if (aObj.kind === 'subpoena') pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_subpoena_warn')) + '</span>');
          else playerSlingerAimed = true;
        }
        if (playerSlingerAimed) {
          pills.push('<span class="pill pill-warn">' + escapeHtml(t('hud.pill_aim_warn')) + '</span>');
        }
        if (playerTongueAimed) {
          pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_tongue_warn')) + '</span>');
        }
        if (playerHookAimed) {
          pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_hook_warn')) + '</span>');
        }
        if (playerBountyAimed) {
          pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_bounty_aim_warn')) + '</span>');
        }
        if (playerShackleAimed) {
          pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_shackle_warn')) + '</span>');
        }
      }
      if (NS.Ferryman) {
        var floodWarnTurns = NS.Ferryman.getPlayerFloodWarnTurns(state);
        if (floodWarnTurns > 0) {
          pills.push(
            '<span class="pill pill-warn">' +
              escapeHtml(t('hud.pill_flood_warn', { turns: floodWarnTurns })) +
              '</span>'
          );
        }
      }
      if (state.pendingBursts && state.pendingBursts.length > 0) {
        var hasSlamBurst = false;
        var slamTurns = 1;
        var hasWispBurst = false;
        var wispTurns = 1;
        for (var bi = 0; bi < state.pendingBursts.length; bi++) {
          var housePill = HOUSE_PILLS[state.pendingBursts[bi].kind];
          if (housePill) {
            var housePillHtml = '<span class="pill pill-danger">' + escapeHtml(t(housePill, { turns: state.pendingBursts[bi].turnsRemaining || 1 })) + '</span>';
            if (pills.indexOf(housePillHtml) === -1) pills.push(housePillHtml);
          } else if (state.pendingBursts[bi].kind === 'smith_slam') {
            hasSlamBurst = true;
            slamTurns = state.pendingBursts[bi].turnsRemaining || 1;
          } else {
            hasWispBurst = true;
            wispTurns = state.pendingBursts[bi].turnsRemaining || 1;
          }
        }
        if (hasSlamBurst) {
          pills.push(
            '<span class="pill pill-danger">' +
              escapeHtml(t('hud.pill_slam_warn', { turns: slamTurns })) +
              '</span>'
          );
        }
        if (hasWispBurst) {
          pills.push(
            '<span class="pill pill-warn">' +
              escapeHtml(t('hud.pill_burst_warn', { turns: wispTurns })) +
              '</span>'
          );
        }
      }
      if (NS.MarshRules && NS.MarshRules.hasLatchedLeech(state)) {
        pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_latched')) + '</span>');
      }
      if (NS.MarshRules && NS.MarshRules.wouldFireHurtPlayerWithGas(state)) {
        pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_gas_warn')) + '</span>');
      }
      if (NS.ForestRules && NS.ForestRules.wouldFireCatchNearPlayer && NS.ForestRules.wouldFireCatchNearPlayer(state)) {
        pills.push('<span class="pill pill-danger">' + escapeHtml(t('hud.pill_grass_fire_warn')) + '</span>');
      }
      var visibleSmith = null;
      if (isForest && state.map && state.map.monsters) {
        for (var smi = 0; smi < state.map.monsters.length; smi++) {
          var sm = state.map.monsters[smi];
          if (sm.kind === 'smith' && sm.hp > 0 && NS.Engine.isMonsterVisible(state, sm)) {
            visibleSmith = sm;
            break;
          }
        }
      }
      if (visibleSmith && NS.Smith) {
        var smCooled = NS.Smith.isSmithCooled(visibleSmith);
        pills.push(
          '<span class="pill ' +
            (smCooled ? 'pill-buff' : 'pill-warn') +
            '">' +
            escapeHtml(
              smCooled
                ? t('hud.pill_smith_cooled', { turns: visibleSmith.cooledTurns })
                : t('hud.pill_smith_hot')
            ) +
            '</span>'
        );
      }
      if (!state.isTutorial && NS.Hints && NS.Hints.getHudHintPill) {
        var hintPill = NS.Hints.getHudHintPill(state, hintsEnabled);
        if (hintPill) {
          pills.push(
            '<span class="pill pill-hint">' +
              escapeHtml(t(hintPill.key, hintPill.params)) +
              '</span>'
          );
        }
      }
      els.statusPills.innerHTML = pills.join('');

      // Legend bar: show only monsters of the current area
      if (els.legendBar) {
        var isFerrymanFloor = isMarsh && curArea && curArea.bossKind === 'ferryman' && state.floor === curArea.lastFloor;
        var isSmithFloor = isForest && curArea && curArea.bossKind === 'smith' && state.floor === curArea.lastFloor;
        var smithLegendKey = 'legend.smith_hot';
        if (isSmithFloor && state.map && state.map.monsters && NS.Smith) {
          for (var sl = 0; sl < state.map.monsters.length; sl++) {
            if (state.map.monsters[sl].kind === 'smith' && state.map.monsters[sl].hp > 0) {
              smithLegendKey = NS.Smith.isSmithCooled(state.map.monsters[sl])
                ? 'legend.smith_cooled'
                : 'legend.smith_hot';
              break;
            }
          }
        }
        var legendItems = isHouse
          ? (state.floor === curArea.lastFloor ? ['bailiff', 'copyist'] : state.floor === 14 ? ['seal_bearer', 'pressman', 'copyist'] : ['copyist', 'pressman'])
              .map(function (k) { return [NS.Content.MONSTERS[k].glyph, 'monster.' + k + '.name']; })
              .concat(state.floor === 13 ? [['R', 'legend.wraith'], ['U', 'legend.bounty']] : [], [['!', 'legend.potion'], ['%', 'legend.oil'], ['/', 'legend.bolts']])
          : isSmithFloor
          ? [
              ['M', smithLegendKey],
              ['!', 'legend.potion'],
              ['%', 'legend.oil'],
              ['/', 'legend.bolts']
            ]
          : isForest
            ? [
                ['H', 'legend.hound'],
                ['U', 'legend.bounty'],
                ['C', 'monster.captain.name'],
                ['G', 'legend.cinder'],
                ['W', 'legend.wolf'],
                ['R', 'legend.wraith'],
                ['!', 'legend.potion'],
                ['%', 'legend.oil'],
                ['/', 'legend.bolts']
              ]
            : isFerrymanFloor
              ? [
                  ['N', 'legend.ferryman'],
                  ['D', 'legend.drowned'],
                  ['!', 'legend.potion'],
                  ['%', 'legend.oil'],
                  ['/', 'legend.bolts']
                ]
              : isMarsh
                ? [
                    ['L', 'legend.leech'],
                    ['T', 'legend.toad'],
                    ['F', 'legend.wisp'],
                    ['D', 'legend.drowned'],
                    ['S', 'legend.slinger'],
                    ['W', 'legend.wolf'],
                    ['!', 'legend.potion'],
                    ['%', 'legend.oil'],
                    ['/', 'legend.bolts']
                  ]
                : [
                    ['D', 'legend.drowned'],
                    ['W', 'legend.wolf'],
                    ['S', 'legend.slinger'],
                    ['R', 'legend.wraith'],
                    ['B', 'legend.boss'],
                    ['!', 'legend.potion'],
                    ['%', 'legend.oil'],
                    ['/', 'legend.bolts']
                  ];
        var legHtml = '';
        for (var lgi = 0; lgi < legendItems.length; lgi++) {
          legHtml +=
            '<span><strong>' +
            escapeHtml(legendItems[lgi][0]) +
            '</strong> ' +
            escapeHtml(t(legendItems[lgi][1])) +
            '</span>';
        }
        els.legendBar.innerHTML = legHtml;
      }

      // Gear
      if (p.gear.length === 0) {
        els.gearList.innerHTML = '<div class="empty-note">' + escapeHtml(t('hud.no_gear')) + '</div>';
      } else {
        var gHtml = '';
        for (var g = 0; g < p.gear.length; g++) {
          var gDef = NS.Content.getGearById(p.gear[g]);
          if (!gDef) continue;
          var gText = I18n.resolveGear(currentLang, gDef.id);
          var slotName = t('slot.' + (gDef.slotKey || gDef.slot.toLowerCase()));
          var gearImgUrl = NS.Sprites && NS.Sprites.getSpriteUrl('item_' + gDef.id);
          var gearIconHtml = gearImgUrl
            ? '<img class="gear-icon" src="' + escapeHtml(gearImgUrl) + '" alt="" />'
            : gDef.id === 'quenched_tongs'
              ? '<svg class="gear-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 20L15 8M18 20L9 8" stroke="#6c7882" stroke-width="2.4" stroke-linecap="round"/><path d="M9 8L7 4L11 5M15 8L17 4L13 5" fill="none" stroke="#9fd4ec" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.8" fill="#d4e9f5"/></svg>'
              : gDef.id === 'charcoal_ward'
                ? '<svg class="gear-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l4 8-2.5 8h-9L5 12z" fill="#3b3735" stroke="#a89f96" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="13.5" r="3.4" fill="#f09446"/><circle cx="12" cy="13.5" r="1.4" fill="#ffe29a"/></svg>'
                : '<span class="gear-icon" aria-hidden="true">' + escapeHtml(gDef.glyph || '♦') + '</span>';
          gHtml +=
            '<div class="item-row">' +
            gearIconHtml +
            '<strong>[' +
            escapeHtml(slotName) +
            '] ' +
            escapeHtml(gText.name) +
            '</strong><span>' +
            escapeHtml(gText.summary) +
            '</span></div>';
        }
        els.gearList.innerHTML = gHtml;
      }

      // Perks
      var skillUps = NS.Skills.getUpgrades(state);
      if (p.perks.length === 0 && skillUps.length === 0) {
        els.perkList.innerHTML = '<div class="empty-note">' + escapeHtml(t('hud.no_perks')) + '</div>';
      } else {
        var pkHtml = skillUps
          .map(function (u) {
            return (
              '<span class="perk-chip skill-chip" title="' + escapeHtml(t('skillup.' + u.id + '.desc')) + '">' +
              escapeHtml(t('hud.btn_skill', { name: t('skillup.' + u.id + '.name') })) + '</span>'
            );
          })
          .join('');
        for (var k = 0; k < p.perks.length; k++) {
          var pk = NS.Content.getPerkById(p.perks[k]);
          if (!pk) continue;
          var pkText = I18n.resolvePerk(currentLang, pk.id);
          pkHtml +=
            '<span class="perk-chip" title="' +
            escapeHtml(pkText.summary) +
            '">[' +
            escapeHtml(pkText.tag) +
            '] ' +
            escapeHtml(pkText.name) +
            '</span>';
        }
        els.perkList.innerHTML = pkHtml;
      }

      // Log (re-formatted dynamically in currentLang so old lines switch instantly)
      var logHtml = '';
      var startIdx = Math.max(0, state.log.length - 14);
      for (var li = startIdx; li < state.log.length; li++) {
        var entry = state.log[li];
        var lineText = I18n.resolveLogEntry(currentLang, entry);
        logHtml +=
          '<div class="log-line tone-' +
          escapeHtml(entry.tone) +
          '"><span class="log-turn">[' +
          entry.turn +
          ']</span> ' +
          escapeHtml(lineText) +
          '</div>';
      }
      els.messageLog.innerHTML = logHtml;
      els.messageLog.scrollTop = els.messageLog.scrollHeight;

      // Level-up modal
      if (state.status === 'levelup' && state.pendingPerks) {
        var cardsHtml = '';
        for (var pi = 0; pi < state.pendingPerks.length; pi++) {
          var perk = state.pendingPerks[pi];
          var pInfo = I18n.resolvePerk(currentLang, perk.id);
          var diagramHtml = '';
          if (perk.id === 'scorching_gale' || perk.id === 'wildfire_sweep') {
            var preview = NS.Engine.getFirePreviewForPerk(state.player, perk.id);
            var flameSet = {};
            for (var fi = 0; fi < preview.tiles.length; fi++) {
              flameSet[preview.tiles[fi].x + ',' + preview.tiles[fi].y] = true;
            }
            var cells = '';
            for (var py = 0; py < preview.height; py++) {
              for (var px = 0; px < preview.width; px++) {
                var isHunter = px === preview.hunterX && py === preview.hunterY;
                var isFlame = !!flameSet[px + ',' + py];
                var cls = isHunter
                  ? 'fire-cell fire-cell-hunter'
                  : isFlame
                    ? 'fire-cell fire-cell-flame'
                    : 'fire-cell';
                cells += '<span class="' + cls + '">' + (isHunter ? '▸' : '') + '</span>';
              }
            }
            diagramHtml =
              '<div class="perk-fire-preview" aria-label="' +
              escapeHtml(t('perk.fire_preview_label')) +
              '">' +
              '<div class="fire-mini-grid">' +
              cells +
              '</div></div>';
          }
          cardsHtml +=
            '<button class="perk-card" data-perk-index="' +
            pi +
            '">' +
            '<div class="perk-card-head"><span class="perk-key">[' +
            (pi + 1) +
            ']</span><span class="perk-tag">' +
            escapeHtml(pInfo.tag) +
            '</span></div>' +
            '<div class="perk-card-title">' +
            escapeHtml(pInfo.name) +
            '</div>' +
            '<div class="perk-card-desc">' +
            escapeHtml(pInfo.summary) +
            '</div>' +
            diagramHtml +
            '</button>';
        }
        renderPerkOverlayTitle(null);
        els.perkCards.innerHTML = cardsHtml;
        els.perkOverlay.classList.remove('hidden');
      } else if (!getSkillOffer()) {
        els.perkOverlay.classList.add('hidden');
      }

      // Wayside Shrine (Floor 3), Ash Altar (Floor 10) and the strongroom share one modal
      if (els.waypointOverlay && els.waypointCards) {
        if (state.status === 'waypoint' && state.pendingWaypoint && NS.Waypoint) {
          var wpChoices = NS.Waypoint.getWaypointChoices(state);
          var wpHtml = '';
          for (var wi = 0; wi < wpChoices.length; wi++) {
            var ch = wpChoices[wi];
            var pr = ch.preview;
            var previewLine = '';
            var extraBox = '';
            if (ch.id === 'rest') {
              previewLine = t('waypoint.rest.preview', {
                hpBefore: pr.hpBefore,
                hpAfter: pr.hpAfter,
                maxHp: pr.maxHp,
                toxBefore: pr.toxBefore
              });
            } else if (ch.id === 'supplies') {
              previewLine = t('waypoint.supplies.preview', {
                potBefore: pr.potBefore,
                potAfter: pr.potAfter,
                oilBefore: pr.oilBefore,
                oilAfter: pr.oilAfter,
                boltsBefore: pr.boltsBefore,
                boltsAfter: pr.boltsAfter,
                maxBolts: pr.maxBolts
              });
            } else if (ch.id === 'offering') {
              if (ch.disabled || !ch.relic) {
                previewLine = t('waypoint.offering.none');
              } else {
                var rText = I18n.resolveGear(currentLang, ch.relic.id);
                previewLine = t('waypoint.offering.preview', {
                  maxBefore: pr.maxHpBefore,
                  maxAfter: pr.maxHpFinal,
                  hpBefore: pr.hpBefore,
                  hpAfter: pr.hpFinal
                });
                extraBox =
                  '<div class="waypoint-relic-box">' +
                  escapeHtml(
                    t('waypoint.offering.relic_line', {
                      name: rText.name,
                      summary: rText.summary
                    })
                  ) +
                  '</div>';
              }
            }

            wpHtml +=
              '<button class="perk-card" type="button" data-waypoint-index="' +
              wi +
              '"' +
              (ch.disabled ? ' disabled' : '') +
              '>' +
              '<div class="perk-card-head"><span class="perk-key">[' +
              (wi + 1) +
              ']</span><span class="perk-tag">' +
              escapeHtml(t('waypoint.' + ch.id + '.tag')) +
              '</span></div>' +
              '<div class="perk-card-title">' +
              escapeHtml(t('waypoint.' + ch.id + '.title')) +
              '</div>' +
              '<div class="perk-card-desc">' +
              escapeHtml(t('waypoint.' + ch.id + '.desc')) +
              '</div>' +
              extraBox +
              '<div class="waypoint-card-preview">' +
              escapeHtml(previewLine) +
              '</div></button>';
          }
          showShrine('waypoint', wpHtml, false);
        } else if (state.status === 'strongroom') {
          showShrine('strongroom', buildStrongroomCards(), false);
        } else if (state.status === 'prop') {
          showPropCard();
        } else if (state.status === 'shrine2') {
          if (state.pendingShrine2 && state.pendingShrine2.stage === 'pact_pick') {
            showShrine('shrine2.pact_pick', buildAltarPactPickCards(), true);
          } else {
            showShrine('shrine2', buildAltarCards(), false);
          }
        } else {
          els.waypointOverlay.classList.add('hidden');
          shelfRead = false;
        }
      }

      // Two Roads choice modal (leaving village)
      if (els.routeOverlay && els.routeCards) {
        if (state.status === 'route' && state.pendingRoute && NS.Route) {
          var routeAreaId = state.pendingRoute.areaId;
          if (els.routeTitle) els.routeTitle.textContent = t('route.' + routeAreaId + '.title');
          if (els.routeStory) els.routeStory.textContent = t('route.' + routeAreaId + '.story');
          var rChoices = NS.Route.getRouteChoices(state);
          var rHtml = '';
          for (var ri = 0; ri < rChoices.length; ri++) {
            var rCh = rChoices[ri];
            var tagCls = rCh.id === 'risky' ? 'perk-tag route-tag-risky' : 'perk-tag route-tag-safe';
            var effLines = '';
            for (var ei = 0; ei < rCh.effects.length; ei++) {
              var ef = rCh.effects[ei];
              effLines += '<div>' + escapeHtml(t(ef.key, ef.params)) + '</div>';
            }
            rHtml +=
              '<button class="perk-card" type="button" data-route-index="' +
              ri +
              '">' +
              '<div class="perk-card-head"><span class="perk-key">[' +
              (ri + 1) +
              ']</span><span class="' +
              tagCls +
              '">' +
              escapeHtml(t(rCh.tagKey)) +
              '</span></div>' +
              '<div class="perk-card-title">' +
              escapeHtml(t(rCh.titleKey)) +
              '</div>' +
              '<div class="perk-card-desc route-card-story">' +
              escapeHtml(t(rCh.storyKey)) +
              '</div>' +
              '<div class="waypoint-card-preview route-card-effects">' +
              effLines +
              '</div></button>';
          }
          els.routeCards.innerHTML = rHtml;
          if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
          els.routeOverlay.classList.remove('hidden');
        } else {
          els.routeOverlay.classList.add('hidden');
        }
      }

      // End screen (never triggered by tutorial)
      if (!state.isTutorial && (state.status === 'dead' || state.status === 'victory') && !runRecorded) {
        runRecorded = true;
        cursesJustUnlocked = false;
        houseJustUnlocked = false;
        var won = NS.Office.hasWon(state);
        if (won && state.floor >= 12 && !(state.story && state.story.trapdoor)) houseJustUnlocked = !knowsHouse(NS.Storage.loadUnlocks());
        if (won && state.floor >= 12) NS.Storage.grantUnlock(NS.Office.UNLOCK_ID);
        if (won && state.difficulty !== 'easy' && state.floor >= NS.Curses.CURSE_CONFIG.unlockFloor) {
          cursesJustUnlocked = !NS.Curses.isUnlocked();
          NS.Storage.grantUnlock(NS.Curses.UNLOCK_ID);
        }
        if (state.status === 'victory' && state.victoryPayout && state.victoryPayout.areaUnlockId) {
          var vGrant = NS.Storage.grantUnlock(state.victoryPayout.areaUnlockId);
          state.victoryPayout.earnedUnlockId = vGrant.isNew ? state.victoryPayout.areaUnlockId : null;
        }
        syncBestiary(state, []);
        lastMeritSummary = NS.Progress ? NS.Progress.awardRunMerit(state) : null;
        lastScore = NS.Records.recordScore(state, Date.now());
        NS.VillageHeard.recordRun(state);
        // With a checkpoint the saved run becomes the village again, so Continue works too
        retryReady = NS.Records.prepareRetry(state);
        if (!retryReady) {
          NS.Save.clearSave();
          NS.Records.clearCheckpoint();
        }
        var runRecord = {
          victory: won,
          difficulty: state.difficulty || 'normal',
          kit: state.kit || 'prisoner',
          seed: state.seed,
          floor: state.floor,
          kills: state.kills,
          turns: state.turns,
          causeOfDeath: state.causeOfDeath,
          causeOfDeathInfo: state.causeOfDeathInfo
        };
        lastEarlyDeaths = NS.Storage.recordRunForEasyOffer(runRecord);
        // Runs helped by a checkpoint stay out of the best single-life record
        lastSavedBest = state.retries > 0
          ? { best: NS.Storage.loadBestRun(), isNewBest: false }
          : NS.Storage.saveRunResult(runRecord);
        renderEndScreen(true);
      }

      updateTutorialPanel();
      updateBossGuide();
    }

    function persistCurrentRun() {
      if (!NS.Save || !state || state.isTutorial) return;
      // A finished run is settled once, together with its score, in updateHud
      if (state.status === 'dead' || state.status === 'victory') return;
      NS.Records.noteProgress(state);
      NS.Records.captureCheckpoint(state);
      NS.Save.saveGame(state);
    }

    function scheduleVillageReveal() {
      leaveConfirmOpen = false;
      var delayMs = prefersReducedMotion() ? 0 : 950;
      if (delayMs <= 0) {
        villageTransitionPending = false;
        renderVillageScreen();
        focusFirstVillageControl();
        return;
      }
      villageTransitionPending = true;
      villageDelayTimer = setTimeout(function () {
        villageDelayTimer = null;
        villageTransitionPending = false;
        if (state && state.status === 'village') {
          renderVillageScreen();
          focusFirstVillageControl();
        }
      }, delayMs);
    }

    function formatPotionText(pv, forConfirm) {
      if (!pv) return '';
      var netStr = (pv.netFromHp > 0 ? '+' : '') + pv.netFromHp;
      if (pv.overLimit) {
        if (pv.fatal) {
          return t(forConfirm ? 'hud.potion_confirm_fatal' : 'hud.potion_preview_fatal', {
            healed: pv.healed,
            loss: pv.toxLoss,
            kept: pv.keptHp,
            max: pv.maxHp
          });
        }
        return t(forConfirm ? 'hud.potion_confirm_toxic' : 'hud.potion_preview_toxic', {
          healed: pv.healed,
          loss: pv.toxLoss,
          net: netStr,
          kept: pv.keptHp,
          max: pv.maxHp
        });
      }
      return t('hud.potion_preview', {
        healed: pv.healed,
        kept: pv.keptHp,
        max: pv.maxHp
      });
    }

    function clearPotionArm() {
      if (!potionArmed) return;
      potionArmed = null;
      if (els.btnPotion) els.btnPotion.classList.remove('btn-armed');
      updateHpBar();
    }

    function updateHpBar() {
      if (!state || !state.player) return;
      var p = state.player;
      var maxHp = Math.max(1, p.maxHp);
      els.hpText.textContent = p.hp + ' / ' + p.maxHp;
      var curPct = Math.max(0, Math.min(100, (p.hp / maxHp) * 100));
      els.hpFill.style.width = curPct + '%';

      var showPv =
        (potionHover || !!potionArmed || phonePotionPreview) &&
        state.status === 'playing' &&
        p.potions > 0 &&
        p.hp < p.maxHp;
      var pv = showPv ? NS.Look.potionPreview(state) : null;
      var gainLeft = curPct;
      var gainWidth = 0;
      var spentLeft = curPct;
      var spentWidth = 0;

      if (pv) {
        var healedPct = Math.max(0, Math.min(100, (pv.healedHp / maxHp) * 100));
        var keptPct = Math.max(0, Math.min(100, (pv.keptHp / maxHp) * 100));
        gainLeft = curPct;
        gainWidth = Math.max(0, healedPct - curPct);
        if (pv.toxLoss > 0 && healedPct > 0) {
          spentLeft = keptPct;
          spentWidth = Math.max(0, healedPct - keptPct);
        }
      } else {
        var toxSpent = NS.Look.playerToxicSpent ? NS.Look.playerToxicSpent(state) : 0;
        if (toxSpent > 0 && p.hp > 0) {
          var safeHp = Math.max(0, p.hp - toxSpent);
          var safePct = Math.max(0, Math.min(100, (safeHp / maxHp) * 100));
          spentLeft = safePct;
          spentWidth = Math.max(0, curPct - safePct);
        }
      }

      if (els.hpGain) {
        els.hpGain.style.left = gainLeft + '%';
        els.hpGain.style.width = gainWidth + '%';
      }
      if (els.hpSpent) {
        els.hpSpent.style.left = spentLeft + '%';
        els.hpSpent.style.width = spentWidth + '%';
      }
      if (els.hpTrack) {
        var curTox = NS.Look.playerToxicSpent ? NS.Look.playerToxicSpent(state) : 0;
        els.hpTrack.title = curTox > 0
          ? t('hud.hp_tox_title', { loss: curTox, kept: Math.max(0, p.hp - curTox), max: p.maxHp })
          : '';
      }
    }

    function requestPotionAction() {
      if (!state || state.status !== 'playing' || helpOpen || bestiaryOpen || villageTransitionPending || activeCutscene) return;
      var p = state.player;
      var isPhoneActive = !!(phone && phone.isOn());
      if (!isPhoneActive && p.potions > 0 && p.hp < p.maxHp) {
        var pv = NS.Look.potionPreview(state);
        var turnKey = state.seed + '/' + state.turns;
        if (pv && pv.overLimit) {
          if (potionArmed && potionArmed.turnKey === turnKey) {
            clearPotionArm();
            dispatchAction({ type: 'potion' });
            return;
          }
          potionArmed = { turnKey: turnKey };
          if (els.btnPotion) els.btnPotion.classList.add('btn-armed');
          updateHpBar();
          updateLook();
          return;
        }
      }
      clearPotionArm();
      dispatchAction({ type: 'potion' });
    }

    // --- Look line: free, never spends a turn ---
    // The pointer wins while it rests on a monster; otherwise the one picked with [L].
    function updateLook() {
      if (getCurrentScreen() !== 'playing') {
        lookKeyId = null;
        lookId = null;
        if (lookSeen !== '') {
          els.lookLine.textContent = '';
          els.lookLine.classList.remove('warn');
        }
        lookSeen = '';
        return;
      }
      var target = null;
      var tile = lookPoint ? renderer.tileAtPoint(lookPoint.x, lookPoint.y) : null;
      if (tile) target = NS.Look.findVisibleAt(state, tile.x, tile.y);
      if (!target && lookKeyId) target = NS.Look.findVisible(state, lookKeyId);
      if (!target) lookKeyId = null;
      lookId = target ? target.id : null;

      var p = state.player;
      var potMode = potionArmed ? 'arm' : (potionHover && !target && p.potions > 0 && p.hp < p.maxHp ? 'hov' : '');
      var seen = [currentLang, state.seed, state.turns, lookId, target && target.hp, p.hp, p.toxicity, p.blade, potMode].join('|');
      if (seen === lookSeen) return;
      lookSeen = seen;
      if (potMode) {
        var pv = NS.Look.potionPreview(state);
        if (pv) {
          els.lookLine.classList.remove('idle');
          els.lookLine.classList.toggle('warn', !!pv.overLimit);
          els.lookLine.textContent = formatPotionText(pv, potMode === 'arm');
          return;
        }
      }
      els.lookLine.classList.remove('warn');
      els.lookLine.classList.toggle('idle', !target);
      if (!target) {
        els.lookLine.textContent = t('look.idle');
        return;
      }
      var info = NS.Look.describe(state, target);
      var name = I18n.resolveMonsterName(currentLang, info.kind, info.bossIndex, info.name);
      els.lookLine.textContent = t('look.line', {
        name: info.elite ? t('elite.' + info.elite + '.name') + ' ' + name : name,
        hp: info.hp,
        max: info.maxHp,
        mine: NS.Look.formatRange(info.toKill),
        theirs: NS.Look.formatRange(info.toDie)
      });
    }

    function dispatchAction(action) {
      if (!state || (state.status !== 'playing' && !(state.status === 'prop' && action.type === 'prop'))) return;
      if (helpOpen || bestiaryOpen || villageTransitionPending || activeCutscene) return;
      clearPotionArm();
      if (state.isTutorial && NS.Tutorial) {
        if (tutSkipConfirmOpen) {
          tutSkipConfirmOpen = false;
        }
        var tRes = NS.Tutorial.stepTurn(state, action);
        if (tRes.events && tRes.events.length > 0) {
          renderer.spawnEvents(tRes.events, state);
        }
        NS.Sound.playTurn(tRes.events, action, tRes.acted !== false);
        if (tRes.completed || state.status === 'tutorial_complete') {
          NS.Storage.saveTutorialDone(true);
          updateHud();
          if (els.tutorialCompleteOverlay) {
            els.tutorialCompleteOverlay.classList.remove('hidden');
            if (els.tutBeginGameBtn) els.tutBeginGameBtn.focus();
          }
          return;
        }
        updateHud();
        return;
      }

      var prevStatus = state.status;
      var prevFloor = state.floor;
      var res = NS.Engine.stepTurn(state, action);
      if (res.events && res.events.length > 0) {
        renderer.spawnEvents(res.events, state);
      }
      NS.Sound.playTurn(res.events, action, res.acted);

      syncBestiary(state, res.events);

      if (prevStatus !== 'village' && state.status === 'village') {
        if (state.village && state.village.areaUnlockId) {
          var grantRes = NS.Storage.grantUnlock(state.village.areaUnlockId);
          state.village.earnedUnlockId = grantRes.isNew ? state.village.areaUnlockId : null;
        }
        persistCurrentRun();
        updateHud();
        scheduleVillageReveal();
        return;
      }

      if (res.acted) {
        persistCurrentRun();
      }
      updateHud();
      // The trapdoor and the Bailiff's half-way turn come up in the middle of a floor
      if (state.floor !== prevFloor || state.floor >= 12) {
        maybeOpenCutscene();
      }
    }

    // ---- Walk On (computers) ----

    function walkNote(text) {
      var el = document.getElementById('walk-note');
      if (!el) return;
      clearTimeout(walkNoteTimer);
      el.textContent = text || '';
      el.classList.toggle('hidden', !text);
      if (text) walkNoteTimer = setTimeout(function () { walkNote(''); }, NS.Touch.CONFIG.armMs);
    }

    function canWalkOn() {
      return !!state && state.status === 'playing' && !(phone && phone.isOn()) && !helpOpen && !bestiaryOpen &&
        !scoresOpen && !villageTransitionPending && !activeCutscene && !tutSkipConfirmOpen;
    }

    function startWalkOn(walk) {
      walk.state = state;
      walk.floor = state.floor;
      walk.i = 0;
      walk.at = 0;
      walkOn = walk;
      stepWalkOn(nowMs());
    }

    function stepWalkOn(at) {
      var walk = walkOn;
      if (!walk || at < walk.at) return;
      if (!canWalkOn() || walk.state !== state || walk.floor !== state.floor) {
        walkOn = null;
        return;
      }
      var next = NS.WalkOn.nextStep(state, walk);
      if (!next) {
        walkOn = null;
        return;
      }
      var before = NS.WalkOn.snapshot(state);
      dispatchAction({ type: 'move', dx: next.x - state.player.x, dy: next.y - state.player.y });
      var stop = NS.WalkOn.stopReason(before, NS.WalkOn.snapshot(state), next);
      walk.i++;
      walk.at = at + NS.Touch.CONFIG.walkMs;
      if (stop || (walk.path && walk.i >= walk.path.length)) walkOn = null;
    }

    function runOn(dx, dy) {
      if (!canWalkOn()) return;
      var walk = { dir: { dx: dx, dy: dy } };
      walkNote(NS.WalkOn.nextStep(state, walk) ? '' : t('walk.refuse_run'));
      startWalkOn(walk);
    }

    function clickTile(tile) {
      var plan = NS.WalkOn.planClick(state, tile.x, tile.y);
      var key = tile.x + ',' + tile.y;
      var sure = !!walkAsk && walkAsk.key === key && walkAsk.turns === state.turns &&
        nowMs() - walkAsk.at <= NS.Touch.CONFIG.armMs;
      walkAsk = null;
      walkNote('');
      if (plan.kind === 'confirm') {
        if (!sure) {
          walkAsk = { key: key, turns: state.turns, at: nowMs() };
          walkNote(t('walk.confirm_' + plan.reason, { turns: plan.turns }));
          return;
        }
        plan = plan.then;
      }
      if (plan.kind === 'move') dispatchAction({ type: 'move', dx: plan.dx, dy: plan.dy });
      else if (plan.kind === 'walk') startWalkOn({ path: plan.path });
      else if (plan.kind === 'look') { lookPoint = null; lookKeyId = plan.id; }
      else if (plan.kind === 'refuse') walkNote(t('walk.refuse_' + plan.reason));
    }

    function handleWaypointChoice(index) {
      if (!state || helpOpen || bestiaryOpen || activeCutscene) return;
      if (state.status === 'prop') {
        // The card after the last choice walks away
        if (index === NS.Props.getOffer(state).choices.length) handleStrongroomLeave();
        else dispatchAction({ type: 'prop', index: index });
        return;
      }
      var atAltar = state.status === 'shrine2';
      var atBars = state.status === 'strongroom';
      if (!atAltar && !atBars && state.status !== 'waypoint') return;
      var res = atAltar
        ? NS.Engine.chooseShrine2(state, index)
        : atBars
          ? NS.Engine.chooseStrongroom(state, index)
          : NS.Engine.chooseWaypoint(state, index);
      if (res && res.ok) {
        if (atBars) NS.Sound.sfx('relic');
        syncBestiary(state, []);
        persistCurrentRun();
        updateHud();
      }
    }

    function handleStrongroomLeave() {
      if (!state || helpOpen || bestiaryOpen || activeCutscene) return;
      if (NS.Strongroom.leave(state) || NS.Props.leave(state)) updateHud();
    }

    function handleShelfRead() {
      if (!state || state.status !== 'strongroom' || helpOpen || bestiaryOpen || activeCutscene) return;
      shelfRead = true;
      updateHud();
    }

    function handleShrine2Back() {
      if (!state || state.status !== 'shrine2' || helpOpen || bestiaryOpen || activeCutscene) return;
      if (NS.Engine.backFromShrine2Pact && NS.Engine.backFromShrine2Pact(state)) {
        persistCurrentRun();
        updateHud();
      }
    }

    function handleCycleBolt() {
      if (!state || state.status !== 'playing' || helpOpen || villageTransitionPending || activeCutscene) return;
      var res = NS.Engine.cycleBoltType(state);
      if (res.changed) {
        persistCurrentRun();
      }
      updateHud();
    }

    function handlePerkChoice(index) {
      if (!state || helpOpen || bestiaryOpen || activeCutscene) return;
      if (getSkillOffer()) {
        if (!NS.Skills.chooseUpgrade(state, index).ok) return;
        NS.Sound.sfx('levelup');
        persistCurrentRun();
        updateHud();
        renderVillageScreen();
        focusFirstVillageControl();
        return;
      }
      if (state.status !== 'levelup') return;
      var res = NS.Engine.choosePerk(state, index);
      if (res.ok) {
        persistCurrentRun();
        updateHud();
        maybeOpenCutscene();
      }
    }

    function handleVillageBuy(itemId) {
      if (!state || state.status !== 'village' || villageTransitionPending) return;
      var res = NS.Village.buyShopItem(state, itemId);
      if (res.ok) {
        NS.Sound.sfx('silver');
        leaveConfirmOpen = false;
        persistCurrentRun();
        updateHud();
        renderVillageScreen();
      }
    }

    function handleVillageLeave(force) {
      if (!state || state.status !== 'village' || villageTransitionPending) return;
      if (!force && NS.Village.hasAffordablePurchase(state)) {
        leaveConfirmOpen = true;
        renderVillageScreen();
        if (els.villageLeaveConfirmNo) els.villageLeaveConfirmNo.focus();
        return;
      }
      leaveConfirmOpen = false;
      if (NS.Route && NS.Route.hasRouteChoiceForVillage(state)) {
        var openRes = NS.Route.openRouteChoice(state);
        if (openRes && openRes.ok) {
          if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
          persistCurrentRun();
          updateHud();
          return;
        }
      }
      var res = NS.Village.leaveVillage(state);
      if (!res.ok) return;
      if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
      if (res.outcome === 'next_area') {
        renderer.clearEffects();
        renderer.snapCamera(state);
        syncBestiary(state, []);
      }
      persistCurrentRun();
      updateHud();
      if (res.outcome === 'next_area') {
        maybeOpenCutscene();
      }
    }

    function handleRouteChoice(index) {
      if (!state || state.status !== 'route' || helpOpen || bestiaryOpen || !NS.Route) return;
      var res = NS.Route.chooseRoute(state, index);
      if (!res || !res.ok) return;
      if (els.routeOverlay) els.routeOverlay.classList.add('hidden');
      if (els.villageOverlay) els.villageOverlay.classList.add('hidden');
      if (res.outcome === 'next_area') {
        renderer.clearEffects();
        renderer.snapCamera(state);
        syncBestiary(state, []);
      }
      persistCurrentRun();
      updateHud();
      if (res.outcome === 'next_area') {
        maybeOpenCutscene();
      }
    }

    function handleRouteCancel() {
      if (!state || state.status !== 'route' || helpOpen || bestiaryOpen || !NS.Route) return;
      var res = NS.Route.cancelRouteChoice(state);
      if (!res || !res.ok) return;
      if (els.routeOverlay) els.routeOverlay.classList.add('hidden');
      leaveConfirmOpen = false;
      persistCurrentRun();
      updateHud();
      renderVillageScreen();
      if (els.villageLeaveBtn) els.villageLeaveBtn.focus();
    }

    function setHelpTab(idx) {
      helpTab = idx === 2 ? 2 : idx === 1 ? 1 : 0;
      if (els.helpPage0) els.helpPage0.classList.toggle('hidden', helpTab !== 0);
      if (els.helpPage1) els.helpPage1.classList.toggle('hidden', helpTab !== 1);
      if (els.helpPage2) els.helpPage2.classList.toggle('hidden', helpTab !== 2);
      if (els.helpTab0) {
        els.helpTab0.classList.toggle('active', helpTab === 0);
        els.helpTab0.setAttribute('aria-selected', helpTab === 0 ? 'true' : 'false');
      }
      if (els.helpTab1) {
        els.helpTab1.classList.toggle('active', helpTab === 1);
        els.helpTab1.setAttribute('aria-selected', helpTab === 1 ? 'true' : 'false');
      }
      if (els.helpTab2) {
        els.helpTab2.classList.toggle('active', helpTab === 2);
        els.helpTab2.setAttribute('aria-selected', helpTab === 2 ? 'true' : 'false');
      }
    }

    function toggleHelp(force) {
      if (!els.titleOverlay.classList.contains('hidden')) return;
      helpOpen = typeof force === 'boolean' ? force : !helpOpen;
      if (helpOpen) setHelpTab(helpTab);
      els.helpOverlay.classList.toggle('hidden', !helpOpen);
    }

    function getCurrentScreen() {
      if (!els.titleOverlay.classList.contains('hidden')) return 'title';
      if (els.tutorialCompleteOverlay && !els.tutorialCompleteOverlay.classList.contains('hidden')) {
        return 'tutorial_complete';
      }
      if (!state) return 'title';
      if (state.status === 'tutorial_complete') return 'tutorial_complete';
      if (state.status === 'dead' || state.status === 'victory') return 'end';
      if (state.status === 'village') return getSkillOffer() ? 'levelup' : 'village';
      if (state.status === 'route') return 'route';
      if (state.status === 'waypoint' || state.status === 'shrine2') return 'waypoint';
      if (state.status === 'strongroom') return 'strongroom';
      if (state.status === 'prop') return 'prop';
      if (state.status === 'levelup') return 'levelup';
      return 'playing';
    }

    // Event listeners
    if (els.langToggleTop) {
      els.langToggleTop.addEventListener('click', handleLangToggleClick);
    }
    if (els.langToggleTitle) {
      els.langToggleTitle.addEventListener('click', handleLangToggleClick);
    }

    els.rerollBtn.addEventListener('click', function () {
      previewSeed = generateRandomSeedLabel();
      els.seedInput.value = '';
      pendingNewSeed = null;
      if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      updateContractPreview(previewSeed);
    });

    els.seedInput.addEventListener('input', function () {
      var val = els.seedInput.value.trim();
      pendingNewSeed = null;
      if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      updateContractPreview(val || previewSeed);
    });

    els.newHuntBtn.addEventListener('click', openSetup);
    els.setupBackBtn.addEventListener('click', closeSetup);
    els.startBtn.addEventListener('click', function (ev) {
      // The second half of a double tap on "Take the Job" must not start the hunt
      if (ev.detail > 0 && Date.now() - setupOpenedAt < 350) return;
      requestNewRun();
    });

    if (els.tutorialBtn) {
      els.tutorialBtn.addEventListener('click', function () {
        startTutorial();
      });
    }
    if (els.diffNormalBtn) {
      els.diffNormalBtn.addEventListener('click', function () {
        setDifficultyChoice('normal');
      });
      els.diffNormalBtn.addEventListener('keydown', function (ev) {
        if (ev.code === 'ArrowRight') {
          ev.preventDefault();
          setDifficultyChoice('easy');
          if (els.diffEasyBtn) els.diffEasyBtn.focus();
        }
      });
    }
    if (els.diffEasyBtn) {
      els.diffEasyBtn.addEventListener('click', function () {
        setDifficultyChoice('easy');
      });
      els.diffEasyBtn.addEventListener('keydown', function (ev) {
        if (ev.code === 'ArrowLeft') {
          ev.preventDefault();
          setDifficultyChoice('normal');
          if (els.diffNormalBtn) els.diffNormalBtn.focus();
        }
      });
    }
    if (els.titleHintsBtn) {
      els.titleHintsBtn.addEventListener('click', toggleHintsSetting);
    }
    if (els.helpHintsBtn) {
      els.helpHintsBtn.addEventListener('click', toggleHintsSetting);
    }
    if (els.titleEffectsBtn) {
      els.titleEffectsBtn.addEventListener('click', cycleVisualEffects);
    }
    if (els.helpEffectsBtn) {
      els.helpEffectsBtn.addEventListener('click', cycleVisualEffects);
    }
    if (els.titleMotionBtn) {
      els.titleMotionBtn.addEventListener('click', toggleReducedMotionSetting);
    }
    if (els.helpMotionBtn) {
      els.helpMotionBtn.addEventListener('click', toggleReducedMotionSetting);
    }
    if (els.kitButtons) {
      els.kitButtons.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-kit-id]');
        if (!btn) return;
        selectKitChoice(btn.getAttribute('data-kit-id'));
      });
      els.kitButtons.addEventListener('keydown', function (ev) {
        if (ev.code !== 'ArrowLeft' && ev.code !== 'ArrowRight') return;
        var btns = Array.prototype.slice.call(els.kitButtons.querySelectorAll('[data-kit-id]'));
        var idx = btns.indexOf(document.activeElement);
        if (idx === -1 || btns.length === 0) return;
        ev.preventDefault();
        var next = ev.code === 'ArrowRight'
          ? (idx + 1) % btns.length
          : (idx - 1 + btns.length) % btns.length;
        btns[next].focus();
      });
    }
    els.curseButtons.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-curse-id]');
      if (btn) toggleCurse(btn.getAttribute('data-curse-id'));
    });
    els.checkpointBtn.addEventListener('click', function () {
      checkpointsOn = !checkpointsOn;
      NS.Records.saveCheckpointsOn(checkpointsOn);
      updateSettingsUI();
    });
    document.getElementById('title-scores-btn').addEventListener('click', openScores);
    document.getElementById('end-scores-btn').addEventListener('click', openScores);
    document.getElementById('scores-close-btn').addEventListener('click', closeScores);
    els.scoresOverlay.addEventListener('click', function (ev) {
      var tab = ev.target.closest('[data-score-board]');
      if (!tab) return;
      scoresBoard = tab.getAttribute('data-score-board');
      renderScores();
    });
    els.scoresName.addEventListener('input', function () {
      NS.Records.saveName(els.scoresName.value, lastScore);
      renderScores();
    });
    if (els.titleBestiaryBtn) {
      els.titleBestiaryBtn.addEventListener('click', openBestiary);
    }
    if (els.helpBestiaryBtn) {
      els.helpBestiaryBtn.addEventListener('click', openBestiary);
    }
    if (els.bestiaryCloseBtn) {
      els.bestiaryCloseBtn.addEventListener('click', closeBestiary);
    }
    if (els.bestiaryGrid) {
      els.bestiaryGrid.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-bestiary-idx]');
        if (!btn) return;
        bestiarySelectedIdx = parseInt(btn.getAttribute('data-bestiary-idx'), 10) || 0;
        renderBestiary();
      });
    }
    if (els.waypointCards) {
      els.waypointCards.addEventListener('click', function (ev) {
        if (ev.target.closest('[data-shrine2-back]')) {
          handleShrine2Back();
          return;
        }
        if (ev.target.closest('[data-strongroom-leave], [data-prop-leave]')) {
          handleStrongroomLeave();
          return;
        }
        if (ev.target.closest('[data-strongroom-shelf]')) {
          handleShelfRead();
          return;
        }
        var btn = ev.target.closest('[data-waypoint-index]');
        if (!btn || btn.disabled) return;
        handleWaypointChoice(parseInt(btn.getAttribute('data-waypoint-index'), 10));
      });
    }
    if (els.routeCards) {
      els.routeCards.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-route-index]');
        if (!btn || btn.disabled) return;
        handleRouteChoice(parseInt(btn.getAttribute('data-route-index'), 10));
      });
    }
    if (els.routeBackBtn) {
      els.routeBackBtn.addEventListener('click', function () {
        handleRouteCancel();
      });
    }
    if (els.tutSkipBtn) {
      els.tutSkipBtn.addEventListener('click', function () {
        tutSkipConfirmOpen = !tutSkipConfirmOpen;
        updateTutorialPanel();
        if (tutSkipConfirmOpen && els.tutSkipYesBtn) els.tutSkipYesBtn.focus();
      });
    }
    if (els.tutSkipYesBtn) {
      els.tutSkipYesBtn.addEventListener('click', function () {
        finishOrSkipTutorial(true);
      });
    }
    if (els.tutSkipNoBtn) {
      els.tutSkipNoBtn.addEventListener('click', function () {
        tutSkipConfirmOpen = false;
        updateTutorialPanel();
      });
    }
    if (els.tutBeginGameBtn) {
      els.tutBeginGameBtn.addEventListener('click', function () {
        finishOrSkipTutorial(true);
      });
    }
    if (els.tutBackTitleBtn) {
      els.tutBackTitleBtn.addEventListener('click', function () {
        finishOrSkipTutorial(false);
      });
    }

    if (els.continueBtn) {
      els.continueBtn.addEventListener('click', function () {
        continueSavedRun();
      });
    }
    if (els.overwriteConfirmBtn) {
      els.overwriteConfirmBtn.addEventListener('click', function () {
        var seedToUse = pendingNewSeed || els.seedInput.value.trim() || previewSeed;
        startNewRun(seedToUse);
      });
    }
    if (els.overwriteCancelBtn) {
      els.overwriteCancelBtn.addEventListener('click', function () {
        pendingNewSeed = null;
        if (els.overwriteConfirm) els.overwriteConfirm.classList.add('hidden');
      });
    }

    if (els.villageOverlay) {
      els.villageOverlay.addEventListener('click', function (ev) {
        var shopBtn = ev.target.closest('[data-shop-id]');
        if (shopBtn && !shopBtn.disabled) {
          handleVillageBuy(shopBtn.getAttribute('data-shop-id'));
        }
      });
    }
    if (els.villageLeaveBtn) {
      els.villageLeaveBtn.addEventListener('click', function () {
        handleVillageLeave(false);
      });
    }
    if (els.villageLeaveConfirmYes) {
      els.villageLeaveConfirmYes.addEventListener('click', function () {
        handleVillageLeave(true);
      });
    }
    if (els.villageLeaveConfirmNo) {
      els.villageLeaveConfirmNo.addEventListener('click', function () {
        leaveConfirmOpen = false;
        renderVillageScreen();
        if (els.villageLeaveBtn) els.villageLeaveBtn.focus();
      });
    }

    if (els.cutsceneNextBtn) {
      els.cutsceneNextBtn.addEventListener('click', function () {
        advanceCutscene();
      });
    }
    if (els.replayIntroBtn) {
      els.replayIntroBtn.addEventListener('click', function () {
        openCutscene(NS.Cutscenes.INTRO_STAGE, selectedKit);
      });
    }
    if (els.cutsceneOverlay) {
      // The intro fills the screen, so a click anywhere moves it on. The short wait keeps
      // a double-click on Start from eating the first beat.
      els.cutsceneOverlay.addEventListener('click', function (ev) {
        if (!activeCutscene || !activeCutscene.cutscene.scenes || ev.target.closest('button')) return;
        if (Date.now() - cutsceneOpenedAt > 350) advanceCutscene();
      });
    }
    if (els.cutsceneSkipBtn) {
      els.cutsceneSkipBtn.addEventListener('click', function () {
        closeCutscene();
      });
    }

    els.helpToggleBtn.addEventListener('click', function () {
      toggleHelp();
    });
    els.helpCloseBtn.addEventListener('click', function () {
      toggleHelp(false);
    });
    if (els.helpTab0) {
      els.helpTab0.addEventListener('click', function () {
        setHelpTab(0);
      });
    }
    if (els.helpTab1) {
      els.helpTab1.addEventListener('click', function () {
        setHelpTab(1);
      });
    }
    if (els.helpTab2) {
      els.helpTab2.addEventListener('click', function () {
        setHelpTab(2);
      });
    }

    els.newRunBtn.addEventListener('click', function () {
      showTitleScreen();
    });

    els.endRestartBtn.addEventListener('click', function () {
      startNewRun(generateRandomSeedLabel(), selectedDifficulty);
    });

    if (els.endTutorialBtn) {
      els.endTutorialBtn.addEventListener('click', function () {
        startTutorial(generateRandomSeedLabel());
      });
    }
    if (els.endTryEasyBtn) {
      els.endTryEasyBtn.addEventListener('click', function () {
        setDifficultyChoice('easy');
        NS.Storage.saveEarlyNormalDeaths(0);
        startNewRun(generateRandomSeedLabel(), 'easy');
      });
    }

    els.endRetryBtn.addEventListener('click', continueSavedRun);

    els.endTitleBtn.addEventListener('click', function () {
      showTitleScreen();
    });

    els.bladeSteel.addEventListener('click', function () {
      dispatchAction({ type: 'swap_blade', blade: 'steel' });
    });
    els.bladeSilver.addEventListener('click', function () {
      dispatchAction({ type: 'swap_blade', blade: 'silver' });
    });
    if (els.btnCrossbow) {
      els.btnCrossbow.addEventListener('click', function () {
        dispatchAction({ type: 'crossbow' });
      });
    }
    if (els.btnBoltCycle) {
      els.btnBoltCycle.addEventListener('click', function () {
        handleCycleBolt();
      });
    }
    els.btnPotion.addEventListener('click', function () {
      requestPotionAction();
    });
    ['pointerenter', 'focus'].forEach(function (evName) {
      els.btnPotion.addEventListener(evName, function () {
        if (phone && phone.isOn()) return;
        potionHover = true;
        updateHpBar();
        updateLook();
      });
    });
    ['pointerleave', 'blur'].forEach(function (evName) {
      els.btnPotion.addEventListener(evName, function () {
        potionHover = false;
        updateHpBar();
        updateLook();
      });
    });
    els.btnOil.addEventListener('click', function () {
      dispatchAction({ type: 'oil' });
    });
    els.btnSkill.addEventListener('click', function () {
      dispatchAction({ type: 'skill' });
    });
    els.btnFire.addEventListener('click', function () {
      dispatchAction({ type: 'fire' });
    });
    els.btnStairs.addEventListener('click', function () {
      dispatchAction({ type: 'stairs' });
    });

    els.perkCards.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-perk-index]');
      if (!btn) return;
      handlePerkChoice(parseInt(btn.getAttribute('data-perk-index'), 10));
    });

    // Sound: starts at the first click or key press, pauses while the tab is hidden
    NS.Sound.setSettings(soundSettings);
    window.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType !== 'touch') NS.Sound.unlock();
    }, true);
    window.addEventListener('pointerup', NS.Sound.unlock, true); // a finger may start sound only once it lifts
    window.addEventListener('touchend', NS.Sound.unlock, true); // older iOS counts only these as the player's own tap
    window.addEventListener('click', NS.Sound.unlock, true);
    window.addEventListener('keydown', NS.Sound.unlock, true);
    document.addEventListener('visibilitychange', function () {
      NS.Sound.onHidden(document.hidden);
      if (document.hidden && keyPacer) keyPacer.clear();
    });
    window.addEventListener('blur', function () {
      if (keyPacer) keyPacer.clear();
    });
    window.addEventListener('keyup', function (ev) {
      if (keyPacer) keyPacer.onKeyUp(ev.code || ev.key || '');
    });
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (b && !b.closest('.action-grid, .blade-grid')) NS.Sound.sfx('click');
    });
    ['sound-toggle-top', 'sound-toggle-title'].forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      b.addEventListener('click', function () {
        toggleSound();
        b.blur();
      });
    });
    volumeBars.forEach(function (bar) {
      if (!bar) return;
      bar.addEventListener('input', function () {
        var v = +bar.value;
        changeSound({ on: v > 0, volume: v });
      });
      // Sample sound on release, then give the keys back to the game
      bar.addEventListener('change', function () {
        NS.Sound.sfx('sword');
        if (getCurrentScreen() !== 'title') bar.blur();
      });
    });
    if (musicSlider) {
      musicSlider.addEventListener('input', function () {
        changeSound({ on: true, music: +musicSlider.value });
      });
    }
    if (fxSlider) {
      fxSlider.addEventListener('input', function () {
        changeSound({ on: true, fx: +fxSlider.value });
        NS.Sound.sfx('sword');
      });
    }

    // Any click while walking only stops the walk
    window.addEventListener('pointerdown', function () {
      walkStoppedByPress = !!walkOn;
      walkOn = null;
    }, true);
    window.addEventListener('blur', function () {
      walkOn = null;
    });

    function viewPoint(ev) {
      var box = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - box.left) * NS.Renderer.LOGICAL_W) / box.width,
        y: ((ev.clientY - box.top) * NS.Renderer.LOGICAL_H) / box.height
      };
    }

    canvas.addEventListener('pointermove', function (ev) {
      if (phone && phone.isOn() && ev.pointerType !== 'mouse') return; // a finger looks by holding (phone.js)
      lookPoint = viewPoint(ev);
    });
    // Tapping the strongroom while standing at its bars opens it (desktop; phone uses touch.js)
    canvas.addEventListener('click', function (ev) {
      if (phone && phone.isOn()) return;
      if (walkStoppedByPress) {
        walkStoppedByPress = false;
        return;
      }
      if (!canWalkOn()) return;
      var at = viewPoint(ev);
      var tile = renderer.tileAtPoint(at.x, at.y);
      var beside = tile && Math.abs(tile.x - state.player.x) + Math.abs(tile.y - state.player.y) === 1;
      if (beside && NS.Props.solidAt(state.map, tile.x, tile.y)) {
        dispatchAction({ type: 'move', dx: tile.x - state.player.x, dy: tile.y - state.player.y });
        return;
      }
      if (tile && NS.Strongroom.isAtBars(state) && NS.Strongroom.isRoomTile(state.map, tile.x, tile.y)) {
        dispatchAction({ type: 'move', dx: 0, dy: -1 });
        return;
      }
      if (tile) clickTile(tile);
    });
    canvas.addEventListener('pointerleave', function () {
      lookPoint = null;
    });

    window.addEventListener('keydown', function (ev) {
      // A key pressed while walking stops the walk and does nothing else in the dungeon
      var stoppedWalk = false;
      if (walkOn && !ev.repeat && ['Shift', 'Control', 'Alt', 'Meta'].indexOf(ev.key) === -1) {
        walkOn = null;
        stoppedWalk = true;
      }
      if (scoresOpen) {
        // Typing a name must never reach the game
        if (ev.code === 'Escape' && !ev.isComposing) closeScores();
        return;
      }
      if (activeCutscene) {
        if (ev.isComposing) return;
        if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
        if (ev.code === 'KeyN' || (!ev.code && (ev.key === 'n' || ev.key === 'N'))) {
          ev.preventDefault();
          if (!ev.repeat) toggleSound();
          return;
        }
        if (ev.code === 'Space' || ev.code === 'Enter' || ev.code === 'NumpadEnter' || ev.key === 'Enter') {
          ev.preventDefault();
          if (ev.repeat) return;
          if (document.activeElement === els.cutsceneSkipBtn) closeCutscene();
          else advanceCutscene();
          return;
        }
        if (ev.code === 'Escape' || ev.key === 'Escape') {
          ev.preventDefault();
          closeCutscene();
          return;
        }
        if (ev.code === 'Tab' && els.cutsceneOverlay) {
          var cBtns = [els.cutsceneSkipBtn, els.cutsceneNextBtn].filter(Boolean);
          if (cBtns.length > 0) {
            ev.preventDefault();
            var cIdx = cBtns.indexOf(document.activeElement);
            var nextCIdx = ev.shiftKey
              ? (cIdx <= 0 ? cBtns.length - 1 : cIdx - 1)
              : (cIdx + 1) % cBtns.length;
            cBtns[nextCIdx].focus();
          }
          return;
        }
        ev.preventDefault();
        return;
      }
      if (
        !helpOpen &&
        !bestiaryOpen &&
        state &&
        state.status === 'shrine2' &&
        state.pendingShrine2 &&
        state.pendingShrine2.stage === 'pact_pick' &&
        (ev.code === 'Escape' || ev.key === 'Escape') &&
        !ev.isComposing
      ) {
        ev.preventDefault();
        handleShrine2Back();
        return;
      }
      if (
        !helpOpen &&
        !bestiaryOpen &&
        potionArmed &&
        (ev.code === 'Escape' || ev.key === 'Escape') &&
        !ev.isComposing
      ) {
        ev.preventDefault();
        clearPotionArm();
        updateLook();
        return;
      }
      // Arrow keys move a focused volume slider instead of the help tabs
      if (helpOpen && ev.target && ev.target.type === 'range' && /^(Arrow|Home|End|Tab)/.test(ev.code)) return;
      var screen = getCurrentScreen();
      // Trap Tab inside the village dialog and support Enter cleanly via ev.code
      if (screen === 'village' && !helpOpen && !villageTransitionPending) {
        if (ev.code === 'Tab' && !ev.ctrlKey && !ev.altKey && !ev.metaKey && els.villageOverlay) {
          var focusables = Array.prototype.slice.call(
            els.villageOverlay.querySelectorAll('button:not(:disabled)')
          ).filter(function (b) {
            return !b.classList.contains('hidden') && !b.closest('.hidden');
          });
          if (focusables.length > 0) {
            ev.preventDefault();
            var idx = focusables.indexOf(document.activeElement);
            var nextIdx = ev.shiftKey
              ? (idx <= 0 ? focusables.length - 1 : idx - 1)
              : (idx + 1) % focusables.length;
            focusables[nextIdx].focus();
            return;
          }
        }
        if ((ev.code === 'Enter' || ev.code === 'NumpadEnter') && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
          var active = document.activeElement;
          if (active && els.villageOverlay && els.villageOverlay.contains(active) && active.tagName === 'BUTTON' && !active.disabled) {
            ev.preventDefault();
            active.click();
            return;
          }
        }
      }

      var focused = document.activeElement;
      var mapped = NS.Input.mapKeyEvent(ev, {
        screen: screen,
        titleStep: titleStep,
        buttonFocused: screen === 'title' && !!focused && focused.tagName === 'BUTTON' &&
          els.titleOverlay.contains(focused) && focused.matches(':focus-visible'),
        helpOpen: helpOpen,
        bestiaryOpen: bestiaryOpen,
        isTutorial: !!(state && state.isTutorial),
        inTextInput: document.activeElement === els.seedInput
      });
      if (!mapped) return;
      if (mapped.preventDefault) {
        ev.preventDefault();
      }
      if (stoppedWalk && (mapped.type === 'action' || mapped.type === 'cycle_bolt')) return;
      if (mapped.type === 'close_bestiary') {
        closeBestiary();
      } else if (mapped.type === 'bestiary_move') {
        moveBestiarySelection(mapped.dx, mapped.dy);
      } else if (mapped.type === 'toggle_help') {
        toggleHelp();
      } else if (mapped.type === 'close_help') {
        toggleHelp(false);
      } else if (mapped.type === 'help_tab') {
        if (typeof mapped.delta === 'number') {
          setHelpTab((helpTab + mapped.delta + 3) % 3);
        } else {
          setHelpTab(mapped.tab);
        }
      } else if (mapped.type === 'help_tab_toggle') {
        setHelpTab((helpTab + 1) % 3);
      } else if (mapped.type === 'tutorial_escape') {
        tutSkipConfirmOpen = !tutSkipConfirmOpen;
        updateTutorialPanel();
      } else if (mapped.type === 'tutorial_begin_game') {
        finishOrSkipTutorial(true);
      } else if (mapped.type === 'tutorial_to_title') {
        finishOrSkipTutorial(false);
      } else if (mapped.type === 'village_escape') {
        if (leaveConfirmOpen) {
          leaveConfirmOpen = false;
          renderVillageScreen();
          if (els.villageLeaveBtn) els.villageLeaveBtn.focus();
        }
      } else if (mapped.type === 'toggle_sound') {
        if (!ev.repeat) toggleSound();
      } else if (mapped.type === 'toggle_minimap') {
        showMinimap = !showMinimap;
        NS.Storage.saveMinimapVisible(showMinimap);
      } else if (mapped.type === 'look_next') {
        lookPoint = null;
        lookKeyId = NS.Look.nextId(state, lookId);
      } else if (mapped.type === 'cycle_bolt') {
        handleCycleBolt();
      } else if (mapped.type === 'open_setup') {
        openSetup();
      } else if (mapped.type === 'setup_back') {
        // Escape answers the open question first
        if (!els.overwriteConfirm.classList.contains('hidden')) els.overwriteCancelBtn.click();
        else closeSetup();
      } else if (mapped.type === 'start_game') {
        requestNewRun();
      } else if (mapped.type === 'restart') {
        if (retryReady) continueSavedRun();
        else startNewRun(generateRandomSeedLabel(), selectedDifficulty);
      } else if (mapped.type === 'choose_perk') {
        handlePerkChoice(mapped.index);
      } else if (mapped.type === 'choose_waypoint') {
        handleWaypointChoice(mapped.index);
      } else if (mapped.type === 'leave_strongroom') {
        handleStrongroomLeave();
      } else if (mapped.type === 'read_shelf') {
        handleShelfRead();
      } else if (mapped.type === 'choose_route') {
        handleRouteChoice(mapped.index);
      } else if (mapped.type === 'cancel_route') {
        handleRouteCancel();
      } else if (mapped.type === 'action') {
        if (mapped.action.type === 'potion') {
          if (keyPacer) keyPacer.halt();
          requestPotionAction();
        } else if (mapped.action.type === 'move' && ev.shiftKey && !(phone && phone.isOn())) {
          if (keyPacer) keyPacer.halt();
          if (!ev.repeat) runOn(mapped.action.dx, mapped.action.dy);
        } else if (mapped.action.type === 'move' && keyPacer && !(phone && phone.isOn())) {
          if (keyPacer.onKeyDown(ev.code || ev.key || '', mapped.action, !!ev.repeat, nowMs())) {
            var moveFloor = state ? state.floor : -1;
            var moveX = state && state.player ? state.player.x : -1;
            var moveY = state && state.player ? state.player.y : -1;
            dispatchAction(mapped.action);
            if (
              !state ||
              state.status !== 'playing' ||
              state.floor !== moveFloor ||
              (state.player.x === moveX && state.player.y === moveY)
            ) {
              keyPacer.halt();
            }
          }
        } else {
          if (keyPacer) keyPacer.halt();
          dispatchAction(mapped.action);
        }
      }
    });

    // Closes whatever lies on top, for the phone's back button. False when nothing was open.
    function closeTopLayer(dryRun) {
      var layers = [
        [scoresOpen, closeScores],
        [bestiaryOpen, closeBestiary],
        [helpOpen, function () { toggleHelp(false); }],
        [!!activeCutscene, closeCutscene],
        [tutSkipConfirmOpen, function () { tutSkipConfirmOpen = false; updateTutorialPanel(); }],
        [getCurrentScreen() === 'title' && !els.overwriteConfirm.classList.contains('hidden'), function () { els.overwriteCancelBtn.click(); }],
        [getCurrentScreen() === 'title' && titleStep === 'setup', closeSetup],
        [getCurrentScreen() === 'tutorial_complete', function () { finishOrSkipTutorial(false); }],
        [leaveConfirmOpen, function () { els.villageLeaveConfirmNo.click(); }],
        [!!(state && state.status === 'shrine2' && state.pendingShrine2 && state.pendingShrine2.stage === 'pact_pick') && getCurrentScreen() === 'waypoint', handleShrine2Back],
        [getCurrentScreen() === 'strongroom' || getCurrentScreen() === 'prop', handleStrongroomLeave],
        [getCurrentScreen() === 'route', handleRouteCancel]
      ];
      for (var i = 0; i < layers.length; i++) {
        if (!layers[i][0]) continue;
        if (!dryRun) layers[i][1]();
        return true;
      }
      return false;
    }

    // Touch layout, touch rules and offline support live in phone.js; null on a computer
    var phone = NS.Phone
      ? NS.Phone.start({
          canvas: canvas,
          renderer: renderer,
          t: t,
          escapeHtml: escapeHtml,
          getState: function () { return state; },
          getScreen: getCurrentScreen,
          getLang: function () { return currentLang; },
          isBlocked: function () {
            return helpOpen || bestiaryOpen || scoresOpen || villageTransitionPending || !!activeCutscene || getCurrentScreen() !== 'playing';
          },
          act: dispatchAction,
          setPotionPreview: function (v) { phonePotionPreview = !!v; updateHpBar(); },
          cycleBolt: handleCycleBolt,
          look: function (id) { lookPoint = null; lookKeyId = id; },
          lookNext: function () { lookPoint = null; lookKeyId = NS.Look.nextId(state, lookId); },
          closeTopLayer: closeTopLayer,
          showTitle: function () { if (state && state.status === 'playing') persistCurrentRun(); showTitleScreen(); },
          openHelp: function () { toggleHelp(true); },
          openBestiary: openBestiary,
          getVisuals: function () { return { mode: visualSettings.mode, reducedMotion: prefersReducedMotion() }; },
          cycleVisuals: cycleVisualEffects,
          toggleReducedMotion: toggleReducedMotionSetting,
          relabel: function () { setLanguage(currentLang, false); }
        })
      : null;

    // Animation loop (non-blocking)
    function tick(now) {
      if (keyPacer) {
        if (
          !state ||
          state.status !== 'playing' ||
          helpOpen ||
          bestiaryOpen ||
          scoresOpen ||
          villageTransitionPending ||
          activeCutscene ||
          (phone && phone.isOn())
        ) {
          keyPacer.clear();
        } else {
          var heldAction = keyPacer.tick(now);
          if (heldAction) {
            var beforeFloor = state.floor;
            var beforeTurns = state.turns;
            var beforeHp = state.player.hp;
            var beforeX = state.player.x;
            var beforeY = state.player.y;
            dispatchAction(heldAction);
            if (
              !state ||
              state.status !== 'playing' ||
              state.floor !== beforeFloor ||
              state.turns === beforeTurns ||
              state.player.hp < beforeHp ||
              (state.player.x === beforeX && state.player.y === beforeY)
            ) {
              keyPacer.halt();
            }
          }
        }
      }
      stepWalkOn(now);
      var onTitle = !els.titleOverlay.classList.contains('hidden');
      NS.Sound.setTrack(NS.Sound.trackFor(state, onTitle, state ? NS.Engine.getCurrentArea(state) : null), state ? state.floor : 0);
      if (state) {
        renderer.render(state, now, currentLang, {
          showMinimap: showMinimap && !(phone && phone.isOn()),
          hintsEnabled: hintsEnabled,
          lookId: lookId,
          swordMarks: phone && phone.isOn() ? phone.swordMarks() : null
        });
        updateLook();
      }
      if (phone) phone.frame(now);
      requestAnimationFrame(tick);
    }

    applyStaticTranslations();
    applyOptionalVillageArt();
    updateContractPreview(previewSeed);
    updateTitleSaveUI();
    requestAnimationFrame(tick);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initApp);
    } else {
      initApp();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
