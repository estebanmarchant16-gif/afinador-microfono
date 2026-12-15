/**
 * FFT radix-2 mínima y ventana de Blackman.
 *
 * En el navegador la FFT la hace el AnalyserNode (con ventana de Blackman).
 * Esta implementación reproduce ese cálculo para los tests y para poder
 * analizar audio fuera de Web Audio.
 */

/** Ventana de Blackman, la misma que usa AnalyserNode. */
export function blackman(n: number): Float32Array {
  const w = new Float32Array(n);
  const a0 = 0.42;
  const a1 = 0.5;
  const a2 = 0.08;
  for (let i = 0; i < n; i++) {
    w[i] = a0 - a1 * Math.cos((2 * Math.PI * i) / n) + a2 * Math.cos((4 * Math.PI * i) / n);
  }
  return w;
}

/**
 * Magnitud del espectro (n/2 bins) de una señal real con ventana de Blackman,
 * normalizada como AnalyserNode (dividida por n) y en escala lineal.
 * `samples.length` debe ser potencia de 2.
 */
export function magnitudeSpectrum(samples: Float32Array): Float32Array {
  const n = samples.length;
  if (n & (n - 1)) throw new Error('El tamaño debe ser potencia de 2');

  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const w = blackman(n);
  for (let i = 0; i < n; i++) re[i] = samples[i]! * w[i]!;

  // Reordenamiento por inversión de bits.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
    }
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const cos = Math.cos(step * k);
        const sin = Math.sin(step * k);
        const a = start + k;
        const b = a + half;
        const tr = re[b]! * cos - im[b]! * sin;
        const ti = re[b]! * sin + im[b]! * cos;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
      }
    }
  }

  const out = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) out[k] = Math.hypot(re[k]!, im[k]!) / n;
  return out;
}
