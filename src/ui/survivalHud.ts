import type { Input } from '../core/input';
import type { Survival } from '../sim/survival';
import { h } from './dom';
import { PadNav } from './padNav';

const KEY = 'saltline.survival';
export interface Best { wave: number; kills: number }

export const readBest = (): Best => {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Best>;
    return { wave: Number(b.wave) || 0, kills: Number(b.kills) || 0 };
  } catch { return { wave: 0, kills: 0 }; }
};
/** Keeps the better run: the higher wave, then the most kills. */
export const saveBest = (run: Best): { best: Best; beaten: boolean } => {
  const old = readBest(), beaten = run.wave > old.wave || (run.wave === old.wave && run.kills > old.kills);
  if (beaten) try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { /* Private windows may refuse. */ }
  return { best: beaten ? run : old, beaten };
};

/** Wave counter at the top, and the sheet at the end of a run. */
export class SurvivalHud {
  readonly ended: HTMLElement;
  private readonly title = h('b');
  private readonly note = h('span');
  private readonly result = h('h2');
  private readonly detail = h('p');
  private readonly nav: PadNav;

  constructor(host: HTMLElement, hud: HTMLElement, again: () => void) {
    hud.append(h('div.wave', {}, this.title, this.note));
    this.ended = h('div.pause', { hidden: true }, h('div.sheet', {}, this.result, this.detail,
      h('button', { onclick: again }, 'Play again'), h('a', { href: import.meta.env.BASE_URL }, 'Quit to title')));
    host.append(this.ended);
    this.nav = new PadNav(this.ended);
  }

  update(s: Survival, countdown: number): void {
    const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
    if (s.phase === 'break') {
      set(this.title, s.wave ? `Wave ${s.wave} cleared` : 'Get ready');
      set(this.note, `Wave ${s.wave + 1} in ${Math.ceil(s.timer)}${s.wave && s.timer > countdown ? '. Refill at the green crate' : ''}`);
    } else { set(this.title, `Wave ${s.wave}`); set(this.note, s.phase === 'over' ? 'Squad lost' : `${s.left} left`); }
  }

  end(s: Survival): void {
    const { best, beaten } = saveBest({ wave: s.wave, kills: s.kills });
    this.result.textContent = `You reached wave ${s.wave}`;
    this.detail.textContent = `${s.kills} ${s.kills === 1 ? 'Wader' : 'Waders'} killed. ${beaten ? 'That is your best run yet.' : `Best run: wave ${best.wave}, ${best.kills} killed.`}`;
    this.ended.hidden = false;
    this.nav.focusFirst();
  }
  input(i: Input): void { this.nav.update(i); }
}
