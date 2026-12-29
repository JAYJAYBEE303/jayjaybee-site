// Self-check for the 2026 rules: Overtake instead of DRS, and the ERS estimate (`npm test`, node's own test runner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ersAt, ersRuns, OT_DETECTION, typicalLap } from './src/ers.ts';
import { AERO_ZONES } from './src/aero.ts';
import { realRing, realScene } from './src/drawMap.ts';
import { morphScene } from './src/morph.ts';
import { paintMap } from './src/paint.ts';
import { cumulative, lapFraction } from './src/replay.ts';
import type { CarRow, Sample } from './src/replay.ts';
import { buildRace, chunkIndex, nextChunk } from './src/race.ts';
import type { RaceData } from './src/race.ts';
import { toSnapshot } from './src/toSnapshot.ts';
import { toViewModel } from './src/viewModel.ts';
import type { SourceUi } from './src/snapshot.ts';
import { at, lap, ms, raceData, raceSession } from './test/race-fixture.ts';

const ui = (prefs: Partial<SourceUi['prefs']> = {}): SourceUi => ({
  tab: 'telemetry', standKind: 'drivers', reduced: false, pickOrder: [1, 11, 44], years: [2026], year: 2026,
  prefs: { speed: 1, names: true, drs: true, events: true, mph: false, circle: false, corners: false, sectors: false, gaps: false, ...prefs },
  sessions: [], sessionValue: '9', mapNote: '', error: null, standingsMsg: null, meetingShort: '',
});
const s26 = { ...raceSession, year: 2026 };
const race = (extra: Partial<RaceData> = {}, session = s26) => buildRace(session, { ...raceData, ...extra }, '#dim', 1);
const view = (R: ReturnType<typeof race>, prefs = {}) => toViewModel(toSnapshot(R, ui(prefs)));
const rc = (...rows: [s: number, message: string, category?: string, flag?: string][]) =>
  rows.map(([s, message, category = 'Other', flag]) => ({ date: at(s), category, flag, message, scope: 'Track' }));

// ---- ERS estimate ----
/** Two seconds of car data around t = 0 at `kmh`, gaining `a` m/s². */
const run = (kmh: number, a: number, extra: Partial<CarRow> = {}): CarRow[] => Array.from({ length: 9 }, (_, i) => {
  const t = (i - 4) * 250;
  return { t, speed: Math.round(kmh + a * 3.6 * (t / 1000)), throttle: 100, brake: 0, ...extra };
});
test('ERS: how hard a flat-out car accelerates tells, and what can\'t be told is unclear', () => {
  assert.equal(ersAt(run(220, 8), 0), 'on');
  assert.equal(ersAt(run(220, 3.2), 0), 'off');
  assert.equal(ersAt(run(220, 4.9), 0), 'unclear', 'between the two groups');
  assert.equal(ersAt(run(325, 0), 0), 'unclear', 'near top speed drag hides it');
  assert.equal(ersAt(run(300, -1), 0), 'off', 'flat out and slowing: nothing left');
  assert.equal(ersAt(run(120, 9), 0), 'unclear', 'limited by grip, not power');
  assert.equal(ersAt(run(220, 8, { throttle: 60 }), 0), 'unclear');
  assert.equal(ersAt(run(220, -30, { throttle: 0, brake: 100 }), 0), 'off', 'braking');
  assert.equal(ersAt([], 0), 'unclear');
  assert.equal(ersAt(run(220, 8).slice(0, 2), 0), 'unclear', 'data gap');
  assert.equal(ersAt(run(220, 8).map((r) => ({ ...r, speed: undefined })), 0), 'unclear');
});

