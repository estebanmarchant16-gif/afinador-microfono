import './style.css';
import { describeMicError, startMicCapture, startTestTone, type AudioCapture } from './audio';
import { detectPitch } from './pitch';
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
const clarityEl = $<HTMLSpanElement>('#clarity');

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

function showPitch(frequency: number | null, clarity = 0): void {
  frequencyEl.textContent = frequency === null ? '—' : frequency.toFixed(1);
  clarityEl.textContent = frequency === null ? 'sin señal clara' : `claridad ${(clarity * 100).toFixed(0)} %`;
}

function render(now: number): void {
  fitCanvasToDisplay(canvas);

  if (capture && samples) {
    capture.read(samples);
    const pitch = detectPitch(samples, capture.context.sampleRate);
    showPitch(pitch?.frequency ?? null, pitch?.clarity);

    if (now - lastLog >= LOG_INTERVAL) {
      lastLog = now;
      console.log(pitch ? `${pitch.frequency.toFixed(2)} Hz (claridad ${pitch.clarity.toFixed(2)})` : 'sin señal');
    }
  }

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
  clarityEl.textContent = '';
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
