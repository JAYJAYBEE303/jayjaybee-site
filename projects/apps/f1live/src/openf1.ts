// OpenF1 fetch, throttled, with finished sessions kept in the Cache API.

import { parseCircuit } from './trackMarks.ts';

const API = 'https://api.openf1.org/v1/';
let nextSlot = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Finished sessions don't change, so per-session responses are kept in the Cache API.
// ponytail: no expiry; "Clear saved data" in the help dialog empties it.
const CACHE = 'openf1-v1';
const openCache = (): Promise<Cache | null> =>
  globalThis.caches?.open(CACHE).catch(() => null) ?? Promise.resolve(null);

export async function api<T = unknown>(path: string): Promise<T[]> {
  const cache = path.includes('session_key=') ? await openCache() : null;
  const hit = await cache?.match(API + path);
  if (hit) return hit.json();
  for (let attempt = 0; ; attempt++) {
    const wait = nextSlot - Date.now();
    // ponytail: fixed spacing keeps us under OpenF1's free-tier burst limit; 429s back off below.
    nextSlot = Math.max(nextSlot, Date.now()) + 400;
    if (wait > 0) await sleep(wait);
    const res = await fetch(API + path);
    if (res.ok) {
      cache?.put(API + path, res.clone()).catch(() => {}); // full storage: just don't cache
      return res.json();
    }
    if (res.status === 404) return []; // OpenF1 answers "no results" with 404
    if (res.status !== 429 || attempt >= 5) throw new Error(`OpenF1 returned ${res.status}`);
    await sleep(2000 * (attempt + 1));
  }
}

export const clearCache = () => globalThis.caches?.delete(CACHE).catch(() => {});

// Map rotation (degrees, as on broadcast maps) and corner numbers; FastF1's source. Optional: nothing on failure.
export async function circuitInfo(circuitKey: number, year: number) {
  try {
    const res = await fetch(`https://api.multiviewer.app/api/v1/circuits/${circuitKey}/${year}`);
    return parseCircuit(res.ok ? await res.json() : null);
  } catch {
    return parseCircuit(null); // blocked or offline: map stays unrotated, corners unnumbered
  }
}
