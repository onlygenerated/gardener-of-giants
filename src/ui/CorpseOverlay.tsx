import type { Board } from '../board/board';
import { FEATURE_SPRITE, type Chamber, type Find } from '../corpse/mossback';
import { hexKey, hexToPixel, type Hex } from '../hex/hex';
import { UNIT_KINDS } from '../fight/rules';
import type { Token } from '../corpse/corpse';
import { board as boardTheme, colors, fight as fightTheme } from '../theme';
import { Sprite, tokenShape } from './FightOverlay';
import { polygonPoints } from './HexBoard';

// Everything the corpse map draws over the hexes: fog, chamber features, finds, creatures that wait, tracks,
// the squad and the walk ahead.

interface Props {
  board: Board;
  hexSize: number;
  stepMs: number;
  explored: Set<string>;
  /** Chambers with a feature to draw, whether seen or not; unseen ones are skipped here. */
  chambers: Chamber[];
  /** Chambers whose fight has not been won. Their creature shows on the feature hex once seen. */
  waiting: Set<string>;
  finds: Find[];
  tracks: Hex[];
  tokens: Token[];
  path: Hex[];
  /** Draw the fog here. Off when the dungeon's fight overlay draws fog and units on top (milestone 16). */
  fog?: boolean;
}

const fmt = (n: number) => n.toFixed(2);

export function CorpseOverlay({ board, hexSize: size, stepMs, explored, chambers, waiting, finds, tracks, tokens, path, fog = true }: Props) {
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;
  const byHex = new Map<string, Token[]>();
  for (const t of tokens) byHex.set(hexKey(t.hex), [...(byHex.get(hexKey(t.hex)) ?? []), t]);

  return (
    <g className="corpse-overlay" pointerEvents="none">
      {fog && board.cells.map((c) => {
        const k = hexKey(c.hex);
        if (explored.has(k)) return null;
        return <polygon key={`fog${k}`} points={polygonPoints(c.hex, size)} fill={colors.fogDeep} fillOpacity={0.97} stroke={colors.inkFaint} strokeWidth={boardTheme.lineWidth * 0.6} />;
      })}

      {chambers
        .filter((ch) => ch.at && explored.has(hexKey(ch.at)))
        .map((ch) => {
          const c = px(ch.at!);
          if (waiting.has(ch.id) && ch.fight) {
            const kind = ch.fight.foes[0];
            return (
              <g key={ch.id} transform={`translate(${fmt(c.x)} ${fmt(c.y)})`}>
                <g fill={colors.foeToken} stroke={colors.ink} strokeWidth={1.8}>
                  {tokenShape('foe', r)}
                </g>
                <Sprite id={kind} at={{ x: 0, y: -1 }} scale={r * 0.72} color={colors.ink} />
                <title>{UNIT_KINDS[kind].name}</title>
              </g>
            );
          }
          const sprite = FEATURE_SPRITE[ch.type];
          if (!sprite) return null;
          return (
            <g key={ch.id}>
              <polygon points={polygonPoints(ch.at!, size, size * 0.86)} fill={colors.amberSoft} fillOpacity={0.6} stroke={colors.ink} strokeWidth={1.5} />
              <Sprite id={sprite} at={c} scale={size * 0.5} color={colors.ink} />
            </g>
          );
        })}

      {finds.map((f) => {
        const c = px(f.hex);
        return (
          <g key={f.id}>
            <circle cx={c.x} cy={c.y} r={size * 0.5} fill={colors.amberSoft} stroke={colors.ink} strokeWidth={1.5} />
            <Sprite id="find" at={c} scale={size * 0.38} color={colors.ink} />
          </g>
        );
      })}

      {tracks.map((h) => {
        const c = px(h);
        return (
          <g key={`track${hexKey(h)}`}>
            <circle cx={c.x} cy={c.y} r={size * 0.5} fill={colors.paper} fillOpacity={0.75} />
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

      {tokens.map((t) => {
        const group = byHex.get(hexKey(t.hex))!;
        const i = group.indexOf(t);
        const shrink = group.length > 1 ? 0.78 : 1;
        const c = px(t.hex);
        const dx = (i - (group.length - 1) / 2) * r * 0.95;
        const rr = r * shrink;
        return (
          <g key={t.kind} className="unit" style={{ transform: `translate(${fmt(c.x + dx)}px, ${fmt(c.y)}px)`, transition: `transform ${Math.max(0, stepMs - 20)}ms linear` }}>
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
