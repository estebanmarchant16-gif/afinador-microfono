# Afinador por micrófono

Afinador cromático de instrumentos que corre en el navegador, con detección de tono en tiempo real. Hecho con **TypeScript + Web Audio API + Canvas**, sin frameworks, y empaquetado con **Vite**.

> 🚧 En desarrollo. Estado actual: **Hito 1, captura de audio y forma de onda**.

![Forma de onda en vivo](docs/hito-1.png)

## Cómo correrlo

Necesitas Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev
```

Abre la URL que muestra Vite (normalmente `http://localhost:5173`), presiona **Activar micrófono** y acepta el permiso. Habla, silba o toca una nota y verás la forma de onda moverse.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Revisa tipos y genera el sitio estático en `dist/` |
| `npm run preview` | Sirve el build de `dist/` para probarlo |

## Cómo funciona (hasta ahora)

```
Micrófono ─▶ getUserMedia ─▶ MediaStreamAudioSourceNode ─▶ AnalyserNode ─▶ Canvas
                                                       (2048 muestras)   (requestAnimationFrame)
```

- **El `AudioContext` se crea al hacer clic.** Los navegadores no dejan arrancar audio al cargar la página, así que todo parte del botón.
- **El micrófono se pide sin procesamiento** (`echoCancellation`, `noiseSuppression` y `autoGainControl` en `false`). Esos filtros están pensados para llamadas de voz y deforman la señal que un afinador necesita medir.
- **El `AnalyserNode` no se conecta a los parlantes**, así no hay retroalimentación. Solo se usa para leer las muestras con `getFloatTimeDomainData`.
- **El canvas se ajusta a la densidad de píxeles** de la pantalla para que la línea se vea nítida en pantallas retina.

## Estructura

```
src/
├── audio.ts     # permiso de micrófono y cadena de Web Audio
├── waveform.ts  # dibujo de la forma de onda en el canvas
├── main.ts      # botón, estado y bucle de animación
└── style.css
```

## Hoja de ruta

- [x] **Hito 1:** capturar el micrófono y dibujar la forma de onda
- [ ] **Hito 2:** detectar la frecuencia con autocorrelación
- [ ] **Hito 3:** convertir frecuencia a nota, octava y cents
- [ ] **Hito 4:** interfaz del afinador con aguja
- [ ] **Hito 5:** robustez con instrumentos reales (compuerta de ruido, suavizado, presets)
- [ ] **Hito 6 (opcional):** reconocimiento de acordes

## Privacidad

El audio se procesa completamente en tu navegador. Nunca se graba ni se envía a ningún servidor.

> Nota: `getUserMedia` solo funciona en `localhost` o en sitios con HTTPS.

## Licencia

[MIT](LICENSE)
