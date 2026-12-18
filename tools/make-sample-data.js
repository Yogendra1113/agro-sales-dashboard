#!/usr/bin/env node
// Builds the made-up sample sales register that the dashboard opens with.
// Every company, person, brand, invoice and amount here is invented.
// Run from the project folder:  node tools/make-sample-data.js
// Writes sample-data.js (loaded by index.html), cityref.js and data/sample-sales-register.csv.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// ---------- seeded random numbers, so the sample is the same every run ----------
let seed = 20240401;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + rnd() * (b - a);
const int = (a, b) => Math.floor(between(a, b + 1));
const chance = (p) => rnd() < p;
const weighted = (items, w) => { const t = w.reduce((s, x) => s + x, 0); let r = rnd() * t; for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; };
const poisson = (l) => { let L = Math.exp(-l), k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1; };
const round2 = (v) => Math.round(v * 100) / 100;

// ---------- calendar: one financial year, April 2024 to March 2025 ----------
const MONTHS = ['2024-04', '2024-05', '2024-06', '2024-07', '2024-08', '2024-09', '2024-10', '2024-11', '2024-12', '2025-01', '2025-02', '2025-03'];
const SEASON = [0.75, 1.0, 1.35, 1.5, 1.25, 0.95, 0.9, 1.05, 1.0, 0.8, 0.7, 0.75]; // kharif peak in summer, a smaller rabi bump
const daysIn = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
const D = (s) => Date.parse(s + 'T00:00:00Z') / 86400000;
const S = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
const HOME = 'Haryana'; // the company's own state: bills here use 9% CGST + 9% SGST, others 18% IGST

// ---------- places ----------
const PLACES = {
  'Gujarat': ['Ahmedabad', 'Vadodara', 'Ankleshwar', 'Rajkot', 'Surat', 'Bharuch', 'Vapi'],
  'Maharashtra': ['Pune', 'Nashik', 'Aurangabad', 'Nagpur', 'Jalgaon', 'Mumbai', 'Akola'],
  'Haryana': ['Karnal', 'Hisar', 'Sonipat', 'Panipat', 'Ambala', 'Kurukshetra', 'Sirsa'],
  'Uttar Pradesh': ['Lucknow', 'Kanpur', 'Agra', 'Meerut', 'Ghaziabad', 'Bareilly', 'Varanasi'],
  'Telangana': ['Hyderabad', 'Warangal', 'Karimnagar', 'Nizamabad'],
  'Punjab': ['Ludhiana', 'Bathinda', 'Amritsar', 'Jalandhar', 'Moga'],
  'Andhra Pradesh': ['Vijayawada', 'Guntur', 'Kurnool', 'Ongole'],
  'Rajasthan': ['Jaipur', 'Kota', 'Sri Ganganagar', 'Bikaner'],
  'Madhya Pradesh': ['Indore', 'Bhopal', 'Ujjain', 'Jabalpur'],
  'Jammu And Kashmir': ['Jammu', 'Kathua', 'Samba'],
  'Delhi': ['New Delhi', 'Delhi'],
  'Karnataka': ['Bengaluru', 'Belagavi', 'Davanagere', 'Hubballi'],
  'Tamil Nadu': ['Coimbatore', 'Chennai', 'Madurai'],
  'Bihar': ['Patna', 'Muzaffarpur'],
  'West Bengal': ['Kolkata', 'Siliguri'],
};
const STATE_W = {'Gujarat': 20, 'Maharashtra': 14, 'Haryana': 12, 'Uttar Pradesh': 10, 'Telangana': 8, 'Punjab': 7, 'Andhra Pradesh': 6, 'Rajasthan': 5, 'Madhya Pradesh': 5, 'Jammu And Kashmir': 3, 'Delhi': 3, 'Karnataka': 3, 'Tamil Nadu': 2, 'Bihar': 1.5, 'West Bengal': 1.5};

// ---------- sales team (invented) ----------
const TEAM = {
  north: 'Rohit Mehra', // Haryana, Punjab, Delhi, Jammu And Kashmir, Rajasthan
  west: 'Kavita Deshmukh', // Maharashtra, Madhya Pradesh
  gujarat: 'Harsh Vyas', // Gujarat
  south: 'Srinivas Reddy', // Telangana, Andhra Pradesh, Karnataka, Tamil Nadu
  east: 'Amit Tiwari', // Uttar Pradesh, Bihar, West Bengal
  key: 'Neha Kapoor', // national key accounts
};
const REGION = {'Haryana': 'north', 'Punjab': 'north', 'Delhi': 'north', 'Jammu And Kashmir': 'north', 'Rajasthan': 'north', 'Maharashtra': 'west', 'Madhya Pradesh': 'west', 'Gujarat': 'gujarat', 'Telangana': 'south', 'Andhra Pradesh': 'south', 'Karnataka': 'south', 'Tamil Nadu': 'south', 'Uttar Pradesh': 'east', 'Bihar': 'east', 'West Bengal': 'east'};

