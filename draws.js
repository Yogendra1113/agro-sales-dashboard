window.pjFmt = {
  inr(v) {
    if (v == null || isNaN(v)) return '—';
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(a >= 1e9 ? 1 : 2) + ' Cr';
    if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(1) + ' L';
    return s + '₹' + Math.round(a).toLocaleString('en-IN');
  },
  pct(v, d = 0) { return v == null || isNaN(v) ? '—' : (v * 100).toFixed(d) + '%'; },
  int(v) { return v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('en-IN'); },
  month(m) { return m ? d3.utcFormat('%b')(new Date(m + '-01T00:00:00Z')) : ''; },
  day(s) { return s ? d3.utcFormat('%-d %b %Y')(new Date(s + 'T00:00:00Z')) : ''; },
  monthLong(m) { return m ? d3.utcFormat('%B %Y')(new Date(m + '-01T00:00:00Z')) : ''; },
};

// Headline numbers
[
  ['k-net', 'kpis', 'net', 'inr'], ['k-ret', 'kpis', 'returns', 'inr'], ['k-retpct', 'kpis', 'retPct', 'pct1'],
  ['k-top5', 'kpis', 'top5Share', 'pct'], ['k-sp', 'kpis', 'topSp', 'text'], ['k-spshare', 'kpis', 'topSpShare', 'pct'],
  ['k-credit', 'kpis', 'creditDays', 'int'], ['k-fault', 'kpis', 'faultValue', 'inr'], ['k-faultdocs', 'kpis', 'faultDocs', 'int'],
  ['k-quiet', 'summary', 'quietValue', 'inr'], ['k-quietn', 'summary', 'quietCount', 'customer'], ['k-slip', 'summary', 'slip', 'inr'],
  ['k-slipn', 'summary', 'slipProducts', 'product'], ['k-later', 'summary', 'dueLater', 'inr'],
].forEach(([name, id, field, kind]) => {
  dash.draw(name, (el) => {
    const k = dash.data(id);
    if (k.status !== 'loading') el.classList.remove('dash-skeleton');
    const row = k.status === 'ok' && k.data && k.data[0];
    if (!row) { el.textContent = k.status === 'error' ? 'Couldn’t load' : '—'; return; }
    const v = row[field];
    el.textContent = kind === 'inr' ? pjFmt.inr(v) : kind === 'pct' ? pjFmt.pct(v) : kind === 'pct1' ? pjFmt.pct(v, 1) : kind === 'int' ? pjFmt.int(v) : kind === 'customer' || kind === 'product' ? pjFmt.int(v) + ' ' + kind + (v === 1 ? '' : 's') : (v || 'nobody');
    if (kind === 'inr') el.title = (v < 0 ? '−' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
  });
});

// Truncation note and legend swatches (attributes only, outside drawings)
dash.onData(() => {
  const r = dash.data('register');
  document.querySelectorAll('#cutnote').forEach((p) => { p.hidden = !(r.status === 'ok' && r.truncated); });
  document.querySelectorAll('.sw-sales').forEach((i) => { i.style.background = dash.colors[0]; });
  document.querySelectorAll('.sw-ret').forEach((i) => { i.style.background = dash.colors[1]; });
  document.querySelectorAll('.sw-quiet').forEach((i) => { i.style.background = 'var(--color-bad)'; });
  document.querySelectorAll('.sw-slow').forEach((i) => { i.style.background = 'var(--color-warn)'; });
  document.querySelectorAll('.sw-active').forEach((i) => { i.style.background = 'var(--cds-chart-muted)'; });
  document.querySelectorAll('.sw-dueby').forEach((i) => { i.style.background = 'var(--cds-chart-muted)'; });
  document.querySelectorAll('.sw-later').forEach((i) => { i.style.background = dash.colors[0]; });
  document.querySelectorAll('.btn.by').forEach((b) => { const on = (dash.params().by || 'product') === b.dataset.by; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  const p = dash.params();
  document.querySelectorAll('#f-cat').forEach((s) => { if (document.activeElement !== s) s.value = p.cat || ''; });
});
document.querySelectorAll('#f-cat').forEach((s) => s.addEventListener('change', () => dash.setParams({cat: s.value || null, fault: null})));
document.querySelectorAll('.btn.by').forEach((b) => b.addEventListener('click', () => dash.setParams({by: b.dataset.by === 'product' ? null : b.dataset.by})));
document.querySelectorAll('#reset, #nomatch-reset').forEach((b) => b.addEventListener('click', () => dash.resetParams()));

// Active filters as removable chips, the Reset all state, and the no-match message
dash.onData(() => {
  const p = dash.params();
  const names = {month: 'Month', sp: 'Salesperson', cat: 'Category', st: 'State', cust: 'Customer'};
  const val = (k) => (k === 'month' ? pjFmt.monthLong(p[k]) : p[k]);
  const on = Object.keys(names).filter((k) => p[k]);
  const any = on.length || p.fault || p.from || p.to || p.by;
  document.querySelectorAll('#reset').forEach((b) => { b.disabled = !any; });
  const box = document.getElementById('active-chips');
  if (box) {
    box.replaceChildren(...on.map((k) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fchip';
      b.textContent = names[k] + ': ' + val(k); b.setAttribute('aria-label', 'Remove filter ' + names[k] + ' ' + val(k));
      b.onclick = () => dash.setParams({[k]: null, fault: null}); return b;
    }));
    document.getElementById('active').hidden = !on.length;
  }
  const lines = dash.data('lines');
  const none = lines.status === 'ok' && on.length > 0 && lines.data.length === 0;
  const nm = document.getElementById('nomatch');
  if (nm) {
    nm.hidden = !none;
    const why = document.getElementById('nomatch-why');
    if (why) why.textContent = none ? 'Nothing for ' + (on.filter((k) => k !== 'month').map(val).join(', ') || 'these filters') + (p.month ? ' in ' + val('month') : '') + '. Remove one of the chips above, or reset all.' : '';
  }
  document.querySelectorAll('#dash-root > .pj').forEach((el) => el.classList.toggle('is-empty', none));
});

// Filter choices from the whole register
function pjSelect(name, all, field, label, mapper) {
  dash.draw(name, (sel) => {
    const r = dash.data('register');
    const rows = r.status === 'ok' ? r.data.filter((x) => x['Entry Type']) : [];
    const vals = [...new Set(rows.map(mapper))].filter(Boolean).sort();
    sel.replaceChildren(new Option(all, ''), ...vals.map((v) => new Option(label(v), v)));
    sel.value = dash.params()[field] ?? '';
    sel.onchange = () => dash.setParams({[field]: sel.value || null, fault: null});
  });
}
pjSelect('f-month', 'All months', 'month', (m) => pjFmt.monthLong(m), (x) => (x['Invoice Date'] || '').slice(0, 7));
pjSelect('f-sp', 'All salespeople', 'sp', (v) => v, (x) => (!x['Salesperson Name'] || x['Salesperson Name'] === 'OTHER' ? 'Not assigned' : x['Salesperson Name']));
pjSelect('f-cust', 'All customers', 'cust', (v) => v, (x) => (x['Customer Name'] || '').trim());

// Tooltip helper, used inside each chart's drawing
window.pjTip = (box) => {
  let tip = box.querySelector(':scope > .tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; box.appendChild(tip); }
  return {
    show(ev, lines) {
      tip.replaceChildren(...lines.map(([t, muted]) => { const d = document.createElement('div'); d.textContent = t; if (muted) d.className = 'm'; return d; }));
      tip.hidden = false;
      const b = box.getBoundingClientRect();
      let x = ev.clientX - b.left + 12, y = ev.clientY - b.top + 12;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      if (x + w > b.width) x = Math.max(0, ev.clientX - b.left - w - 12);
      if (y + h > b.height + 40) y = Math.max(0, ev.clientY - b.top - h - 12);
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    },
    hide() { tip.hidden = true; },
  };
};

function pjStatus(el, id) {
  const d = dash.data(id);
  if (d.status === 'error') { const p = document.createElement('p'); p.className = 'err'; p.textContent = 'This part couldn’t load.'; el.replaceChildren(p); return null; }
  if (d.status !== 'ok') { el.replaceChildren(); return null; }
  return d.data;
}

// Monthly sales (up) and returns (down) on one axis
dash.draw('monthly', (el) => {
  const data = pjStatus(el, 'monthly'); if (!data) return;
  if (!data.length) { el.textContent = 'No lines for these filters.'; return; }
  const W = el.clientWidth || 400, H = el.classList.contains('short') ? 170 : 240, m = {t: 18, r: 8, b: 26, l: 8};
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Monthly gross sales and returns');
  el.replaceChildren(svg.node());
  const max = d3.max(data, (d) => d.sales) || 1, minR = d3.max(data, (d) => d.returns) || 0;
  const y = d3.scaleLinear().domain([-minR, max]).nice(4);
  const yAxis = svg.append('g');
  yAxis.call(d3.axisLeft(y).ticks(4).tickFormat((v) => (v === 0 ? '0' : pjFmt.inr(v).replace('₹', ''))));
  let lw = 0; yAxis.selectAll('text').each(function () { lw = Math.max(lw, this.getComputedTextLength()); });
  m.l = lw + 14;
  y.range([H - m.b, m.t]); yAxis.attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat((v) => (v === 0 ? '0' : pjFmt.inr(v).replace('₹', ''))));
  yAxis.attr('class', 'grid').select('.domain').remove();
  const x = d3.scaleBand().domain(data.map((d) => d.month)).range([m.l, W - m.r]).padding(0.35);
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(pjFmt.month)).select('.domain').remove();
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-reference)');
  const r = Math.min(4, x.bandwidth() / 2);
  const tip = pjTip(el);
  const g = svg.append('g');
  const barPath = (x0, w, y0, y1, up) => { const h = Math.abs(y1 - y0); const rr = Math.min(r, h); return up ? `M${x0},${y0}V${y1 + rr}Q${x0},${y1} ${x0 + rr},${y1}H${x0 + w - rr}Q${x0 + w},${y1} ${x0 + w},${y1 + rr}V${y0}Z` : `M${x0},${y0}V${y1 - rr}Q${x0},${y1} ${x0 + rr},${y1}H${x0 + w - rr}Q${x0 + w},${y1} ${x0 + w},${y1 - rr}V${y0}Z`; };
  data.forEach((d) => {
    const x0 = x(d.month), w = x.bandwidth();
    g.append('path').attr('d', barPath(x0, w, y(0) - 1, y(d.sales), true)).style('fill', dash.colors[0]);
    if (d.returns > 0) g.append('path').attr('d', barPath(x0, w, y(0) + 1, y(-d.returns), false)).style('fill', dash.colors[1]);
    g.append('rect').attr('x', x0 - x.step() * x.padding() / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [[pjFmt.monthLong(d.month)], ['Sales ' + pjFmt.inr(d.sales)], ['Returns ' + pjFmt.inr(d.returns)], ['Net ' + pjFmt.inr(d.net), true]]))
      .on('mouseleave', () => tip.hide());
  });
  const peak = data.reduce((a, b) => (b.sales > a.sales ? b : a));
  svg.append('text').attr('class', 'ink').attr('x', x(peak.month) + x.bandwidth() / 2).attr('y', y(peak.sales) - 4).attr('text-anchor', 'middle').text(pjFmt.inr(peak.sales));
});

