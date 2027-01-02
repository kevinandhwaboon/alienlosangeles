import { PROMPTS, type Input } from '../core/input';
import { options } from '../sim/breach';
import type { Door, Entry } from '../sim/types';
import type { World } from '../sim/world';
import { h } from './dom';
import type { Project } from './squadHud';

const WORDS: Record<Entry, { name: string; note: string }> = {
  charge: { name: 'Breaching charge', note: 'Opens on zero and stuns. Stand clear' },
  kick: { name: 'Kick it in', note: 'Quick, but it may hold' },
  hammer: { name: 'Sledgehammer', note: 'Opens on the second blow. They will hear it' },
};

/** Hangs over a shut door: the ways in, how the stack is doing, and the count. */
export class BreachHud {
  private readonly rows = (Object.keys(WORDS) as Entry[]).map((way) => { const key = h('kbd'), name = h('b'), note = h('span'); return { way, key, name, note, root: h('div.way', {}, key, name, note) }; });
  private readonly state = h('div.state');
  private readonly big = h('div.count');
  private readonly panel = h('div.breach', { hidden: true }, this.state, ...this.rows.map((r) => r.root));
  private readonly cache = new Map<HTMLElement, string>();

  constructor(host: HTMLElement, private readonly project: Project, private readonly input: Input) {
    host.append(h('div.overlay', {}, this.panel, this.big));
    this.big.hidden = true;
  }
  private set(el: HTMLElement, t: string): void { if (this.cache.get(el) !== t) { this.cache.set(el, t); el.textContent = t; } }

  update(w: World, looking: Door | null, covered: boolean): void {
    const b = w.breach, d = b && !b.door.open ? b.door : looking, label = PROMPTS[this.input.device], counting = b?.phase === 'count';
    this.panel.hidden = covered || !d || counting;
    this.big.hidden = covered || !counting;
    if (!d || covered) return;
    const at = this.project(d.x, 2.5, d.z), box = this.panel.parentElement!;
    if (counting) {
      const t = w.tuning.breach, left = Math.ceil((1 - b.time / t.count) * t.beats);
      this.set(this.big, left > 0 ? String(left) : b.way === 'kick' ? 'Again' : 'Hit');
      this.big.style.transform = `translate(${at.x}px, ${Math.max(at.y, box.clientHeight * 0.3)}px) translate(-50%, -100%)`;
      return;
    }
    const state = !b ? 'How do we go in?' : b.phase === 'ready' ? `${label.interact}: go` : b.way === 'charge' && d.charge < 1 ? (d.charge > 0 ? `Setting the charge. ${Math.round(d.charge * 100)}%` : 'Moving up') : 'Stacking up';
    this.set(this.state, state);
    this.panel.classList.toggle('ready', b?.phase === 'ready');
    const list = options(w), show = looking === d;
    for (const r of this.rows) {
      const o = list.find((x) => x.way === r.way)!, set = r.way === 'charge' && d.charge >= 1;
      r.root.hidden = !show;
      r.root.classList.toggle('picked', b?.way === r.way);
      r.root.classList.toggle('off', o.off && !set);
      this.set(r.key, label[r.way] ?? '');
      this.set(r.name, WORDS[r.way].name + (r.way === 'charge' && o.left !== null ? (set ? ', set' : `, ${o.left} left`) : ''));
      this.set(r.note, o.off && !set ? (r.way === 'charge' && o.left === 0 ? 'None left. Refill at a green crate' : 'Needs the breacher') : WORDS[r.way].note);
    }
    // Beside the door, so the door and what is done to it stay in view. Kept on the screen, and off the objective at the top.
    const edge = this.project(d.x + w.tuning.breach.halfWidth, 2.5, d.z).x + 24, wide = this.panel.offsetWidth, x = edge + wide + 12 < box.clientWidth ? edge : Math.max(12, 2 * at.x - edge - wide), y = Math.max(this.panel.offsetHeight + box.clientHeight * 0.17, at.y);
    this.panel.style.transform = `translate(${x}px, ${y}px) translateY(-100%)`;
  }
}
