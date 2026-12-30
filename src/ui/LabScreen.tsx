import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { sprites } from '../art/sprites';
import { PATHS, pathFor } from '../camp/levels';
import { dropFallen, type Inside } from '../corpse/corpse';
import { giants } from '../gen/giants';
import { hornedMossback } from '../gen/horned';
import { CHAMBER_DEFS, MOSSBACK_MAP, mossbackMap } from '../corpse/mossback';
import type { FairMap } from '../gen/fair';
import { DEFAULT_LAB, LAB_SEEDS, fairLine, freshSeed, labFairMap, labMap, labStart, labStarts, rerollSeed, type LabSetup } from '../lab/lab';
import { HERO_KINDS, UNIT_KINDS, type KindId } from '../fight/rules';
import { withoutFallen } from '../overworld/world';
import { useKept, usePart, useWas } from '../notes/scene';
import { SandboxList } from '../try/SandboxList';
import { CorpseScreen } from './CorpseScreen';
import { EconomyScreen } from './EconomyScreen';

// The room lab (test tool): a setup card, then a generated Mossback's open dungeon with the chosen squad. The seed on the
// card makes the map, so a map worth keeping can be typed back in. Before the squad goes in, the planner plays every fight
// room with the chosen squad and rooms it loses too often are rolled again (G3); the top bar shows how many rolls that took. Nothing here is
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
  onCampaign(): void;
  onOlder(): void;
}

const noop = () => {};

export function LabScreen({ isDesktop, switcher, onCampaign, onOlder }: Props) {
  const query = new URLSearchParams(location.search);
  const giant = giants.find(name => name.toLowerCase() === query.get('lab'));
  const preview = !!giant || query.get('lab') === 'mossback';
  const [setup, setSetup] = useKept<LabSetup>('lab.setup', () => ({ ...DEFAULT_LAB, seed: (preview && Number(query.get('seed'))) || freshSeed() }));
  const campaign = useMemo(() => giant ? hornedMossback(setup.seed, CHAMBER_DEFS, giant) : preview ? mossbackMap(setup.seed) : null, [giant, preview, setup.seed]);
  // A repeatable camera comparison on the campaign board, in the Lab's throwaway squad.
  const [inside, setInside] = useKept<Inside | null>('lab.inside', () =>
    campaign ? labStart({ ...setup, start: 'a' }, campaign) : query.get('lab') === 'camera'
      ? labStart({ ...DEFAULT_LAB, start: 'f' }, MOSSBACK_MAP)
      : null,
  );
  const [run, setRun] = useState(0);
  // The game from before the living giant, with nothing saved.
  const [economy, setEconomy] = useKept('lab.economy', query.get('lab') === 'economy');
  const [note, setNote] = useKept('lab.note', '');
  const [typed, setTyped] = useState(String(setup.seed));
  // A playtest note only keeps that the map was checked. The same setup makes the same map again.
  const wasFair = useWas<boolean>('lab.fair');
  const [fair, setFair] = useState<FairMap | null>(() => (wasFair ? labFairMap(setup) : null));
  usePart('lab.fair', () => !!inside && !!fair);
  const [checking, setChecking] = useState(false);
  const map = useMemo(() => labMap(setup.seed), [setup.seed]);

  const setSeed = (seed: number) => {
    setSetup((s) => ({ ...s, seed }));
    setTyped(String(seed));
  };
  const start = () => {
    setNote('');
    setChecking(true);
    // Let the screen say it is checking before the planner plays the rooms (a few seconds on a phone).
    setTimeout(() => {
      const checked = labFairMap(setup);
      setFair(checked);
      setRun((n) => n + 1);
      setInside(labStart(setup, checked.map));
      setChecking(false);
    }, 30);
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

  if (economy) return <EconomyScreen isDesktop={isDesktop} switcher={switcher} onLab={() => setEconomy(false)} />;

  if (inside) {
    return (
      <CorpseScreen
        key={run}
        isDesktop={isDesktop}
        switcher={
          <>
            {fair ? (
              <span className="lab-seed" title={fairLine(fair)}>
                Seed {setup.seed}, {fair.rerolls} {fair.rerolls === 1 ? 'reroll' : 'rerolls'}
              </span>
            ) : <span className="lab-seed">Camera test · Nothing is saved</span>}
            {switcher}
          </>
        }
        map={fair?.map ?? campaign ?? MOSSBACK_MAP}
        prototypeTitle={giant && !fair ? giant + " · " + setup.seed : undefined}
        initialOverview={!!campaign && !fair && query.has('overview')}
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
          <p className="setup-lead">Straight into a generated Mossback with a squad of your choice. Nothing is saved, and nobody dies for good here.</p>
          <div className="setup-go">
            <button type="button" onClick={onOlder}>
              Older game, without the living giant, with its own save
            </button>
            <button type="button" onClick={() => setEconomy(true)}>
              Older game, unsaved
            </button>
            <button type="button" onClick={onCampaign}>
              Old campaign, with its own save
            </button>
          </div>
          {note && <p className="setup-lead">{note}</p>}
          {note && fair && <p className="setup-lead">Seed {fair.map.seed}. {fairLine(fair)}</p>}
          <h3>Sandboxes</h3>
          <SandboxList />
          <h3>Map</h3>
          <div className="setup-presets lab-seedrow">
            <label className="lab-seedlabel">
              Seed
              <input
                className="lab-seedinput"
                type="number"
                inputMode="numeric"
                min={0}
                max={LAB_SEEDS - 1}
                value={typed}
                aria-label="Map seed"
                onChange={(e) => {
                  setTyped(e.target.value);
                  const n = Math.floor(Number(e.target.value));
                  if (e.target.value !== '' && Number.isFinite(n) && n >= 0) setSetup((x) => ({ ...x, seed: n }));
                }}
              />
            </label>
            <button type="button" onClick={() => setSeed(rerollSeed(setup.seed))}>
              Reroll map
            </button>
          </div>
          <p className="setup-lead">
            Seed {setup.seed}: {map.chambers.length} rooms{map.tries > 1 ? `, laid out on try ${map.tries}` : ''}. The same seed always gives the same map. Before
            the squad goes in, the planner plays each fight room with this squad, and a room it loses too often is rolled again.
          </p>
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
          <h3>Room recipe</h3>
          <div className="setup-presets" role="radiogroup" aria-label="Room recipe">
            {labStarts(map).map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={setup.start === s.id} className={setup.start === s.id ? 'is-on' : ''} onClick={() => setSetup((x) => ({ ...x, start: s.id }))}>
                {s.name}
              </button>
            ))}
          </div>
          <p className="setup-lead">
            {setup.start === 'a' ? 'The squad walks in at the belly mouth.' : 'The squad stands at the doorway of a room made from this recipe, with the rooms behind it already cleared.'}
          </p>
          <div className="setup-go">
            <button type="button" className="act-go" disabled={!ready || checking} onClick={start}>
              {checking ? 'Checking the rooms...' : ready ? 'Into the Mossback' : 'Pick a hero'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
