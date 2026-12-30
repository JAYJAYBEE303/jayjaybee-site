// card.js: reading an EasySBC player image, and saying what it could not read.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const C = require('../card.js');
const SHAPES = require('../card-shapes.js');
const E = require('../calculator.js');
const cards = require('./fixtures/easysbc.json');

const W = 1920, H = 1080;
// The fixtures hold only the numbers, bars, chips and icons of real images; the rest is panel grey.
function image(card) {
  const data = new Uint8ClampedArray(W * H * 4).fill(30), rgb = zlib.inflateSync(Buffer.from(card.rgb, 'base64'));
  let i = 0;
  for (const [x, y, w, h] of card.areas) for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) { const at = ((y + j) * W + x + k) * 4; data[at] = rgb[i++]; data[at + 1] = rgb[i++]; data[at + 2] = rgb[i++]; data[at + 3] = 255; }
  return { w: W, h: H, data };
}
const paint = (img, x, y, w, h, v = 30) => { for (let j = y; j < y + h; j++) img.data.fill(v, (j * W + x) * 4, (j * W + x + w) * 4); return img; };
const by = n => cards.find(c => c.name === n);
const read = img => C.read(img, SHAPES);
const ids = r => C.missing(r).map(m => m.id);

for (const card of cards) test(`reads every number, playstyle and body detail on ${card.name}'s card`, () => {
  const r = read(image(card));
  assert.equal(r.ok, true);
  assert.deepEqual(r.stats, card.stats);
  assert.deepEqual([r.accelType, r.heightCm, r.weight, r.bodyText], [card.accelType, card.heightCm, card.weight, card.bodyText]);
  assert.deepEqual(r.activePS, card.ps);
  assert.deepEqual(r.skippedPS, card.skipped);
});
test('every stat the calculator takes is read or asked for', () => {
  const want = Object.keys(E.DEFAULTS).filter(k => typeof E.DEFAULTS[k] === 'number' && k !== 'chemPoints').concat(E.EXT_STAT_IDS);
  assert.deepEqual([...new Set(want)].sort(), [...Object.keys(read(image(by('Messi'))).stats), 'heightCm', 'weight'].sort());
});
test('body type: Lean, Normal and Stocky fill in, Unique has to be picked by hand', () => {
  assert.equal(read(image(by('Carreras'))).buildType, 'lean');
  assert.equal(C.buildOf('Avg & Normal'), 'normal'); assert.equal(C.buildOf('Tall & Stocky'), 'stocky');
  const r = read(image(by('Messi')));
  assert.equal(r.buildType, null);
  assert.deepEqual(ids(r), ['buildType']);
  assert.match(C.missing(r)[0].msg, /Unique/); assert.match(C.missing(r)[0].msg, /couldn't be autofilled/);
});
test('a card without a weight asks for it', () => {
  const m = C.missing(read(image(by('Sawa'))));
  assert.deepEqual(m.map(x => x.id), ['weight']);
  assert.match(m[0].msg, /Weight isn't on this card.*couldn't be autofilled/);
});
test('a number that disagrees with its bar is left blank and asked for, never guessed', () => {
  const img = image(by('Carreras'));
  // Acceleration 91: cut its bar back to about 60.
  paint(img, 770 + 197, 155, 132, 7, 48);
  const r = read(img);
  assert.equal(r.stats.baseAccel, null);
  assert.equal(r.stats.baseSprint, 94);
  assert.deepEqual(ids(r), ['baseAccel']);
});
test('a covered number, height, body type and AcceleRATE are each asked for', () => {
  const img = image(by('Carreras'));
  paint(img, 1427, 178, 60, 40); paint(img, 60, 926, 620, 86); paint(img, 940, 272, 170, 40);
  const r = read(img);
  assert.deepEqual(ids(r).sort(), ['accelType', 'buildType', 'finishing', 'heightCm', 'weight']);
  C.missing(r).forEach(m => assert.match(m.msg, /couldn't be autofilled/));
});
test('an icon it does not know is counted, not matched to the nearest', () => {
  const img = image(by('Carreras'));
  paint(img, 270, 785, 44, 24, 30); // blot out most of the third icon's drawing
  const r = read(img);
  assert.equal(r.unreadPS, 1);
  assert.ok(!r.activePS.includes('intercept_ps'));
  assert.equal(r.activePS.length, by('Carreras').ps.length - 1);
});
test('other pictures are turned away', () => {
  const blank = paint({ w: W, h: H, data: new Uint8ClampedArray(W * H * 4) }, 0, 0, W, H);
  assert.deepEqual([read(blank).ok, read(blank).error], [false, 'layout']);
  const noise = { w: W, h: H, data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => (i * 7919) % 256) };
  assert.equal(read(noise).ok, false);
  assert.equal(C.sizeProblem(1920, 1080), null); assert.equal(C.sizeProblem(3840, 2160), null);
  assert.equal(C.sizeProblem(1280, 720), 'small'); assert.equal(C.sizeProblem(1080, 1920), 'shape');
});
test('a card whose stat names differ, such as a goalkeeper\'s, is turned away even with bars in the same places', () => {
  const img = image(by('Messi'));
  for (const x of [770, 1152, 1534]) for (const y of [128, 640]) paint(img, x - 4, y - 18, 200, 36);
  assert.deepEqual([read(img).ok, read(img).error], [false, 'layout']);
});
test('a women\'s card is suspected when only the women\'s limits give the AcceleRATE shown', () => {
  const fits = c => C.looksWomen(read(image(by(c))), E);
  assert.equal(fits('Sawa'), true);
  for (const c of ['Messi', 'Carreras', 'Mbappe']) assert.equal(fits(c), false, c);
});
