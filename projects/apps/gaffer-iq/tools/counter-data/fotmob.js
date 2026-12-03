/**
 * tools/counter-data/fotmob.js
 * The only network code in the counter-data pipeline: FotMob's Premier League
 * fixture list and per-match shot maps.
 *
 * FotMob's JSON is unofficial and undocumented. Every shape read here was
 * written from the implementation brief, NOT checked against a live response:
 * the sandbox that wrote it could not reach fotmob.com. So readers search by
 * key instead of hard-coding deep paths, and anything unexpected throws - the
 * build stops rather than guessing. tools/counter-data/coverage-{season}.md is
 * where the first live run reports what FotMob actually sends.
 *
 * Politeness: one request at a time, >= 2 s apart, a browser User-Agent,
 * 3 retries with exponential backoff on 429/5xx, and a hard stop when both the
 * API and the page answer 403. No signed headers, no challenge solving.
 */

export const PL_LEAGUE_ID = 47;
const BASE = 'https://www.fotmob.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const MIN_GAP_MS = 2000;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let lastAt = 0;

/**
 * Throttled GET with retries on 429/5xx. Never throws on an HTTP status.
 *
 * @param {string} url
 * @param {{fetchImpl?: typeof fetch, gapMs?: number}} [opts]  injectable for tests
 * @returns {Promise<{status: number, body: string}>}
 */
export async function get(url, { fetchImpl = fetch, gapMs = MIN_GAP_MS } = {}) {
  for (let attempt = 0; ; attempt++) {
    const wait = lastAt + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: 'application/json, text/html' } });
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await sleep(gapMs * 2 ** (attempt + 1));
      continue;
    }
    return { status: res.status, body: await res.text() };
  }
}

/** First value stored under `key` anywhere in a JSON tree (depth-first), else undefined. */
export function findKey(node, key) {
  if (!node || typeof node !== 'object') return undefined;
  if (Object.hasOwn(node, key)) return node[key];
  for (const v of Object.values(node)) {
    const hit = findKey(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** A 200 JSON body, parsed; null for HTML, an error status or a non-JSON body. */
function asJson({ status, body }) {
  if (status !== 200 || !/^\s*[[{]/.test(body)) return null;
  try { return JSON.parse(body); } catch { return null; }
}

/** The Next.js page state embedded in a FotMob HTML page, or null. */
export function parseNextData(html) {
  const m = /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

const head = (r) => `HTTP ${r.status}: ${r.body.slice(0, 200).replace(/\s+/g, ' ')}`;

/**
 * Every Premier League match of a season.
 *
 * @param {string} season  start year, '2025' = 2025/26
 * @returns {Promise<{id: string, homeId: number, awayId: number, home: object,
 *                    away: object, finished: boolean, utcTime: string|null}[]>}
 */
export async function leagueMatches(season, opts) {
  const label = `${season}/${Number(season) + 1}`;
  const res = await get(`${BASE}/api/data/leagues?id=${PL_LEAGUE_ID}&season=${encodeURIComponent(label)}`, opts);
  const all = findKey(asJson(res), 'allMatches');
  if (!Array.isArray(all)) throw new Error(`FotMob league list: no allMatches array (${head(res)})`);
  // A 20-club double round robin. Anything else is a partial list (findKey
  // reached the wrong block) and would build quietly from too few matches.
  if (all.length !== 380) throw new Error(`FotMob league list: ${all.length} matches, expected 380`);
  return all.map((m) => {
    if (!m?.id || !m.home?.id || !m.away?.id) throw new Error(`FotMob league list: odd row ${JSON.stringify(m).slice(0, 200)}`);
    return {
      id: String(m.id),
      homeId: Number(m.home.id),
      awayId: Number(m.away.id),
      home: { id: Number(m.home.id), name: m.home.name, shortName: m.home.shortName },
      away: { id: Number(m.away.id), name: m.away.name, shortName: m.away.shortName },
      finished: m.status?.finished === true && !m.status?.cancelled,
      utcTime: m.status?.utcTime ?? null,
    };
  });
}

/** FotMob shot -> the fields the build reads (cache record; raw payloads are not kept). */
function trimShot(s) {
  return {
    teamId: Number(s.teamId),
    xg: s.expectedGoals ?? s.xg ?? null,
    situation: s.situation ?? null,
    x: s.x ?? null,
    y: s.y ?? null,
    isFromInsideBox: s.isFromInsideBox ?? null,
    isOwnGoal: s.isOwnGoal === true,
  };
}

const refused = (r) => r.status === 403 || r.status === 429;
let refusedRun = 0;

/**
 * One match's shot map: the JSON API first, then the match page's
 * __NEXT_DATA__. Throws when both answer 403, or when 3 matches in a row end
 * without a shot map after a 403/429 (FotMob is refusing: stop, don't push on).
 *
 * @param {string} matchId
 * @returns {Promise<{shots: object[]|null, via: 'api'|'next_data'|null}>}
 *          shots null when neither path carries a shot map
 */
export async function matchShots(matchId, opts) {
  const api = await get(`${BASE}/api/data/matchDetails?matchId=${matchId}`, opts);
  const apiShots = findKey(findKey(asJson(api), 'shotmap'), 'shots');
  if (Array.isArray(apiShots)) { refusedRun = 0; return { shots: apiShots.map(trimShot), via: 'api' }; }

  const page = await get(`${BASE}/match/${matchId}`, opts);
  if (api.status === 403 && page.status === 403) {
    throw new Error(`FotMob blocked match ${matchId}: API ${head(api)} / page ${head(page)}`);
  }
  const pageShots = findKey(findKey(page.status === 200 ? parseNextData(page.body) : null, 'shotmap'), 'shots');
  if (Array.isArray(pageShots)) { refusedRun = 0; return { shots: pageShots.map(trimShot), via: 'next_data' }; }
  if ((refused(api) || refused(page)) && ++refusedRun >= 3) {
    throw new Error(`FotMob refusing: 3 matches in a row without a shot map, last ${matchId}: API ${head(api)} / page ${head(page)}`);
  }
  return { shots: null, via: null, why: `API ${head(api)} / page ${head(page)}` };
}
