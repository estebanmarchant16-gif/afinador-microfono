import './style.css';
import { describeMicError, startMicCapture, startTestTone, type AudioCapture } from './audio';
import { Gauge } from './gauge';
import { DEFAULT_INSTRUMENT_ID, getInstrument, INSTRUMENTS, nearestString, type Instrument } from './instruments';
import { formatCents, frequencyToNote } from './notes';
import { detectPitch } from './pitch';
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

const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('El navegador no soporta Canvas 2D');

// ---------- Ajustes (se guardan en el navegador) ----------

const STORAGE_KEY = 'afinador:ajustes';

interface Settings {
  instrument: string;
  smoothing: SmoothingLevel;
}

function loadSettings(): Settings {
  const fallback: Settings = { instrument: DEFAULT_INSTRUMENT_ID, smoothing: 'normal' };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Settings>;
    return {
      instrument: getInstrument(saved.instrument).id,
      smoothing: saved.smoothing && saved.smoothing in SMOOTHING_LEVELS ? saved.smoothing : fallback.smoothing,
    };
  } catch {
    return fallback;
  }
}

const settings = loadSettings();
let instrument: Instrument = getInstrument(settings.instrument);
const stabilizer = new PitchStabilizer({ windowSize: SMOOTHING_LEVELS[settings.smoothing].windowSize });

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
  const label = source === 'mic' ? 'Escuchando micrófono' : `Tono de prueba de ${toneInput.valueAsNumber} Hz`;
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

function render(now: number): void {
  fitCanvasToDisplay(canvas);

  if (capture && samples) {
    capture.read(samples);
    const pitch = detectPitch(samples, capture.context.sampleRate, {
      minFrequency: instrument.minFrequency,
      maxFrequency: instrument.maxFrequency,
    });
    if (pitch) lastClarity = pitch.clarity;
    const reading = stabilizer.push(pitch?.frequency ?? null, now);
    const summary = showReading(reading?.frequency ?? null, reading?.held ?? false);

    if (now - lastLog >= LOG_INTERVAL) {
      lastLog = now;
      console.log(summary);
    }
  }

  gauge.update(now);
  drawWaveform(ctx!, samples);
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
  showReading(null, false);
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
      capture = await startMicCapture(instrument.fftSize);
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
  // El AnalyserNode permite cambiar el tamaño del buffer en caliente.
  if (capture) {
    capture.analyser.fftSize = instrument.fftSize;
    samples = new Float32Array(instrument.fftSize);
    setStatus(describeCapture());
  }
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

micButton.addEventListener('click', () => void (source === 'mic' ? stop() : start('mic')));
toneButton.addEventListener('click', () => void (source === 'tone' ? stop() : start('tone')));

// Cambiar la frecuencia con el tono sonando lo reinicia con el nuevo valor.
toneInput.addEventListener('change', () => {
  if (source === 'tone') void start('tone');
});

renderStrings();
setStatus('Detenido');
requestAnimationFrame(render);
window.addEventListener('pagehide', () => void capture?.stop());
