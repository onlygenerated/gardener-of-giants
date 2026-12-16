import type { Board } from '../board/board';
import { hexKey, hexToPixel, type Hex } from '../hex/hex';
import { UNIT_KINDS } from '../fight/rules';
import { OVERWORLD, type Encounter, type Poi } from '../overworld/map';
import type { PartyToken } from '../overworld/world';
import { board as boardTheme, colors, fight as fightTheme } from '../theme';
import { Sprite, tokenShape } from './FightOverlay';
import { polygonPoints } from './HexBoard';

// Everything the overworld draws over the hexes: fog, landmarks, beasts, tracks, the squad's one token and the walk ahead.

interface Props {
  board: Board;
  hexSize: number;
  explored: Set<string>;
  pois: Poi[];
  beasts: Encounter[];
  tracks: Hex[];
  /** The whole squad as one token (milestone 15). */
  party: PartyToken;
  /** The path the squad is walking, from where it stands. */
  path: Hex[];
}

const fmt = (n: number) => n.toFixed(2);

export function OverworldOverlay({ board, hexSize: size, explored, pois, beasts, tracks, party, path }: Props) {
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;

  return (
    <g className="overworld-overlay" pointerEvents="none">
      {board.cells.map((c) => {
        const k = hexKey(c.hex);
        if (explored.has(k)) return null;
        return (
          <polygon
            key={`fog${k}`}
            points={polygonPoints(c.hex, size)}
            fill={colors.fogDeep}
            fillOpacity={fightTheme.fogDeepOpacity}
            stroke={colors.inkFaint}
            strokeWidth={boardTheme.lineWidth * 0.6}
          />
        );
      })}

      {pois
        .filter((p) => explored.has(hexKey(p.hex)))
        .map((p) => {
          const c = px(p.hex);
          return (
            <g key={p.id}>
              <polygon points={polygonPoints(p.hex, size, size * 0.9)} fill={colors.amberSoft} fillOpacity={0.55} stroke={colors.ink} strokeWidth={1.5} />
              <Sprite id={p.sprite} at={{ x: c.x, y: c.y - size * 0.1 }} scale={size * 0.5} color={colors.ink} />
              <text x={c.x} y={c.y + size * 0.78} className="poi-label" textAnchor="middle" fill={colors.ink}>
                {p.id === 'hill' ? 'Hill' : p.id === 'forestEdge' ? 'Forest edge' : p.name === 'Your garden' ? 'Garden' : p.name}
              </text>
            </g>
          );
        })}

      {tracks.map((h) => {
        const c = px(h);
        return (
          <g key={`track${hexKey(h)}`}>
            <circle cx={c.x} cy={c.y} r={size * 0.5} fill={colors.paper} fillOpacity={0.7} />
            <Sprite id="tracks" at={c} scale={size * 0.4} color={colors.ink} width={1.2} />
          </g>
        );
      })}

      {path.length > 0 && (
        <g>
          <polyline points={path.map((h) => `${fmt(px(h).x)},${fmt(px(h).y)}`).join(' ')} fill="none" stroke={colors.ink} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
          <polygon points={polygonPoints(path[path.length - 1], size, size * 0.8)} fill="none" stroke={colors.focus} strokeWidth={2.5} strokeDasharray="4 3" />
        </g>
      )}

      {beasts
        .filter((e) => explored.has(hexKey(e.hex)))
        .map((e) => {
          const c = px(e.hex);
          const kind = e.foes[0];
          return (
            <g key={e.id} transform={`translate(${fmt(c.x)} ${fmt(c.y)})`}>
              <g fill={colors.foeToken} stroke={colors.ink} strokeWidth={1.8}>
                {tokenShape('foe', r)}
              </g>
              <Sprite id={kind} at={{ x: 0, y: -1 }} scale={r * 0.72} color={colors.ink} />
              <title>{UNIT_KINDS[kind].name}</title>
            </g>
          );
        })}

      {party.kinds.length > 0 && (
        <g className="unit" style={{ transform: `translate(${fmt(px(party.hex).x)}px, ${fmt(px(party.hex).y)}px)`, transition: `transform ${Math.max(0, OVERWORLD.stepMs - 20)}ms linear` }}>
          <g fill={colors.heroToken} stroke={colors.ink} strokeWidth={1.8}>
            <circle r={r} />
          </g>
          {/* The squad's heroes side by side inside the one token, the leader in front. */}
          {party.kinds.map((k, i) => {
            const n = party.kinds.length;
            const scale = n === 1 ? 0.72 : n === 2 ? 0.5 : 0.42;
            const dx = (i - (n - 1) / 2) * r * (n === 2 ? 0.75 : 0.62);
            return <Sprite key={k} id={k} at={{ x: dx, y: -1 }} scale={r * scale} color={colors.ink} />;
          })}
          <title>{party.kinds.map((k) => UNIT_KINDS[k].name).join(', ')}</title>
        </g>
      )}
    </g>
  );
}