const ringTrack: Sample[] = Array.from({ length: 100 }, (_, i) => ({ x: Math.cos(i / 100 * 2 * Math.PI) * 1000, y: Math.sin(i / 100 * 2 * Math.PI) * 1000, t: i }));
test('ERS zones: where most cars deploy, where they are flat out without it, across the start line too', () => {
  const cum = cumulative(ringTrack), T = 20e3;
  const loc = new Map<number, Sample[]>(), car = new Map<number, CarRow[]>();
  for (let d = 1; d <= 12; d++) {
    // 650 W/kg from 90 % to 20 % of the lap, 350 (engine only) from 40 % to 60 %, part throttle at 200 km/h elsewhere.
    const rows: CarRow[] = [], spots: Sample[] = [];
    let v = 200 / 3.6;
    for (let t = 0; t <= T; t += 50) {
      const f = ((t / T) + d / 12) % 1, watts = f >= 0.9 || f < 0.2 ? 650 : f >= 0.4 && f < 0.6 ? 350 : 0;
      v = watts ? v + (watts / v - 0.0008 * v * v) * 0.05 : 200 / 3.6;
      if (t % 250) continue;
      rows.push({ t, speed: Math.round(v * 3.6), throttle: watts ? 100 : 50, brake: 0 });
      spots.push({ x: Math.cos(f * 2 * Math.PI) * 1000, y: Math.sin(f * 2 * Math.PI) * 1000, t });
    }
    loc.set(d, spots); car.set(d, rows);
  }
  // A car parked at half distance must not decide what happens there.
  loc.set(9, Array.from({ length: 80 }, (_, i) => ({ x: -1000, y: 0, t: i * 250 }))); car.set(9, Array.from({ length: 80 }, (_, i) => ({ t: i * 250, speed: 0, throttle: 0, brake: 0 })));
  const { on, off } = ersRuns(loc, car, ringTrack, cum, 0, T);
  assert.deepEqual([on.length, off.length], [1, 1]);
  const ends = (r: Sample[]) => [r[0], r.at(-1)!].map((p) => lapFraction(ringTrack, cum, p));
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.05, `${a} ~ ${b}`);
  near(ends(on[0])[0], 0.9); near(ends(on[0])[1], 0.2); near(ends(off[0])[0], 0.4); near(ends(off[0])[1], 0.6);
});
test('ERS zones come from an ordinary mid-race lap, not one behind a safety car', () => {
  const laps = Array.from({ length: 20 }, (_, i) => lap(1, i + 1, 60 + i * 90, i === 14 ? 120 : 90));
  const plain = typicalLap(race({ laps, raceControl: [] }))!;
  assert.ok(plain.lap_number > 6 && plain.lap_number < 15);
  const R = race({ laps, raceControl: rc([60 + 7 * 90, 'SAFETY CAR DEPLOYED', 'SafetyCar'], [60 + 12 * 90, 'SAFETY CAR IN THIS LAP', 'SafetyCar']) });
  const l = typicalLap(R)!;
  assert.ok(!R.periods.sc.some((p) => p.start < l.t + 90e3 && p.end > l.t), `lap ${l.lap_number}`);
  assert.equal(chunkIndex(R, l.t), chunkIndex(R, l.t + 90e3), 'inside one window of positions');
  assert.equal(typicalLap(race({ laps: [] })), undefined);
});

