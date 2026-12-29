import type { DungeonArt } from '../art/terrain';
import type { FightInfo } from '../log/report';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { costText, weaponById } from '../camp/items';
import {
  chamberAt,
  corpsePath,
  corpseTracks,
  holderOf,
  isSeen,
  moveItem,
  pathOut,
  slotsOf,
  touchBloom,
  applyItem,
  visibleFinds,
  type Inside,
} from '../corpse/corpse';
import {
  bagOf,
  barTargets,
  bumpChoice,
  equip,
  equipCosts,
  clearOrders,
  COMPANION_STANCES,
  dungeonVision,
  ensureDungeon,
  fightOf,
  heroTargets,
  huntingIds,
  inFight,
  leaderShots,
  leaderUnit,
  makeLeader,
  reachOf,
  playTurn,
  sendTo,
  setAim,
  setStance,
  specialOf,
  stanceOf,
  type CompanionStance,
  stepChoiceTo,
  stops,
  type BarKey,
  type BarOption,
  type BarTargets,
  whoActs,
  type DungeonEvent,
  type Played,
} from '../corpse/dungeon';
import { FEATURE_SPRITE, MOSSBACK, MOSSBACK_MAP, itemDef, type BloomOutcome, type Chamber, type Corpse } from '../corpse/mossback';
import { firstStrikeLine } from '../fight/describe';
import { stockLeft } from '../fight/plan';
import { playbackAt, type PlaybackView } from '../fight/playback';
import { ACTIONS, FIGHT, TURNS, UNIT_KINDS, type ActionId, type KindId } from '../fight/rules';
import { isConcealed } from '../fight/sight';
import { called, living, unitById, type FightState, type Unit } from '../fight/state';
import { memberName } from '../overworld/world';
import { actorOf, turnSpeed, type TurnChoice } from '../fight/turns';
import { hexEquals, hexKey, type Hex } from '../hex/hex';
import { linesFor, MOMENTS, type Line } from '../story/story';
import { useKept, usePaused } from '../notes/scene';
import { record } from '../notes/trail';
import { board as boardTheme } from '../theme';
import type { Replay, ReplayFrame } from './canvas/painter';
import { withCuts, type AimView, type FeatureView, type MarkView, type PickView, type TargetView, type UnitView } from './canvas/views';
import { HexBoard, type CanvasLayers, type HexBoardHandle } from './HexBoard';
import { gardenCleared, gardenTracks } from '../gen/garden';
import { AttackTable, HealthBar, Lines, Tag, gainLines, type Line as StatLine } from './Stats';
import { StoryCard } from './StoryCard';
import { Icon, type IconId } from './icons';
import { glyphPath } from './EconIcons';
import { MapShell, RoundButton, type Hint } from './MapShell';
import { eventMessages, turnMessages, type Message, type Tone } from '../corpse/messages';

// Inside the Mossback. Since milestone 16 it is an open dungeon (src/corpse/dungeon.ts): one map, one turn-order clock, no
// fight screen. You steer the leader; the other heroes follow it and fight on their own. Time moves only when the leader
// acts. Since step F1 there is one mode: the screen, the taps and the buttons are the same whether or not something hunts
// the squad. Tap a hex and the leader walks there a step at a time while everyone else takes their turns; the walk stops
// when a creature comes into view or notices the squad. Since step F2 every tap acts at once: walking into a creature hits
// it with the melee weapon, and the dock of round buttons over the map holds Wait, Fire, the special, a flask and, with a
// spear, Reach (two weapon slots, Dec 17). A targeted button highlights what it can go at and the next tap picks one. There
// is no preview and no Go. Since the UI cleanup (Dec 17) the map fills the screen (MapShell), with no turn strip and no squad list.
// Walking away is the retreat: a creature that loses the squad goes back to its place. Tapping a creature aims the leader
// at it; tapping a companion and then a creature or a hex gives it an order (milestone 17), and every hero's current target
// is drawn on the map. Finds go into the heroes' slots and then the run pack. Walk out at any time from the belly mouth, and everything carried goes to the stockpile.

type Phase = 'map' | 'card' | 'bloom' | 'mouth' | 'stairs';

/** A turn being shown: its effects play out on the board before the dungeon moves on. */
interface Show {
  before: FightState;
  played: Played;
  /** The tick it started on, the tick React last drew, and the tick it ends on. */
  from: number;
  tick: number;
  end: number;
}

/** What the fight draws at one moment: the units as the squad sees them, wind-up marks, links and effects. */
interface Drawn {
  units: UnitView[];
  marks: MarkView[];
  aims: AimView[];
  view: PlaybackView | null;
}

/** The fight as drawn from `shown` (the fight before a shown turn, else the fight now) at a replay `view`, if any. */
function drawnAt(shown: FightState, view: PlaybackView | null, vision: Set<string>): Drawn {
  const unitsBase: UnitView[] = shown.units.map((u) => {
    const r = view?.units[u.id];
    return { id: u.id, kind: u.kind, side: u.side, name: u.name, maxHp: u.maxHp, hex: r ? r.hex : u.hex, hp: r ? r.hp : u.hp, alive: r ? r.alive : u.alive, marked: view ? view.marked.includes(u.id) : u.marked, burning: r ? !!r.burning : !!u.burning, slowed: !!u.slowed, fast: u.side === 'foe' && !!UNIT_KINDS[u.kind].fast };
  });
  const heroHexes = unitsBase.filter((u) => u.side === 'hero' && u.alive).map((u) => u.hex);
  const exposed = new Set(view ? view.exposed : shown.units.filter((u) => u.exposed).map((u) => u.id));
  const units = unitsBase.map((u) => ({ ...u, hidden: u.side === 'foe' && u.alive && isConcealed(shown.board, u.kind, u.hex, exposed.has(u.id), heroHexes) }));
  const marks = (view ? Object.values(view.windups) : living(shown, 'foe').flatMap((u) => (u.pending ? [{ hexes: u.pending.hexes, damage: u.pending.damage }] : [])))
    .map((m) => ({ ...m, hexes: m.hexes.filter((h) => vision.has(hexKey(h))) }))
    .filter((m) => m.hexes.length);
  // Every tap acts at once (step F2), so nothing waits to be drawn: only a turn being shown draws its links.
  const aims: AimView[] = view ? view.links.map((l) => ({ key: l.key, from: l.from, to: l.to, clear: true, kind: l.kind })) : [];
  return { units, marks, aims, view };
}

interface LogLine {
  id: number;
  text: string;
  tone: Tone;
}

/** A line floating over the map for a moment (Dec 17, after Unfolding). */
interface Floater {
  id: number;
  text: string;
  tone: Tone;
}

const START_HINT = 'Tap a hex to walk there, walk into a creature to strike it, tap a companion for orders. Fire and the other buttons ask you to tap a target. Drag to look around. Long press for details.';

