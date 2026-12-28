import { useState } from 'react';
import { Icon } from './bits';
import { Guards, Slide, openBuilds, wayThere } from './parts';
import { GOODS, canPay, keeperOf, squadHurt, walkDays, type Game, type Place } from './world';

interface Job {
  id: string;
  icon: string;
  title: string;
  line: string;
  button: string;
  run(el: HTMLElement): void;
  /** Leaves the list with a flick. Setting out does not: the screen itself moves. */
  flick?: boolean;
}

/** The few things worth doing now, each with the one button that does it. */
export function JobList({ game, go, rest = true, most = 9 }: { game: Game; go(p: Place, el: HTMLElement): void; rest?: boolean; most?: number }) {
  const { w } = game;
  const [leaving, setLeaving] = useState<string | null>(null);
  const jobs: Job[] = [];
  const free = w.people.filter((p) => !p.keeps);
  for (const p of w.places.filter((x) => x.cleared && !keeperOf(w, x.id))) {
    const best = free.sort((a, b) => b.skill[p.good] - a.skill[p.good])[0];
    if (!best || !best.skill[p.good]) continue;
    free.splice(free.indexOf(best), 1);
    const good = GOODS.find((g) => g.id === p.good)!.name.toLowerCase();
    jobs.push({ id: `keep${p.id}`, icon: p.good, title: p.name, line: `${best.name} would add ${best.skill[p.good]} ${good} a day`, button: `Send ${best.name}`, run: () => game.keep(best.id, p.id), flick: true });
  }
  for (const b of openBuilds(w)) if (canPay(w, b)) jobs.push({ id: b.id, icon: 'build', title: b.name, line: b.line, button: 'Build', run: () => game.build(b), flick: true });
  if (rest && squadHurt(w)) {
    const low = Math.min(...Object.values(w.health));
    jobs.push({ id: 'rest', icon: 'rest', title: 'The squad is hurt', line: `Lowest health ${low}`, button: 'Rest a day', run: () => game.rest() });
  }
  const next = w.places.filter((p) => !p.cleared).sort((a, b) => a.foes.length - b.foes.length || walkDays(w, a.id) - walkDays(w, b.id)).slice(0, 2);
  const act = (j: Job, el: HTMLElement) => {
    if (!j.flick) return j.run(el);
    setLeaving(j.id);
    setTimeout(() => {
      j.run(el);
      setLeaving(null);
    }, 230);
  };
  return (
      <Slide className="feel-jobs">
        {jobs.slice(0, Math.max(1, most - next.length)).map((j) => (
          <div key={j.id} data-slide={j.id} className={`feel-job${leaving === j.id ? ' is-leaving' : ''}`}>
            <Icon name={j.icon} size={28} />
            <span>
              <b>{j.title}</b>
              <small>{j.line}</small>
            </span>
            <button type="button" disabled={leaving !== null} onClick={(e) => act(j, e.currentTarget)}>
              {j.button}
            </button>
          </div>
        ))}
        {next.map((p) => (
          <div key={p.id} data-slide={p.id} className="feel-job is-place">
            <Guards p={p} />
            <span>
              <b>{p.name}</b>
              <small>{wayThere(w, p)} away</small>
            </span>
            <button type="button" onClick={(e) => go(p, e.currentTarget)}>
              Set out
            </button>
          </div>
        ))}
        {!next.length && <p data-slide="done">Every place is yours.</p>}
      </Slide>
  );
}
