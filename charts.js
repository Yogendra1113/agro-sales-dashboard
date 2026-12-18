// v17: richer chart types. Each chart reads the same calcs as the lists it replaces, so every figure stays the same.
(() => {
  const P = () => dash.params();
  const toggleP = (k, v) => () => dash.setParams({[k]: P()[k] === v ? null : v, fault: null});
  const plural = (n, w, ws) => pjFmt.int(n) + ' ' + (n === 1 ? w : ws || w + 's');
  const CAT = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
  const MUTED = 'var(--cds-chart-muted)';
  const svgEl = (el, W, H, label) => { const s = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('width', '100%').attr('height', H).attr('role', 'img').attr('aria-label', label); el.replaceChildren(s.node()); return s; };
  const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const crShort = (v) => { const a = Math.abs(v); return a >= 1e7 ? (v / 1e7).toFixed(a >= 1e9 ? 0 : 1) + ' Cr' : a >= 1e5 ? (v / 1e5).toFixed(0) + ' L' : Math.round(v / 1e3) + 'k'; };

  // ---------- Donut with a side legend ----------
  // rows: [{label, value, share, tip, click, on, other}]
  function donut(el, rows, o = {}) {
    rows = rows.filter((r) => r.value > 0);
    if (!rows.length) { el.textContent = o.empty || 'Nothing for these filters.'; return; }
    const total = d3.sum(rows, (r) => r.value);
    const picked = rows.some((r) => r.on);
    const box = document.createElement('div'); box.className = 'dn';
    const S = 196, R = S / 2, r0 = R * 0.64;
    const svg = d3.select(box).append('svg').attr('class', 'dn-svg').attr('viewBox', `0 0 ${S} ${S}`).attr('width', S).attr('height', S).attr('role', 'img')
      .attr('aria-label', (o.label || 'Share') + ': ' + rows.map((r) => r.label + ' ' + pjFmt.pct(r.value / total)).join(', '));
    const g = svg.append('g').attr('transform', `translate(${R},${R})`);
    const pie = d3.pie().value((r) => r.value).sort(null).padAngle(0.012);
    const arc = d3.arc().innerRadius(r0).outerRadius(R - 6).cornerRadius(3);
    const arcHi = d3.arc().innerRadius(r0).outerRadius(R).cornerRadius(3);
    const col = (r, i) => (r.other ? MUTED : r.color || CAT[i % CAT.length]);
    const tip = pjTip(el);
    const center = g.append('g').attr('class', 'dn-c');
    const cv = center.append('text').attr('class', 'dn-cv').attr('y', 2).attr('text-anchor', 'middle');
    const cl = center.append('text').attr('class', 'dn-cl').attr('y', 22).attr('text-anchor', 'middle');
    const setCenter = (r) => { const x = r || rows[0]; cv.text(pjFmt.pct(x.value / total)); cl.text(short(r ? r.label : o.center || x.label, 20)); };
    setCenter(rows.find((r) => r.on));
    const paths = g.selectAll('path').data(pie(rows)).join('path')
      .attr('d', (a) => (a.data.on ? arcHi(a) : arc(a))).style('fill', (a, i) => col(a.data, i))
      .style('opacity', (a) => (picked && !a.data.on ? 0.35 : 1)).style('cursor', (a) => (a.data.click ? 'pointer' : 'default'))
      .on('mousemove', function (ev, a) { d3.select(this).attr('d', arcHi(a)); setCenter(a.data); if (a.data.tip) tip.show(ev, a.data.tip); })
      .on('mouseleave', function (ev, a) { if (!a.data.on) d3.select(this).attr('d', arc(a)); setCenter(rows.find((r) => r.on)); tip.hide(); })
      .on('click', (ev, a) => a.data.click && a.data.click());
    const leg = document.createElement('div'); leg.className = 'dn-leg';
    rows.forEach((r, i) => {
      const row = document.createElement(r.click ? 'button' : 'div'); row.className = 'dn-row' + (r.on ? ' on' : '') + (picked && !r.on ? ' dim' : '');
      if (r.click) { row.type = 'button'; row.onclick = r.click; }
      const sw = document.createElement('i'); sw.style.background = col(r, i);
      const nm = document.createElement('span'); nm.className = 'dn-n'; nm.textContent = r.label; nm.title = r.label;
      const pc = document.createElement('b'); pc.textContent = pjFmt.pct(r.value / total, r.value / total < 0.1 ? 1 : 0);
      const vv = document.createElement('span'); vv.className = 'dn-v'; vv.textContent = r.vtext != null ? r.vtext : o.fmt ? o.fmt(r.value) : pjFmt.inr(r.value);
      row.append(sw, nm, pc, vv);
      row.onmouseenter = () => { paths.filter((a) => a.data === r).attr('d', arcHi); setCenter(r); };
      row.onmouseleave = () => { paths.filter((a) => a.data === r && !r.on).attr('d', arc); setCenter(rows.find((x) => x.on)); };
      leg.appendChild(row);
    });
    box.appendChild(leg);
    el.replaceChildren(box);
  }
  window.pjDonut = donut;

  // ---------- Treemap ----------
  function treemap(el, items, o = {}) {
    const pos = items.filter((d) => d.value > 0);
    if (!pos.length) { el.textContent = o.empty || 'Nothing for these filters.'; return; }
    const W = el.clientWidth || 360, H = o.height || 300;
    const svg = svgEl(el, W, H, (o.label || 'Treemap') + ': ' + pos.slice(0, 6).map((d) => d.name + ' ' + pjFmt.pct(d.share)).join(', '));
    const root = d3.hierarchy({children: pos}).sum((d) => d.value).sort((a, b) => (a.data.other ? 1 : 0) - (b.data.other ? 1 : 0) || b.value - a.value);
    d3.treemap().size([W, H]).paddingInner(3).round(true).tile(d3.treemapSquarify.ratio(1.3))(root);
    const max = d3.max(pos.filter((d) => !d.other), (d) => d.value) || 1;
    const tip = pjTip(el);
    root.leaves().forEach((n) => {
      const d = n.data, w = n.x1 - n.x0, h = n.y1 - n.y0;
      const k = d.other ? 0 : Math.sqrt(d.value / max);
      const g = svg.append('g').attr('class', 'tm-cell' + (d.click ? ' click' : '')).attr('transform', `translate(${n.x0},${n.y0})`);
      g.append('rect').attr('width', w).attr('height', h).attr('rx', 8)
        .style('fill', d.other ? MUTED : `color-mix(in srgb, var(--m5) ${Math.round(30 + 70 * k)}%, var(--m2))`).style('opacity', d.other ? 0.5 : 1);
      const dark = !d.other && k > 0.45;
      if (w > 62 && h > 34) {
        const fit = Math.floor((w - 16) / 7);
        g.append('text').attr('class', 'tm-n' + (dark ? ' on-dark' : '')).attr('x', 9).attr('y', 20).text(short(d.name, Math.max(4, fit)));
        g.append('text').attr('class', 'tm-v' + (dark ? ' on-dark' : '')).attr('x', 9).attr('y', 37).text(pjFmt.pct(d.share) + (w > 120 ? ' · ' + pjFmt.inr(d.value) : ''));
      }
      g.append('rect').attr('width', w).attr('height', h).attr('rx', 8).style('fill', 'transparent')
        .on('mousemove', (ev) => tip.show(ev, d.tip || [[d.name], [pjFmt.inr(d.value) + ' · ' + pjFmt.pct(d.share, 1) + ' of sales']]))
        .on('mouseleave', () => tip.hide()).on('click', () => d.click && d.click());
    });
  }

  // ---------- Overview: product groups as a treemap ----------
  dash.draw('tm-groups', (el) => {
    const data = pjStatus(el, 'groups'); if (!data) return;
    treemap(el, data.map((d) => ({name: d.other ? d.grp : pjLean(d.grp), value: d.net, share: d.share, other: !!d.other, tip: [[d.grp], [pjFmt.inr(d.net) + ' · ' + pjFmt.pct(d.share, 1) + ' of sales']]})), {label: 'Net sales by product group', height: 320, empty: 'No sales for these filters.'});
  });

  // ---------- Products: brands as a treemap ----------
  dash.draw('tm-brands', (el) => {
    const data = pjStatus(el, 'vBrand'); if (!data) return;
    const b = data.filter((r) => r.brand && r.net > 0);
    const top = b.slice(0, 9), rest = b.slice(9);
    const items = top.map((r) => ({name: r.brand, value: r.net, share: r.share, tip: [[r.brand], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.products, 'pack') + ', ' + plural(r.customers, 'customer'), true]]}));
    if (rest.length) { const v = d3.sum(rest, (r) => r.net), s = d3.sum(rest, (r) => r.share); items.push({name: rest.length + ' other brands', value: v, share: s, other: true, tip: [[rest.length + ' other brands'], [pjFmt.inr(v) + ' · ' + pjFmt.pct(s, 1) + ' of sales']]}); }
    treemap(el, items, {label: 'Net sales by brand', height: 280, empty: 'No branded sales for these filters.'});
  });

  // ---------- Donuts that replace part-of-whole lists ----------
  dash.draw('d-vc-bands', (el) => {
    const d = pjStatus(el, 'vCustSum'); if (!d) return;
    const s = d[0]; if (!s || !s.count) { el.textContent = 'No sales for these filters.'; return; }
    const n = s.count, c = (a, b) => Math.max(0, Math.min(b, n) - a);
    const rows = [['Top 5 customers', s.top5, c(0, 5)], ['Customers 6 to 10', s.next5, c(5, 10)], ['Customers 11 to 20', s.next10, c(10, 20)], [s.restN ? 'The other ' + s.restN : 'Everyone else', s.rest, s.restN || c(20, n)]].filter((r) => r[1] > 0.0005)
      .map(([label, v, k]) => ({label, value: v, other: false, vtext: '', tip: [[label], [pjFmt.pct(v, 1) + ' of net sales']]}));
    donut(el, rows, {label: 'Share of net sales by customer rank', fmt: (v) => pjFmt.pct(v, 1), center: 'Top 5 customers'});
  });
  dash.draw('d-vp-form', (el) => {
    const d = pjStatus(el, 'vForm'); if (!d) return;
    const p = P().cat;
    const rows = d.filter((r) => r.net > 0).map((r) => {
      const cat = r.form === 'Technical' ? 'Technical (raw material)' : 'Formulation';
      return {label: r.form === 'GR' ? 'Granules (GR)' : r.form, value: r.net, on: false, tip: [[r.form], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.customers, 'customer') + ' · click to show only ' + (cat === 'Formulation' ? 'formulations' : 'technicals'), true]], click: toggleP('cat', cat)};
    });
    donut(el, rows, {label: 'Net sales by product form', empty: 'No sales for these filters.'});
  });
  dash.draw('d-vs-net', (el) => {
    const d = pjStatus(el, 'vTeam'); if (!d) return;
    const p = P().sp;
    const rows = d.filter((r) => r.net > 0).map((r) => ({label: r.sp, value: r.net, on: p === r.sp, other: r.sp === 'Not assigned', tip: [[r.sp], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.customers, 'customer') + ', ' + plural(r.invoices, 'invoice'), true]], click: toggleP('sp', r.sp)}));
    donut(el, rows, {label: 'Net sales by salesperson', empty: 'No sales for these filters.'});
  });
  dash.draw('d-vm-terms', (el) => {
    const d = pjStatus(el, 'terms'); if (!d) return;
    const pos = d.filter((r) => r.value > 0);
    const top = pos.slice(0, 5), rest = pos.slice(5);
    const rows = top.map((r) => ({label: r.terms, value: r.value, tip: [[r.terms], [pjFmt.inr(r.value) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales']]}));
    if (rest.length) { const v = d3.sum(rest, (r) => r.value); rows.push({label: rest.length + ' other terms', value: v, other: true, tip: [[rest.length + ' other terms'], [pjFmt.inr(v)]]}); }
    donut(el, rows, {label: 'Sales by payment terms', empty: 'No sale invoices for these filters.'});
  });
  dash.draw('d-vq-gst', (el) => {
    const d = pjStatus(el, 'vGst'); if (!d) return;
    const rows = d.map((r, i) => ({label: r.label, value: r.value, color: i === 0 ? 'var(--c1)' : 'var(--c4)', tip: [[r.label], [pjFmt.inr(r.value) + ' on ' + plural(r.lines, 'line')], ...(r.wrong ? [[plural(r.wrong, 'line') + ' (' + pjFmt.inr(r.wrongValue) + ') don’t fit the bill-to state', true]] : [])]}));
    donut(el, rows, {label: 'Sales by GST split', empty: 'No sales for these filters.'});
  });

  // ---------- Money: the weeks ahead as columns ----------
  dash.draw('c-vm-weeks', (el) => {
    const d = pjStatus(el, 'vWeeks'); if (!d) return;
    if (!d.some((r) => r.value > 0)) { el.textContent = 'Nothing falls due after the latest month.'; return; }
    const W = el.clientWidth || 360, H = 250, m = {t: 26, r: 4, b: 40, l: 4};
    const svg = svgEl(el, W, H, 'Money falling due by week: ' + d.map((r) => r.label + ' ' + pjFmt.inr(r.value)).join(', '));
    const x = d3.scaleBand().domain(d.map((r, i) => i)).range([m.l, W - m.r]).padding(0.28);
    const y = d3.scaleLinear().domain([0, d3.max(d, (r) => r.value) || 1]).nice().range([H - m.b, m.t]);
    const tip = pjTip(el);
    const top = d3.max(d.filter((r) => !r.other), (r) => r.value);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', H - m.b + 0.5).attr('y2', H - m.b + 0.5).style('stroke', 'var(--cds-chart-axis)');
    d.forEach((r, i) => {
      const g = svg.append('g');
      const h = Math.max(r.value > 0 ? 3 : 0, H - m.b - y(r.value));
      g.append('rect').attr('x', x(i)).attr('width', x.bandwidth()).attr('y', H - m.b - h).attr('height', h).attr('rx', Math.min(6, x.bandwidth() / 3))
        .style('fill', r.other ? MUTED : r.value === top ? 'var(--c4)' : 'var(--c1)');
      if (x.bandwidth() > 26) g.append('text').attr('class', 'ink').attr('x', x(i) + x.bandwidth() / 2).attr('y', H - m.b - h - 6).attr('text-anchor', 'middle').style('font-size', '11.5px').text(crShort(r.value));
      const lab = r.other ? 'Later' : r.label.replace('Week of ', '');
      g.append('text').attr('x', x(i) + x.bandwidth() / 2).attr('y', H - m.b + 16).attr('text-anchor', 'middle').style('font-size', '11.5px').text(lab);
      g.append('rect').attr('x', x(i) - 3).attr('width', x.bandwidth() + 6).attr('y', m.t - 20).attr('height', H - m.t - m.b + 20).style('fill', 'transparent')
        .on('mousemove', (ev) => tip.show(ev, [[r.other ? 'Due after the next eight weeks' : r.label], [pjFmt.inr(r.value) + ' on ' + plural(r.invoices, 'invoice')]])).on('mouseleave', () => tip.hide());
    });
  });

  // ---------- Overview: how sales flow (Sankey) ----------
  function bucket(lines, key, n, otherName) {
    const m = new Map(); lines.forEach((l) => { const k = key(l); m.set(k, (m.get(k) || 0) + l.gross); });
    const ranked = [...m].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const keep = new Set(ranked.slice(0, n).map((x) => x[0]));
    return (l) => { const k = key(l); return keep.has(k) ? k : otherName; };
  }
  dash.draw('sankey', (el) => {
    const lines = pjStatus(el, 'lines'); if (!lines) return;
    if (!lines.length) { el.textContent = 'No sales for these filters.'; return; }
    const formName = (f) => (f === 'GR' ? 'Granules' : f || 'Not stated');
    const bSt = bucket(lines, (l) => pjStateOf(l), 5, 'Other states');
    const bSp = bucket(lines, (l) => l.sp || 'Not assigned', 3, 'Others');
    const bFm = bucket(lines, (l) => formName(l.form), 5, 'Other forms');
    const cols = [new Map(), new Map(), new Map()];
    const L1 = new Map(), L2 = new Map();
    lines.forEach((l) => {
      const a = bSt(l), b = bSp(l), c = bFm(l), v = l.gross;
      L1.set(a + '\u0001' + b, (L1.get(a + '\u0001' + b) || 0) + v);
      L2.set(b + '\u0001' + c, (L2.get(b + '\u0001' + c) || 0) + v);
    });
    const links1 = [...L1].map(([k, v]) => { const [s, t] = k.split('\u0001'); return {s, t, v}; }).filter((x) => x.v > 0);
    const links2 = [...L2].map(([k, v]) => { const [s, t] = k.split('\u0001'); return {s, t, v}; }).filter((x) => x.v > 0);
    links1.forEach((x) => { cols[0].set(x.s, (cols[0].get(x.s) || 0) + x.v); });
    links2.forEach((x) => { cols[2].set(x.t, (cols[2].get(x.t) || 0) + x.v); });
    links1.forEach((x) => { cols[1].set(x.t, (cols[1].get(x.t) || 0) + x.v); });
    const total = d3.sum([...cols[0].values()]);
    if (!(total > 0)) { el.textContent = 'No sales for these filters.'; return; }
    const isOther = (n) => /^Other|^Others$|^Not assigned$/.test(n);
    const order = (m) => [...m].sort((a, b) => (isOther(a[0]) ? 1 : 0) - (isOther(b[0]) ? 1 : 0) || b[1] - a[1]).map((x) => x[0]);
    const names = cols.map(order);
    const narrow = (el.clientWidth || 600) < 640;
    const W = Math.max(640, el.clientWidth || 640), H = 400, nodeW = 14, pad = 12, top = 8, bot = 8;
    const wrap = document.createElement('div'); wrap.className = 'tbl-wrap sk-scroll';
    const s = d3.select(wrap).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('width', W).attr('height', H).style('width', W + 'px').style('max-width', 'none').attr('role', 'img')
      .attr('aria-label', 'How net sales flow from state to salesperson to product form');
    el.replaceChildren(wrap);
    const labW = 150;
    const xs = [labW, W / 2 - nodeW / 2, W - labW - nodeW];
    const scale = d3.min(names.map((ns, i) => (H - top - bot - pad * (ns.length - 1)) / d3.sum(ns, (n) => cols[i].get(n))));
    const nodes = names.map((ns, i) => { let y = top; return ns.map((n) => { const v = cols[i].get(n), h = Math.max(2, v * scale); const o = {name: n, col: i, v, x: xs[i], y, h, outY: y, inY: y}; y += h + pad; return o; }); });
    const byName = nodes.map((ns) => new Map(ns.map((n) => [n.name, n])));
    // centre each column vertically
    nodes.forEach((ns) => { const used = d3.sum(ns, (n) => n.h) + pad * (ns.length - 1); const off = (H - top - bot - used) / 2; ns.forEach((n) => { n.y += off; n.outY = n.y; n.inY = n.y; }); });
    const stCol = new Map(names[0].map((n, i) => [n, isOther(n) ? MUTED : CAT[i % 5]]));
    const fmCol = new Map(names[2].map((n, i) => [n, isOther(n) ? MUTED : ['var(--c4)', 'var(--c5)', 'var(--c3)', 'var(--c2)', 'var(--c6)'][i % 5]]));
    const band = (sx, sy, tx, ty, h) => { const mx = (sx + tx) / 2; return `M${sx},${sy}C${mx},${sy} ${mx},${ty} ${tx},${ty}L${tx},${ty + h}C${mx},${ty + h} ${mx},${sy + h} ${sx},${sy + h}Z`; };
    const tip = pjTip(el);
    const gl = s.append('g').attr('class', 'sk-links');
    const draw = (links, a, b, colorOf) => {
      links.sort((p, q) => names[b].indexOf(p.t) - names[b].indexOf(q.t) || names[a].indexOf(p.s) - names[a].indexOf(q.s));
      // out offsets in target order, in offsets in source order
      const inOrder = [...links].sort((p, q) => names[a].indexOf(p.s) - names[a].indexOf(q.s));
      const outPos = new Map(), inPos = new Map();
      names[a].forEach((n) => { let y = byName[a].get(n).y; links.filter((x) => x.s === n).sort((p, q) => names[b].indexOf(p.t) - names[b].indexOf(q.t)).forEach((x) => { outPos.set(x, y); y += x.v * scale; }); });
      names[b].forEach((n) => { let y = byName[b].get(n).y; inOrder.filter((x) => x.t === n).forEach((x) => { inPos.set(x, y); y += x.v * scale; }); });
      links.forEach((x) => {
        const sN = byName[a].get(x.s), tN = byName[b].get(x.t);
        gl.append('path').attr('class', 'sk-link').attr('data-s', x.s).attr('data-t', x.t).attr('data-c', a)
          .attr('d', band(sN.x + nodeW, outPos.get(x), tN.x, inPos.get(x), Math.max(0.8, x.v * scale))).style('fill', colorOf(x))
          .on('mousemove', (ev) => tip.show(ev, [[x.s + ' → ' + x.t], [pjFmt.inr(x.v) + ' · ' + pjFmt.pct(x.v / total, 1) + ' of net sales']]))
          .on('mouseleave', () => tip.hide());
      });
    };
    draw(links1, 0, 1, (x) => stCol.get(x.s));
    draw(links2, 1, 2, (x) => fmCol.get(x.t));
    const gn = s.append('g');
    const hi = (n) => { s.classed('sk-hover', !!n); gl.selectAll('.sk-link').classed('hi', function () { if (!n) return false; const d = this.dataset; return (n.col === 0 && d.s === n.name && d.c === '0') || (n.col === 1 && (d.s === n.name || d.t === n.name)) || (n.col === 2 && d.t === n.name && d.c === '1'); }); };
    const filt = {0: 'st', 1: 'sp'};
    const lastLab = [null, null, null];
    nodes.flat().forEach((n) => {
      const c = n.col === 0 ? stCol.get(n.name) : n.col === 2 ? fmCol.get(n.name) : (isOther(n.name) ? MUTED : 'var(--brand)');
      const g = gn.append('g').attr('class', 'sk-node').style('cursor', filt[n.col] && !isOther(n.name) ? 'pointer' : 'default');
      g.append('rect').attr('x', n.x).attr('y', n.y).attr('width', nodeW).attr('height', n.h).attr('rx', 4).style('fill', c);
      const right = n.col === 0, mid = n.col === 1;
      const tx = right ? n.x - 10 : mid ? n.x + nodeW + 8 : n.x + nodeW + 10;
      const anchor = right ? 'end' : 'start';
      let cy = n.y + n.h / 2;
      if (n.h < 26) { const last = lastLab[n.col]; if (last != null && cy - last < 15) cy = last + 15; lastLab[n.col] = cy; } else lastLab[n.col] = cy + 13;
      if (n.h >= 9 || !mid) {
        g.append('text').attr('class', 'sk-n').attr('x', tx).attr('y', cy - (n.h >= 26 ? 3 : -4)).attr('text-anchor', anchor).text(short(n.name, 20));
        if (n.h >= 26) g.append('text').attr('class', 'sk-v').attr('x', tx).attr('y', cy + 13).attr('text-anchor', anchor).text(pjFmt.inr(n.v) + ' · ' + pjFmt.pct(n.v / total));
      }
      g.append('rect').attr('x', n.x - 4).attr('y', n.y - 2).attr('width', nodeW + 8).attr('height', n.h + 4).style('fill', 'transparent')
        .on('mousemove', (ev) => { hi(n); tip.show(ev, [[n.name], [pjFmt.inr(n.v) + ' · ' + pjFmt.pct(n.v / total, 1) + ' of net sales'], ...(filt[n.col] && !isOther(n.name) ? [['Click to show only this ' + (n.col === 0 ? 'state' : 'salesperson'), true]] : [])]); })
        .on('mouseleave', () => { hi(null); tip.hide(); })
        .on('click', () => { if (filt[n.col] && !isOther(n.name)) toggleP(filt[n.col], n.name)(); });
    });
    const heads = ['State', 'Salesperson', 'Product form'];
    const hd = document.createElement('div'); hd.className = 'sk-heads'; heads.forEach((h) => { const sp = document.createElement('span'); sp.textContent = h; hd.appendChild(sp); });
    hd.style.width = W + "px"; wrap.insertBefore(hd, wrap.firstChild);
    if (narrow) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = 'Swipe sideways to see the whole flow.'; el.appendChild(p); }
  });

  // ---------- Customers: value and frequency (bubbles) ----------
  dash.draw('bubbles', (el) => {
    const cust = pjStatus(el, 'vCust'); if (!cust) return;
    const h = dash.data('healthAll'); const status = new Map((h.data || []).map((r) => [r.cust, r]));
    const d = cust.filter((r) => r.net > 0 && r.invoices > 0);
    if (!d.length) { el.textContent = 'No sales for these filters.'; return; }
    const W = el.clientWidth || 600, H = 340, m = {t: 14, r: 16, b: 42, l: 64};
    const svg = svgEl(el, W, H, 'Customers by number of invoices and net sales, coloured by how recently they ordered');
    const x = d3.scaleLog().domain([0.8, Math.max(10, d3.max(d, (r) => r.invoices) * 1.25)]).range([m.l, W - m.r]);
    const y = d3.scaleLog().domain([Math.max(1e4, d3.min(d, (r) => r.net) * 0.6), d3.max(d, (r) => r.net) * 1.6]).range([H - m.b, m.t]);
    const rr = d3.scaleSqrt().domain([0, d3.max(d, (r) => r.net)]).range([3, Math.min(30, W / 22)]);
    const col = {Active: 'var(--color-ok)', Slowing: 'var(--color-warn)', Quiet: 'var(--color-bad)'};
    const gx = svg.append('g').attr('class', 'grid');
    const xt = [1, 2, 5, 10, 20, 50, 100].filter((v) => v <= x.domain()[1]);
    const yt = [1e5, 1e6, 1e7, 1e8, 1e9].filter((v) => v >= y.domain()[0] && v <= y.domain()[1]);
    yt.forEach((v) => { gx.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v)); svg.append('text').attr('x', m.l - 8).attr('y', y(v) + 4).attr('text-anchor', 'end').text(crShort(v).replace(' ', '\u00a0')); });
    xt.forEach((v) => { svg.append('text').attr('x', x(v)).attr('y', H - m.b + 16).attr('text-anchor', 'middle').text(v); });
    svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 6).attr('text-anchor', 'middle').text('Invoices in the period (more often →)');
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', H - m.b + 0.5).attr('y2', H - m.b + 0.5).style('stroke', 'var(--cds-chart-axis)');
    const tip = pjTip(el);
    const pick = P().cust;
    const g = svg.append('g');
    [...d].sort((a, b) => b.net - a.net).forEach((r) => {
      const st = status.get(r.cust); const s = st ? st.status : 'Active';
      g.append('circle').attr('class', 'bub' + (pick === r.cust ? ' on' : '')).attr('cx', x(r.invoices)).attr('cy', y(r.net)).attr('r', rr(r.net))
        .style('fill', col[s] || 'var(--c1)').style('opacity', pick && pick !== r.cust ? 0.18 : 0.62)
        .on('mousemove', (ev) => tip.show(ev, [[r.cust], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.invoices, 'invoice') + ', last order ' + pjFmt.day(r.last), true], [s + (st ? ', ' + st.quiet + ' days since the last order' : ''), true]]))
        .on('mouseleave', () => tip.hide()).on('click', toggleP('cust', r.cust));
    });
    // name the five largest
    const lab = svg.append('g').style('pointer-events', 'none'); const placed = [];
    [...d].sort((a, b) => b.net - a.net).slice(0, W < 520 ? 0 : 5).forEach((r) => {
      const t = short(pjShort(r.cust), 18), tw = t.length * 6.8, bx = x(r.invoices), by = y(r.net), R = rr(r.net);
      // try above, right, left, below; keep the first spot that clears other labels and the plot edges
      const spots = [[bx - tw / 2, by - R - 17], [bx + R + 5, by - 6], [bx - R - 5 - tw, by - 6], [bx - tw / 2, by + R + 3]];
      const ok = ([x1, y1]) => x1 >= m.l && x1 + tw <= W - m.r && y1 >= 0 && !placed.some((q) => x1 < q[0] + q[2] + 4 && x1 + tw + 4 > q[0] && y1 < q[1] + 14 && y1 + 14 > q[1]);
      let sp = spots.find(ok) || [Math.max(m.l, Math.min(W - m.r - tw, bx - tw / 2)), by - R - 17];
      placed.push([sp[0], sp[1], tw]);
      lab.append('text').attr('class', 'bub-lab').attr('x', sp[0]).attr('y', sp[1] + 11).attr('text-anchor', 'start').text(t);
    });
    const leg = document.createElement('ul'); leg.className = 'legend';
    [['Active', 'Ordered in the last 30 days'], ['Slowing', '31 to 59 days'], ['Quiet', '60 days or more']].forEach(([k, t]) => { const li = document.createElement('li'); const i = document.createElement('i'); i.style.background = col[k]; i.style.borderRadius = '50%'; li.append(i, t); leg.appendChild(li); });
    const li = document.createElement('li'); li.textContent = 'Bubble size is net sales'; leg.appendChild(li);
    el.appendChild(leg);
  });

  // ---------- Products: group by month heatmap ----------
  dash.draw('heat', (el) => {
    const lines = pjStatus(el, 'lines'); if (!lines) return;
    if (!lines.length) { el.textContent = 'No sales for these filters.'; return; }
    const months = [...new Set(lines.map((l) => l.month))].sort();
    const tot = new Map(); lines.forEach((l) => tot.set(l.grp, (tot.get(l.grp) || 0) + l.gross));
    const groups = [...tot].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]);
    const cell = new Map(); lines.forEach((l) => { const k = l.grp + '|' + l.month; cell.set(k, (cell.get(k) || 0) + l.gross); });
    const max = d3.max(groups.flatMap((g) => months.map((m) => cell.get(g + '|' + m) || 0))) || 1;
    const W = el.clientWidth || 600, labW = Math.min(190, W * (W < 520 ? 0.3 : 0.36)), rowH = 34, top = 22, totW = W < 520 ? 54 : 70;
    const H = top + groups.length * rowH + 4;
    const svg = svgEl(el, W, H, 'Net sales of the top product groups by month');
    const cw = (W - labW - totW) / months.length;
    const tip = pjTip(el);
    months.forEach((m, j) => svg.append('text').attr('x', labW + j * cw + cw / 2).attr('y', 14).attr('text-anchor', 'middle').style('font-size', cw < 34 ? '10px' : null).text(pjFmt.month(m)));
    svg.append('text').attr('x', W - 4).attr('y', 14).attr('text-anchor', 'end').text('Total');
    groups.forEach((g, i) => {
      const y0 = top + i * rowH;
      svg.append('text').attr('class', 'ink').attr('x', 0).attr('y', y0 + rowH / 2 + 4).text(short(pjLean(g), Math.floor(labW / 7.2)));
      months.forEach((m, j) => {
        const v = cell.get(g + '|' + m) || 0, k = Math.max(0, v) / max;
        const r = svg.append('rect').attr('class', 'hm-cell').attr('x', labW + j * cw + 2).attr('y', y0 + 2).attr('width', cw - 4).attr('height', rowH - 4).attr('rx', 6)
          .style('fill', v > 0 ? `color-mix(in srgb, var(--m5) ${Math.round(8 + 92 * Math.sqrt(k))}%, var(--m1))` : 'var(--soft)');
        if (v > 0 && cw > 46) svg.append('text').attr('class', 'hm-v' + (Math.sqrt(k) > 0.55 ? ' on-dark' : '')).attr('x', labW + j * cw + cw / 2).attr('y', y0 + rowH / 2 + 4).attr('text-anchor', 'middle').text(crShort(v));
        r.on('mousemove', (ev) => tip.show(ev, [[g], [pjFmt.monthLong(m) + ': ' + (v ? pjFmt.inr(v) : 'no sales')]])).on('mouseleave', () => tip.hide());
      });
      svg.append('text').attr('class', 'ink').attr('x', W - 4).attr('y', y0 + rowH / 2 + 4).attr('text-anchor', 'end').style('font-weight', 600).text(crShort(tot.get(g)));
    });
  });
  // ---------- Headlines for the new cards ----------
  pjTitle('t-flow', ['lines'], (lines) => {
    const sum = (f) => { const m = new Map(); let t = 0; lines.forEach((l) => { const k = f(l); m.set(k, (m.get(k) || 0) + l.gross); t += l.gross; }); const top = [...m].sort((a, b) => b[1] - a[1])[0]; return top && t > 0 ? [top[0], top[1] / t] : null; };
    const sp = sum((l) => l.sp || 'Not assigned'), fm = sum((l) => (l.form === 'GR' ? 'granules' : l.form === 'Technical' ? 'technical grade' : l.form || 'form not stated'));
    if (!sp || !fm) return 'No sales for these filters';
    return sp[0] + ' handles ' + pjFmt.pct(sp[1]) + ' of sales, and ' + pjFmt.pct(fm[1]) + ' of it is ' + fm[0];
  });
  pjTitle('t-bubbles', ['vCust', 'healthAll'], (cust, health) => {
    const st = new Map(health.map((r) => [r.cust, r.status]));
    const top = cust.filter((r) => r.net > 0).slice(0, 10);
    if (!top.length) return 'No customers for these filters';
    const off = top.filter((r) => st.get(r.cust) && st.get(r.cust) !== 'Active').length;
    return off ? off + ' of the ' + top.length + ' biggest customers are slowing or have gone quiet' : 'All of the ' + top.length + ' biggest customers are still ordering';
  });
  pjTitle('t-heat', ['lines'], (lines) => {
    const g = new Map(), gm = new Map();
    lines.forEach((l) => { g.set(l.grp, (g.get(l.grp) || 0) + l.gross); const k = l.grp + '|' + l.month; gm.set(k, (gm.get(k) || 0) + l.gross); });
    const top = [...g].sort((a, b) => b[1] - a[1])[0];
    if (!top || !(top[1] > 0)) return 'No sales for these filters';
    const best = [...gm].filter(([k]) => k.startsWith(top[0] + '|')).sort((a, b) => b[1] - a[1])[0];
    return pjLean(top[0]) + ' leads, and its best month was ' + pjFmt.monthLong(best[0].split('|')[1]);
  });
})();
