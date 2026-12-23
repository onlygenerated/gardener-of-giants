import { useState, type ReactNode } from 'react';
import { ARMORS, armorById } from '../camp/items';
import { XP, pathFor } from '../camp/levels';
import { ECON } from '../econ/data';
import {
  atCamp, canGrow, canMake, canMakeGood, choicesFor, forgeMakes, growthOf, healthNow, healthOf, levelUp, loadOf, loadsOf, makeGood, makeWeapon, makerOf, pickStrongest, pickWeapon, setGoal, strengthOf, wear, type Econ,
} from '../econ/economy';
import { WEAPONS, fightLines, type WeaponDef } from '../econ/gear';
import { GOODS, TRAITS, type GoodId, type Person } from '../econ/people';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { ENTRY_KINDS, FIELD_NOTES } from '../story/story';
import { BuildTabs, CostBars, Sheet, type CampView } from './EconCamp';
import { GOOD_GLYPH, Glyph, WEAPON_GLYPH, type GlyphId } from './EconIcons';
import { Face, StatDots } from './EconPeople';
import { HeroIcon } from './HeroIcon';
import { useMapView } from './MapView';

// The economy sandbox's screens about heroes and gear: one person's page, the picker for what they carry, crafting,
// the creatures in the journal, and the menu. Levels, armor and creatures are the campaign's own, and count in a
// fight (src/econ/inside.ts). Traits are shown but change nothing yet.

/** Strength as the same diamonds the entrance cards use. */
export const Power = ({ n }: { n: number }) => (
  <span className="econ-pips" role="img" aria-label={`Strength ${n}`}>
    {Array.from({ length: n }, (_, i) => (
      <i key={i} className="is-you" />
    ))}
  </span>
);

const HEROES = { hunter: { name: 'Hunter', role: 'Melee' }, brewer: { name: 'Brewer', role: 'Expert' }, spotter: { name: 'Spotter', role: 'Ranged' } };
/** What each path adds at level 2, as pictures with a few words. */
const PATH_ADDS: Record<string, { glyph: GlyphId; add: string; what: string }[]> = {
  tracker: [{ glyph: 'heart', add: '+2', what: 'health' }, { glyph: 'target', add: '+1', what: 'on a marked foe' }],
  salvemaker: [{ glyph: 'jar', add: '+2', what: 'healed by a salve' }, { glyph: 'pack', add: '+1', what: 'thing in the bag' }],
  lookout: [{ glyph: 'eye', add: '+2', what: 'sight' }, { glyph: 'bow', add: '+1', what: 'on every shot' }],
};
const EYE_WORDS = ['', 'Rough', 'Fair', 'Sharp'];

type Slot = 'melee' | 'ranged' | 'armor';

interface Props {
  s: Econ;
  onChange(next: Econ): void;
}

// ---- 6. Hero ----

export function HeroScreen({ s, who, onChange }: Props & { who: Person }) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const grown = growthOf(s, who.id);
  const path = who.hero && pathFor(who.hero);
  const load = loadOf(s, who);
  const both = load.find((w) => w.hand === 'two');
  const armor = s.armor[who.id];
  const stat = (name: string, n: number, of: number) => (
    <span key={name}>
      {name}
      <StatDots n={n} of={of} label={name} />
    </span>
  );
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
        <span className="cs-slot-text">
          <span className="cs-line">
            <b>Level {grown.level}</b>
            <span className="cs-gives">
              <Glyph id="heart" className="is-bad" /> <b>{healthNow(s, who) < healthOf(s, who) ? `${healthNow(s, who)} of ${healthOf(s, who)}` : healthOf(s, who)} health</b>
            </span>
            <small>{grown.path ? path!.name : who.hero ? HEROES[who.hero].role : 'Guest'}</small>
          </span>
          {who.hero && grown.level < XP.maxLevel && (
            <span className="cs-line">
              <span className="cs-xp" role="img" aria-label={`${Math.min(grown.xp, XP.level2)} of ${XP.level2} experience`}>
                <i style={{ width: `${Math.min(100, (grown.xp / XP.level2) * 100)}%` }} />
              </span>
              <small>
                {Math.min(grown.xp, XP.level2)}/{XP.level2} experience
              </small>
            </span>
          )}
        </span>
      </div>
      {path && canGrow(s, who) && (
        <div className="cs-card is-open">
          <strong className="cs-ready">Ready for level {grown.level + 1}</strong>
          <span className="cs-facts">
            {PATH_ADDS[path.id].map((x) => (
              <span key={x.what}>
                <Glyph id={x.glyph} size={18} /> <b className="is-good">{x.add}</b> {x.what}
              </span>
            ))}
          </span>
          <div className="cs-buttons">
            <button type="button" className="cs-amber" disabled={!atCamp(s)} onClick={() => onChange(levelUp(s, who.id))}>
              <Glyph id="star" size={18} /> Level up as the {path.name}
            </button>
          </div>
        </div>
      )}
      <h3>In a fight</h3>
      <div className="cs-stats">{['Strength', 'Agility', 'Toughness'].map((name, i) => stat(name, who.fight[i], 5))}</div>
      <p className="cs-line cs-eye">
        <Glyph id="shield" size={18} />
        <span>
          <b>{TRAITS[who.trait].name}:</b> {TRAITS[who.trait].does}
        </span>
      </p>
      <h3>At camp</h3>
      <div className="cs-stats">
        {stat('Knack', who.knack, 3)}
        {stat('Wits', who.wits, 3)}
        {stat('Charm', who.charm, 3)}
      </div>
      <p className="cs-line cs-eye">
        <Glyph id="eye" size={18} />
        Sizing up places
        <span className="cs-gap" />
        <StatDots n={who.wits} label="Sizing up places" />
        <small className="is-warn">{EYE_WORDS[who.wits]}</small>
      </p>
      <h3>{who.job === 'trip' ? 'Carries' : 'Would carry'}</h3>
      {both ? row('melee', 'Both', WEAPON_GLYPH[both.id], both.name) : hand('melee')}
      {hand('ranged')}
      {row('armor', 'Armor', armor ? 'armor' : null, armor ? armorById(armor).name : 'Field clothes')}
      {!atCamp(s) && <p className="cs-soft">Gear can be changed at camp.</p>}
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