// Horizontal bar list, shared by customers, groups and salespeople
function pjBars(name, id, labelField, opts = {}) {
  dash.draw(name, (el) => {
    const data = pjStatus(el, id); if (!data) return;
    if (!data.length) { el.textContent = 'No lines for these filters.'; return; }
    const W = el.clientWidth || 320, rowH = 30, H = data.length * rowH + 4;
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', opts.aria || name);
    el.replaceChildren(svg.node());
    const tip = pjTip(el);
    const valW = 118;
    const max = d3.max(data, (d) => d.net) || 1;
    const x = d3.scaleLinear().domain([0, max]).range([0, Math.max(40, W - valW)]);
    const pick = opts.picked ? opts.picked() : null;
    data.forEach((d, i) => {
      const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`);
      const label = d[labelField].length > 44 ? d[labelField].slice(0, 42) + '…' : d[labelField];
      g.append('text').attr('class', 'ink').attr('x', 0).attr('y', 11).text(label);
      const w = Math.max(2, x(Math.max(0, d.net)));
      g.append('rect').attr('x', 0).attr('y', 16).attr('height', 8).attr('width', w).attr('rx', 3)
        .style('fill', d.other ? 'var(--cds-chart-muted)' : dash.colors[0]).style('opacity', pick && pick !== d[labelField] ? 0.35 : 1);
      g.append('text').attr('x', w + 6).attr('y', 24).text(pjFmt.inr(d.net) + ' · ' + pjFmt.pct(d.share));
      const hit = g.append('rect').attr('x', 0).attr('y', 0).attr('width', W).attr('height', rowH).style('fill', 'transparent')
        .on('mousemove', (ev) => tip.show(ev, [[d[labelField]], ['Net ' + pjFmt.inr(d.net) + ' (' + pjFmt.pct(d.share, 1) + ' of total)'], ...(opts.extra ? opts.extra(d) : [])]))
        .on('mouseleave', () => tip.hide());
      if (opts.click && !d.other) hit.style('cursor', 'pointer').on('click', () => opts.click(d));
    });
  });
}
pjBars('people', 'people', 'sp', {aria: 'Net sales by salesperson'});
pjBars('states', 'states', 'st', {aria: 'Net sales by state', click: (d) => dash.setParams({st: dash.params().st === d.st ? null : d.st, fault: null}), picked: () => dash.params().st || null});

// Price index lines
dash.draw('prices', (el) => {
  const data = pjStatus(el, 'prices'); if (!data) return;
  if (!data.length) { el.textContent = 'No technical sales for these filters.'; return; }
  const prods = [...new Set(data.map((d) => d.product))];
  const months = [...new Set(data.map((d) => d.month))].sort();
  const W = el.clientWidth || 320, H = 240, m = {t: 12, r: 8, b: 26, l: 34};
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Monthly realised price index for the top technical products');
  el.replaceChildren(svg.node());
  const ext = d3.extent(data, (d) => d.index);
  const y = d3.scaleLinear().domain([Math.min(ext[0], 100) - 2, Math.max(ext[1], 100) + 2]).nice(4).range([H - m.b, m.t]);
  const x = d3.scalePoint().domain(months).range([m.l + 6, W - m.r - 6]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r))).select('.domain').remove();
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(pjFmt.month)).select('.domain').remove();
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(100)).attr('y2', y(100)).style('stroke', 'var(--cds-chart-reference)');
  const tip = pjTip(el);
  prods.forEach((p, i) => {
    const pts = data.filter((d) => d.product === p).sort((a, b) => a.month.localeCompare(b.month));
    svg.append('path').attr('d', d3.line().x((d) => x(d.month)).y((d) => y(d.index))(pts)).style('fill', 'none').style('stroke', dash.colors[i]).style('stroke-width', 2);
    svg.selectAll(null).data(pts).join('circle').attr('cx', (d) => x(d.month)).attr('cy', (d) => y(d.index)).attr('r', 4)
      .style('fill', dash.colors[i]).style('stroke', 'var(--color-panel)').style('stroke-width', 2)
      .on('mousemove', (ev, d) => tip.show(ev, [[d.product + ', ' + pjFmt.monthLong(d.month)], ['₹' + Math.round(d.rate).toLocaleString('en-IN') + ' per KG'], ['Index ' + d.index.toFixed(1), true]]))
      .on('mouseleave', () => tip.hide());
  });
  const legend = document.createElement('ul'); legend.className = 'legend';
  prods.forEach((p, i) => {
    const pts = data.filter((d) => d.product === p).sort((a, b) => a.month.localeCompare(b.month));
    const last = pts[pts.length - 1];
    const li = document.createElement('li'); const sw = document.createElement('i'); sw.style.background = dash.colors[i];
    li.append(sw, p + ' ' + (last.index >= 100 ? '+' : '−') + Math.abs(last.index - 100).toFixed(0) + '%');
    legend.appendChild(li);
  });
  el.appendChild(legend);
});

// Faults table
dash.draw('faults', (tb) => {
  const d = dash.data('faults');
  if (d.status === 'error') { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 5; td.className = 'err'; td.textContent = 'The checks couldn’t load.'; tr.appendChild(td); tb.replaceChildren(tr); return; }
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  const pick = dash.params().fault || (d.data[0] && d.data[0].code);
  tb.replaceChildren(...d.data.map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.code; tr.tabIndex = 0;
    if (r.code === pick) tr.className = 'on';
    const sev = document.createElement('td'); const sp = document.createElement('span'); sp.className = 'sev ' + r.severity; sp.textContent = r.severity; sev.appendChild(sp);
    const t = document.createElement('td'); t.textContent = r.title; const why = document.createElement('span'); why.className = 'why';
    why.textContent = r.why + (r.code === 'price' && r.gap > 0 ? ' Revenue under the usual rate: ' + pjFmt.inr(r.gap) + '.' : ''); t.appendChild(why);
    const ow = document.createElement('td'); const on = document.createElement('span'); on.className = 'owner'; on.textContent = r.owner; const ac = document.createElement('span'); ac.className = 'why'; ac.textContent = r.action; ow.append(on, ac);
    const c1 = document.createElement('td'); c1.className = 'num'; c1.textContent = pjFmt.int(r.docs);
    const c3 = document.createElement('td'); c3.className = 'num'; c3.textContent = pjFmt.inr(r.value);
    tr.append(sev, t, ow, c1, c3);
    const go = () => dash.setParams({fault: r.code});
    tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    return tr;
  }));
  if (!d.data.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 5; td.textContent = 'No faults on the lines in view.'; tr.appendChild(td); tb.replaceChildren(tr); }
});

dash.draw('fault-name', (el) => {
  const d = dash.data('faults');
  if (d.status !== 'ok' || !d.data.length) { el.textContent = '—'; return; }
  const pick = dash.params().fault || d.data[0].code;
  const r = d.data.find((x) => x.code === pick) || d.data[0];
  el.textContent = '“' + r.title + '”';
});

dash.draw('faultlines', (tb) => {
  const d = dash.data('faultlines');
  if (d.status === 'error') { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.className = 'err'; td.textContent = 'The lines couldn’t load.'; tr.appendChild(td); tb.replaceChildren(tr); return; }
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  tb.replaceChildren(...d.data.slice(0, 300).map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.key;
    const cells = [[r.inv + (r.type === 'Return' ? ' (credit note)' : '')], [r.date ? d3.utcFormat('%d %b %Y')(new Date(r.date + 'T00:00:00Z')) : ''], [r.cust], [r.prod], [r.issue], [pjFmt.inr(r.value), 'num']];
    cells.forEach(([t, cls]) => { const td = document.createElement('td'); td.textContent = t; if (cls) td.className = cls; tr.appendChild(td); });
    return tr;
  }));
});

// Board brief
dash.draw('brief', (ol) => {
  const d = dash.data('brief');
  if (d.status === 'error') { const li = document.createElement('li'); li.className = 'err'; li.textContent = 'The brief couldn’t be written.'; ol.replaceChildren(li); return; }
  if (d.status !== 'ok') { ol.replaceChildren(); return; }
  const tone = {bad: 'var(--color-bad)', warn: 'var(--color-warn)', ok: 'var(--color-ok)'};
  ol.replaceChildren(...d.data.map((r) => {
    const li = document.createElement('li'); li.dataset.key = r.key;
    const dot = document.createElement('span'); dot.className = 'tone'; dot.style.background = tone[r.tone] || 'var(--cds-chart-muted)';
    const b = document.createElement('b'); b.textContent = r.topic + '. ';
    li.append(dot, b, r.text);
    return li;
  }));
  if (!d.data.length) { const li = document.createElement('li'); li.textContent = 'No lines for these filters.'; ol.replaceChildren(li); }
});

// From and To months for the bridge
['f-from', 'f-to'].forEach((name) => {
  dash.draw(name, (sel) => {
    const d = dash.data('bridge');
    const rows = d.status === 'ok' ? d.data : [];
    const months = rows.filter((r) => r.kind === 'month').map((r) => r.month);
    const cur = rows.find((r) => r.kind === (name === 'f-from' ? 'start' : 'end'));
    sel.replaceChildren(...months.map((m) => new Option(pjFmt.monthLong(m), m)));
    sel.value = cur ? cur.month : '';
    sel.onchange = () => dash.setParams({[name === 'f-from' ? 'from' : 'to']: sel.value || null});
  });
});

function pjWrap(textSel, label, width) {
  const words = label.split(' '); const lines = []; let line = '';
  words.forEach((w) => { const t = line ? line + ' ' + w : w; if (t.length * 6.3 > width && line) { lines.push(line); line = w; } else line = t; });
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => textSel.append('tspan').attr('x', textSel.attr('x')).attr('dy', i ? '1.2em' : 0).text(l));
}

// Waterfall: start month, causes, end month
dash.draw('bridge', (el) => {
  const all = pjStatus(el, 'bridge'); if (!all) return;
  const data = all.filter((r) => r.kind === 'start' || r.kind === 'step' || r.kind === 'end');
  if (data.length < 3) { el.textContent = 'Needs sales in at least two months.'; return; }
  const W = el.clientWidth || 600, H = 280, m = {t: 22, r: 8, b: 46, l: 8};
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Change in net sales between two months, split into causes');
  el.replaceChildren(svg.node());
  const span = (r) => (r.kind === 'step' ? [r.base, r.base + r.value] : [0, r.value]);
  const lo = Math.min(0, d3.min(data, (r) => Math.min(...span(r)))), hi = d3.max(data, (r) => Math.max(...span(r))) || 1;
  const y = d3.scaleLinear().domain([lo, hi]).nice(4);
  const fmtAx = (v) => (v === 0 ? '0' : pjFmt.inr(v).replace('₹', ''));
  const ax = svg.append('g').call(d3.axisLeft(y).ticks(4).tickFormat(fmtAx));
  let lw = 0; ax.selectAll('text').each(function () { lw = Math.max(lw, this.getComputedTextLength()); }); m.l = lw + 14;
  y.range([H - m.b, m.t]);
  ax.attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(fmtAx)).select('.domain').remove();
  const x = d3.scaleBand().domain(data.map((r) => r.key)).range([m.l, W - m.r]).padding(0.28);
  const tip = pjTip(el);
  const col = (r) => (r.kind !== 'step' ? dash.colors[0] : r.value < 0 ? 'var(--color-bad)' : 'var(--color-ok)');
  data.forEach((r, i) => {
    const [a, b] = span(r); const x0 = x(r.key), w = x.bandwidth();
    const top = y(Math.max(a, b)), h = Math.max(1.5, Math.abs(y(a) - y(b)));
    svg.append('rect').attr('x', x0).attr('y', top).attr('width', w).attr('height', h).attr('rx', 3).style('fill', col(r));
    const narrow = x.step() < 64;
    const lab = r.kind === 'step' ? (r.value >= 0 ? '+' : '') + pjFmt.inr(r.value) : pjFmt.inr(r.value);
    if (!narrow || r.kind !== 'step') svg.append('text').attr('class', 'ink').attr('x', x0 + w / 2).attr('y', top - 6).attr('text-anchor', 'middle').text(lab);
    const shortName = {'New products': 'New', 'Products not repeated': 'Lost', Volume: 'Vol.', Returns: 'Ret.'};
    const name = r.kind === 'step' ? (narrow ? shortName[r.label] || r.label.split(' ')[0].slice(0, 5) : r.label) : (narrow ? pjFmt.month(r.month) : pjFmt.monthLong(r.month));
    const t = svg.append('text').attr('x', x0 + w / 2).attr('y', H - m.b + 14).attr('text-anchor', 'middle');
    pjWrap(t, name, x.step() - 4);
    if (i < data.length - 1) {
      const endV = r.kind === 'step' ? r.base + r.value : r.value;
      const nx = x(data[i + 1].key);
      svg.append('line').attr('x1', x0 + w).attr('x2', nx).attr('y1', y(endV)).attr('y2', y(endV)).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
    }
    svg.append('rect').attr('x', x0 - (x.step() - w) / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, r.kind === 'step' ? [[r.label], [(r.value >= 0 ? '+' : '') + pjFmt.inr(r.value)], [r.note.replace(/\d{4}-\d{2}/g, (mm) => pjFmt.monthLong(mm)), true]] : [[pjFmt.monthLong(r.month)], ['Net sales ' + pjFmt.inr(r.value)]]))
      .on('mouseleave', () => tip.hide());
  });
  if (lo < 0) svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-reference)');
});

// Biggest movers between the two months
dash.draw('movers', (el) => {
  const all = pjStatus(el, 'bridge'); if (!all) return;
  const data = all.filter((r) => r.kind === 'mover');
  if (!data.length) { el.textContent = 'No change to explain.'; return; }
  const max = d3.max(data, (r) => Math.abs(r.value)) || 1;
  el.replaceChildren(...data.map((r) => {
    const row = document.createElement('div'); row.className = 'mv';
    const n = document.createElement('span'); n.textContent = r.label; n.title = r.label; n.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    const v = document.createElement('span'); v.className = 'v'; v.textContent = (r.value >= 0 ? '+' : '') + pjFmt.inr(r.value); v.style.color = r.value < 0 ? 'var(--color-bad)' : 'var(--color-ok)';
    const bar = document.createElement('span'); bar.className = 'bar'; bar.style.width = Math.max(2, (Math.abs(r.value) / max) * 100) + '%'; bar.style.background = r.value < 0 ? 'var(--color-bad)' : 'var(--color-ok)';
    row.append(n, v, bar); return row;
  }));
});

// Customer health scatter: sales (log) against days since last order
dash.draw('health', (el) => {
  const data = (pjStatus(el, 'healthAll') || null); if (!data) return;
  const pts = data.filter((r) => r.sales > 0);
  if (!pts.length) { el.textContent = 'No customers for these filters.'; return; }
  const W = el.clientWidth || 560, H = 320, m = {t: 14, r: 16, b: 40, l: 40};
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Customers by sales and days since last order');
  el.replaceChildren(svg.node());
  const ext = d3.extent(pts, (r) => r.sales);
  const x = d3.scaleLog().domain([Math.max(1e4, ext[0] / 1.3), ext[1] * 1.3]).range([m.l, W - m.r]).nice();
  const y = d3.scaleLinear().domain([0, Math.max(90, d3.max(pts, (r) => r.quiet) + 5)]).nice(5).range([H - m.b, m.t]);
  const ticks = x.ticks().filter((v) => [1e5, 1e6, 1e7, 1e8, 1e9].includes(v));
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(ticks).tickSize(-(H - m.t - m.b)).tickFormat((v) => pjFmt.inr(v).replace('.00', '').replace('.0 L', ' L'))).select('.domain').remove();
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r))).select('.domain').remove();
  svg.append('text').attr('x', W - m.r).attr('y', H - 4).attr('text-anchor', 'end').text('Sales this year →');
  svg.append('text').attr('x', m.l - 34).attr('y', m.t - 2).text('Days quiet');
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(60)).attr('y2', y(60)).style('stroke', 'var(--color-bad)').style('stroke-dasharray', '4 3').style('opacity', 0.7);
  svg.append('text').attr('x', m.l + 4).attr('y', y(60) - 4).text('60 days without an order');
  const colr = (s) => (s === 'Quiet' ? 'var(--color-bad)' : s === 'Slowing' ? 'var(--color-warn)' : 'var(--cds-chart-muted)');
  const tip = pjTip(el);
  const pickC = dash.params().cust || null;
  const order = [...pts].sort((a, b) => (a.status === 'Active') - (b.status === 'Active') || a.sales - b.sales).reverse().sort((a, b) => (a.cust === pickC) - (b.cust === pickC));
  svg.append('g').selectAll('circle').data(order).join('circle')
    .attr('cx', (r) => x(r.sales)).attr('cy', (r) => y(r.quiet)).attr('r', (r) => (pickC === r.cust ? 8 : 5))
    .style('fill', (r) => colr(r.status)).style('stroke', (r) => (pickC === r.cust ? 'var(--color-fg)' : 'var(--color-panel)')).style('stroke-width', (r) => (pickC === r.cust ? 2.5 : 1.5)).style('cursor', 'pointer')
    .style('opacity', (r) => (pickC && pickC !== r.cust ? 0.3 : 1))
    .on('mousemove', (ev, r) => tip.show(ev, [[r.cust], ['Sales ' + pjFmt.inr(r.sales) + ' · ' + r.invoices + ' invoices'], ['Last order ' + d3.utcFormat('%d %b %Y')(new Date(r.last + 'T00:00:00Z')) + ' (' + r.quiet + ' days)'], ...(r.signal ? [[r.signal, true]] : [])]))
    .on('mouseleave', () => tip.hide())
    .on('click', (ev, r) => dash.setParams({cust: dash.params().cust === r.cust ? null : r.cust, fault: null}));
  const labelled = pickC ? pts.filter((r) => r.cust === pickC) : pts.filter((r) => r.status !== 'Active').sort((a, b) => b.sales - a.sales).slice(0, 5);
  const placed = [];
  labelled.forEach((r) => {
    const cx = x(r.sales), cy = y(r.quiet);
    let ty = cy - 9; while (placed.some((p) => Math.abs(p - ty) < 13)) ty -= 13;
    placed.push(ty);
    const name = r.cust.replace(/\s+(Pvt\.?|Private|Ltd\.?|Limited|India|Industries)\b.*$/i, '').slice(0, 22);
    const right = cx > W * 0.7;
    svg.append('text').attr('class', 'ink').attr('x', right ? cx - 8 : cx + 8).attr('y', ty).attr('text-anchor', right ? 'end' : 'start').text(name);
  });
});

// Customer watchlist
dash.draw('watch', (tb) => {
  const d = dash.data('healthAll');
  if (d.status === 'error') { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 4; td.className = 'err'; td.textContent = 'The customer list couldn’t load.'; tr.appendChild(td); tb.replaceChildren(tr); return; }
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  const rank = {Quiet: 0, Slowing: 1, Active: 2};
  const rows = [...d.data].sort((a, b) => (rank[a.status] < 2) === (rank[b.status] < 2) ? b.sales - a.sales : rank[a.status] < 2 ? -1 : 1);
  const colr = {Quiet: 'var(--color-bad)', Slowing: 'var(--color-warn)', Active: 'var(--cds-chart-muted)'};
  const pick = dash.params().cust;
  tb.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.cust; tr.tabIndex = 0; if (pick === r.cust) tr.className = 'on';
    const c0 = document.createElement('td'); const st = document.createElement('span'); st.className = 'st'; st.style.setProperty('--st', colr[r.status]); st.textContent = r.cust; st.title = r.status; c0.appendChild(st);
    const c1 = document.createElement('td'); c1.className = 'num'; c1.textContent = pjFmt.inr(r.sales);
    const c2 = document.createElement('td'); c2.className = 'num'; c2.textContent = r.quiet;
    const c3 = document.createElement('td'); c3.textContent = r.signal || '—'; if (!r.signal) c3.className = 'why';
    tr.append(c0, c1, c2, c3);
    const go = () => dash.setParams({cust: pick === r.cust ? null : r.cust, fault: null});
    tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    return tr;
  }));
});

// Price slippage by product
dash.draw('slip', (el) => {
  const all = pjStatus(el, 'pricing'); if (!all) return;
  const data = [...all].sort((a, b) => Math.abs(b.slip) - Math.abs(a.slip)).slice(0, 10).filter((r) => Math.abs(r.slip) >= 1000);
  if (!data.length) { el.textContent = 'No products sold across two or more months for these filters.'; return; }
  const names = new Map(); all.forEach((r) => names.set(r.product, (names.get(r.product) || 0) + 1));
  const W = el.clientWidth || 360, rowH = 32, H = data.length * rowH + 4, valW = 150;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Value lost or gained against first-month rates, by product');
  el.replaceChildren(svg.node());
  const tip = pjTip(el);
  const x = d3.scaleLinear().domain([0, d3.max(data, (r) => Math.abs(r.slip)) || 1]).range([0, Math.max(40, W - valW)]);
  data.forEach((r, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`);
    const label = r.product.replace(/^Technical\s+/i, 'Tech. ') + (names.get(r.product) > 1 ? ' (' + r.code + ')' : '');
    g.append('text').attr('class', 'ink').attr('x', 0).attr('y', 11).text(label.length > 46 ? label.slice(0, 44) + '…' : label);
    const w = Math.max(2, x(Math.abs(r.slip)));
    g.append('rect').attr('x', 0).attr('y', 16).attr('height', 8).attr('width', w).attr('rx', 3).style('fill', r.slip < 0 ? 'var(--color-bad)' : 'var(--color-ok)');
    g.append('text').attr('x', w + 6).attr('y', 24).text((r.slip >= 0 ? '+' : '') + pjFmt.inr(r.slip) + ' · rate ' + (r.change >= 0 ? '+' : '−') + Math.abs(r.change * 100).toFixed(0) + '%');
    g.append('rect').attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [[r.product + ' (' + r.code + ')'], ['₹' + Math.round(r.rate0).toLocaleString('en-IN') + ' per ' + r.uom + ' in ' + pjFmt.monthLong(r.first) + ', ₹' + Math.round(r.rate1).toLocaleString('en-IN') + ' in ' + pjFmt.monthLong(r.last)], [(r.slip < 0 ? 'Lost ' : 'Gained ') + pjFmt.inr(Math.abs(r.slip)) + ' on later sales'], ['Sales ' + pjFmt.inr(r.sales), true]]))
      .on('mouseleave', () => tip.hide());
  });
});

