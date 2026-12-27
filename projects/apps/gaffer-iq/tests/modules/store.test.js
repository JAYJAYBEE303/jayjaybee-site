/**
 * tests/modules/store.test.js
 * Season freshness: a season kept in sessionStorage must not stand in for live
 * data forever, nor reach the modules ahead of the rest of the data. Node has no
 * sessionStorage, so a stub stands in for it where a reload is exercised.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { store } from '../../js/store.js';
import { SEASON_MAX_AGE_MS } from '../../js/config.js';

/** The store as a page load finds it, with `at` as the fetch time of the season kept in the tab. */
async function reloadedWith(at) {
  const kept = JSON.stringify({ at, data: { players: [], teams: [{ id: 1 }] } });
  globalThis.sessionStorage = { getItem: k => (/season/.test(k) ? kept : null), setItem() {}, removeItem() {} };
  try { return (await import(`../../js/store.js?reload=${reloads += 1}`)).store; }
  finally { delete globalThis.sessionStorage; }
}
let reloads = 0;
const AT = 1_800_000_000_000;

test('a kept season stands in for a fetch within the maximum age', async () => {
  const reloaded = await reloadedWith(AT);
  assert.equal(reloaded.hasKeptSeason(AT + SEASON_MAX_AGE_MS - 1), true);
});

test('a kept season past the maximum age is refetched', async () => {
  // Before this, a reload in the same tab reused prices, flags and transfer
  // counts from however long ago the tab first loaded them.
  assert.equal((await reloadedWith(AT)).hasKeptSeason(AT + SEASON_MAX_AGE_MS + 1), false);
  assert.equal((await reloadedWith(undefined)).hasKeptSeason(AT), false);
});

test('modules cannot see a kept season until it is restored', async () => {
  // A module that found it on load rendered blanks, and "data is unavailable"
  // for payloads that were still on their way.
  const reloaded = await reloadedWith(AT);
  assert.equal(reloaded.isFresh(), false);
  assert.equal(reloaded.getSeason(), null);
  reloaded.restoreSeason();
  assert.equal(reloaded.isFresh(), true);
  assert.equal(reloaded.getTeams().length, 1);
  assert.equal(reloaded.getLastRefreshAt(), AT);
});

test('isFresh still reports a loaded season however old it is', t => {
  // Modules read isFresh() as "is there a season to render from": an age
  // limit here would switch the Ranker and Matchup off an hour into an open tab.
  store.setSeason({ players: [] });
  t.mock.timers.enable({ apis: ['Date'], now: store.getLastRefreshAt() + 10 * SEASON_MAX_AGE_MS });
  assert.equal(store.isFresh(), true);
});

test('isFresh rejects an empty store', () => {
  store.clearCache();
  assert.equal(store.isFresh(), false);
});
