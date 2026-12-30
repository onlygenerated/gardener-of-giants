import { createContext, type ReactNode } from 'react';
import { armorById } from '../camp/items';
import { halves, perDay } from '../econ/advisor';
import { ECON, RES, type Cost, type ResId } from '../econ/data';
import {
  armorEnough, armorPick, armorRate, canArmor, canCraft, canOrder, canPay, craftNext, craftPick, craftRate, forage, goodCost, isHungry, moveBlock, movePerson, ordersOf, rangerSlows, setArmor, setCraft, setOrder, type Econ,
} from '../econ/economy';
import { ARMOR } from '../econ/gear';
import { BASICS, GOODS, type Attribute, type CampJob, type Job, type Person } from '../econ/people';
import { useKept } from '../notes/scene';
import { CostBars, Sheet } from './EconCamp';
import { GOOD_GLYPH, Glyph, type GlyphId } from './EconIcons';
import { Bar, days } from './EconDepth';
import { Lines, Tag, armorLines } from './Stats';

// The four camp jobs (economy sandbox): what each is, what whoever has it is doing now, and the sheets to choose what the
// Crafter and the Armorer make and what the Trader orders.

export const CAMP_JOBS: { id: CampJob; name: string; ask: string; does: string; glyph: GlyphId }[] = [
  { id: 'crafter', name: 'Crafter', ask: 'Who crafts?', does: 'Makes salves, bombs and torches', glyph: 'jar' },
  { id: 'armorer', name: 'Armorer', ask: 'Who makes armor?', does: 'Makes armor, and fixes the tools', glyph: 'armor' },
  { id: 'ranger', name: 'Ranger', ask: 'Who ranges?', does: 'Slows infestations, and forages', glyph: 'tabCamp' },
  { id: 'trader', name: 'Trader', ask: 'Who trades?', does: 'Gets better trades, and more visitors', glyph: 'swap' },
];

/** A job any number of people can share, on top of the camp's four. The game has none; a run adds its roles. */
export interface SharedJob {
  id: Job;
  name: string;
  ask: string;
  does: string;
  glyph: GlyphId;
  uses: Attribute;
  /** What someone would bring to it, for choosing between people. */
  brings(who: Person): string;
  /** What it is doing now. */
  work(): ReactNode;
}
export interface Shared {
  jobs: SharedJob[];
  /** What one of the camp's four jobs does about the giant, once a run knows of one. */
  about?(job: CampJob): string | undefined;
  /** Which jobs against the giant an attribute speeds up. */
  helps?(attribute: Attribute): string | undefined;
  /** More about someone, on their page. */
  page?(who: Person): ReactNode;
  block(s: Econ, id: string, job: Job): string | null;
  move(s: Econ, id: string, job: Job): Econ;
}
export const SharedJobs = createContext<Shared>({ jobs: [], block: () => null, move: (s) => s });
export const sharedJob = (shared: Shared, job: Job) => shared.jobs.find((j) => j.id === job);
export const blockFor = (shared: Shared, s: Econ, id: string, job: Job, onto?: string) => (sharedJob(shared, job) ? shared.block(s, id, job) : moveBlock(s, id, job, onto));
export const moveFor = (shared: Shared, s: Econ, id: string, job: Job, onto?: string) => (sharedJob(shared, job) ? shared.move(s, id, job) : movePerson(s, id, job, onto));

const percent = (n: number) => `${Math.round(n * 100)}%`;
const joined = (all: string[]) => all.map((x, i) => (i ? x.toLowerCase() : x)).join(', ');

/** What only someone this good can do at a job, for choosing between people. */
export function unlocks(s: Econ, job: CampJob, who: Person): string {
  if (job === 'crafter') return joined(GOODS.filter((g) => g.knack && canCraft(who, g)).map((g) => g.name)) || 'Only the basics';
  if (job === 'armorer') return joined(ARMOR.filter((a) => canArmor(who, a)).map((a) => armorById(a.id).name)) || 'Only fixes tools';
  if (job === 'ranger') return `Slows infestations ${percent(rangerSlows(s, who))}, brings ${halves(who.attributes.agility * ECON.rangerBrings)} a day`;
  const { orderAt, metalAt, artifactAt } = ECON.trader;
  return joined([[orderAt, 'Takes orders'], [metalAt, 'Iron and silk'], [artifactAt, 'Artifacts']].flatMap(([n, what]) => (who.attributes.wits >= Number(n) ? [String(what)] : []))) || 'Only trades';
}