// Cash due by month
dash.draw('cash', (el) => {
  const data = pjStatus(el, 'cash'); if (!data) return;
  if (!data.length) { el.textContent = 'No sale invoices for these filters.'; return; }
  const W = el.clientWidth || 400, H = 240, m = {t: 18, r: 8, b: 26, l: 8};
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Amount billed by due month');
  el.replaceChildren(svg.node());
  const y = d3.scaleLinear().domain([0, d3.max(data, (r) => r.total) || 1]).nice(4);
  const fmtAx = (v) => (v === 0 ? '0' : pjFmt.inr(v).replace('₹', ''));
  const ax = svg.append('g').call(d3.axisLeft(y).ticks(4).tickFormat(fmtAx));
  let lw = 0; ax.selectAll('text').each(function () { lw = Math.max(lw, this.getComputedTextLength()); }); m.l = lw + 14;
  y.range([H - m.b, m.t]);
  ax.attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(fmtAx)).select('.domain').remove();
  const x = d3.scaleBand().domain(data.map((r) => r.month)).range([m.l, W - m.r]).padding(0.3);
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((mo) => pjFmt.month(mo) + (mo.endsWith('-01') || mo === data[0].month ? " '" + mo.slice(2, 4) : ''))).select('.domain').remove();
  const tip = pjTip(el);
  data.forEach((r) => {
    const x0 = x(r.month), w = x.bandwidth();
    if (r.dueBy > 0) svg.append('rect').attr('x', x0).attr('width', w).attr('y', y(r.dueBy)).attr('height', Math.max(1, y(0) - y(r.dueBy))).style('fill', 'var(--cds-chart-muted)');
    if (r.later > 0) svg.append('rect').attr('x', x0).attr('width', w).attr('y', y(r.total)).attr('height', Math.max(1, y(r.dueBy) - y(r.total) - (r.dueBy > 0 ? 1 : 0))).style('fill', dash.colors[0]);
    svg.append('rect').attr('x', x0 - (x.step() - w) / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [['Due in ' + pjFmt.monthLong(r.month)], ['Total ' + pjFmt.inr(r.total) + ' on ' + r.invoices + ' invoices'], ...(r.dueBy > 0 && r.later > 0 ? [['By ' + pjFmt.day(r.asOf) + ' ' + pjFmt.inr(r.dueBy) + ', after ' + pjFmt.inr(r.later), true]] : [])]))
      .on('mouseleave', () => tip.hide());
  });
  const peak = data.reduce((a, b) => (b.total > a.total ? b : a));
  svg.append('text').attr('class', 'ink').attr('x', x(peak.month) + x.bandwidth() / 2).attr('y', y(peak.total) - 5).attr('text-anchor', 'middle').text(pjFmt.inr(peak.total));
});

