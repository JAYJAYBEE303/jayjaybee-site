// Self-check for the design adapter: `npm test` (node strips the types; no test framework).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRace, chunkIndex, sessionLabel, SPEEDS } from './src/race.ts';
import { toSnapshot } from './src/toSnapshot.ts';
import { toViewModel } from './src/viewModel.ts';
import { createMockController } from './src/mock/controller.ts';
import { mockCharts, mockScene, SCENARIOS, T1 } from './src/mock/data.ts';
import { realRing, realScene } from './src/drawMap.ts';
import { circleScene, comparePair, lapDirection, trackGap } from './src/circle.ts';
import { MORPH_MS, morphScene, newMorph, stepMorph } from './src/morph.ts';
import { paintMap } from './src/paint.ts';
import type { MapScene } from './src/paint.ts';
import { cumulative, lapFraction } from './src/replay.ts';
import type { SourceUi, Snapshot } from './src/snapshot.ts';
import { shortcutFor } from './src/useShortcuts.ts';
import { raceSession, lap, raceData, at, ms } from './test/race-fixture.ts';
import { INTERLAGOS, SILVERSTONE, SUZUKA, SUZUKA_RED_FLAG } from './test/outlines.ts';

const ui = (extra: Partial<SourceUi> = {}): SourceUi => ({
  tab: 'telemetry', standKind: 'drivers', prefs: { speed: 1, names: true, drs: true, mph: false, circle: false, corners: false, sectors: false, gaps: false }, reduced: false,
  pickOrder: [1, 11, 44], years: [2024], year: 2024, sessions: [{ value: '9', label: 'X · Race' }], sessionValue: '9',
  mapNote: '', error: null, standingsMsg: null, meetingShort: 'Test GP', ...extra,
});

const R = buildRace(raceSession, raceData, '#dim', 1);
R.t = ms(250);
const s = toSnapshot(R, ui());
assert.deepEqual(s.rows.map((r) => [r.d, r.gap, r.int, r.pit, r.out, r.tyre, r.age]), [
  [1, 'Leader', '', false, false, 'S', '2'], [11, '+1.2', 'PIT', true, false, 'H', '0'], [44, 'OUT', '', false, true, '–', ''],
]);
assert.deepEqual([s.lap, s.totalLaps, s.clock, s.status, s.statusLabel], ['3', '3', '0:03:10', 'green', 'Track clear']);
assert.deepEqual([s.weather.air, s.weather.track], ['25°', '40°']);
assert.equal(s.rows[0].fastest, true);
assert.equal(s.rows[0].lastLap, '1:30.000');
assert.deepEqual(s.rows[0].sectors.map((c) => c.c), ['none', 'none', 'none']);
assert.deepEqual(s.rc.map((r) => [r.n, r.flag, r.message]), [[3, 'sc', 'SAFETY CAR IN THIS LAP'], [2, 'sc', 'SAFETY CAR DEPLOYED'], [1, 'green', 'GREEN LIGHT']]);
assert.deepEqual(s.events.map((e) => [e.kind, e.left.toFixed(2), e.width.toFixed(2)]), [['sc', '14.44', '19.86']]);
assert.deepEqual([s.scrubMax, s.scrubVal], [277, 190]);
assert.deepEqual(s.stable.map((r) => r.d), [1, 11, 44]);
assert.deepEqual(s.session, { short: 'Test GP', circuit: 'X', name: 'Race' });
assert.deepEqual(s.rows.map((r) => r.name), ['Max Verstappen', 'PER', 'HAM']);
assert.deepEqual([s.speedValue, s.speeds[3], s.sourceLabel, s.buffering, s.noSession], ['3', { value: '3', label: '1×' }, 'OpenF1', true, false]);

// banners
R.t = ms(120);
assert.deepEqual(toSnapshot(R, ui()).banner, { kind: 'sc', title: 'Safety car', detail: 'Deployed lap 1 · DRS disabled' });
R.t = ms(152);
assert.ok(toSnapshot(R, ui()).banner!.detail.endsWith('· in this lap'));
R.t = ms(337);
const fin = toSnapshot(R, ui());
assert.deepEqual(fin.banner, { kind: 'chequered', title: 'Chequered flag', detail: 'VER wins' });
assert.equal(fin.finished, true);

// red flag and virtual safety car (copy is binding)
const withRc = (row: { date: string; category: string; flag?: string; scope?: string; message: string }) => {
  const r = buildRace(raceSession, { ...raceData, raceControl: [...raceData.raceControl, row] }, '#dim', 1);
  r.t = ms(250);
  return toSnapshot(r, ui());
};
const red = withRc({ date: at(200), category: 'Flag', flag: 'RED', scope: 'Track', message: 'RED FLAG' });
assert.deepEqual([red.status, red.statusLabel], ['red', 'Red flag']);
assert.deepEqual(red.banner, { kind: 'red', title: 'Red flag', detail: 'Session suspended · cars to the pit lane' });
assert.deepEqual(red.events.map((e) => e.kind), ['sc', 'red']);
const vsc = withRc({ date: at(200), category: 'SafetyCar', message: 'VIRTUAL SAFETY CAR DEPLOYED' });
assert.deepEqual([vsc.status, vsc.statusLabel], ['vsc', 'Virtual safety car']);
assert.deepEqual(vsc.banner, { kind: 'vsc', title: 'Virtual safety car', detail: 'Hold delta · DRS disabled' });

// no race / load failed
const none = toSnapshot(null, ui());
assert.equal(none.loading, true);
assert.deepEqual([none.rows, none.stable, none.rc, none.picker, none.standings], [[], [], [], [], []]);
assert.deepEqual(none.session, { short: '', circuit: '', name: '' });
assert.equal(none.clock, '0:00:00');
const failed = toSnapshot(null, ui({ error: 'OpenF1 returned 500' }));
assert.deepEqual([failed.stale, failed.loading], [true, false]);
assert.equal(failed.banner!.detail, 'OpenF1 returned 500 · showing data from 0:00:00');

