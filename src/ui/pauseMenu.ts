import type { Input } from '../core/input';
import type { Tuning } from '../data';
import { h } from './dom';
import { PadNav } from './padNav';

export interface PauseHooks { resume(): void; controls(): void; sound(on: boolean): void; shake(on: boolean): void; flashes(on: boolean): void }

export class PauseMenu {
  readonly root: HTMLElement;
  open = false;
  private readonly nav: PadNav;

  /** Extra buttons a mode can add under Resume. */
  readonly extra = h('div.extra');

  constructor(host: HTMLElement, private readonly tuning: Tuning, private readonly hooks: PauseHooks) {
    const assist = this.tuning.input.assist, out = h('output', {}, `${Math.round(assist.strength * 100)}%`);
    this.root = h('div.pause', { hidden: true }, h('div.sheet', {},
      h('h2', {}, 'Paused'),
      h('button', { onclick: () => hooks.resume() }, 'Resume'), this.extra,
      h('button', { onclick: () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {}); } }, 'Toggle full screen'),
      this.toggle('Sound', hooks.sound), this.toggle('Screen shake', hooks.shake), this.toggle('Bright flashes', hooks.flashes),
      h('label', {}, 'Gamepad aim assist', h('input', { type: 'range', min: '0', max: '1', step: '0.1', value: String(assist.strength), oninput: (e) => { assist.strength = Number((e.target as HTMLInputElement).value); out.textContent = `${Math.round(assist.strength * 100)}%`; } }), out),
      h('button', { onclick: () => { hooks.controls(); hooks.resume(); } }, 'Show controls'),
      h('a', { href: import.meta.env.BASE_URL }, 'Quit to title')));
    host.append(this.root);
    this.nav = new PadNav(this.root);
  }
  /** A button that flips something and says which way it is. */
  toggle(label: string, set: (on: boolean) => void, on = true): HTMLButtonElement {
    const say = () => `${label}: ${on ? 'on' : 'off'}`, b = h('button', { onclick: () => { on = !on; b.textContent = say(); set(on); } }, say());
    return b;
  }
  show(on: boolean): void { this.open = on; this.root.hidden = !on; if (on) this.nav.focusFirst(); }
  update(input: Input): void {
    this.nav.update(input);
    if (input.take('back')) this.hooks.resume();
  }
}
