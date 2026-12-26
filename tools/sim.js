// Win rates of the headless bot: bun tools/sim.js [game folder] [runs per class] [seed prefix]
// Compare two versions by running it on both folders with the same prefix.
// "stuck" runs hit the step limit without dying or winning. It should be 0: a stuck seed is
// either a hole in the bot or a trap in the game, so replay it before trusting the numbers.
const { spawn } = require('child_process');
const path = require('path');

const game = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const runs = Math.max(4, +process.argv[3] || 400);
const prefix = process.argv[4] || 's';
const KITS = ['prisoner', 'swordsman', 'firekeeper', 'crossbowman'];
const PARTS = 4;

function part(kit, k) {
  return new Promise((resolve, reject) => {
    const env = Object.assign({}, process.env, { KIT: kit, PRE: prefix + k, SKILL: '1', UP: '0000' });
    const p = spawn(process.execPath, [path.join(__dirname, 'sim-bot.js'), game, String(Math.ceil(runs / PARTS)), 'bow'], { env });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', () => {
      const line = out.split('\n').find((l) => l.startsWith('JSON'));
      if (line) resolve(JSON.parse(line.slice(4)));
      else reject(new Error(kit + ' ' + k + ': ' + err.slice(0, 500)));
    });
  });
}

const avg = (list) => (list.length ? (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1) : '-');

(async () => {
  let wins = 0;
  let total = 0;
  const by = {};
  // Two classes at a time: 8 processes
  for (let i = 0; i < KITS.length; i += 2) {
    const pair = KITS.slice(i, i + 2);
    const done = await Promise.all(pair.map((kit) => Promise.all(Array.from({ length: PARTS }, (_, k) => part(kit, k)))));
    done.forEach((parts, j) => {
      parts.forEach((p) => Object.entries(p.by).forEach(([f, v]) => {
        by[f] = by[f] || {};
        for (const k in v) by[f][k] = (by[f][k] || 0) + v[k];
      }));
      const all = (key) => parts.flatMap((p) => p[key]);
      const win = parts.reduce((a, p) => a + p.win, 0);
      const n = parts.reduce((a, p) => a + p.runs, 0);
      const stuck = all('stuck');
      wins += win;
      total += n;
      console.log(
        pair[j].padEnd(12), 'win', win + '/' + n, ((100 * win) / n).toFixed(1) + '%',
        '| average floor', avg(all('deep')), '| relics at the end', avg(all('gearN')),
        '| stuck', stuck.length, stuck.join(', ')
      );
    });
  }
  // Deaths per floor (share of all runs) and what was picked at the things on the floor
  const rows = (v) => Object.entries(v).sort().map(([k, n]) => k + ' ' + n).join(' | ');
  console.log('deaths by floor ', Object.keys(by).filter((f) => +f).map((f) => f + ': ' + ((100 * (by[f].dead || 0)) / total).toFixed(1) + '%').join(' '));
  if (by.prop) console.log('things touched  ', rows(by.prop).replace('n 0 | ', ''));
  console.log('all classes  win', wins + '/' + total, ((100 * wins) / total).toFixed(1) + '%');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
