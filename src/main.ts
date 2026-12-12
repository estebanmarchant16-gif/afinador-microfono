import './style.css';
import { describeMicError, startMicCapture, type MicCapture } from './audio';
import { drawWaveform, fitCanvasToDisplay } from './waveform';

const canvas = document.querySelector<HTMLCanvasElement>('#waveform');
const button = document.querySelector<HTMLButtonElement>('#toggle');
const statusEl = document.querySelector<HTMLParagraphElement>('#status');

if (!canvas || !button || !statusEl) {
  throw new Error('Faltan elementos en index.html');
}

const ctx = canvas.getContext('2d');
if (!ctx) {
  throw new Error('El navegador no soporta Canvas 2D');
}

let capture: MicCapture | null = null;
let samples: Float32Array<ArrayBuffer> | null = null;
let frameId = 0;

function setStatus(text: string, isError = false): void {
  statusEl!.textContent = text;
  statusEl!.classList.toggle('error', isError);
}

function render(): void {
  fitCanvasToDisplay(canvas!);
  if (capture && samples) {
    capture.read(samples);
  }
  drawWaveform(ctx!, samples);
  frameId = requestAnimationFrame(render);
}

async function start(): Promise<void> {
  button!.disabled = true;
  setStatus('Pidiendo permiso de micrófono…');
  try {
    capture = await startMicCapture();
    samples = new Float32Array(capture.analyser.fftSize);
    setStatus(`Escuchando · ${capture.context.sampleRate} Hz · buffer de ${samples.length} muestras`);
    button!.textContent = 'Detener micrófono';
  } catch (error) {
    capture = null;
    samples = null;
    setStatus(describeMicError(error), true);
  } finally {
    button!.disabled = false;
  }
}

async function stop(): Promise<void> {
  const current = capture;
  capture = null;
  samples = null;
  button!.textContent = 'Activar micrófono';
  setStatus('Micrófono apagado');
  await current?.stop();
}

button.addEventListener('click', () => {
  void (capture ? stop() : start());
});

// El canvas se dibuja siempre (línea plana sin micrófono), así la página no se ve vacía.
frameId = requestAnimationFrame(render);
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frameId);
  void capture?.stop();
});
