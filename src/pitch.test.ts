import { describe, expect, it } from 'vitest';
import { frequencyToNote } from './notes';
import { detectPitch } from './pitch';
import { median } from './stabilizer';

const SAMPLE_RATES = [44100, 48000];
const N = 2048;

/** Diferencia en cents entre dos frecuencias. */
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

function tone(freq: number, sampleRate: number, harmonics: number[] = [1], phase = 0.3): Float32Array {
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let v = 0;
    harmonics.forEach((amp, h) => {
      v += amp * Math.sin(2 * Math.PI * freq * (h + 1) * (i / sampleRate) + phase * (h + 1));
    });
    out[i] = 0.5 * v;
  }
  return out;
}

// Cuerdas de guitarra al aire, La de referencia y notas agudas.
const FREQUENCIES = [55, 82.41, 110, 146.83, 196, 246.94, 329.63, 440, 659.25, 880, 1318.5];

describe('detectPitch con tonos puros', () => {
  for (const sr of SAMPLE_RATES) {
    for (const f of FREQUENCIES) {
      it(`${f} Hz a ${sr} Hz queda dentro de ±1 cent`, () => {
        const result = detectPitch(tone(f, sr), sr);
        expect(result).not.toBeNull();
        expect(Math.abs(cents(result!.frequency, f))).toBeLessThan(1);
      });
    }
  }
});

describe('detectPitch con armónicos (tipo instrumento)', () => {
  // Segundo armónico más fuerte que la fundamental: caso típico de error de octava.
  const harmonics = [0.6, 1, 0.5, 0.3];
  for (const f of [82.41, 110, 196, 329.63]) {
    it(`${f} Hz no salta de octava`, () => {
      const result = detectPitch(tone(f, 44100, harmonics), 44100);
      expect(result).not.toBeNull();
      expect(Math.abs(cents(result!.frequency, f))).toBeLessThan(5);
    });
  }
});

describe('detectPitch sin señal útil', () => {
  it('devuelve null en silencio', () => {
    expect(detectPitch(new Float32Array(N), 44100)).toBeNull();
  });

  it('devuelve null con ruido blanco', () => {
    let seed = 42;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
    const noise = Float32Array.from({ length: N }, () => 0.3 * rand());
    expect(detectPitch(noise, 44100)).toBeNull();
  });
});

describe('detectPitch + frequencyToNote', () => {
  // Cuerdas de guitarra al aire: el detector y la conversión deben dar la nota exacta.
  const strings: Array<[number, string]> = [
    [82.41, 'Mi2'], [110, 'La2'], [146.83, 'Re3'], [196, 'Sol3'], [246.94, 'Si3'], [329.63, 'Mi4'],
  ];
  for (const [f, expected] of strings) {
    it(`${f} Hz se lee como ${expected} con menos de 1 cent`, () => {
      const pitch = detectPitch(tone(f, 48000, [0.6, 1, 0.5, 0.3]), 48000)!;
      const note = frequencyToNote(pitch.frequency)!;
      expect(`${note.name}${note.octave}`).toBe(expected);
      expect(Math.abs(note.cents)).toBeLessThan(1);
    });
  }
});

describe('detectPitch con buffer de 4096 (bajo)', () => {
  function bassTone(freq: number, sampleRate: number): Float32Array {
    const out = new Float32Array(4096);
    for (let i = 0; i < out.length; i++) {
      const t = i / sampleRate;
      out[i] = 0.3 * Math.sin(2 * Math.PI * freq * t) + 0.4 * Math.sin(4 * Math.PI * freq * t) + 0.2 * Math.sin(6 * Math.PI * freq * t);
    }
    return out;
  }
  // Mi1, La1, Re2, Sol2.
  for (const f of [41.2, 55, 73.42, 98]) {
    it(`${f} Hz a 48 kHz queda dentro de ±1 cent`, () => {
      const result = detectPitch(bassTone(f, 48000), 48000, { minFrequency: 35, maxFrequency: 450 });
      expect(result).not.toBeNull();
      expect(Math.abs(cents(result!.frequency, f))).toBeLessThan(1);
    });
  }
});

describe('detectPitch con ruido de fondo', () => {
  // Ruido blanco con relación señal/ruido de ~18 dB sobre un La2 con armónicos.
  function noisyFrame(seed: number): Float32Array {
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
    return tone(110, 44100, [0.6, 1, 0.5, 0.3]).map((v) => v + 0.1 * rand());
  }

  it('cada lectura queda dentro de ±10 cents', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const result = detectPitch(noisyFrame(seed), 44100);
      expect(result).not.toBeNull();
      expect(Math.abs(cents(result!.frequency, 110))).toBeLessThan(10);
    }
  });

  it('la mediana de 15 lecturas (lo que hace el estabilizador) queda dentro de ±2 cents', () => {
    const readings = Array.from({ length: 15 }, (_, i) => detectPitch(noisyFrame(i + 1), 44100)!.frequency);
    expect(Math.abs(cents(median(readings), 110))).toBeLessThan(2);
  });
});
