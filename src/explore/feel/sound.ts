import type { Ev } from './rules';

// Small made-up sounds, off until asked for. Everything is a filtered burst of noise or a short falling tone.

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let on = false;

export const soundOn = () => on;
export function setSound(want: boolean) {
  on = want;
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    tone(520, 780, 0.12, 0.08);
  } catch {
    on = false;
  }
}

function fade(vol: number, len: number): GainNode {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(vol, ctx!.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + len);
  g.connect(ctx!.destination);
  return g;
}

function tone(from: number, to: number, len: number, vol: number, type: OscillatorType = 'sine') {
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, ctx!.currentTime);
  o.frequency.exponentialRampToValueAtTime(to, ctx!.currentTime + len);
  o.connect(fade(vol, len));
  o.start();
  o.stop(ctx!.currentTime + len);
}

function hiss(from: number, to: number, len: number, vol: number, type: BiquadFilterType = 'bandpass') {
  const s = ctx!.createBufferSource();
  s.buffer = noise;
  const f = ctx!.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, ctx!.currentTime);
  f.frequency.exponentialRampToValueAtTime(to, ctx!.currentTime + len);
  s.connect(f).connect(fade(vol, len));
  s.start(0, Math.random() * 0.4);
  s.stop(ctx!.currentTime + len);
}

export function hear(e: Ev) {
  if (!on || !ctx || !noise) return;
  if (e.t === 'walk') hiss(e.how === 'fly' ? 700 : 300, e.how === 'fly' ? 1400 : 180, e.how === 'fly' ? 0.35 : 0.07, 0.12);
  else if (e.t === 'strike') hiss(500, 1800, 0.16, 0.18);
  else if (e.t === 'shot') hiss(e.how === 'tongue' ? 300 : 2400, 900, 0.2, 0.2);
  else if (e.t === 'hurt') {
    if (e.how === 'poison') tone(260, 420, 0.14, 0.12);
    else if (e.how === 'fire') hiss(1600, 600, 0.22, 0.2);
    else {
      tone(170 - e.n * 6, 48, 0.2, 0.5);
      hiss(1400, 300, 0.09, 0.3);
    }
  } else if (e.t === 'note' && e.text === 'Shell') tone(1900, 1500, 0.18, 0.12, 'triangle');
  else if (e.t === 'burst') {
    if (e.how === 'gas') hiss(3200, 700, 0.8, 0.3);
    else if (e.how === 'dirt') hiss(260, 90, 0.4, 0.7, 'lowpass');
    else {
      hiss(900, 120, 0.5, 0.6, 'lowpass');
      tone(110, 36, 0.4, 0.5);
    }
  } else if (e.t === 'tell' && e.hexes.length) tone(330, 300, 0.22, 0.09, 'triangle');
  else if (e.t === 'dead') {
    tone(620, 150, 0.5, 0.16, 'triangle');
    tone(930, 230, 0.6, 0.08, 'triangle');
  }
}
