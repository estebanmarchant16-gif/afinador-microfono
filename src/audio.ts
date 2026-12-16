/**
 * Captura del micrófono con Web Audio API.
 *
 * Cadena de audio: micrófono -> MediaStreamAudioSourceNode -> AnalyserNode.
 * El AnalyserNode no se conecta a la salida (parlantes), así evitamos
 * retroalimentación: solo lo usamos para leer las muestras.
 */

/** Tamaño del buffer por defecto. 2048 alcanza para guitarra; el bajo necesita 4096 (ver instruments.ts). */
export const FFT_SIZE = 2048;

/** Una fuente de audio conectada a un AnalyserNode (micrófono o tono de prueba). */
export interface AudioCapture {
  readonly context: AudioContext;
  readonly analyser: AnalyserNode;
  /** Llena `buffer` con las muestras más recientes, en el rango [-1, 1]. */
  read(buffer: Float32Array<ArrayBuffer>): void;
  stop(): Promise<void>;
}

/**
 * Pide permiso de micrófono y arma la cadena de audio.
 * Debe llamarse desde un gesto del usuario (un clic), porque el navegador
 * no deja arrancar un AudioContext al cargar la página.
 */
export async function startMicCapture(fftSize = FFT_SIZE): Promise<AudioCapture> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Este navegador no permite acceder al micrófono (¿la página está en HTTPS?).');
  }

  // Desactivamos el procesamiento pensado para llamadas de voz: cancelación de eco,
  // supresión de ruido y control de ganancia alteran la señal que queremos medir.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });

  const context = new AudioContext();
  // Algunos navegadores crean el contexto suspendido aunque venga de un clic.
  if (context.state === 'suspended') {
    await context.resume();
  }

  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = fftSize;
  source.connect(analyser);

  return {
    context,
    analyser,
    read(buffer) {
      analyser.getFloatTimeDomainData(buffer);
    },
    async stop() {
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      await context.close();
    },
  };
}

/** Traduce los errores de getUserMedia a mensajes entendibles. */
export function describeMicError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
        return 'Permiso de micrófono denegado. Habilítalo en la configuración del navegador.';
      case 'NotFoundError':
        return 'No se encontró ningún micrófono conectado.';
      case 'NotReadableError':
        return 'El micrófono está siendo usado por otra aplicación.';
    }
  }
  return error instanceof Error ? error.message : 'Error desconocido al activar el micrófono.';
}

/**
 * Tono de prueba: osciladores del propio Web Audio conectados al mismo
 * AnalyserNode que usaría el micrófono. Sirve para verificar los detectores
 * con frecuencias conocidas antes de probar con un instrumento real.
 * Con una sola frecuencia es un tono puro; con varias, un acorde (en ese
 * caso se usa onda de sierra, que trae armónicos como una cuerda).
 * Se escucha a volumen bajo para que sepas que está sonando.
 */
export async function startTestTone(
  frequencies: number | readonly number[],
  fftSize = FFT_SIZE,
  type: OscillatorType = 'sine',
): Promise<AudioCapture> {
  const list = typeof frequencies === 'number' ? [frequencies] : frequencies;
  const context = new AudioContext();
  if (context.state === 'suspended') {
    await context.resume();
  }

  const analyser = context.createAnalyser();
  analyser.fftSize = fftSize;
  const mix = new GainNode(context, { gain: 1 / list.length });
  const volume = new GainNode(context, { gain: 0.05 });
  mix.connect(analyser);
  mix.connect(volume).connect(context.destination);

  const oscillators = list.map((frequency) => {
    const osc = new OscillatorNode(context, { type, frequency });
    osc.connect(mix);
    osc.start();
    return osc;
  });

  return {
    context,
    analyser,
    read(buffer) {
      analyser.getFloatTimeDomainData(buffer);
    },
    async stop() {
      for (const osc of oscillators) {
        osc.stop();
        osc.disconnect();
      }
      await context.close();
    },
  };
}

/**
 * Melodía de prueba: una sola voz que recorre `frequencies` en bucle, cada
 * nota de `noteSeconds` con un pequeño silencio entre notas (como al
 * puntear). Sirve para probar el reconocimiento de punteo sin guitarra.
 */
export async function startTestMelody(
  frequencies: readonly number[],
  noteSeconds = 0.45,
  fftSize = FFT_SIZE,
): Promise<AudioCapture> {
  const context = new AudioContext();
  if (context.state === 'suspended') await context.resume();

  const analyser = context.createAnalyser();
  analyser.fftSize = fftSize;
  const osc = new OscillatorNode(context, { type: 'triangle', frequency: frequencies[0] ?? 440 });
  const env = new GainNode(context, { gain: 0 });
  const volume = new GainNode(context, { gain: 0.08 });
  osc.connect(env);
  env.connect(analyser);
  env.connect(volume).connect(context.destination);

  // Se programan varias vueltas de la melodía de una vez (~3 minutos).
  const gap = 0.1;
  const start = context.currentTime + 0.05;
  const loops = Math.ceil(180 / (frequencies.length * noteSeconds));
  for (let loop = 0, i = 0; loop < loops; loop++) {
    for (const f of frequencies) {
      const t = start + i * noteSeconds;
      osc.frequency.setValueAtTime(f, t);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + 0.01);
      env.gain.setValueAtTime(1, t + noteSeconds - gap);
      env.gain.linearRampToValueAtTime(0, t + noteSeconds - gap + 0.01);
      i++;
    }
  }
  osc.start(start);

  return {
    context,
    analyser,
    read(buffer) {
      analyser.getFloatTimeDomainData(buffer);
    },
    async stop() {
      osc.stop();
      osc.disconnect();
      await context.close();
    },
  };
}
