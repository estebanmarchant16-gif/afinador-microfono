/**
 * Cromagrama: cuánta energía hay en cada una de las 12 clases de nota
 * (Do, Do#, Re, ... Si), sin importar la octava.
 *
 * Por qué no autocorrelación: esa técnica busca UN período, y un acorde son
 * varias notas sonando a la vez. En el espectro, en cambio, cada nota deja
 * sus propios picos.
 *
 * Pasos:
 *  1. Se buscan los picos del espectro (máximos locales sobre un umbral).
 *  2. Cada pico se refina con interpolación parabólica para conocer su
 *     frecuencia con más precisión que la resolución de la FFT.
 *  3. Los picos que son armónicos de un pico más grave (2x, 3x, 4x...) pesan
 *     menos: el 3.er armónico de un Do suena como un Sol, y el 5.º como un Mi,
 *     notas que no necesariamente se están tocando.
 *  4. La magnitud de cada pico se suma a su clase de nota.
 */

export interface ChromaOptions {
  minFrequency?: number;
  maxFrequency?: number;
  /** Picos más débiles que esta fracción del pico máximo se ignoran. */
  peakThreshold?: number;
  /** Peso que conserva un pico identificado como armónico de otro (0 a 1). */
  harmonicWeight?: number;
  /** Tolerancia para decidir que un pico es armónico, en cents. */
  harmonicToleranceCents?: number;
}

export interface Peak {
  frequency: number;
  magnitude: number;
}

const DEFAULTS: Required<ChromaOptions> = {
  minFrequency: 65,
  maxFrequency: 2000,
  peakThreshold: 0.05,
  harmonicWeight: 0.25,
  harmonicToleranceCents: 25,
};

/** Clase de nota (0 = Do ... 11 = Si) de una frecuencia, con La4 = 440 Hz. */
export function pitchClass(frequency: number): number {
  const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  return ((midi % 12) + 12) % 12;
}

/** Convierte la salida en dB de AnalyserNode.getFloatFrequencyData a magnitud lineal. */
export function dbToMagnitude(db: Float32Array, out = new Float32Array(db.length)): Float32Array {
  for (let i = 0; i < db.length; i++) {
    const v = db[i]!;
    out[i] = Number.isFinite(v) ? 10 ** (v / 20) : 0;
  }
  return out;
}

/** Picos del espectro dentro del rango, con frecuencia refinada. */
export function findPeaks(magnitudes: Float32Array, sampleRate: number, fftSize: number, options: ChromaOptions = {}): Peak[] {
  const opts = { ...DEFAULTS, ...options };
  const binHz = sampleRate / fftSize;
  const first = Math.max(1, Math.floor(opts.minFrequency / binHz));
  const last = Math.min(magnitudes.length - 2, Math.ceil(opts.maxFrequency / binHz));

  let max = 0;
  for (let k = first; k <= last; k++) max = Math.max(max, magnitudes[k]!);
  if (max === 0) return [];
  const threshold = max * opts.peakThreshold;

  const peaks: Peak[] = [];
  for (let k = first; k <= last; k++) {
    const m = magnitudes[k]!;
    if (m < threshold || m < magnitudes[k - 1]! || m <= magnitudes[k + 1]!) continue;
    // Interpolación parabólica sobre el logaritmo: más exacta para ventanas suaves.
    const a = Math.log(magnitudes[k - 1]! + 1e-12);
    const b = Math.log(m + 1e-12);
    const c = Math.log(magnitudes[k + 1]! + 1e-12);
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    peaks.push({ frequency: (k + shift) * binHz, magnitude: m });
  }
  return peaks;
}

export interface SpectrumAnalysis {
  /** Cromagrama normalizado: la clase más fuerte vale 1. */
  chroma: number[];
  /**
   * Clase de nota del bajo: el pico más grave con energía suficiente.
   * Sirve para desempatar acordes con las mismas notas (Dosus4 y Fasus2
   * son Do, Fa y Sol; lo que los distingue es qué nota va abajo).
   */
  bass: number;
}

/** Cromagrama y bajo, o null si no hay picos en el rango. */
export function analyzeSpectrum(
  magnitudes: Float32Array,
  sampleRate: number,
  fftSize: number,
  options: ChromaOptions = {},
): SpectrumAnalysis | null {
  const opts = { ...DEFAULTS, ...options };
  const peaks = findPeaks(magnitudes, sampleRate, fftSize, opts);
  if (peaks.length === 0) return null;

  const chroma = new Array<number>(12).fill(0);
  const strongest = Math.max(...peaks.map((p) => p.magnitude));
  let bass: number | null = null;

  for (let i = 0; i < peaks.length; i++) {
    const peak = peaks[i]!;
    let weight = 1;
    // ¿Es múltiplo entero de algún pico más grave y al menos la mitad de fuerte?
    for (let j = 0; j < i; j++) {
      const lower = peaks[j]!;
      const ratio = peak.frequency / lower.frequency;
      const n = Math.round(ratio);
      if (n < 2 || n > 8) continue;
      const offCents = Math.abs(1200 * Math.log2(ratio / n));
      if (offCents <= opts.harmonicToleranceCents && lower.magnitude >= peak.magnitude * 0.5) {
        weight = opts.harmonicWeight;
        break;
      }
    }
    const pc = pitchClass(peak.frequency);
    chroma[pc]! += peak.magnitude * weight;
    // Los picos vienen ordenados de grave a agudo: el primero fuerte y no armónico es el bajo.
    if (bass === null && weight === 1 && peak.magnitude >= strongest * 0.15) bass = pc;
  }

  const max = Math.max(...chroma);
  if (max <= 0) return null;
  return { chroma: chroma.map((v) => v / max), bass: bass ?? pitchClass(peaks[0]!.frequency) };
}

/** Solo el cromagrama (ver analyzeSpectrum). */
export function chromagram(magnitudes: Float32Array, sampleRate: number, fftSize: number, options: ChromaOptions = {}): number[] | null {
  return analyzeSpectrum(magnitudes, sampleRate, fftSize, options)?.chroma ?? null;
}
