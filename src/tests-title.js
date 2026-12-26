(function (root) {
  'use strict';

  // The title screen in two steps: the front door, then the setup of a new hunt
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Input = NS.Input || (req ? req('./input.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);

  var FRONT = [
    'contract-title', 'contract-summary', 'contract-meta', 'continue-btn', 'new-hunt-btn', 'tutorial-btn',
    'title-bestiary-btn', 'title-scores-btn', 'sound-toggle-title', 'volume-title', 'lang-toggle-title',
    'title-effects-btn', 'title-motion-btn', 'contract-best'
  ];
  var SETUP = [
    'setup-back-btn', 'setup-contract', 'kit-buttons', 'kit-portrait', 'kit-desc', 'kit-skill', 'kit-passive',
    'replay-intro-btn', 'diff-normal-btn', 'diff-easy-btn', 'title-checkpoint-btn', 'title-hints-btn',
    'curse-buttons', 'seed-input', 'reroll-btn', 'overwrite-confirm', 'start-btn'
  ];

  function eq(a, b, msg) {
    if (a !== b) throw new Error(msg + ': expected ' + b + ', got ' + a);
  }

  function press(code, step, extra, ev) {
    var ctx = { screen: 'title', titleStep: step, helpOpen: false, inTextInput: false };
    for (var k in extra || {}) ctx[k] = extra[k];
    var event = { code: code, key: code };
    for (var e in ev || {}) event[e] = ev[e];
    var mapped = Input.mapKeyEvent(event, ctx);
    return mapped ? mapped.type : null;
  }

  var TESTS = [
    {
      name: 'Title steps: Enter takes the job on the front door and starts the hunt in setup',
      run: function () {
        ['Enter', 'NumpadEnter'].forEach(function (code) {
          eq(press(code, 'front'), 'open_setup', 'front ' + code);
          eq(press(code, 'setup'), 'start_game', 'setup ' + code);
        });
        eq(press('Enter', 'setup', { inTextInput: true }), 'start_game', 'from the seed field');
      }
    },
    {
      name: 'Title steps: Escape goes back from setup and does nothing on the front door',
      run: function () {
        eq(press('Escape', 'setup'), 'setup_back', 'setup');
        eq(press('Escape', 'setup', { inTextInput: true }), 'setup_back', 'from the seed field');
        eq(press('Escape', 'front'), null, 'front');
        eq(press('Escape', 'setup', { inTextInput: true }, { isComposing: true }), null, 'Korean typing');
      }
    },
    {
      name: 'Title steps: a button reached by keyboard presses itself, a held Enter does not run through',
      run: function () {
        eq(press('Enter', 'front', { buttonFocused: true }), null, 'front');
        eq(press('Enter', 'setup', { buttonFocused: true }), null, 'setup');
        // the repeat is swallowed, or it would press the button that was just given the focus
        eq(press('Enter', 'front', {}, { repeat: true }), 'noop', 'held');
        eq(press('Enter', 'setup', { buttonFocused: true }, { repeat: true }), 'noop', 'held on a button');
      }
    },
    {
      name: 'Title steps: the new words exist in both languages',
      run: function () {
        ['title.new_hunt', 'title.start', 'title.back', 'title.setup_heading', 'title.seed_placeholder'].forEach(function (key) {
          var en = I18n.t('en', key);
          var ko = I18n.t('ko', key);
          if (en === key || ko === key || en === ko) throw new Error(key + ' is not translated');
        });
      }
    },
    {
      name: 'Title steps: every control is on exactly one of the two screens',
      run: function () {
        if (!req) return; // file check needs the command line
        var html = req('fs').readFileSync(__dirname + '/../index.html', 'utf8');
        var a = html.indexOf('id="title-front"');
        var b = html.indexOf('id="title-setup"');
        var end = html.indexOf('id="village-overlay"');
        if (a < 0 || b < a || end < b) throw new Error('the two panes are missing');
        var front = html.slice(a, b);
        var setup = html.slice(b, end);
        FRONT.forEach(function (id) {
          eq(front.indexOf('id="' + id + '"') !== -1 && setup.indexOf('id="' + id + '"') === -1, true, id + ' on the front door');
        });
        SETUP.forEach(function (id) {
          eq(setup.indexOf('id="' + id + '"') !== -1 && front.indexOf('id="' + id + '"') === -1, true, id + ' in setup');
        });
        eq(/id="title-setup" class="title-pane hidden"/.test(html), true, 'setup starts closed');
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
    var passed = results.filter(function (r) { return r.ok; }).length;
    return { total: results.length, passed: passed, failed: results.length - passed, results: results };
  }

  NS.TestsTitle = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsTitle;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
