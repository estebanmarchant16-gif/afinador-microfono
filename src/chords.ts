/**
 * Reconocimiento de acordes comparando un cromagrama contra plantillas.
 *
 * Cada tipo de acorde es un conjunto de intervalos desde la fundamental
 * (mayor = 0, 4, 7 semitonos). Para cada una de las 12 fundamentales y cada
 * tipo se arma una plantilla de 12 valores y se mide su parecido con el
 * cromagrama (similitud coseno). Gana la más parecida.
 */
import { NOTE_NAMES, NOTE_NAMES_EN } from './notes';

export interface ChordType {
  id: string;
  /** Sufijo en notación latina: "" (mayor), "m", "7"... */
  suffix: string;
  /** Sufijo en notación anglosajona. */
  suffixEn: string;
  /** Nombre largo en español. */
  quality: string;
  intervals: readonly number[];
}

export const CHORD_TYPES: readonly ChordType[] = [
  { id: 'maj', suffix: '', suffixEn: '', quality: 'mayor', intervals: [0, 4, 7] },
  { id: 'min', suffix: 'm', suffixEn: 'm', quality: 'menor', intervals: [0, 3, 7] },
  { id: '7', suffix: '7', suffixEn: '7', quality: 'séptima', intervals: [0, 4, 7, 10] },
  { id: 'maj7', suffix: 'maj7', suffixEn: 'maj7', quality: 'séptima mayor', intervals: [0, 4, 7, 11] },
  { id: 'm7', suffix: 'm7', suffixEn: 'm7', quality: 'menor séptima', intervals: [0, 3, 7, 10] },
  { id: 'sus2', suffix: 'sus2', suffixEn: 'sus2', quality: 'suspendido 2.ª', intervals: [0, 2, 7] },
  { id: 'sus4', suffix: 'sus4', suffixEn: 'sus4', quality: 'suspendido 4.ª', intervals: [0, 5, 7] },
  { id: 'dim', suffix: 'dim', suffixEn: 'dim', quality: 'disminuido', intervals: [0, 3, 6] },
];

export interface Chord {
  /** Clase de nota de la fundamental (0 = Do). */
  root: number;
  type: ChordType;
  /** "Rem", "Sol7"... */
  name: string;
  /** "Dm", "G7"... */
  nameEn: string;
  /** "Re menor". */
  fullName: string;
  /** Clases de nota que forman el acorde. */
  pitchClasses: number[];
}

export interface ChordMatch {
  chord: Chord;
  /** Similitud coseno con el cromagrama (0 a 1), más el ajuste por bajo y tétradas. */
  score: number;
}

export function makeChord(root: number, type: ChordType): Chord {
  const r = ((root % 12) + 12) % 12;
  return {
    root: r,
    type,
    name: `${NOTE_NAMES[r]}${type.suffix}`,
    nameEn: `${NOTE_NAMES_EN[r]}${type.suffixEn}`,
    fullName: `${NOTE_NAMES[r]} ${type.quality}`,
    pitchClasses: type.intervals.map((i) => (r + i) % 12),
  };
}

/** Todos los acordes posibles: 12 fundamentales x tipos. */
export const ALL_CHORDS: readonly Chord[] = CHORD_TYPES.flatMap((type) =>
  Array.from({ length: 12 }, (_, root) => makeChord(root, type)),
);

function cosine(chroma: readonly number[], pitchClasses: readonly number[]): number {
  let dot = 0;
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i]! * chroma[i]!;
  for (const pc of pitchClasses) dot += chroma[pc]!;
  return norm > 0 ? dot / (Math.sqrt(norm) * Math.sqrt(pitchClasses.length)) : 0;
}

/**
 * Los mejores candidatos, del más al menos parecido.
 *
 * Dos ajustes sobre la similitud coseno:
 *  - Una tétrada (7, maj7, m7) solo le gana a la tríada que contiene si la
 *    supera por `extensionMargin`; si no, un armónico suelto bastaría para
 *    convertir un Do en Domaj7.
 *  - Si se conoce el bajo, los acordes cuya fundamental es esa nota suman
 *    `bassBonus`. Desempata acordes con las mismas notas (Dosus4 / Fasus2).
 */
export function rankChords(chroma: readonly number[], bass: number | null = null, extensionMargin = 0.01, bassBonus = 0.04): ChordMatch[] {
  const matches = ALL_CHORDS.map((chord) => {
    let score = cosine(chroma, chord.pitchClasses);
    if (chord.pitchClasses.length > 3) score -= extensionMargin;
    if (bass !== null && chord.root === bass) score += bassBonus;
    return { chord, score };
  });
  return matches.sort((a, b) => b.score - a.score);
}

export function detectChord(analysis: { chroma: readonly number[]; bass: number | null } | null, minScore = 0.75): ChordMatch | null {
  if (!analysis) return null;
  const best = rankChords(analysis.chroma, analysis.bass)[0];
  return best && best.score >= minScore ? best : null;
}

/**
 * Votación sobre las últimas detecciones: muestra el acorde que más se
 * repite, y solo si aparece en al menos la mitad de la ventana. Evita que
 * el nombre parpadee entre candidatos parecidos mientras suena el acorde.
 */
export class ChordVote {
  private history: Array<string | null> = [];

  constructor(private readonly windowSize = 12) {}

  reset(): void {
    this.history = [];
  }

  /** Agrega la detección del frame (nombre del acorde o null) y devuelve el ganador. */
  push(name: string | null): string | null {
    this.history.push(name);
    if (this.history.length > this.windowSize) this.history.shift();

    const counts = new Map<string, number>();
    for (const n of this.history) if (n !== null) counts.set(n, (counts.get(n) ?? 0) + 1);

    // En caso de empate gana el más reciente: así un cambio de acorde se nota antes.
    let best: string | null = null;
    let bestCount = 0;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const n = this.history[i];
      if (n == null) continue;
      const c = counts.get(n)!;
      if (c > bestCount) {
        best = n;
        bestCount = c;
      }
    }
    return bestCount >= Math.ceil(this.windowSize / 2) ? best : null;
  }
}
