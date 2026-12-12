/**
 * Medidor en SVG: arco de -50 a +50 cents, zona verde de ±5, marcas cada
 * 10 cents y una aguja que gira según la desviación.
 */
import { CENTS_RANGE, IN_TUNE_CENTS, centsToAngle, easeToward } from './tuning';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Pivote de la aguja y radio del arco, en unidades del viewBox (300 x 170).
const CX = 150;
const CY = 155;
const R = 130;

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** Punto del arco para un ángulo en grados (0 = arriba, positivo = derecha). */
function point(angle: number, radius: number): [number, number] {
  const rad = (angle * Math.PI) / 180;
  return [CX + radius * Math.sin(rad), CY - radius * Math.cos(rad)];
}

function arcPath(fromAngle: number, toAngle: number, radius: number): string {
  const [x1, y1] = point(fromAngle, radius);
  const [x2, y2] = point(toAngle, radius);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`;
}

export class Gauge {
  private readonly needle: SVGGElement;
  private readonly root: SVGSVGElement;
  private angle = 0;
  private targetAngle = 0;
  private lastTime: number | null = null;

  constructor(container: HTMLElement) {
    this.root = el('svg', { viewBox: '0 0 300 170', class: 'gauge', 'aria-hidden': 'true' });

    this.root.append(
      el('path', { d: arcPath(-60, 60, R), class: 'gauge-track' }),
      el('path', { d: arcPath(centsToAngle(-IN_TUNE_CENTS), centsToAngle(IN_TUNE_CENTS), R), class: 'gauge-zone' }),
    );

    // Marcas cada 10 cents; las de 0 y ±50 más largas, con número.
    for (let cents = -CENTS_RANGE; cents <= CENTS_RANGE; cents += 10) {
      const major = cents === 0 || Math.abs(cents) === CENTS_RANGE;
      const angle = centsToAngle(cents);
      const [x1, y1] = point(angle, R - (major ? 18 : 10));
      const [x2, y2] = point(angle, R + 2);
      this.root.append(el('line', { x1, y1, x2, y2, class: major ? 'gauge-tick major' : 'gauge-tick' }));
      if (major) {
        const [tx, ty] = point(angle, R - 30);
        const label = el('text', { x: tx, y: ty, class: 'gauge-label' });
        label.textContent = cents > 0 ? `+${cents}` : String(cents);
        this.root.append(label);
      }
    }
    for (const [cents, text] of [[-35, '♭'], [35, '♯']] as const) {
      const [x, y] = point(centsToAngle(cents), R - 30);
      const sign = el('text', { x, y, class: 'gauge-label sign' });
      sign.textContent = text;
      this.root.append(sign);
    }

    this.needle = el('g', { class: 'gauge-needle' });
    this.needle.append(
      el('line', { x1: CX, y1: CY, x2: CX, y2: CY - R + 6 }),
      el('circle', { cx: CX, cy: CY, r: 6 }),
    );
    this.root.append(this.needle);
    container.prepend(this.root);
  }

  /** Fija la desviación a mostrar; null deja la aguja en reposo al centro. */
  set(cents: number | null): void {
    this.targetAngle = cents === null ? 0 : centsToAngle(cents);
  }

  /** Avanza la animación; se llama en cada frame. */
  update(now: number): void {
    const dt = this.lastTime === null ? 0 : now - this.lastTime;
    this.lastTime = now;
    this.angle = easeToward(this.angle, this.targetAngle, dt);
    this.needle.setAttribute('transform', `rotate(${this.angle.toFixed(2)} ${CX} ${CY})`);
  }
}