function GearSheet({ s, who, hand, onChange, onClose }: Props & { who: Person; hand: 'melee' | 'ranged'; onClose(): void }) {
  const load = loadOf(s, who);
  const holds = (w: WeaponDef) => loadsOf(s).find((x) => x.who.id !== who.id && x.load.some((y) => y.id === w.id))?.who;
  const card = (w: WeaponDef) => {
    const owned = s.weapons.includes(w.id);
    const on = load.some((x) => x.id === w.id);
    const other = holds(w);
    const where = owned ? '' : w.forge ? (forgeMakes(s, w) ? ' Make it at the forge.' : ` Needs forge level ${w.forge}.`) : '';
    return (
      <Pick key={w.id} on={on} missing={!owned} disabled={!owned || !atCamp(s)} onPick={() => onChange(pickWeapon(s, who.id, w.id))}>
        <span className="cs-line">
          <Glyph id={WEAPON_GLYPH[w.id]} size={20} />
          <strong>{w.name}</strong>
          <span className="cs-gap" />
          <Glyph id={on ? 'check' : owned ? 'hand' : w.forge ? 'anvil' : 'giant'} size={18} className={on ? 'is-good' : 'is-soft'} />
        </span>
        <span className="cs-facts">
          <span>
            <small>Reach</small> <StatDots n={w.reach} label="Reach" />
          </span>
          <span>
            <Glyph id="hand" />
            {w.hand === 'two' && <Glyph id="hand" />} <small>{w.hand === 'two' ? '2 hands' : '1 hand'}</small>
          </span>
          <Power n={w.power} />
        </span>
        <span className="cs-words">
          {w.does}
          {where}
          {fightLines(w).map((line) => (
            <small key={line} className="cs-fights">
              {line}
            </small>
          ))}
        </span>
        {other && <small>The {other.name} carries it now.</small>}
      </Pick>
    );
  };
  const choices = choicesFor(s, who, hand);
  return (
    <Sheet title={`${hand === 'melee' ? 'Melee' : 'Ranged'} for the ${who.name}`} onClose={onClose}>
      <div className="cs-pick">{choices.map(card)}</div>
      {!choices.length && <p className="cs-soft">The {who.name} knows no weapon for this hand.</p>}
      <Done onClose={onClose}>
        {s.picks[who.id] && (
          <button type="button" disabled={!atCamp(s)} onClick={() => onChange(pickStrongest(s, who.id))}>
            Take the strongest
          </button>
        )}
      </Done>
    </Sheet>
  );
}

function ArmorSheet({ s, who, onChange, onClose }: Props & { who: Person; onClose(): void }) {
  return (
    <Sheet title={`Armor for the ${who.name}`} onClose={onClose}>
      <div className="cs-pick">
        {[armorById(null), ...ARMORS].map((a, i) => {
          const id = i ? a.id : null;
          const on = (s.armor[who.id] ?? null) === id;
          const other = id && s.people.find((x) => x.id !== who.id && s.armor[x.id] === id);
          return (
            <Pick key={a.id} on={on} disabled={!atCamp(s)} onPick={() => onChange(wear(s, who.id, id))}>
              <span className="cs-line">
                <Glyph id="armor" size={20} dashed={!id} />
                <strong>{a.name}</strong>
                <span className="cs-gap" />
                {on && <Glyph id="check" size={18} className="is-good" />}
              </span>
              <span className="cs-words">{a.note}</span>
              {other && <small>The {other.name} wears it now.</small>}
            </Pick>
          );
        })}
      </div>
      <Done onClose={onClose} />
    </Sheet>
  );
}

// ---- 9. Crafting ----

