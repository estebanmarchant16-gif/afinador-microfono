import { describe, expect, it } from 'vitest';
import { centsToAngle, easeToward, tuningState } from './tuning';

describe('centsToAngle', () => {
  it('0 cents apunta al centro', () => expect(centsToAngle(0)).toBe(0));
  it('±50 cents llega al borde', () => {
    expect(centsToAngle(50)).toBe(60);
    expect(centsToAngle(-50)).toBe(-60);
  });
  it('es lineal', () => expect(centsToAngle(25)).toBe(30));
  it('no se pasa del borde', () => {
    expect(centsToAngle(80)).toBe(60);
    expect(centsToAngle(-200)).toBe(-60);
  });
});

describe('tuningState', () => {
  it('±5 cents es afinado', () => {
    expect(tuningState(0).level).toBe('in-tune');
    expect(tuningState(5).level).toBe('in-tune');
    expect(tuningState(-4.9).hint).toBe('Afinado');
  });
  it('entre 5 y 15 cents es cercano', () => {
    expect(tuningState(5.1).level).toBe('close');
    expect(tuningState(-15).level).toBe('close');
  });
  it('más de 15 cents está desafinado', () => expect(tuningState(30).level).toBe('off'));
  it('indica hacia dónde corregir', () => {
    expect(tuningState(-20).hint).toBe('Bajo: sube');
    expect(tuningState(20).hint).toBe('Alto: baja');
  });
});

describe('easeToward', () => {
  it('avanza hacia el objetivo sin pasarse', () => {
    const v = easeToward(0, 10, 16);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(10);
  });
  it('no depende de los FPS: dos pasos de 8 ms = un paso de 16 ms', () => {
    expect(easeToward(easeToward(0, 10, 8), 10, 8)).toBeCloseTo(easeToward(0, 10, 16), 9);
  });
  it('sin tiempo transcurrido no se mueve', () => expect(easeToward(3, 10, 0)).toBe(3));
});
