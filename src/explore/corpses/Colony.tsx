import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CAMP, LAYOUTS, MOODS, ROLES, WARES, barter, breakGate, buy, cagePrice, canKnock, colonyStart, drug, eat, errand, giveUp, hidden, hit, inReach, hitPower, knock, lead, lightSmoke, looksAt, npcAt, priceOf, recruit, seesMe, shady, smooth, steal, step, swap, throwStone, tile, unlock, up, wait, wantsOut, wayFor, workCage, type Colony as Game, type Npc, type Role, type Ware } from './colony';
import { GOODS, GOOD_LIST, GoodIcon, GoodLines, type Good, type Stock } from './goods';
import { HEX, dist, hexPath, key, mix, same, toHex, toXY, type Hex } from './lib';
import { cart, fern, fire, floats, ground, label, makeCache, person, shadow, type Dress, type Float } from './paint';
import { Face } from './Rot';
import { Bar, Card, Shell } from './Shell';
import { Stage } from './Stage';

const LOOK: Record<Role, Dress> = {
  scout: { cloak: '#5f8a4a', trim: '#e9e2a0', skin: '#8a5a3c', hat: 'hood', tool: 'bow' },
  speaker: { cloak: '#e0a53a', trim: '#8a3a22', skin: '#c08457', hat: 'straw', tool: 'pack' },
  fighter: { cloak: '#4b6f9a', trim: '#f0d48a', skin: '#6d452f', hat: 'crest', tool: 'spear', big: 1.08 },
};
const THEIRS: Record<Npc['kind'], Dress> = {
  guard: { cloak: '#b33a2a', trim: '#ecd29c', skin: '#c98d62', hat: 'helm', tool: 'spear' },
  sergeant: { cloak: '#7f1f1b', trim: '#ecd29c', skin: '#c98d62', hat: 'helm', tool: 'axe' },
  captain: { cloak: '#4a1730', trim: '#f0c24a', skin: '#c98d62', hat: 'crest', tool: 'axe', big: 1.2 },
  trader: { cloak: '#7c4f8f', trim: '#f3d07a', skin: '#8a5a3c', hat: 'straw', tool: 'pack' },
  cook: { cloak: '#e8dcc0', trim: '#b4412f', skin: '#d6a27a', hat: 'hair', hair: '#a86a2e' },
  hand: { cloak: '#7a8c8a', trim: '#a9dbe4', skin: '#b97f57', hat: 'hair' },
};
const XS = [0, 12].map((q) => toXY({ q, r: 0 }).x);
const BOX = { x0: XS[0]! - HEX, y0: -HEX * 0.5, x1: XS[1]! + HEX, y1: HEX * Math.sqrt(3) * 22 + 4 };
const WIDE = { x0: BOX.x0 - 620, y0: BOX.y0 - 160, x1: BOX.x1 + 620, y1: BOX.y1 + 160 };

interface Choice {
  label: string;
  why?: string | null;
  run(): void;
}

