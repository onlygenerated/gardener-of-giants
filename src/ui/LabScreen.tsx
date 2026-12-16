import { useCallback, useState, type ReactNode } from 'react';
import { sprites } from '../art/sprites';
import { PATHS, pathFor } from '../camp/levels';
import { dropFallen, type Inside } from '../corpse/corpse';
import { DEFAULT_LAB, labStart, labStarts, type LabSetup } from '../lab/lab';
import { HERO_KINDS, UNIT_KINDS, type KindId } from '../fight/rules';
import { withoutFallen } from '../overworld/world';
import { CorpseScreen } from './CorpseScreen';

// The room lab (test tool): a setup card, then the Mossback's open dungeon with the chosen squad. Nothing here is
// saved, logged or written in the journal, and a hero who falls is back for the next lab run.

function Icon({ kind }: { kind: KindId }) {
  return (
    <svg className="setup-icon" viewBox="-1 -1 2 2" aria-hidden="true">
      <path d={sprites[kind].d} fill="none" stroke="currentColor" strokeWidth={0.1} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
}

const noop = () => {};

export function LabScreen({ isDesktop, switcher }: Props) {
  const [setup, setSetup] = useState<LabSetup>(DEFAULT_LAB);
  const [inside, setInside] = useState<Inside | null>(null);
  const [run, setRun] = useState(0);
  const [note, setNote] = useState('');

  const start = () => {
    setNote('');
    setRun((n) => n + 1);
    setInside(labStart({ ...setup, seed: setup.seed + run }));
  };
  const onFallen = useCallback((kinds: KindId[]) => {
    setInside((i) => {
      if (!i) return i;
      const world = withoutFallen(i.world, kinds);
      return { world, corpse: dropFallen(i.corpse, world.squad.map((m) => m.kind)) };
    });
  }, []);
  const end = useCallback((line: string) => {
    setInside(null);
    setNote(line);
  }, []);

  if (inside) {
    return (
      <CorpseScreen
        key={run}
        isDesktop={isDesktop}
        switcher={switcher}
        inside={inside}
        setInside={setInside}
        onCheckpoint={setInside}
        onFallen={onFallen}
        onWalkOut={() => end('The squad walked out. Nothing is kept from a lab run.')}
        onLost={() => end('The squad was lost. In the lab nobody stays dead: pick a squad and go again.')}
        onSeen={noop}
        onFightEnd={noop}
      />
    );
  }

  const toggle = (k: KindId) =>
    setSetup((s) => {
      const heroes = s.heroes.includes(k) ? s.heroes.filter((h) => h !== k) : HERO_KINDS.filter((h) => h === k || s.heroes.includes(h));
      return { ...s, heroes, leader: heroes.includes(s.leader) ? s.leader : (heroes[0] ?? s.leader) };
    });
  const toggleLevel = (k: KindId) => setSetup((s) => ({ ...s, level2: s.level2.includes(k) ? s.level2.filter((h) => h !== k) : [...s.level2, k] }));
  const ready = setup.heroes.length > 0;

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'}`}>
      <header className="topbar">
        <h1>Room lab</h1>
        {switcher}
      </header>
      <main className="stage">
        <div className="fight-end fight-setup" role="dialog" aria-label="Room lab setup">
          <h2>Room lab (test)</h2>
          <p className="setup-lead">Straight into the Mossback with a squad of your choice. Nothing is saved, and nobody dies for good here.</p>
          {note && <p className="setup-lead">{note}</p>}
          <h3>Heroes</h3>
          {HERO_KINDS.map((k) => {
            const on = setup.heroes.includes(k);
            const path = pathFor(k);
            return (
              <div key={k} className={`setup-row${on ? ' is-on' : ''}`}>
                <label className="lab-pick">
                  <input type="checkbox" checked={on} onChange={() => toggle(k)} />
                  <Icon kind={k} />
                  <span className="setup-text">
                    <span className="setup-name">
                      {UNIT_KINDS[k].name}
                      <span className="setup-hp"> {UNIT_KINDS[k].hp} HP</span>
                    </span>
                    <span className="setup-note">{UNIT_KINDS[k].note}</span>
                  </span>
                </label>
                {on && (
                  <div className="setup-presets lab-opts">
                    <button type="button" className={setup.leader === k ? 'is-on' : ''} aria-pressed={setup.leader === k} onClick={() => setSetup((s) => ({ ...s, leader: k }))}>
                      {setup.leader === k ? 'Leads' : 'Lead'}
                    </button>
                    {path && (
                      <button type="button" className={setup.level2.includes(k) ? 'is-on' : ''} aria-pressed={setup.level2.includes(k)} onClick={() => toggleLevel(k)} title={PATHS[path.id].bonus}>
                        {setup.level2.includes(k) ? `Level 2 ${path.name}` : 'Level 1'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <h3>Start at</h3>
          <div className="setup-presets" role="radiogroup" aria-label="Start at">
            {labStarts().map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={setup.start === s.id} className={setup.start === s.id ? 'is-on' : ''} onClick={() => setSetup((x) => ({ ...x, start: s.id }))}>
                {s.name}
              </button>
            ))}
          </div>
          <p className="setup-lead">
            {setup.start === 'a' ? 'The squad walks in at the belly mouth.' : 'The squad stands at the doorway, with the chambers behind it already cleared.'}
          </p>
          <div className="setup-go">
            <button type="button" className="act-go" disabled={!ready} onClick={start}>
              {ready ? 'Into the Mossback' : 'Pick a hero'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
