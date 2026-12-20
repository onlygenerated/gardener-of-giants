import { Fragment, useState, type ReactNode } from 'react';
import { BATTLE_MODES, loadBattleMode, saveBattleMode, type BattleMode } from '../settings';
import {
  armorOptions,
  bombsAffordable,
  buildHut,
  campMaxHp,
  canBuildHut,
  canCraftSpear,
  canUpgradeGarden,
  craftSpear,
  flaskCap,
  gardenYield,
  levelUp,
  loadoutOf,
  canAfford,
  missingText,
  progressOf,
  salvesAffordable,
  setArmor,
  setGoal,
  setKit,
  setLeader,
  setWeapon,
  clearWeapon,
  toggleGoing,
  upgradeGarden,
  weaponOptions,
  wornBy,
  type CampState,
} from '../camp/camp';
import { ARMORS, CAMP, RESOURCES, WEAPONS, armorById, costText, describeShot, maxHpNote, weaponById, type Cost, type ResourceId } from '../camp/items';
import { PATHS, canLevelUp, pathFor, XP } from '../camp/levels';
import { UNIT_KINDS, type KindId } from '../fight/rules';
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
  farmReady: boolean;
  isDesktop: boolean;
  switcher: ReactNode;
  camp: CampState;
  setCamp(c: CampState): void;
  /** A line about how the squad came home, or empty. */
  note: string;
  onLeave(): void;
  /** Throws the save away and starts again from one Hunter. */
  onNewGame(): void;
  /** Opens the balance log. */
  onLog(): void;
  /** A story card or the like, over the camp. */
  overlay?: ReactNode;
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

