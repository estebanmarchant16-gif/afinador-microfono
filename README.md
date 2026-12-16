# Afinador por micrófono

Afinador cromático de instrumentos, **detector de acordes**, **reconocimiento de punteo** sobre un mástil y **biblioteca de acordes** con diagramas, que corre en el navegador, en tiempo real. Hecho con **TypeScript + Web Audio API + Canvas**, sin frameworks, y empaquetado con **Vite**.

**[▶ Probar la demo](https://estebanmarchant16-gif.github.io/afinador-microfono/)**: pide permiso de micrófono, y el audio nunca sale de tu navegador.

[![Tests y despliegue](https://github.com/estebanmarchant16-gif/afinador-microfono/actions/workflows/deploy.yml/badge.svg)](https://github.com/estebanmarchant16-gif/afinador-microfono/actions/workflows/deploy.yml)

| Afinador | Acordes |
| --- | --- |
| ![Afinador en modo guitarra indicando La2 a -32 cents](docs/captura.png) | ![Detector de acordes reconociendo La menor](docs/acordes.png) |
| **Punteo** | **Biblioteca** |
| ![Punteo: Sol4 en la 2.ª cuerda, traste 8, con la tablatura de una pentatónica](docs/punteo.png) | ![Biblioteca mostrando Fa mayor con dos digitaciones](docs/biblioteca.png) |

## Cómo correrlo

Necesitas Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev
```

Abre la URL que muestra Vite (normalmente `http://localhost:5173`), presiona **Activar micrófono** y acepta el permiso. Toca o silba una nota. Verás la nota más cercana en grande (p. ej. **La4**) y una aguja que marca cuántos cents está desafinada, de -50 a +50. La aguja y la nota se ponen **verdes** dentro de ±5 cents, **amarillas** hasta ±15 y **rojas** más allá, y un texto te dice si tienes que subir o bajar. Debajo están la frecuencia medida, la frecuencia objetivo, la notación inglesa (A4) y la claridad de la señal. El resumen también se imprime en la consola del navegador.

En el modo **Acordes**, rasguea un acorde y verás su nombre (p. ej. **Lam**, *La menor (Am)*), un gráfico con la energía de cada una de las 12 notas, la nota del bajo y qué tan bien coincide. Debajo aparecen los **diagramas** para tocarlo. Con **Acorde de prueba** puedes escuchar y probar los 96 acordes de la biblioteca sin instrumento.

En **Punteo**, toca notas sueltas: verás la nota, en qué **cuerda y traste** se toca más probablemente, las otras posiciones donde existe esa misma nota, todo sobre un **mástil simulado**, y una **tablatura** que se va escribiendo con lo que tocas. **Riff de prueba** toca la pentatónica de La menor para verlo sin guitarra.

En **Biblioteca** eliges nota y tipo y ves todas las digitaciones de guitarra de ese acorde (abiertas y con cejilla), con los dedos, y puedes escucharlas con **▶ Escuchar**.

Elige tu **instrumento** para ver sus cuerdas al aire (se resalta la que estás tocando) y ajusta el **suavizado**: *Rápido* responde al instante, *Estable* deja la aguja quieta pero tarda un poco más. Los ajustes se recuerdan en el navegador.

Sin instrumento a mano, usa **Tono de prueba**: genera una onda senoidal de la frecuencia que escribas con un oscilador de Web Audio, la pasa por el mismo detector y la reproduce a volumen bajo.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Revisa tipos y genera el sitio estático en `dist/` |
| `npm test` | Corre los tests (detector, notas, medidor, estabilizador, presets y acordes) |
| `npm run preview` | Sirve el build de `dist/` para probarlo |

## Cómo funciona (hasta ahora)

```
Micrófono ─▶ getUserMedia ─▶ MediaStreamAudioSourceNode ─┐
                                                         ├─▶ AnalyserNode ─▶ 2048 muestras ─┬─▶ Canvas (forma de onda)
Tono de prueba ─▶ OscillatorNode ────────────────────────┘                                  └─▶ Autocorrelación ─▶ Estabilizador ─▶ Nota + cents ─▶ Aguja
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

Con un buffer de 2048 muestras, la nota más grave detectable es de unos 43 Hz a 44,1 kHz (47 Hz a 48 kHz): caben las cuerdas de guitarra, pero el Mi grave del bajo (41 Hz) necesita el buffer de 4096 que usan los presets de bajo y cromático.

### De frecuencia a nota

Con La4 = 440 Hz como referencia, la distancia en semitonos es:

```
n = 12 · log2(f / 440)
```

Se redondea `n` para obtener la nota más cercana. Sumándole 69 queda su número MIDI, el nombre sale del índice módulo 12 (`Do, Do#, Re, …, Si`) y la octava de la división entera (`midi / 12 - 1`), así que Do4 es el Do central y La4 = 440 Hz. La desviación respecto a esa nota es:

```
cents = 1200 · log2(f_medida / f_nota)
```

Un semitono son 100 cents, por lo que la desviación siempre queda entre -50 y +50; positivo significa que la nota está alta. Un afinador se considera afinado dentro de ±5 cents. La referencia de 440 Hz es un parámetro, listo para afinaciones como La = 442 Hz.

Los tests de `src/notes.test.ts` revisan las cuerdas de guitarra al aire, sostenidos, el paso de Si a Do (cambio de octava), desviaciones conocidas y el salto a la nota vecina pasado el medio semitono. Además, `src/pitch.test.ts` pasa por toda la cadena tonos con armónicos de las seis cuerdas, que deben leerse como la nota correcta con menos de 1 cent de error.

### La interfaz

- **Medidor en SVG** (`src/gauge.ts`): un arco de -50 a +50 cents con marcas cada 10, una zona verde de ±5 cents y los símbolos ♭ y ♯ a cada lado. Al ser vectorial se ve nítido en cualquier pantalla.
- **Aguja animada**: no salta de una lectura a la siguiente. Avanza hacia el valor nuevo con un suavizado exponencial que depende del tiempo transcurrido y no de los FPS, así se mueve igual en una pantalla de 60 Hz que en una de 120 Hz. Este suavizado es solo visual; el de la medición viene en el Hito 5.
- **Colores y texto de estado** (`src/tuning.ts`): verde/"Afinado" dentro de ±5 cents, amarillo hasta ±15 y rojo más allá, con "Bajo: sube" o "Alto: baja" según el signo. Esta lógica no toca el DOM y tiene sus propios tests.
- Sin señal, la aguja vuelve al centro atenuada y la nota muestra "—".

### Instrumentos reales

Un tono generado es fácil; una cuerda real tiene armónicos, un ataque caótico y ruido de fondo. Este hito ataca eso:

- **Estabilizador** (`src/stabilizer.ts`): cada lectura del detector pasa por un **filtro de mediana** sobre las últimas N lecturas. Un salto de octava suelto (un 220 Hz entre varios 110 Hz) nunca llega a la pantalla. Si la lectura nueva se aleja más de 80 cents durante la mitad de la ventana, se asume un cambio de nota real y el historial se reinicia para responder rápido.
- **Ataque ignorado**: los primeros 80 ms desde que aparece la señal se descartan, porque el golpe de la púa no tiene una altura definida.
- **Retención**: si la señal se pierde un instante, la última nota se mantiene atenuada durante 400 ms en vez de parpadear a "—".
- **Suavizado configurable**: ventana de mediana de 3, 7 o 15 lecturas. Mucho filtrado da una aguja estable pero perezosa; poco, una aguja nerviosa. Lo mejor depende del instrumento y de quien toca, así que se elige en pantalla.
- **Presets por instrumento** (`src/instruments.ts`):

  | Instrumento | Cuerdas | Rango buscado | Buffer |
  | --- | --- | --- | --- |
  | Cromático | — | 40 – 1400 Hz | 4096 |
  | Guitarra | Mi2 La2 Re3 Sol3 Si3 Mi4 | 70 – 1400 Hz | 2048 |
  | Bajo | Mi1 La1 Re2 Sol2 | 35 – 450 Hz | 4096 |
  | Ukelele | Sol4 Do4 Mi4 La4 | 220 – 1400 Hz | 2048 |
  | Violín | Sol3 Re4 La4 Mi5 | 180 – 1400 Hz | 2048 |

  Acotar el rango descarta frecuencias imposibles para el instrumento y reduce el cálculo. El buffer de 4096 permite que quepan dos períodos del Mi grave del bajo (41 Hz); un test verifica que cada preset cumpla esa condición a 48 kHz.

**Costo:** en un computador de escritorio una detección toma ~1,5 ms con 2048 muestras y ~4,7 ms con 4096, dentro de los 16 ms que dura un frame a 60 fps.

**Con ruido de fondo:** con ruido blanco a ~18 dB de relación señal/ruido, cada lectura aislada queda dentro de ±10 cents, y la mediana de 15 lecturas (el modo *Estable*) dentro de ±2 cents. Ambos casos están cubiertos por tests.

### Detector de acordes

La autocorrelación busca **un** período, y un acorde son varias notas a la vez, así que este modo usa otro camino: el **espectro**.

```
AnalyserNode (FFT de 16384 muestras) ─▶ picos ─▶ cromagrama (12 notas) ─▶ comparación con plantillas ─▶ votación ─▶ acorde
```

1. **FFT grande.** Con 16384 muestras a 48 kHz cada bin mide ~2,9 Hz; Mi2 y Fa2 están a ~5 Hz, así que las notas graves quedan separadas. A cambio, la ventana dura ~0,35 s, que para un acorde rasgueado está bien.
2. **Picos refinados.** Se toman los máximos locales del espectro (en dB pasados a escala lineal) entre 65 y 2000 Hz y se refina su frecuencia con interpolación parabólica.
3. **Supresión de armónicos.** El 3.er armónico de un Do suena como un Sol y el 5.º como un Mi. Si un pico es múltiplo entero (2× a 8×) de un pico más grave y fuerte, pesa solo un 25 %.
4. **Cromagrama.** La magnitud de cada pico se suma a su clase de nota (Do, Do#, … Si), sin importar la octava, y se normaliza.
5. **Plantillas.** 96 acordes: 12 fundamentales × 8 tipos (mayor, menor, 7, maj7, m7, sus2, sus4, dim). Se mide la similitud coseno de cada plantilla con el cromagrama, con dos ajustes:
   - Una tétrada (Sol7) solo le gana a su tríada (Sol) si la supera por un margen, para que un armónico suelto no agregue una séptima.
   - El **bajo** (la nota más grave con energía) suma un bono a los acordes con esa fundamental. Desempata acordes con las mismas notas: Do-Fa-Sol es **Dosus4** con Do abajo y **Fasus2** con Fa abajo.
6. **Votación.** Se muestra el acorde que gana la mayoría de las últimas 12 detecciones (~0,2 s), para que el nombre no parpadee.

**Cómo se probó:** `src/chords.test.ts` sintetiza 25 digitaciones abiertas de guitarra con armónicos que imitan una cuerda pulsada (amplitud ~1/n según el punto de pulsación, fase y volumen al azar). Las 25 se reconocen en tres rasgueos distintos. Un barrido con esas digitaciones transpuestas 1 a 4 trastes (como con cejilla) exige al menos 95 % de acierto; los únicos errores observados son tétradas leídas como su tríada (Sol#7 → Sol#), nunca una fundamental equivocada. En Chromium, con la FFT real del navegador y el acorde de prueba, los 25 acordes se reconocen bien.

### Reconocimiento de punteo

El micrófono solo oye la **altura** de la nota, y en guitarra la misma altura existe en varios lugares: un Mi4 es la 1.ª cuerda al aire, la 2.ª en el traste 5, la 3.ª en el 9 y la 4.ª en el 14. Por eso este modo (`src/lead.ts`) no adivina a ciegas:

1. La altura se detecta con la misma autocorrelación del afinador, con un estabilizador más rápido (mediana de 3 lecturas, 40 ms de ataque) para no perder notas seguidas.
2. `positionsFor()` calcula **todas** las posiciones de esa nota a partir de la afinación. En el mástil se ven como círculos punteados.
3. `choosePosition()` elige la **más probable** con un modelo simple de la mano:
   - Al empezar, la de traste más bajo.
   - Después, la mano se estima en el traste más bajo de las últimas 3 notas pisadas y cubre 4 trastes. Gana la posición que obliga a moverla menos, con un costo extra por saltar de cuerda.
   - Las cuerdas al aire son baratas en primera posición y caras en la parte alta del mástil.
4. `LeadTracker` agrega una nota al historial cuando cambia la altura o cuando vuelve a sonar después de un silencio. `toTab()` lo escribe como **tablatura**.

El mástil (`src/fretboardView.ts`) se dibuja en SVG como una tablatura, con la 1.ª cuerda arriba. Lleva marcas en los trastes 3, 5, 7, 9, 12 y 15 y un rastro de las últimas notas. En celulares se desplaza solo hasta la nota.

Un test verifica que, empezando en el traste 5, la pentatónica de La menor sale exactamente en la **caja 1** que usa cualquier guitarrista. **Límite honesto:** es una estimación. Si tocas la misma nota en otra cuerda a propósito, el micrófono no puede saberlo, pero las demás posiciones siempre quedan a la vista.

### Biblioteca de acordes

`src/library/` modela **instrumento + afinación + digitaciones**, no "acordes de guitarra" sueltos:

- `fretboard.ts`: un `FretboardInstrument` (notas MIDI de las cuerdas al aire, de grave a agudo) y un `ChordShape` (traste y dedo por cuerda, cejilla opcional).
- `guitar.ts`: 208 digitaciones para los 96 acordes (12 notas × 8 tipos).
  - 29 acordes abiertos clásicos, escritos a mano con sus dedos.
  - **Formas móviles** con cejilla: forma de Mi (fundamental en la 6.ª cuerda) y forma de La (en la 5.ª). Una plantilla por tipo se desplaza por el mástil y genera las 12 fundamentales. En el traste 0 la cejilla desaparece y queda la versión abierta.
- `diagram.ts`: el diagrama en SVG (cuerdas, trastes, cejuela o número de traste, dedos, cejilla, × y ○).
- `play.ts`: reproduce una digitación como un rasgueo, con las cuerdas escalonadas 35 ms y un decaimiento como el de una cuerda pulsada.

**Validación** (`library.test.ts`): cada digitación se convierte en notas a partir de la afinación y se verifica que suene **exactamente** las notas de su acorde, sin ninguna ajena; en tétradas se permite omitir la quinta. También se verifica que la nota más grave sea la fundamental, que entre en 5 trastes y que cada cuerda pisada tenga dedo. Además, el detector se prueba con las 208 digitaciones sintetizadas: reconoce el 98,7 % exacto, y los errores son siempre tétradas leídas como su tríada.

**Sumar ukelele** es agregar un `FretboardInstrument` con afinación `[67, 60, 64, 69]` (Sol Do Mi La) y sus digitaciones a `LIBRARIES` en `src/library/index.ts`. El diagrama se adapta solo a 4 cuerdas.

**Límites honestos:** no es Shazam (no reconoce canciones, sino el acorde que suena ahora). Acordes con muchas tensiones (9, 11, 13), inversiones poco claras o mucho ruido de fondo pueden confundirse. Una sola nota no se reporta como acorde.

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
├── notes.ts     # frecuencia a nota, octava y cents
├── notes.test.ts
├── tuning.ts    # cents a ángulo, colores y estado (sin DOM)
├── tuning.test.ts
├── gauge.ts     # medidor SVG con aguja animada
├── stabilizer.ts # mediana, ataque y retención de lecturas
├── stabilizer.test.ts
├── instruments.ts # presets de guitarra, bajo, ukelele y violín
├── instruments.test.ts
├── fft.ts       # FFT radix-2 + ventana de Blackman (para tests)
├── chroma.ts    # picos del espectro, cromagrama y bajo
├── chords.ts    # plantillas de acordes, puntuación y votación
├── chords.test.ts
├── lead.ts      # posiciones en el mástil, modelo de la mano, tablatura
├── lead.test.ts
├── fretboardView.ts # mástil simulado en SVG
├── library/     # biblioteca: modelo de mástil, guitarra, diagramas SVG, rasgueo
├── testing/     # síntesis de guitarra y digitaciones para los tests
├── waveform.ts  # dibujo de la forma de onda en el canvas
├── main.ts      # botón, estado y bucle de animación
└── style.css
```

## Hoja de ruta

- [x] **Hito 1:** capturar el micrófono y dibujar la forma de onda
- [x] **Hito 2:** detectar la frecuencia con autocorrelación
- [x] **Hito 3:** convertir frecuencia a nota, octava y cents
- [x] **Hito 4:** interfaz del afinador con aguja
- [x] **Hito 5:** robustez con instrumentos reales (compuerta de ruido, suavizado, presets)
- [x] **Hito 6a:** reconocimiento de acordes
- [x] **Hito 6b:** biblioteca de acordes con diagramas de diapasón (guitarra)
- [x] **Hito 7:** reconocimiento de punteo con mástil simulado y tablatura
- [ ] Ukelele y otras afinaciones en la biblioteca

## Despliegue

El sitio se publica en **GitHub Pages** con GitHub Actions (`.github/workflows/deploy.yml`):

- En cada pull request se corren el chequeo de tipos, los tests y el build.
- En cada push a `main`, además, se sube `dist/` y se publica en `https://estebanmarchant16-gif.github.io/afinador-microfono/`.

Vite usa `base: './'` (rutas relativas), así que el mismo build funciona en la subruta de GitHub Pages, en Vercel o en cualquier hosting estático. Pages incluye HTTPS, que `getUserMedia` exige.

## Privacidad

El audio se procesa completamente en tu navegador. Nunca se graba ni se envía a ningún servidor.

> Nota: `getUserMedia` solo funciona en `localhost` o en sitios con HTTPS.

## Licencia

[MIT](LICENSE)
