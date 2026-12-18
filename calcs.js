dash.loader('register', {
  description: 'Reads the tab-separated text of the sales register: skips the sheet title line, uses the header row for column names, turns amounts, quantities, rates and GST % into numbers, and notes when the file says it was cut short.',
  fn: ({answer}) => {
    const text = String(answer);
    const lines = text.split(/\r?\n/);
    const head = lines.findIndex((l) => l.startsWith('Company\t'));
    if (head < 0) throw new Error('No header row starting with "Company" was found in the register file.');
    const columns = lines[head].split('\t').map((c) => c.trim());
    const numeric = new Set(['Quantity', 'GST %', 'Unit price', 'MRP Price', 'Gross Sales', 'Net Sales', 'Amount To custs']);
    let truncated = false;
    const rows = [];
    for (const line of lines.slice(head + 1)) {
      if (!line.trim()) continue;
      if (/truncated at/i.test(line)) { truncated = true; continue; }
      const cells = line.split('\t');
      const row = {};
      columns.forEach((c, i) => {
        const v = (cells[i] ?? '').trim();
        row[c] = numeric.has(c) ? (v === '' ? null : Number(v)) : (v === '' ? null : v);
      });
      rows.push(row);
    }
    return {columns, rows, truncated};
  },
});

dash.calc('base', {
  title: 'All register lines with checks',
  description: 'Every register line with the fields the page uses and the checks each line fails, before any filter.',
  inputs: ['register', 'cityref'],
  fn: (register, cityref) => {
    const day = (s) => (s ? Date.parse(s + 'T00:00:00Z') / 86400000 : null);
    const cityState = new Map(cityref.map((r) => [String(r.city).trim().toLowerCase(), r.state]));
    const termDays = (t) => {
      if (!t) return null;
      const u = t.toUpperCase();
      if (u.startsWith('ADV') || u.startsWith('IMMEDIATE')) return 0;
      const m = u.match(/(\d+)/);
      return m ? Number(m[1]) : null;
    };
    const termLabel = (t) => {
      if (!t) return 'Not stated';
      const u = t.toUpperCase().replace(/\s+/g, ' ').trim();
      if (u.startsWith('ADV') || u.startsWith('IMMEDIATE')) return 'Advance / immediate';
      const d = termDays(u);
      return d == null ? u : d + ' days' + (/MOR/.test(u) ? ' (moratorium)' : /PDC/.test(u) ? ' (PDC)' : '');
    };
    const base = register.filter((r) => r['Entry Type'] && r['Invoice Date']).map((r, i) => {
      const inv = day(r['Invoice Date']);
      const mfg = day(r['Mfg Date']); const exp = day(r['Exp Date']);
      const desp = day(r['Despacth Date']); const ord = day(r['Order Date']); const due = day(r['Due Date']);
      const city = (r['Bill to Cust City'] || '').trim();
      const sp = r['Salesperson Name'];
      return {
        key: String(i + 1),
        inv: r['Invoice No'], date: r['Invoice Date'], month: (r['Invoice Date'] || '').slice(0, 7),
        type: r['Entry Type'] === 'Sale' ? 'Sale' : 'Return',
        cust: (r['Customer Name'] || '').trim(), custCode: r['Customer Code'],
        prodCode: r['Product code'], prod: (r['Product Desc'] || '').trim(), grp: (r['Product Grp'] || '').trim(),
        cat: r['Item Category name'] === 'Raw Material' ? 'Technical (raw material)' : 'Formulation',
        qty: r['Quantity'], uom: r['UOM'], gross: r['Gross Sales'] || 0, billed: r['Amount To custs'] || 0, gst: r['GST %'],
        sp: !sp || sp === 'OTHER' ? 'Not assigned' : sp,
        city, state: r['Bill to Cust State'] || 'Not stated', cityState: cityState.get(city.toLowerCase()) || null,
        termsRaw: r['Payments Terms'], terms: r['Entry Type'] === 'Sale' ? termLabel(r['Payments Terms']) : null,
        termDays: termDays(r['Payments Terms']), dueDays: due != null && inv != null ? due - inv : null,
        o2i: ord != null && inv != null ? inv - ord : null, i2d: desp != null && inv != null ? desp - inv : null,
        life: mfg != null && exp != null ? exp - mfg : null, left: exp != null && inv != null ? exp - inv : null,
        mfgAfterInv: mfg != null && inv != null && mfg > inv,
        lot: r['Lot No.'], unitPrice: r['Unit price'], due: r['Due Date'] || null,
        form: r['Item Category name'] === 'Raw Material' ? 'Technical' : (r['Item Category name'] || 'Not stated'),
        brand: (r['Brand Name'] || '').trim() || null, mrp: r['MRP Price'] > 0 ? r['MRP Price'] : null,
        freight: (r['Freight Payment terms'] || '').trim() || null, orderNo: (r['Order No'] || '').trim() || null, despNo: (r['Despatch No'] || '').trim() || null,
        orderDate: r['Order Date'] || null, despDate: r['Despacth Date'] || null, mfg: r['Mfg Date'] || null, exp: r['Exp Date'] || null,
      };
    });
    // product median realised rate (value per KG/LTR) on sale lines, products with 4+ lines
    const byProd = new Map();
    base.filter((l) => l.type === 'Sale' && l.qty > 0).forEach((l) => {
      l.rate = l.gross / l.qty;
      if (!byProd.has(l.prodCode)) byProd.set(l.prodCode, []);
      byProd.get(l.prodCode).push(l.rate);
    });
    const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const med = new Map([...byProd].filter(([, a]) => a.length >= 4).map(([k, a]) => [k, median(a)]));
    // duplicate lines: same document, product, quantity, price and lot
    const dupCount = new Map();
    base.forEach((l) => { const k = [l.inv, l.prodCode, l.qty, l.unitPrice, l.lot].join('|'); dupCount.set(k, (dupCount.get(k) || 0) + 1); });
    // customers under more than one code
    const codes = new Map();
    base.forEach((l) => { if (!codes.has(l.cust)) codes.set(l.cust, new Set()); codes.get(l.cust).add(l.custCode); });
    for (const l of base) {
      const f = [];
      const sale = l.type === 'Sale';
      if (sale && l.left != null && l.left < 0 && l.life > 0) f.push(['expired', 'Expired ' + (-l.left) + ' days before invoice']);
      if (sale && l.i2d != null && l.i2d < 0) f.push(['dispatch', 'Dispatched ' + (-l.i2d) + (l.i2d === -1 ? ' day' : ' days') + ' before invoice']);
      if (l.cityState && l.cityState !== l.state) f.push(['state', l.city + ' is in ' + l.cityState + ', booked as ' + l.state]);
      if (dupCount.get([l.inv, l.prodCode, l.qty, l.unitPrice, l.lot].join('|')) > 1) f.push(['duplicate', 'Same product, quantity, price and lot repeated on this document']);
      if (sale && med.has(l.prodCode) && l.rate < med.get(l.prodCode) * 0.9) {
        l.gap = (med.get(l.prodCode) - l.rate) * l.qty;
        f.push(['price', 'Rate ' + Math.round(l.rate) + ' vs usual ' + Math.round(med.get(l.prodCode)) + ' per ' + String(l.uom || '').replace(/S$/, '') + ' (' + Math.round((l.rate / med.get(l.prodCode) - 1) * 100) + '%)']);
      }
      if (sale && l.left != null && l.life > 0 && l.left >= 0 && l.left / l.life < 0.6) f.push(['shelf', Math.round((l.left / l.life) * 100) + '% of shelf life left at invoice']);
      if (sale && l.o2i != null && l.o2i > 60) f.push(['order', 'Invoiced ' + l.o2i + ' days after the order']);
      if (sale && l.termDays != null && l.dueDays != null && Math.abs(l.dueDays - l.termDays) > 1) f.push(['due', 'Terms say ' + l.termDays + ' days, due date gives ' + l.dueDays]);
      if ((l.gst === 9 && l.state !== 'Haryana') || (l.gst === 18 && l.state === 'Haryana')) f.push(['gst', (l.gst === 9 ? 'In-state 9% + 9% split' : 'Inter-state 18%') + ' on a ' + l.state + ' bill-to']);
      if (l.mfgAfterInv || (l.life != null && l.life <= 0)) f.push(['dates', l.mfgAfterInv ? 'Made after it was invoiced' : 'Expiry date is before manufacture date']);
      if (sale && l.sp === 'Not assigned') f.push(['salesperson', 'No salesperson on the line']);
      const eff = l.gst === 9 ? 18 : l.gst;
      if (l.gross && eff != null && Math.abs(l.billed / (l.gross * (1 + eff / 100)) - 1) > 0.002) f.push(['billed', 'Billed total differs from value + GST by ' + Math.round(l.billed - l.gross * (1 + eff / 100)).toLocaleString('en-IN')]);
      if (sale && l.termsRaw && /\s|DAYS/i.test(l.termsRaw) && !/MOR|PDC/i.test(l.termsRaw)) f.push(['terms', 'Payment terms written as "' + l.termsRaw + '"']);
      if (codes.get(l.cust).size > 1) f.push(['codes', 'Customer has ' + codes.get(l.cust).size + ' customer codes']);
      l.flags = f.map((x) => x[0]).join(',');
      l.why = f.map((x) => x[1]).join(' · ');
      l.flagNotes = Object.fromEntries(f);
      delete l.mfgAfterInv;
    }
    return base;
  },
});

