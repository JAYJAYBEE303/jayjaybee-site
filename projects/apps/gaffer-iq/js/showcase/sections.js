/**
 * js/showcase/sections.js
 * Layer: showcase view. One render function per section below the stage. Each takes plain data from the
 * worker and writes its own part of the page; none keeps state or asks for data.
 */

import { WEIGHTS, FORM_WINDOW_GWS } from '../config.js';
import { BAND_LABEL, dayOf, esc, fixtureName, money, ordinal, setHTML } from './html.js';

const el = id => document.getElementById(id);

const CHEVRON = '<svg class="chev" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5"/></svg>';

// ─── Why ─────────────────────────────────────────────────────────────────────

/** The app's own names for the factors (js/modules/matchup.js). */
const FACTOR_LABEL = {
  baseDifficulty: 'Base FPL Difficulty', counterMatchup: 'Counter-Matchup', teamForm: 'Team Form',
  history: 'H2H History', homeAway: 'Home/Away Split',
};

const factorOf = (tag, key) => tag.factors.find(f => f.key === key);

const NOTES = {
  baseDifficulty: (home, away) => {
    const strength = tag => factorOf(tag, 'baseDifficulty').facts.strength;
    return `How strong the opponent is, from FPL's own team ratings: ${away.club.name} rate ${strength(home)} out of 100, `
      + `${home.club.name} ${strength(away)}. The bars show it the other way up, so a weaker opponent means a longer bar.`;
  },
  counterMatchup: (home, away, { shots }) => (factorOf(home, 'counterMatchup').value === null
    ? 'There is no shot data for this pairing, so it is left out of the score.'
    : 'How each side creates chances against how the other gives them up: set pieces, quick attacks and shots from inside the box.'
      + `${shots.generatedAt ? ` Shot data runs to ${dayOf(shots.generatedAt)}.` : ''}`),
  teamForm: () => `The last ${FORM_WINDOW_GWS} league results. Beating a strong side counts for more than beating a weak one.`,
  history: (home, away) => {
    const { meetings } = factorOf(home, 'history').facts;
    const points = tag => factorOf(tag, 'history').facts.points;
    return factorOf(home, 'history').value === null
      ? 'These two have barely met in recent seasons, so this is left out of the score.'
      : `Over the last ${meetings} league meetings, ${home.club.name} took ${points(home)} points and ${away.club.name} ${points(away)}.`;
  },
  homeAway: (home, away) => {
    const { homePpg } = factorOf(home, 'homeAway').facts, { awayPpg } = factorOf(away, 'homeAway').facts;
    return Number.isFinite(homePpg) && Number.isFinite(awayPpg)
      ? `${home.club.name} average ${homePpg.toFixed(1)} points a game at home. ${away.club.name} average ${awayPpg.toFixed(1)} away.`
      : 'How much each side depends on playing at home.';
  },
};

/** The factor that moves this score most: the widest gap between the sides, by weight. */
export function decidingFactor(home, away) {
  const pull = f => (f.value === null ? 0 : f.weight * Math.abs(f.value - (factorOf(away, f.key).value ?? f.value)));
  return [...home.factors].sort((a, b) => pull(b) - pull(a))[0].key;
}

function sideHTML(tag, side) {
  return `<div class="duel__s duel__s--${side}" data-band="${tag.band}">`
    + `<p class="duel__t">${esc(tag.club.name)}<span>${tag.isHome ? 'Home' : 'Away'}, FPL ${tag.rating}</span></p>`
    + `<p class="duel__n"><span class="big" data-n="${tag.score}">${tag.score}</span></p>`
    + `<p class="duel__b">${BAND_LABEL[tag.band]}</p></div>`;
}

const barHTML = (value, side) => `<span class="fbar fbar--${side}${value === null ? ' is-out' : ''}">`
  + `<i style="--v:${(value ?? 0) / 100}"></i></span>`;

