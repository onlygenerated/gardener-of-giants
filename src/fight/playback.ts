import { hexEquals, type Hex } from '../hex/hex';
import { frameLines } from './describe';
import type { Frame } from './resolve';
import { ACTIONS, FIGHT, UNIT_KINDS, type Side } from './rules';
import type { FightState } from './state';

// What a replay shows at any tick, worked out from the round's frames alone. Nothing here is stored between
// ticks, so the replay can pause, step forward or back, or start over, and always shows a true picture.
// Frames are grouped by tick: everything that starts on one tick happens together and is stepped over together.

export interface ShotFx {
  key: string;
  tick: number;
  from: Hex;
  angle: number;
  length: number;
  side: Side;
  hit: boolean;
}

export interface StrikeFx {
  key: string;
  tick: number;
  hexes: Hex[];
  side: Side;
}

export interface FloaterFx {
  key: string;
  tick: number;
  hex: Hex;
  text: string;
  kind: 'damage' | 'heal';
}

/** A line from a hero to the one it marks or heals. */
export interface LinkFx {
  key: string;
  tick: number;
  from: Hex;
  to: Hex;
  kind: 'mark' | 'heal';
}

export interface PlaybackView {
  units: Record<string, { hex: Hex; hp: number; alive: boolean; burning?: boolean }>;
  /** Wind-up marks standing at this tick, by the creature that set them. */
  windups: Record<string, { hexes: Hex[]; damage: number }>;
  /** Foes carrying the Hunter's mark at this tick. */
  marked: string[];
  shots: ShotFx[];
  strikes: StrikeFx[];
  floaters: FloaterFx[];
  links: LinkFx[];
  /** Vines hacked down so far this round, so the board can draw them cut from the tick of the cut. */
  cuts: Hex[];
  /** Creatures that have struck by this tick, and so cannot hide from the squad. */
  exposed: string[];
  /** Plain words for what happened on the latest tick group so far. */
  caption: string[];
  /** The tick of that group, or null before the first. */
  captionTick: number | null;
}

/** The tick the replay ends on: a little after the last thing that happens, so the last shot and floaters show. */
export function endTickOf(frames: Frame[], ended: boolean): number {
  const last = frames[frames.length - 1];
  return ended && last ? last.tick + 14 : FIGHT.roundTicks + 4;
}

/** The first tick after `tick` where something happens, or `endTick` when nothing is left. */
export function nextStepTick(frames: Frame[], tick: number, endTick: number): number {
  return frames.find((f) => f.tick > tick)?.tick ?? endTick;
}

/** The last tick before `tick` where something happened, or -1 for the start of the round. */
export function prevStepTick(frames: Frame[], tick: number): number {
  let out = -1;
  for (const f of frames) if (f.tick < tick) out = f.tick;
  return out;
}

export function playbackAt(fight: FightState, frames: Frame[], tick: number, linger: number = 7): PlaybackView {
  const units: PlaybackView['units'] = {};
  const windups: PlaybackView['windups'] = {};
  // In turn order a mark outlives the turn that made it, so it shows from the start.
  const marked = new Set<string>(fight.units.filter((u) => u.alive && u.marked).map((u) => u.id));
  const sideOf = (id: string): Side => fight.units.find((u) => u.id === id)?.side ?? 'foe';
  for (const u of fight.units) {
    units[u.id] = { hex: u.hex, hp: u.hp, alive: u.alive, ...(u.burning ? { burning: true } : {}) };
    if (u.alive && u.pending) windups[u.id] = { hexes: u.pending.hexes, damage: u.pending.damage };
  }
  const shots: ShotFx[] = [];
  const strikes: StrikeFx[] = [];
  const floaters: FloaterFx[] = [];
  const links: LinkFx[] = [];
  const cuts: Hex[] = [];
  const exposed = new Set<string>(fight.units.filter((u) => u.exposed).map((u) => u.id));
  let caption: string[] = [];
  let captionTick: number | null = null;
  /** Creatures that hide and are given away by moving (the moss lynx). */
  const stalkers = new Set(fight.units.filter((u) => UNIT_KINDS[u.kind].movesGiveAway).map((u) => u.id));

  for (const f of frames) {
    if (f.tick > tick) break;
    for (const [id, a] of Object.entries(f.after)) units[id] = a;
    for (const w of f.windups) windups[w.by] = { hexes: w.hexes, damage: ACTIONS[ACTIONS[w.type].strike!].damage ?? 0 };
    for (const m of f.marks) if (m.ok) marked.add(m.target);
    for (const c of f.cuts) if (c.ok) cuts.push(c.at);
    for (const sh of f.shots) exposed.add(sh.by);
    for (const st of f.strikes) exposed.add(st.by);
    for (const w of f.windups) exposed.add(w.by);
    for (const m of f.moves) if (!m.blocked && !hexEquals(m.from, m.to) && stalkers.has(m.id)) exposed.add(m.id);
    const recent = tick - f.tick < linger;
    for (const st of f.strikes) {
      delete windups[st.by];
      if (!recent) continue;
      strikes.push({ key: `st${f.tick}${st.by}`, tick: f.tick, hexes: st.hexes, side: sideOf(st.by) });
      for (const h of st.hits) floaters.push({ key: `fs${f.tick}${st.by}${h.id}`, tick: f.tick, hex: f.after[h.id].hex, text: `-${h.damage}`, kind: 'damage' });
    }
    if (recent) {
      for (const sh of f.shots) {
        shots.push({ key: `sh${f.tick}${sh.by}`, tick: f.tick, from: sh.from, angle: sh.angle, length: sh.length, side: sideOf(sh.by), hit: !!sh.hit });
        if (sh.hit) floaters.push({ key: `fl${f.tick}${sh.by}`, tick: f.tick, hex: f.after[sh.hit].hex, text: `-${sh.damage}`, kind: 'damage' });
      }
      for (const m of f.marks) if (m.ok) links.push({ key: `lm${f.tick}${m.by}`, tick: f.tick, from: f.after[m.by].hex, to: f.after[m.target].hex, kind: 'mark' });
      for (const h of f.heals) if (h.ok) links.push({ key: `lh${f.tick}${h.by}`, tick: f.tick, from: f.after[h.by].hex, to: f.after[h.target].hex, kind: 'heal' });
      for (const h of f.heals) if (h.ok && h.amount > 0) floaters.push({ key: `fh${f.tick}${h.by}`, tick: f.tick, hex: f.after[h.target].hex, text: `+${h.amount}`, kind: 'heal' });
    }
    for (const b of f.burns) if (recent) floaters.push({ key: `bn${f.tick}${b.id}`, tick: f.tick, hex: f.after[b.id].hex, text: `-${b.damage}`, kind: 'damage' });
    for (const sp of f.spores) if (recent) floaters.push({ key: `sp${f.tick}${sp.id}`, tick: f.tick, hex: f.after[sp.id].hex, text: `-${sp.damage}`, kind: 'damage' });
    for (const id of f.fell) delete windups[id];
    caption = frameLines(f, fight);
    captionTick = f.tick;
  }
  return { units, windups, marked: [...marked].filter((id) => units[id]?.alive), shots, strikes, floaters, links, cuts, exposed: [...exposed], caption, captionTick };
}
