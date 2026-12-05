(function (root) {
  const SCHEMA_VERSION = 2;
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const gap = (s, now) => Math.round((Date.parse(s) - Date.parse(iso(now))) / 864e5);
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function dmy(d, m, now) {
    let x = new Date(now.getFullYear(), m, d);
    if (x.getDate() !== d || x.getMonth() !== m) return '';
    if (iso(x) < iso(now)) x.setFullYear(x.getFullYear() + 1);
    return iso(x);
  }

  function findDateMatch(s, now) {
    let m;
    if ((m = s.match(/\b(\d{4}-\d\d-\d\d)\b/))) return { date: m[1], raw: m[0], index: m.index };
    if ((m = s.match(/\b(today|tonight)\b/i))) return { date: iso(now), raw: m[0], index: m.index };
    if ((m = s.match(/\btomorrow\b/i))) return { date: iso(plus(now, 1)), raw: m[0], index: m.index };
    if ((m = s.match(/\bin\s+(\d{1,3})\s+days?\b/i))) return { date: iso(plus(now, +m[1])), raw: m[0], index: m.index };
    if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i))) {
      const date = dmy(+m[1], MON.indexOf(m[2].toLowerCase()), now);
      if (date) return { date, raw: m[0], index: m.index };
    }
    if ((m = s.match(/\b(?:on|due|by)\s+(\d{1,2})\/(\d{1,2})\b/i))) {
      const date = dmy(+m[1], m[2] - 1, now);
      if (date) return { date, raw: m[0], index: m.index };
    }
    if ((m = s.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/i))) {
      const idx = DAYS.indexOf(m[1].toLowerCase()) !== -1 ? DAYS.indexOf(m[1].toLowerCase()) : SHORT_DAYS.indexOf(m[1].toLowerCase());
      return { date: iso(plus(now, (idx - now.getDay() + 7) % 7 || 7)), raw: m[0], index: m.index };
    }
    return null;
  }

  function findTimeMatch(s) {
    let m = s.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (m) {
      let h = +m[1], min = m[2] ? +m[2] : 0;
      const ap = m[3].toLowerCase();
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (h >= 0 && h < 24 && min >= 0 && min < 60) {
        return { time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, raw: m[0] };
      }
    }
    m = s.match(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (m) return { time: `${String(+m[1]).padStart(2, '0')}:${m[2]}`, raw: m[0] };
    return null;
  }

  function findRepeatMatch(s) {
    let m;
    if ((m = s.match(/\bevery\s+(\d+)\s+(days?|weeks?|months?)\b/i))) {
      return { repeat: `every ${m[1]} ${m[2].toLowerCase()}`, raw: m[0] };
    }
    if ((m = s.match(/\bevery\s+(day|week|month|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i))) {
      return { repeat: `every ${m[1].toLowerCase()}`, raw: m[0] };
    }
    if ((m = s.match(/\b(daily|weekly|monthly)\b/i))) {
      return { repeat: m[1].toLowerCase(), raw: m[0] };
    }
    return null;
  }

  function parseItem(raw) {
    const done = /^\[x\]/i.test(raw);
    let t = raw.replace(/^([-*•]|\[[ x]?\])\s*/i, '').trim();
    let qty = 1;
    const qm = t.match(/^(\d+)\s*[x×]\s+(.+)$/i);
    if (qm) { qty = Math.max(1, +qm[1]); t = qm[2].trim(); }
    return { t, d: done, ...(qty > 1 ? { qty } : {}) };
  }

  const AREAS = [
    ['Money', /[+\-]?[$€£]\s?\d|\b(rent|insurance|bill|invoice|budget|pay|salary|income|subscription|expense)\b/i],
    ['Work', /\b(report|meeting|shift|roster|client|tutor\w*|work|slides|standup|deadline|assignment|university|coursework)\b/i],
    ['Family', /\b(mum|mom|dad|grandma|grandpa|family|kids|brother|sister|birthday)\b/i],
    ['Home', /\b(groceries|grocery|clean\w*|paint|plumber|garden|kitchen|laundry|bookshelf|fix|skincare|routine)\b/i]
  ];

  const COL_ALIASES = {
    inbox: 'Inbox', today: 'Today', 'this-week': 'This week', thisweek: 'This week',
    later: 'Later', ideas: 'Ideas', someday: 'Someday', weekend: 'Weekend'
  };

  function parseCapture(raw, now = new Date(), ignored = new Set()) {
    const text = String(raw || '').trim();
    const lines = text.split('\n').map(x => x.trim()).filter(Boolean);
    let head = lines.shift() || '';
    const tokens = [];
    const stripToken = (id, kind, rawStr, label, value) => {
      tokens.push({ id, kind, raw: rawStr, label, value });
      if (ignored.has(id)) return false;
      head = head.replace(rawStr, ' ').replace(/\s{2,}/g, ' ').trim();
      return true;
    };

    let area = '', areaWhy = '';
    let priority = 4, importance = 'low', urgency = 'low';
    let column = '', columnExplicit = false;
    let estimateMin = 0;
    let explicitType = '';
    let projectName = '';
    let labels = [];
    let pinned = false;
    let income = false;

    // 1. !type (e.g. !habit, !project, !note, !task, !checklist)
    const typeM = head.match(/(?:^|\s)(!(task|project|checklist|habit|note|amount|countdown))(?=\s|$)/i);
    if (typeM) {
      const val = typeM[2].toLowerCase();
      if (stripToken(`type:${typeM[1]}`, 'type', typeM[1], `Type: ${val}`, val)) explicitType = val;
    }

    // 2. !pin / !urgent
    const pinM = head.match(/(?:^|\s)(!pin|!urgent|📌)(?=\s|$)/i);
    if (pinM) {
      if (stripToken(`pin:${pinM[1]}`, 'pin', pinM[1], 'Pinned', true)) pinned = true;
    }

    // 3. #area
    const areaRe = /(?:^|\s)(#([a-z0-9_-]+))/gi;
    let am;
    while ((am = areaRe.exec(text.split('\n')[0])) !== null) {
      const rawTag = am[1], tag = am[2].toLowerCase();
      if (tag === 'income') {
        if (stripToken(`income:${rawTag}`, 'flow', rawTag, 'Income', 'in')) { income = true; area = area || 'Money'; }
      } else {
        const mapped = tag[0].toUpperCase() + tag.slice(1);
        if (stripToken(`area:${rawTag}`, 'area', rawTag, `Area: ${mapped}`, mapped)) { area = mapped; areaWhy = 'tag'; }
      }
    }

    // 4. @labels (multi)
    const labelMatches = [...(text.split('\n')[0].matchAll(/(?:^|\s)(@([a-z0-9_-]+))/gi))];
    for (const lm of labelMatches) {
      const rawLbl = lm[1], lbl = lm[2].toLowerCase();
      if (stripToken(`label:${rawLbl}`, 'label', rawLbl, `@${lbl}`, lbl)) {
        if (!labels.includes(lbl)) labels.push(lbl);
      }
    }

    // 5. +project
    const projM = head.match(/(?:^|\s)(\+([a-z0-9_-]+))(?=\s|$)/i);
    if (projM) {
      const pName = projM[2];
      if (stripToken(`proj:${projM[1]}`, 'project', projM[1], `Project: ${pName}`, pName)) projectName = pName;
    }

    // 6. p1-p4 priority
    const priM = head.match(/(?:^|\s)(p([1-4]))(?=\s|$)/i);
    if (priM) {
      const p = +priM[2];
      if (stripToken(`pri:${priM[1]}`, 'priority', priM[1], `Priority: P${p}`, p)) {
        priority = p;
        importance = p <= 2 ? 'high' : 'low';
        urgency = (p === 1 || p === 3) ? 'high' : 'low';
      }
    }

    // 7. /column
    const colM = head.match(/(?:^|\s)(\/([a-z0-9_-]+))(?=\s|$)/i);
    if (colM) {
      const rawCol = colM[1], key = colM[2].toLowerCase();
      const colName = COL_ALIASES[key] || (key[0].toUpperCase() + key.slice(1));
      if (stripToken(`col:${rawCol}`, 'column', rawCol, `Column: ${colName}`, colName)) {
        column = colName;
        columnExplicit = true;
      }
    }

    // 8. ~90m / ~2h estimate
    const estM = head.match(/(?:^|\s)(~(\d+(?:\.\d+)?)(m|min|h|hr|hrs))(?=\s|$)/i);
    if (estM) {
      const num = parseFloat(estM[2]);
      const unit = estM[3].toLowerCase();
      const mins = Math.round(unit.startsWith('h') ? num * 60 : num);
      if (stripToken(`est:${estM[1]}`, 'estimate', estM[1], `Est: ${estM[2]}${unit[0]}`, mins)) {
        estimateMin = mins;
      }
    }

    // 9. Repeat schedule
    let repeat = '';
    const repM = findRepeatMatch(head);
    if (repM) {
      if (stripToken(`rep:${repM.raw}`, 'repeat', repM.raw, `Repeat: ${repM.repeat}`, repM.repeat)) {
        repeat = repM.repeat;
      }
    }

    // 10. Date & Time
    let dueDate = '', startTime = '';
    const dateM = findDateMatch(head, now);
    if (dateM) {
      if (stripToken(`date:${dateM.raw}`, 'date', dateM.raw, `Due: ${dateM.date}`, dateM.date)) {
        dueDate = dateM.date;
      }
    }
    const timeM = findTimeMatch(head);
    if (timeM) {
      if (stripToken(`time:${timeM.raw}`, 'time', timeM.raw, `Time: ${timeM.time}`, timeM.time)) {
        startTime = timeM.time;
      }
    }

    let title = head.trim() || 'Untitled';
    const hex = [...new Set((text.match(/#[0-9a-f]{6}\b/gi) || []))];
    const cool = text.match(/coolors\.co\/(?:palette\/)?((?:[0-9a-f]{6}-){2,9}[0-9a-f]{6})/i);
    const money = text.match(/(\+)?\s*([$€£]\s?\d[\d,]*(?:\.\d{1,2})?)/);
    const bullets = lines.filter(l => /^([-*•]|\[[ x]?\])/i.test(l)).length;
    const listy = /\b(list|groceries|grocery|shopping|pack\w*|checklist|to-?do|ideas for|routine)\b/i.test(title);
    const inline = title.match(/^([^:]{2,40}):\s*([^,]+(,[^,]+)+)$/);

    const c = {
      schemaVersion: SCHEMA_VERSION,
      title,
      body: '',
      items: [],
      subtasks: [],
      log: [],
      startDate: '',
      dueDate,
      date: dueDate,
      startTime,
      endTime: '',
      time: startTime,
      estimateMin,
      loggedMin: 0,
      priority,
      importance,
      urgency,
      labels,
      projectName,
      projectId: '',
      repeat,
      blockedBy: [],
      archived: false,
      history: [],
      amount: '',
      flow: 'out',
      pinned,
      colours: [],
      url: '',
      type: explicitType || 'task',
      why: explicitType ? 'explicit !type' : 'single line'
    };

    const asList = arr => arr.map(parseItem).filter(i => i.t);

    if (!explicitType) {
      if (cool || hex.length >= 3) {
        c.type = 'palette'; c.why = 'colour codes';
        c.colours = cool ? cool[1].split('-').map(h => '#' + h) : hex;
        c.title = cool && /https?:/.test(title) ? 'Colour palette' : title.replace(/#[0-9a-f]{6}\b/gi, '').trim() || 'Colour palette';
        c.body = lines.filter(l => !/coolors|#[0-9a-f]{6}/i.test(l)).join('\n');
      } else if (/^https?:\/\/\S+$/i.test(title)) {
        c.type = 'link'; c.why = 'web address'; c.url = title;
        c.title = title.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0];
        c.body = lines.join('\n');
      } else if (bullets || inline || (listy && lines.length)) {
        c.type = 'checklist'; c.why = bullets ? 'bulleted lines' : 'list wording';
        if (inline) { c.title = inline[1].trim(); c.items = asList([...inline[2].split(','), ...lines]); }
        else c.items = asList(lines);
      } else if (/\bhabit\b/i.test(text) || (repeat && /\b(walk|exercise|workout|meditate|read|stretch|water|journal)\b/i.test(title))) {
        c.type = 'habit'; c.why = 'habit pattern';
        c.dueDate = ''; c.date = '';
        c.body = lines.join('\n');
      } else if (money) {
        c.type = 'amount'; c.why = 'money value';
        c.amount = money[2].replace(/\s+/g, '');
        c.flow = (money[1] === '+' || income || /\b(salary|income|paycheck|refund|earned)\b/i.test(text)) ? 'in' : 'out';
        c.title = title.replace(money[0], '').trim() || 'Amount';
        c.body = lines.join('\n');
      } else if (dueDate && /\b(birthday|holiday|trip|flight|exam|wedding|anniversary|concert|deadline)\b/i.test(title)) {
        c.type = 'countdown'; c.why = 'dated event';
        c.body = lines.join('\n');
      } else if (lines.length || title.length > 90) {
        c.type = 'note'; c.why = 'longer text';
        c.body = lines.join('\n');
        if (!lines.length) { c.title = title.slice(0, 40) + '…'; c.body = title; }
      } else if (/\b(someday|idea|learn|dream|maybe)\b/i.test(title)) {
        c.type = 'note'; c.why = 'idea wording';
      }
    } else {
      c.body = lines.join('\n');
    }

    if (!area) {
      const matchedArea = AREAS.find(a => a[1].test(text));
      c.area = matchedArea ? matchedArea[0] : 'Me';
    } else {
      c.area = area;
    }

    if (columnExplicit) {
      c.column = column;
    } else if (/\bsomeday|one day|dream\b/i.test(text)) {
      c.column = 'Someday';
    } else if (/\bideas?\b|\bmaybe\b/i.test(text) || c.type === 'palette') {
      c.column = 'Ideas';
    } else if (/\bweekend\b/i.test(text)) {
      c.column = 'Weekend';
    } else if (c.dueDate) {
      c.column = gap(c.dueDate, now) <= 0 ? 'Today' : gap(c.dueDate, now) <= 7 ? 'This week' : 'Later';
    } else if (/\blearn\b/i.test(text)) {
      c.column = 'Someday';
    } else {
      c.column = c.type === 'task' ? 'Inbox' : 'Today';
    }

    return { card: c, tokens };
  }

  function classify(raw, now = new Date(), areaOverride = '') {
    const { card } = parseCapture(raw, now);
    if (areaOverride) card.area = areaOverride;
    return card;
  }

  function migrateRow(r) {
    if (!r || r.kind) return r;
    if (r.schemaVersion >= SCHEMA_VERSION) return r;
    const dueDate = r.dueDate || r.date || '';
    const startTime = r.startTime || r.time || '';
    const priority = r.priority || 4;
    return {
      ...r,
      schemaVersion: SCHEMA_VERSION,
      dueDate,
      date: dueDate,
      startDate: r.startDate || '',
      startTime,
      endTime: r.endTime || '',
      time: startTime,
      estimateMin: r.estimateMin || 0,
      loggedMin: r.loggedMin || 0,
      priority,
      importance: r.importance || (priority <= 2 ? 'high' : 'low'),
      urgency: r.urgency || ((priority === 1 || priority === 3) ? 'high' : 'low'),
      labels: Array.isArray(r.labels) ? r.labels : [],
      subtasks: Array.isArray(r.subtasks) ? r.subtasks : [],
      blockedBy: Array.isArray(r.blockedBy) ? r.blockedBy : [],
      repeat: r.repeat || '',
      projectId: r.projectId || '',
      projectName: r.projectName || '',
      archived: !!r.archived,
      history: Array.isArray(r.history) ? r.history : []
    };
  }

  function parseMoney(s) {
    if (!s) return 0;
    const n = parseFloat(String(s).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  function merge(a, b) {
    const m = new Map(a.map(x => [x.id, migrateRow(x)]));
    for (const y of b) {
      const my = migrateRow(y);
      const x = m.get(my.id);
      if (!x || my.updated > x.updated) m.set(my.id, my);
    }
    return [...m.values()];
  }

  const api = { SCHEMA_VERSION, iso, plus, gap, parseMoney, parseCapture, classify, migrateRow, merge };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
