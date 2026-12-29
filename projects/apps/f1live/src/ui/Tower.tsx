import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { Actions } from '../snapshot.ts';
import type { TowerMode } from '../tower.ts';
import type { ViewModel } from '../viewModel.ts';
import './Tower.css';

const MODES: [TowerMode, string][] = [['leader', 'Leader'], ['interval', 'Interval']];

/** Race order, one row per driver. Rows keep a fixed DOM order and slide to their place, so focus survives an overtake. */
export function Tower({ vm, actions }: { vm: ViewModel; actions: Actions }) {
  const [mode, setMode] = useState<TowerMode>('leader');
  return (
    <section aria-label="Race order" className="card tw" style={{ '--tw-n': vm.tower.length || 22 } as CSSProperties}>
      <div role="group" aria-label="Gap to" className="tp-seg tw-modes">
        {MODES.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setMode(id)} aria-pressed={mode === id} className="seg-btn tw-mode">
            {label}<span aria-hidden="true" className="seg-bar" />
          </button>
        ))}
      </div>
      {vm.loading || vm.tower.length === 0
        ? <p className="tw-wait">{vm.loading ? 'Loading timing…' : 'No timing yet'}</p>
        : (
          <ol className="tw-list">
            {vm.tower.map((r, k) => (
              <li key={r.d} className="tw-item" style={{ '--tw-pos': r.pos, '--tw-shift': r.pos - 1 - k } as CSSProperties}>
                <button
                  type="button"
                  className={`tw-row ${r.state}`}
                  onClick={(e) => actions.select(r.d, e.shiftKey || e.metaKey)}
                  aria-pressed={r.selected}
                  aria-label={[r.name, r.state === 'ot' ? 'probably has Overtake' : r.tag, r[mode] === '–' ? 'no gap yet' : r[mode]].filter(Boolean).join(', ')}
                >
                  <span className="tw-pos">{r.pos}</span>
                  <span className="swatch" style={{ background: r.colour }} />
                  <span className="tw-code">{r.code}</span>
                  <span className="tw-tag">{r.tag}</span>
                  <span className="tw-gap">{r[mode]}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
    </section>
  );
}
