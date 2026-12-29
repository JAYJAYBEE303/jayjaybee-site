// Active aero (2026 on): the Straight Mode zones, the only places where drivers may open their wings. The FIA sets them for
// each circuit. The feed doesn't say when a car uses one. Pure, apart from keeping the last result.
import type { Pt } from './replay.ts';
import { lapFraction } from './replay.ts';
import type { Race } from './race.ts';
import { hasErs } from './ers.ts';

type XY = readonly [x: number, y: number];
/** Where it starts, where it starts in low grip (null: not used then) and where it ends, in the feed's coordinates. */
export type AeroZone = readonly [start: XY, low: XY | null, end: XY];

/** By OpenF1 circuit_key; an empty list means the circuit has none. Read off the FIA's 2026 circuit maps (README). */
export const AERO_ZONES: Record<number, readonly AeroZone[]> = {
  10: [[[-4090, 3079], [-4289, 3250], [-7121, 6663]], [[-5065, 10498], [-4734, 10709], [-2617, 11742]], [[993, 9556], null, [2494, 962]], [[4603, 468], null, [7492, -4608]], [[1639, -4078], [1262, -3714], [-3397, 764]]], // Melbourne
  49: [[[-4614, -376], [-4878, -65], [-6521, 2797]], [[53, 2996], [-152, 3349], [-1462, 5579]], [[-746, 6198], [-379, 5625], [5093, -2937]], [[1923, -1145], [1480, -1241], [-4371, -2518]]], // Shanghai
  46: [[[-13178, 1508], [-12596, 1083], [-6935, -1266]], [[716, 394], [1391, -287], [4980, -4493]]], // Suzuka
  151: [[[-2408, -4058], null, [8993, -3128]], [[9397, 684], [8818, 701], [-1737, 1048]], [[1393, 378], [2010, 21], [4469, -1422]]], // Miami
  23: [[[-2305, 5079], [-2370, 5687], [-2053, 9925]], [[-942, 11562], null, [-801, 16067]], [[-189, 15232], [163, 14406], [2491, 6196]], [[2496, 4285], [2711, 3524], [3282, -1098]]], // Montreal
  15: [[[-6660, -5565], [-6553, -5196], [-5394, -3342]], [[-3947, -5857], [-3947, -5857], [-2258, -4486]], [[-2722, -131], [-2265, 72], [759, 1581]], [[2538, 1539], [2307, 1186], [-2567, -6458]]], // Catalunya
  19: [[[-3702, -1370], [-4039, -864], [-7997, 5019]], [[-7215, 5674], [-6500, 5663], [-1156, 4957]], [[-1148, 2035], [-684, 2052], [2927, 2096]], [[3330, -601], [2849, -739], [-2501, -2187]]], // Spielberg
  2: [[[5934, 6952], [5504, 7343], [1857, 10473]], [[-558, 10839], null, [4026, 12986]], [[6375, 2668], [6080, 2166], [3030, -3734]], [[-2039, 817], [-1755, 1211], [-353, 3132]]], // Silverstone
  7: [[[-1015, 4072], [-505, 3796], [1770, 1757]], [[4337, -1691], [5968, -4211], [8250, -11018]], [[-3985, -12093], [-3737, -11702], [-1345, -9647]], [[1088, -4873], [977, -4606], [22, -1345]], [[-377, 1218], [-632, 1605], [-2069, 3778]]], // Spa-Francorchamps
  4: [[[-4970, 4059], [-4305, 3786], [-2620, 2433]], [[-1855, 4721], [-1691, 5001], [-510, 7108]], [[4263, 2106], [4064, 1897], [2593, 361]], [[-54, -1345], [-795, -716], [-5676, 3281]]], // Hungaroring
  55: [[[6510, 2599], [5810, 2639], [2741, 1816]], [[-787, 437], [-570, 993], [1420, 6241]]], // Zandvoort
  39: [[[2434, 14200], [2812, 14263], [6498, 14521]], [[9550, 11773], [9046, 11493], [2642, 6331]], [[1675, 3170], [1630, 2693], [1027, -3856]], [[-1472, -3871], [-1499, -3152], [-666, 7566]]], // Monza
  153: [[[-793, -1977], [-1077, -1525], [-2968, 1644]], [[5974, -1293], [5711, -1336], [2062, -1900]]], // Madring
  144: [[[-10051, -5902], [-7384, -4029], [3525, 442]], [[1211, 3298], [790, 3140], [-5159, 634]]], // Baku
  12: [[[-3448, 2545], [-3057, 2674], [-533, 3629]], [[5229, -2212], [4955, -2226], [2080, -2448]], [[-3191, -2812], [-3056, -2787], [3894, -1608]], [[3802, -760], [3574, -784], [-4042, -1448]]], // Kuala Lumpur
  61: [[[-1592, 159], null, [-7533, 1831]], [[-11752, 776], [-11967, 340], [-12971, -1372]], [[-10454, -3683], [-10356, -3166], [-9731, -529]], [[-6183, -1477], [-5981, -1490], [-3149, -1625]], [[1167, -1307], [1094, -704], [492, 3339]]], // Singapore
  9: [[[14433, 6200], [13794, 5972], [4904, 4224]], [[-1760, -94], [-1244, -459], [2981, -3713]]], // Austin
  65: [[[11604, -3146], [11199, -3810], [8906, -7422]], [[4252, -2634], [3537, -2329], [15, -1775]], [[-339, 1232], [465, 1108], [10736, -268]]], // Mexico City
  14: [[[993, -7064], [1117, -6586], [2295, -2012]], [[-3716, -14], [-4047, -3594], [-2802, -8215]]], // Interlagos
  152: [[[537, 2586], [501, 3098], [255, 10219]], [[-5276, 16398], [-5469, 16036], [-7731, -246]], [[-5943, -1718], [-5430, -1710], [-715, -1645]]], // Las Vegas
  150: [[[-663, 7903], [-270, 8334], [966, 9698]], [[2112, 2696], null, [5441, 2088]], [[3292, -1496], [3082, -1943], [1852, -4336]], [[513, -3928], [240, -3413], [-4290, 4699]]], // Lusail
  70: [[[2244, 7317], null, [2152, 11506]], [[1200, 10816], [1057, 10359], [-2195, 841]], [[-1018, -946], [34, -2155], [4613, -5183]], [[-189, 2023], [-58, 2032], [4013, 2476]]], // Yas Marina Circuit
  22: [], // Monte Carlo
};