// ---- Overtake ----
const many = [1, 11, 44].flatMap((d, k) => Array.from({ length: 12 }, (_, i) => lap(d, i + 1, i ? 60 + i * 90 + [0, 0.8, 2.5][k] : 60, 90)));
const overtake = (R: ReturnType<typeof race>, s: number) => { R.t = ms(s); return toSnapshot(R, ui()).overtake; };
test('Overtake follows race control, and safety cars switch it off until it is enabled again', () => {
  const R = race({ laps: many, raceControl: rc([0, 'OVERTAKE DISABLED'], [150, 'OVERTAKE ENABLED'], [400, 'SAFETY CAR DEPLOYED', 'SafetyCar'], [500, 'SAFETY CAR IN THIS LAP', 'SafetyCar'], [700, 'OVERTAKE ENABLED'], [900, 'OVERTAKE DISABLED']) });
  assert.deepEqual([100, 200, 450, 690, 710, 950].map((s) => overtake(R, s)), ['off', 'on', 'off', 'off', 'on', 'off']);
});
test('Overtake comes back by itself after a virtual safety car', () => {
  const R = race({ laps: many, raceControl: rc([150, 'OVERTAKE ENABLED'], [400, 'VSC DEPLOYED', 'SafetyCar'], [470, 'VSC ENDING', 'SafetyCar']) });
  assert.deepEqual([300, 430, 800].map((s) => overtake(R, s)), ['on', 'off', 'on']);
  R.t = ms(430);
  assert.equal(toSnapshot(R, ui()).status, 'vsc', "race control writes 'VSC' in 2026, 'VIRTUAL SAFETY CAR' before");
});
test('a red flag as 2026 words it stops the race and Overtake', () => {
  const R = race({ laps: many, raceControl: rc([150, 'OVERTAKE ENABLED'], [400, 'RED FLAG - RACE SUSPENDED'], [500, 'TRACK CLEAR', 'Flag', 'CLEAR'], [700, 'INCIDENT INVOLVING CAR 6 (HAD) NOTED - RED FLAG INFRINGEMENT'], [800, 'OVERTAKE ENABLED']) });
  assert.deepEqual([300, 420, 600, 850].map((s) => overtake(R, s)), ['on', 'off', 'off', 'on']);
  assert.deepEqual([420, 720].map((s) => { R.t = ms(s); return toSnapshot(R, ui()).status; }), ['red', 'green']);
});
const ot = (R: ReturnType<typeof race>, s: number) => { R.t = ms(s); return toSnapshot(R, ui()).rows.filter((r) => r.ot).map((r) => r.code); };
const CIRCUIT = 987654;
OT_DETECTION[CIRCUIT] = [0, -1000]; // three quarters round ringTrack
const at26 = { ...s26, circuit_key: CIRCUIT };
/** Cars on ringTrack, 90 s a lap from 60 s on, `late` seconds behind the clock at time s: their positions, as loaded. */
type Late = (s: number) => number;
const FIELD: [number, Late][] = [[1, () => 0], [11, () => 0.8], [44, (s) => 1.5 - 0.5 * Math.cos(2 * Math.PI * ((s - 60) / 90 - 0.25))]]; // HAM: 0.7 s behind PER at the line, 1.2 s at detection
const drive = (R: ReturnType<typeof race>, field = FIELD) => {
  R.outline = ringTrack; R.cum = cumulative(ringTrack);
  R.chunks = R.chunks.map((_, i) => new Map(field.map(([d, late]) => [d, Array.from({ length: 1267 }, (_, j) => {
    const s = 60 + i * 300 - 2 + j * 0.24, a = (s - 60 - late(s)) / 90 * 2 * Math.PI;
    return { x: Math.cos(a) * 1000, y: Math.sin(a) * 1000, t: ms(s) };
  })])));
  return R;
};
const enabled = { laps: many, raceControl: rc([170, 'OVERTAKE ENABLED'], [700, 'OVERTAKE DISABLED']) };
// The cars pass the detection point at 60 + 90 n - 22.5 s: 127.5, 217.5, 307.5, ...
test('OT comes at the detection point, not at the line, to a car within a second there while Overtake is on', () => {
  const R = drive(race(enabled, at26));
  assert.deepEqual(ot(R, 200), [], 'enabled since 170, but the last detection was before that');
  assert.deepEqual(ot(R, 217), []);
  assert.deepEqual(ot(R, 219), ['PER'], 'HAM is within a second at the line, but not here');
  assert.deepEqual(ot(R, 300), ['PER'], 'over the line, until the next detection');
  assert.deepEqual(ot(R, 710), [], 'switched off');
});
test('OT ends at the next detection once the car has dropped back', () => {
  const R = drive(race(enabled, at26), [[1, () => 0], [11, (s) => (s < 250 ? 0.8 : Math.min(2, 0.8 + (s - 250) / 20))]]);
  assert.deepEqual([305, 312].map((s) => ot(R, s)), [['PER'], []]);
});
test('OT carries over from the window before, and is left out until that one has loaded', () => {
  const R = drive(race(enabled, at26));
  assert.deepEqual(ot(R, 370), ['PER'], 'detected at 307.5 s, in the window that ends at 360 s');
  R.chunks[0] = undefined;
  assert.deepEqual(ot(R, 370), []);
});
test('a car in the pit lane is not detected and gives no one Overtake', () => {
  const R = drive(race({ ...enabled, pit: [{ driver_number: 1, date: at(230), pit_duration: 22 }] }, at26));
  assert.deepEqual(ot(R, 219), []);
});
test('OT lasts one lap at most, even when the next detection is missing from the feed', () => {
  const R = drive(race(enabled, at26)), first = R.chunks[0] as Map<number, Sample[]>;
  first.set(11, first.get(11)!.filter((p) => Math.abs(p.t - ms(308)) > 5000));
  assert.deepEqual([320, 335].map((s) => ot(R, s)), [['PER'], []]);
});
test('a parked car is not one to follow', () => {
  const R = drive(race(enabled, at26), [[11, () => 0]]);
  (R.chunks[0] as Map<number, Sample[]>).set(1, Array.from({ length: 1267 }, (_, j) => ({ x: j % 2 ? 2 : -2, y: -1010, t: ms(58 + j * 0.24) })));
  assert.deepEqual(ot(R, 219), []);
});
test('without a known detection point the start line stands in', () => {
  const R = drive(race(enabled));
  assert.deepEqual([325, 333].map((s) => ot(R, s)), [[], ['PER', 'HAM']]);
});
test('positions load from the playhead, then the window before it for Overtake, then what ERS needs, then onwards', () => {
  const R = race(enabled, at26), order: number[] = [];
  R.chunks = Array.from({ length: 6 });
  R.t = ms(60 + 3 * 300 + 10);
  for (let i = nextChunk(R, ms(60 + 10)); i >= 0; i = nextChunk(R, ms(60 + 10))) { order.push(i); R.chunks[i] = new Map(); }
  assert.deepEqual(order, [3, 2, 0, 4, 5, 1]);
  const old = race({}, { ...raceSession, year: 2025 });
  old.chunks = Array.from({ length: 3 }); old.t = ms(60 + 310);
  assert.equal(nextChunk(old), 1); old.chunks[1] = new Map();
  assert.equal(nextChunk(old), 2, 'as before without Overtake');
});

