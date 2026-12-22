import type { ReactNode } from 'react';
import { ECON, amountsText, spotDef, SIZES, type Cost, type ResId } from '../econ/data';
import { chanceWords, estimateOf, knownOf, lossWords, rationWords, titleOf, warningsOf, whereOf } from '../econ/advisor';
import {
  clearTurns, dailyOf, giantAt, haveOf, isCleared, nameOf, outpostBlock, outpostCost, packNow, payOf, rationsFor, rewardOf, richness, riskOf, spareRations,
  strengthOf, tended, walkHomeRations, type Econ,
} from '../econ/economy';
import type { Place } from '../econ/world';
import { TestBox } from './EconStores';

// The economy sandbox's place cards: what is known from afar, the entrance, and a cleared place with its outpost. The
// player's part speaks in the advisor's words. Exact numbers and hidden names are only in the playtest view's boxes.

export const CostLine = ({ s, a }: { s: Econ; a: Cost }) => (
  <small>
    {(Object.entries(a) as [ResId | 'any', number][]).map(([r, n], i) => (
      <span key={r} className={haveOf(s, r) < n ? 'tone-bad' : ''}>
        {i > 0 && ', '}
        {amountsText({ [r]: n })} ({haveOf(s, r)})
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
  const why = p.spot === 'garden' ? 'It looks after itself.' : hands.has(p.id) ? 'Tended.' : 'Nobody is free to tend it, so it pays half.';
  const thin = p.corpse !== undefined && Object.keys(dailyOf(s, p)).every((r) => richness(s, p, r as ResId) < 0.9);
  return `Pays about ${amount} a day. ${why}${thin ? ' It is thinning.' : ''}`;
}

/** The playtest view's numbers for a place, in one line for the map or the list. */
export function exactLine(s: Econ, p: Place): string {
  const days = `${round(clearTurns(s, p) / ECON.turnsPerDay)}d`;
  return p.spot ? `${nameOf(s, p)} · ${SIZES[p.size].name.toLowerCase()} · d${p.danger} · ${days}` : `${nameOf(s, p)} · d${p.danger} · ${days}`;
}

function ExactBox({ s, p, here }: { s: Econ; p: Place; here: boolean }) {
  const giant = giantAt(s, p);
  const turns = clearTurns(s, p);
  return (
    <TestBox className="econ-mono">
      <b>{nameOf(s, p)}</b> · place {p.id} · {p.far} steps from the first camp
      <br />
      danger {p.danger} · strength {strengthOf(s)} · fail {Math.round(riskOf(s, p) * 100)}%
      <br />
      clear {turns} turns = {round(turns / ECON.turnsPerDay)} d · {rationWords(rationsFor(turns))}
      {p.spot && ` · size x${SIZES[p.size].pays}`}
      {here && (
        <>
          <br />
          walk back {round(walkHomeRations(s), 1)} · spare {round(spareRations(s), 1)} · pack {round(packNow(s), 1)}
        </>
      )}
      <br />
      reward {amountsText(rewardOf(s, p))}
      {giant && !s.items.includes(giant.item.id) && ` + ${giant.item.name}`} · daily {amountsText(dailyOf(s, p))}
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
}

export function PlaceCard({ s, p, test, fromCamp, walk, onClose, onGo, onClear, onOutpost, onRest }: Props) {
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
        {known === 'unknown' && <p>Seen from afar. Nobody can say what it is until the squad stands there, or an outpost's scouts find it.</p>}
        {giant && (known === 'scouted' || known === 'visited') && (
          <p>A dead giant. It is clearly bigger than any other place around here, and more dangerous. How big and how dangerous, the scouts could not say.</p>
        )}
        {guess && (
          <>
            <Row name="Size">{guess.size}</Row>
            <Row name="Danger">{guess.danger}</Row>
            <Row name="Time">{guess.time}</Row>
            <p className="setup-lead">The camp advisor's guess. {spotDef(p.spot!).note}</p>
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
        {where} {giant ? 'Nobody has been inside.' : spotDef(p.spot!).note}
      </p>
      <Row name="You get">
        {giant ? (
          <>
            Strange materials, of a kind you learn once inside. The first giant of each kind also holds a find. After that it gives a little each day, less as it thins.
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
          ? `Nobody can say how long this takes. The walk home takes ${rationWords(walkHomeRations(s))}, which leaves ${rationWords(spare)} for the work.`
          : `${guess!.time} and about ${rationWords(rationsFor(clearTurns(s, p)))}. The pack has ${rationWords(packNow(s))}, and the walk home takes ${rationWords(walkHomeRations(s))}.`}
      </Row>
      <Row name="Ready?" tone={risk > 0 ? 'tone-bad' : 'is-good'}>
        {(giant || p.danger > 0) && (
          <>
            <Pips name="Danger" n={p.danger} of={Math.max(p.danger, strength)} tone="is-danger" />
            <Pips name="You" n={strength} of={Math.max(p.danger, strength)} tone="is-you" />
          </>
        )}
        {!giant && !p.danger ? 'Safe. Nothing here fights back.' : chanceWords(risk)}
      </Row>
      {risk > 0 && (
        <Row name="If it fails" tone="tone-bad">
          You lose {lossWords(s, p).replace(/^H/, 'h')}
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
              Clear now: no time, food or risk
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
