/* Writes ../card-shapes.js: the shapes card.js compares an EasySBC image with.
   Run it only when the image's font or the playstyle icons change:
     node tests/make-card-shapes.js <inter-latin-600-normal.woff2> <image of a card that has Long Throw>
   Needs Playwright. Letters come from the Inter font (SIL Open Font License), playstyles from assets/. */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const app = path.join(__dirname, '..'), C = require('../card.js');
global.FC26 = require('../calculator.js');
new Function('window', fs.readFileSync(path.join(app, 'data.js'), 'utf8'))(global);
const uri = (f, type) => `data:${type};base64,` + fs.readFileSync(f).toString('base64');
const [, , font, longThrow] = process.argv;
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const chars = [...new Set(C.WORDS.join('') + '0123456789.mkg')].filter(c => c !== ' ');
  const letters = await p.evaluate(async ([src, chars, words, EM]) => {
    const f = new FontFace('I', `url(${src})`); await f.load(); document.fonts.add(f);
    const c = document.createElement('canvas'); c.width = 160; c.height = 160;
    const g = c.getContext('2d', { willReadFrequently: true }); g.font = `${EM}px I`; g.fillStyle = '#fff';
    const glyphs = {}, w = t => g.measureText(t).width;
    for (const ch of chars) {
      g.clearRect(0, 0, 160, 160); g.fillText(ch, 30, 110);
      const d = g.getImageData(0, 0, 160, 160).data; let x0 = 160, x1 = 0, y0 = 160, y1 = 0;
      for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) if (d[(y * 160 + x) * 4 + 3] > 127) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      let bits = ''; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bits += d[(y * 160 + x) * 4 + 3] > 127 ? 1 : 0;
      glyphs[ch] = { a: +w(ch).toFixed(2), x: x0 - 30, y: y0 - 110, w: x1 - x0 + 1, bits };
    }
    const kern = {};
    for (const t of words.concat('1.23456789m', '67kg', '71', '17', '74')) for (let i = 0; i + 1 < t.length; i++) { const k = +(w(t[i] + t[i + 1]) - w(t[i]) - w(t[i + 1])).toFixed(2); if (k) kern[t[i] + t[i + 1]] = k; }
    return { glyphs, space: +w(' ').toFixed(2), kern };
  }, [uri(font, 'font/woff2'), chars, C.WORDS, C.EM]);
  const pixels = async (src, x, y, w, h) => {
    const r = await p.evaluate(async ([src, x, y, w, h]) => {
      const i = new Image(); i.src = src; await i.decode(); w = w || i.width; h = h || i.height;
      const c = document.createElement('canvas'); c.width = w + 4; c.height = h + 4; const g = c.getContext('2d'); g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, w + 4, h + 4); g.drawImage(i, x, y, w, h, 2, 2, w, h);
      return { w: w + 4, h: h + 4, data: [...g.getImageData(0, 0, w + 4, h + 4).data] };
    }, [src, x, y, w, h]);
    return r;
  };
  const icons = {};
  const add = (key, img) => { const s = C.iconShape(img, 0, 0, img.w, img.h); icons[key] = { r: +s.ratio.toFixed(3), v: s.v.map(v => Math.round(v * 15).toString(16)).join('') }; };
  for (const ps of global.FC26_UI.PS) add(ps.key, await pixels(uri(path.join(app, 'assets', ps.icon), 'image/png'), 0, 0));
  add('!Long Throw', await pixels(uri(longThrow, 'image/webp'), 409, 764, 62, 66)); // "!" marks one the calculator doesn't have
  await b.close();
  const pack = bits => { const o = Buffer.alloc(Math.ceil(bits.length / 8)); for (let i = 0; i < bits.length; i++) if (bits[i] === '1') o[i >> 3] |= 128 >> (i & 7); return o.toString('base64'); };
  for (const k in letters.glyphs) { const g = letters.glyphs[k]; g.h = g.bits.length / g.w; g.bits = pack(g.bits); }
  fs.writeFileSync(path.join(app, 'card-shapes.js'), `/* Made by tests/make-card-shapes.js. Don't edit by hand.\n   Letters: Inter, SIL Open Font License 1.1. */\n(function (root) {\n  const SHAPES = ${JSON.stringify({ ...letters, icons })};\n  if (typeof module !== 'undefined' && module.exports) module.exports = SHAPES; else root.FC26_CARD_SHAPES = SHAPES;\n})(typeof window !== 'undefined' ? window : globalThis);\n`);
})().catch(e => { console.error(e); process.exit(1); });
