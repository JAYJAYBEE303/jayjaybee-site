/**
 * tools/showcase/screens.js
 * Photographs the running app for the showcase page: every page at desktop and phone size, cut into
 * the bar that stays put and the page that scrolls under it. Writes assets/showcase/*.webp and
 * js/showcase/screens.js, which holds their sizes, the capture date and where each chapter starts.
 *
 *   npx serve .                                          (in one terminal)
 *   node tools/showcase/screens.js http://localhost:3000 (in another)
 *
 * Needs Playwright with Chromium, which the app itself doesn't: npm i --no-save playwright.
 * Dashboard and Planner are shown with FPL's most-owned squad, Matchup with the coming
 * gameweek's lowest score. Run it again whenever the screens should be fresher; always overwrites.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] ?? 'http://localhost:3000';
const ROOT = new URL('../../', import.meta.url);
const SHOTS = new URL('assets/showcase/', ROOT);

const SIZES = {
  desk:  { width: 1080, height: 720, scale: 1.5 },
  phone: { width: 390, height: 660, scale: 2 },
};
const WEBP_QUALITY = 0.82;
const HEADING_GAP = 18;     // css px left above a chapter's heading
const QUIET_MS = 4000;      // a page is done once nothing on it has changed for this long
const SETTLE_LIMIT_MS = 40000;

/** A chapter opens at a heading (or the top of the page) and drifts on by `drift` css px. */
const PAGES = {
  fixtures:  { chapters: [['The gameweek', null, 300]] },
  matchup:   { chapters: [
    ['The score', null, 170], ['Five factors', 'Score breakdown', 60],
    ['Attack v defence', 'Counter-matchups', 260], ['Next ten', 'Next 10 GWs outlook', 60]] },
  ranker:    { chapters: [['Top pick', null, 60], ['Every player', 'All players', 900]] },
  dashboard: { chapters: [
    ['All 15', 'Squad board', 180], ['Captain', 'Captain', 40], ['Risks', 'Risks', 40]] },
  planner:   { chapters: [
    ['Chips', 'Chips', 40], ['Best move', 'One per mode', 160],
    ['Captain and XI', 'Captain and XI', 40], ['Sell or hold', 'Sell or hold', 160]] },
};

/** Set the app up the way a visitor would: a squad picked, a fixture chosen. Runs in the page. */
async function setUp(page) {
  // The app's own copy of the store: the same module address its page loaded it from.
  const main = document.querySelector('script[type=module][src*="js/main.js"]').src;
  const { store } = await import(main.replace('main.js', 'store.js'));
  while (!store.getSeason()) await new Promise(resolve => setTimeout(resolve, 100));
  if (page === 'dashboard' || page === 'planner') {
    const { mostOwnedSquad } = await import(new URL('tools/showcase/most-owned.js', location.origin).href);
    store.setSquad(mostOwnedSquad(store.getPlayers()).playerIds);
  }
  let fixture = null;
  if (page === 'matchup') {
    const { loadShowcaseData } = await import(new URL('js/showcase/data.js', location.origin).href);
    const { buildTags } = await import(new URL('js/showcase/model.js', location.origin).href);
    const { season, ctx } = await loadShowcaseData();
    const low = buildTags(season, ctx).filter(t => t.gw === season.upcomingGw)
      .reduce((a, b) => (b.score < a.score ? b : a));
    store.emit('player:selected', { fixtureId: low.fixtureId });
    const [home, away] = low.isHome ? [low.club, low.opponent] : [low.opponent, low.club];
    fixture = `${home.name} v ${away.name}`;
  }
  location.hash = page;
  return { gw: store.getSeason().upcomingGw, fixture };
}

/** Resolves once the page's text and height have stopped changing. Runs in the page. */
async function settled({ quiet, limit }) {
  await document.fonts.ready;
  const look = () => `${document.documentElement.scrollHeight}|${document.body.innerText}`;
  const end = performance.now() + limit;
  let last = look();
  for (let since = performance.now(); performance.now() - since < quiet;) {
    if (performance.now() > end) throw new Error('The page never settled');
    await new Promise(resolve => setTimeout(resolve, 200));
    const now = look();
    if (now !== last) { last = now; since = performance.now(); }
  }
}