window.pjStateOf = (l) => l.cityState || l.state || 'Not stated';

dash.calc('scope', {
  title: 'Lines for the salesperson, category and customer filters',
  description: 'Register lines narrowed by the salesperson, category and customer filters, across all months. The bridge, customer health and pricing sections use this so they can compare months.',
  inputs: ['base'],
  fn: (base) => {
    const p = dash.params();
    return base.filter((l) => (!p.sp || l.sp === p.sp) && (!p.cat || l.cat === p.cat) && (!p.cust || l.cust === p.cust) && (!p.st || pjStateOf(l) === p.st));
  },
});

dash.calc('lines', {
  title: 'Register lines with checks',
  description: 'Register lines for all the page filters, including month.',
  inputs: ['scope'],
  fn: (scope) => {
    const p = dash.params();
    return scope.filter((l) => !p.month || l.month === p.month);
  },
});

dash.calc('kpis', {
  title: 'Headline figures',
  description: 'Sales, returns, net sales, concentration, credit days and the value on lines with faults, for the filtered lines.',
  inputs: ['lines'],
  fn: (lines) => {
    const sales = lines.filter((l) => l.type === 'Sale');
    const rets = lines.filter((l) => l.type === 'Return');
    const gross = sales.reduce((s, l) => s + l.gross, 0);
    const returns = rets.reduce((s, l) => s - l.gross, 0);
    const net = gross - returns;
    const byCust = new Map();
    lines.forEach((l) => byCust.set(l.cust, (byCust.get(l.cust) || 0) + l.gross));
    const ranked = [...byCust].sort((a, b) => b[1] - a[1]);
    const top5 = ranked.slice(0, 5).reduce((s, x) => s + x[1], 0);
    const bySp = new Map();
    lines.forEach((l) => bySp.set(l.sp, (bySp.get(l.sp) || 0) + l.gross));
    const spRanked = [...bySp].sort((a, b) => b[1] - a[1]);
    const credit = sales.filter((l) => l.termDays != null);
    const creditDays = credit.reduce((s, l) => s + l.gross * l.termDays, 0) / (credit.reduce((s, l) => s + l.gross, 0) || 1);
    const severe = new Set(['expired', 'dispatch', 'state', 'duplicate', 'price', 'shelf', 'dates']);
    const flagged = lines.filter((l) => l.flags.split(',').some((f) => severe.has(f)));
    const months = new Set(lines.map((l) => l.month));
    return [{
      gross, returns, net, retPct: gross ? returns / gross : 0,
      invoices: new Set(sales.map((l) => l.inv)).size, creditNotes: new Set(rets.map((l) => l.inv)).size,
      customers: new Set(sales.map((l) => l.cust)).size, lines: lines.length, months: months.size,
      top5Share: net ? top5 / net : 0, topCust: ranked[0] ? ranked[0][0] : '', topCustShare: net && ranked[0] ? ranked[0][1] / net : 0,
      topSp: spRanked[0] ? spRanked[0][0] : '', topSpShare: net && spRanked[0] ? spRanked[0][1] / net : 0,
      creditDays: Math.round(creditDays),
      faultValue: flagged.reduce((s, l) => s + Math.abs(l.gross), 0), faultDocs: new Set(flagged.map((l) => l.inv)).size,
      priceGap: lines.reduce((s, l) => s + (l.gap || 0), 0),
    }];
  },
});

