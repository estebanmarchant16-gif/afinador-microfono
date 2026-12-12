# Afinador por micrófono

Afinador cromático de instrumentos que corre en el navegador, con detección de tono en tiempo real. Hecho con **TypeScript + Web Audio API + Canvas**, sin frameworks, y empaquetado con **Vite**.

> 🚧 En desarrollo. Estado actual: **Hito 2, detección de frecuencia por autocorrelación**.

![Frecuencia y forma de onda en vivo](docs/captura.png)

## Cómo correrlo

Necesitas Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev
```

Abre la URL que muestra Vite (normalmente `http://localhost:5173`), presiona **Activar micrófono** y acepta el permiso. Silba o toca una nota y verás la forma de onda y la frecuencia en Hz (también se imprime en la consola del navegador).

Sin instrumento a mano, usa **Tono de prueba**: genera una onda senoidal de la frecuencia que escribas con un oscilador de Web Audio, la pasa por el mismo detector y la reproduce a volumen bajo.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Revisa tipos y genera el sitio estático en `dist/` |
| `npm test` | Corre los tests del detector de frecuencia |
| `npm run preview` | Sirve el build de `dist/` para probarlo |

## Cómo funciona (hasta ahora)

```
Micrófono ─▶ getUserMedia ─▶ MediaStreamAudioSourceNode ─┐
                                                         ├─▶ AnalyserNode ─▶ 2048 muestras ─┬─▶ Canvas (forma de onda)
Tono de prueba ─▶ OscillatorNode ────────────────────────┘                                  └─▶ Autocorrelación ─▶ Hz
```

### Por qué autocorrelación y no FFT

La resolución de una FFT es la frecuencia de muestreo dividida por el tamaño del buffer: con 44 100 Hz y 2048 muestras, cada bin mide unos **21,5 Hz**. Entre un Mi grave de guitarra (82,4 Hz) y la nota vecina hay solo unos 5 Hz, así que la FFT sola no los distingue.

La autocorrelación trabaja en el dominio del tiempo. Una señal periódica se parece a sí misma desplazada exactamente un período, así que comparamos el buffer consigo mismo para cada desplazamiento (*lag*) y buscamos dónde coincide mejor:

1. **Compuerta de silencio.** Si el RMS del buffer es muy bajo, no hay nada que medir y se muestra "—".
2. **Correlación normalizada** para cada lag entre `sampleRate / 1400 Hz` y `sampleRate / 40 Hz` (limitado a la mitad del buffer). Normalizar deja cada valor entre -1 y 1, sin importar el volumen.
3. **Primer pico fuerte.** Entre los máximos locales se elige el de lag más corto que llegue al 90 % del mejor. Si se eligiera siempre el más alto, a veces ganaría el de dos períodos y la nota saldría una octava abajo.
4. **Interpolación parabólica** entre el pico y sus dos vecinos para obtener un lag fraccionario. Sin esto, a 1300 Hz el lag es ~34 muestras y redondear a entero significaría errores de hasta 25 cents.
5. **Frecuencia = sampleRate / lag**.

### Precisión medida

Los tests (`src/pitch.test.ts`) generan tonos conocidos y exigen un error menor a **±1 cent** (un semitono son 100 cents):

- Tonos puros de 55 Hz a 1318,5 Hz, a 44,1 kHz y 48 kHz. En un barrido de 45 a 1400 Hz el peor error fue **0,05 cents**.
- Tonos con armónicos donde el segundo armónico es más fuerte que la fundamental (el caso típico de error de octava): la nota no salta de octava.
- Silencio y ruido blanco devuelven "sin señal" en vez de un número inventado.

Con un buffer de 2048 muestras, la nota más grave detectable es de unos 43 Hz a 44,1 kHz (47 Hz a 48 kHz): caben las cuerdas de guitarra, pero el Mi grave del bajo (41 Hz) necesitará un buffer más grande.

### Detalles de la captura

- **El `AudioContext` se crea al hacer clic.** Los navegadores no dejan arrancar audio al cargar la página, así que todo parte del botón.
- **El micrófono se pide sin procesamiento** (`echoCancellation`, `noiseSuppression` y `autoGainControl` en `false`). Esos filtros están pensados para llamadas de voz y deforman la señal que un afinador necesita medir.
- **El `AnalyserNode` no se conecta a los parlantes**, así no hay retroalimentación. Solo se usa para leer las muestras con `getFloatTimeDomainData`.
- **El canvas se ajusta a la densidad de píxeles** de la pantalla para que la línea se vea nítida en pantallas retina.

## Estructura

```
src/
├── audio.ts     # micrófono, tono de prueba y cadena de Web Audio
├── pitch.ts     # detector de frecuencia por autocorrelación
├── pitch.test.ts
├── waveform.ts  # dibujo de la forma de onda en el canvas
├── main.ts      # botón, estado y bucle de animación
└── style.css
```

## Hoja de ruta

- [x] **Hito 1:** capturar el micrófono y dibujar la forma de onda
- [x] **Hito 2:** detectar la frecuencia con autocorrelación
- [ ] **Hito 3:** convertir frecuencia a nota, octava y cents
- [ ] **Hito 4:** interfaz del afinador con aguja
- [ ] **Hito 5:** robustez con instrumentos reales (compuerta de ruido, suavizado, presets)
- [ ] **Hito 6 (opcional):** reconocimiento de acordes

## Privacidad

El audio se procesa completamente en tu navegador. Nunca se graba ni se envía a ningún servidor.

> Nota: `getUserMedia` solo funciona en `localhost` o en sitios con HTTPS.

## Licencia

[MIT](LICENSE)
