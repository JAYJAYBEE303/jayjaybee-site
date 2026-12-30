/* ═══════════════════════════════════════════════════════════════
   INTERFACE DATA — labels, groupings and reference profiles the views
   render. Presentation only: every number the views show comes from
   calculator.js (window.FC26). Keys here match the engine's keys.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const INPUT_GROUPS = [
    { key: 'move', title: 'Movement & dribbling', stats: [['baseAccel', 'Accel'], ['baseSprint', 'Sprint'], ['baseAgility', 'Agility'], ['balance', 'Balance'], ['dribbling', 'Dribbling'], ['ballControl', 'Ball control']] },
    { key: 'body', title: 'Physical profile', stats: [['heightCm', 'Height', 'cm', 150, 210], ['weight', 'Weight', 'kg', 50, 120], ['strength', 'Strength']] },
    { key: 'pass', title: 'Passing', stats: [['shortPass', 'Short pass'], ['longPass', 'Long pass'], ['vision', 'Vision'], ['crossing', 'Crossing'], ['curve', 'Curve'], ['fkAccuracy', 'FK accuracy']] },
    { key: 'def', title: 'Defending', stats: [['standTackle', 'Stand tackle'], ['slideTackle', 'Slide tackle'], ['interceptions', 'Interceptions'], ['defAwareness', 'Def. awareness']] },
    { key: 'shoot', title: 'Shooting', stats: [['finishing', 'Finishing'], ['shotPower', 'Shot power'], ['longShots', 'Long shots'], ['volleys', 'Volleys'], ['attPositioning', 'Att. positioning']] },
    { key: 'mental', title: 'Mental & physical', stats: [['composure', 'Composure'], ['reactions', 'Reactions'], ['stamina', 'Stamina'], ['jumping', 'Jumping'], ['headingAcc', 'Heading'], ['aggression', 'Aggression']] },
  ].map(g => ({ ...g, stats: g.stats.map(([id, label, unit, min, max]) => ({ id, label, unit: unit || '', min: min || 1, max: max || 99 })) }));
  const ALL_INPUTS = INPUT_GROUPS.flatMap(g => g.stats);
  
  const ACCEL_TYPES = [['explosive', 'Explosive'], ['controlled', 'Controlled'], ['lengthy', 'Lengthy']].map(([key, label]) => ({ key, label }));
  const BUILD_TYPES = [['very_lean', 'V. Lean'], ['lean', 'Lean'], ['normal', 'Average'], ['stocky', 'Stocky'], ['very_stocky', 'V. Stocky']].map(([key, label]) => ({ key, label }));
  const PS_NOTES = {
    whipped: 'In FC27, crosses depend heavily on your own aim and power.',
    relentless: 'Speeds up short-term stamina recovery. It affects AI teammates\' pace when tired, and counts in Authentic: it halves the pace lost to low stamina, and Plus removes it.',
  };
  const STAMINA_NOTE = 'No effect on the player you control in Ultimate Team. It affects AI teammates\' pace when tired, and counts in Authentic, where under 70 it costs pace.';
  // What a card says is read from the engine's own table, so it can't drift from the maths.
  const FX_NAMES = { ACC: 'Accel', SPR: 'Sprint', AGI: 'Agility', TEN: 'Tenacity', SLP: 'Slipperiness', SHT: 'Short pass', LNG: 'Long pass', THR: 'Through ball', CRS: 'Cross',
    TCK: 'Tackle', POS: 'Positioning', INT: 'Interception', AER: 'Aerial', BLY: 'Bully', SLD: 'Slide tackle', FIN: 'Finishing', PWR: 'Power', FNS: 'Finesse', VOL: 'Volley', LDR: 'Low driven', FK: 'Free kick', HDR: 'Attacking header' };
  function fxText(key, i) {
    const list = Object.entries(root.FC26.PLAYSTYLES[key].fx).filter(([, v]) => v[i]).map(([st, v]) => `${FX_NAMES[st]} +${v[i]}`).join(' · ');
    return key === 'relentless' ? 'No effect on the player you control in Ultimate Team' : !list ? 'No effect on these stats' : key === 'rapid' ? list + ' with the ball' : list;
  }
  const nameOf = key => root.FC26.PLAYSTYLES[key].label;
  const PS = [
    ['quickstep', 'Pace', 'Quickstep.png', 'Quickstep Plus.png'],
    ['rapid', 'Pace', 'Rapid.png', 'Rapid Plus.png'],
    ['technical', 'Dribbling', 'Technical.png', 'Technical plus.png'],
    ['first_touch', 'Dribbling', 'First Touch.png', 'First Touch plus.png'],
    ['trickster', 'Dribbling', 'Trickster.png', 'Trickster Plus.png'],
    ['enforcer', 'Physical', 'Enforcer.png', 'Enforcer plus.png'],
    ['bruiser', 'Physical', 'Bruiser.png', 'Bruiser Plus.png'],
    ['press_proven', 'Physical', 'Press Proven.png', 'Press Proven plus.png'],
    ['relentless', 'Physical', 'Relentless.png', 'Relentless Plus.png'],
    ['aerial_fortress', 'Physical', 'Aerial Fortress.png', 'Aerial Fortress Plus.png'],
    ['incisive', 'Passing', 'Incisive Pass.png', 'Incisive Pass plus.png'],
    ['pinged', 'Passing', 'Pinged Pass.png', 'Pinged Pass Plus.png'],
    ['long_ball', 'Passing', 'Long Ball.png', 'Long Ball Plus.png'],
    ['whipped', 'Passing', 'Whipped Pass.png', 'Whipped Pass plus.png'],
    ['tiki_taka', 'Passing', 'Tiki Taka.png', 'Tiki Taka Plus.png'],
    ['outside_foot', 'Passing', 'Inventive.png', 'Inventive Plus.png'],
    ['intercept_ps', 'Defending', 'Intercept.png', 'Intercept Plus.png'],
    ['block', 'Defending', 'Block.png', 'Block plus.png'],
    ['jockey', 'Defending', 'Jockey.png', 'Jockey plus.png'],
    ['anticipate', 'Defending', 'Anticipate.png', 'Anticipate plus.png'],
    ['slide_tackle_ps', 'Defending', 'Slide Tackle.png', 'Slide Tackle plus.png'],
    ['finesse', 'Shooting', 'Finess Shot.png', 'Finess Shot plus.png'],
    ['power_shot', 'Shooting', 'powershot.png', 'powershot plus.png'],
    ['chip_shot', 'Shooting', 'chipshot.png', 'chipshot plus.png'],
    ['dead_ball', 'Shooting', 'Deadball.png', 'Deadball plus.png'],
    ['first_time', 'Shooting', 'Acrobatic.png', 'Acrobatic plus.png'],
    ['low_driven', 'Shooting', 'Low Driven shot.png', 'Low Driven shot plus.png'],
    ['game_changer', 'Shooting', 'Gamechanger (Flair).png', 'Gamechanger (Flair) plus.png'],
    ['precision_header', 'Shooting', 'precisionheader.png', 'precisionheader plus.png'],
  ].map(([key, cat, icon, iconPlus]) => ({ key, plus: key + '_plus', name: nameOf(key), plusName: nameOf(key) + '+', cat, fx: fxText(key, 0), fxPlus: fxText(key, 1), note: PS_NOTES[key] || '', icon, iconPlus }));
  const PS_CATS = ['Pace', 'Dribbling', 'Physical', 'Passing', 'Defending', 'Shooting'];
  // Where published lists disagree with the table used here.
  const CHEM_NOTES = {
    hunter: 'Sources differ: one guide gives Hunter pace +9, but its own table says +6. The app uses +6.',
    finisher: 'Sources differ: one FC 26 list adds Long shots +6 to Finisher. The app leaves it out.',
  };
  const CHEMS = [
    ['basic', 'Basic', 'Basic', '+3 to most stats'],
    ['hunter', 'Hunter', 'Attacking', 'Pace +6 · Volleys +9'], ['hawk', 'Hawk', 'Attacking', 'Pace · Power · Aerial'], ['finisher', 'Finisher', 'Attacking', 'Finishing · Dribbling · Agility'],
    ['marksman', 'Marksman', 'Attacking', 'Long shots · Finishing · Strength'], ['deadeye', 'Deadeye', 'Attacking', 'Shot power · Passing'], ['sniper', 'Sniper', 'Attacking', 'Att. pos. · Strength · Stamina'],
    ['catalyst', 'Catalyst', 'Midfield', 'Pace +6 · Vision +9 · Passing'], ['engine', 'Engine', 'Midfield', 'Rounded creator profile'], ['artist', 'Artist', 'Midfield', 'Agility +9 · Curve +9'],
    ['architect', 'Architect', 'Midfield', 'Short pass +9 · Strength +9 · FK'], ['maestro', 'Maestro', 'Midfield', 'Long shots · FK · Passing'], ['powerhouse', 'Powerhouse', 'Midfield', 'Vision +9 · Tackle · Passing'],
    ['shadow', 'Shadow', 'Defending', 'Pace +6 · Slide tackle +9 · Aerial'], ['anchor', 'Anchor', 'Defending', 'Pace · Tackle · Strength · Aerial'], ['sentinel', 'Sentinel', 'Defending', 'Def. aware · Jumping · Heading'],
    ['guardian', 'Guardian', 'Defending', 'Tackle +9 · Dribbling · Agility'], ['gladiator', 'Gladiator', 'Defending', 'Shot power · Slide tackle · Reactions'], ['backbone', 'Backbone', 'Defending', 'Tackle · Long pass · Stamina · Aggression'],
  ].map(([key, name, group, fx]) => ({ key, name, group, fx, note: CHEM_NOTES[key] || '' }));
  const CHEM_GROUPS = ['Basic', 'Attacking', 'Midfield', 'Defending'];
  const ROLES = ['ST', 'CAM', 'Wing', 'CDM', 'FB', 'CB'];
  const ARCH_ATT = ['Assassin', 'Fighter', 'Bulldozer', 'Jungler', 'Freight Train'];
  const ARCH_DEF = ['Surgeon', 'Bruiser', 'Brawler', 'Spider', 'Wall'];
  
  const LAYERS = [
    { key: 'movement', title: 'Movement', stats: [['effA', 'Acceleration', 'ACC'], ['effS', 'Sprint speed', 'SPR'], ['effG', 'Agility', 'AGI'], ['effT', 'Tenacity', 'TEN'], ['effSlip', 'Slipperiness', 'SLP']] },
    { key: 'passing', title: 'Passing', stats: [['effPassShort', 'Short pass', 'SHT'], ['effPassLong', 'Long pass', 'LNG'], ['effPassThrough', 'Through ball', 'THR'], ['effPassCross', 'Cross', 'CRS']] },
    { key: 'defending', title: 'Defending', stats: [['effDefTackle', 'Tackle', 'TCK'], ['effDefPos', 'Positioning', 'POS'], ['effDefInt', 'Interception', 'INT'], ['effDefAer', 'Aerial', 'AER'], ['effDefBully', 'Bully', 'BLY'], ['effDefSlide', 'Slide tackle', 'SLD']] },
    { key: 'shooting', title: 'Shooting', stats: [['effShootFin', 'Finishing', 'FIN'], ['effShootPwr', 'Shot power', 'PWR'], ['effShootFine', 'Finesse', 'FNS'], ['effShootVol', 'Volley', 'VOL'], ['effShootLdr', 'Low driven', 'LDR'], ['effShootFk', 'Free kick', 'FK']],
      extra: [['effShootHdr', 'Attacking header', 'HDR']] }, // shown in Feel, outside the averages, Compare and the ideals
  ].map(l => { const named = list => (list || []).map(([k, label, short]) => ({ k, label, short })); return { ...l, stats: named(l.stats), extra: named(l.extra) }; });
  const ALL_STATS = LAYERS.flatMap(l => l.stats.map(s => ({ ...s, layer: l.key })));
  const EXTRA_STATS = LAYERS.flatMap(l => l.extra);
  const IDEALS = {
    'Assassin': ['attacker', 135, 110, 140, 70, 145, 105, 90, 110, 95, 70, 75, 75, 60, 60, 70, 110, 95, 115, 100, 100, 95],
    'Fighter': ['attacker', 130, 115, 130, 100, 130, 105, 95, 105, 100, 85, 85, 80, 70, 90, 80, 115, 110, 110, 105, 110, 100],
    'Bulldozer': ['attacker', 110, 100, 100, 130, 100, 100, 100, 95, 100, 95, 90, 90, 100, 130, 90, 120, 130, 100, 110, 120, 100],
    'Jungler': ['attacker', 125, 130, 115, 105, 115, 100, 105, 105, 105, 85, 85, 85, 115, 95, 90, 115, 115, 105, 110, 110, 100],
    'Freight Train': ['attacker', 115, 135, 95, 130, 100, 95, 105, 95, 100, 95, 90, 90, 130, 130, 95, 120, 130, 95, 115, 120, 95],
    'Surgeon': ['defender', 115, 105, 125, 105, 120, 115, 110, 105, 105, 130, 130, 130, 75, 90, 115, 85, 90, 95, 85, 90, 95],
    'Bruiser': ['defender', 105, 105, 105, 120, 105, 105, 105, 95, 100, 120, 120, 115, 110, 115, 115, 95, 105, 90, 90, 95, 90],
    'Brawler': ['defender', 100, 100, 100, 130, 95, 100, 100, 90, 95, 125, 115, 110, 110, 130, 115, 90, 110, 85, 95, 95, 85],
    'Spider': ['defender', 105, 115, 110, 105, 105, 105, 110, 95, 100, 120, 125, 120, 130, 110, 130, 90, 105, 90, 90, 95, 85],
    'Wall': ['defender', 90, 100, 90, 135, 90, 100, 105, 90, 95, 125, 120, 115, 140, 140, 110, 95, 115, 85, 95, 100, 85],
  };
  const idealFlat = name => { const a = IDEALS[name]; const o = {}; ALL_STATS.forEach((s, i) => o[s.k] = a[i + 1]); return o; };

  root.FC26_UI = {
    INPUT_GROUPS, ALL_INPUTS, ACCEL_TYPES, BUILD_TYPES, PS, STAMINA_NOTE, PS_CATS, CHEMS, CHEM_GROUPS,
    ROLES, ARCH_ATT, ARCH_DEF, LAYERS, ALL_STATS, EXTRA_STATS, IDEALS, idealFlat,
    iconUrl: file => 'assets/' + encodeURI(file),
  };
})(window);
