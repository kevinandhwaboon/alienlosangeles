import type { Ground } from '../levels/highTide';
import { h } from './dom';

/** Every stop of the E Line from the beach to the university, in order. */
const LINE: { name: string; ground?: Ground }[] = [
  { name: 'Downtown Santa Monica', ground: 'colorado' }, { name: '17th St/SMC' }, { name: '26th St/Bergamot', ground: 'bergamot' }, { name: 'Expo/Bundy' }, { name: 'Expo/Sepulveda' }, { name: 'Westwood/Rancho Park' }, { name: 'Palms' },
  { name: 'Culver City', ground: 'culver' }, { name: 'La Cienega/Jefferson' }, { name: 'Expo/La Brea' }, { name: 'Farmdale' }, { name: 'Expo/Crenshaw' }, { name: 'Expo/Western' }, { name: 'Expo/Vermont' }, { name: 'Expo Park/USC', ground: 'usc' },
];

/** Covers the screen between two places, and shows how far down the line they are. */
export class TravelCard {
  readonly root = h('section.travel', { hidden: true });
  /** Seconds it has been up. */
  shown = 0;
  constructor(host: HTMLElement) { host.append(this.root); }

  show(from: Ground, to: Ground): void {
    const a = LINE.findIndex((s) => s.ground === from), b = LINE.findIndex((s) => s.ground === to);
    this.shown = 0;
    this.root.hidden = false;
    this.root.classList.remove('away');
    this.root.replaceChildren(...(a < 0
      ? [h('h2', {}, 'Colorado Avenue'), h('p', {}, 'Up the ramp from the beach, four blocks from the end of the line')]
      : [h('h2', {}, 'E Line, eastbound'), h('p', {}, `Next stop: ${LINE[b]!.name}`),
        h('ol.line', {}, ...LINE.map((s, i) => h(`li${i < a ? '.past' : i === a ? '.from' : i < b ? '.through' : i === b ? '.to' : ''}`, {}, h('i'), h('span', {}, s.name))))]));
    // They light up one after another, as the train passes them.
    this.root.querySelectorAll('li').forEach((li, i) => li.style.setProperty('--i', String((i - a) / (b - a))));
  }
  /** Lets the next place show through again. */
  clear(): void { this.root.classList.add('away'); }
  hide(): void { this.root.hidden = true; }
}