// Period covered
dash.draw('period', (el) => {
  const p = dash.data('period'); const r = p.status === 'ok' && p.data && p.data[0];
  if (!r || !r.first) { el.textContent = 'No complete months saved yet'; return; }
  el.textContent = (r.first === r.last ? pjFmt.monthLong(r.first) : pjFmt.monthLong(r.first) + ' to ' + pjFmt.monthLong(r.last)) + ' (' + r.months + (r.months === 1 ? ' full month)' : ' full months)');
});
dash.draw('asof', (el) => {
  const p = dash.data('period'); const r = p.status === 'ok' && p.data && p.data[0];
  el.textContent = r && r.asOf ? pjFmt.day(r.asOf) : '—';
});
dash.draw('period-detail', (el) => {
  const p = dash.data('period'); const r = p.status === 'ok' && p.data && p.data[0];
  el.textContent = r && r.first ? pjFmt.int(r.lines) + ' lines on ' + pjFmt.int(r.docs) + ' invoices and credit notes, from ' + pjFmt.int(r.customers) + ' customers' : 'none yet';
});


// ---------- Visual summaries ----------

// Donut with a legend beside it. items: [{label, value, color, other}]
function pjDonut(el, items, opts) {
  const total = d3.sum(items, (d) => Math.max(0, d.value)) || 1;
  const wrap = document.createElement('div'); wrap.className = 'donut';
  const S = opts.size || 168, R = S / 2, r0 = R * 0.62;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${S} ${S}`).attr('width', S).attr('height', S).attr('role', 'img').attr('aria-label', opts.aria + ': ' + items.map((d) => d.label + ' ' + pjFmt.pct(d.value / total)).join(', '));
  const g = svg.append('g').attr('transform', `translate(${R},${R})`);
  const arcs = d3.pie().value((d) => Math.max(0, d.value)).sort(null).padAngle(items.length > 1 ? 0.012 : 0)(items);
  const arc = d3.arc().innerRadius(r0).outerRadius(R - 2).cornerRadius(2);
  const tip = pjTip(el);
  g.selectAll('path').data(arcs).join('path').attr('d', arc).style('fill', (a) => a.data.color)
    .on('mousemove', (ev, a) => tip.show(ev, [[a.data.label], [pjFmt.inr(a.data.value) + ' · ' + pjFmt.pct(a.data.value / total, 1)], ...(a.data.note ? [[a.data.note, true]] : [])]))
    .on('mouseleave', () => tip.hide());
  if (opts.center) {
    g.append('text').attr('class', 'donut-big').attr('text-anchor', 'middle').attr('y', 2).text(opts.center[0]);
    g.append('text').attr('text-anchor', 'middle').attr('y', 20).text(opts.center[1]);
  }
  const ul = document.createElement('ul'); ul.className = 'donut-legend';
  items.forEach((d) => {
    const li = document.createElement('li');
    const sw = document.createElement('i'); sw.style.background = d.color;
    const n = document.createElement('span'); n.className = 'n'; n.textContent = d.label; n.title = d.label;
    const v = document.createElement('span'); v.className = 'v'; v.textContent = pjFmt.pct(d.value / total);
    const a = document.createElement('span'); a.className = 'a'; a.textContent = pjFmt.inr(d.value);
    li.append(sw, n, v, a); ul.appendChild(li);
  });
  wrap.append(svg.node(), ul);
  return wrap;
}

// Technical vs formulation as a donut
dash.draw('mix', (el) => {
  const data = pjStatus(el, 'mix'); if (!data) return;
  if (!data.length) { el.textContent = 'No lines for these filters.'; return; }
  const items = data.map((d, i) => ({label: d.cat, value: d.net, color: dash.colors[i] || 'var(--cds-chart-muted)'}));
  el.replaceChildren(pjDonut(el, items, {aria: 'Technical vs formulation', size: 140, center: [pjFmt.pct(data[0].share), data[0].cat.toLowerCase()]}));
});

// Payment terms as a donut, the full list one click away
dash.draw('terms', (el) => {
  const data = pjStatus(el, 'terms'); if (!data) return;
  if (!data.length) { el.textContent = 'No sale lines for these filters.'; return; }
  const top = data.slice(0, 4), rest = data.slice(4);
  const items = top.map((d, i) => ({label: d.terms, value: d.value, color: dash.colors[i]}));
  if (rest.length) items.push({label: 'Other ' + rest.length + ' terms', value: d3.sum(rest, (d) => d.value), color: 'var(--cds-chart-muted)', note: rest.map((d) => d.terms).join(', ')});
  const k = dash.data('kpis'); const cd = k.status === 'ok' && k.data[0] ? k.data[0].creditDays : null;
  const donut = pjDonut(el, items, {aria: 'Sales value by payment terms', center: cd != null ? [pjFmt.int(cd) + ' days', 'average credit'] : null});
  const det = document.createElement('details'); det.className = 'more';
  const sum = document.createElement('summary'); sum.textContent = 'All ' + data.length + ' payment terms';
  det.appendChild(sum);
  data.forEach((d) => {
    const kv = document.createElement('div'); kv.className = 'kv';
    const a = document.createElement('span'); a.textContent = d.terms;
    const b = document.createElement('span'); b.textContent = pjFmt.inr(d.value) + ' · ' + pjFmt.pct(d.share, 1);
    kv.append(a, b); det.appendChild(kv);
  });
  el.replaceChildren(donut, det);
});

// Product groups as a treemap
dash.draw('groups', (el) => {
  const data = pjStatus(el, 'groups'); if (!data) return;
  const pos = data.filter((d) => d.net > 0);
  if (!pos.length) { el.textContent = 'No lines for these filters.'; return; }
  const W = el.clientWidth || 320, H = 300;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Net sales by product group: ' + pos.map((d) => d.grp + ' ' + pjFmt.pct(d.share)).join(', '));
  el.replaceChildren(svg.node());
  const root = d3.hierarchy({children: pos}).sum((d) => d.net || 0).sort((a, b) => (a.data.other ? 1 : 0) - (b.data.other ? 1 : 0) || b.value - a.value);
  d3.treemap().size([W, H]).paddingInner(2).round(true)(root);
  const max = d3.max(pos.filter((d) => !d.other), (d) => d.net) || 1;
  const tip = pjTip(el);
  root.leaves().forEach((n, i) => {
    const d = n.data, w = n.x1 - n.x0, h = n.y1 - n.y0;
    const pct = d.other ? 0 : Math.round(14 + 38 * Math.sqrt(d.net / max));
    const g = svg.append('g').attr('transform', `translate(${n.x0},${n.y0})`);
    g.append('rect').attr('width', w).attr('height', h).attr('rx', 3)
      .style('fill', d.other ? 'var(--cds-chart-muted)' : `color-mix(in srgb, ${dash.colors[0]} ${pct}%, var(--color-panel))`)
      .style('opacity', d.other ? 0.45 : 1);
    if (w > 54 && h > 30) {
      const t = g.append('text').attr('class', 'ink').attr('x', 6).attr('y', 15);
      const name = d.grp; const fit = Math.floor((w - 10) / 6.4);
      t.text(name.length > fit ? name.slice(0, Math.max(3, fit - 1)) + '…' : name);
      g.append('text').attr('x', 6).attr('y', 30).attr('class', 'tm-sub').text(pjFmt.pct(d.share) + (w > 110 ? ' · ' + pjFmt.inr(d.net) : ''));
    }
    g.append('rect').attr('width', w).attr('height', h).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [[d.grp], ['Net ' + pjFmt.inr(d.net) + ' (' + pjFmt.pct(d.share, 1) + ' of total)']]))
      .on('mouseleave', () => tip.hide());
  });
});

// Fix list as bars ranked by value, coloured by severity; select a bar to see the lines
dash.draw('faultbars', (el) => {
  const data = pjStatus(el, 'faults'); if (!data) return;
  if (!data.length) { el.textContent = 'No faults on the lines in view.'; return; }
  const pick = dash.params().fault || data[0].code;
  const rows = [...data].sort((a, b) => b.value - a.value);
  const W = el.clientWidth || 600, rowH = 34, H = rows.length * rowH + 4, valW = 170;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Faults by line value');
  el.replaceChildren(svg.node());
  const tip = pjTip(el);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.value) || 1]).range([0, Math.max(40, W - valW)]);
  const col = {High: 'var(--color-bad)', Medium: 'var(--color-warn)', Low: 'var(--cds-chart-muted)'};
  rows.forEach((r, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`).style('cursor', 'pointer');
    const on = r.code === pick;
    g.append('text').attr('class', 'ink').attr('x', 0).attr('y', 12).style('font-weight', on ? 600 : null).text((r.title.length > 70 ? r.title.slice(0, 68) + '…' : r.title));
    const w = Math.max(2, x(r.value));
    g.append('rect').attr('x', 0).attr('y', 18).attr('height', 9).attr('width', w).attr('rx', 3).style('fill', col[r.severity] || col.Low).style('opacity', on ? 1 : 0.8);
    g.append('text').attr('x', w + 6).attr('y', 27).text(pjFmt.inr(r.value) + ' · ' + pjFmt.int(r.docs) + (r.docs === 1 ? ' document' : ' documents'));
    if (on) g.append('rect').attr('x', -6).attr('y', 1).attr('width', 3).attr('height', rowH - 4).attr('rx', 1.5).style('fill', 'var(--color-fg)');
    g.append('rect').attr('x', -6).attr('width', W + 6).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [[r.title], [r.severity + ' · ' + pjFmt.inr(r.value) + ' on ' + pjFmt.int(r.docs) + ' documents'], [r.owner + ': ' + r.action, true]]))
      .on('mouseleave', () => tip.hide())
      .on('click', () => dash.setParams({fault: on && dash.params().fault ? null : r.code}));
  });
});

