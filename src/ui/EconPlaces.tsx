import { Fragment, type ReactNode } from 'react';
import { ECON, amountsText, resName, spotDef, SIZES, type Cost, type ResId } from '../econ/data';
import { EYES, chanceWords, estimateOf, knownOf, matchWords, perDay, rationWords, titleOf, warningsOf, whereOf, type Estimate } from '../econ/advisor';
import {
  clearTurns, dailyOf, findName, findOf, giantAt, isCleared, nameOf, outpostBlock, outpostCost, packNow, payOf, rationsFor, rewardOf, richness, riskOf, sharpest, spareRations,
  strengthOf, tended, walkHomeRations, type Econ,
} from '../econ/economy';
import { foeHarder, foeHealth } from '../econ/inside';
import type { Place } from '../econ/world';
import type { CampView } from './EconCamp';
import { JournalTabs } from './EconHeroes';
import { Glyph } from './EconIcons';
import { Face } from './EconPeople';
import { TestBox } from './EconStores';

// The economy sandbox's place cards: what is known from afar, the entrance, and a cleared place with its outpost. The
// player's part speaks in the advisor's words. Exact numbers and hidden names are only in the playtest view's boxes.

export const CostLine = ({ s, a }: { s: Econ; a: Cost }) => (
  <small>
    {(Object.entries(a) as [ResId, number][]).map(([r, n], i) => (
      <span key={r} className={s.stores[r] < n ? 'tone-bad' : ''}>
        {i > 0 && ', '}
        {amountsText({ [r]: n })} ({s.stores[r]})
      </span>
    ))}
  </small>
);

const Row = ({ name, tone = '', children }: { name: string; tone?: string; children: ReactNode }) => (
  <div className="econ-sec">
    <span>{name}</span>
    <div className={tone}>{children}</div>
  </div>
);

const Pips = ({ name, n, of, tone }: { name: string; n: number; of: number; tone: string }) => (
  <span className="econ-pips">
    <span>{name}</span>
    {Array.from({ length: of }, (_, i) => (
      <i key={i} className={i < n ? tone : ''} />
    ))}
  </span>
);

const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);

/** One line on what a cleared place pays, whole numbers only. */
export function paysLine(s: Econ, p: Place, hands: Set<number>): string {
  const pays = Object.entries(payOf(s, p, hands)).map(([r, n]) => [r, Math.round(n)] as const).filter(([, n]) => n > 0);
  const amount = pays.length ? amountsText(Object.fromEntries(pays)) : 'a little';
  const why = p.spot === 'garden' ? 'It looks after itself.' : hands.has(p.id) ? 'Tended.' : 'Nobody is on it, so it pays half.';
  const thin = p.corpse !== undefined && Object.keys(dailyOf(s, p)).every((r) => richness(s, p, r as ResId) < 0.9);
  return `Pays about ${amount} a day. ${why}${thin ? ' It is thinning.' : ''}`;
}

/** The playtest view's numbers for a place, in one line for the map or the list. */
export function exactLine(s: Econ, p: Place): string {
  return p.spot ? `${nameOf(s, p)} · ${SIZES[p.size].name.toLowerCase()} · d${p.danger} · ${round(clearTurns(s, p) / ECON.turnsPerDay)}d` : `${nameOf(s, p)} · d${p.danger}`;
}

function ExactBox({ s, p, here }: { s: Econ; p: Place; here: boolean }) {
  const giant = giantAt(s, p);
  const turns = giant ? 0 : clearTurns(s, p);
  return (
    <TestBox className="econ-mono">
      <b>{nameOf(s, p)}</b> · place {p.id} · {p.far} steps from the first camp
      <br />
      danger {p.danger} · strength {strengthOf(s)}{!giant && ` · fail ${Math.round(riskOf(s, p) * 100)}%`}
      <br />
      {giant ? (
        `creatures: health x${round(foeHealth(p.danger))}, blows +${foeHarder(p.danger)}`
      ) : (
        <>
          clear {turns} turns = {round(turns / ECON.turnsPerDay)} d · {rationWords(rationsFor(s, turns))} · size x{SIZES[p.size].pays}
        </>
      )}
      {here && (
        <>
          <br />
          walk back {round(walkHomeRations(s), 1)} · spare {round(spareRations(s), 1)} · pack {round(packNow(s), 1)}
        </>
      )}
      <br />
      reward {amountsText(rewardOf(s, p))}
      {findOf(s, p) && ` + ${findName(findOf(s, p)!).name}`} · daily {amountsText(dailyOf(s, p))}
      {giant && ` · halves every ${ECON.halfLife} d, floor ${ECON.floor * 100}%`}
    </TestBox>
  );
}