dash.calc('monthly', {
  title: 'Sales and returns by month',
  description: 'Gross sales, returns and net sales for each invoice month.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => {
      if (!m.has(l.month)) m.set(l.month, {month: l.month, sales: 0, returns: 0, net: 0});
      const r = m.get(l.month);
      if (l.type === 'Sale') r.sales += l.gross; else r.returns -= l.gross;
      r.net += l.gross;
    });
    return [...m.values()].sort((a, b) => a.month.localeCompare(b.month));
  },
});

dash.calc('customers', {
  title: 'Top customers by net sales',
  description: 'The ten largest customers by net sales (sales less returns), with their share and return rate, and the rest as one row.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => {
      if (!m.has(l.cust)) m.set(l.cust, {cust: l.cust, net: 0, sales: 0, returns: 0});
      const r = m.get(l.cust);
      r.net += l.gross; if (l.type === 'Sale') r.sales += l.gross; else r.returns -= l.gross;
    });
    const total = lines.reduce((s, l) => s + l.gross, 0);
    const all = [...m.values()].sort((a, b) => b.net - a.net);
    const months = [...new Set(lines.map((l) => l.month))].sort();
    const series = new Map();
    lines.forEach((l) => { if (!series.has(l.cust)) series.set(l.cust, new Map()); const sm = series.get(l.cust); sm.set(l.month, (sm.get(l.month) || 0) + l.gross); });
    all.forEach((r) => { const sm = series.get(r.cust); r.series = months.map((mo) => ({month: mo, net: sm.get(mo) || 0})); });
    const top = all.slice(0, 10);
    const rest = all.slice(10);
    if (rest.length) top.push({cust: 'Other ' + rest.length + ' customers', series: months.map((mo) => ({month: mo, net: rest.reduce((a, r) => a + (series.get(r.cust).get(mo) || 0), 0)})), net: rest.reduce((s, r) => s + r.net, 0), sales: rest.reduce((s, r) => s + r.sales, 0), returns: rest.reduce((s, r) => s + r.returns, 0), other: true});
    return top.map((r) => ({...r, share: total ? r.net / total : 0, retPct: r.sales ? r.returns / r.sales : 0}));
  },
});

dash.calc('groups', {
  title: 'Net sales by product group',
  description: 'The eight largest product groups by net sales, and the rest as one row.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => m.set(l.grp, (m.get(l.grp) || 0) + l.gross));
    const total = lines.reduce((s, l) => s + l.gross, 0);
    const all = [...m].map(([grp, net]) => ({grp, net})).sort((a, b) => b.net - a.net);
    const top = all.slice(0, 8);
    const rest = all.slice(8);
    if (rest.length) top.push({grp: 'Other ' + rest.length + ' groups', net: rest.reduce((s, r) => s + r.net, 0), other: true});
    return top.map((r) => ({...r, share: total ? r.net / total : 0}));
  },
});

dash.calc('people', {
  title: 'Net sales by salesperson',
  description: 'Net sales booked against each salesperson; blank and "OTHER" shown as Not assigned.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => m.set(l.sp, (m.get(l.sp) || 0) + l.gross));
    const total = lines.reduce((s, l) => s + l.gross, 0);
    return [...m].map(([sp, net]) => ({sp, net, share: total ? net / total : 0})).sort((a, b) => b.net - a.net);
  },
});