// Customers at risk: quiet and slowing customers ranked by sales at stake
dash.draw('atrisk', (el) => {
  const data = pjStatus(el, 'healthAll'); if (!data) return;
  const rows = data.filter((r) => r.status !== 'Active').sort((a, b) => b.sales - a.sales);
  if (!rows.length) { el.textContent = 'Every customer ordered in the last 30 days.'; return; }
  const show = rows.slice(0, 10);
  const W = el.clientWidth || 320, rowH = 32, H = show.length * rowH + 4, valW = 128;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Quiet and slowing customers by sales');
  el.replaceChildren(svg.node());
  const tip = pjTip(el);
  const x = d3.scaleLinear().domain([0, d3.max(show, (r) => r.sales) || 1]).range([0, Math.max(40, W - valW)]);
  const pick = dash.params().cust;
  show.forEach((r, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`).style('cursor', 'pointer');
    const nm = r.cust.length > 40 ? r.cust.slice(0, 38) + '…' : r.cust;
    g.append('text').attr('class', 'ink').attr('x', 0).attr('y', 11).text(nm);
    const w = Math.max(2, x(r.sales));
    g.append('rect').attr('x', 0).attr('y', 16).attr('height', 8).attr('width', w).attr('rx', 3)
      .style('fill', r.status === 'Quiet' ? 'var(--color-bad)' : 'var(--color-warn)').style('opacity', pick && pick !== r.cust ? 0.35 : 1);
    g.append('text').attr('x', w + 6).attr('y', 24).text(pjFmt.inr(r.sales) + ' · ' + r.quiet + 'd');
    g.append('rect').attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [[r.cust], ['Sales ' + pjFmt.inr(r.sales) + ' · ' + r.invoices + ' invoices'], ['Last order ' + pjFmt.day(r.last) + ' (' + r.quiet + ' days)'], ...(r.signal ? [[r.signal, true]] : [])]))
      .on('mouseleave', () => tip.hide())
      .on('click', () => dash.setParams({cust: pick === r.cust ? null : r.cust, fault: null}));
  });
  if (rows.length > show.length) {
    const p = document.createElement('p'); p.className = 'sub'; p.style.margin = '4px 0 0';
    p.textContent = 'and ' + (rows.length - show.length) + ' more, worth ' + pjFmt.inr(d3.sum(rows.slice(10), (r) => r.sales)) + ' in the table below';
    el.appendChild(p);
  }
});

// Net sales trend in the headline tile
dash.draw('k-spark', (el) => {
  const data = pjStatus(el, 'monthly'); if (!data || data.length < 2) { if (data) el.replaceChildren(); return; }
  const W = el.clientWidth || 180, H = 34;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Net sales by month: ' + data.map((d) => pjFmt.month(d.month) + ' ' + pjFmt.inr(d.net)).join(', '));
  el.replaceChildren(svg.node());
  const x = d3.scaleBand().domain(data.map((d) => d.month)).range([0, W]).padding(0.25);
  const y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.net) || 1]).range([H - 2, 2]);
  const tip = pjTip(el);
  data.forEach((d, i) => {
    svg.append('rect').attr('x', x(d.month)).attr('width', x.bandwidth()).attr('y', y(Math.max(0, d.net))).attr('height', Math.max(1, y(0) - y(Math.max(0, d.net)))).attr('rx', 2)
      .style('fill', dash.colors[0]).style('opacity', i === data.length - 1 ? 1 : 0.55);
    svg.append('rect').attr('x', x(d.month) - 2).attr('width', x.step()).attr('height', H).style('fill', 'transparent')
      .on('mousemove', (ev) => tip.show(ev, [[pjFmt.monthLong(d.month)], ['Net ' + pjFmt.inr(d.net)]])).on('mouseleave', () => tip.hide());
  });
});

// Share meter in the concentration tile
dash.draw('k-top5bar', (el) => {
  const k = dash.data('kpis'); const r = k.status === 'ok' && k.data[0]; if (!r) { el.replaceChildren(); return; }
  const bar = document.createElement('div'); bar.className = 'seg'; bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', 'Top 5 customers ' + pjFmt.pct(r.top5Share) + ' of net sales');
  const a = document.createElement('span'); a.style.flex = String(Math.max(0.001, r.top5Share)); a.style.background = 'var(--color-warn)';
  const b = document.createElement('span'); b.style.flex = String(Math.max(0.001, 1 - r.top5Share)); b.style.background = 'var(--cds-chart-muted)';
  bar.append(a, b); el.replaceChildren(bar);
});


// State filter choices, from the checked lines
dash.draw('f-state', (sel) => {
  const b = dash.data('base');
  const rows = b.status === 'ok' ? b.data : [];
  const vals = [...new Set(rows.map(pjStateOf))].filter(Boolean).sort();
  const p = dash.params();
  if (p.st && !vals.includes(p.st)) vals.push(p.st);
  sel.replaceChildren(new Option('All states', ''), ...vals.map((v) => new Option(v, v)));
  sel.value = p.st || '';
  sel.onchange = () => dash.setParams({st: sel.value || null, fault: null});
});

// India map: each state shaded by net sales, click to filter
const pjNorm = (n) => {
  const k = String(n || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
  const alias = {arunanchalpradesh: 'arunachalpradesh', nctofdelhi: 'delhi', andamanandnicobarisland: 'andamanandnicobarislands', ladakh: 'jammuandkashmir',
    dadaraandnagarhavelli: 'dadraandnagarhaveli', dadraandnagarhavelianddamananddiu: 'dadraandnagarhaveli', orissa: 'odisha', pondicherry: 'puducherry', uttaranchal: 'uttarakhand'};
  return alias[k] || k;
};
dash.draw('statemap', (el) => {
  const data = pjStatus(el, 'statesMap'); if (!data) return;
  const geo = window.PJ_INDIA;
  if (geo && !geo.wound) {
    // d3 wants outer rings clockwise; flip any shape that would cover the globe
    geo.features.forEach((f) => { if (d3.geoArea(f) > 2 * Math.PI) { const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates; polys.forEach((poly) => poly.forEach((ring) => ring.reverse())); } });
    geo.wound = true;
  }
  if (!geo) { el.textContent = 'The map couldn’t load.'; return; }
  const by = new Map(data.map((d) => [pjNorm(d.st), d]));
  const W = Math.min(el.clientWidth || 440, 560), H = Math.round(W * 1.08);
  const proj = d3.geoMercator().fitExtent([[6, 6], [W - 6, H - 10]], geo);
  const path = d3.geoPath(proj);
  const svg = d3.create('svg').attr('class', 'imap').attr('viewBox', `0 0 ${W} ${H}`).attr('width', W).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Map of India shaded by share of net sales: ' + data.slice(0, 6).map((d) => d.st + ' ' + pjFmt.pct(d.share)).join(', '));
  el.replaceChildren(svg.node());
  // Five steps of share, light to dark, plus a hatch for states with no sales
  const breaks = [0.01, 0.03, 0.06, 0.15];
  const steps = ['Under 1%', '1 to 3%', '3 to 6%', '6 to 15%', '15% or more'];
  const cls = (share) => breaks.filter((x) => share >= x).length;
  const uid = 'nos' + Math.random().toString(36).slice(2, 8);
  const pat = svg.append('defs').append('pattern').attr('id', uid).attr('width', 6).attr('height', 6).attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
  pat.append('rect').attr('width', 6).attr('height', 6).attr('class', 'imap-none-bg');
  pat.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 6).attr('class', 'imap-none-ln');
  const pick = dash.params().st || null;
  const shapes = svg.append('g').attr('class', 'imap-land');
  // Rich hover card
  let tip = el.querySelector(':scope > .tip.maptip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'tip maptip'; tip.hidden = true; el.appendChild(tip); }
  const showTip = (ev, f, d) => {
    tip.replaceChildren();
    const add = (cls2, txt) => { const x = document.createElement('div'); x.className = cls2; x.textContent = txt; tip.appendChild(x); return x; };
    add('mt-name', d ? d.st : f.properties.name);
    if (d) {
      const v = add('mt-val', pjFmt.inr(d.net)); const sh = document.createElement('span'); sh.textContent = pjFmt.pct(d.share, 1) + ' of sales'; v.appendChild(sh);
      const bar = add('mt-bar', ''); const i = document.createElement('i'); i.style.width = Math.max(2, Math.min(100, d.share * 100)) + '%'; bar.appendChild(i);
      add('mt-row', pjFmt.int(d.customers) + (d.customers === 1 ? ' customer' : ' customers') + ' · ' + pjFmt.int(d.lines) + ' lines');
      add('mt-row m', 'Largest: ' + d.topCust + ' (' + pjFmt.inr(d.topCustNet) + ')');
      add('mt-hint', pick === d.st ? 'Click to show all states' : 'Click to show only this state');
    } else add('mt-row m', 'No sales in this period');
    tip.hidden = false;
    const bx = el.getBoundingClientRect();
    let x = ev.clientX - bx.left + 14, y = ev.clientY - bx.top + 14;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > bx.width) x = Math.max(0, ev.clientX - bx.left - w - 14);
    if (y + h > bx.height) y = Math.max(0, ev.clientY - bx.top - h - 14);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  };
  geo.features.forEach((f) => {
    const d = by.get(pjNorm(f.properties.name));
    const has = d && d.net > 0;
    const on = d && pick === d.st;
    shapes.append('path').datum(f).attr('d', path(f)).attr('data-name', f.properties.name)
      .attr('class', 'imap-st' + (on ? ' on' : '') + (pick && !on ? ' dim' : '') + (d ? ' has' : ''))
      .style('fill', has ? `var(--m${cls(d.share) + 1})` : `url(#${uid})`)
      .on('mousemove', function (ev) { this.parentNode.appendChild(this); showTip(ev, f, d); })
      .on('mouseleave', () => { tip.hidden = true; shapes.selectAll('.imap-st.on').raise(); })
      .on('click', () => { if (d) dash.setParams({st: pick === d.st ? null : d.st, fault: null}); });
  });
  shapes.selectAll('.imap-st.on').raise();
  // Share labels on the five largest states
  const lab = svg.append('g').attr('class', 'imap-labs').style('pointer-events', 'none');
  data.filter((d) => d.net > 0).slice(0, 5).forEach((d, i) => {
    const f = geo.features.find((g) => pjNorm(g.properties.name) === pjNorm(d.st)); if (!f) return;
    const [cx, cy] = path.centroid(f);
    const t = pjFmt.pct(d.share), w = 12 + t.length * 7;
    const g = lab.append('g').attr('class', 'imap-pin' + (i === 0 ? ' lead' : '')).attr('transform', `translate(${cx},${cy})`);
    g.append('rect').attr('x', -w / 2).attr('y', -11).attr('width', w).attr('height', 22).attr('rx', 11);
    g.append('text').attr('y', 4).attr('text-anchor', 'middle').text(t);
  });
  // Unmatched states (not on the map) are named under it
  const missing = data.filter((d) => d.net > 0 && !geo.features.some((g) => pjNorm(g.properties.name) === pjNorm(d.st)));
  if (missing.length) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = 'Not on the map: ' + missing.map((d) => d.st + ' ' + pjFmt.inr(d.net)).join(', '); el.appendChild(p); }
  // Stepped legend with the number of states in each step
  const cnt = [0, 0, 0, 0, 0]; data.forEach((d) => { if (d.net > 0) cnt[cls(d.share)]++; });
  const leg = document.createElement('div'); leg.className = 'imap-leg';
  const head = document.createElement('div'); head.className = 'imap-leg-h'; head.textContent = 'Share of net sales'; leg.appendChild(head);
  const row = document.createElement('div'); row.className = 'imap-leg-r';
  steps.forEach((s, i) => {
    const c = document.createElement('div'); c.className = 'imap-leg-c';
    const sw = document.createElement('i'); sw.style.background = `var(--m${i + 1})`; c.appendChild(sw);
    const tx = document.createElement('span'); tx.textContent = s; c.appendChild(tx);
    const n = document.createElement('b'); n.textContent = cnt[i] ? cnt[i] + (cnt[i] === 1 ? ' state' : ' states') : '—'; c.appendChild(n);
    row.appendChild(c);
  });
  const none = document.createElement('div'); none.className = 'imap-leg-c';
  const nsw = document.createElement('i'); nsw.className = 'none'; none.appendChild(nsw);
  const ntx = document.createElement('span'); ntx.textContent = 'No sales'; none.appendChild(ntx);
  row.appendChild(none);
  leg.appendChild(row);
  el.appendChild(leg);
});

