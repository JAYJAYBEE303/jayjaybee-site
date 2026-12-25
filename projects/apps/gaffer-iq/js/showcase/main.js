/**
 * js/showcase/main.js
 * Layer: showcase entry. Owns the page's state and wires its controls. Data and scoring come from
 * js/showcase/worker.js; drawing is in stage.js (the number that breaks into a rack) and
 * tour.js (the app's pages as slabs).
 *
 * Flow: the hero is static markup and shows at once. The worker's answer fills the rack; GSAP, if it
 * arrives in time and motion is wanted, turns the rack and the tour into pinned, scroll-driven scenes.
 * Add ?data=snapshot to the address to see the page on its fallback data.
 */

import { dayAndTimeOf, dayOf, esc, radiosHTML } from './html.js';
import { CAPTURED } from './screens.js';
import { createStage } from './stage.js';
import { createTour, renderShelf } from './tour.js';

const GSAP_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/index.js';
const SCROLL_TRIGGER_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/ScrollTrigger.js';

/** Motion needs a willing visitor and a screen tall enough to hold a pinned rack. */
const WANTS_MOTION = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 540px)');

const RESIZE_WAIT_MS = 150;

const el = id => document.getElementById(id);

// ─── Worker ──────────────────────────────────────────────────────────────────

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const waiting = new Map();
let lastRequest = 0;

worker.onmessage = ({ data: { id, result, error } }) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (error) reject(new Error(error.message));
  else resolve(result);
};
// The worker's own script failed to load or parse: nothing it was asked will be answered.
worker.onerror = () => {
  for (const { reject } of waiting.values()) reject(new Error('The scoring worker did not start'));
  waiting.clear();
};

function ask(type, payload) {
  const id = ++lastRequest;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, type, payload });
  });
}

// ─── State ───────────────────────────────────────────────────────────────────

const state = {
  data: null,          // the worker's 'load' answer
  rating: null,        // the FPL rating on the rack
  tag: null,           // the fixture picked on it
  isBreakWanted: false, // "Break it open" pressed before there was anything to break
};
const stage = createStage({ onSelect: id => selectTag(state.data.tags.find(t => t.id === id)) });
const tour = createTour();

// ─── The rack ────────────────────────────────────────────────────────────────

const tagsRated = rating => state.data.tags.filter(t => t.rating === rating);
const hardest = tags => tags.reduce((low, t) => (t.score < low.score ? t : low));

function showRating(rating, { replay = false } = {}) {
  state.rating = rating;
  const tags = tagsRated(rating);
  const { count, low, high } = state.data.ratings.find(r => r.rating === rating);
  const [firstGw, lastGw] = state.data.gws;
  el('hero-sub').textContent = `FPL gives ${count} fixtures a ${rating} over the next five gameweeks. Gaffer IQ scores them from ${low} to ${high}.`;
  el('wall-h').textContent = `FPL calls all ${count} of these a ${rating}`;
  el('wall-sub').textContent = `Every club's fixtures rated ${rating} in GW${firstGw}-${lastGw}, by Gaffer IQ score. Hardest on the left. Tap one.`;
  if (state.tag?.rating !== rating) selectTag(hardest(tags));
  stage.setRating(rating, tags, state.tag, { replay });
}

function selectTag(tag) {
  state.tag = tag;
  stage.select(tag);
}

// ─── Where the data came from ────────────────────────────────────────────────

function renderSources({ source, at, shots }) {
  const isLive = source === 'live';
  const shotLine = shots.generatedAt
    ? ` Shot data runs to ${dayOf(shots.generatedAt)}, ${shots.matches} matches a club.` : ' Shot data is missing, so scores leave it out.';
  const screenLine = ` The app's screens are pictures taken on ${dayOf(CAPTURED.at)}.`;
  el('sources').textContent = (isLive
    ? `Fixtures and their scores: live from FPL, ${dayAndTimeOf(at)}.`
    : `Fixtures and their scores: a snapshot from ${dayAndTimeOf(at)}.`) + shotLine + screenLine;
  showNotice(isLive ? '' : `Snapshot from ${dayOf(at)}. Live FPL data didn't load.`, 'Try live');
}

/** The strip under the top bar. The page makes room for it, so it never covers a heading. */
function showNotice(message, retryLabel) {
  const notice = el('notice');
  notice.hidden = !message;
  notice.innerHTML = message
    ? `<span>${esc(message)}</span> <button type="button" class="link" data-retry>${retryLabel}</button>` : '';
  document.documentElement.style.setProperty('--notice-h', `${notice.offsetHeight}px`);
}

