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

const root = document.querySelector('[data-module="landing"]');
const toggle = document.getElementById('intro-toggle');
const video = root?.querySelector('.film__video');
const still = root?.querySelector('.film__end');
let timer = 0;

const isDone = () => root.classList.contains(DONE);
const inFilm = () => root.classList.contains(FILM);

/** Which film fits the screen, if any. */
const shape = () => (UPRIGHT.matches ? 'phone' : WIDE.matches ? 'desktop' : '');
const source = el => el.dataset.src.replace('*', shape());
const loaded = el => el.getAttribute('src') === source(el);
const load = (el) => { if (!loaded(el)) el.src = source(el); };
const canFilm = () => shape() && !(video.error && loaded(video)) && !navigator.connection?.saveData;

/* ─── The film ─────────────────────────────────────────────────────────────── */

/** Give the film `ms` to get going; after that, `otherwise`. */
function patience(ms, otherwise) {
  clearTimeout(timer);
  timer = setTimeout(() => { if (inFilm() && !isDone()) otherwise(); }, ms);
}

/** Back to the CSS scene: from its start, or at its final frame if the film had already begun. */
function dropFilm() {
  if (!inFilm()) return;
  const begun = video.currentTime > 0;
  clearTimeout(timer);
  root.classList.remove(FILM, WAITING, STILL);
  video.pause();
  if (begun) finishIntro();
}

/** Put the copy where the film is. */
function sync() {
  if (!inFilm() || isDone()) return;
  const now = video.currentTime * 1000;
  root.getAnimations({ subtree: true }).forEach((a) => {
    if (a instanceof CSSAnimation && Math.abs(a.currentTime - now) > DRIFT_MS) a.currentTime = now;
  });
}

/** Run the film from where it stands, once it can get to the end without stopping.
 *  iPhones load no more than the start of a video until it is asked to play. */
function runFilm() {
  if (document.hidden) return;                       // hold() comes back here
  patience(START_MS, dropFilm);
  if (video.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA
    && video.networkState !== HTMLMediaElement.NETWORK_IDLE) return;   // canplaythrough and suspend come back here
  video.play().catch((e) => { if (e.name !== 'AbortError') dropFilm(); });
}

function startFilm() {
  root.classList.remove(STILL);
  root.classList.add(FILM, WAITING);
  load(video);
  if (video.currentTime) video.currentTime = 0;
  runFilm();
}

/** The film's last frame, over wherever the video stopped, or in place of the CSS scene's. */
function showStill(fade) {
  load(still);
  const asked = source(still);
  still.decode().then(() => {
    if (!isDone() || source(still) !== asked) return;
    root.classList.add(FILM, STILL);
    if (fade) still.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }, () => { if (isDone() && source(still) === asked) dropFilm(); });
}

/* ─── The intro ────────────────────────────────────────────────────────────── */

/** Settle on the final frame. `fade` softens the cut when the intro is interrupted. */
export function finishIntro(fade = false) {
  if (!root || isDone()) return;
  root.classList.add(DONE);
  root.classList.remove(PLAYING, WAITING);
  toggle.textContent = RM.matches ? 'Play intro' : 'Replay intro';
  const soft = fade && !RM.matches;
  if (inFilm()) {
    clearTimeout(timer);
    if (video.currentTime < REST_S) { video.pause(); showStill(soft); }   // else it is on its final frame already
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

  const ready = () => { if (inFilm() && !isDone() && video.paused) runFilm(); };
  video.addEventListener('canplaythrough', ready);
  video.addEventListener('suspend', ready);
  video.addEventListener('playing', () => {
    clearTimeout(timer);
    root.classList.remove(WAITING);
    sync();
    load(still);   // ready for Skip
  });
  video.addEventListener('timeupdate', sync);
  video.addEventListener('waiting', () => {
    if (!inFilm() || isDone() || video.paused) return;
    root.classList.add(WAITING);
    patience(STALL_MS, () => (video.currentTime > 0 ? finishIntro(true) : dropFilm()));
  });
  video.addEventListener('ended', () => { if (inFilm()) finishIntro(); });
  video.addEventListener('error', dropFilm);

  // Turned or resized past the shape this film fits: the other version's final frame.
  let was = shape();
  const reshape = () => {
    if (shape() === was) return;
    was = shape();
    if (inFilm()) {
      root.classList.remove(FILM, WAITING, STILL);
      clearTimeout(timer);
      video.pause();
      finishIntro();
    }
    if (isDone() && root.classList.contains('is-active')) landingShown();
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
      video.pause();
      return;
    }
    root.getAnimations({ subtree: true }).forEach(a => (document.hidden ? a.pause() : a.play()));
  };
  document.addEventListener('visibilitychange', hold);
  if (inFilm() && !isDone()) {
    if (video.error) dropFilm(); else runFilm();
  } else if (document.hidden) hold();
}