// ---- on the page ----
test('2026 shows Overtake and ERS and never DRS', () => {
  const R = drive(race({ laps: many, raceControl: rc([150, 'OVERTAKE ENABLED'], [400, 'SAFETY CAR DEPLOYED', 'SafetyCar'], [500, 'SAFETY CAR IN THIS LAP', 'SafetyCar']) }, at26));
  R.t = ms(300); R.selected = new Set([11]);
  R.car.set(`11:${chunkIndex(R, R.t)}`, run(220, 8).map((r) => ({ ...r, t: r.t + R.t })));
  R.drs = [[...ringTrack.slice(0, 5)]];
  const vm = view(R);
  assert.equal(vm.overtake, 'on');
  assert.equal(vm.ft.drsText, 'ERS deploying · est.');
  assert.equal(vm.telemetry[0].aid, 'ERS deploying · est.');
  assert.deepEqual(vm.tower.filter((r) => r.tag).map((r) => [r.code, r.tag, r.state]), [['PER', 'OT est.', 'ot']]);
  assert.match(vm.layerNote, /est\./);
  assert.equal(view(R, { drs: false }).layerNote, '', 'no key for a layer that is off');
  R.t = ms(450);
  assert.match(vm.shortcuts.map((x) => x.v).join(), /ERS zones/);
  const sc = view(R);
  assert.equal(sc.banner.detail, 'Deployed lap 4 · Overtake off');
  assert.doesNotMatch(JSON.stringify({ ...vm, a: sc }), /DRS/);
});
test('2025 keeps DRS and shows nothing new', () => {
  const R = race({ laps: many, raceControl: rc([150, 'OVERTAKE ENABLED']) }, { ...raceSession, year: 2025 });
  R.t = ms(300); R.selected = new Set([11]);
  R.car.set(`11:${chunkIndex(R, R.t)}`, [{ t: R.t, speed: 300, throttle: 100, brake: 0, drs: 12 }]);
  const vm = view(R);
  assert.deepEqual([vm.ers, vm.overtake, vm.ft.drsText, vm.telemetry[0].aid, vm.layerNote], [false, null, 'DRS open', 'DRS open', '']);
  assert.ok(vm.tower.every((r) => r.tag === ''));
  assert.match(JSON.stringify(vm.shortcuts), /DRS zones/);
});
test('practice and qualifying in 2026 have no Overtake state', () => {
  const R = race({ laps: many }, { ...s26, session_type: 'Qualifying', session_name: 'Qualifying' });
  R.t = ms(300);
  assert.deepEqual([view(R).ers, view(R).overtake], [true, null]);
});

