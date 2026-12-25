/**
 * js/showcase/shards.js
 * Layer: showcase geometry. Cuts a drawn numeral into an exact number of slanted pieces, each holding
 * about the same amount of ink. Pure apart from the scratch canvas it draws on.
 */

/** Horizontal drift per unit of height: the lean of the app's slabs. */
const SLANT = 0.32;

/** The cut is worked out on a drawing this tall; the pieces are scaled back up. */
const PLAN_HEIGHT = 160;

function inkMask(text, font, metrics, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(metrics.width * scale);
  canvas.height = Math.ceil(metrics.height * scale);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(scale, scale);
  g.font = font;
  g.fillText(text, metrics.left, metrics.ascent);
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
  const ink = [];
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      // u is x with the slant taken out, so a slanted cut is a straight line in (u, y).
      if (data[(y * canvas.width + x) * 4 + 3] > 100) ink.push({ u: x + SLANT * y, y });
    }
  }
  return ink;
}

/** Split one piece across its longer side so both halves hold the same ink. */
function halve({ ink }) {
  const us = ink.map(p => p.u), ys = ink.map(p => p.y);
  const range = values => values.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
  const [uLo, uHi] = range(us), [yLo, yHi] = range(ys);
  const axis = uHi - uLo > yHi - yLo ? 'u' : 'y';
  const sorted = [...ink].sort((a, b) => a[axis] - b[axis]);
  const cut = sorted[Math.floor(sorted.length / 2)][axis];
  return { axis, cut, low: ink.filter(p => p[axis] < cut), high: ink.filter(p => p[axis] >= cut) };
}

/** The ink box of `text` in `font`, measured from its baseline and pen position. */
export function measureInk(text, font) {
  const g = document.createElement('canvas').getContext('2d');
  g.font = font;
  const m = g.measureText(text);
  return {
    left: m.actualBoundingBoxLeft, ascent: m.actualBoundingBoxAscent,
    width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
    height: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
  };
}

/**
 * Cut `text` into `count` pieces.
 * @returns {Array<{ x: number, y: number, w: number, h: number, clip: string }>}
 *   boxes relative to the ink box's top left, in CSS pixels, with the slanted outline to clip to
 */
export function cutNumeral(text, font, count) {
  const metrics = measureInk(text, font);
  const scale = PLAN_HEIGHT / metrics.height;
  const ink = inkMask(text, font, metrics, scale);
  const everything = {
    ink, u0: 0, u1: (metrics.width + SLANT * metrics.height) * scale, y0: 0, y1: metrics.height * scale,
  };
  const pieces = [everything];
  while (pieces.length < count) {
    pieces.sort((a, b) => b.ink.length - a.ink.length);
    const piece = pieces.shift();
    const { axis, cut, low, high } = halve(piece);
    if (!low.length || !high.length) { pieces.push(piece); break; }
    pieces.push(
      { ...piece, ink: low, [axis === 'u' ? 'u1' : 'y1']: cut },
      { ...piece, ink: high, [axis === 'u' ? 'u0' : 'y0']: cut },
    );
  }
  return pieces.map(({ u0, u1, y0, y1 }) => {
    const [a, b, top, bottom] = [u0, u1, y0, y1].map(v => v / scale);
    const x = a - SLANT * bottom, right = b - SLANT * top;
    const at = (px, py) => `${(px - x).toFixed(1)}px ${(py - top).toFixed(1)}px`;
    return {
      x, y: top, w: right - x, h: bottom - top,
      clip: `polygon(${at(a - SLANT * top, top)}, ${at(right, top)}, ${at(b - SLANT * bottom, bottom)}, ${at(x, bottom)})`,
    };
  });
}

/** The numeral as an image URL, tight to its ink box, for the pieces to show slices of. */
export async function drawNumeral(text, font, colour, pixelRatio) {
  const metrics = measureInk(text, font);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(metrics.width * pixelRatio);
  canvas.height = Math.ceil(metrics.height * pixelRatio);
  const g = canvas.getContext('2d');
  g.scale(pixelRatio, pixelRatio);
  g.font = font;
  g.fillStyle = colour;
  g.fillText(text, metrics.left, metrics.ascent);
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  return { url: URL.createObjectURL(blob), width: metrics.width, height: metrics.height };
}
