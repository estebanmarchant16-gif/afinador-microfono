import { describe, expect, it } from 'vitest';
import { analyzeSpectrum } from '../chroma';
import { ALL_CHORDS, detectChord } from '../chords';
import { magnitudeSpectrum } from '../fft';
import { N, SR, synthGuitar } from '../testing/synth';
import { highestFret, lowestFret, parseFrets, shapeNotes } from './fretboard';
import { GUITAR, GUITAR_SHAPES } from './guitar';

describe('parseFrets', () => {
  it('notación compacta', () => expect(parseFrets('x32010')).toEqual([null, 3, 2, 0, 1, 0]));
  it('trastes de dos cifras', () => expect(parseFrets('10 12 12 11 10 10')).toEqual([10, 12, 12, 11, 10, 10]));
});

describe('biblioteca de guitarra', () => {
  it('todos los acordes tienen al menos dos digitaciones', () => {
    for (const chord of ALL_CHORDS) {
      expect(GUITAR_SHAPES.get(chord.name)?.length ?? 0, chord.name).toBeGreaterThanOrEqual(2);
    }
  });

  it('cada digitación suena exactamente las notas de su acorde', () => {
    for (const chord of ALL_CHORDS) {
      for (const shape of GUITAR_SHAPES.get(chord.name)!) {
        const classes = new Set(shapeNotes(GUITAR, shape).map((m) => m % 12));
        const where = `${chord.name} ${shape.frets.map((f) => f ?? 'x').join(' ')}`;
        // Ninguna nota ajena al acorde…
        for (const pc of classes) expect(chord.pitchClasses, where).toContain(pc);
        // …y todas las del acorde presentes, salvo la quinta en tétradas (es habitual omitirla).
        const fifth = (chord.root + 7) % 12;
        for (const pc of chord.pitchClasses) {
          if (pc === fifth && chord.pitchClasses.length > 3) continue;
          expect(classes, where).toContain(pc);
        }
      }
    }
  });

  it('la nota más grave de cada digitación es la fundamental', () => {
    for (const chord of ALL_CHORDS) {
      for (const shape of GUITAR_SHAPES.get(chord.name)!) {
        expect(Math.min(...shapeNotes(GUITAR, shape)) % 12, `${chord.name} ${shape.label}`).toBe(chord.root);
      }
    }
  });

  it('las digitaciones caben en la mano y en el mástil', () => {
    for (const shapes of GUITAR_SHAPES.values()) {
      for (const shape of shapes) {
        expect(shape.frets).toHaveLength(6);
        expect(shape.fingers).toHaveLength(6);
        expect(highestFret(shape)).toBeLessThanOrEqual(GUITAR.frets);
        const low = lowestFret(shape);
        if (low > 0) expect(highestFret(shape) - low).toBeLessThanOrEqual(4);
        // Toda cuerda pisada tiene dedo y toda cuerda al aire o muda no.
        shape.frets.forEach((f, i) => {
          if (f !== null && f > 0) expect(shape.fingers[i], `${shape.chord} cuerda ${i}`).toBeGreaterThan(0);
          else expect(shape.fingers[i], `${shape.chord} cuerda ${i}`).toBe(0);
        });
      }
    }
  });

  it('los acordes abiertos van primero', () => {
    expect(GUITAR_SHAPES.get('Do')![0]!.label).toBe('abierto');
    expect(GUITAR_SHAPES.get('Misus2')![0]!.label).toBe('abierto (forma de Mi)');
    expect(GUITAR_SHAPES.get('Fa')![0]!.label).toMatch(/cejilla en traste 1/);
  });
});

describe('el detector reconoce las digitaciones de la biblioteca', () => {
  it('al menos el 90 % exacto, y nunca con la fundamental equivocada', () => {
    let hits = 0;
    let total = 0;
    const misses: string[] = [];
    for (const chord of ALL_CHORDS) {
      for (const shape of GUITAR_SHAPES.get(chord.name)!) {
        const audio = synthGuitar(shapeNotes(GUITAR, shape), total + 1);
        const got = detectChord(analyzeSpectrum(magnitudeSpectrum(audio), SR, N))?.chord;
        total++;
        if (got?.name === chord.name) hits++;
        else {
          misses.push(`${chord.name}→${got?.name ?? '—'}`);
          expect(got?.root, `${chord.name} ${shape.label}`).toBe(chord.root);
        }
      }
    }
    expect(hits / total, misses.join(', ')).toBeGreaterThanOrEqual(0.9);
  });
});
