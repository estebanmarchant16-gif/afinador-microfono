/**
 * Detección de frecuencia fundamental por autocorrelación.
 *
 * Idea: una señal periódica se parece a sí misma desplazada un período.
 * Comparamos el buffer consigo mismo para cada desplazamiento (lag) y
 * buscamos el lag donde más se parece. Frecuencia = sampleRate / lag.
 *
 * Por qué no FFT sola: su resolución es sampleRate / N (≈ 21 Hz con 2048
 * muestras a 44.1 kHz), mientras que entre dos notas graves hay unos 5 Hz.
 */

export interface PitchOptions {
  /** Frecuencia mínima a buscar, en Hz. */
  minFrequency?: number;
  /** Frecuencia máxima a buscar, en Hz. */
  maxFrequency?: number;
  /** Bajo este RMS se considera silencio y no se reporta frecuencia. */
  rmsThreshold?: number;
  /**
   * Un pico se acepta si su correlación llega a esta fracción del máximo.
   * Tomamos el primero que la cumpla (el lag más corto) para no confundir
   * la fundamental con una subarmónica (errores de octava hacia abajo).
   */
  peakThreshold?: number;
  /** Correlación normalizada mínima para confiar en el resultado (0 a 1). */
  minClarity?: number;
}

export interface PitchResult {
  /** Frecuencia fundamental estimada, en Hz. */
  frequency: number;
  /** Qué tan periódica es la señal en ese lag (0 a 1). */
  clarity: number;
}

const DEFAULTS: Required<PitchOptions> = {
  minFrequency: 40,
  maxFrequency: 1400,
  rmsThreshold: 0.01,
  peakThreshold: 0.9,
  minClarity: 0.8,
};

export function rms(buffer: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const v = buffer[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / buffer.length);
}

/**
 * Estima la frecuencia fundamental del buffer, o `null` si no hay una
 * señal periódica clara (silencio, ruido, o fuera del rango).
 */
export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  options: PitchOptions = {},
): PitchResult | null {
  const opts = { ...DEFAULTS, ...options };
  const n = buffer.length;

  if (rms(buffer) < opts.rmsThreshold) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / opts.maxFrequency));
  // Necesitamos al menos un período completo dentro de la ventana comparada.
  const maxLag = Math.min(Math.ceil(sampleRate / opts.minFrequency), Math.floor(n / 2));
  if (minLag >= maxLag) return null;

  // Ventana fija: cada lag compara la misma cantidad de muestras.
  const window = n - maxLag;

  // Correlación normalizada (entre -1 y 1) para cada lag, desde minLag - 1
  // hasta maxLag para poder interpolar.
  const first = minLag - 1;
  const corr = new Float32Array(maxLag - first + 1);
  let energyA = 0;
  for (let i = 0; i < window; i++) energyA += buffer[i]! * buffer[i]!;

  for (let lag = first; lag <= maxLag; lag++) {
    let dot = 0;
    let energyB = 0;
    for (let i = 0; i < window; i++) {
      const b = buffer[i + lag]!;
      dot += buffer[i]! * b;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    corr[lag - first] = denom > 0 ? dot / denom : 0;
  }
  const at = (lag: number): number => corr[lag - first] ?? 0;

  // Máximos locales dentro del rango de búsqueda.
  const peaks: number[] = [];
  let best = -Infinity;
  // El borde (maxLag) no cuenta: ahí no sabemos si la correlación seguía subiendo,
  // y aceptarlo daría una frecuencia falsa para notas bajo el rango.
  for (let lag = minLag; lag < maxLag; lag++) {
    const c = at(lag);
    if (c > 0 && c >= at(lag - 1) && c > at(lag + 1)) {
      peaks.push(lag);
      if (c > best) best = c;
    }
  }
  if (peaks.length === 0 || best < opts.minClarity) return null;

  // Primer pico "suficientemente bueno": evita elegir 2, 3... períodos.
  const lag = peaks.find((p) => at(p) >= best * opts.peakThreshold) ?? peaks[0]!;

  // Interpolación parabólica entre lag-1, lag y lag+1 para precisión sub-muestra.
  const y0 = at(lag - 1);
  const y1 = at(lag);
  const y2 = at(lag + 1);
  const curvature = y0 - 2 * y1 + y2;
  const shift = curvature !== 0 ? (0.5 * (y0 - y2)) / curvature : 0;
  const refinedLag = lag + Math.max(-1, Math.min(1, shift));

  return { frequency: sampleRate / refinedLag, clarity: y1 };
}
