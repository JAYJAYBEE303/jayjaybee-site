/* ═══════════════════════════════════════════════════════════════
   ICONS — one original set, drawn as tactics-board diagrams.
   ───────────────────────────────────────────────────────────────
   24×24 grid, 1.75 stroke, mitred joins, butt caps. The solid dot is
   always the ball; the lines are what happens to it.
   A playstyle's Plus version is the same drawing cut out of a solid
   plate with two clipped corners (see .ps-mark in style.css).
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const ball = (x, y, r = 2.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
  const p = (d, w) => `<path d="${d}"${w ? ` stroke-width="${w}"` : ''}/>`;

  const PS = {
    // Pace
    quickstep: p('M4 4.5v15') + p('M8 6l6 6-6 6') + p('M14.5 6l6 6-6 6'),
    rapid: p('M3 7h8M5.5 12h7M3 17h8') + p('M14 5.5L20.5 12 14 18.5'),
    // Dribbling
    technical: p('M4 20.5l5.5-5L5 10.5l8-4.5') + ball(16.2, 4.4) + p('M12.5 12.5h3M14.5 19h3'),
    first_touch: p('M12 2.5v5.5') + ball(12, 11.6) + p('M4 13.5c1.2 5 4 7 8 7s6.8-2 8-7'),
    trickster: ball(12, 17.5) + p('M3 17a9 9 0 0 1 16-5.7') + p('M20.8 6.8l-1.2 5.2-5-1.2') + p('M8 16.5a4.2 4.2 0 0 1 6.5-2.8'),
    // Physical
    enforcer: ball(5.4, 12) + p('M11 3.5l3.5 3.5v10L11 20.5', 2.5) + p('M21.5 7.5L17.5 12l4 4.5'),
    bruiser: p('M2.5 4l8 8-8 8', 2.5) + p('M20.5 7.5L16 12l4.5 4.5') + p('M13.2 3v4M13.2 17v4'),
    press_proven: ball(12, 12) + p('M3.5 8V3.5H8M16 3.5h4.5V8M20.5 16v4.5H16M8 20.5H3.5V16') + p('M5.5 5.5l3 3M18.5 5.5l-3 3M18.5 18.5l-3-3M5.5 18.5l3-3'),
    relentless: p('M14 6H8a6 6 0 0 0 0 12h8a6 6 0 0 0 3.5-10.9') + p('M11.5 2.5L15 6l-3.5 3.5') + ball(12, 12, 1.9),
    aerial: ball(12, 4.8) + p('M5 14.5l7-6 7 6') + p('M5 20.5l7-6 7 6'),
    // Passing
    incisive: ball(4.2, 12) + p('M8.5 12H20') + p('M16.5 8l4 4-4 4') + p('M12 3v5.5M12 15.5V21', 2.5),
    pinged: p('M2.5 12h8', 2.5) + ball(13, 12) + p('M17 7.5c1.8 2.7 1.8 6.3 0 9M20 5c3 4.3 3 9.7 0 14'),
    long_ball: ball(4.2, 18.5) + p('M6 14.5C9 5.5 16.5 4 19.5 13') + p('M15.3 11.2l4.4 2.4 1.8-4.7') + p('M9 20.5h12.5'),
    whipped: ball(4.5, 19.5) + p('M4.5 15.5C4.5 7 10.5 3.5 18 7') + p('M15.3 2.8L18.5 7.2l-5 1.5') + p('M13 21v-7.5h8.5'),
    tiki_taka: ball(12, 4.5) + p('M10 7.5L6 15M14 7.5L18 15M8 18.5h8') + `<circle cx="4.7" cy="18.5" r="2"/><circle cx="19.3" cy="18.5" r="2"/>`,
    outside_foot: ball(6, 19.5) + p('M6 16C6 9 17.5 14.5 17.5 5') + p('M13.3 7.8L17.5 3.5l4 4.3'),
    // Defending
    intercept_ps: ball(4, 12) + p('M8.5 20.5l7-17', 2.5) + p('M15 12h2M18.5 12h3'),
    block: ball(6, 12) + p('M12.5 3.5v17M17 3.5v17', 2.5) + p('M20.8 6v12'),
    jockey: ball(12, 9.5) + p('M7 5L2.5 9.5 7 14M17 5l4.5 4.5L17 14') + p('M4 19h16'),
    anticipate: p('M2 12c5-8.5 15-8.5 20 0-5 8.5-15 8.5-20 0z') + ball(12, 12, 2.8),
    slide_tackle_ps: p('M3 5l8.5 9.5H16', 2.5) + ball(19.3, 14.8) + p('M2.5 20h19'),
    // Shooting
    finesse: p('M11 3.5h10V14') + p('M3 21C3 12 8 8.8 14 8.8') + ball(16.6, 8.6),
    power_shot: ball(12, 12, 3.2) + p('M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3'),
    chip_shot: ball(4.2, 18.5) + p('M5.5 14.5C7.5 3 14.5 2 19 11.5') + p('M12.5 21v-7.5', 2.5) + p('M16.8 21h4.7v-5.5'),
    dead_ball: ball(5.5, 17.5, 2.2) + `<circle cx="5.5" cy="17.5" r="4"/>` + p('M13 13V5M17 13V5M21 13V5', 2.5) + p('M12.5 18.5h9'),
    first_time: p('M19.5 14.5A8 8 0 1 0 8.5 19.3') + p('M22 10.5l-2.3 4.8-4.5-2.3') + ball(12, 12),
    low_driven: p('M20.5 3.5V20') + p('M2.5 13h6M4.5 16.7h4') + ball(12.5, 15.6) + p('M2 20.5h20'),
    game_changer: p('M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z') + ball(12, 12, 1.7),
    precision_header: `<circle cx="8.5" cy="9" r="5"/>` + p('M2.5 20.5c1-3.5 3-4.5 6-4.5s5 1 6 4.5') + ball(18.5, 6) + p('M18 10.5l3.5 5M21.5 11v4.5H17'),
  };

  const UI = {
    build: p('M12 11v10M6.5 10.5h11M8.5 21h7') + `<circle cx="12" cy="5" r="2.5"/>`,
    styles: p('M4 7V4h10l6 6v10H10l-6-6z') + ball(12, 12),
    chem: p('M9 3v6l-5.5 11.5h17L15 9V3M7 3h10M6.5 15h11'),
    feel: p('M4 20.5V13M9.3 20.5V8M14.7 20.5V11M20 20.5V3.5', 2.5),
    compare: p('M12 2.5l9 6.5-3.5 11h-11L3 9z') + p('M12 8l4 3-1.5 5h-5L8 11z'),
    squad: p('M9 5.5h12M9 12h12M9 18.5h12') + ball(4.2, 5.5, 1.7) + ball(4.2, 12, 1.7) + ball(4.2, 18.5, 1.7),
    plus: p('M12 4.5v15M4.5 12h15', 2.25),
    check: p('M4.5 12.5l5 5 10-11', 2.25),
    close: p('M5.5 5.5l13 13M18.5 5.5l-13 13', 2.25),
    export: p('M12 15V3.5M7.5 8L12 3.5 16.5 8M4 14v6.5h16V14'),
    import: p('M12 3.5V15M7.5 10.5L12 15l4.5-4.5M4 14v6.5h16V14'),
    alert: p('M12 3L22 20.5H2zM12 9.5v5M12 16.5v2'),
    light: p('M3 12h11', 2.5) + ball(18, 12, 2.8),
  };

  const defs = [...Object.entries(PS).map(([k, v]) => ['ps-' + k, v]), ...Object.entries(UI).map(([k, v]) => ['ui-' + k, v])];
  const sprite = () => `<svg class="sprite" aria-hidden="true" focusable="false"><defs>${defs.map(([id, body]) =>
    `<symbol id="${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-miterlimit="10">${body}</symbol>`).join('')}</defs></svg>`;
  const use = (id, cls) => `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><use href="#${id}"></use></svg>`;

  root.TP_ICONS = { sprite, use, playstyles: Object.keys(PS) };
})(window);
