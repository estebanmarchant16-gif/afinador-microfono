import { describe, expect, it } from 'vitest';
import { analyzeSpectrum, chromagram, findPeaks, pitchClass } from './chroma';
import { ALL_CHORDS, CHORD_TYPES, ChordVote, detectChord, makeChord, rankChords } from './chords';
import { magnitudeSpectrum } from './fft';
import { TEST_VOICINGS as VOICINGS } from './testChords';

const SR = 48000;
const N = 16384;

/** Generador pseudoaleatorio con semilla, para que los tests sean reproducibles. */
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/**
 * Sintetiza un acorde de guitarra: cada cuerda es una suma de armónicos con
 * amplitud ~1/n, modulada por el punto donde se pulsa la cuerda (como en una
 * cuerda real, algunos armónicos casi desaparecen), con fase y volumen al azar.
 */
export function synthGuitar(midiNotes: readonly number[], seed = 1, noise = 0.002): Float32Array {
  const rand = rng(seed);
  const out = new Float32Array(N);
  for (const midi of midiNotes) {
    const f0 = 440 * 2 ** ((midi - 69) / 12);
    const volume = 0.6 + 0.4 * rand();
    const pluck = 0.12 + 0.15 * rand();
    for (let h = 1; h <= 12; h++) {
      const f = f0 * h;
      if (f > SR / 2) break;
      const amp = (volume * Math.abs(Math.sin(Math.PI * h * pluck))) / h;
      const phase = 2 * Math.PI * rand();
      for (let i = 0; i < N; i++) out[i]! += amp * Math.sin((2 * Math.PI * f * i) / SR + phase);
    }
  }
  for (let i = 0; i < N; i++) out[i]! = out[i]! * 0.1 + noise * (2 * rand() - 1);
  return out;
}

function detect(midiNotes: readonly number[], seed = 1) {
  const spectrum = magnitudeSpectrum(synthGuitar(midiNotes, seed));
  return detectChord(analyzeSpectrum(spectrum, SR, N));
}

describe('pitchClass', () => {
  it('La4 = 9, Do4 = 0, Si3 = 11', () => {
    expect(pitchClass(440)).toBe(9);
    expect(pitchClass(261.63)).toBe(0);
    expect(pitchClass(246.94)).toBe(11);
  });
});

describe('findPeaks', () => {
  it('encuentra un tono puro con error menor a 5 cents', () => {
    const tone = new Float32Array(N).map((_, i) => Math.sin((2 * Math.PI * 82.41 * i) / SR));
    const peaks = findPeaks(magnitudeSpectrum(tone), SR, N);
    expect(peaks).toHaveLength(1);
    expect(Math.abs(1200 * Math.log2(peaks[0]!.frequency / 82.41))).toBeLessThan(5);
  });
});

describe('chromagram', () => {
  it('un Do mayor tiene su energía en Do, Mi y Sol', () => {
    const chroma = chromagram(magnitudeSpectrum(synthGuitar([48, 52, 55, 60, 64])), SR, N)!;
    const top3 = chroma.map((v, pc) => [v, pc] as const).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, pc]) => pc);
    expect(top3.sort()).toEqual([0, 4, 7]);
  });

  it('silencio devuelve null', () => {
    expect(chromagram(new Float32Array(N / 2), SR, N)).toBeNull();
  });
});

describe('plantillas', () => {
  it('hay 12 acordes por tipo', () => expect(ALL_CHORDS).toHaveLength(12 * CHORD_TYPES.length));
  it('nombres', () => {
    const min = CHORD_TYPES.find((t) => t.id === 'min')!;
    expect(makeChord(2, min)).toMatchObject({ name: 'Rem', nameEn: 'Dm', fullName: 'Re menor', pitchClasses: [2, 5, 9] });
  });
  it('un cromagrama ideal con su bajo da exactamente su acorde', () => {
    for (const chord of ALL_CHORDS) {
      const chroma = new Array(12).fill(0);
      for (const pc of chord.pitchClasses) chroma[pc] = 1;
      expect(rankChords(chroma, chord.root)[0]!.chord.name).toBe(chord.name);
    }
  });

  it('el bajo desempata acordes con las mismas notas', () => {
    // Do, Fa, Sol: Dosus4 con Do abajo, Fasus2 con Fa abajo.
    const chroma = [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0];
    expect(rankChords(chroma, 0)[0]!.chord.name).toBe('Dosus4');
    expect(rankChords(chroma, 5)[0]!.chord.name).toBe('Fasus2');
  });
});

describe('detectChord con acordes de guitarra sintetizados', () => {
  for (const [name, notes] of VOICINGS) {
    it(`${name}`, () => {
      // Tres "rasgueos" distintos (volumen, punto de pulsación y fase al azar).
      for (const seed of [1, 2, 3]) {
        expect(detect(notes, seed)?.chord.name).toBe(name);
      }
    });
  }

  it('una sola nota no se confunde con un acorde', () => {
    expect(detect([45])).toBeNull();
  });
});

describe('barrido: acordes transpuestos (como con cejilla)', () => {
  it('acierta al menos el 95 % y los errores no cambian la fundamental', () => {
    let hits = 0;
    let total = 0;
    for (const [name, notes] of VOICINGS) {
      const expected = ALL_CHORDS.find((c) => c.name === name)!;
      for (let capo = 1; capo <= 4; capo++) {
        const target = makeChord(expected.root + capo, expected.type);
        const got = detect(notes.map((m) => m + capo), capo * 7)?.chord;
        total++;
        if (got?.name === target.name) hits++;
        // Un error aceptable es confundir una tétrada con su tríada (Sol7 → Sol), nunca la fundamental.
        else expect(got?.root).toBe(target.root);
      }
    }
    expect(hits / total).toBeGreaterThanOrEqual(0.95);
  });
});

describe('ChordVote', () => {
  it('necesita mayoría para mostrar un acorde', () => {
    const vote = new ChordVote(4);
    expect(vote.push('Do')).toBeNull();
    expect(vote.push('Do')).toBe('Do');
  });

  it('ignora una detección suelta distinta', () => {
    const vote = new ChordVote(4);
    ['Do', 'Do', 'Do', 'Domaj7'].forEach((n) => vote.push(n));
    expect(vote.push('Do')).toBe('Do');
  });

  it('cambia de acorde cuando el nuevo junta mayoría', () => {
    const vote = new ChordVote(4);
    ['Do', 'Do', 'Do', 'Do'].forEach((n) => vote.push(n));
    vote.push('Sol');
    expect(vote.push('Sol')).toBe('Sol');
  });

  it('sin señal suficiente vuelve a null', () => {
    const vote = new ChordVote(4);
    ['Do', 'Do', null, null, null].forEach((n) => vote.push(n));
    expect(vote.push(null)).toBeNull();
  });
});
