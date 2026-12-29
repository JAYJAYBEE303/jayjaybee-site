// Self-check for the map's optional layers: corner numbers, sector ends, race gaps (`npm test`, node's own test runner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornerMarks, parseCircuit, sectorEnds, sectorMarks, spotAt } from './src/trackMarks.ts';
import { placeTags } from './src/tags.ts';
import type { TagCar } from './src/tags.ts';
import { cumulative, lapFraction } from './src/replay.ts';
import type { Lap, Sample } from './src/replay.ts';
import { buildRace, gapTags } from './src/race.ts';
import { realRing, realScene } from './src/drawMap.ts';
import { morphScene } from './src/morph.ts';
import { toSnapshot } from './src/toSnapshot.ts';
import { createMockController } from './src/mock/controller.ts';
import { mockScene } from './src/mock/data.ts';
import { paintMap } from './src/paint.ts';
import { INTERLAGOS, SILVERSTONE, SUZUKA } from './test/outlines.ts';
import { ms, raceData, raceSession } from './test/race-fixture.ts';

type XY = [number, number];
const box: XY[] = [[100, 100], [300, 100], [300, 300], [100, 300]]; // px, clockwise, start top left
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Shortest distance from p to the closed line. */
const offTrack = (line: readonly XY[], p: XY) => Math.min(...line.map((a, i) => {
  const b = line[(i + 1) % line.length], dx = b[0] - a[0], dy = b[1] - a[1];
  const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return dist(p, [a[0] + dx * k, a[1] + dy * k]);
}));
const real = (pts: readonly XY[]) => {
  const R = buildRace(raceSession, raceData, '#dim', 1);
  R.outline = pts.map(([x, y], i) => ({ x, y, t: ms(i) }));
  R.cum = cumulative(R.outline);
  return R;
};

// ---- circuit data ----
test('circuit data: rotation and corners, with a letter where there is one', () => {
  assert.deepEqual(parseCircuit({
    rotation: 92,
    corners: [{ number: 1, angle: 10, trackPosition: { x: 5, y: -6 } }, { number: 7, letter: 'A', trackPosition: { x: 1, y: 2 } }],
  }), { rotation: 92, corners: [{ text: '1', x: 5, y: -6 }, { text: '7A', x: 1, y: 2 }] });
});
test('circuit data: anything missing or malformed is left out, not guessed', () => {
  assert.deepEqual(parseCircuit(null), { rotation: null, corners: [] });
  assert.deepEqual(parseCircuit({ rotation: '92', corners: [{ number: 1 }, { trackPosition: { x: 1, y: 1 } }, { number: 3, trackPosition: { x: null, y: 1 } }] }),
    { rotation: null, corners: [] });
});

// ---- corner numbers ----
test('corner numbers sit just outside the bend, clear of the track', () => {
  const marks = cornerMarks(box, box.map(([x, y], i) => ({ text: String(i + 1), x, y })));
  assert.deepEqual(marks.map((m) => m.text), ['1', '2', '3', '4']);
  for (const [i, m] of marks.entries()) {
    assert.ok(m.x < 100 || m.x > 300 || m.y < 100 || m.y > 300, `corner ${m.text} is outside`);
    const d = dist([m.x, m.y], box[i]);
    assert.ok(d >= 12 && d <= 30, `corner ${m.text} is ${d} px from its corner`);
  }
});
test('corner numbers stay off the track and off each other on real circuits, at desktop and phone size', () => {
  for (const [name, pts] of [['Silverstone', SILVERSTONE], ['Interlagos', INTERLAGOS], ['Suzuka', SUZUKA]] as const) {
    for (const [w, h] of [[705, 460], [366, 280]]) {
      const R = real(pts);
      R.corners = R.outline!.filter((_, i) => i % 4 === 2).map((p, i) => ({ text: String(i + 1), x: p.x, y: p.y }));
      const scene = realScene(R, w, h, 30)!;
      assert.equal(scene.corners!.length, R.corners.length);
      scene.corners!.forEach((m, i) => {
        assert.ok(offTrack(scene.outline, [m.x, m.y]) >= 10, `${name} ${w}: ${m.text} is on the track`);
        for (const o of scene.corners!.slice(i + 1)) assert.ok(dist([m.x, m.y], [o.x, o.y]) >= 10, `${name} ${w}: ${m.text} and ${o.text} collide`);
      });
    }
  }
});

