import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BODY_BOX, paintGiant } from './giant';
import { GoodLines, drawGood } from './goods';
import { dist, hexPath, key, same, toHex, type Hex } from './lib';
import { cart, fern, ground, label, makeCache, person, rock, type Dress } from './paint';
import { KINDS, RIVAL, SIZE, at, canCut, cellAt, guarded, load, nextTurn, packWorth, play, reach, rivalsStart, shoveRange, shoveStop, steps, talk, think, unitAt, wake, type Kind, type Move, type Rivals as Game, type Say, type Unit } from './rivals';
import { Face } from './Rot';
import { Card, Shell } from './Shell';
import { Stage } from './Stage';

const DRESS: Record<Kind, Dress> = {
  ox: { cloak: '#c98d2e', trim: '#5a3110', skin: '#8a5a3c', hat: 'hair', tool: 'axe', big: 1.18 },
  runner: { cloak: '#e0a53a', trim: '#fff1c9', skin: '#c08457', hat: 'crest', tool: 'knife', big: 0.92 },
  cutter: { cloak: '#d59a3a', trim: '#7a2f1c', skin: '#d6a27a', hat: 'hair', hair: '#7b3f22', tool: 'saw' },
  hook: { cloak: '#c7862a', trim: '#e8dcc0', skin: '#6d452f', hat: 'hood', tool: 'spear' },
  packer: { cloak: '#d9a546', trim: '#5f7f3b', skin: '#b97f57', hat: 'straw', tool: 'pack' },
  red: { cloak: '#b33a2a', trim: '#ecd29c', skin: '#c98d62', hat: 'helm', tool: 'knife' },
  redOx: { cloak: '#8f2620', trim: '#ecd29c', skin: '#9a6846', hat: 'helm', tool: 'axe', big: 1.18 },
  choir: { cloak: '#d9d0b4', trim: '#4a3428', skin: '#6d452f', hat: 'helm', tool: 'saw' },
  moth: { cloak: '#8f4f8a', trim: '#f0c24a', skin: '#c08457', hat: 'crest', tool: 'lantern', big: 0.88 },
  reed: { cloak: '#2f7f8d', trim: '#d5e08a', skin: '#8a5a3c', hat: 'hood', tool: 'knife', big: 0.9 },
};
const BOX = { x0: -222, y0: -384, x1: 222, y1: 384 };
interface Pop extends Say {
  born: number;
}

