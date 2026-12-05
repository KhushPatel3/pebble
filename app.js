const { iso, plus, gap, parseMoney, parseCapture, classify, migrateRow, merge } = Logic;
const $ = id => document.getElementById(id);
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };

const BASE_AREAS = ['Home', 'Work', 'Family', 'Money', 'Me'];
const TYPES = ['task', 'project', 'checklist', 'habit', 'note', 'countdown', 'amount', 'palette', 'photo', 'link'];
const COLS = ['Inbox', 'Today', 'This week', 'Later', 'Ideas', 'Someday', 'Weekend'];
const VIEWS = [['today', 'Today'], ['board', 'Tasks'], ['calendar', 'Calendar'], ['money', 'Money'], ['notebook', 'Notebook']];
const PRESETS = [
  ['Cotton candy', 'cdb4db-ffc8dd-ffafcc-bde0fe-a2d2ff'],
  ['Sandy beach', '264653-2a9d8f-e9c46a-f4a261-e76f51'],
  ['Olive garden', 'ccd5ae-e9edc9-fefae0-faedcd-d4a373'],
  ['Ocean sunset', '8ecae6-219ebc-023047-ffb703-fb8500'],
  ['Rainbow pastel', 'ffadad-ffd6a5-fdffb6-caffbf-a0c4ff']
];

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const uid = () => crypto.randomUUID();

let owner = read('w.owner', '');
let rows = read('w.rows', null);
let area = 'All';
let priFilter = 'all';
let lblFilter = 'all';
let showArchived = false;
let view = read('w.view', 'today');
let query = '';
let selectedDate = iso(new Date());
let calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let activeNoteId = null;
let editing = null;
let user = null;
let ignoredTokens = new Set();
let undoStack = [];
let draggedId = null;

// Focus timer state (25:00 Pomodoro)
let timerSec = 25 * 60, timerRunning = false, timerIv = null;

const first = !rows;
if (first) {
  rows = [
    'Morning stretch 7:30 am today p2 ~15m',
    'Buy milk tomorrow #home',
    'Groceries: 2x oat milk, tomatoes, bread',
    'Morning walk daily !habit',
    'Exam on 14 dec p1',
    'Car insurance $78.50',
    'Salary +$3400',
    'Paint ideas https://coolors.co/palette/ccd5ae-e9edc9-fefae0-faedcd-d4a373',
    'Learn to sail someday'
  ].map((t, i) => ({ ...classify(t), id: 'example-' + i, updated: 1, order: i * 100, example: true }));
} else {
  rows = rows.map(migrateRow);
}

let settings = () => rows.find(r => r.id === 'settings' && !r.gone) || {
  id: 'settings',
  kind: 'settings',
  title: 'Pebble',
  mode: matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light',
  cardStyle: 'soft',
  name: '',
  waterGoal: 8,
  palette: PRESETS[4][1],
  custom: [],
  cols: [],
  updated: 0
};

const persist = () => {
  try {
    localStorage.setItem('w.rows', JSON.stringify(rows));
    localStorage.setItem('w.owner', JSON.stringify(owner));
    localStorage.setItem('w.view', JSON.stringify(view));
  } catch {
    toast('Browser storage is full. Export a backup.');
  }
};

function pushUndo() {
  undoStack.push(JSON.stringify(rows));
  if (undoStack.length > 25) undoStack.shift();
}

function undo() {
  if (!undoStack.length) return toast('Nothing to undo.');
  rows = JSON.parse(undoStack.pop());
  persist();
  render();
  later();
  toast('Undid last change.');
}

function put(r, recordUndo = true) {
  if (recordUndo && r.id !== 'settings') pushUndo();
  const old = rows.find(x => x.id === r.id);
  const n = migrateRow({ ...r, updated: Math.max(Date.now(), (old?.updated || 0) + 1) });
  delete n.example;
  rows = [...rows.filter(x => x.id !== r.id), n];
  persist();
  render();
  later();
}

const setS = p => put({ ...settings(), ...p }, false);

function getDayLog(d) {
  return rows.find(r => r.id === 'day:' + d && !r.gone) || {
    id: 'day:' + d, kind: 'daylog', date: d, water: 0, mood: '', energy: '', note: '', highlight: '', updated: 0
  };
}
const setDayLog = (d, patch) => put({ ...getDayLog(d), ...patch }, false);

let tt;
function toast(m, withUndo = false) {
  const t = $('toast');
  t.replaceChildren(el('span', { textContent: m }));
  if (withUndo && undoStack.length) {
    t.append(el('button', { type: 'button', textContent: 'Undo', onclick: undo }));
  }
  t.hidden = false;
  clearTimeout(tt);
  tt = setTimeout(() => t.hidden = true, 4500);
}

const columns = () => [...COLS, ...settings().cols];
const allAreas = () => {
  const extra = [...new Set(rows.filter(r => !r.gone && !r.kind && r.area).map(r => r.area))];
  return [...new Set([...BASE_AREAS, ...extra])];
};
const areaColour = a => {
  const pal = settings().palette.split('-');
  const idx = allAreas().indexOf(a);
  return '#' + pal[Math.max(0, idx) % pal.length];
};
const ink = h => {
  const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * v[0] + .7152 * v[1] + .0722 * v[2] > .179 ? '#000000' : '#ffffff';
};

