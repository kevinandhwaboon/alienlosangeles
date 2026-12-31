import { dist, rad, yawOf } from '../core/math';
import { defaults, type WeaponId } from '../data';
import type { Session } from '../game/session';
import { freshBrain } from '../ai/wader';
import type { MateRole, WaderState } from '../sim/types';
import { h } from '../ui/dom';
import { PadNav } from '../ui/padNav';
import type { Overlays } from './overlays';
import { PRESETS, type Preset } from './presets';

type Num = Record<string, unknown>;
const words = (k: string) => k.replace(/Deg$/, ' (deg)').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** The sandbox debug panel. Everything in it can be reached with a gamepad. */
export class Panel {
  readonly root: HTMLElement;
  open = false;
  weapon: WeaponId = 'carbine';
  seed: number;
  private keepRunning = false;
  private readonly nav: PadNav;
  private readonly tabs: { button: HTMLButtonElement; page: HTMLElement }[] = [];
  private tab = 0;
  private readonly perf = h('dl.perf');
  private readonly times: number[] = [];
  private sinceStats = 0;
  private spawnTurn = 0;
  private spawnCount = 1;

  constructor(private readonly s: Session, private readonly overlays: Overlays, private preset: Preset, seed: number) {
    this.seed = seed;
    const strip = h('div.tabs'), pages = h('div.pages');
    const add = (name: string, ...kids: Node[]) => {
      const i = this.tabs.length, page = h('div.page', { hidden: true }, ...kids), button = h('button', { onclick: () => this.show(i), data: { skipNav: '1' } }, name);
      this.tabs.push({ button, page }); strip.append(button); pages.append(page);
    };
    add('Presets', ...this.presets());
    add('Spawn', ...this.spawn());
    add('Enemy', ...this.enemy());
    add('Squad', ...this.squad());
    add('Player', ...this.player());
    add('Time', ...this.time());
    add('Overlays', ...this.toggles());
    add('Camera', ...this.sliders(this.s.tuning.camera as Num, defaults.camera as Num));
    add('Tuning', ...this.tuningPage());
    add('Performance', this.perf, this.check('Lower resolution when slow', this.s.view.stage.autoResolution, (on) => { this.s.view.stage.autoResolution = on; if (!on) this.s.view.stage.setResolution(1); }));
    this.root = h('aside.panel', { hidden: true },
      h('header', {}, h('h2', {}, 'Sandbox'), this.check('Keep running', false, (on) => { this.keepRunning = on; s.held = this.open && !on; })),
      strip, pages, h('footer', {}, 'Click the street to move the aimed point. Gamepad: D-pad to move and adjust, A to press, LB and RB for tabs, B to close.'));
    s.host.append(this.root);
    this.nav = new PadNav(pages);
    this.show(0);
    s.view.stage.renderer.domElement.addEventListener('pointerdown', () => this.pick());
  }

  /** While the game is held, a click on the street moves the aimed point and nothing else. */
  private pick(): void {
    if (!this.open || this.keepRunning) return;
    const { control, world, input } = this.s, look = { ...control.look };
    control.update(0, world);
    Object.assign(control.look, look);
    input.clearPresses();
  }

  toggle(on = !this.open): void {
    this.open = on;
    this.root.hidden = !on;
    this.s.held = on && !this.keepRunning;
    this.s.host.classList.toggle('with-panel', on);
    this.s.control.placing = on;
    this.s.control.dropThrow();
    this.s.input.clearPresses();
    if (on && this.s.input.device === 'gamepad') this.nav.focusFirst();
    if (!on) (document.activeElement as HTMLElement | null)?.blur();
  }