// Top customers: monthly trend, size and share in one row each
dash.draw('customers', (el) => {
  const data = pjStatus(el, 'customers'); if (!data) return;
  if (!data.length) { el.textContent = 'No lines for these filters.'; return; }
  const pick = dash.params().cust || null;
  const max = d3.max(data.filter((d) => !d.other), (d) => d.net) || 1;
  const smax = d3.max(data.filter((d) => !d.other), (d) => d3.max(d.series || [], (x) => x.net)) || 1;
  const tip = pjTip(el);
  const head = document.createElement('div'); head.className = 'ctab-row ctab-head';
  ['Customer', 'By month', 'Net sales'].forEach((t) => { const s = document.createElement('span'); s.textContent = t; head.appendChild(s); });
  const rows = data.map((d) => {
    const row = document.createElement('div'); row.className = 'ctab-row' + (d.other ? ' other' : '') + (pick && pick === d.cust ? ' on' : '') + (pick && pick !== d.cust ? ' dim' : '');
    const n = document.createElement('span'); n.className = 'n'; n.textContent = d.cust; n.title = d.cust;
    const sp = document.createElement('span'); sp.className = 'sp';
    const ser = d.series || [];
    if (ser.length > 1 && !d.other) {
      const w = 84, h = 22, x = d3.scaleBand().domain(ser.map((q) => q.month)).range([0, w]).padding(0.2), y = d3.scaleLinear().domain([0, smax]).range([h, 1]);
      const sv = d3.select(sp).append('svg').attr('width', w).attr('height', h).attr('aria-hidden', 'true');
      ser.forEach((q) => sv.append('rect').attr('x', x(q.month)).attr('width', x.bandwidth()).attr('y', y(Math.max(0, q.net))).attr('height', Math.max(q.net > 0 ? 1.5 : 0, h - y(Math.max(0, q.net)))).attr('rx', 1.5).style('fill', dash.colors[0]));
      sv.append('line').attr('x1', 0).attr('x2', w).attr('y1', h - 0.5).attr('y2', h - 0.5).style('stroke', 'var(--color-border-line)');
    }
    const v = document.createElement('span'); v.className = 'v';
    const bar = document.createElement('i'); bar.style.width = Math.max(2, (Math.max(0, d.net) / max) * 100) + '%'; bar.style.background = d.other ? 'var(--cds-chart-muted)' : dash.colors[0];
    const t = document.createElement('b'); t.textContent = pjFmt.inr(d.net) + ' · ' + pjFmt.pct(d.share);
    if (d.other) v.append(t); else v.append(t, bar);
    row.append(n, sp, v);
    row.addEventListener('mousemove', (ev) => tip.show(ev, [[d.cust], ['Net ' + pjFmt.inr(d.net) + ' (' + pjFmt.pct(d.share, 1) + ' of total)'], ...(ser.length > 1 ? [[ser.map((q) => pjFmt.month(q.month) + ' ' + pjFmt.inr(q.net)).join(' · '), true]] : []), ...(d.returns > 0 ? [['Returns ' + pjFmt.inr(d.returns) + ' (' + pjFmt.pct(d.retPct, 1) + ' of sales)', true]] : [])]));
    row.addEventListener('mouseleave', () => tip.hide());
    if (!d.other) { row.tabIndex = 0; row.style.cursor = 'pointer'; const go = () => dash.setParams({cust: pick === d.cust ? null : d.cust, fault: null}); row.onclick = go; row.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; }
    return row;
  });
  el.replaceChildren(head, ...rows);
});

