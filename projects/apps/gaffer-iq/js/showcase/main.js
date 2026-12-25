/**
 * js/showcase/main.js
 * Layer: showcase entry. Owns the page's state and wires its controls. Data and scoring come from
 * js/showcase/worker.js; drawing is in stage.js (the signature moment) and sections.js (the rest).
 *
 * Flow: the hero is static markup and shows at once. The worker's answer fills the rack and sections;
 * GSAP, if it arrives in time and motion is wanted, turns the first screen into the pinned stage.
 * Add ?data=snapshot to the address to see the page on its fallback data.
 */

import { saveTeamId } from '../squadImport.js';
import { createStage } from './stage.js';
import {
  dayAndTimeOf, dayOf, esc, fixtureName, money, radiosHTML, setHTML, ticketHTML,
} from './html.js';
import {
  openFactor, renderFixtureOptions, renderMove, renderPicks, renderPlan, renderRun, renderWhy,
} from './sections.js';

const GSAP_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/index.js';
const SCROLL_TRIGGER_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/ScrollTrigger.js';

/** Motion needs a willing visitor and a screen tall enough to hold a pinned rack. */
const WANTS_MOTION = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 540px)');

const RESIZE_WAIT_MS = 150;
const POSITIONS = [['GKP', 'Keepers'], ['DEF', 'Defenders'], ['MID', 'Midfielders'], ['FWD', 'Forwards']];
const OPENING_BUDGET = 8;

const el = id => document.getElementById(id);

// ─── Worker ──────────────────────────────────────────────────────────────────

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const waiting = new Map();
let lastRequest = 0;

worker.onmessage = ({ data: { id, result, error } }) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (error) reject(Object.assign(new Error(error.message), { status: error.status }));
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
  tag: null,           // the fixture the visitor carries down the page
  position: 'MID',
  budget: OPENING_BUDGET,
  plan: null,
  mode: null,
  isBreakWanted: false, // "Break it open" pressed before there was anything to break
};
const stage = createStage({ onSelect: id => selectTag(state.data.tags.find(t => t.id === id)) });

// ─── The rack and the carried fixture ────────────────────────────────────────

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
  const { tags, runs, gws, shots } = state.data;
  const other = tags.find(t => t.fixtureId === tag.fixtureId && t.id !== tag.id);
  const [home, away] = tag.isHome ? [tag, other] : [other, tag];
  stage.select(tag);

  const carried = el('carried');
  carried.hidden = false;
  carried.dataset.band = tag.band;
  carried.setAttribute('aria-label', `Your fixture: ${fixtureName(tag)}. ${tag.club.name} score ${tag.score}. See why`);
  setHTML(carried, ticketHTML(tag));

  renderWhy(tag, home, away, { shots });
  el('why-fixture').value = tag.fixtureId;
  renderRun(tag, tags.filter(t => t.club.id === tag.club.id), runs, gws);
  const club = document.querySelector(`#clubs input[value="${tag.club.id}"]`);
  if (club) club.checked = true;
}

// ─── The players ─────────────────────────────────────────────────────────────

const _picks = new Map();

async function showPicks() {
  const { position } = state;
  if (!_picks.has(position)) {
    el('picks').setAttribute('aria-busy', 'true');
    _picks.set(position, await ask('picks', { position }));
  }
  if (position !== state.position) return;   // the visitor has moved on
  const picks = _picks.get(position);
  const prices = picks.map(p => p.price);
  const slider = el('budget');
  slider.min = Math.ceil(Math.min(...prices) * 2) / 2;
  slider.max = Math.ceil(Math.max(...prices) * 2) / 2;
  slider.value = state.budget;
  paintPicks();
}

function paintPicks() {
  const slider = el('budget');
  const budget = Number(slider.value);
  const [firstGw, lastGw] = state.data.gws;
  slider.setAttribute('aria-valuetext', money(budget));
  slider.style.setProperty('--fill', `${((budget - slider.min) / (slider.max - slider.min || 1)) * 100}%`);
  el('budget-out').textContent = money(budget);
  el('shop-sub').textContent = `The app's Value score for GW${firstGw}-${lastGw}: form, fixtures, matchup and minutes. `
    + 'Fit players averaging 45 minutes or more a gameweek.';
  renderPicks(_picks.get(state.position), budget);
}

// ─── Your team ───────────────────────────────────────────────────────────────

function showPlan(plan) {
  state.plan = plan;
  renderPlan(plan);
  // Open on a view with a move to show, if any has one.
  state.mode = (plan.modes.find(m => m.call !== 'roll') ?? plan.modes[0]).id;
  el('modes').innerHTML = radiosHTML('mode', plan.modes.map(m => ({
    value: m.id, label: m.id === 'funds' ? 'Funds' : m.label, title: m.label,
  })), state.mode);
  renderMove(plan.modes.find(m => m.id === state.mode));
  el('import-reset').hidden = !plan.team;
}

