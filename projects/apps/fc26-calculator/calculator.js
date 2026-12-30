/* ═══════════════════════════════════════════════════════════════
   FEEL CALCULATOR — the engine. Pure maths, no DOM.
   ───────────────────────────────────────────────────────────────
   computeFeel(state) → { flat, base, verdicts, rows, slip }
     flat      the 21 effective feel stats (effA … effShootFk), then effShootHdr, which no average counts
     base      card values behind the four movement stats
     verdicts  one paragraph per layer
     rows      modifier breakdown per layer ({ label, base?, note?, unverified?, chips[{k,v,sign}] })
     slip      slipperiness breakdown ({ rows[{label,v,base?,unverified?}], total })
     unverified marks a row kept from FC 26 that EA documents nothing for

   The numbers model FC 27 (to Title Update 1.3.0). EA publishes directions
   and a few thresholds, not formulas, so nearly every size is an estimate.
   tests/reference.js holds the same rules written separately; tests/golden.json
   pins every number, verdict and breakdown row. Change the maths here only
   with a matching change to both.
   Loads as a classic script (window.FC26) or a CommonJS module (tests).
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  const DEFAULT_HEIGHT  = 183;
  const DEFAULT_WEIGHT  = 80;
  const DEFAULT_STR     = 70;
  const DEFAULT_BAL     = 75;
  const MAX_VAL         = 150;
  const EXT_DEFAULT     = 70;
  const SPRINT_CAP      = 120;
  const TENACITY_CAP    = 130;
  const BAR_VISUAL_MAX  = 120; // All stat bars visually fill on a 0-120 scale for consistency

  function clamp(v) { return Math.max(1, Math.min(MAX_VAL, v)); }

  // Round total inches first, so 182cm reads 6'0" rather than 5'12".
  function cmToFtIn(cm) {
    const totalIn = Math.round(cm / 2.54);
    return `${Math.floor(totalIn / 12)}'${totalIn % 12}"`;
  }

  /* Four-tier semantic progression — low <85 · mid 85-99 · high 100-114 · peak 115+. */
  function statTier(v) {
    if (v >= 115) return 'cyan';
    if (v >= 100) return 'green';
    if (v >= 85)  return 'amber';
    return 'magenta';
  }

  // ═══════════════════════════════════════════════════════════════
  // CHEMISTRY STYLE BOOSTS — FC 26 values, unchanged in FC 27 community data.
  // Each key maps an input id to a point bonus applied on top of the entered value.
  // Basic chem gives a broad +3 to most stats. Others cluster around themed profiles.
  // Stats not listed simply don't receive a chem boost (treated as 0).
  // ═══════════════════════════════════════════════════════════════
  const CHEM_BOOSTS = {
    // Base stats (stat ids: baseAccel→accel, baseSprint→sprint, baseAgility→agility, balance, strength)
    // Extended ids match directly: shortPass, longPass, vision, crossing, curve, fkAccuracy,
    // standTackle, slideTackle, interceptions, headingAcc, defAwareness, aggression, jumping,
    // finishing, shotPower, longShots, volleys, attPositioning, composure, reactions, ballControl, dribbling, stamina
    basic:     { sprint:3, attPositioning:3, shotPower:3, vision:3, shortPass:3, longPass:3, curve:3, agility:3, ballControl:3, dribbling:3, composure:3, defAwareness:3, standTackle:3, slideTackle:3, strength:3 },
    // — Attacking —
    hunter:    { accel:6, sprint:6, attPositioning:3, finishing:3, shotPower:3, volleys:9 },
    hawk:      { accel:3, sprint:3, attPositioning:3, finishing:3, shotPower:6, longShots:6, jumping:6, strength:3, aggression:6 },
    finisher:  { attPositioning:6, finishing:9, shotPower:3, volleys:3, agility:6, balance:3, reactions:3, dribbling:9 },
    marksman:  { finishing:6, shotPower:3, longShots:6, reactions:6, ballControl:6, dribbling:3, composure:3, jumping:3, strength:6 },
    deadeye:   { attPositioning:6, finishing:3, shotPower:9, longShots:3, vision:3, shortPass:9, longPass:3, curve:6 },
    sniper:    { attPositioning:9, finishing:3, shotPower:3, longShots:6, volleys:3, stamina:6, strength:9, aggression:3 },
    // — Midfield —
    catalyst:  { accel:6, sprint:6, vision:9, crossing:6, shortPass:3, longPass:6, curve:3 },
    engine:    { accel:3, sprint:3, vision:3, crossing:6, shortPass:3, longPass:3, curve:6, agility:3, balance:6, dribbling:6 },
    artist:    { vision:3, crossing:6, shortPass:3, longPass:6, curve:9, agility:9, reactions:6, dribbling:3, composure:3 },
    architect: { vision:6, fkAccuracy:3, shortPass:9, longPass:3, curve:6, reactions:6, stamina:6, strength:9, aggression:3 },
    maestro:   { attPositioning:3, shotPower:3, longShots:6, vision:3, fkAccuracy:6, shortPass:3, longPass:6, reactions:3, ballControl:6, dribbling:3, composure:3 },
    powerhouse:{ vision:9, shortPass:6, longPass:6, curve:3, interceptions:6, defAwareness:3, standTackle:9, slideTackle:3 },
    // — Defending —
    shadow:    { accel:6, sprint:6, interceptions:3, headingAcc:6, defAwareness:3, standTackle:3, slideTackle:9 },
    anchor:    { accel:3, sprint:3, interceptions:3, headingAcc:3, defAwareness:3, standTackle:6, slideTackle:6, jumping:6, strength:6, aggression:3 },
    sentinel:  { interceptions:6, headingAcc:6, defAwareness:9, standTackle:3, slideTackle:3, jumping:9, strength:3, aggression:6 },
    guardian:  { agility:6, reactions:3, ballControl:3, dribbling:6, composure:3, interceptions:3, defAwareness:6, standTackle:9, slideTackle:6 },
    gladiator: { attPositioning:3, shotPower:6, longShots:3, balance:3, reactions:6, ballControl:3, dribbling:3, interceptions:3, headingAcc:3, defAwareness:3, standTackle:3, slideTackle:6 },
    backbone:  { vision:3, shortPass:3, longPass:6, interceptions:6, defAwareness:3, standTackle:6, slideTackle:3, stamina:6, strength:3, aggression:6 },
  };

  // Ordered list of extended stat ids — the saved-state shape
  const EXT_STAT_IDS = [
    'shortPass','longPass','vision','crossing','curve','fkAccuracy',
    'standTackle','slideTackle','interceptions','headingAcc','defAwareness','aggression','jumping',
    'finishing','shotPower','longShots','volleys','attPositioning',
    'composure','reactions','ballControl','dribbling','stamina'
  ];

  // A fresh player — the values the legacy Reset button restored.
  const DEFAULTS = {
    chemStyle: null, baseAccel: 80, baseSprint: 80, baseAgility: 80,
    heightCm: DEFAULT_HEIGHT, weight: DEFAULT_WEIGHT, strength: DEFAULT_STR, balance: DEFAULT_BAL,
    accelType: 'controlled', buildType: 'normal', activePS: [],
    accelManual: false,      // true: accelType was picked by hand and wins over the game's rules
    gender: 'men',           // 'men' | 'women': sets the AcceleRATE height limits
    chemPoints: 3,           // 0-3: scales the chemistry style
    preset: 'competitive',   // 'competitive' (Ultimate Team) | 'authentic' (Career)
  };
  EXT_STAT_IDS.forEach(id => { DEFAULTS[id] = EXT_DEFAULT; });

  /* ═══════════════════════════════════════════════════════════════
     PLAYSTYLES: points added per stat, as [standard, Plus]. The maths,
     the breakdown and the cards in the interface all read this table.
     ═══════════════════════════════════════════════════════════════ */
  const PLAYSTYLES = {
    quickstep:        { label: 'Quickstep',        fx: { ACC: [3, 6], SPR: [1, 1] } },
    rapid:            { label: 'Rapid',            fx: { ACC: [1, 3], AGI: [2, 4] } },
    technical:        { label: 'Technical',        fx: { AGI: [5, 8], SLP: [2, 4] } },
    first_touch:      { label: 'First Touch',      fx: { ACC: [2, 5], SLP: [2, 5] } },
    trickster:        { label: 'Trickster',        fx: { AGI: [0, 4] } },
    enforcer:         { label: 'Enforcer',         fx: { TEN: [5, 10] } },
    press_proven:     { label: 'Press Proven',     fx: { TEN: [2, 5], SLP: [2, 5] } },
    relentless:       { label: 'Relentless',       fx: {} },
    incisive:         { label: 'Incisive Pass',    fx: { THR: [6, 12] } },
    pinged:           { label: 'Pinged Pass',      fx: { LNG: [6, 13] } },
    long_ball:        { label: 'Long Ball Pass',   fx: { LNG: [4, 10], THR: [6, 12] } },
    whipped:          { label: 'Whipped Pass',     fx: { CRS: [8, 20] } },
    tiki_taka:        { label: 'Tiki Taka',        fx: { SHT: [3, 7], THR: [1, 3] } },
    outside_foot:     { label: 'Inventive',        fx: { THR: [3, 6] } },
    intercept_ps:     { label: 'Intercept',        fx: { INT: [5, 10] } },
    block:            { label: 'Block',            fx: { POS: [6, 12] } },
    jockey:           { label: 'Jockey',           fx: { POS: [4, 8] } },
    anticipate:       { label: 'Anticipate',       fx: { TCK: [8, 15], BLY: [0, 3] } },
    aerial_fortress:  { label: 'Aerial Fortress',  fx: { AER: [10, 18] } },
    precision_header: { label: 'Precision Header', fx: { AER: [3, 5], HDR: [8, 12] } },
    bruiser:          { label: 'Bruiser',          fx: { BLY: [6, 10] } },
    slide_tackle_ps:  { label: 'Slide Tackle',     fx: { SLD: [8, 15] } },
    finesse:          { label: 'Finesse Shot',     fx: { FNS: [6, 10], FK: [3, 6] } },
    power_shot:       { label: 'Power Shot',       fx: { PWR: [8, 15], LDR: [3, 5] } },
    chip_shot:        { label: 'Chip Shot',        fx: { FIN: [4, 8] } },
    first_time:       { label: 'Acrobatic',        fx: { VOL: [8, 15] } },
    game_changer:     { label: 'Game Changer',     fx: { FIN: [2, 5] } },
    low_driven:       { label: 'Low Driven',       fx: { LDR: [6, 10] } },
    dead_ball:        { label: 'Dead Ball',        fx: { FK: [15, 28] } },
  };
  const MAX_PLUS = 3; // the most Playstyles+ on one Ultimate Team item
  const plusCount = active => (active || []).filter(k => /_plus$/.test(k)).length;

  /* Authentic only, where stamina counts: points of pace lost to tiredness, 1 per 5 under 70.
     The report gives no size for this. It borrows the shape of the low-Interceptions penalty,
     and Relentless (quicker recovery) halves it, Relentless+ removes it. */
  function staminaLoss(stamina, activePS) {
    const relief = activePS.has('relentless_plus') ? 0 : activePS.has('relentless') ? 0.5 : 1;
    return Math.max(0, 70 - stamina) / 5 * relief;
  }

  // Chemistry points for one stat, after the 0-3 points scale (9/6/3, 6/4/2, 3/2/1, none).
  function chemBoost(s, key) {
    const t = s.chemStyle ? CHEM_BOOSTS[s.chemStyle] : null, points = s.chemPoints === undefined ? 3 : +s.chemPoints || 0;
    return (t && t[key] || 0) * points / 3;
  }

  /* AcceleRATE, as the game assigns it: from stats after chemistry, and height.
     Lengthy's 185 cm for men carries over from FC 26 (Title Update 1.4.0). */
  const ACCEL_HEIGHT = { men: { explosiveMax: 182, lengthyMin: 185 }, women: { explosiveMax: 162, lengthyMin: 172 } };
  function accelTypeFor(input) {
    const s = Object.assign({}, DEFAULTS, input), h = +s.heightCm || DEFAULT_HEIGHT;
    const after = (v, key) => Math.min(99, (+v || 0) + chemBoost(s, key));
    const acc = after(s.baseAccel, 'accel'), agi = after(s.baseAgility, 'agility'), str = after(s.strength || DEFAULT_STR, 'strength');
    const limit = ACCEL_HEIGHT[s.gender] || ACCEL_HEIGHT.men;
    if (agi >= 65 && agi - str >= 10 && acc >= 80 && h <= limit.explosiveMax) return 'explosive';
    if (str >= 65 && str - agi >= 4 && acc >= 40 && h >= limit.lengthyMin) return 'lengthy';
    return 'controlled';
  }
  const accelOf = s => s.accelManual ? s.accelType || 'controlled' : accelTypeFor(s);

  /* Brings a state saved by an earlier version up to date. Nothing is dropped:
     renamed playstyles keep their level, unknown fields stay, and an AcceleRATE
     the game would not give is kept as a manual pick. Safe to run twice. */
  const RENAMED_PS = { aerial: 'aerial_fortress', aerial_plus: 'aerial_fortress_plus' };
  function migrateState(old) {
    const s = Object.assign({}, old);
    s.activePS = [...new Set((Array.isArray(s.activePS) ? s.activePS : []).filter(k => typeof k === 'string').map(k => RENAMED_PS[k] || k))];
    if (typeof s.accelManual !== 'boolean') s.accelManual = !!s.accelType && s.accelType !== accelTypeFor(s);
    return s;
  }

  const PASS_STATS  = [{ key:'sp', label:'SP' }, { key:'lp', label:'LP' }, { key:'tb', label:'TB' }, { key:'cr', label:'CR' }];
  const DEF_STATS   = [{ key:'tk', label:'TK' }, { key:'pos', label:'POS' }, { key:'int', label:'INT' }, { key:'aer', label:'AER' }, { key:'bully', label:'BULLY' }, { key:'slide', label:'SLIDE' }];
  const SHOOT_STATS = [{ key:'fin', label:'FIN' }, { key:'pwr', label:'PWR' }, { key:'fnse', label:'FNSE' }, { key:'vol', label:'VOL' }, { key:'ldr', label:'LDR' }, { key:'fk', label:'FK' }, { key:'hdr', label:'HDR' }];
  const round150 = v => Math.max(0, Math.min(150, Math.round(v)));

  function computeFeel(input) {
    const s = Object.assign({}, DEFAULTS, input);
    const accelType = accelOf(s);
    const buildType = s.buildType || 'normal';
    const activePS = new Set(s.activePS || []);
    // A card stat after chemistry, capped at 99
    const card = (v, key) => Math.min(99, v + chemBoost(s, key));
    const ext = id => card(+s[id] || EXT_DEFAULT, id);

    const baseAccel    = card(+s.baseAccel   || 0, 'accel');
    const baseSprint   = card(+s.baseSprint  || 0, 'sprint');
    const baseAgility  = card(+s.baseAgility || 0, 'agility');
    const baseTenacity = 75;
    const heightCm     = +s.heightCm     || DEFAULT_HEIGHT;
    const weight       = +s.weight       || DEFAULT_WEIGHT;
    const strength     = card(+s.strength || DEFAULT_STR, 'strength');
    const balance      = card(+s.balance  || DEFAULT_BAL, 'balance');

    // Each row is one whole-point modifier: { source, a: ACC, s: SPR, g: AGI, t: TEN }
    const breakdown = [];
    const add = (source, a, sp, g, t) => { if (a || sp || g || t) breakdown.push({ source, a, s: sp, g, t }); };

    if (accelType === 'explosive')    add('Explosive AcceleRATE', +11, -7, +4, 0);
    else if (accelType === 'lengthy') add('Lengthy AcceleRATE', -7, +11, -4, 0);

    if (buildType === 'very_lean')        add('Very Lean Build', +5, 0, 0, -15);
    else if (buildType === 'lean')        add('Lean Build', +2, 0, 0, -5);
    else if (buildType === 'stocky')      add('Stocky Build', -2, 0, 0, +5);
    else if (buildType === 'very_stocky') add('Very Stocky Build', -5, 0, 0, +15);

    // Height from 6'0" (183cm): ACC, SPR and TEN per 2 inches, AGI per 3. Taller is harder to bump (TU 1.3.0).
    const inches = (heightCm - DEFAULT_HEIGHT) / 2.54;
    add(`Height (${cmToFtIn(heightCm)}, ${heightCm > DEFAULT_HEIGHT ? 'above' : 'below'} 6'0")`,
      Math.round(-inches / 2), Math.round(inches / 2), Math.round(-inches / 3), Math.round(inches / 2));

    // Weight per 5kg from 80kg
    const wSteps = (weight - DEFAULT_WEIGHT) / 5;
    add(`Weight (${weight}kg, ${weight > DEFAULT_WEIGHT ? 'over' : 'under'} 80kg)`,
      Math.round(-wSteps), Math.round(-0.5 * wSteps), Math.round(-wSteps), Math.round(2.5 * wSteps));

    // Strength per 5 points from 70
    const sSteps = (strength - DEFAULT_STR) / 5;
    add(`Strength (${strength}, ${strength > DEFAULT_STR ? 'over' : 'under'} ${DEFAULT_STR})`,
      Math.round(-sSteps), 0, Math.round(-sSteps), Math.round(1.5 * sSteps));

    // Balance per 5 points from 75: tenacity only
    add(`Balance (${balance}, ${balance > DEFAULT_BAL ? 'over' : 'under'} 75)`, 0, 0, 0, Math.round(2 * (balance - DEFAULT_BAL) / 5));

    // Dribbling and ball control average, per 5 points from 75: agility only
    const dribbling = ext('dribbling'), dribAvg = (dribbling + ext('ballControl')) / 2;
    add(`Dribbling + Ball Control (avg ${Math.round(dribAvg)})`, 0, 0, Math.round((dribAvg - 75) / 5), 0);

    if (s.preset === 'authentic') {
      add('Authentic gameplay', 0, 0, -3, +2);
      const stamina = ext('stamina'), tired = Math.round(-staminaLoss(stamina, activePS));
      add(`Stamina (${stamina}, under 70)`, tired, tired, 0, 0);
    }

    playstyleRows(activePS, { ACC: 'a', SPR: 's', AGI: 'g', TEN: 't' }).forEach(r => add(r.source, r.a || 0, r.s || 0, r.g || 0, r.t || 0));

    const total = k => breakdown.reduce((sum, r) => sum + r[k], 0);
    const effA = clamp(baseAccel    + total('a'));
    const effS = Math.min(clamp(baseSprint + total('s')), SPRINT_CAP);
    const effG = clamp(baseAgility  + total('g'));
    const fullT = clamp(baseTenacity + total('t')); // slipperiness reads tenacity before its cap
    const effT = Math.min(fullT, TENACITY_CAP);

    const slipItems = slipRows({ effG, heightCm, effT: fullT, buildType, activePS, dribbleAvg: (balance + baseAgility + dribbling) / 3 });
    const slip = Math.round(slipItems.reduce((sum, r) => sum + r.v, 0));

    const ctx = { ext, activePS, accelType, buildType, strength, balance, heightCm, weight };
    // Extended feel layers — all consume the movement-layer outputs
    const P = passingFeel(ctx, effG);
    const D = defendingFeel(ctx, effA, effS, effG, effT);
    const S = shootingFeel(ctx, effS, effG, slip);

    return {
      flat: {
        effA, effS, effG, effT, effSlip: Math.min(slip, MAX_VAL),
        effPassShort: round150(P.sp), effPassLong: round150(P.lp), effPassThrough: round150(P.tb), effPassCross: round150(P.cr),
        effDefTackle: round150(D.tk), effDefPos: round150(D.pos), effDefInt: round150(D.intc), effDefAer: round150(D.aer), effDefBully: round150(D.bully), effDefSlide: round150(D.slide),
        effShootFin: round150(S.fin), effShootPwr: round150(S.pwr), effShootFine: round150(S.fnse), effShootVol: round150(S.vol), effShootLdr: round150(S.ldr), effShootFk: round150(S.fk), effShootHdr: round150(S.hdr),
      },
      base: { effA: baseAccel, effS: baseSprint, effG: baseAgility, effT: baseTenacity },
      verdicts: {
        movement: movementVerdict(fullT, weight, heightCm, strength, accelType, buildType, activePS),
        passing: P.verdict, defending: D.verdict, shooting: S.verdict,
      },
      rows: {
        movement: movementRows(breakdown),
        passing: extRows(P.bd, PASS_STATS), defending: extRows(D.bd, DEF_STATS), shooting: extRows(S.bd, SHOOT_STATS),
      },
      slip: { rows: slipItems.map(r => Object.assign({}, r, { v: tidy(r.v) })), total: slip },
    };
  }

  // Whole numbers stay whole; the rest show one decimal.
  function tidy(v) {
    const r = Math.round(v);
    return Math.abs(v - r) < 0.05 ? r : Math.round(v * 10) / 10;
  }

  // Active playstyles as breakdown rows, for the stats in `keys` ({ stat code: row key }).
  function playstyleRows(activePS, keys) {
    const out = [];
    for (const id in PLAYSTYLES) for (const plus of [0, 1]) {
      if (!activePS.has(plus ? id + '_plus' : id)) continue;
      const { label, fx } = PLAYSTYLES[id], row = { source: label + (plus ? '+' : '') };
      let any = false;
      for (const code in keys) if (fx[code] && fx[code][plus]) { row[keys[code]] = fx[code][plus]; any = true; }
      if (any) out.push(row);
    }
    return out;
  }

  /* Off-balance dribbling: bumped, but the ball stays. The game asks for an average of Balance, Agility and
     Dribbling (after chemistry) above 75, and gives more control the higher it is. The size is an estimate:
     1 per 4 points, so 6 at 99. It is slipperiness and not tenacity, because the player is still knocked. */
  const offBalance = average => Math.max(0, average - 75) / 4;

  // Slipperiness, row by row. Tenacity here is before its cap.
  function slipRows({ effG, heightCm, effT, buildType, activePS, dribbleAvg }) {
    const items = [{ label: 'Default (10 + Agility feel − 0.6 × (height − 170))', v: 10 + effG - 0.6 * (heightCm - 170), base: true }];
    const add = (label, v) => { if (v) items.push(/ Build$/.test(label) ? { label, v, unverified: true } : { label, v }); };
    add('(Tenacity − 100) ÷ 2', (effT - 100) / 2);
    add(`Off-balance dribbling (${Math.round(dribbleAvg)}, over 75)`, offBalance(dribbleAvg));
    if (buildType === 'very_lean') add('Very Lean Build', 5);
    else if (buildType === 'lean') add('Lean Build', 2);
    else if (buildType === 'stocky') add('Stocky Build', -2);
    else if (buildType === 'very_stocky') add('Very Stocky Build', -5);
    playstyleRows(activePS, { SLP: 'v' }).forEach(r => add(r.source, r.v));
    return items;
  }

  function movementRows(items) {
    const active = items.filter(i => i.a||i.s||i.g||i.t);
    if (!active.length) return [{ label: 'No modifiers — all stats at face value', note: true, chips: [] }];
    const chip = (k, v) => ({ k, v, sign: v > 0 ? 1 : -1 });
    return active.map(i => ({
      label: i.source, ...(/ Build$/.test(i.source) ? { unverified: true } : {}),
      chips: [i.a && chip('ACC', i.a), i.s && chip('SPR', i.s), i.g && chip('AGI', i.g), i.t && chip('TEN', i.t)].filter(Boolean),
    }));
  }

  // Breakdown rows for the extended layers (passing / defending / shooting).
  // Items are grouped by input source (e.g. Height → Bully and Height → Aerial collapse
  // into one row), the redundant "→ Stat" suffix is dropped (the chip already labels
  // its target), and values are integers when the rounded value is exact.
  function extRows(items, statDefs) {
    const active = items.filter(i => i.isBase || statDefs.some(s => i[s.key]));
    if (!active.length) return [{ label: 'No modifiers active', note: true, chips: [] }];

    const stripArrow = s => s.replace(/\s*→\s*.+$/, '');
    const deriveGroup = s => {
      const prefix = stripArrow(s).replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      if (/Build$/i.test(prefix)) return 'build';
      if (/^Aggression/i.test(prefix)) return 'aggression';
      return prefix.toLowerCase();
    };
    const groups = [];
    const groupMap = new Map();
    for (const item of active) {
      if (item.isBase) { groups.push({ base: true, items: [item], label: item.source }); continue; }
      const key = deriveGroup(item.source);
      if (groupMap.has(key)) groupMap.get(key).items.push(item);
      else { const entry = { items: [item], label: stripArrow(item.source) }; groupMap.set(key, entry); groups.push(entry); }
    }

    return groups.map(entry => {
      if (entry.base) {
        const item = entry.items[0];
        return { label: entry.label, base: true, chips: statDefs.filter(s => item[s.key] != null).map(s => ({ k: s.label, v: Math.round(item[s.key]), sign: 0 })) };
      }
      const totals = {};
      for (const item of entry.items) for (const s of statDefs) if (item[s.key]) totals[s.key] = (totals[s.key] || 0) + item[s.key];
      const chips = statDefs.filter(s => totals[s.key] && Math.abs(totals[s.key]) >= 0.05).map(s => {
        const v = tidy(totals[s.key]);
        return { k: s.label, v, sign: v >= 0 ? 1 : -1 };
      });
      return chips.length ? { label: entry.label, ...(entry.items.some(i => i.unverified || / Build$/.test(stripArrow(i.source))) ? { unverified: true } : {}), chips } : null;
    }).filter(Boolean);
  }

  function movementVerdict(effT, weight, heightCm, strength, type, build, activePS) {
    const lines = [];
    if (type==='explosive') lines.push('Explosive type — immediate burst off the mark, bleeds off at top end.');
    else if (type==='lengthy') lines.push('Lengthy type — slow off the mark but hard to catch once moving.');
    else lines.push('Controlled type — balanced, predictable acceleration curve.');

    if (build==='stocky') lines.push('Stocky build — naturally harder to knock off the ball.');
    else if (build==='lean') lines.push('Lean build — lower natural resistance in physical challenges.');

    if (weight < 70) lines.push('Very light — physics engine applies minimal resistance, movement feels near weightless.');
    else if (weight > 90) lines.push('Heavy build — significant physics resistance; pace and agility partially absorbed by mass.');

    if (heightCm < 170) lines.push('Very low centre of gravity — turning arcs extremely tight, agility over-delivers.');
    else if (heightCm > 190) lines.push('Tall frame — wider turning arcs; agility slightly undermined by the longer limb model.');

    if (strength < 55) lines.push('Very low strength — almost no movement resistance, but easily bumped off the ball.');
    else if (strength > 85) lines.push('High strength — self-resistance to movement noticeable; Enforcer+ helps unlock it.');

    if (effT > 115) lines.push('Extremely high effective tenacity — an immovable presence in physical contests.');
    else if (effT > 95) lines.push('High effective tenacity — strong in duels, very hard to dispossess under pressure.');
    else if (effT < 60) lines.push('Low effective tenacity — will struggle in physical contests and be easily dispossessed.');

    if (activePS.has('quickstep_plus') && type==='explosive') lines.push('Quickstep+ on explosive — double burst stacking, feels faster off the mark than the card suggests.');
    if (activePS.has('rapid_plus') && type==='lengthy') lines.push('Rapid+ helps acceleration and agility with the ball; it does not raise top speed.');
    if (activePS.has('enforcer_plus') && strength > 80) lines.push('Enforcer+ with high strength — physical resistance unlocked, dominant in all contact situations.');

    return lines.join(' ');
  }

  // ──────── PASSING FEEL ────────
  function passingFeel(c, effG) {
    const { ext, activePS, heightCm } = c;
    const shortPass = ext('shortPass');
    const vision    = ext('vision');
    const curve     = ext('curve');
    const composure = ext('composure');
    const reactions = ext('reactions');

    const bd = [{ source: 'Base stats', sp: shortPass, lp: ext('longPass'), tb: (shortPass + vision) / 2, cr: ext('crossing'), isBase: true }];
    const add = (source, d) => { if (Object.values(d).some(Boolean)) bd.push(Object.assign({ source }, d)); };
    const over = (v, ref) => Math.max(0, (v - ref) / 5);

    const cmp = (composure - 75) / 5; // the one passing driver that also counts below its reference
    add(`Composure (${composure}, ref 75)`, { sp: cmp, lp: cmp, tb: cmp, cr: cmp });
    const rx = over(reactions, 80);
    add(`Reactions (${reactions}, over 80)`, { sp: rx, lp: rx, tb: rx, cr: rx });
    add(`Vision (${vision}, over 75)`, { tb: over(vision, 75) });
    add(`Curve (${curve}, over 75)`, { tb: over(curve, 75), cr: over(curve, 75) });
    // Half a point per inch under 5'10" (177.8cm)
    const short = -0.5 * Math.max(0, (177.8 - heightCm) / 2.54);
    add(`Height (${cmToFtIn(heightCm)}, below 5'10")`, { lp: short, cr: short });
    const ag = Math.max(0, (effG - 100) / 10);
    add(`Eff. Agility (${Math.round(effG)}, over 100)`, { sp: ag, tb: ag });
    bd.push(...playstyleRows(activePS, { SHT: 'sp', LNG: 'lp', THR: 'tb', CRS: 'cr' }));

    const [sp, lp, tb, cr] = ['sp', 'lp', 'tb', 'cr'].map(k => sumRows(bd, k));
    return { sp, lp, tb, cr, bd, verdict: passingVerdict(sp, lp, tb, cr) };
  }

  const sumRows = (rows, k) => rows.reduce((sum, r) => sum + (r[k] || 0), 0);

  function passingVerdict(sp, lp, tb, cr) {
    const lines = [];
    const max = Math.max(sp, lp, tb, cr);
    const min = Math.min(sp, lp, tb, cr);
    const avg = (sp + lp + tb + cr) / 4;

    if (max >= 115 && min >= 100) lines.push('Orchestrator — elite across every passing discipline.');
    else if (tb >= 115 && lp >= 100) lines.push('Quarterback — lethal long-range distributor.');
    else if (sp >= 115 && tb >= 105) lines.push('Playmaker — precise in tight spaces with killer vision.');
    else if (sp >= 115) lines.push('Metronome — relentlessly reliable under pressure.');
    else if (cr >= 115) lines.push('Crosser — genuine threat from wide positions.');
    else if (avg >= 100) lines.push('Solid all-rounder — no glaring weaknesses.');
    else if (avg < 75) lines.push('Limited passing range — stick to safe options.');

    if (tb - sp > 25) lines.push('Heavy bias toward vertical passing over link-up play.');
    if (sp - tb > 25) lines.push('Short-game specialist — struggles to break lines.');
    if (cr >= 120) lines.push('Whipped deliveries land consistently on target.');

    return lines.length ? lines.join(' ') : 'Passing profile is broadly average.';
  }

  // ──────── DEFENDING FEEL ────────
  // What wins a ball in the air, playstyles aside. Defensive Aerial and Attacking header share it.
  function aerialRows({ ext, buildType, heightCm }, effS) {
    const jumping = ext('jumping'), ft = cmToFtIn(heightCm), rows = [{ source: 'Base stats', v: (ext('headingAcc') + jumping) / 2 }];
    const add = (source, v) => { if (v) rows.push({ source, v }); };
    add(`Jumping (${jumping}, over 75)`, 2.5 * Math.max(0, (jumping - 75) / 5));
    if (heightCm > DEFAULT_HEIGHT) add(`Height (${ft}, above 6'0")`, 2 * (heightCm - DEFAULT_HEIGHT) / 2.54);
    else if (heightCm < 177.8) add(`Height (${ft}, below 5'10")`, -3 * (177.8 - heightCm) / 2.54);
    if (buildType === 'very_stocky') add('Very Stocky Build', +3);
    add(`Eff. Sprint (${Math.round(effS)}, over 100)`, 0.5 * Math.max(0, (effS - 100) / 10));
    return rows;
  }

  function defendingFeel(c, effA, effS, effG, effT) {
    const { ext, activePS, buildType, heightCm, weight, strength, balance } = c;
    const standTackle = ext('standTackle');
    const slideTackle = ext('slideTackle');
    const interceptions = ext('interceptions');
    const defAwareness = ext('defAwareness');
    const aggression = ext('aggression');
    const composure = ext('composure');
    const reactions = ext('reactions');
    const [air, ...airRows] = aerialRows(c, effS);
    const over = (v, ref, step) => Math.max(0, (v - ref) / step);

    const bd = [{
      source: 'Base stats', tk: standTackle, pos: defAwareness, int: interceptions, aer: air.v,
      bully: (strength + (standTackle + slideTackle) / 2) / 2, slide: slideTackle, isBase: true,
    }];
    const add = (source, d) => { if (Object.values(d).some(Boolean)) bd.push(Object.assign({ source }, d)); };

    // Bully first: tackle reads it
    add(`Aggression (${aggression}, ref 70) → Bully`, { bully: 0.3 * (aggression - 70) });
    add(`Weight (${weight}kg) → Bully`, { bully: weight > 80 ? Math.min((weight - 80) / 2, 10) : weight < 70 ? (weight - 70) / 2 : 0 });
    add(`${buildType.replace('_', ' ').replace(/\b\w/g, x => x.toUpperCase())} Build → Bully`, { bully: { very_stocky: 8, stocky: 4, lean: -3, very_lean: -6 }[buildType] || 0 });
    add(`Eff. Tenacity (${Math.round(effT)}, over 100) → Bully`, { bully: 2 * over(effT, 100, 10) });
    add(`Eff. Acceleration (${Math.round(effA)}, over 85) → Bully`, { bully: over(effA, 85, 10) });
    add(`Balance (${balance}, over 70) → Bully`, { bully: over(balance, 70, 8) });
    add(`Height (${cmToFtIn(heightCm)}, over 6'1") → Bully`, { bully: over(heightCm, 185, 3) });
    const ps = playstyleRows(activePS, { TCK: 'tk', POS: 'pos', INT: 'int', AER: 'aer', BLY: 'bully', SLD: 'slide' });
    const bully = sumRows(bd, 'bully') + sumRows(ps, 'bully');

    add(`Def. Awareness (${defAwareness}, over 75)`, { pos: 2 * over(defAwareness, 75, 5) });
    add(`Reactions (${reactions}, over 80)`, { int: 2 * over(reactions, 80, 5) });
    // Weak interceptors reach less far (TU 1.3.0)
    add(`Interceptions (${interceptions}, under 70)`, { int: -over(70, interceptions, 5) });
    add(`Composure (${composure}, over 75)`, { tk: over(composure, 75, 5), slide: over(composure, 75, 5) });
    // Stand-tackle animation tiers
    if (standTackle < 71) add(`Stand Tackle (${standTackle}, under 71: basic tackles only)`, { tk: -3 });
    else if (standTackle >= 85) add(`Stand Tackle (${standTackle}, 85 and up: every tackle)`, { tk: +2 });
    airRows.forEach(r => add(r.source, { aer: r.v }));
    add(`Weight (${weight}kg, over 75kg) → Tackle`, { tk: Math.min(3, over(weight, 75, 5)) });
    if (weight < 65) add(`Weight (${weight}kg, under 65kg) → Tackle`, { tk: -4 });
    add(`Weight (${weight}kg, over 90kg) → Slide`, { slide: -over(weight, 90, 5) });
    if (buildType === 'very_stocky')    add('Very Stocky Build', { tk: +3 });
    else if (buildType === 'stocky')    add('Stocky Build', { tk: +1 });
    else if (buildType === 'very_lean') add('Very Lean Build', { tk: -3 });
    add(`Aggression (${aggression}, over 70) → Slide`, { slide: 0.3 * Math.max(0, aggression - 70) });
    add(`Bully (${Math.round(bully)}, over 100) → Tackle`, { tk: 2 * over(bully, 100, 10) });
    add(`Eff. Acceleration (${Math.round(effA)}, over 85) → Positioning`, { pos: over(effA, 85, 10) });
    add(`Eff. Agility (${Math.round(effG)}, over 85) → Slide`, { slide: over(effG, 85, 10) });
    const rec = over(effS, 100, 10);
    add(`Eff. Sprint (${Math.round(effS)}, over 100) → Recovery`, { tk: rec, pos: rec, int: rec, slide: rec });
    bd.push(...ps);

    const [tk, pos, intc, aer, slide] = ['tk', 'pos', 'int', 'aer', 'slide'].map(k => sumRows(bd, k));
    return { tk, pos, intc, aer, bully, slide, bd, verdict: defendingVerdict(tk, pos, intc, aer, bully, slide) };
  }

  function defendingVerdict(tk, pos, intc, aer, bully, slide) {
    const lines = [];
    const max = Math.max(tk, pos, intc, aer);
    const min = Math.min(tk, pos, intc, aer);
    const avg = (tk + pos + intc + aer) / 4;

    if (max >= 115 && min >= 100)            lines.push('Complete Defender — no exploitable weakness.');
    else if (aer >= 120)                     lines.push('Aerial Monster — wins nearly every ball in the air.');
    else if (intc >= 115 && pos >= 105)      lines.push('Reader — anticipates the attacker one step ahead.');
    else if (tk >= 115 && aer >= 100)        lines.push('Destroyer — wins balls through sheer physicality.');
    else if (tk >= 110 && pos >= 105)        lines.push('Anchor — rock-solid defensive baseline.');
    else if (avg >= 100)                     lines.push('Dependable defender across the board.');
    else if (avg < 75)                       lines.push('Defensive limitations expose him in 1v1 situations.');

    if (aer - tk > 30) lines.push('Dominant in the air but less effective on the ground.');
    if (pos > intc + 20) lines.push('Positional awareness outstrips raw reaction speed.');

    // Bully-specific clauses
    if (bully >= 120)                   lines.push('Bully of a defender — attackers physically bounce off on contact.');
    else if (bully >= 105 && tk >= 105) lines.push('Hard to beat 1v1 — won\'t be shrugged off in a direct run.');
    else if (bully < 70)                lines.push('Easily brushed aside in contact — struggles to hold position under pressure.');

    // Slide-tackle clauses
    if (slide >= 115)         lines.push('Elite slide-tackler — times recoveries with precision.');
    else if (slide < 70)      lines.push('Mistimes slide tackles — liable to give away dangerous fouls.');

    return lines.length ? lines.join(' ') : 'Defending profile is broadly average.';
  }

  // ──────── SHOOTING FEEL ────────
  function shootingFeel(c, effS, effG, effSlip) {
    const { ext, activePS, accelType, buildType, heightCm, weight, balance } = c;
    const finishing = ext('finishing');
    const shotPower = ext('shotPower');
    const attPositioning = ext('attPositioning');
    const curve = ext('curve');
    const composure = ext('composure');
    const reactions = ext('reactions');
    const [air, ...airRows] = aerialRows(c, effS);
    const over = (v, ref, step) => Math.max(0, (v - ref) / step);

    const bd = [{
      source: 'Base stats', fin: finishing, pwr: shotPower, fnse: (ext('longShots') + curve) / 2, vol: ext('volleys'),
      ldr: shotPower * 0.6 + finishing * 0.3 + balance * 0.1, fk: ext('fkAccuracy') * 0.85 + curve * 0.10 + composure * 0.05, hdr: air.v, isBase: true,
    }];
    const add = (source, d) => { if (Object.values(d).some(Boolean)) bd.push(Object.assign({ source }, d)); };
    const four = v => ({ fin: v, pwr: v, fnse: v, vol: v });

    add(`Att. Positioning (${attPositioning}, over 75)`, { fin: 0.5 * over(attPositioning, 75, 5) });
    const cmp = over(composure, 75, 5);
    add(`Composure (${composure}, over 75)`, { ...four(2 * cmp), ldr: cmp, unverified: cmp > 0 });
    add(`Reactions (${reactions}, over 80)`, { fin: over(reactions, 80, 5) });
    add(`Curve (${curve}, over 80)`, { fnse: 4 * over(curve, 80, 5) });
    add(`Balance (${balance}, over 75)`, four(over(balance, 75, 10) + over(balance, 85, 5))); // a second step from 85
    add(`Height (${cmToFtIn(heightCm)}, above 6'0") → Power`, { pwr: over(heightCm, DEFAULT_HEIGHT, 2.54) });
    if (weight > 90)      add(`Weight (${weight}kg, over 90kg)`, { pwr: +2, fnse: -2 });
    else if (weight < 65) add(`Weight (${weight}kg, under 65kg)`, { fnse: +1, pwr: -2 });
    if (buildType === 'very_stocky')    add('Very Stocky Build', { pwr: +3, fnse: -3, ldr: +5 });
    else if (buildType === 'stocky')    add('Stocky Build', { ldr: +3 });
    else if (buildType === 'lean')      add('Lean Build', { ldr: +1 });
    else if (buildType === 'very_lean') add('Very Lean Build', { fnse: +3, pwr: -2 });
    const ag = over(effG, 100, 10);
    add(`Eff. Agility (${Math.round(effG)}, over 100)`, { fnse: ag, vol: ag, ldr: ag / 2 });
    add(`Eff. Slipperiness (${effSlip}, over 130)`, { fin: 2 * over(effSlip, 130, 10) });
    add(`Height (${cmToFtIn(heightCm)}, under 180 cm/5'11") → Low Driven`, { ldr: over(180, heightCm, 4) });
    add(`Height (${cmToFtIn(heightCm)}, above 6'2") → Low Driven`, { ldr: -over(heightCm, 188, 4) });
    if (accelType === 'controlled') add('Controlled AcceleRATE → Low Driven', { ldr: +2, unverified: true });
    airRows.forEach(r => add(r.source, { hdr: r.v }));
    bd.push(...playstyleRows(activePS, { FIN: 'fin', PWR: 'pwr', FNS: 'fnse', VOL: 'vol', LDR: 'ldr', FK: 'fk', HDR: 'hdr' }));

    const [fin, pwr, fnse, vol, ldr, fk, hdr] = ['fin', 'pwr', 'fnse', 'vol', 'ldr', 'fk', 'hdr'].map(k => sumRows(bd, k));
    return { fin, pwr, fnse, vol, ldr, fk, hdr, bd, verdict: shootingVerdict(fin, pwr, fnse, vol, ldr, fk) };
  }

  function shootingVerdict(fin, pwr, fnse, vol, ldr, fk) {
    const lines = [];
    const max = Math.max(fin, pwr, fnse, vol);
    const min = Math.min(fin, pwr, fnse, vol);
    const avg = (fin + pwr + fnse + vol) / 4;

    if (max >= 120 && min >= 105)             lines.push('Complete Finisher — a threat from every attacking situation.');
    else if (pwr >= 120)                      lines.push('Bomber — long-range shots carry real venom.');
    else if (fnse >= 120)                     lines.push('Sniper — devastating from the edge of the box.');
    else if (fin >= 120 && vol >= 100)        lines.push('Poacher — lives on instinct in the six-yard box.');
    else if (pwr >= 105 && fnse >= 100)       lines.push('Target — varied shooting profile with real power to back it up.');
    else if (avg >= 100)                      lines.push('Reliable finisher across multiple situations.');
    else if (avg < 75)                        lines.push('Limited threat in front of goal — needs clear chances.');

    if (fnse - pwr > 25) lines.push('Heavily reliant on placement over power.');
    if (pwr - fnse > 25) lines.push('Built for blunt force — subtlety is not the strength.');

    if (ldr >= 120)                   lines.push('Low driven shots become a cheat-code under the keeper — lethal from outside the box.');
    else if (ldr >= 105)              lines.push('Comfortable with the low driven shot — reliable finish when space opens up.');

    if (fk >= 115)                    lines.push('Elite free-kick taker — a genuine set-piece threat.');
    else if (fk < 65)                 lines.push('Not a free-kick option — hand the ball to someone else.');

    return lines.length ? lines.join(' ') : 'Shooting profile is broadly average.';
  }

  const FC26 = {
    computeFeel, cmToFtIn, statTier, chemBoost, accelTypeFor, accelOf, migrateState, plusCount, PLAYSTYLES, MAX_PLUS,
    CHEM_BOOSTS, DEFAULTS, EXT_STAT_IDS, SPRINT_CAP, TENACITY_CAP, BAR_VISUAL_MAX,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = FC26;
  else root.FC26 = FC26;
})(typeof window !== 'undefined' ? window : globalThis);
