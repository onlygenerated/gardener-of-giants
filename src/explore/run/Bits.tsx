import type { ReactNode } from 'react';
import { Glyph } from '../../ui/EconIcons';
import { HealthBar } from '../../ui/Stats';
import { needNow, type Foe } from './fight';
import { RUN, holdOf, partsOwned, spare, type RunEcon } from './giant';
import { Mark } from './Mark';
import { WAY_NAME, partDef, type PartId } from './parts';

// Small pieces the giant's page, the row and the end of a run share.

/** Its health, and the calm it takes to steer it away, which falls as it is hurt. */
export function GiantBars({ foe, health = foe.health, calm = foe.calm }: { foe: Foe; health?: number; calm?: number }) {
  const need = needNow(foe, health);
  return (
    <div className="run-bars">
      <HealthBar now={Math.max(0, health)} of={foe.most} />
      <span className="st-health run-calm" role="img" aria-label={`Calm: ${calm} of ${need}`}>
        <Glyph id="silk" />
        <span className="st-bar">
          <i style={{ width: `${Math.min(100, (calm / need) * 100)}%` }} />
        </span>
        <b>
          {calm}/{need} calm
        </b>
      </span>
    </div>
  );
}

export const days = (n: number) => {
  const whole = Math.max(1, Math.round(n));
  return `${whole} ${whole === 1 ? 'day' : 'days'}`;
};

export const PartRow = ({ s, id, children }: { s?: RunEcon; id: PartId; children?: ReactNode }) => (
  <div className={`cs-card cs-slot run-part is-${partDef(id).way}`}>
    <Mark id={id} size={36} />
    <span className="cs-slot-text">
      <span className="cs-line">
        <strong>{partDef(id).name}</strong>
        <span className="st-tag">{WAY_NAME[partDef(id).way]}</span>
        {s && partsOwned(s, id) > 0 && <b className="run-count">{partsOwned(s, id)}</b>}
      </span>
      <small>{partDef(id).does}</small>
      {s && partsOwned(s, id) > spare(s, id) && <small>{partsOwned(s, id) - spare(s, id)} carried</small>}
    </span>
    {children}
  </div>
);

export const carries = (s: RunEcon, id: string) => holdOf(s, id).filter((x): x is PartId => !!x);
export const natureText = (s: RunEcon, does: string) => (s.run.studied.length >= RUN.studies ? `Countered: "${does}" no longer holds` : does);