function renderFailure() {
  document.body.dataset.state = 'failed';
  stopMotion();   // nothing to break open
  showNotice("The fixtures didn't load, so there is nothing to score yet.", 'Try again');
  el('wall-sub').textContent = 'No data yet. Try again, or open the app.';
  el('sources').textContent = 'No data loaded.';
}

// ─── Loading ─────────────────────────────────────────────────────────────────

async function load({ useSnapshot }) {
  document.body.dataset.state = 'loading';
  try {
    state.data = await ask('load', { useSnapshot });
  } catch (err) {
    console.error('[showcase] nothing to show:', err.message);
    renderFailure();
    return;
  }
  const { data } = state;
  state.tag = null;
  renderSources(data);
  el('ratings-row').innerHTML = radiosHTML('rating',
    data.ratings.map(({ rating }) => ({ value: rating, label: rating })), data.opening);
  document.body.dataset.state = 'ready';
  showRating(data.opening);
  if (state.isBreakWanted) {
    state.isBreakWanted = false;
    el('break').textContent = 'Break it open';
    el('break').click();
  }
  if (motion) startMotion();   // a retry after a failure, which had stopped it
}

// ─── Motion ──────────────────────────────────────────────────────────────────

let motion = null;

const isMoving = () => document.documentElement.classList.contains('is-motion');

/** The stage size the rack was last laid out for. Unpinned, only its width matters. */
let _laidOutAt = '';

function stageSize() {
  const { offsetWidth, offsetHeight } = document.querySelector('.stage__pin');
  return isMoving() ? `${offsetWidth}x${offsetHeight}` : `${offsetWidth}`;
}

async function loadGsap() {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import(GSAP_URL), import(SCROLL_TRIGGER_URL)]);
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  return { gsap, ScrollTrigger };
}

/** Pin the stage. Skipped once the visitor is past the first screen: it would move the page under them. */
async function startMotion() {
  if (!WANTS_MOTION.matches) return;
  try {
    motion ??= await loadGsap();
  } catch {
    return;   // no CDN: the page is already complete without it
  }
  await document.fonts.ready;
  if (!WANTS_MOTION.matches || isMoving() || document.body.dataset.state === 'failed' || scrollY > innerHeight * 0.5) return;
  const { gsap, ScrollTrigger } = motion;
  document.documentElement.classList.add('is-motion');
  _laidOutAt = stageSize();
  stage.startMotion(gsap, ScrollTrigger);
  tour.startMotion(gsap, ScrollTrigger);
}

function stopMotion() {
  if (!isMoving()) return;
  stage.stopMotion();
  tour.stopMotion();
  motion.ScrollTrigger.getAll().forEach(trigger => trigger.kill());
  document.documentElement.classList.remove('is-motion');
}

// ─── Controls ────────────────────────────────────────────────────────────────

const smooth = () => (WANTS_MOTION.matches ? 'smooth' : 'auto');

function wireControls() {
  el('break').addEventListener('click', e => {
    e.preventDefault();
    if (!state.data) {
      state.isBreakWanted = true;
      el('break').textContent = 'Loading fixtures';
      return;
    }
    const focusRack = () => {
      el('wall').inert = false;
      el('wall').focus({ preventScroll: true });
    };
    scrollTo({ top: stage.settledOffset(), behavior: smooth() });
    // The rack takes focus once it is there: mid-scroll it is still switched off.
    if (WANTS_MOTION.matches) addEventListener('scrollend', focusRack, { once: true });
    else focusRack();
  });

  el('ratings').addEventListener('change', e => showRating(Number(e.target.value), { replay: true }));

  document.addEventListener('click', e => {
    const link = e.target.closest('[data-tour]');
    if (!link) return;
    e.preventDefault();
    tour.go(link.dataset.tour);
  });

  el('notice').addEventListener('click', e => { if (e.target.closest('[data-retry]')) load({ useSnapshot: false }); });

  WANTS_MOTION.addEventListener('change', () => (WANTS_MOTION.matches ? startMotion() : stopMotion()));

  // The pinned screen is sized in svh, so a phone's address bar sliding away does not trigger this.
  let settle;
  new ResizeObserver(() => {
    if (stageSize() === _laidOutAt) return;
    clearTimeout(settle);
    settle = setTimeout(() => { _laidOutAt = stageSize(); stage.resize(); }, RESIZE_WAIT_MS);
  }).observe(document.querySelector('.stage__pin'));
}

_laidOutAt = stageSize();
renderShelf(el('shelf'));
wireControls();
load({ useSnapshot: new URLSearchParams(location.search).get('data') === 'snapshot' });
startMotion();