export function CampScreen({ farmReady, isDesktop, switcher, camp, setCamp, note, onLeave, onNewGame, onLog, overlay }: Props) {
  const [tab, setTab] = useState<Tab>('squad');
  const [pick, setPick] = useState<{ hero: KindId; what: 'melee' | 'ranged' | 'armor' } | null>(null);
  const [askNew, setAskNew] = useState(false);
  const [battle, setBattle] = useState<BattleMode>(() => loadBattleMode());
  const pickBattle = (mode: BattleMode) => {
    saveBattleMode(mode);
    setBattle(mode);
  };

  const going = camp.going;
  const brewerGoing = going.includes('brewer');
  const kitText = brewerGoing ? `Brewer packs ${camp.kit.bombs} bomb${camp.kit.bombs === 1 ? '' : 's'} and ${camp.kit.salves} salve${camp.kit.salves === 1 ? '' : 's'}.` : '';

  // ---- heroes ----
  const heroCard = (hero: KindId) => {
    const kind = UNIT_KINDS[hero];
    const lo = loadoutOf(camp, hero);
    const armor = armorById(lo.armor);
    const isGoing = going.includes(hero);
    const isLeader = camp.leader === hero;
    const maxHp = campMaxHp(camp, hero);
    const progress = progressOf(camp, hero);
    const path = progress.path ? PATHS[progress.path] : undefined;
    const ownPath = pathFor(hero);
    const open = pick?.hero === hero ? pick.what : null;
    return (
      <section key={hero} className={`camp-hero${isGoing ? ' is-going' : ''}`} aria-label={kind.name}>
        <header className="camp-hero-head">
          <HeroIcon kind={hero} />
          <div className="camp-hero-title">
            <h3>{kind.name}</h3>
            <p className="camp-sub">
              Level {progress.level} · Path: {path ? path.name : `none yet (${ownPath?.name} at level 2)`} · {maxHp} HP
            </p>
            <p className="camp-sub">
              {progress.level >= XP.maxLevel ? `Experience ${progress.xp} (top level for now)` : `Experience ${progress.xp} / ${XP.level2} for level 2`}
            </p>
          </div>
        </header>
        <p className="camp-note">{kind.note}</p>
        {path && (
          <p className="camp-pathnote">
            <strong>{path.name}:</strong> {path.bonus}
          </p>
        )}
        {canLevelUp(progress) && ownPath && (
          <div className="camp-levelup">
            <p className="camp-detail">
              Ready for level 2. The {ownPath.name} path: {ownPath.bonus}
            </p>
            <button type="button" className="act-go" onClick={() => setCamp(levelUp(camp, hero))}>
              Level up as the {ownPath.name}
            </button>
          </div>
        )}

        {(['melee', 'ranged'] as const).map((slot) => {
          const id = lo[slot];
          const w = id ? weaponById(id) : null;
          // A two-handed weapon fills both hands: it is described in the melee row, and the ranged row says so.
          const both = !!w && w.hand === 'two';
          const value = w ? (both && slot === 'ranged' ? `${w.name} (both hands)` : w.name) : slot === 'melee' ? 'Bare hands' : 'Nothing';
          const detail = both && slot === 'ranged' ? 'Two-handed, so it fills this hand too.' : w ? w.actions.map(describeShot).join(' · ') : slot === 'melee' ? describeShot('hit') : 'No ranged attack.';
          return (
            <Fragment key={slot}>
              <div className="camp-slot">
                <div className="camp-slot-text">
                  <span className="camp-label">{slot === 'melee' ? 'Melee' : 'Ranged'}</span>
                  <span className="camp-value">{value}</span>
                  <span className="camp-detail">{detail}</span>
                </div>
                <button type="button" aria-expanded={open === slot} onClick={() => setPick(open === slot ? null : { hero, what: slot })}>
                  {open === slot ? 'Close' : 'Change'}
                </button>
              </div>
              {open === slot && (
                <ul className="camp-options" aria-label={`${slot === 'melee' ? 'Melee' : 'Ranged'} weapons for the ${kind.name}`}>
                  {weaponOptions(camp, hero, slot).map((o) => (
                    <li key={o.id}>
                      <button
                        type="button"
                        className={`camp-option${o.id === id ? ' is-on' : ''}`}
                        aria-pressed={o.id === id}
                        onClick={() => {
                          setCamp(setWeapon(camp, hero, o.id));
                          setPick(null);
                        }}
                      >
                        <span className="camp-value">{o.name}{o.hand === 'two' ? ' (two-handed)' : ''}</span>
                        <span className="camp-detail">{o.actions.map(describeShot).join(' · ')}</span>
                        <span className="camp-detail">{o.note}</span>
                      </button>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      className={`camp-option${id === null ? ' is-on' : ''}`}
                      aria-pressed={id === null}
                      onClick={() => {
                        setCamp(clearWeapon(camp, hero, slot));
                        setPick(null);
                      }}
                    >
                      <span className="camp-value">{slot === 'melee' ? 'Bare hands' : 'Nothing'}</span>
                      <span className="camp-detail">{slot === 'melee' ? describeShot('hit') : 'No ranged attack.'}</span>
                    </button>
                  </li>
                </ul>
              )}
            </Fragment>
          );
        })}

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
              Up to {flaskCap(camp)} flasks. A bomb is made from {costText(CAMP.bombCost)} and a salve from {costText(CAMP.salveCost)}. Made when the squad leaves, and unused ones come back.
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
                disabled={camp.kit.bombs >= bombsAffordable(camp) || camp.kit.bombs + camp.kit.salves >= flaskCap(camp)}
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
                disabled={camp.kit.salves >= salvesAffordable(camp) || camp.kit.bombs + camp.kit.salves >= flaskCap(camp)}
                onClick={() => setCamp(setKit(camp, { ...camp.kit, salves: camp.kit.salves + 1 }))}
              >
                +
              </button>
            </div>
          </div>
        )}

        {camp.roster.length > 1 && (
          <div className="camp-going">
            <button type="button" role="checkbox" className={`camp-check${isGoing ? ' is-on' : ''}`} aria-checked={isGoing} disabled={isGoing && going.length === 1} onClick={() => setCamp(toggleGoing(camp, hero))}>
              <span className="camp-check-box" aria-hidden="true">{isGoing ? '✓' : ''}</span>
              <span className="camp-check-text">
                <strong>{isGoing ? 'Going out' : 'Staying at camp'}</strong>
                <small>{isGoing ? 'Tap to stay' : 'Tap to go out'}</small>
              </span>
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
      <section className="camp-card camp-battle" aria-label="Battles">
        <h3>Battles</h3>
        <p className="camp-detail">{BATTLE_MODES.find((m) => m.id === battle)!.note} This is for fights out on the land, and you can also switch at the start of any of them. Inside the Mossback every fight uses turn order.</p>
        <div className="camp-going">
          {BATTLE_MODES.map((m) => (
            <button key={m.id} type="button" className={battle === m.id ? 'is-on' : ''} aria-pressed={battle === m.id} onClick={() => pickBattle(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
      </section>
      {camp.roster.map(heroCard)}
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
            <button type="button" onClick={onLog}>
              Balance log
            </button>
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
  const crafted = camp.gear.includes('emberSpear');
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
          {[...WEAPONS.filter((w) => camp.gear.includes(w.id)).map((w) => ({ id: w.id, name: w.name, who: camp.roster.find((h) => [loadoutOf(camp, h).melee, loadoutOf(camp, h).ranged].includes(w.id)), for: UNIT_KINDS[w.hero].name })),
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
        {!crafted && <CostList camp={camp} cost={spear.recipe} />}
        <p className="camp-status" role="status">
          {crafted ? 'Crafted. It waits in the stockpile for the Hunter.' : !camp.roster.includes('hunter') ? 'No Hunter to carry it.' : missingText(camp, spear.recipe)}
        </p>
        <div className="camp-going">
          {!crafted && (
            <button type="button" className={camp.goal === 'emberSpear' ? 'is-on' : ''} aria-pressed={camp.goal === 'emberSpear'} onClick={() => setCamp(setGoal(camp, camp.goal === 'emberSpear' ? null : 'emberSpear'))}>
              {camp.goal === 'emberSpear' ? 'Pinned as goal' : 'Pin as goal'}
            </button>
          )}
          <button type="button" className={canCraftSpear(camp) ? 'act-go' : ''} disabled={!canCraftSpear(camp)} onClick={() => setCamp(craftSpear(camp))}>
            {crafted ? 'Crafted' : 'Craft'}
          </button>
        </div>
      </section>
    </div>
  );

  // ---- build ----
  const hut = CAMP.hut;
  const garden = CAMP.garden;
  const hutAffordable = canAfford(camp, hut.cost);
  const buildPanel = (
    <div className="camp-panel">
      <section className="camp-card" aria-label="Home garden">
        <h3>{farmReady ? 'Restored garden' : 'Wilting garden'}</h3>
        <p className="camp-detail">{farmReady ? 'The spring feeds the beds. Each return home yields 1 moss.' : 'The leaves are curling. Leave camp and follow the garden marker to find the spring.'}</p>
      </section>
      <section className="camp-card" aria-label="Mossback garden">
        <h3>{garden.name}</h3>
        <p className="camp-detail">{garden.note}</p>
        {camp.garden.awake ? (
          <>
            <p className="camp-value">
              Development level {camp.garden.level} · yields {gardenYield(camp)} amber resin each time the squad comes home
            </p>
            {camp.garden.level < garden.maxLevel ? (
              <>
                <p className="camp-detail">Level {camp.garden.level + 1} yields {garden.yield[camp.garden.level + 1]} resin a return. It costs:</p>
                <CostList camp={camp} cost={garden.upgradeCost} />
                <p className="camp-status" role="status">
                  {canUpgradeGarden(camp) ? 'You can afford it.' : missingText(camp, garden.upgradeCost)}
                </p>
                <div className="camp-going">
                  <button type="button" className={canUpgradeGarden(camp) ? 'act-go' : ''} disabled={!canUpgradeGarden(camp)} onClick={() => setCamp(upgradeGarden(camp))}>
                    Raise the garden to level {camp.garden.level + 1}
                  </button>
                </div>
              </>
            ) : (
              <p className="camp-status" role="status">
                The garden is fully grown for now.
              </p>
            )}
          </>
        ) : (
          <p className="camp-status" role="status">
            Asleep. Clear the heart of the Mossback and walk out, and it becomes a garden that yields amber resin.
          </p>
        )}
      </section>
      <section className="camp-card" aria-label="Guest hut">
        <h3>Build</h3>
        <p className="camp-value">{hut.name}</p>
        <p className="camp-detail">{hut.note}</p>
        <CostList camp={camp} cost={hut.cost} />
        <p className="camp-status" role="status">
          {camp.hutBuilt ? 'Built. The Spotter lives here now.' : !camp.garden.awake ? 'Needs the garden: it pays for the hut in resin.' : hutAffordable ? 'You can afford it.' : `${missingText(camp, hut.cost)}. Each trip home, the garden yields more resin.`}
        </p>
        <div className="camp-going">
          <button type="button" className={canBuildHut(camp) ? 'act-go' : ''} disabled={!canBuildHut(camp)} onClick={() => setCamp(buildHut(camp))}>
            {camp.hutBuilt ? 'Built' : `Build the ${hut.name.toLowerCase()}`}
          </button>
        </div>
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
        {overlay}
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
          <p className="keys muted">Pick a melee weapon, a ranged weapon and armor for each hero, set the Brewer's kit, choose who goes and who leads, then leave camp. What you pick is what the squad carries into the next fight.</p>
        </aside>
      ) : (
        <footer className="bottombar camp-leave">{leaveBar}</footer>
      )}
    </div>
  );
}
