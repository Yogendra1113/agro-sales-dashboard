// Focused views behind the top menu. Every view reads the same filtered lines,
// so the shared filters, chips and Reset all apply everywhere.

(function () {
  const DAY = 86400000;
  const dnum = (s) => (s ? Date.parse(s + 'T00:00:00Z') / DAY : null);
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const asOfOf = (base) => { const lastM = base.reduce((m, l) => (l.month > m ? l.month : m), ''); return lastM ? new Date(Date.UTC(+lastM.slice(0, 4), +lastM.slice(5, 7), 0)).toISOString().slice(0, 10) : ''; };
  const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Group lines by a key: net, sales, returns, lines, documents, customers
  function group(lines, key) {
    const m = new Map();
    lines.forEach((l) => {
      const k = key(l); if (k == null) return;
      let r = m.get(k);
      if (!r) { r = {key: k, net: 0, sales: 0, returns: 0, lines: 0, invs: new Set(), custs: new Set(), cdV: 0, cdW: 0}; m.set(k, r); }
      r.net += l.gross; r.lines++; r.custs.add(l.cust);
      if (l.type === 'Sale') { r.sales += l.gross; r.invs.add(l.inv); if (l.termDays != null) { r.cdV += l.termDays * l.gross; r.cdW += l.gross; } } else r.returns -= l.gross;
    });
    return [...m.values()].sort((a, b) => b.net - a.net);
  }
  const credit = (r) => (r.cdW ? r.cdV / r.cdW : null);

  // Pack size in KG or LTR from a product name, such as "6x1.40 Ltr" or "10x700 ML"
  function packSize(name) {
    const m = /(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(ltr|lit|l|kgs?|kg|ml|gms?|g)\b/i.exec(name || '');
    if (!m) return null;
    const v = +m[2], u = m[3].toLowerCase();
    return u === 'ml' || u.startsWith('g') ? v / 1000 : v;
  }
  // Billed value per pack as a share of the printed MRP, or null when it can't be worked out
  function mrpRatio(l) {
    if (l.type !== 'Sale' || !l.mrp || !(l.qty > 0)) return null;
    const rate = l.gross / l.qty;
    const u = String(l.uom || '').toUpperCase();
    let r = null;
    if (u === 'UNITS') r = rate / l.mrp;
    else { const p = packSize(l.prod); if (p) r = (rate * p) / l.mrp; }
    return r != null && r > 0.05 && r < 1.5 ? r : null;
  }

  // ---------- Customers ----------
  dash.calc('vCust', {
    title: 'Customers in view', description: 'One row per customer for the filtered lines: net sales, invoices, returns, credit days, last order, main state and salesperson.',
    inputs: ['lines', 'base'],
    fn: (lines, base) => {
      const first = new Map(); base.forEach((l) => { if (l.type === 'Sale' && (!first.has(l.cust) || l.date < first.get(l.cust))) first.set(l.cust, l.date); });
      const m = new Map();
      lines.forEach((l) => {
        let r = m.get(l.cust);
        if (!r) { r = {cust: l.cust, net: 0, sales: 0, returns: 0, invs: new Set(), last: '', st: new Map(), sp: new Map(), cdV: 0, cdW: 0, lines: 0}; m.set(l.cust, r); }
        r.net += l.gross; r.lines++;
        r.st.set(pjStateOf(l), (r.st.get(pjStateOf(l)) || 0) + Math.abs(l.gross)); r.sp.set(l.sp, (r.sp.get(l.sp) || 0) + Math.abs(l.gross));
        if (l.type === 'Sale') { r.sales += l.gross; r.invs.add(l.inv); if (l.date > r.last) r.last = l.date; if (l.termDays != null) { r.cdV += l.termDays * l.gross; r.cdW += l.gross; } } else r.returns -= l.gross;
      });
      const total = sum([...m.values()], (r) => r.net);
      return [...m.values()].map((r) => ({cust: r.cust, state: top(r.st), sp: top(r.sp), net: r.net, share: total ? r.net / total : 0, sales: r.sales, returns: r.returns,
        retPct: r.sales ? r.returns / r.sales : 0, invoices: r.invs.size, avgInvoice: r.invs.size ? r.sales / r.invs.size : 0,
        creditDays: r.cdW ? Math.round(r.cdV / r.cdW) : null, last: r.last || null, first: first.get(r.cust) || null, lines: r.lines})).sort((a, b) => b.net - a.net);
    },
  });
  dash.calc('vCustMonths', {
    title: 'Customers buying each month', description: 'For each month, customers who bought for the first time in the register and customers who had bought before. The register’s first month is all first-time by definition, so it is shown as one figure.',
    inputs: ['scope', 'base'],
    fn: (scope, base) => {
      const first = new Map(); base.forEach((l) => { if (l.type === 'Sale' && (!first.has(l.cust) || l.month < first.get(l.cust))) first.set(l.cust, l.month); });
      const m0 = base.reduce((m, l) => (!m || l.month < m ? l.month : m), '');
      const m = new Map();
      scope.filter((l) => l.type === 'Sale').forEach((l) => { if (!m.has(l.month)) m.set(l.month, new Set()); m.get(l.month).add(l.cust); });
      return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([month, cs]) => {
        const neu = month === m0 ? 0 : [...cs].filter((c) => first.get(c) === month).length;
        return {month, a: cs.size - neu, b: neu, total: cs.size, firstMonth: month === m0};
      });
    },
  });
  dash.calc('vCustSum', {
    title: 'Customer headline figures', description: 'Customers buying, new customers, sales per customer and how many customers make up 80% of net sales.',
    inputs: ['vCust', 'vCustMonths', 'lines', 'base'],
    fn: (cust, months, lines, base) => {
      const p = dash.params();
      const m0 = base.reduce((m, l) => (!m || l.month < m ? l.month : m), '');
      const inView = new Set(lines.map((l) => l.month));
      const buying = cust.filter((c) => c.sales > 0);
      const newC = buying.filter((c) => c.first && c.first.slice(0, 7) !== m0 && inView.has(c.first.slice(0, 7))).length;
      const total = sum(cust, (c) => c.net);
      let run = 0, n80 = 0; for (const c of cust) { if (total <= 0 || run >= total * 0.8) break; run += c.net; n80++; }
      const share = (a, b) => (total ? sum(cust.slice(a, b), (c) => c.net) / total : 0);
      return [{count: buying.length, newCount: newC, perCust: buying.length ? total / buying.length : 0, n80, top5: share(0, 5), next5: share(5, 10), next10: share(10, 20), rest: share(20, Infinity), restN: Math.max(0, cust.length - 20), month: p.month || '', onlyFirst: [...inView].every((x) => x === m0)}];
    },
  });

  // ---------- Products and prices ----------
  dash.calc('vProd', {
    title: 'Products in view', description: 'One row per product code: net sales, quantity, value per KG/LTR, customers, brand, form and billed value as a share of MRP where it can be worked out.',
    inputs: ['lines'],
    fn: (lines) => {
      const m = new Map();
      lines.forEach((l) => {
        let r = m.get(l.prodCode);
        if (!r) { r = {code: l.prodCode, prod: l.prod, grp: l.grp, brand: l.brand, form: l.form, uom: l.uom, net: 0, qty: 0, sv: 0, custs: new Set(), lines: 0, mV: 0, mW: 0, mrp: null}; m.set(l.prodCode, r); }
        r.net += l.gross; r.lines++; r.custs.add(l.cust); if (l.brand && !r.brand) r.brand = l.brand;
        if (l.type === 'Sale') { r.qty += l.qty || 0; r.sv += l.gross; const k = mrpRatio(l); if (k != null) { r.mV += k * l.gross; r.mW += l.gross; r.mrp = l.mrp; } }
      });
      const total = sum([...m.values()], (r) => r.net);
      return [...m.values()].map((r) => ({code: r.code, prod: r.prod, grp: r.grp, brand: r.brand || '', form: r.form, uom: r.uom, net: r.net, share: total ? r.net / total : 0, qty: r.qty,
        rate: r.qty ? r.sv / r.qty : null, customers: r.custs.size, lines: r.lines, mrp: r.mrp, mrpPct: r.mW ? r.mV / r.mW : null})).sort((a, b) => b.net - a.net);
    },
  });
  dash.calc('vBrand', {
    title: 'Sales by brand', description: 'Net sales by brand name. Technicals and some formulations carry no brand in the register; they are counted separately.',
    inputs: ['lines'],
    fn: (lines) => {
      const total = sum(lines, (l) => l.gross);
      return group(lines, (l) => l.brand || '').map((r) => {
        const ls = lines.filter((l) => (l.brand || '') === r.key);
        let mV = 0, mW = 0; ls.forEach((l) => { const k = mrpRatio(l); if (k != null) { mV += k * l.gross; mW += l.gross; } });
        return {brand: r.key, net: r.net, share: total ? r.net / total : 0, products: new Set(ls.map((l) => l.prodCode)).size, customers: r.custs.size, mrpPct: mW ? mV / mW : null, mrpBase: mW};
      });
    },
  });
  dash.calc('vForm', {
    title: 'Sales by product form', description: 'Net sales by the register’s item category: technical (raw material), liquid, WDG, granules, powder and trading.',
    inputs: ['lines'],
    fn: (lines) => { const total = sum(lines, (l) => l.gross); return group(lines, (l) => l.form).map((r) => ({form: r.key, net: r.net, share: total ? r.net / total : 0, customers: r.custs.size, lines: r.lines})); },
  });
  dash.calc('vProdSum', {
    title: 'Product headline figures', description: 'Products and brands sold, the technical share of net sales and the value-weighted billed price as a share of MRP.',
    inputs: ['vProd', 'vBrand', 'lines'],
    fn: (prod, brand, lines) => {
      const total = sum(lines, (l) => l.gross);
      const tech = sum(lines.filter((l) => l.cat === 'Technical (raw material)'), (l) => l.gross);
      let mV = 0, mW = 0; lines.forEach((l) => { const k = mrpRatio(l); if (k != null) { mV += k * l.gross; mW += l.gross; } });
      const nob = brand.find((b) => b.brand === '');
      return [{products: prod.filter((p) => p.net !== 0 || p.qty).length, brands: brand.filter((b) => b.brand).length, techShare: total ? tech / total : 0, mrpPct: mW ? mV / mW : null, mrpCover: total ? mW / total : 0, noBrandShare: nob ? nob.share : 0}];
    },
  });

  // ---------- Regions ----------
  dash.calc('vCity', {
    title: 'Sales by city', description: 'Net sales by bill-to city, with the state it is billed in.',
    inputs: ['lines'],
    fn: (lines) => { const total = sum(lines, (l) => l.gross); return group(lines, (l) => (l.city || 'Not stated') + '|' + pjStateOf(l)).map((r) => ({city: r.key.split('|')[0], state: r.key.split('|')[1], net: r.net, share: total ? r.net / total : 0, customers: r.custs.size})); },
  });
  dash.calc('vState', {
    title: 'States in view', description: 'One row per state: net sales, share, customers, cities, the share of sales where the company pays freight, credit days and returns.',
    inputs: ['lines'],
    fn: (lines) => {
      const total = sum(lines, (l) => l.gross);
      return group(lines, pjStateOf).map((r) => {
        const ls = lines.filter((l) => pjStateOf(l) === r.key && l.type === 'Sale');
        const paid = sum(ls.filter((l) => l.freight === 'Paid'), (l) => l.gross), known = sum(ls, (l) => l.gross);
        return {state: r.key, net: r.net, share: total ? r.net / total : 0, customers: r.custs.size, cities: new Set(ls.map((l) => l.city)).size, freightPaid: known ? paid / known : null, paidValue: paid,
          creditDays: credit(r) == null ? null : Math.round(credit(r)), retPct: r.sales ? r.returns / r.sales : 0};
      });
    },
  });
  dash.calc('vRegionSum', {
    title: 'Region headline figures', description: 'States and cities with sales, the top state’s share and the share of sales where the company pays freight.',
    inputs: ['vState', 'vCity', 'lines'],
    fn: (st, city, lines) => {
      const s = lines.filter((l) => l.type === 'Sale');
      const known = sum(s, (l) => l.gross), paid = sum(s.filter((l) => l.freight === 'Paid'), (l) => l.gross);
      return [{states: st.filter((r) => r.net > 0).length, cities: city.filter((r) => r.net > 0).length, topState: st[0] ? st[0].state : '', topShare: st[0] ? st[0].share : 0, paidShare: known ? paid / known : null, paidValue: paid}];
    },
  });

  // ---------- Sales team ----------
  dash.calc('vTeam', {
    title: 'Sales team scorecard', description: 'One row per salesperson: net sales, share, customers, invoices, average invoice, credit days given, returns and the value sold below each product’s usual price.',
    inputs: ['lines'],
    fn: (lines) => {
      const total = sum(lines, (l) => l.gross);
      return group(lines, (l) => l.sp).map((r) => {
        const ls = lines.filter((l) => l.sp === r.key);
        const below = sum(ls.filter((l) => l.gap > 0 && l.flags.includes('price')), (l) => l.gap);
        const errs = sum(ls.filter((l) => /expired|dispatch|state|duplicate|price|shelf|dates/.test(l.flags)), (l) => Math.abs(l.gross));
        return {sp: r.key, net: r.net, share: total ? r.net / total : 0, customers: r.custs.size, invoices: r.invs.size, avgInvoice: r.invs.size ? r.sales / r.invs.size : 0,
          creditDays: credit(r) == null ? null : Math.round(credit(r)), retPct: r.sales ? r.returns / r.sales : 0, returns: r.returns, below, belowPct: r.sales ? below / r.sales : 0, errors: errs};
      });
    },
  });
  dash.calc('vTeamSum', {
    title: 'Sales team headline figures', description: 'Salespeople with sales, the top salesperson’s share, sales with no salesperson and the value sold below usual prices.',
    inputs: ['vTeam'],
    fn: (t) => {
      const named = t.filter((r) => r.sp !== 'Not assigned' && r.net > 0);
      const na = t.find((r) => r.sp === 'Not assigned');
      return [{people: named.length, top: named[0] ? named[0].sp : '', topShare: named[0] ? named[0].share : 0, unassigned: na ? na.net : 0, below: sum(t, (r) => r.below)}];
    },
  });

  // ---------- Orders and dispatch ----------
  dash.calc('vOrders', {
    title: 'Orders in view', description: 'One row per sales order on sale lines: customer, order date, first and last invoice, number of invoices and days from order to first invoice.',
    inputs: ['lines'],
    fn: (lines) => {
      const m = new Map();
      lines.filter((l) => l.type === 'Sale').forEach((l) => {
        const k = l.orderNo || ('(no order no) ' + l.inv);
        let r = m.get(k);
        if (!r) { r = {order: l.orderNo || '', cust: l.cust, orderDate: l.orderDate, first: l.date, last: l.date, invs: new Set(), value: 0, beforeInv: 0}; m.set(k, r); }
        if (l.orderDate && (!r.orderDate || l.orderDate < r.orderDate)) r.orderDate = l.orderDate;
        if (l.date < r.first) r.first = l.date; if (l.date > r.last) r.last = l.date;
        r.invs.add(l.inv); r.value += l.gross; if (l.i2d != null && l.i2d < 0) r.beforeInv++;
      });
      return [...m.values()].map((r) => ({order: r.order, cust: r.cust, orderDate: r.orderDate, firstInvoice: r.first, lastInvoice: r.last, invoices: r.invs.size, value: r.value,
        days: r.orderDate ? dnum(r.first) - dnum(r.orderDate) : null, span: dnum(r.last) - dnum(r.first), dispatchedEarly: r.beforeInv > 0})).sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || b.value - a.value);
    },
  });
  dash.calc('vDisp', {
    title: 'Invoices by dispatch timing', description: 'One row per sale invoice: dispatch date against invoice date.',
    inputs: ['lines'],
    fn: (lines) => {
      const m = new Map();
      lines.filter((l) => l.type === 'Sale').forEach((l) => { const r = m.get(l.inv) || {inv: l.inv, cust: l.cust, date: l.date, desp: l.despDate, i2d: l.i2d, value: 0}; r.value += l.gross; if (l.i2d != null && (r.i2d == null || l.i2d < r.i2d)) r.i2d = l.i2d; m.set(l.inv, r); });
      return [...m.values()];
    },
  });
  dash.calc('vOrderSum', {
    title: 'Order and dispatch headline figures', description: 'Orders, the typical days from order to invoice, orders billed on more than one invoice and invoices dispatched before they were raised.',
    inputs: ['vOrders', 'vDisp'],
    fn: (o, d) => [{orders: o.filter((r) => r.order).length, medianDays: median(o.filter((r) => r.days != null).map((r) => r.days)), slow: o.filter((r) => r.days > 30).length,
      parts: o.filter((r) => r.invoices > 1).length, invoices: d.length, early: d.filter((r) => r.i2d != null && r.i2d < 0).length, earlyValue: sum(d.filter((r) => r.i2d != null && r.i2d < 0), (r) => r.value)}],
  });

  // ---------- Receivables ----------
  dash.calc('vDue', {
    title: 'Invoices falling due', description: 'Sale invoices with their due date and amount billed including GST, and whether the due date falls after the last day of the latest month. There is no collections data, so nothing is shown as paid or overdue.',
    inputs: ['lines', 'base'],
    fn: (lines, base) => {
      const asOf = asOfOf(base);
      const m = new Map();
      lines.filter((l) => l.type === 'Sale').forEach((l) => {
        const r = m.get(l.inv) || {inv: l.inv, cust: l.cust, date: l.date, due: l.due, terms: l.terms, billed: 0}; r.billed += l.billed; if (l.due && (!r.due || l.due > r.due)) r.due = l.due; m.set(l.inv, r);
      });
      return [...m.values()].map((r) => ({...r, later: !!(r.due && r.due > asOf), asOf})).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
    },
  });
  dash.calc('vMoneySum', {
    title: 'Money due headline figures', description: 'Amount billed including GST, what fell due by the last day of the latest month, what falls due after it, and value-weighted credit days.',
    inputs: ['vDue', 'kpis'],
    fn: (d, k) => [{billed: sum(d, (r) => r.billed), dueBy: sum(d.filter((r) => !r.later), (r) => r.billed), later: sum(d.filter((r) => r.later), (r) => r.billed), creditDays: k[0] ? k[0].creditDays : null, asOf: d[0] ? d[0].asOf : ''}],
  });
  dash.calc('vWeeks', {
    title: 'Amount falling due by week', description: 'Amount billed including GST that falls due after the last day of the latest month, by week of due date: the next eight weeks, then everything later.',
    inputs: ['vDue'],
    fn: (d) => {
      const later = d.filter((r) => r.later && r.due); if (!later.length) return [];
      const start = dnum(later[0].asOf) + 1, out = [];
      for (let i = 0; i < 8; i++) {
        const a = start + i * 7, b = a + 7;
        const rs = later.filter((r) => dnum(r.due) >= a && dnum(r.due) < b);
        out.push({label: 'Week of ' + d3.utcFormat('%-d %b')(new Date(a * DAY)), from: new Date(a * DAY).toISOString().slice(0, 10), value: sum(rs, (r) => r.billed), invoices: rs.length});
      }
      const rest = later.filter((r) => dnum(r.due) >= start + 56);
      if (rest.length) out.push({label: 'Later', from: '', value: sum(rest, (r) => r.billed), invoices: rest.length, other: true});
      return out;
    },
  });
  dash.calc('vFreight', {
    title: 'Sales by freight terms', description: 'Sale value by who pays the freight: To Pay (customer pays on delivery) or Paid (the company pays), or not stated.',
    inputs: ['lines'],
    fn: (lines) => { const s = lines.filter((l) => l.type === 'Sale'); const total = sum(s, (l) => l.gross); return group(s, (l) => (l.freight === 'Paid' ? 'Company pays (Paid)' : l.freight === 'To Pay' ? 'Customer pays (To Pay)' : 'Not stated')).map((r) => ({terms: r.key, value: r.sales, share: total ? r.sales / total : 0, invoices: r.invs.size})); },
  });

  // ---------- Returns ----------
  dash.calc('vRet', {
    title: 'Return lines', description: 'Sale Return lines for the filters: credit note, date, customer, product, salesperson, quantity and value.',
    inputs: ['lines'],
    fn: (lines) => lines.filter((l) => l.type === 'Return').map((l) => ({inv: l.inv, date: l.date, cust: l.cust, prod: l.prod, code: l.prodCode, sp: l.sp, state: pjStateOf(l), qty: Math.abs(l.qty || 0), uom: l.uom, value: -l.gross})).sort((a, b) => b.value - a.value),
  });
  dash.calc('vRetMonths', {
    title: 'Returns each month', description: 'Value of Sale Return lines by month, for every month (the month filter only highlights).',
    inputs: ['scope'],
    fn: (scope) => { const m = new Map(); scope.forEach((l) => { const r = m.get(l.month) || {month: l.month, a: 0, sales: 0}; if (l.type === 'Return') r.a -= l.gross; else r.sales += l.gross; m.set(l.month, r); }); return [...m.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({...r, pct: r.sales ? r.a / r.sales : 0})); },
  });
  dash.calc('vRetSum', {
    title: 'Returns headline figures', description: 'Returns value, returns as a share of sales, credit notes and customers who returned goods.',
    inputs: ['vRet', 'kpis'],
    fn: (r, k) => [{value: sum(r, (x) => x.value), pct: k[0] ? k[0].retPct : 0, notes: new Set(r.map((x) => x.inv)).size, customers: new Set(r.map((x) => x.cust)).size}],
  });

  // ---------- Stock, lots and GST ----------
  dash.calc('vShelf', {
    title: 'Shelf life left at sale', description: 'Sale value by the share of shelf life left on the invoice date (expiry minus invoice date, over expiry minus manufacture date).',
    inputs: ['lines'],
    fn: (lines) => {
      const B = [['80% or more', 0.8], ['60–80%', 0.6], ['40–60%', 0.4], ['Under 40%', 0], ['Already expired', -Infinity]];
      const out = B.map(([label]) => ({label, value: 0, lines: 0}));
      const nd = {label: 'Dates missing or wrong', value: 0, lines: 0, other: true};
      lines.filter((l) => l.type === 'Sale').forEach((l) => {
        if (l.life == null || l.life <= 0 || l.left == null) { nd.value += l.gross; nd.lines++; return; }
        const f = l.left / l.life; const i = f < 0 ? 4 : B.findIndex(([, t]) => f >= t);
        out[i].value += l.gross; out[i].lines++;
      });
      return nd.lines ? [...out, nd] : out;
    },
  });
  dash.calc('vLowShelf', {
    title: 'Products sold with little shelf life', description: 'Products whose sale lines had less than 60% of shelf life left at invoice, by value, with the lowest share left.',
    inputs: ['lines'],
    fn: (lines) => {
      const m = new Map();
      lines.filter((l) => l.type === 'Sale' && l.life > 0 && l.left != null && l.left / l.life < 0.6).forEach((l) => {
        const r = m.get(l.prodCode) || {code: l.prodCode, prod: l.prod, value: 0, lines: 0, min: 1, lots: new Set()}; r.value += l.gross; r.lines++; r.min = Math.min(r.min, l.left / l.life); r.lots.add(l.lot); m.set(l.prodCode, r);
      });
      return [...m.values()].map((r) => ({...r, lots: r.lots.size})).sort((a, b) => b.value - a.value);
    },
  });
  dash.calc('vLots', {
    title: 'Lots and how widely they went', description: 'One row per lot number on sale lines: customers and states it went to, products and value. Useful if a lot ever has to be recalled.',
    inputs: ['lines'],
    fn: (lines) => {
      const m = new Map();
      lines.filter((l) => l.type === 'Sale' && l.lot).forEach((l) => {
        const r = m.get(l.lot) || {lot: l.lot, custs: new Set(), states: new Set(), prods: new Set(), value: 0, exp: l.exp}; r.custs.add(l.cust); r.states.add(pjStateOf(l)); r.prods.add(pjShort(l.prod)); r.value += l.gross; m.set(l.lot, r);
      });
      return [...m.values()].map((r) => ({lot: r.lot, customers: r.custs.size, states: r.states.size, products: [...r.prods].join(', '), value: r.value, exp: r.exp})).sort((a, b) => b.customers - a.customers || b.value - a.value);
    },
  });
  dash.calc('vGst', {
    title: 'Sales by GST treatment', description: 'Sale value by GST rate: 18% inter-state IGST, 9% + 9% in-state CGST and SGST, 5% and 0%, with lines whose rate does not fit the bill-to state.',
    inputs: ['lines'],
    fn: (lines) => {
      const s = lines.filter((l) => l.type === 'Sale');
      const lab = (g) => (g === 18 ? '18% IGST (inter-state)' : g === 9 ? '9% + 9% (in-state)' : g == null ? 'Not stated' : g + '%');
      const m = new Map();
      s.forEach((l) => { const k = lab(l.gst); const r = m.get(k) || {label: k, value: 0, lines: 0, wrong: 0, wrongValue: 0}; r.value += l.gross; r.lines++; if (l.flags.includes('gst')) { r.wrong++; r.wrongValue += l.gross; } m.set(k, r); });
      return [...m.values()].sort((a, b) => b.value - a.value);
    },
  });
  dash.calc('vStockSum', {
    title: 'Stock and GST headline figures', description: 'Sales with under 60% shelf life left, lines sold after expiry, lots sold and value on lines whose GST rate does not fit the bill-to state.',
    inputs: ['vShelf', 'vLots', 'vGst'],
    fn: (sh, lots, g) => [{low: sum(sh.filter((r) => r.label === 'Under 40%' || r.label === '40–60%'), (r) => r.value), expired: (sh.find((r) => r.label === 'Already expired') || {lines: 0}).lines,
      lots: lots.length, wideLots: lots.filter((r) => r.customers >= 5).length, gstWrong: sum(g, (r) => r.wrongValue), gstWrongLines: sum(g, (r) => r.wrong)}],
  });
  dash.calc('vStockLines', {
    title: 'Lines with stock or GST problems', description: 'Sale lines sold after expiry, with under 60% shelf life left, with impossible dates or with a GST rate that does not fit the bill-to state.',
    inputs: ['lines'],
    fn: (lines) => lines.filter((l) => /expired|shelf|dates|gst/.test(l.flags)).map((l) => ({inv: l.inv, date: l.date, cust: l.cust, prod: l.prod, lot: l.lot || '', exp: l.exp || '', issue: l.why.split(' · ').filter((w) => /xpired|shelf|Made after|Expiry date|IGST|in-state|Inter-state|In-state/.test(w)).join(' · '), value: l.gross})).sort((a, b) => b.value - a.value),
  });

  // ---------- Data quality ----------
  const FIELDS = [
    ['Salesperson', (l) => l.sp !== 'Not assigned', 'sale'], ['Brand name', (l) => !!l.brand, 'formulation'], ['MRP', (l) => !!l.mrp, 'formulation'],
    ['Freight terms', (l) => !!l.freight, 'sale'], ['Order number', (l) => !!l.orderNo, 'sale'], ['Order date', (l) => !!l.orderDate, 'sale'], ['Despatch number', (l) => !!l.despNo, 'sale'],
    ['Despatch date', (l) => !!l.despDate, 'sale'], ['Due date', (l) => !!l.due, 'sale'], ['Payment terms', (l) => !!l.termsRaw, 'sale'], ['Lot number', (l) => !!l.lot, 'all'],
    ['Mfg and expiry dates', (l) => !!(l.mfg && l.exp), 'all'], ['Bill-to city', (l) => !!l.city, 'all'], ['Bill-to state', (l) => l.state !== 'Not stated', 'all'], ['Product group', (l) => !!l.grp, 'all'], ['Customer code', (l) => !!l.custCode, 'all'],
  ];
  dash.calc('vFill', {
    title: 'How complete the register is', description: 'For each field, the share of lines where it is filled in. Sale-only fields are counted on sale lines; brand and MRP on formulation lines, since technicals carry neither.',
    inputs: ['lines'],
    fn: (lines) => FIELDS.map(([field, ok, on]) => {
      const ls = lines.filter((l) => (on === 'sale' ? l.type === 'Sale' : on === 'formulation' ? l.cat === 'Formulation' : true));
      const missing = ls.filter((l) => !ok(l));
      return {field, on: on === 'sale' ? 'sale lines' : on === 'formulation' ? 'formulation lines' : 'all lines', checked: ls.length, missing: missing.length, missingPct: ls.length ? missing.length / ls.length : 0, value: sum(missing, (l) => Math.abs(l.gross))};
    }).sort((a, b) => b.missingPct - a.missingPct),
  });
  dash.calc('vCodes', {
    title: 'Customers under more than one code', description: 'Customer names that appear with two or more customer codes in the lines in view.',
    inputs: ['lines'],
    fn: (lines) => { const m = new Map(); lines.forEach((l) => { const r = m.get(l.cust) || {cust: l.cust, codes: new Set(), value: 0}; r.codes.add(l.custCode); r.value += l.gross; m.set(l.cust, r); }); return [...m.values()].filter((r) => r.codes.size > 1).map((r) => ({cust: r.cust, codes: r.codes.size, list: [...r.codes].join(', '), value: r.value})).sort((a, b) => b.codes - a.codes || b.value - a.value); },
  });
  dash.calc('vDqSum', {
    title: 'Data quality headline figures', description: 'Lines checked, lines with at least one error, customers under more than one code and the average share of key fields filled in.',
    inputs: ['lines', 'vCodes', 'vFill'],
    fn: (lines, codes, fill) => [{lines: lines.length, withErr: lines.filter((l) => l.flags).length, errPct: lines.length ? lines.filter((l) => l.flags).length / lines.length : 0, codes: codes.length, fill: fill.length ? 1 - sum(fill, (f) => f.missingPct) / fill.length : 1}],
  });
})();