/** The zones as lines along the track. */
export function aeroRuns(outline: readonly Pt[], cum: readonly number[], zones: readonly AeroZone[], lowGrip: boolean): Pt[][] {
  const n = outline.length, total = cum[n - 1] + Math.hypot(outline[0].x - outline[n - 1].x, outline[0].y - outline[n - 1].y);
  const place = ([x, y]: XY) => lapFraction(outline, cum, { x, y }) * total;
  const at = (d: number): Pt => { // d: 0 to one lap
    const next = cum.findIndex((c) => c > d), i = next < 0 ? n - 1 : next - 1, a = outline[i], b = outline[(i + 1) % n];
    const k = (d - cum[i]) / ((next < 0 ? total : cum[next]) - cum[i] || 1);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };
  return zones.flatMap(([dry, low, finish]) => {
    const from = lowGrip ? low : dry;
    if (!from) return [];
    const start = place(from), end = place(finish), stop = end > start ? end : end + total; // over the start line
    const between = [...cum, ...cum.map((c) => c + total)].filter((c) => c > start && c < stop);
    return [[start, ...between, stop].map((d) => at(d % total))];
  });
}

/** Whether race control has declared low grip at the playhead. */
export const lowGrip = (R: Race) => /^LOW GRIP/i.test(R.rc.findLast((r) => r.t <= R.t && /^(LOW|NORMAL) GRIP CONDITIONS/i.test(r.message ?? ''))?.message ?? '');

const last = new WeakMap<Race, { outline: unknown; low: boolean; runs: Pt[][] | null }>();
/** This race's zones: undefined while the map is loading, null when they aren't known. */
export function aeroZones(R: Race): Pt[][] | null | undefined {
  if (!hasErs(R.session)) return null;
  if (!R.outline || !R.cum) return undefined;
  const low = lowGrip(R), kept = last.get(R);
  if (kept && kept.outline === R.outline && kept.low === low) return kept.runs;
  const zones = AERO_ZONES[R.session.circuit_key], runs = zones ? aeroRuns(R.outline, R.cum, zones, low) : null;
  last.set(R, { outline: R.outline, low, runs });
  return runs;
}
