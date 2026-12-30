/* ═══════════════════════════════════════════════════════════════
   CARD IMPORT: reads the player image EasySBC makes.
   ───────────────────────────────────────────────────────────────
   No text recognition engine and nothing sent anywhere. The image always
   has the same 1920 × 1080 layout and font, so each value is cut out of
   its known place and compared with card-shapes.js. Every stat also has a
   bar beneath it: a number that disagrees with its bar is left blank.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const W = 1920, H = 1080, EM = 96;            // EM: the size the letter shapes are drawn at
  const COLS = [770, 1152, 1534], BAR = 329;    // left edge of each column, and a full bar's width
  // Each stat's column and the middle of its row.
  const PLACES = {
    baseAccel: [0, 128], baseSprint: [0, 198],
    attPositioning: [1, 128], finishing: [1, 198], shotPower: [1, 268], longShots: [1, 338], volleys: [1, 408],
    vision: [2, 128], crossing: [2, 198], fkAccuracy: [2, 268], shortPass: [2, 338], longPass: [2, 408], curve: [2, 478],
    baseAgility: [0, 640], balance: [0, 710], reactions: [0, 780], ballControl: [0, 850], dribbling: [0, 920], composure: [0, 990],
    interceptions: [1, 640], headingAcc: [1, 710], defAwareness: [1, 780], standTackle: [1, 850], slideTackle: [1, 920],
    jumping: [2, 640], stamina: [2, 710], strength: [2, 780], aggression: [2, 850],
  };
  const BODIES = ['Short', 'Avg', 'Tall'].flatMap(h => ['Lean', 'Normal', 'Stocky'].map(b => `${h} & ${b}`)).concat('Unique');
  const ACCELS = ['Explosive', 'Controlled', 'Lengthy'];
  // The first stat name of each group. A goalkeeper's card, or a changed layout, has others there.
  const NAMES = { 'Acceleration': [0, 128], 'Att. Position': [1, 128], 'Vision': [2, 128], 'Agility': [0, 640], 'Interceptions': [1, 640], 'Jumping': [2, 640] };
  const WORDS = BODIES.concat(ACCELS, Object.keys(NAMES));
  const range = (a, b, f) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i));
  const NUMBERS = range(1, 99, String), WEIGHTS = range(40, 120, n => n + 'kg');
  const HEIGHTS = range(150, 210, n => (n / 100).toFixed(2) + 'm');
  const SIZE = { stat: 28.5, accel: 28.75, chip: 17.5, name: 27.5 };

  /* Brightness is the strongest colour channel, so green, red and white text read alike. */
  const light = (img, x, y) => { const i = (y * img.w + x) * 4, d = img.data; return Math.max(d[i], d[i + 1], d[i + 2]); };

  /* ── Text ───────────────────────────────────────────────────── */
  const decode = b64 => typeof atob === 'function' ? Uint8Array.from(atob(b64), c => c.charCodeAt(0)) : Buffer.from(b64, 'base64');
  const lines = new Map();
  // A word drawn large, as running totals, so any small rectangle of it can be measured at once.
  // `extra` is added between letters: the card rounds each letter's place to a whole pixel.
  function line(str, shapes, extra = 0) {
    const id = str + extra;
    if (lines.has(id)) return lines.get(id);
    let pen = 0; const put = [];
    [...str].forEach((ch, i) => {
      if (ch === ' ') { pen += shapes.space + extra; return; }
      const g = shapes.glyphs[ch]; g.px = g.px || decode(g.bits);
      if (i) pen += (shapes.kern[str[i - 1] + ch] || 0) + extra;
      put.push([g, Math.round(pen + g.x)]); pen += g.a;
    });
    const x0 = Math.min(...put.map(([, x]) => x)), x1 = Math.max(...put.map(([g, x]) => x + g.w)), y0 = Math.min(...put.map(([g]) => g.y)), y1 = Math.max(...put.map(([g]) => g.y + g.h));
    const w = x1 - x0, h = y1 - y0, sum = new Float64Array((w + 1) * (h + 1)), on = new Uint8Array(w * h);
    for (const [g, x] of put) for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const k = j * g.w + i; if (g.px[k >> 3] & 128 >> (k & 7)) on[(g.y - y0 + j) * w + x - x0 + i] = 1; }
    for (let j = 0; j < h; j++) for (let i = 0, run = 0; i < w; i++) { run += on[j * w + i]; sum[(j + 1) * (w + 1) + i + 1] = sum[j * (w + 1) + i + 1] + run; }
    const made = { w, h, sum }; lines.set(id, made);
    return made;
  }
  // How alike a cut-out and a word are, with the word's top left at (dx, dy) in the cut-out: 1 is identical.
  function alike(cut, ln, k, dx, dy) {
    const { w, h, v } = cut, W1 = ln.w + 1, at = (a, m) => Math.max(0, Math.min(m, Math.round(a * k)));
    const xs = range(0, w, x => at(x - dx, ln.w)), ys = range(0, h, y => at(y - dy, ln.h));
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const b = ln.sum[ys[y + 1] * W1 + xs[x + 1]] - ln.sum[ys[y] * W1 + xs[x + 1]] - ln.sum[ys[y + 1] * W1 + xs[x]] + ln.sum[ys[y] * W1 + xs[x]], a = v[y * w + x];
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
    }
    const n = w * h, q = (saa - sa * sa / n) * (sbb - sb * sb / n);
    return q > 0 ? (sab - sa * sb / n) / Math.sqrt(q) : 0;
  }
  /* The word from `list` that a box of the image holds, or null when none is `sure` enough or two are too close to call. */
  function word(img, box, list, size, shapes, sure, clear = .004) {
    const [bx, by, bw, bh] = box; const seen = [];
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) seen.push(light(img, x, y));
    seen.sort((a, b) => a - b);
    const peak = seen[seen.length - 1], dark = seen[seen.length >> 2] + 3; // the panel or chip behind the text
    if (peak < 110) return null;
    const half = dark + (peak - dark) * .5; let x0 = bw, x1 = -1, y0 = bh, y1 = -1;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (light(img, bx + x, by + y) > half) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const pad = 2, w = x1 - x0 + 1 + pad * 2, h = y1 - y0 + 1 + pad * 2, v = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = bx + x0 - pad + x, Y = by + y0 - pad + y; v[y * w + x] = X >= bx && X < bx + bw && Y >= by && Y < by + bh ? Math.max(0, light(img, X, Y) - dark) : 0; }
    const cut = { w, h, v }, k = EM / size, all = [];
    const iw = w - pad * 2, ih = h - pad * 2;
    // The word with its letters spaced to fill `wide` pixels, tried at an offset from the middle.
    const fit = (str, wide, ex, ey) => {
      const own = line(str, shapes), ln = str.length > 1 ? line(str, shapes, Math.round((wide * k - own.w) / (str.length - 1))) : own;
      return alike(cut, ln, k, (w - ln.w / k) / 2 + ex, (h - ln.h / k) / 2 + ey);
    };
    for (const str of list) {
      const own = line(str, shapes);
      if (Math.abs(own.w / k - iw) <= 4 && Math.abs(own.h / k - ih) <= 2.5) all.push({ str, s: fit(str, iw, 0, 0) });
    }
    // The closest few are lined up more finely before one is chosen.
    const best = all.sort((a, b) => b.s - a.s).slice(0, 6), D = [-.4, 0, .4];
    for (const c of best) for (const dw of D) for (const ex of D) for (const ey of D) c.s = Math.max(c.s, fit(c.str, iw + dw, ex, ey));
    best.sort((a, b) => b.s - a.s);
    return best.length && best[0].s >= sure && (best.length < 2 || best[0].s - best[1].s >= clear) ? best[0].str : null;
  }

  /* ── Stats ──────────────────────────────────────────────────── */
  // How far a bar is lit, out of 100, or null when there is no bar there.
  function bar(img, x, y) {
    let end = 0;
    for (let i = 0; i < BAR; i++) if (light(img, x + i, y) > 125) { if (i - end > 2) return null; end = i; }
    for (let i = end + 4; i < BAR - 3; i++) if (light(img, x + i, y) < 36) return null; // the unlit part is a lighter grey than the panel
    return end > 2 ? (end + 1) / BAR * 100 : null;
  }
  function stat(img, [c, y], shapes) {
    const b = bar(img, COLS[c], y + 30), n = b === null ? null : word(img, [COLS[c] + BAR - 49, y - 18, 53, 36], NUMBERS, SIZE.stat, shapes, .85);
    return { bar: b !== null, v: n !== null && Math.abs(+n - b) <= 1.6 ? +n : null };
  }

  /* ── Chips: height, weight and body type are the white words among grey labels ── */
  function whiteWords(img, y, h) {
    const runs = []; let from = -1, last = -1;
    for (let x = 60; x < 680; x++) {
      let on = false; for (let j = y; j < y + h && !on; j++) on = light(img, x, j) > 205;
      if (on) { if (from < 0) from = x; last = x; } else if (from >= 0 && x - last > 12) { runs.push([from - 3, y, last - from + 7, h]); from = -1; }
    }
    return runs;
  }

  // Height and weight have no bar to check them, so the word and its digits, read one at a time, must agree.
  const DIGITS = range(0, 9, String);
  function measure(img, [x, y, w, h], shapes) {
    const str = word(img, [x, y, w, h], HEIGHTS.concat(WEIGHTS), SIZE.chip, shapes, .87);
    if (!str) return null;
    const parts = []; let from = -1;
    for (let i = x; i <= x + w; i++) {
      let on = false; for (let j = y; j < y + h && !on; j++) on = light(img, i, j) > 135;
      if (on && from < 0) from = i;
      if (!on && from >= 0) { parts.push([from - 1, y, i - from + 2, h]); from = -1; }
    }
    const one = i => parts[i] && word(img, parts[i], DIGITS, SIZE.chip, shapes, .85, .02);
    return [...str].every((ch, i) => !/\d/.test(ch) || one(i) === ch) ? str : null;
  }

  /* ── Playstyles ─────────────────────────────────────────────── */
  const GRID = 24;
  /* The dark drawing inside a bright badge, stretched to a small square, so white and gold badges compare alike. */
  function iconShape(img, x, y, w, h) {
    const px = img.data, dark = new Float32Array(w * h); let x0 = w, x1 = -1, y0 = h, y1 = -1, gold = 0, lit = 0;
    for (let j = 0; j < h; j++) {
      let a = -1, b = -1;
      for (let i = 0; i < w; i++) if (light(img, x + i, y + j) > 140) { if (a < 0) a = i; b = i; }
      for (let i = a + 1; a >= 0 && i < b; i++) {
        const at = ((y + j) * img.w + x + i) * 4, l = light(img, x + i, y + j);
        if (l > 140) { gold += px[at] - px[at + 2]; lit++; }
        dark[j * w + i] = Math.max(0, Math.min(1, (235 - l) / 200));
        if (l < 110) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
      }
    }
    if (x1 < x0) return null;
    const v = [], gw = (x1 - x0 + 1) / GRID, gh = (y1 - y0 + 1) / GRID;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      let s = 0; for (let q = 0; q < 4; q++) for (let r = 0; r < 4; r++) s += dark[Math.floor(y0 + (j + (q + .5) / 4) * gh) * w + Math.floor(x0 + (i + (r + .5) / 4) * gw)];
      v.push(s / 16);
    }
    return { v, ratio: (x1 - x0 + 1) / (y1 - y0 + 1), plus: lit > 0 && gold / lit > 60 };
  }
  function match(a, b) {
    const n = a.length; let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
    return (sab - sa * sb / n) / Math.sqrt((saa - sa * sa / n) * (sbb - sb * sb / n) || 1);
  }
  // One row of seven, or two when there are more: found by looking for lit bands between the role and position chips.
  function badges(img) {
    const lit = (x, y) => light(img, x, y) > 140, out = [], bands = [];
    let from = -1;
    for (let y = 718; y <= 874; y++) {
      let on = false; for (let x = 70; x < 670 && !on; x++) on = lit(x, y);
      if (on && from < 0) from = y;
      if (!on && from >= 0) { if (y - from > 40) bands.push([from, y]); from = -1; }
    }
    // Badges sit 14 pixels apart. A smaller gap is damage to one badge, so its pieces stay together and are reported.
    for (const [y0, y1] of bands) {
      let last = from = -1;
      for (let x = 70; x <= 684; x++) {
        let on = false; for (let y = y0; y < y1 && !on && x < 670; y++) on = lit(x, y);
        if (on) { if (from < 0) from = x; last = x; }
        else if (from >= 0 && x - last > 9) { if (last - from > 12) out.push([from - 1, y0 - 1, last - from + 3, y1 - y0 + 2]); from = -1; }
      }
    }
    return out;
  }
  function playstyles(img, shapes) {
    const lib = Object.entries(shapes.icons).map(([key, s]) => ({ key, r: s.r, v: s.n = s.n || [...s.v].map(c => parseInt(c, 16)) })), out = { activePS: [], skippedPS: [], unreadPS: 0 };
    for (const box of badges(img)) {
      const s = iconShape(img, ...box), rank = s ? lib.map(l => ({ key: l.key, s: match(s.v, l.v) - Math.abs(Math.log(s.ratio / l.r)) * .3 })).sort((a, b) => b.s - a.s) : [];
      if (!s || rank[0].s < .52 || rank[0].s - rank[1].s < .12) out.unreadPS++;
      else if (rank[0].key[0] === '!') out.skippedPS.push(rank[0].key.slice(1));
      else out.activePS.push(rank[0].key + (s.plus ? '_plus' : ''));
    }
    return out;
  }

  const buildOf = t => /Lean$/.test(t) ? 'lean' : /Normal$/.test(t) ? 'normal' : /Stocky$/.test(t) ? 'stocky' : null;

  /* An image's size before it is drawn at 1920 × 1080: null when it will do. */
  const sizeProblem = (w, h) => Math.abs(w / h - W / H) > .02 ? 'shape' : w < 1600 ? 'small' : null;

  /* Reads a 1920 × 1080 image ({ w, h, data: RGBA }). Anything unclear comes back null. */
  function read(img, shapes) {
    const stats = {}; let bars = 0, got = 0;
    for (const id in PLACES) { const s = stat(img, PLACES[id], shapes); stats[id] = s.v; bars += s.bar; got += s.v !== null; }
    const named = Object.keys(NAMES).filter(n => word(img, [COLS[NAMES[n][0]] - 4, NAMES[n][1] - 18, 200, 36], Object.keys(NAMES), SIZE.name, shapes, .65, .05) === n).length;
    if (bars < 20 || got < 14 || named < 5) return { ok: false, error: 'layout' };
    const accel = word(img, [942, 272, 162, 38], ACCELS, SIZE.accel, shapes, .8, .05);
    const size = whiteWords(img, 978, 30).map(b => measure(img, b, shapes)).filter(Boolean);
    const tall = size.find(s => /m$/.test(s)), kg = size.find(s => /kg$/.test(s)), kinds = whiteWords(img, 930, 30);
    const bodyText = kinds.length ? word(img, kinds[kinds.length - 1], BODIES, SIZE.chip, shapes, .75, .02) : null;
    return {
      ok: true, stats, accelType: accel && accel.toLowerCase(),
      heightCm: tall ? Math.round(parseFloat(tall) * 100) : null, weight: kg ? parseInt(kg, 10) : null, sizes: whiteWords(img, 978, 30).length,
      bodyText, buildType: bodyText && buildOf(bodyText), ...playstyles(img, shapes),
    };
  }

  /* What a person has to fill in, in plain words: [{ id, msg }]. */
  const NO = "couldn't be autofilled";
  function missing(r, label = id => id) {
    const out = [], add = (id, msg) => out.push({ id, msg });
    if (r.buildType === null) add('buildType', r.bodyText ? `Body type is listed as ${r.bodyText}, so it ${NO}. Pick the closest one.` : `Body type ${NO}. Pick it yourself.`);
    if (r.heightCm === null) add('heightCm', `Height ${NO}. Enter it yourself.`);
    if (r.weight === null) add('weight', r.sizes < 2 ? `Weight isn't on this card, so it ${NO}. Enter it yourself.` : `Weight ${NO}. Enter it yourself.`);
    if (r.accelType === null) add('accelType', `AcceleRATE ${NO}. Pick it yourself.`);
    for (const id in r.stats) if (r.stats[id] === null) add(id, `${label(id)} ${NO}. Enter it yourself.`);
    return out;
  }
  /* The image doesn't say who is a women's player. This is true when only the women's height limits give its AcceleRATE. */
  function looksWomen(r, E) {
    if (!r.accelType || r.heightCm === null || [r.stats.baseAccel, r.stats.baseAgility, r.stats.strength].includes(null)) return false;
    const as = gender => E.accelTypeFor({ ...r.stats, heightCm: r.heightCm, gender, chemStyle: null }) === r.accelType;
    return !as('men') && as('women');
  }

  const CARD = { W, H, EM, WORDS, read, missing, looksWomen, buildOf, sizeProblem, iconShape };
  if (typeof module !== 'undefined' && module.exports) module.exports = CARD;
  else root.FC26_CARD = CARD;
})(typeof window !== 'undefined' ? window : globalThis);
