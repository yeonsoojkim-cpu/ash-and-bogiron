'use strict';

// CLI test runner (works with `bun tests.js` or `node tests.js`)
var TestsCore = require('./src/tests-core.js');

var summary = TestsCore.runAllTests();

for (var i = 0; i < summary.results.length; i++) {
  var r = summary.results[i];
  if (r.ok) {
    console.log('PASS [' + r.ms + 'ms] ' + r.name);
  } else {
    console.error('FAIL [' + r.ms + 'ms] ' + r.name + '\n  -> ' + r.error);
  }
}

console.log(
  '\nSummary: ' +
    summary.passed +
    '/' +
    summary.total +
    ' passed, ' +
    summary.failed +
    ' failed.'
);

if (summary.failed > 0) {
  process.exit(1);
}