interface Props {
  s: Econ;
  p: Place;
  test: boolean;
  /** Steps to it from the first camp over known ground, and whether the pack gets the squad there and back. */
  fromCamp: number;
  walk: { steps: number; far: boolean } | null;
  onClose(): void;
  onGo(): void;
  onClear(sure: boolean): void;
  onOutpost(): void;
  onRest(): void;
  onPeople(): void;
}

export function PlaceCard({ s, p, test, fromCamp, walk, onClose, onGo, onClear, onOutpost, onRest, onPeople }: Props) {
  const known = knownOf(s, p);
  const title = titleOf(s, p);
  const here = s.at === p.at;
  const where = `${whereOf(s, p, fromCamp)}.`;
  const giant = p.corpse !== undefined;
  const exact = test && <ExactBox s={s} p={p} here={here} />;
  const goRow = walk && (
    <Row name="The walk" tone={walk.far ? 'tone-bad' : ''}>
      {walk.steps} steps. {walk.far ? `Too far: the pack holds ${rationWords(packNow(s))}, and the squad has to get back. Build an outpost or a better drying rack.` : 'The pack is enough to get there and back.'}
    </Row>
  );
  const buttons = (go: ReactNode) => (
    <div className="setup-go">
      <button type="button" onClick={onClose}>
        {here && known !== 'cleared' ? 'Not yet' : 'Close'}
      </button>
      {here
        ? go
        : (
            <button type="button" className="act-go" disabled={!walk || walk.far} onClick={onGo}>
              {walk ? 'Go there' : 'No way yet'}
            </button>
          )}
    </div>
  );

  if (isCleared(s, p)) {
    const outpost = s.outposts.includes(p.at);
    const block = outpostBlock(s);
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={title}>
        <h2>{outpost ? 'Outpost' : title}</h2>
        <p className="setup-lead">
          {outpost && `At the ${title.toLowerCase()}. `}
          {where}
        </p>
        <Row name="It gives">{paysLine(s, p, tended(s))}</Row>
        {p.spot !== 'garden' && !tended(s).has(p.id) && (
          <div className="econ-row">
            <div>
              <strong>Nobody is on it</strong>
              <small>Put someone on it to get full pay.</small>
            </div>
            <button type="button" onClick={onPeople}>
              People
            </button>
          </div>
        )}
        {outpost && <Row name="Outpost">The pack is filled here from camp's stores, and the crew tends the {ECON.outpostCrew} nearest places.</Row>}
        {!here && goRow}
        {here && !outpost && (
          <div className="econ-row">
            <div>
              <strong>Build an outpost</strong>
              <small>
                Fills the pack here, so the squad can go farther. Its scouts find every place within a day there and back, and its crew tends the {ECON.outpostCrew} nearest.
              </small>
              <CostLine s={s} a={outpostCost(s)} />
              {block && <small className="tone-bad">{block}</small>}
            </div>
            <button type="button" disabled={!!block} onClick={onOutpost}>
              Build
            </button>
          </div>
        )}
        {exact}
        {buttons(
          outpost && (
            <button type="button" onClick={onRest}>
              Rest a day
            </button>
          ),
        )}
      </div>
    );
  }

  const guess = estimateOf(s, p);
  if (!here) {
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p className="setup-lead">{where}</p>
        {known === 'unseen' && <p>The player cannot see this place yet.</p>}
        {known === 'unknown' && <p>Seen from afar. Nobody can say what it is until the squad gets closer.</p>}
        {giant && (known === 'scouted' || known === 'visited') && (
          <p>A dead giant. It is clearly bigger than any other place around here, and more dangerous. How big and how dangerous, nobody can say.</p>
        )}
        {guess && (
          <>
            <Row name="Gives">
              <GivesLine guess={guess} />
            </Row>
            <Row name="Size">{guess.size ?? 'Hard to say'}</Row>
            <Row name="Time">{guess.time ?? 'Hard to say'}</Row>
            <Row name="Danger">{guess.danger ?? 'Hard to say'}</Row>
            <p className="setup-lead">
              {s.finder[p.id] ? `The ${s.finder[p.id]}'s guess, from afar.` : "The camp advisor's guess."} {guess.level < 3 && 'Someone sharper could tell more.'}
            </p>
          </>
        )}
        {goRow}
        {exact}
        {buttons(null)}
      </div>
    );
  }

  const risk = riskOf(s, p);
  const strength = strengthOf(s);
  const warnings = warningsOf(s, p);
  const spare = spareRations(s);
  return (
    <div className="fight-end econ-card" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <p className="setup-lead">
        {where} {!giant ? spotDef(p.spot!).note : s.sites[p.id] ? 'You have been inside. What you cleared is still clear.' : 'Nobody has been inside.'}
      </p>
      <Row name="You get">
        {giant ? (
          <>
            Giant parts, of a kind you learn once inside. The first giant of each kind also holds a find. After that it gives a little each day, less as it thins.
            {p.beyond !== undefined && ' It lies across the ridge, so clearing it opens a way through.'}
          </>
        ) : (
          <>
            {amountsText(rewardOf(s, p))} now, then {amountsText(dailyOf(s, p))} a day{p.spot === 'garden' ? '.' : ' while someone tends it.'}
          </>
        )}
      </Row>
      <Row name="It costs">
        {giant
          ? `Every turn inside counts, ${ECON.turnsPerDay} to a day, and nobody can say how many it takes. The walk home takes ${rationWords(walkHomeRations(s))}, which leaves ${rationWords(spare)} for inside.`
          : `${guess!.time} and about ${rationWords(rationsFor(s, clearTurns(s, p)))}. The pack has ${rationWords(packNow(s))}, and the walk home takes ${rationWords(walkHomeRations(s))}.`}
      </Row>
      <Row name="Ready?" tone={risk > 0 ? 'tone-bad' : 'is-good'}>
        {(giant || p.danger > 0) && (
          <>
            <Pips name="Danger" n={p.danger} of={Math.max(p.danger, strength)} tone="is-danger" />
            <Pips name="You" n={strength} of={Math.max(p.danger, strength)} tone="is-you" />
          </>
        )}
        {giant ? matchWords(s, p) : !p.danger ? 'Safe. Nothing here fights back.' : chanceWords(risk)}
      </Row>
      {giant && (
        <Row name="Inside">
          You walk and fight your way to its heart. It is yours once the creature there falls and you are out again. Walk out any time and come back later. Whoever falls is gone for good.
        </Row>
      )}
      {!giant && risk > 0 && (
        <Row name="If it fails" tone="tone-bad">
          You lose half the spare rations.
        </Row>
      )}
      {warnings.map((w) => (
        <Row key={w} name="Heads up" tone="is-warn">
          {w}
        </Row>
      ))}
      {test && (
        <>
          {exact}
          <TestBox className="econ-test-buttons">
            <button type="button" onClick={() => onClear(true)}>
              Clear now: no fight, time, food or risk
            </button>
          </TestBox>
        </>
      )}
      {buttons(
        <button type="button" className="act-go" onClick={() => onClear(false)}>
          {risk > 0 || warnings.length ? 'Go in anyway' : giant ? 'Go in' : 'Clear it'}
        </button>,
      )}
    </div>
  );
}