function paintCamp(c: CanvasRenderingContext2D, g: Game) {
  const list = Object.values(g.tiles).sort((a, b) => toXY(a.h).y - toXY(b.h).y);
  const inside = list.filter((t) => !t.out);
  // Outside is grass. The corpse is a dark hill with a warm hollow in it.
  ground(c, WIDE, '#6f8a52', '#587043', '#93a868');
  const outline = (grow: number, color: string) => {
    c.fillStyle = color;
    for (const t of inside) {
      const p = toXY(t.h);
      hexPath(c, p.x, p.y, HEX + grow);
      c.fill();
    }
  };
  outline(26, 'rgba(20,26,18,0.35)');
  outline(18, '#24433b');
  outline(12, '#315a4a');
  for (const t of list) {
    if (t.g === 'wall') continue;
    const p = toXY(t.h);
    const j = (Math.abs(Math.sin(t.h.q * 12.9 + t.h.r * 78.2)) * 0.5) % 0.25;
    const base = t.out ? null : t.g === 'works' || t.g === 'cage' ? '#3a5672' : t.g === 'shut' ? '#7a4140' : t.g === 'curtain' || t.g === 'gate' ? '#5b2f38' : '#a86a50';
    if (base) {
      hexPath(c, p.x, p.y, HEX + 0.8);
      c.fillStyle = mix(base, '#f0c39a', j * 0.5);
      c.fill();
      hexPath(c, p.x, p.y, HEX - 1);
      c.strokeStyle = 'rgba(30,14,14,0.22)';
      c.lineWidth = 1.2;
      c.stroke();
    } else {
      hexPath(c, p.x, p.y, HEX - 1);
      c.strokeStyle = 'rgba(40,50,24,0.2)';
      c.stroke();
    }
  }
  // Silk strung over the works.
  c.strokeStyle = 'rgba(190,240,250,0.35)';
  c.lineWidth = 1.3;
  const cage = list.find((t) => t.g === 'cage')!;
  const m = toXY(cage.h);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    c.beginPath();
    c.moveTo(m.x, m.y);
    c.quadraticCurveTo(m.x + Math.cos(a) * 60, m.y + Math.sin(a) * 60 + 14, m.x + Math.cos(a) * 120, m.y + Math.sin(a) * 86);
    c.stroke();
  }
  // Walls stand up: a front face, then a mossy top.
  for (const t of list) {
    if (t.g !== 'wall') continue;
    const p = toXY(t.h);
    const south = g.tiles[`${t.h.q},${t.h.r + 1}`];
    const v = Math.abs(Math.sin(t.h.q * 37.7 + t.h.r * 11.3));
    if (south && south.g !== 'wall') {
      hexPath(c, p.x, p.y + 9, HEX + 0.5);
      c.fillStyle = '#4a2630';
      c.fill();
    }
    hexPath(c, p.x, p.y - 4, HEX + 0.8);
    c.fillStyle = mix('#2c5a4a', '#4f8a5a', v * 0.7);
    c.fill();
    c.fillStyle = 'rgba(160,210,120,0.28)';
    c.beginPath();
    c.ellipse(p.x - 5 + v * 9, p.y - 9, 13, 7, v, 0, 7);
    c.fill();
  }
  // The giant's ribs, curving round the middle.
  for (const [row, from, reach] of LAYOUTS[g.layout]!.ribs) {
    const y = row * HEX * Math.sqrt(3);
    for (const s of [-1, 1]) {
      const cx = (BOX.x0 + BOX.x1) / 2;
      for (const [col, w] of [['#3a241c', 15], ['#e8dbb8', 10], ['#fff6dd', 3]] as const) {
        c.strokeStyle = col;
        c.lineWidth = w;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx + s * from, y - 6);
        c.quadraticCurveTo(cx + s * (from + reach * 0.9), y - 34, cx + s * (from + reach), y + 20);
        c.stroke();
      }
    }
  }
}

function moss(c: CanvasRenderingContext2D, p: { x: number; y: number }, t: number, over: boolean) {
  for (let i = over ? 4 : 0; i < (over ? 9 : 7); i++) {
    const a = i * 2.4;
    const r = over ? 15 : 5 + i * 2.2;
    fern(c, p.x + Math.cos(a) * r, p.y + (over ? 15 + (i % 2) * 4 : Math.sin(a) * r * 0.7 + 9), 15, t, i % 2 ? '#6fae4f' : '#4d8f58');
  }
}