const visibleCards = () => {
  const q = query.trim().toLowerCase();
  return rows
    .filter(r => !r.gone && !r.kind)
    .filter(r => showArchived ? !!r.archived : !r.archived)
    .filter(r => area === 'All' || r.area === area)
    .filter(r => priFilter === 'all' || String(r.priority || 4) === priFilter)
    .filter(r => lblFilter === 'all' || (r.labels || []).includes(lblFilter))
    .filter(r => !q || `${r.title} ${r.body || ''} ${r.area} ${(r.labels || []).join(' ')} ${(r.items || []).map(i => i.t).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => (!!b.pinned - !!a.pinned) || (a.order - b.order));
};

function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ap}`;
}

function cardView(c) {
  const colour = areaColour(c.area);
  const a = el('article', { className: 'card', draggable: true });
  a.dataset.id = c.id;
  a.style.setProperty('--c', colour);
  a.style.setProperty('--ink', ink(colour));

  a.ondragstart = e => {
    draggedId = c.id;
    a.classList.add('dragging');
    e.dataTransfer.setData('text/plain', c.id);
    e.dataTransfer.effectAllowed = 'move';
  };
  a.ondragend = () => {
    draggedId = null;
    a.classList.remove('dragging');
    document.querySelectorAll('.col.drag-over').forEach(x => x.classList.remove('drag-over'));
  };

  const pinBtn = el('button', { textContent: c.pinned ? 'Pinned' : 'Pin', title: 'Pin to top' });
  pinBtn.onclick = () => put({ ...c, pinned: !c.pinned });
  const edit = el('button', { textContent: 'Edit' });
  edit.onclick = () => openEditor(c);
  const archBtn = c.archived
    ? el('button', { textContent: 'Restore', onclick: () => { put({ ...c, archived: false }); toast('Restored.', true); } })
    : null;

  a.append(el('div', { className: 'meta' },
    el('span', { textContent: `${c.area} · ${c.type}${c.example ? ' · example' : ''}` }),
    el('div', { className: 'meta-actions' }, archBtn, pinBtn, edit)
  ));

  if (c.img?.startsWith('data:image/')) a.append(el('img', { src: c.img, alt: c.title }));

  // Inline title editing
  const makeTitleEl = () => {
    const h = el('h3', { textContent: c.title, className: c.done ? 'done' : '', title: 'Click to edit title' });
    h.onclick = e => {
      e.stopPropagation();
      const inp = el('input', { className: 'inline-title-edit', value: c.title });
      const commit = () => {
        const val = inp.value.trim();
        if (val && val !== c.title) put({ ...c, title: val });
        else render();
      };
      inp.onkeydown = ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
        else if (ev.key === 'Escape') render();
      };
      inp.onblur = commit;
      h.replaceWith(inp);
      inp.focus();
      inp.select();
    };
    return h;
  };

  if (c.type === 'task') {
    const x = el('input', { type: 'checkbox', checked: !!c.done });
    x.onchange = () => { put({ ...c, done: x.checked }); if (x.checked) toast('Completed!', true); };
    a.append(el('div', { className: 'row', style: 'flex-wrap:nowrap;align-items:center' }, x, makeTitleEl()));
  } else {
    a.append(makeTitleEl());
  }

  // Attribute tags row (Priority, Time, Estimate, Repeat, Labels)
  const hasTags = (c.priority && c.priority < 4) || c.startTime || c.estimateMin || c.repeat || (c.labels && c.labels.length);
  if (hasTags) {
    const tags = el('div', { className: 'card-tags' });
    if (c.priority && c.priority < 4) tags.append(el('span', { className: `pri-badge pri-${c.priority}`, textContent: `P${c.priority}` }));
    if (c.startTime) tags.append(el('span', { className: 'time-tag', textContent: fmtTime(c.startTime) }));
    if (c.estimateMin) tags.append(el('span', { className: 'badge', textContent: `~${c.estimateMin}m` }));
    if (c.repeat) tags.append(el('span', { className: 'badge', textContent: `↻ ${c.repeat}` }));
    (c.labels || []).forEach(l => tags.append(el('span', { className: 'badge', textContent: `@${l}` })));
    a.append(tags);
  }

  if (c.body) a.append(el('p', { textContent: c.body }));

  const dStr = c.dueDate || c.date;
  if (c.type === 'countdown' && dStr) {
    const n = gap(dStr, new Date());
    a.append(el('div', { className: 'big', textContent: Math.abs(n) }), el('div', { className: 'small', textContent: n < 0 ? 'days ago' : 'days to go' }));
  }

  if (c.type === 'amount') {
    const prefix = c.flow === 'in' ? '+' : '';
    a.append(el('div', { className: 'big', textContent: prefix + c.amount }));
  }

  if (c.items?.length) {
    const done = c.items.filter(i => i.d).length;
    const fill = el('i');
    fill.style.width = (100 * done / c.items.length) + '%';
    const resetBtn = el('button', { textContent: 'Reset', className: 'qty-btn' });
    resetBtn.onclick = () => put({ ...c, items: c.items.map(y => ({ ...y, d: false })) });
    a.append(
      el('div', { className: 'row', style: 'justify-content:space-between' },
        el('span', { className: 'small', textContent: `${done}/${c.items.length} done` }),
        done > 0 ? resetBtn : null
      ),
      el('div', { className: 'bar' }, fill)
    );
    c.items.forEach((it, k) => {
      const x = el('input', { type: 'checkbox', checked: it.d });
      x.onchange = () => put({ ...c, items: c.items.map((y, j) => j === k ? { ...y, d: x.checked } : y) });
      const q = it.qty || 1;
      const minus = el('button', { textContent: '-', className: 'qty-btn' });
      const plusB = el('button', { textContent: '+', className: 'qty-btn' });
      minus.onclick = e => { e.preventDefault(); put({ ...c, items: c.items.map((y, j) => j === k ? { ...y, qty: Math.max(1, (y.qty || 1) - 1) } : y) }); };
      plusB.onclick = e => { e.preventDefault(); put({ ...c, items: c.items.map((y, j) => j === k ? { ...y, qty: (y.qty || 1) + 1 } : y) }); };
      a.append(el('div', { className: 'check' },
        x,
        el('span', { textContent: it.t, className: it.d ? 'done' : '', style: 'flex:1' }),
        el('span', { className: 'qty-wrap' }, minus, el('span', { textContent: String(q) }), plusB)
      ));
    });
  }

  if (c.type === 'habit') {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth(), len = new Date(y, m + 1, 0).getDate(), set = new Set(c.log);
    let i = set.has(iso(now)) ? 0 : 1, s = 0;
    while (set.has(iso(plus(now, -i)))) { s++; i++; }
    const cal = el('div', { className: 'cal' });
    [...'MTWTFSS'].forEach(d => cal.append(el('small', { textContent: d })));
    for (let k = (new Date(y, m, 1).getDay() + 6) % 7; k--;) cal.append(el('span'));
    for (let d = 1; d <= len; d++) {
      const day = iso(new Date(y, m, d));
      const b = el('button', { textContent: d, ariaPressed: String(set.has(day)), disabled: day > iso(now) });
      b.onclick = () => put({ ...c, log: set.has(day) ? c.log.filter(x => x !== day) : [...c.log, day] });
      cal.append(b);
    }
    a.append(el('div', { className: 'big', textContent: s }), el('div', { className: 'small', textContent: 'day streak' }), cal);
  }

  if (c.colours?.length) {
    a.append(el('div', { className: 'sw' }, ...c.colours.filter(h => /^#[0-9a-f]{6}$/i.test(h)).map(h => { const s = el('span', { title: h }); s.style.background = h; return s; })));
  }
  if (/^https?:\/\//i.test(c.url)) a.append(el('a', { href: c.url, target: '_blank', rel: 'noopener', textContent: c.url }));

  // Inline clickable Date Picker
  const dateBtn = el('button', {
    type: 'button',
    className: 'date-trigger',
    textContent: dStr ? new Date(dStr + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' }) : '+ Set date',
    title: 'Click to pick date'
  });
  dateBtn.onclick = e => {
    e.stopPropagation();
    const dp = el('input', { type: 'date', value: dStr || '' });
    dp.onchange = () => put({ ...c, dueDate: dp.value, date: dp.value });
    dp.onblur = () => { if (dp.value === (dStr || '')) render(); };
    dateBtn.replaceWith(dp);
    if (dp.showPicker) { try { dp.showPicker(); } catch { dp.focus(); } } else dp.focus();
  };
  a.append(dateBtn);

  return a;
}

/* ---------------- TODAY FOCUS BENTO VIEW ---------------- */
function zenSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 100 100');
  s.setAttribute('class', 'zen-art');
  s.setAttribute('aria-hidden', 'true');
  [
    { cx: 50, cy: 78, rx: 32, ry: 12, fill: '#d6cfc2' },
    { cx: 50, cy: 57, rx: 24, ry: 10, fill: '#b8a898' },
    { cx: 50, cy: 39, rx: 17, ry: 8, fill: '#8e9b87' },
    { cx: 50, cy: 24, rx: 11, ry: 6, fill: '#2c2b29' }
  ].forEach(st => {
    const e = document.createElementNS(ns, 'ellipse');
    for (const k in st) e.setAttribute(k, st[k]);
    s.appendChild(e);
  });
  return s;
}

function renderToday() {
  const s = settings();
  const cards = visibleCards();
  const todayIso = iso(new Date());
  const dayLog = getDayLog(selectedDate);

  const sched = cards
    .filter(c => (c.type === 'task' || c.type === 'countdown') && (c.dueDate || c.date) === selectedDate)
    .sort((a, b) => (a.startTime || a.time || '99:99').localeCompare(b.startTime || b.time || '99:99'));

  const reminders = cards.filter(c => c.type === 'task' && !(c.dueDate || c.date) && (c.column === 'Today' || c.pinned));
  const habits = cards.filter(c => c.type === 'habit');
  const checklists = cards.filter(c => c.type === 'checklist' && (c.column === 'Today' || c.pinned || (c.dueDate || c.date) === selectedDate));
  const comingUp = cards
    .filter(c => (c.dueDate || c.date) && (c.dueDate || c.date) > selectedDate && gap(c.dueDate || c.date, new Date(selectedDate + 'T12:00')) <= 7)
    .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));

  const schedDone = sched.filter(c => c.done).length;
  const remDone = reminders.filter(c => c.done).length;
  const habDone = habits.filter(h => h.log.includes(selectedDate)).length;
  const chkTotal = checklists.reduce((acc, c) => acc + c.items.length, 0);
  const chkDone = checklists.reduce((acc, c) => acc + c.items.filter(i => i.d).length, 0);

  const totalUnits = sched.length + reminders.length + habits.length + chkTotal;
  const doneUnits = schedDone + remDone + habDone + chkDone;
  const pct = totalUnits ? Math.round((doneUnits / totalUnits) * 100) : 0;

  const hr = new Date().getHours();
  const greetWord = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const greetText = s.name ? `${greetWord}, ${s.name}` : greetWord;
  const dateLabel = new Date(selectedDate + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short' });

  const hlInput = el('input', {
    className: 'highlight-input',
    value: dayLog.highlight || '',
    placeholder: "Set today's main focus…",
    ariaLabel: 'Daily focus'
  });
  hlInput.onchange = () => setDayLog(selectedDate, { highlight: hlInput.value });

  const hero = el('section', { className: 'hero-card' },
    el('div', { className: 'hero-greet' },
      el('h2', { textContent: greetText }),
      el('div', { className: 'hero-sub', textContent: `${dateLabel}${selectedDate === todayIso ? ' · Today' : ''}` }),
      hlInput
    ),
    zenSvg(),
    el('div', { className: 'hero-stats' },
      el('div', { className: 'hero-pct' },
        el('div', { className: 'big', textContent: `${pct}%` }),
        el('div', { className: 'small', textContent: `${doneUnits} of ${totalUnits} done` })
      ),
      el('div', { className: 'breakdown' },
        el('div', { className: 'breakdown-row' }, el('span', { textContent: 'Schedule' }), el('strong', { textContent: `${schedDone}/${sched.length}` })),
        el('div', { className: 'breakdown-row' }, el('span', { textContent: 'Checklists' }), el('strong', { textContent: `${chkDone}/${chkTotal}` })),
        el('div', { className: 'breakdown-row' }, el('span', { textContent: 'Habits' }), el('strong', { textContent: `${habDone}/${habits.length}` })),
        el('div', { className: 'breakdown-row' }, el('span', { textContent: 'Reminders' }), el('strong', { textContent: `${remDone}/${reminders.length}` }))
      )
    )
  );

  const selObj = new Date(selectedDate + 'T12:00');
  const mondayOffset = -((selObj.getDay() + 6) % 7);
  const weekStart = plus(selObj, mondayOffset);

  const prevW = el('button', { textContent: '‹', title: 'Previous week' });
  prevW.onclick = () => { selectedDate = iso(plus(selObj, -7)); render(); };
  const nextW = el('button', { textContent: '›', title: 'Next week' });
  nextW.onclick = () => { selectedDate = iso(plus(selObj, 7)); render(); };

  const weekDays = el('div', { className: 'week-days' });
  for (let i = 0; i < 7; i++) {
    const dObj = plus(weekStart, i);
    const dIso = iso(dObj);
    const hasItems = cards.some(c => (c.dueDate || c.date) === dIso);
    const btn = el('button', {
      className: `day-pill${hasItems ? ' has-items' : ''}`,
      ariaPressed: String(dIso === selectedDate)
    },
      el('span', { textContent: dObj.toLocaleDateString('en-NZ', { weekday: 'short' }) }),
      el('strong', { textContent: String(dObj.getDate()) }),
      el('span', { className: 'mini-dot' })
    );
    btn.onclick = () => { selectedDate = dIso; render(); };
    weekDays.append(btn);
  }
  const weekStrip = el('div', { className: 'week-strip' }, prevW, weekDays, nextW);

  const schedIn = el('input', { placeholder: '+ Add scheduled item (e.g. Call 3pm p2)' });
  const schedAdd = el('form', { className: 'row' }, schedIn);
  schedAdd.onsubmit = e => {
    e.preventDefault();
    if (!schedIn.value.trim()) return;
    const c = classify(schedIn.value, new Date(selectedDate + 'T12:00'));
    put({ ...c, id: uid(), dueDate: selectedDate, date: selectedDate, column: selectedDate === todayIso ? 'Today' : c.column, order: -Date.now() });
    schedIn.value = '';
  };

  const schedPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' },
      el('h3', { textContent: `${new Date(selectedDate + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'long' })} schedule` }),
      el('span', { className: 'small', textContent: `${sched.filter(c => !c.done).length} remaining` })
    ),
    ...(sched.length ? sched.map(c => {
      const cb = el('input', { type: 'checkbox', checked: !!c.done });
      cb.onchange = () => put({ ...c, done: cb.checked });
      const editB = el('button', { textContent: 'Edit', className: 'qty-btn' });
      editB.onclick = () => openEditor(c);
      const tVal = c.startTime || c.time;
      return el('div', { className: 'sched-item' },
        cb,
        el('div', { className: 'sched-body' },
          el('div', { className: `sched-title${c.done ? ' done' : ''}` },
            tVal ? el('span', { className: 'time-tag', textContent: fmtTime(tVal) }) : null,
            el('span', { className: 'area-dot', style: `background:${areaColour(c.area)}` }),
            el('span', { textContent: c.title })
          ),
          c.body ? el('div', { className: 'small', textContent: c.body }) : null
        ),
        editB
      );
    }) : [el('div', { className: 'muted', textContent: 'Nothing scheduled for this day.' })]),
    schedAdd
  );

  const remIn = el('input', { placeholder: '+ Add sticky reminder' });
  const remForm = el('form', { className: 'row' }, remIn);
  remForm.onsubmit = e => {
    e.preventDefault();
    if (!remIn.value.trim()) return;
    const c = classify(remIn.value);
    put({ ...c, id: uid(), type: 'task', dueDate: '', date: '', column: 'Today', order: -Date.now() });
    remIn.value = '';
  };

  const remPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' },
      el('h3', { textContent: 'Reminders' }),
      el('span', { className: 'small', textContent: `${reminders.filter(r => !r.done).length} open` })
    ),
    ...(reminders.length ? reminders.map(c => {
      const cb = el('input', { type: 'checkbox', checked: !!c.done });
      cb.onchange = () => put({ ...c, done: cb.checked });
      const editB = el('button', { textContent: 'Edit', className: 'qty-btn' });
      editB.onclick = () => openEditor(c);
      return el('div', { className: 'sched-item' },
        cb,
        el('div', { className: 'sched-body' },
          el('div', { className: `sched-title${c.done ? ' done' : ''}` },
            el('span', { className: 'area-dot', style: `background:${areaColour(c.area)}` }),
            el('span', { textContent: c.title })
          )
        ),
        editB
      );
    }) : [el('div', { className: 'muted', textContent: 'Undated Today tasks stay here until checked off.' })]),
    remForm
  );

  const waterGoal = Math.max(1, Number(s.waterGoal) || 8);
  const waterCount = dayLog.water || 0;
  const drops = el('div', { className: 'water-drops' });
  for (let i = 1; i <= waterGoal; i++) {
    const b = el('button', { className: `drop-btn${i <= waterCount ? ' filled' : ''}`, textContent: '💧', title: `${i} glasses` });
    b.onclick = () => setDayLog(selectedDate, { water: i === waterCount ? i - 1 : i });
    drops.append(b);
  }
  const wMinus = el('button', { textContent: '-', className: 'qty-btn' });
  wMinus.onclick = () => setDayLog(selectedDate, { water: Math.max(0, waterCount - 1) });
  const wPlus = el('button', { textContent: '+', className: 'qty-btn' });
  wPlus.onclick = () => setDayLog(selectedDate, { water: waterCount + 1 });

  const moodPills = el('div', { className: 'seg-pills' }, ...['Low', 'Okay', 'Good', 'Great'].map(m => {
    const b = el('button', { textContent: m, ariaPressed: String(dayLog.mood === m) });
    b.onclick = () => setDayLog(selectedDate, { mood: dayLog.mood === m ? '' : m });
    return b;
  }));

  const energyPills = el('div', { className: 'seg-pills' }, ...['Low', 'Medium', 'High', 'Bright'].map(en => {
    const b = el('button', { textContent: en, ariaPressed: String(dayLog.energy === en) });
    b.onclick = () => setDayLog(selectedDate, { energy: dayLog.energy === en ? '' : en });
    return b;
  }));

  const trackersPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h3', { textContent: 'Trackers' }), el('span', { className: 'small', textContent: 'Quick log' })),
    el('div', { className: 'tracker-block' },
      el('div', { className: 'tracker-head' }, el('span', { textContent: `Water · ${waterCount} of ${waterGoal} glasses` }), el('span', { className: 'row' }, wMinus, wPlus)),
      drops
    ),
    el('div', { className: 'tracker-block' },
      el('div', { className: 'tracker-head' }, el('span', { textContent: 'Mood' }), el('span', { className: 'small', textContent: dayLog.mood || 'Not logged' })),
      moodPills
    ),
    el('div', { className: 'tracker-block' },
      el('div', { className: 'tracker-head' }, el('span', { textContent: 'Energy' }), el('span', { className: 'small', textContent: dayLog.energy || 'Not logged' })),
      energyPills
    )
  );

  const checklistPanels = checklists.map(c => cardView(c));

  const habitsPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h3', { textContent: 'Habits' }), el('span', { className: 'small', textContent: `${habDone}/${habits.length} today` })),
    ...(habits.length ? habits.map(h => {
      const set = new Set(h.log);
      let i = set.has(todayIso) ? 0 : 1, streak = 0;
      while (set.has(iso(plus(new Date(), -i)))) { streak++; i++; }
      const dots = el('div', { className: 'habit-dots' });
      for (let d = 0; d < 7; d++) {
        const dObj = plus(weekStart, d), dIso = iso(dObj);
        const btn = el('button', {
          textContent: dObj.toLocaleDateString('en-NZ', { weekday: 'narrow' }),
          ariaPressed: String(set.has(dIso)),
          disabled: dIso > todayIso,
          title: dIso
        });
        btn.onclick = () => put({ ...h, log: set.has(dIso) ? h.log.filter(x => x !== dIso) : [...h.log, dIso] });
        dots.append(btn);
      }
      return el('div', { className: 'habit-row' },
        el('div', {}, el('div', { style: 'font-weight:600', textContent: h.title }), el('div', { className: 'small', textContent: `${streak}d streak` })),
        dots
      );
    }) : [el('div', { className: 'muted', textContent: 'Add a habit like "Morning walk daily".' })])
  );

  const comingPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' },
      el('h3', { textContent: 'Coming up' }),
      el('button', { textContent: 'Calendar', className: 'qty-btn', onclick: () => { view = 'calendar'; persist(); render(); } })
    ),
    ...(comingUp.length ? comingUp.slice(0, 6).map(c => {
      const ds = c.dueDate || c.date;
      const n = gap(ds, new Date(selectedDate + 'T12:00'));
      return el('div', { className: 'sched-item' },
        el('span', { className: 'area-dot', style: `background:${areaColour(c.area)};margin-top:6px` }),
        el('div', { className: 'sched-body' },
          el('div', { className: 'sched-title', textContent: c.title }),
          el('div', { className: 'small', textContent: `${new Date(ds + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' })} · in ${n}d` })
        )
      );
    }) : [el('div', { className: 'muted', textContent: 'Nothing in the next 7 days.' })])
  );

  const noteArea = el('textarea', { rows: 4, value: dayLog.note || '', placeholder: 'Jot down thoughts, wins, or reminders for this day…' });
  noteArea.onchange = () => setDayLog(selectedDate, { note: noteArea.value });
  const notePanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h3', { textContent: 'Daily note' }), el('span', { className: 'small', textContent: 'Auto-saved' })),
    noteArea
  );

  return el('div', { className: 'today-wrap' },
    hero,
    weekStrip,
    el('div', { className: 'bento' },
      el('div', { className: 'bento-col' }, schedPanel, remPanel),
      el('div', { className: 'bento-col' }, trackersPanel, ...checklistPanels),
      el('div', { className: 'bento-col' }, habitsPanel, comingPanel, notePanel)
    )
  );
}

