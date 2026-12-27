/**
 * js/modules/landing.js
 * Layer: module (owns the DOM). No analytical logic, no network.
 * The landing route at /projects/apps/gaffer-iq/ - "Behind the 2". Markup in
 * index.html, styles and the intro's timeline in css/landing.css, skip/replay in
 * landingIntro.js. This file owns the two ways off the final frame: the "How the
 * score works" dialog, and the short exit into a module and entrance back.
 *
 * Presentational: the fixture and every number on the page is a fixed sample.
 *
 * Hiding the app chrome is NOT done here - layout.css derives it from the
 * markup alone, so it survives first paint.
 *
 * Store subscriptions:
 *   route:changed - a return visit fades in the final frame.
 */

import { store } from '../store.js';
import { finishIntro, landingShown } from './landingIntro.js';

const MODULE_KEY = 'landing';
const RM = window.matchMedia('(prefers-reduced-motion: reduce)');
const EXIT_MS = 240;

let root = null;
let exitAnim = null;

/** The camera goes in, the page goes dark. Resolves when it has. */
function exit() {
  exitAnim = root.querySelector('.page').animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.05)' }],
    { duration: EXIT_MS, easing: 'cubic-bezier(.5, 0, .85, .45)', fill: 'forwards' });
  // The timeout covers a throttled animation clock: never strand a click.
  return Promise.race([exitAnim.finished, new Promise(r => setTimeout(r, EXIT_MS + 160))]);
}

function wire() {
  const dlg = document.getElementById('how');
  document.getElementById('how-open').addEventListener('click', () => dlg.showModal());
  document.getElementById('how-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  // Leaving for a module: play the exit, then route. Plain navigation where
  // there is nothing to play or the click is a modified one (new tab etc.).
  root.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || RM.matches) return;
    e.preventDefault();
    if (exitAnim) return;
    exit().then(() => { window.location.hash = a.getAttribute('href'); });
  });
}

function onRouteChanged(moduleKey) {
  if (moduleKey !== MODULE_KEY) {
    // Off screen now. Whoever left mid-intro has seen enough of it.
    if (exitAnim) { exitAnim.cancel(); exitAnim = null; finishIntro(); }
    return;
  }
  landingShown();
  if (!root.classList.contains('is-done') || RM.matches) return;
  root.querySelector('.page').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
}

/**
 * Wire the landing route. Called once from main.js, after routeToHash() has
 * already seeded store.activeModule. A deep link to a module leaves the intro
 * unplayed: its animations only start once the section is first displayed.
 */
export function initLanding() {
  root = document.querySelector(`[data-module="${MODULE_KEY}"]`);
  if (!root) return;
  wire();
  store.subscribe('route:changed', onRouteChanged);
}
