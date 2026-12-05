const { classify: c, merge, parseMoney } = require('./logic.js'), assert = require('assert'), now = new Date(2026, 11, 2);
const is = (t, o) => { const r = c(t, now); for (const k in o) assert.strictEqual(r[k], o[k], `${t}: ${k}=${r[k]}`); };

is('Buy milk tomorrow', { type: 'task', date: '2026-12-03', column: 'This week' });
is('Groceries: 2x oat milk, tomatoes, bread', { type: 'checklist', area: 'Home' });
assert.strictEqual(c('Groceries: 2x oat milk, tomatoes, bread', now).items[0].qty, 2);
is('Morning walk daily', { type: 'habit' });
is("Emma's birthday 8 dec", { type: 'countdown', date: '2026-12-08', area: 'Family' });
is('Car insurance $78.50', { type: 'amount', area: 'Money', flow: 'out' });
is('Salary +$3400', { type: 'amount', area: 'Money', flow: 'in', amount: '$3400' });
is('Team standup at 9:30 am tomorrow', { type: 'task', time: '09:30', date: '2026-12-03', area: 'Work' });
is('Call plumber !pin', { type: 'task', pinned: true, area: 'Home' });
is('https://coolors.co/palette/264653-2a9d8f-e9c46a', { type: 'palette' });
is('https://example.com/a', { type: 'link' });
is('Learn Portuguese\nTen minutes a day', { type: 'note', column: 'Someday' });
assert.strictEqual(parseMoney('$1,685.50'), 1685.5);
assert.strictEqual(merge([{ id: 'a', updated: 2 }], [{ id: 'a', updated: 3, gone: true }])[0].gone, true);
console.log('all pass');