/** Build the five rows once; later fixtures only move the bars, so they glide between values. */
function buildFactorRows(home) {
  el('factors').innerHTML = home.factors.map(({ key }) => `<li class="factor" data-key="${key}">`
    + `<button type="button" class="factor__b" aria-expanded="false" aria-controls="note-${key}">`
    + `<span class="factor__name">${FACTOR_LABEL[key]} <small>${Math.round(WEIGHTS[key] * 100)}%</small>${CHEVRON}</span>`
    + `<span class="factor__v" data-side="h"></span>${barHTML(null, 'h')}${barHTML(null, 'a')}<span class="factor__v" data-side="a"></span>`
    + `</button><p class="factor__note" id="note-${key}" hidden></p></li>`).join('');
}

export function renderWhy(tag, home, away, { shots }) {
  el('why-h').textContent = `Why ${tag.club.name} get ${tag.score}`;
  setHTML(el('duel'), sideHTML(home, 'h') + sideHTML(away, 'a'));
  if (!el('factors').children.length) buildFactorRows(home);
  for (const row of el('factors').children) {
    const { key } = row.dataset;
    const values = { h: factorOf(home, key).value, a: factorOf(away, key).value };
    for (const side of ['h', 'a']) {
      const value = values[side], other = values[side === 'h' ? 'a' : 'h'];
      const bar = row.querySelector(`.fbar--${side}`);
      row.querySelector(`[data-side="${side}"]`).textContent = value ?? 'Left out';
      bar.classList.toggle('is-out', value === null);
      bar.classList.toggle('is-ahead', value !== null && value > (other ?? -1));
      bar.firstElementChild.style.setProperty('--v', (value ?? 0) / 100);
    }
    row.querySelector('.factor__note').textContent = NOTES[key](home, away, { shots });
  }
  openFactor(decidingFactor(home, away));
}

/** One factor open at a time; asking for the open one closes it. */
export function openFactor(key, { toggle = false } = {}) {
  for (const row of el('factors').children) {
    const button = row.querySelector('.factor__b');
    const isOpen = row.dataset.key === key && !(toggle && button.getAttribute('aria-expanded') === 'true');
    button.setAttribute('aria-expanded', String(isOpen));
    row.querySelector('.factor__note').hidden = !isOpen;
  }
}

export function renderFixtureOptions(tags) {
  const homes = tags.filter(t => t.isHome);
  const gws = [...new Set(homes.map(t => t.gw))];
  el('why-fixture').innerHTML = gws.map(gw => `<optgroup label="Gameweek ${gw}">${homes.filter(t => t.gw === gw)
    .map(t => `<option value="${t.fixtureId}">${esc(fixtureName(t))}</option>`).join('')}</optgroup>`).join('');
}

// ─── The run ─────────────────────────────────────────────────────────────────

/** A rank said from its nearer end: kindest, 3rd kindest, 2nd hardest. */
function standing(rank, count) {
  const isKind = rank <= count / 2;
  const place = isKind ? rank : count + 1 - rank;
  return `${place === 1 ? '' : `${ordinal(place)} `}${isKind ? 'kindest' : 'hardest'}`;
}

export function renderRun(tag, clubTags, runs, [firstGw, lastGw]) {
  const run = runs.find(r => r.club.id === tag.club.id);
  el('run-h').textContent = clubTags.length === 5 ? `${tag.club.name}: next five` : `${tag.club.name}: GW${firstGw}-${lastGw}`;
  el('run-sub').textContent = `${tag.club.name} average ${run.average} over GW${firstGw}-${lastGw}. `
    + `That is the ${standing(run.rank, runs.length)} run of the ${runs.length} clubs.`;
  el('run-cols').innerHTML = clubTags.map(t => `<li class="col" data-band="${t.band}"${t.id === tag.id ? ' data-on' : ''}>`
    + `<span class="col__bar" style="--v:${t.score / 100}"><i></i><b class="col__n">${t.score}</b></span>`
    + `<span class="col__o">${esc(t.opponent.short)} <small>${t.isHome ? 'H' : 'A'}</small></span>`
    + `<span class="col__g">GW${t.gw}</span><span class="col__f">FPL ${t.rating}</span></li>`).join('');
}

