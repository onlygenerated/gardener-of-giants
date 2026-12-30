import { useContext } from 'react';
import type { Attribute, CampJob, Person } from '../../econ/people';
import { RES, type ResId } from '../../econ/data';
import { Glyph, type GlyphId } from '../../ui/EconIcons';
import { SharedJobs, type Shared } from '../../ui/EconJobs';
import { aDay } from '../../econ/advisor';
import { days } from './Bits';
import { Friends } from './Friends';
import { RUN, buildRate, canStart, carriedKinds, startPart, stopLine, type RunEcon } from './giant';
import { partDef, type PartId } from './parts';
import { ROLES, giveRole, lineRate, roleBlock, roleById, speedOf, type Role, type RoleId } from './roles';
import { canPay, isHungry } from './rules';

// The three roles on the People page and the Giant page: how fast each works, what it is making and how long that takes.

const LOOK: Record<RoleId, { glyph: GlyphId; ask: string; does: string }> = {
  carver: { glyph: 'claws', ask: 'Who carves bone?', does: 'Makes fight parts' },
  weaver: { glyph: 'silk', ask: 'Who weaves silk?', does: 'Makes silk parts' },
  engineer: { glyph: 'tools', ask: 'Who is an Engineer?', does: 'Builds machines faster, and makes cranks' },
};
const ABOUT: Partial<Record<CampJob, string>> = {
  ranger: 'The giant: says where it will walk, further ahead with more Agility',
  trader: 'The giant: asks around for its weakness, faster with more Wits',
  crafter: 'The giant: studies its parts to counter what makes it special, faster with more Knack',
};
/** On someone's page, under each attribute: the jobs against the giant that it speeds up. */
const HELPS: Record<Attribute, string> = {
  strength: 'Bone carver (fight parts)',
  agility: 'Ranger (its way)',
  knack: 'Silk weaver (silk parts), Crafter (a counter)',
  wits: 'Engineer (machines), Trader (its weakness)',
};
const round = (n: number) => String(Math.round(n * 100) / 100);

export function RoleWork({ s, role, onChange }: { s: RunEcon; role: Role; onChange(next: RunEcon): void }) {
  const { way } = role;
  const rate = lineRate(s, way);
  const line = s.run.lines[way];
  const kinds = carriedKinds(s).filter((id) => partDef(id).way === way);
  const slowest = s.run.machines.filter((m) => m.left > 0).sort((a, b) => b.left - a.left)[0];
  if (isHungry(s)) return <p className="cs-soft">Too hungry to work.</p>;
  const choose = (id: PartId) => onChange(startPart(s, id));
  return (
    <div className="run-role">
      {way === 'machine' && (
        <small>
          Machines are built at {round(buildRate(s))}x{slowest ? `. All built in ${days(slowest.left / buildRate(s))}` : ''}
        </small>
      )}
      {rate > 0 && kinds.length > 0 && (
        <>
          <small>
            Speed: {aDay(rate)} parts a day
          </small>
          {line ? (
            <small>
              {line.paid ? `Next ${partDef(line.part).name.toLowerCase()} in ${days(Math.ceil((1 - line.worked) / rate - 1e-6))}` : `${partDef(line.part).name}: short of ${(Object.keys(RUN.make[way]) as ResId[]).map((r) => RES.find((x) => x.id === r)!.name.toLowerCase()).join(' or ')}`}
            </small>
          ) : (
            <small className="is-warn">{canPay(s, RUN.make[way]) ? 'Choose what to make' : 'Not enough in the stores to begin'}</small>
          )}
          <span className="run-make">
            {kinds.map((id) => (
              <button key={id} type="button" className="cs-plain" aria-pressed={line?.part === id} disabled={line?.part !== id && !canStart(s, id)} onClick={() => choose(id)}>
                {line?.part === id && <Glyph id="check" size={14} />}
                {partDef(id).name}
              </button>
            ))}
            {line && (
              <button type="button" className="cs-plain" onClick={() => onChange(stopLine(s, way))}>
                Stop
              </button>
            )}
          </span>
        </>
      )}
      {rate > 0 && !kinds.length && (way !== 'machine' || !s.run.machines.some((m) => m.left > 0)) && <small className="cs-soft">{way === 'machine' ? 'Nothing to build yet' : 'No part of this kind found yet'}</small>}
    </div>
  );
}

/** What the game's People page and hero page are told about the roles. None before the first zoom out. */
export function useRoles(s: RunEcon, hushed: boolean, onChange: (next: RunEcon) => void): Shared {
  const none = useContext(SharedJobs);
  const page = (who: Person) => <Friends s={s} who={who} hushed={hushed} />;
  if (hushed) return { ...none, page };
  return {
    page,
    jobs: ROLES.map((r) => ({
      id: r.id as string as Shared['jobs'][number]['id'],
      name: r.name,
      uses: r.uses,
      ...LOOK[r.id],
      brings: (who) => (r.way === 'machine' ? `Building speed +${round(who.attributes[r.uses] * RUN.buildMore)}, ${round(speedOf(who, r.way))} cranks a day` : `${round(speedOf(who, r.way))} parts a day`),
      work: () => <RoleWork s={s} role={r} onChange={onChange} />,
    })),
    about: (job) => ABOUT[job],
    helps: (a) => HELPS[a],
    block: (_, id, job) => (roleById(job) ? roleBlock(s, id) : null),
    move: (_, id, job) => giveRole(s, id, roleById(job)!.id),
  };
}
