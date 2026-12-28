import { alpha, mix, ramp, shade } from './color';

// The nine kinds of place: names, words and colors. Every color has three stops: muted, rich, wild.

export type PlaceId = 'orchard' | 'stream' | 'thicket' | 'reeds' | 'quarry' | 'ruins' | 'springs' | 'silk' | 'hive';
export type Style = 'guide' | 'paper' | 'stage';

type Stops = readonly [string, string, string];

interface Colors {
  ground: Stops;
  mottle: Stops;
  leaf: Stops;
  wall: Stops;
  face: Stops;
  water: Stops;
  accent: Stops;
  accent2: Stops;
}

export interface Place {
  id: PlaceId;
  name: string;
  isNew: boolean;
  arrive: string;
  blocked: string;
  find: string;
  heart: string;
  levels: readonly string[];
  /** What you notice on levels 2 to 5. */
  deeper: readonly string[];
  colors: Colors;
}

export const PLACES: readonly Place[] = [
  {
    id: 'orchard',
    name: 'Orchard',
    isNew: false,
    arrive: 'Old fruit trees, still in their rows.',
    blocked: 'The hedge has grown shut here.',
    find: 'Windfall fruit',
    heart: 'The first tree. Every other tree here is a cutting from it.',
    levels: ['The rows', 'The windfalls', 'The grafts', 'The long shade', 'The first tree'],
    deeper: [
      'Nobody has picked here in years. The boars have.',
      'Two kinds of fruit on every branch. Someone did this on purpose.',
      'The fruit has eyes now. They follow the light, not you.',
      'You can feel its roots through your boots.',
    ],
    colors: {
      ground: ['#a3ab76', '#4d9a4c', '#c11a3e'],
      mottle: ['#b9b67f', '#8fb944', '#e2483a'],
      leaf: ['#74894f', '#2c9150', '#0fa088'],
      wall: ['#5f7544', '#1f7a48', '#0b7f74'],
      face: ['#7b6248', '#8a4a2c', '#5a1050'],
      water: ['#94b0a8', '#2a9fae', '#06c8d4'],
      accent: ['#b4603c', '#ff6a2c', '#ffd22e'],
      accent2: ['#e0c9a6', '#ffb3c4', '#ff4fae'],
    },
  },
  {
    id: 'stream',
    name: 'Stream',
    isNew: false,
    arrive: 'Cold water, and stones to cross it.',
    blocked: 'Too deep. Look for the stepping stones.',
    find: 'Trout',
    heart: 'The spring the whole stream comes from.',
    levels: ['The fords', 'The bends', 'The undercut', 'The dark pools', 'The source'],
    deeper: [
      'The water turns back on itself, as if it forgot something.',
      'The bank hangs over the water. Rings spread with nothing to make them.',
      'The rocks have faces, all looking upstream.',
      'The water comes up from below, warm and very clear.',
    ],
    colors: {
      ground: ['#a9b08a', '#3f9a6e', '#2436a0'],
      mottle: ['#bcbd96', '#63b35c', '#4a4fd0'],
      leaf: ['#7f9a70', '#22a075', '#14c9a8'],
      wall: ['#a7a390', '#7f9a94', '#5a3fc0'],
      face: ['#7f7a6a', '#4a6a70', '#2a1470'],
      water: ['#86adb0', '#179fc0', '#04d6e2'],
      accent: ['#c79a62', '#ffb030', '#ff7a2e'],
      accent2: ['#e4d9bc', '#fff0a8', '#ff62b4'],
    },
  },
  {
    id: 'thicket',
    name: 'Thicket',
    isNew: false,
    arrive: 'Straight young trunks, close as teeth.',
    blocked: 'The trunks stand too close to squeeze through.',
    find: 'Straight poles',
    heart: 'A trunk as wide as a house, still warm to the touch.',
    levels: ['The saplings', 'The crowding', 'The green dark', 'The old wood', 'The great trunk'],
    deeper: [
      'Each trunk leans on the next. None could fall if it wanted to.',
      'No sky from here down. The mushrooms do the lighting.',
      'The bark has bands on it, evenly spaced, like something counted.',
      'The trunks step back to make room for one.',
    ],
    colors: {
      ground: ['#868a62', '#2f6f4c', '#43157c'],
      mottle: ['#9b9869', '#4a8a4a', '#6a2aa8'],
      leaf: ['#55694a', '#147a4c', '#06b98a'],
      wall: ['#46583e', '#0f5f42', '#0a7a78'],
      face: ['#7d694f', '#8a5230', '#ff5a34'],
      water: ['#7f9c92', '#1f8f8a', '#12c4c8'],
      accent: ['#c59a58', '#ffa030', '#ffd52e'],
      accent2: ['#c8b98c', '#c6e04a', '#ff3f92'],
    },
  },
  {
    id: 'reeds',
    name: 'Reed bed',
    isNew: false,
    arrive: 'Reeds over your head, water over your boots.',
    blocked: 'The reeds close up in front of you.',
    find: 'Reed bundles',
    heart: 'A nest the size of a boat, woven from the whole bed.',
    levels: ['The margin', 'The channels', 'The whisper', 'The drowned path', 'The nest'],
    deeper: [
      'Channels open and close behind you.',
      'The reeds talk to each other. You hear it when the wind stops.',
      'There was a path here. The water is still wearing it.',
      'Everything here has been bent toward the middle.',
    ],
    colors: {
      ground: ['#bbb17c', '#a5a032', '#ea8a00'],
      mottle: ['#c9bf8e', '#c7b83a', '#ffb01e'],
      leaf: ['#a3a05c', '#68ad38', '#0c9a76'],
      wall: ['#8b8c50', '#4a8f34', '#0a7468'],
      face: ['#8f8558', '#5c7a30', '#7a1048'],
      water: ['#8fa698', '#249a90', '#0a5fa8'],
      accent: ['#80553a', '#b8442a', '#d3123e'],
      accent2: ['#e6dab0', '#ffe558', '#ff56b0'],
    },
  },
  {
    id: 'quarry',
    name: 'Quarry',
    isNew: false,
    arrive: 'Clean stone, cut in steps.',
    blocked: 'A sheer cut. Go round by the ramps.',
    find: 'Dressed stone',
    heart: 'A face in the rock. Nobody cut it.',
    levels: ['The first cut', 'The benches', 'The striped rock', 'The deep cut', 'The face'],
    deeper: [
      'Seats for giants, or steps for something bigger.',
      'Bands of color run through the rock, all the way round.',
      'No tool marks this far down. The stone still comes in blocks.',
      'The rings close in on it, like a crowd.',
    ],
    colors: {
      ground: ['#c4b89e', '#c08e58', '#e4561c'],
      mottle: ['#d3c9b0', '#d9ab6a', '#ff8a2a'],
      leaf: ['#98a076', '#5a9a5a', '#00b8a4'],
      wall: ['#d6ccb8', '#ecd9b4', '#fff1d6'],
      face: ['#a0947f', '#a8644c', '#b01a5c'],
      water: ['#8fb2b4', '#26a8b4', '#00d0c4'],
      accent: ['#b87f4e', '#2aa89c', '#00d2bc'],
      accent2: ['#e6dcc0', '#ffe08a', '#ff4f9a'],
    },
  },
  {
    id: 'ruins',
    name: 'Ruins',
    isNew: false,
    arrive: 'Someone lived here once, and built to last.',
    blocked: 'The wall still stands.',
    find: 'Old silk',
    heart: 'A gate with no wall on either side of it.',
    levels: ['The fallen rooms', 'The court', 'The painted hall', 'The lower house', 'The gate'],
    deeper: [
      'A square with a pool in it, still full.',
      'Red paint on the walls, bright as the day it dried.',
      'The rooms get bigger as you go down. So do the doors.',
      'The floor hums. The light under the gate has no lamp.',
    ],
    colors: {
      ground: ['#aeaa8a', '#4f8a66', '#07706a'],
      mottle: ['#c0b998', '#6fa56c', '#0f9a86'],
      leaf: ['#83925f', '#2f9458', '#19c07c'],
      wall: ['#d8b294', '#d98d5e', '#ff6248'],
      face: ['#a27058', '#a23c2e', '#a80f38'],
      water: ['#94b0a6', '#2ba3a4', '#14d8d8'],
      accent: ['#a8704a', '#f2c04a', '#ffcf2a'],
      accent2: ['#ddd0a8', '#48ccb4', '#34ecd0'],
    },
  },
  {
    id: 'springs',
    name: 'Steam springs',
    isNew: true,
    arrive: 'Warm pools step down the hill, each one spilling into the next.',
    blocked: 'Scalding. The rims are safe, the pools are not.',
    find: 'Bath salts',
    heart: 'The mouth of the spring. It breathes about once a minute.',
    levels: ['The warm steps', 'The white rims', 'The painted pools', 'The boil', 'The mouth'],
    deeper: [
      'The rims are white as bone, and as hard.',
      'Each pool is its own color. The hottest is the prettiest.',
      'The ground shakes a little, then thinks better of it.',
      'Every pool up above starts here.',
    ],
    colors: {
      ground: ['#cdc3aa', '#dca47c', '#ea3a6c'],
      mottle: ['#dbd3bd', '#efbf92', '#ff6f7c'],
      leaf: ['#98a582', '#56a873', '#0cae90'],
      wall: ['#ece3cf', '#fbdcae', '#ffe692'],
      face: ['#c6ab90', '#dd7a52', '#a6188e'],
      water: ['#9cc4be', '#2acac4', '#00e2d2'],
      accent: ['#c08a62', '#ff8a3a', '#ffb81e'],
      accent2: ['#efe8d6', '#fff4d0', '#fff0a0'],
    },
  },
  {
    id: 'silk',
    name: 'Silk grove',
    isNew: true,
    arrive: 'Spindlings worked here until the colonizers took them. Their webs still hang.',
    blocked: 'The web holds. It would take a day to cut through.',
    find: 'Loose silk',
    heart: 'An empty cradle of silk. Something large slept here.',
    levels: ['The loose threads', 'The hung trees', 'The looms', 'The bound dark', 'The cradle'],
    deeper: [
      'Cocoons on every tree. All of them empty.',
      'The webs are strung in rings, like a loom laid flat.',
      'Bright thread, spun by nobody you can see.',
      'Every thread in the grove ends here.',
    ],
    colors: {
      ground: ['#8a8799', '#665f98', '#2c1078'],
      mottle: ['#a09bb0', '#8478b4', '#5a1fb0'],
      leaf: ['#b1ada0', '#8f84d0', '#2cb4ea'],
      wall: ['#efeade', '#ece2ff', '#ffe4f8'],
      face: ['#7f7290', '#8f6cba', '#e81c96'],
      water: ['#9db0b0', '#5a8ac8', '#2a90ff'],
      accent: ['#b8976a', '#ff9e5e', '#ffc832'],
      accent2: ['#e6ddc8', '#ffc2e2', '#ff5cc0'],
    },
  },
  {
    id: 'hive',
    name: 'Honey cliffs',
    isNew: true,
    arrive: 'Rooms of wax, six-sided, each as big as a hut.',
    blocked: 'Wax as thick as your arm.',
    find: 'Comb honey',
    heart: 'The queen cell. It hums when you stand still.',
    levels: ['The outer cells', 'The stores', 'The nursery', 'The warm rooms', 'The queen cell'],
    deeper: [
      'Full to the brim, and nobody guarding it.',
      'Something small moves behind the wax.',
      'It is as warm as a kitchen. The bees do not mind you.',
      'The bees go quiet as you come in.',
    ],
    colors: {
      ground: ['#bf9f62', '#cb841f', '#7d0f40'],
      mottle: ['#cfb277', '#e2a02c', '#a81c48'],
      leaf: ['#98985c', '#6f9a34', '#10b0a0'],
      wall: ['#dfb765', '#f8b626', '#ffc81c'],
      face: ['#a5713c', '#bb5318', '#dc1c22'],
      water: ['#d69a3c', '#ffa312', '#ff8a00'],
      accent: ['#c77a2c', '#ff7a18', '#ffe85a'],
      accent2: ['#f2dfae', '#ffe67a', '#22d4c2'],
    },
  },
];

