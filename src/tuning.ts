/**
 * Lógica del medidor, sin DOM, para poder testearla.
 */

/** Rango que muestra el medidor, en cents a cada lado. */
export const CENTS_RANGE = 50;
/** Ángulo máximo de la aguja, en grados, a cada lado del centro. */
export const MAX_ANGLE = 60;
/** Dentro de este margen la nota se considera afinada. */
export const IN_TUNE_CENTS = 5;
/** Hasta este margen la desviación es leve (amarillo); más allá, roja. */
export const CLOSE_CENTS = 15;

export type TuningLevel = 'in-tune' | 'close' | 'off';

export interface TuningState {
  level: TuningLevel;
  /** Indicación para el músico. */
  hint: string;
}

/** Convierte cents a ángulo de la aguja, limitado al borde del medidor. */
export function centsToAngle(cents: number): number {
  const clamped = Math.max(-CENTS_RANGE, Math.min(CENTS_RANGE, cents));
  return (clamped / CENTS_RANGE) * MAX_ANGLE;
}

export function tuningState(cents: number): TuningState {
  const abs = Math.abs(cents);
  if (abs <= IN_TUNE_CENTS) return { level: 'in-tune', hint: 'Afinado' };
  const level: TuningLevel = abs <= CLOSE_CENTS ? 'close' : 'off';
  // Cents negativos = la nota está baja (bemol): hay que tensar / subir.
  return { level, hint: cents < 0 ? 'Bajo: sube' : 'Alto: baja' };
}

/**
 * Suavizado exponencial para animar la aguja, independiente de los FPS.
 * `timeConstant` es el tiempo (ms) en que recorre ~63 % de la distancia.
 */
export function easeToward(current: number, target: number, dtMs: number, timeConstant = 60): number {
  if (dtMs <= 0) return current;
  const alpha = 1 - Math.exp(-dtMs / timeConstant);
  return current + (target - current) * alpha;
}
