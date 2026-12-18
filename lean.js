// Calm panels: short names, top 5 plus one "Others" row, one number per bar, findings as titles

// Short, readable names for products, groups and customers
window.pjShort = (name) => {
  let s = String(name || '').trim();
  if (/^Other \d+ /.test(s)) return s;
  s = s.replace(/^(Technical|Tech\.?)\s+/i, '');
  s = s.replace(/\s+\d+(\.\d+)?\s*x\s*\d+(\.\d+)?\s*(ltr|lit|l|kg|gm|g|ml)\b.*$/i, '');
  s = s.replace(/\s*\((?![^)]*\d)[^)]*\)\s*$/, '');
  s = s.replace(/\s*\(([A-Z]-\d+)\)\s*$/, '');
  s = s.replace(/[\s,]+(private|pvt\.?)\s+(limited|ltd\.?)$/i, '').replace(/[\s,]+(limited|ltd\.?)$/i, '');
  if (s === s.toUpperCase() && /[A-Z]{5,}/.test(s)) s = s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return s.replace(/\s+/g, ' ').trim();
};

window.pjLean = (g) => pjShort(g).replace(/\s*\d+(\.\d+)?\s*%/g, '').replace(/\s+(SC|EC|WG|WDG|SE|WP|SP|GR|CS|OD|ZC|SL|EW|FS|DS|DP)$/i, '').replace(/\s+/g, ' ').trim();

// One bar list for every ranked panel
function pjList(el, rows, opts = {}) {
  el.classList.add('blist');
  if (!rows.length) { el.textContent = opts.empty || 'Nothing for these filters.'; return; }
  const tip = pjTip(el);
  const max = d3.max(rows.filter((r) => !r.other), (r) => Math.abs(r.value)) || d3.max(rows, (r) => Math.abs(r.value)) || 1;
  const box = document.createElement('div'); box.className = 'bl';
  rows.forEach((r) => {
    const row = document.createElement('div'); row.className = 'bl-row' + (r.other ? ' other' : '') + (r.on ? ' on' : '') + (opts.picked && !r.on && !r.other ? ' dim' : '');
    const n = document.createElement('span'); n.className = 'bl-n'; n.textContent = r.label;
    const b = document.createElement('span'); b.className = 'bl-b';
    const i = document.createElement('i'); i.style.width = `calc((100% - 78px) * ${Math.max(0.012, Math.abs(r.value) / max).toFixed(4)})`;
    i.style.background = r.other ? 'var(--cds-chart-muted)' : (opts.color || dash.colors[0]);
    const v = document.createElement('b'); v.textContent = opts.fmt ? opts.fmt(r.value) : pjFmt.inr(r.value);
    if (r.other || !r.value) b.append(v); else b.append(i, v);
    row.append(n, b);
    if (r.tip) {
      row.addEventListener('mousemove', (ev) => tip.show(ev, r.tip));
      row.addEventListener('mouseleave', () => tip.hide());
    }
    if (r.click && !r.other) {
      row.tabIndex = 0; row.setAttribute('role', 'button'); row.style.cursor = 'pointer';
      row.onclick = r.click; row.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.click(); } };
    }
    box.appendChild(row);
  });
  el.replaceChildren(box, el.querySelector(':scope > .tip') || '');
}

// Keep the top 5 and fold the rest into one muted row
function pjTop(rows, n, othersLabel) {
  const real = rows.filter((r) => !r.other);
  const restIn = rows.filter((r) => r.other);
  const top = real.slice(0, n), rest = real.slice(n);
  const restCount = rest.length + restIn.reduce((s, r) => s + (r.count || 0), 0);
  const restVal = rest.reduce((s, r) => s + r.value, 0) + restIn.reduce((s, r) => s + r.value, 0);
  if (restCount > 0 || restIn.length) top.push({label: othersLabel(restCount), value: restVal, other: true, tip: [[othersLabel(restCount)], [pjFmt.inr(restVal)]]});
  return top;
}
const pjCount = (label) => { const m = /^Other (\d+)/.exec(label || ''); return m ? +m[1] : 0; };

