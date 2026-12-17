import type { FightInfo } from '../log/report';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { costText } from '../camp/items';
import {
  allEntered,
  chamberAt,
  chamberById,
  corpsePath,
  corpseTracks,
  holderOf,
  isSeen,
  knownChambers,
  moveItem,
  pathOut,
  slotsOf,
  touchBloom,
  applyItem,
  visibleFinds,
  type Inside,
} from '../corpse/corpse';
import {
  clearOrders,
  COMPANION_STANCES,
  dungeonVision,
  ensureDungeon,
  fightOf,
  heroTargets,
  huntingIds,
  inFight,
  leaderUnit,
  makeLeader,
  orderOf,
  playTurn,
  previewStrip,
  sendTo,
  setAim,
  setStance,
  stanceOf,
  type CompanionStance,
  stepChoiceTo,
  stops,
  turnsBeforeLeader,
  whoActs,
  type DungeonEvent,
  type Played,
} from '../corpse/dungeon';
import { MOSSBACK, MOSSBACK_MAP, ROOM_TYPES, ZONES, itemDef, type BloomOutcome, type Chamber, type Corpse } from '../corpse/mossback';
import { firstStrikeLine } from '../fight/describe';
import { bombHexes, cutHexes, healTargets, stockLeft, whyNot } from '../fight/plan';
import { playbackAt } from '../fight/playback';
import { ACTIONS, FIGHT, TURNS, UNIT_KINDS, type ActionId, type KindId } from '../fight/rules';
import { isConcealed, lineOfSight } from '../fight/sight';
import { living, unitById, type FightState } from '../fight/state';
import { actorOf, heroChoice, type TurnChoice } from '../fight/turns';
import { hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { linesFor, MOMENTS, type Line } from '../story/story';
import { board as boardTheme } from '../theme';
import { CorpseOverlay } from './CorpseOverlay';
import { FightOverlay, type AimView, type BlastView, type PickView, type PlanView, type TargetView, type UnitView } from './FightOverlay';
import { HeroIcon } from './HeroIcon';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { StoryCard } from './StoryCard';
import { TurnOrder, type TurnChip } from './TurnOrder';

// Inside the Mossback. Since milestone 16 it is an open dungeon (src/corpse/dungeon.ts): one map, one turn-order clock, no
// fight screen. You steer the leader; the other heroes follow it and fight on their own. Time moves only when the leader
// acts. Since step F1 there is one mode: the screen, the taps and the buttons are the same whether or not something hunts
// the squad. Tap a hex and the leader walks there a step at a time while everyone else takes their turns; the walk stops
// when a creature comes into view or notices the squad. The kit buttons (a shot, a flask, a wait) still show where the
// leader lands in the turn strip first; tap it again, or Go, to do it (step F2 makes every tap act at once).
// Walking away is the retreat: a creature that loses the squad goes back to its place. Tapping a creature aims the leader
// at it; tapping a companion and then a creature or a hex gives it an order (milestone 17), and every hero's current target
// is drawn on the map. Finds go into the heroes' slots and then the run pack. Walk out at any time from the belly mouth, and everything carried goes to the stockpile.

type Phase = 'map' | 'card' | 'bloom' | 'mouth';

/** A turn being shown: its effects play out on the board before the dungeon moves on. */
interface Show {
  before: FightState;
  played: Played;
  tick: number;
  end: number;
}

/** The action the player has picked for the leader, waiting to be confirmed. */
interface Picked {
  choice: TurnChoice;
  /** Tapping the same thing again confirms it. */
  key: string;
  label: string;
  /** Where a move ends. */
  to?: Hex;
}

interface LogLine {
  id: number;
  text: string;
}

const START_HINT = 'Tap a hex to walk there, a creature to aim at it, a companion to give it an order. Drag to look around. Long press for details.';

function orderHint(name: string): string {
  return `The ${name}: tap a foe to go for it or a hex to go there, pick a stance, or Lead to steer it yourself. Tap the ${name} again to call it back.`;
}

/** Creatures by kind for a hint line ("The Moss boar", "The Glow beetles and the Puffcap"), parts of a creature left out. */
function kindNames(kinds: KindId[]): { text: string; many: boolean } | null {
  const shown = kinds.filter((k) => !UNIT_KINDS[k].partOf);
  if (!shown.length) return null;
  const counts = new Map<KindId, number>();
  for (const k of shown) counts.set(k, (counts.get(k) ?? 0) + 1);
  const parts = [...counts].map(([k, n]) => (n > 1 ? `${UNIT_KINDS[k].name}s` : UNIT_KINDS[k].name));
  return { text: `The ${parts.join(' and the ')}`, many: shown.length > 1 };
}

/** The line for a stance in the squad list and the hint: "follows", "guards the leader", and so on. */
function stanceTag(stance: CompanionStance): string {
  return COMPANION_STANCES.find((x) => x.id === stance)!.tag;
}
const LOG_LIMIT = 60;

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  inside: Inside;
  /** Walking is not a save point. */
  setInside(i: Inside): void;
  /** A save point: entering a chamber, a fight starting or ending. */
  onCheckpoint(i: Inside): void;
  onFallen(kinds: KindId[]): void;
  /** A fight is over: the game logs it and hands out experience (milestone 12). */
  onFightEnd(info: FightInfo, final: FightState): void;
  /** The squad walks out of the belly with what it carries. */
  onWalkOut(i: Inside): void;
  /** Everyone fell: the run is over. */
  onLost(i: Inside): void;
  /** Creatures the squad can see, for the journal. */
  onSeen(kinds: KindId[]): void;
  /** The map being played: the hand-made Mossback unless the room lab hands in a generated one. */
  map?: Corpse;
}

function itemLine(id: string): string {
  const def = itemDef(id);
  const worth = def.gives ? costText(def.gives) : def.artifact ? 'a story item' : '';
  return worth ? `${def.name} (${worth})` : def.name;
}

function whereName(to: KindId | 'pack'): string {
  return to === 'pack' ? 'the run pack' : `the ${UNIT_KINDS[to].name}`;
}

/** A why-not reason cut down to fit under a button label. */
function shortReason(why: string): string {
  if (why.startsWith('Needs')) return why.split(',')[0];
  if (why.startsWith('Out of range')) return 'Out of range';
  if (why === 'No foe in sight') return 'None in sight';
  if (why === 'Nobody in reach') return 'Nobody near';
  if (why === 'No vines in reach') return 'No vines';
  return why;
}

