// Self-check for the race order tower: gaps, intervals, states and best-lap order (`npm test`, node's own test runner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestLapGaps, raceGaps } from './src/tower.ts';
import { boardRows, buildRace, inPit, order } from './src/race.ts';
import type { Race } from './src/race.ts';
import { toSnapshot } from './src/toSnapshot.ts';
import { toViewModel } from './src/viewModel.ts';
import { createMockController } from './src/mock/controller.ts';
import type { Snapshot, SourceUi } from './src/snapshot.ts';
import { at, lap, ms, raceData, raceSession } from './test/race-fixture.ts';

const ui = (extra: Partial<SourceUi> = {}): SourceUi => ({
  tab: 'telemetry', standKind: 'drivers', prefs: { speed: 1, names: true, drs: true, events: true, mph: false, circle: false, corners: false, sectors: false, gaps: false }, reduced: false,
  pickOrder: [1, 11, 44], years: [2024], year: 2024, sessions: [], sessionValue: '9',
  mapNote: '', error: null, standingsMsg: null, meetingShort: 'Test GP', ...extra,
});
/** What the tower prints, top to bottom: [position, code, Leader mode, Interval mode]. */
const tower = (s: Snapshot) => toViewModel(s).tower.slice().sort((a, b) => a.pos - b.pos).map((r) => [r.pos, r.code, r.leader, r.interval]);
const towerAt = (R: Race, t: number) => { R.t = ms(t); return tower(toSnapshot(R, ui())); };
const run = (gap_to_leader: number | string | null, interval: number | string | null) =>
  raceGaps({ first: false, pit: false, out: false, gap_to_leader, interval });

// ---- one race row ----
test('leader: P1 reads Leader in both modes, whatever the feed still says', () => {
  assert.deepEqual(raceGaps({ first: true, pit: false, out: false, gap_to_leader: 0.4, interval: 0.4 }), { leader: 'Leader', interval: 'Leader' });
  assert.deepEqual(raceGaps({ first: true, pit: false, out: false }), { leader: 'Leader', interval: 'Leader' });
});
test('running: gap to P1 and gap to the car ahead, to the thousandth', () => {
  assert.deepEqual(run(12.5, 1.234), { leader: '+12.500', interval: '+1.234' });
});
test('lapped: +1 LAP or more to the leader, still a time to the car ahead', () => {
  assert.deepEqual(run('+1 LAP', 5.755), { leader: '+1 LAP', interval: '+5.755' });
  assert.deepEqual(run('+2 LAPS', '+1 LAP'), { leader: '+2 LAPS', interval: '+1 LAP' });
});
test('pit: PIT replaces the gap in both modes, for the leader too', () => {
  for (const first of [true, false]) {
    assert.deepEqual(raceGaps({ first, pit: true, out: false, gap_to_leader: 3, interval: 1 }), { leader: 'PIT', interval: 'PIT' });
  }
});
test('retired: OUT in both modes, even with a stale gap or a pit stop on record', () => {
  assert.deepEqual(raceGaps({ first: false, pit: true, out: true, gap_to_leader: 3, interval: 1 }), { leader: 'OUT', interval: 'OUT' });
});
test('missing: a dash, never a made-up value', () => {
  assert.deepEqual(raceGaps({ first: false, pit: false, out: false }), { leader: '–', interval: '–' }, 'no row from the feed yet');
  assert.deepEqual(run(null, 2.026), { leader: '–', interval: '+2.026' }, 'one of the two missing');
  assert.deepEqual(run(36.5, null), { leader: '+36.500', interval: '–' });
  assert.deepEqual(run('', ''), { leader: '–', interval: '–' });
  assert.deepEqual(run(0, 0), { leader: '–', interval: '–' }, 'only the leader can be 0 s off the lead: the feed has not caught up');
  assert.deepEqual(run(Number.NaN, -1), { leader: '–', interval: '–' });
});

// ---- best-lap sessions ----
test('best laps: the fastest shows its time, the rest their difference to the fastest or the driver ahead', () => {
  assert.deepEqual(bestLapGaps([{ time: 83.5, seg: 0 }, { time: 83.75, seg: 0 }, { time: 84, seg: 0 }]), [
    { leader: '1:23.500', interval: '1:23.500' }, { leader: '+0.250', interval: '+0.250' }, { leader: '+0.500', interval: '+0.250' },
  ]);
});
test('best laps: an identical time is +0.000', () => {
  assert.deepEqual(bestLapGaps([{ time: 72, seg: 2 }, { time: 72, seg: 2 }])[1], { leader: '+0.000', interval: '+0.000' });
});
test('best laps: times from different qualifying segments are never compared', () => {
  assert.deepEqual(bestLapGaps([{ time: 80, seg: 2 }, { time: 80.5, seg: 1, label: 'Q2' }, { time: 80.75, seg: 1, label: 'Q2' }]).slice(1), [
    { leader: 'Q2', interval: 'Q2' }, { leader: 'Q2', interval: '+0.250' },
  ]);
});
test('best laps: no time set is a dash', () => {
  assert.deepEqual(bestLapGaps([{ time: 80, seg: 0 }, { time: null, seg: 0 }])[1], { leader: '–', interval: '–' });
  assert.deepEqual(bestLapGaps([{ time: null, seg: 0 }]), [{ leader: '–', interval: '–' }], 'nobody has a time');
  assert.deepEqual(bestLapGaps([]), []);
});