export function Rivals({ seed, onRestart }: { seed: number; onRestart(): void }) {
  const [game, setGame] = useState<Game>(() => rivalsStart(seed));
  const [who, setWho] = useState<number | null>(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // Nothing in your turn is hidden or random, so all of it can be taken back.
  const [before, setBefore] = useState<Game[]>([]);
  const cache = useRef([makeCache(), makeCache()]);
  const pops = useRef<Pop[]>([]);
  const seenAt = useRef(new Map<number, { x: number; y: number; way: Hex[] }>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const mine = who === null ? null : game.units[who]!;
  const ways = useMemo(() => (mine && !mine.moved && !busy ? steps(game, mine) : null), [game, mine, busy]);
  const hints = useMemo(() => (busy || game.over ? [] : game.units.filter((u) => u.crew > 0).map((u) => ({ u, m: think(game, u.id) }))), [game, busy]);

  /** Everything the picked person could do on a hex: where they would stand, and what they would do there. */
  const option = useCallback(
    (g: Game, u: Unit, h: Hex): Move | string | null => {
      const w = u.moved ? null : steps(g, u);
      const stand = (range: number, not?: Hex) => {
        const list = [u.h, ...(w ? [...w.values()].filter((s) => s.d > 0 && s.d < 99).map((s) => s.h) : [])].filter((x) => dist(x, h) <= range && !(not && same(not, x)));
        return list.sort((a, b) => (same(a, u.h) ? -1 : 0) - (same(b, u.h) ? -1 : 0) || dist(b, h) - dist(a, h) || (w?.get(key(a))?.d ?? 0) - (w?.get(key(b))?.d ?? 0));
      };
      const foe = unitAt(g, h);
      if (foe && foe.crew !== u.crew) {
        if (u.acted) return `${u.name} has already acted`;
        if (u.dazed) return `${u.name} is dazed`;
        const why = shoveStop(g, u, foe);
        if (why) return why;
        const go = stand(shoveRange(u), h)[0];
        return go ? { go, act: { kind: 'shove', id: foe.id } } : `${foe.name} is too far away`;
      }
      const c = cellAt(g, h);
      if (c?.bloat && !u.acted && !u.dazed) {
        const go = stand(2, h)[0];
        if (go) return { go, act: { kind: 'burst', h } };
      }
      if (c && c.good && c.left > 0 && !u.acted && !u.dazed) {
        if (canCut(g, u, c)) {
          const go = stand(1).sort((a, b) => (same(a, u.h) ? -1 : 0) - (same(b, u.h) ? -1 : 0) || dist(a, h) - dist(b, h))[0];
          if (go) return { go, act: { kind: 'cut', h } };
        } else if (!w?.has(key(h))) return `${u.name} has no room for that`;
      }
      const s = w?.get(key(h));
      if (s && s.d > 0 && s.d < 99) return { go: h, act: null };
      if (g.carts[0] && same(h, g.carts[0])) {
        const go = stand(1)[0];
        if (go) return { go, act: null };
      }
      return null;
    },
    [],
  );

  const show = (say: Say[]) => {
    const now = performance.now();
    say.forEach((s, i) => pops.current.push({ ...s, born: now + 250 + i * 130 }));
    pops.current = pops.current.filter((p) => now - p.born < 2000);
  };
  const run = (g: Game, id: number, m: Move) => {
    const r = play(g, id, m);
    const s = seenAt.current.get(id);
    if (s) {
      s.way = r.path.slice(1);
      // A shove is a jump at the other person, who slides away from it.
      if (m.act?.kind === 'shove') s.way.push(g.units[m.act.id]!.h, r.g.units[id]!.h);
    }
    show(r.say);
    return r.g;
  };

  const tap = (x: number, y: number) => {
    if (busy || game.over) return;
    const h = toHex(x, y, SIZE);
    const u = unitAt(game, h);
    setNote('');
    if (u?.crew === 0 && u.id !== who) return setWho(u.id);
    if (!mine) return;
    const m = option(game, mine, h);
    if (typeof m === 'string') return setNote(m);
    if (!m) return;
    const g = run(game, mine.id, m);
    setBefore([...before, game]);
    setGame(g);
    const me = g.units[mine.id]!;
    if (me.acted || (me.moved && me.dazed)) setWho(g.units.find((o) => o.crew === 0 && !o.acted && !(o.moved && o.dazed))?.id ?? mine.id);
  };

  const endTurn = async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let g = wake(game, 0);
    setBefore([]);
    setAsking(false);
    setNote('');
    for (const crew of [1, 2]) {
      setBusy(`${game.crews[crew]!.name}...`);
      for (const u of g.units.filter((x) => x.crew === crew)) {
        g = run(g, u.id, think(g, u.id));
        setGame(g);
        await wait(520);
        if (!alive.current) return;
      }
      g = wake(g, crew);
    }
    const n = nextTurn(g);
    show(n.say);
    setGame(n.g);
    setBusy(null);
    setWho(n.g.units.find((u) => u.crew === 0)!.id);
  };

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, t: number) => {
      const wide = { x0: -900, y0: -560, x1: 900, y1: 560 };
      cache.current[0]!(ctx, 'g', wide, (c) => {
        ground(c, wide, '#7f9258', '#66794a', '#9dae6d');
        for (const [x, y, s] of [[-330, -60, 26], [340, -260, 28], [-420, 240, 30], [420, 260, 26]] as const) rock(c, x, y, s);
      }, 1.4);
      cache.current[1]!(ctx, `${game.turn}`, BODY_BOX, (c) => {
        const bad = (id: string) => {
          const list = Object.values(game.cells).filter((x) => x.part === id && x.until !== null);
          return list.length ? list.filter((x) => game.turn >= x.until!).length / list.length : game.turn / 30;
        };
        paintGiant(c, (id) => ({ skin: 'hide', rot: 0.8 * bad(id) }), { wound: game.wound });
      });
      for (const c of Object.values(game.cells)) {
        const p = at(c.h);
        const done = !c.bloat && (!c.good || c.left <= 0);
        const spoiled = c.until !== null && game.turn > c.until;
        hexPath(ctx, p.x, p.y, SIZE - 2);
        if (done) {
          ctx.fillStyle = spoiled ? 'rgba(66,54,72,0.72)' : 'rgba(96,38,34,0.72)';
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(16,26,22,0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      for (const k of Object.keys(game.field)) {
        if (game.cells[k]) continue;
        const [q, r] = k.split(',').map(Number);
        const p = at({ q: q!, r: r! });
        hexPath(ctx, p.x, p.y, SIZE - 2);
        ctx.strokeStyle = 'rgba(40,50,24,0.16)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (ways && mine) {
        for (const w of ways.values()) {
          if (w.d === 0 || w.d > 90) continue;
          const p = at(w.h);
          hexPath(ctx, p.x, p.y, SIZE - 3);
          ctx.fillStyle = 'rgba(255,238,170,0.24)';
          ctx.fill();
        }
      }
      if (mine && !busy) {
        // What this person can work on from where they could stand.
        for (const c of Object.values(game.cells)) {
          const m = !mine.acted ? option(game, mine, c.h) : null;
          if (!m || typeof m === 'string' || !m.act) continue;
          const p = at(c.h);
          hexPath(ctx, p.x, p.y, SIZE - 4);
          ctx.strokeStyle = m.act.kind === 'burst' ? '#e6f07a' : '#ffe08a';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
      for (const c of Object.values(game.cells)) {
        const p = at(c.h);
        if (c.bloat) {
          const s = 1 + 0.06 * Math.sin(t * 3);
          ctx.fillStyle = '#5f6d17';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 25 * s, 0, 7);
          ctx.fill();
          ctx.fillStyle = '#b9c94a';
          ctx.beginPath();
          ctx.arc(p.x - 2, p.y - 3, 21 * s, 0, 7);
          ctx.fill();
          ctx.fillStyle = '#e8f08e';
          ctx.beginPath();
          ctx.arc(p.x - 8, p.y - 10, 6 * s, 0, 7);
          ctx.fill();
          continue;
        }
        if (!c.good || c.left <= 0) continue;
        const crowded = !!unitAt(game, c.h);
        const y = p.y + (crowded ? 20 : 0);
        const big = c.good === 'heart';
        const beat = big ? 1 + 0.07 * Math.sin(t * 3) : 1;
        if (!crowded || big) {
          ctx.fillStyle = 'rgba(26,20,16,0.62)';
          ctx.beginPath();
          ctx.arc(p.x, y, big ? 25 : 18, 0, 7);
          ctx.fill();
        }
        drawGood(ctx, c.good, p.x - (big ? 0 : 5), y, (big ? 36 : crowded ? 16 : 23) * beat);
        if (big && c.cover) {
          ctx.strokeStyle = '#f3e9cf';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          for (let i = 0; i < c.cover; i++) {
            ctx.beginPath();
            ctx.moveTo(p.x - 23, p.y - 12 + i * 12);
            ctx.quadraticCurveTo(p.x, p.y - 20 + i * 12, p.x + 23, p.y - 12 + i * 12);
            ctx.stroke();
          }
        }
        if (!big) label(ctx, `${c.left}`, p.x + 11, y + 7, 15);
        const soon = c.until !== null && c.until - game.turn <= 1 && !big;
        if (soon) {
          for (let i = 0; i < 5; i++) {
            ctx.fillStyle = '#1c1916';
            ctx.fillRect(p.x + Math.cos(t * 2.3 + i * 1.7) * 22, p.y + Math.sin(t * 2.9 + i * 2.1) * 18, 3, 3);
          }
          hexPath(ctx, p.x, p.y, SIZE - 5);
          ctx.strokeStyle = '#b08ac0';
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      for (const [k, d] of Object.entries(game.drops)) {
        const [q, r] = k.split(',').map(Number);
        const p = at({ q: q!, r: r! });
        d.slice(0, 5).forEach((g, i) => drawGood(ctx, g, p.x - 12 + (i % 3) * 12, p.y + 14 - Math.floor(i / 3) * 10, g === 'heart' ? 30 : 17));
      }
      game.carts.forEach((c, i) => {
        const p = at(c);
        cart(ctx, p.x, p.y, 28, game.crews[i]!.color, Math.ceil(game.points[i]! / 8));
      });
      // What rivals mean to do, as the board stands now.
      for (const { u, m } of hints) {
        const goal = m.act ? (m.act.kind === 'shove' ? game.units[m.act.id]!.h : m.act.h) : m.go;
        if (same(goal, u.h)) continue;
        const a = at(u.h);
        const b = at(goal);
        const bad = m.act?.kind === 'shove';
        ctx.strokeStyle = game.crews[u.crew]!.color;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = bad ? 4 : 2.5;
        ctx.setLineDash([3, 6]);
        ctx.lineDashOffset = -t * 14;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo((a.x + b.x) / 2 + 10, (a.y + b.y) / 2 - 14, b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        if (bad) label(ctx, '!', b.x + 18, b.y - 34, 24, '#ff8a66');
      }
      const order = [...game.units].sort((a, b) => at(a.h).y - at(b.h).y);
      for (const u of order) {
        const goal = at(u.h);
        let s = seenAt.current.get(u.id);
        if (!s) seenAt.current.set(u.id, (s = { ...goal, way: [] }));
        const aim = s.way.length ? at(s.way[0]!) : goal;
        const d = Math.hypot(aim.x - s.x, aim.y - s.y);
        const step = 9;
        if (d <= step) {
          s.x = aim.x;
          s.y = aim.y;
          s.way.shift();
        } else {
          s.x += ((aim.x - s.x) / d) * step;
          s.y += ((aim.y - s.y) / d) * step;
        }
        const spent = u.crew === 0 && !busy && u.acted;
        ctx.globalAlpha = spent ? 0.72 : 1;
        const hop = d > step ? Math.abs(Math.sin(t * 16)) * 4 : 0;
        person(ctx, s.x, s.y + 14 - hop, 50, DRESS[u.kind], t, { ring: u.id === who && !busy ? '#fff3c7' : game.crews[u.crew]!.color, down: u.dazed > 0 });
        ctx.globalAlpha = 1;
        if (u.dazed) label(ctx, 'dazed', s.x, s.y - 28, 12, '#ffe08a');
        else if (guarded(game, u) && u.pack.length) label(ctx, '◆', s.x - 17, s.y - 30, 11, '#cfe6ff');
        u.pack.slice(0, 7).forEach((g, i) => drawGood(ctx, g, s.x + 14 + (i % 2) * 10, s.y + 8 - Math.floor(i / 2) * 11, g === 'heart' ? 26 : 14));
      }
      const now = performance.now();
      for (const p of pops.current) {
        const a = (now - p.born) / 1400;
        if (a < 0 || a > 1) continue;
        const o = at(p.h);
        ctx.globalAlpha = a < 0.7 ? 1 : (1 - a) / 0.3;
        const y = o.y - 30 - 26 * (1 - (1 - a) ** 2);
        if (p.good) drawGood(ctx, p.good, o.x + 18 + p.text.length * 2, y, 20);
        label(ctx, p.text, o.x - (p.good ? 6 : 0), y, 18, p.bad ? '#ff9f7d' : '#ffe9ae');
        ctx.globalAlpha = 1;
      }
      for (const [x, y, s] of [[-210, 380, 26], [205, 384, 24], [212, -372, 24]] as const) fern(ctx, x, y, s, t);
    },
    [game, ways, mine, busy, hints, option, who],
  );

  const most = Math.max(30, ...game.points);
  const left = game.units.filter((u) => u.crew === 0 && !u.acted && !u.dazed).length;
  const rank = [0, 1, 2].sort((a, b) => game.points[b]! - game.points[a]!);
  const place = rank.indexOf(0);
  const threat = hints.find((h) => h.m.act?.kind === 'shove' && game.units[h.m.act.id]!.crew === 0);

  return (
    <Shell
      top={
        <div className="corpses-race">
          <b>{game.over ? 'Dark' : `Turn ${game.turn} of ${RIVAL.turns}`}</b>
          {game.crews.map((c, i) => (
            <div key={c.name}>
              <span>{c.name}{game.truce[i] ? ' (peace)' : game.blame[i] ? ' (angry at others)' : ''}</span>
              <i><u style={{ width: `${Math.max(0, (game.points[i]! / most) * 100)}%`, background: c.color }} /></i>
              <b>{game.points[i]}</b>
            </div>
          ))}
        </div>
      }
      stage={<Stage draw={draw} box={BOX} minScale={0.6} focus={mine ? at(mine.h) : null} onTap={tap} label="The kill, with three crews on it" />}
      dock={
        <>
          <div className="corpses-row corpses-strip">
            {mine && (
              <p>
                <b>{KINDS[mine.kind].name}.</b> {KINDS[mine.kind].line}
                <br />
                Carries {load(mine)} of {KINDS[mine.kind].pack}, worth {packWorth(mine)}. Moves {reach(mine)}.
              </p>
            )}
            <button type="button" disabled={!!busy || !before.length || game.over} onClick={() => {
              setGame(before[before.length - 1]!);
              setBefore(before.slice(0, -1));
              setNote('');
            }}>Undo</button>
            <button type="button" disabled={!!busy || game.talked || game.over} aria-pressed={asking} onClick={() => setAsking(!asking)}>Talk</button>
          </div>
          <div className="corpses-crew">
            {game.units.filter((u) => u.crew === 0).map((u) => (
              <button key={u.id} type="button" className={u.id === who ? 'is-on' : ''} aria-pressed={u.id === who} onClick={() => setWho(u.id)}>
                <Face dress={DRESS[u.kind]} />
                <b>{u.name}</b>
                <small>{u.dazed ? 'Dazed' : u.acted ? 'Done' : u.moved ? 'Can act' : 'Ready'}</small>
              </button>
            ))}
          </div>
          <div className="corpses-row corpses-end">
            <p className={note || threat ? 'is-bad' : ''}>{note || (threat ? `${threat.u.name} means to shove ${game.units[(threat.m.act as { id: number }).id]!.name}. A mate beside them would stop it.` : game.log[0] ?? 'Tap goods to walk there and cut. Come back to the cart to score.')}</p>
            <button type="button" onClick={() => void endTurn()} disabled={!!busy || game.over}>{busy ?? `End turn${left ? ` (${left} left)` : ''}`}</button>
          </div>
        </>
      }
      float={
        asking && (
          <div className="corpses-part">
            <div className="corpses-row"><h2>Talk to a crew</h2><button type="button" className="corpses-x" aria-label="Close" onClick={() => setAsking(false)}>×</button></div>
            <p>You pay from your own score. One deal a turn.</p>
            {[1, 2].map((c) => (
              <div key={c} className="corpses-row corpses-deal">
                <b>{game.crews[c]!.name}. <small>{game.crews[c]!.line}</small></b>
                {(['truce', 'blame'] as const).map((k) => {
                  const cost = k === 'truce' ? game.crews[c]!.truce : RIVAL.blameCost;
                  return (
                    <button key={k} type="button" disabled={game.points[0]! < cost || !!game[k][c]} onClick={() => {
                      setBefore([...before, game]);
                      setGame(talk(game, c, k));
                      setAsking(false);
                    }}>{k === 'truce' ? 'Peace' : 'Turn on others'}, {cost}</button>
                  );
                })}
              </div>
            ))}
            <p className="corpses-soft">Both last {RIVAL.truce} turns.</p>
          </div>
        )
      }
    >
      {game.over && (
        <Card title={['You took the giant', 'Second best', 'Picked clean by others'][place]!} action="Play a new kill" onClose={onRestart}>
          <ul className="corpses-goods">
            {rank.map((i) => <li key={i}><span>{game.crews[i]!.name}{game.goods[i]!.heart ? ', with the heart' : ''}</span><b>{game.points[i]}</b></li>)}
          </ul>
          <h3>You took home</h3>
          <GoodLines stock={game.goods[0]!} />
        </Card>
      )}
    </Shell>
  );
}