function setImportError(message) {
  const field = el('team-id');
  el('team-error').textContent = message;
  field.setAttribute('aria-invalid', String(Boolean(message)));
  field.setAttribute('aria-describedby', message ? 'team-error team-help' : 'team-help');
  if (message) field.focus();
}

/** Why an import failed, and what to do about it. */
function importFailure(err, teamId) {
  if (err.status === 404) return `FPL has no squad for team ${teamId}. Check the number on your Points page and try again.`;
  return "FPL didn't answer in time. Your number may be fine, so try again in a minute.";
}

async function importTeam(teamId) {
  const go = el('import-go');
  setImportError('');
  go.disabled = true;
  go.textContent = 'Fetching your squad';
  el('plan').setAttribute('aria-busy', 'true');
  try {
    showPlan(await ask('plan', { teamId }));
    saveTeamId(teamId);
    el('team-sub').textContent = 'Your squad from the last deadline, planned for the next one. The app will have your Team ID ready.';
    el('xi').scrollIntoView({ block: 'nearest' });
  } catch (err) {
    setImportError(importFailure(err, teamId));
  } finally {
    go.disabled = false;
    go.textContent = 'Use my team';
    el('plan').setAttribute('aria-busy', 'false');
  }
}

// ─── Where the data came from ────────────────────────────────────────────────

function renderSources({ source, at, shots }) {
  const isLive = source === 'live';
  const shotLine = shots.generatedAt
    ? ` Shot data runs to ${dayOf(shots.generatedAt)}, ${shots.matches} matches a club.` : ' Shot data is missing, so scores leave it out.';
  el('sources').textContent = (isLive
    ? `Players, prices and fixtures: live from FPL, ${dayAndTimeOf(at)}.`
    : `Players, prices and fixtures: a snapshot from ${dayAndTimeOf(at)}.`) + shotLine;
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
  _picks.clear();
  state.tag = null;
  renderSources(data);
  renderFixtureOptions(data.tags);
  el('clubs').innerHTML = radiosHTML('club', [...data.runs]
    .sort((a, b) => a.club.name.localeCompare(b.club.name))
    .map(({ club }) => ({ value: club.id, label: club.short, title: club.name })), null);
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

  const squad = ask('plan', {}).then(showPlan);
  const shop = showPicks();
  for (const [what, job] of [['squad', squad], ['players', shop]]) {
    job.catch(err => console.error(`[showcase] ${what} failed:`, err.message));
  }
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
  for (const section of document.querySelectorAll('.sec')) {
    ScrollTrigger.create({ trigger: section, start: 'top 70%', once: true, onEnter: () => section.classList.add('is-in') });
  }
  stage.startMotion(gsap, ScrollTrigger);
}

function stopMotion() {
  if (!isMoving()) return;
  stage.stopMotion();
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

  el('why-fixture').addEventListener('change', e => {
    const sides = state.data.tags.filter(t => t.fixtureId === Number(e.target.value));
    selectTag(sides.find(t => t.club.id === state.tag.club.id) ?? sides.find(t => t.isHome));
  });
  el('factors').addEventListener('click', e => {
    const row = e.target.closest('.factor__b')?.parentElement;
    if (row) openFactor(row.dataset.key, { toggle: true });
  });

  el('clubs').addEventListener('change', e => {
    selectTag(state.data.tags.find(t => t.club.id === Number(e.target.value)));
  });

  el('shop-form').addEventListener('submit', e => e.preventDefault());
  el('positions').innerHTML = radiosHTML('position', POSITIONS.map(([value, title]) => ({ value, label: value, title })), state.position);
  el('positions').addEventListener('change', e => {
    state.position = e.target.value;
    showPicks().catch(err => console.error('[showcase] players failed:', err.message));
  });
  el('budget').addEventListener('input', e => {
    state.budget = Number(e.target.value);
    paintPicks();
  });

  el('modes').addEventListener('change', e => {
    state.mode = e.target.value;
    renderMove(state.plan.modes.find(m => m.id === state.mode));
  });
  el('import').addEventListener('submit', e => {
    e.preventDefault();
    const field = el('team-id');
    const typed = field.value.trim();
    if (!/^[1-9]\d{0,7}$/.test(typed)) {
      setImportError('Enter your Team ID as a number, up to 8 digits.');
      return;
    }
    if (state.data) importTeam(Number(typed));
  });
  el('team-id').addEventListener('input', () => { if (el('team-error').textContent) setImportError(''); });
  el('import-reset').addEventListener('click', async () => {
    showPlan(await ask('plan', {}));
    el('team-id').value = '';
    el('team-id').focus();
    el('team-sub').textContent = "Enter your Team ID for your own captain, XI and next move. Until then, here is a legal squad of FPL's most-owned players.";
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
wireControls();
load({ useSnapshot: new URLSearchParams(location.search).get('data') === 'snapshot' });
startMotion();
