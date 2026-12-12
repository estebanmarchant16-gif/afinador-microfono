import { describe, expect, it } from 'vitest';
import { getInstrument, INSTRUMENTS, nearestString } from './instruments';

const labels = (id: string) => getInstrument(id).strings.map((s) => s.label);

describe('presets', () => {
  it('guitarra estándar', () => expect(labels('guitar')).toEqual(['Mi2', 'La2', 'Re3', 'Sol3', 'Si3', 'Mi4']));
  it('bajo de 4 cuerdas', () => expect(labels('bass')).toEqual(['Mi1', 'La1', 'Re2', 'Sol2']));
  it('ukelele re-entrante', () => expect(labels('ukulele')).toEqual(['Sol4', 'Do4', 'Mi4', 'La4']));
  it('violín', () => expect(labels('violin')).toEqual(['Sol3', 'Re4', 'La4', 'Mi5']));

  it('frecuencias de cuerdas correctas', () => {
    expect(getInstrument('guitar').strings[0]!.frequency).toBeCloseTo(82.41, 2);
    expect(getInstrument('bass').strings[0]!.frequency).toBeCloseTo(41.2, 2);
  });

  it('id desconocido cae en cromático', () => expect(getInstrument('kazoo').id).toBe('chromatic'));

  for (const inst of INSTRUMENTS) {
    it(`${inst.name}: el buffer alcanza para dos períodos de la nota más grave`, () => {
      // A 48 kHz, el peor caso (más muestras por período).
      const period = 48000 / inst.minFrequency;
      expect(inst.fftSize / 2).toBeGreaterThanOrEqual(period);
    });

    it(`${inst.name}: todas las cuerdas quedan dentro del rango`, () => {
      for (const s of inst.strings) {
        expect(s.frequency).toBeGreaterThanOrEqual(inst.minFrequency);
        expect(s.frequency).toBeLessThanOrEqual(inst.maxFrequency);
      }
    });
  }
});

describe('nearestString', () => {
  const guitar = getInstrument('guitar');
  it('encuentra la cuerda aunque esté desafinada', () => expect(nearestString(guitar, 108)?.label).toBe('La2'));
  it('nada si la nota no es de una cuerda al aire', () => expect(nearestString(guitar, 125)).toBeNull());
  it('cromático no tiene cuerdas', () => expect(nearestString(getInstrument('chromatic'), 110)).toBeNull());
});