// Calendar of invoicing days
dash.draw('calendar', (el) => {
  const data = pjStatus(el, 'daily'); if (!data) return;
  if (!data.length) { el.textContent = 'No invoices for these filters.'; return; }
  const p = dash.params();
  const per = dash.data('period'); const pr = per.status === 'ok' && per.data && per.data[0];
  const first = p.month ? p.month : (pr && pr.first) || data[0].date.slice(0, 7);
  const last = p.month ? p.month : (pr && pr.last) || data[data.length - 1].date.slice(0, 7);
  const start = new Date(first + '-01T00:00:00Z');
  const end = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7), 0));
  const days = d3.utcDays(start, d3.utcDay.offset(end, 1));
  const byDay = new Map(data.map((d) => [d.date, d]));
  const week0 = d3.utcMonday.floor(start);
  const nWeeks = d3.utcMonday.count(week0, end) + 1;
  const W = el.clientWidth || 600, top = 16, left = 30;
  const cell = Math.max(8, Math.min(22, Math.floor((W - left - 4) / nWeeks) - 2)), gap = 2;
  const H = top + 7 * (cell + gap) + 4;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Net sales by invoice day');
  el.replaceChildren(svg.node());
  const max = d3.max(data, (d) => Math.max(0, d.net)) || 1;
  const tip = pjTip(el);
  ['Mon', 'Wed', 'Fri'].forEach((t, i) => svg.append('text').attr('x', 0).attr('y', top + (i * 2) * (cell + gap) + cell - 2).text(t));
  const months = d3.utcMonths(start, d3.utcDay.offset(end, 1));
  months.forEach((mo) => { const wk = d3.utcMonday.count(week0, mo); svg.append('text').attr('x', left + wk * (cell + gap)).attr('y', 11).text(d3.utcFormat('%b')(mo)); });
  days.forEach((dt) => {
    const key = d3.utcFormat('%Y-%m-%d')(dt);
    const d = byDay.get(key);
    const wk = d3.utcMonday.count(week0, dt), dow = (dt.getUTCDay() + 6) % 7;
    const v = d ? Math.max(0, d.net) : 0;
    svg.append('rect').attr('x', left + wk * (cell + gap)).attr('y', top + dow * (cell + gap)).attr('width', cell).attr('height', cell).attr('rx', 2)
      .style('fill', d && v > 0 ? `color-mix(in srgb, ${dash.colors[0]} ${Math.round(18 + 82 * Math.sqrt(v / max))}%, var(--color-panel))` : 'var(--soft)')
      .on('mousemove', (ev) => tip.show(ev, [[pjFmt.day(key) + ', ' + d3.utcFormat('%A')(dt)], d ? ['Net ' + pjFmt.inr(d.net) + ' on ' + d.docs + (d.docs === 1 ? ' document' : ' documents')] : ['No invoices', true]]))
      .on('mouseleave', () => tip.hide());
  });
  const busiest = [...data].sort((a, b) => b.net - a.net)[0];
  const note = document.createElement('p'); note.className = 'sub'; note.style.margin = '4px 0 0';
  const monthEnd = data.filter((d) => +d.date.slice(8, 10) >= 25).reduce((s, d) => s + d.net, 0), tot = data.reduce((s, d) => s + d.net, 0);
  note.textContent = 'Busiest day ' + pjFmt.day(busiest.date) + ' (' + pjFmt.inr(busiest.net) + '). ' + (tot > 0 ? pjFmt.pct(monthEnd / tot) + ' of net sales was invoiced on the 25th or later.' : '');
  el.appendChild(note);
});
