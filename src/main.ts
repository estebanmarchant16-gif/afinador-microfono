import './style.css';
import { analyzeSpectrum, dbToMagnitude, type SpectrumAnalysis } from './chroma';
import { ALL_CHORDS, CHORD_TYPES, ChordVote, detectChord, makeChord, type Chord } from './chords';
import { describeMicError, startMicCapture, startTestMelody, startTestTone, type AudioCapture } from './audio';
import { FretboardView } from './fretboardView';
import { Gauge } from './gauge';
import { LeadTracker, positionsFor, stringNumber, toTab } from './lead';
import { GUITAR } from './library/guitar';
import { DEFAULT_INSTRUMENT_ID, getInstrument, INSTRUMENTS, nearestString, type Instrument } from './instruments';
import { formatCents, frequencyToNote, midiToFrequency, NOTE_NAMES } from './notes';
import { createChordDiagram, DEFAULT_LIBRARY, shapeNotes, type ChordShape } from './library';
import { strum } from './library/play';
import { detectPitch, rms } from './pitch';
import { PitchStabilizer, SMOOTHING_LEVELS, type SmoothingLevel } from './stabilizer';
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
const chordShapesEl = $<HTMLElement>('#chord-shapes');
const libraryRootEl = $<HTMLFieldSetElement>('#library-root');
const libraryTypeEl = $<HTMLFieldSetElement>('#library-type');
const libraryNameEl = $<HTMLSpanElement>('#library-name');
const libraryFullEl = $<HTMLSpanElement>('#library-full');
const libraryNotesEl = $<HTMLSpanElement>('#library-notes');
const libraryShapesEl = $<HTMLElement>('#library-shapes');
const leadEl = $<HTMLElement>('#lead');
const leadNoteEl = $<HTMLSpanElement>('#lead-note');
const leadOctaveEl = $<HTMLSpanElement>('#lead-octave');
const leadPositionEl = $<HTMLParagraphElement>('#lead-position');
const leadAltEl = $<HTMLParagraphElement>('#lead-alternatives');
const leadCentsEl = $<HTMLSpanElement>('#lead-cents');
const leadTabEl = $<HTMLPreElement>('#lead-tab');
const leadClearButton = $<HTMLButtonElement>('#lead-clear');

const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('El navegador no soporta Canvas 2D');

// ---------- Ajustes (se guardan en el navegador) ----------

const STORAGE_KEY = 'afinador:ajustes';

type Mode = 'tuner' | 'chords' | 'lead' | 'library';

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
      mode: saved.mode === 'chords' || saved.mode === 'lead' || saved.mode === 'library' ? saved.mode : 'tuner',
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
  if (mode === 'chords') return CHORD_FFT_SIZE;
  if (mode === 'lead') return 2048;
  return instrument.fftSize;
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
        : settings.mode === 'lead'
          ? 'Riff de prueba: pentatónica de La menor'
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

// ---------- Biblioteca y diagramas ----------

const library = DEFAULT_LIBRARY;

function shapeCard(shape: ChordShape, chord: Chord): HTMLElement {
  const card = document.createElement('figure');
  card.className = 'shape-card';
  card.append(createChordDiagram(library.instrument, shape, `${chord.name}: ${shape.label}`));
  const caption = document.createElement('figcaption');
  caption.textContent = shape.label;
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'secondary small';
  play.textContent = '▶ Escuchar';
  play.addEventListener('click', () => void strum(shapeNotes(library.instrument, shape)));
  card.append(caption, play);
  return card;
}

function renderShapes(container: HTMLElement, chord: Chord | null, max = Infinity): void {
  const shapes = chord ? (library.shapes.get(chord.name) ?? []).slice(0, max) : [];
  container.replaceChildren(...shapes.map((shape) => shapeCard(shape, chord!)));
}

let shownChord: string | null = null;