// ---------- products (common crop-protection actives; brand names are invented) ----------
// [group, form, uom, rate per KG/LTR, packs: [[pack text, brand or null, MRP per pack or 0]]]
const TECH = [
  ['Technical Pyriproxyfen', 1780], ['Technical Carbendazim', 430], ['Technical Fipronil', 2650], ['Technical Cartap Hydrochloride', 920],
  ['Technical Acetamiprid', 1120], ['Technical Imidacloprid', 1310], ['Technical Thiamethoxam', 1540], ['Technical Pretilachlor', 730],
  ['Technical Hexaconazole', 960], ['Technical Emamectin Benzoate', 4100], ['Technical Atrazine', 390], ['Technical Tebuconazole', 1450],
];
const FORMS = [
  ['Pyriproxyfen 10% EC', 'Liquid', 'LTR', 330, [['1x200 Ltr', null, 0], ['20x500 ML', 'Larvona', 360]]],
  ['Imidacloprid 17.8% SL', 'Liquid', 'LTR', 520, [['1x200 Ltr', null, 0], ['40x250 ML', 'Imidrix', 210]]],
  ['Hexaconazole 5% SC', 'Liquid', 'LTR', 240, [['10x1 Ltr', 'Hexavio', 520]]],
  ['Pretilachlor 50% EC', 'Liquid', 'LTR', 410, [['1x200 Ltr', null, 0], ['10x1 Ltr', 'Pretilon', 830]]],
  ['Mesotrione 2.27% + Atrazine 22.7% SC', 'Liquid', 'LTR', 650, [['10x700 ML', 'Maizora', 1450]]],
  ['Lambda Cyhalothrin 5% EC', 'Liquid', 'LTR', 380, [['20x500 ML', 'Lambdavo', 420], ['1x200 Ltr', null, 0]]],
  ['Profenofos 40% + Cypermethrin 4% EC', 'Liquid', 'LTR', 560, [['10x1 Ltr', 'Profenix', 1180]]],
  ['Glyphosate 41% SL', 'Liquid', 'LTR', 290, [['1x200 Ltr', null, 0], ['10x1 Ltr', 'Glyvanta', 640]]],
  ['Thiamethoxam 25% WG', 'WDG', 'KGS', 1650, [['40x100 Gms', 'Thiamora', 390], ['1x25 Kgs', null, 0]]],
  ['Emamectin Benzoate 5% SG', 'WDG', 'KGS', 690, [['40x100 Gms', 'Emavio', 160], ['1x25 Kgs', null, 0]]],
  ['Sulfosulfuron 75% WG', 'WDG', 'KGS', 2900, [['100x13.5 Gms', 'Sulfora', 95]]],
  ['Metsulfuron Methyl 20% WG', 'WDG', 'KGS', 2450, [['100x8 Gms', 'Metsulix', 45]]],
  ['Fipronil 0.3% GR', 'GR', 'KGS', 72, [['5x5 Kgs', 'Fiprova', 820], ['1x25 Kgs', null, 0]]],
  ['Cartap Hydrochloride 4% GR', 'GR', 'KGS', 66, [['5x5 Kgs', 'Cartagro', 760]]],
  ['Chlorantraniliprole 0.4% GR', 'GR', 'KGS', 118, [['5x5 Kgs', 'Chlorava', 1290]]],
  ['Carbendazim 12% + Mancozeb 63% WP', 'Powder', 'KGS', 265, [['1x25 Kgs', null, 0], ['20x500 Gms', 'Carbozen', 300]]],
  ['Mancozeb 75% WP', 'Powder', 'KGS', 245, [['1x25 Kgs', null, 0], ['10x1 Kgs', 'Mancova', 540]]],
  ['Sulphur 80% WDG', 'WDG', 'KGS', 92, [['1x25 Kgs', null, 0], ['10x3 Kgs', 'Sulvita', 610]]],
  ['Cartap Hydrochloride 50% SP', 'Powder', 'KGS', 560, [['40x200 Gms', 'Cartino', 260]]],
];
const PRODUCTS = [];
TECH.forEach(([grp, rate], i) => PRODUCTS.push({code: 'T-' + String(101 + i).padStart(4, '0'), desc: grp, grp, cat: 'Raw Material', uom: 'KGS', rate, brand: null, mrp: 0, tech: true, qty: [100, 1800]}));
let fc = 2001;
FORMS.forEach(([grp, cat, uom, rate, packs]) => packs.forEach(([pack, brand, mrp]) => {
  const retail = !!brand;
  PRODUCTS.push({code: 'F-' + fc++, desc: grp + ' ' + pack + (brand ? ' (' + brand + ')' : ''), grp, cat, uom, rate: rate * (retail ? 1.22 : 1), brand, mrp, tech: false, qty: retail ? [150, 3000] : [600, 7000]});
}));
// two products carried for resale, billed by the unit
PRODUCTS.push({code: 'X-0901', desc: 'Knapsack Sprayer 16 Ltr', grp: 'Sprayers', cat: 'Trading', uom: 'UNITS', rate: 1450, brand: null, mrp: 0, tech: false, qty: [20, 120]});