interface Props {
  s: Econ;
  onChange(next: Econ): void;
}

/** What someone at a camp job is doing, with a way to change it. */
export function JobWork({ s, job, who, onChange }: Props & { job: CampJob; who: Person }) {
  const [open, setOpen] = useKept(`job.${job}`, false);
  const hungry = isHungry(s);
  const change = (label: string) => (
    <button type="button" className="cs-plain" onClick={() => setOpen(true)}>
      {label}
    </button>
  );
  const close = () => setOpen(false);
  /** The thing being made: how far it is and how long it still takes, or what holds it up. */
  const making = (glyph: GlyphId, name: string, share: number, left: number, stop: string) => (
    <div className="st-costs st-yield" role="list">
      <Bar glyph={glyph} name={name} share={Math.min(1, share)}>
        {hungry ? 'Too hungry' : stop || `${days(Math.max(1, Math.ceil(left - 1e-6)))} left`}
      </Bar>
    </div>
  );
  let body: ReactNode;
  if (job === 'crafter') {
    const pick = craftPick(s, who);
    const next = craftNext(s, who);
    const on = next ?? pick;
    const full = (pick ? [pick] : BASICS).every((g) => s.goods[g.id] >= ECON.goodsKept);
    body = (
      <>
        {on ? making(GOOD_GLYPH[on.id], on.name, s.crafting / on.work, (on.work - s.crafting) / craftRate(who), next ? '' : full ? 'Enough' : 'Short') : making('jar', 'Basics', 0, 0, full ? 'Enough' : 'Short')}
        {change(pick ? 'Make something else' : 'Choose what to make')}
        {open && <CraftSheet s={s} who={who} onChange={onChange} onClose={close} />}
      </>
    );
  } else if (job === 'armorer') {
    const pick = armorPick(s, who);
    body = (
      <>
        {pick && making('armor', armorById(pick.id).name, s.armoring, (1 - s.armoring) / armorRate(who), armorEnough(s, pick.id) ? 'Enough' : canPay(s, pick.cost) ? '' : 'Short')}
        {change(pick ? 'Make something else' : 'Choose what to make')}
        {open && <ArmorerSheet s={s} who={who} onChange={onChange} onClose={close} />}
      </>
    );
  } else if (job === 'ranger') {
    const found = forage(s, who)!;
    body = hungry ? (
      <Tag tone="bad">Too hungry to range</Tag>
    ) : (
      <Lines
        lines={[
          { glyph: 'claws', name: 'Infestations', value: `${percent(rangerSlows(s, who))} slower` },
          { glyph: found.id, name: `${RES.find((r) => r.id === found.id)!.name} a day`, value: perDay(found.amount) },
        ]}
      />
    );
  } else {
    const order = s.order && canOrder(s, s.order) ? RES.find((r) => r.id === s.order)! : null;
    body = (
      <>
        {order && <Lines lines={[{ glyph: order.id, name: 'Ordered', value: order.name }]} />}
        {ordersOf(s).length ? change(order ? 'Order something else' : 'Order something') : <small className="cs-soft">Takes orders with Wits {ECON.trader.orderAt}</small>}
        {open && <OrderSheet s={s} onChange={onChange} onClose={close} />}
      </>
    );
  }
  return <div className="cs-mine">{body}</div>;
}

interface Choice {
  id: string | null;
  name: string;
  glyph: GlyphId;
  does?: string;
  /** How long one takes this person. */
  time?: number;
  have?: number;
  cost?: Cost;
  /** What they lack for it. */
  needs?: string;
  lines?: ReactNode;
}

