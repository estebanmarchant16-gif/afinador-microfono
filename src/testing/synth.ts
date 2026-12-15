/**
 * Síntesis de acordes de guitarra para los tests (no se incluye en la app).
 */
export const SR = 48000;
export const N = 16384;

/** Generador pseudoaleatorio con semilla, para que los tests sean reproducibles. */
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/**
 * Sintetiza un acorde de guitarra: cada cuerda es una suma de armónicos con
 * amplitud ~1/n, modulada por el punto donde se pulsa la cuerda (como en una
 * cuerda real, algunos armónicos casi desaparecen), con fase y volumen al azar.
 */
export function synthGuitar(midiNotes: readonly number[], seed = 1, noise = 0.002): Float32Array {
  const rand = rng(seed);
  const out = new Float32Array(N);
  for (const midi of midiNotes) {
    const f0 = 440 * 2 ** ((midi - 69) / 12);
    const volume = 0.6 + 0.4 * rand();
    const pluck = 0.12 + 0.15 * rand();
    for (let h = 1; h <= 12; h++) {
      const f = f0 * h;
      if (f > SR / 2) break;
      const amp = (volume * Math.abs(Math.sin(Math.PI * h * pluck))) / h;
      const phase = 2 * Math.PI * rand();
      for (let i = 0; i < N; i++) out[i]! += amp * Math.sin((2 * Math.PI * f * i) / SR + phase);
    }
  }
  for (let i = 0; i < N; i++) out[i]! = out[i]! * 0.1 + noise * (2 * rand() - 1);
  return out;
}

