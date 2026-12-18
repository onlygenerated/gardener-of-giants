import { sprites, type SpriteId } from '../art/sprites';
import type { Board } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { cellAt } from '../board/board';
import { hexCorners, hexKey, hexToPixel, pixelToHex, type Hex } from '../hex/hex';
import type { MoveOption } from '../fight/plan';
import type { KindId, Side } from '../fight/rules';
import { board as boardTheme, colors, fight as fightTheme } from '../theme';
import { polygonPoints } from './HexBoard';

// Everything the fight draws over the hexes: fog, wind-up marks, move targets, plan paths and ghosts,
// aim lines, units, and replay effects. Pure drawing; the fight screen decides what to pass.

export interface UnitView {
  id: string;
  kind: KindId;
  side: Side;
  name: string;
  hex: Hex;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** The Hunter's mark is on it: hero hits do more until the round ends. */
  marked?: boolean;
  /** Alight from an Ember spear hit (milestone 12). */
  burning?: boolean;
  /** A creature hiding in vines: not drawn, as if it were in the fog. */
  hidden?: boolean;
  /** Fast (step F3): two moves to a hero's one. Drawn with a small double chevron. */
  fast?: boolean;
}

export interface PlanView {
  id: string;
  kind: KindId;
  path: Hex[];
  ghost: Hex | null;
}

export interface AimView {
  key: string;
  from: Hex;
  to: Hex;
  clear: boolean;
  /** A shot or a mark goes at a foe, a salve at a hero. */
  kind: 'shot' | 'mark' | 'heal';
}

/**
 * A hero's current target (milestone 17): a line from the hero to the creature it goes for, or to the hex it was sent to.
 * The player's own picks are drawn bolder than the heroes' own.
 */
export interface TargetView {
  key: string;
  from: Hex;
  to: Hex;
  /** The player chose it: a tap on a creature, or an order. */
  ordered: boolean;
  /** A "go here" spot rather than a creature. */
  spot: boolean;
}

/** A planned bomb: the hexes it will cover. */
export interface BlastView {
  key: string;
  hexes: Hex[];
  damage: number;
}

/** A hex or hero the armed Bomb, Salve or Cut can be aimed at, or a creature a pressed attack button can go at. */
export interface PickView {
  hex: Hex;
  kind: 'bomb' | 'heal' | 'cut' | 'target';
}

/** A hero that will end the round in a spore patch, and what that costs it. */
export interface HazardView {
  hex: Hex;
  damage: number;
}

export interface StrikeView {
  key: string;
  hexes: Hex[];
  side: Side;
}

export interface ShotView {
  key: string;
  from: Hex;
  angle: number;
  /** In hex sizes. */
  length: number;
  side: Side;
  hit: boolean;
}

export interface FloaterView {
  key: string;
  hex: Hex;
  text: string;
  kind: 'damage' | 'heal';
}

export interface MarkView {
  hexes: Hex[];
  damage: number;
}

interface Props {
  board: Board;
  hexSize: number;
  units: UnitView[];
  vision: Set<string>;
  explored: Set<string>;
  marks: MarkView[];
  activeId: string | null;
  /** The leader the player steers, ringed in amber at all times (the Mossback). */
  leaderId?: string | null;
  /** How tokens slide from hex to hex: the Mossback glides them at its walking pace, linear, so a walk flows. */
  slide?: { ms: number; ease: string };
  targetId: string | null;
  moves: MoveOption[];
  plans: PlanView[];
  aims: AimView[];
  /** Every hero's current target (milestone 17). */
  targets?: TargetView[];
  /** The companion the player is giving an order to: drawn with a dashed ring. */
  orderingId?: string | null;
  blasts: BlastView[];
  picks: PickView[];
  /** Vines the active hero has planned to cut. */
  cutting: Hex[];
  /** Vines already cut as the replay stands, drawn over the board's old ground. */
  cutDown: Hex[];
  /** Heroes who will end the round in spores. */
  hazards: HazardView[];
  /** Hexes pollen will drift onto after this round (milestone 10), drawn as a faint dashed outline. */
  drift: Hex[];
  /** Draw the rim of the board: the hexes a squad can retreat from. */
  rim: boolean;
  /** How thick the fog is over hexes nobody has seen. The open dungeon hides its map fully (milestone 16). */
  deepFog?: number;
  shots: ShotView[];
  strikes: StrikeView[];
  floaters: FloaterView[];
  /** Draw the fog and the units here. Off on the canvas board (engine step 2), which draws them itself. */
  fog?: boolean;
  drawUnits?: boolean;
}

