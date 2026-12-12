/**
 * Estabiliza la secuencia de lecturas del detector antes de mostrarla.
 *
 * Problemas que resuelve (ver README, "Los puntos donde se tropieza"):
 *  - Saltos de octava aislados: un filtro de mediana sobre las últimas
 *    lecturas descarta un 220 Hz suelto entre varios 110 Hz.
 *  - Ataque de la nota: los primeros ms de una cuerda pulsada son caóticos,
 *    así que se ignoran.
 *  - Parpadeo: si la señal se pierde un instante, se mantiene la última
 *    lectura un momento en vez de volver a "—" de inmediato.
 */

export interface StabilizerOptions {
  /** Cuántas lecturas recientes entran en la mediana. Más = más estable y más lento. */
  windowSize?: number;
  /** Tiempo a ignorar desde que aparece la señal, en ms. */
  attackMs?: number;
  /** Tiempo que se mantiene la última lectura tras perder la señal, en ms. */
  holdMs?: number;
  /**
   * Si una lectura nueva se aleja más que esto (en cents) de la mediana
   * durante varias lecturas seguidas, se asume cambio de nota y se reinicia
   * el historial para responder rápido.
   */
  noteChangeCents?: number;
}

export interface StableReading {
  frequency: number;
  /** true si es una lectura retenida (la señal se perdió hace poco). */
  held: boolean;
}

const DEFAULTS: Required<StabilizerOptions> = {
  windowSize: 7,
  attackMs: 80,
  holdMs: 400,
  noteChangeCents: 80,
};

export function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

export class PitchStabilizer {
  private opts: Required<StabilizerOptions>;
  private history: number[] = [];
  /** Lecturas consecutivas lejos de la mediana actual. */
  private outliers: number[] = [];
  private signalStart: number | null = null;
  private lastSignal = -Infinity;
  private last: number | null = null;

  constructor(options: StabilizerOptions = {}) {
    this.opts = { ...DEFAULTS, ...options };
  }

  setOptions(options: StabilizerOptions): void {
    this.opts = { ...this.opts, ...options };
    this.history = this.history.slice(-this.opts.windowSize);
  }

  reset(): void {
    this.history = [];
    this.outliers = [];
    this.signalStart = null;
    this.lastSignal = -Infinity;
    this.last = null;
  }

  /**
   * Agrega la lectura del frame actual (`null` si no hubo señal clara) y
   * devuelve la frecuencia estable a mostrar, o null.
   */
  push(frequency: number | null, now: number): StableReading | null {
    const { windowSize, attackMs, holdMs, noteChangeCents } = this.opts;

    if (frequency === null) {
      this.signalStart = null;
      this.history = [];
      this.outliers = [];
      if (this.last !== null && now - this.lastSignal <= holdMs) {
        return { frequency: this.last, held: true };
      }
      this.last = null;
      return null;
    }

    if (this.signalStart === null) this.signalStart = now;
    this.lastSignal = now;

    // Durante el ataque no confiamos en la lectura; seguimos mostrando la anterior si la hay.
    if (now - this.signalStart < attackMs) {
      return this.last !== null ? { frequency: this.last, held: true } : null;
    }

    const current = this.history.length > 0 ? median(this.history) : null;
    if (current !== null && Math.abs(cents(frequency, current)) > noteChangeCents) {
      // Puede ser un salto de octava suelto o un cambio de nota real.
      // Si se repite en la mitad de la ventana, es una nota nueva.
      this.outliers.push(frequency);
      if (this.outliers.length >= Math.ceil(windowSize / 2)) {
        this.history = this.outliers;
        this.outliers = [];
      }
    } else {
      this.outliers = [];
      this.history.push(frequency);
      if (this.history.length > windowSize) this.history.shift();
    }

    this.last = median(this.history);
    return { frequency: this.last, held: false };
  }
}

/** Niveles de suavizado que se ofrecen en la interfaz. */
export const SMOOTHING_LEVELS = {
  fast: { label: 'Rápido', windowSize: 3 },
  normal: { label: 'Normal', windowSize: 7 },
  stable: { label: 'Estable', windowSize: 15 },
} as const;

export type SmoothingLevel = keyof typeof SMOOTHING_LEVELS;
