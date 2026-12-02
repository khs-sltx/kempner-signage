// Checks the bell card logic in dist/app.js. Run: node scripts/test_bell.js
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'dist', 'app.js'), 'utf8');
const start = app.indexOf('const BELLS');
const end = app.indexOf('function eventWhen');
assert(start > 0 && end > start, 'bell code not found in dist/app.js');

// Fake page: each #id is an object that remembers its text and hidden state.
const els = {};
const $ = id => (els[id] ||= { textContent: '', hidden: false });
let liveData = {};
let centralNow;
eval(app.slice(start, end).replace('function centralNow', 'centralNow = function'));

function card(date, weekday, time, schedules = {}) {
  const [h, m] = time.split(':');
  centralNow = () => ({ date, weekday, minutes: h * 60 + +m });
  liveData = { schedules };
  updateBell();
  return [$('#bellLabel').textContent, $('#bellName').textContent, $('#bellVerb').textContent, $('#bellTime').textContent].join(' | ');
}

const wed = '2026-12-02';
const enrichment = { [wed]: { schedule: 'Enrichment', noSchool: false } };
const cases = [
  [[wed, 'Wed', '6:50', enrichment], 'Enrichment schedule • Up next | 1st period | Begins | 7:30'],
  [[wed, 'Wed', '8:34', enrichment], 'Enrichment schedule • Now | 2nd period | Ends | 9:11'],
  [[wed, 'Wed', '9:12', enrichment], 'Enrichment schedule • Up next | 3rd period | Begins | 9:16'],    // passing period
  [[wed, 'Wed', '10:09', enrichment], 'Enrichment schedule • Now | Advisory | Ends | 10:53'],        // first minute of a block
  [[wed, 'Wed', '14:49', enrichment], 'Enrichment schedule • Now | 7th period | Ends | 2:50'],       // 12-hour display
  [[wed, 'Wed', '14:50', enrichment], 'Enrichment schedule | School’s out |  | '],                    // bell has rung
  [[wed, 'Wed', '14:30', { [wed]: { schedule: 'Activity', noSchool: false } }], 'Activity schedule • Now | Activity | Ends | 2:50'],
  [[wed, 'Wed', '9:00', { [wed]: { schedule: 'Regular', noSchool: true } }], 'Today | No school today |  | '],
  [[wed, 'Wed', '9:00', { [wed]: { schedule: null, noSchool: false } }], 'Enrichment schedule • Now | 2nd period | Ends | 9:11'], // blank in Notion
  [[wed, 'Mon', '9:00', {}], 'Regular schedule • Now | 2nd period | Ends | 9:19'],                    // no Notion data
  [[wed, 'Mon', '12:30', {}], 'Regular schedule • Now | 5th period & lunch | Ends | 12:56'],          // A and B lunch share one block
  [[wed, 'Wed', '11:46', enrichment], 'Enrichment schedule • Now | 5th period & lunch | Ends | 1:06'],
  [['2026-12-05', 'Sat', '9:00', {}], 'Today | No school today |  | '],
];

for (const [args, expected] of cases) assert.strictEqual(card(...args), expected, `${args.slice(0, 3).join(' ')}`);
assert.strictEqual($('#bellRow').hidden, true, 'time row hides when there is no time');
console.log(`bell: ${cases.length} cases pass`);

// Canva page comes from the clock, so a reloaded player resumes mid-deck instead of at slide 1.
const pageFn = app.match(/function canvaPageAt[\s\S]*?\n}\n/);
assert(pageFn, 'canvaPageAt not found in dist/app.js');
const canvaPageAt = eval(`(${pageFn[0]})`);
const t = 1_800_000_000_000; // any fixed moment; 12 s slides, 32 pages
const first = canvaPageAt(t, 12, 32);
assert.strictEqual(canvaPageAt(t + 12_000 * 6, 12, 32), (first - 1 + 6) % 32 + 1, 'six slides later');
const all = new Set(Array.from({ length: 32 }, (_, i) => canvaPageAt(t + i * 12_000, 12, 32)));
assert.strictEqual(all.size, 32, 'every slide shows once per loop');
assert(Math.min(...all) === 1 && Math.max(...all) === 32, 'pages run 1 through 32');
console.log('canva: page timing passes');