function showChord(chord: Chord | null, analysis: SpectrumAnalysis | null, score: number | null): string {
  // Los diagramas se rehacen solo cuando cambia el acorde, no en cada frame.
  if ((chord?.name ?? null) !== shownChord) {
    shownChord = chord?.name ?? null;
    renderShapes(chordShapesEl, chord, 3);
  }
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

// ---------- Modo punteo ----------

/** Nombres de cuerda para el mástil y la tablatura (la 1.ª en minúscula, como en las tablaturas). */
const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
const fretboard = new FretboardView($<HTMLElement>('#fretboard'), GUITAR, STRING_NAMES);
const leadTracker = new LeadTracker(GUITAR, 16);
/** Punteo: respuesta rápida. Poca mediana y ataque corto para no perder notas seguidas. */
const leadStabilizer = new PitchStabilizer({ windowSize: 3, attackMs: 40, holdMs: 120, noteChangeCents: 60 });
let leadKey = '';
let leadTabKey = '';

function ordinal(n: number): string {
  return `${n}.ª`;
}

function describePosition(p: { string: number; fret: number }): string {
  const where = p.fret === 0 ? 'al aire' : `traste ${p.fret}`;
  return `${ordinal(stringNumber(GUITAR, p.string))} cuerda, ${where}`;
}

function renderTab(): void {
  const key = leadTracker.history.map((n) => `${n.position.string}:${n.position.fret}`).join(',');
  if (key === leadTabKey) return;
  leadTabKey = key;
  leadTabEl.textContent = toTab(GUITAR, leadTracker.history, STRING_NAMES).join('\n');
}

function showLead(midi: number | null, cents: number | null): string {
  const played = leadTracker.push(midi);
  const key = played ? `${played.midi}:${played.position.string}:${played.position.fret}` : 'none';
  if (cents !== null) leadCentsEl.textContent = formatCents(cents);
  renderTab();
  if (key === leadKey) return played ? `${leadNoteEl.textContent}${leadOctaveEl.textContent} ${leadPositionEl.textContent}` : 'sin nota';
  leadKey = key;

  leadEl.dataset.state = played ? 'found' : capture ? 'listening' : 'idle';
  if (!played) {
    leadNoteEl.textContent = '—';
    leadOctaveEl.textContent = '';
    leadPositionEl.textContent = capture ? 'Escuchando…' : 'Puntea una nota';
    leadAltEl.textContent = '';
    leadCentsEl.textContent = '—';
    fretboard.show(null, [], '', leadTracker.history);
    return 'sin nota';
  }

  const note = frequencyToNote(midiToFrequency(played.midi))!;
  const alternatives = positionsFor(GUITAR, played.midi);
  const others = alternatives.filter((p) => p.string !== played.position.string);
  leadNoteEl.textContent = note.name;
  leadOctaveEl.textContent = String(note.octave);
  leadPositionEl.textContent = describePosition(played.position);
  leadAltEl.textContent = others.length ? `También en: ${others.map(describePosition).join(' · ')}` : 'Solo existe en esta posición';
  fretboard.show(played.position, alternatives, note.name, leadTracker.history.slice(0, -1));
  return `${note.name}${note.octave} → ${describePosition(played.position)}`;
}

function processLead(c: AudioCapture, time: Float32Array, now: number): string {
  const pitch = detectPitch(time, c.context.sampleRate, { minFrequency: 75, maxFrequency: 1400 });
  const reading = leadStabilizer.push(pitch?.frequency ?? null, now);
  const note = reading ? frequencyToNote(reading.frequency) : null;
  return showLead(note?.midi ?? null, note?.cents ?? null);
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
    const summary =
      settings.mode === 'chords'
        ? processChords(capture, samples)
        : settings.mode === 'lead'
          ? processLead(capture, samples, now)
          : processTuner(capture, samples, now);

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
  const idle = settings.mode === 'chords' ? 'Acorde de prueba' : settings.mode === 'lead' ? 'Riff de prueba' : 'Tono de prueba';
  toneButton.textContent = source === 'tone' ? 'Detener prueba' : idle;
}

async function stop(): Promise<void> {
  const current = capture;
  capture = null;
  source = null;
  samples = null;
  stabilizer.reset();
  chordVote.reset();
  leadStabilizer.reset();
  showReading(null, false);
  showChord(null, null, null);
  showLead(null, null);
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
    } else if (settings.mode === 'lead') {
      // Pentatónica de La menor, caja 1 (traste 5), subiendo y bajando.
      const riff = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 69, 67, 64, 62, 60, 57, 55, 52, 50, 48];
      capture = await startTestMelody(riff.map((m) => midiToFrequency(m)), 0.45, 2048);
    } else if (settings.mode === 'chords') {
      const shape = library.shapes.get(testChordSelect.value)?.[0] ?? library.shapes.get('Do')![0]!;
      const notes = shapeNotes(library.instrument, shape);
      capture = await startTestTone(notes.map((m) => midiToFrequency(m)), CHORD_FFT_SIZE, 'sawtooth');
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
  leadStabilizer.reset();
  showReading(null, false);
  showChord(null, null, null);
  showLead(null, null);
  updateButtons();
  // Un tono de prueba no sirve en el otro modo, y la biblioteca no usa el micrófono.
  if (source === 'tone' || mode === 'library') void stop();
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

// Acorde de prueba: toda la biblioteca, agrupada por tipo.
testChordSelect.append(
  ...CHORD_TYPES.map((type) => {
    const group = document.createElement('optgroup');
    group.label = type.quality[0]!.toUpperCase() + type.quality.slice(1);
    group.append(...ALL_CHORDS.filter((c) => c.type === type).map((c) => new Option(c.name, c.name)));
    return group;
  }),
);

// Vista de biblioteca: elegir nota y tipo.
let libraryRoot = 0;
let libraryType = CHORD_TYPES[0]!;

function chip(name: string, value: string, label: string, checked: boolean, onChange: () => void): HTMLLabelElement {
  const wrapper = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.addEventListener('change', onChange);
  wrapper.append(input, label);
  return wrapper;
}

function renderLibrary(): void {
  const chord = makeChord(libraryRoot, libraryType);
  libraryNameEl.textContent = chord.name;
  libraryFullEl.textContent = `${chord.fullName} (${chord.nameEn})`;
  libraryNotesEl.textContent = chord.pitchClasses.map((pc) => NOTE_NAMES[pc]).join(' · ');
  renderShapes(libraryShapesEl, chord);
}

libraryRootEl.append(
  ...NOTE_NAMES.map((name, pc) =>
    chip('library-root', String(pc), name, pc === libraryRoot, () => {
      libraryRoot = pc;
      renderLibrary();
    }),
  ),
);
libraryTypeEl.append(
  ...CHORD_TYPES.map((type) =>
    chip('library-type', type.id, type.suffix || 'mayor', type === libraryType, () => {
      libraryType = type;
      renderLibrary();
    }),
  ),
);
renderLibrary();
testChordSelect.addEventListener('change', () => {
  if (source === 'tone') void start('tone');
});

leadClearButton.addEventListener('click', () => {
  leadTracker.reset();
  leadKey = '';
  showLead(null, null);
});

micButton.addEventListener('click', () => void (source === 'mic' ? stop() : start('mic')));
toneButton.addEventListener('click', () => void (source === 'tone' ? stop() : start('tone')));

// Cambiar la frecuencia con el tono sonando lo reinicia con el nuevo valor.
toneInput.addEventListener('change', () => {
  if (source === 'tone') void start('tone');
});

renderStrings();
showChord(null, null, null);
showLead(null, null);
updateButtons();
setStatus('Detenido');
requestAnimationFrame(render);
window.addEventListener('pagehide', () => void capture?.stop());