dash.calc('mix', {
  title: 'Technical vs formulation',
  description: 'Net sales split between technical (raw material) grades and formulations.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => m.set(l.cat, (m.get(l.cat) || 0) + l.gross));
    const total = lines.reduce((s, l) => s + l.gross, 0);
    return [...m].map(([cat, net]) => ({cat, net, share: total ? net / total : 0})).sort((a, b) => b.net - a.net);
  },
});

dash.calc('states', {
  title: 'Net sales by state',
  description: 'Net sales by the state of the customer\u2019s city (the bill-to state where the city is not on the reference list): the twelve largest states and the rest as one row.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => { const st = pjStateOf(l); m.set(st, (m.get(st) || 0) + l.gross); });
    const total = lines.reduce((s, l) => s + l.gross, 0);
    const all = [...m].map(([st, net]) => ({st, net})).sort((a, b) => b.net - a.net);
    const top = all.slice(0, 12), rest = all.slice(12);
    if (rest.length) top.push({st: 'Other ' + rest.length + ' states', net: rest.reduce((s, r) => s + r.net, 0), other: true});
    return top.map((r) => ({...r, share: total ? r.net / total : 0}));
  },
});

dash.calc('statesMap', {
  title: 'Net sales by state for the map',
  description: 'Net sales, share, lines and the largest customer for every state (state of the customer\u2019s city), using every page filter except the state filter, so the picked state can be highlighted among the rest.',
  inputs: ['base'],
  fn: (base) => {
    const p = dash.params();
    const rows = base.filter((l) => (!p.sp || l.sp === p.sp) && (!p.cat || l.cat === p.cat) && (!p.cust || l.cust === p.cust) && (!p.month || l.month === p.month));
    const total = rows.reduce((s, l) => s + l.gross, 0);
    const m = new Map();
    rows.forEach((l) => {
      const st = pjStateOf(l);
      const r = m.get(st) || {st, net: 0, lines: 0, custs: new Map()};
      r.net += l.gross; r.lines++; r.custs.set(l.cust, (r.custs.get(l.cust) || 0) + l.gross); m.set(st, r);
    });
    return [...m.values()].map((r) => {
      const top = [...r.custs].sort((a, b) => b[1] - a[1])[0] || ['', 0];
      return {st: r.st, net: r.net, share: total ? r.net / total : 0, lines: r.lines, customers: r.custs.size, topCust: top[0], topCustNet: top[1]};
    }).sort((a, b) => b.net - a.net);
  },
});

dash.calc('daily', {
  title: 'Net sales by invoice day',
  description: 'Net sales and number of documents for each invoice date, for the filtered lines.',
  inputs: ['lines'],
  fn: (lines) => {
    const m = new Map();
    lines.forEach((l) => { if (!l.date) return; const r = m.get(l.date) || {date: l.date, net: 0, docs: new Set()}; r.net += l.gross; r.docs.add(l.inv); m.set(l.date, r); });
    return [...m.values()].map((r) => ({date: r.date, net: r.net, docs: r.docs.size})).sort((a, b) => a.date.localeCompare(b.date));
  },
});

dash.calc('terms', {
  title: 'Sales by payment terms',
  description: 'Sales value by payment terms, with spellings such as "90D" and "90 D" counted together.',
  inputs: ['lines'],
  fn: (lines) => {
    const sales = lines.filter((l) => l.type === 'Sale');
    const m = new Map();
    sales.forEach((l) => m.set(l.terms, (m.get(l.terms) || 0) + l.gross));
    const total = sales.reduce((s, l) => s + l.gross, 0);
    return [...m].map(([terms, value]) => ({terms, value, share: total ? value / total : 0})).sort((a, b) => b.value - a.value);
  },
});

dash.calc('prices', {
  title: 'Realised price of the top technicals',
  description: 'For the four largest technical products, value per KG each month (sales value divided by quantity), and that as an index where the first month is 100.',
  inputs: ['lines'],
  fn: (lines) => {
    const tech = lines.filter((l) => l.type === 'Sale' && l.cat === 'Technical (raw material)' && l.qty > 0);
    const byP = new Map();
    tech.forEach((l) => byP.set(l.prodCode, (byP.get(l.prodCode) || 0) + l.gross));
    const top = [...byP].sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
    const out = [];
    for (const code of top) {
      const ls = tech.filter((l) => l.prodCode === code);
      const name = ls[0].prod.replace(/^Technical\s+/i, '');
      const m = new Map();
      ls.forEach((l) => { const r = m.get(l.month) || {v: 0, q: 0}; r.v += l.gross; r.q += l.qty; m.set(l.month, r); });
      const months = [...m.keys()].sort();
      const first = m.get(months[0]).v / m.get(months[0]).q;
      months.forEach((mo) => { const r = m.get(mo); const rate = r.v / r.q; out.push({product: name, code, month: mo, rate: Math.round(rate * 100) / 100, index: Math.round((rate / first) * 1000) / 10}); });
    }
    return out;
  },
});

