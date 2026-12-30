// The game's visitor (src/ui/EconPeople.tsx), who has a part for the row to sell as well.
import { type ReactNode } from 'react';
import { useKept } from '../../notes/scene';
import { leavesIn } from '../../econ/advisor';
import { ARTIFACTS,ECON,RES,resName,type ResId } from '../../econ/data';
import { beds,buyArtifact,canBuyArtifact,canDeal,sellsOf,canTrade,dayOf,offerBed,offerOf,personOn,trade,tradesLeft,type Econ } from '../../econ/economy';
import { visitorDef } from '../../econ/people';
import { Sheet } from '../../ui/EconCamp';
import { CostRows,Lines } from '../../ui/Stats';
import { Glyph } from '../../ui/EconIcons';
import { Face,StatDots } from '../../ui/EconPeople';
import { Mark } from './Mark';
import { buyPart,canBuyPart,saleOf,type RunEcon } from './giant';
import { partDef } from './parts';

export function VisitorSheet({ s, onChange, onClose }: { s: RunEcon; onChange(next: Econ): void; onClose(): void }) {
  /** What they last said, in place of their greeting. */
  const [said, setSaid] = useKept<string | null>('visitor.said', null);
  const v = s.visitor;
  if (!v) return null;
  const def = visitorDef(v.id);
  const sale = saleOf(s);
  const odd = RES.find((r) => r.kind === 'unknown' && s.stores[r.id] > 0);
  const trader = personOn(s, 'trader');
  const price = Object.entries(ECON.artifactPrice) as [ResId, number][];
  const artifact = ARTIFACTS.find((a) => a.id === v.artifact);
  const bed = s.people.length < beds(s);
  const row = (key: string, body: ReactNode, button: ReactNode) => (
    <div key={key} className="cs-card cs-slot">
      {body}
      {button}
    </div>
  );
  return (
    <Sheet title={def.title} face={<Face who={def} size={52} />} sub={leavesIn(v.leaves - dayOf(s))} onClose={onClose}>
      <p className="cs-quote">"{said ?? def.says}"</p>
      <Lines lines={[{ glyph: 'swap', name: 'Trades left', value: <StatDots n={tradesLeft(s)} of={Math.max(ECON.visitTrades, tradesLeft(s))} label="Trades left" /> }]} />
      {sellsOf(s, v).map((give) => {
        const { take, get } = offerOf(s, v, give);
        return row(
        give,
        <span className="cs-slot-text">
          <span className="st-rows">
            <span>You give</span>
            <b>
              <Glyph id={v.want} /> {take} {resName(v.want)} <small className={s.stores[v.want] < take ? 'is-bad' : ''}>have {s.stores[v.want]}</small>
            </b>
            <span>You get</span>
            <b>
              <Glyph id={give} /> {get} {resName(give)}
            </b>
          </span>
        </span>,
        <button type="button" className="cs-go" disabled={!canTrade(s, give)} aria-label={`Trade for ${resName(give)}`} onClick={() => onChange(trade(s, give))}>
          Trade
        </button>,
        );
      })}
      {artifact && (
        <div className="cs-card cs-build">
          <div className="cs-line">
            <Glyph id="star" size={18} />
            <span className="cs-slot-text">
              <strong>{artifact.name}</strong>
              <small>{artifact.does}</small>
            </span>
            <button type="button" className="cs-go" disabled={!canBuyArtifact(s)} aria-label={`Buy the ${artifact.name}`} onClick={() => onChange(buyArtifact(s))}>
              Buy
            </button>
          </div>
          <CostRows rows={price.map(([r, need]) => ({ glyph: r, name: RES.find((x) => x.id === r)!.name, have: s.stores[r], need }))} />
        </div>
      )}
      {sale && (
        <div className="cs-card cs-build">
          <div className="cs-line">
            <Mark id={sale.id} size={30} />
            <span className="cs-slot-text">
              <strong>{partDef(sale.id).name}</strong>
              <small>{partDef(sale.id).does}</small>
            </span>
            <button type="button" className="cs-go" disabled={!canBuyPart(s)} aria-label={`Buy the ${partDef(sale.id).name.toLowerCase()}`} onClick={() => onChange(buyPart(s))}>
              Buy
            </button>
          </div>
          <CostRows rows={(Object.entries(sale.cost) as [ResId, number][]).map(([r, need]) => ({ glyph: r, name: RES.find((x) => x.id === r)!.name, have: s.stores[r], need }))} />
        </div>
      )}
      {odd &&
        row(
          'ask',
          <>
            <Glyph id={odd.id} size={18} />
            <span className="cs-slot-text">Ask about the {odd.name.toLowerCase()}</span>
          </>,
          <button type="button" className="cs-plain" disabled={!canDeal(s)} onClick={() => setSaid(def.odd)}>
            Ask
          </button>,
        )}
      {bed &&
        row(
          'bed',
          <>
            <Glyph id="bed" size={18} />
            <span className="cs-slot-text">Offer them the spare bed</span>
          </>,
          <button
            type="button"
            className="cs-plain"
            disabled={!canDeal(s)}
            onClick={() => {
              const next = offerBed(s);
              if (next === s) return setSaid(def.leaves);
              onChange(next);
              onClose();
            }}
          >
            Offer
          </button>,
        )}
      <p className="cs-soft">
        {!canDeal(s) ? 'Go to camp to trade, or make someone the Trader.' : trader ? `${trader.name} does the bartering.` : 'Someone with more Wits as the Trader would get a better deal.'}
      </p>
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Goodbye
        </button>
      </div>
    </Sheet>
  );
}