// ---- sector ends ----
const square = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]].map(([x, y], i) => ({ x, y, t: i }));
const cum = cumulative(square);
/** A driver doing 40 s laps of the square at constant speed from t = 0. */
const loc = (laps: number): Sample[] => Array.from({ length: laps * 40 + 1 }, (_, s) => {
  const d = ((s / 40) % 1) * 4, k = Math.floor(d), a = square[k], b = square[(k + 1) % 4];
  return { x: a.x + (b.x - a.x) * (d - k), y: a.y + (b.y - a.y) * (d - k), t: s * 1000 };
});
const laps = (n: number, s1: (i: number) => number | null, s2 = 18): Lap[] => Array.from({ length: n }, (_, i) => ({
  driver_number: 1, lap_number: i + 1, lap_duration: 40, duration_sector_1: s1(i), duration_sector_2: s2, duration_sector_3: 10, t: i * 40e3,
}));
test('sector ends: where cars are when each sector time is set', () => {
  const ends = sectorEnds(new Map([[1, laps(8, () => 12)]]), [new Map([[1, loc(8)]])], square, cum)!;
  assert.ok(Math.abs(ends[0] - 0.3) < 1e-6 && Math.abs(ends[1] - 0.75) < 1e-6, String(ends));
});
test('sector ends: one odd lap does not move the line', () => {
  const ends = sectorEnds(new Map([[1, laps(8, (i) => (i === 3 ? 20 : 12))]]), [new Map([[1, loc(8)]])], square, cum)!;
  assert.ok(Math.abs(ends[0] - 0.3) < 1e-6);
});
test('sector ends: not shown without enough laps, or when the laps disagree', () => {
  assert.equal(sectorEnds(new Map([[1, laps(3, () => 12)]]), [new Map([[1, loc(3)]])], square, cum), null);
  assert.equal(sectorEnds(new Map([[1, laps(8, () => null)]]), [new Map([[1, loc(8)]])], square, cum), null);
  assert.equal(sectorEnds(new Map([[1, laps(8, (i) => 5 + i * 3)]]), [new Map([[1, loc(8)]])], square, cum), null);
  assert.equal(sectorEnds(new Map([[1, laps(8, () => 12)]]), ['loading', undefined], square, cum), null);
});
test('sector marks: two lines across the track, labelled, on the circuit', () => {
  const marks = sectorMarks(box, [0.125, 0.5]);
  assert.deepEqual(marks.map((m) => m.text), ['S1 END', 'S2 END']);
  const [one] = marks; // an eighth of a lap: middle of the top edge
  assert.ok(Math.abs((one.a[0] + one.b[0]) / 2 - 200) < 1e-6 && Math.abs((one.a[1] + one.b[1]) / 2 - 100) < 1e-6);
  assert.ok(Math.abs(one.a[0] - one.b[0]) < 1e-6 && Math.abs(one.a[1] - one.b[1]) > 12, 'square to the track');
  for (const m of marks) assert.ok(offTrack(box, [m.x, m.y]) >= 10, `${m.text} is on the track`);
});
test('sector marks are at the same share of the lap in both views, and travel between them', () => {
  const R = real(SILVERSTONE);
  R.sectorEnds = [0.307, 0.723];
  const size = [705, 480, 30] as const, map = realScene(R, ...size)!, ring = realRing(R, ...size)!;
  const mid = (m: { a: XY; b: XY }): XY => [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2];
  map.sectors!.forEach((m, i) => {
    const line = map.outline.map(([x, y]) => ({ x, y })), [x, y] = mid(m);
    assert.ok(Math.abs(lapFraction(line, cumulative(line), { x, y }) - R.sectorEnds![i]) < 0.002);
  });
  const { cx, cy, r, dir } = ring.ring!;
  ring.sectors!.forEach((m, i) => {
    const a = dir * R.sectorEnds![i] * Math.PI * 2 - Math.PI / 2;
    assert.ok(dist(mid(m), [cx + Math.cos(a) * r, cy + Math.sin(a) * r]) < 1);
  });
  for (const [k, want] of [[0, map], [1, ring]] as const) {
    morphScene(map, ring, k, ...size).sectors!.forEach((m, i) => assert.ok(dist(mid(m), mid(want.sectors![i])) < 1e-6));
  }
  assert.equal(ring.corners, undefined, 'corner numbers are for the circuit only');
});

