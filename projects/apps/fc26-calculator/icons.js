/* ═══════════════════════════════════════════════════════════════
   ICONS — the interface set.
   ───────────────────────────────────────────────────────────────
   24×24 grid, 1.75 stroke, mitred joins, butt caps.
   Playstyle icons are the PNGs in assets/, named in data.js.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const ball = (x, y, r = 2.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
  const p = (d, w) => `<path d="${d}"${w ? ` stroke-width="${w}"` : ''}/>`;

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
    trash: p('M4 6.5h16M9 6.5v-3h6v3M6 6.5l1 14h10l1-14M10.2 10.5v6M13.8 10.5v6'),
    export: p('M12 15V3.5M7.5 8L12 3.5 16.5 8M4 14v6.5h16V14'),
    import: p('M12 3.5V15M7.5 10.5L12 15l4.5-4.5M4 14v6.5h16V14'),
    alert: p('M12 3L22 20.5H2zM12 9.5v5M12 16.5v2'),
    light: p('M3 12h11', 2.5) + ball(18, 12, 2.8),
  };

  const defs = Object.entries(UI).map(([k, v]) => ['ui-' + k, v]);
  const sprite = () => `<svg class="sprite" aria-hidden="true" focusable="false"><defs>${defs.map(([id, body]) =>
    `<symbol id="${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-miterlimit="10">${body}</symbol>`).join('')}</defs></svg>`;
  const use = (id, cls) => `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><use href="#${id}"></use></svg>`;

  root.TP_ICONS = { sprite, use };
})(window);