// States beside the map
dash.draw('l-states', (el) => {
  const data = pjStatus(el, 'states'); if (!data) return;
  const pick = dash.params().st || null;
  const rows = data.map((d) => ({label: d.st, value: d.net, other: !!d.other, count: d.other ? pjCount(d.st) : 0, on: pick === d.st,
    tip: [[d.st], [pjFmt.inr(d.net) + ' · ' + pjFmt.pct(d.share, 1) + ' of sales']],
    click: () => dash.setParams({st: pick === d.st ? null : d.st, fault: null})}));
  pjList(el, pjTop(rows, 5, (n) => n + ' other states'), {picked: pick, empty: 'No lines for these filters.'});
});

// Customers at risk: quiet for 60+ days, by what they bought this year
dash.draw('l-risk', (el) => {
  const data = pjStatus(el, 'healthAll'); if (!data) return;
  const pick = dash.params().cust || null;
  const rows = data.filter((r) => r.status === 'Quiet').sort((a, b) => b.sales - a.sales).map((r) => ({label: pjShort(r.cust), value: r.sales, on: pick === r.cust,
    tip: [[r.cust], ['Bought ' + pjFmt.inr(r.sales) + ' this year'], ['Last order ' + pjFmt.day(r.last) + ', ' + r.quiet + ' days ago', true]],
    click: () => dash.setParams({cust: pick === r.cust ? null : r.cust, fault: null})}));
  pjList(el, pjTop(rows, 5, (n) => n + ' more quiet customers'), {picked: pick, color: 'var(--color-bad)', empty: 'Every customer ordered in the last 60 days.'});
});

// Top customers
dash.draw('l-cust', (el) => {
  const data = pjStatus(el, 'customers'); if (!data) return;
  const pick = dash.params().cust || null;
  const rows = data.map((d) => ({label: d.other ? d.cust : pjShort(d.cust), value: d.net, other: !!d.other, count: d.other ? pjCount(d.cust) : 0, on: pick === d.cust,
    tip: [[d.cust], [pjFmt.inr(d.net) + ' · ' + pjFmt.pct(d.share, 1) + ' of sales']],
    click: () => dash.setParams({cust: pick === d.cust ? null : d.cust, fault: null})}));
  pjList(el, pjTop(rows, 5, (n) => n + ' other customers'), {picked: pick, empty: 'No lines for these filters.'});
});

// Product groups
dash.draw('l-groups', (el) => {
  const data = pjStatus(el, 'groups'); if (!data) return;
  const lean = pjLean;
  const counts = new Map(); data.forEach((d) => { const k = lean(d.grp); counts.set(k, (counts.get(k) || 0) + 1); });
  const nm = (g) => (counts.get(lean(g)) > 1 ? pjShort(g) : lean(g));
  const rows = data.map((d) => ({label: d.other ? d.grp : nm(d.grp), value: d.net, other: !!d.other, count: d.other ? pjCount(d.grp) : 0,
    tip: [[d.grp], [pjFmt.inr(d.net) + ' · ' + pjFmt.pct(d.share, 1) + ' of sales']]}));
  pjList(el, pjTop(rows, 5, (n) => n + ' other groups'), {empty: 'No lines for these filters.'});
});

// Price slippage: the five products that lost most against their first-month rate
dash.draw('l-slip', (el) => {
  const all = pjStatus(el, 'pricing'); if (!all) return;
  const lost = all.filter((r) => r.slip < -1000).sort((a, b) => a.slip - b.slip);
  const seen = new Map();
  const rows = lost.map((r) => {
    let label = pjShort(r.product); const k = label.toLowerCase(); seen.set(k, (seen.get(k) || 0) + 1);
    return {label, key: k, value: -r.slip, tip: [[r.product], ['Lost ' + pjFmt.inr(-r.slip)], ['₹' + Math.round(r.rate0).toLocaleString('en-IN') + ' per ' + r.uom + ' in ' + pjFmt.month(r.first) + ', ₹' + Math.round(r.rate1).toLocaleString('en-IN') + ' in ' + pjFmt.month(r.last) + ' (' + (r.change >= 0 ? '+' : '−') + Math.abs(r.change * 100).toFixed(0) + '%)', true]], code: r.code};
  });
  rows.forEach((r) => { if (seen.get(r.key) > 1) r.label += ' (' + r.code + ')'; });
  pjList(el, pjTop(rows, 5, (n) => n + ' other products'), {color: 'var(--color-bad)', empty: 'No product sold below its first-month rate.'});
});