// ---------- customers (invented) ----------
const A = ['Kisan', 'Harit', 'Bharat', 'Prakriti', 'Annapurna', 'Shakti', 'Vasundhara', 'Krishi', 'Green Valley', 'Sunrise', 'Dhanlaxmi', 'Godavari', 'Narmada', 'Sahyadri', 'Kaveri', 'Himgiri', 'Satpura', 'Navjeevan', 'Suraksha', 'Uttam', 'Samruddhi', 'Pragati', 'Jai Kisan', 'Hariyali', 'Shubh Labh', 'Bhoomi', 'Amrit', 'Kalpavriksh', 'Neelkanth', 'Triveni', 'Sona', 'Agrawal', 'Patel', 'Reddy', 'Sharma', 'Gill', 'Chaudhary', 'Shinde', 'Desai', 'Rao'];
const B = ['Agro Sciences', 'Crop Care', 'Agritech', 'Agrochem', 'Agri Inputs', 'Crop Solutions', 'Farm Services', 'Agro Industries', 'Pesticides', 'Bio Sciences', 'Agro Traders', 'Krishi Kendra'];
const C = ['Pvt. Ltd.', 'Ltd.', 'LLP', 'Private Limited', '& Co.', 'Enterprises'];
const used = new Set();
const custName = () => { for (;;) { const n = pick(A) + ' ' + pick(B) + ' ' + pick(C); if (!used.has(n)) { used.add(n); return n; } } };
const STATES = Object.keys(STATE_W);
const TERMS = [['90D', 64], ['120D', 8], ['60D', 7], ['ADV-100%', 5], ['120D MOR', 4], ['75D', 4], ['45D', 4], ['30D', 4]];
const N = 96;
const customers = [];
for (let i = 0; i < N; i++) {
  const st = weighted(STATES, STATES.map((s) => STATE_W[s]));
  const size = Math.exp(between(0, 1) ** 2.2 * 6.2) * (i < 6 ? 6 : 1); // a few very large buyers, many small ones
  const techBuyer = size > 60 || chance(0.25);
  const basket = [];
  const pool = PRODUCTS.filter((p) => (techBuyer ? true : !p.tech) && p.cat !== 'Trading');
  const nb = int(2, techBuyer ? 7 : 6);
  while (basket.length < nb) { const p = techBuyer && basket.length < 3 && chance(0.7) ? pick(PRODUCTS.filter((x) => x.tech)) : pick(pool); if (!basket.includes(p)) basket.push(p); }
  if (chance(0.05)) basket.push(PRODUCTS[PRODUCTS.length - 1]);
  const r = rnd();
  customers.push({
    name: custName(), code: 'CUST/' + String(1001 + i), state: st, city: pick(PLACES[st]),
    sp: i < 6 ? TEAM.key : TEAM[REGION[st]], size, basket, terms: weighted(TERMS.map((t) => t[0]), TERMS.map((t) => t[1])),
    disc: between(-0.06, 0.04), freq: Math.min(4, 0.35 + Math.log1p(size) * 0.45),
    start: r < 0.2 ? int(1, 9) : 0, // about 1 in 5 are new during the year
    stop: r > 0.82 ? int(7, 10) : r > 0.74 ? 11 : 12, // some stop buying, so they show as slowing or quiet
  });
}
// the biggest buyers order every month
customers.slice(0, 6).forEach((c) => { c.start = 0; c.stop = 12; });
// one customer appears under two codes (the dashboard flags this)
const twoCodes = customers[7]; twoCodes.start = 0; twoCodes.stop = 12;

