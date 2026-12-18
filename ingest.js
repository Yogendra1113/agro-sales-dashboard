// Reads an uploaded register (xlsx, csv or tsv), matches its columns,
// checks every row and returns clean rows plus a list of problems.
(function (root) {
  const COLS = [
    ['Entry Type', 'text', true, ['type', 'entrytype', 'transactiontype']],
    ['Customer Code', 'text', false, ['custcode', 'customerid']],
    ['Customer Name', 'text', true, ['customer', 'custname', 'partyname']],
    ['Invoice No', 'text', true, ['invoicenumber', 'invno', 'billno', 'documentno']],
    ['Invoice Date', 'date', true, ['invdate', 'billdate', 'documentdate']],
    ['Product code', 'text', false, ['itemcode', 'productcode', 'prodcode']],
    ['Product Desc', 'text', true, ['product', 'productdescription', 'itemname', 'itemdesc', 'productname']],
    ['Product Grp', 'text', false, ['productgroup', 'itemgroup']],
    ['Quantity', 'num', true, ['qty']],
    ['GST %', 'num', false, ['gst', 'gstrate', 'gstpercent']],
    ['Due Date', 'date', false, ['duedt']],
    ['Salesperson Name', 'text', false, ['salesperson', 'salesman', 'salespersonname']],
    ['UOM', 'text', false, ['unit', 'unitofmeasure']],
    ['Unit price', 'num', false, ['rate', 'unitrate', 'price']],
    ['Despacth Date', 'date', false, ['despatchdate', 'dispatchdate', 'despdate']],
    ['Bill to Cust City', 'text', false, ['city', 'billtocity', 'customercity']],
    ['Bill to Cust State', 'text', false, ['state', 'billtostate', 'customerstate']],
    ['Lot No.', 'text', false, ['lotno', 'lot', 'lotnumber', 'batchno']],
    ['Mfg Date', 'date', false, ['manufacturingdate', 'mfgdt']],
    ['Exp Date', 'date', false, ['expirydate', 'expdt']],
    ['Item Category name', 'text', false, ['itemcategory', 'category', 'itemcategoryname']],
    ['Order Date', 'date', false, ['orderdt', 'sodate']],
    ['Payments Terms', 'text', false, ['paymentterms', 'paymentsterms', 'terms']],
    ['Gross Sales', 'num', true, ['grosssale', 'grossamount', 'grossvalue']],
    ['Amount To custs', 'num', false, ['amounttocust', 'amounttocustomer', 'amounttocustomers', 'invoiceamount']],
    ['Brand Name', 'text', false, ['brand', 'brandname']],
    ['MRP Price', 'num', false, ['mrp', 'mrpprice', 'mrprate']],
    ['Freight Payment terms', 'text', false, ['freight', 'freightterms', 'freightpaymentterms', 'freightpayment']],
    ['Order No', 'text', false, ['orderno', 'ordernumber', 'sono', 'salesorderno']],
    ['Despatch No', 'text', false, ['despatchno', 'dispatchno', 'despno', 'challanno']],
  ];
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const NAMES = COLS.map((c) => c[0]);
  const MON = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12};
  const pad = (n) => String(n).padStart(2, '0');
  function ymd(y, m, d) {
    if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  function toDate(v) {
    if (v == null || v === '') return {v: null};
    if (typeof v === 'object' && v.date) return {v: v.date};
    if (typeof v === 'number') return v > 20000 && v < 80000 ? {v: PJxlsx.serialToISO(v)} : {bad: true};
    const s = String(v).trim();
    let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return {v: ymd(+m[1], +m[2], +m[3]), bad: !ymd(+m[1], +m[2], +m[3])};
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s))) { const r = ymd(+m[3], +m[2], +m[1]); return r ? {v: r} : {bad: true}; }
    if ((m = /^(\d{1,2})[- /]([A-Za-z]{3,4})[a-z]*[- /,]+(\d{2,4})$/.exec(s)) && MON[m[2].toLowerCase()]) { const r = ymd(+m[3], MON[m[2].toLowerCase()], +m[1]); return r ? {v: r} : {bad: true}; }
    if (/^\d+(\.\d+)?$/.test(s)) { const n = Number(s); if (n > 20000 && n < 80000) return {v: PJxlsx.serialToISO(n)}; }
    return {bad: true};
  }
  function toNum(v) {
    if (v == null || v === '') return {v: null};
    if (typeof v === 'number') return {v};
    if (typeof v === 'object') return {bad: true};
    let s = String(v).trim().replace(/[₹,\s]/g, '').replace(/^Rs\.?/i, '');
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (s === '' || s === '-') return {v: null};
    const n = Number(s);
    return isNaN(n) ? {bad: true} : {v: neg ? -n : n};
  }
  function parseCSV(text) {
    const lines = text.split(/\r?\n/);
    const headIdx = lines.findIndex((l) => /invoice\s*no/i.test(l) && /entry\s*type/i.test(l));
    const sample = headIdx >= 0 ? lines[headIdx] : lines[0] || '';
    const counts = [',', ';', '\t'].map((d) => [d, sample.split(d).length]);
    const delim = counts.sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = '', q = false, rn = 1, start = 1;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else { cell += ch; if (ch === '\n') rn++; }
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push({rn: start, cells: row}); row = []; cell = ''; rn++; start = rn;
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push({rn: start, cells: row}); }
    return [{name: '', rows}];
  }
  function findHeader(rows) {
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const cells = rows[i].cells.map((c) => (c == null ? '' : String(typeof c === 'object' ? '' : c)));
      const map = matchColumns(cells);
      if (map.found['Invoice No'] != null && map.found['Entry Type'] != null && Object.keys(map.found).length >= 5) return {i, ...map};
    }
    return null;
  }
  function matchColumns(cells) {
    const found = {};
    cells.forEach((c, idx) => {
      const n = norm(c); if (!n) return;
      const col = COLS.find(([name, , , al]) => norm(name) === n || al.includes(n));
      if (col && found[col[0]] == null) found[col[0]] = idx;
    });
    return {found};
  }
  const cellText = (v) => (v == null ? '' : typeof v === 'object' ? (v.date || '') : String(v));
  function check(sheets) {
    let sheet = null, head = null;
    for (const s of sheets) { const h = findHeader(s.rows); if (h) { sheet = s; head = h; break; } }
    if (!head) return {fatal: 'No header row was found. The file needs a row of column names that includes "Invoice No" and "Entry Type".'};
    const missingReq = COLS.filter((c) => c[2] && head.found[c[0]] == null).map((c) => c[0]);
    if (missingReq.length) return {fatal: 'These columns are missing, so the file can’t be used: ' + missingReq.join(', ') + '.'};
    const missingOpt = COLS.filter((c) => !c[2] && head.found[c[0]] == null).map((c) => c[0]);
    const out = [], problems = [];
    let blank = 0, notes = 0, truncated = false, dayFirst = false;
    for (const r of sheet.rows.slice(head.i + 1)) {
      const raw = r.cells;
      const txt = raw.map(cellText).join('').trim();
      if (!txt) { blank++; continue; }
      if (/truncated at/i.test(txt)) { truncated = true; continue; }
      const get = (name) => (head.found[name] == null ? null : raw[head.found[name]]);
      const et = cellText(get('Entry Type')).trim(), inv = cellText(get('Invoice No')).trim();
      if (!et && !inv) { notes++; continue; }
      const why = [];
      const rec = {};
      for (const [name, kind, req] of COLS) {
        const v = get(name);
        if (kind === 'text') { const s = cellText(v).trim(); rec[name] = s || null; if (req && !s) why.push(name + ' is empty'); }
        else if (kind === 'num') { const x = toNum(v); if (x.bad) { if (req) why.push(name + ' “' + cellText(v) + '” is not a number'); rec[name] = null; } else { rec[name] = x.v; if (req && x.v == null) why.push(name + ' is empty'); } }
        else { const x = toDate(v); if (x.bad) { if (req) why.push(name + ' “' + cellText(v) + '” is not a date'); rec[name] = null; } else { rec[name] = x.v; if (req && !x.v) why.push(name + ' is empty'); }
          if (typeof v === 'string' && /^(\d{1,2})[-/.](\d{1,2})[-/.]/.test(v.trim())) { const m = /^(\d{1,2})[-/.](\d{1,2})/.exec(v.trim()); if (+m[1] <= 12 && +m[2] <= 12) dayFirst = true; } }
      }
      const e = norm(et);
      if (/return/.test(e)) rec['Entry Type'] = 'Sale Return';
      else if (e === 'sale' || e === 'sales') rec['Entry Type'] = 'Sale';
      else if (et) why.push('Entry Type “' + et + '” is not Sale or Sale Return');
      const d = rec['Invoice Date'];
      if (d && (d < '2015-01-01' || d > new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10))) why.push('Invoice Date ' + d + ' is outside the expected range');
      if (why.length) problems.push({row: r.rn, invoice: inv, customer: cellText(get('Customer Name')).trim(), reason: why.join('; ')});
      else out.push(rec);
    }
    return {rows: out, problems, blank, notes, truncated, dayFirst, missingOpt, sheet: sheet.name};
  }
  async function read(file) {
    const name = file.name || '';
    if (/\.xls$/i.test(name)) return {fatal: 'Old .xls files can’t be read here. Save it as .xlsx or .csv and upload that.'};
    if (/\.xlsx$|\.xlsm$/i.test(name)) {
      if (typeof DecompressionStream === 'undefined') return {fatal: 'This browser can’t open .xlsx files. Save the sheet as .csv and upload that, or use a current version of Chrome, Edge, Safari or Firefox.'};
      return check(await PJxlsx.readXlsx(await file.arrayBuffer()));
    }
    if (/\.(csv|tsv|txt)$/i.test(name) || /text|csv/.test(file.type)) return check(parseCSV(await file.text()));
    return {fatal: 'Upload an Excel workbook (.xlsx) or a .csv file.'};
  }
  root.PJingest = {read, check, parseCSV, COLS: NAMES, REQUIRED: COLS.filter((c) => c[2]).map((c) => c[0])};
})(window);
