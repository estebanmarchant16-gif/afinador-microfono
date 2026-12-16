/**
 * Mástil simulado en SVG, horizontal y visto como en una tablatura: la
 * 1.ª cuerda (la más aguda) arriba, la cejuela a la izquierda.
 *
 * Muestra solo la nota que suena en este momento, en su posición más
 * probable. Sin señal, el mástil queda vacío.
 */
import type { FretPosition } from './lead';
import type { FretboardInstrument } from './library/fretboard';

const SVG_NS = 'http://www.w3.org/2000/svg';
const NUT_X = 44;
const FRET_W = 50;
const TOP = 22;
const STRING_GAP = 22;
/** Trastes con marca en el diapasón (y doble en el 12). */
const INLAYS = [3, 5, 7, 9, 15];

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

export class FretboardView {
  private readonly marks: SVGGElement;
  private readonly zone: SVGRectElement;
  private readonly boardTop: number;
  private readonly boardHeight: number;
  private readonly strings: number;
  private readonly container: HTMLElement;
  private readonly width: number;

  constructor(container: HTMLElement, instrument: FretboardInstrument, stringNames: readonly string[]) {
    this.strings = instrument.tuning.length;
    this.container = container;
    const width = NUT_X + instrument.frets * FRET_W + 12;
    this.width = width;
    const height = TOP + (this.strings - 1) * STRING_GAP + 34;
    const bottom = TOP + (this.strings - 1) * STRING_GAP;

    const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'fretboard', role: 'img', 'aria-label': 'Mástil de guitarra' });
    svg.append(el('rect', { x: NUT_X, y: TOP - 8, width: instrument.frets * FRET_W, height: bottom - TOP + 16, class: 'board' }));
    this.boardTop = TOP - 12;
    this.boardHeight = bottom - TOP + 24;
    this.zone = el('rect', { x: 0, y: this.boardTop, width: 0, height: this.boardHeight, rx: 6, class: 'zone' });
    svg.append(this.zone);

    for (const f of INLAYS.filter((f) => f <= instrument.frets)) {
      svg.append(el('circle', { cx: this.fretX(f), cy: (TOP + bottom) / 2, r: 6, class: 'inlay' }));
    }
    if (instrument.frets >= 12) {
      svg.append(el('circle', { cx: this.fretX(12), cy: TOP + STRING_GAP * 1.5, r: 6, class: 'inlay' }));
      svg.append(el('circle', { cx: this.fretX(12), cy: bottom - STRING_GAP * 1.5, r: 6, class: 'inlay' }));
    }

    for (let f = 1; f <= instrument.frets; f++) {
      const x = NUT_X + f * FRET_W;
      svg.append(el('line', { x1: x, x2: x, y1: TOP - 8, y2: bottom + 8, class: 'fretwire' }));
      svg.append(el('text', { x: this.fretX(f), y: bottom + 24, class: 'fret-number' }, String(f)));
    }
    svg.append(el('rect', { x: NUT_X - 5, y: TOP - 8, width: 6, height: bottom - TOP + 16, class: 'nut' }));

    for (let s = 0; s < this.strings; s++) {
      const y = this.stringY(s);
      // Las cuerdas graves, más gruesas.
      svg.append(el('line', { x1: NUT_X, x2: width - 12, y1: y, y2: y, class: 'gstring', 'stroke-width': s === 0 ? 2.2 : s < 3 ? 1.6 : 1 }));
      svg.append(el('text', { x: 12, y, class: 'string-name' }, stringNames[s]!));
    }

    this.marks = el('g', {});
    svg.append(this.marks);
    container.replaceChildren(svg);
  }

  /** Centro de un traste (el 0 se dibuja a la izquierda de la cejuela). */
  private fretX(fret: number): number {
    return fret === 0 ? NUT_X - 18 : NUT_X + (fret - 0.5) * FRET_W;
  }

  /** La cuerda 0 (la más grave) va abajo. */
  private stringY(string: number): number {
    return TOP + (this.strings - 1 - string) * STRING_GAP;
  }

  /** Sombrea la zona del mástil donde se buscan las notas (trastes from a to, 0 = al aire). */
  setZone(from: number, to: number): void {
    const x1 = from === 0 ? NUT_X - 34 : NUT_X + (from - 1) * FRET_W;
    const x2 = NUT_X + to * FRET_W;
    this.zone.setAttribute('x', String(x1));
    this.zone.setAttribute('width', String(x2 - x1));
    this.scrollTo((x1 + x2) / 2);
  }

  /** Dibuja la nota que suena ahora, o limpia el mástil si es null. */
  show(position: FretPosition | null, label: string): void {
    if (!position) {
      this.marks.replaceChildren();
      return;
    }
    const x = this.fretX(position.fret);
    const y = this.stringY(position.string);
    this.marks.replaceChildren(
      el('circle', { cx: x, cy: y, r: 12, class: 'chosen' }),
      el('text', { x, y, class: 'chosen-label' }, label),
    );
    this.scrollTo(x);
  }

  /** En pantallas angostas el mástil se desplaza para que la nota quede a la vista. */
  private scrollTo(x: number): void {
    const c = this.container;
    if (c.scrollWidth <= c.clientWidth) return;
    const left = (x / this.width) * c.scrollWidth - c.clientWidth / 2;
    c.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}
