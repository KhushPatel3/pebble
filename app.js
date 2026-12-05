const { iso, plus, gap, classify, merge } = Logic;
const $ = id => document.getElementById(id);
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const AREAS = ['Home', 'Work', 'Family', 'Money', 'Me'], TYPES = ['task', 'checklist', 'countdown', 'habit', 'amount', 'note', 'palette', 'photo', 'link'];
const COLS = ['Today', 'This week', 'Later', 'Ideas', 'Someday', 'Weekend'];
const PRESETS = [['Cotton candy', 'cdb4db-ffc8dd-ffafcc-bde0fe-a2d2ff'], ['Sandy beach', '264653-2a9d8f-e9c46a-f4a261-e76f51'], ['Olive garden', 'ccd5ae-e9edc9-fefae0-faedcd-d4a373'], ['Ocean sunset', '8ecae6-219ebc-023047-ffb703-fb8500'], ['Rainbow pastel', 'ffadad-ffd6a5-fdffb6-caffbf-a0c4ff']];
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const uid = () => crypto.randomUUID();
let owner = read('w.owner', ''), rows = read('w.rows', null), area = 'All', editing = null, user = null;
rows = (rows || []).filter(r => !r.example); // drops the starter cards from earlier versions
const FIELDS = { task: ['date', 'body'], checklist: ['items', 'date'], countdown: ['date', 'body'], habit: ['body'], amount: ['amount', 'date', 'body'], note: ['body'], palette: ['colours', 'body'], photo: ['body'], link: ['url', 'body'] };
let dragging = false, sorters = [];
let settings = () => rows.find(r => r.id === 'settings' && !r.gone) || { id: 'settings', kind: 'settings', mode: 'system', palette: PRESETS[4][1], custom: [], cols: [], updated: 0 };
const persist = () => { try { localStorage.setItem('w.rows', JSON.stringify(rows)); localStorage.setItem('w.owner', JSON.stringify(owner)); } catch { toast('Browser storage is full. Export a backup.'); } };
function put(r, draw = true) { const old = rows.find(x => x.id === r.id); const n = { ...r, updated: Math.max(Date.now(), (old?.updated || 0) + 1) }; rows = [...rows.filter(x => x.id !== r.id), n]; persist(); if (draw) render(); later(); }
const find = id => rows.find(r => r.id === id && !r.gone);
const upd = (id, fn) => { const c = find(id); if (c) put(fn(c)); };
function inline(tag, text, cls, save) {
  const e = el(tag, { textContent: text, className: 'edit ' + cls, contentEditable: 'true', spellcheck: false });
  e.onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); e.blur(); } if (k.key === 'Escape') { e.textContent = text; e.blur(); } };
  e.onblur = () => { const v = e.textContent.trim(); if (!v || v === text) { e.textContent = text; return; } save(v); setTimeout(() => { if (!busyUI()) render(); }, 200); };
  return e;
}
const busyUI = () => dragging || document.querySelector('dialog[open]') || document.activeElement?.isContentEditable;
const setS = p => put({ ...settings(), ...p });
let tt; function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 4000); }
const columns = () => [...COLS, ...settings().cols];
const ink = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2] > .179 ? '#000000' : '#ffffff'; };
function cardView(c) {
  const colour = '#' + settings().palette.split('-')[Math.max(0, AREAS.indexOf(c.area)) % settings().palette.split('-').length];
  const a = el('article', { className: 'card', tabIndex: 0 }); a.dataset.id = c.id; a.style.setProperty('--c', colour); a.style.setProperty('--ink', ink(colour));
  const has = f => FIELDS[c.type]?.includes(f);
  a.onclick = e => { if (!e.target.closest('input,button,a,.edit') && find(c.id)) openEditor(find(c.id)); };
  a.onkeydown = e => { if (e.key === 'Enter' && e.target === a) { e.preventDefault(); openEditor(find(c.id)); } };
  a.append(el('div', { className: 'meta' }, el('span', { textContent: `${c.area} · ${c.type}` })));
  if (c.type === 'photo' && c.img?.startsWith('data:image/')) a.append(el('img', { src: c.img, alt: c.title, draggable: false }));
  const title = inline('h3', c.title, c.type === 'task' && c.done ? 'done' : '', v => { const n = find(c.id); if (n) put({ ...n, title: v }, false); });
  if (c.type === 'task') { const x = el('input', { type: 'checkbox', checked: !!c.done, ariaLabel: 'Done: ' + c.title }); x.onchange = () => upd(c.id, n => ({ ...n, done: x.checked })); a.append(el('div', { className: 'row' }, x, title)); }
  else a.append(title);
  if (has('body') && c.body) a.append(el('p', { textContent: c.body }));
  if (c.type === 'countdown') { if (c.date) { const n = gap(c.date, new Date()); a.append(el('div', { className: 'big', textContent: Math.abs(n) }), el('div', { textContent: n < 0 ? 'days ago' : 'days to go' })); } else a.append(el('div', { textContent: 'Click the card to set a date' })); }
  if (c.type === 'amount') a.append(el('div', { className: 'big', textContent: c.amount || '—' }));
  if (has('items') && c.items.length) { const done = c.items.filter(i => i.d).length, fill = el('i'); fill.style.width = 100 * done / c.items.length + '%'; a.append(el('div', { textContent: `${done}/${c.items.length} done` }), el('div', { className: 'bar' }, fill));
    c.items.forEach((it, k) => { const set = (p, draw) => { const n = find(c.id); if (n) put({ ...n, items: n.items.map((y, j) => j === k ? { ...y, ...p } : y) }, draw); };
      const x = el('input', { type: 'checkbox', checked: it.d, ariaLabel: 'Done: ' + it.t }); x.onchange = () => set({ d: x.checked }); a.append(el('div', { className: 'check row' }, x, inline('span', it.t, it.d ? 'done' : '', v => set({ t: v }, false)))); }); }
  if (c.type === 'habit') { const now = new Date(), y = now.getFullYear(), m = now.getMonth(), len = new Date(y, m + 1, 0).getDate(), set = new Set(c.log); let i = set.has(iso(now)) ? 0 : 1, s = 0; while (set.has(iso(plus(now, -i)))) { s++; i++; }
    const cal = el('div', { className: 'cal' }); [...'MTWTFSS'].forEach(d => cal.append(el('small', { textContent: d }))); for (let k = (new Date(y, m, 1).getDay() + 6) % 7; k--;) cal.append(el('span'));
    for (let d = 1; d <= len; d++) { const day = iso(new Date(y, m, d)), b = el('button', { type: 'button', textContent: d, ariaPressed: String(set.has(day)), disabled: day > iso(now) }); b.onclick = () => upd(c.id, n => ({ ...n, log: n.log.includes(day) ? n.log.filter(x => x !== day) : [...n.log, day] })); cal.append(b); }
    a.append(el('div', { className: 'big', textContent: s }), el('div', { textContent: 'day streak' }), cal); }
  if (has('colours') && c.colours?.length) a.append(el('div', { className: 'sw' }, ...c.colours.filter(h => /^#[0-9a-f]{6}$/i.test(h)).map(h => { const s = el('span', { title: h }); s.style.background = h; return s; })));
  if (has('url') && /^https?:\/\//i.test(c.url)) a.append(el('a', { href: c.url, target: '_blank', rel: 'noopener', textContent: c.url }));
  if (has('date') && c.date) a.append(el('small', { textContent: new Date(c.date + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' }) }));
  return a;
}
const dark = matchMedia('(prefers-color-scheme:dark)');
function drop(e) {
  dragging = false; const c = find(e.item.dataset.id); if (!c) return render();
  const o = n => n && find(n.dataset.id)?.order, p = o(e.item.previousElementSibling), q = o(e.item.nextElementSibling);
  const order = p != null && q != null ? (p + q) / 2 : p != null ? p + 1 : q != null ? q - 1 : c.order;
  setTimeout(() => put({ ...c, column: e.to.dataset.column, order }), 0);
}
function render() {
  const s = settings(); document.documentElement.dataset.theme = s.mode === 'system' ? (dark.matches ? 'dark' : 'light') : s.mode;
  for (const b of $('modes').children) b.ariaPressed = String(b.dataset.mode === s.mode);
  $('areas').replaceChildren(...['All', ...AREAS].map(n => { const b = el('button', { textContent: n, ariaPressed: String(area === n) }); b.onclick = () => { area = n; render(); }; return b; }));
  const cards = rows.filter(r => !r.gone && !r.kind && (area === 'All' || r.area === area)).sort((a, b) => a.order - b.order);
  sorters.forEach(x => x.destroy()); sorters = [];
  $('board').replaceChildren(...columns().map(name => { const list = cards.filter(c => c.column === name); const body = el('div', { className: 'list' }, ...list.map(cardView)); body.dataset.column = name;
    if (window.Sortable) sorters.push(Sortable.create(body, { group: 'wall', animation: 150, delay: 180, delayOnTouchOnly: true, filter: 'input,button,a,.edit', preventOnFilter: false, forceFallback: true, fallbackOnBody: true, fallbackTolerance: 5, scroll: $('board'), forceAutoScrollFallback: true, bubbleScroll: true, onStart: () => dragging = true, onEnd: drop }));
    return el('section', { className: 'col' }, el('h2', {}, el('span', { textContent: name }), el('span', { textContent: list.length })), body); }));
  $('pals').replaceChildren(...[...PRESETS, ...s.custom].map(([name, p]) => { const b = el('button', { type: 'button', ariaPressed: String(s.palette === p) }, el('div', { className: 'sw' }, ...p.split('-').map(h => { const x = el('span'); x.style.background = '#' + h; return x; })), el('span', { textContent: name })); b.onclick = () => setS({ palette: p }); return b; }));
}
function add(c, why) { put({ ...c, id: uid(), order: -Date.now() }); if (area !== 'All' && area !== c.area) { area = 'All'; render(); } toast(`Added as ${c.type} (${why}) to ${c.column}, ${c.area}. Click the card to change it.`); }
$('drop').onsubmit = e => { e.preventDefault(); if (!$('in').value.trim()) return; const c = classify($('in').value); add(c, c.why); $('in').value = ''; };
$('in').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('drop').requestSubmit(); } };
$('photo').onclick = () => $('file').click();
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const im = await createImageBitmap(f); let w = 1200, url; do { const k = Math.min(1, w / Math.max(im.width, im.height)), cv = el('canvas', { width: im.width * k, height: im.height * k }); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); url = cv.toDataURL('image/jpeg', .76); w *= .8; } while (url.length > 180000); add({ ...classify($('in').value || 'Photo'), type: 'photo', img: url }, 'image file'); $('in').value = ''; } catch { toast('That image could not be read. Try a JPEG or PNG.'); } };
$('expand').onclick = () => $('expand').ariaPressed = String(document.body.classList.toggle('wide'));
$('menu').onclick = () => $('settings').showModal();
for (const b of $('modes').children) b.onclick = () => setS({ mode: b.dataset.mode });
dark.addEventListener('change', render);
$('cooladd').onclick = () => { const m = $('coolurl').value.match(/coolors\.co\/(?:palette\/)?((?:[0-9a-f]{6}-){2,9}[0-9a-f]{6})/i); if (!m) return toast('Paste a link like coolors.co/palette/aabbcc-ddeeff-112233'); setS({ palette: m[1], custom: [...settings().custom, ['Imported ' + (settings().custom.length + 1), m[1]]] }); $('coolurl').value = ''; };
$('coladd').onclick = () => { const n = $('colname').value.trim(); if (!n || columns().includes(n)) return toast('Enter a new column name.'); setS({ cols: [...settings().cols, n] }); $('colname').value = ''; };
function fields() { const t = $('e-type').value; for (const l of $('ed').querySelectorAll('[data-f]')) l.hidden = !FIELDS[t].includes(l.dataset.f); $('datelabel').textContent = t === 'countdown' ? 'Counting down to' : 'Due date'; $('e-date').required = t === 'countdown'; }
$('e-type').onchange = fields;
function openEditor(c) { editing = c.id; for (const [id, list] of [['e-type', TYPES.filter(t => t !== 'photo' || c.img)], ['e-area', AREAS], ['e-column', columns()]]) $(id).replaceChildren(...list.map(v => el('option', { textContent: v }))); for (const k of ['title', 'body', 'type', 'area', 'column', 'date', 'amount', 'url']) $('e-' + k).value = c[k] || ''; $('e-items').value = c.items.map(i => (i.d ? '[x] ' : '') + i.t).join('\n'); $('e-colours').value = (c.colours || []).join(' '); fields(); $('editor').returnValue = ''; $('editor').showModal(); }
$('editor').onclose = () => { const c = find(editing), v = $('editor').returnValue; if (!c) return; if (v === 'delete') return put({ id: c.id, gone: true, updated: c.updated }); if (v !== 'save') return render(); const n = { ...c, type: $('e-type').value };
  // only the fields this type shows are written, so switching type never wipes hidden data
  for (const k of ['title', 'area', 'column', ...FIELDS[n.type].filter(f => f !== 'items' && f !== 'colours')]) n[k] = $('e-' + k).value;
  if (FIELDS[n.type].includes('items')) n.items = $('e-items').value.split('\n').filter(x => x.trim()).map(x => ({ d: /^\[x\]/i.test(x), t: x.replace(/^\[[ x]?\]\s*/i, '') }));
  if (FIELDS[n.type].includes('colours')) { const t = $('e-colours').value, m = t.match(/coolors\.co\/(?:palette\/)?((?:[0-9a-f]{6}-){2,9}[0-9a-f]{6})/i); n.colours = m ? m[1].split('-').map(h => '#' + h) : t.match(/#[0-9a-f]{6}\b/gi) || []; }
  put(n); };
$('export').onclick = () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(rows)], { type: 'application/json' })), download: 'wall-backup.json' }); a.click(); };
$('import').onclick = () => $('imp').click();
$('imp').onchange = async e => { try { const list = JSON.parse(await e.target.files[0].text()); let n = 0; for (const r of list) { if (typeof r.id !== 'string' || r.gone) continue; if (r.kind === 'settings') { put(r); continue; }
  // cards from the earlier Claude version use board/due instead of area/column/date
  const old = r.board ? classify(r.title || 'Untitled') : null;
  const c = old ? { ...old, id: r.id, order: n, title: r.title, body: r.body || '', items: r.items || [], log: r.log || [], date: r.due || '', img: r.img, type: { list: 'checklist', count: 'countdown', post: 'note', habit: 'habit', photo: 'photo', link: 'link' }[r.type] || (r.items?.length ? 'checklist' : 'note'), url: r.type === 'link' ? r.body : '' } : r;
  if (Array.isArray(c.items) && Array.isArray(c.log)) { put(c); n++; } } toast(`Imported ${n} cards.`); } catch { toast('That file is not a wall backup.'); } e.target.value = ''; };
