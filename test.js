const { parseCapture, classify: c, migrateRow, merge, parseMoney } = require('./logic.js'), assert = require('assert'), now = new Date(2026, 11, 2);
const is = (t, o) => { const r = c(t, now); for (const k in o) assert.strictEqual(r[k], o[k], `${t}: ${k}=${r[k]}`); };

// Structured Quick Add
const p1 = parseCapture('Finish ENMT221 CAD assignment tomorrow at 5pm p1 ~2h #university @coursework', now);
assert.strictEqual(p1.card.title, 'Finish ENMT221 CAD assignment');
assert.strictEqual(p1.card.dueDate, '2026-12-03');
assert.strictEqual(p1.card.startTime, '17:00');
assert.strictEqual(p1.card.priority, 1);
assert.strictEqual(p1.card.importance, 'high');
assert.strictEqual(p1.card.urgency, 'high');
assert.strictEqual(p1.card.estimateMin, 120);
assert.strictEqual(p1.card.area, 'University');
assert.deepStrictEqual(p1.card.labels, ['coursework']);

// Opt-out chip keeps word as plain text
const ignored = new Set(['area:#university']);
const p2 = parseCapture('Finish assignment #university p2', now, ignored);
assert.ok(p2.card.title.includes('#university'));
assert.strictEqual(p2.card.priority, 2);

// Repeats, relative dates, !type, /column
const p3 = parseCapture('Submit lab report in 3 days every week !task /later ~45m', now);
assert.strictEqual(p3.card.dueDate, '2026-12-05');
assert.strictEqual(p3.card.repeat, 'every week');
assert.strictEqual(p3.card.column, 'Later');
assert.strictEqual(p3.card.estimateMin, 45);

// Existing behaviors
is('Buy milk tomorrow', { type: 'task', dueDate: '2026-12-03', column: 'This week' });
is('Groceries: 2x oat milk, tomatoes, bread', { type: 'checklist', area: 'Home' });
is('Morning walk daily', { type: 'habit' });
is("Emma's birthday 8 dec", { type: 'countdown', dueDate: '2026-12-08', area: 'Family' });
is('Car insurance $78.50', { type: 'amount', area: 'Money', flow: 'out' });
is('Salary +$3400', { type: 'amount', area: 'Money', flow: 'in', amount: '$3400' });
is('Call plumber !pin', { type: 'task', pinned: true, area: 'Home' });

// Migration
const old = migrateRow({ id: '1', title: 'Old task', date: '2026-12-10', time: '09:00', updated: 1 });
assert.strictEqual(old.schemaVersion, 2);
assert.strictEqual(old.dueDate, '2026-12-10');
assert.strictEqual(old.startTime, '09:00');
assert.strictEqual(old.priority, 4);

assert.strictEqual(parseMoney('$1,685.50'), 1685.5);
assert.strictEqual(merge([{ id: 'a', updated: 2 }], [{ id: 'a', updated: 3, gone: true }])[0].gone, true);
console.log('all pass');
