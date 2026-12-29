// The expanded fastest-lap graphs: one large window showing all four, or any one of them filling it.
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Charts } from '../snapshot.ts';
import { LineChart } from './LineChart.tsx';
import { fastestCharts } from './fastestCharts.ts';
import type { ChartKey } from './fastestCharts.ts';

export type Expanded = ChartKey | 'all';

export function ChartDialog({ expanded, onShow, onClose, data, mph, legend }: {
  expanded: Expanded; onShow: (e: Expanded) => void; onClose: () => void;
  data: Charts['fastest']; mph: boolean; legend: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // A modal dialog sits above the page's tooltip, so it carries its own.
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false); // charts paint once the dialog has a size
  useLayoutEffect(() => { if (!ref.current!.open) ref.current!.showModal(); setOpen(true); }, []);

  const charts = fastestCharts(mph);
  const shown = expanded === 'all' ? charts : charts.filter((c) => c.key === expanded);
  const views: [Expanded, string][] = [['all', 'All four'], ['speed', 'Speed'], ['throttle', 'Throttle'], ['brake', 'Brake'], ['gear', 'Gear']];
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) ref.current!.close(); }}
      aria-labelledby="hl-chart-title" className="cd">
      <div className="cd-body">
        <div className="cd-head">
          <h2 id="hl-chart-title" className="section-title">Fastest lap</h2>
          <div role="group" aria-label="Graph shown" className="cd-views">
            {views.map(([id, name]) => (
              <button key={id} type="button" onClick={() => onShow(id)} aria-pressed={expanded === id} className="seg-btn cd-view">
                {name}<span aria-hidden="true" className="seg-bar" />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => ref.current!.close()} className="btn-primary cd-close">Close</button>
        </div>
        {legend}
        <div className={expanded === 'all' ? 'cd-grid cd-grid-all' : 'cd-grid'}>
          {open && shown.map((c) => (
            <div key={c.key} className="card cd-chart">
              <h3 className="mono-label cd-chart-title">{c.title}</h3>
              <div className="cd-plot">
                <LineChart series={data[c.key]} tipRef={tipRef} discrete={false} yDomain={c.closeDomain(data[c.key])} yStep={c.yStep} xStep={10}
                  xFmt={(x) => `${Math.round(x)}%`} empty="No fastest lap yet" label={c.label} className="cd-canvas" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="tip" ref={tipRef} hidden />
    </dialog>
  );
}
