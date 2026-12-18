// Minimal reader for .xlsx workbooks: unzips with the browser's own
// DecompressionStream and reads cell values from the sheet XML.
(function (root) {
  const td = new TextDecoder();
  async function inflate(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('This file is not a readable .xlsx workbook.');
    const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
      files[name] = {method, csize, off};
      p += 46 + nl + el + cl;
    }
    return {
      has: (name) => !!files[name],
      async text(name) {
        const f = files[name]; if (!f) return null;
        const ln = dv.getUint16(f.off + 26, true), le = dv.getUint16(f.off + 28, true);
        const start = f.off + 30 + ln + le;
        const raw = u8.subarray(start, start + f.csize);
        const data = f.method === 0 ? raw : await inflate(raw);
        return td.decode(data);
      },
    };
  }
  const parse = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const kids = (el, tag) => [...el.getElementsByTagName(tag)];
  const colIndex = (ref) => { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
  function serialToISO(v) {
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms); if (isNaN(d)) return null;
    return d.toISOString().slice(0, 10);
  }
  async function readXlsx(buf) {
    const z = await unzip(buf);
    const wb = parse(await z.text('xl/workbook.xml') || '');
    const rels = parse(await z.text('xl/_rels/workbook.xml.rels') || '<r/>');
    const relMap = {};
    kids(rels.documentElement, 'Relationship').forEach((r) => { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const sheets = kids(wb.documentElement, 'sheet').map((s) => {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let t = relMap[rid] || ''; t = t.replace(/^\//, ''); if (!t.startsWith('xl/')) t = 'xl/' + t;
      return {name: s.getAttribute('name'), path: t};
    });
    const ssText = await z.text('xl/sharedStrings.xml');
    const shared = ssText ? kids(parse(ssText).documentElement, 'si').map((si) => kids(si, 't').map((t) => t.textContent).join('')) : [];
    const stText = await z.text('xl/styles.xml');
    const dateStyle = [];
    if (stText) {
      const st = parse(stText).documentElement;
      const custom = {};
      kids(st, 'numFmt').forEach((f) => { custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
      const xfs = st.getElementsByTagName('cellXfs')[0];
      if (xfs) kids(xfs, 'xf').forEach((xf, i) => {
        const id = Number(xf.getAttribute('numFmtId'));
        const code = (custom[id] || '').replace(/"[^"]*"|\[[^\]]*\]/g, '');
        dateStyle[i] = BUILTIN_DATE.has(id) || (id >= 164 && /[dy]/i.test(code) && !/^[#0.,%]+$/.test(code));
      });
    }
    const out = [];
    for (const s of sheets) {
      const xml = await z.text(s.path); if (!xml) continue;
      const doc = parse(xml).documentElement;
      const rows = [];
      kids(doc, 'row').forEach((r) => {
        const rn = Number(r.getAttribute('r')) || rows.length + 1;
        const cells = [];
        kids(r, 'c').forEach((c, ci) => {
          let idx = colIndex(c.getAttribute('r')); if (idx < 0) idx = ci;
          const t = c.getAttribute('t'), sIdx = Number(c.getAttribute('s') || 0);
          const v = c.getElementsByTagName('v')[0];
          let val = null;
          if (t === 's') val = v ? shared[Number(v.textContent)] ?? '' : '';
          else if (t === 'inlineStr') val = kids(c, 't').map((x) => x.textContent).join('');
          else if (t === 'str' || t === 'e') val = v ? v.textContent : '';
          else if (t === 'b') val = v ? v.textContent === '1' : null;
          else if (t === 'd') val = v ? v.textContent.slice(0, 10) : null;
          else if (v) { const num = Number(v.textContent); val = dateStyle[sIdx] && num > 59 && num < 80000 ? {date: serialToISO(num), serial: num} : num; }
          cells[idx] = val;
        });
        rows.push({rn, cells});
      });
      out.push({name: s.name, rows});
    }
    return out;
  }
  root.PJxlsx = {readXlsx, serialToISO};
})(window);