/* ---------------- BOARD VIEW (WITH WITHIN-COLUMN REORDER) ---------------- */
function renderBoard() {
  const cards = visibleCards();
  const board = el('div', { id: 'board' });
  columns().forEach(name => {
    const list = cards.filter(c => c.column === name);
    const col = el('section', { className: 'col' },
      el('h2', {}, el('span', { textContent: name }), el('span', { textContent: String(list.length) })),
      ...list.map(cardView)
    );
    col.ondragover = e => {
      e.preventDefault();
      col.classList.add('drag-over');
    };
    col.ondragleave = e => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    };
    col.ondrop = e => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain') || draggedId;
      const c = rows.find(r => r.id === id && !r.gone);
      if (!c) return;

      // Determine insertion order between sibling cards
      const siblings = [...col.querySelectorAll('.card')].filter(elCard => elCard.dataset.id !== id);
      let insertIdx = siblings.length;
      for (let i = 0; i < siblings.length; i++) {
        const rect = siblings[i].getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) {
          insertIdx = i;
          break;
        }
      }
      const prevId = insertIdx > 0 ? siblings[insertIdx - 1].dataset.id : null;
      const nextId = insertIdx < siblings.length ? siblings[insertIdx].dataset.id : null;
      const prevOrder = prevId ? (rows.find(r => r.id === prevId)?.order ?? 0) : null;
      const nextOrder = nextId ? (rows.find(r => r.id === nextId)?.order ?? 0) : null;

      let newOrder = Date.now();
      if (prevOrder !== null && nextOrder !== null) newOrder = (prevOrder + nextOrder) / 2;
      else if (prevOrder !== null) newOrder = prevOrder + 100;
      else if (nextOrder !== null) newOrder = nextOrder - 100;

      put({ ...c, column: name, order: newOrder });
    };
    board.append(col);
  });
  return board;
}

