/**
 * js/showcase/stage.js
 * Layer: showcase view. The signature moment: one numeral breaks into one piece per fixture, and each
 * piece becomes that fixture's ticket on the rack at its Gaffer IQ score.
 *
 * The rack is ordinary laid-out markup. Motion only ever moves things *from* the numeral *to* where the
 * layout already put them, so with no GSAP, or with reduced motion, the finished rack is simply there.
 */

import { cutNumeral, drawNumeral, measureInk } from './shards.js';
import { esc, fixtureName, ticketHTML, BAND_LABEL } from './html.js';

/** Where each beat sits on the stage's 0-1 scroll progress. */
const BEATS = {
  copyOut: [0.05, 0.16],   // the headline clears
  crack:   [0.05, 0.14],   // the numeral splits along its cuts
  fly:     [0.13, 0.64],   // pieces cross to the rack, hardest fixture first
  copyIn:  [0.50, 0.64],   // rack heading, controls and readout
};
const FLIGHT = 0.3;               // one piece's share of the progress
const CRACK_SPREAD = 0.05;        // how far the pieces part before they fly
const HERO_OFF = 0.18;            // past this the hero takes no clicks or focus
const WALL_ON = 0.5;              // from this the rack does
export const RACK_SETTLED = 0.8;  // where "Break it open" scrolls to

const SMOOTHING_S = 0.35;
const REPLAY_S = 1.6;

/** Rack columns: a wide screen can afford five-point bins, a phone ten-point ones. */
const WIDE = matchMedia('(min-width: 900px)');
const MAX_ROWS = { wide: 10, narrow: 9 };

const el = id => document.getElementById(id);

// ─── The rack ────────────────────────────────────────────────────────────────

/** Tickets grouped into score bins, hardest first; a crowded bin takes extra columns side by side. */
function buildBins(tags) {
  const step = WIDE.matches ? 5 : 10;
  const maxRows = WIDE.matches ? MAX_ROWS.wide : MAX_ROWS.narrow;
  const binOf = score => Math.min(Math.floor(score / step), 100 / step - 1);
  const sorted = [...tags].sort((a, b) => a.score - b.score || a.gw - b.gw);
  const first = binOf(sorted[0].score), last = binOf(sorted.at(-1).score);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const bin = first + i;
    const inBin = sorted.filter(t => binOf(t.score) === bin);
    const lanes = Math.max(1, Math.ceil(inBin.length / maxRows));
    const top = bin === 100 / step - 1 ? 100 : (bin + 1) * step - 1;
    return { label: `${bin * step}-${top}`, tags: inBin, lanes, rows: Math.ceil(inBin.length / lanes) };
  });
}

function rackHTML(bins, selectedId) {
  return bins.map(({ label, tags, lanes, rows }) => `<div class="bin" style="--lanes:${lanes};--rows:${rows || 1}">`
    + `<p class="bin__l">${label}</p><div class="bin__t">${tags.map(tag => `<button type="button" class="tkt"`
      + ` data-id="${tag.id}" data-band="${tag.band}" aria-pressed="${tag.id === selectedId}"`
      + ` aria-label="${esc(`${tag.club.name}, gameweek ${tag.gw}, ${fixtureName(tag)}. Score ${tag.score}, ${BAND_LABEL[tag.band]}`)}">`
      + `${ticketHTML(tag)}</button>`).join('')}</div></div>`).join('');
}

function readoutHTML(tag) {
  return `<p class="readout__f"><b>${esc(tag.club.name)}</b> ${tag.isHome ? 'at home to' : 'away at'} `
    + `${esc(tag.opponent.name)}, GW${tag.gw}</p>`
    + `<p class="readout__n"><span>FPL</span> <b>${tag.rating}</b></p>`
    + `<p class="readout__n" data-band="${tag.band}"><span>Gaffer IQ</span> <b class="chip">${tag.score}</b>`
    + ` <span>${BAND_LABEL[tag.band]}</span></p>`
    + '<a class="btn btn--sm" href="#matchup" data-tour="matchup">How it\'s scored</a>';
}

/**
 * Create the stage.
 * @param {{ onSelect: (id: string) => void }} options
 */
