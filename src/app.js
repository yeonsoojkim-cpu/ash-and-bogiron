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

    var els = {
      titleOverlay: document.getElementById('title-overlay'),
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

    var previewSeed = generateRandomSeedLabel();
    var state = null;
    var helpOpen = false;
    var runRecorded = false;

    function formatBestRun(best) {
      if (!best) return 'No ledger record yet.';
      var tag = best.victory ? 'CONTRACT CLEARED' : 'FALLEN ON FLOOR ' + best.floor;
      return (
        'Best Run: ' +
        tag +
        ' · ' +
        best.kills +
        ' kills · ' +
        best.turns +
        ' turns · Seed ' +
        best.seed
      );
    }

    function updateContractPreview(seedStr) {
      previewSeed = seedStr || generateRandomSeedLabel();
      var rng = NS.RNG.createRng(previewSeed);
      var contract = NS.Content.generateContract(rng);
      els.contractTitle.textContent = contract.title;
      els.contractSummary.textContent = contract.summary;
      els.contractMeta.innerHTML =
        '<span><strong>Employer:</strong> ' +
        escapeHtml(contract.employer) +
        '</span>' +
        '<span><strong>Site:</strong> ' +
        escapeHtml(contract.ruin) +
        '</span>' +
        '<span><strong>Quarry:</strong> ' +
        escapeHtml(contract.bossName) +
        '</span>' +
        '<span><strong>Pay:</strong> ' +
        escapeHtml(contract.reward) +
        '</span>';
      els.contractBest.textContent = formatBestRun(NS.Storage.loadBestRun());
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function startNewRun(explicitSeed) {
      var chosenSeed = explicitSeed;
      if (!chosenSeed) {
        var typed = els.seedInput.value.trim();
        chosenSeed = typed || previewSeed || generateRandomSeedLabel();
      }
      state = NS.Engine.createGame(chosenSeed);
      runRecorded = false;
      helpOpen = false;
      renderer.clearEffects();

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

      els.headerRuin.textContent =
        state.contract.ruin + ' · Quarry: ' + state.contract.bossName;
      els.headerSeed.textContent = 'Seed: ' + state.seed;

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
      els.toxBadge.textContent = isToxic ? 'TOXIC!' : p.toxicity > 0 ? 'FADING' : 'CLEAR';
      els.toxBadge.className = 'badge ' + (isToxic ? 'badge-danger' : 'badge-muted');

      els.xpText.textContent = 'LVL ' + p.level + ' · ' + p.xp + '/' + p.nextXp + ' XP';
      els.xpFill.style.width = Math.max(0, Math.min(100, (p.xp / p.nextXp) * 100)) + '%';

      // Blades
      els.bladeSteel.classList.toggle('active-blade', p.blade === 'steel');
      els.bladeSilver.classList.toggle('active-blade', p.blade === 'silver');
      els.steelOil.textContent =
        p.oilCharges.steel > 0 ? 'OIL ×' + p.oilCharges.steel : 'dry';
      els.silverOil.textContent =
        p.oilCharges.silver > 0 ? 'OIL ×' + p.oilCharges.silver : 'dry';

      // Satchel
      els.potionCount.textContent = String(p.potions);
      els.oilCount.textContent = String(p.oils);
      els.fireCostLabel.textContent = stats.fireCost + ' STA';
      els.btnPotion.disabled = p.potions <= 0 || state.status !== 'playing';
      els.btnOil.disabled = p.oils <= 0 || state.status !== 'playing';
      els.btnFire.disabled = p.stamina < stats.fireCost || state.status !== 'playing';
      var onStairs =
        state.map.tiles[NS.MapGen.idx(p.x, p.y, state.map.width)] === NS.MapGen.TILE.STAIRS;
      els.btnStairs.disabled = !onStairs || state.status !== 'playing';
      els.btnStairs.classList.toggle('stairs-ready', onStairs);

      // Status pills
      var pills = [];
      pills.push('<span class="pill">ATK ' + stats.meleeDamage + '</span>');
      pills.push('<span class="pill">ARM ' + stats.armor + '</span>');
      if (p.rootedTurns > 0) {
        pills.push('<span class="pill pill-warn">ROOTED ' + p.rootedTurns + 't</span>');
      }
      if (isToxic) {
        pills.push('<span class="pill pill-danger">TOXIC!</span>');
      }
      if (state.pendingRoots.length > 0) {
        pills.push('<span class="pill pill-warn">! ROOT WARNING !</span>');
      }
      els.statusPills.innerHTML = pills.join('');

      // Gear
      if (p.gear.length === 0) {
        els.gearList.innerHTML = '<div class="empty-note">No relics equipped yet.</div>';
      } else {
        var gHtml = '';
        for (var g = 0; g < p.gear.length; g++) {
          var gDef = NS.Content.getGearById(p.gear[g]);
          if (!gDef) continue;
          gHtml +=
            '<div class="item-row"><strong>[' +
            escapeHtml(gDef.slot) +
            '] ' +
            escapeHtml(gDef.name) +
            '</strong><span>' +
            escapeHtml(gDef.summary) +
            '</span></div>';
        }
        els.gearList.innerHTML = gHtml;
      }

      // Perks
      if (p.perks.length === 0) {
        els.perkList.innerHTML = '<div class="empty-note">Gain XP to earn perks.</div>';
      } else {
        var pkHtml = '';
        for (var k = 0; k < p.perks.length; k++) {
          var pk = NS.Content.getPerkById(p.perks[k]);
          if (!pk) continue;
          pkHtml +=
            '<span class="perk-chip" title="' +
            escapeHtml(pk.summary) +
            '">[' +
            escapeHtml(pk.tag) +
            '] ' +
            escapeHtml(pk.name) +
            '</span>';
        }
        els.perkList.innerHTML = pkHtml;
      }

      // Log
      var logHtml = '';
      var startIdx = Math.max(0, state.log.length - 14);
      for (var li = startIdx; li < state.log.length; li++) {
        var entry = state.log[li];
        logHtml +=
          '<div class="log-line tone-' +
          escapeHtml(entry.tone) +
          '"><span class="log-turn">[' +
          entry.turn +
          ']</span> ' +
          escapeHtml(entry.text) +
          '</div>';
      }
      els.messageLog.innerHTML = logHtml;
      els.messageLog.scrollTop = els.messageLog.scrollHeight;

      // Level-up modal
      if (state.status === 'levelup' && state.pendingPerks) {
        var cardsHtml = '';
        for (var pi = 0; pi < state.pendingPerks.length; pi++) {
          var perk = state.pendingPerks[pi];
          cardsHtml +=
            '<button class="perk-card" data-perk-index="' +
            pi +
            '">' +
            '<div class="perk-card-head"><span class="perk-key">[' +
            (pi + 1) +
            ']</span><span class="perk-tag">' +
            escapeHtml(perk.tag) +
            '</span></div>' +
            '<div class="perk-card-title">' +
            escapeHtml(perk.name) +
            '</div>' +
            '<div class="perk-card-desc">' +
            escapeHtml(perk.summary) +
            '</div>' +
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
        var isWin = state.status === 'victory';
        var runRecord = {
          victory: isWin,
          seed: state.seed,
          floor: state.floor,
          kills: state.kills,
          turns: state.turns,
          causeOfDeath: state.causeOfDeath
        };
        var saved = NS.Storage.saveRunResult(runRecord);

        els.endBanner.textContent = isWin ? 'CONTRACT FULFILLED' : 'HUNTER FALLEN';
        els.endBanner.className = 'end-banner ' + (isWin ? 'end-win' : 'end-loss');
        els.endFlavor.textContent = isWin
          ? state.contract.bossName +
            ' lies in wet splinters. ' +
            state.contract.employer +
            ' owes you ' +
            state.contract.reward +
            '.'
          : 'The candle gutters out in ' + state.contract.ruin + '. No one is coming down for your boots.';

        var causeRow = isWin
          ? '<div class="end-row"><span>Contract Pay</span><strong>' +
            escapeHtml(state.contract.reward) +
            '</strong></div>'
          : '<div class="end-row"><span>Cause of Death</span><strong>' +
            escapeHtml(state.causeOfDeath || 'Unknown') +
            '</strong></div>';

        els.endStats.innerHTML =
          '<div class="end-row"><span>Seed</span><strong>' +
          escapeHtml(state.seed) +
          '</strong></div>' +
          '<div class="end-row"><span>Floor Reached</span><strong>' +
          state.floor +
          ' / ' +
          NS.Engine.MAX_FLOOR +
          '</strong></div>' +
          '<div class="end-row"><span>Monsters Slain</span><strong>' +
          state.kills +
          '</strong></div>' +
          '<div class="end-row"><span>Turns Taken</span><strong>' +
          state.turns +
          '</strong></div>' +
          causeRow;

        els.endBest.textContent =
          (saved.isNewBest ? 'NEW RECORD! ' : '') + formatBestRun(saved.best);
        els.endOverlay.classList.remove('hidden');
      }
    }

    function dispatchAction(action) {
      if (!state || state.status !== 'playing' || helpOpen) return;
      var res = NS.Engine.stepTurn(state, action);
      if (res.events && res.events.length > 0) {
        renderer.spawnEvents(res.events);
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

    // Event listeners
    els.rerollBtn.addEventListener('click', function () {
      previewSeed = generateRandomSeedLabel();
      els.seedInput.value = '';
      updateContractPreview(previewSeed);
    });

    els.seedInput.addEventListener('input', function () {
      var val = els.seedInput.value.trim();
      updateContractPreview(val || previewSeed);
    });

    els.seedInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        startNewRun();
      }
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

    var GAME_KEYS = {
      ArrowUp: true,
      ArrowDown: true,
      ArrowLeft: true,
      ArrowRight: true,
      ' ': true,
      Spacebar: true
    };

    window.addEventListener('keydown', function (ev) {
      // Do not hijack typing inside seed input
      if (document.activeElement === els.seedInput) {
        return;
      }

      if (GAME_KEYS[ev.key]) {
        ev.preventDefault();
      }

      if (ev.key === '?' || (ev.key === '/' && ev.shiftKey)) {
        ev.preventDefault();
        toggleHelp();
        return;
      }
      if (ev.key === 'Escape' && helpOpen) {
        ev.preventDefault();
        toggleHelp(false);
        return;
      }

      if (!els.titleOverlay.classList.contains('hidden')) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          startNewRun();
        }
        return;
      }

      if (!state || helpOpen) return;

      if (state.status === 'dead' || state.status === 'victory') {
        if (ev.key === 'r' || ev.key === 'R') {
          ev.preventDefault();
          startNewRun(generateRandomSeedLabel());
        }
        return;
      }

      if (state.status === 'levelup') {
        if (ev.key === '1') {
          ev.preventDefault();
          handlePerkChoice(0);
        } else if (ev.key === '2') {
          ev.preventDefault();
          handlePerkChoice(1);
        } else if (ev.key === '3') {
          ev.preventDefault();
          handlePerkChoice(2);
        }
        return;
      }

      var key = ev.key;
      if (key === 'ArrowUp' || key === 'w' || key === 'W') {
        dispatchAction({ type: 'move', dx: 0, dy: -1 });
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        dispatchAction({ type: 'move', dx: 0, dy: 1 });
      } else if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        dispatchAction({ type: 'move', dx: -1, dy: 0 });
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        dispatchAction({ type: 'move', dx: 1, dy: 0 });
      } else if (key === '.' || key === ' ' || key === 'Spacebar') {
        dispatchAction({ type: 'wait' });
      } else if (key === '1') {
        dispatchAction({ type: 'swap_blade', blade: 'steel' });
      } else if (key === '2') {
        dispatchAction({ type: 'swap_blade', blade: 'silver' });
      } else if (key === 'q' || key === 'Q') {
        dispatchAction({ type: 'potion' });
      } else if (key === 'o' || key === 'O') {
        dispatchAction({ type: 'oil' });
      } else if (key === 'f' || key === 'F') {
        dispatchAction({ type: 'fire' });
      } else if (key === 'e' || key === 'E' || key === 'Enter') {
        ev.preventDefault();
        dispatchAction({ type: 'stairs' });
      }
    });

    // Animation loop (non-blocking)
    function tick(now) {
      if (state) {
        renderer.render(state, now);
      }
      requestAnimationFrame(tick);
    }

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
