import type { ChordShape, FretboardInstrument } from './fretboard';
import { GUITAR, GUITAR_SHAPES } from './guitar';

export * from './fretboard';

export interface ChordLibrary {
  instrument: FretboardInstrument;
  shapes: ReadonlyMap<string, readonly ChordShape[]>;
}

/**
 * Bibliotecas disponibles. Para sumar un instrumento (p. ej. ukelele con
 * afinación Sol Do Mi La = [67, 60, 64, 69]) basta agregar aquí su
 * FretboardInstrument y sus digitaciones.
 */
export const LIBRARIES: readonly ChordLibrary[] = [{ instrument: GUITAR, shapes: GUITAR_SHAPES }];

export const DEFAULT_LIBRARY = LIBRARIES[0]!;
export { createChordDiagram } from './diagram';
