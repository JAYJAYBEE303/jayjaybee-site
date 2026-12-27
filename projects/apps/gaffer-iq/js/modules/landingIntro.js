/**
 * js/modules/landingIntro.js
 * Layer: module (owns the DOM). Imports nothing, on purpose: index.html loads it
 * ahead of main.js so the intro can be skipped before the app has arrived.
 *
 * The intro itself is CSS (css/landing.css, "How the intro works"). This file
 * moves between its two states:
 *   playing - the timeline's animations are applied
 *   done    - .is-done removes them, which leaves the final frame
 *
 * On upright screens and wide landscape ones a film stands in for the CSS scene
 * (.has-film), one for each shape. The video is then the clock and the copy's
 * animations follow it. If it cannot start in time, or at all, .has-film goes
 * and the CSS scene plays instead.
 *
 * The two films are cut on the same clock, frame for frame. The one that fits
 * plays; the other is fetched once the first has what it needs. When the shape
 * changes, the film on screen carries on until the other has the coming frame
 * ready, and they change over on that frame (follow, below).
 */

const DONE = 'is-done';
const PLAYING = 'is-playing';   // only means something under reduced motion
const FILM = 'has-film';
const WAITING = 'is-waiting';   // the film is not running: the copy holds still
const STILL = 'is-still';       // the film's last frame, as a picture
const RM = window.matchMedia('(prefers-reduced-motion: reduce)');
const UPRIGHT = window.matchMedia('(max-aspect-ratio: 1/1)');   // these two also in index.html
const WIDE = window.matchMedia('(min-width: 900px)');
const START_MS = 3000;          // how long a visitor waits for the film to start
const STALL_MS = 3000;          // and to carry on, if it runs dry
const REST_S = 9;               // nothing in the film moves after this
const DRIFT_MS = 50;
const KEY_S = 5;                // the films have a whole picture this often: a frame is found by decoding from the last one
const CHASE = 4;                // times normal speed, for a film catching up with the other

const root = document.querySelector('[data-module="landing"]');
const toggle = document.getElementById('intro-toggle');
const cuts = Object.fromEntries([...root?.querySelectorAll('.film__cut') ?? []].map(el => [el.dataset.shape,
  { el, video: el.querySelector('video'), still: el.querySelector('img'), ready: null }]));
let on = Object.values(cuts).find(c => c.el.classList.contains('is-on')) ?? cuts.desktop;   // the one showing
let timer = 0;
let cueing = 0;                 // goes up to call off a change of film under way

const isDone = () => root.classList.contains(DONE);
const inFilm = () => root.classList.contains(FILM);

/** Which film fits the screen, if any. Once one is up, every landscape screen keeps to the wide one. */
const shape = () => (UPRIGHT.matches ? 'phone' : WIDE.matches || inFilm() ? 'desktop' : '');
const load = (el) => { if (!el.getAttribute('src')) el.src = el.dataset.src; };
const canFilm = () => shape() && !cuts[shape()].video.error && !navigator.connection?.saveData;
const heard = (el, type) => new Promise(r => { el.addEventListener(type, r, { once: true }); });

/* ─── The film ─────────────────────────────────────────────────────────────── */

/** Give the film `ms` to get going; after that, `otherwise`. */
function patience(ms, otherwise) {
  clearTimeout(timer);
  timer = setTimeout(() => { if (inFilm() && !isDone()) otherwise(); }, ms);
}

/** Back to the CSS scene: from its start, or at its final frame if the film had already begun. */
function dropFilm() {
  if (!inFilm()) return;
  const begun = on.video.currentTime > 0;
  clearTimeout(timer);
  cueing += 1;
  root.classList.remove(FILM, WAITING, STILL);
  on.video.pause();
  if (begun) finishIntro();
}

/** Put the copy where the film is. */
function sync() {
  if (!inFilm() || isDone()) return;
  const now = on.video.currentTime * 1000;
  root.getAnimations({ subtree: true }).forEach((a) => {
    if (a instanceof CSSAnimation && Math.abs(a.currentTime - now) > DRIFT_MS) a.currentTime = now;
  });
}