// recent position change
const moved = buildRace(raceSession, {
  ...raceData,
  position: [...raceData.position, { driver_number: 11, date: at(248), position: 1 }, { driver_number: 1, date: at(248), position: 2 }],
}, '#dim', 1);
moved.t = ms(250);
assert.deepEqual(toSnapshot(moved, ui()).rows.map((r) => [r.d, r.changed]), [[11, true], [1, true], [44, false]]);
moved.t = ms(260);
assert.deepEqual(toSnapshot(moved, ui()).rows.map((r) => r.changed), [false, false, false]);

// unknown compound
const unk = buildRace(raceSession, { ...raceData, stints: raceData.stints.map((st) => ({ ...st, compound: 'UNKNOWN' })) }, '#dim', 1);
unk.t = ms(250);
assert.deepEqual(toSnapshot(unk, ui()).rows.map((r) => r.tyre), ['–', '–', '–']);

// sectors: purple = overall best, green = personal best, yellow = neither; the table shows '–' for missing
const sec = buildRace(raceSession, {
  ...raceData,
  laps: [
    lap(1, 1, 60, 90, { duration_sector_1: 30, duration_sector_2: 30.5, duration_sector_3: 29.5 }),
    lap(1, 2, 150, 92, { duration_sector_1: 30, duration_sector_2: 30, duration_sector_3: 61 }),
    lap(11, 1, 60, 95, { duration_sector_1: 28, duration_sector_2: 30, duration_sector_3: 34 }),
  ],
}, '#dim', 1);
sec.t = ms(250);
const ss = toSnapshot(sec, ui());
assert.deepEqual(ss.rows[0].sectors, [{ v: '30.000', c: 'green' }, { v: '30.000', c: 'purple' }, { v: '1:01.000', c: 'yellow' }]);
assert.deepEqual(ss.rows[2].sectors, [{ v: '', c: 'none' }, { v: '', c: 'none' }, { v: '', c: 'none' }]);
assert.deepEqual(ss.sectors.map((r) => [r.lap, r.time, r.s[0].v]), [['2', '1:32.000', '30.000'], ['1', '1:35.000', '28.000'], ['–', '–', '–']]);

// tyres, telemetry, legend, charts (only the active tab's chart is filled)
R.t = ms(250);
const lapsTab = toSnapshot(R, ui({ tab: 'laps' }));
assert.deepEqual(lapsTab.charts.laps.map((c) => c.label), ['VER', 'PER', 'HAM']);
assert.ok(lapsTab.charts.lapsY);
R.selected = new Set([11]);
const tel = toSnapshot(R, ui({ tab: 'laps' }));
assert.deepEqual(tel.tyres[1].bars.map((b) => [b.tyre, b.from, b.to, b.laps]), [['M', 1, 2, 2], ['H', 3, 3, 1]]);
assert.deepEqual(tel.telemetry.map((c) => [c.d, c.speed, c.gear, c.throttle, c.brake, c.drs, c.wearText, c.tyre]), [[11, '–', '–', 0, 0, false, 'Wear: after 3 laps', 'H']]);
// OpenF1 throttle can read above 100: clamp throttle and brake to [0, 100]
R.car.set(`11:${chunkIndex(R, R.t)}`, [{ t: R.t - 1, speed: 300, throttle: 104, brake: -3, n_gear: 8, drs: 0 }]);
assert.deepEqual(toSnapshot(R, ui()).telemetry.map((c) => [c.throttle, c.brake]), [[100, 0]]);
R.car.clear();
assert.deepEqual(tel.legend, [{ d: 11, code: 'PER', colour: '#3671C6', dashed: false }]);
assert.deepEqual(tel.charts.laps.map((c) => [c.label, c.points.length]), [['PER', 2]]);
assert.deepEqual([tel.charts.positions, tel.charts.posMax], [[], 0]);
const pos = toSnapshot(R, ui({ tab: 'positions' }));
assert.deepEqual([pos.charts.laps, pos.charts.posMax, pos.charts.positions.map((c) => c.dim)], [[], 3, [true, false, true]]);
R.selected = new Set();
assert.deepEqual(toSnapshot(R, ui({ tab: 'fastest' })).fastestText, ['VER 1:30.000 (lap 2)', 'PER 1:31.000 (lap 2)']);

// standings
R.standings = {
  drivers: [{ driver_number: 1, points_start: 100 }, { driver_number: 44, points_start: 110 }, { driver_number: 11, points_start: 50 }],
  teams: [{ team_name: 'Red Bull', points_start: 150 }, { team_name: 'Mercedes', points_start: 120 }],
};
const st = toSnapshot(R, ui());
assert.deepEqual(st.standings.map((r) => [r.pos, r.label, r.total, r.gainLabel]), [[1, 'HAM', 125, '+15'], [2, 'Max Verstappen', 125, '+25'], [3, 'PER', 68, '+18']]);
assert.equal(st.standings[1].colour, '#3671C6');
assert.equal(st.standNote, 'Live: points before the race plus points for the running order now.');
const teams = toSnapshot(R, ui({ standKind: 'teams' }));
assert.deepEqual(teams.standings.map((r) => [r.label, r.colour, r.total]), [['Red Bull', '#3671C6', 193], ['Mercedes', '#dim', 135]]);