  private show(i: number): void {
    this.tab = (i + this.tabs.length) % this.tabs.length;
    this.tabs.forEach((t, k) => { t.page.hidden = k !== this.tab; t.button.setAttribute('aria-pressed', String(k === this.tab)); });
    this.tabs[this.tab]!.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  input(): void {
    const i = this.s.input;
    if (this.s.pause.open) return;
    if (i.take('panel')) this.toggle();
    if (!this.open) return;
    if (i.take('nextTab')) { this.show(this.tab + 1); this.nav.focusFirst(); }
    if (i.take('prevTab')) { this.show(this.tab - 1); this.nav.focusFirst(); }
    this.nav.update(i);
    if (i.take('back')) this.toggle(false);
    // The same buttons mean something else in play.
    if (i.device === 'gamepad') for (const a of ['frag', 'smoke', 'interact', 'reload', 'crouch', 'holdHere', 'follow', 'focusFire', 'sendHelp'] as const) i.take(a);
  }

  load(p: Preset): void {
    this.preset = p;
    this.s.notice = null;
    p.setup(this.s.restart(this.seed), this.weapon, this.s);
    this.s.control.reset(this.s.world.player?.yaw ?? 0);
    // Everything is done for you on the link, so a refresh or a shared link shows the same thing.
    const q = new URLSearchParams(location.search);
    q.set('preset', p.id);
    try { history.replaceState(null, '', `?${q}`); } catch { /* Not allowed in some embeds. */ }
  }

  /* ---------- pages ---------- */

  private button(label: string, onclick: () => void, cls = ''): HTMLButtonElement { return h(cls ? `button.${cls}` : 'button', { onclick }, label); }
  private check(label: string, on: boolean, set: (on: boolean) => void): HTMLElement {
    return h('label.check', {}, h('input', { type: 'checkbox', checked: on, onchange: (e) => set((e.target as HTMLInputElement).checked) }), label);
  }
  private select<V extends string>(label: string, options: [V, string][], value: V, set: (v: V) => void): HTMLElement {
    const el = h('select', { onchange: () => set(el.value as V) }, ...options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
    return h('label.row', {}, label, el);
  }
  private slider(label: string, value: number, min: number, max: number, step: number, set: (v: number) => void): HTMLElement {
    const out = h('output', {}, String(value));
    return h('label.slider', {}, h('span', {}, label), out, h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), oninput: (e) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = String(v); set(v); } }));
  }

  private presets(): Node[] {
    const seed = h('input', { type: 'number', min: '0', value: String(this.seed), onchange: () => { this.seed = Math.max(0, Math.floor(Number(seed.value) || 0)); const q = new URLSearchParams(location.search); q.set('seed', String(this.seed)); try { history.replaceState(null, '', `?${q}`); } catch { /* see load() */ } } });
    return [
      ...PRESETS.map((p) => h('button.big', { onclick: () => { this.load(p); this.toggle(false); } }, p.name, h('small', {}, p.about))),
      this.button('Restart this preset', () => { this.load(this.preset); this.toggle(false); }),
      h('label.row', {}, 'Seed', seed),
    ];
  }

  private spawn(): Node[] {
    return [
      this.slider('Count', 1, 1, 12, 1, (v) => { this.spawnCount = v; }),
      this.select('Facing', [['0', 'Toward me'], ['90', 'Right side to me'], ['-90', 'Left side to me'], ['180', 'Back to me']], '0', (v) => { this.spawnTurn = Number(v); }),
      this.button('Place Waders at the aimed point', () => this.place(), 'primary'),
      this.button('Remove the nearest one', () => {
        const { world, control } = this.s, u = world.units.filter((o) => o.kind === 'wader').sort((a, b) => dist(a, control.aim) - dist(b, control.aim))[0];
        if (u) world.remove(u);
      }),
      this.button('Clear all enemies', () => { const w = this.s.world; for (const u of w.units.filter((o) => o.faction === 'alien')) w.remove(u); }),
    ];
  }

  private place(): void {
    const { world, control } = this.s, p = world.player, cols = Math.ceil(Math.sqrt(this.spawnCount)), half = this.s.level.half.x - 1;
    const clamp = (v: number) => Math.min(half, Math.max(-half, v));
    for (let i = 0; i < this.spawnCount; i++) {
      const row = Math.floor(i / cols), inRow = Math.min(cols, this.spawnCount - row * cols);
      const at = { x: clamp(control.aim.x + ((i % cols) - (inRow - 1) / 2) * 1.6), z: clamp(control.aim.z - row * 1.6) };
      world.spawn('wader', at.x, at.z, this.yawToPlayer(at, p, this.spawnTurn));
    }
  }
  private yawToPlayer(at: { x: number; z: number }, p: { x: number; z: number } | null, turnDeg: number): number {
    return (p ? yawOf(p.x - at.x, p.z - at.z) : 0) + rad(turnDeg);
  }

  private enemy(): Node[] {
    const turn = (deg: number) => () => { const w = this.s.world; for (const u of w.units) if (u.kind === 'wader' && u.state === 'active') u.yaw = u.pyaw = this.yawToPlayer(u, w.player, deg); };
    const wake = () => { for (const u of this.s.world.units) u.frozen = false; };
    return [
      this.check('Freeze AI', false, (on) => { this.s.ai!.frozen = on; if (!on) wake(); }),
      this.check('Hold fire', false, (on) => { this.s.ai!.holdFire = on; }),
      this.select<WaderState | 'auto'>('Force state', [['auto', 'None'], ['ready', 'Ready'], ['advance', 'Advance'], ['fire', 'Fire'], ['pinned', 'Pinned'], ['cut', 'Cut off']], 'auto', (v) => { for (const u of this.s.world.units) if (u.kind === 'wader') (u.brain ??= freshBrain()).forced = v === 'auto' ? null : v; }),
      this.button('Wake the frozen ones', wake),
      this.button('Pin all', () => { for (const u of this.s.world.units) if (u.kind === 'wader') this.s.world.suppress(u, 100, this.s.world.player ?? undefined); }),
      this.button('Face me', turn(0)), this.button('Turn right side to me', turn(90)), this.button('Turn back to me', turn(180)),
      this.button('Heal all', () => { for (const u of this.s.world.units) if (u.kind === 'wader' && u.state === 'active') u.health = u.maxHealth; }),
    ];
  }

  private squad(): Node[] {
    const names = Object.entries(defaults.squad.roles).map(([k, v]) => [k as MateRole, v.name] as [MateRole, string]);
    let role: MateRole = 'corpsman';
    const one = () => this.s.world.squad.find((u) => u.role === role), back = () => this.s.world.player ?? { x: 0, z: 0, yaw: 0 };
    return [
      this.select<MateRole>('Squadmate', names, role, (v) => { role = v; }),
      this.button('Put down', () => { const u = one(); if (u) this.s.world.hurt(u, 1000); }),
      this.button('Revive or heal', () => { const u = one(); if (u) this.s.world.heal(u); }),
      this.button('Remove', () => { const u = one(); if (u) this.s.world.remove(u); }),
      this.button('Bring back', () => { if (!one()) this.s.world.spawnMate(role, back().x, back().z + 1.5, back().yaw); }),
      this.button('Reset squad', () => { const w = this.s.world; for (const u of w.squad) w.remove(u); w.spawnSquad(back(), back().yaw); }),
      this.check('Freeze squad', false, (on) => { this.s.squadAi!.frozen = on; }),
    ];
  }

  private player(): Node[] {
    const c = this.s.world.cheats, names = Object.entries(defaults.weapons).map(([k, v]) => [k as WeaponId, v.name] as [WeaponId, string]);
    return [
      this.check('No damage', c.noDamage, (on) => { this.s.world.cheats.noDamage = on; }),
      this.check('Unlimited ammo and grenades', c.unlimitedAmmo, (on) => { this.s.world.cheats.unlimitedAmmo = on; }),
      this.select<WeaponId>('Weapon', names, this.weapon, (v) => { this.weapon = v; const { player } = this.s.world; if (player) player.weapon = this.s.world.freshWeapon(v); }),
      this.button('Heal', () => { const p = this.s.world.player; if (p) this.s.world.heal(p); }),
      this.button('Refill ammo and grenades', () => { const { world } = this.s, p = world.player; if (p) { p.weapon = world.freshWeapon(this.weapon); world.restock(p); } }),
    ];
  }

  private time(): Node[] {
    const { clock } = this.s;
    return [
      this.select('Speed', [['0.25', '0.25×'], ['0.5', '0.5×'], ['1', '1×'], ['2', '2×']], '1', (v) => { clock.scale = Number(v); }),
      this.check('Pause the simulation', false, (on) => { clock.paused = on; }),
      this.button('Single step', () => clock.queueStep()),
      h('p', {}, 'Single step works while the game is held by this panel or by the pause box above.'),
    ];
  }

  private toggles(): Node[] {
    const o = this.overlays;
    return [
      this.check('Damage numbers', o.numbers, (on) => { o.numbers = on; }),
      this.check('Enemy health', o.health, (on) => { o.health = on; }),
      this.check('Suppression meters', o.suppression, (on) => { o.suppression = on; }),
      this.check('AI state and goal', o.state, (on) => { o.state = on; }),
      this.check('Cover points', o.covers, (on) => { o.covers = on; }),
      this.check('Paths', o.paths, (on) => { o.paths = on; }),
      this.check('Lines of sight', o.sight, (on) => { o.sight = on; }),
      this.check('Armor arcs (grey ×0.35, white ×1, red ×2)', o.arcs, (on) => { o.arcs = on; }),
      this.check('Hit boxes', o.hitBoxes, (on) => { o.hitBoxes = on; }),
    ];
  }

  /** A slider for every number in a data object, nested groups included. */
  private sliders(live: Num, base: Num): Node[] {
    return Object.entries(base).flatMap(([k, v]): Node[] => {
      if (v && typeof v === 'object') return [h('h3', {}, words(k)), ...this.sliders(live[k] as Num, v as Num)];
      if (typeof v !== 'number') return [];
      const max = v === 0 ? 1 : v * 3, step = (Number.isInteger(v) && v >= 10) || ['pellets', 'spareMagazines', 'magazine', 'count'].includes(k) ? 1 : 10 ** Math.floor(Math.log10(Math.max(v, 0.1)) - 1);
      return [this.slider(words(k), live[k] as number, 0, Number(max.toPrecision(3)), Number(step.toPrecision(1)), (x) => { live[k] = x; })];
    });
  }

  private tuningPage(): Node[] {
    const t = this.s.tuning, body = h('div.sliders'), groups: Record<string, [Num, Num]> = {};
    for (const [k, v] of Object.entries(defaults.weapons)) groups[v.name] = [t.weapons[k as WeaponId] as Num, v as Num];
    groups['Marine'] = [t.units.marine as Num, defaults.units.marine as Num];
    groups['Wader'] = [t.units.wader as Num, defaults.units.wader as Num];
    groups['Squad'] = [t.squad as Num, defaults.squad as Num];
    groups['Survival'] = [t.survival as Num, defaults.survival as Num];
    groups['Suppression'] = [t.units.suppression as Num, defaults.units.suppression as Num];
    groups['Throwing'] = [t.units.throwing as Num, defaults.units.throwing as Num];
    groups['Frag'] = [t.units.frag as Num, defaults.units.frag as Num];
    groups['Smoke'] = [t.units.smoke as Num, defaults.units.smoke as Num];
    groups['Flashbang'] = [t.units.flash as Num, defaults.units.flash as Num];
    groups['Sticks and aim assist'] = [t.input as Num, defaults.input as Num];
    const pick = (name: string) => body.replaceChildren(...this.sliders(...groups[name]!));
    pick('Carbine');
    const copy = this.button('Copy all as JSON', () => {
      const text = JSON.stringify(t, null, 2);
      const done = (msg: string) => { copy.textContent = msg; setTimeout(() => { copy.textContent = 'Copy all as JSON'; }, 1800); };
      navigator.clipboard.writeText(text).then(() => done('Copied'), () => { console.info(text); done('Copy blocked, see the console'); });
    });
    return [copy, this.select('Values for', Object.keys(groups).map((k) => [k, k] as [string, string]), 'Carbine', pick), body, h('p', {}, 'Health and size apply to units placed after the change.')];
  }

  /* ---------- performance ---------- */

  frame(dt: number): void {
    this.times.push(dt * 1000);
    if (this.times.length > 300) this.times.shift();
    this.sinceStats += dt;
    if (!this.open || this.tabs[this.tab]!.page !== this.perf.parentElement || this.sinceStats < 0.4) return;
    this.sinceStats = 0;
    const st = this.stats(), rows: [string, string][] = [
      ['Frame rate', `${st.fps.toFixed(0)} fps`], ['Frame time, average', `${st.average.toFixed(1)} ms`], ['Frame time, worst 1%', `${st.worst.toFixed(1)} ms`],
      ['Draw calls', String(st.calls)], ['Triangles', st.triangles.toLocaleString('en-US')], ['Units', String(st.units)], ['Resolution', `${Math.round(st.resolution * 100)}%`],
    ];
    this.perf.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  }

  stats() {
    const sorted = [...this.times].sort((a, b) => b - a), average = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
    const { render } = this.s.view.stage.renderer.info;
    return { fps: average ? 1000 / average : 0, average, worst: sorted[Math.floor(sorted.length / 100)] ?? 0, calls: render.calls, triangles: render.triangles, units: this.s.world.units.length, resolution: this.s.view.stage.resolution };
  }
}