// ─── The players ─────────────────────────────────────────────────────────────

export const PICKS_SHOWN = 6;

export function renderPicks(picks, budget) {
  const list = el('picks');
  list.setAttribute('aria-busy', 'false');
  const affordable = picks.filter(p => p.price <= budget + 0.001).slice(0, PICKS_SHOWN);
  setHTML(list, affordable.length
    ? affordable.map((p, i) => `<li class="ptag" style="--i:${i}"><p class="ptag__n">${esc(p.name)}</p>`
      + `<p class="ptag__c">${esc(p.club.name)}</p><p class="ptag__p">${money(p.price)}</p>`
      + `<p class="ptag__v" data-band="${p.band}"><b class="chip">${p.value}</b> Value</p>`
      + `<p class="ptag__s">${p.points} pts so far<br>Owned by ${p.ownership.toFixed(1)}%</p></li>`).join('')
    : `<li class="tags__none">Nobody who plays regularly costs ${money(budget)} or less here. Raise the budget.</li>`);
}

// ─── Your team ───────────────────────────────────────────────────────────────

const LINES = ['GKP', 'DEF', 'MID', 'FWD'];

function shirtHTML(p, plan) {
  const armband = p.id === plan.captainId ? '<abbr class="arm" title="Captain">C</abbr>'
    : p.id === plan.viceId ? '<abbr class="arm arm--v" title="Vice-captain">V</abbr>' : '';
  return `<li class="pl" data-pos="${p.position}">${armband}<b>${esc(p.name)}</b>`
    + `<span>${esc(p.club.short)}</span><span class="pl__x">${p.expected?.toFixed(1) ?? '-'}</span></li>`;
}

export function renderPlan(plan) {
  el('plan').setAttribute('aria-busy', 'false');
  const captain = plan.xi.find(p => p.id === plan.captainId);
  setHTML(el('xi'), `<h3 class="h3">${plan.team ? esc(plan.team.name) : 'Most-owned squad'}, GW${plan.planningGw}</h3>`
    + `<p class="cap">Captain <b>${esc(captain?.name ?? 'to be decided')}</b>. Numbers are expected points before the armband.</p>`
    + `<div class="turf">${LINES.map(line => `<ul class="line">${plan.xi.filter(p => p.position === line)
      .map(p => shirtHTML(p, plan)).join('')}</ul>`).join('')}</div>`
    + `<p class="h4">Bench</p><ul class="line line--bench">${plan.bench.map(p => shirtHTML(p, plan)).join('')}</ul>`);
}

/** What each planner view weighs, in the planner's own words. */
const MODE_BLURB = {
  now: 'The next gameweek only.',
  longterm: 'The next three gameweeks, evenly.',
  funds: 'Frees money for a better move, with little given up.',
};

const traderHTML = (word, p) => `<div class="trade trade--${word.toLowerCase()}"><span>${word}</span>`
  + `<b>${esc(p.name)}</b><small>${esc(p.club.name)}, ${money(p.price)}</small></div>`;

export function renderMove(mode) {
  const blurb = `<p class="move__blurb">${MODE_BLURB[mode.id] ?? ''}</p>`;
  if (mode.call === 'roll') {
    setHTML(el('move'), `${blurb}<p class="call">Hold</p>`
      + '<p>No transfer is worth more than keeping yours for next week. The planner says so when that is the answer.</p>');
    return;
  }
  const isWait = mode.call === 'wait';
  setHTML(el('move'), `${blurb}<p class="call">${isWait ? `Wait for GW${mode.waitGw}` : `+${mode.gain.toFixed(1)} <small>points better than holding</small>`}</p>`
    + `<div class="trades">${traderHTML('Sell', mode.out)}${traderHTML('Buy', mode.in)}</div>`
    + `<ul class="reasons">${mode.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`);
}
