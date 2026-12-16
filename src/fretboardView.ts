/**
 * Mástil simulado en SVG, horizontal y visto como en una tablatura: la
 * 1.ª cuerda (la más aguda) arriba, la cejuela a la izquierda.
 *
 * Muestra la nota que suena en todas sus posiciones posibles (puntos
 * tenues) y resalta la más probable. También deja un rastro de las últimas
 * notas para ver el recorrido del punteo.
 */
import type { FretPosition, PlayedNote } from './lead';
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

  /**
   * Dibuja la nota actual: `alternatives` en tenue, `chosen` resaltada, y el
   * rastro de las notas anteriores cada vez más transparente.
   */
  show(chosen: FretPosition | null, alternatives: readonly FretPosition[], label: string, trail: readonly PlayedNote[]): void {
    const nodes: SVGElement[] = [];
    trail.forEach((note, i) => {
      const age = trail.length - i;
      nodes.push(
        el('circle', {
          cx: this.fretX(note.position.fret),
          cy: this.stringY(note.position.string),
          r: 7,
          class: 'trail',
          opacity: Math.max(0.12, 0.6 - age * 0.08).toFixed(2),
        }),
      );
    });
    for (const p of alternatives) {
      if (chosen && p.string === chosen.string && p.fret === chosen.fret) continue;
      nodes.push(el('circle', { cx: this.fretX(p.fret), cy: this.stringY(p.string), r: 9, class: 'alt' }));
    }
    if (chosen) {
      const x = this.fretX(chosen.fret);
      const y = this.stringY(chosen.string);
      nodes.push(el('circle', { cx: x, cy: y, r: 12, class: 'chosen' }));
      nodes.push(el('text', { x, y, class: 'chosen-label' }, label));
      this.scrollTo(x);
    }
    this.marks.replaceChildren(...nodes);
  }

  /** En pantallas angostas el mástil se desplaza para que la nota quede a la vista. */
  private scrollTo(x: number): void {
    const c = this.container;
    if (c.scrollWidth <= c.clientWidth) return;
    const left = (x / this.width) * c.scrollWidth - c.clientWidth / 2;
    c.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}