// qualifying
const quali = buildRace(
  { ...raceSession, session_name: 'Qualifying', session_type: 'Qualifying', date_start: at(0), date_end: at(400) },
  {
    ...raceData, intervals: [],
    laps: [lap(1, 1, 20, 70), lap(11, 1, 20, 71), lap(1, 2, 110, 75)],
    raceControl: [100, 200, 300].map((x) => ({ date: at(x), category: 'Flag', flag: 'CHEQUERED', message: 'CHEQUERED FLAG' })),
  },
  '#dim', 1,
);
quali.t = ms(150);
const q = toSnapshot(quali, ui());
assert.deepEqual([q.quali, q.practice, q.segment, q.rows[0].fastest], [true, false, 'Q2', false]);
assert.ok(!q.tabs.some((x) => x.id === 'positions'));
assert.deepEqual(q.standings, []);

// practice
const fp = buildRace({ ...raceSession, session_name: 'Practice 1', session_type: 'Practice' }, { ...raceData, intervals: [] }, '#dim', 1);
fp.t = fp.t1;
const p = toSnapshot(fp, ui());
assert.deepEqual([p.practice, p.quali, p.finished, p.banner, p.segment], [true, false, false, null, '']);
assert.equal(p.standNote, 'Standings are shown for races and sprints - pick one of those.');
// a stale fetch message from another race never shows on a non-race session
assert.equal(toSnapshot(fp, ui({ standingsMsg: 'X' })).standNote, 'Standings are shown for races and sprints - pick one of those.');
// a race with empty standings says so (message only wins while the race has none loaded)
{
  const empty = buildRace(raceSession, raceData, '#dim', 1);
  empty.standings = { drivers: [], teams: [] };
  assert.equal(toSnapshot(empty, ui({ standingsMsg: 'X' })).standNote, 'No standings published for this session.');
  empty.standings = undefined;
  assert.equal(toSnapshot(empty, ui({ standingsMsg: 'Loading…' })).standNote, 'Loading…');
}

// session select labels: meeting name shortened, location when the meetings request failed
assert.equal(sessionLabel('Italian Grand Prix', raceSession), 'Italian GP · Race');
assert.equal(sessionLabel(undefined, raceSession), 'X · Race');

console.log('adapter ok');

// ---- mock source: parity with the design-6e reference (golden generated once from the local reference) ----
const dropGaps = (tabs: { id: string }[]) => tabs.filter((x) => x.id !== 'gaps');
const golden = JSON.parse(readFileSync(new URL('./test/golden-design6e.json', import.meta.url), 'utf8')) as Record<string, { snap: Record<string, unknown>; vm: unknown }>;
const labels = (o: { label: string }[]) => o.map((x) => x.label);
const mockRun = (scenario: string, selected: number[] = [4]) => {
  let last: Snapshot | undefined;
  const c = createMockController({ selected, onTick: (s) => { last = s; } });
  c.setScenario(scenario);
  return { c, snap: () => last as Snapshot };
};
assert.equal(SCENARIOS.length, 10);
for (const name of SCENARIOS) {
  const s = mockRun(name).snap();
  const got = { ...s, years: labels(s.years), sessions: labels(s.sessions) } as Record<string, unknown>;
  const { eventsOn: _, ...want } = golden[name].snap; // the safety car / red flag bar is always on here
  assert.ok(Object.keys(want).length > 40, `${name}: golden snapshot compared too few keys`);
  // Gaps is a section in the reference and a tab here: leave it out of the comparison, check everything else.
  const ours: Record<string, unknown> = { ...got, tabs: dropGaps(got.tabs as { id: string }[]) };
  assert.equal(delete (ours.panelHidden = { ...(got.panelHidden as object) } as { gaps?: boolean }).gaps, true);
  for (const k of Object.keys(want)) assert.deepEqual(JSON.parse(JSON.stringify(ours[k])), want[k], `${name}.${k}`);
}
{
  const s = mockRun('live').snap();
  assert.deepEqual([s.sourceLabel, s.practice, s.buffering, s.mapNote, s.fastestText], ['Mock data', false, false, '', []]);
  assert.equal(mockRun('loading').snap().mapNote, 'Loading timing data…');
  assert.equal(s.reduced, false); // node: no matchMedia
}

// ticking
{
  const { c } = mockRun('live');
  const t0 = c.state.t;
  c.tick(1);
  assert.equal(c.state.t, t0 + SPEEDS[c.state.speedIdx]);
  c.actions.setSpeed(4);
  c.tick(1);
  assert.equal(c.state.t, t0 + SPEEDS[3] + SPEEDS[4]);
  c.actions.scrub(T1 - 1);
  c.tick(5);
  assert.deepEqual([c.state.t, c.state.playing], [T1, false]);
}
for (const frozen of ['red-flag', 'feed-dropped', 'loading', 'no-session']) {
  const { c } = mockRun(frozen);
  const t0 = c.state.t;
  c.tick(1);
  assert.equal(c.state.t, t0, frozen);
}

// actions: selection semantics, tabs, standings, charts
{
  const { c, snap } = mockRun('live', [4, 81]);
  c.actions.select(1, false);
  assert.deepEqual([...c.state.selected], [1]);
  c.actions.select(44, true);
  c.actions.toggleDriver(1);
  c.actions.toggleDriver(44);
  c.actions.toggleDriver(44);
  assert.deepEqual([...c.state.selected], [44]);
  c.actions.setTab('laps');
  assert.equal(snap().tabs.find((t) => t.selected)?.id, 'laps');
  assert.ok(snap().charts.laps.length === 1 && snap().charts.lapsY !== null);
  c.actions.setTab('positions');
  assert.deepEqual([snap().charts.positions.length, snap().charts.posMax, snap().charts.positions.filter((x) => !x.dim).length], [20, 20, 1]);
  c.actions.setTab('fastest');
  assert.deepEqual(Object.values(snap().charts.fastest).map((x) => x[0].points.length), [101, 101, 101, 101]);
  c.actions.showStandings('teams');
  assert.equal(snap().standKind, 'teams');
  assert.equal(mockCharts({ ...c.state, loading: true }).fastest.speed.length, 0);
}