/** Run the film from where it stands, once it can get to the end without stopping.
 *  iPhones load no more than the start of a video until it is asked to play. */
function runFilm() {
  if (document.hidden) return;                       // hold() comes back here
  const { video } = on;
  patience(START_MS, dropFilm);
  if (video.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA
    && video.networkState !== HTMLMediaElement.NETWORK_IDLE) return;   // canplaythrough and suspend come back here
  video.play().catch((e) => { if (e.name !== 'AbortError' && video === on.video) dropFilm(); });
}

function startFilm() {
  cueing += 1;
  show(cuts[shape()]);
  root.classList.remove(STILL);
  root.classList.add(FILM, WAITING);
  load(on.video);
  if (on.video.currentTime) on.video.currentTime = 0;
  runFilm();
}

/** The film's last frame, over wherever the video stopped, or in place of the CSS scene's. */
function showStill(fade) {
  const next = cuts[shape()];
  load(next.still);
  next.still.decode().then(() => {
    if (!isDone() || cuts[shape()] !== next) return;
    show(next);
    root.classList.add(FILM, STILL);
    if (fade) next.still.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }, () => { if (isDone() && cuts[shape()] === next) dropFilm(); });
}

/* ─── From one film to the other ───────────────────────────────────────────── */

/** Put `next` on screen in place of the other. */
function show(next) {
  if (next !== on) {
    on.video.pause();
    on.el.classList.remove('is-on');
    on = next;
  }
  on.el.classList.add('is-on');
}

/** Fetch a film and its still ahead of need. The whole file, so that no phone stops at the
 *  first second of it and no seek waits on the network. */
function fetchCut(cut) {
  cut.ready ??= (async () => {
    load(cut.still);
    const { video } = cut;
    if (!video.getAttribute('src')) {
      const res = await fetch(video.dataset.src, { priority: 'low' });
      if (!res.ok) throw new Error(`${res.status} for ${video.dataset.src}`);
      const file = await res.blob();
      if (!video.getAttribute('src')) video.src = URL.createObjectURL(file);
    }
    if (video.readyState < HTMLMediaElement.HAVE_METADATA) await heard(video, 'loadedmetadata');
  })().catch((e) => { cut.ready = null; throw e; });   // the next change of shape asks again
  return cut.ready;
}

/** The film on screen has all it needs, so the connection is free for the other one. */
function fetchOther() {
  const { video } = on;
  const { buffered } = video;
  const whole = buffered.length && buffered.end(buffered.length - 1) >= video.duration - 0.1;
  if (!inFilm() || !(whole || video.networkState === HTMLMediaElement.NETWORK_IDLE)) return;
  Object.values(cuts).forEach((c) => { if (c !== on) fetchCut(c).catch(() => {}); });   // not needed yet
}

/**
 * The screen's shape has changed mid-intro: carry on in the film that fits it.
 * Finding a frame takes a video a moment, so the other one is cued a little ahead
 * while this one plays on, and takes over when this one gets there. If it was not
 * ready in time it runs on out of sight, faster, until it has drawn level. A paused
 * film is matched where it is.
 */
async function follow() {
  cueing += 1;
  const turn = cueing;
  const next = cuts[shape()];
  if (next === on) return;                           // back again before the other was ready
  const from = on.video;
  const to = next.video;
  if (!from.currentTime) { startFilm(); return; }    // nothing has been seen yet: start with the right one
  try { await fetchCut(next); } catch { return; }    // no second film: the first plays to its end

  const running = () => !from.paused && !root.classList.contains(WAITING);
  while (turn === cueing) {
    const moving = running();
    const at = from.currentTime + (moving ? 0.1 + 0.08 * (from.currentTime % KEY_S) : 0);
    if (at >= from.duration) return;                 // over first: finishIntro puts the right still up
    to.currentTime = at;
    while (to.seeking) await heard(to, 'seeked');

    if (turn === cueing && moving && running() && from.currentTime > at) {
      to.playbackRate = CHASE;
      to.play().catch(() => {});                     // not allowed to: the gap below sends it round again
    }
    const level = () => (to.paused ? from.currentTime >= at : to.currentTime >= from.currentTime);
    while (turn === cueing && moving && running() && !level()) await new Promise(requestAnimationFrame);
    to.playbackRate = 1;
    if (turn !== cueing) { if (next !== on) to.pause(); return; }
    if (moving !== running() || Math.abs(from.currentTime - to.currentTime) > DRIFT_MS / 1000) {
      to.pause();
      continue;                                      // it stopped, or started, on the way
    }
    show(next);
    if (moving && to.paused) runFilm();
    sync();
    return;
  }
}

