import type { Input } from '../core/input';

/** Lets a gamepad drive any panel of ordinary buttons, sliders and lists. */
export class PadNav {
  private index = 0;
  constructor(private readonly root: HTMLElement) {}

  private items(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('button, input, select, a')].filter((e) => e.offsetParent !== null && !(e as HTMLButtonElement).disabled && !e.dataset.skipNav);
  }
  focusFirst(): void { this.index = 0; this.items()[0]?.focus(); }

  update(input: Input): void {
    const move = (input.take('down') ? 1 : 0) - (input.take('up') ? 1 : 0), side = (input.take('right') ? 1 : 0) - (input.take('left') ? 1 : 0);
    const go = input.take('accept');
    if (!move && !side && !go) return;
    const items = this.items(), at = items.indexOf(document.activeElement as HTMLElement);
    if (at >= 0) this.index = at;
    this.index = Math.min(this.index, items.length - 1);
    if (move) this.index = (this.index + move + items.length) % items.length;
    const el = items[this.index];
    if (!el) return;
    el.focus({ focusVisible: true } as FocusOptions);
    el.scrollIntoView({ block: 'nearest' });
    if (side) {
      if (el instanceof HTMLSelectElement) el.selectedIndex = (el.selectedIndex + side + el.options.length) % el.options.length;
      else if (el instanceof HTMLInputElement && el.type === 'range') { if (side > 0) el.stepUp(); else el.stepDown(); }
      else return;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (go) el.click();
  }
}
