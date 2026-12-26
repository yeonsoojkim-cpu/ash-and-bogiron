(function (root) {
  'use strict';

  // Phone layer: rearranges the page for touch, turns taps into the same actions the keys give, and looks
  // after the back button, saving and offline play. Rules live in touch.js, wording in i18n-phone.js,
  // looks in phone.css. A computer never leaves start() with anything changed.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var Touch = NS.Touch;
  var ZOOM_KEY = 'ash_bogiron_phone_zoom_v1';
  var ZOOMS = [0.82, 1, 1.22];
  var STICK_KEY = 'ash_bogiron_phone_stick_v1'; // which side the joystick sits on
  var CONTROLS_KEY = 'ash_bogiron_phone_controls_v1'; // touch, stick or both; unset until the player chooses
  var BACK_DEPTH = 3; // spare history entries, so back works several times without a tap in between
  var SETTLE_MS = 450; // a screen that just appeared ignores the tap meant for the one before
  var TILE_PAD = 3;

  function isPhone() {
    var forced = /[?&]phone=([01])/.exec(root.location.search);
    if (forced) return forced[1] === '1';
    var small = Math.min(root.screen.width, root.screen.height) <= 600;
    return root.matchMedia('(pointer: coarse)').matches || (small && root.matchMedia('(any-pointer: coarse)').matches);
  }

  // iPhone and iPad (an iPad asks as a Mac with a touch screen)
  function isApple() {
    var nav = root.navigator;
    return /iP(hone|ad|od)/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  }

  function isInstalled() {
    return root.navigator.standalone === true || root.matchMedia('(display-mode: standalone)').matches;
  }

  // Is there anything between the finger and the page that can really scroll or slide?
  function canScroll(node) {
    for (; node && node.nodeType === 1 && node !== document.body; node = node.parentNode) {
      if (node.tagName === 'INPUT' && node.type === 'range') return true;
      var tall = node.scrollHeight > node.clientHeight + 1;
      var wide = node.scrollWidth > node.clientWidth + 1;
      if (!tall && !wide) continue;
      var style = root.getComputedStyle(node);
      if (tall && /auto|scroll/.test(style.overflowY)) return true;
      if (wide && /auto|scroll/.test(style.overflowX)) return true;
    }
    return false;
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html) n.innerHTML = html;
    if (tag === 'button') n.type = 'button';
    return n;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function start(api) {
    var on = false;
    var built = null;
    var moved = []; // nodes borrowed from the computer layout, with the spot they go back to
    var zoom = 1;
    var gesture = Touch.createGesture();
    var stick = Touch.createStick();
    var controls = Touch.readControls(null, null); // { mode, side, ask }
    var chooser = null;
    var stickLook = '';
    var second = Touch.createSecondFinger();
    var pressed = null; // map tile under the finger
    var walk = null;
    var armed = null; // waiting for the second tap
    var aim = null;
    var sheet = null;
    var lastScreen = '';
    var lastLang = '';
    var lastFit = '';
    var quietUntil = 0;
    var promptUntil = 0;
    var shownAt = new Map();
    var backDepth = 0;
    var ignorePop = false;
    var newsShown = false;
    var offlineNews = false; // told once, during play, when nothing more urgent is on screen
    var iosTip = null;

    try {
      var savedZoom = parseInt(root.localStorage.getItem(ZOOM_KEY), 10);
      if (ZOOMS[savedZoom]) zoom = savedZoom;
      controls = Touch.readControls(root.localStorage.getItem(CONTROLS_KEY), root.localStorage.getItem(STICK_KEY));
    } catch (err) {
      // Storage may be blocked; the normal size is fine
    }

    function t(key, params) {
      return api.t('phone.' + key, params);
    }

    function now() {
      return root.performance.now();
    }

    // ---- Page ----

    function move(node, target) {
      var mark = document.createComment('phone');
      node.parentNode.insertBefore(mark, node);
      target.appendChild(node);
      moved.push({ node: node, mark: mark });
    }

    function utilButton(id, icon) {
      return (
        '<button type="button" class="ph-util" data-ph="' + id + '"><i aria-hidden="true">' + icon + '</i><span data-ph-text="' + id + '"></span></button>'
      );
    }

    function build() {
      var b = {};
      b.frame = document.querySelector('.canvas-frame');
      b.dock = document.querySelector('.action-grid').closest('.card');
      b.vitals = byId('hp-fill').closest('.card');
      b.top = el('div', 'ph-top');
      b.prompt = el('div', 'ph-prompt hidden');
      b.prompt.setAttribute('role', 'status');
      b.toast = el('div', 'ph-prompt ph-toast hidden');
      b.toast.setAttribute('role', 'status');
      b.stick = el('div', 'ph-stick', '<i></i><i></i><i></i><i></i><b></b>');
      b.stick.setAttribute('aria-hidden', 'true'); // tapping the map does the same
      b.knob = b.stick.querySelector('b');
      b.info = el('button', 'ph-info');
      b.info.setAttribute('data-ph', 'log');
      b.last = el('div', 'ph-last');
      b.floor = el('span', 'ph-floor');
      b.util = el(
        'div',
        'ph-utils',
        utilButton('inspect', '◎') + utilButton('map', '▦') + utilButton('gear', '♦') + utilButton('log', '≡') + utilButton('menu', '☰')
      );
      b.wait = el('button', 'btn action-btn ph-wait', '<i aria-hidden="true">⧗</i><span data-ph-text="wait"></span>');
      b.wait.setAttribute('data-ph', 'wait');
      b.sheet = el(
        'div',
        'ph-sheet hidden',
        '<div class="ph-sheet-box" role="dialog" aria-modal="true"><div class="ph-sheet-head"><strong></strong>' +
          '<button type="button" class="btn" data-ph="close"><span data-ph-text="close"></span></button></div>' +
          '<div class="ph-pane" data-pane="log"></div>' +
          '<div class="ph-pane" data-pane="gear"><div class="pill-row ph-pills"></div></div>' +
          '<div class="ph-pane" data-pane="map"><canvas class="ph-map"></canvas></div>' +
          '<div class="ph-pane ph-menu" data-pane="menu"></div></div>'
      );
      b.pane = {};
      Array.prototype.forEach.call(b.sheet.querySelectorAll('.ph-pane'), function (p) {
        b.pane[p.getAttribute('data-pane')] = p;
      });
      b.pills = b.sheet.querySelector('.ph-pills');
      b.map = b.sheet.querySelector('.ph-map');
      b.sheetTitle = b.sheet.querySelector('strong');

      b.info.addEventListener('click', onUtilClick);
      b.util.addEventListener('click', onUtilClick);
      b.sheet.addEventListener('click', function (ev) {
        if (ev.target === b.sheet) closeSheet();
        else onUtilClick(ev);
      });
      b.dock.addEventListener('click', onDockClick, true);
      b.stick.addEventListener('pointerdown', onStickDown);
      b.stick.addEventListener('pointermove', onStickMove);
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
        b.stick.addEventListener(type, onStickUp);
      });
      b.frame.addEventListener('pointerdown', onDown);
      // Android also sends a click to whatever button lies near the finger: the grid keeps its taps to itself
      b.frame.addEventListener(
        'touchstart',
        function (ev) {
          if (on && !ev.target.closest('button') && ev.cancelable) ev.preventDefault();
        },
        { passive: false }
      );
      b.frame.addEventListener('pointermove', function (ev) {
        if (on) gesture.move(ev.pointerId, ev.clientX, ev.clientY);
      });
      b.frame.addEventListener('pointerup', onUp);
      b.frame.addEventListener('pointercancel', function () {
        gesture.cancel();
        pressed = null;
      });

      [b.dock, b.util, b.info, b.sheet].forEach(function (n) {
        n.addEventListener('pointerdown', onSecondDown);
        n.addEventListener('pointerup', onSecondUp);
        n.addEventListener('pointercancel', onSecondCancel);
        n.addEventListener('click', onceOnly, true);
      });

      var hud = new MutationObserver(refreshHud);
      hud.observe(byId('message-log'), { childList: true });
      var layers = new MutationObserver(function (list) {
        list.forEach(function (m) {
          if (m.target.classList.contains('overlay') && !m.target.classList.contains('hidden') && /\bhidden\b/.test(m.oldValue || '')) {
            shownAt.set(m.target, now());
          }
        });
      });
      Array.prototype.forEach.call(document.querySelectorAll('.overlay'), function (o) {
        layers.observe(o, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
      });
      new ResizeObserver(fitView).observe(b.frame);
      return b;
    }

    function turnOn() {
      on = true;
      built = built || build();
      var b = built;
      var html = document.documentElement;
      html.classList.add('phone');
      b.vitals.classList.add('ph-vitals');
      b.dock.classList.add('ph-dock');
      b.vitals.appendChild(b.floor);
      b.frame.appendChild(b.top);
      b.frame.appendChild(b.prompt);
      b.frame.appendChild(b.stick);
      document.body.appendChild(b.toast);
      document.body.appendChild(b.sheet);
      document.querySelector('.workspace').appendChild(b.info);
      document.querySelector('.workspace').appendChild(b.util);
      document.querySelector('.action-grid').appendChild(b.wait);
      b.info.appendChild(b.last);
      move(byId('status-pills'), b.top);
      move(byId('boss-guide'), b.top);
      move(byId('tutorial-panel'), b.top);
      move(byId('look-line'), b.info);
      b.info.appendChild(b.last);
      move(byId('message-log'), b.pane.log);
      move(document.querySelector('.scroll-card .scroll-inner'), b.pane.gear);
      move(byId('legend-bar').closest('.card'), b.pane.map);
      // In a Safari tab the player should know where the save lives before getting attached to it
      if (isApple() && !isInstalled()) {
        iosTip = iosTip || el('p', 'ph-note ph-ios-tip');
        iosTip.setAttribute('data-ph-text', 'ios_home');
        document.querySelector('#title-overlay .modal-box').appendChild(iosTip);
      }
      NS.PhoneText.use(true);
      NS.PhoneText.mode(controls.mode);
      api.relabel();
      relabel();
      resize();
      refreshHud();
      fillBack();
      if (controls.ask) askControls();
    }

    // ---- Choosing the controls ----

    function save(key, value) {
      try {
        root.localStorage.setItem(key, value);
      } catch (err) {
        // Keeps for this visit only
      }
    }

    function setMode(mode) {
      controls.mode = mode;
      controls.ask = false;
      save(CONTROLS_KEY, mode);
      walk = null;
      stick.drop();
      NS.PhoneText.mode(mode);
      api.relabel();
      fitView();
    }

    // Asked once: on a first visit, and once of players who were here before the choice existed
    function askControls() {
      var shown = now();
      chooser = el(
        'div',
        'ph-choose',
        '<div class="ph-choose-box" role="dialog" aria-modal="true" aria-labelledby="ph-choose-title">' +
          '<h2 id="ph-choose-title" data-ph-text="choose_title"></h2>' +
          Touch.MODES.map(function (mode) {
            return (
              '<button type="button" class="btn' + (mode === controls.mode ? ' btn-primary' : '') + '" data-mode="' + mode + '">' +
              '<strong data-ph-text="ctl_' + mode + '"></strong><small data-ph-text="ctl_' + mode + '_desc"></small></button>'
            );
          }).join('') +
          '<p data-ph-text="choose_note"></p>' +
          '<button type="button" class="btn ph-choose-lang" data-lang></button></div>'
      );
      chooser.addEventListener('click', function (ev) {
        var b = ev.target.closest('button');
        if (!b || now() - shown < SETTLE_MS) return; // a tap meant for the screen underneath
        if (b.hasAttribute('data-lang')) return byId('lang-toggle-top').click();
        setMode(b.getAttribute('data-mode'));
        closeChooser();
        quietUntil = now() + 250;
      });
      document.body.appendChild(chooser);
      labelChooser();
    }

    // Each language is shown by its own name
    function labelChooser() {
      if (!chooser) return;
      Array.prototype.forEach.call(chooser.querySelectorAll('[data-ph-text]'), function (n) {
        n.textContent = t(n.getAttribute('data-ph-text'));
      });
      chooser.querySelector('[data-lang]').textContent = api.getLang() === 'ko' ? 'English' : '한국어';
    }

    function closeChooser() {
      if (chooser) chooser.remove();
      chooser = null;
    }

    function turnOff() {
      on = false;
      stopAll();
      stick.drop();
      closeSheet();
      closeChooser();
      moved.reverse().forEach(function (m) {
        m.mark.parentNode.replaceChild(m.node, m.mark);
      });
      moved = [];
      var b = built;
      if (iosTip) iosTip.remove();
      [b.floor, b.top, b.prompt, b.stick, b.toast, b.sheet, b.info, b.util, b.wait].forEach(function (n) {
        n.remove();
      });
      b.vitals.classList.remove('ph-vitals');
      b.dock.classList.remove('ph-dock', 'no-bolts');
      document.documentElement.classList.remove('phone', 'ph-tall', 'ph-wide', 'ph-square', 'ph-compact', 'ph-roomy', 'ph-low');
      lastFit = '';
      api.renderer.setView(864, 528, 0, 0);
      NS.PhoneText.use(false);
      api.relabel();
    }

    function relabel() {
      Array.prototype.forEach.call(document.querySelectorAll('[data-ph-text]'), function (n) {
        n.textContent = t(n.getAttribute('data-ph-text'));
      });
      labelChooser();
      if (sheet) openSheet(sheet);
    }

    // Rotating, folding, split screen, the address bar: only the picture changes. An open panel, a story
    // or an aim stays as it is, and no turn can pass: a finger that was down no longer counts and a walk stops.
    function resize() {
      if (!on) return;
      var layout = Touch.chooseLayout(root.innerWidth, root.innerHeight);
      var html = document.documentElement;
      ['tall', 'wide', 'square'].forEach(function (kind) {
        html.classList.toggle('ph-' + kind, layout.kind === kind);
      });
      ['compact', 'roomy', 'low'].forEach(function (flag) {
        html.classList.toggle('ph-' + flag, layout[flag]);
      });
      fitView();
      if (sheet === 'map') drawMap();
    }

    // The view takes the whole frame; tiles keep a size a finger can hit
    function fitView() {
      if (!on) return;
      var w = built.frame.clientWidth;
      var h = built.frame.clientHeight;
      if (w < 40 || h < 40) return;
      var state = api.getState();
      var view = Touch.computeView(w, h, ZOOMS[zoom], NS.Renderer.TILE_SIZE);
      // Notices lie over the top of the view: let the map slide down from under them
      var pad = Math.round(((state && state.isTutorial ? 128 : 50) * NS.Renderer.TILE_SIZE) / view.tile);
      // The same at the bottom for the stick, so the hunter never stands under it. The boss's bar goes below it.
      var hasStick = controls.mode !== 'touch';
      var size = Touch.stickSize(w, h, view.tile);
      var lift = bossHere(state) ? Math.round(view.tile) + 4 : 8;
      var padLow = hasStick ? Math.round(((size + lift + 4) * NS.Renderer.TILE_SIZE) / view.tile) : 0;
      var pixels = (w * (root.devicePixelRatio || 1)) / view.w;
      var fit = [view.w, view.h, pad, padLow, hasStick, controls.side, pixels].join();
      if (fit === lastFit) return;
      lastFit = fit;
      gesture.cancel();
      pressed = null;
      walk = null;
      stick.drop();
      built.stick.classList.toggle('hidden', !hasStick);
      built.frame.classList.toggle('stick-left', controls.side === 'left');
      built.frame.classList.toggle('stick-right', controls.side === 'right');
      built.frame.style.setProperty('--stick', size + 'px');
      built.frame.style.setProperty('--stick-lift', lift + 'px');
      api.renderer.setView(view.w, view.h, pad, padLow, pixels);
    }

    function bossHere(state) {
      return !!state && state.map.monsters.some(function (m) {
        return m.isBoss && m.hp > 0;
      });
    }

    var padFor = null;
    function refreshHud() {
      var state = api.getState();
      if (!on || !state) return;
      var pads = !!state.isTutorial + ' ' + bossHere(state);
      if (padFor !== pads) {
        padFor = pads;
        fitView();
      }
      built.floor.textContent = state.isTutorial ? byId('stat-floor').textContent : t('floor', { floor: state.floor });
      built.dock.classList.toggle('no-bolts', byId('btn-bolt-cycle').classList.contains('hidden'));

      var log = byId('message-log');
      built.last.innerHTML = Array.prototype.slice
        .call(log.children, -3)
        .map(function (n) {
          return n.outerHTML;
        })
        .join('');
      log.scrollTop = log.scrollHeight;

      // The tutorial names buttons by their keys: light up the matching buttons instead
      var keys = state.isTutorial
        ? Array.prototype.map.call(document.querySelectorAll('#tut-keycaps kbd'), function (k) {
            return k.textContent;
          })
        : [];
      [['1', 'blade-steel'], ['2', 'blade-silver'], ['Q', 'btn-potion'], ['F', 'btn-fire'], ['X', 'btn-crossbow'], ['E', 'btn-stairs']].forEach(function (pair) {
        byId(pair[1]).classList.toggle('ph-pulse', keys.indexOf(pair[0]) !== -1);
      });
      if (state.isTutorial && state.status === 'playing') {
        // It refills whatever runs out, so these always answer
        ['btn-potion', 'btn-fire', 'btn-crossbow'].forEach(function (id) {
          byId(id).disabled = false;
        });
      }
      var boss = state.map.monsters.some(function (m) {
        return m.isBoss && m.hp > 0 && NS.Engine.isMonsterVisible(state, m);
      });
      built.frame.classList.toggle('ph-boss', boss);
      if (sheet) openSheet(sheet);
    }

    // ---- Notices ----

    function say(text, ms, warn) {
      var box = api.isBlocked() ? built.toast : built.prompt;
      hush();
      box.textContent = text;
      box.classList.remove('hidden');
      box.classList.toggle('warn', !!warn);
      promptUntil = now() + (ms || 2600);
    }

    function hush() {
      built.prompt.classList.add('hidden');
      built.toast.classList.add('hidden');
      promptUntil = 0;
      newsShown = false;
    }

    // ---- Tap again ----

    function disarm() {
      var wasPotion = !!(armed && armed.key === 'button potion');
      if (armed && armed.node) armed.node.classList.remove('ph-armed');
      if (armed) hush();
      armed = null;
      if (wasPotion && api.setPotionPreview) api.setPotionPreview(false);
    }

    // True on the second tap. The first one only marks what was asked for.
    function confirmTap(key, text, extra) {
      var at = now();
      var state = api.getState();
      var turn = state ? state.seed + '/' + state.turns : '';
      if (armed && armed.key === key && armed.turn === turn && at - armed.at < Touch.CONFIG.armMs) {
        if (at - armed.at < 140) return false; // one finger bouncing
        disarm();
        return true;
      }
      disarm();
      armed = Object.assign({ key: key, at: at, turn: turn }, extra);
      if (armed.node) armed.node.classList.add('ph-armed');
      say(text, Touch.CONFIG.armMs, true);
      return false;
    }

    function stopAll() {
      walk = null;
      disarm();
      if (aim) cancelAim();
    }

    // ---- Buttons ----

    function onUtilClick(ev) {
      var b = ev.target.closest('[data-ph]');
      if (!b || !on) return;
      var id = b.getAttribute('data-ph');
      var wasWalking = !!walk;
      stopAll();
      stick.halt();
      if (id === 'close') closeSheet();
      else if (id === 'inspect') {
        if (wasWalking || api.isBlocked()) return;
        if (NS.Look.listVisible(api.getState()).length === 0) say(t('no_foes'));
        else api.lookNext();
      } else if (built.pane[id]) openSheet(id);
      else if (MENU[id]) MENU[id]();
    }

    function onDockClick(ev) {
      if (!on) return;
      var b = ev.target.closest('button');
      if (!b) return;
      ev.stopPropagation();
      stick.halt(); // a resting thumb gives no order until it tilts again
      if (walk) {
        walk = null; // any tap only stops a walk
        return;
      }
      if (api.isBlocked() || sheet) return;
      var state = api.getState();
      var id = b.id.replace('btn-', '');
      if (aim && aim.weapon === id) {
        shoot();
        return;
      }
      if (aim) cancelAim();
      if (b === built.wait) return act({ type: 'wait' });
      if (id === 'blade-steel' || id === 'blade-silver') return act({ type: 'swap_blade', blade: id.slice(6) });
      if (id === 'stairs') return act({ type: 'stairs' });
      if (id === 'bolt-cycle') {
        disarm();
        api.cycleBolt();
        return;
      }
      var plan = Touch.planButton(state, id);
      if (plan.kind === 'act') act({ type: id });
      else if (plan.kind === 'aim') startAim(id);
      else if (plan.kind === 'arm') {
        var text;
        if (id === 'skill') {
          text = t('again_skill', { name: b.querySelector('span').textContent });
        } else if (id === 'potion' && plan.preview) {
          var pv = plan.preview;
          var netStr = (pv.netFromHp > 0 ? '+' : '') + pv.netFromHp;
          text = pv.overLimit
            ? pv.fatal
              ? t('again_toxic_fatal', { healed: pv.healed, loss: pv.toxLoss, max: pv.maxHp })
              : t('again_toxic_kept', { healed: pv.healed, loss: pv.toxLoss, net: netStr, kept: pv.keptHp, max: pv.maxHp })
            : t('again_potion_kept', { healed: pv.healed, kept: pv.keptHp, max: pv.maxHp });
        } else {
          text = t('again_' + plan.reason);
        }
        var confirmed = confirmTap('button ' + id, text, { node: b, tiles: plan.aim ? [].concat.apply([], plan.aim.lines) : null });
        if (id === 'potion' && api.setPotionPreview) api.setPotionPreview(!confirmed);
        if (confirmed) act({ type: id });
      }
    }

    function act(action) {
      disarm();
      hush();
      api.act(action);
    }

    // ---- Aiming ----

    function startAim(weapon) {
      disarm();
      var state = api.getState();
      var list = Touch.listAims(state, weapon);
      aim = { weapon: weapon, list: list, index: Touch.pickAim(state, list), turns: state.turns };
      byId('btn-' + weapon).classList.add('ph-armed');
      tellAim();
    }

    function tellAim() {
      var a = aim.list[aim.index];
      if (a.hurtsYou) say(t('aim_hurts'), 60000, true);
      else if (a.targets.length === 0 && aim.picked) say(t('aim_none'), 60000);
      else say(t(aim.weapon === 'fire' ? 'aim_fire' : 'aim_bolt'), 60000);
    }

    function cancelAim() {
      byId('btn-' + aim.weapon).classList.remove('ph-armed');
      aim = null;
      hush();
    }

    function shoot() {
      var a = aim.list[aim.index];
      var weapon = aim.weapon;
      cancelAim();
      // The four directions are free to choose, as the class skills already do for themselves
      api.getState().player.facing = { dx: a.dx, dy: a.dy };
      act({ type: weapon });
    }

    function tapWhileAiming(tile) {
      var i = Touch.aimFromTap(api.getState(), aim.list, tile.x, tile.y);
      if (i < 0) return cancelAim();
      var sure = aim.picked && aim.index === i;
      aim.index = i;
      aim.picked = true;
      var a = aim.list[i];
      if (a.targets.length > 0 && (!a.hurtsYou || sure)) shoot();
      else tellAim();
    }

    // ---- The grid ----

    function tileUnder(ev) {
      var box = api.canvas.getBoundingClientRect();
      return api.renderer.tileAtPoint(
        ((ev.clientX - box.left) * NS.Renderer.LOGICAL_W) / box.width,
        ((ev.clientY - box.top) * NS.Renderer.LOGICAL_H) / box.height
      );
    }

    function onDown(ev) {
      if (!on || ev.target.closest('button')) return;
      stick.halt();
      gesture.down(ev.pointerId, ev.clientX, ev.clientY, now());
      // The tile is read at once: the view may still slide while the finger is down
      pressed = gesture.isDown() && !api.isBlocked() && now() > quietUntil ? tileUnder(ev) : null;
      if (pressed) pressed.stopped = !!walk;
      walk = null;
    }

    function onUp(ev) {
      if (!on) return;
      var g = gesture.up(ev.pointerId, ev.clientX, ev.clientY, now());
      var tile = pressed;
      pressed = null;
      // A tap that stopped a walk does nothing else
      if (!g || !tile || tile.stopped || api.isBlocked() || sheet) return;
      if (aim) tapWhileAiming(tile);
      else tapTile(tile);
    }

    // ---- The stick ----

    function onStickDown(ev) {
      ev.stopPropagation(); // the map below gets none of it
      if (!on || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      var box = built.stick.getBoundingClientRect();
      try {
        built.stick.setPointerCapture(ev.pointerId);
      } catch (err) {
        // The finger is already gone
      }
      walk = null;
      stick.down(ev.pointerId, box.left + box.width / 2, box.top + box.height / 2, box.width / 2, ev.clientX, ev.clientY, now());
      if (api.isBlocked() || sheet || now() < quietUntil) stick.halt();
      runStick();
    }

    function onStickMove(ev) {
      ev.stopPropagation();
      if (!on) return;
      stick.move(ev.pointerId, ev.clientX, ev.clientY, now());
      runStick();
    }

    function onStickUp(ev) {
      ev.stopPropagation();
      stick.up(ev.pointerId);
      showStick();
    }

    // ---- A second finger ----

    // Browsers give no click to a second finger, so with a thumb resting on the stick the buttons
    // under the game read that finger themselves.
    function onSecondDown(ev) {
      var button = ev.target.closest('button');
      if (on && button && !ev.isPrimary && ev.pointerType === 'touch' && stick.view()) second.down(ev.pointerId, button);
    }

    function onSecondUp(ev) {
      var button = second.up(ev.pointerId, document.elementFromPoint(ev.clientX, ev.clientY), now());
      if (on && button) button.click();
    }

    function onSecondCancel(ev) {
      second.cancel(ev.pointerId);
    }

    // Should a browser send its own click after all, one press stays one press
    function onceOnly(ev) {
      if (second.echo(ev.target, ev.isTrusted, now())) ev.stopImmediatePropagation();
    }

    function runStick() {
      var order = stick.due(now());
      if (order) stickTurn(order);
      showStick();
    }

    function stickTurn(order) {
      if (api.isBlocked() || sheet) return stick.halt();
      if (aim) {
        // While aiming a tilt only turns the aim; the button shoots
        aim.list.forEach(function (a, i) {
          if (a.dx === order.dx && a.dy === order.dy) aim.index = i;
        });
        aim.picked = true;
        tellAim();
        return stick.halt();
      }
      var state = api.getState();
      var plan = Touch.planStep(state, order.dx, order.dy);
      var to = { x: state.player.x + order.dx, y: state.player.y + order.dy };
      if (plan.kind === 'confirm') {
        // Same question a tap gets. Holding on is never the answer: it takes a new tilt.
        var sure = confirmTap('tile ' + to.x + ',' + to.y, t('stick_' + plan.reason), { tiles: [to] });
        if (!sure || order.held) return stick.halt();
      } else if (order.held && !Touch.canHold(state, order.dx, order.dy)) return stick.halt();
      walk = null;
      var before = Touch.stickSnapshot(state);
      act({ type: 'move', dx: order.dx, dy: order.dy });
      var stop = Touch.stickStop(before, Touch.stickSnapshot(api.getState()), plan.kind === 'attack' ? null : to);
      stick.done(now(), stop);
      if (order.held && (stop === 'hurt' || stop === 'foe' || stop === 'warning') && root.navigator.vibrate) root.navigator.vibrate(15);
    }

    function showStick() {
      var v = stick.view();
      var look = v ? [Math.round(v.x), Math.round(v.y), v.dir, v.halted && v.dir >= 0].join() : '';
      if (look === stickLook) return;
      stickLook = look;
      built.knob.style.transform = v ? 'translate(' + Math.round(v.x) + 'px,' + Math.round(v.y) + 'px)' : '';
      built.stick.classList.toggle('held', !!v);
      built.stick.classList.toggle('halted', !!v && v.halted && v.dir >= 0);
      Array.prototype.forEach.call(built.stick.querySelectorAll('i'), function (arrow, i) {
        arrow.classList.toggle('lit', !!v && v.dir === i);
      });
    }

    function tapTile(tile) {
      var plan = Touch.planTap(api.getState(), tile.x, tile.y);
      if (!Touch.tapAllowed(controls.mode, plan.kind)) {
        if (plan.kind !== 'none') say(t('tap_off'));
        return;
      }
      if (plan.kind === 'confirm') {
        var text = plan.reason === 'long' ? t('long_walk', { turns: plan.turns }) : t('danger_' + plan.reason);
        if (!confirmTap('tile ' + tile.x + ',' + tile.y, text, { tiles: [tile] })) return;
        plan = plan.then;
      }
      disarm();
      if (plan.kind === 'attack' || plan.kind === 'step') act({ type: 'move', dx: plan.dx, dy: plan.dy });
      else if (plan.kind === 'walk') {
        hush();
        walk = { path: plan.path, i: 0, at: 0 };
      } else if (plan.kind === 'inspect') api.look(plan.id);
      else if (plan.kind === 'refuse') say(t({ rooted: 'rooted', danger: 'no_danger_walk', no_way: 'no_way' }[plan.reason]));
    }

    function hold(tile) {
      var foe = NS.Look.findVisibleAt(api.getState(), tile.x, tile.y);
      if (!foe) return;
      if (aim) cancelAim();
      disarm();
      api.look(foe.id);
      if (root.navigator.vibrate) root.navigator.vibrate(15);
    }

    function stepWalk(at) {
      if (at < walk.at) return;
      var state = api.getState();
      var next = walk.path[walk.i];
      if (api.isBlocked() || sheet || Touch.dangerAt(state, next.x, next.y)) {
        walk = null;
        return;
      }
      var before = Touch.snapshot(state);
      api.act({ type: 'move', dx: next.x - state.player.x, dy: next.y - state.player.y });
      var stop = Touch.shouldStop(before, Touch.snapshot(api.getState()), next);
      walk.i++;
      walk.at = at + Touch.CONFIG.walkMs;
      if (stop || walk.i >= walk.path.length) walk = null;
    }

    // ---- Marks drawn over the map ----

    // The hunter sees farther than a narrow screen shows: an arrow at the edge for every foe out there
    function drawFarFoes(ctx, cam, size) {
      var state = api.getState();
      var w = NS.Renderer.LOGICAL_W;
      var h = NS.Renderer.LOGICAL_H;
      if (state.status !== 'playing') return;
      NS.Look.listVisible(state).forEach(function (m) {
        var x = (m.x + 0.5) * size - cam.camX;
        var y = (m.y + 0.5) * size - cam.camY;
        if (x > 0 && x < w && y > 0 && y < h) return;
        var px = Math.max(16, Math.min(w - 16, x));
        var py = Math.max(16, Math.min(h - 16, y));
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.atan2(y - py, x - px));
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-8, -11);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-8, 11);
        ctx.closePath();
        ctx.fillStyle = '#ff6a55';
        ctx.strokeStyle = '#1a0806';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      });
    }

    function paint(ctx, cam, size) {
      function box(tile, fill, line) {
        var x = tile.x * size - cam.camX;
        var y = tile.y * size - cam.camY;
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, size, size);
        }
        if (line) {
          ctx.strokeStyle = line;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x + TILE_PAD, y + TILE_PAD, size - TILE_PAD * 2, size - TILE_PAD * 2);
        }
      }
      ctx.save();
      if (walk) {
        ctx.fillStyle = 'rgba(255, 226, 140, 0.75)';
        walk.path.slice(walk.i).forEach(function (p) {
          ctx.fillRect((p.x + 0.5) * size - cam.camX - 3, (p.y + 0.5) * size - cam.camY - 3, 6, 6);
        });
      }
      if (armed && armed.tiles) {
        armed.tiles.forEach(function (p) {
          box(p, 'rgba(255, 176, 64, 0.26)', 'rgba(255, 210, 110, 0.95)');
        });
      }
      if (aim) {
        aim.list.forEach(function (a, i) {
          var chosen = i === aim.index;
          a.tiles.forEach(function (p) {
            box(p, chosen ? 'rgba(255, 150, 60, 0.34)' : 'rgba(255, 220, 150, 0.12)', chosen ? 'rgba(255, 206, 110, 0.95)' : null);
          });
        });
      }
      drawFarFoes(ctx, cam, size);
      if (pressed && gesture.isDown()) box(pressed, 'rgba(255, 255, 255, 0.12)', 'rgba(255, 255, 255, 0.6)');
      ctx.restore();
    }

    function frame(at) {
      if (!on) return;
      if (lastLang !== api.getLang()) {
        lastLang = api.getLang();
        relabel();
        refreshHud();
      }
      var screen = api.getScreen() + (api.isBlocked() ? ' blocked' : '');
      if (screen !== lastScreen) {
        lastScreen = screen;
        quietUntil = now() + 250;
        stopAll();
        stick.drop();
        if (sheet && api.isBlocked()) closeSheet();
        if (newsShown) hush(); // never left lying over another screen's buttons
        refreshHud();
      }
      if (promptUntil && now() > promptUntil) {
        if (armed) disarm();
        hush();
      }
      if (offlineNews && !promptUntil && !sheet && !api.isBlocked()) {
        offlineNews = false;
        say(t('offline_ready'), 5000);
        newsShown = true;
      }
      var state = api.getState();
      if (!state) return;
      if (aim && aim.turns !== state.turns) cancelAim();
      var g = gesture.hold(now());
      if (g && pressed && !api.isBlocked()) hold(pressed);
      if (walk) stepWalk(at);
      runStick();
      api.renderer.drawOver(paint);
    }

    // ---- Sheets ----

    function drawMap() {
      var state = api.getState();
      if (!state) return;
      var dpr = Math.min(3, root.devicePixelRatio || 1);
      var room = built.pane.map;
      var cols = state.map.width + 2;
      var rows = state.map.height + 2;
      var size = Math.min((room.clientWidth - 18) / cols, (root.innerHeight * 0.62) / rows);
      var c = built.map;
      c.width = Math.round(cols * size * dpr);
      c.height = Math.round(rows * size * dpr);
      c.style.width = Math.round(cols * size) + 'px';
      c.style.height = Math.round(rows * size) + 'px';
      api.renderer.drawMapTo(c.getContext('2d'), state, size * dpr);
    }

    function menuRow(id, text, cls) {
      return '<button type="button" class="btn ' + (cls || '') + '" data-ph="' + id + '">' + api.escapeHtml(text) + '</button>';
    }

    function fillMenu() {
      var state = api.getState();
      var isTutorial = !!(state && state.isTutorial);
      var note = state && !isTutorial ? t('turn_note', { turns: state.turns, kills: state.kills, coins: state.player.coins || 0 }) : '';
      var soundOn = byId('sound-toggle-top').getAttribute('aria-pressed') === 'true';
      var vis = api.getVisuals ? api.getVisuals() : { mode: 'full', reducedMotion: false };
      var canFull = document.fullscreenEnabled && !root.matchMedia('(display-mode: standalone)').matches;
      // Each language is shown by its own name, so it can be found by someone who cannot read this one.
      var otherLang = api.getLang() === 'ko' ? 'English' : '한국어';
      built.pane.menu.innerHTML =
        (note ? '<p class="ph-note">' + api.escapeHtml(note) + '</p>' : '') +
        menuRow('close', t('menu_resume'), 'btn-primary') +
        '<div class="ph-pair">' + menuRow('help', t('menu_help')) + menuRow('bestiary', t('menu_bestiary')) + '</div>' +
        '<div class="ph-pair">' + menuRow('sound', t('menu_sound', { state: t(soundOn ? 'on' : 'off') })) + menuRow('lang', otherLang) + '</div>' +
        '<div class="ph-pair">' + menuRow('effects', t('menu_effects', { mode: api.t('title.effects_' + vis.mode) })) + menuRow('motion', t('menu_motion', { state: t(vis.reducedMotion ? 'on' : 'off') })) + '</div>' +
        '<div class="ph-pair">' + menuRow('zoom', t('menu_zoom', { size: t('zoom_' + zoom) })) + menuRow('controls', t('menu_controls', { mode: t('ctl_' + controls.mode) })) + '</div>' +
        (controls.mode === 'touch' ? '' : menuRow('stick', t('menu_stick', { side: t('stick_side_' + controls.side) }))) +
        (canFull ? menuRow('full', t('menu_full')) : '') +
        menuRow('title', t(isTutorial ? 'menu_tut_btn' : 'menu_title_btn')) +
        (isTutorial ? '' : '<p class="ph-note">' + api.escapeHtml(t('menu_saved')) + '</p>') +
        (isApple() ? '<p class="ph-note">' + api.escapeHtml(t('ios_sound') + (isInstalled() ? '' : ' ' + t('ios_home'))) + '</p>' : '');
    }

    var MENU = {
      help: function () {
        closeSheet();
        api.openHelp();
      },
      bestiary: function () {
        closeSheet();
        api.openBestiary();
      },
      sound: function () {
        byId('sound-toggle-top').click();
        fillMenu();
      },
      effects: function () {
        if (api.cycleVisuals) api.cycleVisuals();
        fillMenu();
      },
      motion: function () {
        if (api.toggleReducedMotion) api.toggleReducedMotion();
        fillMenu();
      },
      lang: function () {
        byId('lang-toggle-top').click(); // frame() then renames the buttons
      },
      zoom: function () {
        zoom = (zoom + 1) % ZOOMS.length;
        try {
          root.localStorage.setItem(ZOOM_KEY, String(zoom));
        } catch (err) {
          // Keeps for this visit only
        }
        resize();
        fillMenu();
      },
      controls: function () {
        setMode(Touch.MODES[(Touch.MODES.indexOf(controls.mode) + 1) % Touch.MODES.length]);
        fillMenu();
      },
      stick: function () {
        controls.side = controls.side === 'left' ? 'right' : 'left';
        save(STICK_KEY, controls.side);
        fitView();
        fillMenu();
      },
      full: function () {
        var html = document.documentElement;
        var done = document.fullscreenElement ? document.exitFullscreen() : html.requestFullscreen({ navigationUI: 'hide' });
        if (done && done.catch) done.catch(function () {});
      },
      title: function () {
        closeSheet();
        api.showTitle();
      }
    };

    function openSheet(id) {
      if (!api.getState() || api.isBlocked()) return;
      sheet = id;
      built.sheet.classList.remove('hidden');
      Object.keys(built.pane).forEach(function (key) {
        built.pane[key].classList.toggle('hidden', key !== id);
      });
      built.sheetTitle.textContent = t(id === 'menu' ? 'menu_title' : id);
      if (id === 'gear') built.pills.innerHTML = byId('status-pills').innerHTML;
      if (id === 'map') drawMap();
      if (id === 'menu') fillMenu();
      if (id === 'log') byId('message-log').scrollTop = byId('message-log').scrollHeight;
    }

    function closeSheet() {
      sheet = null;
      built.sheet.classList.add('hidden');
      quietUntil = now() + 250;
    }

    // ---- Every other screen: guard against taps that land by accident ----

    document.addEventListener(
      'click',
      function (ev) {
        if (!on || !ev.isTrusted) return;
        var layer = ev.target.closest('.overlay');
        if (!layer) return;
        if (now() - (shownAt.has(layer) ? shownAt.get(layer) : -SETTLE_MS) < SETTLE_MS) {
          ev.stopPropagation();
          ev.preventDefault();
          return;
        }
        var card = ev.target.closest('.perk-card, .shop-item-btn');
        if (!card || card.disabled || card.hasAttribute('data-strongroom-shelf') || card.hasAttribute('data-prop-leave')) {
          disarm();
          return;
        }
        var buying = card.classList.contains('shop-item-btn');
        card.setAttribute('data-again', t(buying ? 'again_buy' : 'again_card'));
        if (!confirmTap('card ' + card.textContent, t(buying ? 'again_buy' : 'again_card'), { node: card })) {
          hush(); // the card says it itself
          promptUntil = now() + Touch.CONFIG.armMs;
          ev.stopPropagation();
          ev.preventDefault();
        }
      },
      true
    );

    // A finger only counts as the player's consent to keep history entries once it is lifted
    document.addEventListener(
      'pointerup',
      function () {
        if (!on) return;
        fillBack();
      },
      true
    );

    document.addEventListener('contextmenu', function (ev) {
      if (on && !ev.target.closest('input')) ev.preventDefault();
    });

    // ---- iOS Safari ----

    // Safari ignores user-scalable=no, and still drags the whole page about where nothing can scroll
    if (isApple()) {
      ['gesturestart', 'gesturechange'].forEach(function (type) {
        document.addEventListener(type, function (ev) {
          if (on) ev.preventDefault();
        });
      });
      document.addEventListener(
        'touchmove',
        function (ev) {
          if (on && ev.cancelable && (ev.touches.length > 1 || !canScroll(ev.target))) ev.preventDefault();
        },
        { passive: false }
      );
      // Without a listener Safari never shows a button as pressed
      document.addEventListener('touchstart', function () {}, { passive: true });
      // The keyboard can leave the page pushed up after it closes
      document.addEventListener('focusout', function () {
        if (on) root.scrollTo(0, 0);
      });
    }

    // ---- Back button ----

    function fillBack() {
      if (!on) return;
      try {
        while (backDepth < BACK_DEPTH) root.history.pushState({ ash: ++backDepth }, '');
      } catch (err) {
        // Pages opened as files may refuse; back then simply leaves, and the run is saved
      }
    }

    root.addEventListener('popstate', function (ev) {
      var depth = ev.state && ev.state.ash ? ev.state.ash : 0;
      var forward = depth > backDepth;
      backDepth = depth;
      if (!on || forward || ignorePop) {
        ignorePop = false;
        return;
      }
      var plan = Touch.planBack({
        sheet: !!sheet,
        aiming: !!aim,
        armed: !!armed,
        walking: !!walk,
        layer: api.closeTopLayer(true),
        screen: api.getScreen()
      });
      if (plan === 'close_sheet') closeSheet();
      else if (plan === 'cancel') stopAll();
      else if (plan === 'close_layer') api.closeTopLayer(false);
      else if (plan === 'title') api.showTitle();
      else if (plan === 'menu') openSheetOrTitle();
      else {
        // Drop the spare entries: the next press really leaves
        say(t('leave_hint'), 3000);
        if (backDepth > 0) {
          ignorePop = true;
          root.history.go(-backDepth);
        }
      }
    });

    // Village, shrine and level-up have no menu of their own; their run is saved, so back leads to the title
    function openSheetOrTitle() {
      if (api.isBlocked()) api.showTitle();
      else openSheet('menu');
    }

    // ---- Leaving and coming back ----

    // Every turn and every choice is saved as it happens. Saving again here would only let a forgotten
    // tab overwrite newer progress made in the installed app.
    document.addEventListener('visibilitychange', function () {
      if (!on || !document.hidden) return;
      walk = null;
      stick.drop();
    });

    // Another window took over (split screen, a system panel): the finger may never be seen lifting
    root.addEventListener('blur', function () {
      walk = null;
      stick.drop();
    });

    function check() {
      // Unfolding or plugging in a mouse in the middle of a run must not throw the phone layout away
      var want = isPhone() || (on && !/phone=0/.test(root.location.search) && root.matchMedia('(any-pointer: coarse)').matches);
      if (want && !on) turnOn();
      else if (!want && on) turnOff();
      else resize();
    }

    backDepth = root.history.state && root.history.state.ash ? root.history.state.ash : 0;
    root.addEventListener('resize', check);
    root.matchMedia('(pointer: coarse)').addEventListener('change', check);
    if (isPhone()) {
      // app.js finishes its own start first
      root.queueMicrotask(function () {
        check();
        NS.Offline.start(function () {
          offlineNews = true;
        });
        if (root.matchMedia('(display-mode: standalone)').matches && root.navigator.storage && root.navigator.storage.persist) {
          root.navigator.storage.persist();
        }
      });
    }

    return {
      isOn: function () {
        return on;
      },
      frame: frame,
      swordMarks: function () {
        return { steel: t('steel_mark'), silver: t('silver_mark') };
      }
    };
  }

  NS.Phone = { start: start, isPhone: isPhone };
})(typeof globalThis !== 'undefined' ? globalThis : window);
