import { useState, type ReactNode } from 'react';
import {
  armorOptions,
  bombsAffordable,
  canAfford,
  loadoutOf,
  missing,
  missingText,
  salvesAffordable,
  setArmor,
  setGoal,
  setKit,
  setLeader,
  setWeapon,
  toggleGoing,
  recruit,
  weaponOptions,
  wornBy,
  type CampState,
} from '../camp/camp';
import { ARMORS, CAMP, PATHS, RESOURCES, WEAPONS, armorById, costText, describeShot, maxHpNote, weaponById, type Cost, type ResourceId } from '../camp/items';
import { HERO_KINDS, UNIT_KINDS, type KindId } from '../fight/rules';
import { HeroIcon } from './HeroIcon';

// Camp (milestone 6): the home screen. Heroes with their loadouts, the shared stockpile, a crafting goal and the
// build menu, all placeholder screens. What is chosen here is what the squad carries into the next fight.
// Phone: three tabs and a Leave camp bar at the thumb. Desktop: the three panels side by side and a side panel.

type Tab = 'squad' | 'stock' | 'build';

const TABS: { id: Tab; label: string }[] = [
  { id: 'squad', label: 'Heroes' },
  { id: 'stock', label: 'Stockpile' },
  { id: 'build', label: 'Build' },
];

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  camp: CampState;
  setCamp(c: CampState): void;
  /** A line about how the squad came home, or empty. */
  note: string;
  onLeave(): void;
  /** Throws the save away and starts again from one Hunter. */
  onNewGame(): void;
}

function resName(id: ResourceId): string {
  return RESOURCES.find((r) => r.id === id)!.name;
}

