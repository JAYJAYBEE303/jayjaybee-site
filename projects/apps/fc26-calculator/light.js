/* ═══════════════════════════════════════════════════════════════
   LIGHT — the LED strips.
   ───────────────────────────────────────────────────────────────
   Two kinds of strip, both moved only by transform so the compositor
   does the work and nothing repaints:

   seam(el)   a straight strip. A bright point drifts along it; pulse()
              sends a fast one through when a result changes.
   plate(box) the focus highlight. A soft dot travels a rounded-rect path
              *behind* an opaque face, so only the thin rim shows it. That
              is what bends the light round the corners with no seam where
              the loop closes.

   Budget: one drifting seam and one plate at a time, never more. Strips
   hold still while the tab is hidden, when scrolled off-screen, when the
   lights are set to still, and always under reduced motion.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const mq = root.matchMedia('(prefers-reduced-motion: reduce)');
  const KEY = 'fc27_lights';
  const all = new Set();
  let still = false, held = 0;
  try { still = localStorage.getItem(KEY) === 'still'; } catch (e) {}

  const allowed = () => !still && !mq.matches && !document.hidden;
  function sync() {
    document.documentElement.toggleAttribute('data-still', still || mq.matches);
    all.forEach(s => s.sync());
  }
  document.addEventListener('visibilitychange', sync);
  mq.addEventListener('change', sync);
  const seen = new IntersectionObserver(es => es.forEach(e => { const s = e.target._strip; if (s) { s.onscreen = e.isIntersecting; s.sync(); } }));

  /* Points along a rounded rectangle, evenly spaced by distance so the light keeps one speed. */
  function perimeter(w, h, r) {
    const sx = w - 2 * r, sy = h - 2 * r, arc = Math.PI * r / 2, total = 2 * (sx + sy) + 4 * arc;
    const at = d => {
      const legs = [
        [sx, t => [r + t, 0]], [arc, t => corner(w - r, r, -90, t)], [sy, t => [w, r + t]], [arc, t => corner(w - r, h - r, 0, t)],
        [sx, t => [w - r - t, h]], [arc, t => corner(r, h - r, 90, t)], [sy, t => [0, h - r - t]], [arc, t => corner(r, r, 180, t)],
      ];
      for (const [len, f] of legs) { if (d <= len) return f(d); d -= len; }
      return [r, 0];
    };
    const corner = (cx, cy, a0, t) => { const a = (a0 + t / arc * 90) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    // Straight legs need only their ends; corners get four stops each.
    const stops = [0]; let d = 0;
    [sx, arc, sy, arc, sx, arc, sy, arc].forEach((len, i) => { if (i % 2) for (let k = 1; k < 4; k++) stops.push(d + len * k / 4); d += len; stops.push(d); });
    return { total, frames: stops.map(s => { const [x, y] = at(Math.min(s, total - 1e-6)); return { transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`, offset: Math.min(1, s / total) }; }) };
  }

  /* The travelling focus highlight for one list. Sits under the rows; the rows stay transparent. */
  function plate(box, { outX = 12, outY = 0, radius = 10, speed = 230 } = {}) {
    const el = document.createElement('div');
    el.className = 'plate'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<i class="plate-dot"></i><i class="plate-face"></i>';
    box.prepend(el);
    const dot = el.firstChild;
    let run = null, w = 0, h = 0, target = null;
    const strip = {
      el, onscreen: false, off: false,
      get target() { return target; },
      // off: this strip waits while a full-screen scene covers it.
      mute(v) { strip.off = v; strip.sync(); },
      sync() {
        const go = allowed() && strip.onscreen && !strip.off && !held && !!target;
        if (!run) return;
        if (go) run.play(); else run.pause();
      },
      to(t, instant) {
        if (t === target && t && t.offsetWidth + 2 * outX === w) return;
        const first = !target; if (target) target.classList.remove('has-plate'); target = t || null; if (t) t.classList.add('has-plate');
        if (!t) { el.style.opacity = '0'; strip.sync(); return; }
        const br = box.getBoundingClientRect(), r = t.getBoundingClientRect();
        if (!r.width) { t.classList.remove('has-plate'); target = null; return; }
        const nw = Math.round(r.width) + 2 * outX, nh = Math.round(r.height) + 2 * outY;
        if (nw !== w || nh !== h) {
          w = nw; h = nh;
          el.style.width = w + 'px'; el.style.height = h + 'px';
          const path = perimeter(w, h, radius);
          if (run) run.cancel();
          run = dot.animate(path.frames, { duration: path.total / speed * 1000, iterations: Infinity });
          run.pause();
        }
        if (first || instant) { el.style.transition = 'none'; }
        el.style.transform = `translate(${Math.round(r.left - br.left + box.scrollLeft) - outX}px, ${Math.round(r.top - br.top + box.scrollTop) - outY}px)`;
        el.style.opacity = '1';
        if (first || instant) { void el.offsetWidth; el.style.transition = ''; }
        strip.sync();
      },
      refresh() { const t = target; if (t && t.isConnected) { w = 0; target = null; strip.to(t, true); } else { target = null; el.style.opacity = '0'; } },
    };
    el._strip = strip; all.add(strip); seen.observe(el);
    return strip;
  }

  /* A straight strip across the room. */
  function seam(el) {
    el.innerHTML = '<i class="seam-dot"></i>';
    const dot = el.firstChild;
    // The point sits mid-strip, so ±60% takes it and its glow from just off one end to just off the other.
    const OUT = 60, path = [{ transform: `translateX(${-OUT}%)` }, { transform: `translateX(${OUT}%)` }];
    const drift = dot.animate(path, { duration: 9000, iterations: Infinity }); drift.pause();
    let burst = null;
    const strip = {
      onscreen: true, off: false,
      mute(v) { strip.off = v; strip.sync(); },
      sync() { if (allowed() && strip.onscreen && !strip.off && !held && !burst) drift.play(); else drift.pause(); },
      // dir > 0 runs left to right in mint; dir < 0 runs back in coral.
      pulse(dir) {
        if (!allowed()) return;
        // Start from wherever the point is now, so it speeds up or turns back instead of jumping.
        const at = new DOMMatrixReadOnly(getComputedStyle(dot).transform).m41 / el.offsetWidth * 100 || 0;
        if (burst) burst.cancel();
        drift.pause();
        el.dataset.dir = dir < 0 ? 'down' : 'up';
        const out = dir < 0 ? -OUT : OUT, left = Math.abs(out - at), x = v => `translateX(${v.toFixed(2)}%)`;
        const run = 'cubic-bezier(.3,.1,.3,1)';
        const b = burst = left > OUT / 2
          ? dot.animate([{ transform: x(at) }, { transform: x(out) }], { duration: 260 + 180 * left / OUT, easing: run })
          // Almost out already: let it fade there, then run the whole strip from the far end.
          : dot.animate([{ transform: x(at), opacity: 1 }, { transform: x(at), opacity: 0, offset: .12 }, { transform: x(-out), opacity: 0, offset: .12 }, { transform: x(-out), opacity: 1, offset: .13, easing: run }, { transform: x(out), opacity: 1 }], { duration: 700 });
        // Both ends finish off the strip, so the slow drift can begin again from the left.
        const end = () => { if (burst === b) { burst = null; drift.currentTime = 0; delete el.dataset.dir; strip.sync(); } };
        b.finished.then(end, () => {});
      },
    };
    el._strip = strip; all.add(strip); seen.observe(el);
    return strip;
  }

  root.TP_LIGHT = {
    plate, seam, sync,
    // Every strip waits while a view is changing.
    hold() { held++; sync(); },
    release() { held = Math.max(0, held - 1); sync(); },
    get still() { return still; },
    set still(v) { still = !!v; try { localStorage.setItem(KEY, still ? 'still' : 'on'); } catch (e) {} sync(); },
    reduced: () => mq.matches,
  };
  sync();
})(window);
