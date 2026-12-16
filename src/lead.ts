/**
 * Reconocimiento de punteo: de una nota detectada a una posición en el
 * mástil (cuerda y traste).
 *
 * El problema: en guitarra la misma altura existe en varias posiciones.
 * Un Mi4 es la 1.ª cuerda al aire, la 2.ª en el traste 5, la 3.ª en el 9 y
 * la 4.ª en el 14. El micrófono solo oye la altura, así que mostramos todas
 * las posiciones posibles y elegimos una como la más probable:
 *
 *  - Al empezar, la de traste más bajo (primera posición, la más común).
 *  - Después, la que obliga a mover menos la mano: al puntear, la mano se
 *    queda en una zona del mástil (unos 4 trastes) y los dedos alcanzan las
 *    notas sin desplazarse.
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

/**
 * Dónde está la mano: el traste del dedo índice (la mano cubre unos 4
 * trastes desde ahí) y la última cuerda tocada.
 */
export interface HandState {
  fret: number;
  string: number;
}

/** Cuántos trastes alcanza la mano sin moverse, desde el índice. */
const HAND_SPAN = 3;

/**
 * Costo de tocar una posición con la mano donde está: cuántos trastes
 * tendría que moverse, más un poco por saltar de cuerda. Las cuerdas al aire
 * no se pisan, pero en la parte alta del mástil casi no se usan.
 */
function movementCost(next: FretPosition, hand: HandState | null): number {
  if (!hand) return next.fret;
  const stringJump = 0.3 * Math.abs(next.string - hand.string);
  if (next.fret === 0) return (hand.fret <= 4 ? 0.5 : 3.5) + stringJump;
  const low = hand.fret;
  const high = hand.fret + HAND_SPAN;
  const outside = next.fret < low ? low - next.fret : next.fret > high ? next.fret - high : 0;
  return outside + stringJump;
}

/** Posición más probable para una nota, según dónde está la mano (o null al empezar). */
export function choosePosition(
  instrument: FretboardInstrument,
  midi: number,
  hand: HandState | null,
): FretPosition | null {
  const options = positionsFor(instrument, midi);
  if (options.length === 0) return null;
  return options.reduce((best, p) => (movementCost(p, hand) < movementCost(best, hand) ? p : best));
}

export interface PlayedNote {
  midi: number;
  position: FretPosition;
}

/**
 * Sigue la secuencia de notas punteadas. Recibe la nota estable de cada
 * frame (o null) y agrega una nota al historial cuando empieza una nueva:
 * cambia la altura, o vuelve a sonar después de un silencio.
 */
export class LeadTracker {
  readonly history: PlayedNote[] = [];
  private readonly instrument: FretboardInstrument;
  private readonly maxHistory: number;
  private current: number | null = null;
  private lastPosition: FretPosition | null = null;

  constructor(instrument: FretboardInstrument, maxHistory = 16) {
    this.instrument = instrument;
    this.maxHistory = maxHistory;
  }

  reset(): void {
    this.history.length = 0;
    this.current = null;
    this.lastPosition = null;
  }

  /**
   * La mano se estima con las últimas notas pisadas: el índice está en el
   * traste más bajo de las últimas 3 (las cuerdas al aire no cuentan).
   */
  hand(): HandState | null {
    const pressed = this.history.slice(-3).filter((n) => n.position.fret > 0);
    const last = this.history.at(-1);
    if (!last) return null;
    const fret = pressed.length ? Math.min(...pressed.map((n) => n.position.fret)) : 1;
    // Si la última nota quedó fuera del alcance, la mano se movió hasta ella.
    const lastFret = last.position.fret;
    const anchored = lastFret > fret + HAND_SPAN ? lastFret - HAND_SPAN : fret;
    return { fret: anchored, string: last.position.string };
  }

  /** Devuelve la nota sonando ahora (con su posición) o null. */
  push(midi: number | null): PlayedNote | null {
    if (midi === null) {
      this.current = null;
      return null;
    }
    if (midi !== this.current) {
      this.current = midi;
      const position = choosePosition(this.instrument, midi, this.hand());
      if (!position) {
        this.lastPosition = null;
        return null;
      }
      this.lastPosition = position;
      this.history.push({ midi, position });
      if (this.history.length > this.maxHistory) this.history.shift();
    }
    return this.lastPosition ? { midi, position: this.lastPosition } : null;
  }
}

/**
 * Tablatura en texto de una secuencia de notas: una línea por cuerda, de la
 * más aguda (arriba) a la más grave, como se escribe normalmente.
 *
 *   e|---0-----
 *   B|-------5-
 */
export function toTab(instrument: FretboardInstrument, notes: readonly PlayedNote[], names: readonly string[]): string[] {
  const lines: string[] = [];
  for (let string = instrument.tuning.length - 1; string >= 0; string--) {
    let line = `${names[string]}|-`;
    for (const note of notes) {
      const cell = note.position.string === string ? String(note.position.fret) : '';
      line += cell.padEnd(2, '-') + '-';
    }
    lines.push(line);
  }
  return lines;
}
