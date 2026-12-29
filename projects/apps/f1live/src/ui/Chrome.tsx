import type { Actions } from '../snapshot.ts';
import type { ViewModel } from '../viewModel.ts';
import './Chrome.css';

export function Header({ vm, actions }: { vm: ViewModel; actions: Actions }) {
  return (
    <header className="hd">
      <div className="wrap hd-in">
        <div className="hd-brand">
          <span aria-hidden="true" className="hd-logo"><span className="hd-logo-a" /><span className="hd-logo-b" /></span>
          <h1 className="hd-title">Race Replay</h1>
        </div>
        <div className="hd-pickers">
          <div className="hd-field">
            <select aria-label="Season" className="hd-select" value={vm.yearValue} onChange={(e) => actions.setYear(e.target.value)}>
              {vm.years.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
            </select>
          </div>
          <div className="hd-field">
            <select aria-label="Session" className="hd-select hd-select-session" value={vm.sessionValue} onChange={(e) => actions.setSession(e.target.value)}>
              {vm.sessions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <div role="group" aria-label="Speed units" className="tp-seg hd-units">
          {([['km/h', false], ['mph', true]] as const).map(([label, on]) => (
            <button key={label} type="button" onClick={() => actions.setMph(on)} aria-pressed={vm.mph === on} className="seg-btn hd-unit">
              {label}<span aria-hidden="true" className="seg-bar" />
            </button>
          ))}
        </div>
        {/* on a phone there is room for one button: the unit in use, tap for the other */}
        <button type="button" onClick={() => actions.setMph(!vm.mph)} aria-label={`Speed in ${vm.speedUnit}, switch to ${vm.mph ? 'km/h' : 'mph'}`} className="btn-ghost hd-unit hd-unit-one">{vm.speedUnit}</button>
        {/* only where the playback bar sits below the first screen (see Chrome.css) */}
        {vm.hasSession && <button type="button" onClick={actions.togglePlay} aria-label={vm.playLabel} className="btn-primary hd-play">{vm.playText}</button>}
      </div>
      <div aria-hidden="true" className="hd-progress" style={{ width: `${vm.progress}%` }} />
    </header>
  );
}

export function SessionBar({ vm }: { vm: ViewModel }) {
  return (
    <section aria-label="Session" className="sb">
      <div className="wrap sb-in">
        <div className="sb-hero">
          <span className="sb-hero-main">{vm.heroA} <span className="sb-hero-b">{vm.heroB}</span></span>
        </div>
        <div role="status" className="sb-status">
          {vm.waiting && <span className="mono-label">Buffering</span>}
          {!vm.waiting && vm.showStatus && (
            <>
              <span aria-hidden="true" className="sb-lights">
                {vm.lights.map((l, i) => <span key={i} className="sb-light" style={{ background: l.bg }} />)}
              </span>
              <span className="mono-label sb-status-label" style={{ color: vm.statusColor }}>{vm.statusLabel}</span>
              {vm.overtake && <span className={`mono-label sb-ot sb-ot-${vm.overtake}`}>Overtake {vm.overtake}</span>}
            </>
          )}
        </div>
        <details className="xp sb-rc" style={{ borderLeftColor: vm.rcMarker }}>
          <summary className="xp-sum">
            <span className="sr-only">Race control</span>
            {vm.rcTime && <span className="mono-label">{vm.rcTime}</span>}
            <span aria-live="polite" className="sb-rc-latest">{vm.rcLatest}</span>
          </summary>
          <div className="rc">
            <div className="rc-head">
              <h3 className="section-title rc-title">Race control</h3>
              <span className="rc-note">{vm.rcCount} {vm.rcCount === 1 ? 'message' : 'messages'}</span>
            </div>
            <ol className="rc-list">
              {vm.rcAll.map((m) => (
                <li key={m.n} className="rc-item">
                  <span aria-hidden="true" className="rc-marker" style={{ background: m.marker }} />
                  <span className="rc-time">{m.time}</span>
                  <span className="rc-chip" style={{ color: m.markerText }}>{m.chip}</span>
                  <span className="rc-msg">{m.message}</span>
                </li>
              ))}
            </ol>
          </div>
        </details>
      </div>
    </section>
  );
}

export function Banner({ vm, actions }: { vm: ViewModel; actions: Actions }) {
  return (
    <div role="alert" className="bn" style={{ background: vm.bannerBg, color: vm.bannerFg }}>
      <div className="wrap bn-in">
        <span aria-hidden="true" className="bn-bar" />
        <strong className="bn-title">{vm.banner.title}</strong>
        <span className="bn-detail">{vm.banner.detail}</span>
        {vm.stale && (
          <button type="button" className="btn-primary bn-btn" onClick={actions.retry}><span>Reconnect</span></button>
        )}
      </div>
    </div>
  );
}

export function NoSession({ vm, actions }: { vm: ViewModel; actions: Actions }) {
  const n = vm.nextSession;
  return (
    <main className="wrap ns">
      <div className="ns-col">
        <p className="mono-label ns-label">Between sessions</p>
        <h2 className="ns-title">No session running</h2>
        <p className="ns-next">Next: {n.title}, {n.name} · {n.when}</p>
        <button type="button" className="btn-primary ns-btn" onClick={actions.replayLast}><span>Replay last race</span></button>
      </div>
      <div className="ns-count">{n.countdown}</div>
    </main>
  );
}

export function Footer({ vm, onHelp }: { vm: ViewModel; onHelp: () => void }) {
  return (
    <footer className="ft">
      <div className="wrap ft-in">
        {vm.sourceLabel === 'Mock data'
          ? <p className="ft-text">OpenF1 data shape, mock values · Unofficial, not associated with Formula 1</p>
          : <p className="ft-text">Data from <a href="https://openf1.org">OpenF1</a> · Unofficial, not associated with Formula 1</p>}
        <button type="button" onClick={onHelp} className="btn-ghost ft-help">Shortcuts and saved races</button>
      </div>
    </footer>
  );
}
