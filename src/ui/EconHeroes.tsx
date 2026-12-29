import { useState, type ReactNode, useContext } from 'react';
import { useKept } from '../notes/scene';
import { armorById } from '../camp/items';
import { ECON } from '../econ/data';
import {
  armorBlock, atCamp, gearBlock, hasSkill, weaponBlock, isHungry, knowsIron, knowsWeapon, practiceOf, usedBy, canMake, canMakeGood, choicesFor, giverOf, personOn, spareArmor, forgeMakes, goodCost, healthNow, healthOf, learnSkill, loadOf, loadsOf, makeGood, canMakeTools, makeTools, makeWeapon, makerOf, pickStrongest, pickWeapon, setGoal, skillsFor, wear, type Econ,
} from '../econ/economy';
import { ARMOR, WEAPONS, attacksOf, type WeaponDef } from '../econ/gear';
import { ATTRIBUTES, ATTRIBUTE_IDS, BASICS, SKILL, START, skillDef, type Attribute, type GoodId, type Person } from '../econ/people';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { ENTRY_KINDS, FIELD_NOTES } from '../story/story';
import { BuildTabs, CostBars, Sheet, type CampView } from './EconCamp';
import { GOOD_GLYPH, Glyph, WEAPON_GLYPH, type GlyphId } from './EconIcons';
import { CAMP_JOBS, JobWork, SharedJobs } from './EconJobs';
import { Face, MoveSheet, StatDots, jobName } from './EconPeople';
import { HeroIcon } from './HeroIcon';
import { useMapView } from './MapView';
import { AttackTable, HealthBar, Lines, armorLines } from './Stats';

// The economy sandbox's screens about one person and gear: one person's page, the picker for what they carry, crafting,
// the creatures in the journal, and the menu. Armor and creatures are the campaign's own, and count in a
// fight (src/econ/inside.ts).

type Slot = 'melee' | 'ranged' | 'armor';

/** Every attribute once, with everything it is good for. */
const GOOD_FOR: Record<Attribute, string> = {
  strength: `Health. Keeping stone and iron. Guarding quarries and thickets. Making armor. From ${ECON.strongAt}, hits 1 harder`,
  agility: `Keeping fiber. Exploring quarries and thickets. Ranging. From ${ECON.keenAt}, sees 1 hex farther`,
  knack: `Keeping wood and giant parts. Crafting. From ${ECON.deftAt}, stronger salves and bombs`,
  wits: 'Keeping food. Trading. Sizing up places',
};
/** What teaches it out with the squad. */
const TAUGHT_BY: Record<Attribute, string> = { strength: 'fighting up close', agility: 'shooting', knack: 'using salves, bombs and torches', wits: 'leading the squad' };

interface Props {
  s: Econ;
  onChange(next: Econ): void;
}

// ---- 6. One person ----

