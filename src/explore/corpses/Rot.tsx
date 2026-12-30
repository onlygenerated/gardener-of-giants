import { useCallback, useMemo, useRef, useState } from 'react';
import { BODY_BOX, PART, PARTS, paintGiant, partAt, type PartId } from './giant';
import { GOODS, GOOD_LIST, GoodIcon, GoodLines, drawGood, type Good } from './goods';
import { beetle, cart, fern, fire, floats, ground, label, makeCache, person, rock, type Dress, type Float } from './paint';
import { EVENTS, ROT, SPOIL, TRAITS, beetlesTonight, choose, cutPlan, endDay, fresh, haul, kept, rotScore, rotStart, rotTonight, sum, topOf, workLeft, worthNow, type Hand, type RotGame, type Trait } from './rot';
import { Stage } from './Stage';
import { Bar, Card, Shell } from './Shell';

const DRESS: Record<Trait, Dress> = {
  butcher: { cloak: '#a8452f', trim: '#f0c873', skin: '#c98d62', hat: 'hair', tool: 'knife' },
  skinner: { cloak: '#2f6f6b', trim: '#e2c274', skin: '#8a5a3c', hat: 'hood', tool: 'knife' },
  sawyer: { cloak: '#6a5a86', trim: '#d9b0e0', skin: '#d6a27a', hat: 'hair', hair: '#7b3f22', tool: 'saw' },
  surgeon: { cloak: '#e2d8bd', trim: '#a8452f', skin: '#6d452f', hat: 'crest', tool: 'knife' },
  carter: { cloak: '#c58a35', trim: '#5a3a1f', skin: '#c08457', hat: 'straw', tool: 'pack' },
  warden: { cloak: '#3d5c86', trim: '#d8e3ea', skin: '#9a6846', hat: 'helm', tool: 'spear' },
  mosser: { cloak: '#5f7f3b', trim: '#d5e08a', skin: '#b97f57', hat: 'straw', tool: 'staff' },
  runner: { cloak: '#c9643d', trim: '#fff1c9', skin: '#7a4d34', hat: 'hair', tool: 'pack' },
};
/** What grows and drifts on a part once it goes bad: caps pushing up from rot 45, haze from rot 35. */
function rotting(ctx: CanvasRenderingContext2D, t: number, rotOf: (id: PartId) => number) {
  PARTS.forEach((p, n) => {
    const rot = rotOf(p.id);
    const caps = Math.floor((rot - 40) / 7);
    for (let i = 0; i < caps; i++) {
      const l = p.limbs[i % p.limbs.length]!;
      const k = ((i * 0.37 + n * 0.21) % 1) * 0.8 + 0.1;
      const a = i * 2.4 + n;
      const r = (l[4] + (l[5] - l[4]) * k) * 0.72;
      const x = l[0] + (l[2] - l[0]) * k + Math.cos(a) * r;
      const y = l[1] + (l[3] - l[1]) * k + Math.sin(a) * r;
      const s = Math.min(1, (rot - 40 - i * 7) / 14) * (6 + (i % 3) * 2.5);
      ctx.fillStyle = '#efe3c4';
      ctx.fillRect(x - s * 0.22, y - s * 0.4, s * 0.44, s * 1.1);
      ctx.fillStyle = i % 2 ? '#d0603f' : '#c94f8c';
      ctx.beginPath();
      ctx.ellipse(x, y - s * 0.35, s, s * 0.75, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath();
      ctx.arc(x - s * 0.35, y - s * 0.62, s * 0.15, 0, 7);
      ctx.arc(x + s * 0.3, y - s * 0.72, s * 0.13, 0, 7);
      ctx.fill();
    }
    const haze = Math.max(0, Math.min(1, (rot - 35) / 50));
    if (!haze) return;
    for (let i = 0; i < 3; i++) {
      const up = (t * 0.16 + i / 3 + n * 0.17) % 1;
      const x = p.at.x + (i - 1) * 24 + Math.sin(t * 0.9 + i * 2 + up * 5) * 9;
      ctx.strokeStyle = i % 2 ? `rgba(196,150,214,${haze * 0.5 * Math.sin(up * Math.PI)})` : `rgba(190,206,96,${haze * 0.55 * Math.sin(up * Math.PI)})`;
      ctx.lineWidth = 7 + i * 2;
      ctx.lineCap = 'round';
      const y = p.at.y + 10 - up * 80;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 13, y - 12, x - 13, y - 24, x + 5, y - 38);
      ctx.stroke();
    }
  });
}
const BOX = { x0: -222, y0: -368, x1: 222, y1: 372 };
const CART = { x: -168, y: 346 };
const WATCH = { x: 168, y: 340 };
const WET: Record<string, string> = { 'Cold rain': '#7fa6bd', Mild: '#b9c48f', Warm: '#eec05f', Hot: '#e07a3c' };

