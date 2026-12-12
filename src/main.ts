import './style.css';
import { describeMicError, startMicCapture, startTestTone, type AudioCapture } from './audio';
import { formatCents, frequencyToNote } from './notes';
import { Gauge } from './gauge';
import { detectPitch, type PitchResult } from './pitch';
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
const noteEnEl = $<HTMLSpanElement>('#note-en');
const centsEl = $<HTMLSpanElement>('#cents');
const targetEl = $<HTMLSpanElement>('#target');
const tunerEl = $<HTMLElement>('#tuner');
const hintEl = $<HTMLSpanElement>('#hint');
const gauge = new Gauge($<HTMLElement>('#gauge'));

const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('El navegador no soporta Canvas 2D');

type Source = 'mic' | 'tone';

let capture: AudioCapture | null = null;
let source: Source | null = null;
let samples: Float32Array<ArrayBuffer> | null = null;
let lastLog = 0;

/** Cada cuánto se imprime la frecuencia en consola, en ms. */
const LOG_INTERVAL = 250;

function setStatus(text: string, isError = false): void {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function showPitch(pitch: PitchResult | null): string {
  const note = pitch ? frequencyToNote(pitch.frequency) : null;
  if (!pitch || !note) {
    noteNameEl.textContent = '—';
    noteOctaveEl.textContent = '';
    centsEl.textContent = frequencyEl.textContent = targetEl.textContent = clarityEl.textContent = noteEnEl.textContent = '—';
    hintEl.textContent = capture ? 'Sin señal clara' : 'Esperando sonido';
    tunerEl.dataset.level = 'idle';
    gauge.set(null);
    return 'sin señal';
  }

  const cents = formatCents(note.cents);
  noteNameEl.textContent = note.name;
  noteOctaveEl.textContent = String(note.octave);
  noteEnEl.textContent = `${note.nameEn}${note.octave}`;
  centsEl.textContent = cents;
  const state = tuningState(note.cents);
  hintEl.textContent = state.hint;
  tunerEl.dataset.level = state.level;
  gauge.set(note.cents);
  frequencyEl.textContent = pitch.frequency.toFixed(1);
  targetEl.textContent = note.targetFrequency.toFixed(1);
  clarityEl.textContent = `${(pitch.clarity * 100).toFixed(0)} %`;
  return `${note.name}${note.octave} ${cents} cents · ${pitch.frequency.toFixed(2)} Hz`;
}

function render(now: number): void {
  fitCanvasToDisplay(canvas);

  if (capture && samples) {
    capture.read(samples);
    const pitch = detectPitch(samples, capture.context.sampleRate);
    const summary = showPitch(pitch);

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
  showPitch(null);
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
      capture = await startMicCapture();
    } else {
      const frequency = toneInput.valueAsNumber;
      if (!Number.isFinite(frequency) || frequency <= 0) throw new Error('Escribe una frecuencia válida para el tono.');
      capture = await startTestTone(frequency);
    }
    source = next;
    samples = new Float32Array(capture.analyser.fftSize);
    const label = next === 'mic' ? 'Escuchando micrófono' : `Tono de prueba de ${toneInput.valueAsNumber} Hz`;
    setStatus(`${label} · ${capture.context.sampleRate} Hz · buffer de ${samples.length} muestras`);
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

micButton.addEventListener('click', () => void (source === 'mic' ? stop() : start('mic')));
toneButton.addEventListener('click', () => void (source === 'tone' ? stop() : start('tone')));

// Cambiar la frecuencia con el tono sonando lo reinicia con el nuevo valor.
toneInput.addEventListener('change', () => {
  if (source === 'tone') void start('tone');
});

setStatus('Detenido');
requestAnimationFrame(render);
window.addEventListener('pagehide', () => void capture?.stop());
