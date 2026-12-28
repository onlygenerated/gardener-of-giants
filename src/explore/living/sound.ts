// The body's sounds, made on the spot so there are no files to load. Browsers only allow sound after a tap, and every run starts with one.
let ctx: AudioContext | null = null;
let on = true;

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  if (!v) void ctx?.suspend().catch(() => {});
  else void ctx?.resume().catch(() => {});
}

function ready(): AudioContext | null {
  if (!on) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function tone(from: number, to: number, long: number, loud: number, kind: OscillatorType = 'sine', wait = 0) {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + wait;
  const osc = c.createOscillator();
  const vol = c.createGain();
  osc.type = kind;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + long);
  vol.gain.setValueAtTime(0.0001, t);
  vol.gain.exponentialRampToValueAtTime(loud, t + Math.min(0.02, long / 4));
  vol.gain.exponentialRampToValueAtTime(0.0001, t + long);
  osc.connect(vol).connect(c.destination);
  osc.start(t);
  osc.stop(t + long + 0.02);
}

function rumble(long: number, loud: number, below: number) {
  const c = ready();
  if (!c) return;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * long), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = c.createBufferSource();
  src.buffer = buf;
  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = below;
  const vol = c.createGain();
  vol.gain.value = loud;
  src.connect(low).connect(vol).connect(c.destination);
  src.start();
}

export const sounds = {
  /** The body strains as a leg comes up. */
  lift: () => tone(62, 98, 0.5, 0.12, 'sawtooth'),
  stomp: (loud = 1) => {
    tone(110, 32, 0.5, 0.55 * loud);
    rumble(0.8, 0.7 * loud, 260);
  },
  hit: () => {
    tone(240, 90, 0.12, 0.18, 'triangle');
    rumble(0.1, 0.25, 1400);
  },
  fall: () => tone(420, 70, 0.5, 0.14, 'triangle'),
  beat: () => {
    tone(80, 42, 0.18, 0.4);
    tone(66, 36, 0.22, 0.3, 'sine', 0.2);
  },
  good: () => {
    tone(520, 540, 0.12, 0.08, 'triangle');
    tone(780, 800, 0.2, 0.08, 'triangle', 0.1);
  },
};