/* sync: local first; push rows changed here, then pull and merge by `updated` */
const cfg = window.WALL_CONFIG, sb = cfg.url && cfg.key && window.supabase ? supabase.createClient(cfg.url, cfg.key) : null;
let timer, busy = false, again = false, sent = new Map();
const later = () => { clearTimeout(timer); timer = setTimeout(sync, 800); };
const status = m => $('sync').textContent = m;
async function pull() { const all = []; for (let i = 0; ; i += 500) { const { data, error } = await sb.from('wall_cards').select('data').order('id').range(i, i + 499); if (error) throw error; all.push(...data.map(x => x.data)); if (data.length < 500) return all; } }
async function sync() {
  if (!sb || !user) return; if (busy) { again = true; return; } busy = true;
  const who = user.id;
  try { const remote = await pull(); if (user?.id !== who) return;
    rows = merge(rows, remote.filter(r => !r.example)); const there = new Map(remote.map(r => [r.id, r.updated]));
    const out = rows.filter(r => !(there.get(r.id) >= r.updated));
    for (let i = 0; i < out.length; i += 20) { const { error } = await sb.from('wall_cards').upsert(out.slice(i, i + 20).map(r => ({ user_id: who, id: r.id, data: r, updated: r.updated })), { onConflict: 'user_id,id' }); if (error) throw error; }
    persist(); if (!busyUI()) render(); status(`Synced as ${user.email} at ${new Date().toLocaleTimeString()}`);
  } catch (e) { status('Sync failed, changes are kept on this device. ' + e.message); }
  finally { busy = false; if (again) { again = false; later(); } }
}
if (!sb) { status('Sync is off. Add your Supabase URL and key to config.js (see README).'); $('auth').hidden = true; }
else { status('Sign in to sync.');
  sb.auth.onAuthStateChange((_, session) => { user = session?.user || null; $('signout').hidden = !user; $('signin').hidden = $('email').hidden = !!user;
    if (user) { if (owner && owner !== user.id) rows = []; owner = user.id; persist(); setTimeout(sync, 0); } else status('Sign in to sync.'); });
  $('signin').onclick = async () => { const { error } = await sb.auth.signInWithOtp({ email: $('email').value, options: { emailRedirectTo: location.origin + location.pathname } }); status(error ? error.message : 'Check your email for the sign-in link.'); };
  $('signout').onclick = async () => { await sync(); await sb.auth.signOut(); rows = []; owner = ''; persist(); render(); };
  setInterval(sync, 20000); addEventListener('focus', sync); addEventListener('online', sync); }
addEventListener('storage', e => { if (e.key === 'w.rows') { rows = read('w.rows', rows); render(); } });
persist(); render();
