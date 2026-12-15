/**
 * Reproduce una digitación como un rasgueo: cada cuerda entra unos ms
 * después de la anterior y se apaga de a poco, como una cuerda pulsada.
 */
import { midiToFrequency } from '../notes';

let context: AudioContext | null = null;

export async function strum(midiNotes: readonly number[], duration = 1.8): Promise<void> {
  context ??= new AudioContext();
  if (context.state === 'suspended') await context.resume();
  const ctx = context;
  const start = ctx.currentTime + 0.02;

  const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2500 });
  const master = new GainNode(ctx, { gain: 0.18 / Math.sqrt(midiNotes.length) });
  filter.connect(master).connect(ctx.destination);

  midiNotes.forEach((midi, i) => {
    const t = start + i * 0.035;
    const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: midiToFrequency(midi) });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(env).connect(filter);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  });
}