dash.calc('faults', {
  title: 'Faults found in the register',
  description: 'One row per check: how many lines and documents fail it and the value of those lines. Severity reflects money, tax or compliance risk.',
  inputs: ['lines'],
  fn: (lines) => {
    const rules = [
      ['expired', 'High', 'Expired stock invoiced', 'Expiry date is before the invoice date.'],
      ['dispatch', 'High', 'Dispatched before invoicing', 'Despatch date is earlier than the invoice date; tax invoices are normally raised at or before removal of goods.'],
      ['state', 'High', 'Bill-to state doesn\u2019t match the city', 'The city is in another state, so state-wise sales and the GST place of supply need checking.'],
      ['duplicate', 'High', 'Repeated lines on one document', 'Same product, quantity, price and lot appear more than once on one invoice or credit note.'],
      ['price', 'Medium', 'Sold 10%+ below the usual rate', 'Value per KG/LTR is more than 10% under that product\u2019s median rate in this register.'],
      ['shelf', 'Medium', 'Under 60% shelf life left at sale', 'Less than 60% of the time between manufacture and expiry was left on the invoice date.'],
      ['dates', 'Medium', 'Impossible batch dates', 'Manufacture date after the invoice date, or expiry before manufacture.'],
      ['gst', 'Medium', 'GST split doesn\u2019t fit the state', 'In-state 9% + 9% on a non-Haryana bill-to, or inter-state 18% on a Haryana bill-to.'],
      ['order', 'Medium', 'Order waited 60+ days', 'More than 60 days from sales order to invoice.'],
      ['due', 'Low', 'Due date doesn\u2019t match terms', 'Days from invoice to due date differ from the payment terms.'],
      ['billed', 'Low', 'Billed total \u2260 value + GST', 'The amount billed differs from taxable value plus GST by more than 0.2%, usually freight or other charges.'],
      ['salesperson', 'Low', 'No salesperson', 'Salesperson is blank or "OTHER".'],
      ['terms', 'Low', 'Terms written inconsistently', 'Payment terms typed with spaces or words, like "90 D" or "120DAYS", alongside "90D".'],
      ['codes', 'Low', 'One customer, two codes', 'The same customer name appears under more than one customer code.'],
    ];
    const owners = {
      expired: ['Quality', 'Stop the lot, raise a credit note or replace stock'],
      dispatch: ['Logistics with Finance', 'Match despatch and invoice dates in the system'],
      state: ['Tax with Sales admin', 'Correct the bill-to state on the customer code'],
      duplicate: ['Billing', 'Confirm whether the repeat lines were billed twice'],
      price: ['Sales head', 'Review who approved the rate on each deal'],
      shelf: ['Supply chain', 'Ship older stock first and agree shelf-life terms'],
      dates: ['Quality', 'Correct the batch dates on the lot'],
      gst: ['Tax', 'Check CGST/SGST vs IGST on each invoice'],
      order: ['Sales ops', 'Find why these orders waited and clear old ones'],
      due: ['Accounts receivable', 'Align the due date with the agreed terms'],
      billed: ['Billing', 'Check freight and other charges on the invoice'],
      salesperson: ['Sales admin', 'Assign a salesperson to every invoice'],
      terms: ['Master data', 'Pick one way of writing each payment term'],
      codes: ['Master data', 'Merge or link the duplicate customer codes'],
    };
    const order = {High: 0, Medium: 1, Low: 2};
    return rules.map(([code, severity, title, why]) => {
      const hit = lines.filter((l) => l.flags.split(',').includes(code));
      return {code, severity, title, why, owner: owners[code][0], action: owners[code][1], lines: hit.length, docs: new Set(hit.map((l) => l.inv)).size, value: hit.reduce((s, l) => s + Math.abs(l.gross), 0), gap: hit.reduce((s, l) => s + (code === 'price' ? (l.gap || 0) : 0), 0)};
    }).filter((r) => r.lines > 0).sort((a, b) => order[a.severity] - order[b.severity] || b.value - a.value);
  },
});

dash.calc('faultlines', {
  title: 'Lines behind each fault',
  description: 'Each register line that fails the selected check, largest value first.',
  inputs: ['lines', 'faults'],
  fn: (lines, faults) => {
    const pick = dash.params().fault || (faults[0] && faults[0].code) || '';
    return lines.filter((l) => l.flags.split(',').includes(pick))
      .map((l) => ({key: l.key, inv: l.inv, date: l.date, cust: l.cust, prod: l.prod, value: Math.abs(l.gross), type: l.type, issue: l.flagNotes[pick]}))
      .sort((a, b) => b.value - a.value);
  },
});


