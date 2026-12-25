/**
 * js/showcase/tour.js
 * Layer: showcase view. The app's own pages as slabs standing in space. Scrolling the showcase scrolls
 * each page inside its slab, chapter by chapter, then swings it out of the way of the next.
 *
 * Without motion the same slabs stand still in the page and each is an ordinary scrolling box, so the
 * visitor can still go through every page. The pictures are described in screens.js.
 */

import { CAPTURED, SCREENS } from './screens.js';
import { dayOf, esc } from './html.js';

const SHOTS = new URL('../../assets/showcase/', import.meta.url);
const TITLE = { fixtures: 'Fixtures', matchup: 'Matchup', ranker: 'Ranker', dashboard: 'Dashboard', planner: 'Planner' };

/** Timeline units: resting on a chapter, scrolling to the next one, swapping slabs. */
const HOLD = 0.55;
const MOVE = 0.6;
const SWAP = 1;
/** Scroll distance of one unit, in screen heights. */
const UNIT_SCREENS = 0.62;
const SMOOTHING_S = 0.4;

/** Moments within a swap, 0 to 1: the words go, one slab leaves as the next arrives, new words come. */
const WORDS_GONE = 0.2;
const NEXT_ARRIVES = 0.16;
const LAST_GONE = 0.74;
const WORDS_COME = 0.7;

/**
 * How each page's slabs stand and travel: where they come in from, the turn they make while read, and
 * where they go. No two neighbours share a side, and each leaves on the far side from the next one's
 * way in. x and y are fractions of the screen. The first page has no `in`: it stands up as its ground
 * scrolls in. The last has no `out`: the page scrolls on.
 */
const POSE = {
  matchup: {
    wide: {
      read: [{ rotationY: -21, rotationX: 5 }, { rotationY: -9, rotationX: 2 }],
      out:  { x: 1, y: -0.06, z: 200, rotationY: -58, rotationX: 0 },
    },
    narrow: {
      read: [{ rotationY: -17, rotationX: 7 }, { rotationY: 9, rotationX: 3 }],
      out:  { x: 1.1, y: -0.05, z: 120, rotationY: -55, rotationX: 0 },
    },
  },
  ranker: {
    wide: {
      in:   { x: -1, y: 0.06, z: -500, rotationY: 70, rotationX: 8 },
      read: [{ rotationY: 20, rotationX: 4 }, { rotationY: 8, rotationX: 2 }],
      out:  { x: 0.05, y: 1.15, z: 120, rotationY: 10, rotationX: -42 },
    },
    narrow: {
      in:   { x: -1.1, y: 0.1, z: -400, rotationY: 62, rotationX: 10 },
      read: [{ rotationY: 18, rotationX: 4 }, { rotationY: -7, rotationX: 2 }],
      out:  { x: 0, y: 1.05, z: 80, rotationY: 0, rotationX: -45 },
    },
  },
  dashboard: {
    wide: {
      in:   { x: 0, y: -1.15, z: -300, rotationY: -8, rotationX: -62 },
      read: [{ rotationY: -12, rotationX: 15 }, { rotationY: -17, rotationX: 3 }],
      out:  { x: -1, y: 0, z: 240, rotationY: 52, rotationX: 0 },
    },
    narrow: {
      in:   { x: 0, y: -1.1, z: -300, rotationY: 0, rotationX: -65 },
      read: [{ rotationY: 8, rotationX: 20 }, { rotationY: -10, rotationX: 4 }],
      out:  { x: -1.1, y: 0, z: 140, rotationY: 55, rotationX: 0 },
    },
  },
  planner: {
    wide: {
      in:   { x: 1, y: 0, z: -400, rotationY: -64, rotationX: 0 },
      read: [{ rotationY: -7, rotationX: 20 }, { rotationY: 5, rotationX: 9 }],
    },
    narrow: {
      in:   { x: 1.1, y: 0, z: -400, rotationY: -60, rotationX: 0 },
      read: [{ rotationY: -19, rotationX: 3 }, { rotationY: 7, rotationX: 6 }],
    },
  },
};
const LEAN = 3;   // degrees the space turns after the pointer

