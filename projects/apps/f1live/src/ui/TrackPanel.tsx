import { useState } from 'react';
import type { RefObject } from 'react';
import type { Actions } from '../snapshot.ts';
import type { ViewModel } from '../viewModel.ts';
import './TrackPanel.css';

export function TrackPanel({ vm, actions, mapRef, big, onExpand }: {
  vm: ViewModel; actions: Actions; mapRef: RefObject<HTMLCanvasElement | null>; big: boolean; onExpand: () => void;
}) {
  const [display, setDisplay] = useState(false); // the Display settings row, open or closed
  const layers = [
    { label: 'Names', key: false, on: vm.labels, fg: vm.labelsFg, bar: vm.labelsBar, toggle: actions.toggleLabels },
    { label: 'DRS', key: true, on: vm.drs, fg: vm.drsFg, bar: vm.drsBar, toggle: actions.toggleDrs },
    { label: 'Events', key: false, on: vm.eventsOn, fg: vm.eventsFg, bar: vm.eventsBar, toggle: actions.toggleEvents },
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
        </div>
        <span className="tp-clock">{vm.clock}</span>
        <select value={vm.speedValue} onChange={(e) => actions.setSpeed(Number(e.target.value))} aria-label="Playback speed" className="tp-speed">
          {vm.speeds.map((sp) => <option key={sp.value} value={sp.value}>{sp.label}</option>)}
        </select>
        <button type="button" onClick={() => setDisplay(!display)} aria-expanded={display} aria-controls="tp-display" className="btn-ghost xp-btn">
          <span>Display · <span className="tp-unit">{vm.speedUnit}</span></span>
        </button>
        <div id="tp-display" className="tp-display" hidden={!display}>
          <div role="group" aria-label="Map layers" className="tp-layers">
            {layers.map((l) => (
              <button key={l.label} type="button" onClick={l.toggle} aria-pressed={l.on} className="seg-btn" style={{ color: l.fg }}>
                {l.key && <span aria-hidden="true" className="tp-drs-key" />}{l.label}<span aria-hidden="true" className="seg-bar" style={{ background: l.bar }} />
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
          <div role="group" aria-label="Speed units" className="tp-seg">
            {([['km/h', false], ['mph', true]] as const).map(([label, on]) => (
              <button key={label} type="button" onClick={() => actions.setMph(on)} aria-pressed={vm.mph === on} className="seg-btn tp-unit">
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