/* ---------------- CALENDAR VIEW ---------------- */
function renderCalendar() {
  const cards = visibleCards();
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const todayIso = iso(new Date());
  const firstDay = new Date(y, m, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = plus(firstDay, -startOffset);

  const prevM = el('button', { textContent: '‹' });
  prevM.onclick = () => { calMonth = new Date(y, m - 1, 1); render(); };
  const nextM = el('button', { textContent: '›' });
  nextM.onclick = () => { calMonth = new Date(y, m + 1, 1); render(); };
  const todayB = el('button', { textContent: 'Today' });
  todayB.onclick = () => { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); selectedDate = todayIso; render(); };

  const toolbar = el('div', { className: 'cal-toolbar' },
    el('div', { className: 'row' }, prevM, el('h2', { textContent: calMonth.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' }) }), nextM, todayB),
    el('span', { className: 'small', textContent: 'Click any day to view or add items' })
  );

  const grid = el('div', { className: 'month-grid' });
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(d => grid.append(el('div', { className: 'month-hdr', textContent: d })));

  for (let i = 0; i < 42; i++) {
    const dObj = plus(gridStart, i), dIso = iso(dObj);
    const dayCards = cards.filter(c => (c.dueDate || c.date) === dIso);
    const cell = el('div', {
      className: `month-cell${dObj.getMonth() !== m ? ' other' : ''}${dIso === todayIso ? ' is-today' : ''}${dIso === selectedDate ? ' selected' : ''}`
    },
      el('div', { className: 'month-num', textContent: String(dObj.getDate()) }),
      ...dayCards.slice(0, 3).map(c => {
        const ch = el('div', { className: 'ev-chip', textContent: `${(c.startTime || c.time) ? fmtTime(c.startTime || c.time) + ' ' : ''}${c.title}` });
        ch.style.setProperty('--c', areaColour(c.area));
        return ch;
      }),
      dayCards.length > 3 ? el('div', { className: 'small', textContent: `+${dayCards.length - 3} more` }) : null
    );
    cell.onclick = () => { selectedDate = dIso; render(); };
    grid.append(cell);
  }

  const selCards = cards.filter(c => (c.dueDate || c.date) === selectedDate);
  const addIn = el('input', { placeholder: `Add card for ${selectedDate}…` });
  const addForm = el('form', { className: 'row' }, addIn, el('button', { className: 'solid', textContent: 'Add' }));
  addForm.onsubmit = e => {
    e.preventDefault();
    if (!addIn.value.trim()) return;
    const c = classify(addIn.value, new Date(selectedDate + 'T12:00'));
    put({ ...c, id: uid(), dueDate: selectedDate, date: selectedDate, order: -Date.now() });
    addIn.value = '';
  };

  const detail = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' },
      el('h3', { textContent: new Date(selectedDate + 'T12:00').toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' }) }),
      el('button', { textContent: 'Open in Today view', className: 'qty-btn', onclick: () => { view = 'today'; persist(); render(); } })
    ),
    addForm,
    ...(selCards.length ? selCards.map(c => {
      const cb = el('input', { type: 'checkbox', checked: !!c.done });
      cb.onchange = () => put({ ...c, done: cb.checked });
      const ed = el('button', { textContent: 'Edit', className: 'qty-btn' });
      ed.onclick = () => openEditor(c);
      return el('div', { className: 'sched-item' },
        c.type === 'task' ? cb : null,
        el('div', { className: 'sched-body' },
          el('div', { className: `sched-title${c.done ? ' done' : ''}` },
            (c.startTime || c.time) ? el('span', { className: 'time-tag', textContent: fmtTime(c.startTime || c.time) }) : null,
            el('span', { className: 'area-dot', style: `background:${areaColour(c.area)}` }),
            el('span', { textContent: c.title })
          )
        ),
        ed
      );
    }) : [el('div', { className: 'muted', textContent: 'No cards dated for this day.' })])
  );

  return el('div', { className: 'cal-view' }, toolbar, grid, detail);
}

/* ---------------- MONEY VIEW ---------------- */
function renderMoney() {
  const moneyCards = visibleCards().filter(c => c.type === 'amount' || c.area === 'Money');
  const amounts = moneyCards.filter(c => c.type === 'amount' || c.amount);

  let income = 0, out = 0, paidCount = 0;
  const byArea = {};
  amounts.forEach(c => {
    const val = parseMoney(c.amount);
    if (c.flow === 'in') income += val;
    else { out += val; byArea[c.area] = (byArea[c.area] || 0) + val; }
    if (c.done) paidCount++;
  });
  const net = income - out;
  const fmt = n => '$' + n.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const kpis = el('div', { className: 'kpi-grid' },
    el('div', { className: 'kpi' }, el('div', { className: 'small', textContent: 'Net balance' }), el('div', { className: 'big', textContent: (net < 0 ? '-' : '') + fmt(Math.abs(net)) })),
    el('div', { className: 'kpi' }, el('div', { className: 'small', textContent: 'Income' }), el('div', { className: 'big', textContent: fmt(income) })),
    el('div', { className: 'kpi' }, el('div', { className: 'small', textContent: 'Expenses / Bills' }), el('div', { className: 'big', textContent: fmt(out) })),
    el('div', { className: 'kpi' }, el('div', { className: 'small', textContent: 'Settled' }), el('div', { className: 'big', textContent: `${paidCount}/${amounts.length}` }))
  );

  const mIn = el('input', { placeholder: 'e.g. "Internet $85" or "Bonus +$500"' });
  const mForm = el('form', { className: 'row' }, mIn, el('button', { className: 'solid', textContent: 'Add' }));
  mForm.onsubmit = e => {
    e.preventDefault();
    if (!mIn.value.trim()) return;
    const c = classify(mIn.value);
    put({ ...c, id: uid(), type: 'amount', area: c.area || 'Money', order: -Date.now() });
    mIn.value = '';
  };

  const listPanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h3', { textContent: 'Bills & entries' }), el('span', { className: 'small', textContent: `${amounts.length} items` })),
    mForm,
    ...(amounts.length ? amounts.map(c => {
      const cb = el('input', { type: 'checkbox', checked: !!c.done });
      cb.onchange = () => put({ ...c, done: cb.checked });
      const ed = el('button', { textContent: 'Edit', className: 'qty-btn' });
      ed.onclick = () => openEditor(c);
      return el('div', { className: 'sched-item' },
        cb,
        el('div', { className: 'sched-body' },
          el('div', { className: `sched-title${c.done ? ' done' : ''}` },
            el('span', { className: 'badge', textContent: c.flow === 'in' ? 'Income' : 'Out' }),
            el('span', { textContent: c.title })
          ),
          (c.dueDate || c.date) ? el('div', { className: 'small', textContent: c.dueDate || c.date }) : null
        ),
        el('strong', { textContent: (c.flow === 'in' ? '+' : '') + c.amount, style: 'font-variant-numeric:tabular-nums' }),
        ed
      );
    }) : [el('div', { className: 'muted', textContent: 'Add an amount like "Rent $1200" or "Salary +$3400".' })])
  );

  const maxCat = Math.max(1, ...Object.values(byArea));
  const catRows = Object.entries(byArea).sort((a, b) => b[1] - a[1]);
  const wherePanel = el('section', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h3', { textContent: 'Where it went' }), el('span', { className: 'small', textContent: 'By area' })),
    ...(catRows.length ? catRows.map(([a, val]) => {
      const fill = el('i');
      fill.style.width = `${(val / maxCat) * 100}%`;
      fill.style.background = areaColour(a);
      return el('div', { className: 'cat-bar-row' },
        el('div', { className: 'cat-bar-top' }, el('span', { textContent: a }), el('strong', { textContent: fmt(val) })),
        el('div', { className: 'bar' }, fill)
      );
    }) : [el('div', { className: 'muted', textContent: 'No expenses logged yet.' })])
  );

  return el('div', { className: 'money-wrap' }, kpis, el('div', { className: 'money-cols' }, listPanel, wherePanel));
}

/* ---------------- NOTEBOOK VIEW ---------------- */
function renderNotebook() {
  const notes = visibleCards().filter(c => c.type === 'note');
  if (!activeNoteId || !notes.some(n => n.id === activeNoteId)) activeNoteId = notes[0]?.id || null;
  const current = notes.find(n => n.id === activeNoteId);

  const newBtn = el('button', { className: 'solid', textContent: '+ New Page' });
  newBtn.onclick = () => {
    const id = uid();
    activeNoteId = id;
    put({ ...classify('Untitled page !note'), id, title: 'Untitled page', body: '', type: 'note', area: 'Me', column: 'Ideas', order: -Date.now() });
  };

  const sidebar = el('aside', { className: 'panel' },
    el('div', { className: 'panel-head' }, el('h3', { textContent: 'Pages' }), newBtn),
    el('div', { className: 'note-list' },
      ...(notes.length ? notes.map(n => {
        const b = el('button', { className: 'note-tab', ariaPressed: String(n.id === activeNoteId) },
          el('strong', { textContent: n.title || 'Untitled' }),
          el('span', { className: 'small', textContent: `${n.area} · ${(n.body || '').slice(0, 32) || 'Empty'}` })
        );
        b.onclick = () => { activeNoteId = n.id; render(); };
        return b;
      }) : [el('div', { className: 'muted', textContent: 'No pages yet.' })])
    )
  );

  let editorPane;
  if (current) {
    const titleIn = el('input', { className: 'note-title-in', value: current.title });
    const bodyIn = el('textarea', { className: 'note-body-in', value: current.body || '', placeholder: 'Start writing…' });
    const words = () => (bodyIn.value.trim() ? bodyIn.value.trim().split(/\s+/).length : 0);
    const wc = el('span', { className: 'small', textContent: `${words()} words` });

    const saveNote = () => put({ ...current, title: titleIn.value || 'Untitled', body: bodyIn.value });
    titleIn.onchange = saveNote;
    bodyIn.oninput = () => { wc.textContent = `${words()} words`; };
    bodyIn.onchange = saveNote;

    const areaSel = el('select', {}, ...allAreas().map(a => el('option', { value: a, textContent: a, selected: a === current.area })));
    areaSel.onchange = () => put({ ...current, area: areaSel.value });

    const delBtn = el('button', { className: 'danger qty-btn', textContent: 'Delete' });
    delBtn.onclick = () => { put({ id: current.id, gone: true, updated: current.updated }); activeNoteId = null; toast('Deleted.', true); };

    const ins = prefix => {
      const start = bodyIn.selectionStart, v = bodyIn.value;
      bodyIn.value = v.slice(0, start) + prefix + v.slice(start);
      bodyIn.focus();
      saveNote();
    };

    editorPane = el('section', { className: 'note-editor-card' },
      el('div', { className: 'row', style: 'justify-content:space-between' },
        el('div', { className: 'row' },
          el('button', { className: 'qty-btn', textContent: 'H2', onclick: () => ins('\n## ') }),
          el('button', { className: 'qty-btn', textContent: '• List', onclick: () => ins('\n- ') }),
          el('button', { className: 'qty-btn', textContent: '[ ] Task', onclick: () => ins('\n- [ ] ') }),
          areaSel
        ),
        el('div', { className: 'row' }, wc, delBtn)
      ),
      titleIn,
      bodyIn
    );
  } else {
    editorPane = el('section', { className: 'note-editor-card' }, el('p', { className: 'muted', textContent: 'Select a page or click "+ New Page" to start writing.' }));
  }

  return el('div', { className: 'note-wrap' }, sidebar, editorPane);
}

/* ---------------- SLIDING TAB INDICATOR & QUICK-ADD PREVIEW ---------------- */
function updateNavSlider() {
  const nav = $('views');
  const slider = nav.querySelector('.nav-slider');
  const active = nav.querySelector('button[aria-pressed="true"]');
  if (!slider || !active) return;
  slider.style.width = `${active.offsetWidth}px`;
  slider.style.transform = `translateX(${active.offsetLeft}px)`;
}

function updatePreviewChips() {
  const raw = $('in').value;
  const box = $('preview-chips');
  if (!raw.trim()) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const { card, tokens } = parseCapture(raw, new Date(), ignoredTokens);
  box.hidden = false;
  box.replaceChildren(
    el('span', { className: 'small', textContent: `→ "${card.title}"` }),
    ...tokens.map(tok => {
      const isIgn = ignoredTokens.has(tok.id);
      const b = el('button', {
        type: 'button',
        className: `chip-btn${isIgn ? ' ignored' : ''}`,
        textContent: `${tok.label}${isIgn ? '' : ' ×'}`,
        title: isIgn ? 'Click to re-enable attribute' : 'Click to keep as plain text'
      });
      b.onclick = () => {
        if (isIgn) ignoredTokens.delete(tok.id);
        else ignoredTokens.add(tok.id);
        updatePreviewChips();
      };
      return b;
    })
  );
}

/* ---------------- MASTER RENDER ---------------- */
function render() {
  const s = settings();
  const title = s.title || 'Pebble';
  document.title = title;
  $('brand-title').textContent = title;
  document.documentElement.dataset.theme = s.mode;
  document.documentElement.dataset.cardstyle = s.cardStyle || 'soft';

  $('s-title').value = title;
  $('mode').value = s.mode;
  $('cardstyle').value = s.cardStyle || 'soft';
  $('s-name').value = s.name || '';
  $('s-water').value = s.waterGoal || 8;

  const slider = $('views').querySelector('.nav-slider') || el('span', { className: 'nav-slider', ariaHidden: 'true' });
  $('views').replaceChildren(slider, ...VIEWS.map(([id, label]) => {
    const b = el('button', { textContent: label, ariaPressed: String(view === id) });
    b.onclick = () => { view = id; persist(); render(); };
    return b;
  }));
  requestAnimationFrame(updateNavSlider);

  $('filters').hidden = (view === 'notebook');
  $('areas').replaceChildren(...['All', ...allAreas()].map(n => {
    const b = el('button', { textContent: n, ariaPressed: String(area === n) });
    b.onclick = () => { area = n; render(); };
    return b;
  }));

  const labels = [...new Set(rows.filter(r => !r.gone && !r.kind).flatMap(r => r.labels || []))].sort();
  $('f-lbl').replaceChildren(
    el('option', { value: 'all', textContent: 'All labels' }),
    ...labels.map(l => el('option', { value: l, textContent: `@${l}`, selected: l === lblFilter }))
  );
  $('f-pri').value = priFilter;
  $('f-arch').ariaPressed = String(showArchived);

  const main = $('main');
  if (view === 'today') main.replaceChildren(renderToday());
  else if (view === 'board') main.replaceChildren(renderBoard());
  else if (view === 'calendar') main.replaceChildren(renderCalendar());
  else if (view === 'money') main.replaceChildren(renderMoney());
  else main.replaceChildren(renderNotebook());

  $('pals').replaceChildren(...[...PRESETS, ...s.custom].map(([name, p]) => {
    const b = el('button', { type: 'button', ariaPressed: String(s.palette === p) },
      el('div', { className: 'sw' }, ...p.split('-').map(h => { const x = el('span'); x.style.background = '#' + h; return x; })),
      el('span', { textContent: name })
    );
    b.onclick = () => setS({ palette: p });
    return b;
  }));
}

/* ---------------- CAPTURE & ACTIONS ---------------- */
function add(c, why) {
  put({ ...c, id: uid(), order: -Date.now() });
  if (area !== 'All' && area !== c.area) { area = 'All'; render(); }
  toast(`Added "${c.title}" to ${c.column} (${c.area}).`, true);
}

$('drop').onsubmit = e => {
  e.preventDefault();
  if (!$('in').value.trim()) return;
  const { card } = parseCapture($('in').value, new Date(), ignoredTokens);
  add(card, card.why);
  $('in').value = '';
  ignoredTokens.clear();
  updatePreviewChips();
};

$('in').oninput = updatePreviewChips;
$('in').onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('drop').requestSubmit();
  }
};

