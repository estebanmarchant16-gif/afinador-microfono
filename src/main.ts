import './style.css';
import { analyzeSpectrum, dbToMagnitude, type SpectrumAnalysis } from './chroma';
import { ALL_CHORDS, ChordVote, detectChord, type Chord } from './chords';
import { describeMicError, startMicCapture, startTestTone, type AudioCapture } from './audio';
import { Gauge } from './gauge';
import { DEFAULT_INSTRUMENT_ID, getInstrument, INSTRUMENTS, nearestString, type Instrument } from './instruments';
import { formatCents, frequencyToNote, midiToFrequency, NOTE_NAMES } from './notes';
import { detectPitch, rms } from './pitch';
import { PitchStabilizer, SMOOTHING_LEVELS, type SmoothingLevel } from './stabilizer';
import { TEST_VOICINGS } from './testChords';
import { tuningState } from './tuning';
import { drawWaveform, fitCanvasToDisplay } from './waveform';

function $<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Falta ${selector} en index.html`);
  return el;
}

const canvas = $<HTMLCanvasElement>('#waveform');
const micButton = $<HTMLButtonElement>('#toggle');
const toneButton = $<HTMLButtonElement>('#tone');
const toneInput = $<HTMLInputElement>('#tone-frequency');
const statusEl = $<HTMLParagraphElement>('#status');
const frequencyEl = $<HTMLSpanElement>('#frequency');
const clarityEl = $<HTMLElement>('#clarity');
const noteNameEl = $<HTMLSpanElement>('#note-name');
const noteOctaveEl = $<HTMLSpanElement>('#note-octave');
const noteEnEl = $<HTMLElement>('#note-en');
const centsEl = $<HTMLSpanElement>('#cents');
const targetEl = $<HTMLSpanElement>('#target');
const tunerEl = $<HTMLElement>('#tuner');
const hintEl = $<HTMLSpanElement>('#hint');
const stringsEl = $<HTMLOListElement>('#strings');
const instrumentSelect = $<HTMLSelectElement>('#instrument');
const smoothingEl = $<HTMLFieldSetElement>('#smoothing');
const gauge = new Gauge($<HTMLElement>('#gauge'));
const appEl = $<HTMLElement>('#app');
const modeEl = $<HTMLFieldSetElement>('#mode');
const chordEl = $<HTMLElement>('#chord');
const chordNameEl = $<HTMLSpanElement>('#chord-name');
const chordFullEl = $<HTMLSpanElement>('#chord-full');
const chordEnEl = $<HTMLSpanElement>('#chord-en');
const chordBassEl = $<HTMLSpanElement>('#chord-bass');
const chordScoreEl = $<HTMLSpanElement>('#chord-score');
const chromaEl = $<HTMLOListElement>('#chroma');
const testChordSelect = $<HTMLSelectElement>('#test-chord');

const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('El navegador no soporta Canvas 2D');

// ---------- Ajustes (se guardan en el navegador) ----------

const STORAGE_KEY = 'afinador:ajustes';

type Mode = 'tuner' | 'chords';

interface Settings {
  instrument: string;
  smoothing: SmoothingLevel;
  mode: Mode;
}

function loadSettings(): Settings {
  const fallback: Settings = { instrument: DEFAULT_INSTRUMENT_ID, smoothing: 'normal', mode: 'tuner' };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Settings>;
    return {
      instrument: getInstrument(saved.instrument).id,
      smoothing: saved.smoothing && saved.smoothing in SMOOTHING_LEVELS ? saved.smoothing : fallback.smoothing,
      mode: saved.mode === 'chords' ? 'chords' : 'tuner',
    };
  } catch {
    return fallback;
  }
}

const settings = loadSettings();
let instrument: Instrument = getInstrument(settings.instrument);
const stabilizer = new PitchStabilizer({ windowSize: SMOOTHING_LEVELS[settings.smoothing].windowSize });
const chordVote = new ChordVote(12);
const CHORDS_BY_NAME = new Map(ALL_CHORDS.map((c) => [c.name, c]));

/**
 * Buffer para acordes: 16384 muestras (~0,35 s). A 48 kHz cada bin de la
 * FFT mide ~2,9 Hz, suficiente para separar notas graves vecinas (Mi2 y Fa2
 * están a ~5 Hz).
 */
const CHORD_FFT_SIZE = 16384;
/** Bajo este RMS no se intenta reconocer acordes. */
const CHORD_RMS_GATE = 0.01;

function fftSizeFor(mode: Mode): number {
  return mode === 'chords' ? CHORD_FFT_SIZE : instrument.fftSize;
}

function saveSettings(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Modo privado o almacenamiento lleno: los ajustes simplemente no se recuerdan.
  }
}

// ---------- Estado de la captura ----------

type Source = 'mic' | 'tone';

let capture: AudioCapture | null = null;
let source: Source | null = null;
let samples: Float32Array<ArrayBuffer> | null = null;
let spectrumDb: Float32Array<ArrayBuffer> | null = null;
let spectrum: Float32Array<ArrayBuffer> | null = null;
let lastLog = 0;
let lastClarity = 0;

/** Cada cuánto se imprime la lectura en consola, en ms. */
const LOG_INTERVAL = 250;

function setStatus(text: string, isError = false): void {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function describeCapture(): string {
  if (!capture || !samples) return 'Detenido';
  const label =
    source === 'mic'
      ? 'Escuchando micrófono'
      : settings.mode === 'chords'
        ? `Acorde de prueba: ${testChordSelect.value}`
        : `Tono de prueba de ${toneInput.valueAsNumber} Hz`;
  return `${label} · ${capture.context.sampleRate} Hz · buffer de ${samples.length} muestras`;
}

// ---------- Interfaz ----------

function renderStrings(): void {
  stringsEl.replaceChildren(
    ...instrument.strings.map((s) => {
      const li = document.createElement('li');
      li.textContent = s.label;
      li.dataset.midi = String(s.midi);
      li.title = `${s.frequency.toFixed(2)} Hz`;
      return li;
    }),
  );
  stringsEl.hidden = instrument.strings.length === 0;
}

function highlightString(frequency: number | null): void {
  const match = frequency === null ? null : nearestString(instrument, frequency);
  for (const li of stringsEl.children) {
    (li as HTMLElement).classList.toggle('active', match !== null && li.getAttribute('data-midi') === String(match.midi));
  }
}

function showReading(frequency: number | null, held: boolean): string {
  const note = frequency === null ? null : frequencyToNote(frequency);
  tunerEl.classList.toggle('held', held);
  if (frequency === null || !note) {
    noteNameEl.textContent = '—';
    noteOctaveEl.textContent = '';
    centsEl.textContent = frequencyEl.textContent = targetEl.textContent = clarityEl.textContent = noteEnEl.textContent = '—';
    hintEl.textContent = capture ? 'Sin señal clara' : 'Esperando sonido';
    tunerEl.dataset.level = 'idle';
    gauge.set(null);
    highlightString(null);
    return 'sin señal';
  }

  const cents = formatCents(note.cents);
  const state = tuningState(note.cents);
  noteNameEl.textContent = note.name;
  noteOctaveEl.textContent = String(note.octave);
  noteEnEl.textContent = `${note.nameEn}${note.octave}`;
  centsEl.textContent = cents;
  hintEl.textContent = state.hint;
  tunerEl.dataset.level = state.level;
  gauge.set(note.cents);
  highlightString(frequency);
  frequencyEl.textContent = frequency.toFixed(1);
  targetEl.textContent = note.targetFrequency.toFixed(1);
  clarityEl.textContent = `${(lastClarity * 100).toFixed(0)} %`;
  return `${note.name}${note.octave} ${cents} cents · ${frequency.toFixed(2)} Hz${held ? ' (retenida)' : ''}`;
}

// ---------- Modo acordes ----------

chromaEl.replaceChildren(
  ...NOTE_NAMES.map((name) => {
    const li = document.createElement('li');
    const bar = document.createElement('span');
    bar.className = 'bar';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = name;
    li.append(bar, label);
    return li;
  }),
);

function showChroma(analysis: SpectrumAnalysis | null, chord: Chord | null): void {
  const bars = chromaEl.children;
  for (let pc = 0; pc < 12; pc++) {
    const li = bars[pc] as HTMLElement;
    li.style.setProperty('--level', String(analysis?.chroma[pc] ?? 0));
    li.classList.toggle('in-chord', chord?.pitchClasses.includes(pc) ?? false);
  }
}

function showChord(chord: Chord | null, analysis: SpectrumAnalysis | null, score: number | null): string {
  chordEl.dataset.state = chord ? 'found' : capture ? 'listening' : 'idle';
  showChroma(analysis, chord);
  if (!chord) {
    chordNameEl.textContent = '—';
    chordFullEl.textContent = capture ? 'Escuchando…' : 'Toca un acorde';
    chordEnEl.textContent = '';
    chordBassEl.textContent = analysis ? NOTE_NAMES[analysis.bass]! : '—';
    chordScoreEl.textContent = '—';
    return 'sin acorde';
  }
  chordNameEl.textContent = chord.name;
  chordFullEl.textContent = chord.fullName;
  chordEnEl.textContent = `(${chord.nameEn})`;
  chordBassEl.textContent = analysis ? NOTE_NAMES[analysis.bass]! : '—';
  chordScoreEl.textContent = score === null ? '—' : `${Math.round(Math.min(1, score) * 100)} %`;
  return `${chord.name} (${chord.nameEn})`;
}

function processChords(c: AudioCapture, time: Float32Array): string {
  const size = c.analyser.frequencyBinCount;
  if (!spectrumDb || spectrumDb.length !== size) {
    spectrumDb = new Float32Array(size);
    spectrum = new Float32Array(size);
  }
  c.analyser.getFloatFrequencyData(spectrumDb);
  const analysis =
    rms(time) >= CHORD_RMS_GATE
      ? analyzeSpectrum(dbToMagnitude(spectrumDb, spectrum!), c.context.sampleRate, c.analyser.fftSize)
      : null;
  const match = detectChord(analysis);
  const winner = chordVote.push(match?.chord.name ?? null);
  const chord = winner ? CHORDS_BY_NAME.get(winner) ?? null : null;
  return showChord(chord, analysis, match && chord && match.chord.name === chord.name ? match.score : null);
}

function processTuner(c: AudioCapture, time: Float32Array, now: number): string {
  const pitch = detectPitch(time, c.context.sampleRate, {
    minFrequency: instrument.minFrequency,
    maxFrequency: instrument.maxFrequency,
  });
  if (pitch) lastClarity = pitch.clarity;
  const reading = stabilizer.push(pitch?.frequency ?? null, now);
  return showReading(reading?.frequency ?? null, reading?.held ?? false);
}

function render(now: number): void {
  fitCanvasToDisplay(canvas);

  if (capture && samples) {
    capture.read(samples);
    const summary = settings.mode === 'chords' ? processChords(capture, samples) : processTuner(capture, samples, now);

    if (now - lastLog >= LOG_INTERVAL) {
      lastLog = now;
      console.log(summary);
    }
  }

  gauge.update(now);
  // Con buffers grandes (acordes) se dibuja solo el comienzo: 16384 muestras serían una mancha.
  drawWaveform(ctx!, samples && samples.length > 4096 ? samples.subarray(0, 4096) : samples);
  requestAnimationFrame(render);
}

function updateButtons(): void {
  micButton.textContent = source === 'mic' ? 'Detener micrófono' : 'Activar micrófono';
  toneButton.textContent = source === 'tone' ? 'Detener tono' : 'Tono de prueba';
}

async function stop(): Promise<void> {
  const current = capture;
  capture = null;
  source = null;
  samples = null;
  stabilizer.reset();
  chordVote.reset();
  showReading(null, false);
  showChord(null, null, null);
  updateButtons();
  setStatus('Detenido');
  await current?.stop();
}

async function start(next: Source): Promise<void> {
  await stop();
  micButton.disabled = toneButton.disabled = true;
  try {
    if (next === 'mic') {
      setStatus('Pidiendo permiso de micrófono…');
      capture = await startMicCapture(fftSizeFor(settings.mode));
    } else if (settings.mode === 'chords') {
      const voicing = TEST_VOICINGS.find(([name]) => name === testChordSelect.value) ?? TEST_VOICINGS[0]!;
      capture = await startTestTone(voicing[1].map((m) => midiToFrequency(m)), CHORD_FFT_SIZE, 'sawtooth');
    } else {
      const frequency = toneInput.valueAsNumber;
      if (!Number.isFinite(frequency) || frequency <= 0) throw new Error('Escribe una frecuencia válida para el tono.');
      capture = await startTestTone(frequency, instrument.fftSize);
    }
    source = next;
    samples = new Float32Array(capture.analyser.fftSize);
    setStatus(describeCapture());
  } catch (error) {
    capture = null;
    source = null;
    samples = null;
    setStatus(describeMicError(error), true);
  } finally {
    micButton.disabled = toneButton.disabled = false;
    updateButtons();
  }
}

function setInstrument(id: string): void {
  instrument = getInstrument(id);
  settings.instrument = instrument.id;
  saveSettings();
  renderStrings();
  stabilizer.reset();
  resizeBuffers();
}

/** El AnalyserNode permite cambiar el tamaño del buffer en caliente. */
function resizeBuffers(): void {
  if (!capture) return;
  const size = fftSizeFor(settings.mode);
  if (capture.analyser.fftSize !== size) capture.analyser.fftSize = size;
  samples = new Float32Array(size);
  setStatus(describeCapture());
}

function setMode(mode: Mode): void {
  settings.mode = mode;
  saveSettings();
  appEl.dataset.mode = mode;
  stabilizer.reset();
  chordVote.reset();
  showReading(null, false);
  showChord(null, null, null);
  // Un tono de prueba no sirve en el otro modo: se detiene.
  if (source === 'tone') void stop();
  else resizeBuffers();
}

function setSmoothing(level: SmoothingLevel): void {
  settings.smoothing = level;
  saveSettings();
  stabilizer.setOptions({ windowSize: SMOOTHING_LEVELS[level].windowSize });
}

// ---------- Controles ----------

instrumentSelect.append(
  ...INSTRUMENTS.map((inst) => new Option(inst.name, inst.id, false, inst.id === instrument.id)),
);
instrumentSelect.addEventListener('change', () => setInstrument(instrumentSelect.value));

for (const [level, { label }] of Object.entries(SMOOTHING_LEVELS) as Array<[SmoothingLevel, { label: string }]>) {
  const wrapper = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'smoothing';
  input.value = level;
  input.checked = level === settings.smoothing;
  input.addEventListener('change', () => setSmoothing(level));
  wrapper.append(input, label);
  smoothingEl.append(wrapper);
}

for (const input of modeEl.querySelectorAll<HTMLInputElement>('input[name=mode]')) {
  input.checked = input.value === settings.mode;
  input.addEventListener('change', () => setMode(input.value as Mode));
}
appEl.dataset.mode = settings.mode;

testChordSelect.append(...TEST_VOICINGS.map(([name]) => new Option(name, name)));
testChordSelect.addEventListener('change', () => {
  if (source === 'tone') void start('tone');
});

micButton.addEventListener('click', () => void (source === 'mic' ? stop() : start('mic')));
toneButton.addEventListener('click', () => void (source === 'tone' ? stop() : start('tone')));

// Cambiar la frecuencia con el tono sonando lo reinicia con el nuevo valor.
toneInput.addEventListener('change', () => {
  if (source === 'tone') void start('tone');
});

renderStrings();
showChord(null, null, null);
setStatus('Detenido');
requestAnimationFrame(render);
window.addEventListener('pagehide', () => void capture?.stop());