// ---------- the register ----------
const COLS = ['Entry Type', 'Customer Code', 'Customer Name', 'Invoice No', 'Invoice Date', 'Product code', 'Product Desc', 'Product Grp', 'Quantity', 'GST %', 'Due Date', 'Salesperson Name', 'UOM', 'Unit price', 'Despacth Date', 'Bill to Cust City', 'Bill to Cust State', 'Lot No.', 'Mfg Date', 'Exp Date', 'Item Category name', 'Order Date', 'Payments Terms', 'Gross Sales', 'Amount To custs', 'Brand Name', 'MRP Price', 'Freight Payment terms', 'Order No', 'Despatch No'];
const rows = [];
let invN = 0, crnN = 0, soN = 0, dspN = 0;
const termDays = (t) => (/^ADV/.test(t) ? 0 : +(t.match(/\d+/) || [0])[0]);
const lots = new Map();
const lotFor = (p, invDay) => {
  // a product keeps a few lots on hand; most are fresh, some are older stock
  const key = p.code; const list = lots.get(key) || [];
  let lot = list.find((l) => l.mfg <= invDay - 7 && l.mfg > invDay - (chance(0.06) ? 520 : 200));
  if (!lot || chance(0.25)) { const mfg = invDay - int(10, chance(0.05) ? 500 : 150); lot = {no: 'L' + S(mfg).replace(/-/g, '').slice(2) + String(int(1, 99)).padStart(2, '0'), mfg, exp: mfg + 730}; list.push(lot); lots.set(key, list); }
  return lot;
};
const drift = new Map(PRODUCTS.map((p) => [p.code, chance(0.3) ? between(-0.012, -0.004) : between(-0.002, 0.004)])); // some products get cheaper over the year

MONTHS.forEach((m, mi) => {
  const nd = daysIn(m);
  customers.forEach((c) => {
    if (mi < c.start || mi >= c.stop) return;
    const n = poisson(c.freq * SEASON[mi]);
    for (let k = 0; k < n; k++) {
      const day = D(m + '-' + String(int(1, nd)).padStart(2, '0'));
      const inv = 'INV/FY25/' + String(++invN).padStart(5, '0');
      const so = chance(0.12) && c.lastSo ? c.lastSo : 'SO/FY25/' + String(++soN).padStart(4, '0'); // some orders are billed in parts
      c.lastSo = so;
      const orderDay = day - (chance(0.03) ? int(61, 95) : chance(0.55) ? int(0, 3) : int(4, 21));
      const desp = chance(0.03) ? day - int(1, 3) : day + (chance(0.7) ? 0 : int(1, 4));
      const dsp = 'DSP/FY25/' + String(++dspN).padStart(5, '0');
      const freight = weighted(['Paid', 'To Pay', null], [45, 50, 5]);
      const sp = chance(0.02) ? null : c.sp;
      const code = c === twoCodes && chance(0.4) ? 'CUST/1999' : c.code;
      const terms0 = c.terms;
      const terms = terms0 === '90D' && chance(0.04) ? pick(['90 DAYS', '90 D']) : terms0 === '120D' && chance(0.1) ? '120DAYS' : terms0;
      let city = c.city, state = c.state;
      if (chance(0.006)) state = pick(STATES.filter((s) => s !== c.state)); // bill-to state typed wrong
      const nl = Math.min(c.basket.length, 1 + poisson(0.6));
      const picked = [...c.basket].sort(() => rnd() - 0.5).slice(0, nl);
      picked.forEach((p) => {
        const big = Math.min(1, Math.log1p(c.size) / 6);
        let qty = Math.round(between(p.qty[0], p.qty[0] + (p.qty[1] - p.qty[0]) * (0.25 + 0.75 * big)) / 10) * 10 || 10;
        let rate = p.rate * (1 + c.disc) * (1 + drift.get(p.code) * mi) * between(0.97, 1.03);
        if (chance(0.025)) rate *= between(0.78, 0.88); // a deep discount the dashboard flags
        const unit = p.uom === 'UNITS' ? Math.round(rate) : Math.round(rate);
        const gross = round2(qty * unit);
        let gst = state === HOME ? 9 : 18;
        if (chance(0.01)) gst = gst === 9 ? 18 : 9; // GST split that doesn't fit the state
        if (p.cat === 'Trading') gst = 18;
        let billed = round2(gross * 1.18);
        if (chance(0.03)) billed = round2(billed + int(800, 6000)); // freight added on the bill
        const lot = lotFor(p, day);
        let mfg = lot.mfg, exp = lot.exp;
        if (chance(0.003)) exp = day - int(5, 40); // expired stock
        if (chance(0.003)) mfg = day + int(3, 20); // batch date after the invoice
        const td = termDays(terms0);
        const due = chance(0.03) ? day + td + int(5, 20) : day + td;
        rows.push(['Sale', code, c.name, inv, S(day), p.code, p.desc, p.grp, qty, gst, S(due), sp, p.uom, unit, S(desp), city, state, lot.no, S(mfg), S(exp), p.cat, S(orderDay), terms, gross, billed, p.brand, p.mrp, freight, so, dsp]);
        if (chance(0.01)) rows.push(rows[rows.length - 1].slice()); // a line keyed twice
      });
    }
  });
  // returns: a credit note for part of an earlier sale
  const sales = rows.filter((r) => r[0] === 'Sale' && r[4].slice(0, 7) <= m && r[4].slice(0, 7) >= MONTHS[Math.max(0, mi - 2)]);
  const nr = Math.round(sales.length * between(0.03, mi === 3 ? 0.09 : 0.06));
  for (let k = 0; k < nr; k++) {
    const s = pick(sales);
    const day = Math.max(D(s[4]) + int(5, 40), D(m + '-01'));
    if (day > D(m + '-' + nd)) continue;
    const share = pick([0.25, 0.5, 1]);
    const qty = -Math.max(10, Math.round((s[8] * share) / 10) * 10);
    const gross = round2(qty * s[13]);
    rows.push(['Sale Return', s[1], s[2], 'CRN/FY25/' + String(++crnN).padStart(4, '0'), S(day), s[5], s[6], s[7], qty, s[9], null, s[11], s[12], s[13], null, s[15], s[16], s[17], s[18], s[19], s[20], null, null, gross, round2(gross * 1.18), s[25], s[26], chance(0.5) ? 'Paid' : null, null, null]);
  }
});
rows.sort((a, b) => (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0));