// fake load keeps the reference 900 ms delay; dispose cancels it
{
  let calls = 0;
  const probe = createMockController({ selected: [4], onTick: () => { calls++; } });
  probe.setScenario('live');
  probe.actions.setSession('Italian GP · Qualifying');
  assert.equal(probe.state.loading, true);
  probe.dispose();
  const before = calls;
  await new Promise((r) => setTimeout(r, 1000));
  assert.deepEqual([calls, probe.state.loading], [before, true]);
  const { c, snap } = mockRun('live');
  c.actions.setSession('Italian GP · Qualifying');
  await new Promise((r) => setTimeout(r, 1000));
  assert.deepEqual([snap().loading, snap().quali], [false, true]);
}

console.log('mock ok');

// ---- view model: parity with the reference renderVals() on every golden scenario ----
const norm = (v: unknown): unknown =>
  v === '#0A0A0B' ? 'var(--p-black-950)' : v === '#FFFFFF' ? 'var(--text-on-accent)'
  : typeof v === 'string' ? v.replaceAll('cubic-bezier(.16,1,.3,1)', 'var(--ease-out)')
  : Array.isArray(v) ? v.map(norm)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)])) : v;
const asOptions = (v: unknown) => (v as string[]).map((x) => ({ value: x, label: x }));
/** Project `got` onto the keys golden `want` carries (nested lists compare only those sub-keys); count compared leaves. */
function project(got: unknown, want: unknown, tally: { n: number }, path: string): unknown {
  if (Array.isArray(want)) {
    assert.ok(Array.isArray(got) && got.length === want.length, `${path} length`);
    return want.map((w, i) => project(got[i], w, tally, `${path}[${i}]`));
  }
  if (want && typeof want === 'object') {
    assert.ok(got && typeof got === 'object', path);
    return Object.fromEntries(Object.keys(want).map((k) => [k, project((got as Record<string, unknown>)[k], (want as Record<string, unknown>)[k], tally, `${path}.${k}`)]));
  }
  tally.n++;
  return got;
}
for (const name of SCENARIOS) {
  const vm = toViewModel(mockRun(name).snap()) as unknown as Record<string, unknown>;
  const want = norm(golden[name].vm) as Record<string, unknown>;
  // Deliberate departures from the reference: the header chip is gone, Gaps became an analysis tab, F expands the map,
  // the safety car / red flag bar is always on, and the switches take their colours from CSS.
  for (const k of ['chipDot', 'chipText', 'eventsOn', 'eventsFg', 'eventsBar', 'labelsFg', 'labelsBar', 'drsFg', 'drsBar']) delete want[k];
  want.shortcuts = (want.shortcuts as { k: string }[]).filter((s) => s.k !== 'B');
  vm.shortcuts = (vm.shortcuts as { k: string }[]).filter((s) => s.k !== 'F');
  vm.tabs = dropGaps(vm.tabs as { id: string }[]);
  want.years = asOptions(want.years);
  want.sessions = asOptions(want.sessions);
  want.lights = (want.lights as { bg: string }[]).map(({ bg }) => ({ bg }));
  for (const k of Object.keys(want)) {
    const tally = { n: 0 };
    assert.deepEqual(project(vm[k], want[k], tally, `${name}.${k}`), want[k], `${name}.${k}`);
    if (Array.isArray(want[k]) && (want[k] as unknown[]).length) assert.ok(tally.n > 0, `${name}.${k} compared nothing`);
  }
  assert.equal((want.tiles as unknown[]).length, 20, name);
}

