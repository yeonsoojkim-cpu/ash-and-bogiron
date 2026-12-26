(function (root) {
  'use strict';

  // Phones: what a finger means, what it may never do, and how the screen is divided
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var req = typeof require === 'function' ? require : null;
  var Engine = NS.Engine || (req ? req('./engine.js') : null);
  var MapGen = NS.MapGen || (req ? req('./mapgen.js') : null);
  var I18n = NS.I18n || (req ? req('./i18n.js') : null);
  var Touch = NS.Touch || (req ? req('./touch.js') : null);
  var Look = NS.Look || (req ? req('./look.js') : null);
  var PhoneText = NS.PhoneText || (req ? req('./i18n-phone.js') : null);
  if (req && !NS.SpriteData) req('./sprite-data.js');
  var Offline = NS.Offline || (req ? req('./offline.js') : null);
  var Renderer = NS.Renderer || (req ? req('./renderer.js') : null);

  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function ok(v, msg) {
    if (!v) throw new Error(msg);
  }

  // An empty, fully known 12x9 room with the hunter at 5,4
  function room() {
    var s = Engine.createGame('TOUCH');
    var m = s.map;
    for (var i = 0; i < m.tiles.length; i++) {
      var x = i % m.width;
      var y = Math.floor(i / m.width);
      m.tiles[i] = x > 0 && x < 12 && y > 0 && y < 9 ? MapGen.TILE.FLOOR : MapGen.TILE.WALL;
      m.explored[i] = 1;
    }
    m.monsters = [];
    m.items = [];
    s.player.x = 5;
    s.player.y = 4;
    Engine.recomputeFov(s);
    return s;
  }

  function addWolf(s, x, y) {
    var wolf = {
      id: 'w' + x + '_' + y, kind: 'wolf', name: 'Mire Wolf', x: x, y: y, hp: 14, maxHp: 14, atk: 3, armor: 0,
      speed: 1, xp: 5, energy: 0, awake: true
    };
    s.map.monsters.push(wolf);
    return wolf;
  }

  function setTile(s, x, y, tile) {
    s.map.tiles[MapGen.idx(x, y, s.map.width)] = tile;
  }

  var TESTS = [
    {
      name: 'Hunter bar: shown when hurt or a monster is in sight, hidden otherwise',
      run: function () {
        var s = room();
        eq(Look.showPlayerBar(s), false, 'full health, nobody near');
        s.player.hp -= 1;
        eq(Look.showPlayerBar(s), true, 'hurt');
        s.player.hp = s.player.maxHp;
        var wolf = addWolf(s, 8, 4);
        eq(Look.showPlayerBar(s), true, 'monster in sight');
        wolf.hp = 0;
        eq(Look.showPlayerBar(s), false, 'dead monster does not count');
        wolf.hp = 14;
        s.visible[MapGen.idx(8, 4, s.map.width)] = 0;
        eq(Look.showPlayerBar(s), false, 'unseen monster does not count');
        s.player.hp = 0;
        s.status = 'dead';
        eq(Look.showPlayerBar(s), false, 'dead hunter');
      }
    },
    {
      name: 'Potion button: warns at 35% health or lower, only with a potion left',
      run: function () {
        var s = room();
        s.player.maxHp = 40;
        s.player.potions = 2;
        s.player.hp = 15;
        eq(Look.potionWarns(s), false, 'above 35%');
        s.player.hp = 14;
        eq(Look.potionWarns(s), true, 'exactly 35%');
        s.player.hp = 1;
        eq(Look.potionWarns(s), true, 'nearly dead');
        s.player.potions = 0;
        eq(Look.potionWarns(s), false, 'no potions');
        s.player.potions = 1;
        s.status = 'dead';
        eq(Look.potionWarns(s), false, 'run over');
      }
    },
    {
      name: 'Touch: next to you steps or strikes, a far monster is only looked at',
      run: function () {
        var s = room();
        var step = Touch.planTap(s, 6, 4);
        eq(step.kind + step.dx + step.dy, 'step10', 'neighbour');
        eq(Touch.planTap(s, 5, 4).kind, 'none', 'the hunter');
        var wolf = addWolf(s, 6, 4);
        var hit = Touch.planTap(s, 6, 4);
        eq(hit.kind + hit.dx + hit.dy, 'attack10', 'strike');
        wolf.x = 8;
        eq(Touch.planTap(s, 8, 4).kind, 'inspect', 'out of reach');
        wolf.x = 6;
        wolf.y = 5;
        eq(Touch.planTap(s, 6, 5).kind, 'inspect', 'no diagonal attack');
      }
    },
    {
      name: 'Touch: a far tap walks there, but one step at a time while a foe is in sight',
      run: function () {
        var s = room();
        var walk = Touch.planTap(s, 9, 6);
        eq(walk.kind, 'walk', 'walk');
        eq(walk.path.length, 6, 'shortest way');
        eq(walk.path[5].x + ',' + walk.path[5].y, '9,6', 'arrives');
        addWolf(s, 2, 1);
        var step = Touch.planTap(s, 9, 6);
        eq(step.kind, 'step', 'single step');
        eq(step.path.length, 1, 'one tile');
      }
    },
    {
      name: 'Touch: a walk never enters danger and a dangerous neighbour needs a second tap',
      run: function () {
        var s = room();
        s.pendingBursts = [{ x: 7, y: 4, turnsRemaining: 1, tiles: [{ x: 7, y: 3 }, { x: 7, y: 4 }, { x: 7, y: 5 }] }];
        var walk = Touch.planTap(s, 9, 4);
        ok(walk.path.every(function (p) { return !Touch.dangerAt(s, p.x, p.y); }), 'goes around the marks');
        for (var y = 1; y < 9; y++) s.pendingBursts[0].tiles.push({ x: 7, y: y });
        var no = Touch.planTap(s, 9, 4);
        eq(no.kind + ' ' + no.reason, 'refuse danger', 'no safe way');
        s.pendingBursts[0].tiles = [{ x: 6, y: 4 }];
        var ask = Touch.planTap(s, 6, 4);
        eq(ask.kind + ' ' + ask.reason + ' ' + ask.then.kind, 'confirm marked step', 'asks first');
        s.pendingBursts = [];
        setTile(s, 6, 4, MapGen.TILE.WATER);
        eq(Touch.planTap(s, 6, 4).reason, 'water', 'deep water asks too');
      }
    },
    {
      name: 'Touch: planning a tap or a button never changes the run (20 seeds)',
      run: function () {
        for (var n = 0; n < 20; n++) {
          var s = Engine.createGame('TOUCH-' + n);
          var before = JSON.stringify(s);
          for (var y = 0; y < s.map.height; y += 3) for (var x = 0; x < s.map.width; x += 3) Touch.planTap(s, x, y);
          ['crossbow', 'fire', 'skill', 'potion', 'oil', 'wait', 'stairs'].forEach(function (id) { Touch.planButton(s, id); });
          Touch.pickAim(s, Touch.listAims(s, 'fire'));
          Touch.pickAim(s, Touch.listAims(s, 'crossbow'));
          eq(JSON.stringify(s), before, 'seed ' + n);
        }
      }
    },
    {
      name: 'Touch: walks on 40 real maps arrive safely by the plan alone',
      run: function () {
        var walked = 0;
        for (var n = 0; n < 40; n++) {
          var s = Engine.createGame('WALK-' + n);
          for (var t = 0; t < 12 && s.status === 'playing'; t++) {
            var x = 1 + ((n * 7 + t * 11) % (s.map.width - 2));
            var y = 1 + ((n * 5 + t * 3) % (s.map.height - 2));
            var plan = Touch.planTap(s, x, y);
            if (plan.kind !== 'walk') continue;
            for (var i = 0; i < plan.path.length; i++) {
              var next = plan.path[i];
              eq(Touch.dangerAt(s, next.x, next.y), null, 'safe tile');
              eq(Math.abs(next.x - s.player.x) + Math.abs(next.y - s.player.y), 1, 'one step');
              var a = Touch.snapshot(s);
              Engine.stepTurn(s, { type: 'move', dx: next.x - s.player.x, dy: next.y - s.player.y });
              walked++;
              if (Touch.shouldStop(a, Touch.snapshot(s), next)) break;
            }
          }
        }
        ok(walked > 100, 'walked ' + walked);
      }
    },
    {
      name: 'Touch: a walk stops for pain, foes, finds, blocked ways and new screens',
      run: function () {
        var a = { status: 'playing', floor: 1, hp: 30, x: 1, y: 1, items: 3, foes: 0, coins: 0 };
        function stop(change) {
          return Touch.shouldStop(a, Object.assign({}, a, { x: 2 }, change), { x: 2, y: 1 });
        }
        eq(stop({}), null, 'goes on');
        eq(stop({ hp: 29 }), 'hurt', 'hurt');
        eq(stop({ foes: 1 }), 'foe', 'foe');
        eq(stop({ items: 2 }), 'item', 'item');
        eq(stop({ x: 1 }), 'blocked', 'blocked');
        eq(stop({ status: 'levelup' }), 'screen', 'screen');
      }
    },
    {
      name: 'Touch: whatever spends an item or stamina takes two taps',
      run: function () {
        var s = room();
        var p = s.player;
        eq(Touch.planButton(s, 'potion').kind, 'act', 'full health goes straight through to refusal');
        p.hp = 10;
        eq(Touch.planButton(s, 'potion').kind + Touch.planButton(s, 'potion').reason, 'armpotion', 'potion');
        p.toxicity = 59;
        eq(Touch.planButton(s, 'potion').reason, 'toxic', 'too toxic');
        eq(Touch.planButton(s, 'oil').reason, 'oil', 'oil');
        p.oilCharges[p.blade] = 3;
        eq(Touch.planButton(s, 'oil').reason, 'oiled', 'still oiled');
        p.oilCharges[p.blade] = Engine.getStats(p).oilHits;
        eq(Touch.planButton(s, 'oil').kind, 'act', 'fully oiled goes straight through to refusal');
        eq(Touch.planButton(s, 'crossbow').kind, 'aim', 'loaded');
        p.crossbowLoaded = false;
        eq(Touch.planButton(s, 'crossbow').kind, 'act', 'reloading needs no aim');
        eq(Touch.planButton(s, 'fire').kind, 'aim', 'fire');
        addWolf(s, 7, 4);
        eq(Touch.planButton(s, 'skill').kind, 'arm', 'skill');
        s.status = 'levelup';
        eq(Touch.planButton(s, 'potion').kind, 'none', 'nothing outside the game');
      }
    },
    {
      name: 'Touch: aiming finds the foe, and a tap on it picks its line',
      run: function () {
        var s = room();
        var wolf = addWolf(s, 5, 7);
        var aims = Touch.listAims(s, 'crossbow');
        eq(aims.length, 4, 'four ways');
        eq(aims[Touch.pickAim(s, aims)].dy, 1, 'at the wolf');
        eq(aims[Touch.aimFromTap(s, aims, wolf.x, wolf.y)].targets[0], wolf.id, 'tap the wolf');
        eq(aims[Touch.aimFromTap(s, aims, 9, 5)].dx, 1, 'tap to the side');
        eq(Touch.aimFromTap(s, aims, 5, 4), -1, 'tap yourself to cancel');
      }
    },
    {
      name: 'Touch: slides, second fingers and bounces are not taps; holding looks once',
      run: function () {
        var g = Touch.createGesture();
        g.down(1, 100, 100, 0);
        eq(g.up(1, 103, 101, 80).type, 'tap', 'tap');
        g.down(1, 100, 100, 100);
        eq(g.up(1, 100, 100, 130), null, 'bounce');
        g.down(1, 100, 100, 150);
        eq(g.up(1, 100, 100, 190).type, 'tap', 'the tap after a bounce counts');
        g.down(1, 100, 100, 1000);
        g.move(1, 100, 130);
        eq(g.up(1, 100, 130, 1080), null, 'slide');
        g.down(1, 100, 100, 2000);
        g.down(2, 200, 200, 2010);
        eq(g.up(1, 100, 100, 2050), null, 'two fingers');
        eq(g.up(2, 200, 200, 2060), null, 'second finger');
        g.down(1, 100, 100, 3000);
        eq(g.hold(3100), null, 'too short');
        eq(g.hold(3400).type, 'hold', 'hold');
        eq(g.hold(3500), null, 'only once');
        eq(g.up(1, 100, 100, 3600), null, 'a hold is never also a tap');
      }
    },
    {
      name: 'Phone back button: closes the top thing first and never drops a run',
      run: function () {
        var all = { sheet: true, aiming: true, layer: true, screen: 'playing' };
        eq(Touch.planBack(all), 'close_sheet', 'panel');
        all.sheet = false;
        eq(Touch.planBack(all), 'cancel', 'aim');
        all.aiming = false;
        eq(Touch.planBack(all), 'close_layer', 'layer');
        all.layer = false;
        eq(Touch.planBack(all), 'menu', 'menu');
        ['village', 'levelup', 'waypoint', 'route'].forEach(function (screen) {
          eq(Touch.planBack({ screen: screen }), 'menu', screen);
        });
        eq(Touch.planBack({ screen: 'end' }), 'title', 'end');
        eq(Touch.planBack({ screen: 'title' }), 'leave', 'title');
      }
    },
    {
      name: 'Phone layout: chosen by the space there is, for common Samsung sizes',
      run: function () {
        [
          [360, 780, 'tall', 'S series'], [360, 660, 'tall', 'S series with address bar'], [412, 915, 'tall', 'S Ultra, A series'],
          [780, 360, 'wide', 'S series on its side'], [915, 412, 'wide', 'S Ultra on its side'], [740, 304, 'wide', 'with address bar'],
          [411, 960, 'tall', 'Fold7 cover'], [960, 411, 'wide', 'Fold7 cover on its side'],
          [750, 832, 'square', 'Fold7 open'], [832, 750, 'square', 'Fold7 open, turned'], [750, 700, 'square', 'Fold7 open with address bar'],
          [656, 728, 'square', 'Fold7 open, larger display setting'], [360, 880, 'tall', 'Z Flip'], [320, 640, 'tall', 'largest display setting'],
          [360, 380, 'tall', 'split screen'], [375, 750, 'tall', 'Fold7 open, split in two']
        ].forEach(function (c) {
          eq(Touch.chooseLayout(c[0], c[1]).kind, c[2], c[3]);
        });
        ok(Touch.chooseLayout(360, 380).compact, 'split screen saves space');
        ok(!Touch.chooseLayout(360, 660).compact, 'a normal phone does not');
      }
    },
    {
      name: 'Phone layout: every size from 320 to 1000 gives tiles a finger can hit and room to see',
      run: function () {
        for (var w = 320; w <= 1000; w += 10) {
          for (var h = 320; h <= 1000; h += 10) {
            var kind = Touch.chooseLayout(w, h).kind;
            var fw = kind === 'wide' ? w - (w <= 720 ? 334 : 376) : w - 10;
            var fh = kind === 'wide' ? h - 10 : kind === 'square' ? h - 175 : h - (h < 540 ? 215 : 300);
            var v = Touch.computeView(fw, fh, 1, 48);
            ok(v.tile >= 30 && v.tile <= 52, w + 'x' + h + ' tile ' + v.tile);
            ok(fw / v.tile >= 5 && fh / v.tile >= 3, w + 'x' + h + ' shows ' + fw / v.tile + ' by ' + fh / v.tile);
            ok(Math.abs(v.w / v.h - fw / fh) < 0.05, 'not stretched');
          }
        }
      }
    },
    {
      name: 'Phone resize during a run: the view changes, the run does not, and a held finger is dropped',
      run: function () {
        var s = Engine.createGame('UNFOLD');
        var before = JSON.stringify(s);
        var painter = new Proxy({}, {
          get: function (o, k) {
            if (k in o) return o[k];
            return function () { return { addColorStop: function () {}, width: 0, data: [] }; };
          },
          set: function (o, k, v) { o[k] = v; return true; }
        });
        var canvas = { width: 0, height: 0, getContext: function () { return painter; } };
        var r = Renderer.createRenderer(canvas);
        try {
          [[402, 551], [736, 569], [539, 320], [350, 147]].forEach(function (f) {
            var v = Touch.computeView(f[0], f[1], 1, Renderer.TILE_SIZE);
            r.setView(v.w, v.h, 40, 0);
            eq(Renderer.LOGICAL_W + 'x' + Renderer.LOGICAL_H, v.w + 'x' + v.h, 'view follows');
            eq(canvas.width / canvas.height === v.w / v.h, true, 'canvas follows');
          });
        } finally {
          r.setView(864, 528, 0, 0);
        }
        eq(JSON.stringify(s), before, 'run untouched');
        var g = Touch.createGesture();
        g.down(1, 50, 50, 0);
        g.cancel();
        eq(g.up(1, 50, 50, 60), null, 'finger down while unfolding');
        g.down(1, 50, 50, 500);
        eq(g.up(1, 50, 50, 560).type, 'tap', 'the next tap works');
      }
    },
    {
      name: 'Phone wording: both languages, same values, no key names left, computer text untouched',
      run: function () {
        var plain = I18n.t('en', 'hud.btn_potion');
        var dropsKey = { 'log.wrong_blade_tip': true }; // names the key on a computer only
        ['en', 'ko'].forEach(function (lang) {
          Object.keys(PhoneText.TOUCH[lang]).forEach(function (key) {
            ok(I18n.STRINGS[lang][key] !== undefined, lang + ' ' + key + ' replaces nothing');
          });
          Object.keys(I18n.STRINGS[lang]).forEach(function (key) {
            var text = PhoneText.adapt(lang, key, I18n.STRINGS[lang][key]);
            ok(!/\[(?:[0-9A-Z?]|Esc|Enter)\]|WASD|\bPress [A-Z0-9]\b/.test(text), lang + ' ' + key + ' still names a key: ' + text);
          });
          Object.keys(I18n.STRINGS.en).filter(function (key) { return key.indexOf('phone.') === 0; }).forEach(function (key) {
            ok(I18n.STRINGS.ko[key], key + ' in Korean');
          });
        });
        Object.keys(PhoneText.TOUCH.en).forEach(function (key) {
          if (dropsKey[key]) return;
          (PhoneText.TOUCH.en[key].match(/\{\w+/g) || []).forEach(function (name) {
            ok(I18n.STRINGS.en[key].indexOf(name) !== -1, key + ' uses unknown ' + name);
          });
        });
        PhoneText.use(true);
        eq(I18n.t('en', 'hud.btn_potion'), 'Potion', 'phone');
        PhoneText.use(false);
        eq(I18n.t('en', 'hud.btn_potion'), plain, 'computer');
        eq(plain, '[Q] Potion', 'computer keeps its key');
      }
    },
    {
      name: 'Offline copy: every picture on the list exists',
      run: function () {
        var list = Offline.listPictures();
        ok(list.length > 100, 'only ' + list.length + ' pictures');
        if (!req) return; // file check needs the command line
        var fs = req('fs');
        list.forEach(function (url) {
          ok(fs.existsSync(__dirname + '/../' + url.split('?')[0]), 'missing ' + url);
        });
      }
    },
    {
      name: 'Offline copy: every picture the page, styles and code name is on the list, address for address',
      run: function () {
        if (!req) return; // file check needs the command line
        var fs = req('fs');
        var read = function (f) {
          return fs.readFileSync(__dirname + '/../' + f, 'utf8');
        };
        // The buttons ask for their pictures without ?v=, so the same file saved under ?v= does not count
        var list = Offline.listPictures();
        var named = ['index.html', 'style.css', 'phone.css'].concat(
          fs.readdirSync(__dirname).filter(function (f) {
            return /\.js$/.test(f) && !/^tests-/.test(f);
          }).map(function (f) {
            return 'src/' + f;
          })
        );
        named.forEach(function (file) {
          (read(file).match(/assets\/(sprites|portraits|intros)\/[\w-]+\.(webp|png|jpg|svg)(\?v=\d+)?/g) || []).forEach(function (url) {
            ok(list.indexOf(url) !== -1, file + ' uses ' + url + ', which is not saved for offline play');
          });
        });
        // app.js builds these names from the class
        fs.readdirSync(__dirname + '/../assets/sprites').forEach(function (f) {
          if (/^portrait_/.test(f)) ok(list.indexOf('assets/sprites/' + f) !== -1, f + ' is not saved for offline play');
        });
      }
    },
    {
      name: 'Offline copy: a release that takes over late is given the file list too',
      run: function () {
        // Stand-ins that answer at once, so the whole start runs inside the test
        var now = function (value) {
          return {
            then: function (f) {
              var out = f(value);
              return out && out.then ? out : now(out);
            },
            catch: function () {}
          };
        };
        var heard = {};
        var sent = [];
        var worker = function (name) {
          return {
            postMessage: function (msg) {
              sent.push(name + ':' + msg.type);
            }
          };
        };
        var reg = { active: worker('old') };
        var sw = {
          controller: reg.active,
          ready: now(reg),
          register: function () {
            return now();
          },
          addEventListener: function (type, f) {
            heard[type] = f;
          }
        };
        var timers = [];
        Offline.start(function () {}, {
          navigator: { serviceWorker: sw },
          isSecureContext: true,
          location: { protocol: 'https:' },
          document: { querySelectorAll: function () { return []; } },
          setTimeout: function (f) {
            timers.push(f);
          }
        });
        heard.controllerchange(); // first visit: the worker claims the page before the list is due
        ok(sent.length === 0, 'nothing is sent early');
        timers[0]();
        heard.controllerchange(); // same worker again
        sw.controller = worker('new');
        heard.controllerchange();
        ok(sent.join() === 'old:keep,new:keep', 'sent: ' + sent.join());
      }
    },
    {
      name: 'Touch: Strongroom can be walked to and opened by tapping any of its bars',
      run: function () {
        var s = room();
        // Put a 4x2 strongroom into the north wall (y=1 bars, y=0 back wall, floor at y=2)
        for (var c = 0; c < 4; c++) {
          setTile(s, 4 + c, 0, MapGen.TILE.WALL);
          setTile(s, 4 + c, 1, MapGen.TILE.WALL);
          setTile(s, 4 + c, 2, MapGen.TILE.FLOOR);
        }
        s.map.strongroom = { x: 4, y: 1, relics: ['ash_cloak', 'iron_charm', 'bone_ring'], taken: null };
        s.player.x = 2;
        s.player.y = 5;
        Engine.recomputeFov(s);
        // Far tap on either bars row or back row walks right in front of the bars
        var walkBars = Touch.planTap(s, 5, 1);
        eq(walkBars.kind, 'walk', 'far tap on bars walks');
        eq(walkBars.path[walkBars.path.length - 1].x + ',' + walkBars.path[walkBars.path.length - 1].y, '5,2', 'arrives in front of bars');
        var walkBack = Touch.planTap(s, 6, 0);
        eq(walkBack.kind, 'walk', 'far tap on upper alcove walks');
        eq(walkBack.path[walkBack.path.length - 1].x + ',' + walkBack.path[walkBack.path.length - 1].y, '6,2', 'arrives in front of column');
        // Once standing in front of any column of the bars, tapping any strongroom tile steps north and opens it
        s.player.x = 4;
        s.player.y = 2;
        var openTap = Touch.planTap(s, 7, 0);
        eq(openTap.kind + openTap.dx + openTap.dy, 'step0-1', 'tap bars from in front steps north');
        var res = Engine.stepTurn(s, { type: 'move', dx: openTap.dx, dy: openTap.dy });
        eq(res.acted, false, 'opening takes no turn');
        eq(s.status, 'strongroom', 'strongroom opened');
      }
    },
    {
      name: 'Stick: one tilt is one turn, holding repeats at a steady pace, a sloppy diagonal is one step',
      run: function () {
        var C = Touch.CONFIG;
        var k = Touch.createStick();
        k.down(1, 100, 100, 60, 100, 100, 0);
        eq(k.due(0), null, 'resting in the middle');
        k.move(1, 145, 104, 10);
        var o = k.due(10);
        eq([o.dx, o.dy, o.held].join(), '1,0,false', 'tilt');
        k.done(10, null);
        eq(k.due(10 + C.stickHoldMs - 1), null, 'a short tilt is one turn');
        eq(k.due(10 + C.stickHoldMs).held, true, 'held');
        k.done(400, null);
        eq(k.due(400 + C.stickRepeatMs - 1), null, 'pace');
        ok(k.due(400 + C.stickRepeatMs), 'next');
        k.done(1000, null);
        k.move(1, 140, 144, 1010);
        eq(k.due(1010 + C.stickTurnMs), null, 'near the diagonal the old way wins');
        k.move(1, 104, 150, 1020);
        eq(k.due(1020), null, 'not two turns at once');
        o = k.due(1000 + C.stickTurnMs);
        eq([o.dx, o.dy, o.held].join(), '0,1,false', 'then the new way');
        k.up(2);
        ok(k.due(1000 + C.stickTurnMs), 'another finger means nothing');
        k.up(1);
        eq(k.due(9999), null, 'let go');
        [[0, -50, '0,-1'], [50, 0, '1,0'], [0, 50, '0,1'], [-50, 0, '-1,0']].forEach(function (d) {
          k.down(1, 100, 100, 60, 100 + d[0], 100 + d[1], 0);
          var r = k.due(0);
          eq(r.dx + ',' + r.dy, d[2], 'a tap on the rim');
          k.up(1);
        });
      }
    },
    {
      name: 'Stick: after a stop it waits for a new tilt, and after a fright a slide is not one',
      run: function () {
        var C = Touch.CONFIG;
        var k = Touch.createStick();
        k.down(1, 0, 0, 60, 50, 0, 0);
        k.done(0, 'foe');
        eq(k.due(60000), null, 'never again by itself');
        k.move(1, 0, 50, C.stickAlertMs - 1);
        eq(k.due(60000), null, 'sliding on in the shock');
        k.move(1, 0, 0, C.stickAlertMs);
        k.move(1, 0, 50, C.stickAlertMs + 1);
        ok(k.due(C.stickAlertMs + 1), 'back to the middle and out: a new tilt');
        k.halt();
        eq(k.due(60000), null, 'halted');
        k.move(1, -50, 0, 5000);
        ok(k.due(5000), 'another way is a new tilt');
        k.drop();
        k.move(1, 0, 50, 6000);
        eq(k.due(7000), null, 'a dropped finger must be lifted first');
      }
    },
    {
      name: 'Stick: a held stick never strikes, bumps, enters danger or steps next to a foe',
      run: function () {
        var s = room();
        eq(Touch.canHold(s, 1, 0), true, 'open floor');
        var wolf = addWolf(s, 7, 4);
        eq(Touch.canHold(s, 1, 0), false, 'next to a foe');
        eq(Touch.planStep(s, 1, 0).kind, 'step', 'a tilt may');
        eq(Touch.canHold(s, -1, 0), true, 'walking away');
        wolf.x = 6;
        eq(Touch.canHold(s, 1, 0), false, 'strike');
        eq(Touch.planStep(s, 1, 0).kind, 'attack', 'a tilt strikes');
        s.map.monsters = [];
        s.pendingBursts = [{ x: 6, y: 4 }];
        eq(Touch.canHold(s, 1, 0), false, 'marked ground');
        eq(Touch.planStep(s, 1, 0).kind, 'confirm', 'a tilt asks');
        s.pendingBursts = [];
        setTile(s, 6, 4, MapGen.TILE.WALL);
        eq(Touch.canHold(s, 1, 0), false, 'wall');
        setTile(s, 6, 4, MapGen.TILE.WATER);
        eq(Touch.planStep(s, 1, 0).reason, 'water', 'deep water');
        eq(Touch.canHold(s, 1, 0), false, 'deep water');
      }
    },
    {
      name: 'Stick: stops for pain, a new foe, a new warning, new screens; a foe already seen is no news',
      run: function () {
        var s = room();
        var to = { x: 6, y: 4 };
        var calm = Touch.stickSnapshot(s);
        function after(change) {
          var n = Object.assign({}, calm, to);
          return Touch.stickStop(calm, Object.assign(n, change), to);
        }
        eq(after({}), null, 'nothing');
        eq(after({ hp: calm.hp - 1 }), 'hurt', 'pain');
        eq(after({ seen: ['w1'] }), 'foe', 'foe');
        eq(after({ status: 'levelup' }), 'screen', 'choice');
        eq(after({ floor: 9 }), 'screen', 'floor');
        eq(after({ x: 5 }), 'blocked', 'blocked');
        eq(Touch.stickStop(calm, Object.assign({}, calm), null), 'struck', 'one tilt, one strike');
        addWolf(s, 9, 4);
        var seen = Touch.stickSnapshot(s);
        eq(seen.seen.length, 1, 'wolf in sight');
        eq(Touch.stickStop(seen, Object.assign({}, seen, to), to), null, 'known foe');
        s.pendingBursts = [{ x: 3, y: 3 }];
        eq(Touch.stickStop(seen, Object.assign(Touch.stickSnapshot(s), to), to), 'warning', 'warning');
      }
    },
    {
      name: 'Stick: planning changes nothing, and held walks on 60 real maps end at the first harm or new foe',
      run: function () {
        var steps = 0;
        for (var i = 0; i < 60; i++) {
          var s = Engine.createGame('STICK' + i);
          for (var turn = 0; turn < 60 && s.status === 'playing'; turn++) {
            var d = [[0, -1], [1, 0], [0, 1], [-1, 0]][(i * 7 + turn * 3 + ((turn / 5) | 0)) % 4];
            s.player.hp = s.player.maxHp; // this bot tilts again after every blow
            for (var n = 0; n < 12; n++) {
              var was = JSON.stringify(s);
              var may = Touch.canHold(s, d[0], d[1]);
              var before = Touch.stickSnapshot(s);
              eq(JSON.stringify(s), was, 'reading only');
              if (!may) break;
              var to = { x: s.player.x + d[0], y: s.player.y + d[1] };
              Engine.stepTurn(s, { type: 'move', dx: d[0], dy: d[1] });
              steps++;
              var now = Touch.stickSnapshot(s);
              var stop = Touch.stickStop(before, now, to);
              if (now.hp < before.hp || now.seen.some(function (id) { return before.seen.indexOf(id) === -1; })) ok(stop, 'must stop');
              if (stop) break;
            }
          }
          ok(steps > 0, 'STICK' + i + ' never moved');
        }
        ok(steps > 1000, 'only ' + steps + ' steps');
      }
    },
    {
      name: 'Stick: clear of the hunter and the tiles around on every phone size',
      run: function () {
        // Frames measured on a normal phone, a folded and an open Fold, upright and lying down
        [[350, 440], [402, 551], [736, 330], [539, 320], [460, 350], [310, 310], [350, 147]].forEach(function (f) {
          var tile = Touch.computeView(f[0], f[1], 1, 48).tile;
          var size = Touch.stickSize(f[0], f[1], tile);
          ok(size >= 84 && size <= 132, f + ' size ' + size);
          ok(8 + size <= Math.max(f[0], f[1]) / 2 - tile * 1.5, f + ' covers the middle');
          ok(size + 8 < f[1], f + ' fits');
        });
      }
    },
    {
      name: 'Second finger: presses the button it lifts on, once, and a later browser click is swallowed once',
      run: function () {
        function node(inside) {
          return { contains: function (n) { return n === this || n === inside; } };
        }
        var icon = {};
        var wait = node(icon);
        var other = node();
        var f = Touch.createSecondFinger();
        f.down(2, wait);
        eq(f.up(3, icon, 0), null, 'another finger lifting');
        eq(f.up(2, icon, 1000), wait, 'lifted on its icon');
        eq(f.up(2, icon, 1001), null, 'one press only');
        eq(f.echo(wait, false, 1005), false, 'our own click passes');
        eq(f.echo(other, true, 1010), false, 'another button passes');
        eq(f.echo(wait, true, 1020), true, 'the echo is swallowed');
        eq(f.echo(wait, true, 1030), false, 'only once');
        f.down(2, wait);
        eq(f.up(2, other, 2000), null, 'slid off');
        f.down(2, wait);
        f.cancel(2);
        eq(f.up(2, wait, 2100), null, 'cancelled');
        f.down(2, wait);
        f.up(2, wait, 3000);
        eq(f.echo(wait, true, 3500), false, 'a much later click is a real one');
      }
    },
    {
      name: 'Health Already Spent: toxicity damage, burning damage, potion kept preview, and EN/KO phone & desktop wording',
      run: function () {
        // 1. pendingToxicityDamage matches real Engine wait-until-clear turns across Normal, Easy, and Iron Stomach
        [
          { diff: 'normal', perks: [], toxList: [0, 60, 61, 65, 70, 85, 100] },
          { diff: 'easy', perks: [], toxList: [0, 61, 70, 90] },
          { diff: 'normal', perks: ['iron_stomach'], toxList: [0, 80, 81, 95, 120] }
        ].forEach(function (cfg) {
          cfg.toxList.forEach(function (tox) {
            var s = room();
            s.difficulty = cfg.diff;
            s.player.perks = cfg.perks.slice();
            s.player.hp = s.player.maxHp = 200;
            s.player.toxicity = tox;
            var expected = Look.playerToxicSpent(s);
            var startHp = s.player.hp;
            var guard = 0;
            while (s.player.toxicity > Engine.getStats(s.player).toxThreshold && guard < 40) {
              Engine.stepTurn(s, { type: 'wait' });
              guard++;
            }
            eq(startHp - s.player.hp, expected, cfg.diff + ' tox=' + tox + ' matches real drain');
          });
        });

        // 2. monsterBurnSpent covers normal, fire-immune, and Cooled/Hot Shackle Smith
        var wolf = MapGen.makeMonster('wolf', 'b_w', 6, 4, 1);
        eq(Look.monsterBurnSpent(wolf), 0, 'not burning');
        wolf.burnTurns = 3;
        eq(Look.monsterBurnSpent(wolf), 3 * Engine.BURN_DAMAGE, '3 turns burn');
        var hound = MapGen.makeMonster('hound', 'b_h', 6, 4, 10);
        hound.burnTurns = 3;
        eq(Look.monsterBurnSpent(hound), 0, 'fire-immune hound');
        var smith = MapGen.makeMonster('smith', 'b_s', 6, 4, 12);
        smith.burnTurns = 3;
        smith.cooledTurns = 0;
        eq(Look.monsterBurnSpent(smith), 0, 'hot smith immune');
        smith.cooledTurns = 2;
        eq(Look.monsterBurnSpent(smith), 2 * Engine.BURN_DAMAGE, 'cooled smith capped by cooledTurns');

        // 3. potionPreview & Touch.planButton preview: safe, capped, toxic kept, net loss, and fatal
        var ps = room();
        ps.player.hp = 20;
        ps.player.maxHp = 42;
        ps.player.potions = 2;
        ps.player.toxicity = 0;
        var safePv = Look.potionPreview(ps);
        eq(safePv.healed, 18, 'safe heal');
        eq(safePv.toxLoss, 0, 'safe tox loss');
        eq(safePv.keptHp, 38, 'safe kept');
        eq(safePv.overLimit, false, 'safe not over limit');
        eq(Touch.planButton(ps, 'potion').preview.keptHp, 38, 'phone planButton carries safe preview');

        ps.player.hp = 35;
        eq(Look.potionPreview(ps).healed, 7, 'capped near maxHp');
        eq(Look.potionPreview(ps).keptHp, 42, 'capped kept');

        ps.player.hp = 20;
        ps.player.toxicity = 35; // +35 -> 70 (>60), drains 2+2+2+2 = 8 -> keeps 30 (+10)
        var toxPv = Look.potionPreview(ps);
        eq(toxPv.overLimit, true, 'over limit');
        eq(toxPv.toxLoss, 8, 'tox loss at 70');
        eq(toxPv.keptHp, 30, 'kept 30');
        eq(toxPv.netFromHp, 10, 'net +10');
        eq(toxPv.fatal, false, 'not fatal');
        eq(Touch.planButton(ps, 'potion').preview.keptHp, 30, 'phone planButton carries toxic preview');

        ps.player.toxicity = 55; // +35 -> 90, drains 25 -> 38 - 25 = 13 (net -7)
        var lossPv = Look.potionPreview(ps);
        eq(lossPv.toxLoss, 25, 'tox loss at 90');
        eq(lossPv.keptHp, 13, 'kept 13');
        eq(lossPv.netFromHp, -7, 'net loss -7');
        eq(lossPv.fatal, false, 'still alive at 13');

        ps.player.hp = 15;
        ps.player.toxicity = 65; // +35 -> 100, drains 40 -> 33 - 40 -> 0 fatal
        var fatalPv = Look.potionPreview(ps);
        eq(fatalPv.keptHp, 0, 'fatal kept 0');
        eq(fatalPv.fatal, true, 'fatal flag');

        // Player bar shows when toxic even at full HP
        ps.player.hp = ps.player.maxHp;
        ps.player.toxicity = 70;
        eq(Look.showPlayerBar(ps), true, 'bar visible while toxic');

        // 4. EN & KO strings exist and interpolate cleanly with no English leak in KO
        [
          ['hud.hp_tox_title', { loss: 8, kept: 30, max: 42 }],
          ['hud.potion_preview', { healed: 18, kept: 38, max: 42 }],
          ['hud.potion_preview_toxic', { healed: 18, loss: 8, net: '+10', kept: 30, max: 42 }],
          ['hud.potion_preview_fatal', { healed: 18, loss: 40, kept: 0, max: 42 }],
          ['hud.potion_confirm_toxic', { healed: 18, loss: 8, net: '+10', kept: 30, max: 42 }],
          ['hud.potion_confirm_fatal', { healed: 18, loss: 40, max: 42 }],
          ['phone.again_potion_kept', { healed: 18, kept: 38, max: 42 }],
          ['phone.again_toxic_kept', { healed: 18, loss: 8, net: '+10', kept: 30, max: 42 }],
          ['phone.again_toxic_fatal', { healed: 18, loss: 40, max: 42 }]
        ].forEach(function (pair) {
          var en = I18n.t('en', pair[0], pair[1]);
          var ko = I18n.t('ko', pair[0], pair[1]);
          ok(en !== pair[0] && ko !== pair[0], pair[0] + ' translated');
          ok(!/\{[a-z]+\}/i.test(en) && !/\{[a-z]+\}/i.test(ko), pair[0] + ' placeholders resolved');
          ok(!/[A-Za-z]{2,}/.test(ko), pair[0] + ' KO has no English words: ' + ko);
        });
      }
    },
    {
      name: 'Controls: asked until chosen, earlier stick settings carry over, the joystick alone never moves on a tap',
      run: function () {
        var c = Touch.readControls(null, null);
        eq(c.ask + ' ' + c.mode + ' ' + c.side, 'true both left', 'first visit');
        c = Touch.readControls(null, 'right');
        eq(c.ask + ' ' + c.mode + ' ' + c.side, 'true both right', 'a player with the stick on the right');
        c = Touch.readControls(null, 'off');
        eq(c.ask + ' ' + c.mode + ' ' + c.side, 'true touch left', 'a player who had turned the stick off');
        Touch.MODES.forEach(function (mode) {
          c = Touch.readControls(mode, 'right');
          eq(c.ask + ' ' + c.mode + ' ' + c.side, 'false ' + mode + ' right', 'chosen: ' + mode);
          ['attack', 'step', 'walk', 'confirm', 'refuse'].forEach(function (kind) {
            eq(Touch.tapAllowed(mode, kind), mode !== 'stick', mode + ' ' + kind);
          });
          eq(Touch.tapAllowed(mode, 'inspect'), true, mode + ' may always look');
        });
      }
    },
    {
      name: 'Controls wording: each way of moving has its own lines in both languages, and no key names',
      run: function () {
        var byMode = PhoneText.BY_MODE;
        Object.keys(byMode).forEach(function (mode) {
          eq(Object.keys(byMode[mode].en).sort().join(), Object.keys(byMode[mode].ko).sort().join(), mode + ' keys');
          Object.keys(byMode[mode].en).forEach(function (key) {
            ['en', 'ko'].forEach(function (lang) {
              ok(I18n.STRINGS[lang][key] !== undefined, mode + ' replaces a real line: ' + key);
            });
          });
        });
        try {
          PhoneText.mode('stick');
          ok(PhoneText.adapt('en', 'tut.step.0', 'x').indexOf('joystick') !== -1, 'joystick lesson');
          PhoneText.mode('touch');
          ok(!/stick/i.test(PhoneText.adapt('en', 'tut.step.0', 'x')), 'touch lesson names no stick');
          PhoneText.mode('both');
          eq(PhoneText.adapt('en', 'tut.step.0', 'x'), PhoneText.TOUCH.en['tut.step.0'], 'both');
        } finally {
          PhoneText.mode('both');
        }
      }
    },
    {
      name: 'Phone drawing: no more pixels than the screen has; a computer keeps its sharpness',
      run: function () {
        var had = Object.prototype.hasOwnProperty.call(globalThis, 'devicePixelRatio');
        var old = globalThis.devicePixelRatio;
        try {
          globalThis.devicePixelRatio = 2.625;
          var canvas = { width: 0, height: 0, getContext: function () { return { setTransform: function () {} }; } };
          var r = Renderer.createRenderer(canvas);
          r.setView(451, 560, 0, 0, 2.4);
          eq(canvas.width + 'x' + canvas.height, '1090x1353', 'folded phone');
          eq((canvas.width / 451 * 48).toFixed(0), '116', 'a tile is a whole number of pixels');
          r.setView(750, 500, 0, 0, 4);
          eq(canvas.width, 2250, 'never finer than before');
          r.setView(678, 608, 0, 0, 2.842);
          eq(canvas.width, 2034, 'a saving too small to be worth an odd scale');
          r.setView(864, 528, 0, 0);
          eq(canvas.width, 2592, 'no limit given');
        } finally {
          if (had) globalThis.devicePixelRatio = old;
          else delete globalThis.devicePixelRatio;
        }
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

  NS.TestsTouch = { TESTS: TESTS, runAllTests: runAllTests };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.TestsTouch;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