// ---- 11. Known places ----

/** What a place gives: "+6 then 4 /day" for a clear guess, only the kinds for a vaguer one. */
const GivesLine = ({ guess }: { guess: Estimate }) =>
  guess.daily ? (
    <>
      {(Object.entries(guess.daily) as [ResId, number][]).map(([r, n]) => (
        <span key={r} className="cs-gives">
          <Glyph id={r} size={14} label={resName(r)} />
          {!!guess.reward?.[r] && (
            <>
              <b className="is-good">+{guess.reward[r]}</b> then{' '}
            </>
          )}
          <b className="is-good">{perDay(n).slice(1)}</b> /day
        </span>
      ))}
    </>
  ) : (
    <span className="cs-gives">
      {guess.gives.map((r) => (
        <Glyph key={r} id={r} size={14} />
      ))}
      Some {guess.gives.map(resName).join(' and ')}
    </span>
  );

const EyeTag = ({ level }: { level: number }) => (
  <span className={`cs-eye-tag is-${EYES[level].toLowerCase()}`}>
    <Glyph id="eye" size={14} /> {EYES[level]}
  </span>
);

interface KnownProps {
  s: Econ;
  places: Place[];
  test: boolean;
  /** How far each place is from the squad, in words. */
  away(p: Place): string;
  onOpen(p: Place): void;
  onView(v: CampView): void;
}