/** "3 sinew (have 2)" style lines for a recipe or a price. */
function CostList({ camp, cost }: { camp: CampState; cost: Cost }) {
  return (
    <ul className="camp-cost">
      {(Object.entries(cost) as [ResourceId, number][]).map(([id, n]) => {
        const have = camp.resources[id];
        return (
          <li key={id} className={have >= n ? 'is-ok' : 'is-short'}>
            <span>{resName(id)}</span>
            <span>
              {have} / {n}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function CampScreen({ isDesktop, switcher, camp, setCamp, note, onLeave, onNewGame }: Props) {
  const [tab, setTab] = useState<Tab>('squad');
  const [pick, setPick] = useState<{ hero: KindId; what: 'weapon' | 'armor' } | null>(null);
  const [askNew, setAskNew] = useState(false);

  const going = camp.going;
  const brewerGoing = going.includes('brewer');
  const kitText = brewerGoing ? `Brewer packs ${camp.kit.bombs} bomb${camp.kit.bombs === 1 ? '' : 's'} and ${camp.kit.salves} salve${camp.kit.salves === 1 ? '' : 's'}.` : '';

  // ---- heroes ----
  const heroCard = (hero: KindId) => {
    const kind = UNIT_KINDS[hero];
    const lo = loadoutOf(camp, hero);
    const weapon = weaponById(lo.weapon);
    const armor = armorById(lo.armor);
    const isGoing = going.includes(hero);
    const isLeader = camp.leader === hero;
    const maxHp = kind.hp + armor.hpBonus;
    const open = pick?.hero === hero ? pick.what : null;
    return (
      <section key={hero} className={`camp-hero${isGoing ? ' is-going' : ''}`} aria-label={kind.name}>
        <header className="camp-hero-head">
          <HeroIcon kind={hero} />
          <div className="camp-hero-title">
            <h3>{kind.name}</h3>
            <p className="camp-sub">
              Level 1 · Path: none yet ({PATHS[hero]} at level 2) · {maxHp} HP
            </p>
          </div>
        </header>
        <p className="camp-note">{kind.note}</p>

        <div className="camp-slot">
          <div className="camp-slot-text">
            <span className="camp-label">Weapon</span>
            <span className="camp-value">{weapon.name}</span>
            <span className="camp-detail">{weapon.actions.map(describeShot).join(' · ')}</span>
          </div>
          <button type="button" aria-expanded={open === 'weapon'} onClick={() => setPick(open === 'weapon' ? null : { hero, what: 'weapon' })}>
            {open === 'weapon' ? 'Close' : 'Change'}
          </button>
        </div>
        {open === 'weapon' && (
          <ul className="camp-options" aria-label={`Weapons for the ${kind.name}`}>
            {weaponOptions(camp, hero).map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  className={`camp-option${w.id === lo.weapon ? ' is-on' : ''}`}
                  aria-pressed={w.id === lo.weapon}
                  onClick={() => {
                    setCamp(setWeapon(camp, hero, w.id));
                    setPick(null);
                  }}
                >
                  <span className="camp-value">{w.name}</span>
                  <span className="camp-detail">{w.actions.map(describeShot).join(' · ')}</span>
                  <span className="camp-detail">{w.note}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="camp-slot">
          <div className="camp-slot-text">
            <span className="camp-label">Armor</span>
            <span className="camp-value">{armor.name}</span>
            <span className="camp-detail">{maxHpNote(armor)}</span>
          </div>
          <button type="button" aria-expanded={open === 'armor'} onClick={() => setPick(open === 'armor' ? null : { hero, what: 'armor' })}>
            {open === 'armor' ? 'Close' : 'Change'}
          </button>
        </div>
        {open === 'armor' && (
          <ul className="camp-options" aria-label={`Armor for the ${kind.name}`}>
            {[null, ...armorOptions(camp, hero).map((a) => a.id)].map((id) => {
              const a = armorById(id);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    className={`camp-option${id === lo.armor ? ' is-on' : ''}`}
                    aria-pressed={id === lo.armor}
                    onClick={() => {
                      setCamp(setArmor(camp, hero, id));
                      setPick(null);
                    }}
                  >
                    <span className="camp-value">{a.name}</span>
                    <span className="camp-detail">{maxHpNote(a)}</span>
                    <span className="camp-detail">{a.note}</span>
                  </button>
                </li>
              );
            })}
            {ARMORS.filter((a) => camp.gear.includes(a.id) && wornBy(camp, a.id) && wornBy(camp, a.id) !== hero).map((a) => (
              <li key={`worn${a.id}`}>
                <button type="button" className="camp-option" onClick={() => { setCamp(setArmor(camp, hero, a.id)); setPick(null); }}>
                  <span className="camp-value">{a.name}</span>
                  <span className="camp-detail">Worn by the {UNIT_KINDS[wornBy(camp, a.id)!].name}. Tap to take it.</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="camp-slot">
          <div className="camp-slot-text">
            <span className="camp-label">Item slots</span>
            <span className="camp-items" aria-label={`${CAMP.itemSlots} empty item slots`}>
              {Array.from({ length: CAMP.itemSlots }, (_, i) => (
                <span key={i} className="camp-item">
                  empty
                </span>
              ))}
            </span>
            <span className="camp-detail">Filled with finds inside the Mossback, and emptied into the stockpile when the squad walks out.</span>
          </div>
        </div>

        {hero === 'brewer' && (
          <div className="camp-kit">
            <span className="camp-label">Brewer kit</span>
            <p className="camp-detail">
              Up to {CAMP.flaskCap} flasks. A bomb is made from {costText(CAMP.bombCost)} and a salve from {costText(CAMP.salveCost)}. Made when the squad leaves, and unused ones come back.
            </p>
            <div className="camp-stepper">
              <span>Bombs</span>
              <button type="button" aria-label="Fewer bombs" disabled={camp.kit.bombs <= 0} onClick={() => setCamp(setKit(camp, { ...camp.kit, bombs: camp.kit.bombs - 1 }))}>
                −
              </button>
              <strong>{camp.kit.bombs}</strong>
              <button
                type="button"
                aria-label="More bombs"
                disabled={camp.kit.bombs >= bombsAffordable(camp) || camp.kit.bombs + camp.kit.salves >= CAMP.flaskCap}
                onClick={() => setCamp(setKit(camp, { ...camp.kit, bombs: camp.kit.bombs + 1 }))}
              >
                +
              </button>
            </div>
            <div className="camp-stepper">
              <span>Salves</span>
              <button type="button" aria-label="Fewer salves" disabled={camp.kit.salves <= 0} onClick={() => setCamp(setKit(camp, { ...camp.kit, salves: camp.kit.salves - 1 }))}>
                −
              </button>
              <strong>{camp.kit.salves}</strong>
              <button
                type="button"
                aria-label="More salves"
                disabled={camp.kit.salves >= salvesAffordable(camp) || camp.kit.bombs + camp.kit.salves >= CAMP.flaskCap}
                onClick={() => setCamp(setKit(camp, { ...camp.kit, salves: camp.kit.salves + 1 }))}
              >
                +
              </button>
            </div>
          </div>
        )}

        {camp.roster.length > 1 && (
          <div className="camp-going">
            <button type="button" className={isGoing ? 'is-on' : ''} aria-pressed={isGoing} disabled={isGoing && going.length === 1} onClick={() => setCamp(toggleGoing(camp, hero))}>
              {isGoing ? 'Going out' : 'Staying at camp'}
            </button>
            <button type="button" className={isLeader ? 'is-on' : ''} aria-pressed={isLeader} disabled={!isGoing} onClick={() => setCamp(setLeader(camp, hero))}>
              {isLeader ? 'Leads' : 'Lead'}
            </button>
          </div>
        )}
      </section>
    );
  };

  const squadPanel = (
    <div className="camp-panel">
      {note && (
        <p className="camp-banner" role="status">
          {note}
        </p>
      )}
      {camp.roster.map(heroCard)}
      {HERO_KINDS.some((h) => h === 'spotter' && !camp.roster.includes(h)) && (
        <section className="camp-test" aria-label="Test recruits">
          <h3>Test only: recruit</h3>
          <p className="camp-detail">Stands in for the Spotter arriving (milestone 12). Goes away when that is built. The Brewer joins in the story, at the wilting garden.</p>
          <div className="camp-going">
            {HERO_KINDS.filter((h) => h === 'spotter' && !camp.roster.includes(h)).map((h) => (
              <button key={h} type="button" onClick={() => setCamp(recruit(camp, h))}>
                Recruit the {UNIT_KINDS[h].name}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="camp-card camp-newgame" aria-label="New game">
        <p className="camp-detail">The game saves by itself at camp and as you play. One save, kept in this browser.</p>
        {askNew ? (
          <div className="camp-going">
            <button type="button" onClick={() => setAskNew(false)}>
              Keep playing
            </button>
            <button type="button" className="is-on" onClick={onNewGame}>
              Erase the save and start over
            </button>
          </div>
        ) : (
          <div className="camp-going">
            <button type="button" onClick={() => setAskNew(true)}>
              New game
            </button>
          </div>
        )}
      </section>
    </div>
  );

  // ---- stockpile ----
  const spear = CAMP.emberSpear;
  const stockPanel = (
    <div className="camp-panel">
      <section className="camp-card" aria-label="Resources">
        <h3>Resources</h3>
        <ul className="camp-stock">
          {RESOURCES.map((r) => (
            <li key={r.id}>
              <span className="camp-value">{r.name}</span>
              <strong aria-label={`${camp.resources[r.id]} ${r.name}`}>{camp.resources[r.id]}</strong>
              <span className="camp-detail">{r.note}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="camp-card" aria-label="Gear">
        <h3>Gear</h3>
        <ul className="camp-stock">
          {[...WEAPONS.filter((w) => camp.gear.includes(w.id)).map((w) => ({ id: w.id, name: w.name, who: camp.roster.find((h) => loadoutOf(camp, h).weapon === w.id), for: UNIT_KINDS[w.hero].name })),
            ...ARMORS.filter((a) => camp.gear.includes(a.id)).map((a) => ({ id: a.id, name: a.name, who: wornBy(camp, a.id), for: 'any hero' }))].map((g) => (
            <li key={g.id}>
              <span className="camp-value">{g.name}</span>
              <span className="camp-detail">{g.who ? `Carried by the ${UNIT_KINDS[g.who].name}` : `Spare, for ${g.for}`}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="camp-card" aria-label="Artifacts">
        <h3>Artifacts</h3>
        {camp.artifacts.length ? (
          <ul className="camp-stock">
            {camp.artifacts.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        ) : (
          <p className="camp-detail">None yet. Odd finds from inside a giant will be kept here.</p>
        )}
      </section>
      <section className={`camp-card${camp.goal === 'emberSpear' ? ' is-pinned' : ''}`} aria-label="Crafting goal">
        <h3>Crafting goal</h3>
        <p className="camp-value">{spear.name}</p>
        <p className="camp-detail">{spear.note}</p>
        <CostList camp={camp} cost={spear.recipe} />
        <p className="camp-status" role="status">
          {missingText(camp, spear.recipe)}
          {Object.keys(missing(camp, spear.recipe)).length === 0 ? ' · crafting opens after the Mossback' : ''}
        </p>
        <div className="camp-going">
          <button type="button" className={camp.goal === 'emberSpear' ? 'is-on' : ''} aria-pressed={camp.goal === 'emberSpear'} onClick={() => setCamp(setGoal(camp, camp.goal === 'emberSpear' ? null : 'emberSpear'))}>
            {camp.goal === 'emberSpear' ? 'Pinned as goal' : 'Pin as goal'}
          </button>
          <button type="button" disabled>
            Craft
          </button>
        </div>
      </section>
    </div>
  );

  // ---- build ----
  const hut = CAMP.hut;
  const affordable = canAfford(camp, hut.cost);
  const buildPanel = (
    <div className="camp-panel">
      <section className="camp-card" aria-label="Guest hut">
        <h3>Build</h3>
        <p className="camp-value">{hut.name}</p>
        <p className="camp-detail">{hut.note}</p>
        <CostList camp={camp} cost={hut.cost} />
        <p className="camp-status" role="status">
          {affordable ? 'You can afford it.' : `${missingText(camp, hut.cost)}. Your garden will pay it in resin.`}
        </p>
        <div className="camp-going">
          <button type="button" disabled>
            Build the {hut.name.toLowerCase()}
          </button>
        </div>
        <p className="camp-detail">Building opens once the Mossback is cleared and the garden yields (milestone 12).</p>
      </section>
    </div>
  );

  const panels: Record<Tab, ReactNode> = { squad: squadPanel, stock: stockPanel, build: buildPanel };

  const goingNames = going.map((h) => UNIT_KINDS[h].name + (h === camp.leader && going.length > 1 ? ' (leads)' : '')).join(', ');
  const leaveBar = (
    <>
      <div className="camp-leave-text">
        <strong>Going out: {goingNames}</strong>
        {kitText && <span className="camp-detail">{kitText}</span>}
      </div>
      <button type="button" className="act-go" onClick={onLeave}>
        Leave camp
      </button>
    </>
  );

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} camp`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
      </header>
      <main className="stage camp-stage">
        {!isDesktop && (
          <nav className="camp-tabs" aria-label="Camp sections">
            {TABS.map((t) => (
              <button key={t.id} type="button" className={tab === t.id ? 'is-on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
        )}
        <div className="camp-scroll">
          {isDesktop ? (
            <div className="camp-columns">
              <div>
                <h2 className="camp-colhead">Heroes</h2>
                {squadPanel}
              </div>
              <div>
                <h2 className="camp-colhead">Stockpile</h2>
                {stockPanel}
              </div>
              <div>
                <h2 className="camp-colhead">Build</h2>
                {buildPanel}
              </div>
            </div>
          ) : (
            panels[tab]
          )}
        </div>
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>Camp</h2>
            <div className="camp-leave">{leaveBar}</div>
          </section>
          <p className="keys muted">Pick a weapon and armor for each hero, set the Brewer's kit, choose who goes and who leads, then leave camp. What you pick is what the squad carries into the next fight.</p>
        </aside>
      ) : (
        <footer className="bottombar camp-leave">{leaveBar}</footer>
      )}
    </div>
  );
}