/* ─── The intro ────────────────────────────────────────────────────────────── */

/** Settle on the final frame. `fade` softens the cut when the intro is interrupted. */
export function finishIntro(fade = false) {
  if (!root || isDone()) return;
  cueing += 1;
  root.classList.add(DONE);
  root.classList.remove(PLAYING, WAITING);
  toggle.textContent = RM.matches ? 'Play intro' : 'Replay intro';
  const soft = fade && !RM.matches;
  if (inFilm()) {
    clearTimeout(timer);
    // Else it is on its final frame already.
    if (on.video.currentTime < REST_S || on !== cuts[shape()]) { on.video.pause(); showStill(soft); }
  }
  if (!soft) return;
  root.querySelectorAll('.scene, .lines').forEach(n => n.animate(
    [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }));
}

function playIntro() {
  root.classList.remove(DONE, STILL);
  root.classList.add(PLAYING);
  toggle.textContent = 'Skip intro';
  if (canFilm()) startFilm();
}

/** The landing has just become the view: from a module, or after a deep link to one. */
export function landingShown() {
  if (!root || inFilm() || !canFilm()) return;
  if (isDone()) showStill(false); else startFilm();
}

if (root) {
  if (RM.matches) finishIntro();

  toggle.addEventListener('click', () => (isDone() ? playIntro() : finishIntro(true)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('is-active')) finishIntro(true);
  });

  // The last animation to finish (css/landing.css, landing-late).
  root.addEventListener('animationend', (e) => {
    if (e.animationName === 'landing-late') finishIntro();
  });

  Object.values(cuts).forEach(({ video }) => {
    // Only the film on screen has a say. The other one is being fetched or cued.
    const listen = (type, fn) => video.addEventListener(type, () => { if (video === on.video) fn(); });
    const ready = () => { if (inFilm() && !isDone() && video.paused) runFilm(); };
    listen('canplaythrough', ready);
    listen('suspend', ready);
    listen('playing', () => {
      clearTimeout(timer);
      root.classList.remove(WAITING);
      sync();
      load(on.still);   // ready for Skip
    });
    ['playing', 'progress', 'suspend', 'ended'].forEach(type => listen(type, fetchOther));
    listen('timeupdate', sync);
    listen('waiting', () => {
      if (!inFilm() || isDone() || video.paused) return;
      root.classList.add(WAITING);
      patience(STALL_MS, () => (video.currentTime > 0 ? finishIntro(true) : dropFilm()));
    });
    listen('ended', () => { if (inFilm()) finishIntro(); });
    listen('error', dropFilm);
  });

  // Turned, or resized past the shape this film fits.
  const reshape = () => {
    if (inFilm() && !isDone()) follow();
    else if (inFilm()) { if (on !== cuts[shape()]) showStill(false); }
    else if (isDone() && root.classList.contains('is-active')) landingShown();
  };
  UPRIGHT.addEventListener('change', reshape);
  WIDE.addEventListener('change', reshape);

  // Opened in a background tab: hold the first frame until someone is looking.
  const hold = () => {
    if (isDone()) return;
    if (inFilm()) {
      if (!document.hidden) { runFilm(); return; }
      clearTimeout(timer);
      root.classList.add(WAITING);
      on.video.pause();
      return;
    }
    root.getAnimations({ subtree: true }).forEach(a => (document.hidden ? a.pause() : a.play()));
  };
  document.addEventListener('visibilitychange', hold);
  if (inFilm() && !isDone()) {
    if (on.video.error) dropFilm(); else runFilm();
  } else if (document.hidden) hold();
}
