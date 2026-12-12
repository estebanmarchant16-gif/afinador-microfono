/**
 * Dibuja la forma de onda (dominio del tiempo) en un canvas.
 */

export interface WaveformColors {
  background: string;
  grid: string;
  line: string;
}

const DEFAULT_COLORS: WaveformColors = {
  background: '#11151c',
  grid: '#232a36',
  line: '#4ade80',
};

/**
 * Ajusta el tamaño interno del canvas a su tamaño en pantalla y a la
 * densidad de píxeles, para que la línea se vea nítida en pantallas retina.
 */
export function fitCanvasToDisplay(canvas: HTMLCanvasElement): void {
  const dpr = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

export function drawWaveform(
  ctx: CanvasRenderingContext2D,
  samples: Float32Array | null,
  colors: WaveformColors = DEFAULT_COLORS,
): void {
  const { width, height } = ctx.canvas;
  const mid = height / 2;

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);

  // Línea central (silencio) y referencias a ±50 % de amplitud.
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const y of [mid, height * 0.25, height * 0.75]) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  if (!samples || samples.length === 0) return;

  ctx.strokeStyle = colors.line;
  ctx.lineWidth = Math.max(1.5, (window.devicePixelRatio || 1) * 1.5);
  ctx.lineJoin = 'round';
  ctx.beginPath();

  const step = width / (samples.length - 1);
  for (let i = 0; i < samples.length; i++) {
    const x = i * step;
    // Las muestras van de -1 a 1; las llevamos a coordenadas del canvas (y crece hacia abajo).
    const y = mid - (samples[i] ?? 0) * mid;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}
