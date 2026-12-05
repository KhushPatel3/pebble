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
  const WD = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)';
  const MN = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const wd = (s, now) => iso(plus(now, (DAYS.findIndex(d => d.startsWith(s.slice(0, 3).toLowerCase())) - now.getDay() + 7) % 7 || 7));
  const mi = s => MON.indexOf(s.slice(0, 3).toLowerCase());
  function addMonths(s, k, day) { const [y, m] = s.split('-').map(Number), t = new Date(y, m - 1 + k, 1); t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); return iso(t); }
  // first occurrence strictly after both the current due date and today, counted from the anchor so month ends do not drift
  function nextDue(due, rec, now = new Date()) {
    const lim = due > iso(now) ? due : iso(now), day = +(rec.anchor || due).slice(8);
    for (let k = 1; ; k++) { const x = rec.unit === 'day' || rec.unit === 'week' ? iso(plus(new Date(due + 'T12:00'), k * rec.n * (rec.unit === 'week' ? 7 : 1))) : addMonths(due, k * rec.n * (rec.unit === 'year' ? 12 : 1), day); if (x > lim) return x; }
  }
  const DATE_RULES = [
    [/\d{4}-\d\d-\d\d/, m => m[0]],
    [/(today|tonight|tod)(?!['’\w])/, (m, now) => iso(now)],
    [/(tomorrow|tom|tmr)(?!['’\w])/, (m, now) => iso(plus(now, 1))],
    [/next week\b/, (m, now) => wd('monday', now)],
    [/in (\d{1,3}) (day|week|month)s?\b/, (m, now) => m[2].toLowerCase() === 'month' ? addMonths(iso(now), +m[1], now.getDate()) : iso(plus(now, m[1] * (m[2].toLowerCase() === 'week' ? 7 : 1)))],
    [new RegExp('(\\d{1,2})(?:st|nd|rd|th)? ' + MN + '\\b'), (m, now) => dmy(+m[1], mi(m[2]), now)],
    [new RegExp(MN + ' (\\d{1,2})(?:st|nd|rd|th)?\\b'), (m, now) => dmy(+m[2], mi(m[1]), now)],
    [/(?<=\b(?:on|due|by) )(\d{1,2})\/(\d{1,2})\b/, (m, now) => dmy(+m[1], m[2] - 1, now)],
    [new RegExp('(?:next )?' + '(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|thurs|thu|fri|(?<=\\b(?:on|due|by|next) )' + WD + ')\\b'), (m, now) => wd(m[1], now)]];
  const TYPES = ['task', 'checklist', 'countdown', 'habit', 'amount', 'note', 'palette', 'link'];
  /* Todoist-style tokens, read from the first line only. `skip` holds tokens the user switched off. */
  function quick(line, now, opt) {
    const out = { est: 0, labels: [], priority: 4, tokens: [], date: '', rec: null, area: '', column: '', type: '' };
    let text = ' ' + line + ' ';
    const take = (re, kind, fn) => { text = text.replace(new RegExp('(?<=\\s)(?:' + re.source + ')(?=[\\s,.;]|$)', 'gi'), (...a) => { const raw = a[0]; if (opt.skip.has(raw.toLowerCase())) return raw; const label = fn(a); if (!label) return raw; out.tokens.push({ raw, kind, label }); return ''; }); };
    take(/#([a-z][\w-]*)/, 'area', a => /^#[0-9a-f]{6}$/i.test(a[0]) ? '' : (out.area = opt.areas.find(x => x.toLowerCase() === a[1].toLowerCase()) || a[1][0].toUpperCase() + a[1].slice(1)));
    take(/@([\w-]+)/, 'label', a => { out.labels.push(a[1]); return '@' + a[1]; });
    take(/~(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m(?:in)?)?/, 'estimate', a => { const m = Math.round((+a[1] || 0) * 60 + (+a[2] || 0)); if (!m) return ''; out.est = m; return m + ' min'; });
    take(/p([1-4])/, 'priority', a => 'Priority ' + (out.priority = +a[1]));
    take(/\/([a-z][\w-]*)/, 'column', a => (out.column = opt.columns.find(x => x.replace(/\s/g, '').toLowerCase() === a[1].toLowerCase()) || ''));
    take(/!([a-z]+)/, 'type', a => (out.type = TYPES.find(t => t === a[1].toLowerCase()) || ''));
    take(new RegExp('every (?:(\\d{1,2}) )?(?:(day|week|month|year)s?|' + WD + ')'), 'repeat', a => { if (out.rec || a[1] === '0') return ''; const n = +a[1] || 1; out.rec = { n, unit: a[2] ? a[2].toLowerCase() : 'week' }; if (a[3]) out.date = wd(a[3], now); return 'Every ' + (n > 1 ? n + ' ' : '') + out.rec.unit + (n > 1 ? 's' : ''); });
    for (const [re, fn] of DATE_RULES) { if (out.date && !out.rec) break; let found = false;
      take(new RegExp('(?:(?:on|due|by) )?(?:' + re.source.replace(/\\(\d)/g, '') + ')'), 'date', a => { if (found) return ''; const m = a[0].replace(/^(on|due|by) /i, ''); const x = new RegExp(re.source, 'i').exec(a[0]); const d = x && fn(x, now); if (!d) return ''; found = true; out.date = d; return d; });
      if (found) break; }
    if (out.rec) { out.date = out.date || iso(now); out.rec.anchor = out.date; }
    out.text = text.replace(/\s+/g, ' ').trim();
    return out;
  }
  const AREAS = [
    ['Money', /[$€£]\s?\d|\b(rent|insurance|bill|invoice|budget|pay|subscription)\b/i],
    ['Work', /\b(report|meeting|shift|roster|client|tutor\w*|work|slides|standup)\b/i],
    ['Family', /\b(mum|mom|dad|grandma|grandpa|family|kids|brother|sister|birthday)\b/i],
    ['Home', /\b(groceries|grocery|clean\w*|paint|plumber|garden|kitchen|laundry|bookshelf|fix)\b/i]];
  function classify(raw, now = new Date(), opt = {}) {
    opt = { areas: ['Home', 'Work', 'Family', 'Money', 'Me'], columns: ['Today', 'This week', 'Later', 'Ideas', 'Someday', 'Weekend'], skip: new Set(), area: '', ...opt };
    const all = raw.trim().split('\n'), q = quick(all[0] || '', now, opt);
    const lines = all.slice(1).map(x => x.trim()).filter(Boolean);
    let title = q.text || 'Untitled';
    const text = [title, ...lines].join('\n');
    const hex = [...new Set(text.match(/#[0-9a-f]{6}\b/gi) || [])];
    const cool = text.match(/coolors\.co\/(?:palette\/)?((?:[0-9a-f]{6}-){2,9}[0-9a-f]{6})/i);
    const money = text.match(/[$€£]\s?\d[\d,]*(?:\.\d{1,2})?/);
    const bullets = lines.filter(l => /^([-*•]|\[[ x]?\])/i.test(l)).length;
    const listy = /\b(list|groceries|grocery|shopping|pack\w*|checklist|to-?do|ideas for)\b/i.test(title);
    const inline = title.match(/^([^:]{2,40}):\s*([^,]+(,[^,]+)+)$/);
    let type = q.type, why = 'you chose it';
    if (!type) [type, why] = cool || hex.length >= 3 ? ['palette', 'colour codes'] : /^https?:\/\/\S+$/i.test(title) ? ['link', 'web address'] : bullets || inline || (listy && lines.length) ? ['checklist', 'list'] : /\b(habit|daily|each (day|morning|night))\b/i.test(title) && !q.rec ? ['habit', 'daily wording'] : money ? ['amount', 'money value'] : q.date && !q.rec && /\b(birthday|holiday|trip|flight|exam|wedding|anniversary|concert|deadline)\b/i.test(title) ? ['countdown', 'dated event'] : lines.length || title.length > 90 ? ['note', 'longer text'] : /\b(someday|idea|learn|dream|maybe)\b/i.test(title) && !q.date ? ['note', 'idea wording'] : ['task', q.rec ? 'repeating' : 'single line'];
    const c = { title, est: q.est, spent: 0, body: '', items: [], log: [], date: q.date, rec: q.rec, labels: q.labels, priority: q.priority, amount: '', colours: [], url: '', type, why, tokens: q.tokens };
    if (type === 'checklist') { let src = lines; if (inline) { c.title = inline[1]; src = [...inline[2].split(','), ...lines]; } c.items = src.map(l => ({ d: /^\s*\[x\]/i.test(l), t: l.replace(/^\s*([-*•]|\[[ x]?\])\s*/i, '').trim() })).filter(i => i.t); }
    else if (type === 'palette') { c.colours = cool ? cool[1].split('-').map(h => '#' + h) : hex; c.title = /https?:|coolors/.test(title) ? 'Colour palette' : title.replace(/#[0-9a-f]{6}\b/gi, '').trim() || 'Colour palette'; c.body = lines.filter(l => !/coolors|#[0-9a-f]{6}/i.test(l)).join('\n'); }
    else if (type === 'link') { c.url = /^https?:\/\/\S+$/i.test(title) ? title : ''; if (c.url) c.title = title.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0]; c.body = lines.join('\n'); }
    else if (type === 'amount') { c.amount = money ? money[0] : ''; c.title = title.replace(c.amount, '').trim() || 'Amount'; c.body = lines.join('\n'); }
    else { c.body = lines.join('\n'); if (type === 'habit') { c.title = title.replace(/\b(habit:?|daily|each (day|morning|night))\b/gi, '').trim() || title; c.date = ''; } if (type === 'note' && !lines.length && title.length > 90) { c.title = title.slice(0, 40) + '…'; c.body = title; } }
    if (!['task', 'checklist', 'amount'].includes(type)) c.rec = null;
    c.area = q.area || opt.area || (AREAS.find(a => a[1].test(text) && opt.areas.includes(a[0])) || ['Me'])[0];
    const words = /\bsomeday|one day|dream\b/i.test(text) ? 'Someday' : /\bideas?\b|\bmaybe\b/i.test(text) || type === 'palette' ? 'Ideas' : /\bweekend\b/i.test(text) ? 'Weekend' : !c.date && /\blearn\b/i.test(text) ? 'Someday' : '';
    c.auto = !q.column && !words && !!c.date; // auto cards move columns as the date approaches
    c.column = q.column || words || (c.date ? byDate(c.date, now) : 'Today');
    return c;
  }
  const byDate = (d, now) => gap(d, now) <= 0 ? 'Today' : gap(d, now) <= 7 ? 'This week' : 'Later';
  function matches(c, query, now = new Date()) {
    return query.toLowerCase().split(/\s+/).filter(Boolean).every(w => w[0] === '@' ? (c.labels || []).some(l => l.toLowerCase().startsWith(w.slice(1))) : w[0] === '#' ? c.area.toLowerCase().startsWith(w.slice(1)) : /^p[1-4]$/.test(w) ? (c.priority || 4) === +w[1] : w === 'overdue' ? !!c.date && gap(c.date, now) < 0 && !c.done : w === 'today' ? !!c.date && gap(c.date, now) === 0 : [c.title, c.body, c.type, ...(c.items || []).map(i => i.t)].join(' ').toLowerCase().includes(w));
  }
  // newest `updated` wins per id; deletions are tombstones so they propagate
  function merge(a, b) { const m = new Map(a.map(x => [x.id, x])); for (const y of b) { const x = m.get(y.id); if (!x || y.updated > x.updated) m.set(y.id, y); } return [...m.values()]; }
  const api = { iso, plus, gap, classify, merge, nextDue, byDate, matches };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
