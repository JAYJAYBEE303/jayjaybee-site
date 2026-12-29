import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDialogs } from '../useDialogs.ts';
import { useShortcuts } from '../useShortcuts.ts';
import type { Shortcut } from '../useShortcuts.ts';
import '../app.css';
import type { Source } from '../snapshot.ts';
import { toViewModel } from '../viewModel.ts';
import { Banner, Footer, Header, NoSession, SessionBar } from './Chrome.tsx';
import { Focus } from './Focus.tsx';
import { TrackPanel } from './TrackPanel.tsx';
import { RunningOrder } from './Timing.tsx';
import { Tower } from './Tower.tsx';
import { Analysis } from './Analysis.tsx';
import { HelpDialog, StandingsDialog } from './Dialogs.tsx';

export function Page({ source }: { source: Source }) {
  const { snap, actions, mapRef } = source;
  const vm = toViewModel(snap);
  const dlg = useDialogs();
  const tipRef = useRef<HTMLDivElement>(null);
  // The expanded map: the rest of the page steps aside (app.css), and comes back where it was left.
  const [expanded, setExpanded] = useState(false);
  const big = expanded && vm.hasSession; // never without a map: the session pickers are hidden with the rest
  const scrolledTo = useRef(0);
  const toggleMap = () => { if (!big) scrolledTo.current = window.scrollY; setExpanded(!big); };
  useLayoutEffect(() => { window.scrollTo(0, big ? 0 : scrolledTo.current); }, [big]);
  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setExpanded(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [big]);
  const showStandings = (k: 'drivers' | 'teams') => { actions.showStandings(k); dlg.open('standings'); };
  const handlers: Record<Shortcut, () => void> = {
    help: () => dlg.toggle('help'), play: actions.togglePlay,
    back10: () => actions.seekBy(-10), fwd10: () => actions.seekBy(10), back1: () => actions.seekBy(-1), fwd1: () => actions.seekBy(1),
    faster: () => actions.stepSpeed(1), slower: () => actions.stepSpeed(-1), restart: actions.restart,
    labels: actions.toggleLabels, drs: actions.toggleDrs, events: actions.toggleEvents, expand: toggleMap,
    drivers: () => showStandings('drivers'), teams: () => showStandings('teams'),
  };
  useShortcuts((s) => handlers[s](), () => dlg.isOpen('help'));

  return (
    <div className={big ? 'page page-big' : 'page'}>
      <Header vm={vm} actions={actions} />
      <SessionBar vm={vm} />
      {vm.hasBanner && <Banner vm={vm} actions={actions} />}
      {vm.noSession && <NoSession vm={vm} actions={actions} />}
      {vm.hasSession && (
        <main className="page-main">
          <div className="page-grid">
            <div className="page-strip"><RunningOrder vm={vm} actions={actions} /></div>
            <div className="page-track"><TrackPanel vm={vm} actions={actions} mapRef={mapRef} big={big} onExpand={toggleMap} /></div>
            <Tower vm={vm} actions={actions} />
            <Focus vm={vm} />
          </div>
          <Analysis vm={vm} actions={actions} tipRef={tipRef} onStandings={() => showStandings(vm.isTeams ? 'teams' : 'drivers')} />
        </main>
      )}
      <Footer vm={vm} onHelp={() => dlg.open('help')} />
      <HelpDialog vm={vm} actions={actions} dialogRef={dlg.helpRef} onClose={() => dlg.close('help')} />
      <StandingsDialog vm={vm} actions={actions} dialogRef={dlg.standingsRef} onClose={() => dlg.close('standings')} />
      <div className="tip" ref={tipRef} hidden />
    </div>
  );
}
