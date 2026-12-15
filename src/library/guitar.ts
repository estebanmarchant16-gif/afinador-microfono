/**
 * Digitaciones de guitarra en afinación estándar (Mi La Re Sol Si Mi).
 *
 * Dos fuentes:
 *  - Acordes abiertos clásicos, escritos a mano con sus dedos.
 *  - Formas móviles con cejilla (forma de Mi, raíz en la 6.ª cuerda, y forma
 *    de La, raíz en la 5.ª): una plantilla por tipo de acorde que se desplaza
 *    por el mástil para generar las 12 fundamentales.
 *
 * Los tests (`library.test.ts`) verifican que cada digitación suene
 * exactamente las notas de su acorde.
 */
import { ALL_CHORDS, CHORD_TYPES, makeChord, type Chord } from '../chords';
import { lowestFret, parseFrets, type ChordShape, type FretboardInstrument } from './fretboard';

export const GUITAR: FretboardInstrument = {
  id: 'guitar',
  name: 'Guitarra',
  tuning: [40, 45, 50, 55, 59, 64],
  frets: 15,
};

type OpenShape = [chord: string, frets: string, fingers: string];

/** Acordes abiertos: [acorde, trastes, dedos]. */
const OPEN_SHAPES: OpenShape[] = [
  // Mayores
  ['Do', 'x32010', '032010'],
  ['Re', 'xx0232', '000132'],
  ['Mi', '022100', '023100'],
  ['Sol', '320003', '210003'],
  ['La', 'x02220', '001230'],
  // Menores
  ['Rem', 'xx0231', '000231'],
  ['Mim', '022000', '023000'],
  ['Lam', 'x02210', '002310'],
  // Séptima
  ['Do7', 'x32310', '032410'],
  ['Re7', 'xx0212', '000213'],
  ['Mi7', '020100', '020100'],
  ['Sol7', '320001', '320001'],
  ['La7', 'x02020', '002030'],
  ['Si7', 'x21202', '021304'],
  // Séptima mayor
  ['Domaj7', 'x32000', '032000'],
  ['Remaj7', 'xx0222', '000123'],
  ['Mimaj7', '021100', '031200'],
  ['Famaj7', 'xx3210', '003210'],
  ['Solmaj7', '320002', '320001'],
  ['Lamaj7', 'x02120', '002130'],
  // Menor séptima
  ['Rem7', 'xx0211', '000211'],
  ['Mim7', '020000', '020000'],
  ['Lam7', 'x02010', '002010'],
  // Suspendidos
  ['Resus2', 'xx0230', '000130'],
  ['Lasus2', 'x02200', '001200'],
  ['Resus4', 'xx0233', '000134'],
  ['Misus4', '022200', '023400'],
  ['Lasus4', 'x02230', '001230'],
  // Disminuido
  ['Sidim', 'x2343x', '012430'],
];

/**
 * Plantillas móviles: trastes relativos a la fundamental (0 = traste de la
 * cejilla), null = cuerda sin tocar. `barre` indica qué cuerdas cubre la
 * cejilla en el traste de la fundamental.
 */
interface MovableTemplate {
  type: string;
  frets: ReadonlyArray<number | null>;
  fingers: readonly number[];
  barre?: [from: number, to: number];
}

