/* ═══════════════════════════════════════════════════════════════
   FIGURE — the player's body, drawn as a stack of lit slats.
   ───────────────────────────────────────────────────────────────
   One unit is one centimetre, feet at y = 0. Height sets how tall the
   stack is; weight and body build set how wide each slat runs. A football
   (22 cm) stands beside the feet for scale. It shows the inputs, it is
   not part of the model.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const PITCH = 2.35;
  const BUILD = { very_lean: 0.9, lean: 0.95, normal: 1, stocky: 1.07, very_stocky: 1.15 };
  // [distance down the body 0–1, value]; values are fractions of height.
  const curve = pts => t => {
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) {
      const [a, va] = pts[i - 1], [b, vb] = pts[i], k = (t - a) / (b - a), s = k * k * (3 - 2 * k);
      return va + (vb - va) * s;
    }
    return pts[pts.length - 1][1];
  };
  const head = curve([[0, 0.014], [0.014, 0.029], [0.045, 0.0405], [0.075, 0.0395], [0.1, 0.0325], [0.122, 0.0195], [0.128, 0.025]]);
  const torso = curve([[0.128, 0.0255], [0.15, 0.029], [0.163, 0.05], [0.176, 0.088], [0.188, 0.116], [0.203, 0.13], [0.2215, 0.136], [0.2225, 0.106], [0.26, 0.099], [0.31, 0.09], [0.385, 0.076], [0.43, 0.0805], [0.475, 0.09], [0.512, 0.0925]]);
  const armX = curve([[0.222, 0.121], [0.26, 0.13], [0.34, 0.146], [0.42, 0.158], [0.5, 0.163], [0.54, 0.159]]);
  const armW = curve([[0.222, 0.017], [0.25, 0.0235], [0.32, 0.021], [0.355, 0.0225], [0.45, 0.015], [0.47, 0.0165], [0.5, 0.0205], [0.54, 0.009]]);
  // The arm leaves the body over five slats instead of starting as a separate piece.
  const gap = curve([[0.222, 0], [0.235, 0.05], [0.29, 1.5], [0.34, 1.7]]);
  const legX = curve([[0.5, 0.05], [0.6, 0.056], [0.73, 0.061], [0.85, 0.067], [0.95, 0.071], [1, 0.08]]);
  const legW = curve([[0.5, 0.045], [0.56, 0.047], [0.66, 0.0385], [0.725, 0.03], [0.755, 0.029], [0.8, 0.034], [0.86, 0.027], [0.93, 0.0175], [0.957, 0.018], [0.975, 0.029], [1, 0.034]]);

  const widthOf = key => BUILD[key] || 1;

  /* build: a key, or a width between two of them.
     → { body, mid, rim } path data: every slat, the half that catches the light, and its bright edge. */
  function slats(height, weight, build) {
    const mass = Math.sqrt(weight / (80 * (height / 183) ** 2)), b = typeof build === 'number' ? build : widthOf(build);
    const girth = Math.max(0.74, Math.min(1.45, mass)) * b;
    const limb = 1 + (girth - 1) * 0.85, chest = 1 + (girth - 1) * 0.85, belly = 1 + (girth - 1) * 1.35;
    const trunk = curve([[0.13, 1 + (girth - 1) * 0.5], [0.19, chest], [0.28, chest], [0.4, belly], [0.52, belly]]);
    let body = '', mid = '', rim = '';
    const seg = (cx, half, y, m = 0.5, r = 0.13) => {
      const x = (cx - half).toFixed(1), w = 2 * half;
      body += `M${x} ${y}h${w.toFixed(1)}`;
      mid += `M${x} ${y}h${(w * m).toFixed(1)}`;
      if (r) rim += `M${x} ${y}h${Math.max(0.9, w * r).toFixed(1)}`;
    };
    const H = height, n = Math.floor(H / PITCH);
    for (let i = 0; i <= n; i++) {
      const y = -(i * PITCH + 0.8), t = 1 + y / H, Y = y.toFixed(1);
      if (t < 0.003) break;
      if (t < 0.128) { seg(0, head(t) * H * (1 + (girth - 1) * 0.25), Y, 0.56, 0.2); continue; }
      const half = torso(t) * H * trunk(t);
      if (t < 0.514) seg(0, half, Y, 0.46, 0.09);
      else {
        const x = legX(t) * H * (1 + (girth - 1) * 0.6), w = Math.min(legW(t) * H * limb, x - 0.5);
        seg(-x, w, Y, 0.6, 0.2); seg(x, w, Y, 0.44, 0);
      }
      if (t > 0.222 && t < 0.54) {
        const x = Math.max(armX(t) * H * trunk(Math.min(t, 0.45)), half + gap(t) + armW(t) * H * limb), w = armW(t) * H * limb;
        seg(-x, w, Y, 0.66, 0.26); seg(x, w, Y, 0.42, 0);
      }
    }
    // The ball: 22 cm, whatever the player's size.
    const bx = legX(1) * H + 25;
    for (let y = 0.8; y < 22; y += PITCH) seg(bx, Math.sqrt(Math.max(4, 121 - (y - 11) ** 2)), (-y).toFixed(1), 0.52, 0.14);
    return { body, mid, rim };
  }
  root.TP_FIGURE = { slats, widthOf };
})(window);