// ---------- write the files ----------
const at = '2025-04-02T09:00:00.000Z';
const docs = {};
const byMonth = new Map(MONTHS.map((m) => [m, []]));
rows.forEach((r) => byMonth.get(r[4].slice(0, 7)).push(r));
byMonth.forEach((rs, m) => {
  const parts = Math.max(1, Math.ceil(rs.length / 150));
  for (let i = 0; i < parts; i++) docs['register/' + m + '~sample~' + i] = {batch: 'sample', cols: COLS, month: m, part: i, parts, rows: rs.slice(i * 150, (i + 1) * 150)};
  docs['months/' + m] = {month: m, batch: 'sample', parts, lines: rs.length, complete: true, by: 'sample', at, file: 'sample-sales-register.csv', upload: 'sample', net: round2(rs.reduce((s, r) => s + r[23], 0)), lastDate: rs.reduce((a, r) => (r[4] > a ? r[4] : a), '')};
});
docs['uploads/sample'] = {at, by: 'sample', file: 'sample-sales-register.csv', months: MONTHS, lines: rows.length, held: 0, rejected: 0, replaced: 0};
fs.writeFileSync(path.join(ROOT, 'sample-data.js'), '// Made-up sample register: every company, person, brand, invoice and amount is invented.\n// Rebuild it with: node tools/make-sample-data.js\nwindow.SAMPLE_DATA = ' + JSON.stringify(docs) + ';\n');

const cell = (v) => { if (v == null) return ''; const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
fs.mkdirSync(path.join(ROOT, 'data'), {recursive: true});
fs.writeFileSync(path.join(ROOT, 'data', 'sample-sales-register.csv'), [COLS, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');

const ref = [];
Object.entries(PLACES).forEach(([st, cs]) => cs.forEach((c) => ref.push({city: c.toLowerCase(), state: st})));
[['chandigarh', 'Chandigarh'], ['dehradun', 'Uttarakhand'], ['raipur', 'Chhattisgarh'], ['bhubaneswar', 'Odisha'], ['ranchi', 'Jharkhand'], ['guwahati', 'Assam'], ['kochi', 'Kerala'], ['shimla', 'Himachal Pradesh'], ['panaji', 'Goa']].forEach(([c, s]) => ref.push({city: c, state: s}));
fs.writeFileSync(path.join(ROOT, 'cityref.js'), '// City to state lookup used by the "city is in another state" check. Add your own cities here.\nwindow.PJ_CITYREF = ' + JSON.stringify(ref) + ';\n');

const net = rows.reduce((s, r) => s + r[23], 0);
console.log(rows.length + ' lines, ' + new Set(rows.map((r) => r[3])).size + ' documents, ' + new Set(rows.map((r) => r[2])).size + ' customers, net ₹' + (net / 1e7).toFixed(2) + ' Cr');