$('search').oninput = e => { query = e.target.value; render(); };
$('f-pri').onchange = e => { priFilter = e.target.value; render(); };
$('f-lbl').onchange = e => { lblFilter = e.target.value; render(); };
$('f-arch').onclick = () => { showArchived = !showArchived; render(); };

// Keyboard shortcuts: q = Quick Add, / = Search, Ctrl/Cmd+Z = Undo, 1-5 = Views
addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) {
    e.preventDefault();
    undo();
    return;
  }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }
  if (e.key === '/') { e.preventDefault(); $('search').focus(); }
  else if (e.key === 'q') { e.preventDefault(); $('in').focus(); }
  else if (['1', '2', '3', '4', '5'].includes(e.key)) {
    view = VIEWS[+e.key - 1][0];
    persist();
    render();
  }
});

addEventListener('resize', updateNavSlider);

// Focus Timer
function drawTimer() {
  const m = String(Math.floor(timerSec / 60)).padStart(2, '0');
  const s = String(timerSec % 60).padStart(2, '0');
  $('focus-pill').textContent = `${timerRunning ? '⏸ ' : ''}${m}:${s}`;
  $('focus-pill').classList.toggle('running', timerRunning);
}
$('focus-pill').onclick = () => {
  timerRunning = !timerRunning;
  if (timerRunning) {
    timerIv = setInterval(() => {
      if (timerSec > 0) { timerSec--; drawTimer(); }
      else { clearInterval(timerIv); timerRunning = false; timerSec = 25 * 60; drawTimer(); toast('Focus session complete!'); }
    }, 1000);
  } else clearInterval(timerIv);
  drawTimer();
};
$('focus-pill').ondblclick = () => { clearInterval(timerIv); timerRunning = false; timerSec = 25 * 60; drawTimer(); };

