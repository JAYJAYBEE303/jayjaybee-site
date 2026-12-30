// The FC27 rules written a second time, from the report's tables and not from calculator.js,
// so the two can be compared. Shares nothing with the engine but the chemistry table it is handed.
'use strict';
const over = (v, ref, step) => Math.max(0, (v - ref) / step);
const at = (map, key) => map[key] || 0;
const r = Math.round;

// [standard, Plus]
const FX = {
  quickstep: { ACC: [3, 6], SPR: [1, 1] }, rapid: { ACC: [1, 3], AGI: [2, 4] }, technical: { AGI: [5, 8], SLP: [2, 4] },
  first_touch: { ACC: [2, 5], SLP: [2, 5] }, trickster: { AGI: [0, 4] }, enforcer: { TEN: [5, 10] }, press_proven: { TEN: [2, 5], SLP: [2, 5] },
  incisive: { THR: [6, 12] }, pinged: { LNG: [6, 13] }, long_ball: { LNG: [4, 10], THR: [6, 12] }, whipped: { CRS: [8, 20] },
  tiki_taka: { SHT: [3, 7], THR: [1, 3] }, outside_foot: { THR: [3, 6] },
  anticipate: { TCK: [8, 15], BLY: [0, 3] }, block: { POS: [6, 12] }, jockey: { POS: [4, 8] }, intercept_ps: { INT: [5, 10] },
  aerial_fortress: { AER: [10, 18] }, precision_header: { AER: [3, 5], HDR: [8, 12] }, bruiser: { BLY: [6, 10] }, slide_tackle_ps: { SLD: [8, 15] },
  game_changer: { FIN: [2, 5] }, chip_shot: { FIN: [4, 8] }, power_shot: { PWR: [8, 15], LDR: [3, 5] }, finesse: { FNS: [6, 10], FK: [3, 6] },
  first_time: { VOL: [8, 15] }, low_driven: { LDR: [6, 10] }, dead_ball: { FK: [15, 28] },
};

