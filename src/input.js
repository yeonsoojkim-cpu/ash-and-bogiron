(function (root) {
  'use strict';

  var NS = (root.AshBogiron = root.AshBogiron || {});

  var SCROLL_CODES = {
    ArrowUp: true,
    ArrowDown: true,
    ArrowLeft: true,
    ArrowRight: true,
    Space: true
  };

  var SCROLL_KEYS = {
    ArrowUp: true,
    ArrowDown: true,
    ArrowLeft: true,
    ArrowRight: true,
    ' ': true,
    Spacebar: true
  };

  function isScrollKey(code, key) {
    return !!(SCROLL_CODES[code] || SCROLL_KEYS[key]);
  }

  /**
   * Pure keyboard mapper (no DOM). Uses physical ev.code first so Korean IME
   * (where ev.key is a Hangul jamo like "ㅈ" or "Process") keeps working,
   * falling back to ev.key when ev.code is missing/unmapped.
   *
   * @param {object} ev - { code, key, keyCode, shiftKey, ctrlKey, altKey, metaKey, isComposing }
   * @param {object} ctx - { screen: 'title'|'playing'|'levelup'|'end', helpOpen: boolean, inTextInput: boolean }
   * @returns {object|null}
   */
  function mapKeyEvent(ev, ctx) {
    if (!ev || !ctx) return null;

    // Never intercept browser shortcuts when Ctrl, Alt, or Meta is held
    if (ev.ctrlKey || ev.altKey || ev.metaKey) {
      return null;
    }

    var code = ev.code || '';
    var key = ev.key || '';
    var composing = !!(ev.isComposing || ev.keyCode === 229 || key === 'Process');

    // Inside text input (seed field): do not hijack typing or IME composition confirmation
    if (ctx.inTextInput) {
      if (composing) return null;
      if (code === 'Enter' || code === 'NumpadEnter' || key === 'Enter') {
        return { type: 'start_game', preventDefault: true };
      }
      return null;
    }

    var scroll = isScrollKey(code, key);

    // Sound on/off works on every screen
    if (code === 'KeyN' || (!code && (key === 'n' || key === 'N'))) {
      return { type: 'toggle_sound', preventDefault: true };
    }

    if (ctx.bestiaryOpen) {
      if (code === 'Escape' || key === 'Escape') {
        return { type: 'close_bestiary', preventDefault: true };
      }
      if (code === 'ArrowLeft' || code === 'KeyA' || (!code && key === 'ArrowLeft')) {
        return { type: 'bestiary_move', dx: -1, dy: 0, preventDefault: true };
      }
      if (code === 'ArrowRight' || code === 'KeyD' || (!code && key === 'ArrowRight')) {
        return { type: 'bestiary_move', dx: 1, dy: 0, preventDefault: true };
      }
      if (code === 'ArrowUp' || code === 'KeyW' || (!code && key === 'ArrowUp')) {
        return { type: 'bestiary_move', dx: 0, dy: -1, preventDefault: true };
      }
      if (code === 'ArrowDown' || code === 'KeyS' || (!code && key === 'ArrowDown')) {
        return { type: 'bestiary_move', dx: 0, dy: 1, preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    // Help toggle (?) works via physical Shift+Slash or '?' key
    if ((code === 'Slash' && ev.shiftKey) || (!code && key === '?') || key === '?') {
      if (ctx.screen !== 'title') {
        return { type: 'toggle_help', preventDefault: true };
      }
      return null;
    }

    if (ctx.helpOpen) {
      if (code === 'Escape' || key === 'Escape') {
        return { type: 'close_help', preventDefault: true };
      }
      if (code === 'Digit1' || code === 'Numpad1' || (!code && key === '1')) {
        return { type: 'help_tab', tab: 0, preventDefault: true };
      }
      if (code === 'Digit2' || code === 'Numpad2' || (!code && key === '2')) {
        return { type: 'help_tab', tab: 1, preventDefault: true };
      }
      if (code === 'Digit3' || code === 'Numpad3' || (!code && key === '3')) {
        return { type: 'help_tab', tab: 2, preventDefault: true };
      }
      if (code === 'ArrowLeft' || code === 'KeyA' || (!code && key === 'ArrowLeft')) {
        return { type: 'help_tab', tab: 0, delta: -1, preventDefault: true };
      }
      if (code === 'ArrowRight' || code === 'KeyD' || (!code && key === 'ArrowRight')) {
        return { type: 'help_tab', tab: 1, delta: 1, preventDefault: true };
      }
      if (code === 'Tab' || key === 'Tab') {
        return { type: 'help_tab_toggle', preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    if (ctx.screen === 'title') {
      if (!composing && (code === 'Enter' || code === 'NumpadEnter' || key === 'Enter')) {
        return { type: 'start_game', preventDefault: true };
      }
      return null;
    }

    if (ctx.screen === 'tutorial_complete') {
      if (!composing && (code === 'Enter' || code === 'NumpadEnter' || key === 'Enter')) {
        return { type: 'tutorial_begin_game', preventDefault: true };
      }
      if (code === 'Escape' || key === 'Escape') {
        return { type: 'tutorial_to_title', preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    if (ctx.screen === 'end') {
      if (code === 'KeyR' || (!code && (key === 'r' || key === 'R'))) {
        return { type: 'restart', preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    if (ctx.screen === 'village') {
      if (code === 'Escape' || key === 'Escape') {
        return { type: 'village_escape', preventDefault: true };
      }
      return null;
    }

    if (ctx.screen === 'route') {
      if (code === 'Digit1' || code === 'Numpad1' || (!code && key === '1')) {
        return { type: 'choose_route', index: 0, preventDefault: true };
      }
      if (code === 'Digit2' || code === 'Numpad2' || (!code && key === '2')) {
        return { type: 'choose_route', index: 1, preventDefault: true };
      }
      if (code === 'Escape' || key === 'Escape') {
        return { type: 'cancel_route', preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    if ((ctx.screen === 'strongroom' || ctx.screen === 'prop') && (code === 'Escape' || key === 'Escape')) {
      return { type: 'leave_strongroom', preventDefault: true };
    }

    if (ctx.screen === 'strongroom' && (code === 'Digit4' || code === 'Numpad4' || (!code && key === '4'))) {
      return { type: 'read_shelf', preventDefault: true };
    }

    if (ctx.screen === 'waypoint' || ctx.screen === 'strongroom' || ctx.screen === 'prop') {
      if (code === 'Digit1' || code === 'Numpad1' || (!code && key === '1')) {
        return { type: 'choose_waypoint', index: 0, preventDefault: true };
      }
      if (code === 'Digit2' || code === 'Numpad2' || (!code && key === '2')) {
        return { type: 'choose_waypoint', index: 1, preventDefault: true };
      }
      if (code === 'Digit3' || code === 'Numpad3' || (!code && key === '3')) {
        return { type: 'choose_waypoint', index: 2, preventDefault: true };
      }
      if (ctx.screen === 'prop' && (code === 'Digit4' || code === 'Numpad4' || (!code && key === '4'))) {
        return { type: 'choose_waypoint', index: 3, preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    if (ctx.screen === 'levelup') {
      if (code === 'Digit1' || code === 'Numpad1' || (!code && key === '1')) {
        return { type: 'choose_perk', index: 0, preventDefault: true };
      }
      if (code === 'Digit2' || code === 'Numpad2' || (!code && key === '2')) {
        return { type: 'choose_perk', index: 1, preventDefault: true };
      }
      if (code === 'Digit3' || code === 'Numpad3' || (!code && key === '3')) {
        return { type: 'choose_perk', index: 2, preventDefault: true };
      }
      return scroll ? { type: 'noop', preventDefault: true } : null;
    }

    if (ctx.screen !== 'playing') {
      return null;
    }

    if (ctx.isTutorial && (code === 'Escape' || key === 'Escape')) {
      return { type: 'tutorial_escape', preventDefault: true };
    }

    // Physical ev.code mapping first (immune to Hangul IME ev.key = 'ㅈ' / 'Process')
    switch (code) {
      case 'ArrowUp':
      case 'KeyW':
        return { type: 'action', action: { type: 'move', dx: 0, dy: -1 }, preventDefault: true };
      case 'ArrowDown':
      case 'KeyS':
        return { type: 'action', action: { type: 'move', dx: 0, dy: 1 }, preventDefault: true };
      case 'ArrowLeft':
      case 'KeyA':
        return { type: 'action', action: { type: 'move', dx: -1, dy: 0 }, preventDefault: true };
      case 'ArrowRight':
      case 'KeyD':
        return { type: 'action', action: { type: 'move', dx: 1, dy: 0 }, preventDefault: true };
      case 'Period':
      case 'NumpadDecimal':
      case 'Space':
        return { type: 'action', action: { type: 'wait' }, preventDefault: true };
      case 'Digit1':
      case 'Numpad1':
        return { type: 'action', action: { type: 'swap_blade', blade: 'steel' }, preventDefault: true };
      case 'Digit2':
      case 'Numpad2':
        return { type: 'action', action: { type: 'swap_blade', blade: 'silver' }, preventDefault: true };
      case 'KeyQ':
        return { type: 'action', action: { type: 'potion' }, preventDefault: true };
      case 'KeyO':
        return { type: 'action', action: { type: 'oil' }, preventDefault: true };
      case 'KeyF':
        return { type: 'action', action: { type: 'fire' }, preventDefault: true };
      case 'KeyZ':
        return { type: 'action', action: { type: 'skill' }, preventDefault: true };
      case 'KeyX':
        return { type: 'action', action: { type: 'crossbow' }, preventDefault: true };
      case 'KeyC':
        return { type: 'cycle_bolt', preventDefault: true };
      case 'KeyL':
        return { type: 'look_next', preventDefault: true };
      case 'KeyM':
        return { type: 'toggle_minimap', preventDefault: true };
      case 'KeyE':
      case 'Enter':
      case 'NumpadEnter':
        return { type: 'action', action: { type: 'stairs' }, preventDefault: true };
      default:
        break;
    }

    // Fallback to ev.key when ev.code is unavailable or unmapped
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      return { type: 'action', action: { type: 'move', dx: 0, dy: -1 }, preventDefault: true };
    }
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      return { type: 'action', action: { type: 'move', dx: 0, dy: 1 }, preventDefault: true };
    }
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      return { type: 'action', action: { type: 'move', dx: -1, dy: 0 }, preventDefault: true };
    }
    if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      return { type: 'action', action: { type: 'move', dx: 1, dy: 0 }, preventDefault: true };
    }
    if (key === '.' || key === ' ' || key === 'Spacebar') {
      return { type: 'action', action: { type: 'wait' }, preventDefault: true };
    }
    if (key === '1') {
      return { type: 'action', action: { type: 'swap_blade', blade: 'steel' }, preventDefault: true };
    }
    if (key === '2') {
      return { type: 'action', action: { type: 'swap_blade', blade: 'silver' }, preventDefault: true };
    }
    if (key === 'q' || key === 'Q') {
      return { type: 'action', action: { type: 'potion' }, preventDefault: true };
    }
    if (key === 'o' || key === 'O') {
      return { type: 'action', action: { type: 'oil' }, preventDefault: true };
    }
    if (key === 'f' || key === 'F') {
      return { type: 'action', action: { type: 'fire' }, preventDefault: true };
    }
    if (key === 'z' || key === 'Z') {
      return { type: 'action', action: { type: 'skill' }, preventDefault: true };
    }
    if (key === 'x' || key === 'X') {
      return { type: 'action', action: { type: 'crossbow' }, preventDefault: true };
    }
    if (key === 'c' || key === 'C' || key === 'ㅊ') {
      return { type: 'cycle_bolt', preventDefault: true };
    }
    if (key === 'l' || key === 'L' || key === 'ㅣ') {
      return { type: 'look_next', preventDefault: true };
    }
    if (key === 'm' || key === 'M') {
      return { type: 'toggle_minimap', preventDefault: true };
    }
    if (key === 'e' || key === 'E' || key === 'Enter') {
      return { type: 'action', action: { type: 'stairs' }, preventDefault: true };
    }

    return scroll ? { type: 'noop', preventDefault: true } : null;
  }

  NS.Input = {
    mapKeyEvent: mapKeyEvent
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Input;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