dash.calc('bridge', {
  title: 'What moved sales between two months',
  description: 'Splits the change in net sales between the two chosen months (default: the peak month and the latest month) into price, volume, new and dropped products, and returns; or by customer into growth, decline, new and stopped customers. Also lists the biggest movers. Uses all months, not the month filter.',
  inputs: ['scope', 'base'],
  fn: (scope, base) => {
    const p = dash.params();
    const mm = new Map();
    scope.forEach((l) => mm.set(l.month, (mm.get(l.month) || 0) + l.gross));
    const months = [...mm.keys()].sort();
    const out = months.map((m) => ({kind: 'month', key: 'm' + m, month: m, value: mm.get(m)}));
    if (months.length < 2) return out;
    const full = months;
    const lastFull = full[full.length - 1];
    let peak = full.reduce((a, b) => (mm.get(b) > mm.get(a) ? b : a));
    if (peak === lastFull) peak = full[0] === lastFull ? months[0] : full[0];
    let from = months.includes(p.from) ? p.from : peak;
    let to = months.includes(p.to) ? p.to : (from === lastFull ? months[months.length - 1] : lastFull);
    if (from === to) to = months[months.indexOf(from) + 1] || months[months.indexOf(from) - 1];
    const by = p.by === 'customer' ? 'customer' : 'product';
    const A = scope.filter((l) => l.month === from), B = scope.filter((l) => l.month === to);
    const net = (ls) => ls.reduce((s, l) => s + l.gross, 0);
    const startV = net(A), endV = net(B);
    const steps = [];
    const movers = new Map();
    const mv = (name, v) => movers.set(name, (movers.get(name) || 0) + v);
    if (by === 'product') {
      const agg = (ls) => { const m = new Map(); ls.filter((l) => l.type === 'Sale').forEach((l) => { const k = l.prodCode + '|' + l.uom; const r = m.get(k) || {v: 0, q: 0, name: l.prod}; r.v += l.gross; r.q += l.qty || 0; m.set(k, r); }); return m; };
      const a = agg(A), b = agg(B);
      let price = 0, vol = 0, added = 0, dropped = 0;
      for (const [k, x] of b) {
        const y = a.get(k);
        if (y && y.q > 0 && x.q > 0) { const p0 = y.v / y.q, p1 = x.v / x.q; price += (p1 - p0) * x.q; vol += (x.q - y.q) * p0; mv(x.name, x.v - y.v); }
        else { added += x.v - (y ? y.v : 0); mv(x.name, x.v - (y ? y.v : 0)); }
      }
      for (const [k, y] of a) if (!b.has(k)) { dropped -= y.v; mv(y.name, -y.v); }
      const retA = net(A.filter((l) => l.type === 'Return')), retB = net(B.filter((l) => l.type === 'Return'));
      steps.push(['Price', price, 'Same products sold at a different rate'], ['Volume', vol, 'More or less of the same products'], ['New products', added, 'Products sold in ' + to + ' but not in ' + from], ['Products not repeated', dropped, 'Products sold in ' + from + ' but not in ' + to], ['Returns', retB - retA, 'Change in credit notes']);
    } else {
      const agg = (ls) => { const m = new Map(); ls.forEach((l) => m.set(l.cust, (m.get(l.cust) || 0) + l.gross)); return m; };
      const a = agg(A), b = agg(B);
      let grew = 0, shrank = 0, added = 0, stopped = 0;
      for (const [k, v] of b) { if (a.has(k)) { const d = v - a.get(k); if (d >= 0) grew += d; else shrank += d; mv(k, d); } else { added += v; mv(k, v); } }
      for (const [k, v] of a) if (!b.has(k)) { stopped -= v; mv(k, -v); }
      steps.push(['Customers who bought more', grew, 'Bought in both months, more in ' + to], ['Customers who bought less', shrank, 'Bought in both months, less in ' + to], ['New customers', added, 'Bought in ' + to + ' but not in ' + from], ['Customers who stopped', stopped, 'Bought in ' + from + ' but not in ' + to]);
    }
    out.push({kind: 'start', key: 's', label: from, month: from, value: startV, by});
    let run = startV;
    steps.forEach(([label, v, note], i) => { out.push({kind: 'step', key: 'b' + i, label, value: v, base: run, note, by}); run += v; });
    out.push({kind: 'end', key: 'e', label: to, month: to, value: endV, by, check: Math.round(run - endV)});
    [...movers].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 8)
      .forEach(([name, v], i) => out.push({kind: 'mover', key: 'v' + i, label: name, value: v, by}));
    return out;
  },
});

dash.calc('pricing', {
  title: 'Price slippage by product',
  description: 'For each product sold in two or more months (4+ lines), the value lost or gained compared with selling every later line at that product\u2019s first-month rate (value per KG/LTR), plus the gap on lines sold below the product\u2019s median rate. Uses all months.',
  inputs: ['scope'],
  fn: (scope) => {
    const by = new Map();
    scope.filter((l) => l.type === 'Sale' && l.qty > 0).forEach((l) => { const k = l.prodCode + '|' + l.uom; if (!by.has(k)) by.set(k, []); by.get(k).push(l); });
    const out = [];
    for (const [k, ls] of by) {
      if (ls.length < 4) continue;
      const months = [...new Set(ls.map((l) => l.month))].sort();
      if (months.length < 2) continue;
      const f = ls.filter((l) => l.month === months[0]);
      const r0 = f.reduce((s, l) => s + l.gross, 0) / f.reduce((s, l) => s + l.qty, 0);
      const later = ls.filter((l) => l.month !== months[0]);
      const slip = later.reduce((s, l) => s + (l.gross / l.qty - r0) * l.qty, 0);
      const lastM = ls.filter((l) => l.month === months[months.length - 1]);
      const r1 = lastM.reduce((s, l) => s + l.gross, 0) / lastM.reduce((s, l) => s + l.qty, 0);
      const rates = ls.map((l) => l.gross / l.qty).sort((a, b) => a - b);
      const n = rates.length, med = n % 2 ? rates[n >> 1] : (rates[n / 2 - 1] + rates[n / 2]) / 2;
      const below = ls.reduce((s, l) => s + Math.max(0, med - l.gross / l.qty) * l.qty, 0);
      out.push({key: k, code: ls[0].prodCode, product: ls[0].prod, uom: String(ls[0].uom || '').replace(/S$/, ''), sales: ls.reduce((s, l) => s + l.gross, 0), first: months[0], last: months[months.length - 1], rate0: r0, rate1: r1, change: r1 / r0 - 1, slip, below});
    }
    return out.sort((a, b) => a.slip - b.slip);
  },
});

