/**
 * Modelo de un instrumento de trastes: afinación + digitaciones.
 *
 * La biblioteca no guarda "acordes de guitarra" sino digitaciones sobre un
 * instrumento con cierta afinación. Así, agregar ukelele (u otra afinación
 * de guitarra) es sumar un `FretboardInstrument` y sus digitaciones; el
 * diagrama, la validación y la reproducción funcionan igual.
 */

export interface FretboardInstrument {
  id: string;
  name: string;
  /** Notas MIDI de las cuerdas al aire, de la más grave (izquierda en el diagrama) a la más aguda. */
  tuning: readonly number[];
  /** Último traste utilizable. */
  frets: number;
}

/** Cuerda sin tocar. */
export const MUTED = null;

export interface Barre {
  fret: number;
  /** Índices de cuerda (0 = la más grave) que cubre la cejilla, ambos incluidos. */
  from: number;
  to: number;
}

export interface ChordShape {
  /** Nombre del acorde en notación latina, como en `chords.ts` ("Lam", "Sol7"). */
  chord: string;
  /** Traste por cuerda: 0 = al aire, null = no se toca. */
  frets: ReadonlyArray<number | null>;
  /** Dedo por cuerda: 1 índice … 4 meñique, 0 = sin dedo. */
  fingers: readonly number[];
  barre?: Barre;
  /** Origen de la digitación, para mostrarlo: "abierto", "cejilla (forma de Mi)"… */
  label: string;
}

/** Notas MIDI que suenan con una digitación, de grave a agudo. */
export function shapeNotes(instrument: FretboardInstrument, shape: ChordShape): number[] {
  const notes: number[] = [];
  shape.frets.forEach((fret, string) => {
    if (fret !== null) notes.push(instrument.tuning[string]! + fret);
  });
  return notes;
}

/** Traste más bajo pisado (ignora cuerdas al aire), o 0 si todas van al aire. */
export function lowestFret(shape: ChordShape): number {
  const pressed = shape.frets.filter((f): f is number => f !== null && f > 0);
  return pressed.length ? Math.min(...pressed) : 0;
}

/** Traste más alto pisado. */
export function highestFret(shape: ChordShape): number {
  return Math.max(0, ...shape.frets.filter((f): f is number => f !== null));
}

/**
 * Parsea la notación habitual de una digitación: un carácter por cuerda,
 * "x" = no se toca. Para trastes de dos cifras, separa con espacios.
 *   parseFrets("x32010")       → [null, 3, 2, 0, 1, 0]
 *   parseFrets("10 12 12 11 10 10")
 */
export function parseFrets(text: string): Array<number | null> {
  const parts = text.includes(' ') ? text.trim().split(/\s+/) : [...text];
  return parts.map((p) => (p.toLowerCase() === 'x' ? MUTED : Number(p)));
}