// Data errors to fix
dash.draw('l-faults', (el) => {
  const data = pjStatus(el, 'faults'); if (!data) return;
  const pick = dash.params().fault || null;
  const rows = [...data].sort((a, b) => b.value - a.value).map((r) => ({label: r.title, value: r.value, on: pick === r.code,
    tip: [[r.title], [pjFmt.inr(r.value) + ' on ' + pjFmt.int(r.docs) + (r.docs === 1 ? ' document' : ' documents')], [r.owner + ': ' + r.action, true]],
    click: () => dash.setParams({fault: pick === r.code ? null : r.code})}));
  pjList(el, pjTop(rows, 5, (n) => n + ' smaller problems'), {picked: pick, color: 'var(--color-warn)', empty: 'No errors on the lines in view.'});
});

// Findings as panel titles
function pjTitle(name, ids, fn) {
  dash.draw(name, (el) => {
    const ds = ids.map((id) => dash.data(id));
    if (ds.some((d) => d.status !== 'ok')) { el.textContent = ds.some((d) => d.status === 'error') ? 'Couldn’t load' : ' '; return; }
    el.textContent = fn(...ds.map((d) => d.data)) || '';
  });
}
pjTitle('t-map', ['states'], (s) => {
  const r = s.filter((x) => !x.other);
  if (!r.length) return 'No sales for these filters';
  if (r.length === 1) return r[0].st + ' is the only state in view';
  return r[0].st + ' brings ' + pjFmt.pct(r[0].share) + ' of sales, ' + r[1].st + ' ' + pjFmt.pct(r[1].share);
});
pjTitle('t-bridge', ['bridge'], (b) => {
  const s = b.find((r) => r.kind === 'start'), e = b.find((r) => r.kind === 'end');
  if (!s || !e) return 'Needs sales in two months';
  const d = e.value - s.value, steps = b.filter((r) => r.kind === 'step').sort((x, y) => Math.abs(y.value) - Math.abs(x.value));
  const head = 'Sales ' + (d < 0 ? 'fell ' : 'rose ') + pjFmt.inr(Math.abs(d)) + ' from ' + pjFmt.month(s.month) + ' to ' + pjFmt.month(e.month);
  return steps[0] ? head + ', mostly from ' + steps[0].label.toLowerCase() : head;
});
pjTitle('t-risk', ['healthAll'], (h) => {
  const q = h.filter((r) => r.status === 'Quiet');
  return q.length ? q.length + (q.length === 1 ? ' customer' : ' customers') + ' worth ' + pjFmt.inr(d3.sum(q, (r) => r.sales)) + ' haven’t ordered in 60+ days' : 'Every customer ordered in the last 60 days';
});
pjTitle('t-cust', ['kpis'], (k) => (k[0] ? 'Top 5 customers bring ' + pjFmt.pct(k[0].top5Share) + ' of sales' : ''));
pjTitle('t-groups', ['groups'], (g) => { const r = g.filter((x) => !x.other); return r.length ? pjLean(r[0].grp) + ' leads with ' + pjFmt.pct(r[0].share) + ' of sales' : 'No sales for these filters'; });
pjTitle('t-slip', ['summary'], (s) => (s[0] && s[0].slip < 0 ? 'Lower prices cost ' + pjFmt.inr(-s[0].slip) + ' against first-month rates' : 'Prices held at or above first-month rates'));
pjTitle('t-cash', ['cash', 'summary'], (c, s) => {
  if (!c.length || !s[0]) return 'Nothing billed for these filters';
  const later = c.filter((r) => r.later > 0).sort((a, b) => b.later - a.later)[0];
  return pjFmt.inr(s[0].dueLater) + ' still to fall due' + (later ? ', most in ' + pjFmt.monthLong(later.month).split(' ')[0] : '');
});
pjTitle('t-faults', ['faults'], (f) => {
  const r = [...f].sort((a, b) => b.value - a.value)[0];
  return r ? r.title + ' on ' + pjFmt.inr(r.value) + ' of invoices' : 'No errors on the lines in view';
});

// The invoice list under the errors appears only once an error is picked
dash.onData(() => {
  document.querySelectorAll('.faultlines-wrap').forEach((w) => { w.hidden = !dash.params().fault; });
});
