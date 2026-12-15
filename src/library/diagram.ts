/**
 * Diagrama de diapasón en SVG: cuerdas verticales (la más grave a la
 * izquierda), trastes horizontales, puntos con el número de dedo, cejilla,
 * y marcas "x" (no se toca) y "o" (al aire) sobre la cejuela.
 */
import { highestFret, lowestFret, type ChordShape, type FretboardInstrument } from './fretboard';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VISIBLE_FRETS = 5;
const SPACING_X = 18;
const SPACING_Y = 22;
const LEFT = 26;
const TOP = 30;

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Primer traste que muestra el diagrama: 1 si todo cabe cerca de la cejuela. */
export function baseFret(shape: ChordShape): number {
  return highestFret(shape) <= VISIBLE_FRETS ? 1 : lowestFret(shape);
}

export function createChordDiagram(instrument: FretboardInstrument, shape: ChordShape, title: string): SVGSVGElement {
  const strings = instrument.tuning.length;
  const width = LEFT + (strings - 1) * SPACING_X + 18;
  const height = TOP + VISIBLE_FRETS * SPACING_Y + 10;
  const base = baseFret(shape);
  const right = LEFT + (strings - 1) * SPACING_X;
  const bottom = TOP + VISIBLE_FRETS * SPACING_Y;
  const x = (s: number) => LEFT + s * SPACING_X;
  const y = (fret: number) => TOP + (fret - base + 0.5) * SPACING_Y;

  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chord-diagram', role: 'img' });
  svg.append(el('title', {}, title));

  // Trastes y cuerdas.
  for (let f = 0; f <= VISIBLE_FRETS; f++) {
    svg.append(el('line', { x1: LEFT, x2: right, y1: TOP + f * SPACING_Y, y2: TOP + f * SPACING_Y, class: 'fret' }));
  }
  for (let s = 0; s < strings; s++) {
    svg.append(el('line', { x1: x(s), x2: x(s), y1: TOP, y2: bottom, class: 'string' }));
  }
  if (base === 1) {
    svg.append(el('rect', { x: LEFT - 1, y: TOP - 4, width: right - LEFT + 2, height: 5, class: 'nut' }));
  } else {
    svg.append(el('text', { x: LEFT - 8, y: y(base), class: 'fret-label' }, `${base}`));
  }

  // Cejilla.
  if (shape.barre) {
    const { fret, from, to } = shape.barre;
    svg.append(
      el('rect', {
        x: x(from) - 7,
        y: y(fret) - 7,
        width: x(to) - x(from) + 14,
        height: 14,
        rx: 7,
        class: 'barre',
      }),
    );
  }

  shape.frets.forEach((fret, s) => {
    if (fret === null) {
      svg.append(el('text', { x: x(s), y: TOP - 12, class: 'marker' }, '×'));
    } else if (fret === 0) {
      svg.append(el('circle', { cx: x(s), cy: TOP - 13, r: 4.5, class: 'open' }));
    } else {
      const onBarre = shape.barre && shape.barre.fret === fret && s >= shape.barre.from && s <= shape.barre.to;
      if (!onBarre) svg.append(el('circle', { cx: x(s), cy: y(fret), r: 7, class: 'dot' }));
      const finger = shape.fingers[s];
      // En la cejilla basta con un número, sobre la primera cuerda que cubre.
      if (finger && (!onBarre || s === shape.barre!.from)) {
        svg.append(el('text', { x: x(s), y: y(fret), class: 'finger' }, String(finger)));
      }
    }
  });

  return svg;
}
