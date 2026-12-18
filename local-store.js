// Local storage for the dashboard when it runs on its own (a file on your computer or GitHub Pages).
// The dashboard asks for three services: "db" (the saved register), "user" and "downloads".
// Here the register lives in this browser's localStorage, starting from the made-up sample in sample-data.js.
// Open the page with ?reset at the end of the address to go back to the sample data.
(function () {
  if (window.claude && window.claude.use) return; // a host already provides storage
  const KEY = 'agro-sales-dashboard:register:v1';
  const sample = () => new Map(Object.entries(JSON.parse(JSON.stringify(window.SAMPLE_DATA || {}))));
  let store;
  try {
    if (/[?&]reset\b/.test(location.search)) localStorage.removeItem(KEY);
    const saved = localStorage.getItem(KEY);
    store = saved ? new Map(Object.entries(JSON.parse(saved))) : sample();
  } catch (e) { store = sample(); }
  const persist = () => {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(store))); }
    catch (e) { console.warn('This browser could not keep the data, so it will reset when the page reloads.', e); }
  };

  const listeners = new Set();
  const notify = () => setTimeout(() => listeners.forEach((fn) => fn()), 0);
  const snap = (id, data) => ({id, exists: true, data: () => JSON.parse(JSON.stringify(data)), metadata: {fromCache: false, hasPendingWrites: false}});

  function collection(path, q = {}) {
    const depth = path.split('/').length + 1;
    const run = () => {
      let docs = [...store.entries()].filter(([p]) => p.startsWith(path + '/') && p.split('/').length === depth).map(([p, d]) => snap(p.split('/').pop(), d));
      if (q.order) { const [f, dir] = q.order; docs.sort((a, b) => (a.data()[f] < b.data()[f] ? -1 : a.data()[f] > b.data()[f] ? 1 : 0) * (dir === 'desc' ? -1 : 1)); }
      else docs.sort((a, b) => (a.id < b.id ? -1 : 1));
      if (q.limit) docs = docs.slice(0, q.limit);
      return {docs, size: docs.length, empty: !docs.length, metadata: {fromCache: false}};
    };
    return {
      path,
      doc: (id) => doc(path + '/' + id),
      orderBy: (f, dir) => collection(path, {...q, order: [f, dir]}),
      limit: (n) => collection(path, {...q, limit: n}),
      get: async () => run(),
      onSnapshot: (next) => { const fn = () => next(run()); listeners.add(fn); setTimeout(fn, 0); return () => listeners.delete(fn); },
    };
  }
  function doc(path) {
    return {
      path, id: path.split('/').pop(),
      get: async () => (store.has(path) ? snap(path.split('/').pop(), store.get(path)) : {id: path.split('/').pop(), exists: false, data: () => undefined}),
      set: async (data) => { store.set(path, JSON.parse(JSON.stringify(data))); persist(); notify(); },
      update: async (data) => { if (!store.has(path)) throw new Error('No document at ' + path); store.set(path, {...store.get(path), ...JSON.parse(JSON.stringify(data))}); persist(); notify(); },
      delete: async () => { store.delete(path); persist(); notify(); },
    };
  }
  const db = {doc, collection: (p) => collection(p)};
  const user = {id: async () => 'local', can: async () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, {name: i === 'local' ? 'You' : i === 'sample' ? 'the sample data' : ''}]))};
  const downloads = {
    save: async ({filename, data}) => {
      const url = URL.createObjectURL(new Blob([data], {type: 'text/csv;charset=utf-8'}));
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return {};
    },
  };
  window.claude = {use: async (name) => ({db, user, downloads}[name] || null)};
})();