dash.calc('cash', {
  title: 'When billed amounts fall due',
  description: 'Amount billed to customers (including GST) on sale invoices, by the month of the invoice due date, split into what was due by the end of the latest month and what falls due after it. There is no collections data, so none of this is shown as paid or overdue.',
  inputs: ['lines', 'base'],
  fn: (lines, base) => {
    const lastM = base.reduce((m, l) => (l.month > m ? l.month : m), ''); const asOf = lastM ? new Date(Date.UTC(Number(lastM.slice(0, 4)), Number(lastM.slice(5, 7)), 0)).toISOString().slice(0, 10) : '';
    const m = new Map();
    lines.filter((l) => l.type === 'Sale' && l.due).forEach((l) => {
      const k = l.due.slice(0, 7);
      const r = m.get(k) || {month: k, dueBy: 0, later: 0, docs: new Set()};
      if (l.due <= asOf) r.dueBy += l.billed; else r.later += l.billed;
      r.docs.add(l.inv); m.set(k, r);
    });
    const credits = -lines.filter((l) => l.type === 'Return').reduce((s, l) => s + l.billed, 0);
    return [...m.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({month: r.month, dueBy: r.dueBy, later: r.later, total: r.dueBy + r.later, invoices: r.docs.size, asOf, credits: Math.abs(credits)}));
  },
});

const pjHealth = (scope, base) => {
    const lastM = base.reduce((m, l) => (l.month > m ? l.month : m), ''); const asOf = lastM ? new Date(Date.UTC(Number(lastM.slice(0, 4)), Number(lastM.slice(5, 7)), 0)).toISOString().slice(0, 10) : '';
    const day = (s) => Date.parse(s + 'T00:00:00Z') / 86400000;
    const severe = /expired|dispatch|state|duplicate|price|shelf|dates/;
    const m = new Map();
    scope.forEach((l) => {
      const r = m.get(l.cust) || {cust: l.cust, sales: 0, returns: 0, net: 0, last: '', first: '9999', months: new Set(), cdV: 0, cdW: 0, fault: 0, invs: new Set()};
      r.net += l.gross;
      if (l.type === 'Sale') {
        r.sales += l.gross; r.invs.add(l.inv); r.months.add(l.month);
        if (l.date > r.last) r.last = l.date; if (l.date < r.first) r.first = l.date;
        if (l.termDays != null) { r.cdV += l.termDays * l.gross; r.cdW += l.gross; }
      } else r.returns -= l.gross;
      if (severe.test(l.flags)) r.fault += Math.abs(l.gross);
      m.set(l.cust, r);
    });
    const total = [...m.values()].reduce((s, r) => s + r.net, 0);
    return [...m.values()].filter((r) => r.sales > 0).map((r) => {
      const quiet = Math.round(day(asOf) - day(r.last));
      const status = quiet >= 60 ? 'Quiet' : quiet > 30 ? 'Slowing' : 'Active';
      const retPct = r.sales ? r.returns / r.sales : 0;
      const creditDays = r.cdW ? Math.round(r.cdV / r.cdW) : null;
      const signals = [];
      if (status !== 'Active') signals.push('No order for ' + quiet + ' days');
      if (retPct >= 0.05) signals.push('Returns ' + Math.round(retPct * 100) + '% of sales');
      if (creditDays != null && creditDays > 90) signals.push(creditDays + '-day credit');
      if (r.fault / r.sales >= 0.5) signals.push('Most sales carry faults');
      return {cust: r.cust, sales: r.sales, returns: r.returns, net: r.net, share: total ? r.net / total : 0, retPct, creditDays, fault: r.fault, last: r.last, quiet, status, months: r.months.size, invoices: r.invs.size, signal: signals.join(' · '), asOf};
    }).sort((a, b) => b.sales - a.sales);
  };

dash.calc('health', {
  title: 'Customer health',
  description: 'One row per customer across all months: sales, returns, credit days, value on lines with high or medium faults, last order date and days since it (as of the end of the latest month), and a status: active (ordered in the last 30 days), slowing (31 to 59) or quiet (60 or more).',
  inputs: ['scope', 'base'],
  fn: pjHealth,
});

dash.calc('scopeAllCust', {
  title: 'Lines for the salesperson and category filters',
  description: 'Register lines narrowed by salesperson and category only, so the customer charts can show every customer and highlight the one picked.',
  inputs: ['base'],
  fn: (base) => { const p = dash.params(); return base.filter((l) => (!p.sp || l.sp === p.sp) && (!p.cat || l.cat === p.cat) && (!p.st || pjStateOf(l) === p.st)); },
});

dash.calc('healthAll', {
  title: 'Customer health, every customer',
  description: 'The same as customer health, but not narrowed by the customer filter, so the picked customer can be highlighted among the rest.',
  inputs: ['scopeAllCust', 'base'],
  fn: pjHealth,
});

