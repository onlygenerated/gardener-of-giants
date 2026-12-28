import { useEffect, useState, type ReactNode } from 'react';
import type { KindId } from '../../fight/rules';
import { creatureURL, giant } from './art';
import { personImage } from './people';

const faces = new Map<KindId, string>();
/** A creature or a person, standing. */
export function Face({ kind, className = '' }: { kind: KindId; className?: string }) {
  const [url, setURL] = useState(faces.get(kind));
  useEffect(() => {
    let on = true;
    const known = faces.get(kind);
    if (known) setURL(known);
    else void creatureURL(kind).then((u) => { faces.set(kind, u); if (on) setURL(u); });
    return () => { on = false; };
  }, [kind]);
  return <span className={`frontier-face ${className}`}>{url && <img src={url} alt="" draggable={false} />}</span>;
}
let giantURL = '';
/** The living giant, as it stands on the map. */
export function GiantFace({ className = '' }: { className?: string }) {
  if (!giantURL) {
    const image = document.createElement('canvas');
    image.width = 620;
    image.height = 420;
    const c = image.getContext('2d')!;
    c.scale(3, 3);
    giant(c, { x: 103, y: 98 }, 500);
    giantURL = image.toDataURL();
  }
  return <span className={`frontier-face ${className}`}><img src={giantURL} alt="" draggable={false} /></span>;
}
const people = new Map<string, string>();
export function PersonFace({ name }: { name: string }) {
  let url = people.get(name);
  if (!url) people.set(name, (url = personImage(name).toDataURL()));
  return <span className="frontier-face"><img src={url} alt="" draggable={false} /></span>;
}

/** One line: name, bar, number. */
export function Bar({ name, value, max, tone = 'good', text }: { name?: string; value: number; max: number; tone?: 'good' | 'bad' | 'gold'; text?: string }) {
  return (
    <div className="frontier-bar">
      {name && <span>{name}</span>}
      <i><b className={`is-${tone}`} style={{ width: `${Math.max(0, Math.min(1, value / Math.max(1, max))) * 100}%` }} /></i>
      <em>{text ?? `${value}/${max}`}</em>
    </div>
  );
}

const ICONS: Record<string, string> = {
  food: 'M12 7C6 3 3 9 5 14S10 21 12 20S17 20 19 14S18 3 12 7ZM12 7Q12 3 15 2',
  wood: 'M4 8H17V16H4ZM17 8A3 4 0 0 1 17 16A3 4 0 0 1 17 8M7 11H12',
  resin: 'M12 3Q19 12 18 16A6 6 0 0 1 6 16Q5 12 12 3ZM9 16Q10 18 12 18',
  tusk: 'M5 4Q5 17 20 19Q12 14 11 4Z',
  hide: 'M6 4L9 7H15L18 4L20 9L17 12L19 20L12 17L5 20L7 12L4 9Z',
  venom: 'M9 3H15M10 3V9L5 18Q5 21 8 21H16Q19 21 19 18L14 9V3M7 15H17',
  shell: 'M12 4Q20 6 19 14Q17 20 12 21Q7 20 5 14Q4 6 12 4ZM12 4V21M6 11L12 14L18 11',
};
export function Icon({ id }: { id: string }) {
  return <svg className="frontier-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[id]} /></svg>;
}
export function Stat({ id, name, n, more }: { id: string; name: string; n: number; more?: number }) {
  return (
    <span className="frontier-stat" title={name}>
      <Icon id={id} />
      <small>{name}</small>
      <b>{n}</b>
      {more !== undefined && <em className={more < 0 ? 'is-bad' : ''}>{more >= 0 ? '+' : ''}{more}</em>}
    </span>
  );
}

export interface Toast { id: number; text: string; tone: 'good' | 'bad' | 'plain' }
/** News over the map: the newest two, each for a few seconds. */
export function Toasts({ news, onPick }: { news: Toast[]; onPick(id: number): void }) {
  const [gone, setGone] = useState(0);
  const last = news.at(-1)?.id ?? 0;
  useEffect(() => {
    if (last <= gone) return;
    const t = setTimeout(() => setGone(last), 5200);
    return () => clearTimeout(t);
  }, [last, gone]);
  return (
    <div className="frontier-toasts" role="status">
      {news.filter((n, i) => n.id > gone && !news.some((m, j) => j > i && m.text === n.text)).slice(-2).map((n) => (
        <button key={n.id} type="button" className={`is-${n.tone}`} onClick={() => { onPick(n.id); setGone(n.id); }}>{n.text}</button>
      ))}
    </div>
  );
}

export function Over({ title, children, onAgain, onSame }: { title: string; children: ReactNode; onAgain(): void; onSame(): void }) {
  return (
    <div className="frontier-over">
      <div>
        <h2>{title}</h2>
        {children}
        <p className="frontier-row">
          <button type="button" onClick={onAgain}>New land</button>
          <button type="button" onClick={onSame}>Same land again</button>
        </p>
      </div>
    </div>
  );
}
