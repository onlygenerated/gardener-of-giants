import { TERRAIN } from '../board/terrain';
import { UNIT_KINDS } from '../fight/rules';
import { hexKey, hexToPixel } from '../hex/hex';
import { colors, fonts } from '../theme';
import { generateCorpse } from './generate';

// A dev page for side track G1, not part of the game: `npm run dev`, then open /src/gen/preview.html. It draws a
// generated Mossback for a seed, with a reroll button, so a map can be looked at before G2 puts it in the room lab.

const SIZE = 8;
/** Half the width and half the height of a flat-top hex. */
const W = SIZE;
const H = (Math.sqrt(3) / 2) * SIZE;

document.body.style.cssText = `margin:0;padding:12px;background:${colors.paper};color:${colors.ink};font-family:${fonts.ui}`;
document.body.innerHTML = `
  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
    <strong style="font-family:${fonts.body}">Generated Mossback</strong>
    <label>Seed <input id="seed" type="number" inputmode="numeric" style="width:7em;font-size:16px"></label>
    <button id="reroll" style="font-size:16px;padding:6px 12px">Reroll</button>
  </div>
  <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">
    <div id="map"></div>
    <ol id="rooms" style="margin:0;padding-left:20px;font-size:14px;line-height:1.5;max-width:320px"></ol>
  </div>`;
const seedInput = document.getElementById('seed') as HTMLInputElement;

function corner(x: number, y: number, i: number): string {
  const a = (Math.PI / 180) * (60 * i);
  return `${(x + SIZE * Math.cos(a)).toFixed(1)},${(y + SIZE * Math.sin(a)).toFixed(1)}`;
}

function draw(seed: number): void {
  seedInput.value = String(seed);
  try {
    history.replaceState(null, '', `?seed=${seed}`);
  } catch {
    // Some frames do not allow it; the seed box still shows the seed.
  }
  const map = generateCorpse(seed);
  const pts = map.board.cells.map((c) => hexToPixel(c.hex, SIZE));
  const minX = Math.min(...pts.map((p) => p.x)) - W;
  const minY = Math.min(...pts.map((p) => p.y)) - H;
  const width = Math.max(...pts.map((p) => p.x)) - minX + W;
  const height = Math.max(...pts.map((p) => p.y)) - minY + H;
  const doors = new Set(map.doors.map(hexKey));
  const features = new Map(map.chambers.filter((c) => c.at).map((c) => [hexKey(c.at!), c.id]));
  const finds = new Set(map.finds.map((f) => hexKey(f.hex)));
  const svg: string[] = [];
  map.board.cells.forEach((c, i) => {
    const x = pts[i].x - minX;
    const y = pts[i].y - minY;
    const k = hexKey(c.hex);
    const poly = [0, 1, 2, 3, 4, 5].map((n) => corner(x, y, n)).join(' ');
    const stroke = doors.has(k) ? `stroke="${colors.focus}" stroke-width="2"` : `stroke="${colors.ink}" stroke-opacity="0.15"`;
    svg.push(`<polygon points="${poly}" fill="${colors[TERRAIN[c.terrain].wash]}" ${stroke}/>`);
    const label = features.get(k) ?? (finds.has(k) ? '*' : '');
    if (label) svg.push(`<text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="10" font-weight="bold" fill="${colors.ink}">${label}</text>`);
  });
  document.getElementById('map')!.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${svg.join('')}</svg>`;
  document.getElementById('rooms')!.innerHTML = map.chambers
    .map((c) => {
      const foes = c.fight ? `: ${c.fight.foes.map((k) => UNIT_KINDS[k].name).join(', ')}` : '';
      return `<li value="${map.depth[c.id]}"><b>${c.id}</b> ${c.name} (${c.hexes.length} hexes)${foes}</li>`;
    })
    .join('') + `<p style="margin-top:8px;color:${colors.inkSoft}">Letters mark each room's feature, * a find, orange outlines the doorways. Numbers are rooms from the mouth. Layout tries: ${map.tries}.</p>`;
}

seedInput.addEventListener('change', () => draw(Number(seedInput.value) || 0));
document.getElementById('reroll')!.addEventListener('click', () => draw(Math.floor(Math.random() * 1e6)));
draw(Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 1e6));
