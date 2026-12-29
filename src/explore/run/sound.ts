// From the combos sandbox (PR 83).
// Short plucked notes that climb with the chain. Made in the browser, so there are no sound files.

let audio: AudioContext | null = null;
let on = true;
export const soundOn = () => on;
export const setSound = (to: boolean) => (on = to);

const SCALE = [0, 2, 4, 7, 9];
function note(step: number, volume: number, length: number, type: OscillatorType = 'triangle') {
  if (!on) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const t = audio.currentTime;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = type;
    tone.frequency.value = 196 * 2 ** ((SCALE[step % 5]! + 12 * Math.floor(step / 5)) / 12);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    tone.connect(gain).connect(audio.destination);
    tone.start(t);
    tone.stop(t + length);
  } catch {
    on = false;
  }
}
let lastPluck = 0;
/** One link of a chain. The note climbs with the size of the total. */
export function pluck(total: number) {
  const now = performance.now();
  if (now - lastPluck < 45) return;
  lastPluck = now;
  note(Math.min(17, Math.round(Math.log10(Math.max(1, total)) * 2.2)), 0.06, 0.16);
}
/** The end of a chain: a chord, bigger when it went far past what was needed. */
export function chord(times: number) {
  const size = times >= 10 ? 4 : times >= 1 ? 3 : 1;
  for (let i = 0; i < size; i++) note([5, 7, 9, 12][i]!, 0.07, 0.9, 'sine');
}