$('photo').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const im = await createImageBitmap(f);
    let w = 1200, url;
    do {
      const k = Math.min(1, w / Math.max(im.width, im.height));
      const cv = el('canvas', { width: im.width * k, height: im.height * k });
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      url = cv.toDataURL('image/jpeg', .76);
      w *= .8;
    } while (url.length > 180000);
    add({ ...classify($('in').value || 'Photo'), type: 'photo', img: url }, 'image file');
    $('in').value = '';
    ignoredTokens.clear();
    updatePreviewChips();
  } catch {
    toast('That image could not be read. Try a JPEG or PNG.');
  }
};

$('expand').onclick = () => { $('expand').ariaPressed = String(document.body.classList.toggle('wide')); };
$('menu').onclick = () => $('settings').showModal();
$('sync-pill').onclick = () => {
  if (sb && user) sync();
  else toast('Local-first mode active. Open Menu → Sync to connect Supabase.');
};

$('s-title').onchange = () => setS({ title: $('s-title').value.trim() || 'Pebble' });
$('mode').onchange = () => setS({ mode: $('mode').value });
$('cardstyle').onchange = () => setS({ cardStyle: $('cardstyle').value });
$('s-name').onchange = () => setS({ name: $('s-name').value.trim() });
$('s-water').onchange = () => setS({ waterGoal: Math.max(1, Math.min(20, +$('s-water').value || 8)) });