/** Every place found, by who found it, and how well each one was sized up. */
export function KnownPlaces({ s, places, test, away, onOpen, onView }: KnownProps) {
  const hands = tended(s);
  const open = places.filter((p) => !isCleared(s, p));
  const groups: [string, Place[]][] = [
    ['From camp', open.filter((p) => s.read[p.id] && !s.finder[p.id])],
    ['Found on trips', open.filter((p) => !s.read[p.id] || s.finder[p.id])],
    ['Cleared', places.filter((p) => isCleared(s, p))],
  ];
  const card = (p: Place) => {
    const cleared = isCleared(s, p);
    const guess = cleared ? null : estimateOf(s, p);
    const giant = p.corpse !== undefined && !cleared && s.read[p.id] > 0;
    const by = cleared ? undefined : s.finder[p.id];
    const level = cleared || (!guess && !giant) ? 0 : giant ? 1 : guess!.level;
    return (
      <button key={p.id} type="button" className={`cs-card cs-known${giant ? ' is-giant' : ''}`} onClick={() => onOpen(p)}>
        <span className="cs-line">
          <Glyph id={giant || (cleared && !p.spot) ? 'giant' : guess || cleared ? p.spot! : 'eye'} size={20} />
          <strong>{p.spot === 'garden' && (guess || cleared) ? 'Garden' : titleOf(s, p)}</strong>
          <span className="cs-gap" />
          {by && (
            <span className="cs-by">
              <Face who={{ name: by, color: s.people.find((x) => x.name === by)?.color ?? '#ddd1b6' }} size={24} /> {by}
            </span>
          )}
          {level > 0 && <EyeTag level={level} />}
        </span>
        <span className="cs-facts">
          {giant && (
            <>
              <span className="is-bad">
                <i className="cs-size is-guess" /> Huge?
              </span>
              <span className="is-bad">
                <Glyph id="claws" /> Dangerous?
              </span>
            </>
          )}
          {guess?.size && (
            <span>
              <i className="cs-size" style={{ width: 6 + p.size * 3, height: 6 + p.size * 3 }} /> {guess.size}
            </span>
          )}
          {guess?.time && (
            <span>
              <Glyph id="sun" className="is-soft" /> {guess.time}
            </span>
          )}
          {guess && <GivesLine guess={guess} />}
          {guess?.danger && (
            <span className={guess.safe ? 'is-good' : 'is-bad'}>
              <Glyph id={guess.safe ? 'shield' : 'claws'} /> {guess.safe ? 'Safe' : guess.danger}
            </span>
          )}
          {cleared && <span>{paysLine(s, p, hands)}</span>}
        </span>
        <small>
          {guess && guess.level < 3 && (guess.level < 2 ? 'Size, time, danger unknown. ' : 'Danger unknown. ')}
          {s.outposts.includes(p.at) && 'Outpost. '}
          {away(p)}
        </small>
        {test && <small className="econ-exact">{exactLine(s, p)}</small>}
      </button>
    );
  };
  const eye = sharpest(s);
  const sharper = s.people.filter((x) => x.wits > eye.wits).sort((a, b) => b.wits - a.wits)[0];
  const unsure = open.some((p) => (estimateOf(s, p)?.level ?? 3) < 3);
  return (
    <>
      <JournalTabs on="places" onView={onView} />
      {groups.map(
        ([name, all]) =>
          all.length > 0 && (
            <Fragment key={name}>
              <h3>{name}</h3>
              {all.map(card)}
            </Fragment>
          ),
      )}
      {unsure && (
        <p className="cs-soft">
          {sharper ? `Bring a sharper eye, like the ${sharper.name}, for a clearer guess.` : eye.wits > 2 ? `Go closer with the ${eye.name} for a clearer guess.` : 'Someone with more Wits could tell more from afar.'}
        </p>
      )}
    </>
  );
}
