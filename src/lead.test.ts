import { describe, expect, it } from 'vitest';
import { choosePosition, positionsFor, stringNumber } from './lead';
import { GUITAR } from './library/guitar';

const E4 = 64;
const A4 = 69;

describe('positionsFor', () => {
  it('Mi4 está en cuatro lugares', () => {
    expect(positionsFor(GUITAR, E4)).toEqual([
      { string: 5, fret: 0 },
      { string: 4, fret: 5 },
      { string: 3, fret: 9 },
      { string: 2, fret: 14 },
    ]);
  });

  it('Mi2 (la nota más grave) solo existe en la 6.ª al aire', () => {
    expect(positionsFor(GUITAR, 40)).toEqual([{ string: 0, fret: 0 }]);
  });

  it('notas fuera del mástil no tienen posición', () => {
    expect(positionsFor(GUITAR, 39)).toEqual([]);
    expect(positionsFor(GUITAR, 64 + GUITAR.frets + 1)).toEqual([]);
  });

  it('numeración de cuerdas de guitarrista', () => {
    expect(stringNumber(GUITAR, 5)).toBe(1);
    expect(stringNumber(GUITAR, 0)).toBe(6);
  });
});

describe('choosePosition', () => {
  const B2 = 47;

  it('por defecto elige el traste más bajo: Si2 es 5.ª cuerda traste 2, no 6.ª traste 7', () => {
    expect(choosePosition(GUITAR, B2)).toEqual({ string: 1, fret: 2 });
  });

  it('La4 es 1.ª cuerda, traste 5', () => {
    expect(choosePosition(GUITAR, A4)).toEqual({ string: 5, fret: 5 });
  });

  it('con la cuerda al aire disponible en la zona baja, gana la cuerda al aire', () => {
    expect(choosePosition(GUITAR, E4, 'low')).toEqual({ string: 5, fret: 0 });
  });

  it('en la zona 5–9, Si2 va en la 6.ª cuerda traste 7', () => {
    expect(choosePosition(GUITAR, B2, 'mid')).toEqual({ string: 0, fret: 7 });
  });

  it('en la zona 5–9 con dos opciones, gana el traste más bajo: Mi4 en la 2.ª traste 5', () => {
    expect(choosePosition(GUITAR, E4, 'mid')).toEqual({ string: 4, fret: 5 });
  });

  it('en la zona 9–12, Mi4 va en la 3.ª cuerda traste 9', () => {
    expect(choosePosition(GUITAR, E4, 'high')).toEqual({ string: 3, fret: 9 });
  });

  it('si la nota no existe en la zona, usa la más cercana: Mi2 solo existe al aire', () => {
    expect(choosePosition(GUITAR, 40, 'high')).toEqual({ string: 0, fret: 0 });
  });

  it('la pentatónica de La menor en la zona 5–9 sale en la caja 1', () => {
    const scale = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72];
    const tab = scale.map((m) => choosePosition(GUITAR, m, 'mid')).map((p) => `${p!.string}:${p!.fret}`);
    expect(tab).toEqual(['0:5', '0:8', '1:5', '1:7', '2:5', '2:7', '3:5', '3:7', '4:5', '4:8', '5:5', '5:8']);
  });
});
