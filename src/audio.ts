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
 * Tono de prueba: un oscilador del propio Web Audio conectado al mismo
 * AnalyserNode que usaría el micrófono. Sirve para verificar el detector
 * con una frecuencia conocida antes de probar con un instrumento real.
 * Se escucha a volumen bajo para que sepas que está sonando.
 */
export async function startTestTone(frequency: number, fftSize = FFT_SIZE): Promise<AudioCapture> {
  const context = new AudioContext();
  if (context.state === 'suspended') {
    await context.resume();
  }

  const oscillator = new OscillatorNode(context, { type: 'sine', frequency });
  const analyser = context.createAnalyser();
  analyser.fftSize = fftSize;
  const volume = new GainNode(context, { gain: 0.05 });

  oscillator.connect(analyser);
  oscillator.connect(volume).connect(context.destination);
  oscillator.start();

  return {
    context,
    analyser,
    read(buffer) {
      analyser.getFloatTimeDomainData(buffer);
    },
    async stop() {
      oscillator.stop();
      oscillator.disconnect();
      await context.close();
    },
  };
}