export function createStage({ onSelect }) {
  const stage = el('stage'), hero = el('hero'), wall = el('wall'), rack = el('rack');
  const numeral = el('numeral-text'), shardLayer = el('shards');
  const heroCopy = [...hero.querySelectorAll('.hero__l, .hero__r, .hero__foot'), el('pitch')];
  const ratings = el('ratings');
  const wallCopy = [...stage.querySelectorAll('[data-wall-copy]')];

  let tags = [];
  let rating = null;
  let gsap = null;
  let trigger = null;
  let timeline = null;
  let imageUrl = null;
  let build = 0;
  const play = { p: 0 };

  // ─── Rendering ─────────────────────────────────────────────────────────────

  function render(selectedId) {
    numeral.textContent = rating;
    const bins = buildBins(tags);
    rack.style.setProperty('--max-rows', Math.max(...bins.map(b => b.rows)));
    rack.innerHTML = rackHTML(bins, selectedId);
  }

  function select(tag) {
    for (const button of rack.querySelectorAll('.tkt')) {
      button.setAttribute('aria-pressed', String(button.dataset.id === tag.id));
    }
    el('readout').innerHTML = readoutHTML(tag);
  }

  // ─── Motion ────────────────────────────────────────────────────────────────

  const scrollProgress = () => trigger?.progress ?? 0;

  /**
   * Put the playhead at `p` and hand clicks and focus to whichever half is showing. That goes by the
   * scroll position, not the playhead: a replay must not take focus off the rating switch.
   */
  function show(p) {
    timeline?.progress(p);
    const isWallOn = !timeline || scrollProgress() >= WALL_ON;
    if (wall.inert === isWallOn) wall.inert = !isWallOn;
    const isHeroOn = !timeline || scrollProgress() < HERO_OFF;
    if (hero.inert === isHeroOn) hero.inert = !isHeroOn;
  }

  function clearTimeline() {
    timeline?.kill();
    timeline = null;
    delete stage.dataset.built;   // the pinned rack stays hidden until its flights are ready
    gsap?.set([numeral, ratings, ...heroCopy, ...wallCopy, ...rack.querySelectorAll('.tkt, .bin__l')], { clearProps: 'opacity,transform' });
    shardLayer.replaceChildren();
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
  }

  /** Where the numeral's ink sits inside the pinned screen. */
  function numeralBox(pin) {
    const style = getComputedStyle(numeral);
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const mark = document.createElement('span');
    mark.className = 'numeral__base';
    numeral.after(mark);
    const baseline = mark.getBoundingClientRect().bottom;
    mark.remove();
    const ink = measureInk(numeral.textContent, font);
    return {
      font, colour: style.color,
      x: numeral.getBoundingClientRect().left - ink.left - pin.left,
      y: baseline - ink.ascent - pin.top,
    };
  }

  async function buildTimeline() {
    const mine = ++build;
    clearTimeline();
    if (!tags.length) return;
    const pin = stage.querySelector('.stage__pin').getBoundingClientRect();
    const box = numeralBox(pin);
    const buttons = [...rack.querySelectorAll('.tkt')];
    const targets = buttons.map(button => {
      const r = button.getBoundingClientRect();
      return { x: r.left - pin.left + r.width / 2, y: r.top - pin.top + r.height / 2, w: r.width, h: r.height };
    });
    const image = await drawNumeral(numeral.textContent, box.font, box.colour, Math.min(devicePixelRatio, 2));
    if (mine !== build) { URL.revokeObjectURL(image.url); return; }
    imageUrl = image.url;

    // Left-hand pieces go to the hard end of the rack, so the flights rarely cross.
    const pieces = cutNumeral(numeral.textContent, box.font, buttons.length)
      .sort((a, b) => (a.x + a.w / 2) - (b.x + b.w / 2));
    const middle = { x: box.x + image.width / 2, y: box.y + image.height / 2 };
    const [flyStart, flyEnd] = BEATS.fly;
    const lag = (flyEnd - flyStart - FLIGHT) / Math.max(1, buttons.length - 1);

    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const shards = document.createDocumentFragment();
    pieces.forEach((piece, i) => {
      const shard = document.createElement('i');
      shard.className = 'shard';
      Object.assign(shard.style, {
        left: `${box.x + piece.x}px`, top: `${box.y + piece.y}px`, width: `${piece.w}px`, height: `${piece.h}px`,
        clipPath: piece.clip,
        backgroundImage: `url(${image.url})`, backgroundSize: `${image.width}px ${image.height}px`,
        backgroundPosition: `${-piece.x}px ${-piece.y}px`,
      });
      shards.append(shard);

      const from = { x: box.x + piece.x + piece.w / 2, y: box.y + piece.y + piece.h / 2 };
      const to = targets[i];
      const crack = { x: (from.x - middle.x) * CRACK_SPREAD, y: (from.y - middle.y) * CRACK_SPREAD };
      const start = flyStart + lag * i;
      const lean = (i % 2 ? 1 : -1) * (6 + (i * 7) % 9);
      tl.set(shard, { opacity: 1 }, BEATS.crack[0])
        .to(shard, { ...crack, duration: BEATS.crack[1] - BEATS.crack[0], ease: 'power2.out' }, BEATS.crack[0])
        .to(shard, {
          x: to.x - from.x, y: to.y - from.y, rotation: lean,
          scale: Math.min(to.w / piece.w, to.h / piece.h, 1), duration: FLIGHT,
        }, start)
        .to(shard, { opacity: 0, duration: FLIGHT * 0.3, ease: 'none' }, start + FLIGHT * 0.42)
        .fromTo(buttons[i], { x: from.x - to.x + crack.x, y: from.y - to.y + crack.y, rotation: -lean, scale: 0.7 },
          { x: 0, y: 0, rotation: 0, scale: 1, duration: FLIGHT }, start)
        .fromTo(buttons[i], { opacity: 0 }, { opacity: 1, duration: FLIGHT * 0.3, ease: 'none' }, start + FLIGHT * 0.36);
    });
    shardLayer.append(shards);

    const during = ([a, b]) => [b - a, a];
    const [outFor, outAt] = during(BEATS.copyOut);
    const [inFor, inAt] = during(BEATS.copyIn);
    tl.set(numeral, { opacity: 0 }, BEATS.crack[0])
      .fromTo(heroCopy, { opacity: 1, y: 0 },
        { opacity: 0, y: -40, duration: outFor, ease: 'power1.in' }, outAt)
      .fromTo([...wallCopy, ...rack.querySelectorAll('.bin__l')], { opacity: 0, y: 24 },
        { opacity: 1, y: 0, duration: inFor, ease: 'power2.out' }, inAt)
      // The switch only fades: it is pressed during a replay, and a moving target loses clicks.
      .fromTo(ratings, { opacity: 0 }, { opacity: 1, duration: inFor, ease: 'power2.out' }, inAt)
      .set({}, {}, 1);
    timeline = tl;
    show(play.p);
    stage.dataset.built = '';
  }

  function glideTo(p, duration) {
    gsap.to(play, {
      p, duration, ease: 'power2.out', overwrite: true,
      onUpdate: () => show(play.p),
      onComplete: () => stage.classList.remove('is-replaying'),
    });
  }

  // ─── Wiring ────────────────────────────────────────────────────────────────

  rack.addEventListener('click', e => {
    const button = e.target.closest('.tkt');
    if (button) onSelect(button.dataset.id);
  });
  // Tickets are small on a phone: a tap that lands between them takes the nearest.
  rack.addEventListener('pointerup', e => {
    if (e.pointerType === 'mouse' || e.target.closest('.tkt')) return;
    const nearest = [...rack.querySelectorAll('.tkt')].map(button => {
      const r = button.getBoundingClientRect();
      return { button, d: Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY) };
    }).sort((a, b) => a.d - b.d)[0];
    if (nearest?.d < 40) onSelect(nearest.button.dataset.id);
  });

  return {
    /** Show one rating's fixtures. `replay` breaks the new numeral open again from the start. */
    async setRating(nextRating, nextTags, selected, { replay = false } = {}) {
      rating = nextRating;
      tags = nextTags;
      if (gsap && replay) {
        gsap.killTweensOf(play);
        play.p = 0;
        stage.classList.add('is-replaying');   // keeps the switch in view while the numeral breaks
      }
      clearTimeline();
      render(selected?.id);
      if (selected) select(selected);
      if (!gsap) return;
      await buildTimeline();
      glideTo(scrollProgress(), replay ? REPLAY_S : SMOOTHING_S);
    },
    select,
    /** Take over the stage with scroll-driven motion. */
    startMotion(gsapInstance, ScrollTrigger) {
      gsap = gsapInstance;
      trigger = ScrollTrigger.create({
        trigger: stage, start: 'top top', end: 'bottom bottom',
        onUpdate: self => glideTo(self.progress, SMOOTHING_S),
      });
      if (tags.length) buildTimeline().then(() => glideTo(scrollProgress(), SMOOTHING_S));
    },
    stopMotion() {
      build++;
      gsap?.killTweensOf(play);
      clearTimeline();
      trigger?.kill();
      trigger = gsap = null;
      play.p = 0;
      stage.classList.remove('is-replaying');
      show(1);
      hero.inert = false;
    },
    /** The layout changed size: lay the rack out again and re-aim the flights. */
    async resize() {
      if (!tags.length) return;
      const selectedId = rack.querySelector('[aria-pressed="true"]')?.dataset.id;
      clearTimeline();
      render(selectedId);
      trigger?.refresh();
      if (gsap) { await buildTimeline(); show(play.p = scrollProgress()); }
    },
    /** Page offset at which the rack has settled. */
    settledOffset() {
      return trigger
        ? trigger.start + (trigger.end - trigger.start) * RACK_SETTLED
        : wall.getBoundingClientRect().top + scrollY;
    },
  };
}