// no race loaded: focus placeholders, no throw
{
  const e = toViewModel(toSnapshot(null, ui()));
  assert.equal(e.focus.posText, '–');
  assert.equal(e.focus.colour, 'transparent');
  assert.deepEqual(e.focus.sectors, [0, 1, 2].map(() => ({ v: '', fg: 'var(--text-tertiary)', mark: '', aria: 'no time' })));
  assert.deepEqual([e.hasAhead, e.noAhead, e.hasBehind, e.noBehind, e.hasFocusTele, e.noFocusTele], [false, true, false, true, false, true]);
  assert.deepEqual([e.tiles, e.ribbon], [[], []]);
}
// practice: bests use int, hero is the session name, tower title is Best laps
{
  const pv = toViewModel(p);
  assert.deepEqual([pv.towerTitle, pv.heroA, pv.heroB], ['Best laps', 'Practice 1', '']);
  assert.equal(pv.ribbonTicks[0].label, 'Leader');
  // ranks by int deltas ('+7.000' -> scale 0-7 s), not the best-lap strings in gap
  assert.equal(pv.spreadNote, 'Front to back on the lead lap: 7.0 s · scale 0–7 s · lapped cars parked at the right edge');
  assert.deepEqual(pv.ribbon.map((r) => r.left), [0, 94, 90]);
}
// race row with no interval yet ('' gap): unknown, so left edge with the plain code; a lapped car is still parked
{
  const base = toSnapshot(R, ui());
  const rows = [{ ...base.rows[0], gap: 'Leader' }, { ...base.rows[1], gap: '', out: false }, { ...base.rows[2], gap: '+1 LAP', out: false }];
  const rv = toViewModel({ ...base, rows, stable: rows }).ribbon;
  assert.deepEqual(rv.map((r) => [r.left, r.code]), [[0, 'VER'], [0, 'PER'], [94, 'HAM 1 LAP']]);
}
// leaders strip: the first five by position (tiles keep a fixed driver order), with one value each
{
  const live = mockRun('live').snap(), vm = toViewModel(live);
  assert.deepEqual(vm.leaders.map((l) => [l.pos, l.last, l.val]), live.rows.slice(0, 5).map((r) => [r.pos, r.last, r.gap]));
  assert.equal(vm.leaders[0].val, 'Leader');
  // best-lap sessions: the best time, then how far off it each driver is
  const q = mockRun('qualifying').snap(), ql = toViewModel(q).leaders;
  assert.deepEqual(ql.map((l) => l.val), [q.rows[0].gap, ...q.rows.slice(1, 5).map((r) => r.int)]);
  assert.match(ql[0].val, /^1:/); assert.match(ql[1].val, /^\+/);
  // a driver with no time yet has no delta: a dash, never blank
  const blank = live.rows.map((r, i) => (i === 1 ? { ...r, gap: '', int: '' } : r));
  assert.equal(toViewModel({ ...live, rows: blank, stable: blank }).leaders[1].val, '–');
  assert.deepEqual(toViewModel(toSnapshot(null, ui())).leaders, []);
}
// car data headline: what the closed expander says about the followed car
{
  const live = mockRun('live').snap(), fr = live.rows.find((r) => r.selected)!, sp = live.telemetry[0].speed;
  assert.equal(toViewModel(live).carLine, `${sp} km/h · Medium, ${fr.age} laps`);
  assert.equal(toViewModel({ ...live, mph: true }).carLine, `${sp} mph · Medium, ${fr.age} laps`);
  assert.equal(toViewModel({ ...live, telemetry: [] }).carLine, `Medium, ${fr.age} laps`); // nobody followed: no speed
  const one = live.rows.map((r) => ({ ...r, age: '1' }));
  assert.equal(toViewModel({ ...live, telemetry: [], rows: one, stable: one }).carLine, 'Medium, 1 lap');
  const none = live.rows.map((r) => ({ ...r, compound: '', age: '' }));
  assert.equal(toViewModel({ ...live, telemetry: [], rows: none, stable: none }).carLine, 'No data yet');
  assert.equal(toViewModel(toSnapshot(null, ui())).carLine, 'No data yet');
}
// Gaps is a tab in every session, and the driver buttons show only on tabs they change
{
  for (const snap of [toSnapshot(R, ui()), p, q, mockRun('live').snap(), mockRun('qualifying').snap()]) {
    assert.ok(snap.tabs.some((x) => x.id === 'gaps'));
    assert.equal(snap.panelHidden.gaps, true);
  }
  assert.equal(toSnapshot(R, ui({ tab: 'gaps' })).panelHidden.gaps, false);
  const shown = (tab: SourceUi['tab']) => toViewModel(toSnapshot(R, ui({ tab }))).showPicker;
  assert.deepEqual((['telemetry', 'laps', 'positions', 'gaps', 'sectors', 'tyres', 'fastest'] as const).map(shown), [true, true, true, true, false, false, true]);
}
// buffering, red band, fastest labels, reduced motion
{
  const live = mockRun('live').snap();
  const waits = (extra: Partial<Snapshot>) => toViewModel({ ...live, ...extra }).waiting;
  assert.deepEqual([waits({ buffering: true }), waits({ buffering: true, playing: false }), waits({ buffering: true, stale: true }), waits({})], [true, false, false, false]);
  // a race banner already states the track status; a lost feed doesn't
  assert.deepEqual((['live', 'safety-car', 'vsc', 'red-flag', 'chequered', 'feed-dropped'] as const).map((n) => toViewModel(mockRun(n).snap()).showStatus), [true, false, false, false, false, true]);
  assert.equal(toViewModel({ ...live, reduced: true }).ribbonMotion, 'none');
  assert.equal(toViewModel({ ...live, events: [{ kind: 'red', left: 1, width: 2, label: 'Red flag' }] }).events[0].bg, 'var(--status-red)');
  assert.deepEqual(toViewModel({ ...live, fastestText: ['A'] }).legend2.map((l) => l.code), ['A']);
  assert.equal(toViewModel(live).legend2[0].code, 'NOR');
}

console.log('viewModel ok');

// shortcuts: pure key map
{
  const k = (key: string, o: { ctrl?: boolean; button?: boolean; field?: boolean } = {}) => ({
    key, metaKey: false, ctrlKey: !!o.ctrl, altKey: false, target: { tag: 'BODY', inButton: !!o.button, inField: !!o.field },
  });
  assert.equal(shortcutFor(k(' '), false), 'play');
  assert.equal(shortcutFor(k(' ', { button: true }), false), null);
  assert.equal(shortcutFor(k('H'), true), 'help');
  assert.equal(shortcutFor(k('l'), true), null);
  assert.equal(shortcutFor(k('ArrowUp'), false), 'faster');
  assert.equal(shortcutFor(k(','), false), 'back1');
  assert.equal(shortcutFor(k('c'), false), 'drivers');
  assert.equal(shortcutFor(k('a'), false), 'teams');
  assert.equal(shortcutFor(k('F'), false), 'expand');
  assert.equal(shortcutFor(k('b'), false), null); // the safety car / red flag bar can't be hidden
  assert.equal(shortcutFor(k('f'), true), null);
  assert.equal(shortcutFor(k('r', { field: true }), false), null);
  for (const key of ['h', ' ', 'ArrowUp', 'c']) assert.equal(shortcutFor(k(key, { ctrl: true }), false), null, key);
  assert.equal(shortcutFor(k('Enter', { button: true }), false), null);
  assert.equal(shortcutFor(k('Escape'), false), null);
  console.log('shortcuts ok');
}