// ---- the whole tower from OpenF1 rows ----
test('race tower: leader, pit stop, retirement and a car the feed has not timed', () => {
  const R = buildRace(raceSession, raceData, '#dim', 1);
  assert.deepEqual(towerAt(R, 250), [[1, 'VER', 'Leader', 'Leader'], [2, 'PER', 'PIT', 'PIT'], [3, 'HAM', 'OUT', 'OUT']]);
  assert.deepEqual(towerAt(R, 210), [[1, 'VER', 'Leader', 'Leader'], [2, 'PER', '+1.234', '+1.234'], [3, 'HAM', 'OUT', 'OUT']]);
  assert.deepEqual(towerAt(R, 70), [[1, 'VER', 'Leader', 'Leader'], [2, 'PER', '–', '–'], [3, 'HAM', '–', '–']]);
});
test('a pit record is stamped at the exit, so the car is in the pits for the stop before it', () => {
  const R = buildRace(raceSession, raceData, '#dim', 1); // stamped 262 s, 22 s long
  const pitAt = (t: number) => { R.t = ms(t); return inPit(R, 11); };
  assert.deepEqual([239, 240, 262, 263].map(pitAt), [false, true, true, false]);
  const unknown = buildRace(raceSession, { ...raceData, pit: [{ driver_number: 11, date: at(262), pit_duration: null }] }, '#dim', 1);
  unknown.t = ms(261);
  assert.equal(inPit(unknown, 11), false, 'no length on record: not guessed');
});
test('after a stop, the gap from before it is not shown until the feed times the car again', () => {
  const R = buildRace(raceSession, { ...raceData, intervals: [...raceData.intervals, { driver_number: 11, date: at(280), gap_to_leader: 24.5, interval: 3 }] }, '#dim', 1);
  assert.deepEqual([230, 262, 270, 280].map((t) => towerAt(R, t)[1].slice(2)), [['+1.234', '+1.234'], ['PIT', 'PIT'], ['–', '–'], ['+24.500', '+3.000']]);
});
test('a car the feed still times is not OUT yet', () => {
  const R = buildRace(raceSession, { ...raceData, intervals: [...raceData.intervals, { driver_number: 44, date: at(210), gap_to_leader: 9, interval: 7 }] }, '#dim', 1);
  assert.equal(towerAt(R, 230)[2][2], '+9.000', 'lap 1 ended at 157 s, last timed at 210 s');
  assert.equal(towerAt(R, 241)[2][2], 'OUT');
});

const flag = (s: number, name: string, message: string) => ({ date: at(s), category: 'Flag', flag: name, message });
const note = (s: number, message: string) => ({ date: at(s), category: 'Other', message });
const best = (name: 'Qualifying' | 'Practice', laps: ReturnType<typeof lap>[], raceControl: { date: string; category: string; flag?: string; message: string }[] = [], extra = {}) =>
  buildRace({ ...raceSession, session_name: name === 'Practice' ? 'Practice 1' : name, session_type: name, date_start: at(0), date_end: at(900) },
    { ...raceData, intervals: [], pit: [], laps, raceControl, ...extra }, '#dim', 1);