dash.calc('brief', {
  title: 'Board brief',
  description: 'Five plain sentences written from the other results: the sales trend and what drove it, customers gone quiet, price slippage, cash falling due and the costliest fault.',
  inputs: ['kpis', 'bridge', 'health', 'pricing', 'cash', 'faults'],
  fn: (kpis, bridge, health, pricing, cash, faults) => {
    const f = (v) => { const a = Math.abs(v), s = v < 0 ? '\u2212' : ''; return a >= 1e7 ? s + '\u20b9' + (a / 1e7).toFixed(1) + ' Cr' : a >= 1e5 ? s + '\u20b9' + (a / 1e5).toFixed(1) + ' L' : s + '\u20b9' + Math.round(a).toLocaleString('en-IN'); };
    const mon = (m) => { const [y, mo] = m.split('-'); return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(mo) - 1] + ' ' + y; };
    const dt = (d) => { const [y, mo, da] = d.split('-'); return Number(da) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(mo) - 1] + ' ' + y; };
    const out = [];
    const k = kpis[0];
    const s = bridge.find((r) => r.kind === 'start'), e = bridge.find((r) => r.kind === 'end');
    if (s && e) {
      const steps = bridge.filter((r) => r.kind === 'step').sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
      const fall = e.value < s.value;
      const drivers = steps.filter((r) => (fall ? r.value < 0 : r.value > 0)).slice(0, 2);
      const mover = bridge.find((r) => r.kind === 'mover');
      const why = drivers.map((r) => r.label.toLowerCase() + ' (' + f(Math.abs(r.value)) + ')').join(' and ');
      out.push({key: 'trend', topic: 'Sales', tone: fall ? 'bad' : 'ok', text: 'Net sales ' + (fall ? 'fell' : 'rose') + ' from ' + f(s.value) + ' in ' + mon(s.month) + ' to ' + f(e.value) + ' in ' + mon(e.month) + '. Most of the ' + (fall ? 'fall' : 'rise') + ' came from ' + why + (mover ? '; the biggest single mover is ' + mover.label + ' (' + f(mover.value) + ').' : '.')});
    }
    const quiet = health.filter((r) => r.status === 'Quiet');
    if (quiet.length) {
      const v = quiet.reduce((a, r) => a + r.sales, 0), q0 = quiet[0];
      out.push({key: 'quiet', topic: 'Customers', tone: 'bad', text: quiet.length === 1
        ? q0.cust + ', who bought ' + f(q0.sales) + ' this year, has not ordered since ' + dt(q0.last) + '.'
        : quiet.length + ' customers who bought ' + f(v) + ' this year have not ordered for 60 days or more, led by ' + q0.cust + ' (' + f(q0.sales) + ', last order ' + dt(q0.last) + ').'});
    }
    const slip = pricing.reduce((a, r) => a + r.slip, 0);
    if (pricing.length && Math.abs(slip) >= 1e5) {
      const worst = pricing[0];
      out.push({key: 'price', topic: 'Pricing', tone: slip < 0 ? 'bad' : 'ok', text: slip < 0 ? 'Rates on repeat products have slipped: selling at each product\u2019s first-month rate would have brought ' + f(-slip) + ' more, led by ' + worst.product + ' (' + f(-worst.slip) + ').' : 'Rates on repeat products have risen, adding ' + f(slip) + ' against first-month rates.'});
    }
    if (cash.length) {
      const later = cash.reduce((a, r) => a + r.later, 0), by = cash.reduce((a, r) => a + r.dueBy, 0);
      const lastDue = cash.filter((r) => r.later > 0).map((r) => r.month).pop();
      out.push({key: 'cash', topic: 'Cash', tone: 'warn', text: f(by) + ' of invoices fell due by ' + dt(cash[0].asOf) + ' and ' + f(later) + ' more falls due after that' + (lastDue ? ', the last of it in ' + mon(lastDue) : '') + '. The register has no collections, so check this against the receivables ledger.'});
    }
    const top = faults.filter((r) => r.severity !== 'Low').sort((a, b) => b.value - a.value)[0];
    if (top) out.push({key: 'fix', topic: 'Fix first', tone: 'bad', text: top.title + ': ' + top.docs + ' documents worth ' + f(top.value) + '. Suggested owner: ' + top.owner + '.'});
    if (k && k.topSpShare >= 0.5 && !dash.params().sp && !dash.params().cust) out.push({key: 'people', topic: 'Dependence', tone: 'warn', text: k.topSp + ' books ' + Math.round(k.topSpShare * 100) + '% of net sales and the top 5 customers bring ' + Math.round(k.top5Share * 100) + '%, so a few relationships carry the year.'});
    return out;
  },
});


dash.calc('summary', {
  title: 'Headline risk figures',
  description: 'One row: sales from customers with no order for 60+ days, price slippage against first-month rates, amounts due by and after the last invoice date, and that date.',
  inputs: ['health', 'pricing', 'cash'],
  fn: (health, pricing, cash) => {
    const quiet = health.filter((r) => r.status === 'Quiet');
    const sales = health.reduce((s, r) => s + r.sales, 0);
    const laterMonths = cash.filter((r) => r.later > 0).map((r) => r.month);
    return [{
      quietValue: quiet.reduce((s, r) => s + r.sales, 0), quietCount: quiet.length, quietShare: sales ? quiet.reduce((s, r) => s + r.sales, 0) / sales : 0,
      slip: pricing.reduce((s, r) => s + r.slip, 0), slipProducts: pricing.filter((r) => r.slip < 0).length,
      dueBy: cash.reduce((s, r) => s + r.dueBy, 0), dueLater: cash.reduce((s, r) => s + r.later, 0),
      lastDue: laterMonths.length ? laterMonths[laterMonths.length - 1] : '', asOf: health[0] ? health[0].asOf : (cash[0] ? cash[0].asOf : ''),
    }];
  },
});

dash.calc('period', {
  title: 'Period covered',
  description: 'First and last month in the saved register, the date figures are counted to (the last day of the latest month), and the number of lines and documents.',
  inputs: ['base'],
  fn: (base) => {
    const months = [...new Set(base.map((l) => l.month))].sort();
    const last = months[months.length - 1] || '';
    const asOf = last ? new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 0)).toISOString().slice(0, 10) : '';
    return [{first: months[0] || '', last, asOf, months: months.length, lines: base.length, docs: new Set(base.map((l) => l.inv)).size, customers: new Set(base.map((l) => l.cust)).size}];
  },
});