// ---- race gaps ----
test('gaps are to the car ahead in the race, whoever is nearby on the track', () => {
  const R = real(SILVERSTONE);
  R.t = ms(100.5);
  const rows = toSnapshot(R, {
    tab: 'telemetry', standKind: 'drivers', prefs: { speed: 1, names: true, drs: true, events: true, mph: false, circle: false, corners: false, sectors: false, gaps: true },
    reduced: false, pickOrder: [1, 11, 44], years: [2024], year: 2024, sessions: [], sessionValue: '9', mapNote: '', error: null, standingsMsg: null, meetingShort: '',
  });
  const tags = gapTags(R);
  assert.deepEqual([...tags.keys()], rows.rows.map((r) => r.d));
  assert.deepEqual([...tags.values()].map((t) => t.pos), [1, 2, 3]);
  // Same source as the tower's Interval column, to a tenth like the driver tiles.
  [...tags.values()].forEach((t, i) => {
    const full = rows.tower[i].interval;
    assert.equal(t.gap, /^\+\d+\.\d+$/.test(full) ? `+${Number(full).toFixed(1)}` : full);
  });
  // Moving a car on the map changes nothing: the gap is not measured on the track.
  const at = (i: number) => [{ ...R.outline![i], t: ms(0) }, { ...R.outline![i], t: ms(300) }];
  R.chunks[0] = new Map([[1, at(3)], [11, at(20)], [44, at(30)]]);
  const before = realScene(R, 700, 460, 30)!.cars.map((c) => [c.code, c.tag]);
  R.chunks[0] = new Map([[1, at(30)], [11, at(3)], [44, at(4)]]);
  assert.deepEqual(realScene(R, 700, 460, 30)!.cars.map((c) => [c.code, c.tag]), before);
  assert.deepEqual(realRing(R, 700, 460, 30)!.cars.map((c) => [c.code, c.tag]), before);
});

// ---- tag placement ----
const overlap = (a: TagCar, p: XY, b: TagCar, q: XY) => Math.abs(p[0] - q[0]) < (a.w + b.w) / 2 && Math.abs(p[1] - q[1]) < 14;
const car = (key: string, x: number, y: number, w = 60): TagCar => ({ key, x, y, w });
test('tags: a lone car keeps its tag to the right, as its name is', () => {
  const [x, y] = placeTags([car('A', 200, 200)], 500, 400, [], new Map()).get('A')!;
  assert.ok(x > 200 + 30 && y === 200);
});
test('tags: a full field on the grid never overlaps, and stays in the panel', () => {
  for (const [w, h] of [[705, 460], [366, 360]]) {
    const cars = Array.from({ length: 22 }, (_, i) => car(String(i), 120 + i * 3, 200 + i * 2));
    const at = placeTags(cars, w, h, [], new Map());
    assert.equal(at.size, 22, `all placed at ${w}`);
    cars.forEach((a, i) => {
      const p = at.get(a.key)!;
      assert.ok(p[0] - a.w / 2 >= 0 && p[0] + a.w / 2 <= w && p[1] - 7 >= 0 && p[1] + 7 <= h);
      for (const b of cars.slice(i + 1)) assert.ok(!overlap(a, p, b, at.get(b.key)!), `${a.key} and ${b.key} overlap at ${w}`);
    });
  }
});
test('tags: hold their side while there is room, instead of flickering', () => {
  const slots = new Map<string, number>(), b = car('B', 262, 200);
  placeTags([b, car('A', 200, 200)], 500, 400, [], slots); // B is in the way: A goes elsewhere
  const held = slots.get('A')!;
  assert.notEqual(held, 0);
  placeTags([car('B', 268, 200), car('A', 200, 200)], 500, 400, [], slots);
  assert.equal(slots.get('A'), held);
});
test('tags: keep out of blocked areas', () => {
  const at = placeTags([car('A', 100, 100)], 500, 400, [[110, 60, 100, 80]], new Map()).get('A')!;
  assert.ok(at[0] + 30 <= 110 || at[1] + 7 <= 60 || at[1] - 7 >= 140);
});