// map scenes: real race (fixture) and mock
{
  const pad = 30, w = 800, h = 400;
  const sm = (t: number, x: number, y: number) => ({ t: ms(t), x, y });
  const track = [sm(0, 0, 0), sm(1, 100, 0), sm(2, 100, 100), sm(3, 0, 100)];
  const race = buildRace(raceSession, raceData, '#dim', 1);
  race.t = ms(250);
  race.outline = track;
  race.chunks[0] = new Map([
    [1, [sm(200, 10, 10), sm(300, 90, 10)]], [11, [sm(200, 50, 50), sm(300, 50, 50)]], [44, [sm(200, 90, 90), sm(300, 90, 90)]],
  ]);
  race.selected = new Set([44]);
  const sc = realScene(race, w, h, pad)!;
  assert.deepEqual(sc.cars.map((c) => c.code), ['HAM', 'PER', 'VER']); // leader painted last
  for (const c of sc.cars) assert.ok(c.x >= pad && c.x <= w - pad && c.y >= pad && c.y <= h - pad, c.code);
  assert.deepEqual(sc.cars.map((c) => [c.inPit, c.selected]), [[false, true], [true, false], [false, false]]);
  assert.equal(sc.outline.length, 4);
  assert.deepEqual([sc.status, sc.sc, sc.drs], ['green', null, []]);
  race.cum = cumulative(track);
  race.selected = new Set([44, 1]);
  const ring = realRing(race, w, h, pad)!;
  assert.deepEqual(ring.cars.map((c) => c.code), ['HAM', 'PER', 'VER']);
  assert.ok(ring.ring!.compare && ring.ring!.compare.title.includes('HAM') && ring.ring!.compare.title.endsWith('VER'));
  race.outline = null;
  assert.equal(realScene(race, w, h, pad), null);
  assert.equal(realRing(race, w, h, pad), null);
  race.selected = new Set([44]);

  const mock = mockRun('live');
  const live = mockScene(mock.c.state)(800, 400, 30);
  assert.deepEqual([live.cars.length, live.sc, live.status, live.drs.length], [20, null, 'green', 2]);
  assert.ok(live.cars.every((c) => c.x >= 30 && c.x <= 770 && c.y >= 30 && c.y <= 370));
  assert.ok(live.cars.some((c) => c.selected));
  const safety = mockScene(mockRun('safety-car').c.state)(800, 400, 30);
  assert.ok(safety.sc && safety.sc.alpha > 0 && safety.status === 'sc');
  assert.equal(mockScene(mockRun('loading').c.state)(800, 400, 30).cars.length, 0);
  console.log('scenes ok');
}

// units: every speed readout converts, nothing else does
{
  R.selected = new Set([1]);
  R.t = ms(250);
  R.car.set(`1:${chunkIndex(R, R.t)}`, [{ t: R.t - 1, speed: 300, throttle: 80, brake: 0, n_gear: 8, drs: 0 }]);
  const prefs = { speed: 1, names: true, drs: true, mph: true, circle: false, corners: false, sectors: false, gaps: false };
  const imp = toSnapshot(R, ui({ prefs }));
  assert.deepEqual([imp.mph, imp.telemetry[0].speed, imp.telemetry[0].throttle], [true, '186', 80]);
  assert.equal(toSnapshot(R, ui()).telemetry[0].speed, '300');
  R.car.clear();
  const { c, snap } = mockRun('live');
  c.actions.setTab('fastest');
  const kmh = snap().charts.fastest.speed[0].points[0].y, gear = snap().charts.fastest.gear[0].points[0].y;
  c.actions.setMph(true);
  assert.equal(snap().charts.fastest.speed[0].points[0].y, Math.round(kmh / 1.609344));
  assert.equal(snap().charts.fastest.gear[0].points[0].y, gear);
  console.log('units ok');
}

// circle view
{
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const cum = cumulative(square);
  assert.equal(lapFraction(square, cum, { x: 0, y: 0 }), 0);
  assert.equal(lapFraction(square, cum, { x: 50, y: -5 }), 0.125); // between samples
  assert.equal(lapFraction(square, cum, { x: 100, y: 100 }), 0.5);
  assert.equal(lapFraction(square, cum, { x: -5, y: 50 }), 0.875); // the closing edge
  assert.deepEqual(trackGap(0.5, 0.25), { ahead: true, share: 0.25 });
  assert.deepEqual(trackGap(0.125, 0.875), { ahead: true, share: 0.25 }); // across the line
  assert.deepEqual(trackGap(0.875, 0.125), { ahead: false, share: 0.25 });
  assert.deepEqual(comparePair([4, 81], [1, 4, 81]), [4, 81]);
  assert.deepEqual(comparePair([4], [1, 4]), [4, 1]);
  assert.deepEqual(comparePair([1], [1, 4]), [1, 4]);
  assert.equal(comparePair([], [1, 4]), null);
  const { c } = mockRun('live', [4, 81]);
  c.actions.setCircle(true);
  const ring = mockScene(c.state)(800, 500, 30);
  assert.ok(ring.ring && ring.ring.compare && /^(NOR|PIA) (ahead of|behind) (NOR|PIA)$/.test(ring.ring.compare.title));
  assert.equal(ring.cars.length, 20);
  for (const car of ring.cars) assert.ok(Math.abs(Math.hypot(car.x - 400, car.y - 250) - ring.ring!.r) < 1e-6, car.code);
  console.log('circle ok');
}

const near = (got: readonly number[], want: readonly number[], tol: number, what: string) =>
  got.forEach((g, i) => assert.ok(Math.abs(g - want[i]) <= tol, `${what}: ${got} is not ${want}`));

