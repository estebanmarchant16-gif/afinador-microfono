/**
 * Reconocimiento de punteo: de una nota detectada a una posición en el
 * mástil (cuerda y traste).
 *
 * El problema: en guitarra la misma altura existe en varias posiciones.
 * Un Mi4 es la 1.ª cuerda al aire, la 2.ª en el traste 5, la 3.ª en el 9 y
 * la 4.ª en el 14. El micrófono solo oye la altura, así que la regla es
 * simple y predecible: se marca la posición de traste más bajo dentro de la
 * zona del mástil que elige quien toca (por defecto, trastes 0 a 5).
 */
import type { FretboardInstrument } from './library/fretboard';

export interface FretPosition {
  /** Índice de cuerda en la afinación: 0 = la más grave. */
  string: number;
  fret: number;
}

/** Número de cuerda como lo dicen los guitarristas: 1 = la más aguda. */
export function stringNumber(instrument: FretboardInstrument, string: number): number {
  return instrument.tuning.length - string;
}

/** Todas las posiciones donde suena una nota MIDI, de la cuerda más aguda a la más grave. */
export function positionsFor(instrument: FretboardInstrument, midi: number): FretPosition[] {
  const positions: FretPosition[] = [];
  for (let string = instrument.tuning.length - 1; string >= 0; string--) {
    const fret = midi - instrument.tuning[string]!;
    if (fret >= 0 && fret <= instrument.frets) positions.push({ string, fret });
  }
  return positions;
}

/** Zona del mástil donde estás tocando. */
export type FretZone = 'low' | 'mid' | 'high';

export const FRET_ZONES: Record<FretZone, { label: string; from: number; to: number }> = {
  low: { label: 'Trastes 0–5', from: 0, to: 5 },
  mid: { label: 'Trastes 5–9', from: 5, to: 9 },
  high: { label: 'Trastes 9–12', from: 9, to: 12 },
};

/** Cuántos trastes queda una posición fuera de la zona (0 si está dentro). */
function distanceToZone(fret: number, zone: FretZone): number {
  const { from, to } = FRET_ZONES[zone];
  return fret < from ? from - fret : fret > to ? fret - to : 0;
}

/**
 * Posición para una nota dentro de la zona elegida. Si la nota existe varias
 * veces en la zona, gana el traste más bajo (el más cercano a la cejuela).
 * Si no existe en la zona, la posición más cercana a ella.
 */
export function choosePosition(
  instrument: FretboardInstrument,
  midi: number,
  zone: FretZone = 'low',
): FretPosition | null {
  const options = positionsFor(instrument, midi);
  if (options.length === 0) return null;
  return options.reduce((best, p) => {
    const d = distanceToZone(p.fret, zone) - distanceToZone(best.fret, zone);
    return d < 0 || (d === 0 && p.fret < best.fret) ? p : best;
  });
}
