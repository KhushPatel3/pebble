(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (day, min) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); };
  const addDays = (day, n) => iso(new Date(at(day, 720) + n * 864e5));
  const mins = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const monday = day => addDays(day, -((new Date(at(day, 720)).getDay() + 6) % 7));
  const M = 6e4, STEP = 5 * M;
  const DEFAULTS = { start: '09:00', end: '17:30', days: [1, 2, 3, 4, 5], lunchStart: '12:30', lunchEnd: '13:00', buffer: 10, min: 30, max: 120, horizon: 14, focus: 0, k: 1 };
  function cut(free, s, e) { return free.flatMap(([a, b]) => e <= a || s >= b ? [[a, b]] : [[a, s], [e, b]].filter(([x, y]) => y > x)); }
  function expandBusy(list, from, days) {
    return list.flatMap(b => { if (b.start != null && !b.day) return [b]; const out = []; for (let i = 0; i < days; i++) { const d = addDays(from, i); if (d === b.day || (b.weekly && d > b.day && new Date(at(d, 720)).getDay() === new Date(at(b.day, 720)).getDay())) out.push({ title: b.title, start: at(d, mins(b.from)), end: at(d, mins(b.to)) }); } return out; });
  }
  const remaining = (c, k) => Math.max(0, Math.ceil((c.est * k - (c.spent || 0)) / 5) * 5);
  function schedule({ cards, busy = [], locked = [], previous = [], settings = {}, now = Date.now() }) {
    const s = { ...DEFAULTS, ...settings }, today = iso(new Date(now)), start = Math.ceil(now / STEP) * STEP;
    const fixed = expandBusy(busy, today, s.horizon);
    const live = new Map(cards.filter(c => !c.gone && !c.done).map(c => [c.id, c]));
    const usable = b => b.end > now && (b.id === 'focus' || live.has(b.id));
    // a block already under way stays where it is when something else changes
    const running = previous.filter(b => !b.locked && b.start < start && usable(b) && !locked.some(l => l.id === b.id && l.start === b.start));
    const pins = [...locked.filter(usable), ...running];
    function run(keep) {
      let free = [];
      for (let i = 0; i < s.horizon; i++) { const d = addDays(today, i); if (!s.days.includes(new Date(at(d, 720)).getDay())) continue; let f = [[Math.max(start, at(d, mins(s.start))), at(d, mins(s.end))]].filter(([a, b]) => b > a); f = cut(f, at(d, mins(s.lunchStart)), at(d, mins(s.lunchEnd))); free.push(...f); }
      const buf = s.buffer * M;
      for (const e of [...fixed, ...pins]) free = cut(free, e.start - buf, e.end + buf);
      const blocks = pins.map(b => ({ ...b, locked: !running.includes(b) })), late = [];
      const take = (id, a, b, kind) => { blocks.push({ id, start: a, end: b, kind }); free = cut(free, a - buf, b + buf); };
      const fits = (a, b) => free.some(([x, y]) => a >= x && b <= y);
      const deadline = c => c.date ? at(c.date, mins(s.end)) : Infinity;
      const pinned = id => pins.filter(b => b.id === id).reduce((n, b) => n + (b.end - Math.max(b.start, now)) / M, 0);
      const jobs = [...live.values()].filter(c => ['task', 'checklist'].includes(c.type) && c.est > 0 && c.column !== 'Someday').map(c => { const need = Math.max(0, remaining(c, s.k) - pinned(c.id)); const avail = free.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, deadline(c)) - a), 0) / M; return { c, need, due: deadline(c), slack: c.date ? avail - need : Infinity }; });
      const day = mins(s.end) - mins(s.start);
      jobs.sort((a, b) => (b.slack < day) - (a.slack < day) || (a.c.priority || 4) - (b.c.priority || 4) || (a.due === b.due ? 0 : a.due - b.due) || (a.c.order || 0) - (b.c.order || 0));
      for (const j of jobs) {
        for (const p of keep.filter(b => b.id === j.c.id)) { const len = (p.end - p.start) / M; if (len <= j.need && p.end <= j.due && fits(p.start, p.end)) { take(j.c.id, p.start, p.end, 'task'); j.need -= len; } }
        const place = limit => { for (let guard = 0; j.need > 0 && guard < 200; guard++) { let found = null; for (const [a, b] of free) { const room = (Math.min(b, limit) - a) / M, least = Math.min(s.min, j.need); if (room < least) continue; let len = Math.min(j.need, s.max, Math.floor(room / 5) * 5); const rest = j.need - len; if (rest > 0 && rest < s.min && len - (s.min - rest) >= s.min) len -= s.min - rest; found = [a, a + len * M]; j.need -= len; break; } if (!found) return; take(j.c.id, found[0], found[1], 'task'); } };
        place(j.due);
        if (j.need > 0) { late.push({ id: j.c.id, minutes: j.need }); place(Infinity); }
      }
      for (const c of live.values()) { if (c.type !== 'habit' || !(c.est > 0)) continue; const quota = c.times || 7, count = {};
        for (const d of c.log || []) count[monday(d)] = (count[monday(d)] || 0) + 1;
        const used = new Set(c.log || []);
        for (const p of pins.filter(b => b.id === c.id)) { const d = iso(new Date(p.start)); if (!used.has(d)) { used.add(d); count[monday(d)] = (count[monday(d)] || 0) + 1; } }
        for (let i = 0; i < s.horizon; i++) { const d = addDays(today, i), w = monday(d); if (used.has(d) || (count[w] || 0) >= quota) continue; const old = keep.find(b => b.id === c.id && iso(new Date(b.start)) === d && b.end - b.start === c.est * M && fits(b.start, b.end)); const slot = old ? [old.start] : free.find(([a, b]) => iso(new Date(a)) === d && b - a >= c.est * M); if (!slot) continue; take(c.id, slot[0], slot[0] + c.est * M, 'habit'); count[w] = (count[w] || 0) + 1; } }
      if (s.focus > 0) { const got = {}; for (const p of pins.filter(b => b.id === 'focus')) { const w = monday(iso(new Date(p.start))); got[w] = (got[w] || 0) + (p.end - p.start) / M; }
        for (let i = 0; i < s.horizon; i++) { const d = addDays(today, i), w = monday(d); const need = s.focus * 60 - (got[w] || 0); if (need < s.min) continue; const slot = free.find(([a, b]) => iso(new Date(a)) === d && b - a >= s.min * M); if (!slot) continue; const len = Math.min(s.max, need, Math.floor((slot[1] - slot[0]) / M / 5) * 5); take('focus', slot[0], slot[0] + len * M, 'focus'); got[w] = (got[w] || 0) + len; } }
      return { blocks: blocks.sort((a, b) => a.start - b.start), late };
    }
    const stable = run(previous.filter(b => !b.locked && b.start >= start));
    return stable.late.length || !previous.length ? run([]) : stable;
  }
  // everything that should trigger a replan; the passing of time is deliberately not included
  function signature({ cards, busy, locked, settings }) {
    return JSON.stringify([cards.filter(c => !c.gone && !c.kind && c.est > 0).map(c => [c.id, c.type, c.est, c.spent || 0, c.date, c.priority, !!c.done, c.column === 'Someday', c.times, c.type === 'habit' ? [...(c.log || [])].sort() : 0]).sort(), busy.map(b => [b.start, b.end, b.day, b.from, b.to, b.weekly]), locked.map(b => [b.id, b.start, b.end]), settings]);
  }
  const api = { schedule, signature, expandBusy, DEFAULTS, iso, at, addDays, monday, mins };
  if (typeof module !== 'undefined') module.exports = api; else root.Sched = api;
})(this);
