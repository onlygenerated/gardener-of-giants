import { useState } from 'react';
import { sprites } from '../art/sprites';
import { FOE_KINDS, HERO_KINDS, UNIT_KINDS, type KindId } from '../fight/rules';
import { DEFAULT_ARENA, LIVING_ARENA, type ArenaBoard, type ArenaConfig } from '../fight/testFight';

// The test arena's setup card: pick any heroes and any creatures, then start. Glow beetles come as a swarm of three.

const BOARDS: { id: ArenaBoard; label: string; note: string }[] = [
  { id: 'open', label: 'Open field', note: 'Plain meadow. No roots, spores or vines.' },
  { id: 'living', label: 'Living terrain', note: 'Roots slow the left way up, a spore patch fills the middle, and a vine thicket on the right hides a creature.' },
  { id: 'moss', label: 'Moss run', note: 'Banks of moss where a lynx can lie unseen, a fern brake and two boulders.' },
  { id: 'heart', label: 'Heart hollow', note: 'A beating floor with three pollen clouds drifting south-east, a hex a round. Made for the orchid.' },
];

const PRESETS: { label: string; config: ArenaConfig }[] = [
  { label: 'Boar and deer', config: DEFAULT_ARENA },
  { label: 'Beetle swarm', config: { heroes: ['hunter', 'brewer'], foes: ['glowBeetle'] } },
  { label: 'Living terrain', config: LIVING_ARENA },
  { label: 'Moss lynx', config: { heroes: ['hunter', 'brewer'], foes: ['mossLynx'], board: 'moss' } },
  { label: 'Strangler orchid', config: { heroes: ['hunter', 'brewer'], foes: ['orchid'], board: 'heart' } },
  { label: 'Everything', config: { heroes: [...HERO_KINDS], foes: [...FOE_KINDS] } },
];

function Icon({ kind }: { kind: KindId }) {
  return (
    <svg className="setup-icon" viewBox="-1 -1 2 2" aria-hidden="true">
      <path d={sprites[kind].d} fill="none" stroke="currentColor" strokeWidth={0.1} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface Props {
  config: ArenaConfig;
  /** There is a fight on the board that Cancel goes back to. */
  canCancel: boolean;
  onStart(config: ArenaConfig, auto: boolean): void;
  onCancel(): void;
}

export function ArenaSetup({ config, canCancel, onStart, onCancel }: Props) {
  const [draft, setDraft] = useState<ArenaConfig>(config);
  const [auto, setAuto] = useState(false);

  const toggle = (side: 'heroes' | 'foes', kind: KindId) =>
    setDraft((d) => ({ ...d, [side]: d[side].includes(kind) ? d[side].filter((k) => k !== kind) : [...d[side], kind] }));

  const row = (side: 'heroes' | 'foes', kind: KindId) => (
    <label key={kind} className={`setup-row${draft[side].includes(kind) ? ' is-on' : ''}`}>
      <input type="checkbox" checked={draft[side].includes(kind)} onChange={() => toggle(side, kind)} />
      <Icon kind={kind} />
      <span className="setup-text">
        <span className="setup-name">
          {UNIT_KINDS[kind].name}
          <span className="setup-hp"> {UNIT_KINDS[kind].hp} HP</span>
        </span>
        <span className="setup-note">{UNIT_KINDS[kind].note}</span>
      </span>
    </label>
  );

  const ready = draft.heroes.length > 0 && draft.foes.length > 0;
  return (
    <div className="fight-end fight-setup" role="dialog" aria-label="Test arena setup">
      <h2>Test arena</h2>
      <p className="setup-lead">A field of 37 hexes with no fog. Pick the ground and who fights.</p>
      <div className="setup-presets" role="radiogroup" aria-label="Ground">
        {BOARDS.map((b) => (
          <button key={b.id} type="button" role="radio" aria-checked={(draft.board ?? 'open') === b.id} className={(draft.board ?? 'open') === b.id ? 'is-on' : ''} onClick={() => setDraft((d) => ({ ...d, board: b.id }))}>
            {b.label}
          </button>
        ))}
      </div>
      <p className="setup-lead">{BOARDS.find((b) => b.id === (draft.board ?? 'open'))?.note}</p>
      <div className="setup-presets">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => setDraft({ heroes: [...p.config.heroes], foes: [...p.config.foes], board: p.config.board ?? 'open' })}>
            {p.label}
          </button>
        ))}
      </div>
      <h3>Heroes</h3>
      {HERO_KINDS.map((k) => row('heroes', k))}
      <h3>Creatures</h3>
      {FOE_KINDS.map((k) => row('foes', k))}
      <label className={`setup-row${auto ? ' is-on' : ''}`}>
        <input type="checkbox" checked={auto} onChange={() => setAuto((a) => !a)} />
        <span className="setup-text">
          <span className="setup-name">Automatic fight</span>
          <span className="setup-note">The heroes plan every round for themselves. Watch, step in, or take over.</span>
        </span>
      </label>
      <div className="setup-go">
        {canCancel && (
          <button type="button" onClick={onCancel}>
            Back to the fight
          </button>
        )}
        <button type="button" className="act-go" disabled={!ready} onClick={() => onStart(draft, auto)}>
          {ready ? 'Start fight' : 'Pick a hero and a creature'}
        </button>
      </div>
    </div>
  );
}
