import { describe, expect, it } from 'vitest';
import { centsBetween, formatCents, frequencyToNote, midiToFrequency } from './notes';

describe('frequencyToNote con notas exactas', () => {
  const cases: Array<[number, string, string, number]> = [
    [440, 'La', 'A', 4],
    [261.63, 'Do', 'C', 4],
    // Cuerdas de guitarra al aire.
    [82.41, 'Mi', 'E', 2],
    [110, 'La', 'A', 2],
    [146.83, 'Re', 'D', 3],
    [196, 'Sol', 'G', 3],
    [246.94, 'Si', 'B', 3],
    [329.63, 'Mi', 'E', 4],
    // Mi grave del bajo y una nota aguda.
    [41.2, 'Mi', 'E', 1],
    [1318.51, 'Mi', 'E', 6],
    // Sostenidos y cambio de octava entre Si y Do.
    [277.18, 'Do#', 'C#', 4],
    [466.16, 'La#', 'A#', 4],
    [493.88, 'Si', 'B', 4],
    [523.25, 'Do', 'C', 5],
  ];

  for (const [freq, name, nameEn, octave] of cases) {
    it(`${freq} Hz es ${name}${octave}`, () => {
      const note = frequencyToNote(freq)!;
      expect(note.name).toBe(name);
      expect(note.nameEn).toBe(nameEn);
      expect(note.octave).toBe(octave);
      expect(Math.abs(note.cents)).toBeLessThan(1);
    });
  }
});

describe('cents de desviación', () => {
  it('La4 desafinado +10 cents', () => {
    const note = frequencyToNote(440 * 2 ** (10 / 1200))!;
    expect(note.name).toBe('La');
    expect(note.cents).toBeCloseTo(10, 6);
  });

  it('La4 desafinado -30 cents', () => {
    const note = frequencyToNote(440 * 2 ** (-30 / 1200))!;
    expect(note.name).toBe('La');
    expect(note.cents).toBeCloseTo(-30, 6);
  });

  it('pasado el medio semitono salta a la nota vecina', () => {
    const note = frequencyToNote(440 * 2 ** (60 / 1200))!;
    expect(note.name).toBe('La#');
    expect(note.cents).toBeCloseTo(-40, 6);
  });

  it('cents siempre queda entre -50 y +50', () => {
    for (let f = 40; f < 1500; f *= 1.003) {
      const { cents } = frequencyToNote(f)!;
      expect(cents).toBeGreaterThanOrEqual(-50);
      expect(cents).toBeLessThanOrEqual(50);
    }
  });

  it('una octava son 1200 cents', () => {
    expect(centsBetween(880, 440)).toBeCloseTo(1200, 9);
  });
});

describe('afinación de referencia distinta', () => {
  it('con La = 442 Hz, 442 Hz es La4 exacto', () => {
    const note = frequencyToNote(442, 442)!;
    expect(note.name).toBe('La');
    expect(note.cents).toBeCloseTo(0, 9);
  });

  it('con La = 442 Hz, 440 Hz queda unos 8 cents bajo', () => {
    expect(frequencyToNote(440, 442)!.cents).toBeCloseTo(-7.85, 2);
  });
});

describe('utilidades', () => {
  it('midiToFrequency', () => {
    expect(midiToFrequency(69)).toBe(440);
    expect(midiToFrequency(60)).toBeCloseTo(261.626, 3);
  });

  it('rechaza frecuencias inválidas', () => {
    expect(frequencyToNote(0)).toBeNull();
    expect(frequencyToNote(-10)).toBeNull();
    expect(frequencyToNote(Number.NaN)).toBeNull();
  });

  it('formatCents', () => {
    expect(formatCents(3.4)).toBe('+3');
    expect(formatCents(-12.6)).toBe('-13');
    expect(formatCents(0.2)).toBe('0');
    expect(formatCents(-0.3)).toBe('0');
  });
});