/** Forma de Mi: fundamental en la 6.ª cuerda. */
const E_FORM: MovableTemplate[] = [
  { type: 'maj', frets: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: [0, 5] },
  { type: 'min', frets: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: [0, 5] },
  { type: '7', frets: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: [0, 5] },
  { type: 'maj7', frets: [0, null, 1, 1, 0, null], fingers: [1, 0, 3, 4, 2, 0] },
  { type: 'm7', frets: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: [0, 5] },
  { type: 'sus2', frets: [0, 2, 4, 4, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: [0, 5] },
  { type: 'sus4', frets: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: [0, 5] },
  { type: 'dim', frets: [0, 1, 2, 0, null, null], fingers: [1, 2, 3, 1, 0, 0] },
];

/** Forma de La: fundamental en la 5.ª cuerda. */
const A_FORM: MovableTemplate[] = [
  { type: 'maj', frets: [null, 0, 2, 2, 2, 0], fingers: [0, 1, 2, 3, 4, 1], barre: [1, 5] },
  { type: 'min', frets: [null, 0, 2, 2, 1, 0], fingers: [0, 1, 3, 4, 2, 1], barre: [1, 5] },
  { type: '7', frets: [null, 0, 2, 0, 2, 0], fingers: [0, 1, 3, 1, 4, 1], barre: [1, 5] },
  { type: 'maj7', frets: [null, 0, 2, 1, 2, 0], fingers: [0, 1, 3, 2, 4, 1], barre: [1, 5] },
  { type: 'm7', frets: [null, 0, 2, 0, 1, 0], fingers: [0, 1, 3, 1, 2, 1], barre: [1, 5] },
  { type: 'sus2', frets: [null, 0, 2, 2, 0, 0], fingers: [0, 1, 3, 4, 1, 1], barre: [1, 5] },
  { type: 'sus4', frets: [null, 0, 2, 2, 3, 0], fingers: [0, 1, 2, 3, 4, 1], barre: [1, 5] },
  { type: 'dim', frets: [null, 0, 1, 2, 1, null], fingers: [0, 1, 2, 4, 3, 0] },
];

function openShape([chord, frets, fingers]: OpenShape): ChordShape {
  return { chord, frets: parseFrets(frets), fingers: [...fingers].map(Number), label: 'abierto' };
}

/**
 * Coloca una plantilla móvil para una fundamental. `rootString` es la cuerda
 * que lleva la fundamental. Si cae en el traste 0, la cejilla desaparece:
 * esas cuerdas van al aire y los demás dedos bajan un número (la forma de
 * Mi en el traste 0 es el Mi abierto de siempre).
 */
function placeTemplate(t: MovableTemplate, chord: Chord, rootString: number, form: string): ChordShape {
  const open = GUITAR.tuning[rootString]! % 12;
  const fret = (((chord.root - open) % 12) + 12) % 12;
  const frets = t.frets.map((f) => (f === null ? null : f + fret));
  if (fret === 0) {
    return {
      chord: chord.name,
      frets,
      fingers: t.fingers.map((finger, i) => (frets[i] ? finger - 1 : 0)),
      label: `abierto (forma de ${form})`,
    };
  }
  return {
    chord: chord.name,
    frets,
    fingers: [...t.fingers],
    barre: t.barre ? { fret, from: t.barre[0], to: t.barre[1] } : undefined,
    label: `cejilla en traste ${fret} (forma de ${form})`,
  };
}

function buildLibrary(): Map<string, ChordShape[]> {
  const library = new Map<string, ChordShape[]>(ALL_CHORDS.map((c) => [c.name, []]));
  for (const shape of OPEN_SHAPES.map(openShape)) library.get(shape.chord)!.push(shape);

  for (const type of CHORD_TYPES) {
    const e = E_FORM.find((t) => t.type === type.id)!;
    const a = A_FORM.find((t) => t.type === type.id)!;
    for (let root = 0; root < 12; root++) {
      const chord = makeChord(root, type);
      library.get(chord.name)!.push(placeTemplate(e, chord, 0, 'Mi'), placeTemplate(a, chord, 1, 'La'));
    }
  }

  for (const [name, shapes] of library) {
    // Sin duplicados (la forma de Mi en traste 0 es el Mi abierto que ya está escrito a mano).
    const seen = new Set<string>();
    const unique = shapes.filter((shape) => {
      const key = shape.frets.join(',');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // Más cómodas primero: abiertos, luego por traste más bajo.
    unique.sort((x, y) => position(x) - position(y));
    library.set(name, unique);
  }
  return library;
}

function position(shape: ChordShape): number {
  return shape.label.startsWith('abierto') ? -1 : lowestFret(shape);
}

/** Digitaciones por nombre de acorde ("Lam" → [...]), de la más cómoda a la menos. */
export const GUITAR_SHAPES: ReadonlyMap<string, readonly ChordShape[]> = buildLibrary();
