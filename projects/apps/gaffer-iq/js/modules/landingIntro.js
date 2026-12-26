/**
 * js/modules/landingIntro.js
 * Layer: module (owns the DOM). Imports nothing, on purpose: index.html loads it
 * ahead of main.js so the intro can be skipped before the app has arrived.
 *
 * The intro itself is CSS (css/landing.css, "How the intro works"). This file
 * only moves between its two states:
 *   playing - the timeline's animations are applied
 *   done    - .is-done removes them, which leaves the final frame
 */

const DONE = 'is-done';
const PLAYING = 'is-playing';   // only means something under reduced motion
const RM = window.matchMedia('(prefers-reduced-motion: reduce)');

const root = document.querySelector('[data-module="landing"]');
const toggle = document.getElementById('intro-toggle');

const isDone = () => root.classList.contains(DONE);

/** Settle on the final frame. `fade` softens the cut when the intro is interrupted. */
export function finishIntro(fade = false) {
  if (!root || isDone()) return;
  root.classList.add(DONE);
  root.classList.remove(PLAYING);
  toggle.textContent = RM.matches ? 'Play intro' : 'Replay intro';
  if (!fade || RM.matches) return;
  root.querySelectorAll('.scene, .lines').forEach(n => n.animate(
    [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }));
}

function playIntro() {
  root.classList.remove(DONE);
  root.classList.add(PLAYING);
  toggle.textContent = 'Skip intro';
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

  // Opened in a background tab: hold the first frame until someone is looking.
  const hold = () => {
    if (isDone()) return;
    root.getAnimations({ subtree: true }).forEach(a => (document.hidden ? a.pause() : a.play()));
  };
  document.addEventListener('visibilitychange', hold);
  if (document.hidden) hold();
}
