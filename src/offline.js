(function (root) {
  'use strict';

  // Offline play: which files a phone needs, and handing them to the service worker (sw.js).
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var READY_KEY = 'ash_bogiron_offline_ready_v1';
  // Pictures named only in index.html, the stylesheet or app.js, written exactly as they are asked for
  var EXTRA = [
    'crossbow.webp', 'item_bolts.webp', 'item_oil.webp', 'item_potion.webp', 't_stairs.webp',
    'icon_flame.svg', 'icon_skill.svg', 'icon_sword_silver.webp', 'icon_sword_steel.webp', 'portrait_firekeeper.webp',
    'portrait_hunter.webp', 'portrait_rogue.webp', 'portrait_swordsman.webp', 'title.webp?v=23'
  ];

  function listPictures() {
    var Sprites = NS.Sprites || req('./sprites.js');
    var Cutscenes = NS.Cutscenes || req('./cutscenes.js');
    var out = Object.keys(Sprites.getSpriteData().sprites).map(function (name) {
      return Sprites.getSpriteUrl(name);
    });
    out = out.concat(
      EXTRA.map(function (f) {
        return 'assets/sprites/' + f;
      }),
      JSON.stringify(Cutscenes).match(/assets\/[^"]+/g) || [],
      'assets/intros/end_account_closed.webp' // the true ending, named in app.js
    );
    return out.filter(function (u, i) {
      return out.indexOf(u) === i;
    });
  }

  // Everything the open page is made of, so the worker can also drop files that are no longer used
  function listAll(doc) {
    var own = Array.prototype.map
      .call(doc.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="manifest"], link[rel="icon"], link[rel="apple-touch-icon"]'), function (el) {
        return el.getAttribute('src') || el.getAttribute('href');
      })
      .concat(['index.html', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png']);
    return own.concat(listPictures());
  }

  // Service workers only exist on https pages and on the device itself (localhost)
  function start(onReady, env) {
    env = env || root; // tests hand in a stand-in page
    var nav = env.navigator;
    if (!nav || !nav.serviceWorker || !env.isSecureContext || !/^http/.test(env.location.protocol)) return false;
    nav.serviceWorker.addEventListener('message', function (ev) {
      if (!ev.data || ev.data.type !== 'offline_ready') return;
      try {
        if (env.localStorage.getItem(READY_KEY)) return;
        env.localStorage.setItem(READY_KEY, '1');
      } catch (err) {
        return;
      }
      onReady();
    });
    var sentTo = null;
    function send(worker) {
      if (!worker) return;
      sentTo = worker;
      worker.postMessage({ type: 'keep', files: listAll(env.document) });
    }
    // On a slow line a new release can take over after the list has gone to the old worker. The new one
    // throws away the old copy, so it needs the list too.
    nav.serviceWorker.addEventListener('controllerchange', function () {
      if (sentTo && nav.serviceWorker.controller !== sentTo) send(nav.serviceWorker.controller);
    });
    nav.serviceWorker
      .register('sw.js', { updateViaCache: 'none' })
      .then(function () {
        return nav.serviceWorker.ready;
      })
      .then(function (reg) {
        // The game itself comes first: fetch the rest once it has settled
        env.setTimeout(function () {
          send(reg.active);
        }, 4000);
      })
      .catch(function () {
        // Private windows refuse; the game plays the same, only not offline
      });
    return true;
  }

  NS.Offline = { listPictures: listPictures, start: start };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.Offline;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
