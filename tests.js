'use strict';

// CLI test runner (works with `bun tests.js` or `node tests.js`)
var TestsCore = require('./src/tests-core.js');
var TestsDecor = require('./src/tests-decor.js');
var TestsTutorial = require('./src/tests-tutorial.js');
var TestsProgress = require('./src/tests-progress.js');
var TestsForest = require('./src/tests-forest.js');
var TestsRoute = require('./src/tests-route.js');
var TestsSound = require('./src/tests-sound.js');
var TestsSkills = require('./src/tests-skills.js');
var TestsRecords = require('./src/tests-records.js');
var TestsCurses = require('./src/tests-curses.js');
var TestsPassives = require('./src/tests-passives.js');
var TestsShrine2 = require('./src/tests-shrine2.js');
var TestsElites = require('./src/tests-elites.js');
var TestsCutscenes = require('./src/tests-cutscenes.js');
var TestsOmens = require('./src/tests-omens.js');
var TestsTouch = require('./src/tests-touch.js');
var TestsStrongroom = require('./src/tests-strongroom.js');
var TestsVisuals = require('./src/tests-visuals.js');
var TestsLedger = require('./src/tests-ledger.js');
var TestsWalk = require('./src/tests-walk.js');
var TestsStages = require('./src/tests-stages.js');
var TestsOffice = require('./src/tests-office.js');
var TestsVillageHeard = require('./src/tests-village-heard.js');
var TestsTitle = require('./src/tests-title.js');

var suites = [
  TestsCore.runAllTests(),
  TestsDecor.runAllTests(),
  TestsTutorial.runAllTests(),
  TestsProgress.runAllTests(),
  TestsForest.runAllTests(),
  TestsRoute.runAllTests(),
  TestsSound.runAllTests(),
  TestsSkills.runAllTests(),
  TestsRecords.runAllTests(),
  TestsCurses.runAllTests(),
  TestsPassives.runAllTests(),
  TestsShrine2.runAllTests(),
  TestsElites.runAllTests(),
  TestsCutscenes.runAllTests(),
  TestsOmens.runAllTests(),
  TestsTouch.runAllTests(),
  TestsStrongroom.runAllTests(),
  TestsVisuals.runAllTests(),
  TestsLedger.runAllTests(),
  TestsWalk.runAllTests(),
  TestsStages.runAllTests(),
  TestsOffice.runAllTests(),
  TestsVillageHeard.runAllTests(),
  TestsTitle.runAllTests()
];
var total = 0;
var passed = 0;
var failed = 0;

for (var s = 0; s < suites.length; s++) {
  var summary = suites[s];
  total += summary.total;
  passed += summary.passed;
  failed += summary.failed;
  for (var i = 0; i < summary.results.length; i++) {
    var r = summary.results[i];
    if (r.ok) {
      console.log('PASS [' + r.ms + 'ms] ' + r.name);
    } else {
      console.error('FAIL [' + r.ms + 'ms] ' + r.name + '\n  -> ' + r.error);
    }
  }
}

console.log(
  '\nSummary: ' +
    passed +
    '/' +
    total +
    ' passed, ' +
    failed +
    ' failed.'
);

if (failed > 0) {
  process.exit(1);
}
