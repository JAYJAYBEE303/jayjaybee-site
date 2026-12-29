import type { CSSProperties } from 'react';
import type { Actions } from '../snapshot.ts';
import type { ViewModel } from '../viewModel.ts';
import './Timing.css';

/** Closed: the leaders and their gaps. Open: a tile for every driver. The whole strip is the control. */
export function RunningOrder({ vm, actions }: { vm: ViewModel; actions: Actions }) {
  return (
    <section aria-label={vm.towerTitle}>
      <details className="xp ld">
        <summary className="xp-sum ld-sum">
          {vm.loading || vm.leaders.length === 0
            ? <span className="ld-wait">{vm.loading ? 'Loading timing…' : 'No timing yet'}</span>
            : vm.leaders.map((l) => (
              <span key={l.pos} className="ld-cell">
                <span className="ld-pos">{l.pos}</span>
                <span className="ld-name"><span className="swatch" style={{ background: l.colour }} /><span className="ld-last">{l.last}</span></span>
                <span className="ld-val">{l.val}</span>
              </span>
            ))}
          <span className="mono-label ld-all">All {vm.tiles.length || ''}</span>
        </summary>
        <div className="ld-body">
          <div className="tm-head">
            <h3 className="section-title">{vm.towerTitle}</h3>
            <span className="tm-note tm-note-46">Pick a driver to follow · amber top rule = just changed place · sector marks ◆ overall ● personal – slower</span>
          </div>
          {vm.loading && (
            <div aria-label="Loading timing" className="tm-grid">
              {vm.skeleton.map((k) => <div key={k.k} className="tm-skel" />)}
            </div>
          )}
          {vm.ready && (
            <ol className="tm-grid tm-list">
              {vm.tiles.map((r) => (
                <li key={r.d} style={{ order: r.pos, opacity: r.opacity }}>
                  <button
                    type="button"
                    className="tm-tile"
                    onClick={(e) => actions.select(r.d, e.shiftKey || e.metaKey)}
                    aria-pressed={r.selected}
                    aria-label={r.aria}
                    style={{ '--tm-bg': r.bg, borderTopColor: r.edge } as CSSProperties}
                  >
                    <span className="tm-tile-top">
                      <span aria-hidden="true" className="tm-pos">{r.pos}</span>
                      <span className="tm-age">
                        {r.age}
                        <span title={r.compound} className="tyre-dot tm-tyre" style={{ borderColor: r.tyreColor }}>{r.tyre}</span>
                      </span>
                    </span>
                    <span className="tm-name">
                      <span className="swatch" style={{ background: r.colour }} />
                      <span className="tm-last">{r.last}</span>
                      {r.fastest && <span title="Fastest lap" className="tm-fl">FL</span>}
                    </span>
                    <span className="tm-gaps">
                      <span className="tm-gap">{r.gapText}</span>
                      <span className="tm-int" style={{ color: r.intColor }}>{r.intShow}</span>
                    </span>
                    <span aria-hidden="true" className="tm-sectors">
                      {r.sectors.map((c, i) => <span key={i} className="tm-sector" style={{ background: c.bar }} />)}
                    </span>
                    <span className="tm-foot"><span>{r.lastLap}</span><span>{r.secMarks}</span></span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </details>
    </section>
  );
}

/** Analysis tab: every car placed along a line by its gap to the leader. */
export function Gaps({ vm, actions }: { vm: ViewModel; actions: Actions }) {
  return (
    <>
      <p className="tm-note">{vm.spreadNote}</p>
      <div className="tm-ribbon">
        {vm.ribbonTicks.map((tk, i) => (
          <span key={i} aria-hidden="true" className="tm-tick" style={{ left: `${tk.left}%` }}>
            <span className="tm-tick-label">{tk.label}</span>
          </span>
        ))}
        {vm.ribbon.map((r) => (
          <button
            key={r.d}
            type="button"
            className="tm-chip"
            onClick={(e) => actions.select(r.d, e.shiftKey || e.metaKey)}
            aria-pressed={r.selected}
            aria-label={r.aria}
            style={{ top: `${r.top}px`, left: `${r.left}%`, transition: vm.ribbonMotion, opacity: r.op, background: r.chipBg, color: r.chipFg }}
          >
            <span className="swatch tm-chip-sw" style={{ background: r.colour }} />
            {r.code}
          </button>
        ))}
      </div>
    </>
  );
}