/** Page offset of each chapter, and the height of the bar pinned to the top. Runs in the page. */
function measure({ chapters, gap }) {
  const bar = Math.round(document.querySelector('.app-nav').getBoundingClientRect().height);
  const isShown = e => e.offsetParent !== null;
  const headings = [...document.querySelectorAll('h1, h2, h3, h4')].filter(isShown);
  const starts = chapters.map(([label, heading, drift]) => {
    if (!heading) return { label, from: 0, drift };
    const found = headings.find(h => h.textContent.trim().toLowerCase() === heading.toLowerCase());
    if (!found) throw new Error(`No "${heading}" heading. Found: ${headings.map(h => h.textContent.trim()).join(' | ')}`);
    return { label, from: Math.round(found.getBoundingClientRect().top + scrollY - bar - gap), drift };
  });
  const tabs = document.querySelector('.module-nav')?.getBoundingClientRect();
  const hasTabs = Boolean(tabs) && getComputedStyle(document.querySelector('.module-nav')).position === 'fixed';
  return { bar, tabs: hasTabs ? Math.round(tabs.height) : 0, starts, height: document.documentElement.scrollHeight };
}

/** PNG in, WebP out, through the browser's own encoder. Runs in the page. */
async function toWebp({ png, quality }) {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  return canvas.toDataURL('image/webp', quality).split(',')[1];
}

async function capture(browser, encoder, page, size) {
  const { width, height, scale } = SIZES[size];
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, hasTouch: size === 'phone', reducedMotion: 'reduce',
  });
  const tab = await context.newPage();
  // index.html asks for /v2/..., which vercel.json maps to the same files; a plain server doesn't.
  await tab.route('**/v2/**', route => route.continue({ url: route.request().url().replace('/v2/', '/') }));
  await tab.goto(`${base}/#fixtures`);
  const { gw, fixture } = await tab.evaluate(setUp, page);
  await tab.evaluate(settled, { quiet: QUIET_MS, limit: SETTLE_LIMIT_MS });

  const { bar, tabs, starts, height: full } = await tab.evaluate(measure, { chapters: PAGES[page].chapters, gap: HEADING_GAP });
  const view = height - bar - tabs;                       // what the scrolling part shows at once
  const furthest = Math.max(0, full - bar - tabs - view);
  const chapters = starts.map(({ label, from, drift }) => {
    const start = Math.min(from, furthest);
    return { label, from: start, to: Math.min(start + drift, furthest) };
  });
  const body = Math.max(...chapters.map(c => c.to)) + view;

  const files = {};
  const shoot = async (part, clip) => {
    const png = (await tab.screenshot({ fullPage: true, clip })).toString('base64');
    const webp = Buffer.from(await encoder.evaluate(toWebp, { png, quality: WEBP_QUALITY }), 'base64');
    files[part] = { width, height: clip.height };
    await writeFile(new URL(`${page}-${size}${part === 'page' ? '' : `-${part}`}.webp`, SHOTS), webp);
    return webp.length;
  };
  const bytes = [await shoot('bar', { x: 0, y: 0, width, height: bar })];
  if (tabs) {
    const at = await tab.evaluate(() => document.querySelector('.module-nav').getBoundingClientRect().top);
    const png = (await tab.screenshot({ clip: { x: 0, y: at, width, height: tabs } })).toString('base64');
    await writeFile(new URL(`${page}-${size}-tabs.webp`, SHOTS),
      Buffer.from(await encoder.evaluate(toWebp, { png, quality: WEBP_QUALITY }), 'base64'));
    await tab.addStyleTag({ content: '.module-nav { visibility: hidden !important; }' });
  }
  bytes.push(await shoot('page', { x: 0, y: bar, width, height: body }));
  console.log(`${page} ${size}: ${width}x${body}, ${Math.round(bytes[1] / 1024)} KB`, chapters.map(c => `${c.label} ${c.from}-${c.to}`).join(', '));
  await context.close();
  return { page, size, gw, fixture, shot: { width, bar, tabs, view, height: body, chapters } };
}

await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch();
const encoder = await browser.newPage();
const jobs = Object.keys(PAGES).flatMap(page => Object.keys(SIZES).map(size => [page, size]));
const done = [];
// A few at a time: the Planner alone keeps a core busy.
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) done.push(await capture(browser, encoder, ...job));
}));
await browser.close();

const pages = Object.fromEntries(Object.keys(PAGES).map(page => [page,
  Object.fromEntries(done.filter(d => d.page === page).map(d => [d.size, d.shot]))]));
const { gw } = done[0];
const { fixture } = done.find(d => d.page === 'matchup');
await writeFile(new URL('js/showcase/screens.js', ROOT), `/**
 * js/showcase/screens.js
 * Layer: showcase data. Written by tools/showcase/screens.js, so change that instead. When the app was
 * photographed, and for each picture (css px): the pinned bar, the phone tab bar, the part that
 * scrolls, how much of it shows at once, and where each chapter starts and drifts to.
 */

export const CAPTURED = ${JSON.stringify({ at: new Date().toISOString(), gw, fixture })};

export const SCREENS = ${JSON.stringify(pages, null, 2)};
`);
