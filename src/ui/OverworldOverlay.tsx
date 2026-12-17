import { hexToPixel, type Hex } from '../hex/hex';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { OVERWORLD, type Place, type PlaceId } from '../overworld/map';
import { colors, fight as fightTheme } from '../theme';
import { Sprite } from './FightOverlay';
import { polygonPoints } from './HexBoard';

// What the overland draws over the hexes: the places with something to do, marked so they stand out from the plain
// ground, the squad's one token and the walk ahead. Any hex map with places can use it.

interface Props {
  hexSize: number;
  places: Place[];
  /** Places asking for a visit now, such as the garden while its scene is due. They get a ring and a dot. */
  calling: PlaceId[];
  /** Where the squad stands. */
  at: Hex;
  /** The squad's heroes, the leader first. */
  party: KindId[];
  /** Each hero's health as a share of its most, in party order: thin bars under the token (no squad list since Dec 17). */
  health?: number[];
  /** The path the squad is walking, from where it stands. */
  path: Hex[];
}

const fmt = (n: number) => n.toFixed(2);

export function OverworldOverlay({ hexSize: size, places, calling, at, party, path, health = [] }: Props) {
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;
  const here = px(at);

  return (
    <g className="overworld-overlay" pointerEvents="none">
      {places.map((p) => {
        const c = px(p.hex);
        const call = calling.includes(p.id);
        return (
          <g key={p.id} className={`place${call ? ' is-calling' : ''}`}>
            <polygon points={polygonPoints(p.hex, size, size * 0.96)} fill={colors.amber} stroke={colors.ink} strokeWidth={2.5} strokeLinejoin="round" />
            <polygon points={polygonPoints(p.hex, size, size * 0.78)} fill={colors.amberSoft} stroke="none" />
            {call && <polygon className="place-ring" points={polygonPoints(p.hex, size, size * 1.12)} fill="none" stroke={colors.focus} strokeWidth={3} strokeDasharray="6 4" strokeLinejoin="round" />}
            <Sprite id={p.sprite} at={{ x: c.x, y: c.y - size * 0.08 }} scale={size * 0.48} color={colors.ink} width={2} />
            <text x={c.x} y={c.y + size * 0.98} className="place-label" textAnchor="middle" fill={colors.ink}>
              {p.label}
            </text>
            {call && <circle cx={c.x + size * 0.55} cy={c.y - size * 0.55} r={size * 0.16} fill={colors.focus} stroke={colors.paper} strokeWidth={1.5} />}
          </g>
        );
      })}

      {path.length > 0 && (
        <polyline points={[at, ...path].map((h) => `${fmt(px(h).x)},${fmt(px(h).y)}`).join(' ')} fill="none" stroke={colors.ink} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
      )}

      {party.length > 0 && (
        <g className="unit" data-lead style={{ transform: `translate(${fmt(here.x)}px, ${fmt(here.y)}px)`, transition: `transform ${OVERWORLD.stepMs + OVERWORLD.slideOverlapMs}ms linear` }}>
          <circle r={r} fill={colors.heroToken} stroke={colors.ink} strokeWidth={1.8} />
          {/* The squad's heroes side by side inside the one token, the leader in front. */}
          {party.map((k, i) => {
            const n = party.length;
            const scale = n === 1 ? 0.72 : n === 2 ? 0.5 : 0.42;
            const dx = (i - (n - 1) / 2) * r * (n === 2 ? 0.75 : 0.62);
            return <Sprite key={k} id={k} at={{ x: dx, y: -1 }} scale={r * scale} color={colors.ink} />;
          })}
          {health.map((f, i) => {
            const w = (r * 1.6) / health.length - 2;
            const x = -r * 0.8 + i * (w + 2) + 1;
            return (
              <g key={i} transform={`translate(${fmt(x)} ${fmt(r + 5)})`}>
                <rect width={w} height={4} rx={2} fill={colors.paper} stroke={colors.ink} strokeWidth={0.8} />
                <rect width={w * Math.max(0, f)} height={4} rx={2} fill={colors.mossDeep} />
              </g>
            );
          })}
          <title>{party.map((k) => UNIT_KINDS[k].name).join(', ')}</title>
        </g>
      )}
    </g>
  );
}