$('cooladd').onclick = () => {
  const m = $('coolurl').value.match(/coolors\.co\/(?:palette\/)?((?:[0-9a-f]{6}-){2,9}[0-9a-f]{6})/i);
  if (!m) return toast('Paste a link like coolors.co/palette/aabbcc-ddeeff-112233');
  setS({ palette: m[1], custom: [...settings().custom, ['Imported ' + (settings().custom.length + 1), m[1]]] });
  $('coolurl').value = '';
};

$('coladd').onclick = () => {
  const n = $('colname').value.trim();
  if (!n || columns().includes(n)) return toast('Enter a new column name.');
  setS({ cols: [...settings().cols, n] });
  $('colname').value = '';
};

function openEditor(c) {
  editing = c.id;
  for (const [id, list] of [['e-type', TYPES], ['e-area', allAreas()], ['e-column', columns()]]) {
    $(id).replaceChildren(...list.map(v => el('option', { textContent: v })));
  }
  $('e-title').value = c.title || '';
  $('e-body').value = c.body || '';
  $('e-type').value = c.type || 'task';
  $('e-area').value = c.area || 'Me';
  $('e-column').value = c.column || 'Inbox';
  $('e-priority').value = String(c.priority || 4);
  $('e-importance').value = c.importance || 'low';
  $('e-urgency').value = c.urgency || 'low';
  $('e-startDate').value = c.startDate || '';
  $('e-dueDate').value = c.dueDate || c.date || '';
  $('e-startTime').value = c.startTime || c.time || '';
  $('e-estimateMin').value = c.estimateMin || '';
  $('e-repeat').value = c.repeat || '';
  $('e-labels').value = (c.labels || []).join(', ');
  $('e-amount').value = c.amount || '';
  $('e-flow').value = c.flow || 'out';
  $('e-pinned').checked = !!c.pinned;
  $('e-done').checked = !!c.done;
  $('e-items').value = (c.items || []).map(i => `${i.d ? '[x] ' : ''}${(i.qty || 1) > 1 ? i.qty + 'x ' : ''}${i.t}`).join('\n');
  $('editor').returnValue = '';
  $('editor').showModal();
}

