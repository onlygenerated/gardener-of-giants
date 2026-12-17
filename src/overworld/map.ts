import type { SpriteId } from '../art/sprites';

// The overland (milestone 19): a map of waypoints round camp. The squad walks from waypoint to waypoint along the
// roads below. Nothing roams it and nothing on it fights you; the places worth exploring are the ones the waypoints
// lead into. Positions are in map units, 100 wide and 140 tall, so the map fits a phone held upright.

export const OVERWORLD = {
  /** Time to walk one road, in ms. */
  roadMs: 520,
};

export type WaypointId = 'camp' | 'garden' | 'forestEdge' | 'hill';

export interface Waypoint {
  id: WaypointId;
  name: string;
  /** The short name drawn under it on the map. */
  label: string;
  /** How a sentence names it: "Walking to the forest edge." */
  called: string;
  /** One line for the hint when the squad stands there or it is long pressed. */
  note: string;
  sprite: SpriteId;
  /** Where it is drawn, in map units. */
  x: number;
  y: number;
}

export const WAYPOINTS: Waypoint[] = [
  { id: 'camp', name: 'Camp', label: 'Camp', called: 'camp', note: 'Home. Rest here and everyone heals.', sprite: 'camp', x: 46, y: 118 },
  { id: 'garden', name: 'Your garden', label: 'Garden', called: 'your garden', note: 'The leaves curl and brown at the edges. Something is wrong with the soil.', sprite: 'garden', x: 78, y: 92 },
  { id: 'forestEdge', name: 'Forest edge', label: 'Forest edge', called: 'the forest edge', note: 'Past this the jungle thickens. The ground feels warm.', sprite: 'forestEdge', x: 24, y: 64 },
  { id: 'hill', name: 'The Mossback hill', label: 'Hill', called: 'the Mossback hill', note: 'A long green hill that is oddly warm and faintly ribbed.', sprite: 'hill', x: 58, y: 24 },
];

/** The roads. Each can be walked both ways. */
export const ROADS: [WaypointId, WaypointId][] = [
  ['camp', 'garden'],
  ['camp', 'forestEdge'],
  ['garden', 'forestEdge'],
  ['forestEdge', 'hill'],
];

export const MAP_SIZE = { w: 100, h: 140 };

export function waypoint(id: WaypointId): Waypoint {
  return WAYPOINTS.find((w) => w.id === id)!;
}

export function isWaypointId(x: unknown): x is WaypointId {
  return typeof x === 'string' && WAYPOINTS.some((w) => w.id === x);
}
