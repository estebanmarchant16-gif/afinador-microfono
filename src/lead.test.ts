import { describe, expect, it } from 'vitest';
import { choosePosition, LeadTracker, positionsFor, stringNumber, toTab } from './lead';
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
  it('al empezar elige el traste más bajo: La4 es 1.ª cuerda, traste 5', () => {
    expect(choosePosition(GUITAR, A4, null)).toEqual({ string: 5, fret: 5 });
  });

  it('sigue a la mano: con el índice en el traste 9, Mi4 va en la 3.ª cuerda traste 9', () => {
    expect(choosePosition(GUITAR, E4, { string: 3, fret: 9 })).toEqual({ string: 3, fret: 9 });
  });

  it('con la mano en primera posición, Mi4 va al aire', () => {
    expect(choosePosition(GUITAR, E4, { string: 4, fret: 1 })).toEqual({ string: 5, fret: 0 });
  });

  it('con la mano en el traste 5, Mi4 va en la 2.ª cuerda y no al aire', () => {
    expect(choosePosition(GUITAR, E4, { string: 3, fret: 5 })).toEqual({ string: 4, fret: 5 });
  });
});

describe('LeadTracker', () => {
  it('agrega una nota al cambiar de altura y no la repite mientras suena', () => {
    const t = new LeadTracker(GUITAR);
    t.push(A4);
    t.push(A4);
    t.push(72);
    expect(t.history.map((n) => n.midi)).toEqual([A4, 72]);
  });

  it('la misma nota tras un silencio cuenta de nuevo', () => {
    const t = new LeadTracker(GUITAR);
    t.push(A4);
    t.push(null);
    t.push(A4);
    expect(t.history).toHaveLength(2);
  });

  it('la pentatónica de La menor en el traste 5 se queda en la caja', () => {
    // Empieza en el La de la 6.ª cuerda, traste 5, y sube: La Do Re Mi Sol La Do Re Mi Sol La Do.
    const t = new LeadTracker(GUITAR);
    const scale = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72];
    t.push(45);
    t.history[0]!.position = { string: 0, fret: 5 }; // el guitarrista eligió la 6.ª cuerda
    t.push(null);
    for (const midi of scale.slice(1)) t.push(midi), t.push(null);
    const tab = t.history.map((n) => `${n.position.string}:${n.position.fret}`);
    // Caja 1 de la pentatónica: trastes 5 y 7/8 en cada cuerda.
    expect(tab).toEqual(['0:5', '0:8', '1:5', '1:7', '2:5', '2:7', '3:5', '3:7', '4:5', '4:8', '5:5', '5:8']);
  });

  it('recorta el historial', () => {
    const t = new LeadTracker(GUITAR, 3);
    for (const midi of [60, 62, 64, 65]) t.push(midi);
    expect(t.history.map((n) => n.midi)).toEqual([62, 64, 65]);
  });
});

describe('toTab', () => {
  it('escribe la tablatura de arriba (1.ª cuerda) a abajo', () => {
    const notes = [
      { midi: 64, position: { string: 5, fret: 0 } },
      { midi: 69, position: { string: 5, fret: 5 } },
      { midi: 59, position: { string: 4, fret: 0 } },
    ];
    const tab = toTab(GUITAR, notes, ['E', 'A', 'D', 'G', 'B', 'e']);
    expect(tab[0]).toBe('e|-0--5-----');
    expect(tab[1]).toBe('B|-------0--');
    expect(tab).toHaveLength(6);
  });
});
