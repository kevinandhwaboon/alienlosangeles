import { PROMPTS, type Input } from '../core/input';
import { clamp, type Vec2 } from '../core/math';
import type { MateRole, SimEvent, Unit } from '../sim/types';
import type { World } from '../sim/world';
import { h } from './dom';

export type Project = (x: number, y: number, z: number) => { x: number; y: number };
interface Row { root: HTMLElement; fill: HTMLElement; ammo: HTMLElement; state: HTMLElement }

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
  private goal: { at: Vec2; text: string } | null = null;

  constructor(private readonly host: HTMLElement, hud: HTMLElement, private readonly project: Project, private readonly input: Input) {
    hud.append(this.list);
    host.append(this.layer);
  }

  reset(): void { this.gone.clear(); this.barks.clear(); for (const r of this.rows.values()) r.root.remove(); this.rows.clear(); }

  event(e: SimEvent, w: World): void {
    if (e.type === 'bark') this.barks.set(e.unit, { text: e.text, left: 1.6 });
    if (e.type === 'lost') { const u = w.byId(e.unit), r = u?.ally ? null : u?.role; if (r && r !== 'leader') this.gone.add(r); }
    if (e.type === 'down' && !w.byId(e.unit)?.ally) {
      const near = w.squad.find((u) => u.state === 'active');
      if (near) this.barks.set(near.id, { text: 'Man down!', left: 1.6 });
    }
  }

  /** What their ability is doing: a number of uses left, seconds to wait, or ready. */
  private job(w: World, u: Unit): string {
    const s = u.skill;
    if (!s || !u.role || u.role === 'leader') return '';
    if (s.task) return 'On it';
    if (u.mate?.crate) return 'Refilling';
    if (w.supplies(u).ammo <= 0) return 'No ammo';
    if (s.uses <= 0) return 'Empty';
    if (s.wait > 0) return `${Math.ceil(s.wait)} s`;
    return Number.isFinite(s.uses) && w.tuning.squad.abilities[u.role].uses !== null ? `${s.uses} left` : 'Ready';
  }

  /** People lost before the last checkpoint, who are not in the world any more. */
  mourn(roles: MateRole[], w: World): void {
    for (const role of roles) {
      this.gone.add(role);
      const r = this.row(role, w.tuning.squad.roles[role].name);
      r.root.classList.add('lost');
      this.set(r.state, 'Lost');
    }
  }

  /** Marks a place on the ground, or the way to it. */
  mark(at: Vec2 | null, text: string): void { this.goal = at && { at: { x: at.x, z: at.z }, text }; }

  private row(role: MateRole, name: string): Row {
    let r = this.rows.get(role);
    if (!r) {
      const fill = h('i'), ammo = h('i'), state = h('b');
      r = { root: h('div.mate', { data: { role } }, h('span', {}, name), h('div.bars', {}, h('div.bar', {}, fill), h('div.bar.ammo', {}, ammo)), state), fill, ammo, state };
      this.rows.set(role, r);
      this.list.append(r.root);
    }
    return r;
  }

  private set(el: HTMLElement, text: string): void { if (el.textContent !== text) el.textContent = text; }

  update(w: World, dt: number, seekAliens: boolean, crate: Vec2 | null = null): void {
    const roles = w.tuning.squad.roles, squad = w.squad;
    this.list.hidden = squad.length === 0 && this.gone.size === 0;
    for (const u of squad) {
      if (!u.role || u.role === 'leader') continue;
      const r = this.row(u.role, roles[u.role].name), dead = u.state === 'dead';
      r.fill.style.transform = `scaleX(${u.state === 'active' ? u.health / u.maxHealth : u.state === 'down' ? u.bleed / w.tuning.squad.bleedSeconds : 0})`;
      const ammo = w.supplies(u).ammo;
      r.ammo.style.transform = `scaleX(${u.state === 'active' ? Math.min(1, ammo) : 0})`;
      r.root.classList.toggle('short', ammo < w.tuning.squad.resupplyBelow);
      this.set(r.state, dead ? 'Lost' : u.state === 'down' ? `Down ${Math.ceil(u.bleed)}` : this.job(w, u));
      r.root.classList.toggle('down', u.state === 'down');
      r.root.classList.toggle('lost', dead);
    }
    // Nobody left to order about.
    const any = squad.some((u) => u.state === 'active');
    this.set(this.order, !any ? 'No one left standing' : w.orders.focus ? 'Focus fire' : w.orders.type === 'hold' ? 'Holding position' : 'Following you');

    this.used = 0;
    const p = w.player;
    for (const u of w.units) if (u.kind === 'marine' && u.state === 'down' && u !== p && !u.ally) this.point(u, `${roles[u.role as MateRole].name} ${Math.ceil(u.bleed)}`, 'casualty', true);
    const aliens = seekAliens ? w.units.filter((u) => u.kind === 'wader' && u.state === 'active' && !u.brain?.asleep) : [];
    if (aliens.length <= 3) for (const u of aliens) this.point(u, 'Wader', 'alien', false);
    if (this.goal && p) {
      const metres = Math.round(Math.hypot(this.goal.at.x - p.x, this.goal.at.z - p.z));
      if (metres > 4) this.point(this.goal.at, `${this.goal.text} ${metres} m`, 'goal', true);
    }
    if (crate) {
      const at = this.project(crate.x, 0.9, crate.z), el = this.tag('supply');
      this.set(el, squad.every((u) => u.state !== 'active' || u.mate?.crate) ? 'Squad resupplying' : `${PROMPTS[this.input.device].squadSupply}: squad resupply`);
      el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
    }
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
  private point(u: Vec2, text: string, cls: string, always: boolean): void {
    const at = this.project(u.x, 0, u.z), W = this.host.clientWidth, H = this.host.clientHeight, m = H * 0.06, top = H * 0.2;
    const inside = at.x > m && at.x < W - m && at.y > top && at.y < H - m;
    if (inside && !always) return;
    const x = clamp(at.x, m * 2, W - m * 2), corner = Math.min(x, W - x) < H * 0.55;
    // Clear of the panels in the bottom corners.
    const y = clamp(at.y, top, inside ? H : corner ? H * 0.72 : H - m), el = this.tag(cls);
    const turn = Math.atan2(at.y - H / 2, at.x - W / 2), arrow = '→↘↓↙←↖↑↗'[(Math.round(turn / (Math.PI / 4)) + 8) % 8]!;
    this.set(el, inside ? text : `${arrow} ${text}`);
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${inside ? '60%' : '-50%'})`;
  }
}