export const placeById = (id: PlaceId): Place => PLACES.find((p) => p.id === id)!;

/** Colors at one wildness, ready to draw with. */
export interface Pal {
  w: number;
  ground: string;
  mottle: string;
  leaf: string;
  wall: string;
  face: string;
  water: string;
  accent: string;
  accent2: string;
  bone: string;
  ink: string;
  glyph: string;
  /** Glyph lines and thin rims, light on dark. */
  line: string;
  shadow: string;
}

const palettes = new Map<string, Pal>();

export function palette(id: PlaceId, w: number, style: Style): Pal {
  const step = Math.round(w * 20) / 20;
  const key = `${id}|${step}|${style}`;
  const known = palettes.get(key);
  if (known) return known;
  const c = placeById(id).colors;
  const at = (k: keyof Colors) => ramp(c[k], step);
  let pal: Pal = {
    w: step,
    ground: at('ground'),
    mottle: at('mottle'),
    leaf: at('leaf'),
    wall: at('wall'),
    face: at('face'),
    water: at('water'),
    accent: at('accent'),
    accent2: at('accent2'),
    bone: ramp(['#efe6cf', '#f6e6b8', '#ffe9a6'], step),
    ink: ramp(['#3b352b', '#232b2c', '#1c1030'], step),
    glyph: ramp(['#8a7a5c', '#ff7a30', '#ffc21e'], step),
    line: ramp(['#fbf4e2', '#fff3c8', '#fff2b8'], step),
    shadow: ramp(['#4a4230', '#143028', '#1a0428'], step),
  };
  if (style !== 'guide') {
    // Paper cut: pale bark paper by day, then colored sheets, then black paper with blazing cutouts.
    const day = mix('#efe5cf', c.ground[0], id === 'silk' ? 0.62 : 0.28);
    const dusk = mix(c.ground[1], '#1d3a4a', 0.42);
    const night = mix('#120c1c', c.ground[2], 0.2);
    pal = {
      ...pal,
      ground: ramp([day, dusk, night], step),
      mottle: ramp([mix(day, c.mottle[0], 0.35), mix(dusk, c.mottle[1], 0.22), mix(night, c.ground[2], 0.22)], step),
      leaf: shade(pal.leaf, 0.02 + step * 0.05),
      wall: shade(pal.wall, step * 0.05),
      ink: ramp(['#40382c', '#102330', '#0a0612'], step),
      shadow: ramp(['#5a4a34', '#071820', '#000000'], step),
    };
  }
  palettes.set(key, pal);
  return pal;
}

export const glow = (p: Pal, a: number) => alpha(p.accent2, a);
