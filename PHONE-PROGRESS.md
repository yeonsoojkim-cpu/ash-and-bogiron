# Phone version: where the work stands

Done: touch rules (src/touch.js), phone wording (src/i18n-phone.js), page layer (src/phone.js, phone.css), offline
copy (sw.js, src/offline.js), manifest and icons, three layouts chosen by space (tall / wide / square).
Tutorial played start to end by touch.

Next: every screen in both languages; live resize and unfold tests; src/tests-touch.js; multi-floor run; offline and
update test; 1280x720 check; short final pass in the Orca browser; README; APK findings (investigate only).

Known: test helpers live outside the repo in %TEMP%/ashphone. Taps sent through the Orca browser take keyboard
focus from whoever is typing, so bulk testing uses an invisible Chrome with its own profile.