function orderHint(mate: Unit): string {
  return `${called(mate, true)}: tap a foe to go for it or a hex to go there, pick a stance, or Take lead to steer it yourself. Tap ${called(mate)} again to call it back.`;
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
const LOG_LIMIT = 200;
/** How long a floating line stays over the map, in ms, and how many show at once. */
const FLOAT_MS = 3800;
const FLOAT_MAX = 3;

/** The ways between the levels of a mine or a great tree, on a map that is one of them. */
export interface LevelWays {
  /** The way back to the level before, in place of the way out: "Go up". None on the first level. */
  back?: string;
  /** The way on to the next level, and why the squad cannot take it yet. None on the last. */
  on?: { go: string; block: string | null };
  /** The squad is walking all the way out, and has just come from the level after this one. */
  leaving: boolean;
  /** Takes the stairs: 1 on, -1 back. */
  take(i: Inside, way: 1 | -1, leaving: boolean): void;
}

interface Props {
  levels?: LevelWays;
  prototypeTitle?: string;
  initialOverview?: boolean;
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
  /** The campaign or Lab board for this run. */
  map?: Corpse;
  /** A line under the title, such as the day and the food left (economy sandbox). */
  strip?: ReactNode;
  /** What the squad brought along, for the top of the bag (economy sandbox). */
  supplies?: ReactNode;
  /** An ordinary place under the open sky, not a giant. */
  outdoors?: boolean;
  /** What a find is worth, where that is not the campaign's materials: in words, and as lines. */
  worth?: { words(item: string): string; lines(item: string): StatLine[] };
  pilot?: Pilot;
  /** One more button, over the dock. */
  extra?: ReactNode;
  /** Something covers the screen (the giant's reveal): the walk ends and no turn passes. */
  held?: boolean;
}

/** The squad plays by itself, and this screen shows it (economy sandbox). The leader's turns come from `next`, not from taps. */
export interface Pilot {
  /** How fast turns are shown. `skip` plays on without showing them. */
  speed: number | 'skip';
  /** What the squad is doing, in a word or two. */
  doing: string;
  /** Stopped until the player chooses, on `card`. */
  card: ReactNode;
  /** In place of the action buttons. */
  dock: ReactNode;
  /** The leader's turn has come: what it does, and the dungeon it does it in. Null when it stopped. */
  next(): { inside: Inside; choice: TurnChoice } | null;
  /** Plays on for a moment with nothing shown, and gives what happened. */
  skip(): DungeonEvent[];
}

function capital(t: string): string {
  return t[0].toUpperCase() + t.slice(1);
}

/** What a find is worth at camp, in words. */
function worthOf(id: string, worth?: (id: string) => string): string {
  const def = itemDef(id);
  return worth ? worth(id) : def.gives ? costText(def.gives) : def.artifact ? 'a story item' : '';
}

function lineFor(id: string, worth?: (id: string) => string): string {
  const def = itemDef(id);
  const gives = worthOf(id, worth);
  return gives ? `${def.name} (${gives})` : def.name;
}

/** True when a turn did something the squad should watch: a shot, a strike, a heal, a cut, a fall. */
function eventful(p: Played): boolean {
  return p.turn.frames.some((f) => f.shots.length || f.strikes.length || f.windups.length || f.marks.length || f.heals.length || f.cuts.length || f.spores.length || f.burns.length || f.fell.length);
}

export function CorpseScreen({ prototypeTitle, initialOverview = false, isDesktop, switcher, inside: given, setInside, onCheckpoint, onFallen, onFightEnd, onWalkOut, onLost, onSeen, map = MOSSBACK_MAP, strip, worth, supplies, outdoors = false, pilot, extra, held = false, levels }: Props) {
  const auto = !!pilot;
  const skipping = pilot?.speed === 'skip';
  const pace = typeof pilot?.speed === 'number' ? pilot.speed : 1;
  const itemLine = (id: string) => lineFor(id, worth?.words);
  // Where a find's worth is known, it is what the player reads: "+3 Food".
  const gain = worth && ((id: string) => worth.lines(id).map((l) => `+${l.value} ${l.name}`).join(', '));
  const worthWords = (id: string) => worthOf(id, worth?.words) || undefined;
  // The sandbox has one store of food and no rations, so what nobody carries goes in a bag, not a "pack".
  const whereTo = (to: KindId | 'pack') => (to === 'pack' ? (worth ? 'the bag' : 'the run pack') : nameIn(to));
  // A save from before milestone 16 has no dungeon: it is made here, once.
  const inside = useMemo(() => (given.corpse.dungeon ? given : ensureDungeon(given, map)), [given, map]);
  useEffect(() => {
    if (inside !== given) setInside(inside);
  }, [inside, given, setInside]);
  const { world, corpse } = inside;
  /** What someone in the squad is called in a sentence. */
  const nameIn = (kind: KindId, start = false) => called(memberName(world, kind), start);

  const garden = corpse.site === 'garden';
  const restored = gardenCleared(corpse);
  const exitName = garden ? 'gate' : levels?.back ? 'way back' : 'entrance';
  /** Out of the place, or from a deeper level back to the one before it. `all`: and on through that one too. */
  const goOut = (i: Inside, all: boolean) => (levels?.back ? levels.take(i, -1, all) : onWalkOut(i));
  const [overview, setOverview] = useKept<'preview' | 'lookout' | null>('corpse.overview', initialOverview ? 'preview' : null);
  const [currentPhase, setPhase] = useKept<Phase>('corpse.phase', 'map');
  const phase = restored ? 'restored' : currentPhase;
  const [queue, setQueue] = useState<Hex[]>([]);
  /** Walking to the mouth to leave: arriving there walks out without asking. */
  const [leaving, setLeaving] = useState(false);
  const [hint, setHintNow] = useKept<Hint>('corpse.hint', () => ({ text: garden ? 'Tap the tracks to follow them. Return to the gate to leave.' : START_HINT, n: 0 }));
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  /** When the leader last took a step: the next one comes a steady stepMs later, even when a tap mid-walk changes course. */
  const lastStep = useRef(0);
  /** A lore card or a story pause. */
  const [card, setCard] = useKept<{ title: string; text?: string; lines?: Line[] } | null>('corpse.card', null);
  const [bloom, setBloom] = useKept<{ chamber: Chamber; outcome: BloomOutcome | null } | null>('corpse.bloom', null);
  /** The card over the dock that stays until tapped: a creature or hero looked at, or what the last fight gave. */
  const [look, setLook] = useKept<{ unit: string } | { taken: StatLine[] } | null>('corpse.look', null);
  const [picked, setPickedItem] = useKept<string | null>('corpse.item', null);
  const [packOpen, setPackOpen] = useKept('corpse.bag', false);
  const [show, setShow] = useState<Show | null>(null);
  /** The companion the player is giving an order to (milestone 17): the next tap on a creature or a hex is the order. */
  const [orderFor, setOrderFor] = useKept<string | null>('corpse.orderFor', null);
  /** A targeted dock button that was pressed (Dec 17): its targets are highlighted and the next tap picks one. */
  const [aiming, setAiming] = useKept<BarKey | null>('corpse.aiming', null);
  /** The creatures in view when a walk began: a walk stops when another one comes into view (step F1). */
  const walkSeen = useRef<Set<string>>(new Set());
  const [log, setLog] = useKept<LogLine[]>('corpse.log', []);
  const nextLogId = useRef((log[0]?.id ?? 0) + 1);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const [floats, setFloats] = useState<Floater[]>([]);
  /** Adds lines to the message log (newest first), and floats the ones that matter most over the map. */
  const addLog = useCallback((lines: (string | Message)[]) => {
    if (!lines.length) return;
    const msgs: Message[] = lines.map((l) => (typeof l === 'string' ? { text: l, tone: 'plain' } : l));
    for (const m of msgs) record(m.text);
    setLog((old) => [...msgs.map((m) => ({ id: nextLogId.current++, text: m.text, tone: m.tone })).reverse(), ...old].slice(0, LOG_LIMIT));
    const up = msgs.filter((m) => m.float).map((m) => ({ id: nextLogId.current++, text: m.float!, tone: m.tone }));
    if (!up.length) return;
    setFloats((old) => [...old, ...up].slice(-FLOAT_MAX));
    const ids = new Set(up.map((f) => f.id));
    window.setTimeout(() => setFloats((old) => old.filter((f) => !ids.has(f.id))), FLOAT_MS);
  }, []);
  const [logOpen, setLogOpen] = useKept('corpse.logOpen', false);

  // ---- the dungeon as it stands ----
  const fight = useMemo(() => fightOf(corpse, map), [corpse, map]);
  const lead = leaderUnit(inside);
  const hunted = inFight(corpse);
  const actor = actorOf(fight);
  const myTurn = !!actor && actor.id === world.leader;
  const ready = !held && !overview && phase === 'map' && !show;
  const canAct = ready && myTurn && !queue.length && !auto;

  const explored = useMemo(() => new Set(corpse.explored), [corpse.explored]);
  const tracks = useMemo(() => {
    if (garden) return hunted ? [] : gardenTracks(corpse, map);
    return corpseTracks(world, corpse, map);
  }, [garden, hunted, world, corpse, map]);
  const finds = useMemo(() => visibleFinds(corpse, map), [corpse, map]);
  const onMouth = hexEquals(corpse.at, map.mouth);
  const onStairs = !!map.stairs && hexEquals(corpse.at, map.stairs);

  const view = useMemo(() => (show ? playbackAt(show.before, show.played.turn.frames, show.tick, TURNS.linger) : null), [show]);
  const shownFight = show ? show.before : fight;
  const vision = useMemo(() => dungeonVision(inside, map), [inside, map]);
  const drawn = useMemo(() => drawnAt(shownFight, view, vision), [shownFight, view, vision]);
  const units = drawn.units;
  const leadHex = units.find((u) => u.id === world.leader && u.alive)?.hex;
  const leadFollow = useMemo(
    () => (leadHex ? { hex: leadHex, route: hunted || show ? undefined : queue, stepMs: MOSSBACK.stepMs, ms: (MOSSBACK.stepMs + MOSSBACK.slideOverlapMs) / pace, ease: 'linear' as const } : null),
    [leadHex?.q, leadHex?.r, queue, hunted, show, pace], // eslint-disable-line react-hooks/exhaustive-deps
  );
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
      addLog(eventMessages(events, gain, nameIn));
      for (const e of events) {
        if (e.kind === 'enter') {
          save = true;
        }
        if (e.kind === 'vent') lines.push(`Spores sting for ${e.damage}.`);
        if (e.kind === 'find') lines.push(`${gain ? gain(e.item) : `Found ${itemLine(e.item)}`}. It goes to ${whereTo(e.to)}.`);
        // A squad on its own does not stop to look at things, and leaves a bloom alone.
        if (auto && (e.kind === 'moment' || e.kind === 'card' || e.kind === 'bloom')) continue;
        if (e.kind === 'moment') {
          const t = { title: MOMENTS[e.moment].title, lines: linesFor(e.moment, squadKinds) };
          if (e.moment === 'hump' && map.outline) {
            setOverview('lookout');
            go = false;
            save = true;
          } else if (e.moment === 'hump') talks.push(t);
          else if (t.lines.length) {
            const { who, text } = t.lines[0];
            const remark = UNIT_KINDS[who].name + ': ' + text;
            lines.push(remark);
            addLog([{ text: remark, tone: 'plain' }]);
          }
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
        if (e.kind === 'stairs' && lastStep && !auto) {
          if (levels?.on?.block) lines.push(levels.on.block);
          else setPhase('stairs');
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
            lines.push(`${said} ${first ? firstStrikeLine(nameIn(next.world.leader, true)) : ''}Walking away is the retreat.`);
            addLog([{ text: said, tone: 'warn' }]);
            save = true;
          } else if (said) lines.push(said);
          go = false;
        }
        if (e.kind === 'won') {
          onFightEnd({ where: garden ? 'Garden' : 'Mossback', inside: true, auto: false }, e.report);
          lines.push('The last foe falls.');
          if (e.loot.length && !auto) setLook({ taken: e.loot.flatMap((l): StatLine[] => worth ? worth.lines(l.item).map((x) => ({ ...x, value: `+${x.value}`, note: `Goes to ${whereTo(l.to)}` })) : [{ glyph: 'pack', name: itemDef(l.item).name, value: worthWords(l.item), note: `Goes to ${whereTo(l.to)}` }]) });
          if (map.sealed && e.chamber.type === 'heart') lines.push('The roots part. A trail leads north.');
          for (const m of e.moments) {
            const t = { title: MOMENTS[m].title, lines: linesFor(m, squadKinds) };
            if (t.lines.length) talks.push(t);
          }
          save = true;
        }
        if (e.kind === 'left') {
          onFightEnd({ where: garden ? 'Garden' : 'Mossback', inside: true, auto: false }, e.report);
          lines.push(`The creatures lost the squad and go back. They wait there, whole again.`);
          save = true;
        }
        if (e.kind === 'fell') {
          fell.push(...e.heroes);
          lines.push(`${e.heroes.map((k) => nameIn(k, true)).join(' and ')} ${e.heroes.length === 1 ? 'falls' : 'fall'}.`);
        }
        if (e.kind === 'lost') {
          for (const r of e.reports) onFightEnd({ where: garden ? 'Garden' : 'Mossback', inside: true, auto: false }, r.report);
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
        goOut(next, true);
        return false;
      }
      if (lines.length) setHint(lines.join(' '));
      else if (lastStep) setHint('');
      if (!go) {
        setQueue([]);
        setLeaving(false);
      }
      return go;
    },
    [map, garden, leaving, auto, worth, onFightEnd, onCheckpoint, setInside, onFallen, onLost, onWalkOut, levels, addLog], // eslint-disable-line react-hooks/exhaustive-deps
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
    (choice?: TurnChoice, from: Inside = inside) => {
      const r = playTurn(from, choice, map);
      const before = from === inside ? fight : fightOf(from.corpse, map);
      if (!worthWatching(r, from)) {
        addLog(turnMessages(before, r));
        apply(r.inside, r.events);
        return;
      }
      const last = r.turn.frames[r.turn.frames.length - 1];
      setShow({ before, played: r, from: r.turn.at - 1, tick: r.turn.at - 1, end: last.tick + TURNS.linger });
    },
    [inside, fight, apply, worthWatching, map, addLog], // eslint-disable-line react-hooks/exhaustive-deps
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
        setShow({ before: fightOf(cur.corpse, map), played: r, from: r.turn.at - 1, tick: r.turn.at - 1, end: last.tick + TURNS.linger });
        return;
      }
      cur = r.inside;
      events.push(...r.events);
      if (r.events.some(stops)) break;
    }
    apply(cur, events);
  }, [inside, map, apply, worthWatching]);

  // A shown turn plays out, rests a moment, then the dungeon moves on. The board plays it in its own draw loop (engine
  // step 3) and tells this screen only when the caption changes and when it is over.
  const showDone = !!show && show.tick >= show.end;
  const finishShow = useCallback(() => {
    if (!show) return;
    addLog(turnMessages(show.before, show.played));
    setShow(null);
    apply(show.played.inside, show.played.events);
  }, [show, apply, addLog]);
  useEffect(() => {
    if (!showDone) return;
    const id = window.setTimeout(finishShow, skipping ? 0 : TURNS.restMs / pace);
    return () => window.clearTimeout(id);
  }, [showDone, finishShow, skipping, pace]);

  // ---- the clock: everyone but the leader acts by themselves ----
  const paused = usePaused();
  useEffect(() => {
    if (!held) return;
    setQueue([]);
    setLeaving(false);
    setAiming(null);
  }, [held]); // eslint-disable-line react-hooks/exhaustive-deps
  const pilotRef = useRef(pilot);
  pilotRef.current = pilot;
  // Whatever the player was about to do is dropped when the squad goes on by itself.
  useEffect(() => {
    if (!auto) return;
    setQueue([]);
    setLeaving(false);
    setOrderFor(null);
    setAiming(null);
    setPhase('map');
    setLook(null);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (skipping) setShow((cur) => (cur && cur.tick < cur.end ? { ...cur, tick: cur.end } : cur));
  }, [skipping, show]);
  useEffect(() => {
    if (!ready || !actor || paused) return;
    if (pilot) {
      // The squad on its own. It waits while a card, the bag or the log is open.
      if (pilot.card || packOpen || logOpen) return;
      const own = pilotRef.current!;
      const run = skipping ? () => addLog(eventMessages(own.skip(), gain, nameIn)) : !myTurn ? playRest : () => {
        lastStep.current = performance.now();
        const go = own.next();
        if (go) playOne(go.choice, go.inside);
      };
      const id = window.setTimeout(run, skipping || !myTurn ? 0 : Math.max(0, lastStep.current + MOSSBACK.stepMs / pace - performance.now()));
      return () => window.clearTimeout(id);
    }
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
    // Walking: the leader takes a step, then everyone else takes their turns. Steps keep a steady beat, so the tokens and
    // the camera glide at one pace; the first step of a walk goes at once.
    const wait = Math.max(0, lastStep.current + MOSSBACK.stepMs - performance.now());
    const id = window.setTimeout(() => {
      lastStep.current = performance.now();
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
    }, wait);
    return () => window.clearTimeout(id);
  }, [ready, actor, myTurn, queue, inside, apply, playRest, paused, pilot, packOpen, logOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Long press: a creature or hero opens its card, and ground says what it is. */
  const lookAt = (h: Hex) => {
    const there = units.find((u) => u.alive && hexEquals(u.hex, h));
    if (there && isSeen(corpse, h) && (there.side === 'hero' || seenFoe(there.id))) {
      setLook({ unit: there.id });
      setHint('');
    } else {
      setLook(null);
      setHint(describeHex(h));
    }
  };

  // ---- the leader's actions ----

  const describeHex = (h: Hex): string => {
    const cell = cellAt(fight.board, h);
    if (!cell) return '';
    if (!isSeen(corpse, h)) return tracks.some((t) => hexEquals(t, h)) ? 'Fresh tracks in the fog. Something waits there.' : 'Fog. Nobody has seen this hex.';
    const there = units.find((u) => u.alive && hexEquals(u.hex, h));
    if (there && (there.side === 'hero' || seenFoe(there.id))) return `${there.name}, ${there.hp}/${there.maxHp}. ${UNIT_KINDS[there.kind].note}`;
    const ch = chamberAt(h, map);
    const find = finds.find((f) => hexEquals(f.hex, h));
    if (find) return `${itemLine(find.id)}. ${itemDef(find.id).note}`;
    if (map.stairs && hexEquals(map.stairs, h)) return `The way to the next level. ${levels?.on?.block ?? `${levels?.on?.go ?? 'Go on'} from here.`}`;
    const mark = fight.units.find((u) => u.alive && u.pending?.hexes.some((x) => hexEquals(x, h)));
    if (ch?.at && hexEquals(ch.at, h)) {
      if (ch.type === 'entry') return levels?.back ? `The way back. ${levels.back} from here.` : `The ${exitName}: the way out.`;
      if (ch.type === 'bloom') return corpse.done.includes(ch.id) ? 'The bloom, closed now.' : 'A strange bloom. Step on it to decide whether to touch it.';
      if (ch.featureMoment) return corpse.done.includes(ch.id) ? `${MOMENTS[ch.featureMoment].title}, seen.` : 'The lookout. Step on it to look out over the land.';
      if (ch.card) return corpse.done.includes(ch.id) ? `${ch.card.title}, seen.` : `${ch.card.title}. Step on it to look.`;
    }
    const t = TERRAIN[cell.terrain];
    const base = `${t.name}. ${t.note}`;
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
    if (there?.id === mate.id) return order(clearOrders(inside, mate.id), `${called(mate, true)} ${stanceTag(stanceOf(corpse.dungeon, mate.id))}.`);
    if (there?.side === 'hero') {
      if (there.id === world.leader) return setHint('Order dropped.');
      setOrderFor(there.id);
      return setHint(orderHint(unitById(fight, there.id)!));
    }
    if (there && seenFoe(there.id)) return order(setAim(inside, mate.id, there.id), `${called(mate, true)} goes for the ${there.name}.`);
    order(sendTo(inside, mate.id, h, map), `${called(mate, true)} heads there, and holds that spot in a fight.`);
  };

  /** A companion takes a stance (milestone 18). Costs no time, so it works on anyone's turn. */
  const pickStance = (id: string, stance: CompanionStance) => {
    const mate = unitById(fight, id);
    if (!mate) return;
    const def = COMPANION_STANCES.find((x) => x.id === stance)!;
    order(setStance(inside, id, stance), `${called(mate, true)} ${def.tag}. ${def.note}`);
  };

  /** Any living hero can be made the leader at any time (milestone 18); the old leader goes back to its stance. */
  const takeLead = (id: string) => {
    if (phase !== 'map' || show) return;
    const r = makeLeader(inside, id, map);
    if ('why' in r) return setHint(r.why);
    const old = nameIn(world.leader, true);
    setOrderFor(null);
    setQueue([]);
    setLeaving(false);
    apply(r.inside, r.events);
    // After apply, so the swap is what the hint says even when the new leader stands in another chamber.
    setHint(`${nameIn(r.inside.world.leader, true)} leads now. ${old} ${stanceTag(stanceOf(r.inside.corpse.dungeon, world.leader))}.`);
  };

  /** Tapping the map while a turn is being shown plays it to the end. */
  const skipShow = () => setShow((cur) => (cur ? { ...cur, tick: cur.end } : cur));
  const onTap = (h: Hex) => {
    if (show) return skipShow();
    if (pilot) return;
    if (phase !== 'map') return;
    setLeaving(false);
    const there = units.find((u) => u.alive && hexEquals(u.hex, h));
    if (aiming) return pickTarget(there, h);
    if (orderFor) return giveOrder(h, there);
    // A companion: give it an order.
    if (there && there.side === 'hero' && there.id !== world.leader) {
      setOrderFor(there.id);
      setHint(orderHint(unitById(fight, there.id)!));
      return;
    }
    // A creature next to the leader: walking into it strikes it with the melee weapon at once (step F2).
    if (there && there.side === 'foe' && seenFoe(there.id) && myTurn && canAct) {
      const bump = bumpChoice(inside, h, map);
      if (bump) {
        if ('why' in bump) return setHint(bump.why);
        setHint(`${bump.label}.`);
        return playOne(bump.choice);
      }
    }
    // A creature farther off: the leader aims at it, or stops aiming.
    if (there && there.side === 'foe' && seenFoe(there.id)) {
      const on = targetId === there.id ? null : there.id;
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
    if (hexEquals(h, me.hex)) {
      setQueue([]);
      if (onMouth && !hunted) setPhase('mouth');
      else if (onStairs && !levels?.on?.block) setPhase('stairs');
      else setHint(`${called(me, true)} leads. Tap a hex to walk there, a foe to aim at it, or a button.`);
      return;
    }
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
    walkSeen.current = new Set(units.filter((u) => u.side === 'foe' && seenFoe(u.id)).map((u) => u.id));
    setQueue(path);
  };

  const walkOutNow = () => {
    if (phase !== 'map' || hunted) return;
    const path = pathOut(corpse, map);
    if (!path) return setHint(`No known path back to the ${exitName}.`);
    if (!path.length) return goOut(inside, true);
    setHint('Heading back to the entrance to walk out.');
    setLeaving(true);
    walkSeen.current = new Set(units.filter((u) => u.side === 'foe' && seenFoe(u.id)).map((u) => u.id));
    setQueue(path);
  };

  // Up from a deeper level on the way out: the walk goes on by itself.
  useEffect(() => {
    if (levels?.leaving && !auto) walkOutNow();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keys: 1 to 5 press the bar's buttons, Escape drops an order or the target.
  const dropAim = () => order(setAim(inside, world.leader, null), 'Target cleared. Shots go at the nearest foe in sight.');
  const keyRef = useRef<{ bar: (() => void)[]; dropAim: () => void; setOrderFor: (id: string | null) => void; targetId: string | null; orderFor: string | null; aiming: BarKey | null; setAiming: (k: BarKey | null) => void; openBag: () => void; openLog: () => void }>({ bar: [], dropAim, setOrderFor, targetId, orderFor, aiming: null, setAiming: () => {}, openBag: () => {}, openLog: () => {} });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = keyRef.current;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= k.bar.length) {
        e.preventDefault();
        k.bar[n - 1]();
      } else if (e.key === 'b' || e.key === 'B') {
        k.openBag();
      } else if (e.key === 'l' || e.key === 'L') {
        k.openLog();
      } else if (e.key === 'Escape') {
        if (k.aiming) k.setAiming(null);
        else if (k.orderFor) k.setOrderFor(null);
        else if (k.targetId) k.dropAim();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- drawing the fight on the map ----
  const me = lead ? unitById(fight, lead.id) : undefined;
  const { marks, aims } = drawn;

  const heroAims = useMemo(() => heroTargets(inside, map), [inside, map]);
  const targets: TargetView[] = heroAims.flatMap((t): TargetView[] => {
    const from = units.find((u) => u.id === t.hero && u.alive);
    if (!from) return [];
    if (t.spot) return [{ key: `spot${t.hero}`, from: from.hex, to: t.spot, ordered: true, spot: true }];
    const to = units.find((u) => u.id === t.target);
    return to && seenFoe(to.id) ? [{ key: `aim${t.hero}`, from: from.hex, to: to.hex, ordered: t.ordered, spot: false }] : [];
  });

  // The highlighted targets of the button being aimed.
  const aimingTargets = aiming ? barTargets(inside, aiming, map) : null;
  const picks: PickView[] = aimingTargets && 'options' in aimingTargets
    ? aimingTargets.options.flatMap((o) => {
        if (o.at) return [{ hex: o.at, kind: 'target' as const }];
        const v = units.find((u) => u.id === o.target);
        return v ? [{ hex: v.hex, kind: aiming === 'flask' ? ('heal' as const) : ('target' as const) }] : [];
      })
    : [];

  // The board draws everything (engine steps 2 to 4): the hexes, the fog, the tokens and the overlays, and plays a shown
  // turn itself. Vines cut so far in a shown turn are part of the ground it draws.
  const drawnBoard = withCuts(fight.board, view?.cuts ?? []);
  const features = useMemo(
    () => [...(map.stairs && explored.has(hexKey(map.stairs)) ? [{ hex: map.stairs, sprite: 'stairs' as const }] : []), ...map.chambers.flatMap((ch): FeatureView[] => {
      if (!ch.at || !explored.has(hexKey(ch.at))) return [];
      if (garden && ch.type === 'entry') return [{ hex: ch.at, sprite: 'garden' }];
      if (garden && corpse.cleared.includes(ch.id)) return [{ hex: ch.at, sprite: 'bloom' }];
      const sprite = FEATURE_SPRITE[ch.type];
      if (levels?.back && ch.type === 'entry') return [{ hex: ch.at, sprite: 'stairs' }];
      return sprite ? [{ hex: ch.at, sprite }] : [];
    })],
    [map, explored, garden, corpse.cleared, !levels?.back],
  );
  const findViews = useMemo(
    () => finds.map((f) => {
      const [line] = worth?.lines(f.id) ?? [];
      return { hex: f.hex, ...(line && { icon: glyphPath(line.glyph), amount: Number(line.value) }) };
    }),
    [finds, worth],
  );
  // A shown turn, frame by frame, for the canvas board's draw loop.
  const played = show?.played;
  const shownBefore = show?.before;
  const replayAt = useMemo(() => {
    if (!played || !shownBefore) return null;
    return (tick: number): ReplayFrame => {
      const v = playbackAt(shownBefore, played.turn.frames, tick, TURNS.linger);
      const d = drawnAt(shownBefore, v, vision);
      return { board: withCuts(shownBefore.board, v.cuts), units: d.units, marks: d.marks, aims: d.aims, shots: v.shots, strikes: v.strikes, floaters: v.floaters, captionTick: v.captionTick };
    };
  }, [played, shownBefore, vision]);
  const replay: Replay | null = show && !showDone && replayAt
    ? { id: show.played, from: show.from, end: show.end, tickMs: FIGHT.replayTickMs / pace, at: replayAt, onTick: (tick) => setShow((cur) => (cur && cur.played === show.played ? { ...cur, tick: Math.max(cur.tick, tick) } : cur)) }
    : null;
  const art = useMemo((): DungeonArt => {
    const finale = map.chambers.filter((ch) => garden || outdoors ? ch.fight : ch.type === 'heart').at(-1);
    return { site: garden || outdoors ? 'garden' : 'mossback', floorBoard: map.board, seed: corpse.seed, entry: map.mouth, end: finale?.at ?? map.mouth };
  }, [map, garden, outdoors, corpse.seed]);
  const layers: CanvasLayers = {
    art,
    explored: overview ? map.outline : explored,
    vision: overview ? map.outline : vision,
    deepFog: 0.97,
    units: overview ? units.filter(u => u.side === 'hero') : units,
    leaderId: world.leader,
    activeId: show?.played.turn.by ?? null,
    targetId,
    orderingId: orderFor,
    slide: { ms: (MOSSBACK.stepMs + MOSSBACK.slideOverlapMs) / pace, ease: 'linear' },
    features,
    finds: overview ? [] : findViews,
    tracks: overview ? [] : tracks,
    path: queue,
    marks,
    picks,
    targets,
    aims,
    shots: view?.shots ?? [],
    strikes: view?.strikes ?? [],
    floaters: view?.floaters ?? [],
    replay,
  };

  // ---- the dock (two weapon slots, Dec 17): Wait, Fire, the special, a flask, and Reach with a spear ----
  // Melee is only ever a bump, so it has no button; Reach strikes with a spear from two hexes. A targeted button
  // highlights what it can go at, and the next tap on the map picks one (pressing the button again picks the first: the
  // aim, else the nearest). Attack buttons with nothing in reach stay in the dock, greyed; Reach shows only while a
  // creature is in reach. While the others take their turns the buttons stay as they were, dimmed.
  const targetsOf = (key: BarKey): BarTargets => barTargets(inside, key, map);
  const play = (o: BarOption) => {
    setAiming(null);
    setHint(`${o.label}.`);
    playOne(o.choice);
  };
  const shotTargets = targetsOf('shot');
  const reachTargets = targetsOf('reach');
  const specialTargets = targetsOf('special');
  const special = me ? specialOf(me) : undefined;
  const reach = me ? reachOf(me) : undefined;
  const shots = me ? leaderShots(me) : [];
  // The flask: the leader's own salve, else a healing find in its slots (drinking one takes no time).
  // In the economy sandbox salves come out of the squad's bag, and an empty bag leaves the button to the find.
  const salves = me?.kit.filter((t) => ACTIONS[t].effect === 'heal' && !(strip && stockLeft(me, t) <= 0)) ?? [];
  const salve = salves[0];
  const flaskTargets = salve ? targetsOf('flask') : null;
  const saps = slotsOf(corpse, world.leader).filter((id) => itemDef(id).heal);
  const sap = saps[0];
  const drinkSap = (id: string) => {
    const used = applyItem(inside, id);
    const hp = used.world.squad.find((m) => m.kind === world.leader)?.hp;
    const d = used.corpse.dungeon;
    setInside(d && hp !== undefined ? { ...used, corpse: { ...used.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === world.leader ? { ...u, hp } : u)) } } } : used);
    setHint(`${nameIn(world.leader, true)} drinks the ${itemDef(id).name} and heals ${itemDef(id).heal}.`);
  };
  const leaderHurt = me ? me.hp < me.maxHp : false;
  const left = (t: ActionId | undefined) => (me && t && Number.isFinite(stockLeft(me, t)) ? stockLeft(me, t) : undefined);
  // How long an action takes (step F3), for the hover text.
  const speedOf = (t: BarTargets) => ('options' in t ? ` ${capital(turnSpeed(t.options[0].choice, me))}.` : '');
  const nameList = (t: ActionId[]) => t.map((x) => ACTIONS[x].name).join(' or ');
  const BUTTON: Record<BarKey, string> = { shot: 'Fire', reach: 'Reach', special: special ? ACTIONS[special].name : 'Special', flask: 'Flask', bomb: ACTIONS.burrBomb.name, bigBomb: ACTIONS.bigBurr.name, torch: ACTIONS.torch.name };
  /** Pressing a targeted button: the first press highlights the targets, the second uses the first one. */
  const aim = (key: BarKey, t: BarTargets) => {
    if (!canAct) return;
    if ('why' in t) return setHint(`${BUTTON[key]}: ${t.why}.`.replace('..', '.'));
    if (aiming === key) return play(t.options[0]);
    setAiming(key);
    setOrderFor(null);
    const what = key === 'flask' ? 'a highlighted hero' : key === 'torch' ? 'a highlighted creature or vines' : 'a highlighted creature';
    setHint(`${BUTTON[key]}: tap ${what}, or press ${BUTTON[key]} again for the ${t.options[0].at ? 'vines' : (unitById(fight, t.options[0].target)?.name ?? 'first')}. Tap anywhere else to cancel.`);
  };
  /** The tap after a targeted button: one of its targets, or anything else to cancel. */
  const pickTarget = (there: UnitView | undefined, h: Hex) => {
    const key = aiming;
    setAiming(null);
    if (!key || !canAct) return;
    const t = targetsOf(key);
    const o = 'options' in t ? t.options.find((x) => (x.at ? hexEquals(x.at, h) : x.target === there?.id)) : undefined;
    if (!o) return setHint(`${BUTTON[key]} put away.`);
    play(o);
  };
  useEffect(() => {
    if (!canAct) setAiming(null);
  }, [canAct]);
  const specialIcon: IconId = special && ACTIONS[special].effect === 'mark' ? 'mark' : special && ACTIONS[special].effect === 'lob' ? 'bomb' : 'shot';
  const busy = !canAct;
  const labelOf = (key: BarKey, t: BarTargets, what: string, note = '') =>
    'why' in t ? `${BUTTON[key]}: ${t.why}.`.replace('..', '.') : `${what === BUTTON[key] ? what : `${BUTTON[key]}: ${what}`}. Then tap a target.${note ? ` ${note}` : ''}${speedOf(t)}`;
  type Button = { key: string; icon: IconId; label: string; shown: boolean; off: boolean; badge?: number; run: () => void };
  const bar: Button[] = [
    { key: 'wait', icon: 'wait', label: 'Wait. Do nothing for a moment. Quick.', shown: !!me, off: false, run: () => canAct && (setAiming(null), setHint(''), playOne({ type: 'wait' })) },
    {
      key: 'shot',
      icon: 'aimed',
      label: labelOf('shot', shotTargets, `the ${nameList(shots)}`),
      shown: shots.length > 0,
      off: 'why' in shotTargets,
      run: () => aim('shot', shotTargets),
    },
    {
      key: 'special',
      icon: specialIcon,
      label: special ? labelOf('special', specialTargets, ACTIONS[special].name, ACTIONS[special].note) : 'Special',
      shown: !!special,
      off: 'why' in specialTargets,
      badge: left(special),
      run: () => aim('special', specialTargets),
    },
    salve && flaskTargets
      ? {
          key: 'flask',
          icon: 'flask',
          label: labelOf('flask', flaskTargets, `the ${ACTIONS[salve].name} on a hurt hero in reach`),
          shown: true,
          off: 'why' in flaskTargets,
          badge: salves.reduce<number | undefined>((n, t) => (left(t) === undefined ? n : (n ?? 0) + left(t)!), undefined),
          run: () => aim('flask', flaskTargets),
        }
      : {
          key: 'flask',
          icon: 'flask',
          label: sap ? `Drink the ${itemDef(sap).name}.${leaderHurt ? '' : ' The leader is not hurt.'}` : 'Flask',
          shown: !!sap,
          off: !leaderHurt,
          badge: saps.length,
          run: () => {
            if (!canAct) return;
            if (!sap) return setHint(`${nameIn(world.leader, true)} carries nothing to drink.`);
            if (!leaderHurt) return setHint(`${nameIn(world.leader, true)} is not hurt.`);
            setAiming(null);
            drinkSap(sap);
          },
        },
    {
      key: 'reach',
      icon: 'reach',
      label: reach ? labelOf('reach', reachTargets, `the ${ACTIONS[reach].name} at a creature two hexes off`) : 'Reach',
      // Reach shows only while a creature is in reach of the spear.
      shown: !!reach && 'options' in reachTargets,
      off: false,
      run: () => aim('reach', reachTargets),
    },
    // What the squad's bag holds (economy sandbox). Each shows only while there is something to throw it at.
    ...([['bomb', 'burrBomb', 'burr'], ['bigBomb', 'bigBurr', 'bigBurr'], ['torch', 'torch', 'torch']] as const).flatMap(([key, type, icon]): Button[] => {
      if (!me?.kit.includes(type)) return [];
      const t = targetsOf(key);
      return [{ key, icon, label: labelOf(key, t, ACTIONS[type].name, ACTIONS[type].note), shown: 'options' in t, off: false, badge: left(type), run: () => aim(key, t) }];
    }),
  ];
  keyRef.current = { bar: bar.map((b) => () => stateOf(b).shown && b.run()), dropAim, setOrderFor, targetId, orderFor, aiming, setAiming, openBag: () => phase === 'map' && (setPackOpen((o) => !o), setPickedItem(null)), openLog: () => setLogOpen((o) => !o) };
  // The targets are only known on the leader's turn: while the others act, the row keeps the buttons as they were then.
  const before = useRef<Record<string, { shown: boolean; off: boolean }>>({});
  if (canAct) before.current = Object.fromEntries(bar.map((b) => [b.key, { shown: b.shown, off: b.off }]));
  const stateOf = (b: Button) => (canAct ? b : (before.current[b.key] ?? b));

  const walking = queue.length > 0;
  const carried = Object.values(corpse.slots).reduce((a, l) => a + (l?.length ?? 0), 0) + corpse.pack.length;
  const dock = pilot ? pilot.dock : (
    <>
      {walking && <RoundButton icon="stop" label="Stop walking" onClick={() => (setQueue([]), setLeaving(false))} />}
      {!walking && !hunted && phase === 'map' && <RoundButton icon="out" label={levels?.back ? 'Walk out: back through every level, and out with what the squad carries.' : `Walk out: back to the ${exitName}, and out with what the squad carries.`} onClick={walkOutNow} />}
      {bar.map((b, i) => (stateOf(b).shown ? <RoundButton key={b.key} icon={b.icon} label={b.label} badge={b.badge} busy={busy} off={stateOf(b).off} on={aiming === b.key} keyName={String(i + 1)} onClick={b.run} /> : null))}
    </>
  );

  // ---- items ----
  const pickedHolder = picked ? holderOf(corpse, picked) : null;
  const itemChip = (id: string) => (
    <button key={id} type="button" className={`item-chip${picked === id ? ' is-on' : ''}`} aria-pressed={picked === id} onClick={() => setPickedItem(picked === id ? null : id)}>
      {itemDef(id).name}
    </button>
  );
  const emptyChips = (n: number) => Array.from({ length: n }, (_, i) => <span key={`e${i}`} className="item-chip is-empty">empty</span>);

  // The companion picked for orders: its stance, and the lead (milestone 18), floating over the dock.
  const mate = orderFor ? unitById(fight, orderFor) : undefined;
  const mateStance = mate ? stanceOf(corpse.dungeon, mate.id) : null;
  const matePanel = mate && mate.alive && (
    <div className="mate-panel" role="group" aria-label={`Orders for ${called(mate)}`}>
      <span className="mate-name">{called(mate, true)}: tap a foe or a hex, or pick a stance</span>
      <div className="mate-actions">
        {COMPANION_STANCES.map((st) => (
          <button key={st.id} type="button" className={`act${mateStance === st.id ? ' is-picked' : ''}`} aria-pressed={mateStance === st.id} title={st.note} disabled={phase !== 'map'} onClick={() => pickStance(mate.id, st.id)}>
            <span className="act-name">{st.name}</span>
          </button>
        ))}
        <button type="button" className="act act-go" title={`Make ${called(mate)} the leader. ${nameIn(world.leader, true)} goes back to its stance.`} disabled={phase !== 'map' || !!show} onClick={() => takeLead(mate.id)}>
          <span className="act-name">Take lead</span>
        </button>
        <button type="button" className="act" title="Close" aria-label="Close" onClick={() => (setOrderFor(null), setHint(''))}>
          <Icon id="close" size={18} />
        </button>
      </div>
    </div>
  );

  // The card a long press opens, or what a won fight gave. It stays until tapped, and follows the fight as it goes on.
  const seenUnit = look && 'unit' in look ? units.find((u) => u.id === look.unit && u.alive && (u.side === 'hero' || seenFoe(u.id))) : undefined;
  const seenState = seenUnit && unitById(shownFight, seenUnit.id);
  const lookBody =
    look && 'taken' in look ? (
      <Lines title="Taken" lines={look.taken} />
    ) : seenUnit && seenState ? (
      <>
        <div className="st-head">
          <h3>{seenUnit.name}</h3>
          {seenUnit.fast && <Tag>Fast</Tag>}
          {seenUnit.marked && <Tag tone="good">Marked</Tag>}
          {seenUnit.burning && <Tag tone={seenUnit.side === 'foe' ? 'good' : 'bad'}>Burning</Tag>}
          {seenUnit.slowed && <Tag tone={seenUnit.side === 'foe' ? 'good' : 'bad'}>Slowed</Tag>}
        </div>
        <HealthBar now={seenUnit.hp} of={seenUnit.maxHp} />
        <Lines
          lines={[
            { glyph: 'shield', name: 'Armor', value: seenState.armor || 'None' },
            ...(seenState.pending ? [{ glyph: 'claws' as const, name: 'Winding up', value: ACTIONS[seenState.pending.strike].name }, { glyph: 'burr' as const, name: 'Its damage', value: seenState.pending.damage, tone: 'bad' as const }] : []),
          ]}
        />
        <p>{UNIT_KINDS[seenUnit.kind].note}</p>
      </>
    ) : null;
  const lookCard = lookBody && (
    <div className="look-card" role="status" onClick={() => setLook(null)}>
      {lookBody}
      <button type="button" aria-label="Close">
        <Icon id="close" size={18} />
      </button>
    </div>
  );

  const slotRows = world.squad.map((m) => {
    const slots = slotsOf(corpse, m.kind);
    return (
      <div key={m.kind} className="pack-row">
        <span className="camp-label">{memberName(world, m.kind).name}</span>
        <div className="item-row" aria-label={`${memberName(world, m.kind).name}'s item slots`}>
          {slots.map(itemChip)}
          {emptyChips(MOSSBACK.itemSlots - slots.length)}
        </div>
      </div>
    );
  });

  const pickedDef = picked ? itemDef(picked) : null;
  const pickedWorth: StatLine[] = !picked ? [] : worth ? worth.lines(picked) : pickedDef!.gives ? gainLines(pickedDef!.gives) : pickedDef!.artifact ? [{ glyph: 'star', name: 'A story item' }] : [];
  const itemPanel = picked && pickedDef && pickedHolder && (
    <div className="item-panel">
      <p className="item-note">
        <strong>{pickedDef.name}</strong>. {pickedDef.note}
      </p>
      {(pickedDef.heal || pickedDef.sight) && (
        <Lines
          lines={[
            ...(pickedDef.heal ? [{ glyph: 'heart' as const, name: 'Heals', value: pickedDef.heal }] : []),
            ...(pickedDef.sight ? [{ glyph: 'eye' as const, name: 'Sight', value: `+${pickedDef.sight}` }] : []),
          ]}
        />
      )}
      {pickedWorth.length > 0 && <Lines title="Worth at camp" lines={pickedWorth} />}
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
              setHint(`${nameIn(pickedHolder, true)} drinks the sweet sap and heals ${pickedDef.heal}.`);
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
              To {memberName(world, m.kind).name}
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
            {worth ? 'To bag' : 'To pack'}
          </button>
        )}
      </div>
    </div>
  );

  const packRow = (
    <div className="pack-row">
      <span className="camp-label">{worth ? 'Bag' : 'Run pack'}</span>
      <div className="item-row">{corpse.pack.length ? corpse.pack.map(itemChip) : <span className="muted">empty</span>}</div>
    </div>
  );

  // Weapons (Dec 17): each hero's two hands and the spare weapons in the bag, to change into here.
  const equipNow = (heroId: KindId, weaponId: string) => {
    if (phase !== 'map' || show) return;
    const r = equip(inside, heroId, weaponId, map);
    if ('why' in r) return setHint(r.why);
    const line = `${nameIn(heroId, true)} takes the ${weaponById(weaponId).name} in hand${r.played ? ', and that takes the leader\'s turn' : ''}.`;
    addLog([line]);
    setPackOpen(false);
    setPickedItem(null);
    if (r.played) apply(r.inside, r.played.events);
    else setInside(r.inside);
    setHint(line);
  };
  const costs = equipCosts(inside);
  const canEquip = phase === 'map' && !show && (!costs || canAct);
  const weaponRows = world.squad.map((m) => {
    const bag = bagOf(inside, m.kind);
    const two = !!bag.melee && bag.melee === bag.ranged;
    const held = [...new Set<ActionId>([...(bag.melee ? weaponById(bag.melee).actions : (['hit'] as const)), ...(bag.ranged ? weaponById(bag.ranged).actions : [])])];
    return (
      <div key={m.kind} className="bag-hero">
        <strong>{memberName(world, m.kind).name}</strong>
        <div className="st-rows">
          <span>Melee</span>
          <b>{bag.melee ? weaponById(bag.melee).name : 'Bare hands'}</b>
          <span>Ranged</span>
          <b>
            {bag.ranged ? weaponById(bag.ranged).name : 'Nothing'} {two && <Tag>Both hands</Tag>}
          </b>
        </div>
        <AttackTable actions={held} />
        {bag.spares.length > 0 && (
          <ul className="bag-spares" aria-label={`Spare weapons of ${nameIn(m.kind)}`}>
            {bag.spares.map((id) => {
              const w = weaponById(id);
              return (
                <li key={id}>
                  <span className="bag-weapon">
                    <span className="camp-value">
                      {w.name} <span className="muted">({w.hand === 'two' ? 'two-handed' : w.hand})</span>
                    </span>
                    <button type="button" disabled={!canEquip} onClick={() => equipNow(m.kind, id)}>
                      Equip
                    </button>
                  </span>
                  <AttackTable actions={w.actions} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  });

  const itemsView = (
    <div className="items-view">
      {supplies}
      <h3 className="bag-head">Weapons</h3>
      <p className="st-line item-help">
        Changing weapons <Tag tone={costs ? 'warn' : 'good'}>{costs ? 'Costs a turn' : 'Free'}</Tag>
      </p>
      {costs && !canAct && <p className="muted item-help">Wait for the leader's turn to change weapons.</p>}
      {weaponRows}
      <h3 className="bag-head">Finds</h3>
      {slotRows}
      {packRow}
      {itemPanel || <p className="muted item-help">Tap a find to see it, use it, or hand it to someone. Finds in the {worth ? 'bag' : 'pack'} are lost if the whole crew falls.</p>}
    </div>
  );

  // ---- the menu: items, what happened lately, the screens and the journal (and the Lab's seed) ----
  const menu = (
    <>
      <button type="button" className="menu-item" disabled={phase !== 'map'} onClick={() => (setPackOpen(true), setPickedItem(null))}>
        Bag{carried ? ` (${carried} finds)` : ''}
      </button>
      <button type="button" className="menu-item" onClick={() => setLogOpen(true)}>
        Message log
      </button>
      {switcher}
      <p className="muted menu-help">
        {isDesktop ? 'Click' : 'Tap'} a hex to walk there, a creature next to the leader to strike it with the melee weapon, one farther off to aim at it, a companion to give it orders or take the lead. Fire and the other attack buttons highlight what they can reach: tap one. Drag to look around; {isDesktop ? 'right click' : 'long press'} for details.
        {isDesktop ? ' Keys 1 to 5 press the round buttons (Wait, Fire, special, flask, Reach), B opens the bag, L the message log, Escape puts a button away or drops an order or the target.' : ''}
      </p>
    </>
  );

  const cards = (
    <>
      {pilot?.card}
      {logOpen && (
        <div className="fight-end log-sheet" role="dialog" aria-label="Message log">
          <h2>Message log</h2>
          <LogList lines={log} />
          <div className="setup-go">
            <button type="button" className="act-go" onClick={() => setLogOpen(false)}>
              Close
            </button>
          </div>
        </div>
      )}
      {packOpen && phase === 'map' && (
        <div className="fight-end pack-sheet" role="dialog" aria-label="Bag">
          <h2>Bag</h2>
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
                    if (f && f.kind === 'find') setHint(`Found ${itemLine(f.item)}. It goes to ${whereTo(f.to)}.`);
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
      {restored && (
        <StoryCard title="The spring runs clear" lines={linesFor('hook', ['hunter', 'brewer'])}>
          <p className="story-join">The beds are flowering again. The Brewer joins you. Each trip home brings 1 moss.</p>
          <div className="setup-go">
            <button type="button" className="act-go" onClick={() => onWalkOut(inside)}>Go home together</button>
          </div>
        </StoryCard>
      )}
      {(phase === 'stairs' || (phase === 'mouth' && levels?.back)) && (
        <div className="fight-end" role="dialog" aria-label="Stairs">
          <h2>{phase === 'stairs' ? 'The way on' : 'The way back'}</h2>
          <p>{phase === 'stairs' ? 'It leads to the next level. What the squad carries comes along.' : 'It leads to the level before, which is clear. To leave the place, walk out.'}</p>
          <div className="setup-go">
            <button type="button" onClick={() => setPhase('map')}>
              Stay
            </button>
            {phase === 'mouth' && (
              <button type="button" onClick={() => goOut(inside, true)}>
                Walk out
              </button>
            )}
            <button type="button" className="act-go" onClick={() => levels?.take(inside, phase === 'stairs' ? 1 : -1, false)}>
              {phase === 'stairs' ? (levels?.on?.go ?? 'Go on') : levels?.back}
            </button>
          </div>
        </div>
      )}
      {phase === 'mouth' && !levels?.back && (
        <div className="fight-end" role="dialog" aria-label="Walk out">
          <h2>The {exitName}</h2>
          <p>
            Walk out of the {garden ? 'garden' : strip ? (outdoors ? 'place' : 'giant') : prototypeTitle ?? 'Mossback'}? {carried ? `The squad carries ${carried} ${carried === 1 ? 'find' : 'finds'}, and they go to ${strip ? 'camp' : 'the stockpile'}.` : 'The squad carries nothing yet.'} Cleared areas
            stay cleared.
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

  // The bag sits in the top line, by the menu (Dec 17): the dock is full in a fight.
  const bagButton = (
    <button type="button" className="topline-menu topline-bag" aria-label={`Bag: weapons and finds${carried ? `, ${carried} finds` : ''}`} title="Bag (key B)" disabled={phase !== 'map'} onClick={() => (setPackOpen(true), setPickedItem(null))}>
      <Icon id="bag" size={22} />
      {carried > 0 && <b className="topline-count">{carried}</b>}
    </button>
  );

  // The last lines of the message log, just above the dock: tap them for the whole log (Dec 17, after Unfolding).
  const logStrip = (
    <button type="button" className="log-strip" aria-label="Message log: tap for the whole log" onClick={() => setLogOpen(true)}>
      {log
        .slice(0, 2)
        .reverse()
        .map((l) => (
          <span key={l.id} className={`log-line tone-${l.tone}`}>
            {l.text}
          </span>
        ))}
    </button>
  );

  const showCaption = view && view.captionTick !== null ? view.caption.join(' ') : '';
  const title = garden
    ? `${restored ? 'Restored garden' : 'Garden'} · ${corpse.cleared.length}/3 clear`
    : prototypeTitle ?? 'The Mossback';

  if (overview) {
    const resume = () => {
      if (overview === 'lookout' && !prototypeTitle) {
        setCard({ title: MOMENTS.hump.title, lines: linesFor('hump', world.squad.map(m => m.kind)) });
        setPhase('card');
      }
      setOverview(null);
    };
    return (
      <MapShell className="corpse" title={title} menu={menu} hint={{ text: '', n: 0 }}
        dock={<button className="map-resume" onClick={resume}>{overview === 'preview' ? 'Explore from entrance' : 'Look closer'}</button>}>
        <HexBoard key="overview" overview board={map.board} hexSize={hexSize} selected={null} onTap={() => {}} onLongPress={() => {}} noHover scene={layers} />
      </MapShell>
    );
  }
  return (
    <MapShell className={`corpse ${isDesktop ? 'is-wide' : ''}`} title={title} menu={menu} hint={showCaption && show ? { text: showCaption, n: -1 - show.played.turn.at } : pilot ? { text: '', n: 0 } : hint} above={lookCard || matePanel || log.length || pilot || extra ? <>{lookCard}{extra}{pilot && !pilot.card && <p className="squad-doing" role="status">{pilot.doing}</p>}{matePanel || (log.length > 0 && logStrip)}</> : undefined} tools={bagButton} dock={dock}>
      <HexBoard ref={boardRef} board={drawnBoard} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={lookAt} describe={describeHex} noHover={!canAct} follow={leadFollow} scene={layers} />
      {strip}
      <div className="map-toasts" aria-hidden="true">
        {floats.map((f) => (
          <div key={f.id} className={`map-toast tone-${f.tone}`}>
            {f.text}
          </div>
        ))}
      </div>
      {cards}
    </MapShell>
  );
}

/** The whole message log, oldest first, scrolled to the newest. */
function LogList({ lines }: { lines: LogLine[] }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <ol ref={ref} className="log-list">
      {lines.length ? [...lines].reverse().map((l) => (
        <li key={l.id} className={`tone-${l.tone}`}>
          {l.text}
        </li>
      )) : <li className="muted">Nothing yet.</li>}
    </ol>
  );
}
