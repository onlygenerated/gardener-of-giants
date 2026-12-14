import type { Board } from '../board/board';
import { hexKey, hexToPixel, type Hex } from '../hex/hex';
import { UNIT_KINDS } from '../fight/rules';
import { OVERWORLD, type Encounter, type Poi } from '../overworld/map';
import type { Token } from '../overworld/world';
import { board as boardTheme, colors, fight as fightTheme } from '../theme';
import { Sprite, tokenShape } from './FightOverlay';
import { polygonPoints } from './HexBoard';

// Everything the overworld draws over the hexes: fog, landmarks, beasts, tracks, the squad and the walk ahead.

interface Props {
  board: Board;
  hexSize: number;
  explored: Set<string>;
  pois: Poi[];
  beasts: Encounter[];
  tracks: Hex[];
  tokens: Token[];
  /** The path the leader is walking, from where it stands. */
  path: Hex[];
}

const fmt = (n: number) => n.toFixed(2);

export function OverworldOverlay({ board, hexSize: size, explored, pois, beasts, tracks, tokens, path }: Props) {
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;

  // Heroes sharing a hex (the squad has not spread out yet) stand side by side.
  const byHex = new Map<string, Token[]>();
  for (const t of tokens) byHex.set(hexKey(t.hex), [...(byHex.get(hexKey(t.hex)) ?? []), t]);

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

      {tokens.map((t) => {
        const group = byHex.get(hexKey(t.hex))!;
        const i = group.indexOf(t);
        const shrink = group.length > 1 ? 0.78 : 1;
        const c = px(t.hex);
        const dx = (i - (group.length - 1) / 2) * r * 0.95;
        const rr = r * shrink;
        return (
          <g key={t.kind} className="unit" style={{ transform: `translate(${fmt(c.x + dx)}px, ${fmt(c.y)}px)`, transition: `transform ${Math.max(0, OVERWORLD.stepMs - 20)}ms linear` }}>
            {t.leader && <circle r={rr + 5} fill="none" stroke={colors.focus} strokeWidth={3} />}
            <g fill={colors.heroToken} stroke={colors.ink} strokeWidth={1.8}>
              <circle r={rr} />
            </g>
            <Sprite id={t.kind} at={{ x: 0, y: -1 }} scale={rr * 0.72} color={colors.ink} />
          </g>
        );
      })}
    </g>
  );
}