const GOOD_LOOK: Record<GoodId, GlyphId> = { salve: 'heart', bomb: 'burr', torch: 'flame' };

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
          <small>{HEROES[w.hero].name}</small>
          <button type="button" className={`cs-tag${goal ? ' is-on' : ''}`} aria-pressed={goal} aria-label={`${w.name} as your goal`} onClick={() => onChange(setGoal(s, w.id))}>
            Goal
          </button>
        </div>
        <div className="cs-line">
          <span className="cs-does">
            {w.does}
            <Power n={w.power} />
          </span>
          <button type="button" className="cs-go" disabled={!canMake(s, w)} aria-label={`Make the ${w.name.toLowerCase()}`} onClick={() => onChange(makeWeapon(s, w.id))}>
            Make
          </button>
        </div>
        <p className="cs-soft">{fightLines(w).join('. ')}</p>
        <CostBars s={s} cost={w.cost!} />
        {!ready && <p className="cs-soft">Needs forge level {w.forge}</p>}
      </div>
    );
  };
  const open = WEAPONS.filter((w) => w.forge && !s.weapons.includes(w.id) && (w.forge <= s.built.forge + 1 || w.id === s.goal)).sort((a, b) => Number(b.id === s.goal) - Number(a.id === s.goal));
  return (
    <>
      <BuildTabs on="craft" onView={onView} />
      {!atCamp(s) && <p className="cs-soft">Go to camp to make anything.</p>}
      {open.length > 0 && <h3>The forge</h3>}
      {open.map(card)}
      <h3 className="cs-line">
        <Face who={maker} size={24} /> {maker.name} makes
      </h3>
      {GOODS.map((g) => (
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
          <CostBars s={s} cost={g.cost} />
        </div>
      ))}
      <h3>The squad carries</h3>
      <div className="cs-card">
        {loadsOf(s).flatMap(({ who, load }) =>
          load.map((w) => (
            <div key={w.id} className="cs-line">
              <Glyph id={WEAPON_GLYPH[w.id]} size={18} />
              <span className="cs-name">{w.name}</span>
              <small>{who.name}</small>
              <span className="cs-gap" />
              <Power n={w.power} />
            </div>
          )),
        )}
        <div className="cs-line cs-total">
          <span className="cs-name">Strength</span>
          <span className="cs-gap" />
          <Power n={strengthOf(s)} />
        </div>
      </div>
    </>
  );
}

// ---- 12. Creatures ----

export const JournalTabs = ({ on, onView }: { on: 'creatures' | 'places'; onView(v: CampView): void }) => (
  <div className="cs-seg">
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
  const [page, setPage] = useState<KindId | null>(null);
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
          <p className="cs-line cs-eye">
            <Glyph id="heart" size={18} className="is-bad" /> {UNIT_KINDS[page].hp} health
          </p>
          <p className="cs-words">{UNIT_KINDS[page].note}</p>
          <Done onClose={() => setPage(null)} />
        </Sheet>
      )}
    </>
  );
}

// ---- 13. Menu ----

const HOW = [
  'Clear places to get what camp needs. Each one then pays a little every day, in full while someone is on it.',
  'Everyone eats. If the food runs out, nobody works and guests leave.',
  'The pack decides how far you can go. An outpost on a cleared place fills it again.',
  'Every place is walked and fought through turn by turn, and whoever falls is gone for good. Places near camp are easy. Giants are dangerous, so get better weapons and armor first.',
  `Every turn inside counts, ${ECON.turnsPerDay} to a day. You can walk out any time, keep what you found and come back later.`,
  'A giant is yours once the creature at its heart falls and the squad is out again. Any other place is yours once nothing in it is left alive. The first giant of each kind also holds a find.',
  'With nothing left to eat, everyone in the squad weakens a little at a time.',
  'Anyone in the squad can use what is in the bag. Salves heal, burr bombs slow creatures down, and torches burn vines away.',
  'Wounds last until the squad is back at camp or at an outpost.',
  'Hazy ground is too far for the pack. Pinch, or hold ctrl and scroll, to zoom.',
];

/** The player's menu. What is only for testing comes in as children. */
export function EconMenu({ s, onNew, children }: { s: Econ; onNew(): void; children?: ReactNode }) {
  const { tilted, toggle } = useMapView();
  const [sure, setSure] = useState(false);
  return (
    <div className="cs-menu">
      <h2>Menu</h2>
      <h3>Camera</h3>
      <div className="cs-seg">
        <button type="button" aria-pressed={tilted} onClick={() => !tilted && toggle()}>
          Three-quarter
        </button>
        <button type="button" aria-pressed={!tilted} onClick={() => tilted && toggle()}>
          From above
        </button>
      </div>
      <p className="cs-soft">This is a test, so nothing is saved. It ends when the page reloads.</p>
      <details>
        <summary>How camp works</summary>
        {HOW.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </details>
      <details className="menu-log">
        <summary>What happened</summary>
        <ol reversed>
          {[...s.log].reverse().map((l, i) => (
            <li key={s.log.length - i}>
              Day {l.day}: {l.text}
            </li>
          ))}
        </ol>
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
