import { describe, expect, it } from 'vitest';
import { median, PitchStabilizer } from './stabilizer';

const FRAME = 16; // ~60 fps

/** Alimenta lecturas una por frame y devuelve la última salida. */
function feed(s: PitchStabilizer, readings: Array<number | null>, start = 0) {
  let out = null;
  readings.forEach((f, i) => (out = s.push(f, start + i * FRAME)));
  return out as ReturnType<PitchStabilizer['push']>;
}

describe('median', () => {
  it('impar', () => expect(median([3, 1, 2])).toBe(2));
  it('par', () => expect(median([4, 1, 3, 2])).toBe(2.5));
  it('no modifica la entrada', () => {
    const v = [3, 1, 2];
    median(v);
    expect(v).toEqual([3, 1, 2]);
  });
});

describe('PitchStabilizer', () => {
  it('ignora el ataque de la nota', () => {
    const s = new PitchStabilizer({ attackMs: 80 });
    expect(s.push(110, 0)).toBeNull();
    expect(s.push(110, 48)).toBeNull();
    expect(s.push(110, 96)?.frequency).toBe(110);
  });

  it('descarta un salto de octava aislado', () => {
    const s = new PitchStabilizer({ attackMs: 0, windowSize: 5 });
    const out = feed(s, [110, 110.2, 109.9, 220, 110.1]);
    expect(out?.frequency).toBeCloseTo(110.05, 1);
  });

  it('nunca muestra el valor del salto mientras ocurre', () => {
    const s = new PitchStabilizer({ attackMs: 0, windowSize: 5 });
    feed(s, [110, 110, 110, 110]);
    expect(s.push(220, 100)?.frequency).toBe(110);
  });

  it('acepta un cambio de nota real tras unas pocas lecturas', () => {
    const s = new PitchStabilizer({ attackMs: 0, windowSize: 5 });
    feed(s, [110, 110, 110, 110, 110]);
    const out = feed(s, [146.8, 146.8, 146.8], 200);
    expect(out?.frequency).toBeCloseTo(146.8, 5);
  });

  it('reduce el temblor', () => {
    const s = new PitchStabilizer({ attackMs: 0, windowSize: 7 });
    const noisy = [440, 441.5, 438.8, 440.4, 439.2, 441, 440.1];
    const out = feed(s, noisy);
    expect(Math.abs(out!.frequency - 440)).toBeLessThan(0.5);
  });

  it('retiene la última lectura un momento sin señal', () => {
    const s = new PitchStabilizer({ attackMs: 0, holdMs: 300 });
    feed(s, [196, 196, 196]);
    expect(s.push(null, 100)).toEqual({ frequency: 196, held: true });
    expect(s.push(null, 300)).toEqual({ frequency: 196, held: true });
    expect(s.push(null, 400)).toBeNull();
  });

  it('tras perder la señal vuelve a esperar el ataque', () => {
    const s = new PitchStabilizer({ attackMs: 80, holdMs: 0 });
    feed(s, [196, 196, 196, 196, 196, 196, 196]);
    s.push(null, 200);
    expect(s.push(330, 1000)).toBeNull();
  });

  it('reset borra todo', () => {
    const s = new PitchStabilizer({ attackMs: 0, holdMs: 1000 });
    feed(s, [196, 196]);
    s.reset();
    expect(s.push(null, 50)).toBeNull();
  });
});
