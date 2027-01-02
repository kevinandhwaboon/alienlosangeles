import type { Tuning } from '../data';
import type { MateRole } from '../sim/types';
import { shapeStick } from './aim';

export type Device = 'keyboard' | 'gamepad';
/** The specialists' jobs, in the order of the number keys. */
export type Skill = 'skill1' | 'skill2' | 'skill3';
export const SKILLS: Record<Skill, MateRole> = { skill1: 'gunner', skill2: 'rifleman', skill3: 'corpsman' };
export type Action = 'fire' | 'focus' | 'sprint' | 'crouch' | 'reload' | 'frag' | 'smoke' | 'interact' | 'holdHere' | 'follow' | 'focusFire' | 'sendHelp' | 'squadSupply' | 'charge' | 'kick' | 'hammer' | 'ability' | Skill | 'pause' | 'panel' | 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'prevTab' | 'nextTab';

// Keyboard menu movement is left to the browser, so only gamepad buttons map to it.
const KEYS: Record<string, Action> = { ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', KeyR: 'reload', KeyG: 'frag', KeyT: 'smoke', KeyE: 'interact', Space: 'holdHere', KeyF: 'follow', KeyQ: 'focusFire', KeyH: 'sendHelp', KeyV: 'squadSupply', Digit1: 'skill1', Digit2: 'skill2', Digit3: 'skill3', Escape: 'pause', Backquote: 'panel' };
const MOUSE: Record<number, Action> = { 0: 'fire', 2: 'focus' };
const PAD: Record<number, Action[]> = {
  0: ['interact', 'accept'], 1: ['crouch', 'back'], 2: ['reload'], 3: ['ability'], 4: ['smoke', 'prevTab'], 5: ['frag', 'nextTab'], 6: ['focus'], 7: ['fire'],
  8: ['panel'], 9: ['pause'], 10: ['sprint'], 11: ['focusFire'],
  12: ['holdHere', 'up'], 13: ['follow', 'down'], 14: ['squadSupply', 'left'], 15: ['sendHelp', 'right'],
};

export const PROMPTS: Record<Device, Partial<Record<Action, string>>> = {
  keyboard: { fire: 'Left click', focus: 'Right click', sprint: 'Shift', crouch: 'C', smoke: 'T', sendHelp: 'H', squadSupply: 'V', reload: 'R', frag: 'G', interact: 'E', charge: '1', kick: '2', hammer: '3', holdHere: 'Space', follow: 'F', focusFire: 'Q', ability: '1 to 3', skill1: '1', skill2: '2', skill3: '3', pause: 'Esc', panel: '`' },
  gamepad: { fire: 'RT', focus: 'LT', sprint: 'L3', crouch: 'B', smoke: 'LB', sendHelp: 'D-pad right', squadSupply: 'D-pad left', reload: 'X', frag: 'RB', interact: 'A', charge: 'D-pad left', kick: 'D-pad up', hammer: 'D-pad right', holdHere: 'D-pad up', follow: 'D-pad down', focusFire: 'R3', ability: 'Hold Y', pause: 'Menu', panel: 'View' },
};

/** Reads every device into one set of actions. Presses are kept until something uses them. */
export class Input {
  device: Device = 'keyboard';
  padSeen = false;
  /** Pointer in screen space, -1 to 1, y up. */
  readonly pointer = { x: 0, y: 0 };
  move = { x: 0, y: 0, mag: 0 };
  aim = { x: 0, y: 0, mag: 0 };
  private readonly keys = new Set<string>();
  private readonly held = new Set<Action>();
  private readonly padHeld = new Set<Action>();
  private readonly pressed = new Set<Action>();
  private sprintLatch = false;
  private travelled = 0;
  onDevice: ((d: Device) => void) | null = null;

  constructor(surface: HTMLElement, private readonly tuning: Tuning) {
    window.addEventListener('keydown', (e) => {
      const a = KEYS[e.code], typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if (a === 'panel' || (e.code === 'Space' && e.target === document.body)) e.preventDefault();
      if (typing && a !== 'panel' && a !== 'pause') return;
      this.use('keyboard');
      if (e.repeat) return;
      this.keys.add(e.code);
      if (a) { this.held.add(a); this.pressed.add(a); }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const a = KEYS[e.code];
      if (a) this.held.delete(a);
    });
    window.addEventListener('pointermove', (e) => {
      const r = surface.getBoundingClientRect();
      this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.pointer.y = 1 - ((e.clientY - r.top) / r.height) * 2;
      // A nudge of the desk should not flip the prompts back from gamepad.
      this.travelled += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.travelled > 12) this.use('keyboard');
    });
    surface.addEventListener('pointerdown', (e) => {
      const a = MOUSE[e.button];
      this.use('keyboard');
      if (a) { this.held.add(a); this.pressed.add(a); }
    });
    window.addEventListener('pointerup', (e) => { const a = MOUSE[e.button]; if (a) this.held.delete(a); });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => { this.keys.clear(); this.held.clear(); });
  }

  private use(d: Device): void {
    if (this.device === d) return;
    this.device = d;
    this.travelled = 0;
    this.onDevice?.(d);
  }

  /** Call once per drawn frame. */
  poll(): void {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    let mx = k('KeyD') - k('KeyA'), my = k('KeyS') - k('KeyW');
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    this.move = { x: mx, y: my, mag: Math.min(1, len) };
    this.aim = { x: 0, y: 0, mag: 0 };

    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard') ?? null;
    const before = new Set(this.padHeld);
    this.padHeld.clear();
    if (!pad) return;
    this.padSeen = true;
    pad.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.35) for (const a of PAD[i] ?? []) this.padHeld.add(a); });
    for (const a of this.padHeld) if (!before.has(a)) this.pressed.add(a);
    const t = this.tuning.input;
    const left = shapeStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0, t.deadZone, 1);
    const right = shapeStick(pad.axes[2] ?? 0, pad.axes[3] ?? 0, t.deadZone, t.responseCurve);
    if (left.mag > 0.05 || right.mag > 0.05 || this.padHeld.size) this.use('gamepad');
    if (left.mag > 0) this.move = left;
    this.aim = right;
    // Clicking the stick starts a sprint that lasts until you slow down.
    if (this.padHeld.has('sprint')) this.sprintLatch = true;
    if (left.mag < 0.5) this.sprintLatch = false;
  }

  isHeld(a: Action): boolean {
    return this.held.has(a) || this.padHeld.has(a) || (a === 'sprint' && this.sprintLatch && this.device === 'gamepad');
  }
  stopSprint(): void { this.sprintLatch = false; }
  /** True once per press. */
  take(a: Action): boolean { return this.pressed.delete(a); }
  clearPresses(): void { this.pressed.clear(); }
}