// ---------- Drawing ----------
(function () {
  const F = () => pjFmt;
  const days = (v) => (v == null ? '—' : Math.round(v) + (Math.round(v) === 1 ? ' day' : ' days'));
  const plural = (n, w, ws) => pjFmt.int(n) + ' ' + (n === 1 ? w : ws || w + 's');
  const fmts = {inr: (v) => pjFmt.inr(v), int: (v) => pjFmt.int(v), pct: (v) => pjFmt.pct(v), pct1: (v) => pjFmt.pct(v, 1), days, text: (v) => v || '—'};

  // Tile values: data-k="calc.field" data-f="inr|int|pct|pct1|days|text"
  dash.draw('vk', (el) => {
    const [id, field] = el.dataset.k.split('.');
    const d = dash.data(id);
    if (d.status !== 'loading') el.classList.remove('dash-skeleton');
    const row = d.status === 'ok' && d.data && d.data[0];
    if (!row) { el.textContent = d.status === 'error' ? 'Couldn’t load' : '—'; return; }
    const v = row[field];
    el.textContent = (fmts[el.dataset.f] || fmts.text)(v);
    const t = el.closest('.alert-if'); if (t) t.classList.toggle('alert', typeof v === 'number' && v > 0);
    if (el.dataset.f === 'inr' && v != null) el.title = (v < 0 ? '−' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
  });

  function title(name, ids, fn) {
    dash.draw(name, (el) => {
      const ds = ids.map((id) => dash.data(id));
      if (ds.some((d) => d.status !== 'ok')) { el.textContent = ds.some((d) => d.status === 'error') ? 'Couldn’t load' : ' '; return; }
      el.textContent = fn(...ds.map((d) => d.data)) || '';
    });
  }
  function list(name, id, fn) {
    dash.draw(name, (el) => { const d = pjStatus(el, id); if (!d) return; fn(el, d); });
  }
  const pick = (k) => dash.params()[k] || null;
  const toggle = (k, v) => () => dash.setParams({[k]: pick(k) === v ? null : v, fault: null});

  // Month bars from all months; the month filter highlights one, a click picks one
  function monthBars(name, id, o) {
    dash.draw(name, (el) => {
      const data = pjStatus(el, id); if (!data) return;
      if (!data.length || !data.some((r) => r.a || r.b)) { el.textContent = o.empty || 'Nothing for these filters.'; return; }
      const W = el.clientWidth || 400, H = 220, m = {t: 20, r: 8, b: 26, l: 8};
      const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', o.label);
      el.replaceChildren(svg.node());
      const tot = (r) => (r.a || 0) + (r.b || 0);
      const y = d3.scaleLinear().domain([0, d3.max(data, tot) || 1]).nice(4);
      const fmt = o.fmt || pjFmt.inr;
      const fmtAx = (v) => (v === 0 ? '0' : fmt(v).replace('₹', ''));
      const ax = svg.append('g').call(d3.axisLeft(y).ticks(4).tickFormat(fmtAx));
      let lw = 0; ax.selectAll('text').each(function () { lw = Math.max(lw, this.getComputedTextLength()); }); m.l = lw + 14;
      y.range([H - m.b, m.t]);
      ax.attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(fmtAx)).select('.domain').remove();
      const x = d3.scaleBand().domain(data.map((r) => r.month)).range([m.l, W - m.r]).padding(0.32);
      svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((mo) => pjFmt.month(mo))).select('.domain').remove();
      const tip = pjTip(el), sel = pick('month');
      data.forEach((r) => {
        const x0 = x(r.month), w = x.bandwidth(), g = svg.append('g').style('opacity', sel && sel !== r.month ? 0.35 : 1);
        if (r.a > 0) g.append('rect').attr('x', x0).attr('width', w).attr('y', y(r.a)).attr('height', Math.max(1, y(0) - y(r.a))).attr('rx', 2).style('fill', o.colorA || dash.colors[0]);
        if (r.b > 0) g.append('rect').attr('x', x0).attr('width', w).attr('y', y(tot(r))).attr('height', Math.max(1, y(r.a || 0) - y(tot(r)) - (r.a > 0 ? 2 : 0))).attr('rx', 2).style('fill', o.colorB || dash.colors[2]);
        g.append('text').attr('class', 'ink').attr('x', x0 + w / 2).attr('y', y(tot(r)) - 5).attr('text-anchor', 'middle').text(tot(r) > 0 ? (o.top ? o.top(r) : fmt(tot(r))) : '');
        svg.append('rect').attr('x', x0 - (x.step() - w) / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent').style('cursor', 'pointer')
          .on('mousemove', (ev) => tip.show(ev, o.tip(r))).on('mouseleave', () => tip.hide())
          .on('click', () => dash.setParams({month: sel === r.month ? null : r.month, fault: null}));
      });
    });
  }

  // Tables with a CSV download: data-draw="vt" data-t="name"
  const TABLES = {};
  function table(name, id, file, cols, limit = 300) { TABLES[name] = {id, file, cols, limit}; }
  const cell = (c, r) => { const v = r[c[1]]; return c[2] ? c[2](v, r) : v == null ? '' : String(v); };
  dash.draw('vt', (el) => {
    const t = TABLES[el.dataset.t]; if (!t) return;
    const data = pjStatus(el, t.id); if (!data) return;
    const cnt = el.closest('details')?.querySelector('.vt-n'); if (cnt) cnt.textContent = pjFmt.int(data.length);
    if (!data.length) { el.textContent = 'Nothing for these filters.'; return; }
    const tbl = document.createElement('table'); tbl.className = 'vtable';
    const th = tbl.createTHead().insertRow();
    t.cols.forEach((c) => { const h = document.createElement('th'); h.textContent = c[0]; if (c[3]) h.className = 'num'; th.appendChild(h); });
    const tb = tbl.createTBody();
    data.slice(0, t.limit).forEach((r) => { const tr = tb.insertRow(); t.cols.forEach((c) => { const td = tr.insertCell(); td.textContent = cell(c, r); if (c[3]) td.className = 'num'; }); });
    const wrap = document.createElement('div'); wrap.className = 'tbl-wrap'; wrap.appendChild(tbl);
    const out = [wrap];
    if (data.length > t.limit) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = 'The first ' + pjFmt.int(t.limit) + ' of ' + pjFmt.int(data.length) + ' rows are shown. The download has all of them.'; out.push(p); }
    el.replaceChildren(...out);
  });
  const csvCell = (v) => { const s = v == null ? '' : String(v); const t = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? "'" + s : s; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const rawVal = (c, r) => { const v = r[c[1]]; if (typeof v === 'number') return c[4] === 'pct' ? (v * 100).toFixed(1) : Math.round(v * 100) / 100; return c[4] === 'fmt' && c[2] ? c[2](v, r) : v; };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-csv]'); if (!b) return;
    e.preventDefault();
    const t = TABLES[b.dataset.csv]; const d = dash.data(t.id);
    const msg = b.parentElement.querySelector('.csv-msg');
    if (d.status !== 'ok' || !d.data.length) { if (msg) msg.textContent = 'Nothing to download for these filters.'; return; }
    const p = dash.params(); const tag = [p.month, p.st, p.sp, p.cust, p.cat].filter(Boolean).join('-').replace(/[^\w-]+/g, '-').slice(0, 60);
    const head = t.cols.map((c) => c[0] + (c[4] === 'pct' ? ' (%)' : c[2] === pjFmt.inr ? ' (₹)' : ''));
    const rows = [head].concat(d.data.map((r) => t.cols.map((c) => rawVal(c, r))));
    if (msg) msg.textContent = '';
    window.pjSave && window.pjSave('sales-' + t.file + (tag ? '-' + tag : '') + '.csv', rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n', b, msg);
  });

  // ===== Customers =====
  title('t-vc-top', ['vCustSum'], (s) => (!s[0] || !s[0].count ? 'No customers for these filters' : s[0].count === 1 ? 'One customer in view' : s[0].n80 + ' of ' + s[0].count + ' customers make up 80% of sales'));
  list('l-vc-top', 'vCust', (el, d) => {
    const p = pick('cust');
    const rows = d.map((r) => ({label: pjShort(r.cust), value: r.net, on: p === r.cust,
      tip: [[r.cust], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.invoices, 'invoice') + ', last order ' + pjFmt.day(r.last), true], [r.state + ' · ' + r.sp, true]], click: toggle('cust', r.cust)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other customers'), {picked: p, empty: 'No sales for these filters.'});
  });
  title('t-vc-bands', ['vCustSum'], (s) => (!s[0] || !s[0].count ? 'No customers for these filters' : s[0].count <= 5 ? 'Only ' + plural(s[0].count, 'customer') + ' in view' : 'Top 5 bring ' + pjFmt.pct(s[0].top5) + ', the next 15 bring ' + pjFmt.pct(s[0].next5 + s[0].next10)));
  list('l-vc-bands', 'vCustSum', (el, d) => {
    const s = d[0]; if (!s || !s.count) { el.textContent = 'No sales for these filters.'; return; }
    const rows = [['Top 5 customers', s.top5], ['Customers 6 to 10', s.next5], ['Customers 11 to 20', s.next10], [s.restN ? 'The other ' + s.restN : 'Everyone else', s.rest]].filter((r) => r[1] > 0.0005)
      .map(([label, v]) => ({label, value: v, tip: [[label], [pjFmt.pct(v, 1) + ' of net sales']]}));
    pjList(el, rows, {fmt: (v) => pjFmt.pct(v), color: dash.colors[0]});
  });
  title('t-vc-months', ['vCustMonths'], (d) => {
    const r = d[d.length - 1]; if (!r) return 'No sales for these filters';
    return pjFmt.int(r.total) + ' customers bought in ' + pjFmt.month(r.month) + (r.firstMonth ? '' : ', ' + pjFmt.int(r.b) + ' of them for the first time');
  });
  monthBars('b-vc-months', 'vCustMonths', {label: 'Customers buying each month', fmt: (v) => pjFmt.int(v), top: (r) => pjFmt.int(r.total), colorB: 'var(--c3)', empty: 'No sales for these filters.',
    tip: (r) => [[pjFmt.monthLong(r.month)], [pjFmt.int(r.total) + ' customers bought'], r.firstMonth ? ['First month of the register', true] : [pjFmt.int(r.b) + ' first-time, ' + pjFmt.int(r.a) + ' had bought before', true]]});
  title('t-vc-slow', ['healthAll'], (h) => { const s = h.filter((r) => r.status === 'Slowing'); return s.length ? plural(s.length, 'customer') + ' last ordered 31 to 59 days ago' : 'No customer is between 31 and 59 days since their last order'; });
  list('l-vc-slow', 'healthAll', (el, d) => {
    const p = pick('cust');
    const rows = d.filter((r) => r.status === 'Slowing').sort((a, b) => b.sales - a.sales).map((r) => ({label: pjShort(r.cust), value: r.sales, on: p === r.cust,
      tip: [[r.cust], ['Bought ' + pjFmt.inr(r.sales) + ' in the register'], ['Last order ' + pjFmt.day(r.last) + ', ' + r.quiet + ' days before ' + pjFmt.day(r.asOf), true]], click: toggle('cust', r.cust)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' more slowing'), {picked: p, color: 'var(--color-warn)', empty: 'No customer is slowing.'});
  });
  table('cust', 'vCust', 'customers', [['Customer', 'cust'], ['State', 'state'], ['Salesperson', 'sp'], ['Net sales', 'net', pjFmt.inr, 1], ['Share', 'share', (v) => pjFmt.pct(v, 1), 1, 'pct'], ['Invoices', 'invoices', pjFmt.int, 1],
    ['Average invoice', 'avgInvoice', pjFmt.inr, 1], ['Returns', 'retPct', (v) => pjFmt.pct(v, 1), 1, 'pct'], ['Credit days', 'creditDays', (v) => (v == null ? '' : v), 1], ['First order', 'first'], ['Last order', 'last']]);

  // ===== Products and prices =====
  title('t-vp-top', ['vProd'], (d) => (d[0] && d[0].net > 0 ? pjShort(d[0].prod) + ' is the top product, ' + pjFmt.pct(d[0].share) + ' of sales' : 'No sales for these filters'));
  list('l-vp-top', 'vProd', (el, d) => {
    const seen = new Map(); d.forEach((r) => { const k = pjShort(r.prod); seen.set(k, (seen.get(k) || 0) + 1); });
    const rows = d.map((r) => ({label: pjShort(r.prod) + (seen.get(pjShort(r.prod)) > 1 ? ' (' + r.code + ')' : ''), value: r.net,
      tip: [[r.prod], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [pjFmt.int(r.qty) + ' ' + (r.uom || '') + ' to ' + plural(r.customers, 'customer'), true], ...(r.rate ? [['₹' + Math.round(r.rate).toLocaleString('en-IN') + ' per ' + String(r.uom || '').replace(/S$/, ''), true]] : [])]}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other products'), {empty: 'No sales for these filters.'});
  });
  title('t-vp-brand', ['vBrand', 'vProdSum'], (b, s) => { const r = b.filter((x) => x.brand && x.net > 0); return r.length ? r[0].brand + ' is the top brand; ' + pjFmt.pct(s[0].noBrandShare) + ' of sales carry no brand' : 'No branded sales for these filters'; });
  list('l-vp-brand', 'vBrand', (el, d) => {
    const rows = d.filter((r) => r.brand && r.net > 0).map((r) => ({label: r.brand, value: r.net, tip: [[r.brand], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.products, 'pack') + ', ' + plural(r.customers, 'customer'), true]]}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other brands'), {empty: 'No branded sales for these filters.'});
  });
  title('t-vp-form', ['vForm'], (d) => (d[0] && d[0].net > 0 ? d[0].form + ' brings ' + pjFmt.pct(d[0].share) + ' of sales' + (d[1] ? ', ' + d[1].form.toLowerCase() + ' ' + pjFmt.pct(d[1].share) : '') : 'No sales for these filters'));
  list('l-vp-form', 'vForm', (el, d) => {
    const p = pick('cat');
    const rows = d.filter((r) => r.net > 0).map((r) => {
      const cat = r.form === 'Technical' ? 'Technical (raw material)' : 'Formulation';
      return {label: r.form === 'GR' ? 'Granules (GR)' : r.form, value: r.net, on: p === cat, tip: [[r.form], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.customers, 'customer') + ' · click to show only ' + (cat === 'Formulation' ? 'formulations' : 'technicals'), true]], click: toggle('cat', cat)};
    });
    pjList(el, rows, {picked: p, empty: 'No sales for these filters.'});
  });
  title('t-vp-mrp', ['vProdSum'], (s) => (s[0] && s[0].mrpPct != null ? 'Branded packs are billed at about ' + pjFmt.pct(s[0].mrpPct) + ' of MRP' : 'No lines with an MRP for these filters'));
  list('l-vp-mrp', 'vBrand', (el, d) => {
    const rows = d.filter((r) => r.brand && r.mrpPct != null).sort((a, b) => b.mrpBase - a.mrpBase).map((r) => ({label: r.brand, value: r.mrpPct, tip: [[r.brand], ['Billed at ' + pjFmt.pct(r.mrpPct) + ' of MRP'], ['On ' + pjFmt.inr(r.mrpBase) + ' of sales with an MRP', true]]}));
    pjList(el, rows.slice(0, 6), {fmt: (v) => pjFmt.pct(v), color: 'var(--c5)', empty: 'No lines with an MRP for these filters.'});
  });
  table('prod', 'vProd', 'products', [['Code', 'code'], ['Product', 'prod'], ['Brand', 'brand'], ['Form', 'form'], ['Group', 'grp'], ['Net sales', 'net', pjFmt.inr, 1], ['Share', 'share', (v) => pjFmt.pct(v, 1), 1, 'pct'],
    ['Quantity', 'qty', pjFmt.int, 1], ['UOM', 'uom'], ['Value per unit', 'rate', (v) => (v == null ? '' : '₹' + Math.round(v).toLocaleString('en-IN')), 1], ['% of MRP', 'mrpPct', (v) => (v == null ? '' : pjFmt.pct(v)), 1, 'pct'], ['Customers', 'customers', pjFmt.int, 1]]);

  // ===== Regions =====
  title('t-vr-city', ['vCity'], (d) => (d[0] && d[0].net > 0 ? d[0].city + ' is the top city, ' + pjFmt.pct(d[0].share) + ' of sales' : 'No sales for these filters'));
  list('l-vr-city', 'vCity', (el, d) => {
    const rows = d.filter((r) => r.net > 0).map((r) => ({label: r.city + ', ' + r.state, value: r.net, tip: [[r.city + ', ' + r.state], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.customers, 'customer'), true]]}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other cities'), {empty: 'No sales for these filters.'});
  });
  title('t-vr-freight', ['vRegionSum'], (s) => (s[0] && s[0].paidShare != null ? 'The company pays freight on ' + pjFmt.pct(s[0].paidShare) + ' of sales, ' + pjFmt.inr(s[0].paidValue) : 'No freight terms for these filters'));
  list('l-vr-freight', 'vState', (el, d) => {
    const p = pick('st');
    const rows = d.filter((r) => r.freightPaid != null && r.net > 0).slice(0, 6).map((r) => ({label: r.state, value: r.freightPaid, on: p === r.state, tip: [[r.state], ['Company pays freight on ' + pjFmt.pct(r.freightPaid) + ' of sales'], [pjFmt.inr(r.paidValue) + ' of ' + pjFmt.inr(r.net), true]], click: toggle('st', r.state)}));
    pjList(el, rows, {picked: p, fmt: (v) => pjFmt.pct(v), color: 'var(--c4)', empty: 'No freight terms for these filters.'});
  });
  table('state', 'vState', 'states', [['State', 'state'], ['Net sales', 'net', pjFmt.inr, 1], ['Share', 'share', (v) => pjFmt.pct(v, 1), 1, 'pct'], ['Customers', 'customers', pjFmt.int, 1], ['Cities', 'cities', pjFmt.int, 1],
    ['Freight paid by company', 'freightPaid', (v) => (v == null ? '' : pjFmt.pct(v)), 1, 'pct'], ['Credit days', 'creditDays', (v) => (v == null ? '' : v), 1], ['Returns', 'retPct', (v) => pjFmt.pct(v, 1), 1, 'pct']]);

  // ===== Sales team =====
  title('t-vs-net', ['vTeamSum'], (s) => (s[0] && s[0].top ? s[0].top + ' brings ' + pjFmt.pct(s[0].topShare) + ' of sales' : 'No sales for these filters'));
  list('l-vs-net', 'vTeam', (el, d) => {
    const p = pick('sp');
    const rows = d.filter((r) => r.net > 0).map((r) => ({label: r.sp, value: r.net, on: p === r.sp, tip: [[r.sp], [pjFmt.inr(r.net) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.customers, 'customer') + ', ' + plural(r.invoices, 'invoice'), true]], click: toggle('sp', r.sp)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other salespeople'), {picked: p, empty: 'No sales for these filters.'});
  });
  const big = (d) => d.filter((r) => r.net > 0 && r.sp !== 'Not assigned').slice(0, 6);
  title('t-vs-credit', ['vTeam'], (d) => { const r = big(d).filter((x) => x.creditDays != null).sort((a, b) => b.creditDays - a.creditDays)[0]; return r ? r.sp + ' gives the longest credit, ' + r.creditDays + ' days on average' : 'No credit terms for these filters'; });
  list('l-vs-credit', 'vTeam', (el, d) => {
    const p = pick('sp');
    const rows = big(d).filter((r) => r.creditDays != null).sort((a, b) => b.creditDays - a.creditDays).map((r) => ({label: r.sp, value: r.creditDays, on: p === r.sp, tip: [[r.sp], [r.creditDays + ' days of credit on average, weighted by value'], [pjFmt.inr(r.net) + ' of sales', true]], click: toggle('sp', r.sp)}));
    pjList(el, rows, {picked: p, fmt: days, color: 'var(--c4)', empty: 'No credit terms for these filters.'});
  });
  title('t-vs-below', ['vTeam'], (d) => { const r = [...d].sort((a, b) => b.below - a.below)[0]; const t = d.reduce((s, x) => s + x.below, 0); return t > 0 ? pjFmt.inr(t) + ' sold below usual prices, most by ' + r.sp : 'No sales below usual prices for these filters'; });
  list('l-vs-below', 'vTeam', (el, d) => {
    const p = pick('sp');
    const rows = d.filter((r) => r.below > 0).sort((a, b) => b.below - a.below).map((r) => ({label: r.sp, value: r.below, on: p === r.sp, tip: [[r.sp], [pjFmt.inr(r.below) + ' below each product’s usual rate'], [pjFmt.pct(r.belowPct, 1) + ' of their sales', true]], click: toggle('sp', r.sp)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' others'), {picked: p, color: 'var(--color-bad)', empty: 'No sales below usual prices.'});
  });
  title('t-vs-ret', ['vTeam'], (d) => { const r = big(d).sort((a, b) => b.retPct - a.retPct)[0]; return r && r.retPct > 0 ? r.sp + ' has the most returns, ' + pjFmt.pct(r.retPct, 1) + ' of sales' : 'No returns for these filters'; });
  list('l-vs-ret', 'vTeam', (el, d) => {
    const p = pick('sp');
    const rows = big(d).sort((a, b) => b.retPct - a.retPct).map((r) => ({label: r.sp, value: r.retPct, on: p === r.sp, tip: [[r.sp], ['Returns ' + pjFmt.inr(r.returns) + ', ' + pjFmt.pct(r.retPct, 1) + ' of sales']], click: toggle('sp', r.sp)}));
    pjList(el, rows, {picked: p, fmt: (v) => pjFmt.pct(v, 1), color: 'var(--c2)', empty: 'No sales for these filters.'});
  });
  table('team', 'vTeam', 'sales-team', [['Salesperson', 'sp'], ['Net sales', 'net', pjFmt.inr, 1], ['Share', 'share', (v) => pjFmt.pct(v, 1), 1, 'pct'], ['Customers', 'customers', pjFmt.int, 1], ['Invoices', 'invoices', pjFmt.int, 1],
    ['Average invoice', 'avgInvoice', pjFmt.inr, 1], ['Credit days', 'creditDays', (v) => (v == null ? '' : v), 1], ['Returns', 'retPct', (v) => pjFmt.pct(v, 1), 1, 'pct'], ['Below usual price', 'below', pjFmt.inr, 1], ['Value on lines with errors', 'errors', pjFmt.inr, 1]]);

  // ===== Orders and dispatch =====
  const O2I = [['Same day', 0, 0], ['1 to 7 days', 1, 7], ['8 to 15 days', 8, 15], ['16 to 30 days', 16, 30], ['31 to 60 days', 31, 60], ['Over 60 days', 61, Infinity]];
  title('t-vo-o2i', ['vOrderSum'], (s) => (s[0] && s[0].medianDays != null ? 'Half of orders are invoiced within ' + days(s[0].medianDays) + '; ' + plural(s[0].slow, 'order') + ' took over a month' : 'No orders for these filters'));
  list('l-vo-o2i', 'vOrders', (el, d) => {
    const o = d.filter((r) => r.days != null);
    if (!o.length) { el.textContent = 'No orders for these filters.'; return; }
    const rows = O2I.map(([label, a, b]) => { const rs = o.filter((r) => r.days >= a && r.days <= b); return {label, value: rs.length, tip: [[label + ' from order to first invoice'], [plural(rs.length, 'order') + ', ' + pjFmt.inr(rs.reduce((s, r) => s + r.value, 0))]]}; });
    const neg = o.filter((r) => r.days < 0).length;
    if (neg) rows.push({label: 'Invoice before order', value: neg, tip: [['Invoice dated before the order'], [plural(neg, 'order')]]});
    pjList(el, rows, {fmt: (v) => plural(v, 'order'), color: 'var(--c1)'});
  });
  title('t-vo-i2d', ['vOrderSum'], (s) => (s[0] && s[0].invoices ? plural(s[0].early, 'invoice') + ' were dispatched before the invoice was raised' : 'No invoices for these filters'));
  list('l-vo-i2d', 'vDisp', (el, d) => {
    if (!d.length) { el.textContent = 'No invoices for these filters.'; return; }
    const B = [['Before the invoice', (v) => v < 0, 'var(--color-bad)'], ['Same day', (v) => v === 0], ['1 to 7 days later', (v) => v >= 1 && v <= 7], ['8 to 30 days later', (v) => v >= 8 && v <= 30], ['Over 30 days later', (v) => v > 30], ['No dispatch date', (v) => v == null]];
    const rows = B.map(([label, f]) => { const rs = d.filter((r) => f(r.i2d)); return {label, value: rs.length, tip: [[label], [plural(rs.length, 'invoice') + ', ' + pjFmt.inr(rs.reduce((s, r) => s + r.value, 0))]]}; }).filter((r) => r.value > 0);
    pjList(el, rows, {fmt: (v) => plural(v, 'invoice'), color: 'var(--c1)'});
  });
  title('t-vo-slowc', ['vOrders'], (d) => { const r = slowCust(d)[0]; return r ? pjShort(r.cust) + ' waits longest, ' + days(r.days) + ' from order to invoice' : 'Not enough orders to compare customers'; });
  function slowCust(d) {
    const m = new Map(); d.filter((r) => r.days != null && r.days >= 0).forEach((r) => { const x = m.get(r.cust) || {cust: r.cust, v: 0, w: 0, n: 0}; x.v += r.days * r.value; x.w += r.value; x.n++; m.set(r.cust, x); });
    return [...m.values()].filter((x) => x.n >= 2 && x.w > 0).map((x) => ({cust: x.cust, days: x.v / x.w, orders: x.n, value: x.w})).sort((a, b) => b.days - a.days);
  }
  list('l-vo-slowc', 'vOrders', (el, d) => {
    const p = pick('cust');
    const rows = slowCust(d).slice(0, 5).map((r) => ({label: pjShort(r.cust), value: r.days, on: p === r.cust, tip: [[r.cust], [Math.round(r.days) + ' days from order to invoice on average, weighted by value'], [plural(r.orders, 'order') + ', ' + pjFmt.inr(r.value), true]], click: toggle('cust', r.cust)}));
    pjList(el, rows, {picked: p, fmt: days, color: 'var(--c4)', empty: 'Customers need two or more orders to compare.'});
  });
  table('orders', 'vOrders', 'orders', [['Order', 'order'], ['Customer', 'cust'], ['Order date', 'orderDate'], ['First invoice', 'firstInvoice'], ['Days to invoice', 'days', (v) => (v == null ? '' : v), 1], ['Invoices', 'invoices', pjFmt.int, 1],
    ['Last invoice', 'lastInvoice'], ['Value', 'value', pjFmt.inr, 1], ['Dispatched before invoice', 'dispatchedEarly', (v) => (v ? 'Yes' : ''), 0, 'fmt']]);

  // ===== Money due =====
  title('t-vm-terms', ['terms'], (d) => (d[0] && d[0].value > 0 ? pjFmt.pct(d[0].share) + ' of sales are on ' + d[0].terms.toLowerCase() + ' terms' : 'No sale invoices for these filters'));
  list('l-vm-terms', 'terms', (el, d) => {
    const rows = d.filter((r) => r.value > 0).map((r) => ({label: r.terms, value: r.value, tip: [[r.terms], [pjFmt.inr(r.value) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales']]}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other terms'), {empty: 'No sale invoices for these filters.'});
  });
  title('t-vm-weeks', ['vWeeks', 'vMoneySum'], (w, s) => { const r = w.filter((x) => !x.other).sort((a, b) => b.value - a.value)[0]; return r && r.value > 0 ? 'The biggest week ahead is ' + r.label.replace('Week of ', 'the week of ') + ', ' + pjFmt.inr(r.value) : 'Nothing falls due after ' + (s[0] ? pjFmt.day(s[0].asOf) : 'the latest month'); });
  list('l-vm-weeks', 'vWeeks', (el, d) => {
    const rows = d.map((r) => ({label: r.label, value: r.value, other: !!r.other, tip: [[r.other ? 'Due after the next eight weeks' : r.label], [pjFmt.inr(r.value) + ' on ' + plural(r.invoices, 'invoice')]]}));
    pjList(el, rows, {empty: 'Nothing falls due after the latest month.'});
  });
  title('t-vm-credit', ['vCust'], (d) => { const r = longCredit(d)[0]; return r ? pjShort(r.cust) + ' gets the longest credit, ' + r.creditDays + ' days' : 'No credit terms for these filters'; });
  function longCredit(d) { const tot = d.reduce((s, r) => s + Math.max(0, r.sales), 0); return d.filter((r) => r.creditDays != null && r.sales >= tot * 0.01).sort((a, b) => b.creditDays - a.creditDays || b.sales - a.sales); }
  list('l-vm-credit', 'vCust', (el, d) => {
    const p = pick('cust');
    const rows = longCredit(d).slice(0, 5).map((r) => ({label: pjShort(r.cust), value: r.creditDays, on: p === r.cust, tip: [[r.cust], [r.creditDays + ' days of credit, weighted by value'], [pjFmt.inr(r.sales) + ' of sales', true]], click: toggle('cust', r.cust)}));
    pjList(el, rows, {picked: p, fmt: days, color: 'var(--c4)', empty: 'No credit terms for these filters.'});
  });
  title('t-vm-freight', ['vFreight'], (d) => { const r = d.find((x) => x.terms.startsWith('Company')); return r ? 'The company pays freight on ' + pjFmt.pct(r.share) + ' of sales' : 'The company pays no freight on these sales'; });
  list('l-vm-freight', 'vFreight', (el, d) => {
    const rows = d.map((r) => ({label: r.terms, value: r.value, other: r.terms === 'Not stated', tip: [[r.terms], [pjFmt.inr(r.value) + ' · ' + pjFmt.pct(r.share, 1) + ' of sales'], [plural(r.invoices, 'invoice'), true]]}));
    pjList(el, rows, {empty: 'No sale invoices for these filters.'});
  });
  table('due', 'vDue', 'money-due', [['Invoice', 'inv'], ['Customer', 'cust'], ['Invoice date', 'date'], ['Terms', 'terms'], ['Due date', 'due'], ['Billed incl. GST', 'billed', pjFmt.inr, 1], ['Due after the latest month', 'later', (v) => (v ? 'Yes' : ''), 0, 'fmt']]);

  // ===== Returns =====
  title('t-vx-months', ['vRetMonths'], (d) => { const r = [...d].sort((a, b) => b.a - a.a)[0]; return r && r.a > 0 ? 'Returns peaked in ' + pjFmt.monthLong(r.month).split(' ')[0] + ' at ' + pjFmt.inr(r.a) + ', ' + pjFmt.pct(r.pct, 1) + ' of sales' : 'No returns for these filters'; });
  monthBars('b-vx-months', 'vRetMonths', {label: 'Returns each month', colorA: 'var(--c2)', empty: 'No returns for these filters.',
    tip: (r) => [[pjFmt.monthLong(r.month)], ['Returns ' + pjFmt.inr(r.a)], [pjFmt.pct(r.pct, 1) + ' of ' + pjFmt.inr(r.sales) + ' sales', true]]});
  const retBy = (d, key) => { const m = new Map(); d.forEach((r) => { const k = key(r); m.set(k, (m.get(k) || 0) + r.value); }); return [...m].sort((a, b) => b[1] - a[1]); };
  title('t-vx-cust', ['vRet', 'vRetSum'], (d, s) => { const r = retBy(d, (x) => x.cust)[0]; return r ? pjShort(r[0]) + ' returned the most, ' + pjFmt.pct(r[1] / (s[0].value || 1)) + ' of all returns' : 'No returns for these filters'; });
  list('l-vx-cust', 'vRet', (el, d) => {
    const p = pick('cust');
    const rows = retBy(d, (x) => x.cust).map(([c, v]) => ({label: pjShort(c), value: v, on: p === c, tip: [[c], ['Returned ' + pjFmt.inr(v)]], click: toggle('cust', c)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other customers'), {picked: p, color: 'var(--c2)', empty: 'No returns for these filters.'});
  });
  title('t-vx-prod', ['vRet'], (d) => { const r = retBy(d, (x) => x.prod)[0]; return r ? pjShort(r[0]) + ' is returned most, ' + pjFmt.inr(r[1]) : 'No returns for these filters'; });
  list('l-vx-prod', 'vRet', (el, d) => {
    const rows = retBy(d, (x) => x.prod).map(([c, v]) => ({label: pjShort(c), value: v, tip: [[c], ['Returned ' + pjFmt.inr(v)]]}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other products'), {color: 'var(--c2)', empty: 'No returns for these filters.'});
  });
  title('t-vx-sp', ['vRet'], (d) => { const r = retBy(d, (x) => x.sp)[0]; return r ? 'Most returns came through ' + r[0] + ', ' + pjFmt.inr(r[1]) : 'No returns for these filters'; });
  list('l-vx-sp', 'vRet', (el, d) => {
    const p = pick('sp');
    const rows = retBy(d, (x) => x.sp).map(([c, v]) => ({label: c, value: v, on: p === c, tip: [[c], ['Returns ' + pjFmt.inr(v)]], click: toggle('sp', c)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' others'), {picked: p, color: 'var(--c2)', empty: 'No returns for these filters.'});
  });
  table('ret', 'vRet', 'returns', [['Credit note', 'inv'], ['Date', 'date'], ['Customer', 'cust'], ['Product', 'prod'], ['Salesperson', 'sp'], ['Quantity', 'qty', (v, r) => pjFmt.int(v) + ' ' + (r.uom || ''), 1], ['Value', 'value', pjFmt.inr, 1]]);

  // ===== Stock and GST =====
  title('t-vq-shelf', ['vShelf', 'vStockSum'], (d, s) => { const t = d.reduce((a, r) => a + r.value, 0); return t > 0 ? pjFmt.inr(s[0].low) + ' (' + pjFmt.pct(s[0].low / t, s[0].low / t < 0.1 ? 1 : 0) + ') was sold with under 60% of shelf life left' : 'No sales for these filters'; });
  list('l-vq-shelf', 'vShelf', (el, d) => {
    if (!d.some((r) => r.lines)) { el.textContent = 'No sales for these filters.'; return; }
    const rows = d.map((r) => ({label: r.label, value: r.value, other: !!r.other, tip: [[r.label + ' of shelf life left at invoice'], [pjFmt.inr(r.value) + ' on ' + plural(r.lines, 'line')]]}));
    pjList(el, rows, {color: 'var(--c3)'});
    el.querySelectorAll('.bl-row').forEach((row, i) => { const i2 = row.querySelector('i'); if (i2 && i >= 2) i2.style.background = i === 4 ? 'var(--color-bad)' : 'var(--color-warn)'; });
  });
  title('t-vq-low', ['vLowShelf'], (d) => (d[0] ? pjShort(d[0].prod) + ' went out with the least shelf life, by value' : 'No product went out with under 60% shelf life'));
  list('l-vq-low', 'vLowShelf', (el, d) => {
    const rows = d.map((r) => ({label: pjShort(r.prod), value: r.value, tip: [[r.prod], [pjFmt.inr(r.value) + ' with under 60% shelf life left'], ['As low as ' + (r.min < 0 ? 'already expired' : pjFmt.pct(r.min) + ' left') + ', ' + plural(r.lots, 'lot'), true]]}));
    pjList(el, pjTop(rows, 5, (n) => n + ' other products'), {color: 'var(--color-warn)', empty: 'No product went out with under 60% shelf life.'});
  });
  title('t-vq-gst', ['vStockSum'], (s) => (s[0] && s[0].gstWrongLines ? plural(s[0].gstWrongLines, 'line') + ' worth ' + pjFmt.inr(s[0].gstWrong) + ' use a GST split that doesn’t fit the bill-to state' : 'Every GST rate fits its bill-to state'));
  list('l-vq-gst', 'vGst', (el, d) => {
    const rows = d.map((r) => ({label: r.label, value: r.value, tip: [[r.label], [pjFmt.inr(r.value) + ' on ' + plural(r.lines, 'line')], ...(r.wrong ? [[plural(r.wrong, 'line') + ' (' + pjFmt.inr(r.wrongValue) + ') don’t fit the bill-to state', true]] : [])]}));
    pjList(el, rows, {color: 'var(--c5)', empty: 'No sales for these filters.'});
  });
  title('t-vq-lots', ['vStockSum'], (s) => (s[0] && s[0].lots ? plural(s[0].wideLots, 'lot') + ' went to 5 or more customers' : 'No lots for these filters'));
  list('l-vq-lots', 'vLots', (el, d) => {
    const rows = d.slice(0, 5).map((r) => ({label: 'Lot ' + r.lot, value: r.customers, tip: [['Lot ' + r.lot], [plural(r.customers, 'customer') + ' in ' + plural(r.states, 'state') + ', ' + pjFmt.inr(r.value)], [r.products.slice(0, 120), true]]}));
    pjList(el, rows, {fmt: (v) => plural(v, 'customer'), color: 'var(--c6)', empty: 'No lots for these filters.'});
  });
  table('stock', 'vStockLines', 'stock-gst-lines', [['Document', 'inv'], ['Date', 'date'], ['Customer', 'cust'], ['Product', 'prod'], ['Lot', 'lot'], ['Expiry', 'exp'], ['What’s wrong', 'issue'], ['Value', 'value', pjFmt.inr, 1]]);
  table('lots', 'vLots', 'lots', [['Lot', 'lot'], ['Customers', 'customers', pjFmt.int, 1], ['States', 'states', pjFmt.int, 1], ['Products', 'products'], ['Expiry', 'exp'], ['Value', 'value', pjFmt.inr, 1]]);

  // ===== Data quality =====
  title('t-vd-fill', ['vFill'], (d) => (d[0] && d[0].missing ? d[0].field + ' is blank on ' + pjFmt.pct(d[0].missingPct) + ' of ' + d[0].on : 'Every key field is filled in'));
  list('l-vd-fill', 'vFill', (el, d) => {
    const rows = d.filter((r) => r.missing > 0).map((r) => ({label: r.field, value: r.missingPct, tip: [[r.field], ['Blank on ' + plural(r.missing, 'of ' + pjFmt.int(r.checked) + ' ' + r.on, 'of ' + pjFmt.int(r.checked) + ' ' + r.on)], [pjFmt.inr(r.value) + ' of value on those lines', true]]}));
    pjList(el, pjTop(rows, 6, (n) => n + ' more fields with gaps'), {fmt: (v) => pjFmt.pct(v, 1), color: 'var(--color-warn)', empty: 'Every key field is filled in for these filters.'});
  });
  title('t-vd-codes', ['vCodes'], (d) => (d.length ? plural(d.length, 'customer') + (d.length === 1 ? ' appears' : ' appear') + ' under more than one customer code' : 'Every customer has one code'));
  list('l-vd-codes', 'vCodes', (el, d) => {
    const p = pick('cust');
    const rows = d.map((r) => ({label: pjShort(r.cust), value: r.codes, on: p === r.cust, tip: [[r.cust], ['Codes: ' + r.list], [pjFmt.inr(r.value) + ' of sales', true]], click: toggle('cust', r.cust)}));
    pjList(el, pjTop(rows, 5, (n) => n + ' more'), {picked: p, fmt: (v) => plural(v, 'code'), color: 'var(--color-warn)', empty: 'Every customer has one code.'});
  });

  // ---------- The view menu ----------
  const VIEWS = ['overview', 'customers', 'products', 'regions', 'team', 'orders', 'money', 'returns', 'stock', 'quality', 'takeaways'];
  let current = 'overview';
  function show(v, scroll) {
    if (!VIEWS.includes(v)) v = 'overview';
    const changed = v !== current; current = v;
    document.querySelectorAll('.pane').forEach((p) => { p.hidden = p.dataset.pane !== v; });
    document.querySelectorAll('.vnav button').forEach((b) => { const on = b.dataset.v === v; b.setAttribute('aria-current', on ? 'page' : 'false'); b.classList.toggle('on', on); if (on && changed) b.scrollIntoView({block: 'nearest', inline: 'nearest'}); });
    if (changed) { dash.redraw(); if (scroll) { const f = document.getElementById('fbar'); const y = f ? f.getBoundingClientRect().top + window.scrollY : 0; if (window.scrollY > y) window.scrollTo({top: y}); } }
  }
  window.pjView = (v) => { location.hash = '#dashboard' + (v && v !== 'overview' ? '/' + v : ''); };
  window.pjCurrentView = () => current;
  function fromHash() { const h = (location.hash || '').slice(1).split('/'); if (h[0] === '' || h[0] === 'dashboard') show(h[1] || 'overview', true); }
  document.addEventListener('click', (e) => { const b = e.target.closest('.vnav button'); if (b) pjView(b.dataset.v); });
  window.addEventListener('hashchange', fromHash);
  document.addEventListener('DOMContentLoaded', fromHash);
  if (document.readyState !== 'loading') fromHash();
})();
