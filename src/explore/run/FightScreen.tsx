import { useMemo, useState } from 'react';
import { BoardScreen } from '../giant-fights/BoardScreen';
import { machineHealth, nameIn } from '../giant-fights/fight';
import { GiantBars } from './Bits';
import { Figure } from './Figure';
import { boardOf, finishTry, keepBoard } from './battle';
import { foeOf, natureOf, type RunEcon } from './giant';

// Facing the giant, at an outpost or at camp: the board (../giant-fights/BoardScreen.tsx) with the player's own people,
// parts and machines, and how the try went once the team has stepped back. The rules are in battle.ts.

interface After {
  harm: number;
  calm: number;
  fell: string[];
  broke: string[];
  empty: boolean;
}

export function FightScreen({ s, onChange, onClose }: { s: RunEcon; onChange(next: RunEcon): void; onClose(): void }) {
  const f = useMemo(() => boardOf(s), [s]);
  /** How the try went, once the team has stepped back. */
  const [after, setAfter] = useState<After | null>(null);
  const { name } = natureOf(s);

  const end = () => {
    const next = finishTry(keepBoard(f));
    onChange(next);
    if (!f.made) return onClose();
    if (next.run.over) return;
    const t = next.run.tries.at(-1)!;
    setAfter({ harm: t.harm, calm: t.calm, fell: f.fell, broke: f.machines.filter((k) => machineHealth(f, k) <= 0).map((k) => nameIn(f, k)), empty: !Object.keys(f.at).length });
  };

  if (after) {
    return (
      <section className="cs run-fight" role="dialog" aria-label="The team steps back">
        <div className="cs-page">
          <div className="cs-body run-after">
            <div className="run-stage">
              <Figure kind={s.run.kind} unit={56} pose={{ walking: true }} />
            </div>
            <h2>{after.empty ? 'Nobody came back' : 'The team steps back'}</h2>
            <GiantBars foe={foeOf(s)} />
            <p>
              This try did {after.harm} harm and {after.calm} calm. {name} walks on.
            </p>
            {after.fell.length > 0 && <p className="is-bad">{after.fell.join(' and ')} fell.</p>}
            {after.broke.length > 0 && <p className="is-bad">Broken for good: {after.broke.join(', ')}.</p>}
          </div>
          <div className="cs-foot cs-buttons">
            <button type="button" className="cs-amber" onClick={() => (setAfter(null), onClose())}>
              Back to the map
            </button>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="cs gf run-fight" role="dialog" aria-label={`Facing ${name}`}>
      <div className="gf-main">
        <BoardScreen f={f} onChange={(next) => onChange(keepBoard(next))} onOver={end} onLeave={f.camp ? undefined : end} />
      </div>
    </section>
  );
}
