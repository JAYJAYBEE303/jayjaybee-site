/**
 * tests/modules/counterNotice.test.js
 * js/modules/counterNotice.js: the red bar above the Matchup page's
 * Counter-matchups while its data is unavailable, and the source line under
 * them once it is loaded. Pure-function tests only (CONVENTIONS §3.3).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { counterNoticeHTML, counterSourceHTML } from '../../js/modules/counterNotice.js';

// store.getCounterIndex() once api.js fetchCounterIndex has loaded.
const INDEX = {
  season: '2026', source: 'fotmob', generatedAt: '2026-11-30T15:04:05.000Z', matchesIncluded: 130,
  clubs: [], constants: { source: 'fotmob', provisional: false },
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('shows the bar when the counter data could not be loaded', () => {
  const html = counterNoticeHTML(null);
  assert.match(html, /class="alert"/);
  assert.match(text(html), /Counter-matchup data is unavailable/);
  assert.doesNotMatch(html, /Understat/);
});

test('shows no bar once the counter data is loaded - the bar removes itself on recovery', () => {
  assert.equal(counterNoticeHTML(INDEX), '');
});

test('the bar is announced as a note and its icon is hidden from assistive tech', () => {
  const html = counterNoticeHTML(null);
  assert.match(html, /role="note"/);
  assert.match(html, /class="alert__i" aria-hidden="true"/);
});

test('names the source and the build date once loaded', () => {
  assert.equal(text(counterSourceHTML(INDEX)), 'Shot data: FotMob (Opta xG), updated 30 Nov 2026');
});

test('flags a provisional calibration', () => {
  const html = counterSourceHTML({ ...INDEX, constants: { provisional: true } });
  assert.match(text(html), /updated 30 Nov 2026 · calibration provisional$/);
});

test('shows no source line without data', () => {
  assert.equal(counterSourceHTML(null), '');
});
