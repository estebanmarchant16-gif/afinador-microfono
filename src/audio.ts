/**
 * Captura del micrófono con Web Audio API.
 *
 * Cadena de audio: micrófono -> MediaStreamAudioSourceNode -> AnalyserNode.
 * El AnalyserNode no se conecta a la salida (parlantes), así evitamos
 * retroalimentación: solo lo usamos para leer las muestras.
 */

/** Tamaño del buffer de análisis. 2048 alcanza para guitarra; el bajo necesitará 4096. */
export const FFT_SIZE = 2048;

export interface MicCapture {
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
export async function startMicCapture(): Promise<MicCapture> {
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
  analyser.fftSize = FFT_SIZE;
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
