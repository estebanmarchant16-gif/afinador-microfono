/**
 * Conversión de frecuencia a nota musical (afinación temperada de 12 notas).
 *
 * Partiendo de La4 = 440 Hz, la distancia en semitonos es
 *   n = 12 · log2(f / 440)
 * y la desviación respecto a la nota más cercana, en cents, es
 *   cents = 1200 · log2(f / f_nota)
 * Un semitono son 100 cents, así que cents siempre queda entre -50 y +50.
 */

/** Nombres en notación latina, empezando por Do (el índice 0 de cada octava). */
export const NOTE_NAMES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'] as const;
/** Los mismos nombres en notación anglosajona (C, D, E...). */
export const NOTE_NAMES_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** Número MIDI de La4. Do4 (Do central) es el 60. */
const A4_MIDI = 69;

export interface Note {
  /** Nombre en notación latina, p. ej. "La" o "Fa#". */
  name: string;
  /** Nombre en notación anglosajona, p. ej. "A" o "F#". */
  nameEn: string;
  /** Octava científica: La4 = 440 Hz, Do4 = Do central. */
  octave: number;
  /** Número MIDI de la nota más cercana. */
  midi: number;
  /** Frecuencia exacta de esa nota, en Hz. */
  targetFrequency: number;
  /** Desviación de la frecuencia medida, en cents (-50 a +50). Positivo = alto. */
  cents: number;
}

/** Semitonos (con decimales) de distancia a La4. */
export function semitonesFromA4(frequency: number, a4 = 440): number {
  return 12 * Math.log2(frequency / a4);
}

/** Frecuencia exacta de una nota MIDI. */
export function midiToFrequency(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - A4_MIDI) / 12);
}

/** Cents entre dos frecuencias. */
export function centsBetween(frequency: number, reference: number): number {
  return 1200 * Math.log2(frequency / reference);
}

/**
 * Nota más cercana a una frecuencia y su desviación en cents.
 * Devuelve null para frecuencias no positivas o no finitas.
 */
export function frequencyToNote(frequency: number, a4 = 440): Note | null {
  if (!Number.isFinite(frequency) || frequency <= 0) return null;

  const midi = A4_MIDI + Math.round(semitonesFromA4(frequency, a4));
  // Módulo que también funciona con números negativos (notas bajo el MIDI 0).
  const index = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const targetFrequency = midiToFrequency(midi, a4);

  return {
    name: NOTE_NAMES[index]!,
    nameEn: NOTE_NAMES_EN[index]!,
    octave,
    midi,
    targetFrequency,
    cents: centsBetween(frequency, targetFrequency),
  };
}

/** Formatea cents con signo, p. ej. "+3", "-12" o "0". */
export function formatCents(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded === 0) return '0';
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}
