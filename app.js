// The tool around the dashboard: saved months and the upload step.
(function () {
  const $ = (i) => document.getElementById(i);
  const COLS = PJingest.COLS;
  const PART = 150;
  const F = window.pjFmt;
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) Object.entries(props).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    });
    kids.flat().forEach((c) => { if (c != null && c !== false) el.append(c instanceof Node ? c : String(c)); });
    return el;
  }
  const monthEnd = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
  const when = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'}); };
  const span = (a, b) => (!a ? '' : a === b ? F.monthLong(a) : a.slice(0, 4) === b.slice(0, 4) ? d3.utcFormat('%B')(new Date(a + '-01T00:00:00Z')) + ' to ' + F.monthLong(b) : F.monthLong(a) + ' to ' + F.monthLong(b));
  const plural = (n, one, many) => F.int(n) + ' ' + (n === 1 ? one : many || one + 's');

  // ---------- state ----------
  let db = null, user = null, canWrite = null, myId = null;
  const months = new Map();   // id -> data
  const parts = new Map();    // doc id -> data
  let uploads = [];
  let gotMonths = false, gotParts = false;
  const good = new Map();     // month -> {key, rows} last complete assembly
  let names = {};
  let shownMonths = [];

  // ---------- tabs ----------
  const TABS = ['dashboard', 'update'];
  function showTab() {
    let t = (location.hash || '#dashboard').slice(1).split('/')[0];
    if (!TABS.includes(t)) t = 'dashboard';
    TABS.forEach((x) => { $(x).hidden = x !== t; });
    document.querySelectorAll('nav.tabs a').forEach((a) => { if (a.dataset.tab === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    dash.setVisible(t === 'dashboard' && shownMonths.length > 0);
  }
  window.addEventListener('hashchange', showTab);

  // ---------- assembling the register from saved months ----------
  function rowsOf(m) {
    const key = m.month + '~' + m.batch;
    const ps = [];
    for (let i = 0; i < (m.parts || 0); i++) { const p = parts.get(key + '~' + i); if (!p) return null; ps.push(p); }
    const out = [];
    ps.forEach((p) => {
      const cols = Array.isArray(p.cols) ? p.cols : COLS;
      (p.rows || []).forEach((arr) => { const o = {}; cols.forEach((c, i) => { o[c] = arr[i] ?? null; }); out.push(o); });
    });
    return out;
  }
  function assemble() {
    if (!gotMonths || !gotParts) return;
    const list = [...months.values()].filter((m) => m && m.complete).sort((a, b) => (a.month < b.month ? -1 : 1));
    const rows = [], used = [];
    let waiting = false;
    list.forEach((m) => {
      const key = m.month + '~' + m.batch;
      let r = good.get(m.month);
      if (!r || r.key !== key) {
        const fresh = rowsOf(m);
        if (fresh) { r = {key, rows: fresh}; good.set(m.month, r); }
        else waiting = true;
      }
      if (r) { rows.push(...r.rows); used.push(m.month); }
    });
    const sig = used.join(',') + '|' + used.map((x) => good.get(x).key).join(',');
    if (sig !== assemble.sig) {
      assemble.sig = sig;
      shownMonths = used;
      dash.setSource('register', rows);
      $('dash-empty').hidden = used.length > 0;
      $('dash-root').hidden = used.length === 0;
      showTab();
    }
    $('meta').dataset.waiting = waiting ? '1' : '';
    drawMeta();
  }

  // ---------- header ----------
  async function resolveNames(ids) {
    ids = [...new Set(ids.filter(Boolean))].filter((i) => !(i in names));
    if (!ids.length || !user || !user.profiles) return;
    try { const ps = await user.profiles(ids); Object.entries(ps || {}).forEach(([k, v]) => { names[k] = (v && v.name) || ''; }); } catch (e) { /* names stay blank */ }
  }
  const nameOf = (id) => (id && names[id]) || 'Someone';
  async function drawMeta() {
    const last = uploads[0];
    if (last) await resolveNames([last.by]);
    const el = $('meta');
    if (!db) return;
    if (!gotMonths || !gotParts) { el.textContent = 'Loading the saved register…'; return; }
    const bits = [];
    if (shownMonths.length) bits.push('Showing ' + span(shownMonths[0], shownMonths[shownMonths.length - 1]));
    else bits.push('No complete months saved yet');
    if (last) bits.push('last updated ' + when(last.at) + ' by ' + nameOf(last.by));
    if (el.dataset.waiting) bits.push('a new upload is still arriving');
    el.textContent = bits.join(' · ');
  }

  // ---------- loading ----------
  function failLoad(msg) { $('meta').textContent = msg; }
  async function start() {
    try { db = await window.claude?.use?.('db'); } catch (e) { db = null; }
    try { user = await window.claude?.use?.('user'); } catch (e) { user = null; }
    if (!db) {
      failLoad('The saved register opens when this page is viewed in Claude while signed in.');
      $('dash-empty').hidden = false; $('dash-root').hidden = true;
      $('dash-empty').querySelector('b').textContent = 'The saved register can’t be opened here';
      $('dash-empty').lastChild.textContent = 'Open this page in Claude while signed in to see the dashboard.';
      setPerm(); return;
    }
    if (user) {
      try { myId = await user.id(); } catch (e) { myId = null; }
      try { const c = await user.can('data.write'); canWrite = c === true ? true : c === false ? false : null; } catch (e) { canWrite = null; }
    }
    setPerm();
    const timer = setTimeout(() => { if (!gotMonths || !gotParts) failLoad('The saved register is taking a while to load. It may not be reachable just now.'); }, 10000);
    db.collection('months').onSnapshot((s) => {
      months.clear(); s.docs.forEach((d) => months.set(d.id, d.data()));
      if (!s.metadata.fromCache) gotMonths = true;
      if (gotMonths && gotParts) clearTimeout(timer);
      assemble(); drawMonths(); drawResultActions();
    }, () => { clearTimeout(timer); failLoad('The saved months could not be loaded. Reload the page to try again.'); });
    db.collection('register').onSnapshot((s) => {
      parts.clear(); s.docs.forEach((d) => parts.set(d.id, d.data()));
      if (!s.metadata.fromCache) gotParts = true;
      if (gotMonths && gotParts) clearTimeout(timer);
      assemble();
    }, () => { clearTimeout(timer); failLoad('The saved register could not be loaded. Reload the page to try again.'); });
    db.collection('uploads').orderBy('at', 'desc').limit(12).onSnapshot((s) => {
      uploads = s.docs.map((d) => ({id: d.id, ...d.data()}));
      drawHistory(); drawMeta();
    }, () => {});
  }

  // ---------- permissions ----------
  function setPerm() {
    const p = $('perm'), drop = $('drop'), inp = $('file');
    let msg = '';
    if (!db) msg = 'Uploads work when this page is open in Claude while signed in.';
    else if (canWrite === false) msg = 'You can see the data but not add to it. The owner can give you Contributor access to upload.';
    p.textContent = msg;
    const off = !db || canWrite === false;
    inp.disabled = off; drop.style.opacity = off ? '.55' : ''; drop.style.cursor = off ? 'default' : '';
    drawMonths();
  }
  function refused(e) {
    if (e && e.code === 'invalid_argument') { canWrite = false; setPerm(); return 'Your access lets you view the data but not change it.'; }
    if (e && e.code === 'quota_exceeded') return 'The store is full. Remove old months before adding more.';
    if (e && e.code === 'resource_exhausted') return 'Too many changes at once. Wait a minute and try again.';
    return 'That didn’t save. Check your connection and try again.';
  }

  // ---------- reading a file ----------
  let pending = null; // {file, res, byMonth, choices}
  const drop = $('drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); if (!$('file').disabled) drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => { if ($('file').disabled) return; const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) readFile(f); });
  $('file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) readFile(f); e.target.value = ''; });

  async function readFile(file) {
    const box = $('result');
    box.replaceChildren(h('p', {class: 'sub2', role: 'status'}, 'Checking ' + file.name + '…'));
    let res;
    try { res = await PJingest.read(file); } catch (e) { res = {fatal: 'This file could not be read. If it is an Excel file, open it and save it again as .xlsx, or save it as .csv.'}; }
    if (res.fatal) { pending = null; box.replaceChildren(h('div', {class: 'badline', role: 'alert'}, h('b', null, file.name + ' can’t be used. '), res.fatal)); return; }
    const byMonth = {};
    res.rows.forEach((r) => { const m = r['Invoice Date'].slice(0, 7); (byMonth[m] = byMonth[m] || []).push(r); });
    const ms = Object.keys(byMonth).sort();
    const choices = {};
    ms.forEach((m, i) => {
      const rows = byMonth[m], saved = months.get(m);
      const last = rows.reduce((a, r) => (r['Invoice Date'] > a ? r['Invoice Date'] : a), '');
      const fullEnd = new Date(Date.parse(monthEnd(m)) - 2 * 864e5).toISOString().slice(0, 10);
      const same = saved && saved.lines === rows.length && Math.abs((saved.net || 0) - netOf(rows)) < 1;
      if (same) choices[m] = 'skip';
      else if (saved && saved.lines > rows.length) choices[m] = 'skip';
      else choices[m] = i < ms.length - 1 || (last >= fullEnd && !res.truncated) ? 'complete' : 'hold';
    });
    const seen = new Map(); const dups = [];
    res.rows.forEach((r, i) => { const k = JSON.stringify(r); if (seen.has(k)) dups.push(i); else seen.set(k, i); });
    pending = {file, res, byMonth, months: ms, choices, dups: dups.length};
    drawResult();
  }
  const netOf = (rows) => rows.reduce((a, r) => a + (Number(r['Gross Sales']) || 0), 0);

  function drawResult() {
    const box = $('result');
    if (!pending) { box.replaceChildren(); return; }
    const {file, res, byMonth, months: ms, choices} = pending;
    const kids = [];
    const ok = res.rows.length, bad = res.problems.length;
    kids.push(h('h3', null, ok ? F.int(ok) + ' lines are ready to save' + (bad ? ', and ' + plural(bad, 'row has', 'rows have') + ' a problem' : '') : 'No lines in this file can be saved'));
    kids.push(h('p', {class: 'sub2'}, file.name + (res.sheet ? ', sheet “' + res.sheet + '”' : '') + (ms.length ? '. Invoice dates run from ' + F.monthLong(ms[0]) + ' to ' + F.monthLong(ms[ms.length - 1]) + '.' : '.')));
    const chips = h('div', {class: 'chips'},
      h('span', {class: 'chip ok'}, F.int(ok) + ' good lines'),
      h('span', {class: 'chip' + (bad ? ' bad' : '')}, plural(bad, 'row', 'rows') + ' with a problem'),
      res.blank ? h('span', {class: 'chip'}, plural(res.blank, 'blank row') + ' skipped') : null,
      res.notes ? h('span', {class: 'chip'}, plural(res.notes, 'note row') + ' skipped') : null);
    kids.push(chips);
    if (res.truncated) kids.push(h('div', {class: 'warn'}, 'The file says the export was cut short. Lines after the cut are not in it, so the last month is likely incomplete.'));
    if (res.missingOpt.length) kids.push(h('div', {class: 'warn'}, 'These columns aren’t in the file, so the views that use them will be blank: ' + res.missingOpt.join(', ') + '.'));
    if (res.dayFirst) kids.push(h('div', {class: 'warn'}, 'Dates written like 03-04-2023 were read day first, as 3 April 2023.'));
    if (pending.dups) kids.push(h('div', {class: 'warn'}, plural(pending.dups, 'line is an exact copy', 'lines are exact copies') + ' of another line in this file. They are kept, since a register can repeat a line, but check the export if that looks wrong.'));

    if (ms.length) {
      const tb = h('tbody');
      ms.forEach((m) => {
        const rows = byMonth[m];
        const saved = months.get(m);
        const net = netOf(rows);
        const first = rows.reduce((a, r) => (r['Invoice Date'] < a ? r['Invoice Date'] : a), '9999');
        const last = rows.reduce((a, r) => (r['Invoice Date'] > a ? r['Invoice Date'] : a), '');
        let note = 'New month';
        if (saved) {
          const same = saved.lines === rows.length && Math.abs((saved.net || 0) - net) < 1;
          if (same) note = 'Same as the saved copy, so there is nothing to change';
          else if (saved.lines > rows.length) note = 'This file has fewer lines than the saved copy (' + F.int(rows.length) + ' against ' + F.int(saved.lines) + '), so the saved copy is kept unless you choose to save';
          else note = 'Replaces the saved copy (' + plural(saved.lines, 'line') + ')';
        } else if (+first.slice(8, 10) > 4) note = 'New month. It starts on ' + F.day(first) + ', so its first days may be missing from this file';
        const sel = h('select', {'aria-label': 'What to do with ' + F.monthLong(m), onchange: (e) => { choices[m] = e.target.value; drawResultActions(); }},
          h('option', {value: 'complete'}, 'Save as complete'),
          h('option', {value: 'hold'}, 'Save, but hold back'),
          h('option', {value: 'skip'}, 'Don’t save'));
        sel.value = choices[m];
        tb.append(h('tr', null,
          h('td', {'data-l': 'Month'}, h('b', null, F.monthLong(m)), h('div', {class: 'sub2'}, F.day(first) + ' to ' + F.day(last))),
          h('td', {class: 'num', 'data-l': 'Lines'}, F.int(rows.length)),
          h('td', {class: 'num', 'data-l': 'Net sales'}, F.inr(net)),
          h('td', {'data-l': 'Compared'}, note),
          h('td', {'data-l': 'Save as'}, sel)));
      });
      kids.push(h('table', {class: 'stack'}, h('thead', null, h('tr', null, h('th', null, 'Month'), h('th', {class: 'num'}, 'Lines'), h('th', {class: 'num'}, 'Net sales'), h('th', null, 'Compared with what’s saved'), h('th', null, 'Save as'))), tb));
      kids.push(h('p', {class: 'sub2'}, '“Hold back” saves a month that isn’t finished yet without showing it, so a half month doesn’t look like a fall in sales. Saving a month replaces whatever is saved for it.'));
    }
    if (bad) {
      const tb = h('tbody');
      res.problems.slice(0, 100).forEach((p) => tb.append(h('tr', null, h('td', {class: 'num', 'data-l': 'Row'}, String(p.row)), h('td', {'data-l': 'Invoice'}, p.invoice || '—'), h('td', {'data-l': 'Customer'}, p.customer || '—'), h('td', {'data-l': 'Problem'}, p.reason))));
      kids.push(h('h3', {style: 'margin-top:20px;font-size:17px'}, 'Rows not saved'));
      kids.push(h('p', {class: 'sub2'}, 'Fix these in the billing system or the file, then upload it again.' + (bad > 100 ? ' The first 100 of ' + F.int(bad) + ' are shown; the download has all of them.' : '')));
      kids.push(h('table', {class: 'stack'}, h('thead', null, h('tr', null, h('th', {class: 'num'}, 'Row'), h('th', null, 'Invoice'), h('th', null, 'Customer'), h('th', null, 'Problem'))), tb));
    }
    kids.push(h('div', {class: 'actions', id: 'res-actions'}));
    kids.push(h('div', {class: 'msgline', id: 'save-msg', role: 'status'}));
    box.replaceChildren(...kids);
    drawResultActions();
  }
  function drawResultActions() {
    const bar = $('res-actions');
    if (!bar || !pending) return;
    const {choices, byMonth, res} = pending;
    const pick = Object.keys(choices).filter((m) => choices[m] !== 'skip');
    const n = pick.reduce((a, m) => a + byMonth[m].length, 0);
    const repl = pick.filter((m) => months.get(m)).map((m) => {
      const o = months.get(m), rows = byMonth[m];
      return F.monthLong(m) + ': ' + plural(o.lines, 'line') + ', ' + F.inr(o.net) + ' saved now, becomes ' + plural(rows.length, 'line') + ', ' + F.inr(netOf(rows)) + (o.complete && pending.choices[m] !== 'complete' ? ', and it will be hidden from the dashboard' : '');
    });
    if (pending.asking && !saving) {
      const box = h('div', {class: 'warn ask'}, h('b', null, 'This replaces saved data for ' + plural(repl.length, 'month') + '.'), h('ul', null, ...repl.map((t) => h('li', null, t))), h('div', null, 'The old copy of these months is deleted when you confirm.'));
      const yes = h('button', {class: 'go', type: 'button', onclick: () => { pending.asking = false; doSave(); }}, 'Yes, replace and save');
      const back = h('button', {class: 'btn2', type: 'button', onclick: () => { pending.asking = false; drawResultActions(); }}, 'Go back');
      bar.replaceChildren(box, yes, back);
      return;
    }
    const save = h('button', {class: 'go', type: 'button', disabled: !n || !db || canWrite === false || saving, onclick: () => { if (repl.length) { pending.asking = true; drawResultActions(); } else doSave(); }}, saving ? 'Saving…' : n ? 'Save ' + plural(n, 'line') : 'Nothing to save');
    const cancel = h('button', {class: 'btn2', type: 'button', disabled: saving, onclick: () => { pending = null; drawResult(); }}, 'Discard');
    const dl = res.problems.length ? h('button', {class: 'btn2', type: 'button', onclick: (e) => downloadProblems(e.target)}, 'Download the problem rows (.csv)') : null;
    bar.replaceChildren(...[save, cancel, dl].filter(Boolean));
  }
  const csvCell = (v) => { const s = v == null ? '' : String(v); const t = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  async function save(name, text, btn, msgEl) {
    try {
      const d = await window.claude?.use?.('downloads');
      if (!d) throw {code: 'unavailable'};
      await d.save({filename: name, data: text});
      if (msgEl) msgEl.textContent = '';
    } catch (e) {
      if (msgEl) msgEl.textContent = e && e.code === 'declined' ? '' : 'Downloads aren’t available in this view.';
    }
  }
  window.pjSave = save;
  function downloadProblems(btn) {
    const rows = [['Row', 'Invoice No', 'Customer Name', 'Problem']].concat(pending.res.problems.map((p) => [p.row, p.invoice, p.customer, p.reason]));
    save('register-problem-rows.csv', rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n', btn, $('save-msg'));
  }
  $('tmpl').addEventListener('click', (e) => save('sales-register-template.csv', COLS.map(csvCell).join(',') + '\r\n', e.target, $('tmpl-msg')));
  $('req-cols').replaceChildren(...PJingest.REQUIRED.map((c) => h('li', null, h('b', null, c))));

  // ---------- saving ----------
  let saving = false;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  async function doSave() {
    if (!pending || saving) return;
    const {file, res, byMonth, choices} = pending;
    const pick = Object.keys(choices).filter((m) => choices[m] !== 'skip').sort();
    if (!pick.length) return;
    saving = true; drawResultActions();
    const msg = $('save-msg'); msg.className = 'msgline';
    const upId = newId();
    const at = new Date().toISOString();
    const done = []; let replaced = 0, savedLines = 0, held = 0;
    try {
      for (const m of pick) {
        msg.textContent = 'Saving ' + F.monthLong(m) + '…';
        const rows = byMonth[m];
        const batch = newId();
        const n = Math.ceil(rows.length / PART);
        for (let i = 0; i < n; i++) {
          const chunk = rows.slice(i * PART, (i + 1) * PART).map((r) => COLS.map((c) => r[c] ?? null));
          await db.doc('register/' + m + '~' + batch + '~' + i).set({month: m, batch, part: i, parts: n, cols: COLS, rows: chunk});
        }
        const old = months.get(m);
        const last = rows.reduce((a, r) => (r['Invoice Date'] > a ? r['Invoice Date'] : a), '');
        await db.doc('months/' + m).set({month: m, batch, parts: n, lines: rows.length, complete: choices[m] === 'complete', by: myId || '', at, file: file.name, upload: upId, net: Math.round(netOf(rows) * 100) / 100, lastDate: last});
        if (old) replaced++;
        await dropBatch(m, old || {}, batch);
        done.push(m); savedLines += rows.length; if (choices[m] !== 'complete') held += rows.length;
      }
      await db.doc('uploads/' + upId).set({at, by: myId || '', file: file.name, months: done, lines: savedLines, held, rejected: res.problems.length, replaced});
      msg.className = 'msgline good';
      msg.textContent = 'Saved ' + plural(savedLines, 'line') + ' for ' + plural(done.length, 'month') + '. ' + (held === savedLines ? 'They are held back, so the dashboard doesn’t show them yet.' : 'The dashboard now uses them' + (held ? ', apart from the months held back' : '') + '.');
      pending = null;
      setTimeout(() => { $('result').replaceChildren(msg); }, 0);
    } catch (e) {
      msg.className = 'msgline bad';
      msg.textContent = (done.length ? 'Saved ' + done.map(F.monthLong).join(', ') + ', then stopped. ' : '') + refused(e);
    } finally {
      saving = false; drawResultActions();
    }
  }
  async function dropBatch(m, old, keep) {
    const ids = new Set();
    for (let i = 0; i < (old.parts || 0); i++) ids.add(m + '~' + old.batch + '~' + i);
    for (const [id, p] of parts) if (p && p.month === m && p.batch !== keep) ids.add(id);
    for (const id of ids) { try { await db.doc('register/' + id).delete(); } catch (e) { /* a leftover part is never shown */ } }
  }

  // ---------- saved months ----------
  let confirmRemove = null;
  async function drawMonths() {
    const el = $('months');
    if (!el) return;
    if (!db) { el.replaceChildren(h('p', {class: 'sub2'}, 'Open this page in Claude while signed in to see what is saved.')); return; }
    if (!gotMonths) { el.replaceChildren(h('p', {class: 'sub2'}, 'Loading…')); return; }
    const list = [...months.values()].filter(Boolean).sort((a, b) => (a.month < b.month ? 1 : -1));
    if (!list.length) { el.replaceChildren(h('p', {class: 'sub2'}, 'Nothing saved yet. Upload a register above.')); return; }
    await resolveNames(list.map((m) => m.by));
    const edit = !!db && canWrite !== false;
    const tb = h('tbody');
    list.forEach((m) => {
      const acts = h('div', {class: 'confirm'});
      if (edit) {
        const what = F.monthLong(m.month) + ' (' + plural(m.lines, 'line') + ', ' + F.inr(m.net) + ')';
        const keep = h('button', {class: 'mini', type: 'button', onclick: () => { confirmRemove = null; drawMonths(); }}, 'Cancel');
        if (confirmRemove && confirmRemove.month === m.month && confirmRemove.kind === 'remove') {
          acts.classList.add('ask');
          acts.append(h('span', null, 'Delete ' + what + ' from the saved data? ' + (m.complete ? 'The dashboard loses this month' : 'It is held back, so the dashboard doesn’t change') + ', and only uploading the file again brings it back.'),
            h('button', {class: 'mini danger', type: 'button', onclick: () => removeMonth(m)}, 'Yes, delete'), keep);
        } else if (confirmRemove && confirmRemove.month === m.month && confirmRemove.kind === 'hold') {
          acts.classList.add('ask');
          acts.append(h('span', null, 'Hide ' + what + ' from the dashboard? It stays saved, and Mark complete shows it again.'),
            h('button', {class: 'mini danger', type: 'button', onclick: () => { confirmRemove = null; setComplete(m, false); }}, 'Yes, hide it'), keep);
        } else {
          acts.append(
            m.complete
              ? h('button', {class: 'mini', type: 'button', onclick: () => { confirmRemove = {month: m.month, kind: 'hold'}; drawMonths(); }}, 'Hold back')
              : h('button', {class: 'mini', type: 'button', onclick: () => setComplete(m, true)}, 'Mark complete'),
            h('button', {class: 'mini', type: 'button', onclick: () => { confirmRemove = {month: m.month, kind: 'remove'}; drawMonths(); }}, 'Remove'));
        }
      }
      tb.append(h('tr', null,
        h('td', {'data-l': 'Month'}, h('b', null, F.monthLong(m.month)), m.lastDate ? h('div', {class: 'sub2'}, 'to ' + F.day(m.lastDate)) : null),
        h('td', {class: 'num', 'data-l': 'Lines'}, F.int(m.lines)),
        h('td', {class: 'num', 'data-l': 'Net sales'}, F.inr(m.net)),
        h('td', {'data-l': 'Shown'}, h('span', {class: 'tag ' + (m.complete ? 'done' : 'hold')}, m.complete ? 'Complete' : 'Held back')),
        h('td', {'data-l': 'Saved'}, when(m.at) + ', ' + nameOf(m.by)),
        edit ? h('td', {'data-l': ''}, acts) : null));
    });
    const head = h('tr', null, h('th', null, 'Month'), h('th', {class: 'num'}, 'Lines'), h('th', {class: 'num'}, 'Net sales'), h('th', null, 'Shown'), h('th', null, 'Saved'), edit ? h('th', null, '') : null);
    el.replaceChildren(h('table', {class: 'stack'}, h('thead', null, head), tb));
  }
  async function setComplete(m, v) {
    const msg = $('months-msg'); msg.className = 'msgline'; msg.textContent = '';
    try { await db.doc('months/' + m.month).update({complete: v}); msg.className = 'msgline good'; msg.textContent = F.monthLong(m.month) + (v ? ' now shows on the dashboard.' : ' is held back from the dashboard.'); }
    catch (e) { msg.className = 'msgline bad'; msg.textContent = refused(e); }
  }
  async function removeMonth(m) {
    const msg = $('months-msg'); msg.className = 'msgline'; msg.textContent = 'Removing ' + F.monthLong(m.month) + '…';
    confirmRemove = null;
    try {
      await db.doc('months/' + m.month).delete();
      for (let i = 0; i < (m.parts || 0); i++) { try { await db.doc('register/' + m.month + '~' + m.batch + '~' + i).delete(); } catch (e) { /* ignore */ } }
      msg.className = 'msgline good'; msg.textContent = F.monthLong(m.month) + ' was removed. Upload it again to bring it back.';
    } catch (e) { msg.className = 'msgline bad'; msg.textContent = refused(e); }
    drawMonths();
  }

  // ---------- upload history ----------
  async function drawHistory() {
    const el = $('hist');
    if (!uploads.length) { el.replaceChildren(h('li', {class: 'm'}, 'None yet')); return; }
    await resolveNames(uploads.map((u) => u.by));
    el.replaceChildren(...uploads.map((u) => {
      const ms = (u.months || []).slice().sort();
      const label = ms.length ? span(ms[0], ms[ms.length - 1]) : 'no months';
      const bits = [plural(u.lines || 0, 'line') + ' saved'];
      if (u.held) bits.push(F.int(u.held) + ' held back');
      if (u.rejected) bits.push(plural(u.rejected, 'row') + ' with problems left out');
      return h('li', null, h('div', null, h('b', null, label), ', ' + bits.join(', ')), h('div', {class: 'm'}, when(u.at) + ' · ' + nameOf(u.by) + (u.file ? ' · ' + u.file : '')));
    }));
  }

  // ---------- go ----------
  dash.setSource('cityref', window.PJ_CITYREF || []);
  showTab();
  let tries = 0;
  const boot = () => {
    if (window.claude?.use) {
      start();
    } else if (++tries < 20) setTimeout(boot, 500);
    else { failLoad('The saved register opens when this page is viewed in Claude while signed in.'); setPerm(); }
  };
  boot();
})();