// ---- where Overtake is decided ----
const onTrack = (session = at26) => {
  const R = race({}, session);
  R.outline = ringTrack; R.cum = cumulative(ringTrack);
  return R;
};
const size = [600, 400, 30] as const;
const share = (outline: readonly [number, number][], m: { a: readonly number[]; b: readonly number[] }) => {
  const line = outline.map(([x, y]) => ({ x, y }));
  return lapFraction(line, cumulative(line), { x: (m.a[0] + m.b[0]) / 2, y: (m.a[1] + m.b[1]) / 2 });
};
test('the detection line crosses the track where the FIA has it, on the circuit, the circle and in between', () => {
  const map = realScene(onTrack(), ...size)!, circle = realRing(onTrack(), ...size)!;
  for (const scene of [map, circle, morphScene(map, circle, 0.5, ...size)]) {
    assert.equal(scene.detect?.text, 'OT');
    assert.ok(Math.abs(share(scene.outline, scene.detect!) - 0.75) < 0.01, `${share(scene.outline, scene.detect!)}`);
  }
});
test('no detection line where Overtake does not apply or its place is unknown', () => {
  for (const session of [{ ...s26, circuit_key: CIRCUIT + 1 }, { ...s26, circuit_key: CIRCUIT, year: 2025 }, { ...s26, circuit_key: CIRCUIT, session_type: 'Practice', session_name: 'Practice 1' }]) {
    assert.equal(realScene(onTrack(session), ...size)!.detect, undefined);
    assert.equal(realRing(onTrack(session), ...size)!.detect, undefined);
    assert.doesNotMatch(view(onTrack(session)).layerNote, /OT/);
  }
});
test('the detection line is part of the ERS layer, and the note says what it is', () => {
  const R = onTrack();
  assert.match(view(R).layerNote, /^OT line: Overtake detection\.$/, 'also before the ERS zones have loaded');
  assert.equal(view(R, { drs: false }).layerNote, '');
  (globalThis as unknown as { getComputedStyle: unknown }).getComputedStyle = () => ({ getPropertyValue: () => '' });
  (globalThis as unknown as { devicePixelRatio: number }).devicePixelRatio = 1;
  const texts = (drs: boolean) => {
    const out: string[] = [], ctx: Record<string, unknown> = { fillText: (t: string) => out.push(t), measureText: () => ({ width: 10 }) };
    const canvas = { clientWidth: 600, clientHeight: 400, width: 0, height: 0, getContext: () => new Proxy(ctx, { get: (t, k) => t[k as string] ?? (() => {}), set: (t, k, v) => { t[k as string] = v; return true; } }) };
    paintMap(canvas as unknown as HTMLCanvasElement, (w, h, pad) => realScene(R, w, h, pad), { labels: false, drs });
    return out;
  };
  assert.ok(texts(true).includes('OT') && !texts(false).includes('OT'));
});
test('every 2026 circuit has a detection point', () => {
  assert.deepEqual(Object.keys(OT_DETECTION).filter((k) => Number(k) !== CIRCUIT), Object.keys(AERO_ZONES));
});
