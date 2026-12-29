// The game's crafting screen (src/ui/EconHeroes.tsx), with the weapons this map has.
import { ECON } from '../../econ/data';
import { atCamp,knowsIron,knowsWeapon,canMake,canMakeGood,personOn,forgeMakes,goodCost,loadsOf,makeGood,canMakeTools,makeTools,makeWeapon,makerOf,setGoal,type Econ } from '../../econ/economy';
import { type WeaponDef,attacksOf } from '../../econ/gear';
import { BASICS,type GoodId } from '../../econ/people';
import { BuildTabs,CostBars,type CampView } from './Camp';
import { GOOD_GLYPH,Glyph,WEAPON_GLYPH,type GlyphId } from '../../ui/EconIcons';
import { CAMP_JOBS,JobWork } from '../../ui/EconJobs';
import { Face } from '../../ui/EconPeople';
import { AttackTable,Lines } from '../../ui/Stats';
import { weaponsHere } from './weapons';

interface Props {
  s: Econ;
  onChange(next: Econ): void;
}

const WeaponStats = ({ w }: { w: WeaponDef }) => (
  <>
    <AttackTable actions={attacksOf(w)} />
    {w.armor && <Lines lines={[{ glyph: 'shield', name: 'Armor', value: `+${w.armor}` }]} />}
  </>
);

const GOOD_LOOK: Record<GoodId, GlyphId> = { salve: 'heart', bomb: 'burr', torch: 'flame', strongSalve: 'heart', bigBomb: 'burr', whetstone: 'claws' };

export function CraftScreen({ s, onView, onChange }: Props & { onView(v: CampView): void }) {
  const maker = makerOf(s);
  const card = (w: WeaponDef) => {
    const ready = forgeMakes(s, w);
    const goal = s.goal === w.id;
    return (
      <div key={w.id} className={`cs-card cs-build${goal ? ' is-open' : ready ? '' : ' is-locked'}`}>
        <div className="cs-line">
          <Glyph id={WEAPON_GLYPH[w.id]} size={20} />
          <strong>{w.name}</strong>
          <button type="button" className={`cs-tag${goal ? ' is-on' : ''}`} aria-pressed={goal} aria-label={`${w.name} as your goal`} onClick={() => onChange(setGoal(s, w.id))}>
            Goal
          </button>
        </div>
        <div className="cs-line">
          <span className="cs-does">{w.does}</span>
          <button type="button" className="cs-go" disabled={!canMake(s, w)} aria-label={`Make the ${w.name.toLowerCase()}`} onClick={() => onChange(makeWeapon(s, w.id))}>
            Make
          </button>
        </div>
        <WeaponStats w={w} />
        <CostBars s={s} cost={w.cost!} />
        {!ready && <p className="cs-soft">Needs forge level {w.forge}</p>}
      </div>
    );
  };
  const iron = knowsIron(s);
  const open = weaponsHere(s.seed).filter((w) => w.forge && knowsWeapon(s, w) && !s.weapons.includes(w.id) && (w.forge <= s.built.forge + 1 || w.id === s.goal)).sort((a, b) => Number(b.id === s.goal) - Number(a.id === s.goal));
  return (
    <>
      <BuildTabs on="craft" onView={onView} />
      {!atCamp(s) && <p className="cs-soft">Go to camp to make anything.</p>}
      {(open.length > 0 || (iron && !s.ironTools)) && <h3>The forge</h3>}
      {iron && !s.ironTools && (
        <div className={`cs-card cs-build${s.built.forge >= ECON.ironTools.forge ? '' : ' is-locked'}`}>
          <div className="cs-line">
            <Glyph id="tools" size={20} />
            <span className="cs-slot-text">
              <strong>Iron tools</strong>
              <small className="cs-gives">Wear a day: {ECON.wearPerDay}% → {ECON.wearPerDay * ECON.ironTools.wear}%</small>
            </span>
            <button type="button" className="cs-go" disabled={!canMakeTools(s)} aria-label="Make iron tools" onClick={() => onChange(makeTools(s))}>
              Make
            </button>
          </div>
          <CostBars s={s} cost={ECON.ironTools.cost} />
          {s.built.forge < ECON.ironTools.forge && <p className="cs-soft">Needs forge level {ECON.ironTools.forge}</p>}
        </div>
      )}
      {open.map(card)}
      <h3 className="cs-line">
        <Face who={maker} size={24} /> {maker.name} makes
      </h3>
      {BASICS.map((g) => (
        <div key={g.id} className="cs-card cs-build">
          <div className="cs-line">
            <Glyph id={GOOD_GLYPH[g.id]} size={20} />
            <span className="cs-slot-text">
              <strong>{g.name}</strong>
              <small className="cs-gives">
                <Glyph id={GOOD_LOOK[g.id]} size={14} /> {g.does} · {s.goods[g.id]} at camp
              </small>
            </span>
            <button type="button" className="cs-go" disabled={!canMakeGood(s, g.id)} aria-label={`Make a ${g.name.toLowerCase()}`} onClick={() => onChange(makeGood(s, g.id))}>
              Make
            </button>
          </div>
          <CostBars s={s} cost={goodCost(g.id, maker)} />
        </div>
      ))}
      <h3>Made at camp, day by day</h3>
      {CAMP_JOBS.filter((j) => j.id === 'crafter' || j.id === 'armorer').map((j) => {
        const on = personOn(s, j.id);
        return (
          <div key={j.id} className={`cs-card cs-slot cs-holding${on ? '' : ' is-locked'}`}>
            {on ? <Face who={on} size={24} /> : <Glyph id={j.glyph} size={20} />}
            <span className="cs-slot-text">
              <strong>{j.name}</strong>
              <small>{on ? on.name : j.does}</small>
            </span>
            {on ? <JobWork s={s} job={j.id} who={on} onChange={onChange} /> : <button type="button" className="cs-plain" onClick={() => onView('people')}>Choose who</button>}
          </div>
        );
      })}
      <h3>The squad carries</h3>
      <div className="cs-card">
        {loadsOf(s).flatMap(({ who, load }) =>
          load.map((w) => (
            <div key={w.id} className="cs-line">
              <Glyph id={WEAPON_GLYPH[w.id]} size={18} />
              <span className="cs-name">{w.name}</span>
              <span className="cs-gap" />
              <small>{who.name}</small>
            </div>
          )),
        )}
      </div>
    </>
  );
}