// ---- toggles, in both sources ----
test('each layer switches on its own and starts off', () => {
  let snap = {} as ReturnType<typeof toSnapshot>;
  const c = createMockController({ onTick: (s) => { snap = s; } });
  c.setScenario('live');
  assert.deepEqual(snap.layers, { corners: false, sectors: false, gaps: false });
  c.actions.toggleLayer('sectors');
  assert.deepEqual(snap.layers, { corners: false, sectors: true, gaps: false });
  c.actions.toggleLayer('gaps');
  c.actions.toggleLayer('sectors');
  assert.deepEqual(snap.layers, { corners: false, sectors: false, gaps: true });
  const scene = mockScene(c.state)(700, 460, 30);
  assert.ok(scene.corners!.length && scene.sectors!.length === 2 && scene.cars.every((x) => x.tag));
});
test('tags: rather over a map label than missing, when that is the only room left', () => {
  const at = placeTags([car('A', 40, 20, 60)], 120, 40, [[0, 0, 120, 40]], new Map());
  assert.equal(at.size, 1);
});

// ---- expanded map ----
test('expanded map: everything drawn grows together, and still fills the panel', () => {
  const seen: Record<string, number[]> = {};
  const g = globalThis as Record<string, unknown>, before = [g.getComputedStyle, g.devicePixelRatio];
  for (const scale of ['', '1.5']) {
    g.getComputedStyle = () => ({ getPropertyValue: (n: string) => (n === '--map-scale' ? scale : '') });
    g.devicePixelRatio = 1;
    let zoom = 1;
    const ctx = new Proxy({ setTransform: (a: number) => { zoom = a; }, scale: (a: number) => { zoom *= a; } } as Record<string, unknown>,
      { get: (o, k: string) => o[k] ?? (() => {}), set: () => true });
    paintMap({ clientWidth: 1200, clientHeight: 900, width: 1200, height: 900, getContext: () => ctx } as unknown as HTMLCanvasElement,
      (w, h) => { seen[scale] = [w, h, zoom]; return null; }, { labels: true, drs: true });
  }
  [g.getComputedStyle, g.devicePixelRatio] = before;
  assert.deepEqual(seen[''], [1200, 900, 1]);
  assert.deepEqual(seen['1.5'], [800, 600, 1.5]);
});
test('expanded map on an upright phone: a wide circuit turns on its side when that makes it bigger', () => {
  const R = real(INTERLAGOS); R.rot = 258; // as broadcast: wider than tall
  const size = (pts: XY[]) => [0, 1].map((k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k])));
  const flat = size(realScene(R, 366, 600, 30)!.outline), turned = size(realScene(R, 366, 600, 30, true)!.outline);
  assert.ok(Math.abs(turned[1] / turned[0] - flat[0] / flat[1]) < 0.01, 'same shape, a quarter round');
  assert.ok(turned[1] > flat[0] * 1.15, `${flat} -> ${turned}`);
  assert.deepEqual(size(realScene(R, 600, 366, 30, true)!.outline), size(realScene(R, 600, 366, 30)!.outline), 'no turn where it would not help');
});