const fmt = (n: number) => n.toFixed(2);

export function Sprite({ id, at, scale, color, width = 1.6 }: { id: SpriteId; at: { x: number; y: number }; scale: number; color: string; width?: number }) {
  const sp = sprites[id];
  return (
    <path
      d={sp.d}
      transform={`translate(${fmt(at.x)} ${fmt(at.y)}) scale(${fmt(scale)})`}
      fill={'fill' in sp && sp.fill ? color : 'none'}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** A foe token is a rounded diamond and a hero token a circle, so sides read without color. */
export function tokenShape(side: Side, r: number) {
  if (side === 'hero') return <circle r={r} />;
  return <path d={`M0 ${-r * 1.1} Q${r * 0.25} ${-r * 0.25} ${r * 1.1} 0 Q${r * 0.25} ${r * 0.25} 0 ${r * 1.1} Q${-r * 0.25} ${r * 0.25} ${-r * 1.1} 0 Q${-r * 0.25} ${-r * 0.25} 0 ${-r * 1.1} Z`} />;
}

/** The outer sides of the board's rim hexes, as pairs of corner points. */
function rimSegments(board: Board, size: number): [Point2, Point2][] {
  const out: [Point2, Point2][] = [];
  for (const cell of board.cells) {
    const c = hexToPixel(cell.hex, size);
    const corners = hexCorners(c, size);
    for (let i = 0; i < 6; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 6];
      const beyond = pixelToHex({ x: a.x + b.x - c.x, y: a.y + b.y - c.y }, size);
      if (!cellAt(board, beyond)) out.push([a, b]);
    }
  }
  return out;
}

interface Point2 {
  x: number;
  y: number;
}

export function FightOverlay(p: Props) {
  const size = p.hexSize;
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;
  const cutTerrain = TERRAIN.cutVines;

  return (
    <g className="fight-overlay" pointerEvents="none">
      {/* Vines cut down in the replay so far: the old ground is painted over. */}
      {p.cutDown.map((h) => {
        const c = px(h);
        const sp = sprites[cutTerrain.sprite];
        return (
          <g key={`cut${hexKey(h)}`}>
            <polygon points={polygonPoints(h, size)} fill={colors[cutTerrain.wash]} stroke={colors.ink} strokeWidth={boardTheme.lineWidth} strokeLinejoin="round" />
            <path
              d={sp.d}
              transform={`translate(${fmt(c.x)} ${fmt(c.y)}) scale(${fmt(size * 0.55)})`}
              fill="none"
              stroke={colors.inkSoft}
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      })}

      {/* The rim of the board, where a squad can slip away. */}
      {p.rim &&
        rimSegments(p.board, size).map(([a, b], i) => (
          <line key={`rim${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colors.mossDeep} strokeWidth={4} strokeLinecap="round" strokeDasharray="1 6" opacity={0.9} />
        ))}

      {/* Fog: deep over hexes never seen, light over hexes seen before but not now. */}
      {p.fog !== false && p.board.cells.map((c) => {
        const k = hexKey(c.hex);
        if (p.vision.has(k)) return null;
        const deep = !p.explored.has(k);
        return (
          <polygon
            key={`fog${k}`}
            points={polygonPoints(c.hex, size)}
            fill={deep ? colors.fogDeep : colors.fog}
            fillOpacity={deep ? (p.deepFog ?? fightTheme.fogDeepOpacity) : fightTheme.fogOpacity}
            stroke={colors.inkFaint}
            strokeWidth={boardTheme.lineWidth * 0.6}
          />
        );
      })}

      {/* Wind-up marks, shown a round ahead: hatched, with the damage. */}
      {p.marks.map((m, i) =>
        m.hexes.map((h) => {
          const c = px(h);
          return (
            <g key={`mark${i}${hexKey(h)}`} className="mark">
              <polygon points={polygonPoints(h, size, size * 0.86)} fill="url(#hatch)" stroke={colors.danger} strokeWidth={2} strokeDasharray="5 3" />
              <text x={c.x + size * 0.42} y={c.y - size * 0.38} className="mark-dmg" fill={colors.danger}>
                {m.damage}
              </text>
            </g>
          );
        }),
      )}

      {/* Where the active hero can move next: solid for a Step, a ring for a Dash. Roots add their drag in ticks. */}
      {p.moves.map((m) => (
        <g key={`mv${m.type}${hexKey(m.to)}`}>
          <polygon
            points={polygonPoints(m.to, size, size * 0.8)}
            fill={m.type === 'step' ? colors.amberSoft : 'none'}
            fillOpacity={0.75}
            stroke={colors.focus}
            strokeWidth={m.type === 'step' ? 1.5 : 2}
            strokeDasharray={m.type === 'step' ? undefined : '4 3'}
          />
          {m.drag > 0 && (
            <text x={px(m.to).x} y={px(m.to).y + size * 0.62} className="drag-tag" textAnchor="middle" fill={colors.ink}>
              +{m.drag}
            </text>
          )}
        </g>
      ))}

      {/* Plans: a dotted path and a ghost where each hero will end up. */}
      {p.plans.map((pl) => (
        <g key={`plan${pl.id}`} opacity={pl.id === p.activeId ? 1 : 0.6}>
          {pl.path.length > 1 && (
            <polyline
              points={pl.path.map((h) => `${fmt(px(h).x)},${fmt(px(h).y)}`).join(' ')}
              fill="none"
              stroke={colors.ink}
              strokeWidth={2}
              strokeDasharray="2 5"
              strokeLinecap="round"
            />
          )}
          {pl.ghost && (
            <g transform={`translate(${fmt(px(pl.ghost).x)} ${fmt(px(pl.ghost).y)})`} className="ghost">
              <circle r={r} fill={colors.heroToken} fillOpacity={0.45} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="3 3" />
              <Sprite id={pl.kind} at={{ x: 0, y: 0 }} scale={r * 0.75} color={colors.inkSoft} width={1.2} />
            </g>
          )}
        </g>
      ))}

      {/* Hexes the armed Bomb or Salve can be aimed at. */}
      {p.picks.map((k) => (
        <polygon
          key={`pick${k.kind}${hexKey(k.hex)}`}
          points={polygonPoints(k.hex, size, size * 0.8)}
          className={k.kind === 'target' ? 'pick-target' : undefined}
          fill={k.kind === 'bomb' ? colors.amberSoft : k.kind === 'target' ? colors.dangerSoft : colors.fern}
          fillOpacity={0.55}
          stroke={k.kind === 'bomb' ? colors.amber : k.kind === 'cut' ? colors.vine : k.kind === 'target' ? colors.danger : colors.mossDeep}
          strokeWidth={k.kind === 'target' ? 3 : 2}
          strokeDasharray="4 3"
        />
      ))}

      {/* Planned bombs: the blast hexes. */}
      {p.blasts.map((b) =>
        b.hexes.map((h) => {
          const c = px(h);
          return (
            <g key={`${b.key}${hexKey(h)}`}>
              <polygon points={polygonPoints(h, size, size * 0.86)} fill={colors.amberSoft} fillOpacity={0.7} stroke={colors.amber} strokeWidth={2.5} strokeDasharray="3 3" />
              <text x={c.x + size * 0.42} y={c.y - size * 0.38} className="mark-dmg" fill={colors.ink}>
                {b.damage}
              </text>
            </g>
          );
        }),
      )}

      {/* Planned cuts: a slash across the vines. */}
      {p.cutting.map((h) => {
        const c = px(h);
        return (
          <g key={`cutting${hexKey(h)}`}>
            <polygon points={polygonPoints(h, size, size * 0.86)} fill="none" stroke={colors.ink} strokeWidth={2.5} strokeDasharray="3 3" />
            <line x1={c.x - size * 0.42} y1={c.y + size * 0.42} x2={c.x + size * 0.42} y2={c.y - size * 0.42} stroke={colors.ink} strokeWidth={3} strokeLinecap="round" />
          </g>
        );
      })}

      {/* Where the pollen drifts next, so the squad can plan a round ahead. */}
      {p.drift.map((h) => (
        <polygon key={`drift${hexKey(h)}`} points={polygonPoints(h, size, size * 0.8)} fill="none" stroke={colors.amber} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
      ))}

      {/* Heroes who end the round in spores: what it will cost. */}
      {p.hazards.map((hz) => {
        const c = px(hz.hex);
        return (
          <g key={`hz${hexKey(hz.hex)}`} transform={`translate(${fmt(c.x + size * 0.55)} ${fmt(c.y - size * 0.6)})`}>
            <circle r={10} fill={colors.danger} stroke={colors.ink} strokeWidth={1.2} />
            <text y={4} className="hazard-tag" fill={colors.paper} textAnchor="middle">
              -{hz.damage}
            </text>
          </g>
        );
      })}

      {/* Every hero's current target: a line to the creature it goes for, or to the spot it was sent to, with a flag. */}
      {(p.targets ?? []).map((t) => {
        const f = px(t.from);
        const to = px(t.to);
        const dx = to.x - f.x;
        const dy = to.y - f.y;
        const len = Math.hypot(dx, dy) || 1;
        // Stop short of the tokens at both ends (a spot has no token at its end).
        const a = Math.min(r + 2, len / 3);
        const b = t.spot ? 0 : Math.min(r + 4, len / 3);
        const x1 = f.x + (dx * a) / len;
        const y1 = f.y + (dy * a) / len;
        const x2 = to.x - (dx * b) / len;
        const y2 = to.y - (dy * b) / len;
        return (
          <g key={t.key} className="target-line" opacity={t.ordered ? 0.95 : 0.5}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors.aim} strokeWidth={t.ordered ? 2.5 : 1.8} strokeDasharray={t.ordered ? '9 5' : '2 6'} strokeLinecap="round" />
            {!t.spot && <circle cx={x2} cy={y2} r={t.ordered ? 3.5 : 2.5} fill={colors.aim} />}
            {t.spot && (
              <g transform={`translate(${fmt(to.x)} ${fmt(to.y)})`} stroke={colors.ink} strokeWidth={1.2} strokeLinejoin="round">
                <line x1={-size * 0.1} y1={size * 0.35} x2={-size * 0.1} y2={-size * 0.45} strokeWidth={2} />
                <path d={`M ${fmt(-size * 0.1)} ${fmt(-size * 0.45)} L ${fmt(size * 0.38)} ${fmt(-size * 0.28)} L ${fmt(-size * 0.1)} ${fmt(-size * 0.1)} Z`} fill={colors.aim} />
              </g>
            )}
          </g>
        );
      })}

      {/* Aim lines of the active hero's planned shots: broken where something blocks the view. */}
      {p.aims.map((a) => {
        const f = px(a.from);
        const t = px(a.to);
        return (
          <line
            key={a.key}
            x1={f.x}
            y1={f.y}
            x2={t.x}
            y2={t.y}
            stroke={!a.clear ? colors.danger : a.kind === 'heal' ? colors.mossDeep : a.kind === 'mark' ? colors.focus : colors.aim}
            strokeWidth={a.kind === 'shot' ? 2 : 3}
            strokeDasharray={a.clear ? (a.kind === 'shot' ? '7 4' : '2 5') : '2 4'}
            strokeLinecap="round"
          />
        );
      })}

      {/* Strikes landing this moment. */}
      {p.strikes.map((st) =>
        st.hexes.map((h) => (
          <polygon key={`${st.key}${hexKey(h)}`} points={polygonPoints(h, size, size * 0.9)} fill={st.side === 'hero' ? colors.amber : colors.danger} fillOpacity={0.5} className="flash" />
        )),
      )}

      {/* Units. Foes only while the squad sees them. */}
      {p.drawUnits !== false && p.units.map((u) => {
        if (!u.alive || u.hidden) return null;
        if (u.side === 'foe' && !p.vision.has(hexKey(u.hex))) return null;
        const c = px(u.hex);
        const leader = u.id === p.leaderId;
        const active = u.id === p.activeId && !leader;
        const targeted = u.id === p.targetId;
        const hpw = r * 1.6;
        return (
          <g key={u.id} className="unit" data-unit={u.id} data-lead={leader || undefined} style={{ transform: `translate(${fmt(c.x)}px, ${fmt(c.y)}px)`, transition: `transform ${p.slide ? `${p.slide.ms}ms ${p.slide.ease}` : `${fightTheme.slideMs}ms ease-out`}` }}>
            {leader && <circle r={r + 4} fill="none" stroke={colors.amber} strokeWidth={3.5} />}
            {active && <circle r={r + 5} fill="none" stroke={colors.focus} strokeWidth={3} />}
            {u.id === p.orderingId && <circle r={r + 8} fill="none" stroke={colors.aim} strokeWidth={3} strokeDasharray="5 4" />}
            {targeted && (
              <g stroke={colors.danger} strokeWidth={2.5} strokeLinecap="round">
                <circle r={r + 6} fill="none" strokeDasharray="6 4" />
                <line x1={-(r + 10)} y1={0} x2={-(r + 2)} y2={0} />
                <line x1={r + 2} y1={0} x2={r + 10} y2={0} />
              </g>
            )}
            {u.marked && (
              <g stroke={colors.focus} strokeWidth={2.5} strokeLinecap="round" fill="none">
                <circle r={r + 5} />
                <line x1={0} y1={-(r + 10)} x2={0} y2={-(r + 1)} />
                <line x1={0} y1={r + 1} x2={0} y2={r + 10} />
                <line x1={-(r + 10)} y1={0} x2={-(r + 1)} y2={0} />
                <line x1={r + 1} y1={0} x2={r + 10} y2={0} />
              </g>
            )}
            {u.burning && (
              <g aria-label="Burning" fill={colors.amber} stroke={colors.ink} strokeWidth={1.2} strokeLinejoin="round">
                <path d={`M ${fmt(r * 0.2)} ${fmt(-r - 14)} C ${fmt(r * 0.9)} ${fmt(-r - 6)} ${fmt(r * 0.8)} ${fmt(-r + 2)} ${fmt(r * 0.2)} ${fmt(-r + 3)} C ${fmt(-r * 0.4)} ${fmt(-r + 2)} ${fmt(-r * 0.3)} ${fmt(-r - 6)} ${fmt(r * 0.2)} ${fmt(-r - 14)} Z`} />
              </g>
            )}
            <g fill={u.side === 'hero' ? colors.heroToken : colors.foeToken} stroke={colors.ink} strokeWidth={1.8}>
              {tokenShape(u.side, r)}
            </g>
            <Sprite id={u.kind} at={{ x: 0, y: -1 }} scale={r * 0.72} color={colors.ink} />
            {u.fast && (
              <g aria-label="Fast: two moves to your one" transform={`translate(${fmt(r * 0.62)} ${fmt(-r * 0.95)})`}>
                <title>Fast: two moves to your one</title>
                <rect x={-7} y={-6} width={16} height={12} rx={4} fill={colors.paper} stroke={colors.ink} strokeWidth={1.2} />
                <path d="M -3 -3 L 0 0 L -3 3 M 2 -3 L 5 0 L 2 3" fill="none" stroke={colors.danger} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
            <g transform={`translate(${fmt(-hpw / 2)} ${fmt(r + 6)})`}>
              <rect width={hpw} height={4} rx={2} fill={colors.paper} stroke={colors.ink} strokeWidth={0.8} />
              <rect width={(hpw * Math.max(0, u.hp)) / u.maxHp} height={4} rx={2} fill={u.side === 'hero' ? colors.mossDeep : colors.danger} />
            </g>
          </g>
        );
      })}

      {/* Shot lines in the replay. */}
      {p.shots.map((s) => {
        const o = px(s.from);
        const len = s.length * size;
        return (
          <line
            key={s.key}
            x1={o.x}
            y1={o.y}
            x2={o.x + Math.cos(s.angle) * len}
            y2={o.y + Math.sin(s.angle) * len}
            stroke={s.side === 'hero' ? colors.aim : colors.danger}
            strokeWidth={s.hit ? 3 : 2}
            strokeDasharray={s.hit ? undefined : '4 4'}
            strokeLinecap="round"
            className="shot"
          />
        );
      })}

      {p.floaters.map((f) => {
        const c = px(f.hex);
        return (
          <text key={f.key} x={c.x} y={c.y - r - 4} className="floater" fill={f.kind === 'heal' ? colors.mossDeep : colors.danger} textAnchor="middle">
            {f.text}
          </text>
        );
      })}

      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill={colors.dangerSoft} fillOpacity={0.55} />
          <line x1="0" y1="0" x2="0" y2="6" stroke={colors.danger} strokeWidth="1.6" />
        </pattern>
      </defs>
    </g>
  );
}
