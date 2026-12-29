import type { RefObject } from 'react';
import type { Actions } from '../snapshot.ts';
import type { ViewModel } from '../viewModel.ts';
import './TrackPanel.css';

export function TrackPanel({ vm, actions, mapRef, big, onExpand }: {
  vm: ViewModel; actions: Actions; mapRef: RefObject<HTMLCanvasElement | null>; big: boolean; onExpand: () => void;
}) {
  const layers = [
    { label: 'Names', key: '', on: vm.labels, fg: vm.labelsFg, bar: vm.labelsBar, toggle: actions.toggleLabels },
    { label: vm.ers ? 'ERS' : 'DRS', key: vm.ers ? 'tp-drs-key tp-ers-key' : 'tp-drs-key', on: vm.drs, fg: vm.drsFg, bar: vm.drsBar, toggle: actions.toggleDrs },
    ...(vm.ers ? [{
      label: 'Aero', key: 'tp-drs-key tp-aero-key', on: vm.layers.aero, fg: vm.layers.aero ? 'var(--text-primary)' : 'var(--text-tertiary)',
      bar: vm.layers.aero ? 'var(--accent)' : 'transparent', toggle: () => actions.toggleLayer('aero'),
    }] : []),
    { label: 'Events', key: '', on: vm.eventsOn, fg: vm.eventsFg, bar: vm.eventsBar, toggle: actions.toggleEvents },
  ];
  // Off unless asked for: the map starts simple.
  const extras = [['Corners', 'corners'], ['Sectors', 'sectors'], ['Gaps', 'gaps']] as const;
  return (
    <>
      <section aria-label="Track map" className="tp-map">
        <div className="tp-map-head mono-label">
          <span>{vm.session.circuit}{big && <span className="tp-lap"> · {vm.heroA} {vm.heroB}</span>}</span>
          <div className="tp-views">
            <div role="group" aria-label="Map shape" className="tp-seg">
              {([['Circuit', false], ['Circle', true]] as const).map(([label, on]) => (
                <button key={label} type="button" onClick={() => actions.setCircle(on)} aria-pressed={vm.circle === on} className="seg-btn tp-shape">
                  {label}<span aria-hidden="true" className="seg-bar" />
                </button>
              ))}
            </div>
            <button type="button" onClick={onExpand} aria-label={big ? 'Close expanded map' : 'Expand map'} className="btn-ghost tp-expand">{big ? 'Close' : 'Expand'}</button>
          </div>
          <span>Air {vm.weather.air} · Track {vm.weather.track}</span>
        </div>
        <div className={vm.circle ? 'tp-map-body tp-map-body-circle' : 'tp-map-body'}>
          <canvas ref={mapRef} role="img" aria-label={vm.circle ? "Lap drawn as a circle, showing how far round each car is" : "Track map showing each car's position"} className="tp-canvas" />
          {vm.mapNote !== '' && <p role="status" className="tp-loading mono-label">{vm.mapNote}</p>}
        </div>
      </section>
      <section aria-label="Playback" className="tp-bar">
        <button type="button" onClick={actions.togglePlay} aria-label={vm.playLabel} className="btn-primary tp-play">
          <span className="tp-play-text">{vm.playText}</span>
        </button>
        <div className="tp-scrub">
          <input type="range" min={0} max={vm.scrubMax} step={1} value={vm.scrubVal} onChange={(e) => actions.scrub(Number(e.target.value))} aria-label="Race time" className="tp-range" />
          {vm.eventsOn && (
            <div aria-hidden="true" className="tp-events">
              {vm.events.map((ev, i) => (
                <span key={i} title={ev.label} className="tp-event" style={{ left: `${ev.left}%`, width: `${ev.width}%`, background: ev.bg }} />
              ))}
            </div>
          )}
          {vm.lapMarks.length > 0 && (
            <div aria-hidden="true" className="tp-laps">
              {vm.lapMarks.map((m) => <span key={m.lap} title={`Lap ${m.lap}`} className="tp-lapmark" style={{ left: `${m.left}%` }}>{m.lap}</span>)}
            </div>
          )}
        </div>
        <span className="tp-clock">{vm.clock}</span>
        <div className="tp-display">
          <select value={vm.speedValue} onChange={(e) => actions.setSpeed(Number(e.target.value))} aria-label="Playback speed" className="tp-speed">
            {vm.speeds.map((sp) => <option key={sp.value} value={sp.value}>{sp.label}</option>)}
          </select>
          <div role="group" aria-label="Map layers" className="tp-layers">
            {layers.map((l) => (
              <button key={l.label} type="button" onClick={l.toggle} aria-pressed={l.on} className="seg-btn" style={{ color: l.fg }}>
                {l.key && <span aria-hidden="true" className={l.key} />}{l.label}<span aria-hidden="true" className="seg-bar" style={{ background: l.bar }} />
              </button>
            ))}
          </div>
          <div role="group" aria-label="Map details" className="tp-seg">
            {extras.map(([label, key]) => (
              <button key={key} type="button" onClick={() => actions.toggleLayer(key)} aria-pressed={vm.layers[key]} className="seg-btn">
                {label}<span aria-hidden="true" className="seg-bar" />
              </button>
            ))}
          </div>
          {vm.layerNote !== '' && <p role="status" className="tp-note">{vm.layerNote}</p>}
        </div>
      </section>
    </>
  );
}
