/**
 * js/showcase/worker.js
 * Layer: showcase (module worker entry). Loads the data and runs the app's engine off the page's main
 * thread, so scoring never holds up a scroll. Request { id, type, payload } -> { id, result } or
 * { id, error: { message } }. Types:
 *   load   { useSnapshot }   -> fixtures, ratings and where the data came from
 */

import { loadShowcaseData } from './data.js';
import { SHOWCASE_HORIZON, buildRatings, buildTags, openingRating } from './model.js';

async function load({ useSnapshot }) {
  const { season, ctx, source, at, shots } = await loadShowcaseData({ useSnapshot });
  const tags = buildTags(season, ctx);
  const ratings = buildRatings(tags);
  return {
    source, at, shots, tags, ratings,
    opening: openingRating(ratings),
    gws: [ctx.currentGw, ctx.currentGw + SHOWCASE_HORIZON.gws - 1],
  };
}

const HANDLERS = { load };

self.onmessage = async ({ data: { id, type, payload } }) => {
  try {
    self.postMessage({ id, result: await HANDLERS[type](payload ?? {}) });
  } catch (err) {
    self.postMessage({ id, error: { message: err?.message ?? String(err) } });
  }
};
