// A small runtime with the same calls the dashboard scripts use:
// dash.calc, dash.loader, dash.draw, dash.onData, dash.data, dash.params.
(function () {
  const DEFAULTS = {month: '', sp: '', cat: '', cust: '', st: '', fault: '', from: '', to: '', by: ''};
  const calcs = {}, draws = {}, cbs = [], sources = {};
  let results = {}, params = {...DEFAULTS}, queued = false, visible = true, dirty = true;
  const root = () => document.getElementById('dash-root');
  function evalCalc(id, seen) {
    if (results[id]) return results[id];
    if (sources[id]) return (results[id] = sources[id]);
    const c = calcs[id];
    if (!c) return {status: 'missing', data: []};
    if (seen.has(id)) return (results[id] = {status: 'error', data: null, message: 'Loop'});
    seen.add(id);
    const ins = c.inputs.map((i) => evalCalc(i, seen));
    const bad = ins.find((r) => r.status !== 'ok');
    if (bad) return (results[id] = {status: bad.status === 'error' ? 'error' : bad.status, data: null});
    try { return (results[id] = {status: 'ok', data: c.fn(...ins.map((r) => r.data))}); }
    catch (e) { console.error('calc', id, e); return (results[id] = {status: 'error', data: null, message: String(e && e.message || e)}); }
  }
  function run() {
    queued = false;
    if (!visible) { dirty = true; return; }
    dirty = false;
    results = {};
    Object.keys(calcs).forEach((id) => evalCalc(id, new Set()));
    cbs.forEach((f) => { try { f(); } catch (e) { console.error('onData', e); } });
    const r = root(); if (!r) return;
    Object.entries(draws).forEach(([n, fn]) => r.querySelectorAll('[data-draw="' + n + '"]').forEach((el) => {
      if (el.closest('.pane[hidden]')) return;
      try { fn(el); } catch (e) { console.error('draw', n, e); }
    }));
    document.dispatchEvent(new CustomEvent('dash:drawn'));
  }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  window.dash = {
    calc: (id, o) => { calcs[id] = o; },
    loader: () => {},
    draw: (n, fn) => { draws[n] = fn; },
    onData: (fn) => { cbs.push(fn); },
    data: (id) => results[id] || (sources[id] ? sources[id] : (calcs[id] ? evalCalc(id, new Set()) : {status: 'loading', data: []})),
    params: () => ({...params}),
    setParams: (o) => { Object.entries(o).forEach(([k, v]) => { params[k] = v == null ? DEFAULTS[k] ?? '' : v; }); schedule(); },
    resetParams: () => { params = {...DEFAULTS}; schedule(); },
    colors: ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'],
    refresh: () => {},
    setLink: () => {},
    // App only: feed a source, compute without drawing, and show or hide.
    setSource: (id, data, status = 'ok') => { sources[id] = {status, data}; results = {}; schedule(); },
    compute: (id) => { if (!results[id]) evalCalc(id, new Set()); return results[id]; },
    setVisible: (v) => { visible = v; if (v && dirty) schedule(); },
    redraw: () => schedule(),
  };
  let w = 0;
  const ro = new ResizeObserver((es) => { const nw = Math.round(es[0].contentRect.width); if (nw && Math.abs(nw - w) > 8) { w = nw; schedule(); } });
  document.addEventListener('DOMContentLoaded', () => { if (root()) ro.observe(root()); });
})();