function rotColor(r: number) {
  return r < 25 ? '#5c9a58' : r < 50 ? '#c9a13a' : r < 75 ? '#c26a34' : '#7d5a80';
}

export function Rot({ seed, onRestart }: { seed: number; onRestart(): void }) {
  const [game, setGame] = useState<RotGame>(() => rotStart(seed));
  const [who, setWho] = useState<number | null>(0);
  const [part, setPart] = useState<PartId | null>(null);
  const [night, setNight] = useState<{ from: number; next: RotGame } | null>(null);
  const [report, setReport] = useState(false);
  const [details, setDetails] = useState(false);
  const cache = useRef([makeCache(), makeCache()]);
  const sparks = useRef<Float[]>([]);

  const spots = useMemo(() => {
    const m = new Map<number, { x: number; y: number }>();
    const used: Record<string, number> = {};
    for (const h of game.hands) {
      if (!h.job) continue;
      const k = h.job.kind === 'cart' || h.job.kind === 'watch' ? h.job.kind : h.job.part;
      const n = (used[k] = (used[k] ?? 0) + 1) - 1;
      const at = h.job.kind === 'cart' ? CART : h.job.kind === 'watch' ? WATCH : PART[h.job.part].at;
      const off = [[0, 0], [30, 6], [-30, 6], [15, -20], [-15, -20], [0, 26]][n]!;
      m.set(h.id, { x: at.x + off[0]!, y: at.y + off[1]! + (h.job.kind === 'cart' ? 24 : 10) });
    }
    return m;
  }, [game.hands]);

  const give = (id: number, job: Hand['job']) => {
    const hands = game.hands.map((h) => (h.id === id ? { ...h, job } : h));
    setGame({ ...game, hands });
    // The next person without a job is picked for you, so placing five people takes five taps.
    setWho(hands.find((h) => !h.job)?.id ?? null);
  };

  const tap = (x: number, y: number) => {
    if (night || game.over) return;
    if (Math.hypot(x - CART.x, y - CART.y) < 46) return who !== null ? give(who, { kind: 'cart' }) : undefined;
    if (Math.hypot(x - WATCH.x, y - WATCH.y) < 46) return who !== null ? give(who, { kind: 'watch' }) : undefined;
    const id = partAt(x, y);
    if (!id) {
      setDetails(false);
      return setPart(null);
    }
    if (who === null || topOf(game.parts[id]) < 0) setDetails(true);
    if (who !== null && topOf(game.parts[id]) >= 0) {
      give(who, { kind: 'cut', part: id });
    }
    setPart(id);
  };

  /** The last person sent to the shown part switches between cutting it and packing it in moss. */
  const swapMoss = () => {
            const h = [...game.hands].reverse().find((x) => x.job && 'part' in x.job && x.job.part === part);
            if (!h || !part) return;
            const job: Hand['job'] = { kind: h.job!.kind === 'moss' ? 'cut' : 'moss', part };
            setGame({ ...game, hands: game.hands.map((x) => (x.id === h.id ? { ...x, job } : x)) });
          };

  const finishDay = () => {
    const next = endDay(game);
    const now = performance.now();
    setNight({ from: now, next });
    setPart(null);
    setDetails(false);
    sparks.current = next.last!.cut
      .filter((c) => c.got > 0)
      .map((c, i) => ({ x: PART[c.part].at.x, y: PART[c.part].at.y - 20 - (i % 2) * 16, text: `+${c.got} ${GOODS[c.good].name}`, color: '#ffe9ae', born: now + i * 160 }));
    for (const p of next.last!.bitten) sparks.current.push({ x: PART[p].at.x, y: PART[p].at.y, text: 'Beetles', color: '#ff9f7d', born: now + 1300 });
    if (next.last!.burst) sparks.current.push({ x: 0, y: 20, text: 'The belly bursts!', color: '#e6f07a', born: now + 1500 });
    window.setTimeout(() => {
      setGame(next);
      setNight(null);
      setReport(true);
      setWho(next.hands.find((h) => !h.job)?.id ?? null);
    }, 2300);
  };

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, t: number) => {
      const wide = { x0: -900, y0: -560, x1: 900, y1: 560 };
      cache.current[0]!(ctx, 'ground', wide, (c) => {
        ground(c, wide, '#7f9258', '#66794a', '#9dae6d');
        for (const [x, y, s] of [[-222, -330, 20], [214, -120, 17], [-216, 170, 16], [232, 120, 22], [-330, -60, 26], [340, -260, 28], [-420, 240, 30], [420, 260, 26]] as const) rock(c, x, y, s);
        // Trampled ground around the body, and where it bled.
        c.globalAlpha = 0.2;
        c.fillStyle = '#4b2a22';
        c.beginPath();
        c.ellipse(0, 0, 225, 345, 0, 0, 7);
        c.fill();
      }, 1.4);
      // At night the rot is seen to creep from today's to tomorrow's.
      const late = night ? Math.max(0, Math.min(1, ((performance.now() - night.from) / 2300 - 0.25) / 0.6)) : 0;
      const rotOf = (id: PartId) => game.parts[id].rot + (night ? (night.next.parts[id].rot - game.parts[id].rot) * late : 0);
      const state = PARTS.map((p) => `${Math.round(rotOf(p.id) / 5)}:${topOf(game.parts[p.id])}`).join();
      cache.current[1]!(ctx, state, BODY_BOX, (c) =>
        paintGiant(c, (id) => {
          const p = game.parts[id];
          const top = topOf(p);
          const good = top < 0 ? null : p.layers[top]!.good;
          const skin = top < 0 ? 'bare' : top === 0 && good !== 'spore' ? 'hide' : good === 'bone' ? 'bone' : 'flesh';
          return { skin, rot: Math.min(1, rotOf(id) / 90) };
        }, { eyes: topOf(game.parts.head) === 0, wound: game.wound }),
      );
      for (const [x, y, s] of [[-205, -250, 26], [205, 20, 24], [-212, 90, 22], [214, -330, 24], [-60, 372, 20], [70, 380, 22]] as const) fern(ctx, x, y, s, t);

      // The heart still glows under the ribs while it is good.
      const chest = game.parts.chest;
      if (chest.layers[1]!.done < chest.layers[1]!.work && fresh('heart', chest.rot) > 0) {
        const beat = 0.5 + 0.5 * Math.sin(t * 2.2);
        const glow = ctx.createRadialGradient(0, -100, 4, 0, -100, 46);
        glow.addColorStop(0, `rgba(255,120,70,${0.25 + beat * 0.25})`);
        glow.addColorStop(1, 'rgba(255,120,70,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, -100, 46, 0, 7);
        ctx.fill();
      }
      // Moss packs.
      for (const h of game.hands)
        if (h.job?.kind === 'moss') {
          const at = PART[h.job.part].at;
          for (let i = 0; i < 12; i++) {
            ctx.fillStyle = i % 2 ? '#8db04b' : '#6b913d';
            ctx.beginPath();
            ctx.arc(at.x + Math.cos(i * 2.4) * (8 + i * 3), at.y + Math.sin(i * 2.4) * (6 + i * 2.2), 9, 0, 7);
            ctx.fill();
          }
        }
      // Flies over what is going bad.
      for (const p of PARTS) {
        const n = Math.floor((rotOf(p.id) - 15) / 6);
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = '#23201f';
          ctx.fillRect(p.at.x + Math.cos(t * (1.5 + i * 0.3) + i * 2) * (18 + i * 5), p.at.y - 6 + Math.sin(t * (2.1 + i * 0.2) + i) * 18, 2.6, 2.6);
        }
      }
      rotting(ctx, t, rotOf);
      const belly = game.parts.belly;
      if (!game.burst && belly.layers[0]!.done < belly.layers[0]!.work && belly.rot > 12) {
        // The belly swells until somebody lets it down.
        const full = Math.min(1, rotOf('belly') / ROT.burst);
        const popped = night?.next.last!.burst && late > 0.75;
        const r = popped ? 0 : 34 + full * 44 + Math.sin(t * (1 + full * 5)) * (1 + full * 3);
        if (r) {
          const skin = ctx.createRadialGradient(-r * 0.3, 14 - r * 0.35, r * 0.1, 0, 20, r);
          skin.addColorStop(0, `rgba(236,240,150,${0.35 + full * 0.5})`);
          skin.addColorStop(0.7, `rgba(150,170,70,${0.3 + full * 0.5})`);
          skin.addColorStop(1, `rgba(84,96,40,${0.35 + full * 0.5})`);
          ctx.fillStyle = skin;
          ctx.beginPath();
          ctx.arc(0, 20, r, 0, 7);
          ctx.fill();
          ctx.strokeStyle = `rgba(122,52,84,${full * 0.6})`;
          ctx.lineWidth = 2.5;
          for (let i = 0; i < 6; i++) {
            const a = i * 1.05 + 0.3;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.95, 20 + Math.sin(a) * r * 0.95);
            ctx.quadraticCurveTo(Math.cos(a + 0.4) * r * 0.7, 20 + Math.sin(a + 0.4) * r * 0.7, Math.cos(a + 0.1) * r * 0.45, 20 + Math.sin(a + 0.1) * r * 0.45);
            ctx.stroke();
          }
        } else {
          const out = (late - 0.75) * 4;
          for (let i = 0; i < 46; i++) {
            const a = i * 2.4;
            const far = out * (60 + ((i * 37) % 130));
            ctx.globalAlpha = 1 - out * 0.7;
            ctx.fillStyle = ['#c9d94e', '#8a9a2e', '#a8506a', '#e8f08e'][i % 4]!;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * far, 20 + Math.sin(a) * far, 4 + (i % 5) * 2, 0, 7);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }
      // Part tags: a rot ring with what is on top. A picked person sees where they can go.
      const picked = who !== null ? game.hands.find((h) => h.id === who) : null;
      cart(ctx, CART.x, CART.y, 26, '#c58a35', Math.min(6, Math.ceil(sum(game.pile) / 4)));
      fire(ctx, WATCH.x, WATCH.y, 15, t);
      label(ctx, 'Cart', CART.x, CART.y - 34, 14, '#fff6df');
      label(ctx, 'Watch', WATCH.x, WATCH.y - 34, 14, '#fff6df');
      if (picked && !night) {
        for (const at of [CART, WATCH]) {
          ctx.strokeStyle = `rgba(255,240,190,${0.5 + 0.4 * Math.sin(t * 4)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(at.x, at.y, 34, 0, 7);
          ctx.stroke();
        }
      }
      const crew = [...game.hands].sort((a, b) => (spots.get(a.id)?.y ?? 0) - (spots.get(b.id)?.y ?? 0));
      for (const h of crew) {
        const at = spots.get(h.id);
        if (at) person(ctx, at.x, at.y + 16, 54, DRESS[h.trait], t, { ring: h.id === who ? '#ffe08a' : undefined });
      }
      for (const p of PARTS) {
        const s = game.parts[p.id];
        const i = topOf(s);
        if (i < 0) continue;
        const l = s.layers[i]!;
        const busy = game.hands.some((h) => h.job && 'part' in h.job && h.job.part === p.id);
        const x = p.at.x + (busy ? (p.at.x < -20 ? 40 : p.at.x > 20 ? -40 : -48) : 0);
        const y = p.at.y + (busy ? -14 : 0);
        ctx.fillStyle = 'rgba(28,22,17,0.78)';
        ctx.beginPath();
        ctx.arc(x, y, 23, 0, 7);
        ctx.fill();
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.stroke();
        ctx.strokeStyle = rotColor(s.rot);
        ctx.beginPath();
        ctx.arc(x, y, 23, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * s.rot) / 100);
        ctx.stroke();
        if (p.id === part) {
          ctx.strokeStyle = '#fff3c7';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 29, 0, 7);
          ctx.stroke();
        }
        drawGood(ctx, l.good, x, y - 4, 26);
        label(ctx, `${worthNow(l, s.rot)}`, x + 11, y + 13, 16, '#fff');
      }
      if (night) {
        const a = (performance.now() - night.from) / 2300;
        ctx.fillStyle = `rgba(18,24,52,${0.62 * Math.sin(Math.min(1, a) * Math.PI)})`;
        ctx.fillRect(-900, -560, 1800, 1120);
        const n = night.next.last!.beetles - night.next.last!.kept;
        for (let i = 0; i < night.next.last!.beetles; i++) {
          const goal = PARTS[(i * 3) % PARTS.length]!.at;
          const from = (i * 2.399) % (Math.PI * 2);
          const far = i < n ? Math.max(0.1, 1.1 - a * 1.2) : 1.1 - Math.min(0.35, a) + Math.max(0, a - 0.35);
          const bx = goal.x + Math.cos(from) * 330 * far;
          const by = goal.y + Math.sin(from) * 330 * far;
          beetle(ctx, bx, by, 24, from + (i < n || a < 0.35 ? Math.PI : 0), t);
        }
      }
      floats(ctx, sparks.current, performance.now());
    },
    [game, night, part, spots, who],
  );

  const ready = game.hands.filter((h) => h.job).length;
  const picked = game.hands.find((h) => h.id === who);
  const score = rotScore(game);
  const today = game.weather[game.day - 1];
  const beetles = beetlesTonight(game);

  return (
    <Shell
      top={
        <>
          <div className="corpses-row">
            <b>{game.over ? 'Time is up' : `Day ${game.day} of ${ROT.days}`}</b>
            <span className="corpses-days">
              {game.weather.map((w, i) => (
                <i key={i} style={{ background: i > game.day + 1 ? 'transparent' : WET[w], opacity: i < game.day - 1 ? 0.35 : 1 }} data-now={i === game.day - 1} />
              ))}
            </span>
            {!game.over && <span>{today}{game.weather[game.day] ? `, then ${game.weather[game.day]!.toLowerCase()}` : ''}</span>}
          </div>
          <div className="corpses-orders">
            {game.orders.map((o) => (
              <div key={o.name} className={o.done ? 'corpses-order is-done' : 'corpses-order'}>
                <b>{o.name}</b>
                {o.done ? (
                  <span>Built</span>
                ) : (
                  GOOD_LIST.filter((k) => o.need[k]).map((k) => (
                    <span key={k} title={GOODS[k].name}>
                      <GoodIcon good={k} size={16} /> {Math.min(game.home[k] ?? 0, o.need[k]!)}/{o.need[k]}
                    </span>
                  ))
                )}
              </div>
            ))}
          </div>
        </>
      }
      stage={<Stage draw={draw} box={BOX} onTap={tap} label="A fresh giant with body parts to harvest" />}
      float={
        <>
          {part && details && !night && <PartCard game={game} id={part} onMoss={swapMoss} onClose={() => setDetails(false)} />}
        </>
      }
      dock={
        <>
          {part && !night && (
            <div className="corpses-row corpses-strip">
              <p>
                <b>{PART[part].name}</b> {cutPlan(game, part).length ? `Today: ${cutPlan(game, part).map((c) => `${c.got} ${GOODS[c.good].name.toLowerCase()}`).join(', ')}` : game.hands.some((h) => h.job?.kind === 'moss' && h.job.part === part) ? 'Packed in moss' : 'Nobody cutting'}
                <br />
                Rot {game.parts[part].rot}, tomorrow {Math.min(100, game.parts[part].rot + rotTonight(game, part))}
              </p>
              {game.hands.some((h) => h.job && 'part' in h.job && h.job.part === part) && (
                <button type="button" onClick={swapMoss}>{game.hands.some((h) => h.job?.kind === 'moss' && h.job.part === part) ? 'Cut' : 'Moss'}</button>
              )}
              <button type="button" aria-pressed={details} onClick={() => setDetails(!details)}>Details</button>
            </div>
          )}
          {!part && (
            <div className="corpses-two">
              <Bar name="On the ground" value={sum(game.pile)} max={Math.max(haul(game), sum(game.pile), 1)} text={`${sum(game.pile)}, cart ${haul(game)}`} color="#c58a35" />
              <Bar name="Beetles" value={Math.min(kept(game), beetles)} max={Math.max(1, beetles)} text={`${beetles}, watch ${kept(game)}`} color="#3d5c86" />
            </div>
          )}
          <div className="corpses-crew">
            {game.hands.map((h) => (
              <button key={h.id} type="button" className={h.id === who ? 'is-on' : ''} aria-pressed={h.id === who} onClick={() => (h.id === who && h.job ? give(h.id, null) : setWho(h.id))}>
                <Face dress={DRESS[h.trait]} />
                <b>{h.name}</b>
                <small>{h.job ? (h.job.kind === 'cart' ? 'Cart' : h.job.kind === 'watch' ? 'Watch' : `${h.job.kind === 'moss' ? 'Moss: ' : ''}${PART[h.job.part].name}`) : TRAITS[h.trait].name}</small>
              </button>
            ))}
          </div>
          <div className="corpses-row corpses-end">
            <p>{picked ? <><b>{TRAITS[picked.trait].name}.</b> {TRAITS[picked.trait].line}. {picked.job ? 'Tap a new place, or tap again to free.' : 'Tap a body part, the cart or the watch fire.'}</> : ready ? 'Everyone has a job.' : ''}</p>
            <button type="button" onClick={finishDay} disabled={!!night || game.over}>
              {night ? 'Night...' : `End day${ready < game.hands.length ? ` (${game.hands.length - ready} idle)` : ''}`}
            </button>
          </div>
        </>
      }
    >
      {report && game.last && !game.over && (
        <Card title={`Night ${game.last.day}`} onClose={() => setReport(false)} action="Next day">
          <NightLines game={game} />
        </Card>
      )}
      {!report && game.event && (
        <div className="corpses-veil">
          <div className="corpses-card corpses-event" role="dialog" aria-label={EVENTS[game.event].title}>
            <h2>{EVENTS[game.event].title}</h2>
            <p>{EVENTS[game.event].text}</p>
            {EVENTS[game.event].options.map((o, i) => (
              <button key={o.label} type="button" disabled={!o.can(game)} onClick={() => {
                const g = choose(game, i);
                setGame(g);
                setWho(g.hands.find((h) => !h.job)?.id ?? null);
              }}>
                {o.label}
                <small>{o.line}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {game.over && report && (
        <Card title={score.total >= 200 ? 'A giant well used' : score.total >= 155 ? 'A good haul' : score.total >= 100 ? 'Some of it was saved' : 'The rot won'} onClose={onRestart} action="Play a new kill">
          <h3>Orders built</h3>
          <ul className="corpses-goods">
            {game.orders.map((o) => (
              <li key={o.name}>
                <span>{o.name}</span>
                <b>{o.done ? `+${o.points}` : 'Not built'}</b>
              </li>
            ))}
          </ul>
          <h3>Goods left over at home, worth {score.goods}</h3>
          <GoodLines stock={game.home} />
          <p className="corpses-total">Total {score.total}</p>
        </Card>
      )}
    </Shell>
  );
}

function NightLines({ game }: { game: RotGame }) {
  const n = game.last!;
  return (
    <>
      <h3>Hauled home</h3>
      <GoodLines stock={n.hauled} empty={n.cut.length ? 'Nothing. Nobody was on the cart.' : 'Nothing was cut.'} />
      <ul className="corpses-goods">
        {n.left > 0 && <li><span>Left on the ground</span><b>{n.left}</b></li>}
        <li><span>Beetles kept off</span><b>{n.kept} of {n.beetles}</b></li>
        {n.eaten > 0 && <li className="is-bad"><span>Food eaten</span><b>{n.eaten}</b></li>}
      </ul>
      {n.burst && <p className="is-bad">The belly swelled and burst. Everything near it is fouled, but spore sacs grow in the mess.</p>}
      {n.lost.length > 0 && <p className="is-bad">Rotted away: {n.lost.map((l) => `${GOODS[l.good].name.toLowerCase()} (${PART[l.part].name.toLowerCase()})`).join(', ')}.</p>}
      {n.built.map((b) => <p key={b} className="is-good">Camp has enough for: {b}!</p>)}
    </>
  );
}

function PartCard({ game, id, onMoss, onClose }: { game: RotGame; id: PartId; onMoss(): void; onClose(): void }) {
  const p = game.parts[id];
  const top = topOf(p);
  const next = Math.min(100, p.rot + rotTonight(game, id));
  const here = game.hands.filter((h) => h.job && 'part' in h.job && h.job.part === id);
  const mossed = here.some((h) => h.job!.kind === 'moss');
  const plan = cutPlan(game, id);
  return (
    <div className={PART[id].at.y > 0 ? 'corpses-part is-high' : 'corpses-part'}>
      <div className="corpses-row">
        <h2>{PART[id].name}</h2>
        <Bar name="Rot" value={p.rot} max={100} ghost={next} text={`${p.rot}, tomorrow ${next}`} color={rotColor(p.rot)} />
        <button type="button" className="corpses-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {id === 'belly' && !game.burst && p.layers[0]!.done < p.layers[0]!.work && <p className="is-bad">Bursts at {ROT.burst} rot unless its food is out.</p>}
      <table>
        <thead><tr><th>From the top</th><th>Today</th><th>Tomorrow</th><th>Days of work</th></tr></thead>
        <tbody>
          {p.layers.map((l, i) => {
            const gone = l.done >= l.work;
            const spoil = SPOIL[l.good];
            return (
              <tr key={i} className={gone ? 'is-gone' : i === top ? 'is-top' : ''}>
                <td><GoodIcon good={l.good as Good} size={18} /> {GOODS[l.good].name}{spoil?.whole && !gone ? <small> good until {spoil.at} rot</small> : null}</td>
                <td>{gone ? '' : worthNow(l, p.rot)}</td>
                <td>{gone ? '' : worthNow(l, next)}</td>
                <td>{gone ? 'Gone' : workLeft(p, l)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {here.length > 0 && (
        <div className="corpses-row">
          <span>{mossed ? 'Packed in moss: no rot tonight.' : `Today: ${plan.length ? plan.map((c) => `${c.got} ${GOODS[c.good].name.toLowerCase()}`).join(', ') : 'nothing'}`}</span>
          <button type="button" onClick={onMoss}>{mossed ? 'Cut instead' : 'Pack in moss instead'}</button>
        </div>
      )}
    </div>
  );
}

const faces = new Map<Dress, string>();
/** A small picture of a person for buttons. */
export function Face({ dress }: { dress: Dress }) {
  let src = faces.get(dress);
  if (!src) {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.scale(2, 2);
    person(ctx, 23, 74, 72, { ...dress, big: 1 }, 0);
    src = c.toDataURL();
    faces.set(dress, src);
  }
  return <img src={src} alt="" width={40} height={40} />;
}
