import { WHEEL, wheelFor } from '../game/control';
import type { MateRole } from '../sim/types';
import type { World } from '../sim/world';
import { h } from './dom';

/** The specialists in a ring, shown while the ability button is held. */
export class AbilityWheel {
  private readonly root = h('div.wheel', { hidden: true });
  private readonly slots = new Map<MateRole, { box: HTMLElement; name: HTMLElement; note: HTMLElement }>();
  private readonly middle = h('span');

  /** Who is on it. */
  private crew: MateRole[] = WHEEL;

  constructor(hud: HTMLElement) {
    WHEEL.forEach((role, i) => {
      const a = (i / WHEEL.length) * Math.PI * 2, name = h('b'), note = h('span'), box = h('div', { data: { role } }, name, note);
      box.style.transform = `translate(-50%, -50%) translate(calc(${(Math.sin(a) * 250).toFixed(1)} * var(--u)), calc(${(-Math.cos(a) * 215).toFixed(1)} * var(--u)))`;
      this.slots.set(role, { box, name, note });
      this.root.append(box);
    });
    this.root.append(this.middle);
    hud.append(this.root);
  }

  update(w: World, state: { open: boolean; pick: MateRole | null }): void {
    this.root.hidden = !state.open;
    if (!state.open) return;
    const crew = wheelFor(w);
    crew.forEach((role, i) => { const was = this.crew[i]!; if (was === role) return; const s = this.slots.get(was)!; this.slots.delete(was); this.slots.set(role, s); s.box.dataset.role = role; });
    this.crew = crew;
    const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
    set(this.middle, state.pick ? 'Let go to order' : 'Left stick to pick');
    for (const [role, s] of this.slots) {
      const u = w.squad.find((o) => o.role === role), a = w.tuning.squad.abilities[role], k = u?.skill;
      const why = !u || u.state === 'dead' ? 'Lost' : u.state === 'down' ? 'Down' : !k ? '' : k.uses <= 0 ? 'Empty' : k.wait > 0 ? `${Math.ceil(k.wait)} s` : '';
      set(s.name, a.name);
      set(s.note, why || (a.uses === null ? 'Ready' : `${k!.uses} left`));
      s.box.classList.toggle('off', why !== '');
      s.box.classList.toggle('picked', state.pick === role);
    }
  }
}
