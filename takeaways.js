// Takeaways and focus: the conclusions view. Every figure here is worked out from the
// same filtered lines as the other views, so it follows the filters. Cards that compare
// months (sales trend, quiet customers, price slippage) use every month and say so
// when a month filter is on.

(function () {
  const F = () => window.pjFmt;
  const inr = (v) => F().inr(v);
  const pct = (v) => { const p = v * 100; return F().pct(v, p > 0 && p < 10 ? 1 : 0); };
  const int = (v) => F().int(v);
  const plural = (n, w, ws) => int(n) + ' ' + (n === 1 ? w : ws || w + 's');
  const short = (s) => (window.pjShort ? window.pjShort(s) : s);
  const mon = (m) => F().monthLong(m).split(' ')[0];
  const monY = (m) => F().monthLong(m);
  const day = (s) => F().day(s);
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const DATED = /state|dispatch|gst|duplicate/;

  // Last day of the quarter after the given month, and the month after it
  const qEnd = (m) => { const y = +m.slice(0, 4), mo = +m.slice(5, 7); return new Date(Date.UTC(y, mo + 3, 0)).toISOString().slice(0, 10); };
  const nextMonth = (m) => { const y = +m.slice(0, 4), mo = +m.slice(5, 7); return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7); };

  dash.calc('vTake', {
    title: 'Takeaways and focus',
    description: 'The verdict for the period, the biggest findings ranked by the value involved, where to focus next quarter and what the register cannot show. Built from the other results for the same filters.',
    inputs: ['lines', 'scope', 'base', 'kpis', 'health', 'pricing', 'vMoneySum', 'faults', 'vRet', 'vRetSum', 'vFreight', 'period'],
    fn: (lines, scope, base, kpis, health, pricing, money, faults, ret, retSum, freight, period) => {
      const p = dash.params();
      const k = kpis[0] || {};
      const per = period[0] || {};
      const cards = [];
      const sales = lines.filter((l) => l.type === 'Sale');
      if (!lines.length) return [{empty: true}];

      // ---- Sales trend: peak month against the latest month (all months) ----
      const mm = new Map(); scope.forEach((l) => mm.set(l.month, (mm.get(l.month) || 0) + l.gross));
      const months = [...new Set(base.map((l) => l.month))].sort(); months.forEach((m) => { if (!mm.has(m)) mm.set(m, 0); });
      let trend = null;
      if (months.length >= 3) {
        const latest = months[months.length - 1];
        const peak = months.slice(0, -1).reduce((a, b) => (mm.get(b) > mm.get(a) ? b : a));
        const pv = mm.get(peak), lv = mm.get(latest);
        if (pv > 0 && lv < pv * 0.9) {
          const byC = (m) => { const r = new Map(); scope.filter((l) => l.month === m).forEach((l) => r.set(l.cust, (r.get(l.cust) || 0) + l.gross)); return r; };
          const a = byC(peak), b = byC(latest);
          let stopped = 0, stoppedN = 0; for (const [c, v] of a) if (!b.has(c) && v > 0) { stopped += v; stoppedN++; }
          const total = [...mm.values()].reduce((s, v) => s + v, 0);
          trend = {peak, latest, pv, lv, fall: pv - lv, stopped, stoppedN, rest: pv - lv - stopped, avg: total / months.length};
          cards.push({
            key: 'trend', topic: 'Sales trend', value: trend.fall, valueNote: 'less net sales in ' + mon(latest) + ' than in ' + mon(peak), allMonths: true,
            title: 'Monthly net sales fell ' + pct(trend.fall / pv) + ' from ' + mon(peak) + ' to ' + mon(latest),
            evidence: 'Net sales were ' + inr(pv) + ' in ' + monY(peak) + ' and ' + inr(lv) + ' in ' + monY(latest) + '. ' +
              (stoppedN ? plural(stoppedN, 'customer') + ' who bought ' + inr(stopped) + ' in ' + mon(peak) + ' bought nothing in ' + mon(latest) + (Math.abs(trend.rest) < 1e5 ? '.' : trend.rest > 0 ? '; the other ' + inr(trend.rest) + ' came from customers who bought less.' : '; other customers bought ' + inr(-trend.rest) + ' more.') : 'The same customers bought less.'),
            why: 'If this is the end of the season, sales should pick up with the next season’s orders. If not, sales are running ' + inr(trend.avg - lv) + ' a month below the ' + months.length + '-month average of ' + inr(trend.avg) + '. The register alone can’t tell which.',
            action: 'Compare ' + mon(peak) + ' to ' + mon(latest) + ' with the same months last year, and show the order book for the coming season.',
            owner: 'Sales head',
            decision: 'Should the next quarter’s target assume sales recover, or plan from ' + mon(latest) + '’s level?',
            view: 'overview', viewLabel: 'Overview',
          });
        }
      }

      // ---- Dependence on one salesperson ----
      if (!p.sp && !p.cust && k.topSpShare >= 0.5 && k.net > 0) {
        const bySp = new Map(); lines.forEach((l) => bySp.set(l.sp, (bySp.get(l.sp) || 0) + l.gross));
        const rk = [...bySp].sort((a, b) => b[1] - a[1]);
        const second = rk[1];
        const topV = rk[0][1];
        cards.push({
          key: 'people', topic: 'Sales team', value: topV, valueNote: 'net sales booked by ' + k.topSp,
          title: k.topSp + ' books ' + pct(k.topSpShare) + ' of net sales',
          evidence: (second ? 'The next salesperson, ' + second[0] + ', books ' + pct(second[1] / k.net) + '. ' : '') + 'The top 5 customers bring ' + pct(k.top5Share) + ' of net sales, led by ' + short(k.topCust) + ' at ' + pct(k.topCustShare) + '.',
          why: 'Most of the order book depends on one person’s relationships. If that person is away or leaves, there is no second contact on most accounts.',
          action: 'Name a second contact for each of the top 20 customers and move some accounts to the rest of the team.',
          owner: 'Sales head',
          decision: 'Who backs up ' + k.topSp + ' on the biggest accounts, and does the team need another senior salesperson?',
          view: 'team', viewLabel: 'Sales team',
        });
      }

      // ---- Money due ----
      const ms = money[0];
      if (ms && ms.billed > 0) {
        const termed = sales.filter((l) => l.termDays != null);
        const long = sum(termed.filter((l) => l.termDays > 90), (l) => l.gross);
        const lastDue = sales.reduce((m, l) => (l.due && l.due > m ? l.due : m), '');
        cards.push({
          key: 'dues', topic: 'Cash', value: ms.dueBy, valueNote: 'billed and due by ' + day(ms.asOf) + ', with no payment record',
          title: inr(ms.dueBy) + ' of billing fell due by ' + day(ms.asOf) + ', and the register can’t show what was paid',
          evidence: 'Another ' + inr(ms.later) + ' falls due after that' + (lastDue ? ', the last in ' + monY(lastDue.slice(0, 7)) : '') + '. Customers get ' + ms.creditDays + ' days of credit on average, weighted by value' + (long > 0 ? ', and ' + inr(long) + ' of sales (' + pct(long / (k.gross || 1)) + ') is on terms longer than 90 days.' : '.'),
          why: 'Three months of credit ties up a large amount of working capital. Any part of the ' + inr(ms.dueBy) + ' that is unpaid is overdue now.',
          action: 'Match the ' + inr(ms.dueBy) + ' against the receivables ledger and list what is overdue by customer.',
          owner: 'Finance',
          decision: 'Should new orders be held at 90 days of credit or less, with exceptions approved by the MD?',
          view: 'money', viewLabel: 'Money due',
        });
      }

      // ---- Tax records ----
      const recLines = lines.filter((l) => DATED.test(l.flags));
      if (recLines.length) {
        const fv = (c) => faults.find((r) => r.code === c);
        const st = fv('state'), dp = fv('dispatch'), gs = fv('gst'), du = fv('duplicate');
        const stCust = new Set(lines.filter((l) => /state/.test(l.flags)).map((l) => l.cust)).size;
        const parts = [];
        if (st) parts.push('The state errors cover ' + inr(st.value) + ' across ' + plural(stCust, 'customer'));
        if (dp) parts.push('the early dispatches cover ' + inr(dp.value));
        let ev = parts.length ? parts.join(', and ') + '.' : '';
        const more = [];
        if (gs) more.push(plural(gs.docs, 'document') + ' (' + inr(gs.value) + ')' + (gs.docs === 1 ? ' uses' : ' use') + ' a GST split that doesn’t fit the state');
        if (du) more.push(plural(du.docs, 'document') + ' (' + inr(du.value) + ')' + (du.docs === 1 ? ' repeats' : ' repeat') + ' the same line, which may mean double billing');
        if (more.length) ev += (ev ? ' Also, ' : '') + more.join(', and ') + '.';
        ev = ev.replace(/^./, (c) => c.toUpperCase());
        const head = st ? plural(st.docs, 'document') + (st.docs === 1 ? ' has' : ' have') + ' a bill-to state that doesn’t match the city' + (dp ? ', and ' + plural(dp.docs, 'invoice') + (dp.docs === 1 ? ' was' : ' were') + ' dispatched before invoicing' : '')
          : dp ? plural(dp.docs, 'invoice') + (dp.docs === 1 ? ' was' : ' were') + ' dispatched before invoicing' : plural(new Set(recLines.map((l) => l.inv)).size, 'document') + ' have GST or billing errors';
        cards.push({
          key: 'records', topic: 'Tax records', value: sum(recLines, (l) => Math.abs(l.gross)), valueNote: 'sales on documents with these errors (counted once)',
          title: head,
          evidence: ev,
          why: 'The state decides the GST charged and where the sale is reported, and the dispatch date should not come before the invoice. A GST audit routinely checks both, and the state errors also distort sales by state in this dashboard.',
          action: [st ? 'Correct the bill-to state on the customer codes' : '', dp ? 'confirm the dispatch dates with logistics' : '', gs ? 'fix the GST split on the documents listed' : '', du ? 'check whether the repeated lines were billed twice' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ', and $1').replace(/^./, (c) => c.toUpperCase()) + '.',
          owner: 'Tax with sales admin and logistics',
          decision: 'Set a date by which the records are fixed, before the next GST return is filed.',
          view: 'quality', viewLabel: 'Data quality', params: {fault: st ? 'state' : dp ? 'dispatch' : gs ? 'gst' : 'duplicate'},
        });
      }

      // ---- Quiet customers (all months) ----
      const quiet = health.filter((r) => r.status === 'Quiet');
      const hSales = sum(health, (r) => r.sales);
      if (quiet.length) {
        const qv = sum(quiet, (r) => r.sales), q0 = quiet[0];
        const top5 = quiet.slice(0, 5).map((r) => short(r.cust)).join(', ');
        cards.push({
          key: 'quiet', topic: 'Customers', value: qv, valueNote: 'bought by customers with no order for 60+ days', allMonths: true,
          title: quiet.length === 1 ? short(q0.cust) + ' hasn’t ordered for ' + q0.quiet + ' days' : plural(quiet.length, 'customer') + ' who bought ' + pct(qv / (hSales || 1)) + ' of sales haven’t ordered for 60 days or more',
          evidence: (quiet.length === 1 ? short(q0.cust) + ' bought ' + inr(q0.sales) + '; the last order was on ' + day(q0.last) + '.' : 'Together they bought ' + inr(qv) + '. The biggest is ' + short(q0.cust) + ' (' + inr(q0.sales) + ', last order ' + day(q0.last) + '). The top five are ' + top5 + '.') + (q0.returns > 0 ? ' ' + short(q0.cust) + ' also returned ' + inr(q0.returns) + '.' : ''),
          why: 'These are customers who already buy from the company. Finding out why they stopped is cheaper than finding new ones, and the reason may be price, quality or a competitor.',
          action: quiet.length === 1 ? 'Call ' + short(q0.cust) + ' this month, find out why orders stopped, and agree a next order or a reason to let the account go.' : 'Call the biggest quiet customers this month, record why they stopped, and agree a next order or a reason to let them go.',
          owner: 'Sales head',
          decision: 'How much price or credit flexibility can the team offer to win them back?',
          view: 'customers', viewLabel: 'Customers',
        });
      }

      // ---- Late orders ----
      const ord = faults.find((r) => r.code === 'order');
      if (ord) {
        cards.push({
          key: 'orders', topic: 'Service', value: ord.value, valueNote: 'invoiced more than 60 days after the order',
          title: plural(ord.docs, 'invoice') + ' were raised more than 60 days after the order',
          evidence: plural(ord.lines, 'line') + ' worth ' + inr(ord.value) + ' waited over two months between the sales order and the invoice.',
          why: 'In a seasonal business a late supply can miss the spraying window, and the customer may buy elsewhere next time.',
          action: 'Review every open order older than 30 days each week and find what held these back: stock, credit or approvals.',
          owner: 'Sales operations with logistics',
          decision: 'Set a target for days from order to invoice and review it monthly.',
          view: 'orders', viewLabel: 'Orders & dispatch',
        });
      }

      // ---- Returns ----
      const rs = retSum[0];
      if (rs && rs.value > 0) {
        const by = (key) => { const m = new Map(); ret.forEach((r) => m.set(key(r), (m.get(key(r)) || 0) + r.value)); return [...m].sort((a, b) => b[1] - a[1]); };
        const prods = by((r) => r.prod), custs = by((r) => r.cust);
        const pname = (n) => (n.length <= 40 ? n : short(n));
        const top5c = custs.slice(0, 5).reduce((s, x) => s + x[1], 0);
        cards.push({
          key: 'returns', topic: 'Returns', value: rs.value, valueNote: 'returned on ' + plural(rs.notes, 'credit note'),
          title: 'Returns were ' + inr(rs.value) + ', ' + pct(rs.pct) + ' of sales',
          evidence: pname(prods[0][0]) + ' alone is ' + inr(prods[0][1]) + ' (' + pct(prods[0][1] / rs.value) + ' of returns). ' + (custs.length > 5 ? 'Five customers account for ' + pct(top5c / rs.value) + ', led by ' + short(custs[0][0]) + '.' : short(custs[0][0]) + ' returned the most, ' + inr(custs[0][1]) + '.'),
          why: 'Each return reverses a sale and often a freight cost. The register doesn’t record why goods came back, so the cause can’t be fixed.',
          action: 'Record a reason on every credit note, starting with ' + pname(prods[0][0]) + ', and check the lots that came back.',
          owner: 'Quality with sales',
          decision: 'Require a reason and an approval before a credit note above a set amount is raised.',
          view: 'returns', viewLabel: 'Returns',
        });
      }

      // ---- Price slippage (all months) ----
      const slipNeg = pricing.filter((r) => r.slip < 0);
      const slip = -sum(pricing, (r) => r.slip);
      const gained = sum(pricing.filter((r) => r.slip > 0), (r) => r.slip);
      if (slip >= 1e5) {
        const top3 = slipNeg.slice(0, 3).map((r) => short(r.product) + ' (' + inr(-r.slip) + ')').join(', ');
        cards.push({
          key: 'price', topic: 'Pricing', value: slip, valueNote: 'less than at each product’s first-month rate', allMonths: true,
          title: 'Selling rates slipped on ' + plural(slipNeg.length, 'repeat product'),
          evidence: 'Selling every later order at each product’s first-month rate would have brought ' + inr(slip) + ' more' + (gained >= 1e5 ? ', after counting ' + inr(gained) + ' gained on products whose rate rose' : '') + '. The biggest gaps are ' + top3 + '.',
          why: 'A lower rate on the same product comes straight off the margin, and once a customer gets a lower rate it is hard to raise again.',
          action: 'Set a floor rate for the main products and require approval for anything below it.',
          owner: 'Sales head with finance',
          decision: 'Approve floor rates for the top products and decide who may sell below them.',
          view: 'products', viewLabel: 'Products & prices',
        });
      }

      cards.sort((a, b) => b.value - a.value);
      cards.forEach((c, i) => { c.rank = i + 1; });
      const card = (key) => cards.find((c) => c.key === key);

      // ---- Headline ----
      const periodTxt = p.month ? monY(p.month) : (per.first && per.last ? (per.first.slice(0, 4) === per.last.slice(0, 4) ? mon(per.first) : monY(per.first)) + ' to ' + monY(per.last) : '');
      const hl = [];
      hl.push('Net sales for ' + periodTxt + ' were ' + inr(k.net) + ' from ' + plural(k.customers, 'customer') + (trend && !p.month ? ', but monthly sales peaked in ' + mon(trend.peak) + ' at ' + inr(trend.pv) + ' and were ' + inr(trend.lv) + ' by ' + mon(trend.latest) + '.' : '.'));
      const s2 = [];
      if (card('people')) s2.push(k.topSp + ' books ' + pct(k.topSpShare) + ' of sales');
      if (quiet.length > 1) s2.push(plural(quiet.length, 'customer') + ' worth ' + inr(sum(quiet, (r) => r.sales)) + ' have stopped ordering');
      if (s2.length) hl.push(s2.join(' and ') + (s2.length === 2 ? ', so the order book rests on a few relationships.' : '.'));
      const s3 = [];
      if (card('dues')) s3.push(inr(ms.dueBy) + ' of billing has fallen due with no payment record here');
      if (card('records')) s3.push(inr(card('records').value) + ' of sales sits on documents with tax record errors');
      if (s3.length) hl.push(s3.join(', and ') + '.');

      // ---- Where to focus next quarter ----
      const latestM = per.last || '';
      const focus = [];
      const qe = latestM ? day(qEnd(latestM)) : 'the end of next quarter';
      if (card('quiet') || card('people') || card('trend')) {
        const bits = [];
        if (card('quiet')) bits.push(quiet.length === 1 ? 'win back ' + short(quiet[0].cust) : 'win back the ' + plural(quiet.length, 'quiet customer') + ', starting with ' + short(quiet[0].cust));
        if (card('people')) bits.push('give the top 20 customers a second contact besides ' + k.topSp);
        if (card('trend')) bits.push('confirm the order book for the coming season');
        focus.push({title: 'Protect the order book', text: (bits.length > 1 ? bits.slice(0, -1).join(', ') + (bits.length > 2 ? ',' : '') + ' and ' + bits[bits.length - 1] : bits[0]).replace(/^./, (c) => c.toUpperCase()) + '.', owner: 'Sales head',
          measure: card('quiet') ? 'Quiet customers who order again by ' + qe + ', out of ' + int(quiet.length) : 'Net sales each month against the same month last year'});
      }
      if (card('dues')) focus.push({title: 'Confirm the cash position', text: 'Match the ' + inr(ms.dueBy) + ' that fell due by ' + day(ms.asOf) + ' against the ledger and collect what is unpaid before another ' + inr(ms.later) + ' falls due.', owner: 'Finance', measure: 'Overdue amount by customer, reviewed every month'});
      if (card('records')) { const st = faults.find((r) => r.code === 'state'), dp = faults.find((r) => r.code === 'dispatch'); focus.push({title: 'Fix the tax records', text: 'Correct ' + [st ? 'the state on ' + plural(st.docs, 'document') : '', dp ? 'the dispatch dates on ' + plural(dp.docs, 'invoice') : ''].filter(Boolean).join(' and ') + ' before the next GST return, and stop new ones at billing.', owner: 'Tax with sales admin', measure: 'New invoices with a state or dispatch-date error from ' + (latestM ? monY(nextMonth(latestM)) : 'next month') + ', target zero'}); }
      const extra = [
        ['price', {title: 'Hold prices', text: 'Set floor rates on the products that slipped most and approve anything below them.', owner: 'Sales head', measure: 'Average rate per product against its floor, each month'}],
        ['returns', {title: 'Cut returns', text: 'Record a reason on every credit note and fix the cause on the most returned product.', owner: 'Quality', measure: 'Returns as a share of sales, each month'}],
        ['orders', {title: 'Ship orders faster', text: 'Clear orders waiting more than 30 days and find what holds them back.', owner: 'Sales operations', measure: 'Days from order to invoice, each month'}],
      ];
      for (const [key, f] of extra) if (focus.length < 3 && card(key)) focus.push(f);

      // ---- What the register can't tell us ----
      const fr = freight.find((r) => r.terms.startsWith('Company'));
      const limits = [
        ['Payments', 'The register has no collections, so amounts due are not overdue amounts. They need checking against the receivables ledger.'],
        ['Time', 'Only ' + plural(per.months || 0, 'month') + ' (' + (per.first ? (per.first.slice(0, 4) === per.last.slice(0, 4) ? mon(per.first) : monY(per.first)) + ' to ' + monY(per.last) : '') + ') are saved, so there is no comparison with last year and a seasonal dip can’t be told apart from lost business.'],
        ['Costs', 'There is no cost, margin or freight cost. ' + (fr && fr.value > 0 ? 'The company pays the freight on ' + pct(fr.share) + ' of sales (' + inr(fr.value) + '), so ' : 'So ') + 'profit by customer, product or state can’t be judged.'],
        ['Targets', 'There is no budget or target, so the figures can’t say whether the period is on plan.'],
        ['Owners', 'The owners named here are suggestions based on the usual role for each job. The MD’s team should confirm them.'],
      ];

      const scopeBits = [];
      if (p.month) scopeBits.push(monY(p.month)); if (p.sp) scopeBits.push(p.sp); if (p.cat) scopeBits.push(p.cat); if (p.st) scopeBits.push(p.st); if (p.cust) scopeBits.push(short(p.cust));
      return [{empty: false, headline: hl, cards, focus: focus.slice(0, 3), limits, scope: scopeBits, monthFilter: !!p.month, period: periodTxt, lines: lines.length}];
    },
  });

  // ---------- Drawing ----------
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([a, v]) => { if (v != null && v !== false) e.setAttribute(a, v === true ? '' : v); });
    kids.flat().forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  };

  dash.draw('vtake', (el) => {
    const d = pjStatus(el, 'vTake'); if (!d) return;
    const t = d[0];
    el.replaceChildren();
    if (!t || t.empty) { el.append(h('p', {class: 'intro'}, 'No sales match these filters.')); return; }

    el.append(h('p', {class: 'intro'}, t.scope.length
      ? 'These takeaways are for ' + t.scope.join(', ') + ' only. Reset the filters to see the whole business.' + (t.monthFilter ? ' Cards marked “all months” compare months, so they ignore the month filter.' : '')
      : 'The conclusions from every view, ranked by the value involved. Each figure follows the filters, and each card opens the view behind it.'));

    el.append(h('section', {class: 'card tk-verdict'}, h('p', {class: 'kick'}, t.scope.length ? 'In brief, for these filters' : 'The period in brief'), h('p', {class: 'tk-hl'}, t.headline.join(' '))));

    const list = h('div', {class: 'tk-list'});
    t.cards.forEach((c) => {
      const ev = h('button', {class: 'btn2 tk-go', type: 'button', 'data-v': c.view, 'data-fault': c.params && c.params.fault}, 'See the evidence in ' + c.viewLabel);
      list.append(h('article', {class: 'card tk'},
        h('div', {class: 'tk-head'},
          h('span', {class: 'tk-n', 'aria-hidden': 'true'}, String(c.rank)),
          h('div', {class: 'tk-tt'}, h('p', {class: 'kick'}, c.topic + (c.allMonths && t.monthFilter ? ' · all months' : '')), h('h3', {class: 'tk-t'}, c.title)),
          h('div', {class: 'tk-v'}, h('b', {title: '₹' + Math.round(c.value).toLocaleString('en-IN')}, inr(c.value)), h('span', null, c.valueNote))),
        h('p', {class: 'tk-ev'}, c.evidence),
        h('dl', {class: 'tk-g'},
          h('div', null, h('dt', null, 'Why it matters'), h('dd', null, c.why)),
          h('div', null, h('dt', null, 'Recommended action'), h('dd', null, c.action)),
          h('div', null, h('dt', null, 'Suggested owner'), h('dd', null, c.owner)),
          h('div', {class: 'tk-dec'}, h('dt', null, 'Decision for the MD'), h('dd', null, c.decision))),
        h('div', {class: 'tk-foot'}, ev)));
    });
    el.append(h('h2', {class: 'tk-sec'}, 'What the register shows, biggest first'), list);

    if (t.focus.length) {
      el.append(h('h2', {class: 'tk-sec'}, 'Where to focus next quarter'));
      el.append(h('div', {class: 'tk-focus'}, t.focus.map((f, i) => h('section', {class: 'card tk-f'},
        h('p', {class: 'kick'}, 'Priority ' + (i + 1)), h('h3', {class: 'tk-t'}, f.title), h('p', null, f.text),
        h('dl', {class: 'tk-g1'}, h('div', null, h('dt', null, 'Owner'), h('dd', null, f.owner)), h('div', null, h('dt', null, 'How to track it'), h('dd', null, f.measure)))))));
    }

    el.append(h('h2', {class: 'tk-sec'}, 'What the data can’t tell us'));
    el.append(h('section', {class: 'card tk-lim'}, h('ul', null, t.limits.map(([a, b]) => h('li', null, h('b', null, a + ': '), b)))));
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('.tk-go'); if (!b) return;
    if (b.dataset.fault) dash.setParams({fault: b.dataset.fault});
    window.pjView(b.dataset.v);
  });
})();
