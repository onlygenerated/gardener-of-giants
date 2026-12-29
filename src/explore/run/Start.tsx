import { useState } from 'react';
import { armorById } from '../../camp/items';
import { CAMP_JOB_USES, ATTRIBUTES, ATTRIBUTE_IDS, type Job, type Person } from '../../econ/people';
import { ECON } from '../../econ/data';
import { ArmorSheet, GearSheet } from '../../ui/EconHeroes';
import { Glyph, WEAPON_GLYPH, type GlyphId } from '../../ui/EconIcons';
import { CAMP_JOBS } from '../../ui/EconJobs';
import { Face, StatDots } from '../../ui/EconPeople';
import { Sheet } from './Camp';
import type { RunEcon } from './giant';
import { loadOf, movePerson, personOn } from './rules';
import { dressed, markGeared } from './send';

// The two things a run asks before anyone sets out: what each of the first three does, one after the other, and what
// someone carries and wears the first time they join the squad.

interface Props {
  s: RunEcon;
  who: Person;
  onChange(next: RunEcon): void;
}

export function JobAsk({ s, who, onChange, onLater }: Props & { onLater(): void }) {
  const left = s.jobless?.length ?? 0;
  const of = Math.max(left, 3);
  const row = (job: Job, glyph: GlyphId, name: string, does: string) => {
    const on = job === 'trip' ? undefined : personOn(s, job);
    return (
      <button key={String(job)} type="button" className="cs-card cs-slot" disabled={!!on} onClick={() => onChange(movePerson(s, who.id, job) as RunEcon)}>
        <Glyph id={glyph} size={20} />
        <span className="cs-slot-text">
          <strong>{name}</strong>
          <small>{on ? `${on.name} has this job` : does}</small>
        </span>
      </button>
    );
  };
  return (
    <Sheet title={`What will ${who.name} do?`} face={<Face who={who} size={44} />} onClose={onLater}>
      <p className="cs-soft">
        Job {of - left + 1} of {of}
      </p>
      <div className="run-attributes">
        {ATTRIBUTE_IDS.map((a) => (
          <span key={a}>
            <small>
              {ATTRIBUTES[a]} {who.attributes[a]}
            </small>
            <StatDots n={who.attributes[a]} of={ECON.attributeTop} label={ATTRIBUTES[a]} />
          </span>
        ))}
      </div>
      <div className="cs-pick">
        {row('trip', 'pack', 'Goes out', 'Walks the land and fights inside places')}
        {CAMP_JOBS.map((j) => row(j.id, j.glyph, j.name, `${j.does}. Uses ${ATTRIBUTES[CAMP_JOB_USES[j.id]]}`))}
      </div>
      <div className="cs-buttons">
        <button type="button" onClick={onLater}>
          Later
        </button>
      </div>
    </Sheet>
  );
}

export function GearAsk({ s, who, onChange }: Props) {
  const [slot, setSlot] = useState<'melee' | 'ranged' | 'armor' | null>(null);
  const kit = dressed(s, who.id);
  const load = loadOf(kit, who);
  const both = load.find((w) => w.hand === 'two');
  const armor = kit.armor[who.id];
  const done = () => onChange(markGeared(kit, who.id));
  const change = (next: unknown) => onChange(next as RunEcon);
  const row = (to: 'melee' | 'ranged' | 'armor', name: string, glyph: GlyphId | null, what: string) => (
    <button key={name} type="button" className="cs-card cs-slot" onClick={() => setSlot(to)}>
      <small className="cs-hand">{name}</small>
      <Glyph id={glyph ?? 'hand'} size={20} dashed={!glyph} />
      <span className="cs-slot-text">{what}</span>
      <Glyph id="next" className="is-soft" />
    </button>
  );
  const hand = (h: 'melee' | 'ranged') => {
    const w = load.find((x) => x.hand === h);
    return row(h, h === 'melee' ? 'Melee' : 'Ranged', w ? WEAPON_GLYPH[w.id] : null, w ? w.name : 'Nothing');
  };
  return (
    <>
      <Sheet title={`What does ${who.name} take?`} face={<Face who={who} size={44} />} onClose={done}>
        <p className="cs-soft">Tap one to change it.</p>
        <div className="cs-pick">
          {both ? row('melee', 'Both', WEAPON_GLYPH[both.id], both.name) : hand('melee')}
          {!both && hand('ranged')}
          {row('armor', 'Armor', armor ? 'armor' : null, armor ? armorById(armor).name : 'Field clothes')}
        </div>
        <div className="cs-buttons">
          <button type="button" className="cs-amber" onClick={done}>
            Done
          </button>
        </div>
      </Sheet>
      {(slot === 'melee' || slot === 'ranged') && <GearSheet s={kit} who={who} hand={slot} onChange={change} onClose={() => setSlot(null)} />}
      {slot === 'armor' && <ArmorSheet s={kit} who={who} onChange={change} onClose={() => setSlot(null)} />}
    </>
  );
}
