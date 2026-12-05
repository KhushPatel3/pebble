(function (root) {
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const gap = (s, now) => Math.round((Date.parse(s) - Date.parse(iso(now))) / 864e5);
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function dmy(d, m, now) {
    let x = new Date(now.getFullYear(), m, d);
    if (x.getDate() !== d || x.getMonth() !== m) return '';
    if (iso(x) < iso(now)) x.setFullYear(x.getFullYear() + 1);
    return iso(x);
  }
  function findDate(s, now) {
    let m;
    if ((m = s.match(/\b\d{4}-\d\d-\d\d\b/))) return m[0];
    if (/\b(today|tonight)\b/i.test(s)) return iso(now);
    if (/\btomorrow\b/i.test(s)) return iso(plus(now, 1));
    if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i))) return dmy(+m[1], MON.indexOf(m[2].toLowerCase()), now);
    if ((m = s.match(/\b(?:on|due|by)\s+(\d{1,2})\/(\d{1,2})\b/i))) return dmy(+m[1], m[2] - 1, now);
    if ((m = s.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) return iso(plus(now, (DAYS.indexOf(m[1].toLowerCase()) - now.getDay() + 7) % 7 || 7));
    return '';
  }
  const AREAS = [
    ['Money', /[$€£]\s?\d|\b(rent|insurance|bill|invoice|budget|pay|subscription)\b/i],
    ['Work', /\b(report|meeting|shift|roster|client|tutor\w*|work|slides|standup)\b/i],
    ['Family', /\b(mum|mom|dad|grandma|grandpa|family|kids|brother|sister|birthday)\b/i],
    ['Home', /\b(groceries|grocery|clean\w*|paint|plumber|garden|kitchen|laundry|bookshelf|fix)\b/i]];
  function classify(raw, now = new Date(), area = '') {
    let text = raw.trim();
    text = text.replace(/(^|\s)#(home|work|family|money|me)\b/i, (_, a, b) => { area = b[0].toUpperCase() + b.slice(1).toLowerCase(); return a; }).trim();
    const lines = text.split('\n').map(x => x.trim()).filter(Boolean);
    let title = lines.shift() || 'Untitled';
    const hex = [...new Set((text.match(/#[0-9a-f]{6}\b/gi) || []))];
    const cool = text.match(/coolors\.co\/(?:palette\/)?((?:[0-9a-f]{6}-){2,9}[0-9a-f]{6})/i);
    const money = text.match(/[$€£]\s?\d[\d,]*(?:\.\d{1,2})?/);
    const date = findDate(text, now);
    const bullets = lines.filter(l => /^([-*•]|\[[ x]?\])/i.test(l)).length;
    const listy = /\b(list|groceries|grocery|shopping|pack\w*|checklist|to-?do|ideas for)\b/i.test(title);
    const inline = title.match(/^([^:]{2,40}):\s*([^,]+(,[^,]+)+)$/);
    const c = { title, body: '', items: [], log: [], date, amount: '', colours: [], url: '', type: 'task', why: 'single line' };
    const asList = arr => arr.map(l => { const done = /^\[x\]/i.test(l); return { t: l.replace(/^([-*•]|\[[ x]?\])\s*/i, '').trim(), d: done }; }).filter(i => i.t);
    if (cool || hex.length >= 3) { c.type = 'palette'; c.why = 'colour codes'; c.colours = cool ? cool[1].split('-').map(h => '#' + h) : hex; c.title = cool && /https?:/.test(title) ? 'Colour palette' : title.replace(/#[0-9a-f]{6}\b/gi, '').trim() || 'Colour palette'; c.body = lines.filter(l => !/coolors|#[0-9a-f]{6}/i.test(l)).join('\n'); }
    else if (/^https?:\/\/\S+$/i.test(title)) { c.type = 'link'; c.why = 'web address'; c.url = title; c.title = title.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0]; c.body = lines.join('\n'); }
    else if (bullets || inline || (listy && lines.length)) { c.type = 'checklist'; c.why = bullets ? 'bulleted lines' : 'list wording'; if (inline) { c.title = inline[1]; c.items = asList([...inline[2].split(','), ...lines]); } else c.items = asList(lines); }
    else if (/\b(every ?day|daily|each (day|morning|night)|habit)\b/i.test(title)) { c.type = 'habit'; c.why = 'daily wording'; c.title = title.replace(/\b(habit:?|every ?day|daily|each (day|morning|night))\b/gi, '').trim() || title; c.date = ''; c.body = lines.join('\n'); }
    else if (money) { c.type = 'amount'; c.why = 'money value'; c.amount = money[0]; c.title = title.replace(money[0], '').trim() || 'Amount'; c.body = lines.join('\n'); }
    else if (date && /\b(birthday|holiday|trip|flight|exam|wedding|anniversary|concert|deadline)\b/i.test(title)) { c.type = 'countdown'; c.why = 'dated event'; c.body = lines.join('\n'); }
    else if (lines.length || title.length > 90) { c.type = 'note'; c.why = 'longer text'; c.body = lines.join('\n'); if (!lines.length) { c.title = title.slice(0, 40) + '…'; c.body = title; } }
    else if (/\b(someday|idea|learn|dream|maybe)\b/i.test(title)) { c.type = 'note'; c.why = 'idea wording'; }
    c.area = area || (AREAS.find(a => a[1].test(text)) || ['Me'])[0];
    c.column = /\bsomeday|one day|dream\b/i.test(text) ? 'Someday' : /\bideas?\b|\bmaybe\b/i.test(text) || c.type === 'palette' ? 'Ideas' : /\bweekend\b/i.test(text) ? 'Weekend' : c.date ? (gap(c.date, now) <= 0 ? 'Today' : gap(c.date, now) <= 7 ? 'This week' : 'Later') : /\blearn\b/i.test(text) ? 'Someday' : 'Today';
    return c;
  }
  // newest `updated` wins per id; deletions are tombstones so they propagate
  function merge(a, b) { const m = new Map(a.map(x => [x.id, x])); for (const y of b) { const x = m.get(y.id); if (!x || y.updated > x.updated) m.set(y.id, y); } return [...m.values()]; }
  const api = { iso, plus, gap, classify, merge };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