// direction of travel: read off the outline as drawn (canvas pixels, y down)
{
  const clockwise: [number, number][] = [[0, 0], [100, 0], [100, 100], [0, 100]]; // along the top, then down the right
  assert.equal(lapDirection(clockwise), 1);
  assert.equal(lapDirection([...clockwise].reverse()), -1);
  assert.equal(lapDirection([]), 1); // nothing to go on
  // Figure of eight, start line in the small clockwise loop: the big anticlockwise loop must not win.
  const eight: [number, number][] = [[80, 0], [120, 0], [120, 50], [80, 50], [40, -50], [-20, -50], [-20, 110], [40, 100]];
  assert.equal(lapDirection(eight), 1);
  assert.equal(lapDirection(eight.map(([x, y]) => [-x, y])), -1); // mirrored
  // A trace of more than one lap crosses itself all over; it still has one direction.
  assert.equal(lapDirection(SUZUKA_RED_FLAG.map(([x, y]) => [x, -y])), 1);

  // Real circuits, through the same path as the app: y flipped for the screen, any map rotation.
  for (const [name, pts, dir] of [['Silverstone', SILVERSTONE, 1], ['Interlagos', INTERLAGOS, -1], ['Suzuka', SUZUKA, 1]] as const) {
    for (const rot of [0, 92, 230]) {
      const race = buildRace(raceSession, raceData, '#dim', 1);
      race.outline = pts.map(([x, y], i) => ({ x, y, t: ms(i) }));
      race.cum = cumulative(race.outline);
      race.rot = rot;
      assert.equal(realRing(race, 800, 500, 30)!.ring!.dir, dir, `${name} rotated ${rot}`);
    }
  }
  console.log('direction ok');
}

/** Paints `scene` and returns the arcs and text drawn, as [what, x, y, ...] rows. */
function recordPaint(scene: MapScene, w: number, h: number) {
  const arcs: { x: number; y: number; r: number; from: number; to: number; ccw: boolean }[] = [];
  const texts = new Map<string, [number, number]>();
  const ctx = new Proxy({
    arc: (x: number, y: number, r: number, from: number, to: number, ccw = false) => { arcs.push({ x, y, r, from, to, ccw }); },
    fillText: (s: string, x: number, y: number) => { texts.set(s, [x, y]); },
    measureText: () => ({ width: 20 }),
  } as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (() => {}), set: () => true });
  const g = globalThis as Record<string, unknown>;
  const before = [g.getComputedStyle, g.devicePixelRatio];
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  g.devicePixelRatio = 1;
  paintMap({ clientWidth: w, clientHeight: h, width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement, () => scene, { labels: true, drs: true });
  [g.getComputedStyle, g.devicePixelRatio] = before;
  return { arcs, texts };
}

// everything on the circle follows the direction; the start line stays at 12 o'clock
for (const dir of [1, -1] as const) {
  const car = (code: string, frac: number) => ({ code, frac, colour: '#fff', selected: true, inPit: false });
  const scene = circleScene(500, 500, 30, {
    dir, status: 'sc', cars: [car('AAA', 0.25), car('BBB', 0.125), car('CCC', 0)],
    drs: [[0.25, 0.5]], sc: { frac: 0.75, alpha: 1 }, pair: ['AAA', 'BBB'],
  });
  const { r, compare } = scene.ring!;
  const by = (code: string) => { const c = scene.cars.find((x) => x.code === code)!; return [c.x, c.y]; };
  near(by('CCC'), [250, 250 - r], 1e-9, 'start line at the top');
  near(by('AAA'), [250 + dir * r, 250], 1e-9, 'a quarter of a lap: right if clockwise, left if not');
  near(scene.outline[0], [250, 250 - r], 1e-9, 'outline starts at the top');
  near(scene.outline[45], [250 + dir * r, 250], 1e-9, 'outline runs with the cars');
  near(scene.drs[0][0], [250 + dir * r, 250], 1e-9, 'DRS start');
  near(scene.drs[0][1], [250, 250 + r], 1e-9, 'DRS end');
  near([scene.sc!.x, scene.sc!.y], [250 - dir * r, 250], 1e-9, 'safety car');
  // The readout is about the road, not the screen: same words and number either way round.
  assert.deepEqual([compare!.title, compare!.share], ['AAA ahead of BBB', '13%']);

  const { arcs, texts } = recordPaint(scene, 500, 500);
  assert.equal(Math.sign(texts.get('¼')![0] - 250), dir);
  assert.equal(Math.sign(texts.get('¾')![0] - 250), -dir);
  near([texts.get('½')![0]], [250], 1e-9, 'half-lap mark at the bottom');
  // The arc runs from the car behind to the car ahead, the way they are driving.
  const arc = arcs.find((a) => a.r === r - 9)!;
  const end = (a: number) => [Math.cos(a), Math.sin(a)];
  near(end(arc.from), [dir * Math.SQRT1_2, -Math.SQRT1_2], 1e-9, 'arc starts at the car behind');
  near(end(arc.to), [dir, 0], 1e-9, 'arc ends at the car ahead');
  assert.equal(arc.ccw, dir === -1);

  // Across the line, and with the pair the other way round.
  const gap = (a: number, b: number) => circleScene(500, 500, 30, {
    dir, status: 'green', cars: [car('AAA', a), car('BBB', b)], drs: [], sc: null, pair: ['AAA', 'BBB'],
  }).ring!.compare!;
  assert.deepEqual([gap(0.05, 0.95).title, gap(0.05, 0.95).share], ['AAA ahead of BBB', '10%']);
  assert.deepEqual([gap(0.95, 0.05).title, gap(0.95, 0.05).share, gap(0.95, 0.05).arc!.from], ['AAA behind BBB', '10%', 0.95]);
}
console.log('ring direction ok');