$('editor').onclose = () => {
  const c = rows.find(r => r.id === editing && !r.gone), v = $('editor').returnValue;
  if (!c) return;
  if (v === 'delete') { put({ id: c.id, gone: true, updated: c.updated }); toast('Deleted.', true); return; }
  if (v === 'archive') { put({ ...c, archived: true }); toast('Archived.', true); return; }
  if (v !== 'save') return;
  const n = { ...c };
  n.title = $('e-title').value.trim() || 'Untitled';
  n.body = $('e-body').value;
  n.type = $('e-type').value;
  n.area = $('e-area').value;
  n.column = $('e-column').value;
  n.priority = +$('e-priority').value || 4;
  n.importance = $('e-importance').value;
  n.urgency = $('e-urgency').value;
  n.startDate = $('e-startDate').value;
  n.dueDate = $('e-dueDate').value;
  n.date = n.dueDate;
  n.startTime = $('e-startTime').value;
  n.time = n.startTime;
  n.estimateMin = +$('e-estimateMin').value || 0;
  n.repeat = $('e-repeat').value.trim();
  n.labels = $('e-labels').value.split(',').map(x => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  n.amount = $('e-amount').value;
  n.flow = $('e-flow').value;
  n.pinned = $('e-pinned').checked;
  n.done = $('e-done').checked;
  n.items = $('e-items').value.split('\n').filter(x => x.trim()).map(x => {
    const d = /^\[x\]/i.test(x);
    let t = x.replace(/^\[[ x]?\]\s*/i, '').trim();
    let qty = 1;
    const qm = t.match(/^(\d+)\s*[x×]\s+(.+)$/i);
    if (qm) { qty = Math.max(1, +qm[1]); t = qm[2].trim(); }
    return { d, t, ...(qty > 1 ? { qty } : {}) };
  });
  put(n);
};

$('export').onclick = () => {
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(rows)], { type: 'application/json' })), download: 'pebble-backup.json' });
  a.click();
};

$('export-md').onclick = () => {
  const notes = rows.filter(r => !r.gone && r.type === 'note');
  const dayLogs = rows.filter(r => !r.gone && r.kind === 'daylog' && r.note);
  const md = [
    ...notes.map(n => `# ${n.title}\n\n${n.body || ''}\n`),
    ...dayLogs.map(d => `# Daily Note — ${d.date}\n\n${d.note}\n`)
  ].join('\n---\n\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([md || '# Empty'], { type: 'text/markdown' })), download: 'pebble-notes.md' });
  a.click();
};

$('import').onclick = () => $('imp').click();
$('imp').onchange = async e => {
  try {
    const list = JSON.parse(await e.target.files[0].text());
    let n = 0;
    for (const r of list) {
      if (typeof r.id !== 'string' || r.gone) continue;
      if (r.kind === 'settings' || r.kind === 'daylog') { put(r, false); continue; }
      const old = r.board ? classify(r.title || 'Untitled') : null;
      const c = old ? {
        ...old, id: r.id, order: n * 100, title: r.title, body: r.body || '',
        items: r.items || [], log: r.log || [], dueDate: r.due || '', date: r.due || '', img: r.img,
        type: { list: 'checklist', count: 'countdown', post: 'note', habit: 'habit', photo: 'photo', link: 'link' }[r.type] || (r.items?.length ? 'checklist' : 'note'),
        url: r.type === 'link' ? r.body : ''
      } : migrateRow(r);
      if (Array.isArray(c.items) && Array.isArray(c.log)) { put(c, false); n++; }
    }
    toast(`Imported ${n} items.`);
  } catch {
    toast('That file is not a valid backup.');
  }
  e.target.value = '';
};

/* ---------------- SUPABASE SYNC ---------------- */
const cfg = window.WALL_CONFIG, sb = cfg.url && cfg.key && window.supabase ? supabase.createClient(cfg.url, cfg.key) : null;
let timer, busy = false, again = false;
const later = () => { clearTimeout(timer); timer = setTimeout(sync, 800); };
const status = (m, ok = false) => {
  $('sync').textContent = m;
  $('sync-label').textContent = ok ? 'Synced' : 'Local';
  $('sync-pill').classList.toggle('synced', ok);
};

async function pull() {
  const all = [];
  for (let i = 0; ; i += 500) {
    const { data, error } = await sb.from('wall_cards').select('data').order('id').range(i, i + 499);
    if (error) throw error;
    all.push(...data.map(x => x.data));
    if (data.length < 500) return all;
  }
}

async function sync() {
  if (!sb || !user) return;
  if (busy) { again = true; return; }
  busy = true;
  const who = user.id;
  try {
    const remote = await pull();
    if (user?.id !== who) return;
    rows = merge(rows.filter(r => !r.example), remote);
    const there = new Map(remote.map(r => [r.id, r.updated]));
    const out = rows.filter(r => !(there.get(r.id) >= r.updated));
    for (let i = 0; i < out.length; i += 20) {
      const { error } = await sb.from('wall_cards').upsert(
        out.slice(i, i + 20).map(r => ({ user_id: who, id: r.id, data: r, updated: r.updated })),
        { onConflict: 'user_id,id' }
      );
      if (error) throw error;
    }
    persist();
    if (!document.querySelector('dialog[open]')) render();
    status(`Synced as ${user.email} at ${new Date().toLocaleTimeString()}`, true);
  } catch (e) {
    status('Sync failed, changes are kept on this device. ' + e.message, false);
  } finally {
    busy = false;
    if (again) { again = false; later(); }
  }
}

if (!sb) {
  status('Sync is off. Add your Supabase URL and key to config.js (see README).', false);
  $('auth').hidden = true;
} else {
  status('Sign in to sync.', false);
  sb.auth.onAuthStateChange((_, session) => {
    user = session?.user || null;
    $('signout').hidden = !user;
    $('signin').hidden = $('email').hidden = !!user;
    if (user) {
      if (owner && owner !== user.id) rows = [];
      owner = user.id;
      persist();
      setTimeout(sync, 0);
    } else status('Sign in to sync.', false);
  });
  $('signin').onclick = async () => {
    const { error } = await sb.auth.signInWithOtp({ email: $('email').value, options: { emailRedirectTo: location.origin + location.pathname } });
    status(error ? error.message : 'Check your email for the sign-in link.', false);
  };
  $('signout').onclick = async () => {
    await sync();
    await sb.auth.signOut();
    rows = []; owner = ''; persist(); render();
  };
  setInterval(sync, 20000);
  addEventListener('focus', sync);
  addEventListener('online', sync);
}

addEventListener('storage', e => { if (e.key === 'w.rows') { rows = read('w.rows', rows).map(migrateRow); render(); } });
if (first) persist();
drawTimer();
render();