/** Things to make: one tap chooses. */
const ChoiceSheet = ({ s, title, choices, on, onPick, onClose }: { s: Econ; title: string; choices: Choice[]; on: string | null; onPick(id: string | null): void; onClose(): void }) => (
  <Sheet title={title} onClose={onClose}>
    <div className="cs-pick">
      {choices.map((c) => (
        <button key={c.id ?? 'none'} type="button" className={`cs-card cs-gear${c.id === on ? ' is-open' : ''}${c.needs ? ' is-locked' : ''}`} aria-pressed={c.id === on} disabled={!!c.needs} onClick={() => (onPick(c.id), onClose())}>
          <span className="cs-line">
            <Glyph id={c.glyph} size={20} />
            <strong>{c.name}</strong>
            <span className="cs-gap" />
            {c.id === on && <Glyph id="check" size={18} className="is-good" />}
          </span>
          {c.does && <span className="cs-words">{c.does}</span>}
          {c.lines}
          {c.have !== undefined && <Lines lines={[{ glyph: 'chest', name: 'At camp', value: c.have }, ...(c.time ? [{ glyph: 'sun' as const, name: 'Time', value: `${c.time < 1 ? 'Under 1 day' : `${halves(c.time)} ${Number(halves(c.time)) === 1 ? 'day' : 'days'}`}` }] : [])]} />}
          {c.cost && <CostBars s={s} cost={c.cost} />}
          {c.needs && <small>{c.needs}</small>}
        </button>
      ))}
    </div>
    <div className="cs-buttons">
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  </Sheet>
);

interface SheetProps extends Props {
  who: Person;
  onClose(): void;
}

function CraftSheet({ s, who, onChange, onClose }: SheetProps) {
  const choices: Choice[] = [
    { id: null, name: 'Basics', glyph: 'jar', does: 'Salves, bombs and torches, whichever runs low' },
    ...GOODS.map((g) => ({
      id: g.id, name: g.name, glyph: GOOD_GLYPH[g.id], does: g.does, have: s.goods[g.id], cost: goodCost(g.id, who),
      ...(canCraft(who, g) ? { time: g.work / craftRate(who) } : { needs: `Needs Knack ${g.knack}` }),
    })),
  ];
  return <ChoiceSheet s={s} title={`What does ${who.name} make?`} choices={choices} on={craftPick(s, who)?.id ?? null} onPick={(id) => onChange(setCraft(s, id as (typeof GOODS)[number]['id'] | null))} onClose={onClose} />;
}

function ArmorerSheet({ s, who, onChange, onClose }: SheetProps) {
  const choices: Choice[] = [
    { id: null, name: 'Nothing', glyph: 'tools', does: 'Only fixes the tools, as they do every day' },
    ...ARMOR.map((a) => {
      const def = armorById(a.id);
      return { id: a.id, name: def.name, glyph: 'armor' as const, lines: <Lines lines={armorLines(def)} />, have: s.armors[a.id] ?? 0, cost: a.cost, ...(canArmor(who, a) ? { time: 1 / armorRate(who) } : { needs: `Needs Strength ${a.strength}` }) };
    }),
  ];
  return <ChoiceSheet s={s} title={`What does ${who.name} make?`} choices={choices} on={armorPick(s, who)?.id ?? null} onPick={(id) => onChange(setArmor(s, id))} onClose={onClose} />;
}

export function OrderSheet({ s, onChange, onClose, title = 'What should the next visitor bring?' }: Props & { onClose(): void; title?: string }) {
  const choices: Choice[] = [
    { id: null, name: 'Nothing', glyph: 'swap', does: 'Visitors bring what they like' },
    ...ordersOf(s).map((r: ResId) => ({ id: r, name: RES.find((x) => x.id === r)!.name, glyph: r, have: s.stores[r] })),
  ];
  return <ChoiceSheet s={s} title={title} choices={choices} on={s.order} onPick={(id) => onChange(setOrder(s, id as ResId | null))} onClose={onClose} />;
}
