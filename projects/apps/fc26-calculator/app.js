/* ═══════════════════════════════════════════════════════════════
   EA FC27 TRUE PLAYER PHYSICS — the six views and the readout.
   ───────────────────────────────────────────────────────────────
   One state object `S`; set() schedules one render per frame. A render
   patches the readout and the open view only. Every number comes from
   calculator.js (FC26.computeFeel); labels from data.js (FC26_UI);
   moving light from light.js.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const E = window.FC26, U = window.FC26_UI, I = window.TP_ICONS, L = window.TP_LIGHT;
  const $ = id => document.getElementById(id);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const phone = matchMedia('(max-width: 999.98px)'), mouse = matchMedia('(hover: hover)');
  const OUT = 'cubic-bezier(.16, 1, .3, 1)';

  const KEY_SAVES = 'fc26_saves';   // { folders } — the format every existing save uses
  const KEY_DRAFT = 'fc26_draft';   // { p, name }
  const KEY_OPENED = 'fc27_opened'; // this visit has seen the opening
  const CMP_MAX = 6;

  document.body.insertAdjacentHTML('afterbegin', I.sprite());

  /* ── DOM patch helpers: write only on change ────────────────── */
  const attr = (el, k, v) => { v = String(v); if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
  const text = (el, v) => { v = String(v); if (el.textContent !== v) el.textContent = v; };
  const markup = (el, v) => { if (el._html !== v) { el._html = v; el.innerHTML = v; } };
  const lit = (el, v) => { const s = `scaleX(${cl(v, 0, 1).toFixed(4)})`; if (el.style.transform !== s) el.style.transform = s; };

  const store = {
    get(k, f) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : f; } catch (e) { return f; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };

  /* ── Numbers that move: old value to new, from wherever they are now ── */
  const NUM_MS = 340, moving = new Map(), shown = new WeakMap();
  let numRaf = 0;
  function num(el, v) {
    if (shown.get(el) === undefined || L.reduced()) { moving.delete(el); shown.set(el, v); text(el, v); return; }
    const m = moving.get(el);
    if (m ? m.to === v : shown.get(el) === v) return;
    moving.set(el, { from: shown.get(el), to: v, t0: performance.now() });
    if (!numRaf) numRaf = requestAnimationFrame(stepNums);
  }
  function stepNums(now) {
    moving.forEach((m, el) => {
      const k = cl((now - m.t0) / NUM_MS, 0, 1), v = m.from + (m.to - m.from) * (1 - (1 - k) ** 4);
      shown.set(el, k === 1 ? m.to : v); text(el, Math.round(v));
      if (k === 1) moving.delete(el);
    });
    if (fig.t0) {
      const k = cl((now - fig.t0) / NUM_MS, 0, 1), e = 1 - (1 - k) ** 4;
      drawFigure(fig.to.map((v, i) => k === 1 ? v : fig.from[i] + (v - fig.from[i]) * e));
      if (k === 1) fig.t0 = 0;
    }
    numRaf = moving.size || fig.t0 ? requestAnimationFrame(stepNums) : 0;
  }
  const weightIn = U.ALL_INPUTS.find(x => x.id === 'weight');
  /* The figure moves on the same clock: [height, weight, width of build]. */
  const fig = { now: null, from: null, to: null, t0: 0 };
  function moveFigure(to) {
    if (fig.to && to.every((v, i) => v === fig.to[i])) return;
    fig.to = to;
    if (!fig.now || L.reduced()) { fig.t0 = 0; drawFigure(to); return; }
    fig.from = fig.now; fig.t0 = performance.now();
    if (!numRaf) numRaf = requestAnimationFrame(stepNums);
  }
  function drawFigure([h, w, b]) {
    fig.now = [h, w, b];
    const f = window.TP_FIGURE.slats(h, w, b), svg = $('figure');
    for (const k in f) svg.querySelector('.fig-' + k).setAttribute('d', f[k]);
    // The live height takes over the scale: its line starts after its label, and nearby marks step aside.
    svg.querySelector('.fig-head').setAttribute('d', `M-62 ${(-h).toFixed(1)}h6M-41 ${(-h).toFixed(1)}h29`);
    const live = svg.querySelector('.fig-live'); live.setAttribute('y', (1.7 - h).toFixed(1)); text(live, Math.round(h));
    svg.querySelectorAll('[data-h]').forEach(el => el.setAttribute('visibility', Math.abs(el.dataset.h - h) < 8 ? 'hidden' : 'visible'));
  }

  /* ── Tiers and differences ──────────────────────────────────── */
  const TIERS = { magenta: [1, 'Low', 'under 85'], amber: [2, 'Mid', '85 to 99'], green: [3, 'High', '100 to 114'], cyan: [4, 'Peak', '115 and up'] };
  const tier = v => TIERS[E.statTier(v)];
  const pips = (t, cls) => `<span class="pips${cls ? ' ' + cls : ''}" data-t="${t}" aria-hidden="true"></span>`;
  const signed = v => (v > 0 ? '+' : '−') + Math.abs(v);
  const delta = (el, v) => { text(el, v ? signed(v) : ''); attr(el, 'data-s', v < 0 ? '-' : '+'); };
  const spoken = v => v ? `, ${v > 0 ? 'up' : 'down'} ${Math.abs(v)}` : '';

  /* ═════════ Saved players: Squad_saves.js, then the browser's own ═════════ */
  const genId = () => Math.random().toString(36).slice(2, 9);
  const clone = o => JSON.parse(JSON.stringify(o));
  const str = v => typeof v === 'string' ? v : '';
  // Coerce stored or imported folders into the shape the views rely on; drop players without a name.
  function sanitize(folders) {
    return (Array.isArray(folders) ? folders : []).filter(f => f && typeof f === 'object').map(f => ({
      ...f, id: f.id || genId(), name: str(f.name) || 'Folder',
      players: (Array.isArray(f.players) ? f.players : []).filter(p => p && str(p.name).trim()).map(p => {
        const state = E.migrateState(p.state && typeof p.state === 'object' ? p.state : {});
        return { ...p, state, archetypePrimary: str(p.archetypePrimary), archetypeSecondary: str(p.archetypeSecondary),
          roles: Array.isArray(p.roles) ? p.roles.filter(r => typeof r === 'string') : str(p.role) ? [p.role] : [] };
      }),
      subfolders: sanitize(f.subfolders),
    }));
  }
  const countPlayers = fs => fs.reduce((a, f) => a + (f.players || []).length + countPlayers(f.subfolders || []), 0);
  // Merge folder trees by name; players replace by name, ignoring case.
  function mergeFolders(into, from) {
    let n = 0;
    from.forEach(src => {
      const t = into.find(f => f.name === src.name);
      if (!t) { into.push(src); n += countPlayers([src]); return; }
      (src.players || []).forEach(p => {
        const i = t.players.findIndex(x => x.name.toLowerCase() === p.name.toLowerCase());
        if (i >= 0) t.players[i] = p; else t.players.push(p);
        n++;
      });
      n += mergeFolders(t.subfolders, src.subfolders || []);
    });
    return n;
  }
  const seedFolders = sanitize(window.SQUAD_SAVES && window.SQUAD_SAVES.folders);
  const saved = store.get(KEY_SAVES, null) || {};
  let userFolders = sanitize(saved.folders);
  // Supplied players taken out of the squad, by entry id. Squad_saves.js itself never changes.
  const removed = new Set((Array.isArray(saved.removed) ? saved.removed : []).filter(x => typeof x === 'string'));
  const persist = () => store.set(KEY_SAVES, { folders: userFolders, ...(removed.size ? { removed: [...removed] } : {}) });
  let entries = [];
  const entryId = (path, name) => 'e:' + (path.join('/') + '/' + name).toLowerCase();
  function flatten(folders) {
    const out = [];
    const walk = (f, path) => {
      const p = [...path, f.name];
      f.players.forEach(pl => out.push({ id: entryId(p, pl.name), name: pl.name, roles: pl.roles, arch1: pl.archetypePrimary, arch2: pl.archetypeSecondary, group: p[0], path: p, state: pl.state, res: null }));
      f.subfolders.forEach(sf => walk(sf, p));
    };
    folders.forEach(f => walk(f, []));
    return out;
  }
  // A save at the same folder path and name replaces the supplied copy.
  function rebuildEntries() {
    const user = flatten(userFolders), mine = new Set(user.map(e => e.id));
    entries = [...flatten(seedFolders).filter(e => !mine.has(e.id) && !removed.has(e.id)), ...user];
  }
  const playersAt = path => { let list = userFolders, at = null; for (const n of path) { at = list.find(f => f.name === n); if (!at) return null; list = at.subfolders; } return at.players; };
  const isNamed = name => p => p.name.toLowerCase() === name.toLowerCase();
  // Takes a player out: your own copy, and the supplied one under it. Returns what putBack needs.
  function takeOut(e) {
    const list = playersAt(e.path), i = list ? list.findIndex(isNamed(e.name)) : -1;
    const own = i >= 0 ? { player: list.splice(i, 1)[0], i } : null;
    const hid = !removed.has(e.id) && flatten(seedFolders).some(x => x.id === e.id);
    if (hid) removed.add(e.id);
    rebuildEntries();
    return { e, own, hid };
  }
  // A copy saved under the same name since then stays as it is.
  function putBack({ e, own, hid }) {
    const list = own && playersAt(e.path);
    if (list && !list.some(isNamed(e.name))) list.splice(own.i, 0, own.player);
    if (hid) removed.delete(e.id);
    rebuildEntries();
  }
  const entryRes = e => e.res || (e.res = E.computeFeel(e.state));

  /* ═════════ Results ═════════ */
  const results = new WeakMap();
  const resOf = p => { let r = results.get(p); if (!r) results.set(p, r = E.computeFeel(p)); return r; };
  function layersOf(res) {
    return res._layers || (res._layers = U.LAYERS.map(l => {
      const stats = l.stats.map(st => ({ ...st, value: res.flat[st.k] }));
      return { key: l.key, title: l.title, stats, avg: Math.round(stats.reduce((a, b) => a + b.value, 0) / stats.length) };
    }));
  }
  const overall = res => { const ls = layersOf(res); return Math.round(ls.reduce((a, l) => a + l.avg, 0) / ls.length); };
  const changes = (from, to) => [...U.ALL_STATS, ...U.EXTRA_STATS].map(s => ({ ...s, d: to.flat[s.k] - from.flat[s.k] })).filter(s => s.d);

  /* ═════════ State ═════════ */
  const S = {
    view: 0, p: { ...E.DEFAULTS }, name: 'New player',
    ref: { ...E.DEFAULTS },            // what the readout's differences are measured from
    srcId: null,                       // the saved player this build came from
    pre: null,                         // { p, label } while pointing at an option that isn't applied
    raw: {},                           // half-typed numbers, kept as typed
    about: { id: 'baseAccel' },        // what the Build explainer describes
    chem: undefined, layer: 0,
    filt: { role: '', arch: '', primaryOnly: false, exclSecondary: false },
    cmp: ['current'], slots: { current: 0 }, cmpView: 'radar', cmpLit: null, axis: null,
    pick: { kind: 'saved', find: '' },
    form: { folder: 'My saves', newFolder: '', roles: [], arch: [] }, say: '',
  };
  let ready = false, raf = 0;
  function set(patch) { Object.assign(S, patch); if (ready && !raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
  let draftT = 0;
  const saveDraft = () => { clearTimeout(draftT); draftT = setTimeout(flushDraft, 300); };
  const flushDraft = () => { clearTimeout(draftT); draftT = 0; store.set(KEY_DRAFT, { p: S.p, name: S.name }); };
  addEventListener('pagehide', () => { if (draftT) flushDraft(); });
  // accelType always holds the type in use, so it is right in a save too.
  const settle = p => { p.accelType = E.accelOf(p); return p; };
  function setP(patch) { set({ p: settle({ ...S.p, ...patch }), pre: null }); saveDraft(); }

  const pickState = p => { const s = {}; Object.keys(E.DEFAULTS).forEach(k => { s[k] = p[k]; }); s.activePS = [...(p.activePS || [])]; return s; };
  const fullState = s => settle({ ...E.DEFAULTS, ...E.migrateState(s) });
  const sameState = (a, b) => a === b || Object.keys(E.DEFAULTS).every(k => k === 'activePS' ? [...a[k]].sort().join() === [...b[k]].sort().join() : String(a[k]) === String(b[k]));

  /* A line of news, shown beside the player's name and read out. */
  let sayT = 0, liveT = 0;
  function announce(m, ms = 60) { clearTimeout(liveT); liveT = setTimeout(() => { const el = $('say'); el.textContent = el.textContent === m ? m + ' ' : m; }, ms); }
  function say(m) { clearTimeout(sayT); set({ say: m }); announce(m); sayT = setTimeout(() => set({ say: '' }), 3600); }
  const sayResult = (res, from, lead) => {
    const o = overall(res), ch = changes(from, res).slice(0, 6).map(c => `${c.label} ${signed(c.d)}`).join(', ');
    announce(`${lead ? lead + '. ' : ''}Overall ${o}${spoken(o - overall(from))}.${ch ? ' ' + ch + '.' : ''}`, 650);
  };

  /* ── Keyboard: arrows move along a group. Returns the index moved to. ── */
  function rove(e, items, i, vertical) {
    const n = items.length, k = e.key; let j;
    if (k === 'ArrowRight' && vertical !== 'only' || k === 'ArrowDown') j = (i + 1) % n;
    else if (k === 'ArrowLeft' && vertical !== 'only' || k === 'ArrowUp') j = (i - 1 + n) % n;
    else if (k === 'Home') j = 0; else if (k === 'End') j = n - 1; else return -1;
    e.preventDefault(); items[j].focus();
    return j;
  }
  /* Text choices as a radio group. */
  function picks(box, opts, get, put, onPoint) {
    box.innerHTML = opts.map(o => `<button type="button" class="pick" role="radio" aria-checked="false" tabindex="-1" data-t="${esc(o.label)}">${esc(o.label)}</button>`).join('');
    const btns = [...box.children];
    btns.forEach((b, i) => {
      b.addEventListener('click', () => put(opts[i].key));
      b.addEventListener('keydown', e => { const j = rove(e, btns, i); if (j >= 0) put(opts[j].key); });
      if (onPoint) {
        b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') onPoint(opts[i]); });
        b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') onPoint(null); });
        b.addEventListener('focus', () => { if (b.matches(':focus-visible')) onPoint(opts[i], true); });
        b.addEventListener('blur', () => onPoint(null));
      }
    });
    return () => { const at = Math.max(0, opts.findIndex(o => o.key === get())); btns.forEach((b, i) => { attr(b, 'aria-checked', i === at); attr(b, 'tabindex', i === at ? 0 : -1); }); };
  }
  /* Rebuilding a list drops the focused control; this puts focus on its replacement. */
  function keepFocus(box, key, fallback) {
    const a = document.activeElement;
    if (!a || !box.contains(a) || a.dataset[key] === undefined) return () => {};
    const v = a.dataset[key], i = [...box.querySelectorAll(`[data-${key}]`)].indexOf(a);
    return () => {
      const all = [...box.querySelectorAll(`[data-${key}]`)], el = all.find(x => x.dataset[key] === v) || all[Math.min(i, all.length - 1)] || fallback;
      if (el) el.focus({ preventScroll: true });
    };
  }
  /* The focus plate follows the pointer and the keyboard down a list. */
  function follow(plate, box, sel, onLit) {
    // A field being typed in keeps the light; pointing elsewhere doesn't take it.
    const typing = () => document.activeElement.tagName === 'INPUT' && box.contains(document.activeElement);
    box.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || typing()) return; const t = e.target.closest(sel); if (t && t !== plate.target) onLit(t); });
    box.addEventListener('focusin', e => { const t = e.target.closest(sel); if (t) onLit(t); });
  }

  /* ═════════ Views ═════════ */
  const TABS = [['build', 'Build', 'Build'], ['styles', 'Playstyles', 'Styles'], ['chem', 'Chemistry', 'Chem'], ['feel', 'Feel', 'Feel'], ['compare', 'Compare', 'Compare'], ['squad', 'Squad', 'Squad']];
  const tabsEl = $('tabs'), tabsLed = $('tabsLed');
  tabsEl.insertAdjacentHTML('beforeend', TABS.map(([k, long, short], i) =>
    `<button type="button" class="tab" role="tab" id="t-${k}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${I.use('ui-' + k)}${long === short ? long : `<span class="tab-long">${long}</span><span class="tab-short">${short}</span>`}<span class="tab-x"></span></button>`).join(''));
  const tabs = [...tabsEl.querySelectorAll('.tab')], panels = TABS.map(([k]) => $('p-' + k));
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => go(i));
    b.addEventListener('keydown', e => { const j = rove(e, tabs, i); if (j >= 0) go(j); });
  });
  function placeLed() {
    document.documentElement.style.setProperty('--sb', ($('wall').offsetWidth - $('wall').clientWidth) / 2 + 'px');
    const b = tabs[S.view], pad = phone.matches ? 10 : 0;
    tabsLed.style.transform = `translateX(${b.offsetLeft + pad}px) scaleX(${(b.offsetWidth - 2 * pad) / 100})`;
    if (!tabsLed.classList.contains('is-live')) { void tabsLed.offsetWidth; tabsLed.classList.add('is-live'); }
  }
  function renderNav() {
    tabs.forEach((b, i) => { attr(b, 'aria-selected', i === S.view); attr(b, 'tabindex', i === S.view ? 0 : -1); });
    const chem = U.CHEMS.find(c => c.key === S.p.chemStyle), xs = [, S.p.activePS.length || '', chem ? chem.name : ''];
    let moved = false;
    [1, 2].forEach(i => { const x = tabs[i].querySelector('.tab-x'); if (x.textContent !== String(xs[i])) { text(x, xs[i]); moved = true; } });
    if (moved) placeLed();
  }

  /* ───────── Build ───────── */
  const inputs = [];
  let plateB, explain, bodyPicks;
  const groupOf = Object.fromEntries(U.INPUT_GROUPS.map(g => [g.key, g]));
  const CHEM_KEY = { baseAccel: 'accel', baseSprint: 'sprint', baseAgility: 'agility' };
  const boostOf = id => E.chemBoost(S.p, CHEM_KEY[id] || id);
  // Picking the type the game would give goes back to following the rules.
  const patchFor = (field, key) => field === 'accelType' ? { accelType: key, accelManual: key !== E.accelTypeFor(S.p) } : { [field]: key };
  // Each switch as [off, on], with the names the explainer uses.
  const SWITCHES = [
    { field: 'gender', text: 'Women', name: "Women's player", opts: [{ key: 'men', label: "Men's player" }, { key: 'women', label: "Women's player" }] },
    { field: 'preset', text: 'Authentic', name: 'Authentic gameplay', opts: [{ key: 'competitive', label: 'Competitive gameplay' }, { key: 'authentic', label: 'Authentic gameplay' }] },
  ];
  const numAttrs = st => `type="number" inputmode="numeric" min="${st.min}" max="${st.max}" step="1" data-id="${st.id}"`;

  function wireNumber(el, st) {
    const input = el.querySelector('input'), rec = { st, input, el };
    let before = null;
    input.addEventListener('focus', () => { before = S.p[st.id]; requestAnimationFrame(() => { if (document.activeElement === input) input.select(); }); set({ about: { id: st.id } }); });
    input.addEventListener('input', () => {
      const t = input.value, n = parseInt(t, 10);
      S.raw[st.id] = t;
      if (!isNaN(n) && n >= st.min && n <= st.max) setP({ [st.id]: n });
    });
    input.addEventListener('change', () => {
      const n = parseInt(input.value, 10);
      delete S.raw[st.id];
      if (!isNaN(n)) setP({ [st.id]: cl(n, st.min, st.max) }); else set({});
    });
    input.addEventListener('blur', () => { delete S.raw[st.id]; set({}); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') { delete S.raw[st.id]; if (before !== null) setP({ [st.id]: before }); input.blur(); }
      if (e.key === 'Enter') input.blur();
    });
    // Drag sideways anywhere on the row: 5px before it starts, then one point every 4px.
    el.addEventListener('pointerdown', e => {
      if (e.button) return;
      const x0 = e.clientX, v0 = +S.p[st.id]; let on = false;
      const move = ev => {
        const dx = ev.clientX - x0;
        if (!on && Math.abs(dx) > 5) { on = true; document.body.style.cursor = 'ew-resize'; el.setPointerCapture(e.pointerId); set({ about: { id: st.id } }); }
        if (on) { const n = cl(Math.round(v0 + dx / 4), st.min, st.max); if (n !== +S.p[st.id]) { delete S.raw[st.id]; setP({ [st.id]: n }); } }
      };
      const end = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
        document.body.style.cursor = '';
        if (on) { const stop = ev => { ev.preventDefault(); ev.stopPropagation(); }; el.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => el.removeEventListener('click', stop, true), 60); }
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    });
    inputs.push(rec);
    return rec;
  }

  const accelName = k => U.ACCEL_TYPES.find(t => t.key === k).label;
  function buildBuild() {
    $('bodyCtl').innerHTML = '<div class="big-set">' + groupOf.body.stats.map(st =>
      `<label class="big"><span class="big-l">${st.label}<b data-x></b></span><span class="big-v"><input class="big-n" ${numAttrs(st)}><span class="big-u" data-u></span></span></label>`).join('') + '</div>' +
      `<div class="body-picks"><span class="big-l" id="lb-build">Body build</span><div class="picks" role="radiogroup" aria-labelledby="lb-build" id="pickBuild"></div></div>
       <div class="body-picks"><span class="big-l" id="lb-accel">AcceleRATE</span><div class="picks" role="radiogroup" aria-labelledby="lb-accel" id="pickAccel"></div><p class="warn" id="accelWarn" hidden>${I.use('ui-alert')}<span role="status"></span><button type="button" class="text-btn">Use it</button></p></div>
       <div class="body-sw">${SWITCHES.map(s => `<button type="button" class="switch" role="switch" aria-checked="false" aria-label="${s.name}" title="${s.name}" data-sw="${s.field}"><i aria-hidden="true"></i>${s.text}</button>`).join('')}</div>`;
    const group = k => {
      const g = groupOf[k];
      return `<div class="g" role="group" aria-labelledby="g-${k}"><h3 class="g-title" id="g-${k}">${esc(g.title)}</h3><div class="g-rows">${g.stats.map(st =>
        `<label class="row" data-row="${st.id}"><span class="row-l">${esc(st.label)}</span><span class="row-b" data-b></span><input class="row-n" ${numAttrs(st)}><span class="row-led" aria-hidden="true"><b></b></span></label>`).join('')}</div></div>`;
    };
    $('attrs').innerHTML = `<div class="col">${group('move')}${group('def')}</div><div class="col">${group('pass')}${group('shoot')}</div><div class="col">${group('mental')}<section class="panel explain" aria-label="What this changes"><h3 id="exT"></h3><p id="exS"></p><ul id="exL"></ul></section></div>`;
    $('bodyCtl').querySelectorAll('.big').forEach((el, i) => { wireNumber(el, groupOf.body.stats[i]); el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') set({ about: { id: groupOf.body.stats[i].id } }); }); });
    $('attrs').querySelectorAll('.row').forEach(el => wireNumber(el, U.ALL_INPUTS.find(x => x.id === el.dataset.row)));
    const point = field => (o, key) => {
      if (!o) { set({ pre: null, about: S.about.pick === field ? { id: 'heightCm' } : S.about }); return; }
      if (key) { set({ about: { pick: field, key: o.key, label: o.label } }); return; }
      const p = { ...S.p, ...patchFor(field, o.key) };
      set({ pre: o.key === S.p[field] ? null : { p, label: o.label }, about: { pick: field, key: o.key, label: o.label } });
    };
    const a = picks($('pickBuild'), U.BUILD_TYPES, () => S.p.buildType, k => setP({ buildType: k }), point('buildType'));
    const b = picks($('pickAccel'), U.ACCEL_TYPES, () => S.p.accelType, k => setP(patchFor('accelType', k)), point('accelType'));
    const warn = $('accelWarn');
    warn.querySelector('button').addEventListener('click', () => { setP({ accelManual: false }); $('pickAccel').querySelector(`[data-t="${accelName(S.p.accelType)}"]`).focus({ preventScroll: true }); });
    const switches = SWITCHES.map(s => {
      const btn = $('bodyCtl').querySelector(`[data-sw="${s.field}"]`), on = () => S.p[s.field] === s.opts[1].key, other = () => s.opts[on() ? 0 : 1], pt = point(s.field);
      btn.addEventListener('click', () => setP({ [s.field]: other().key }));
      btn.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') pt(other()); });
      btn.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pt(null); });
      btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) pt(other(), true); });
      btn.addEventListener('blur', () => pt(null));
      return () => attr(btn, 'aria-checked', on());
    });
    bodyPicks = () => {
      a(); b(); switches.forEach(f => f());
      const rule = E.accelTypeFor(S.p);
      warn.hidden = S.p.accelType === rule;
      text(warn.children[1], warn.hidden ? '' : `FC27 gives ${accelName(rule)}`);
      attr(warn.lastChild, 'aria-label', `Use it: set AcceleRATE to ${accelName(rule)}`);
    };

    const ticks = []; for (let h = 150; h <= 210; h += 10) ticks.push(`<path class="fig-rule" d="M-62 ${-h}h${h % 30 ? 3 : 6}"/>` + (h % 30 ? '' : `<text class="fig-num" data-h="${h}" x="-54" y="${-h + 1.7}">${h}</text>`));
    $('figure').innerHTML = `<g>${ticks.join('')}</g><path class="fig-head"/><text class="fig-num fig-live" x="-54"></text><path class="fig-body"/><path class="fig-mid"/><path class="fig-rim"/>`;

    plateB = L.plate($('attrs'), { outX: 10 });
    follow(plateB, $('attrs'), '.row', el => { set({ about: { id: el.dataset.row } }); });
    explain = { t: $('exT'), s: $('exS'), l: $('exL') };
  }
  let figKey = '';
  function renderBuild() {
    inputs.forEach(({ st, input, el }) => {
      const v = +S.p[st.id];
      if (S.raw[st.id] === undefined && input.value !== String(v)) input.value = v;
      const led = el.querySelector('.row-led > b');
      if (led) { lit(led, (v - st.min) / (st.max - st.min)); const b = boostOf(st.id); text(el.querySelector('[data-b]'), b ? '+' + b : ''); }
      else {
        const b = boostOf(st.id);
        text(el.querySelector('[data-u]'), st.unit); text(el.querySelector('[data-x]'), st.id === 'heightCm' ? E.cmToFtIn(v) : b ? `+${b} chemistry` : '');
      }
    });
    bodyPicks();
    // The figure shows a pointed-at body build before it is applied.
    const p = S.pre ? S.pre.p : S.p, h = cl(+p.heightCm, 150, 210), key = [h, p.weight, p.buildType].join();
    if (key !== figKey) {
      figKey = key;
      moveFigure([h, cl(+p.weight, weightIn.min, weightIn.max), window.TP_FIGURE.widthOf(p.buildType)]);
      const bt = U.BUILD_TYPES.find(b => b.key === p.buildType);
      attr($('figure'), 'aria-label', `Body figure: ${h} cm, ${p.weight} kg, ${bt ? bt.label.replace('V.', 'very').toLowerCase() : 'average'} build`);
    }
    plateB.to(S.about.id ? $('attrs').querySelector(`[data-row="${S.about.id}"]`) : null);
    if (!phone.matches) renderExplain();
  }
  /* What a nudge to one input would do, worked out by the engine: five more, or five less at the top. */
  function nudge(id) {
    const st = U.ALL_INPUTS.find(x => x.id === id), v = +S.p[id], up = v < st.max, n = Math.min(5, up ? st.max - v : v - st.min);
    return { st, up, n, res: E.computeFeel({ ...S.p, [id]: up ? v + n : v - n }) };
  }
  function renderExplain() {
    let title, sub, to, from = resOf(S.p);
    if (S.about.pick) {
      const on = S.p[S.about.pick] === S.about.key;
      title = S.about.label;
      sub = on ? 'Applied now. Point at another to see what it would change.' : 'Would change:';
      to = on ? from : E.computeFeel({ ...S.p, ...patchFor(S.about.pick, S.about.key) });
    } else {
      const { st, up, n, res } = nudge(S.about.id);
      title = st.label; to = res;
      sub = `${n}${st.unit ? ' ' + st.unit : ''} ${up ? 'more' : 'less'} would change:`;
    }
    const ch = changes(from, to).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)), show = ch.slice(0, 8);
    if (!ch.length && !(S.about.pick && S.p[S.about.pick] === S.about.key)) sub = sub.replace(' would change:', ' would change nothing at this level.').replace('Would change:', 'Would change nothing on this player.');
    if (S.about.id === 'stamina' && S.p.preset !== 'authentic') sub = U.STAMINA_NOTE;
    text(explain.t, title); text(explain.s, sub);
    markup(explain.l, show.map(c => `<li><span>${esc(c.label)}</span><span class="d" data-s="${c.d < 0 ? '-' : '+'}">${signed(c.d)}</span></li>`).join('') + (ch.length > 8 ? `<li>and ${ch.length - 8} more</li>` : ''));
  }

  /* ───────── Playstyles ───────── */
  const psState = (active, ps) => active.includes(ps.plus) ? 'plus' : active.includes(ps.key) ? 'on' : 'off';
  function cyclePS(active, ps) {
    const next = { off: 'on', on: 'plus', plus: 'off' }[psState(active, ps)], a = active.filter(k => k !== ps.key && k !== ps.plus);
    if (next === 'on') a.push(ps.key); else if (next === 'plus') a.push(ps.plus);
    return a;
  }
  let psRows, psCounts, plateS, psLit = null;
  function buildStyles() {
    const cat = c => { const items = U.PS.filter(x => x.cat === c); return `<div role="group" aria-labelledby="ps-c-${c}"><div class="ps-cat-h"><h3 class="g-title" id="ps-c-${c}">${c}</h3><span data-cat="${c}"></span></div>${items.map(ps =>
      `<button type="button" class="ps" data-ps="${ps.key}"${ps.note ? ` title="${esc(ps.note)}"` : ''}><span class="ps-mark">${[ps.icon, ps.iconPlus].map(f => `<img src="${U.iconUrl(f)}" alt="" width="70" height="70" fetchpriority="low" draggable="false">`).join('')}</span><span><span class="ps-n"></span><span class="ps-fx"></span>${ps.note ? `<span class="ps-fx ps-note">${esc(ps.note)}</span>` : ''}</span><span class="ps-st" aria-hidden="true"></span></button>`).join('')}</div>`; };
    $('psBoard').innerHTML = [['Pace', 'Dribbling'], ['Physical'], ['Passing'], ['Defending'], ['Shooting']].map(cs => `<div class="ps-col">${cs.map(cat).join('')}</div>`).join('');
    psCounts = [...$('psBoard').querySelectorAll('[data-cat]')];
    plateS = L.plate($('psBoard'));
    const preview = (ps, spoke) => { const p = { ...S.p, activePS: cyclePS(S.p.activePS, ps) }, st = psState(p.activePS, ps), label = st === 'off' ? `without ${ps.name}` : st === 'plus' ? ps.plusName : ps.name; set({ pre: { p, label } }); if (spoke) sayResult(resOf(p), resOf(S.p), 'Next press'); };
    psRows = [...$('psBoard').querySelectorAll('.ps')].map(btn => {
      const ps = U.PS.find(x => x.key === btn.dataset.ps);
      btn.addEventListener('click', () => { setP({ activePS: cyclePS(S.p.activePS, ps) }); psLit = ps.key; });
      btn.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') preview(ps); });
      btn.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set({ pre: null }); });
      btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) preview(ps); });
      btn.addEventListener('blur', () => set({ pre: null }));
      return { ps, btn, n: btn.querySelector('.ps-n'), fx: btn.querySelector('.ps-fx') };
    });
    follow(plateS, $('psBoard'), '.ps', el => { psLit = el.dataset.ps; set({}); });
    $('psClear').addEventListener('click', () => { if (S.p.activePS.length) { setP({ activePS: [] }); say('Playstyles cleared'); } });
  }
  function renderStyles() {
    const active = S.p.activePS;
    if (!psLit) { const first = psRows.find(r => psState(active, r.ps) !== 'off'); psLit = (first || psRows[0]).ps.key; }
    psRows.forEach(r => {
      const st = psState(active, r.ps), plus = st === 'plus', fx = plus ? r.ps.fxPlus : r.ps.fx;
      attr(r.btn, 'data-st', st); attr(r.btn, 'aria-pressed', st !== 'off');
      r.btn.classList.toggle('is-lit', r.ps.key === psLit);
      text(r.n, plus ? r.ps.plusName : r.ps.name); text(r.fx, fx.replace(/ · /g, ', '));
      attr(r.btn, 'aria-label', `${r.ps.name}, ${st === 'off' ? 'off' : plus ? 'Plus' : 'standard'}. ${fx.replace(/ · /g, ', ')}. ${r.ps.note ? r.ps.note + ' ' : ''}Press to ${st === 'off' ? 'add' : st === 'on' ? 'make it Plus' : 'clear'}.`);
      if (r.ps.key === psLit) plateS.to(r.btn);
    });
    psCounts.forEach(c => { const n = psRows.filter(r => r.ps.cat === c.dataset.cat && psState(active, r.ps) !== 'off').length; text(c, n ? `${n} active` : ''); });
    num($('psActive'), active.length);
    // The limit is on Ultimate Team items. Nothing is taken away: real cards and old saves can hold more.
    const plus = E.plusCount(active), over = plus > E.MAX_PLUS && S.p.preset !== 'authentic';
    $('psWarn').hidden = !over;
    text($('psWarn').lastChild, over ? `${plus} Plus styles. Ultimate Team allows ${E.MAX_PLUS}.` : '');
    $('psClear').disabled = !active.length;
  }

  /* ───────── Chemistry ───────── */
  let chemBtns, chemCells, chemPoints, plateC;
  const CHEM_ROWS = [{ group: 'Base', items: [{ key: null, name: 'No style' }, ...U.CHEMS.filter(c => c.group === 'Basic')] }, ...U.CHEM_GROUPS.filter(g => g !== 'Basic').map(g => ({ group: g, items: U.CHEMS.filter(c => c.group === g) }))];
  function buildChem() {
    $('chemPick').innerHTML = CHEM_ROWS.map((g, i) => `<div class="chem-g${i ? '' : ' chem-g--base'}"><h3 class="g-title">${g.group}</h3><div class="chem-g-in">${g.items.map(c =>
      `<button type="button" class="chem" role="radio" aria-checked="false" tabindex="-1" data-chem="${c.key || ''}">${esc(c.name)}${I.use('ui-check')}</button>`).join('')}</div></div>`).join('');
    chemBtns = [...$('chemPick').querySelectorAll('.chem')];
    plateC = L.plate($('chemPick'));
    const preview = (key, spoke) => {
      const p = { ...S.p, chemStyle: key }, now = key === (S.p.chemStyle || null), c = U.CHEMS.find(x => x.key === key);
      set({ chem: key, pre: now ? null : { p, label: c ? c.name : 'no style' } });
      if (spoke && !now) sayResult(resOf(p), resOf(S.p), 'Previewing');
    };
    chemBtns.forEach((b, i) => {
      const key = b.dataset.chem || null;
      b.addEventListener('click', () => { set({ chem: undefined, pre: null }); if (key !== (S.p.chemStyle || null)) setP({ chemStyle: key }); });
      // Arrows move and preview; Space or Enter applies.
      b.addEventListener('keydown', e => rove(e, chemBtns, i));
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') preview(key); });
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) preview(key, true); });
      b.addEventListener('blur', () => set({ chem: undefined, pre: null }));
    });
    $('chemPick').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set({ chem: undefined, pre: null }); });
    chemPoints = picks($('chemPoints'), [0, 1, 2, 3].map(n => ({ key: n, label: String(n) })), () => +S.p.chemPoints, n => setP({ chemPoints: n }));
    // Every attribute keeps its place, so two styles compare at a glance.
    const cells = U.ALL_INPUTS.filter(x => !['heightCm', 'weight'].includes(x.id)).map(x => [CHEM_KEY[x.id] || x.id, x.id === 'baseAccel' ? 'Acceleration' : x.label]);
    $('chemCells').innerHTML = cells.map(([k, l]) => `<div class="chem-cell" data-k="${k}" data-v="0"><dt>${esc(l)}</dt><dd></dd><dd class="c-pips" aria-hidden="true"></dd></div>`).join('');
    chemCells = [...$('chemCells').children];
  }
  function renderChem() {
    const cur = S.p.chemStyle || null, key = S.chem !== undefined ? S.chem : cur, c = U.CHEMS.find(x => x.key === key), points = +S.p.chemPoints;
    const roveAt = chemBtns.includes(document.activeElement) ? document.activeElement.dataset.chem || null : cur;
    chemBtns.forEach(b => {
      const k = b.dataset.chem || null;
      attr(b, 'aria-checked', k === cur); attr(b, 'tabindex', k === roveAt ? 0 : -1); b.classList.toggle('is-lit', k === key);
      if (k === key) plateC.to(b);
    });
    text($('chemTitle'), c ? c.name : 'No style');
    text($('chemSub'), key !== cur ? `Preview. ${mouse.matches ? 'Click' : 'Tap'} to apply.` : c && !points ? 'No chemistry points, so this style adds nothing.' : c ? `${c.group === 'Basic' ? 'Base' : c.group} style: ${c.fx.replace(/\+(\d)/g, (m, n) => '+' + n * points / 3).replace(/ · /g, ', ').replace(/^\w/, x => c.key === 'engine' ? x.toLowerCase() : x)}` : 'Attributes stay at their base values.');
    chemPoints();
    text($('chemNote'), c ? c.note : '');
    // The bars show the style's own tier; the number is what the points let through.
    chemCells.forEach(el => { const v = c ? E.chemBoost({ chemStyle: c.key, chemPoints: points }, el.dataset.k) : 0; attr(el, 'data-v', v ? E.CHEM_BOOSTS[c.key][el.dataset.k] : 0); text(el.children[1], v ? '+' + v : '0'); });
  }

  /* ───────── Feel ───────── */
  let feelTabs, plateF, ledgerFor = null;
  function buildFeel() {
    $('scale').innerHTML = Object.values(TIERS).map(([t, w, r]) => `<li>${pips(t)}${w} <span>${r}</span></li>`).join('');
    $('feelTabs').innerHTML = U.LAYERS.map((l, i) => `<button type="button" class="ftab" role="tab" id="ft-${l.key}" aria-selected="false" tabindex="-1"><span class="ftab-t">${l.title}</span><span class="ftab-n"></span></button>`).join('');
    feelTabs = [...$('feelTabs').children];
    plateF = L.plate($('feelTabs'), { outX: phone.matches ? 9 : 14 });
    feelTabs.forEach((b, i) => {
      b.addEventListener('click', () => showLayer(i));
      b.addEventListener('keydown', e => { const j = rove(e, feelTabs, i); if (j >= 0) showLayer(j); });
    });
  }
  function showLayer(i) {
    if (i === S.layer) return;
    const dir = Math.sign(i - S.layer);
    set({ layer: i });
    // Queued after the render that set() asked for, so both land in the same frame.
    if (!L.reduced()) requestAnimationFrame(() => $('feelMain').animate([{ opacity: .35, transform: `translateY(${dir * 10}px)` }, { opacity: 1, transform: 'none' }], { duration: 240, easing: OUT }));
  }
  const COL = { movement: { ACC: 0, SPR: 1, AGI: 2, TEN: 3 }, passing: { SP: 0, LP: 1, TB: 2, CR: 3 }, defending: { TK: 0, POS: 1, INT: 2, AER: 3, BULLY: 4, SLIDE: 5 }, shooting: { FIN: 0, PWR: 1, FNSE: 2, VOL: 3, LDR: 4, FK: 5, HDR: 6 } };
  const cell = (v, base) => v === null ? '<span class="lg-v" role="cell" data-s=""><span aria-hidden="true">·</span></span>' : `<span class="lg-v" role="cell" data-s="${base ? 0 : v < 0 ? '-' : '+'}">${base ? v : signed(v)}</span>`;
  // Columns of the open layer: its stats, then any shown but not averaged.
  const feelCols = l => [...l.stats, ...l.extra];
  const UNVERIFIED = '<small title="EA documents nothing for this. It is kept from FC 26 until it can be tested.">Unverified</small>';
  const lgRow = (label, vals, base, unverified) => `<div class="lg-row${base ? ' lg-base' : ''}" role="row"><span class="lg-l" role="rowheader">${esc(label)}${unverified ? ' ' + UNVERIFIED : ''}</span>${vals.map(v => cell(v, base)).join('')}</div>`;
  function ledgerRows(key, res) {
    const n = feelCols(U.LAYERS[S.layer]).length, blank = () => Array(n).fill(null), out = [];
    if (key === 'movement') out.push(lgRow('Base after chemistry', [res.base.effA, res.base.effS, res.base.effG, res.base.effT, null], true));
    let mods = 0;
    res.rows[key].forEach(r => {
      if (!r.chips.length) return;
      const v = blank(); r.chips.forEach(c => { v[COL[key][c.k]] = c.v; });
      if (!r.base) mods++;
      out.push(lgRow(r.label, v, r.base, r.unverified));
    });
    if (!mods) out.push('<div class="lg-row" role="row"><span class="lg-l" role="cell">Nothing is changing these. The base values stand.</span></div>');
    if (key === 'movement') {
      out.push('<div class="lg-row lg-group" role="row"><span class="g-title lg-l" role="cell">How slipperiness adds up</span></div>');
      res.slip.rows.forEach(r => { const v = blank(); v[4] = r.v; out.push(lgRow(r.label, v, r.base, r.unverified)); });
    }
    return out.join('');
  }
  function renderFeel(res) {
    const layers = layersOf(res), l = layers[S.layer], cols = feelCols(U.LAYERS[S.layer]);
    feelTabs.forEach((b, i) => {
      attr(b, 'aria-selected', i === S.layer); attr(b, 'tabindex', i === S.layer ? 0 : -1); num(b.lastChild, layers[i].avg);
      if (i === S.layer) plateF.to(b);
    });
    const main = $('feelMain');
    attr(main, 'aria-labelledby', 'ft-' + l.key);
    if (ledgerFor !== l.key) {
      ledgerFor = l.key;
      main.innerHTML = `<p class="verdict"></p><div class="ledger panel panel--carbon"${cols.length > 5 ? ' data-many' : ''} role="table" aria-label="${l.title}: where each number comes from" style="--n:${cols.length}"><div role="rowgroup"><div class="lg-row lg-top" role="row"><span class="lg-l" role="columnheader">Result</span>${cols.map(st =>
        `<span role="columnheader"><span class="full">${st.label}</span><span class="short" aria-hidden="true">${st.short}</span><span class="lg-big"></span><span class="lg-tier">${pips(1)}<span></span></span></span>`).join('')}</div></div><div role="rowgroup" data-rows></div></div>${cols.length > l.stats.length ? `<p class="lg-foot">${cols.slice(l.stats.length).map(s => s.label).join(', ')} is extra. It isn't counted in the ${l.title} average or the overall.</p>` : ''}`;
    }
    text(main.querySelector('.verdict'), res.verdicts[l.key].replace(' — ', ': '));
    main.querySelectorAll('.lg-top > :not(.lg-l)').forEach((el, i) => {
      const v = res.flat[cols[i].k], t = tier(v), tt = el.querySelector('.lg-tier');
      num(el.querySelector('.lg-big'), v); attr(tt.firstChild, 'data-t', t[0]); text(tt.lastChild, t[1]);
      attr(el, 'aria-label', `${cols[i].label} ${v}, ${t[1]}`);
    });
    markup(main.querySelector('[data-rows]'), ledgerRows(l.key, res));
  }

  /* ───────── Compare ───────── */
  // Each line keeps its colour and dash for as long as it is in the comparison.
  const DASH = ['', '9 5', '2 4', '14 5 2 5', '5 3', '10 3 2 3 2 3'];
  const IDEAL_NAMES = [...U.ARCH_ATT, ...U.ARCH_DEF];
  let plateM, cmpPicks, chartKey = '', listKey = '';
  function toggleCmp(id) {
    if (S.cmp.includes(id)) { const slots = { ...S.slots }; delete slots[id]; set({ cmp: S.cmp.filter(x => x !== id), slots, cmpLit: S.cmpLit === id ? null : S.cmpLit }); return true; }
    if (S.cmp.length >= CMP_MAX) return false;
    const used = Object.values(S.slots); let n = 0; while (used.includes(n)) n++;
    set({ cmp: [...S.cmp, id], slots: { ...S.slots, [id]: n } });
    return true;
  }
  function series() {
    return S.cmp.map(id => {
      const n = S.slots[id];
      if (id === 'current') return { id, n, label: S.name, sub: 'Editing now', flat: resOf(S.p).flat, ovr: overall(resOf(S.p)) };
      if (id.startsWith('ideal:')) {
        const name = id.slice(6), flat = U.idealFlat(name);
        return { id, n, label: 'Ideal ' + name, sub: U.ARCH_ATT.includes(name) ? 'Attacker profile' : 'Defender profile', flat, ovr: overall({ flat }) };
      }
      const e = entries.find(x => x.id === id);
      return e && { id, n, label: e.name, sub: e.roles.join(', ') || e.group, flat: entryRes(e).flat, ovr: overall(entryRes(e)) };
    }).filter(Boolean);
  }
  const line = n => `<svg class="cmp-line" viewBox="0 0 36 12" aria-hidden="true"><path d="M1 6h34" fill="none" stroke-width="3" style="stroke:var(--s${n})" stroke-dasharray="${DASH[n]}"/></svg>`;
  function buildCompare() {
    cmpPicks = picks($('cmpView'), [{ key: 'radar', label: 'Radar' }, { key: 'bars', label: 'Bars' }], () => S.cmpView, k => set({ cmpView: k, axis: null }));
    plateM = L.plate($('cmpList'), { outX: 10 });
    follow(plateM, $('cmpList'), '.cmp', el => set({ cmpLit: el.dataset.cmp }));
    $('cmpList').addEventListener('click', e => {
      const rm = e.target.closest('[data-rm]'), li = e.target.closest('.cmp');
      if (rm) { const s = series().find(x => x.id === rm.dataset.rm); toggleCmp(rm.dataset.rm); if (s) announce(`${s.label} removed from the comparison`); }
      else if (li) set({ cmpLit: li.dataset.cmp });
    });
    $('cmpAdd').addEventListener('click', () => { if (S.cmp.length < CMP_MAX) openPick(); else announce('Six is the most. Remove one to add another.'); });
    const chart = $('chart'), axisAt = e => { const h = e.target.closest('[data-axis]'); return h ? +h.dataset.axis : null; };
    chart.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { const a = axisAt(e); if (a !== S.axis) set({ axis: a }); } });
    chart.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set({ axis: null }); });
    chart.addEventListener('click', e => { if (!mouse.matches) { const a = axisAt(e); set({ axis: a === S.axis ? null : a }); } });
    chart.addEventListener('click', e => { if (e.target.closest('[data-add]')) openPick(); });
  }
  const spoke = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / U.ALL_STATS.length; return [Math.cos(a) * r, Math.sin(a) * r]; };
  const xy = p => p.map(v => v.toFixed(1)).join(' ');
  const web = (vals, R) => vals.map((v, i) => (i ? 'L' : 'M') + xy(spoke(i, R * cl(v, 0, 150) / 150))).join('') + 'Z';
  function radarHTML(ss) {
    const R = 200, ST = U.ALL_STATS, me = ss.find(s => s.id === 'current') || ss[0];
    return `<svg class="radar" role="img" viewBox="-268 -232 536 462" aria-label="${esc(`Radar of 21 feel stats for ${ss.map(s => s.label).join(', ')}. Switch to Bars to read every number.`)}">` +
      `<path class="radar-fill" d="${web(ST.map(s => me.flat[s.k]), R)}"/>` +
      ST.map((s, i) => `<path class="radar-axis" data-ax="${i}" d="M0 0L${xy(spoke(i, R))}"/>`).join('') +
      [50, 85, 100, 115, 150].map(v => `<path class="radar-ring${v > 50 && v < 150 ? ' radar-ring--t' : ''}" d="${web(ST.map(() => v), R)}"/>`).join('') +
      ss.map(s => `<path class="radar-s" data-s="${esc(s.id)}" d="${web(ST.map(st => s.flat[st.k]), R)}" style="stroke:var(--s${s.n})" stroke-dasharray="${DASH[s.n]}"/>`).join('') +
      [85, 100, 115].map(v => `<text class="radar-tick" x="4" y="${(-R * v / 150 + 4).toFixed(1)}">${v}</text>`).join('') +
      ST.map((s, i) => { const [x, y] = spoke(i, R + 14); return `<text class="radar-label" data-ax="${i}" x="${x.toFixed(1)}" y="${(y + (y > 100 ? 6 : 0)).toFixed(1)}" text-anchor="${Math.abs(x) < 8 ? 'middle' : x > 0 ? 'start' : 'end'}" dominant-baseline="middle">${s.short}</text>`; }).join('') +
      ST.map((s, i) => `<path data-axis="${i}" d="M0 0L${xy(spoke(i - .5, R + 62))}L${xy(spoke(i + .5, R + 62))}Z" fill="none" pointer-events="all"/>`).join('') + '</svg>';
  }
  function barsHTML(ss) {
    const cols = `grid-template-columns:minmax(0,${ss.length > 3 ? 7 : 8.5}rem) repeat(${ss.length},minmax(0,1fr))`;
    return `<div class="bt panel panel--carbon">${U.LAYERS.map(l => `<div role="table" aria-label="${l.title}"><div role="rowgroup"><div class="bt-top" role="row" style="${cols}"><span class="g-title" role="columnheader">${l.title}</span>${ss.map(s => `<span class="bt-who" role="columnheader">${line(s.n)}<span>${esc(s.label)}</span></span>`).join('')}</div></div><div role="rowgroup">${l.stats.map(st =>
      `<div class="bt-row" role="row" style="${cols}" data-k="${st.k}"><span class="bt-h" role="rowheader">${st.label}</span>${ss.map(s => `<span class="bt-c" role="cell"><span class="bt-n"></span><span class="bt-bar" aria-hidden="true"><b style="background:var(--s${s.n});transform:scaleX(0)"></b></span></span>`).join('')}</div>`).join('')}</div></div>`).join('')}</div>`;
  }
  const fillBars = ss => $('chart').querySelectorAll('.bt-row').forEach(row => {
    const vals = ss.map(s => s.flat[row.dataset.k]), best = Math.max(...vals);
    row.querySelectorAll('.bt-c').forEach((c, i) => { c.classList.toggle('is-best', ss.length > 1 && vals[i] === best); num(c.firstChild, vals[i]); lit(c.lastChild.firstChild, vals[i] / E.BAR_VISUAL_MAX); });
  });
  function renderCompare() {
    const ss = series(), full = S.cmp.length >= CMP_MAX, chart = $('chart'), box = $('cmpList');
    cmpPicks();
    text($('cmpCount'), ss.length);
    const lk = ss.map(s => [s.id, s.label, s.sub, s.n].join('~')).join('|');
    if (lk !== listKey) {
      listKey = lk;
      const back = keepFocus(box, 'rm', $('cmpAdd'));
      box.querySelectorAll('li').forEach(li => li.remove());
      box.insertAdjacentHTML('beforeend', ss.map(s => `<li class="cmp" data-cmp="${esc(s.id)}">${line(s.n)}<span class="cmp-nm" title="${esc(s.label)}">${esc(s.label)}<small>${esc(s.sub)}</small></span><span class="cmp-v"></span><button type="button" class="icon-btn" data-rm="${esc(s.id)}" aria-label="${esc(`Remove ${s.label} from the comparison`)}">${I.use('ui-close')}</button></li>`).join(''));
      back(); plateM.refresh();
    }
    const st = S.axis === null ? null : U.ALL_STATS[S.axis], litId = ss.some(s => s.id === S.cmpLit) ? S.cmpLit : ss.length > 1 && !st ? ss[0].id : null;
    [...box.querySelectorAll('.cmp')].forEach((li, i) => { num(li.querySelector('.cmp-v'), st ? ss[i].flat[st.k] : ss[i].ovr); if (li.dataset.cmp === litId) plateM.to(li); });
    if (!litId) plateM.to(null);
    text($('cmpHint'), !ss.length ? '' : st ? `Showing ${st.label.toLowerCase()}` : ss.length === 1 ? 'Add a player or an ideal profile to measure against.' : S.cmpView === 'radar' ? phone.matches ? 'Showing overall. Tap a stat to read it.' : `Showing overall. ${mouse.matches ? 'Point at' : 'Tap'} a stat on the radar to read it.` : 'Showing overall. The best figure in each row is brightest.');
    markup($('cmpAdd'), full ? 'Six players is the limit' : I.use('ui-plus') + 'Add players');
    attr($('cmpAdd'), 'aria-disabled', full); $('cmpAdd').hidden = !ss.length;
    chart.toggleAttribute('data-many', ss.length > 3);
    const vals = ss.map(s => s.id + s.n + U.ALL_STATS.map(x => s.flat[x.k]).join()).join('|'), names = ss.map(s => s.label).join('|');
    const key = !ss.length ? 'none' : S.cmpView === 'radar' ? 'radar' + vals + names : 'bars' + lk;
    if (key !== chartKey) {
      const before = new Set([...chart.querySelectorAll('.radar-s')].map(p => p.dataset.s));
      chartKey = key;
      chart.innerHTML = !ss.length ? `<div class="empty"><h3>Nothing to compare yet</h3><p>Put up to six side by side: the player you're building, anyone you've saved, or an ideal profile.</p><button class="btn btn--go" type="button" data-add>Add players</button></div>` : S.cmpView === 'radar' ? radarHTML(ss) : barsHTML(ss);
      if (S.cmpView === 'radar' && !L.reduced()) chart.querySelectorAll('.radar-s').forEach(p => { if (!before.has(p.dataset.s)) p.animate([{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: OUT }); });
      if (S.cmpView === 'bars') void chart.offsetWidth;
    }
    if (S.cmpView === 'bars') fillBars(ss);
    else {
      chart.querySelectorAll('[data-ax]').forEach(el => el.classList.toggle('is-lit', +el.dataset.ax === S.axis));
      chart.querySelectorAll('.radar-s').forEach(p => { const w = ss.length > 1 && p.dataset.s === litId ? 4 : 2.25; if (p.style.strokeWidth !== String(w)) p.style.strokeWidth = w; });
    }
  }

  /* The picker: one column, the row in focus grows, the rest recede. */
  let platePk, pickKinds, pickKey = '', pkLit = null;
  function buildPick() {
    pickKinds = picks($('pickKind'), [{ key: 'saved', label: 'Saved players' }, { key: 'ideal', label: 'Ideal profiles' }], () => S.pick.kind, k => { pkLit = null; S.pick.kind = k; renderPick(); });
    platePk = L.plate($('pickList'), { outX: 0 });
    $('pickFind').addEventListener('input', e => { S.pick.find = e.target.value; pkLit = null; renderPick(); });
    const light = el => { pkLit = el.dataset.pk; $('pickList').querySelectorAll('.pk').forEach(b => { b.classList.toggle('is-lit', b === el); attr(b, 'tabindex', b === el ? 0 : -1); }); platePk.to(el); };
    follow(platePk, $('pickList'), '.pk', light);
    $('pickList').addEventListener('keydown', e => { const all = [...$('pickList').querySelectorAll('.pk')], i = all.indexOf(e.target); if (i >= 0) rove(e, all, i, 'only'); });
    $('pickList').addEventListener('click', e => {
      if (e.target.closest('[data-clear]')) { $('pickFind').value = S.pick.find = ''; renderPick(); $('pickFind').focus(); return; }
      const b = e.target.closest('.pk'); if (!b) return;
      light(b);
      if (!toggleCmp(b.dataset.pk)) { $('pickCount').textContent = ''; }
      renderPick();
    });
  }
  function renderPick() {
    pickKinds();
    const find = S.pick.find.trim().toLowerCase(), full = S.cmp.length >= CMP_MAX;
    const all = S.pick.kind === 'ideal' ? IDEAL_NAMES.map(n => ({ id: 'ideal:' + n, name: n, meta: U.ARCH_ATT.includes(n) ? 'Attacker' : 'Defender' }))
      : [{ id: 'current', name: S.name, meta: 'Editing now' }, ...entries.map(e => ({ id: e.id, name: e.name, meta: String(overall(entryRes(e))) }))];
    const list = all.filter(x => x.name.toLowerCase().includes(find)), box = $('pickList'), key = S.pick.kind + find + list.map(x => x.id + x.name).join('|');
    if (key !== pickKey) {
      pickKey = key;
      box.querySelectorAll('li').forEach(li => li.remove());
      box.insertAdjacentHTML('beforeend', list.length ? list.map(x => `<li><button type="button" class="pk" data-pk="${esc(x.id)}" tabindex="-1"><span class="pk-n">${esc(x.name)}</span><span class="pk-m">${esc(x.meta)}</span><span data-i></span></button></li>`).join('')
        : `<li class="empty"><h3>No match for “${esc(S.pick.find.trim())}”</h3><p>Check the spelling, or look under ${S.pick.kind === 'ideal' ? 'Saved players' : 'Ideal profiles'}.</p><button type="button" class="btn btn--alt" data-clear>Clear search</button></li>`);
      box.scrollTop = 0;
    }
    if (!list.some(x => x.id === pkLit)) pkLit = list.length ? list[0].id : null;
    box.querySelectorAll('.pk').forEach(b => {
      const on = S.cmp.includes(b.dataset.pk), at = b.dataset.pk === pkLit;
      attr(b, 'aria-pressed', on); attr(b, 'aria-disabled', !on && full); attr(b, 'tabindex', at ? 0 : -1); b.classList.toggle('is-lit', at);
      markup(b.lastChild, I.use(on ? 'ui-check' : 'ui-plus'));
      if (at) platePk.to(b);
    });
    if (!pkLit) platePk.to(null);
    text($('pickCount'), full ? `${CMP_MAX} of ${CMP_MAX} selected. Remove one to add another.` : `${S.cmp.length} of ${CMP_MAX} selected`);
  }
  function openPick() { S.pick = { kind: 'saved', find: '' }; $('pickFind').value = ''; pkLit = null; pickKey = ''; openScene($('pickScene')); renderPick(); if (mouse.matches) $('pickFind').focus(); else $('pickList').focus(); }

  /* ───────── Squad ───────── */
  let roleFilter, plateQ, sqLit = null, sqKey = '';
  const undos = []; // removals this visit, newest last
  const filterSquad = (all, f) => all.filter(e => {
    if (f.role && !e.roles.includes(f.role)) return false;
    if (!f.arch) return true;
    if (f.primaryOnly) return e.arch1 === f.arch && !e.arch2;
    if (f.exclSecondary) return e.arch1 === f.arch;
    return e.arch1 === f.arch || e.arch2 === f.arch;
  });
  const clearFilters = () => { set({ filt: { role: '', arch: '', primaryOnly: false, exclSecondary: false } }); };
  function buildSquad() {
    roleFilter = picks($('roleFilter'), [{ key: '', label: 'All' }, ...U.ROLES.map(r => ({ key: r, label: r }))], () => S.filt.role, k => set({ filt: { ...S.filt, role: k } }));
    $('archFilter').innerHTML = '<option value="">All archetypes</option>' + [['Attackers', U.ARCH_ATT], ['Defenders', U.ARCH_DEF]].map(([l, a]) => `<optgroup label="${l}">${a.map(x => `<option>${x}</option>`).join('')}</optgroup>`).join('');
    $('archFilter').addEventListener('change', e => set({ filt: { ...S.filt, arch: e.target.value } }));
    document.querySelectorAll('[data-filt]').forEach(b => b.addEventListener('click', () => set({ filt: { ...S.filt, [b.dataset.filt]: !S.filt[b.dataset.filt] } })));
    $('sqHead').innerHTML = `<span>Overall</span><span>Name</span><span>Position</span><span>Archetype</span>${U.LAYERS.map(l => `<span>${l.title}</span>`).join('')}<span></span>`;
    $('exportBtn').innerHTML = I.use('ui-export') + 'Export'; $('importBtn').innerHTML = I.use('ui-import') + 'Import';
    $('exportBtn').addEventListener('click', onExport);
    $('importBtn').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', onFile);
    plateQ = L.plate($('cards'));
    follow(plateQ, $('cards'), '.sq', el => { sqLit = el.dataset.sq; plateQ.to(el); });
    $('cards').addEventListener('click', e => {
      const c = e.target.closest('[data-cmpid]'), l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
      if (d) removePlayer(entries.find(x => x.id === d.dataset.del));
      else if (c) {
        const en = entries.find(x => x.id === c.dataset.cmpid), was = S.cmp.includes(en.id);
        if (toggleCmp(en.id)) say(`${was ? 'Removed from' : 'Added to'} compare: ${en.name}`); else say('Compare is full. Remove one first.');
      } else if (l) { const en = entries.find(x => x.id === l.dataset.load); if (en) loadPlayer(en); }
    });
    $('sqUndo').lastElementChild.addEventListener('click', undoRemove);
    $('sqEmpty').addEventListener('click', e => {
      if (e.target.closest('[data-clear]')) { clearFilters(); $('roleFilter').firstChild.focus(); }
      if (e.target.closest('[data-import]')) $('fileInput').click();
    });
    $('ioError').addEventListener('click', e => { if (e.target.closest('[data-import]')) $('fileInput').click(); });
  }
  function removePlayer(e) {
    const inCmp = S.cmp.includes(e.id);
    if (inCmp) toggleCmp(e.id);
    undos.push({ ...takeOut(e), inCmp });
    say(persist() ? `Removed ${e.name}` : `Removed ${e.name} for this visit only`);
  }
  function undoRemove() {
    const u = undos.pop(); if (!u) return;
    putBack(u);
    if (u.inCmp && !S.cmp.includes(u.e.id)) toggleCmp(u.e.id);
    sqLit = u.e.id;
    say(persist() ? `${u.e.name} is back` : `${u.e.name} is back for this visit only`);
    // The Undo button goes with the last removal, so focus moves to the player it brought back.
    if (!undos.length) requestAnimationFrame(() => { const el = [...$('cards').querySelectorAll('[data-del]')].find(x => x.dataset.del === u.e.id) || $('roleFilter').querySelector('[tabindex="0"]'); el.focus({ preventScroll: true }); });
  }
  function renderSquad() {
    const f = S.filt, list = filterSquad(entries, f), n = entries.length, full = S.cmp.length >= CMP_MAX, box = $('cards'), edited = !sameState(S.p, S.ref);
    roleFilter();
    if ($('archFilter').value !== f.arch) $('archFilter').value = f.arch;
    document.querySelectorAll('[data-filt]').forEach(b => attr(b, 'aria-checked', f[b.dataset.filt]));
    text($('sqHint'), (f.primaryOnly || f.exclSecondary) && !f.arch ? 'Pick an archetype to use this.' : '');
    text($('squadCount'), list.length); text($('squadWord'), list.length === n ? (n === 1 ? 'player' : 'players') : `of ${n} players`);
    $('sqHead').hidden = box.hidden = !list.length;
    $('sqEmpty').hidden = !!list.length;
    const last = undos[undos.length - 1];
    $('sqUndo').hidden = !last;
    if (last) text($('sqUndo').firstElementChild, `Removed ${last.e.name}`);
    if (!list.length) markup($('sqEmpty'), n ? '<h3>No players match these filters</h3><p>Try another position, or clear the filters to see everyone.</p><button type="button" class="btn btn--go" data-clear>Clear all filters</button>'
      : '<h3>No players saved yet</h3><p>Save the player you\'re building and they\'ll be here next time, or bring in a saves file you exported earlier.</p><div class="empty-acts"><button type="button" class="btn btn--go" data-save>Save player</button><button type="button" class="btn btn--alt" data-import>Import a file</button></div>');
    const key = list.map(e => e.id + e.name + e.roles + e.arch1 + e.arch2 + overall(entryRes(e)) + S.cmp.includes(e.id)).join('|') + S.srcId + edited + full;
    if (key !== sqKey) {
      sqKey = key;
      const a = keepFocus(box, 'cmpid'), b = keepFocus(box, 'load'), d = keepFocus(box, 'del', $('sqUndo').lastElementChild);
      box.querySelectorAll('li').forEach(li => li.remove());
      box.insertAdjacentHTML('beforeend', list.map(e => {
        const res = entryRes(e), o = overall(res), on = S.cmp.includes(e.id), cur = e.id === S.srcId, arch = [e.arch1, e.arch2].filter(Boolean).join(', ');
        return `<li class="sq" data-sq="${esc(e.id)}"><button type="button" class="sq-load" data-load="${esc(e.id)}" aria-label="${esc(`Load ${e.name}, overall ${o}${cur ? edited ? ', loaded and edited' : ', loaded now' : ''}`)}"></button>` +
          `<span class="sq-ovr">${o}</span><span class="sq-n" title="${esc(e.name)}"><b>${esc(e.name)}</b>${cur ? `<span class="sq-load-tag">${edited ? 'Edited' : 'Loaded'}</span>` : ''}</span>` +
          `<span class="sq-meta sq-meta--r">${esc(e.roles.join(', ') || e.group)}${arch ? `<i>, ${esc(arch)}</i>` : ''}</span><span class="sq-meta sq-meta--a">${esc(arch) || 'None set'}</span>` +
          layersOf(res).map(l => `<span class="sq-l">${l.avg}${pips(tier(l.avg)[0])}</span>`).join('') +
          `<span class="sq-acts"><button type="button" class="icon-btn" data-cmpid="${esc(e.id)}" aria-pressed="${on}" aria-disabled="${!on && full}" aria-label="${esc(`${on ? 'Remove' : 'Add'} ${e.name} ${on ? 'from' : 'to'} compare`)}" title="${on ? 'Remove from compare' : full ? 'Compare is full' : 'Add to compare'}">${I.use(on ? 'ui-check' : 'ui-plus')}</button>` +
          `<button type="button" class="icon-btn" data-del="${esc(e.id)}" aria-label="${esc(`Remove ${e.name} from your squad`)}" title="Remove from squad">${I.use('ui-trash')}</button></span></li>`;
      }).join(''));
      a(); b(); d();
      if (!list.some(e => e.id === sqLit)) sqLit = list.some(e => e.id === S.srcId) ? S.srcId : list.length ? list[0].id : null;
      plateQ.to(sqLit ? [...box.querySelectorAll('.sq')].find(li => li.dataset.sq === sqLit) : null, true);
    }
  }
  const formFrom = e => ({ folder: e.group, newFolder: '', roles: [...e.roles], arch: [e.arch1, e.arch2].filter(Boolean) });
  function loadPlayer(e) {
    const p = fullState(e.state);
    set({ p, ref: p, name: e.name, srcId: e.id, raw: {}, pre: null, form: formFrom(e) });
    sqLit = e.id; saveDraft(); say(`Loaded ${e.name}`);
  }

  function onExport() {
    const folders = clone(seedFolders);
    const drop = (fs, path) => fs.forEach(f => { const p = [...path, f.name]; f.players = f.players.filter(x => !removed.has(entryId(p, x.name))); drop(f.subfolders, p); });
    drop(folders, []);
    mergeFolders(folders, clone(userFolders));
    const stamp = fs => fs.forEach(f => { f.players.forEach(p => Object.assign(p, E.computeFeel(p.state || {}).flat)); stamp(f.subfolders); });
    stamp(folders);
    const body = '// EA FC27 True Player Physics: squad saves. Bring them back with Import on the Squad view.\nwindow.SQUAD_SAVES = ' + JSON.stringify({ folders }, null, 2) + ';\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
    a.download = 'Squad_saves.js'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say(`Exported ${plural(countPlayers(folders), 'player')}`);
  }
  async function onFile(e) {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const err = $('ioError');
    try {
      const t = await f.text(), a = t.indexOf('{'), b = t.lastIndexOf('}');
      if (a < 0 || b < a) throw new Error('no data');
      const data = JSON.parse(t.slice(a, b + 1));
      if (!Array.isArray(data.folders)) throw new Error('no folders');
      const next = clone(userFolders), n = mergeFolders(next, sanitize(data.folders));
      userFolders = next; rebuildEntries(); err.hidden = true;
      const kept = persist();
      say(!n ? 'That file has no players in it' : kept ? `Imported ${plural(n, 'player')}` : `Imported ${plural(n, 'player')} for this visit only`);
    } catch (x) {
      err.innerHTML = `${I.use('ui-alert')}<p><b>${esc(f.name)} couldn't be read.</b> Choose a Squad_saves.js file exported from this app. Your saved players haven't changed.</p><button type="button" class="text-btn" data-import>Choose another file</button>`;
      err.hidden = false;
    }
    e.target.value = '';
  }

  /* ───────── Save ───────── */
  let formBuilt = false;
  const folderNames = () => [...new Set(['My saves', ...userFolders.map(f => f.name), ...seedFolders.map(f => f.name)])];
  function buildForm() {
    formBuilt = true;
    const tog = (k, v) => `<button type="button" class="tog" aria-pressed="false" data-${k}="${v}">${v}<small></small></button>`;
    $('formRoles').innerHTML = U.ROLES.map(r => tog('role', r)).join('');
    $('formArch').innerHTML = [['Attacker archetypes', U.ARCH_ATT], ['Defender archetypes', U.ARCH_DEF]].map(([l, a]) => `<div class="toggles" role="group" aria-label="${l}">${a.map(x => tog('arch', x)).join('')}</div>`).join('');
    $('saveForm').addEventListener('click', e => {
      const r = e.target.closest('[data-role]'), a = e.target.closest('[data-arch]'), f = S.form;
      if (r) { const v = r.dataset.role; f.roles = f.roles.includes(v) ? f.roles.filter(x => x !== v) : [...f.roles, v]; renderForm(); }
      if (a) { const v = a.dataset.arch; f.arch = f.arch.includes(v) ? f.arch.filter(x => x !== v) : f.arch.length < 2 ? [...f.arch, v] : [f.arch[0], v]; renderForm(); }
    });
    $('nameInput').addEventListener('input', () => { nameError(''); renderForm(); });
    $('nameInput').addEventListener('blur', e => { if (!$('nameInput').value.trim() && e.relatedTarget && !e.relatedTarget.closest('[data-close]')) nameError('Add a name so you can find this player again.'); });
    $('folderSel').addEventListener('change', e => { S.form.folder = e.target.value; renderForm(); if (e.target.value === '__new') $('newFolderInput').focus(); });
    $('newFolderInput').addEventListener('input', e => { S.form.newFolder = e.target.value; renderForm(); });
    $('saveForm').addEventListener('submit', onSave);
  }
  function nameError(m) { const el = $('nameErr'); el.hidden = !m; text(el, m); attr($('nameInput'), 'aria-invalid', !!m); }
  // Saving a loaded player under the same name and folder updates it where it lives, subfolders included.
  function savePlan() {
    const name = $('nameInput').value.trim(), folder = S.form.folder === '__new' ? (S.form.newFolder.trim() || 'My saves') : S.form.folder;
    const src = entries.find(x => x.id === S.srcId), path = src && src.group === folder && src.name.toLowerCase() === name.toLowerCase() ? src.path : [folder];
    return { name, folder, path, old: entries.find(x => x.id === entryId(path, name)) };
  }
  function renderForm() {
    const names = folderNames(), f = S.form;
    if (f.folder !== '__new' && !names.includes(f.folder)) names.push(f.folder);
    markup($('folderSel'), names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('') + '<option value="__new">New folder…</option>');
    $('folderSel').value = f.folder;
    $('newFolderField').hidden = f.folder !== '__new';
    $('formRoles').querySelectorAll('.tog').forEach(b => attr(b, 'aria-pressed', f.roles.includes(b.dataset.role)));
    $('formArch').querySelectorAll('.tog').forEach(b => { const i = f.arch.indexOf(b.dataset.arch); attr(b, 'aria-pressed', i >= 0); text(b.lastChild, i < 0 ? '' : i ? '2nd' : '1st'); });
    const { name, folder, old } = savePlan();
    text($('saveNote'), !name ? '' : old ? `Replaces ${old.name} in ${old.path.join(' / ')}.` : `Saves as a new player in ${folder}.`);
  }
  let formKeep = null;
  function openSave() {
    if (!formBuilt) buildForm();
    formKeep = clone(S.form);
    $('nameInput').value = S.name === 'New player' ? '' : S.name; $('newFolderInput').value = '';
    nameError(''); openScene($('saveScene')); renderForm();
    $('nameInput').focus(); if (mouse.matches) $('nameInput').select();
  }
  function onSave(e) {
    e.preventDefault();
    const { name, folder, path } = savePlan();
    if (!name) { nameError('Add a name so you can find this player again.'); $('nameInput').focus(); return; }
    let at = null, list = userFolders;
    path.forEach(n => { at = list.find(f => f.name === n); if (!at) { at = { id: genId(), name: n, open: true, players: [], subfolders: [] }; list.push(at); } list = at.subfolders; });
    const state = pickState(S.p), i = at.players.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
    const entry = { name, roles: [...S.form.roles], archetypePrimary: S.form.arch[0] || '', archetypeSecondary: S.form.arch[1] || '', state, ...E.computeFeel(state).flat, colorTags: i >= 0 ? (at.players[i].colorTags || []) : [] };
    if (i >= 0) at.players[i] = entry; else at.players.push(entry);
    const kept = persist();
    rebuildEntries(); formKeep = null; sqLit = entryId(path, name);
    set({ name, srcId: entryId(path, name), ref: S.p, form: { ...S.form, folder, newFolder: '' } });
    flushDraft(); $('saveScene').close();
    say(kept ? `Saved to ${folder}` : 'Saved for this visit only. Export to keep it.');
  }

  /* ───────── Import a card: an EasySBC image in, a check, then Build ───────── */
  let cardR = null, cardUrl = '', cardTurn = 0, cardLoad = null;
  const labelOf = id => (U.ALL_INPUTS.find(x => x.id === id) || { label: id }).label;
  // The reader is only fetched the first time it is wanted.
  const loadCard = () => cardLoad = cardLoad || Promise.all(['card.js?v=1', 'card-shapes.js?v=1'].map(src => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('offline')); }; document.head.append(s);
  }))).catch(e => { cardLoad = null; throw e; });
  const CARD_ERR = {
    type: 'That file isn\'t an image. Add the player image from EasySBC.',
    small: 'That image is too small to read safely. Use the full-size one from EasySBC, which is 1920 pixels wide.',
    shape: 'That isn\'t the wide player image EasySBC makes, so it can\'t be read. Screenshots and cropped images won\'t work.',
    layout: 'That doesn\'t look like an outfield player\'s image from EasySBC. Goalkeepers and images from other sites can\'t be read.',
    offline: 'The card reader didn\'t load. Check your connection and try again.',
  };
  function cardError(k) { const el = $('cardErr'); el.hidden = !k; text(el, k ? CARD_ERR[k] || CARD_ERR.type : ''); }
  function cardStep(checking) {
    $('cardDrop').hidden = checking; $('cardCheck').hidden = $('cardUse').hidden = !checking;
    text($('cardPick'), checking ? 'Choose another image' : 'Choose image'); $('cardPick').className = `btn btn--${checking ? 'alt' : 'go'}`;
    text($('h-card'), checking ? 'Check the card' : 'Import card');
    if (!checking) { cardR = null; $('cardCheck').innerHTML = ''; if (cardUrl) URL.revokeObjectURL(cardUrl); cardUrl = ''; }
  }
  function openCard() { cardStep(false); cardError(''); openScene($('cardScene')); $('cardPick').focus(); loadCard().catch(() => {}); }
  async function readCard(file) {
    const turn = ++cardTurn, late = () => turn !== cardTurn || !$('cardScene').open;
    cardStep(false); cardError(''); text($('cardPick'), 'Reading the card');
    try {
      if (!/^image\//.test(file.type)) throw new Error('type');
      const url = URL.createObjectURL(file), img = new Image(); img.src = url;
      try { await Promise.all([img.decode().catch(() => { throw new Error('type'); }), loadCard()]); } catch (e) { URL.revokeObjectURL(url); throw e; }
      const C = window.FC26_CARD, bad = C.sizeProblem(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
      if (late() || bad) { URL.revokeObjectURL(url); if (late()) return; throw new Error(bad); }
      c.width = C.W; c.height = C.H;
      const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, C.W, C.H);
      const r = C.read({ w: C.W, h: C.H, data: g.getImageData(0, 0, C.W, C.H).data }, window.FC26_CARD_SHAPES);
      if (!r.ok) { URL.revokeObjectURL(url); throw new Error(r.error); }
      cardR = r; cardUrl = url; renderCard();
    } catch (e) { if (late()) return; cardStep(false); cardError(e.message); $('cardPick').focus(); }
  }
  function renderCard() {
    const C = window.FC26_CARD, r = cardR, gaps = C.missing(r, labelOf), gap = new Set(gaps.map(m => m.id)), women = C.looksWomen(r, E);
    const value = id => id in r.stats ? r.stats[id] : r[id];
    const pick = (id, label, opts) => `<div class="card-row"${gap.has(id) ? ' data-gap' : ''}><label for="ci-${id}">${label}</label><span class="pick-select"><select id="ci-${id}" data-ci="${id}"><option value="">Pick one</option>${opts.map(o => `<option value="${o.key}"${o.key === r[id] ? ' selected' : ''}>${o.label}</option>`).join('')}</select></span></div>`;
    const row = st => `<div class="card-row"${gap.has(st.id) ? ' data-gap' : ''}><label for="ci-${st.id}">${esc(st.label)}${st.unit ? ` <i>${st.unit}</i>` : ''}</label><input id="ci-${st.id}" type="number" inputmode="numeric" min="${st.min}" max="${st.max}" step="1" data-ci="${st.id}" value="${value(st.id) ?? ''}"></div>`;
    const names = r.activePS.map(k => { const ps = U.PS.find(p => p.key === k || p.plus === k); return ps.key === k ? ps.name : ps.plusName; });
    const more = [...r.skippedPS.map(n => `${n} isn't in this calculator, so it's left out.`), ...(r.unreadPS ? [`${plural(r.unreadPS, 'playstyle')} couldn't be autofilled. Set ${r.unreadPS === 1 ? 'it' : 'them'} yourself on Playstyles.`] : [])];
    $('cardCheck').innerHTML = `<img class="card-img" src="${cardUrl}" alt="The card image you added">
      <div class="card-gaps" role="status">${gaps.length ? `<p class="warn">${I.use('ui-alert')}<span>${plural(gaps.length, 'thing')} to enter yourself</span></p><ul>${gaps.map(m => `<li><button type="button" class="card-gap" data-to="${m.id}">${esc(m.msg)}</button></li>`).join('')}</ul>` : '<p>Everything the calculator needs was read. Check it against the image.</p>'}</div>
      <div class="field card-name"><label for="ci-name">Name</label><input class="big-text" id="ci-name" autocomplete="off" spellcheck="false" maxlength="80" aria-describedby="ci-name-h"><p class="card-note" id="ci-name-h">The name couldn't be autofilled, so type it here.</p></div>
      <div class="card-groups">${U.INPUT_GROUPS.filter(g => g.key === 'body').concat(U.INPUT_GROUPS.filter(g => g.key !== 'body')).map(g => `<div class="g" role="group" aria-labelledby="cg-${g.key}"><h3 class="g-title" id="cg-${g.key}">${esc(g.title)}</h3>${g.stats.map(row).join('')}${g.key === 'body' ? pick('buildType', 'Body type', U.BUILD_TYPES) + pick('accelType', 'AcceleRATE', U.ACCEL_TYPES) +
        `<button type="button" class="switch" role="switch" aria-checked="false" id="ci-women"><i aria-hidden="true"></i>Women's player</button><p class="card-note">${women ? 'This AcceleRATE fits a women\'s player. Switch it on if they are one.' : 'The image doesn\'t say, so switch it on if they are one.'}</p>` : ''}</div>`).join('')}</div>
      <div class="card-ps"><h3 class="g-title">Playstyles</h3><p>${esc(names.join(', ') || 'None')}</p>${more.map(t => `<p class="warn">${I.use('ui-alert')}<span>${esc(t)}</span></p>`).join('')}</div>
      <p class="card-err" id="cardBad" role="alert" hidden></p>`;
    cardStep(true); $('cardScene').scrollTop = 0; $('h-card').focus();
  }
  function useCard(e) {
    e.preventDefault(); if (!cardR) return;
    const got = {}, bad = [];
    $('cardCheck').querySelectorAll('[data-ci]').forEach(el => {
      const id = el.dataset.ci, st = U.ALL_INPUTS.find(x => x.id === id), v = st ? Number(el.value) : el.value;
      const ok = el.value !== '' && (!st || Number.isInteger(v) && v >= st.min && v <= st.max);
      attr(el, 'aria-invalid', !ok); el.closest('.card-row').toggleAttribute('data-gap', !ok);
      if (ok) got[id] = v; else bad.push([el, st ? `${st.label} needs a number from ${st.min} to ${st.max}.` : `${id === 'buildType' ? 'Body type' : 'AcceleRATE'} needs picking.`]);
    });
    $('cardBad').hidden = !bad.length;
    if (bad.length) { text($('cardBad'), bad[0][1] + (bad.length > 1 ? ` ${plural(bad.length - 1, 'more thing')} to enter too.` : '')); bad[0][0].focus(); return; }
    // The image shows the plain card, so chemistry starts clear. The gameplay setting is yours, so it stays.
    const p = { ...E.DEFAULTS, ...got, preset: S.p.preset, gender: $('ci-women').getAttribute('aria-checked') === 'true' ? 'women' : 'men', activePS: [...cardR.activePS] };
    p.accelManual = p.accelType !== E.accelTypeFor(p); settle(p);
    const name = $('ci-name').value.trim() || 'New player';
    set({ p, ref: p, name, srcId: null, raw: {}, pre: null, form: { folder: 'My saves', newFolder: '', roles: [], arch: [] } });
    saveDraft(); $('cardScene').close(); go(0); say(`Imported ${name}`);
  }
  document.querySelectorAll('[data-card]').forEach(b => { b.innerHTML = I.use('ui-import') + '<span>Import card</span>'; b.addEventListener('click', openCard); });
  $('cardPick').addEventListener('click', () => $('cardFile').click());
  $('cardFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readCard(f); });
  $('cardForm').addEventListener('submit', useCard);
  $('cardCheck').addEventListener('click', e => {
    const to = e.target.closest('[data-to]'), w = e.target.closest('#ci-women');
    if (to) $('ci-' + to.dataset.to).focus();
    if (w) attr(w, 'aria-checked', w.getAttribute('aria-checked') !== 'true');
  });
  const cardFrom = d => d && [...d.files].find(f => /^image\//.test(f.type)) || d && d.files[0];
  $('cardScene').addEventListener('paste', e => { const f = cardFrom(e.clipboardData); if (f) { e.preventDefault(); readCard(f); } });
  $('cardScene').addEventListener('dragover', e => { e.preventDefault(); $('cardDrop').classList.add('is-over'); });
  $('cardScene').addEventListener('dragleave', e => { if (!$('cardScene').contains(e.relatedTarget)) $('cardDrop').classList.remove('is-over'); });
  $('cardScene').addEventListener('drop', e => { e.preventDefault(); $('cardDrop').classList.remove('is-over'); const f = cardFrom(e.dataTransfer); if (f) readCard(f); });
  $('cardScene').addEventListener('close', () => { cardTurn++; cardStep(false); });

  /* ───────── Full-screen scenes ───────── */
  const viewPlate = () => [plateB, plateS, plateC, plateF, plateM, plateQ][S.view];
  function openScene(d) {
    set({ pre: null, chem: undefined });
    seam.mute(true); const p = viewPlate(); if (p) p.mute(true);
    d.showModal();
    if (!L.reduced()) d.firstElementChild.animate([{ opacity: .35, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: OUT });
  }
  [$('saveScene'), $('pickScene'), $('cardScene')].forEach(d => {
    d.addEventListener('close', () => { seam.mute(false); const p = viewPlate(); if (p) p.mute(false); if (formKeep) { S.form = formKeep; formKeep = null; } });
    d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); });
  });
  document.addEventListener('click', e => { if (e.target.closest('[data-save]')) openSave(); });

  /* ═════════ Readout ═════════ */
  const seam = L.seam($('seam'));
  $('layers').innerHTML = U.LAYERS.map((l, i) => `<button type="button" class="layer" data-l="${i}"><span class="layer-h"><span class="layer-t">${l.title}</span><span class="layer-n"></span><span class="d"></span></span><span class="led" data-t="1"><b></b></span><span class="cells">${l.stats.map(st =>
    `<span class="cell"><span class="cell-l" title="${st.label}">${st.short}</span><span class="cell-n"></span>${pips(1)}<span class="d"></span></span>`).join('')}</span></button>`).join('');
  const layerEls = [...$('layers').children].map(el => ({
    el, n: el.querySelector('.layer-n'), d: el.querySelector('.layer-h .d'), led: el.querySelector('.led'),
    cells: [...el.querySelectorAll('.cell')].map(c => ({ n: c.querySelector('.cell-n'), p: c.querySelector('.pips'), d: c.querySelector('.d') })),
  }));
  layerEls.forEach((x, i) => x.el.addEventListener('click', () => { if (S.view === 3) showLayer(i); else { S.layer = i; go(3); } }));
  $('whoTier').innerHTML = pips(1) + '<span></span><span class="d"></span>';
  $('undo').addEventListener('click', () => { const from = S.p; set({ p: { ...S.ref, activePS: [...S.ref.activePS] }, raw: {}, pre: null }); saveDraft(); say('Changes undone'); if (from) $('undo').blur(); });
  function renderFloor(res, from) {
    const o = overall(res), t = tier(o), was = layersOf(from), ch = changes(from, res);
    num($('ovr'), o); [$('whoName'), $('heroName')].forEach(el => { text(el, S.name); el.style.setProperty('--n', Math.max(1, S.name.length)); }); attr($('whoName'), 'title', S.name);
    const wt = $('whoTier'); attr(wt.children[0], 'data-t', t[0]); text(wt.children[1], t[1]); delta(wt.children[2], o - overall(from));
    layersOf(res).forEach((l, i) => {
      const x = layerEls[i], d = l.avg - was[i].avg;
      num(x.n, l.avg); delta(x.d, d); attr(x.led, 'data-t', tier(l.avg)[0]); lit(x.led.firstChild, l.avg / E.BAR_VISUAL_MAX);
      l.stats.forEach((st, j) => { const c = x.cells[j]; num(c.n, st.value); attr(c.p, 'data-t', tier(st.value)[0]); delta(c.d, st.value - was[i].stats[j].value); });
      attr(x.el, 'aria-label', `${l.title} ${l.avg}, ${tier(l.avg)[1]}${spoken(d)}. See what makes it up`);
    });
    const edited = !S.pre && !sameState(S.p, S.ref), chem = U.CHEMS.find(c => c.key === S.p.chemStyle), ps = S.p.activePS.length;
    const topTwo = cs => cs.sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 2).map(c => `${c.short} ${signed(c.d)}`).join(', ') + (cs.length > 2 && innerWidth >= 640 ? `, ${cs.length - 2} more` : '');
    const top = topTwo(ch);
    const at = phone.matches && S.view === 0 && !edited && document.activeElement;
    const next = at && at.dataset && at.dataset.id ? nudge(at.dataset.id) : null;
    const note = S.say || (S.pre ? `Previewing ${S.pre.label}` : next ? `${next.up ? '+' : '−'}${next.n}: ${topTwo(changes(res, next.res)) || (at.dataset.id === 'stamina' && S.p.preset !== 'authentic' ? 'AI teammates only' : 'no change')}` : edited ? phone.matches ? top || 'Edited, same feel' : ch.length ? 'Edited' : 'Edited, same feel' : [chem ? chem.name : 'No chemistry', plural(ps, 'playstyle')].join(', '));
    text($('whoNote'), note); $('whoNote').classList.toggle('is-say', !!(S.say || S.pre)); $('whoNote').classList.toggle('is-live', !!(S.say || S.pre || edited || next));
    $('undo').hidden = !edited;
  }

  /* ═════════ Render ═════════ */
  const VIEWS = [[buildBuild, renderBuild], [buildStyles, renderStyles], [buildChem, renderChem], [buildFeel, renderFeel], [buildCompare, renderCompare], [buildSquad, renderSquad]];
  const built = VIEWS.map(() => false);
  const ensure = i => { if (!built[i]) { built[i] = true; VIEWS[i][0](); } };
  let lastP = null, pulseAt = 0, pulseDir = 0;
  function render() {
    const res = resOf(S.p);
    if (S.pre) renderFloor(resOf(S.pre.p), res); else renderFloor(res, resOf(S.ref));
    renderNav();
    ensure(S.view); VIEWS[S.view][1](res);
    if (lastP && lastP !== S.p) {
      const was = resOf(lastP), d = changes(was, res).reduce((a, c) => a + c.d, 0), now = performance.now();
      if (changes(was, res).length) {
        // Repeats are thinned out; a change of direction always shows at once.
        const dir = d < 0 ? -1 : 1;
        if (now - pulseAt > 260 || dir !== pulseDir) { pulseAt = now; pulseDir = dir; seam.pulse(dir); }
        if (!S.say) sayResult(res, was);
      }
    }
    lastP = S.p;
  }

  /* ═════════ Changing view: the light travels, the content follows ═════════ */
  const wall = $('wall'), room = document.querySelector('.room');
  let enter = null, holdT = 0;
  function go(i) {
    if (i === S.view) return;
    const old = panels[S.view], dir = Math.sign(i - S.view), hadFocus = old.contains(document.activeElement);
    set({ view: i, pre: null, chem: undefined, axis: null });
    cancelAnimationFrame(raf); raf = 0;
    if (!holdT) L.hold(); clearTimeout(holdT); holdT = setTimeout(() => { holdT = 0; L.release(); }, 340);
    old.hidden = true; panels[i].hidden = false;
    render(); placeLed();
    [room, $('saveScene'), $('pickScene'), $('cardScene')].forEach(el => el.style.setProperty('--pan', i));
    if (!phone.matches) wall.scrollTop = 0; else if (scrollY > 0) scrollTo(0, Math.min(scrollY, document.querySelector('.top').offsetHeight));
    if (hadFocus) tabs[i].focus({ preventScroll: true });
    if (enter) enter.cancel();
    enter = panels[i].animate(L.reduced() ? [{ opacity: .4 }, { opacity: 1 }] : [{ opacity: .35, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: L.reduced() ? 120 : 300, easing: OUT });
  }

  /* ═════════ Keys, lights, layout ═════════ */
  addEventListener('keydown', e => {
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
    if (document.querySelector('dialog[open]')) return;
    if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key >= '1' && e.key <= '6') { e.preventDefault(); go(+e.key - 1); }
    if (e.key === 'Escape' && S.pre) set({ pre: null, chem: undefined });
  });
  const lights = $('lights'), renderLights = () => { lights.hidden = L.reduced(); text(lights, L.still ? 'Start moving lights' : 'Stop moving lights'); };
  lights.addEventListener('click', () => { L.still = !L.still; renderLights(); });
  let sizeRaf = 0;
  function relayout() { cancelAnimationFrame(sizeRaf); sizeRaf = requestAnimationFrame(() => { tabsLed.classList.remove('is-live'); placeLed(); const p = viewPlate(); if (p) p.refresh(); if ($('pickScene').open) platePk.refresh(); render(); }); }
  addEventListener('resize', relayout);
  if (document.fonts) document.fonts.ready.then(relayout);
  // Phones: keep the result strip in sight when the keyboard pushes the page up.
  const vv = window.visualViewport;
  if (vv) { const pin = () => { const y = phone.matches && vv.scale < 1.02 ? Math.round(vv.offsetTop) : 0; $('floor').style.transform = y > 0 ? `translateY(${y}px)` : ''; }; vv.addEventListener('scroll', pin); vv.addEventListener('resize', pin); }

  /* ═════════ The opening: once a visit, about a second, never in the way ═════════ */
  function opening() {
    let seen = true; try { seen = sessionStorage.getItem(KEY_OPENED); sessionStorage.setItem(KEY_OPENED, '1'); } catch (e) {}
    if (seen || L.reduced()) return;
    const play = (el, frames, o) => el.animate(frames, { easing: OUT, fill: 'backwards', ...o });
    const fade = [{ opacity: 0 }, { opacity: 1 }];
    L.hold();
    play(document.querySelector('.room-wall'), [{ opacity: .12 }, { opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.3, 0, .3, 1)' });
    [$('seam'), $('stageLine')].forEach(el => play(el, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 620 }));
    // The figure lights from the feet up: its frame rises while the drawing stays put.
    const clip = $('figClip'); clip.style.overflow = 'hidden';
    play(clip, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 760, delay: 180 });
    play($('figure'), [{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: 760, delay: 180 }).finished.then(() => { clip.style.overflow = ''; }, () => {});
    [['.build-head', 1], ['#bodyCtl > *', 1], ['#attrs', 2]].forEach(([q, i]) => document.querySelectorAll(q).forEach(el => play(el, fade, { duration: 380, delay: 260 + i * 90 })));
    // Results count up from nothing.
    document.querySelectorAll('#ovr, .layer-n, .cell-n').forEach(el => { const v = +el.textContent; shown.set(el, 0); text(el, 0); num(el, v); });
    layerEls.forEach(x => play(x.led.firstChild, [{ transform: 'scaleX(0)' }, { transform: x.led.firstChild.style.transform }], { duration: 340, easing: 'cubic-bezier(.165, .84, .44, 1)' }));
    setTimeout(() => L.release(), 1000);
  }

  /* ═════════ Start ═════════ */
  rebuildEntries();
  const draft = store.get(KEY_DRAFT, null), first = entries.find(x => /mbapp/i.test(x.name)) || entries[0];
  if (draft && draft.p && typeof draft.p === 'object') {
    const name = str(draft.name) || 'New player', src = entries.find(x => x.name === name), p = fullState(draft.p), ref = src ? fullState(src.state) : p;
    Object.assign(S, { p, ref: sameState(p, ref) ? p : ref, name, srcId: src ? src.id : null }, src ? { form: formFrom(src) } : {});
  } else if (first) { const p = fullState(first.state); Object.assign(S, { p, ref: p, name: first.name, srcId: first.id, form: formFrom(first) }); }
  ready = true; document.documentElement.removeAttribute('data-boot');
  renderLights(); render(); placeLed(); buildPick(); opening();
  // Build and lay out the other views in spare moments, so the first visit to each is instant.
  const idle = window.requestIdleCallback || (f => setTimeout(f, 60));
  const prep = i => { if (i < VIEWS.length) idle(() => { if (i !== S.view) { ensure(i); VIEWS[i][1](resOf(S.p)); void panels[i].firstElementChild.offsetWidth; } prep(i + 1); }); };
  setTimeout(() => prep(1), 1100);
})();
