/**
 * Presets por instrumento: qué rango de frecuencias buscar, qué tamaño de
 * buffer usar y qué cuerdas mostrar.
 *
 * Acotar el rango no es solo estético: menos lags que revisar significa
 * menos cálculo, y descartar frecuencias imposibles para el instrumento
 * evita lecturas falsas.
 */
import { midiToFrequency, NOTE_NAMES } from './notes';

export interface InstrumentString {
  /** Nombre corto, p. ej. "Mi2". */
  label: string;
  midi: number;
  frequency: number;
}

export interface Instrument {
  id: string;
  name: string;
  /** Rango de búsqueda del detector, en Hz. */
  minFrequency: number;
  maxFrequency: number;
  /** Tamaño del buffer: debe caber al menos dos períodos de la nota más grave. */
  fftSize: 2048 | 4096;
  /** Cuerdas al aire en afinación estándar, de la más grave a la más aguda. */
  strings: InstrumentString[];
}

function string(midi: number): InstrumentString {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12]!;
  return { label: `${name}${Math.floor(midi / 12) - 1}`, midi, frequency: midiToFrequency(midi) };
}

export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'chromatic', name: 'Cromático', minFrequency: 40, maxFrequency: 1400, fftSize: 4096, strings: [] },
  // Mi2 La2 Re3 Sol3 Si3 Mi4. Hasta 1400 Hz para trastes altos.
  { id: 'guitar', name: 'Guitarra', minFrequency: 70, maxFrequency: 1400, fftSize: 2048, strings: [40, 45, 50, 55, 59, 64].map(string) },
  // Mi1 La1 Re2 Sol2: el Mi grave (41 Hz) necesita el buffer de 4096.
  { id: 'bass', name: 'Bajo', minFrequency: 35, maxFrequency: 450, fftSize: 4096, strings: [28, 33, 38, 43].map(string) },
  // Sol4 Do4 Mi4 La4 (afinación re-entrante, el Sol va arriba).
  { id: 'ukulele', name: 'Ukelele', minFrequency: 220, maxFrequency: 1400, fftSize: 2048, strings: [67, 60, 64, 69].map(string) },
  // Sol3 Re4 La4 Mi5.
  { id: 'violin', name: 'Violín', minFrequency: 180, maxFrequency: 1400, fftSize: 2048, strings: [55, 62, 69, 76].map(string) },
];

export const DEFAULT_INSTRUMENT_ID = 'chromatic';

export function getInstrument(id: string | null | undefined): Instrument {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS.find((i) => i.id === DEFAULT_INSTRUMENT_ID)!;
}

/**
 * Cuerda más cercana a una frecuencia, si está a menos de un semitono y
 * medio (150 cents). Así no se resalta ninguna cuando tocas una nota que
 * no corresponde a una cuerda al aire.
 */
export function nearestString(instrument: Instrument, frequency: number, maxCents = 150): InstrumentString | null {
  let best: InstrumentString | null = null;
  let bestDistance = Infinity;
  for (const s of instrument.strings) {
    const distance = Math.abs(1200 * Math.log2(frequency / s.frequency));
    if (distance < bestDistance) {
      best = s;
      bestDistance = distance;
    }
  }
  return bestDistance <= maxCents ? best : null;
}

