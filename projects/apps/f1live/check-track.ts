// Self-check for the map's optional layers: corner numbers, sector ends, race gaps (`npm test`, node's own test runner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornerMarks, parseCircuit, sectorEnds, sectorMarks, spotAt } from './src/trackMarks.ts';
import { cumulative, lapFraction } from './src/replay.ts';
import type { Lap, Sample } from './src/replay.ts';
import { buildRace, driverLap, gapTags, lapMarks } from './src/race.ts';
import { realRing, realScene } from './src/drawMap.ts';
import { morphScene } from './src/morph.ts';
import { toSnapshot } from './src/toSnapshot.ts';
import { createMockController } from './src/mock/controller.ts';
import { mockScene } from './src/mock/data.ts';
import { paintMap } from './src/paint.ts';
import type { MapScene } from './src/paint.ts';
import { INTERLAGOS, SILVERSTONE, SUZUKA } from './test/outlines.ts';
import { lap, ms, raceData, raceSession } from './test/race-fixture.ts';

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
test('sector marks: a line where each sector starts, named after it, with a flag at the start line', () => {
  const marks = sectorMarks(box, [0.125, 0.5]);
  assert.deepEqual(marks.map((m) => m.text), ['/ S1', 'S2', 'S3']);
  assert.deepEqual(marks.map((m) => !!m.flag), [true, false, false]);
  const [, one] = marks; // an eighth of a lap: middle of the top edge
  assert.ok(Math.abs((one.a[0] + one.b[0]) / 2 - 200) < 1e-6 && Math.abs((one.a[1] + one.b[1]) / 2 - 100) < 1e-6);
  assert.ok(Math.abs(one.a[0] - one.b[0]) < 1e-6 && Math.abs(one.a[1] - one.b[1]) > 12, 'square to the track');
  for (const m of marks) assert.ok(offTrack(box, [m.x, m.y]) >= 10, `${m.text} is on the track`);
});
test('the start marker lies along the start line, even where the measured lap overlaps itself', () => {
  const overlapping: XY[] = [[100, 100], [300, 100], [300, 300], [100, 300], [100, 110], [112, 104]]; // ends past its start
  const [start] = sectorMarks(overlapping, [0.3, 0.6]);
  assert.ok(Math.abs(start.a[0] - start.b[0]) < 1e-6, 'upright, square to the first stretch of track');
});
test('sector labels go below the track where there is room: gap tags sit above it', () => {
  const [, two] = sectorMarks(box, [0.125, 0.625], [{ x: 200, y: 139 }]); // a corner number not far below: more room above
  assert.ok(two.y > 100, `${two.y}`);
});
test('sector labels take the side of the track without a corner number', () => {
  const [, two] = sectorMarks(box, [0.125, 0.5]);
  const [, moved] = sectorMarks(box, [0.125, 0.5], [{ x: two.x, y: two.y }]);
  assert.ok(dist([two.x, two.y], [moved.x, moved.y]) > 20);
});
test('sector marks are at the same share of the lap in both views, and travel between them', () => {
  const R = real(SILVERSTONE);
  R.sectorEnds = [0.307, 0.723];
  const starts = [0, ...R.sectorEnds];
  const size = [705, 480, 30] as const, map = realScene(R, ...size)!, ring = realRing(R, ...size)!;
  const mid = (m: { a: XY; b: XY }): XY => [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2];
  map.sectors!.forEach((m, i) => {
    const line = map.outline.map(([x, y]) => ({ x, y })), [x, y] = mid(m);
    const off = Math.abs(lapFraction(line, cumulative(line), { x, y }) - starts[i]);
    assert.ok(Math.min(off, 1 - off) < 0.002);
  });
  const { cx, cy, r, dir } = ring.ring!;
  ring.sectors!.forEach((m, i) => {
    const a = dir * starts[i] * Math.PI * 2 - Math.PI / 2;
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

// ---- where a gap tag goes ----
/** Paints a scene and returns where each driver's code was written. */
function paintedCodes(cars: [code: string, x: number, y: number][], size: [number, number] = [500, 400]) {
  const g = globalThis as Record<string, unknown>, before = [g.getComputedStyle, g.devicePixelRatio], at = new Map<string, XY>();
  g.getComputedStyle = () => ({ getPropertyValue: () => '' }); g.devicePixelRatio = 1;
  const ctx = new Proxy({ measureText: (t: string) => ({ width: t.length * 6 }), fillText: (t: string, x: number, y: number) => { at.set(t, [x, y]); } } as Record<string, unknown>,
    { get: (o, k: string) => o[k] ?? (() => {}), set: () => true });
  const scene: MapScene = {
    outline: [[50, 50], [450, 50], [450, 350]], drs: [], status: 'green', sc: null,
    cars: cars.map(([code, x, y]) => ({ code, colour: 'red', x, y, selected: false, inPit: false, tag: { pos: 1, gap: '+1.0' } })),
  };
  paintMap({ clientWidth: size[0], clientHeight: size[1], width: size[0], height: size[1], getContext: () => ctx } as unknown as HTMLCanvasElement,
    () => scene, { labels: true, drs: false, gaps: true });
  [g.getComputedStyle, g.devicePixelRatio] = before;
  return at;
}
test('gap tags stay put just above their car, whoever is around it', () => {
  const alone = paintedCodes([['AAA', 200, 200]]).get('AAA')!;
  assert.ok(alone[1] < 200 - 10 && alone[1] > 200 - 26, `a few pixels above: ${alone}`);
  const crowd = paintedCodes([['BBB', 203, 201], ['CCC', 206, 196], ['AAA', 200, 200], ['DDD', 190, 185]]);
  assert.deepEqual(crowd.get('AAA'), alone);
  assert.equal(crowd.size, 6, 'every tag is drawn, overlapping or not'); // four codes, one place, one gap text
  assert.deepEqual(paintedCodes([['AAA', 260, 230]]).get('AAA'), [alone[0] + 60, alone[1] + 30], 'and moves exactly as the car does');
});
test('gap tags are not cut off at the edge of the map', () => {
  const [x, y] = paintedCodes([['AAA', 4, 6]]).get('AAA')!;
  assert.ok(x >= 0 && y >= 5);
});

// ---- toggles, in both sources ----
test('each layer switches on its own and starts off', () => {
  let snap = {} as ReturnType<typeof toSnapshot>;
  const c = createMockController({ onTick: (s) => { snap = s; } });
  c.setScenario('live');
  assert.deepEqual(snap.layers, { corners: false, sectors: false, gaps: false, aero: false });
  c.actions.toggleLayer('sectors');
  assert.deepEqual(snap.layers, { corners: false, sectors: true, gaps: false, aero: false });
  c.actions.toggleLayer('gaps');
  c.actions.toggleLayer('sectors');
  assert.deepEqual(snap.layers, { corners: false, sectors: false, gaps: true, aero: false });
  const scene = mockScene(c.state)(700, 460, 30);
  assert.ok(scene.corners!.length && scene.sectors!.length === 3 && scene.cars.every((x) => x.tag));
});

// ---- lap markers under the timeline ----
test('timeline: a mark at the start of every tenth lap, when the leader starts it', () => {
  // Car 1 laps in 90 s from 0:60; car 11 is slower, so it starts each lap later and must not move the mark.
  const long = { ...raceData, laps: [1, 11].flatMap((d) => Array.from({ length: 31 }, (_, i) => lap(d, i + 1, 60 + i * (d === 1 ? 90 : 93), d === 1 ? 90 : 93))) };
  const R = buildRace(raceSession, long, '#dim', 1), span = R.t1 - R.t0;
  const marks = lapMarks(R);
  assert.deepEqual(marks.map((m) => m.lap), [10, 20, 30]);
  marks.forEach((m) => assert.ok(Math.abs((m.left / 100) * span + R.t0 - ms(60 + (m.lap - 1) * 90)) < 1, `lap ${m.lap} at ${m.left}%`));
  R.t = R.t0 + (marks[1].left / 100) * span + 1000;
  assert.equal(driverLap(R, 1), 20, 'dragging to the mark shows that lap');
  assert.deepEqual(lapMarks(buildRace({ ...raceSession, session_type: 'Practice', session_name: 'Practice 1' }, long, '#dim', 1)), [], 'races only');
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
