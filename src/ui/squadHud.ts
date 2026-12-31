import type { Input } from '../core/input';
import { clamp } from '../core/math';
import type { MateRole, SimEvent, Unit } from '../sim/types';
import type { World } from '../sim/world';
import { h } from './dom';

export type Project = (x: number, y: number, z: number) => { x: number; y: number };
interface Row { root: HTMLElement; fill: HTMLElement; state: HTMLElement }

/** Squad list, short calls above their heads, and arrows to anyone who needs finding. */
export class SquadHud {
  private readonly order = h('div.order');
  private readonly list = h('div.squad', {}, this.order);
  private readonly rows = new Map<MateRole, Row>();
  private readonly layer = h('div.overlay');
  private readonly tags: HTMLElement[] = [];
  private readonly barks = new Map<number, { text: string; left: number }>();
  private readonly gone = new Set<MateRole>();
  private used = 0;

  constructor(private readonly host: HTMLElement, hud: HTMLElement, private readonly project: Project, private readonly input: Input) {
    hud.append(this.list);
    host.append(this.layer);
  }

  reset(): void { this.gone.clear(); this.barks.clear(); for (const r of this.rows.values()) r.root.remove(); this.rows.clear(); }

  event(e: SimEvent, w: World): void {
    if (e.type === 'bark') this.barks.set(e.unit, { text: e.text, left: 1.6 });
    if (e.type === 'lost') { const r = w.byId(e.unit)?.role; if (r && r !== 'sergeant') this.gone.add(r); }
    if (e.type === 'down') {
      const near = w.squad.find((u) => u.state === 'active');
      if (near) this.barks.set(near.id, { text: 'Man down!', left: 1.6 });
    }
  }

  private row(role: MateRole, name: string): Row {
    let r = this.rows.get(role);
    if (!r) {
      const fill = h('i'), state = h('b');
      r = { root: h('div.mate', { data: { role } }, h('span', {}, name), h('div.bar', {}, fill), state), fill, state };
      this.rows.set(role, r);
      this.list.append(r.root);
    }
    return r;
  }

  private set(el: HTMLElement, text: string): void { if (el.textContent !== text) el.textContent = text; }

  update(w: World, dt: number, seekAliens: boolean): void {
    const roles = w.tuning.squad.roles, squad = w.squad;
    this.list.hidden = squad.length === 0 && this.gone.size === 0;
    for (const u of squad) {
      if (!u.role || u.role === 'sergeant') continue;
      const r = this.row(u.role, roles[u.role].name), dead = u.state === 'dead';
      r.fill.style.transform = `scaleX(${u.state === 'active' ? u.health / u.maxHealth : u.state === 'down' ? u.bleed / w.tuning.squad.bleedSeconds : 0})`;
      this.set(r.state, dead ? 'Lost' : u.state === 'down' ? `Down ${Math.ceil(u.bleed)}` : '');
      r.root.classList.toggle('down', u.state === 'down');
      r.root.classList.toggle('lost', dead);
    }
    // Nobody left to order about.
    const any = squad.some((u) => u.state === 'active');
    this.set(this.order, !any ? 'No one left standing' : w.orders.focus ? 'Focus fire' : w.orders.type === 'hold' ? 'Holding position' : 'Following you');

    this.used = 0;
    const p = w.player;
    for (const u of w.units) if (u.kind === 'marine' && u.state === 'down' && u !== p) this.point(u, `${roles[u.role as MateRole].name} ${Math.ceil(u.bleed)}`, 'casualty', true);
    const aliens = seekAliens ? w.units.filter((u) => u.kind === 'wader' && u.state === 'active') : [];
    if (aliens.length <= 3) for (const u of aliens) this.point(u, 'Wader', 'alien', false);
    for (const [id, b] of this.barks) {
      b.left -= dt;
      const u = w.byId(id);
      if (b.left <= 0 || !u) { this.barks.delete(id); continue; }
      const at = this.project(u.x, 2.3, u.z), el = this.tag('bark');
      this.set(el, b.text);
      el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
    }
    this.tags.forEach((el, i) => { if (i >= this.used) el.hidden = true; });
    this.list.dataset.device = this.input.device;
  }

  private tag(cls: string): HTMLElement {
    const el = (this.tags[this.used] ??= this.layer.appendChild(h('div')));
    this.used++;
    el.hidden = false;
    if (el.className !== cls) el.className = cls;
    return el;
  }

  /** Names a unit where it stands, or at the screen edge with an arrow toward it. */
  private point(u: Unit, text: string, cls: string, always: boolean): void {
    const at = this.project(u.x, 0, u.z), W = this.host.clientWidth, H = this.host.clientHeight, m = H * 0.06;
    const inside = at.x > m && at.x < W - m && at.y > m && at.y < H - m;
    if (inside && !always) return;
    const x = clamp(at.x, m * 2, W - m * 2), y = clamp(at.y, m, H - m), el = this.tag(cls);
    const turn = Math.atan2(at.y - H / 2, at.x - W / 2), arrow = '→↘↓↙←↖↑↗'[(Math.round(turn / (Math.PI / 4)) + 8) % 8]!;
    this.set(el, inside ? text : `${arrow} ${text}`);
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${inside ? '60%' : '-50%'})`;
  }
}