// morph clock: ~900 ms, slow - fast - slow, reversible part-way, instant when asked
{
  const run = (m: ReturnType<typeof newMorph>, circle: boolean, from: number, to: number) => {
    const ks: number[] = [];
    for (let t = from; t <= to; t += 10) ks.push(stepMorph(m, circle, t, false));
    return ks;
  };
  assert.equal(stepMorph(newMorph(true), true, 0, false), 1); // page load: already there, either view
  assert.equal(stepMorph(newMorph(false), false, 0, false), 0);
  assert.equal(stepMorph(newMorph(false), true, 0, true), 1); // reduced motion

  const m = newMorph(false);
  stepMorph(m, false, 0, false);
  const ks = run(m, true, 0, MORPH_MS);
  assert.deepEqual([ks[0], ks.at(-1)], [0, 1]);
  const steps = ks.slice(1).map((k, i) => k - ks[i]);
  assert.ok(steps.every((d) => d > 0), 'never stalls or backs up');
  assert.ok(steps[0] < steps[44] / 5 && steps.at(-1)! < steps[44] / 5, 'eases in and out');
  assert.ok(MORPH_MS >= 800 && MORPH_MS <= 1000);

  const half = newMorph(false);
  stepMorph(half, false, 0, false);
  const out = run(half, true, 0, 400), back = run(half, false, 410, 1000);
  assert.ok(back[0] < out.at(-1)! && out.at(-1)! - back[0] < 0.03, 'reverses from where it was');
  assert.equal(back[39], 0); // 400 ms out, 400 ms back
  console.log('morph clock ok');
}

// morph geometry: exactly the map at 0, exactly the circle at 1, continuous in between
{
  const box = [900, 460, 30] as const;
  for (const [name, pts] of [['Silverstone', SILVERSTONE], ['Interlagos', INTERLAGOS], ['Suzuka', SUZUKA]] as const) {
    const race = buildRace(raceSession, raceData, '#dim', 1);
    race.t = ms(100.5); // safety car out
    race.outline = pts.map(([x, y], i) => ({ x, y, t: ms(i) }));
    race.cum = cumulative(race.outline);
    race.drs = [race.outline.slice(2, 6)];
    race.selected = new Set([1, 11]);
    const still = (i: number) => [{ ...race.outline![i], t: ms(60) }, { ...race.outline![i], t: ms(200) }];
    race.chunks[0] = new Map([[1, still(20)], [11, still(12)], [44, still(4)]]);
    const map = realScene(race, ...box)!, ring = realRing(race, ...box)!;
    const spots = (s: MapScene) => [...s.cars.map((c) => [c.x, c.y]), ...s.drs[0], [s.sc!.x, s.sc!.y]];
    const same = (a: MapScene, b: MapScene, tol: number, what: string) =>
      spots(a).forEach((p, i) => near(p, spots(b)[i], tol, `${name} ${what} ${i}`));
    assert.ok(map.sc && ring.sc);

    const start = morphScene(map, ring, 0, ...box), end = morphScene(map, ring, 1, ...box);
    same(start, map, 1e-6, 'starts on the map');
    same(end, ring, 1e-6, 'ends on the circle');
    map.outline.forEach((p, i) => near(start.outline[i], p, 1e-6, `${name} outline ${i}`));
    const { cx, cy, r } = ring.ring!;
    for (const [x, y] of end.outline) near([Math.hypot(x - cx, y - cy)], [r], 1e-6, `${name} track on the circle`);
    near(end.outline[0], [cx, cy - r], 1e-6, 'start line at 12 o\'clock');
    near(end.outline.at(-1)!, [cx, cy - r], 1e-6, 'circle closed');

    // Small steps in, small moves out - and the track never leaves the panel or collapses.
    let prev = start;
    for (let k = 0.01; k < 1; k += 0.01) {
      const now = morphScene(map, ring, k, ...box);
      same(now, prev, 25, `moves smoothly at ${k.toFixed(2)}`);
      const xs = now.outline.map((p) => p[0]), ys = now.outline.map((p) => p[1]);
      assert.ok(Math.min(...xs) >= 30 - 1e-6 && Math.max(...xs) <= 870 + 1e-6 && Math.min(...ys) >= 30 - 1e-6 && Math.max(...ys) <= 430 + 1e-6, `${name} in the panel at ${k}`);
      assert.ok(Math.max(...ys) - Math.min(...ys) > 100, `${name} keeps its size at ${k}`);
      // Quarter marks and the gap arc ride the moving track instead of waiting at their final spot.
      const { arcs, texts } = recordPaint(now, 900, 460);
      const off = (p: readonly [number, number]) => Math.min(...now.outline.map(([x, y]) => Math.hypot(x - p[0], y - p[1])));
      for (const mark of ['¼', '½', '¾']) assert.ok(off(texts.get(mark)!) < 40, `${name} ${mark} is ${off(texts.get(mark)!)} px off the track at ${k}`);
      assert.ok(!arcs.some((a) => a.r === r - 9), 'no arc of the finished circle while the track is still moving');
      prev = now;
    }
  }

  // The mock lists its cars in a different order in each view; they must still be matched up.
  const { c } = mockRun('safety-car', [4, 81]);
  const [map, ring] = [mockScene(c.state, 0)(...box), mockScene(c.state, 1)(...box)];
  for (const [k, want] of [[1e-6, map], [1 - 1e-6, ring]] as const) {
    const got = mockScene(c.state, k)(...box);
    for (const car of got.cars) { const w = want.cars.find((x) => x.code === car.code)!; near([car.x, car.y], [w.x, w.y], 0.01, car.code); }
  }
  assert.equal(ring.ring!.dir, -1); // the mock circuit runs anticlockwise on screen
  console.log('morph ok');
}