test('practice: ordered by best lap, not by the position feed; no time goes last', () => {
  const R = best('Practice', [lap(1, 1, 10, 92), lap(44, 1, 20, 91), lap(44, 2, 111, 95)]);
  assert.deepEqual(towerAt(R, 300), [[1, 'HAM', '1:31.000', '1:31.000'], [2, 'VER', '+1.000', '+1.000'], [3, 'PER', '–', '–']]);
  assert.deepEqual(boardRows(R).map((r) => r.d), [44, 1, 11], 'the rest of the page ranks the same way');
});
test('best laps: a tie goes to whoever set the time first', () => {
  assert.deepEqual(towerAt(best('Practice', [lap(1, 1, 200, 90), lap(44, 1, 20, 90)]), 400).slice(0, 2).map((r) => r[1]), ['HAM', 'VER']);
});
test('best laps: a deleted time stops counting when it is deleted, and counts again once reinstated', () => {
  const R = best('Practice', [lap(1, 1, 10, 80.123), lap(1, 2, 91, 85), lap(44, 1, 10, 82)], [
    note(200, 'CAR 1 (VER) TIME 1:20.123 DELETED - TRACK LIMITS AT TURN 1 LAP 2 18:02:48'), note(300, 'CAR 1 (VER) TIME 1:20.123 WILL BE REINSTATED'),
  ]);
  assert.deepEqual([199, 250, 301].map((t) => towerAt(R, t).slice(0, 2).map((r) => [r[1], r[2]])), [
    [['VER', '1:20.123'], ['HAM', '+1.877']], [['HAM', '1:22.000'], ['VER', '+3.000']], [['VER', '1:20.123'], ['HAM', '+1.877']],
  ]);
});
test('qualifying: an in-lap after the flag is not a time in the next segment', () => {
  const chequered = (s: number) => flag(s, 'CHEQUERED', 'CHEQUERED FLAG'), green = (s: number) => flag(s, 'GREEN', 'GREEN LIGHT - PIT EXIT OPEN');
  const R = best('Qualifying', [
    lap(1, 1, 10, 80), lap(11, 1, 12, 81), lap(44, 1, 14, 82), lap(44, 2, 110, 130), // HAM's slow lap back to the pits
    lap(1, 2, 310, 79), lap(11, 2, 312, 79.5),
  ], [green(0), chequered(100), green(300), chequered(500), green(600), chequered(800)]);
  assert.deepEqual(towerAt(R, 290), [[1, 'VER', '1:20.000', '1:20.000'], [2, 'PER', '+1.000', '+1.000'], [3, 'HAM', '+2.000', '+1.000']], 'break: Q1 stands');
  assert.deepEqual(towerAt(R, 450), [[1, 'VER', '1:19.000', '1:19.000'], [2, 'PER', '+0.500', '+0.500'], [3, 'HAM', 'Q1', 'Q1']]);
});
test('best laps: a car in the pits keeps its time and is marked PIT', () => {
  const R = best('Practice', [lap(1, 1, 10, 80), lap(44, 1, 10, 81)], [], { pit: [{ driver_number: 44, date: at(400), pit_duration: 200 }] });
  R.t = ms(300);
  const rows = toViewModel(toSnapshot(R, ui())).tower;
  assert.deepEqual(rows.map((r) => [r.code, r.leader, r.tag]), [['VER', '1:20.000', ''], ['PER', '–', ''], ['HAM', '+1.000', 'PIT']]);
});

// ---- view model ----
test('rows keep a fixed driver order while pos changes, so they can slide and keep focus', () => {
  const R = buildRace(raceSession, { ...raceData, position: [...raceData.position, { driver_number: 11, date: at(200), position: 1 }, { driver_number: 1, date: at(200), position: 2 }] }, '#dim', 1);
  const rows = (t: number) => { R.t = ms(t); return toViewModel(toSnapshot(R, ui())).tower.map((r) => [r.d, r.pos]); };
  assert.deepEqual(rows(190), [[1, 1], [11, 2], [44, 3]]);
  assert.deepEqual(rows(205), [[1, 2], [11, 1], [44, 3]]);
});
test('the selected driver is marked, and every row says what it shows', () => {
  const R = buildRace(raceSession, raceData, '#dim', 1);
  R.selected = new Set([11]);
  R.t = ms(210);
  const rows = toViewModel(toSnapshot(R, ui())).tower;
  assert.deepEqual(rows.map((r) => r.selected), [false, true, false]);
  assert.deepEqual(rows.map((r) => r.name), ['P1 Max Verstappen, Red Bull', 'P2 PER, Red Bull', 'P3 HAM, Mercedes']);
});
test('no race loaded: an empty tower', () => {
  assert.deepEqual(tower(toSnapshot(null, ui())), []);
});
test('the mock source fills the tower in every scenario', () => {
  const snap = (scenario: string) => {
    let last: Snapshot | undefined;
    createMockController({ selected: [4], onTick: (s) => { last = s; } }).setScenario(scenario);
    return last!;
  };
  const live = tower(snap('live'));
  assert.equal(live.length, 20);
  assert.deepEqual(live[0].slice(2), ['Leader', 'Leader']);
  assert.match(String(live[1][2]), /^\+\d+\.\d{3}$/);
  assert.ok(tower(snap('chequered')).some((r) => r[2] === '+1 LAP'));
  assert.equal(tower(snap('retirements')).at(-1)![2], 'OUT');
  const q = tower(snap('qualifying'));
  assert.match(String(q[0][2]), /^1:\d\d\.\d{3}$/);
  assert.deepEqual([q[10][2], q[15][2]], ['Q2', 'Q1']);
  assert.match(String(q[11][3]), /^\+0\.\d{3}$/);
});