const NARROW = matchMedia('(max-width: 900px)');
const HAS_MOUSE = matchMedia('(hover: hover) and (pointer: fine)');

const src = (page, size, part) => new URL(`${page}-${size}${part ? `-${part}` : ''}.webp`, SHOTS).href;

function img(page, size, part, width, height, alt = '') {
  return `<img src="${src(page, size, part)}" width="${width}" height="${height}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
}

/** One slab: the bar that stays, the page that scrolls under it, the tab bar on a phone, three edges. */
function slabHTML(page, size) {
  const { width, bar, tabs, view, height } = SCREENS[page][size];
  const label = `${TITLE[page]} on a ${size === 'phone' ? 'phone' : 'computer'}`;
  return `<div class="scr scr--${size}" style="--w:${width};--h:${bar + view + tabs}">`
    + `<div class="scr__face">${img(page, size, 'bar', width, bar)}`
    + `<div class="scr__view" role="region" aria-label="${label}" tabindex="0" style="--w:${width};--h:${view}">`
    + `${img(page, size, '', width, height, `The ${label} page of Gaffer IQ, GW${CAPTURED.gw}`)}</div>`
    + `${tabs ? img(page, size, 'tabs', width, tabs) : ''}</div>`
    + '<i class="scr__edge scr__edge--l"></i><i class="scr__edge scr__edge--r"></i><i class="scr__edge scr__edge--b"></i>'
    + `<a class="scr__open" href="../#${page}" tabindex="-1" aria-hidden="true"></a></div>`;
}

export function createTour() {
  const tour = document.getElementById('tour');
  const pin = tour.querySelector('.tour__pin');
  const scenes = [...tour.querySelectorAll('.scene')].map(root => {
    const page = root.dataset.page;
    root.querySelector('.scene__world').innerHTML = `<div class="cam"><div class="rig">${slabHTML(page, 'desk')}${slabHTML(page, 'phone')}</div></div>`;
    root.querySelector('.chapters').innerHTML = SCREENS[page].desk.chapters
      .map(({ label }, i) => `<button type="button" class="chapter" data-i="${i}">${esc(label)}</button>`).join('');
    return {
      root, page,
      copy: [...root.querySelectorAll('.scene__say, .chapters, .scene__foot')],
      cam: root.querySelector('.cam'),
      rig: root.querySelector('.rig'),
      buttons: [...root.querySelectorAll('.chapter')],
      shots: ['desk', 'phone'].map(size => {
        const box = root.querySelector(`.scr--${size} .scr__view`);
        return { size, box, image: box.firstElementChild, ...SCREENS[page][size] };
      }),
      start: 0, rests: [],   // timeline positions, set by buildTimeline
    };
  });

  let gsap = null;
  let timeline = null;
  let entrance = null;
  let onPointer = null;

  // ─── Which chapter is showing ──────────────────────────────────────────────

  function mark(scene, index) {
    scene.buttons.forEach((button, i) => {
      if (i === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  }

  /** Follow the playhead: name the chapter, and switch off the scenes that are out of sight. */
  function follow() {
    const now = timeline.time();
    const showing = scenes.findLast(s => now >= s.start - SWAP / 2) ?? scenes[0];
    for (const scene of scenes) {
      const isOff = scene !== showing;
      if (scene.root.inert !== isOff) scene.root.inert = isOff;
    }
    mark(showing, Math.max(0, showing.rests.findLastIndex(at => now >= at - MOVE / 2)));
  }

  /** The box a still slab scrolls in, and the chapter its position falls in. */
  function followBox(scene, shot) {
    const at = shot.box.scrollTop / shot.box.clientWidth * shot.width;
    const isAtEnd = shot.box.scrollTop + shot.box.clientHeight >= shot.box.scrollHeight - 2;
    mark(scene, isAtEnd ? shot.chapters.length - 1
      : Math.max(0, shot.chapters.findLastIndex(c => at >= c.from - shot.box.clientHeight * 0.2)));
  }

  // ─── Motion ────────────────────────────────────────────────────────────────

  const posesOf = ({ page }) => POSE[page][NARROW.matches ? 'narrow' : 'wide'];
  /** Poses as values GSAP asks for again whenever the page is measured. */
  const travel = (scene, name) => ({
    x: () => posesOf(scene)[name].x * pin.offsetWidth,
    y: () => posesOf(scene)[name].y * pin.offsetHeight,
    ...Object.fromEntries(['z', 'rotationY', 'rotationX'].map(key => [key, () => posesOf(scene)[name][key]])),
  });
  const reading = (scene, i) => Object.fromEntries(['rotationY', 'rotationX']
    .map(key => [key, () => posesOf(scene).read[i][key]]));
  const FLAT = { x: 0, y: 0, z: 0 };

  function buildTimeline(ScrollTrigger) {
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    let at = 0;
    scenes.forEach((scene, i) => {
      const { chapters } = scene.shots[0];
      scene.start = at;
      scene.rests = chapters.map((_, k) => at + k * (HOLD + MOVE));
      const readFor = chapters.length * HOLD + (chapters.length - 1) * MOVE;

      if (i > 0) {
        const swap = t => at - SWAP + SWAP * t;
        tl.fromTo(scene.rig, travel(scene, 'in'), { ...FLAT, ...reading(scene, 0), duration: SWAP * (1 - NEXT_ARRIVES), ease: 'power2.out', immediateRender: true }, swap(NEXT_ARRIVES))
          .fromTo(scene.rig, { autoAlpha: 0 }, { autoAlpha: 1, duration: SWAP * 0.08 }, swap(NEXT_ARRIVES))
          .fromTo(scene.copy, { autoAlpha: 0, y: 36 }, { autoAlpha: 1, y: 0, duration: SWAP * 0.22, stagger: SWAP * 0.04, ease: 'power2.out' }, swap(WORDS_COME));
      }
      tl.fromTo(scene.rig, reading(scene, 0), { ...reading(scene, 1), duration: readFor, immediateRender: i === 0 }, at);
      for (const { image, height, chapters: parts } of scene.shots) {
        const y = px => -px / height * 100;
        parts.forEach(({ from, to }, k) => {
          const early = k === 0 && i > 0 ? SWAP : 0;   // a slab is already scrolling as it swings in
          tl.fromTo(image, { yPercent: y(from) }, { yPercent: y(to), duration: HOLD + early, immediateRender: k === 0 }, scene.rests[k] - early);
          if (parts[k + 1]) {
            tl.fromTo(image, { yPercent: y(to) }, { yPercent: y(parts[k + 1].from), duration: MOVE, ease: 'power2.inOut', immediateRender: false }, scene.rests[k] + HOLD);
          }
        });
      }
      at += readFor;
      if (i < scenes.length - 1) {
        tl.to(scene.copy, { autoAlpha: 0, y: -36, duration: SWAP * WORDS_GONE, ease: 'power1.in' }, at)
          .fromTo(scene.rig, { ...FLAT, ...reading(scene, 1) }, { ...travel(scene, 'out'), duration: SWAP * LAST_GONE, ease: 'power1.in', immediateRender: false }, at)
          .to(scene.rig, { autoAlpha: 0, duration: SWAP * 0.1 }, at + SWAP * (LAST_GONE - 0.1));
        at += SWAP;
      }
    });
    tour.style.setProperty('--screens', (tl.duration() * UNIT_SCREENS).toFixed(2));
    timeline = tl;
    ScrollTrigger.create({
      trigger: tour, start: 'top top', end: 'bottom bottom',
      animation: tl, scrub: SMOOTHING_S, invalidateOnRefresh: true,
    });
    tl.eventCallback('onUpdate', follow);
    follow();
  }

  function setFrames(isMoving) {
    for (const { shots } of scenes) {
      for (const { box } of shots) {
        box.scrollTop = 0;
        if (isMoving) box.removeAttribute('tabindex');
        else box.tabIndex = 0;
      }
    }
  }

  // ─── Wiring ────────────────────────────────────────────────────────────────

  const shown = scene => scene.shots.find(shot => shot.box.offsetParent !== null);

  for (const scene of scenes) {
    mark(scene, 0);
    scene.root.querySelector('.chapters').addEventListener('click', e => {
      const button = e.target.closest('.chapter');
      if (button) go(scene.page, Number(button.dataset.i));
    });
    for (const shot of scene.shots) {
      shot.box.addEventListener('scroll', () => { if (!timeline) followBox(scene, shot); }, { passive: true });
    }
  }
  for (const el of tour.querySelectorAll('[data-captured]')) {
    el.textContent = el.dataset.captured.replace('{fixture}', CAPTURED.fixture).replace('{day}', dayOf(CAPTURED.at));
  }

  const behavior = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  /** Show one chapter of one page: by scrolling the showcase, or the slab's own box when it is still. */
  function go(page, chapter = 0) {
    const scene = scenes.find(s => s.page === page);
    if (timeline) {
      const { start, end } = timeline.scrollTrigger;
      const at = scene.rests[chapter] + HOLD * 0.12;
      scrollTo({ top: start + (end - start) * (at / timeline.duration()), behavior: behavior() });
      return;
    }
    for (const { box, width, chapters } of scene.shots) {
      box.scrollTo({ top: chapters[chapter].from / width * box.clientWidth, behavior: behavior() });
    }
    const box = shown(scene).box.getBoundingClientRect();
    if (box.top < 0 || box.top > innerHeight * 0.6) scene.root.scrollIntoView({ behavior: behavior() });
  }

  return {
    go,
    startMotion(gsapInstance, ScrollTrigger) {
      gsap = gsapInstance;
      setFrames(true);
      buildTimeline(ScrollTrigger);
      // The first slab stands up as its ground scrolls in.
      entrance = gsap.fromTo(scenes[0].cam, { rotationX: 34, y: () => pin.offsetHeight * 0.16, z: -260 }, {
        rotationX: 0, y: 0, z: 0, ease: 'none',
        scrollTrigger: { trigger: tour, start: 'top 90%', end: 'top top', scrub: SMOOTHING_S, invalidateOnRefresh: true },
      });
      if (HAS_MOUSE.matches) {
        const rigs = scenes.map(s => s.root.querySelector('.scene__world'));
        const turn = gsap.quickTo(rigs, '--lean-y', { duration: 0.7, ease: 'power3.out' });
        const tip = gsap.quickTo(rigs, '--lean-x', { duration: 0.7, ease: 'power3.out' });
        onPointer = e => {
          turn((e.clientX / innerWidth - 0.5) * 2 * LEAN);
          tip((0.5 - e.clientY / innerHeight) * LEAN);
        };
        pin.addEventListener('pointermove', onPointer, { passive: true });
      }
    },
    stopMotion() {
      if (!timeline) return;
      if (onPointer) pin.removeEventListener('pointermove', onPointer);
      onPointer = null;
      for (const tween of [entrance, timeline]) { tween.scrollTrigger?.kill(); tween.kill(); }
      entrance = timeline = null;
      for (const scene of scenes) {
        gsap.set([scene.cam, scene.rig, ...scene.copy, ...scene.shots.map(s => s.image)], { clearProps: 'all' });
        scene.root.inert = false;
        mark(scene, 0);
      }
      tour.style.removeProperty('--screens');
      setFrames(false);
    },
  };
}

/** The closing shelf: every page's phone screen, standing side by side, each a way in. */
export function renderShelf(list) {
  list.innerHTML = Object.keys(SCREENS).map(page => {
    const { width, bar, height } = SCREENS[page].phone;
    return `<li><a class="stand" href="../#${page}"><span class="stand__n">${TITLE[page]}</span>`
      + `<span class="stand__s">${img(page, 'phone', 'bar', width, bar)}${img(page, 'phone', '', width, height)}</span></a></li>`;
  }).join('');
}
