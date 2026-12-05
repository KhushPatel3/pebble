(() => {
  const S = Sched, M = 6e4;
  const planRow = () => find('plan') || { id: 'plan', kind: 'plan', blocks: [], locked: [], busy: [], events: [], late: [], cfg: {}, sig: '', updated: 0 };
  const cfg = () => ({ ...S.DEFAULTS, ...planRow().cfg });
  const cards = () => rows.filter(r => !r.gone && !r.kind);
  let view = 'board', week = 0, token = null, expires = 0, working = false, queued = false;
  const busyList = p => [...p.busy, ...(p.events || [])];
  function replan(force) {
    const p = planRow(), input = { cards: cards(), busy: busyList(p), locked: p.locked, settings: cfg() }, sig = S.signature(input);
    if (!force && sig === p.sig) return false;
    if (!p.sig && !force && !input.cards.some(c => c.est > 0)) return false;
    const r = S.schedule({ ...input, previous: force ? [] : p.blocks });
    const locked = p.locked.filter(b => b.end > Date.now());
    put({ ...p, locked, blocks: r.blocks, late: r.late, sig: S.signature({ ...input, locked }) }, false);
    return true;
  }
  const savePlan = change => { put({ ...planRow(), ...change }, false); render(); };
  const title = b => b.id === 'focus' ? 'Focus time' : find(b.id)?.title || 'Task';
  const clock = t => new Date(t).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
  const local = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * M).toISOString().slice(0, 16); };
  /* focus timer: wall-clock based, so it survives reloads */
  let timer = read('w.timer', null);
  const setTimer = t => { timer = t; localStorage.setItem('w.timer', JSON.stringify(t)); tick(); };
  function stop() { if (!timer) return; const n = Math.round((Date.now() - timer.start) / M), c = find(timer.id); setTimer(null); if (c && n > 0) { put({ ...c, spent: (c.spent || 0) + n }); toast(`Logged ${n} min on ${c.title}`); } else toast('Timer stopped'); }
  function tick() { $('timer').hidden = !timer; if (!timer) return; const s = Math.floor((Date.now() - timer.start) / 1000); $('tname').textContent = `${find(timer.id)?.title || 'Focus time'} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  setInterval(tick, 1000); $('tstop').onclick = stop;
  /* block dialog */
  let sel = null;
  function openBlock(b) { sel = b; $('b-title').textContent = title(b); $('b-start').value = local(b.start); $('b-len').value = (b.end - b.start) / M; $('b-unlock').hidden = !b.locked; $('b-done').hidden = !find(b.id); $('block').returnValue = ''; $('block').showModal(); }
  $('block').onclose = () => { const v = $('block').returnValue, b = sel; if (!b || !v) return; const p = planRow(), rest = p.locked.filter(x => !(x.id === b.id && x.start === b.start)), others = p.blocks.filter(x => !(x.id === b.id && x.start === b.start));
    if (v === 'lock') { const start = new Date($('b-start').value).getTime(), len = Math.max(5, +$('b-len').value || 0); if (!start) return toast('Choose a start time.'); savePlan({ locked: [...rest, { id: b.id, start, end: start + len * M, kind: b.kind }], blocks: others }); }
    if (v === 'unlock') savePlan({ locked: rest, blocks: others });
    if (v === 'focus') { if (timer) stop(); setTimer({ id: b.id, start: Date.now() }); }
    if (v === 'done') { const c = find(b.id); if (!c) return; if (c.type === 'habit') { const d = S.iso(new Date()); put({ ...c, log: [...new Set([...c.log, d])] }); } else { if (c.spent > 0 && c.est > 0) { const p2 = planRow(), k = .8 * cfg().k + .2 * Math.min(4, Math.max(.25, c.spent / c.est)); put({ ...p2, cfg: { ...p2.cfg, k: Math.round(k * 100) / 100 } }, false); } complete(c); const n = find(c.id); if (n.rec) put({ ...n, spent: 0 }); } }
  };
  function planView() {
    const p = planRow(), c = cfg(), today = S.iso(new Date()), first = S.addDays(today, week * 7), lo = Math.min(S.mins(c.start), 8 * 60), hi = Math.max(S.mins(c.end), 18 * 60), px = .8;
    const shown = [...S.expandBusy(p.busy, first, 7), ...(p.events || [])].map(e => ({ ...e, fixed: true }));
    const outer = Math.min(lo, ...[...shown, ...p.blocks].filter(b => b.start >= S.at(first, 0) && b.start < S.at(first, 7 * 1440)).map(b => new Date(b.start).getHours() * 60));
    const last = Math.max(hi, ...[...shown, ...p.blocks].filter(b => b.start >= S.at(first, 0) && b.start < S.at(first, 7 * 1440)).map(b => Math.min(1440, new Date(b.start).getHours() * 60 + new Date(b.start).getMinutes() + (b.end - b.start) / M)));
    const grid = el('div', { className: 'week' });
    for (let i = 0; i < 7; i++) { const d = S.addDays(first, i), box = el('div', { className: 'day' }); box.style.height = (last - outer) * px + 'px';
      for (let h = Math.ceil(outer / 60); h * 60 < last; h++) { const l = el('i', { textContent: h + ':00' }); l.style.top = (h * 60 - outer) * px + 'px'; box.append(l); }
      for (const b of [...shown, ...p.blocks]) { const a = Math.max(b.start, S.at(d, 0)), z = Math.min(b.end, S.at(d, 1440)); if (z <= a) continue; const missed = !b.fixed && b.end < Date.now() && !find(b.id)?.done;
        const e = el(b.fixed ? 'div' : 'button', { className: 'blk ' + (b.fixed ? 'fixed' : b.kind) + (missed ? ' missed' : ''), textContent: `${clock(b.start)} ${b.fixed ? b.title || 'Busy' : title(b)}${b.locked ? ' · locked' : ''}${missed ? ' · missed' : ''}` });
        e.style.top = ((a - S.at(d, 0)) / M - outer) * px + 'px'; e.style.height = Math.max(18, (z - a) / M * px - 1) + 'px'; e.title = e.textContent; if (!b.fixed) e.onclick = () => openBlock(b); box.append(e); }
      grid.append(el('section', {}, el('h2', { textContent: new Date(S.at(d, 720)).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' }) }), box)); }
    const nav = (t, f) => { const b = el('button', { type: 'button', textContent: t }); b.onclick = f; return b; };
    const missed = p.blocks.filter(b => b.end < Date.now() && find(b.id) && !find(b.id).done && b.kind === 'task').length;
    const notes = [...p.late.map(l => `${title(l)}: ${l.minutes} min will not fit before its due date.`), ...(missed ? [`${missed} past block(s) unfinished. Press Replan.`] : []), ...(!cards().some(x => x.est > 0) ? ['Nothing to plan yet. Add a task with an estimate, like “Lab report ~3h fri p1”.'] : [])];
    return [el('div', { className: 'row' }, nav('‹ Week', () => { week = Math.max(-1, week - 1); render(); }), nav('This week', () => { week = 0; render(); }), nav('Week ›', () => { week = Math.min(1, week + 1); render(); }), nav('Replan', () => { replan(true); render(); toast('Replanned'); }), nav('Add busy time', () => $('busy').showModal()), nav('Planner settings', openCfg), nav(token && Date.now() < expires ? 'Sync Google Calendar' : 'Connect Google Calendar', connect)),
      el('p', { id: 'gstat', textContent: gmsg }), ...notes.map(n => el('p', { className: 'warn', textContent: n })), grid,
      ...(p.busy.length ? [el('div', { className: 'row' }, ...p.busy.map((b, i) => nav(`${b.title} ${b.day} ${b.from}–${b.to}${b.weekly ? ' weekly' : ''} ×`, () => savePlan({ busy: p.busy.filter((_, j) => j !== i) }))))] : [])];
  }
  function matrixView() {
    const open = cards().filter(c => !c.done && ['task', 'checklist', 'amount', 'countdown'].includes(c.type)), urgent = c => !!c.date && gap(c.date, new Date()) <= 3, imp = c => (c.priority || 4) <= 2;
    const quad = (name, u, i) => el('section', {}, el('h2', { textContent: name }), ...open.filter(c => urgent(c) === u && imp(c) === i).sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map(c => { const b = el('button', { type: 'button', textContent: `${c.title}${c.date ? ' · ' + c.date : ''}${c.est ? ' · ' + c.est + ' min' : ''}` }); b.onclick = () => openEditor(c); return b; }));
    const done = cards().filter(c => c.spent > 0 && c.est > 0), total = cards().reduce((n, c) => n + (c.spent || 0), 0);
    return [el('p', { textContent: `Urgent means due within 3 days. Important means P1 or P2. Time logged: ${(total / 60).toFixed(1)} h. Estimate factor: ${cfg().k}${done.length ? '' : ' (starts adjusting once you time a task)'}.` }), el('div', { className: 'matrix' }, quad('Do now', true, true), quad('Schedule', false, true), quad('Quick or hand off', true, false), quad('Drop or later', false, false))];
  }
  function openCfg() { const c = cfg(); for (const k of ['start', 'end', 'lunchStart', 'lunchEnd', 'buffer', 'min', 'max', 'focus', 'k']) $('c-' + k).value = c[k]; for (const x of $('c-days').querySelectorAll('input')) x.checked = c.days.includes(+x.value); $('c-client').value = localStorage.getItem('w.client') || window.WALL_CONFIG.googleClientId || ''; $('cfg').returnValue = ''; $('cfg').showModal(); }
  $('cfg').onclose = () => { if ($('cfg').returnValue !== 'save') return; const n = { ...planRow().cfg }; for (const k of ['start', 'end', 'lunchStart', 'lunchEnd']) n[k] = $('c-' + k).value || S.DEFAULTS[k]; for (const k of ['buffer', 'min', 'max', 'focus', 'k']) n[k] = Math.max(0, +$('c-' + k).value || 0); n.min = Math.max(5, n.min); n.max = Math.max(n.min, n.max); n.k = n.k || 1; n.days = [...$('c-days').querySelectorAll('input:checked')].map(x => +x.value); localStorage.setItem('w.client', $('c-client').value.trim()); savePlan({ cfg: n }); };
  $('busy').onclose = () => { if ($('busy').returnValue !== 'save') return; const b = { title: $('y-title').value.trim() || 'Busy', day: $('y-day').value, from: $('y-from').value, to: $('y-to').value, weekly: $('y-weekly').checked }; if (!b.day || !(b.to > b.from)) return toast('Pick a date, and an end time after the start.'); savePlan({ busy: [...planRow().busy, b] }); };
  /* Google Calendar: browser token flow, primary calendar */
  let gmsg = 'Google Calendar not connected.';
  const say = m => { gmsg = m; const e = $('gstat'); if (e) e.textContent = m; };
  const loadGis = () => new Promise((ok, no) => { if (window.google?.accounts) return ok(); document.head.append(el('script', { src: 'https://accounts.google.com/gsi/client', onload: ok, onerror: no })); });
  const clientId = () => localStorage.getItem('w.client') || window.WALL_CONFIG.googleClientId;
  async function connect() {
    if (token && Date.now() < expires) return gsync();
    if (!clientId()) return say('Add your Google OAuth client ID in Planner settings (see README).');
    try { await loadGis(); google.accounts.oauth2.initTokenClient({ client_id: clientId(), scope: 'https://www.googleapis.com/auth/calendar.events', callback: r => { if (r.error) return say('Google sign-in failed: ' + r.error); token = r.access_token; expires = Date.now() + (r.expires_in - 60) * 1000; gsync(); }, error_callback: () => say('Google sign-in window was closed or blocked.') }).requestAccessToken(); }
    catch { say('Google sign-in could not load here. It works on your hosted site.'); }
  }
  const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  async function g(url, method = 'GET', body) { const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); if (r.status === 401) { token = null; throw new Error('Sign-in expired. Press Connect again.'); } if (!r.ok && !(method === 'DELETE' && [404, 410].includes(r.status))) throw new Error('Google returned ' + r.status); return method === 'DELETE' ? null : r.json(); }
  async function gsync() {
    if (!token || Date.now() >= expires) return;
    if (working) { queued = true; return; } working = true; say('Syncing with Google Calendar…');
    try {
      const from = new Date(S.at(S.iso(new Date()), 0)), q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: new Date(+from + cfg().horizon * 864e5).toISOString(), singleEvents: 'true', maxResults: '2500' });
      let items = [], page; do { if (page) q.set('pageToken', page); const r = await g(API + '?' + q); items.push(...r.items); page = r.nextPageToken; } while (page);
      const time = x => x.dateTime ? Date.parse(x.dateTime) : S.at(x.date, 0);
      const mine = [], other = [];
      for (const e of items) { if (e.status === 'cancelled') continue; const w = e.extendedProperties?.private; if (w?.wall) mine.push({ gid: e.id, id: w.card, ws: +w.ws, we: +w.we, kind: w.kind, start: time(e.start), end: time(e.end), summary: e.summary }); else if (e.transparency !== 'transparent' && !e.attendees?.some(a => a.self && a.responseStatus === 'declined')) other.push({ title: e.summary || 'Busy', start: time(e.start), end: time(e.end) }); }
      // events live in the synced plan row, so every device plans around the same calendar
      if (JSON.stringify(planRow().events) !== JSON.stringify(other)) put({ ...planRow(), events: other }, false);
      // a wall event moved inside Google becomes a locked block at its new time
      const moved = mine.filter(e => (e.start !== e.ws || e.end !== e.we) && e.end > Date.now());
      if (moved.length) { const p = planRow(), was = (x, m) => x.id === m.id && x.start === m.ws; put({ ...p, locked: [...p.locked.filter(x => !moved.some(m => was(x, m))), ...moved.map(m => ({ id: m.id, start: m.start, end: m.end, kind: m.kind }))], blocks: p.blocks.filter(x => !moved.some(m => was(x, m))) }, false); }
      replan(false);
      const want = new Map(planRow().blocks.filter(b => b.end > Date.now()).map(b => [`${b.id}|${b.start}|${b.end}`, b]));
      const body = b => ({ summary: title(b), start: { dateTime: new Date(b.start).toISOString() }, end: { dateTime: new Date(b.end).toISOString() }, extendedProperties: { private: { wall: '1', card: b.id, kind: b.kind || 'task', ws: String(b.start), we: String(b.end) } } });
      for (const e of mine) { if (e.end <= Date.now()) continue; const key = `${e.id}|${e.start}|${e.end}`, b = want.get(key); if (!b) { if (planRow().sig) await g(`${API}/${e.gid}`, 'DELETE'); continue; } want.delete(key); if (e.summary !== title(b) || e.ws !== e.start || e.we !== e.end) await g(`${API}/${e.gid}`, 'PATCH', body(b)); }
      for (const b of want.values()) await g(API, 'POST', body(b));
      say('Google Calendar synced at ' + clock(Date.now()));
    } catch (e) { say('Calendar sync failed. ' + e.message); }
    finally { working = false; render(); if (queued) { queued = false; gsync(); } }
  }
  let pending, lastSig = planRow().sig;
  window.afterRender = () => {
    for (const b of $('views').children) b.ariaPressed = String(b.dataset.view === view);
    $('board').hidden = view !== 'board'; $('areas').parentElement.hidden = view !== 'board'; $('planner').hidden = view === 'board';
    if (view !== 'board') $('planner').replaceChildren(...(view === 'plan' ? planView() : matrixView()));
    clearTimeout(pending); pending = setTimeout(() => { if (busyUI()) return; const changed = replan(false); if (planRow().sig !== lastSig) { lastSig = planRow().sig; gsync(); } if (changed) render(); }, 500);
  };
  for (const b of $('views').children) b.onclick = () => { view = b.dataset.view; render(); };
  // refresh Google events when you come back to the tab; replans only if they differ
  addEventListener('focus', gsync);
  window.startTimer = id => { if (timer) stop(); setTimer({ id, start: Date.now() }); };
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.WALL_CONFIG.preview) navigator.serviceWorker.register('sw.js').catch(() => {});
  tick(); render();
})();
