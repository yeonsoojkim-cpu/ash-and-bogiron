# Phone version: where the work stands

Done: touch rules, phone layouts (tall / wide / square, chosen by space), live resizing, every screen in both
languages, offline copy, home screen name and icons, back button, sound off in the background, tests, README.

Checked in a computer browser that imitates a phone, never on a real one: 320 to 1000 px wide in both orientations,
Galaxy Z Fold7 cover (411x960) and open screen (750x832, 832x750, and shorter with an address bar), unfolding during
a run, an aim, a menu, a cutscene and the village.

At release: raise the `?v=` number in index.html. phone.css and the four phone scripts carry it too.

Try it on a phone over USB, nothing published:
1. In this folder: `python -m http.server 8080 --bind 127.0.0.1`
2. Phone: turn on USB debugging, plug it in, accept the question on the phone.
3. Computer Chrome: `chrome://inspect/#devices`, Port forwarding, 8080 to `localhost:8080`, enable.
4. Phone Chrome: open `localhost:8080`. Stop the command afterwards with Ctrl+C.

Known limits:
- Android's font size setting does not enlarge the game's text. The display size setting does.
- At 800x360 the smith's hint panel covers his HOT tag; the warning at the top says the same.
- Below about 420 px of height (split screen) only 4 to 6 rows of the dungeon fit.
- Only a real phone can confirm: exact screen sizes, notch and navigation bar gaps, fold events and the crease, the
  back gesture, vibration, sound, speed, Samsung Internet, installing to the home screen.
