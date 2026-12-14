import { useState } from 'react';
import { sprites } from '../art/sprites';
import { FOE_KINDS, HERO_KINDS, UNIT_KINDS, type KindId } from '../fight/rules';
import { DEFAULT_ARENA, type ArenaConfig } from '../fight/testFight';

// The test arena's setup card: pick any heroes and any creatures, then start. Glow beetles come as a swarm of three.

const PRESETS: { label: string; config: ArenaConfig }[] = [
  { label: 'Boar and deer', config: DEFAULT_ARENA },
  { label: 'Beetle swarm', config: { heroes: ['hunter', 'brewer'], foes: ['glowBeetle'] } },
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
  onStart(config: ArenaConfig): void;
  onCancel(): void;
}

export function ArenaSetup({ config, canCancel, onStart, onCancel }: Props) {
  const [draft, setDraft] = useState<ArenaConfig>(config);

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
      <p className="setup-lead">An open field of 37 hexes with no fog. Pick who fights.</p>
      <div className="setup-presets">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => setDraft({ heroes: [...p.config.heroes], foes: [...p.config.foes] })}>
            {p.label}
          </button>
        ))}
      </div>
      <h3>Heroes</h3>
      {HERO_KINDS.map((k) => row('heroes', k))}
      <h3>Creatures</h3>
      {FOE_KINDS.map((k) => row('foes', k))}
      <div className="setup-go">
        {canCancel && (
          <button type="button" onClick={onCancel}>
            Back to the fight
          </button>
        )}
        <button type="button" className="act-go" disabled={!ready} onClick={() => onStart(draft)}>
          {ready ? 'Start fight' : 'Pick a hero and a creature'}
        </button>
      </div>
    </div>
  );
}