function reference(p, chemTable) {
  const boosts = (p.chemStyle && chemTable[p.chemStyle]) || {};
  const chem = k => at(boosts, k) * p.chemPoints / 3;
  const card = (field, k = field) => Math.min(99, p[field] + chem(k));
  const ps = st => Object.entries(FX).reduce((sum, [k, fx]) => sum + (fx[st]
    ? (p.activePS.includes(k) ? fx[st][0] : 0) + (p.activePS.includes(k + '_plus') ? fx[st][1] : 0) : 0), 0);
  const acc = card('baseAccel', 'accel'), spr = card('baseSprint', 'sprint'), agi = card('baseAgility', 'agility');
  const str = card('strength'), bal = card('balance'), H = p.heightCm, W = p.weight, B = p.buildType, women = p.gender === 'women';

  let type = 'controlled';
  if (agi >= 65 && agi - str >= 10 && acc >= 80 && H <= (women ? 162 : 182)) type = 'explosive';
  else if (str >= 65 && str - agi >= 4 && acc >= 40 && H >= (women ? 172 : 185)) type = 'lengthy';
  if (p.accelManual) type = p.accelType;

  const inch = (H - 183) / 2.54, kg5 = (W - 80) / 5, str5 = (str - 70) / 5, authentic = p.preset === 'authentic';
  const cap = (v, max) => Math.max(1, Math.min(max, v));
  // Authentic only: 1 point of pace per 5 Stamina under 70; Relentless halves it, Relentless+ removes it.
  const relief = p.activePS.includes('relentless_plus') ? 0 : p.activePS.includes('relentless') ? .5 : 1;
  const tired = authentic ? r(-Math.max(0, 70 - card('stamina')) / 5 * relief) : 0;
  const ACC = cap(acc + tired + at({ explosive: 11, lengthy: -7 }, type) + at({ very_lean: 5, lean: 2, stocky: -2, very_stocky: -5 }, B)
    + r(-inch / 2) + r(-kg5) + r(-str5) + ps('ACC'), 150);
  const SPR = cap(spr + tired + at({ explosive: -7, lengthy: 11 }, type) + r(inch / 2) + r(-kg5 / 2) + ps('SPR'), 120);
  const AGI = cap(agi + at({ explosive: 4, lengthy: -4 }, type) + r(-inch / 3) + r(-kg5) + r(-str5)
    + r(((card('dribbling') + card('ballControl')) / 2 - 75) / 5) + ps('AGI') - (authentic ? 3 : 0), 150);
  const rawTEN = cap(75 + at({ very_lean: -15, lean: -5, stocky: 5, very_stocky: 15 }, B) + r(inch / 2) + r(2.5 * kg5) + r(1.5 * str5)
    + r((bal - 75) / 2.5) + ps('TEN') + (authentic ? 2 : 0), 150);
  const TEN = Math.min(130, rawTEN);
  const dri = card('dribbling');
  const offBalance = Math.max(0, bal + agi + dri - 225) / 12; // a quarter point per point the average is over 75
  const SLP = r(10 + AGI - 0.6 * (H - 170) + (rawTEN - 100) / 2 + at({ very_lean: 5, lean: 2, stocky: -2, very_stocky: -5 }, B) + ps('SLP') + offBalance);

  const cmp = card('composure'), rea = card('reactions'), vis = card('vision'), cur = card('curve'), sp = card('shortPass');
  const mind = (cmp - 75) / 5 + over(rea, 80, 5), short = Math.max(0, 177.8 - H) / 2.54, agile = over(AGI, 100, 10);
  const SHT = sp + mind + agile + ps('SHT');
  const LNG = card('longPass') + mind - short / 2 + ps('LNG');
  const THR = (sp + vis) / 2 + mind + over(vis, 75, 5) + over(cur, 75, 5) + agile + ps('THR');
  const CRS = card('crossing') + mind + over(cur, 75, 5) - short / 2 + ps('CRS');

  const st = card('standTackle'), sl = card('slideTackle'), agg = card('aggression'), jmp = card('jumping'), aw = card('defAwareness'), int = card('interceptions');
  const pace = over(SPR, 100, 10), calm = over(cmp, 75, 5);
  const BLY = str / 2 + (st + sl) / 4 + 0.3 * (agg - 70) + (W > 80 ? Math.min(10, (W - 80) / 2) : W < 70 ? (W - 70) / 2 : 0)
    + at({ very_stocky: 8, stocky: 4, lean: -3, very_lean: -6 }, B) + over(TEN, 100, 5) + over(ACC, 85, 10) + over(bal, 70, 8) + over(H, 185, 3) + ps('BLY');
  const TCK = st + (st < 71 ? -3 : st >= 85 ? 2 : 0) + calm + Math.min(3, over(W, 75, 5)) - (W < 65 ? 4 : 0)
    + at({ very_stocky: 3, stocky: 1, very_lean: -3 }, B) + over(BLY, 100, 5) + pace + ps('TCK');
  const POS = aw + 2 * over(aw, 75, 5) + over(ACC, 85, 10) + pace + ps('POS');
  const INT = int - Math.max(0, 70 - int) / 5 + 2 * over(rea, 80, 5) + pace + ps('INT');
  const air = (card('headingAcc') + jmp) / 2 + over(jmp, 75, 2) + (H > 183 ? 2 * inch : -3 * short) + at({ very_stocky: 3 }, B) + pace / 2;
  const AER = air + ps('AER'), HDR = air + ps('HDR');
  const SLD = sl + 0.3 * Math.max(0, agg - 70) + calm + over(AGI, 85, 10) - over(W, 90, 5) + pace + ps('SLD');

  const fi = card('finishing'), po = card('shotPower'), all = 2 * calm + over(bal, 75, 10) + over(bal, 85, 5);
  const FIN = fi + all + over(card('attPositioning'), 75, 10) + over(rea, 80, 5) + over(SLP, 130, 5) + ps('FIN');
  const PWR = po + all + Math.max(0, inch) + (W > 90 ? 2 : W < 65 ? -2 : 0) + at({ very_stocky: 3, very_lean: -2 }, B) + ps('PWR');
  const FNS = (card('longShots') + cur) / 2 + all + 4 * over(cur, 80, 5) + (W > 90 ? -2 : W < 65 ? 1 : 0) + at({ very_stocky: -3, very_lean: 3 }, B) + agile + ps('FNS');
  const VOL = card('volleys') + all + agile + ps('VOL');
  const LDR = 0.6 * po + 0.3 * fi + 0.1 * bal + calm + agile / 2 + over(180, H, 4) - over(H, 188, 4)
    + (type === 'controlled' ? 2 : 0) + at({ stocky: 3, very_stocky: 5, lean: 1 }, B) + ps('LDR');
  const FK = 0.85 * card('fkAccuracy') + 0.1 * cur + 0.05 * cmp + ps('FK');
  return [ACC, SPR, AGI, TEN, Math.min(150, SLP), ...[SHT, LNG, THR, CRS, TCK, POS, INT, AER, BLY, SLD, FIN, PWR, FNS, VOL, LDR, FK, HDR].map(v => Math.max(0, Math.min(150, r(v))))];
}
module.exports = { reference, FX };