/** True when a turn did something the squad should watch: a shot, a strike, a heal, a cut, a fall. */
function eventful(p: Played): boolean {
  return p.turn.frames.some((f) => f.shots.length || f.strikes.length || f.windups.length || f.marks.length || f.heals.length || f.cuts.length || f.spores.length || f.burns.length || f.fell.length);
}

export function CorpseScreen({ isDesktop, switcher, inside: given, setInside, onCheckpoint, onFallen, onFightEnd, onWalkOut, onLost, onSeen, map = MOSSBACK_MAP }: Props) {
  // A save from before milestone 16 has no dungeon: it is made here, once.
  const inside = useMemo(() => (given.corpse.dungeon ? given : ensureDungeon(given, map)), [given, map]);
  useEffect(() => {
    if (inside !== given) setInside(inside);
  }, [inside, given, setInside]);
  const { world, corpse } = inside;

  const [phase, setPhase] = useState<Phase>('map');
  const [queue, setQueue] = useState<Hex[]>([]);
  /** Walking to the mouth to leave: arriving there walks out without asking. */
  const [leaving, setLeaving] = useState(false);
  const here = chamberById(corpse.chamber, map);
  const [hint, setHint] = useState(() => (here ? `${ZONES[here.zone]}: ${here.name}. ${here.line}` : START_HINT));
  /** A lore card or a story pause. */
  const [card, setCard] = useState<{ title: string; text?: string; lines?: Line[] } | null>(null);
  const [bloom, setBloom] = useState<{ chamber: Chamber; outcome: BloomOutcome | null } | null>(null);
  const [picked, setPickedItem] = useState<string | null>(null);
  const [packOpen, setPackOpen] = useState(false);
  const [show, setShow] = useState<Show | null>(null);
  const [choice, setChoice] = useState<Picked | null>(null);
  /** Bomb, Salve or Cut, waiting for a tap on the board. */
  const [tool, setTool] = useState<ActionId | null>(null);
  /** The companion the player is giving an order to (milestone 17): the next tap on a creature or a hex is the order. */
  const [orderFor, setOrderFor] = useState<string | null>(null);
  /** The creatures in view when a walk began: a walk stops when another one comes into view (step F1). */
  const walkSeen = useRef<Set<string>>(new Set());
  const [log, setLog] = useState<LogLine[]>([]);
  const nextLogId = useRef(1);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const addLog = useCallback((lines: string[]) => {
    if (!lines.length) return;
    setLog((old) => [...lines.map((text) => ({ id: nextLogId.current++, text })).reverse(), ...old].slice(0, LOG_LIMIT));
  }, []);

  // ---- the dungeon as it stands ----
  const fight = useMemo(() => fightOf(corpse, map), [corpse, map]);
  const lead = leaderUnit(inside);
  const hunted = inFight(corpse);
  const actor = actorOf(fight);
  const myTurn = !!actor && actor.id === world.leader;
  const ready = phase === 'map' && !show;
  const canAct = ready && myTurn && !queue.length;

  const explored = useMemo(() => new Set(corpse.explored), [corpse.explored]);
  const tracks = useMemo(() => corpseTracks(world, corpse, map), [world, corpse, map]);
  const finds = useMemo(() => visibleFinds(corpse, map), [corpse, map]);
  const known = knownChambers(corpse, map);
  const onMouth = hexEquals(corpse.at, map.mouth);

  const view = useMemo(() => (show ? playbackAt(show.before, show.played.turn.frames, show.tick, TURNS.linger) : null), [show]);
  const shownFight = show ? show.before : fight;
  const vision = useMemo(() => dungeonVision(inside, map), [inside, map]);
  const unitsBase: UnitView[] = shownFight.units.map((u) => {
    const r = view?.units[u.id];
    return { id: u.id, kind: u.kind, side: u.side, name: u.name, maxHp: u.maxHp, hex: r ? r.hex : u.hex, hp: r ? r.hp : u.hp, alive: r ? r.alive : u.alive, marked: view ? view.marked.includes(u.id) : u.marked, burning: r ? !!r.burning : !!u.burning };
  });
  const heroHexes = unitsBase.filter((u) => u.side === 'hero' && u.alive).map((u) => u.hex);
  const exposed = new Set(view ? view.exposed : shownFight.units.filter((u) => u.exposed).map((u) => u.id));
  const units: UnitView[] = unitsBase.map((u) => ({ ...u, hidden: u.side === 'foe' && u.alive && isConcealed(shownFight.board, u.kind, u.hex, exposed.has(u.id), heroHexes) }));
  const seenFoe = (id: string): boolean => {
    const v = units.find((u) => u.id === id);
    return !!v && v.alive && !v.hidden && vision.has(hexKey(v.hex));
  };
  // The leader's aim (milestone 17) counts while the squad can see that creature.
  const aimed = corpse.dungeon?.aims?.[world.leader];
  const targetId = aimed && seenFoe(aimed) ? aimed : null;
  const seenKey = [...new Set(units.filter((u) => u.side === 'foe' && seenFoe(u.id)).map((u) => u.kind))].sort().join(',');
  useEffect(() => {
    if (seenKey) onSeen(seenKey.split(',') as KindId[]);
  }, [seenKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearPick = () => {
    setChoice(null);
    setTool(null);
  };

  // ---- what happened on a turn: hints, cards, saves, the log and experience ----
  /** Takes the dungeon after some turns and shows what happened. Returns false when walking must stop. */
  const apply = useCallback(
    (next: Inside, events: DungeonEvent[], lastStep = false): boolean => {
      const lines: string[] = [];
      let go = true;
      let save = false;
      let walkOut = false;
      const squadKinds = next.world.squad.map((m) => m.kind);
      const talks: { title: string; lines: Line[] }[] = [];
      const fell: KindId[] = [];
      for (const e of events) {
        if (e.kind === 'enter') {
          lines.push(`${ZONES[e.chamber.zone]}: ${e.chamber.name}. ${e.chamber.line}`);
          save = true;
        }
        if (e.kind === 'vent') lines.push(`Spores sting for ${e.damage}.`);
        if (e.kind === 'find') lines.push(`Found ${itemLine(e.item)}. It goes to ${whereName(e.to)}.`);
        if (e.kind === 'moment') {
          const t = { title: MOMENTS[e.moment].title, lines: linesFor(e.moment, squadKinds) };
          if (t.lines.length) talks.push(t);
        }
        if (e.kind === 'card') {
          setCard(e.chamber.card!);
          setPhase('card');
          go = false;
        }
        if (e.kind === 'bloom') {
          setBloom({ chamber: e.chamber, outcome: null });
          setPhase('bloom');
          go = false;
        }
        if (e.kind === 'mouth' && (leaving || lastStep)) {
          if (leaving) walkOut = true;
          else setPhase('mouth');
          go = false;
        }
        if (e.kind === 'wake') {
          // Creatures noticed the squad. Nothing on screen switches (step F1): a line, and the walk stops.
          const names = kindNames(e.creatures.flatMap((id) => next.corpse.dungeon!.units.filter((u) => u.id === id).map((u) => u.kind)));
          const first = huntingIds(next.corpse.dungeon!).length === e.creatures.length;
          // The chamber's own line when all of it comes at once; otherwise just who noticed.
          const whole = next.corpse.dungeon!.units.filter((u) => u.alive && u.id.startsWith(`${e.chamber.id}:`)).every((u) => e.creatures.includes(u.id));
          const said = whole ? e.chamber.fight!.intro : names ? `${names.text} ${names.many ? 'notice' : 'notices'} the squad.` : '';
          if (e.opens) {
            lines.push(`${said} ${first ? firstStrikeLine(next.world.leader) : ''}Walking away is the retreat.`);
            addLog([`${e.chamber.name}: ${e.chamber.fight!.intro}`]);
            save = true;
          } else if (said) lines.push(said);
          go = false;
        }
        if (e.kind === 'won') {
          onFightEnd({ where: e.chamber.name, inside: true, auto: false }, e.report);
          const got = e.loot.map((l) => `${itemLine(l.item)} to ${whereName(l.to)}`);
          lines.push(`${e.chamber.name} is clear.${got.length ? ` Taken: ${got.join('; ')}.` : ''}`);
          addLog([`${e.chamber.name} is clear.`]);
          for (const m of e.moments) {
            const t = { title: MOMENTS[m].title, lines: linesFor(m, squadKinds) };
            if (t.lines.length) talks.push(t);
          }
          save = true;
        }
        if (e.kind === 'left') {
          onFightEnd({ where: e.chamber.name, inside: true, auto: false }, e.report);
          lines.push(`The creatures of the ${e.chamber.name} lost the squad and go back. They wait there, whole again.`);
          addLog([`The ${e.chamber.name}'s creatures go back.`]);
          save = true;
        }
        if (e.kind === 'fell') {
          fell.push(...e.heroes);
          lines.push(`${e.heroes.map((k) => `The ${UNIT_KINDS[k].name}`).join(' and ')} ${e.heroes.length === 1 ? 'falls' : 'fall'}.`);
        }
        if (e.kind === 'lost') {
          for (const r of e.reports) onFightEnd({ where: r.chamber.name, inside: true, auto: false }, r.report);
          setInside(next);
          if (fell.length) onFallen(fell);
          onLost(next);
          return false;
        }
      }
      if (talks.length) {
        setCard(talks[0]);
        setPhase('card');
        go = false;
      }
      if (save) onCheckpoint(next);
      else setInside(next);
      if (fell.length) onFallen(fell);
      if (walkOut) {
        onWalkOut(next);
        return false;
      }
      if (lines.length) setHint(lines.join(' '));
      else if (lastStep) setHint(START_HINT);
      if (!go) {
        setQueue([]);
        setLeaving(false);
      }
      return go;
    },
    [leaving, onFightEnd, onCheckpoint, setInside, onFallen, onLost, onWalkOut, addLog],
  );

  /**
   * Whether a turn is worth showing on the board before the dungeon moves on: a hero acting, a hero hit, or something the
   * squad can see hunting it (its moves too). Everything else passes at once, whether or not something hunts the squad.
   */
  const worthWatching = useCallback(
    (r: Played, from: Inside): boolean => {
      const before = fightOf(from.corpse, map);
      const who = unitById(before, r.turn.by);
      if (!who) return false;
      if (who.side === 'hero') return eventful(r);
      const hitsHero = r.turn.frames.some((f) => f.shots.some((sh) => sh.hit && unitById(before, sh.hit)?.side === 'hero') || f.strikes.length);
      if (hitsHero) return true;
      const seen = dungeonVision(from, map).has(hexKey(who.hex)) && !isConcealed(before.board, who.kind, who.hex, !!who.exposed, before.units.filter((u) => u.side === 'hero' && u.alive).map((u) => u.hex));
      const hunting = huntingIds(from.corpse.dungeon!).includes(who.id);
      return seen && (eventful(r) || (hunting && r.turn.choice !== 'wait'));
    },
    [map],
  );

  /** Plays the next turn (the leader's with `choice`), showing its effects on the board first when it is worth watching. */
  const playOne = useCallback(
    (choice?: TurnChoice) => {
      const r = playTurn(inside, choice, map);
      clearPick();
      if (!worthWatching(r, inside)) {
        apply(r.inside, r.events);
        return;
      }
      const last = r.turn.frames[r.turn.frames.length - 1];
      setShow({ before: fight, played: r, tick: r.turn.at - 1, end: last.tick + TURNS.linger });
    },
    [inside, fight, apply, worthWatching, map], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /**
   * Everyone but the leader takes their turns until the leader's comes up. Turns worth watching are shown one at a time;
   * the rest pass at once. The same whether or not a creature hunts the squad (step F1).
   */
  const playRest = useCallback(() => {
    let cur = inside;
    const events: DungeonEvent[] = [];
    for (let n = 0; n < 200; n++) {
      const who = whoActs(cur, map);
      if (!who || who.id === cur.world.leader) break;
      const r = playTurn(cur, undefined, map);
      if (worthWatching(r, cur)) {
        if (cur !== inside && !apply(cur, events)) return;
        const last = r.turn.frames[r.turn.frames.length - 1];
        setShow({ before: fightOf(cur.corpse, map), played: r, tick: r.turn.at - 1, end: last.tick + TURNS.linger });
        return;
      }
      cur = r.inside;
      events.push(...r.events);
      if (r.events.some(stops)) break;
    }
    apply(cur, events);
  }, [inside, map, apply, worthWatching]);

  // A shown turn plays out, rests a moment, then the dungeon moves on.
  const showDone = !!show && show.tick >= show.end;
  useEffect(() => {
    if (!show || showDone) return;
    let last = performance.now();
    let acc = 0;
    let raf = 0;
    const loop = (now: number) => {
      acc += now - last;
      last = now;
      const steps = Math.floor(acc / FIGHT.replayTickMs);
      if (steps > 0) {
        acc -= steps * FIGHT.replayTickMs;
        setShow((cur) => (cur ? { ...cur, tick: Math.min(cur.end, cur.tick + steps) } : cur));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [show !== null, showDone]); // eslint-disable-line react-hooks/exhaustive-deps
  const finishShow = useCallback(() => {
    if (!show) return;
    const lines = show.played.turn.frames.flatMap((f) => playbackAt(show.before, [f], f.tick).caption.map((t) => `Tick ${f.tick}: ${t}`));
    addLog(lines);
    setShow(null);
    apply(show.played.inside, show.played.events);
  }, [show, apply, addLog]);
  useEffect(() => {
    if (!showDone) return;
    const id = window.setTimeout(finishShow, TURNS.restMs);
    return () => window.clearTimeout(id);
  }, [showDone, finishShow]);

  // ---- the clock: everyone but the leader acts by themselves ----
  useEffect(() => {
    if (!ready || !actor) return;
    if (!myTurn) {
      const id = window.setTimeout(playRest, 0);
      return () => window.clearTimeout(id);
    }
    if (!queue.length) return;
    // A walk stops when a creature comes into view that was not in view when it began (step F1).
    const fresh = units.filter((u) => u.side === 'foe' && seenFoe(u.id) && !walkSeen.current.has(u.id));
    if (fresh.length) {
      setQueue([]);
      setLeaving(false);
      const names = kindNames(fresh.map((u) => u.kind));
      setHint(`${names ? `${names.text} ${names.many ? 'come' : 'comes'} into view.` : 'Something comes into view.'} Tap a hex to walk on, or a button to act.`);
      return;
    }
    // Walking: the leader takes a step, then everyone else takes their turns.
    const id = window.setTimeout(() => {
      const choice = stepChoiceTo(inside, queue[0], map);
      const rest = queue.slice(1);
      if (!choice) {
        setQueue([]);
        setLeaving(false);
        setHint('Something stands in the way.');
        return;
      }
      const r = playTurn(inside, choice, map);
      const go = apply(r.inside, r.events, !rest.length);
      setQueue(go ? rest : []);
      if (!go || !rest.length) setLeaving(false);
    }, MOSSBACK.stepMs);
    return () => window.clearTimeout(id);
  }, [ready, actor, myTurn, queue, inside, apply, playRest]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the leader in view, also when the panel for a companion opens or closes and the board changes size.
  const leadKey = lead ? hexKey(lead.hex) : '';
  useEffect(() => {
    if (!lead) return;
    boardRef.current?.focus(lead.hex);
    const id = window.requestAnimationFrame(() => boardRef.current?.focus(lead.hex));
    return () => window.cancelAnimationFrame(id);
  }, [leadKey, hexSize, orderFor === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the leader's actions ----

  /** Picks an action for the leader; picking the same one again does it. */
  const pick = (wish: TurnChoice, key: string, label: string, to?: Hex) => {
    if (!canAct) return;
    if (choice?.key === key) return confirm();
    const c = heroChoice(fight, wish);
    if ('why' in c) {
      setHint(c.why);
      return;
    }
    setChoice({ choice: c.choice, key, label, to });
    setHint(`${label}. See where you land in the turn strip, then tap it again or Go.`);
  };
  const confirm = () => {
    if (!canAct || !choice) return;
    playOne(choice.choice);
  };

  const describeHex = (h: Hex): string => {
    const cell = cellAt(fight.board, h);
    if (!cell) return '';
    if (!isSeen(corpse, h)) return tracks.some((t) => hexEquals(t, h)) ? 'Fresh tracks in the fog. Something waits there.' : 'Fog. Nobody has seen this hex.';
    const there = units.find((u) => u.alive && hexEquals(u.hex, h));
    if (there && (there.side === 'hero' || seenFoe(there.id))) return `${there.name}, ${there.hp}/${there.maxHp}. ${UNIT_KINDS[there.kind].note}`;
    const ch = chamberAt(h, map);
    const find = finds.find((f) => hexEquals(f.hex, h));
    if (find) return `${itemLine(find.id)}. ${itemDef(find.id).note}`;
    const mark = fight.units.find((u) => u.alive && u.pending?.hexes.some((x) => hexEquals(x, h)));
    if (ch?.at && hexEquals(ch.at, h)) {
      if (ch.type === 'entry') return 'The belly mouth: the way out.';
      if (ch.type === 'bloom') return corpse.done.includes(ch.id) ? 'The bloom, closed now.' : 'A strange bloom. Step on it to decide whether to touch it.';
      if (ch.featureMoment) return corpse.done.includes(ch.id) ? `${MOMENTS[ch.featureMoment].title}, seen.` : 'The lookout. Step on it to look out over the land.';
      if (ch.card) return corpse.done.includes(ch.id) ? `${ch.card.title}, seen.` : `${ch.card.title}. Step on it to look.`;
    }
    const t = TERRAIN[cell.terrain];
    const base = ch ? `${ch.name} (${ROOM_TYPES[ch.type]}). ${t.name}. ${t.note}` : `${t.name}. ${t.note}`;
    return mark?.pending ? `${base} Marked: takes ${mark.pending.damage} when the ${mark.name}'s turn comes up.` : base;
  };

  /** An order or an aim, or why not. Orders cost no time, so they work on anyone's turn. */
  const order = (r: Inside | { why: string }, done: string) => {
    if ('why' in r) return setHint(r.why);
    setInside(r);
    setHint(done);
  };

  /** The tap after a companion was picked for an order: a creature to focus, a hex to go to, or the companion to call it back. */
  const giveOrder = (h: Hex, there: UnitView | undefined) => {
    const mate = unitById(fight, orderFor);
    setOrderFor(null);
    if (!mate?.alive) return;
    if (there?.id === mate.id) return order(clearOrders(inside, mate.id), `The ${mate.name} ${stanceTag(stanceOf(corpse.dungeon, mate.id))}.`);
    if (there?.side === 'hero') {
      if (there.id === world.leader) return setHint('Order dropped.');
      setOrderFor(there.id);
      return setHint(orderHint(there.name));
    }
    if (there && seenFoe(there.id)) return order(setAim(inside, mate.id, there.id), `The ${mate.name} goes for the ${there.name}.`);
    order(sendTo(inside, mate.id, h, map), `The ${mate.name} heads there, and holds that spot in a fight.`);
  };

  /** A companion takes a stance (milestone 18). Costs no time, so it works on anyone's turn. */
  const pickStance = (id: string, stance: CompanionStance) => {
    const mate = unitById(fight, id);
    if (!mate) return;
    const def = COMPANION_STANCES.find((x) => x.id === stance)!;
    order(setStance(inside, id, stance), `The ${mate.name} ${def.tag}. ${def.note}`);
  };

  /** Any living hero can be made the leader at any time (milestone 18); the old leader goes back to its stance. */
  const takeLead = (id: string) => {
    if (phase !== 'map' || show) return;
    const r = makeLeader(inside, id, map);
    if ('why' in r) return setHint(r.why);
    const old = UNIT_KINDS[world.leader].name;
    setOrderFor(null);
    clearPick();
    setQueue([]);
    setLeaving(false);
    apply(r.inside, r.events);
    // After apply, so the swap is what the hint says even when the new leader stands in another chamber.
    setHint(`The ${UNIT_KINDS[r.inside.world.leader].name} leads now. The ${old} ${stanceTag(stanceOf(r.inside.corpse.dungeon, world.leader))}.`);
  };

  /** Picks a companion for orders, or drops it. */
  const pickMate = (id: string) => {
    if (id === world.leader) return;
    clearPick();
    if (orderFor === id) {
      setOrderFor(null);
      setHint('');
      return;
    }
    setOrderFor(id);
    setHint(orderHint(UNIT_KINDS[id as KindId]?.name ?? id));
  };

  const onTap = (h: Hex) => {
    if (phase !== 'map' || show) return;
    setLeaving(false);
    const there = units.find((u) => u.alive && hexEquals(u.hex, h));
    if (orderFor) return giveOrder(h, there);
    // A companion: give it an order (unless the Salve is armed and waiting for a hero).
    if (there && there.side === 'hero' && there.id !== world.leader && !tool) {
      clearPick();
      setOrderFor(there.id);
      setHint(orderHint(there.name));
      return;
    }
    // A creature: the leader aims at it, or stops aiming.
    if (there && there.side === 'foe' && seenFoe(there.id) && !tool) {
      const on = targetId === there.id ? null : there.id;
      setChoice(null);
      order(setAim(inside, world.leader, on), on ? `Aiming at the ${there.name}. Shots and marks go there while it is in reach.` : 'Target cleared. Shots go at the nearest foe in sight.');
      return;
    }
    if (!myTurn) {
      setHint(describeHex(h));
      return;
    }
    const s = fight;
    const me = lead && unitById(s, lead.id);
    if (!me) return;
    if (tool) {
      const def = ACTIONS[tool];
      if (def.effect === 'lob' || def.effect === 'cut') pick({ type: tool, at: h }, `${tool}@${hexKey(h)}`, def.effect === 'lob' ? `Throw a ${def.name} there` : 'Cut those vines', h);
      else if (there && there.side === 'hero') pick({ type: tool, target: there.id }, `${tool}>${there.id}`, `${def.name} on the ${there.name}`);
      else setHint('Tap one of the lit heroes, or tap the button again to put it away.');
      return;
    }
    if (hexEquals(h, me.hex)) {
      setQueue([]);
      if (onMouth && !hunted) setPhase('mouth');
      else setHint(`The ${me.name} leads. Tap a hex to walk there, a foe to aim at it, or a button.`);
      return;
    }
    clearPick();
    if (!isSeen(corpse, h)) {
      setQueue([]);
      setHint('Fog. Walk closer to see what is there.');
      return;
    }
    const path = corpsePath(corpse, h, map);
    if (!path) {
      setQueue([]);
      const cell = cellAt(fight.board, h);
      setHint(cell && TERRAIN[cell.terrain].blocksMove ? `${TERRAIN[cell.terrain].name}. No way through.` : 'No way there that the squad has seen.');
      return;
    }
    setHint('Walking.');
    walkSeen.current = new Set(units.filter((u) => u.side === 'foe' && seenFoe(u.id)).map((u) => u.id));
    setQueue(path);
  };

  const walkOutNow = () => {
    if (phase !== 'map' || hunted) return;
    const path = pathOut(corpse, map);
    if (!path) return setHint('No way back to the mouth that the squad has seen.');
    if (!path.length) return onWalkOut(inside);
    setHint('Heading back to the belly mouth to walk out.');
    setLeaving(true);
    walkSeen.current = new Set(units.filter((u) => u.side === 'foe' && seenFoe(u.id)).map((u) => u.id));
    setQueue(path);
  };

  // Keys: Enter does the picked action, Escape drops it, the tool or the target.
  const dropAim = () => order(setAim(inside, world.leader, null), 'Target cleared. Shots go at the nearest foe in sight.');
  const keyRef = useRef({ confirm, clearPick, dropAim, setOrderFor, choice, tool, targetId, orderFor });
  keyRef.current = { confirm, clearPick, dropAim, setOrderFor, choice, tool, targetId, orderFor };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' '))) return;
      const k = keyRef.current;
      if (e.key === 'Enter' && k.choice) {
        e.preventDefault();
        k.confirm();
      } else if (e.key === 'Escape') {
        if (k.orderFor) k.setOrderFor(null);
        else if (k.choice || k.tool) k.clearPick();
        else if (k.targetId) k.dropAim();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- drawing the fight on the map ----
  const me = lead ? unitById(fight, lead.id) : undefined;
  const marks = (view ? Object.values(view.windups) : living(fight, 'foe').flatMap((u) => (u.pending ? [{ hexes: u.pending.hexes, damage: u.pending.damage }] : [])))
    .map((m) => ({ ...m, hexes: m.hexes.filter((h) => vision.has(hexKey(h))) }))
    .filter((m) => m.hexes.length);
  const plans: PlanView[] = choice?.to && me ? [{ id: me.id, kind: me.kind, path: [me.hex, choice.to], ghost: choice.to }] : [];
  const pickedAction = choice && choice.choice.type !== 'wait' ? (choice.choice as { type: ActionId; target?: string; at?: Hex }) : null;
  const aims: AimView[] = (() => {
    if (view) return view.links.map((l) => ({ key: l.key, from: l.from, to: l.to, clear: true, kind: l.kind }));
    if (!pickedAction || !me) return [];
    const effect = ACTIONS[pickedAction.type].effect;
    const t = unitById(fight, pickedAction.target);
    if (!t?.alive || (effect !== 'shot' && effect !== 'mark' && effect !== 'heal')) return [];
    return [{ key: 'aim', from: me.hex, to: t.hex, clear: effect === 'shot' ? lineOfSight(fight.board, me.hex, t.hex) : true, kind: effect === 'shot' ? 'shot' : effect === 'mark' ? 'mark' : 'heal' }];
  })();
  const blasts: BlastView[] = pickedAction && ACTIONS[pickedAction.type].effect === 'lob' && pickedAction.at ? [{ key: 'blast', hexes: [pickedAction.at, ...neighbors(pickedAction.at)].filter((h) => cellAt(fight.board, h)), damage: ACTIONS[pickedAction.type].damage ?? 0 }] : [];
  const cutting = pickedAction && ACTIONS[pickedAction.type].effect === 'cut' && pickedAction.at ? [pickedAction.at] : [];
  const picks: PickView[] =
    canAct && tool && me
      ? ACTIONS[tool].effect === 'lob'
        ? bombHexes(fight, me, tool).map((hex) => ({ hex, kind: 'bomb' as const }))
        : ACTIONS[tool].effect === 'cut'
          ? cutHexes(fight, me, tool).map((hex) => ({ hex, kind: 'cut' as const }))
          : healTargets(fight, me, tool).map((u) => ({ hex: u.hex, kind: 'heal' as const }))
      : [];

  const heroAims = useMemo(() => heroTargets(inside, map), [inside, map]);
  const targets: TargetView[] = heroAims.flatMap((t): TargetView[] => {
    const from = units.find((u) => u.id === t.hero && u.alive);
    if (!from) return [];
    if (t.spot) return [{ key: `spot${t.hero}`, from: from.hex, to: t.spot, ordered: true, spot: true }];
    const to = units.find((u) => u.id === t.target);
    return to && seenFoe(to.id) ? [{ key: `aim${t.hero}`, from: from.hex, to: to.hex, ordered: t.ordered, spot: false }] : [];
  });

  const overlay = (
    <>
      <CorpseOverlay
        board={fight.board}
        hexSize={hexSize}
        stepMs={MOSSBACK.stepMs}
        explored={explored}
        chambers={map.chambers}
        waiting={new Set()}
        finds={finds}
        tracks={tracks}
        tokens={[]}
        path={queue}
        fog={false}
      />
      <FightOverlay
        board={fight.board}
        hexSize={hexSize}
        units={units}
        vision={vision}
        explored={explored}
        marks={marks}
        activeId={canAct ? (lead?.id ?? null) : (show?.played.turn.by ?? null)}
        targetId={targetId}
        moves={[]}
        plans={plans}
        aims={aims}
        targets={targets}
        orderingId={orderFor}
        blasts={blasts}
        picks={picks}
        cutting={cutting}
        cutDown={view?.cuts ?? []}
        hazards={[]}
        drift={[]}
        rim={false}
        deepFog={0.97}
        shots={view?.shots ?? []}
        strikes={view?.strikes ?? []}
        floaters={view?.floaters ?? []}
      />
    </>
  );

  // ---- the turn strip: only while a picked action waits for Go, to show where the leader lands (step F2 moves it to the Lab) ----
  const preview = canAct && choice ? previewStrip(inside, choice.choice, TURNS.orderShown, map) : null;
  const strip = preview ?? [];
  const chips: TurnChip[] = strip.map((o, i) => {
    const u = unitById(fight, o.id)!;
    const seen = u.side === 'hero' || seenFoe(u.id);
    return { key: `${i}${o.id}`, name: seen ? (u.id === world.leader ? `${u.name} (you)` : u.name) : 'Unseen', side: u.side, at: o.at, strike: o.strike && seen, status: seen ? `${u.hp}/${u.maxHp}` : '', kind: seen ? u.kind : undefined, landing: o.landing, leader: u.id === world.leader };
  });
  const stripView = chips.length ? <TurnOrder chips={chips} now={strip[0]?.at ?? 0} preview={!!preview} /> : null;
  const landLine = preview && choice ? (turnsBeforeLeader(preview) === 0 ? 'You act again straight away.' : `${turnsBeforeLeader(preview)} ${turnsBeforeLeader(preview) === 1 ? 'turn comes' : 'turns come'} before your next.`) : '';

  // ---- buttons ----
  const kit = me ? me.kit.filter((t) => ACTIONS[t].effect !== 'move') : [];
  const kitButtons = kit.map((type) => {
    const def = ACTIONS[type];
    const why = me && canAct ? whyNot(fight, me, type, def.effect === 'shot' || def.effect === 'mark' ? targetId : null) : 'Wait for your turn';
    const armed = tool === type;
    const isPicked = choice?.choice.type === type;
    const left = me ? stockLeft(me, type) : Infinity;
    const sub = armed ? 'tap target' : isPicked ? 'tap again' : why ? shortReason(why) : Number.isFinite(left) ? `${left} left, ${def.cost}` : `${def.cost} ticks`;
    const onClick = () => {
      if (def.effect === 'lob' || def.effect === 'heal' || def.effect === 'cut') {
        setChoice(null);
        if (armed) {
          setTool(null);
          setHint('');
          return;
        }
        const w = me && whyNot(fight, me, type);
        if (w) return setHint(w);
        setTool(type);
        setHint(def.effect === 'lob' ? `Tap a lit hex to throw the ${def.name}. It hits that hex and the six round it.` : def.effect === 'cut' ? 'Tap a lit patch of vines next to the leader to cut it.' : `Tap a lit hero to use the ${def.name} on.`);
        return;
      }
      setTool(null);
      pick({ type, target: targetId ?? undefined }, `${type}>${targetId ?? ''}`, def.name);
    };
    return (
      <button key={type} type="button" className={`act${armed ? ' is-armed' : ''}${isPicked ? ' is-picked' : ''}`} disabled={!canAct || (!!why && !armed)} aria-pressed={armed || isPicked} onClick={onClick} title={def.note}>
        <span className="act-name">{def.short}</span>
        <span className="act-sub">{sub}</span>
      </button>
    );
  });
  const waitPicked = choice?.choice.type === 'wait';
  const fightActions = (
    <div className="fight-actions">
      {kitButtons}
      <button type="button" className={`act${waitPicked ? ' is-picked' : ''}`} disabled={!canAct} title="Do nothing for a moment." onClick={() => pick({ type: 'wait' }, 'wait', 'Wait')}>
        <span className="act-name">Wait</span>
        <span className="act-sub">{waitPicked ? 'tap again' : `${TURNS.waitCost} ticks`}</span>
      </button>
      {show && (
        <button type="button" className="act" onClick={() => setShow((cur) => (cur ? { ...cur, tick: cur.end } : cur))}>
          <span className="act-name">Skip</span>
        </button>
      )}
      <button type="button" className="act act-go" disabled={!canAct || !choice} onClick={confirm}>
        <span className="act-name">Go</span>
        <span className="act-sub">{choice ? choice.label.split(' (')[0] : 'pick first'}</span>
      </button>
    </div>
  );

  // ---- items ----
  const pickedHolder = picked ? holderOf(corpse, picked) : null;
  const itemChip = (id: string) => (
    <button key={id} type="button" className={`item-chip${picked === id ? ' is-on' : ''}`} aria-pressed={picked === id} onClick={() => setPickedItem(picked === id ? null : id)}>
      {itemDef(id).name}
    </button>
  );
  const emptyChips = (n: number) => Array.from({ length: n }, (_, i) => <span key={`e${i}`} className="item-chip is-empty">empty</span>);

  /** What a hero is doing, for the squad list: leading, an order the player gave, or its stance. */
  function orderTag(kind: KindId): string {
    if (kind === world.leader) return targetId ? `leads, aims at the ${unitById(fight, targetId)!.name}` : 'leads';
    const o = orderOf(inside, kind);
    if (o?.kind === 'focus') return `goes for the ${unitById(fight, o.target)?.name ?? 'foe'}`;
    if (o?.kind === 'spot') return 'holds a spot';
    return stanceTag(stanceOf(corpse.dungeon, kind));
  }

  // The companion picked for orders: its stance, and the lead (milestone 18).
  const mate = orderFor ? unitById(fight, orderFor) : undefined;
  const mateStance = mate ? stanceOf(corpse.dungeon, mate.id) : null;
  const matePanel = mate && mate.alive && (
    <div className="mate-panel" role="group" aria-label={`Orders for the ${mate.name}`}>
      <span className="mate-name">The {mate.name}: stance, or take the lead</span>
      <div className="mate-actions">
        {COMPANION_STANCES.map((st) => (
          <button key={st.id} type="button" className={`act${mateStance === st.id ? ' is-picked' : ''}`} aria-pressed={mateStance === st.id} title={st.note} disabled={phase !== 'map'} onClick={() => pickStance(mate.id, st.id)}>
            <span className="act-name">{st.name}</span>
          </button>
        ))}
        <button type="button" className="act act-go" title={`Make the ${mate.name} the leader. The ${UNIT_KINDS[world.leader].name} goes back to its stance.`} disabled={phase !== 'map' || !!show} onClick={() => takeLead(mate.id)}>
          <span className="act-name">Lead</span>
        </button>
        <button type="button" className="act" title="Close" aria-label="Close" onClick={() => (setOrderFor(null), setHint(''))}>
          <span className="act-name">×</span>
        </button>
      </div>
    </div>
  );

  const squadRows = world.squad.map((m) => {
    const n = slotsOf(corpse, m.kind).length;
    return (
      <li key={m.kind} className={`squad-row${m.kind === world.leader ? ' is-leader' : ''}`}>
        <HeroIcon kind={m.kind} />
        {m.kind === world.leader ? (
          <span className="squad-name">
            {UNIT_KINDS[m.kind].name}
            <span className="squad-tag"> {orderTag(m.kind)}</span>
          </span>
        ) : (
          <button type="button" className={`squad-name squad-pick${orderFor === m.kind ? ' is-on' : ''}`} aria-pressed={orderFor === m.kind} title="Stance, orders, or make this hero the leader" onClick={() => pickMate(m.kind)}>
            {UNIT_KINDS[m.kind].name}
            <span className="squad-tag"> {orderTag(m.kind)}</span>
          </button>
        )}
        <span className="squad-items">{n ? `${n}/${MOSSBACK.itemSlots} items` : ''}</span>
        <span className="squad-hp" aria-label={`${m.hp} of ${m.maxHp} hit points`}>
          <span className="squad-hp-fill" style={{ width: `${(100 * m.hp) / m.maxHp}%` }} />
        </span>
        <span className="squad-hpn">
          {m.hp}/{m.maxHp}
        </span>
      </li>
    );
  });

  const slotRows = world.squad.map((m) => {
    const slots = slotsOf(corpse, m.kind);
    return (
      <div key={m.kind} className="pack-row">
        <span className="camp-label">{UNIT_KINDS[m.kind].name}</span>
        <div className="item-row" aria-label={`${UNIT_KINDS[m.kind].name}'s item slots`}>
          {slots.map(itemChip)}
          {emptyChips(MOSSBACK.itemSlots - slots.length)}
        </div>
      </div>
    );
  });

  const pickedDef = picked ? itemDef(picked) : null;
  const itemPanel = picked && pickedDef && pickedHolder && (
    <div className="item-panel">
      <p className="item-note">
        <strong>{itemLine(picked)}</strong>. {pickedDef.note}
      </p>
      <div className="item-moves">
        {pickedDef.heal && pickedHolder !== 'pack' && (
          <button
            type="button"
            onClick={() => {
              const used = applyItem(inside, picked);
              // The dungeon's hero unit heals too.
              const hp = used.world.squad.find((m) => m.kind === pickedHolder)?.hp;
              const d = used.corpse.dungeon;
              setInside(d && hp !== undefined ? { ...used, corpse: { ...used.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === pickedHolder ? { ...u, hp } : u)) } } } : used);
              setHint(`The ${UNIT_KINDS[pickedHolder].name} drinks the sweet sap and heals ${pickedDef.heal}.`);
              setPickedItem(null);
            }}
          >
            Use
          </button>
        )}
        {world.squad
          .filter((m) => m.kind !== pickedHolder && slotsOf(corpse, m.kind).length < MOSSBACK.itemSlots)
          .map((m) => (
            <button
              key={m.kind}
              type="button"
              onClick={() => {
                setInside({ world, corpse: moveItem(world, corpse, picked, m.kind) });
                setPickedItem(null);
              }}
            >
              To {UNIT_KINDS[m.kind].name}
            </button>
          ))}
        {pickedHolder !== 'pack' && (
          <button
            type="button"
            onClick={() => {
              setInside({ world, corpse: moveItem(world, corpse, picked, 'pack') });
              setPickedItem(null);
            }}
          >
            To pack
          </button>
        )}
      </div>
    </div>
  );

  const packRow = (
    <div className="pack-row">
      <span className="camp-label">Run pack</span>
      <div className="item-row">{corpse.pack.length ? corpse.pack.map(itemChip) : <span className="muted">empty</span>}</div>
    </div>
  );

  const itemsView = (
    <div className="items-view">
      {slotRows}
      {packRow}
      {itemPanel || <p className="muted item-help">Tap a find to see it, use it, or hand it to someone. Finds in the pack are lost if the whole crew falls.</p>}
    </div>
  );

  const progress = (
    <p className="corpse-progress">
      {`${here ? `${ZONES[here.zone]}: ${here.name} (${ROOM_TYPES[here.type]})` : 'The Mossback'} · ${corpse.entered.length} of ${map.chambers.length} chambers${allEntered(corpse, map) ? ', all explored' : ''}`}
    </p>
  );

  const showCaption = view && view.captionTick !== null ? view.caption.join(' ') : '';
  const turnHint = '';
  const hintLine = (
    <p className="fight-hint" aria-live="polite">
      {showCaption || (choice ? `${choice.label}. ${landLine} Tap it again or Go.` : hint || turnHint)}
    </p>
  );
  const walking = queue.length > 0;
  const mapActions = (
    <div className="fight-actions">
      <button type="button" className="act" disabled={!walking} onClick={() => (setQueue([]), setLeaving(false))}>
        <span className="act-name">Stop</span>
      </button>
      <button type="button" className="act" disabled={walking || hunted} title={hunted ? 'Not while creatures hunt the squad.' : undefined} onClick={walkOutNow}>
        <span className="act-name">Walk out</span>
      </button>
      {!isDesktop && (
        <button type="button" className="act" disabled={walking} onClick={() => (setPackOpen(true), setPickedItem(null))}>
          <span className="act-name">Items</span>
          <span className="act-sub">{Object.values(corpse.slots).reduce((a, l) => a + (l?.length ?? 0), 0) + corpse.pack.length}</span>
        </button>
      )}
      <button type="button" className="act" onClick={() => lead && boardRef.current?.focus(lead.hex)}>
        <span className="act-name">Find squad</span>
      </button>
    </div>
  );
  // One set of buttons, always (step F1): walking and items, then the leader's kit.
  const controls = (
    <>
      {matePanel}
      {mapActions}
      {fightActions}
    </>
  );

  const cards = (
    <>
      {!isDesktop && packOpen && phase === 'map' && (
        <div className="fight-end pack-sheet" role="dialog" aria-label="Items">
          <h2>Items</h2>
          {itemsView}
          <div className="setup-go">
            <button type="button" className="act-go" onClick={() => (setPackOpen(false), setPickedItem(null))}>
              Close
            </button>
          </div>
        </div>
      )}
      {phase === 'card' && card && (
        card.lines ? (
          <StoryCard title={card.title} lines={card.lines}>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={() => (setCard(null), setPhase('map'))}>
                Go on
              </button>
            </div>
          </StoryCard>
        ) : (
          <div className="fight-end story-card" role="dialog" aria-label={card.title}>
            <h2>{card.title}</h2>
            <p>{card.text}</p>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={() => (setCard(null), setPhase('map'))}>
                Go on
              </button>
            </div>
          </div>
        )
      )}
      {phase === 'bloom' && bloom && (
        <div className="fight-end story-card" role="dialog" aria-label="A bloom">
          {bloom.outcome ? (
            <>
              <h2>{bloom.outcome.title}</h2>
              <p>{bloom.outcome.text}</p>
              <div className="setup-go">
                <button type="button" className="act-go" onClick={() => (setBloom(null), setPhase('map'))}>
                  Go on
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>A bloom</h2>
              <p>A flower the size of a shield opens and closes, slowly, as if breathing. Touching it could help, or hurt. Nobody knows which.</p>
              <div className="setup-go">
                <button type="button" onClick={() => (setBloom(null), setPhase('map'), setHint('You leave the bloom alone. You can come back to it.'))}>
                  Leave it
                </button>
                <button
                  type="button"
                  className="act-go"
                  onClick={() => {
                    const r = touchBloom(inside, bloom.chamber.id, map);
                    // The heroes' wounds in the dungeon follow the squad.
                    const d = r.inside.corpse.dungeon;
                    const synced = d ? { ...r.inside, corpse: { ...r.inside.corpse, dungeon: { ...d, units: d.units.map((u) => { const m = r.inside.world.squad.find((x) => x.kind === u.id); return m && u.side === 'hero' ? { ...u, hp: m.hp } : u; }) } } } : r.inside;
                    setInside(synced);
                    const f = r.events.find((e) => e.kind === 'find');
                    if (f && f.kind === 'find') setHint(`Found ${itemLine(f.item)}. It goes to ${whereName(f.to)}.`);
                    setBloom({ chamber: bloom.chamber, outcome: r.outcome });
                  }}
                >
                  Touch it
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {phase === 'mouth' && (
        <div className="fight-end" role="dialog" aria-label="Walk out">
          <h2>The belly mouth</h2>
          <p>
            Walk out of the Mossback?{' '}
            {(() => {
              const n = Object.values(corpse.slots).reduce((a, l) => a + (l?.length ?? 0), 0) + corpse.pack.length;
              return n ? `The squad carries ${n} ${n === 1 ? 'find' : 'finds'}, and they go to the stockpile.` : 'The squad carries nothing yet.';
            })()}{' '}
            Cleared chambers stay cleared.
          </p>
          <div className="setup-go">
            <button type="button" onClick={() => setPhase('map')}>
              Stay
            </button>
            <button type="button" className="act-go" onClick={() => onWalkOut(inside)}>
              Walk out
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} fight corpse`}>
      <header className="topbar">
        <h1>The Mossback</h1>
        {switcher}
      </header>
      <main className="stage">
        <HexBoard ref={boardRef} board={fight.board} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={(h) => setHint(describeHex(h))} overlay={overlay} noHover={!canAct} />
        {cards}
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>Squad</h2>
            <ul className="squad">{squadRows}</ul>
          </section>
          {stripView && (
            <section>
              <h2>{preview ? 'Turn order, after your action' : 'Turn order'}</h2>
              {stripView}
            </section>
          )}
          <section>
            <h2>Explore</h2>
            {progress}
            {hintLine}
            {controls}
          </section>
          <section>
            <h2>Items</h2>
            {itemsView}
          </section>
          {log.length > 0 && (
            <section className="log">
              <h2>Log</h2>
              <ol>
                {log.map((line) => (
                  <li key={line.id}>{line.text}</li>
                ))}
              </ol>
            </section>
          )}
          <p className="keys muted">
            Click a hex to walk there; the walk stops when a creature comes into view. Click a foe to aim at it. Click a companion (on the map or in the squad list) to set its stance, make it the leader, or give an order: then a foe (go for it) or a hex (go there); click the companion again to call it back. Click a button to pick the leader's action, then click it again or press Enter. Escape drops it. Right click for details. Known chambers: {known.map((c) => c.name).join(', ')}.
          </p>
        </aside>
      ) : (
        <footer className="bottombar fight-bottom overworld-bottom corpse-bottom">
          {stripView}
          {!matePanel && <ul className="squad">{squadRows}</ul>}
          {progress}
          {hintLine}
          {controls}
        </footer>
      )}
    </div>
  );
}

