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
      rerollBtn: document.getElementById('reroll-btn'),

      headerRuin: document.getElementById('header-ruin'),
      headerSeed: document.getElementById('header-seed'),
      helpToggleBtn: document.getElementById('help-toggle-btn'),
      newRunBtn: document.getElementById('new-run-btn'),

      statFloor: document.getElementById('stat-floor'),
      statTurn: document.getElementById('stat-turn'),
      statKills: document.getElementById('stat-kills'),

      hpText: document.getElementById('hp-text'),
      hpFill: document.getElementById('hp-fill'),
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
      btnPotion: document.getElementById('btn-potion'),
      btnOil: document.getElementById('btn-oil'),
      btnFire: document.getElementById('btn-fire'),
      btnStairs: document.getElementById('btn-stairs'),
      potionCount: document.getElementById('potion-count'),
      oilCount: document.getElementById('oil-count'),
      fireCostLabel: document.getElementById('fire-cost-label'),

      statusPills: document.getElementById('status-pills'),
      gearList: document.getElementById('gear-list'),
      perkList: document.getElementById('perk-list'),
      messageLog: document.getElementById('message-log'),

      perkOverlay: document.getElementById('perk-overlay'),
      perkCards: document.getElementById('perk-cards'),

      helpOverlay: document.getElementById('help-overlay'),
      helpCloseBtn: document.getElementById('help-close-btn'),

      endOverlay: document.getElementById('end-overlay'),
      endBanner: document.getElementById('end-banner'),
      endFlavor: document.getElementById('end-flavor'),
      endStats: document.getElementById('end-stats'),
      endBest: document.getElementById('end-best'),
      endRestartBtn: document.getElementById('end-restart-btn'),
      endTitleBtn: document.getElementById('end-title-btn')
    };

    var currentLang = I18n.detectInitialLanguage();
    var showMinimap = NS.Storage.loadMinimapVisible();
    var previewSeed = generateRandomSeedLabel();
    var state = null;
    var helpOpen = false;
    var runRecorded = false;
    var lastSavedBest = null;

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

    function formatBestRun(best) {
      if (!best) return t('best.none');
      var tag = best.victory
        ? t('best.cleared')
        : t('best.fallen', { floor: best.floor || 1 });
      return t('best.line', {
        tag: tag,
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
        '</span>';
      els.contractBest.textContent = formatBestRun(NS.Storage.loadBestRun());
    }

    function renderEndScreen() {
      if (!state || (state.status !== 'dead' && state.status !== 'victory')) return;
      var isWin = state.status === 'victory';
      var contract = I18n.resolveContract(currentLang, state.contract);

      els.endBanner.textContent = isWin ? t('end.victory_banner') : t('end.death_banner');
      els.endBanner.className = 'end-banner ' + (isWin ? 'end-win' : 'end-loss');
      els.endFlavor.textContent = isWin
        ? t('end.victory_flavor', {
            boss: contract.bossName,
            employer: contract.employer,
            reward: contract.reward
          })
        : t('end.death_flavor', { ruin: contract.ruin });

      var causeText = I18n.resolveCauseOfDeath(
        currentLang,
        state.causeOfDeathInfo,
        state.causeOfDeath
      );
      var causeRow = isWin
        ? '<div class="end-row"><span>' +
          escapeHtml(t('end.pay')) +
          '</span><strong>' +
          escapeHtml(contract.reward) +
          '</strong></div>'
        : '<div class="end-row"><span>' +
          escapeHtml(t('end.cause')) +
          '</span><strong>' +
          escapeHtml(causeText) +
          '</strong></div>';

      els.endStats.innerHTML =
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
        NS.Engine.MAX_FLOOR +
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
        causeRow;

      var bestLine = formatBestRun(lastSavedBest ? lastSavedBest.best : NS.Storage.loadBestRun());
      els.endBest.textContent =
        lastSavedBest && lastSavedBest.isNewBest
          ? t('best.new_record', { line: bestLine })
          : bestLine;
      els.endOverlay.classList.remove('hidden');
    }

    function setLanguage(nextLang, persist) {
      currentLang = nextLang === 'ko' ? 'ko' : 'en';
      if (persist) {
        I18n.saveLanguage(currentLang);
      }
      applyStaticTranslations();
      updateContractPreview(els.seedInput.value.trim() || previewSeed);
      if (state) {
        updateHud();
        if (state.status === 'dead' || state.status === 'victory') {
          renderEndScreen();
        }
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

    function startNewRun(explicitSeed) {
      var chosenSeed = explicitSeed;
      if (!chosenSeed) {
        var typed = els.seedInput.value.trim();
        chosenSeed = typed || previewSeed || generateRandomSeedLabel();
      }
      state = NS.Engine.createGame(chosenSeed);
      runRecorded = false;
      lastSavedBest = null;
      helpOpen = false;
      renderer.clearEffects();
      renderer.snapCamera(state);

      els.titleOverlay.classList.add('hidden');
      els.endOverlay.classList.add('hidden');
      els.helpOverlay.classList.add('hidden');
      els.perkOverlay.classList.add('hidden');

      updateHud();
    }

    function showTitleScreen() {
      previewSeed = generateRandomSeedLabel();
      els.seedInput.value = '';
      updateContractPreview(previewSeed);
      els.endOverlay.classList.add('hidden');
      els.perkOverlay.classList.add('hidden');
      els.helpOverlay.classList.add('hidden');
      els.titleOverlay.classList.remove('hidden');
    }

    function updateHud() {
      if (!state) return;
      var p = state.player;
      var stats = NS.Engine.getStats(p);
      var contract = I18n.resolveContract(currentLang, state.contract);

      els.headerRuin.textContent = t('title.header_ruin', {
        ruin: contract.ruin,
        boss: contract.bossName
      });
      els.headerSeed.textContent = t('ui.seed_label', { seed: state.seed });

      els.statFloor.textContent = state.floor + ' / ' + NS.Engine.MAX_FLOOR;
      els.statTurn.textContent = String(state.turns);
      els.statKills.textContent = String(state.kills);

      // Bars
      els.hpText.textContent = p.hp + ' / ' + p.maxHp;
      els.hpFill.style.width = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100)) + '%';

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

      els.xpText.textContent = t('hud.xp_value', {
        level: p.level,
        xp: p.xp,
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
        var xbowKey = p.crossbowLoaded
          ? 'hud.xbow_ready'
          : p.bolts > 0
            ? 'hud.xbow_reload'
            : 'hud.xbow_empty';
        els.crossbowStatus.textContent = t(xbowKey, {
          bolts: p.bolts,
          max: stats.maxBolts
        });
        els.btnCrossbow.classList.toggle('crossbow-loaded', !!p.crossbowLoaded);
        els.btnCrossbow.disabled =
          state.status !== 'playing' || (!p.crossbowLoaded && p.bolts <= 0);
      }
      els.potionCount.textContent = String(p.potions);
      els.oilCount.textContent = String(p.oils);
      els.fireCostLabel.textContent = t('hud.fire_cost', { cost: stats.fireCost });
      els.btnPotion.disabled = p.potions <= 0 || state.status !== 'playing';
      els.btnOil.disabled = p.oils <= 0 || state.status !== 'playing';
      els.btnFire.disabled = p.stamina < stats.fireCost || state.status !== 'playing';
      var onStairs =
        state.map.tiles[NS.MapGen.idx(p.x, p.y, state.map.width)] === NS.MapGen.TILE.STAIRS;
      els.btnStairs.disabled = !onStairs || state.status !== 'playing';
      els.btnStairs.classList.toggle('stairs-ready', onStairs);

      // Status pills
      var pills = [];
      pills.push('<span class="pill">' + escapeHtml(t('hud.pill_atk', { val: stats.meleeDamage })) + '</span>');
      pills.push('<span class="pill">' + escapeHtml(t('hud.pill_arm', { val: stats.armor })) + '</span>');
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
        var playerAimed = false;
        for (var ai = 0; ai < state.pendingAims.length && !playerAimed; ai++) {
          var aTiles = state.pendingAims[ai].tiles || [];
          for (var at = 0; at < aTiles.length; at++) {
            if (aTiles[at].x === p.x && aTiles[at].y === p.y) {
              playerAimed = true;
              break;
            }
          }
        }
        if (playerAimed) {
          pills.push('<span class="pill pill-warn">' + escapeHtml(t('hud.pill_aim_warn')) + '</span>');
        }
      }
      els.statusPills.innerHTML = pills.join('');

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
          gHtml +=
            '<div class="item-row"><strong>[' +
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
      if (p.perks.length === 0) {
        els.perkList.innerHTML = '<div class="empty-note">' + escapeHtml(t('hud.no_perks')) + '</div>';
      } else {
        var pkHtml = '';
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
        els.perkCards.innerHTML = cardsHtml;
        els.perkOverlay.classList.remove('hidden');
      } else {
        els.perkOverlay.classList.add('hidden');
      }

      // End screen
      if ((state.status === 'dead' || state.status === 'victory') && !runRecorded) {
        runRecorded = true;
        var runRecord = {
          victory: state.status === 'victory',
          seed: state.seed,
          floor: state.floor,
          kills: state.kills,
          turns: state.turns,
          causeOfDeath: state.causeOfDeath,
          causeOfDeathInfo: state.causeOfDeathInfo
        };
        lastSavedBest = NS.Storage.saveRunResult(runRecord);
        renderEndScreen();
      }
    }

    function dispatchAction(action) {
      if (!state || state.status !== 'playing' || helpOpen) return;
      var res = NS.Engine.stepTurn(state, action);
      if (res.events && res.events.length > 0) {
        renderer.spawnEvents(res.events, state);
      }
      updateHud();
    }

    function handlePerkChoice(index) {
      if (!state || state.status !== 'levelup') return;
      var res = NS.Engine.choosePerk(state, index);
      if (res.ok) {
        updateHud();
      }
    }

    function toggleHelp(force) {
      if (!els.titleOverlay.classList.contains('hidden')) return;
      helpOpen = typeof force === 'boolean' ? force : !helpOpen;
      els.helpOverlay.classList.toggle('hidden', !helpOpen);
    }

    function getCurrentScreen() {
      if (!els.titleOverlay.classList.contains('hidden')) return 'title';
      if (!state) return 'title';
      if (state.status === 'dead' || state.status === 'victory') return 'end';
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
      updateContractPreview(previewSeed);
    });

    els.seedInput.addEventListener('input', function () {
      var val = els.seedInput.value.trim();
      updateContractPreview(val || previewSeed);
    });

    els.startBtn.addEventListener('click', function () {
      startNewRun();
    });

    els.helpToggleBtn.addEventListener('click', function () {
      toggleHelp();
    });
    els.helpCloseBtn.addEventListener('click', function () {
      toggleHelp(false);
    });

    els.newRunBtn.addEventListener('click', function () {
      showTitleScreen();
    });

    els.endRestartBtn.addEventListener('click', function () {
      startNewRun(generateRandomSeedLabel());
    });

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
    els.btnPotion.addEventListener('click', function () {
      dispatchAction({ type: 'potion' });
    });
    els.btnOil.addEventListener('click', function () {
      dispatchAction({ type: 'oil' });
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

    window.addEventListener('keydown', function (ev) {
      var mapped = NS.Input.mapKeyEvent(ev, {
        screen: getCurrentScreen(),
        helpOpen: helpOpen,
        inTextInput: document.activeElement === els.seedInput
      });
      if (!mapped) return;
      if (mapped.preventDefault) {
        ev.preventDefault();
      }
      if (mapped.type === 'toggle_help') {
        toggleHelp();
      } else if (mapped.type === 'close_help') {
        toggleHelp(false);
      } else if (mapped.type === 'toggle_minimap') {
        showMinimap = !showMinimap;
        NS.Storage.saveMinimapVisible(showMinimap);
      } else if (mapped.type === 'start_game') {
        startNewRun();
      } else if (mapped.type === 'restart') {
        startNewRun(generateRandomSeedLabel());
      } else if (mapped.type === 'choose_perk') {
        handlePerkChoice(mapped.index);
      } else if (mapped.type === 'action') {
        dispatchAction(mapped.action);
      }
    });

    // Animation loop (non-blocking)
    function tick(now) {
      if (state) {
        renderer.render(state, now, currentLang, { showMinimap: showMinimap });
      }
      requestAnimationFrame(tick);
    }

    applyStaticTranslations();
    updateContractPreview(previewSeed);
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