export function Colony({ seed, onRestart }: { seed: number; onRestart(): void }) {
  const [game, setGame] = useState<Game>(() => colonyStart(seed));
  const [menu, setMenu] = useState<number | 'cage' | 'gate' | null>(null);
  const [trade, setTrade] = useState<{ ware: Ware; id?: number } | null>(null);
  const [aiming, setAiming] = useState(false);
  const [bag, setBag] = useState(false);
  const [briefed, setBriefed] = useState(false);
  const [walkWay, setWalkWay] = useState<Hex[]>([]);
  const cache = useRef(makeCache());
  const spots = useRef(new Map<number | string, { x: number; y: number }>());
  const after = useRef<number | 'cage' | 'gate' | null>(null);
  const shake = useRef(0);

  const sparks = useRef<Float[]>([]);
  const commit = (g: Game) => {
    // Every loss or gain of health since the last turn floats up where it happened.
    const born = performance.now();
    sparks.current = sparks.current.filter((f) => born - f.born < 1600);
    const pop = (h: Hex, n: number, i = 0) => n && sparks.current.push({ x: toXY(h).x + i * 14, y: toXY(h).y - 18, text: n > 0 ? `+${n}` : `${n}`, color: n > 0 ? '#c9f0a0' : '#ff8a66', born: born + i * 120 });
    for (const n of g.npcs) if (game.npcs[n.id] && n.h.q !== 99) pop(n.h, n.hp - game.npcs[n.id]!.hp);
    g.team.forEach((m, i) => pop(g.me, m.hp - game.team[i]!.hp, i));
    // Whoever strikes jumps at the one they hit, and eases back.
    const lunge = (id: number | string, to: Hex) => {
      const p = spots.current.get(id);
      const q = toXY(to);
      if (!p) return;
      const far = Math.max(1, Math.hypot(q.x - p.x, q.y - p.y));
      p.x += ((q.x - p.x) / far) * 24;
      p.y += ((q.y - p.y) / far) * 24;
    };
    const struck = g.npcs.find((n) => game.npcs[n.id] && n.hp < game.npcs[n.id]!.hp);
    if (struck) lunge('me', struck.h);
    if (g.team.some((m, i) => m.hp < game.team[i]!.hp)) for (const n of g.npcs) if (up(n) && n.max > 1 && dist(n.h, g.me) === 1) lunge(n.id, g.me);
    if (g.suspicion > game.suspicion && !g.alarm) sparks.current.push({ ...toXY(g.me), y: toXY(g.me).y - 34, text: `Seen, +${g.suspicion - game.suspicion}`, color: '#ffd36b', born });
    if (g.alarm && !game.alarm) sparks.current.push({ ...toXY(g.me), y: toXY(g.me).y - 50, text: 'Alarm!', color: '#ff6a4a', born });
    if (g.team.reduce((n, m) => n + m.hp, 0) < game.team.reduce((n, m) => n + m.hp, 0)) shake.current = performance.now();
    setGame(g);
  };
  // Walking goes one step at a time and stops as soon as anything changes for the worse.
  useEffect(() => {
    if (!walkWay.length || game.over) return;
    const id = setTimeout(() => {
      const g = step(game, walkWay[0]!);
      const worse = g.suspicion > game.suspicion || (g.alarm && !game.alarm) || g.team.some((m, i) => m.hp < game.team[i]!.hp) || same(g.me, game.me);
      const rest = worse || g.over || g.alarm ? [] : walkWay.slice(1);
      commit(g);
      setWalkWay(rest);
      if (!rest.length && !worse && after.current !== null) setMenu(after.current);
      if (!rest.length) after.current = null;
    }, 150);
    return () => clearTimeout(id);
    // eslint-disable-next-line
  }, [walkWay, game]);

  const busy = walkWay.length > 0;
  const tap = (x: number, y: number) => {
    if (game.over) return;
    setWalkWay([]);
    after.current = null;
    const h = toHex(x, y);
    const t = tile(game, h);
    setMenu(null);
    setTrade(null);
    setBag(false);
    if (!t) return;
    if (aiming) {
      if (dist(h, game.me) > CAMP.throw || t.g === 'wall') return;
      setAiming(false);
      return commit(throwStone(game, h));
    }
    if (same(h, game.me)) return commit(wait(game));
    const n = npcAt(game, h);
    const what = n ? n.id : t.g === 'cage' ? 'cage' : t.g === 'gate' && !game.gateOpen ? 'gate' : null;
    // In a fight a tap on a foe is a blow, with no menu in the way.
    if (n && game.alarm && ['guard', 'sergeant', 'captain'].includes(n.kind) && inReach(game, n)) return commit(hit(game, n.id));
    if (what !== null && dist(h, game.me) === 1) {
      return setMenu(what);
    }
    const way = wayFor(game, h);
    if (!way.length) return;
    after.current = what;
    setWalkWay(way);
  };

  const npc = typeof menu === 'number' ? game.npcs[menu]! : null;
  const shown = menu !== null && !busy && (npc ? dist(npc.h, game.me) <= 1 : true);
  const choices: Choice[] = useMemo(() => {
    if (menu === null) return [];
    const done = (g: Game) => {
      setMenu(null);
      commit(g);
    };
    const me = lead(game);
    if (menu === 'cage') {
      return [{ label: `Cut the cage open (${game.cage} turns)`, why: game.spin !== 'none' ? 'Already open' : null, run: () => commit(workCage(game)) }];
    }
    if (menu === 'gate') {
      return [
        { label: 'Use the key', why: game.items.key ? null : 'The sergeant in the barracks has it', run: () => done(unlock(game)) },
        { label: 'Break it down', why: me.role === 'fighter' ? null : 'Needs the fighter in front', run: () => done(breakGate(game)) },
      ];
    }
    const n = game.npcs[menu]!;
    const list: Choice[] = [];
    if (game.alarm && n.kind !== 'guard' && n.kind !== 'captain' && n.kind !== 'sergeant') return [{ label: 'Talk', why: 'Not while the alarm is up', run: () => {} }];
    if (n.kind === 'trader') for (const w of ['pass', 'powder', 'smoke'] as Ware[]) list.push({ label: `${WARES[w].name}, ${priceOf(game, w)}`, why: w === 'pass' && game.items.pass ? 'You have one' : null, run: () => setTrade({ ware: w }) });
    if (n.kind === 'cook') {
      if (game.errand !== 'done') list.push({ label: game.items.cap ? 'Give the glowing cap' : 'Ask what he needs', why: game.errand === 'asked' && !game.items.cap ? 'Find a glowing cap in the moss outside' : null, run: () => commit(errand(game)) });
      list.push({ label: 'Powder the stew', why: game.items.powder ? null : 'Needs sleep powder', run: () => done(drug(game)) });
    }
    if (n.kind === 'hand') list.push({ label: 'Ask them to join you', why: wantsOut(game) ? null : `Needs 3 standing, you have ${game.standing}`, run: () => done(recruit(game, n.id)) });
    if (n.kind === 'captain' && up(n) && !game.alarm) list.push({ label: `Buy the Spindlings, ${cagePrice(game)}`, why: game.spin !== 'none' ? 'You have them' : null, run: () => setTrade({ ware: 'cage' }) });
    if (n.kind === 'sergeant' && n.state === 'asleep') list.push({ label: 'Take the key', why: game.items.key ? 'You have it' : null, run: () => done(steal(game)) });
    if (n.kind === 'guard' && up(n) && !game.alarm) list.push({ label: n.bribed ? 'Bribed' : n.price ? `Offer a bribe, ${n.price}` : 'Offer a bribe', why: n.bribed ? 'They look the other way already' : n.price ? null : 'This one can not be bought', run: () => setTrade({ ware: 'bribe', id: n.id }) });
    if (['guard', 'captain', 'sergeant'].includes(n.kind)) {
      list.push({ label: 'Knock out', why: canKnock(game, n), run: () => done(knock(game, n.id)) });
      list.push({ label: `Attack for ${hitPower(game) * (!game.alarm && !looksAt(game, n, game.me) ? 2 : 1)}`, run: () => done(hit(game, n.id)) });
    }
    return list;
    // eslint-disable-next-line
  }, [menu, game]);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, t: number) => {
      const jolt = performance.now() - shake.current < 220 ? Math.sin(t * 90) * 4 : 0;
      ctx.translate(jolt, 0);
      cache.current(ctx, `${game.seed}`, WIDE, (c) => paintCamp(c, game), 1.6);
      // What each guard can see. Red where you are not allowed, pale where nobody minds you.
      const seen = new Map<string, boolean>();
      for (const n of game.npcs) {
        if (!up(n) || !['guard', 'captain', 'sergeant'].includes(n.kind) || (n.bribed && !game.alarm)) continue;
        for (const x of Object.values(game.tiles)) {
          if (x.g === 'wall' || dist(x.h, n.h) > CAMP.sight || !looksAt(game, n, x.h)) continue;
          seen.set(key(x.h), true);
        }
      }
      for (const k of seen.keys()) {
        const x = game.tiles[k]!;
        const p = toXY(x.h);
        const bad = game.alarm || shady(game, x.h);
        hexPath(ctx, p.x, p.y, HEX - 1.5);
        ctx.fillStyle = bad ? `rgba(255,72,48,${0.27 + 0.06 * Math.sin(t * 3)})` : 'rgba(255,236,190,0.13)';
        ctx.fill();
      }
      for (const x of Object.values(game.tiles)) {
        const p = toXY(x.h);
        if (x.moss) moss(ctx, p, t, false);
        if (x.g === 'curtain') {
          for (let i = -2; i <= 2; i++) {
            ctx.strokeStyle = i % 2 ? '#a8432a' : '#7d2b22';
            ctx.lineWidth = 9;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.x + i * 9, p.y - 22);
            ctx.quadraticCurveTo(p.x + i * 9 + Math.sin(t * 1.5 + i) * 2, p.y, p.x + i * 9, p.y + 15);
            ctx.stroke();
          }
        }
        if (x.g === 'gate') {
          ctx.strokeStyle = '#2b1c18';
          ctx.fillStyle = '#e8dbb8';
          ctx.lineWidth = 1.5;
          for (let i = -2; i <= 2; i++) {
            const gx = p.x + (game.gateOpen ? Math.sign(i || 1) * 22 : i * 10);
            ctx.beginPath();
            ctx.roundRect(gx - 4, p.y - 24, 8, 40, 4);
            ctx.fill();
            ctx.stroke();
          }
          if (!game.gateOpen) {
            ctx.fillStyle = '#d9a23a';
            ctx.beginPath();
            ctx.arc(p.x, p.y - 2, 7, 0, 7);
            ctx.fill();
            ctx.stroke();
          }
        }
        if (game.crates[key(x.h)]) {
          shadow(ctx, p.x, p.y + 8, 15);
          ctx.fillStyle = '#a5763f';
          ctx.strokeStyle = '#3a2517';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(p.x - 13, p.y - 13, 26, 21, 3);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ecc462';
          ctx.fillRect(p.x - 13, p.y - 6, 26, 4);
        }
        if (x.g === 'cage') {
          const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 60);
          glow.addColorStop(0, `rgba(140,240,240,${0.5 + 0.15 * Math.sin(t * 2)})`);
          glow.addColorStop(1, 'rgba(140,240,240,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 60, 0, 7);
          ctx.fill();
          if (game.spin === 'none') for (let i = 0; i < 5; i++) worm(ctx, p.x - 12 + (i % 3) * 12, p.y - 6 + Math.floor(i / 3) * 13, t + i);
          ctx.strokeStyle = '#e8dbb8';
          ctx.lineWidth = 3;
          for (let i = -2; i <= 2; i++) {
            if (game.spin !== 'none' && Math.abs(i) < 2) continue;
            ctx.beginPath();
            ctx.moveTo(p.x + i * 5, p.y - 27);
            ctx.quadraticCurveTo(p.x + i * 13, p.y - 4, p.x + i * 9, p.y + 17);
            ctx.stroke();
          }
        }
      }
      if (game.cap) {
        const p = toXY(game.cap);
        ctx.fillStyle = `rgba(255,240,130,${0.3 + 0.15 * Math.sin(t * 3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 17, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#f3ead0';
        ctx.fillRect(p.x - 3, p.y - 2, 6, 11);
        ctx.fillStyle = '#f0a83a';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - 3, 12, 8, 0, Math.PI, 0);
        ctx.fill();
      }
      // Camp things beside the people who keep them.
      for (const n of game.npcs) {
        const p = toXY(n.route[0]!);
        if (n.kind === 'cook') fire(ctx, p.x, p.y - 22, 11, t);
        if (n.kind === 'trader') cart(ctx, p.x - 26, p.y - 12, 20, '#7c4f8f', 5);
      }
      for (const h of walkWay) {
        const p = toXY(h);
        ctx.fillStyle = 'rgba(255,243,200,0.75)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, 7);
        ctx.fill();
      }
      if (aiming) {
        for (const x of Object.values(game.tiles)) {
          if (x.g === 'wall' || dist(x.h, game.me) > CAMP.throw) continue;
          const p = toXY(x.h);
          hexPath(ctx, p.x, p.y, HEX - 4);
          ctx.strokeStyle = 'rgba(255,240,170,0.8)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      const ease = (id: number | string, h: Hex) => {
        const to = toXY(h);
        const s = spots.current.get(id) ?? { ...to };
        if (Math.hypot(to.x - s.x, to.y - s.y) > 160) Object.assign(s, to);
        s.x += (to.x - s.x) * 0.24;
        s.y += (to.y - s.y) * 0.24;
        spots.current.set(id, s);
        return { ...s, moving: Math.hypot(to.x - s.x, to.y - s.y) > 3 };
      };
      const acts: { y: number; go(): void }[] = [];
      for (const n of game.npcs) {
        if (n.h.q === 99) continue;
        const s = ease(n.id, n.h);
        acts.push({
          y: s.y - (n.state === 'gone' || n.state === 'down' ? 30 : 0),
          go() {
            const flat = n.state !== 'up';
            const hop = s.moving ? Math.abs(Math.sin(t * 14)) * 3 : 0;
            ctx.globalAlpha = n.state === 'gone' ? 0.5 : 1;
            person(ctx, s.x, s.y + 12 - hop, 44, THEIRS[n.kind], t, { down: flat, flip: n.face > 3, ring: n.bribed ? '#ecc462' : game.alarm && !flat && n.max > 1 ? '#ff5a3c' : undefined });
            ctx.globalAlpha = 1;
            if (n.state === 'asleep') label(ctx, 'z', s.x + 14 + Math.sin(t * 2) * 2, s.y - 14 - ((t * 6) % 8), 15, '#dfe9ff');
            if (up(n) && seesMe(game, n) && shady(game)) label(ctx, game.alarm ? '!' : '?', s.x, s.y - 44, 24, game.alarm ? '#ff6a4a' : '#ffd36b');
            if (n.max > 1 && n.hp < n.max && n.state !== 'gone') {
              ctx.fillStyle = '#2b1c18';
              ctx.fillRect(s.x - 15, s.y - 38, 30, 6);
              ctx.fillStyle = '#d8452f';
              ctx.fillRect(s.x - 14, s.y - 37, (28 * n.hp) / n.max, 4);
            }
            if (['trader', 'cook', 'captain'].includes(n.kind)) label(ctx, n.name.split(',')[0]!, s.x, s.y + 24, 11, '#fff2d0');
          },
        });
      }
      const s = ease('me', game.me);
      acts.push({
        y: s.y + 1,
        go() {
          const alive = game.team.map((m, i) => ({ m, i })).filter((x) => x.m.hp > 0);
          const rest = alive.filter((x) => x.i !== game.lead);
          const hop = s.moving ? Math.abs(Math.sin(t * 14)) * 3 : 0;
          const hid = hidden(game) && !game.alarm;
          ctx.globalAlpha = hid ? 0.75 : 1;
          rest.forEach((x, i) => person(ctx, s.x + (i ? 13 : -13), s.y + 3 - hop, 36, LOOK[x.m.role], t + i));
          person(ctx, s.x, s.y + 14 - hop, 46, LOOK[lead(game).role], t, { ring: '#fff3c7' });
          ctx.globalAlpha = 1;
          if (game.spin !== 'none') for (let i = 0; i < 4; i++) worm(ctx, s.x - 24 + i * 15, s.y + 22 + Math.sin(t * 4 + i) * 3, t + i);
          if (tile(game, game.me)?.moss) moss(ctx, toXY(game.me), t, true);
          if (hid) label(ctx, 'hidden', s.x, s.y - 38, 12, '#d6f0b0');
        },
      });
      acts.sort((a, b) => a.y - b.y).forEach((a) => a.go());
      floats(ctx, sparks.current, performance.now(), 18);
      if (game.haze) {
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = 'rgba(214,214,206,0.16)';
          ctx.beginPath();
          ctx.arc(BOX.x0 + ((i * 97 + t * 12) % (BOX.x1 - BOX.x0)), (i * 173) % BOX.y1, 60, 0, 7);
          ctx.fill();
        }
      }
      if (game.alarm) {
        ctx.fillStyle = `rgba(200,40,20,${0.07 + 0.05 * Math.sin(t * 5)})`;
        ctx.fillRect(WIDE.x0, WIDE.y0, WIDE.x1 - WIDE.x0, WIDE.y1 - WIDE.y0);
      }
    },
    [game, walkWay, aiming],
  );

  const focus = toXY(game.me);
  const zone = tile(game, game.me)!;
  const where = zone.out ? 'Outside' : zone.g === 'works' || zone.g === 'gate' ? 'Silk works' : zone.g === 'shut' || zone.g === 'curtain' ? 'Off limits' : 'Open camp';
  const goal = game.spin === 'none' ? 'Free the Spindlings at the heart' : 'Get back outside';
  const me = lead(game);
  const [title, tail] = game.over ? ending(game) : ['', ''];

  return (
    <Shell
      top={
        <>
          <div className="corpses-row"><b className="corpses-grow">{goal}</b><span>{where}</span></div>
          <div className="corpses-two">
            <Bar name={game.alarm ? 'Alarm!' : 'Suspicion'} value={game.suspicion} max={100} text={`${Math.round(game.suspicion)}`} color={game.alarm ? '#c2301c' : '#d08a2c'} />
            <Bar name="Standing" value={game.standing} max={10} text={`${game.standing} of 10`} color="#5c8a4a" />
          </div>
        </>
      }
      stage={<Stage draw={draw} box={BOX} minScale={window.innerWidth >= 900 ? 1.2 : 0.86} focus={focus} onTap={tap} label="A camp built inside a dead giant" />}
      float={
        trade ? (
          <Offer key={trade.ware} game={game} ware={trade.ware} npc={trade.id === undefined ? undefined : game.npcs[trade.id]} onClose={() => setTrade(null)} onPay={(s) => {
            commit(buy(game, trade.ware, s, trade.id));
            setTrade(null);
            setMenu(null);
          }} />
        ) : shown ? (
          <div className="corpses-part corpses-menu">
            <div className="corpses-row">
              {npc && <Face dress={THEIRS[npc.kind]} />}
              <h2 className="corpses-grow">{npc ? npc.name : menu === 'cage' ? 'The Spindling cage' : 'Gate to the silk works'}</h2>
              <button type="button" className="corpses-x" aria-label="Close" onClick={() => setMenu(null)}>×</button>
            </div>
            {npc && <p>{lineOf(game, npc)}</p>}
            {choices.map((c) => (
              <button key={c.label} type="button" disabled={!!c.why} onClick={c.run}>
                {c.label}
                {c.why && <small>{c.why}</small>}
              </button>
            ))}
          </div>
        ) : bag ? (
          <div className="corpses-part">
            <div className="corpses-row"><h2 className="corpses-grow">Bag</h2><button type="button" className="corpses-x" aria-label="Close" onClick={() => setBag(false)}>×</button></div>
            <GoodLines stock={game.goods} />
            {game.items.pass && <p>Works pass</p>}
            {game.items.key && <p>Key to the silk works</p>}
            {game.items.cap && <p>Glowing cap, for the cook</p>}
            {game.items.powder > 0 && <p>Sleep powder: {game.items.powder}. Use it at the cook's pot.</p>}
          </div>
        ) : null
      }
      dock={
        <>
          <div className="corpses-crew">
            {game.team.map((m, i) => (
              <button key={m.name} type="button" className={i === game.lead ? 'is-on' : ''} aria-pressed={i === game.lead} disabled={m.hp <= 0} onClick={() => commit(swap(game, i))}>
                <Face dress={LOOK[m.role]} />
                <b>{m.name}</b>
                <small>{ROLES[m.role].name}</small>
                <i className="corpses-hp"><u style={{ width: `${Math.min(100, (m.hp / ROLES[m.role].hp) * 100)}%` }} /></i>
                <small>Health {m.hp}</small>
              </button>
            ))}
          </div>
          <p className="corpses-lead"><b>{me.name} leads.</b> {ROLES[me.role].line}</p>
          <div className="corpses-tools">
            <button type="button" onClick={() => commit(wait(game))} disabled={busy}>Wait</button>
            <button type="button" aria-pressed={aiming} disabled={!game.items.stones || busy} onClick={() => setAiming(!aiming)}>Stone {game.items.stones}</button>
            {game.items.smoke > 0 && <button type="button" disabled={busy} onClick={() => commit(lightSmoke(game))}>Smoke {game.items.smoke}</button>}
            {me.role === 'speaker' && game.alarm && game.spin !== 'stolen' ? (
              <button type="button" onClick={() => commit(giveUp(game))}>Give up half your goods</button>
            ) : me.role === 'speaker' && game.suspicion > 0 && !game.alarm ? (
              <button type="button" disabled={(game.goods.food ?? 0) < 2} onClick={() => commit(smooth(game))}>Smooth it over, 2 food</button>
            ) : (
              <button type="button" disabled={(game.goods.food ?? 0) < 2 || me.hp >= ROLES[me.role].hp + game.hands || busy} onClick={() => commit(eat(game))}>Eat, 2 food</button>
            )}
            <button type="button" aria-pressed={bag} onClick={() => {
              setBag(!bag);
              setMenu(null);
              setTrade(null);
            }}>Bag</button>
          </div>
          <div className="corpses-log">{aiming ? <p>Tap a spot within {CAMP.throw} hexes. Guards nearby will go and look.</p> : game.log.slice(0, 3).map((l, i) => <p key={`${game.turn}${i}`} style={{ opacity: 1 - i * 0.3 }}>{l}</p>)}</div>
        </>
      }
    >
      {game.over && (
        <Card title={title!} action="Try another camp" onClose={onRestart}>
          <p>{tail}</p>
          {game.over.won && (
            <ul className="corpses-goods">
              <li><span>Turns inside</span><b>{game.turn}</b></li>
              <li><span>Alarms raised</span><b>{game.stats.alarms}</b></li>
              <li><span>Guards killed</span><b>{game.stats.killed}</b></li>
            </ul>
          )}
          {game.over.won && <h3>Goods you leave with, worth {GOOD_LIST.reduce((n, k) => n + (game.goods[k] ?? 0) * GOODS[k].value, 0)}</h3>}
          {game.over.won && <GoodLines stock={game.goods} />}
        </Card>
      )}
      {!game.over && !briefed && (
        <Card title={LAYOUTS[game.layout]!.name} action="Go in" onClose={() => setBriefed(true)}>
          <p>That is what the Red Wagon people call this one.</p>
          <p><b>{MOODS[game.mood].name}.</b> {MOODS[game.mood].line}</p>
        </Card>
      )}
    </Shell>
  );
}

function ending(g: Game): [string, string] {
  if (!g.over!.won) return ['They got all of you', 'The Red Wagon people keep the corpse, the silk and the Spindlings. The next squad will find twice the guards.'];
  const how = g.over!.how;
  if (how === 'trade') return ['Bought and paid for', 'You walk out through the front with the Spindlings. The camp stays, and will trade with you again. So will their raiders, one day, with your own goods in hand.'];
  if (how === 'sneak') return ['Never here', 'Nobody saw you. By the time they find the cage empty you are a day away, and they do not know who to blame.'];
  if (how === 'fight') return [g.npcs.filter((n) => ['guard', 'captain', 'sergeant'].includes(n.kind)).every((n) => n.state === 'gone') ? 'The camp is yours' : 'Out by force', 'You have the Spindlings, and the camp knows your faces. Expect the Red Wagon at your gates.'];
  return ['A bit of everything', 'Some were paid, some never saw you, and it worked. The camp is not sure whether to be angry.'];
}
function lineOf(g: Game, n: Npc): string {
  if (n.state === 'asleep') return 'Fast asleep. A key hangs from the belt.'.slice(0, n.kind === 'sergeant' ? 99 : 12);
  if (g.alarm) return '"Get them!"';
  switch (n.kind) {
    case 'trader': return `"I pay double for ${GOODS[g.craves].name.toLowerCase()}. Everything else, fair price."`;
    case 'cook': return g.errand === 'done' ? '"Best stew in the whole ribcage, thanks to you."' : g.errand === 'asked' ? '"Any luck with that glowing cap?"' : '"Thin stew again. If only I had a glowing cap for it."';
    case 'hand': return '"They work us and the worms the same. I would leave, if I trusted anybody."';
    case 'captain': return '"The worms steer the giants. That makes them dear. Show me something worth it."';
    default: return n.bribed ? '"I never saw you."' : shady(g) ? '"You should not be back here."' : '"Trade all you like. Keep out of the back rooms."';
  }
}

/** The least that covers the price: first what the trader craves, then the cheapest goods, then back out what is not needed. */
function cheapest(g: Game, price: number, craving: boolean): Stock {
  const o: Stock = {};
  const order = GOOD_LIST.filter((k) => g.goods[k]).sort((a, b) => (craving ? Number(b === g.craves) - Number(a === g.craves) : 0) || GOODS[a].value - GOODS[b].value);
  for (const k of order) while (barter(g, o, craving) < price && (o[k] ?? 0) < g.goods[k]!) o[k] = (o[k] ?? 0) + 1;
  for (const k of order) while (o[k] && barter(g, { ...o, [k]: o[k]! - 1 }, craving) >= price) o[k] = o[k]! - 1;
  return o;
}

function Offer({ game, ware, npc, onPay, onClose }: { game: Game; ware: Ware; npc?: Npc; onPay(s: Stock): void; onClose(): void }) {
  const [offer, setOffer] = useState<Stock>({});
  const price = priceOf(game, ware, npc);
  const craving = ware !== 'bribe';
  const now = barter(game, offer, craving);
  const have = GOOD_LIST.filter((k) => (game.goods[k] ?? 0) > 0);
  const change = (k: Good, n: number) => setOffer({ ...offer, [k]: Math.max(0, Math.min(game.goods[k] ?? 0, (offer[k] ?? 0) + n)) });
  const all = barter(game, game.goods, craving);
  return (
    <div className="corpses-part">
      <div className="corpses-row"><h2 className="corpses-grow">{WARES[ware].name}</h2><button type="button" className="corpses-x" aria-label="Close" onClick={onClose}>×</button></div>
      <p>{WARES[ware].line}</p>
      <Bar name="Your offer" value={now} max={Math.max(price, 1)} text={`${now} of ${price}`} color={now >= price ? '#5c8a4a' : '#d08a2c'} />
      <ul className="corpses-goods corpses-offer">
        {have.map((k) => (
          <li key={k}>
            <GoodIcon good={k} />
            <span>{GOODS[k].name}{craving && k === game.craves ? ', counts 2x' : ''}</span>
            <button type="button" aria-label={`Less ${GOODS[k].name}`} disabled={!offer[k]} onClick={() => change(k, -1)}>-</button>
            <b>{offer[k] ?? 0}/{game.goods[k]}</b>
            <button type="button" aria-label={`More ${GOODS[k].name}`} disabled={(offer[k] ?? 0) >= game.goods[k]!} onClick={() => change(k, 1)}>+</button>
          </li>
        ))}
      </ul>
      {all < price && <p className="is-bad">Everything you carry comes to {all}.{lead(game).role !== 'speaker' ? ' With the speaker in front it counts 1.5x.' : ''}</p>}
      {all < price && ware === 'cage' && <p className="corpses-soft">Crates in the back rooms hold more, and each point of standing takes {CAMP.standPrice} off. The cook could use a favor.</p>}
      {all >= price && lead(game).role !== 'speaker' && <p className="corpses-soft">With the speaker in front your goods count 1.5x.</p>}
      <div className="corpses-row corpses-actions"><button type="button" disabled={all < price} onClick={() => setOffer(cheapest(game, price, craving))}>Fill it for me</button><button type="button" disabled={now < price} onClick={() => onPay(offer)}>Shake on it</button></div>
    </div>
  );
}

function worm(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  for (const [c, w] of [['#1f4c57', 9], ['#bff4f2', 6]] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 7, y + Math.sin(t * 4) * 2);
    ctx.quadraticCurveTo(x, y - 6 * Math.sin(t * 4 + 1), x + 7, y + Math.sin(t * 4 + 2) * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ff9fc4';
  ctx.beginPath();
  ctx.arc(x + 8, y + Math.sin(t * 4 + 2) * 2, 2.4, 0, 7);
  ctx.fill();
}