export function HeroScreen({ s, who, onChange }: Props & { who: Person }) {
  const shared = useContext(SharedJobs);
  const [slot, setSlot] = useKept<Slot | null>('hero.slot', null);
  const [moving, setMoving] = useKept('hero.moving', false);
  const load = loadOf(s, who);
  const both = load.find((w) => w.hand === 'two');
  const armor = s.armor[who.id];
  const row = (to: Slot, name: string, glyph: GlyphId | null, what: string) => (
    <button key={name} type="button" className={`cs-card cs-slot${glyph ? '' : ' is-locked'}`} onClick={() => setSlot(to)}>
      <small className="cs-hand">{name}</small>
      <Glyph id={glyph ?? 'hand'} size={20} dashed={!glyph} />
      <span className="cs-slot-text">{what}</span>
      <Glyph id="next" className="is-soft" />
    </button>
  );
  const hand = (h: 'melee' | 'ranged') => {
    const w = load.find((x) => x.hand === h);
    return row(h, h === 'melee' ? 'Melee' : 'Ranged', w ? WEAPON_GLYPH[w.id] : null, w ? w.name : both ? `Both hands hold the ${both.name.toLowerCase()}` : 'Nothing');
  };
  return (
    <>
      <div className="cs-slot-line cs-hero">
        <Face who={who} size={56} />
        <HealthBar now={healthNow(s, who)} of={healthOf(s, who)} />
      </div>
      {ATTRIBUTE_IDS.filter((a) => skillsFor(who).some((k) => k.attribute === a)).map((a) => (
        <div key={a} className="cs-card is-open">
          <strong className="cs-ready">
            {ATTRIBUTES[a]} {who.attributes[a]}: choose a skill
          </strong>
          <div className="cs-pick">
            {skillsFor(who)
              .filter((k) => k.attribute === a)
              .map((k) => (
                <button key={k.id} type="button" className="cs-card cs-gear" onClick={() => onChange(learnSkill(s, who.id, k.id))}>
                  <strong>{k.name}</strong>
                  <span className="cs-words">{k.does}</span>
                </button>
              ))}
          </div>
        </div>
      ))}
      <h3>Job</h3>
      <button type="button" className="cs-card cs-slot" onClick={() => setMoving(true)}>
        <span className="cs-slot-text">
          <strong>{who.id === s.lead ? 'Leads the squad' : jobName(s, who, shared)}</strong>
        </span>
        <small className="cs-soft">Change</small>
        <Glyph id="next" className="is-soft" />
      </button>
      <h3>{who.job === 'trip' ? 'Carries' : 'Would carry'}</h3>
      {both ? row('melee', 'Both', WEAPON_GLYPH[both.id], both.name) : hand('melee')}
      {hand('ranged')}
      {row('armor', 'Armor', armor ? 'armor' : null, armor ? armorById(armor).name : 'Field clothes')}
      {gearBlock(s, who.id) && <p className="cs-soft">{gearBlock(s, who.id)}</p>}
      <h3>Attributes</h3>
      <div className="cs-card cs-attributes">
        {ATTRIBUTE_IDS.map((a) => {
          const used = usedBy(s, who).includes(a);
          const practice = practiceOf(who, a);
          return (
            <div key={a}>
              <span>{ATTRIBUTES[a]}</span>
              <b>{who.attributes[a]}</b>
              <StatDots n={who.attributes[a]} of={ECON.attributeTop} label={ATTRIBUTES[a]} />
              <small>{GOOD_FOR[a]}</small>
              {practice && (used || practice.days > 0) && (
                <span className="cs-practice">
                  <span className="st-bar" role="img" aria-label={`${ATTRIBUTES[a]} training`}>
                    <i style={{ width: `${(practice.days / practice.of) * 100}%` }} />
                  </span>
                  <small>{Math.floor(practice.days * 2) / 2}/{practice.of} days{used && !isHungry(s) ? '' : ', paused'}</small>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <h3>Skills</h3>
      {who.skills.map(skillDef).map((k) => (
        <div key={k.id} className="cs-card cs-slot">
          <span className="cs-slot-text">
            <strong>{k.name}</strong>
            <small>{k.does}</small>
          </span>
          <small className="cs-soft">{ATTRIBUTES[k.attribute]}</small>
        </div>
      ))}
      {!who.skills.length && <p className="cs-soft">None yet. {who.name} can learn one with {START.skillAt} in an attribute.</p>}
      {moving && <MoveSheet s={s} who={who} onChange={onChange} onClose={() => setMoving(false)} />}
      {slot === 'armor' && <ArmorSheet s={s} who={who} onChange={onChange} onClose={() => setSlot(null)} />}
      {slot && slot !== 'armor' && <GearSheet s={s} who={who} hand={slot} onChange={onChange} onClose={() => setSlot(null)} />}
    </>
  );
}

// ---- 7. Gear picker ----

const Pick = ({ on, missing, disabled, onPick, children }: { on: boolean; missing?: boolean; disabled: boolean; onPick(): void; children: ReactNode }) => (
  <button type="button" className={`cs-card cs-gear${on ? ' is-open' : ''}${missing ? ' is-locked' : ''}`} aria-pressed={on} disabled={disabled} onClick={onPick}>
    {children}
  </button>
);

const Done = ({ onClose, children }: { onClose(): void; children?: ReactNode }) => (
  <div className="cs-buttons">
    {children}
    <button type="button" className="cs-amber" onClick={onClose}>
      Done
    </button>
  </div>
);

export function GearSheet({ s, who, hand, onChange, onClose }: Props & { who: Person; hand: 'melee' | 'ranged'; onClose(): void }) {
  const load = loadOf(s, who);
  /** Why nothing here can be changed. */
  const fixed = gearBlock(s, who.id);
  const holds = (w: WeaponDef) => loadsOf(s).find((x) => x.who.id !== who.id && x.load.some((y) => y.id === w.id))?.who;
  const card = (w: WeaponDef) => {
    const owned = s.weapons.includes(w.id);
    const on = load.some((x) => x.id === w.id);
    const other = holds(w);
    const where = owned ? '' : w.forge ? (forgeMakes(s, w) ? ' Make it at the forge.' : ` Needs forge level ${w.forge}.`) : '';
    const block = owned && !on ? weaponBlock(s, who.id, w.id) : null;
    return (
      <Pick key={w.id} on={on} missing={!owned} disabled={!owned || !!weaponBlock(s, who.id, w.id)} onPick={() => onChange(pickWeapon(s, who.id, w.id))}>
        <span className="cs-line">
          <Glyph id={WEAPON_GLYPH[w.id]} size={20} />
          <strong>{w.name}</strong>
          <span className="cs-gap" />
          <Glyph id={on ? 'check' : owned ? 'hand' : w.forge ? 'anvil' : 'giant'} size={18} className={on ? 'is-good' : 'is-soft'} />
        </span>
        <span className="cs-facts">
          <span>
            <Glyph id="hand" />
            {w.hand === 'two' && <Glyph id="hand" />} <small>{w.hand === 'two' ? '2 hands' : '1 hand'}</small>
          </span>
        </span>
        <span className="cs-words">
          {w.does}
          {where}
        </span>
        <WeaponStats w={w} />
        {block && block !== fixed ? <small className="is-warn">{block}</small> : other && <small>{other.name} carries it now.</small>}
      </Pick>
    );
  };
  const choices = choicesFor(s, hand).filter((w) => knowsWeapon(s, w));
  return (
    <Sheet title={`${hand === 'melee' ? 'Melee' : 'Ranged'} for ${who.name}`} onClose={onClose}>
      {fixed && <p className="cs-soft">{fixed}</p>}
      <div className="cs-pick">{choices.map(card)}</div>
      <Done onClose={onClose}>
        {s.picks[who.id] && (
          <button type="button" disabled={!!fixed} onClick={() => onChange(pickStrongest(s, who.id))}>
            Take the strongest
          </button>
        )}
      </Done>
    </Sheet>
  );
}

/** What a weapon does, and what a shield takes off every hit. */
const WeaponStats = ({ w }: { w: WeaponDef }) => (
  <>
    <AttackTable actions={attacksOf(w)} />
    {w.armor && <Lines lines={[{ glyph: 'shield', name: 'Armor', value: `+${w.armor}` }]} />}
  </>
);

export function ArmorSheet({ s, who, onChange, onClose }: Props & { who: Person; onClose(): void }) {
  const fixed = gearBlock(s, who.id);
  return (
    <Sheet title={`Armor for ${who.name}`} onClose={onClose}>
      {fixed && <p className="cs-soft">{fixed}</p>}
      <div className="cs-pick">
        {[null, ...ARMOR].map((made) => {
          const id = made && made.id;
          const a = armorById(id);
          const on = (s.armor[who.id] ?? null) === id;
          const missing = !!id && !s.armors[id];
          const other = id && !missing && giverOf(s, who.id, id);
          const block = !on && !missing ? armorBlock(s, who.id, id) : null;
          return (
            <Pick key={a.id} on={on} missing={missing} disabled={missing || !!armorBlock(s, who.id, id)} onPick={() => onChange(wear(s, who.id, id))}>
              <span className="cs-line">
                <Glyph id="armor" size={20} dashed={!id} />
                <strong>{a.name}</strong>
                <span className="cs-gap" />
                {on && <Glyph id="check" size={18} className="is-good" />}
              </span>
              <span className="cs-words">{a.note}</span>
              <Lines lines={armorLines(a)} />
              {id && !missing && !on && !other && <small>{spareArmor(s, id)} to spare</small>}
              {block && block !== fixed ? <small className="is-warn">{block}</small> : other && <small>{other.name} wears it now.</small>}
              {missing && <small>An Armorer with Strength {made!.strength} makes it.</small>}
            </Pick>
          );
        })}
      </div>
      <Done onClose={onClose} />
    </Sheet>
  );
}

// ---- 9. Crafting ----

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
  const open = WEAPONS.filter((w) => w.forge && knowsWeapon(s, w) && !s.weapons.includes(w.id) && (w.forge <= s.built.forge + 1 || w.id === s.goal)).sort((a, b) => Number(b.id === s.goal) - Number(a.id === s.goal));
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
      <MadeByHand maker={maker} />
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

// ---- 12. Creatures ----

export const JournalTabs = ({ on, onView }: { on: 'days' | 'creatures' | 'places'; onView(v: CampView): void }) => (
  <div className="cs-seg">
    <button type="button" aria-pressed={on === 'days'} onClick={() => onView('days')}>
      Days
    </button>
    <button type="button" aria-pressed={on === 'creatures'} onClick={() => onView('creatures')}>
      Creatures
    </button>
    <button type="button" aria-pressed={on === 'places'} onClick={() => onView('places')}>
      Places
    </button>
  </div>
);

/** Where a creature lives, for those the campaign's notes place somewhere else. */
const LIVES: Partial<Record<KindId, string>> = {
  boar: 'Gardens, orchards and quiet ground near camp',
  deer: 'Gardens, orchards and along streams',
  mossBoar: 'Inside giants, and in wild places far out',
  vineSnake: 'Hanging vines, by water and in thickets',
  puffcap: 'Damp ground and old stone, and inside giants',
  glowBeetle: 'Rotten wood, and wild places far out',
  mossLynx: 'Deep moss',
  orchid: 'At the heart of a giant',
};

export function CreaturesScreen({ s, onView }: { s: Econ; onView(v: CampView): void }) {
  const [page, setPage] = useKept<KindId | null>('creatures.page', null);
  return (
    <>
      <JournalTabs on="creatures" onView={onView} />
      <p className="cs-soft">
        {s.creatures.length} of {ENTRY_KINDS.length} seen. {s.creatures.length ? 'Tap one to read its page.' : 'They turn up in the places you enter.'}
      </p>
      <div className="cs-creatures">
        {ENTRY_KINDS.map((k) =>
          s.creatures.includes(k) ? (
            <button key={k} type="button" className="cs-card" onClick={() => setPage(k)}>
              <HeroIcon kind={k} />
              {UNIT_KINDS[k].name}
            </button>
          ) : (
            <span key={k} className="cs-card is-locked" role="img" aria-label="Not seen yet">
              ?
            </span>
          ),
        )}
      </div>
      {page && (
        <Sheet title={UNIT_KINDS[page].name} face={<HeroIcon kind={page} />} sub={LIVES[page] ?? FIELD_NOTES[page].where} onClose={() => setPage(null)}>
          <p className="cs-quote">{FIELD_NOTES[page].note}</p>
          <Lines
            lines={[
              { glyph: 'heart', name: 'Health', value: UNIT_KINDS[page].hp },
              { glyph: 'shield', name: 'Armor', value: UNIT_KINDS[page].armor ?? 0 },
            ]}
          />
          <p className="cs-words">{UNIT_KINDS[page].note}</p>
          <Done onClose={() => setPage(null)} />
        </Sheet>
      )}
    </>
  );
}

// ---- 13. Menu ----

/** The head of the things anyone can make on the spot, and who does it best. */
export function MadeByHand({ maker }: { maker: Person }) {
  const thrifty = hasSkill(maker, 'thrifty');
  return (
    <>
      <h3 className="cs-line">
        {thrifty && <Face who={maker} size={24} />} Made by hand
      </h3>
      <p className="cs-soft">
        {thrifty
          ? `Anyone can make these. ${maker.name} is best at it: Thrifty, so they use ${SKILL.thrifty} less material.`
          : `Anyone can make these, and nobody is best at it yet. A Thrifty maker would use ${SKILL.thrifty} less material.`}
      </p>
    </>
  );
}

/** What an outpost's crew makes of a place's yield. */
export const OUTPOST_BOOST = 1 + (ECON.keeperMost - 1) * ECON.crewShare;

const HOW = [
  'Camp gets what the squad carries out of a place: pick up what lies about, and take what creatures leave behind. Whatever you miss stays there, and you can go back for it.',
  'A cleared place gives its daily yield by itself. A Keeper there adds a bonus: Strength helps with stone, Agility with fiber, Knack with wood and giant parts, Wits with food.',
  'The Keeper of a quarry or a thicket works, explores and guards at once, and is best at the focus you pick: Agility helps with exploring, Strength with guarding. Some quarries have more below, and some thickets hide a great tree. What lives there comes out and overruns the place if nobody holds it off. When a new level is found, work goes on, and clearing that level makes the place yield more. Creatures keep building up meanwhile. If they overrun the place, all work there stops until the squad clears its deepest level again.',
  'A mine or a great tree has up to three levels, with stairs between them. The squad goes in and out through the entrance of the first. Walk out takes it back through every level, and each step is a turn.',
  `Work at a holding or at camp trains the attribute it uses, up to ${ECON.attributeTop}. A day out with the squad trains as much as a day of work: ${ATTRIBUTE_IDS.map((a) => `${ATTRIBUTES[a]} by ${TAUGHT_BY[a]}`).join(', ')}. A hungry camp learns nothing.`,
  `With ${START.skillAt} in an attribute, someone picks one of its two skills, for good.`,
  `An outpost heals the squad fully on arrival. Its crew gives ${OUTPOST_BOOST}x yield at the ${ECON.outpostCrew} nearest places without a Keeper, and less for food at your garden.`,
  `Four people can work at camp, one at each job. The Crafter makes salves, bombs and torches, and stronger things with more Knack. The Armorer makes armor and keeps the tools whole. The Ranger slows infestations everywhere and brings a little food or fiber each day. The Trader gets visitors in more often and trades better.`,
  'Everyone eats from camp\'s one store of food, wherever they are.',
  'On People, hold a face to drag someone onto the squad, a holding, a camp job or Free, or tap a spot\'s name to choose. A filled spot swaps the two. Whoever stands first in the squad leads.',
  'Every place is walked and fought through turn by turn. Most places near camp are easy. Giants are dangerous, so get better weapons and armor first. Anyone can use any weapon.',
  `Every turn inside counts, ${ECON.turnsPerDay} to a day. You can walk out any time with what you carry and come back later. What someone carries is lost if they fall.`,
  'A giant is yours once the creature at its heart falls and the squad is out again. Any other place is yours once nothing in it is left alive. The first giant of each kind also holds a find.',
  'Anyone in the squad can use what is in the bag. Salves heal, burr bombs slow creatures down, and torches burn vines away. A whetstone is used from the bag inside a place, and everyone hits harder until the squad is out.',
  'Wounds last until the squad is back at camp or at an outpost.',
  'Pinch, or hold ctrl and scroll, to zoom.',
];

const SAVES = {
  yes: 'Your game saves by itself in this browser, at camp, on the way and inside places. There is one game at a time.',
  no: 'This page cannot keep your game. It ends when the page closes.',
  sandbox: 'This is a sandbox, so nothing is saved. It ends when the page reloads.',
};

/** The player's menu. What is only for testing comes in as children. */
export function EconMenu({ saves, onNew, children }: { saves: keyof typeof SAVES; onNew(): void; children?: ReactNode }) {
  const { tilted, toggle } = useMapView();
  const [sure, setSure] = useState(false);
  return (
    <div className="cs-menu">
      <h2>Menu</h2>
      <h3>Camera</h3>
      <div className="cs-seg">
        <button type="button" aria-pressed={tilted} onClick={() => !tilted && toggle()}>
          Tilted
        </button>
        <button type="button" aria-pressed={!tilted} onClick={() => tilted && toggle()}>
          From above
        </button>
      </div>
      <p className="cs-soft">{SAVES[saves]}</p>
      <details>
        <summary>How camp works</summary>
        {HOW.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </details>
      <button
        type="button"
        className="cs-new"
        onClick={(e) => {
          // The first tap only asks, so the menu stays open.
          if (sure) return onNew();
          e.stopPropagation();
          setSure(true);
        }}
      >
        {sure ? 'This game will be gone. Start over?' : 'New game'}
      </button>
      {children}
    </div>
  );
}
