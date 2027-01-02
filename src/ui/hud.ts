import { PROMPTS, type Action, type Device, type Input } from '../core/input';
import type { Tuning } from '../data';
import type { World } from '../sim/world';
import { h } from './dom';

/** Player status and prompts. The centre of the screen stays clear. */
export class Hud {
  readonly root: HTMLElement;
  private readonly fill = h('i');
  private readonly health = h('b');
  private readonly ammo = h('b.ammo');
  private readonly reserve = h('span.reserve');
  private readonly weapon = h('span.weapon');
  /** Off for people who cannot take bright flashes. They get a light haze instead. */
  flashes = true;
  private readonly white = h('div.white');
  private readonly frags = h('span.frags');
  private readonly stance = h('span.stance');
  private readonly prompt = h('div.prompt');
  private readonly keys = h('div.keys');
  private readonly padHint = h('div.pad-hint', {}, 'Gamepad: press any button to connect it. If the sticks move the mouse, switch the Ally out of desktop control mode.');
  private readonly dust = h('div.dust');
  private readonly hurt = h('div.hurt');
  private lastHealth = 100;
  private sting = 0;
  private readonly cache = new Map<HTMLElement, string>();
  private device: Device | null = null;
  private age = 0;
  private squad = false;
  private offhand: World['offhand'] = 'smoke';
  /** The sandbox panel exists only in the sandbox. */
  panel = true;

  constructor(host: HTMLElement, private readonly input: Input, private readonly tuning: Tuning) {
    this.root = h('div.hud', {}, this.white, this.dust, this.hurt,
      h('div.status', {},
        h('div.gun', {}, this.ammo, this.reserve, h('div.meta', {}, this.weapon, this.frags)),
        h('div.health', {}, h('div.bar', {}, this.fill), this.health, this.stance)),
      this.prompt, this.keys, this.padHint);
    host.append(this.root);
  }

  private text(el: HTMLElement, s: string): void { if (this.cache.get(el) !== s) { this.cache.set(el, s); el.textContent = s; } }

  update(world: World, dt: number, extra: string | null, standUp: boolean): void {
    const p = world.player, w = p?.weapon;
    if (!p || !w) return;
    const s = this.tuning.weapons[w.id], label = (a: Action) => PROMPTS[this.input.device][a] ?? '';
    this.text(this.ammo, w.reload > 0 ? 'Reloading' : String(w.ammo));
    this.text(this.reserve, w.reload > 0 ? '' : world.cheats.unlimitedAmmo ? 'unlimited' : `/ ${w.reserve}`);
    this.text(this.weapon, s.name);
    this.text(this.frags, `${p.pouch.frag} ${p.pouch.frag === 1 ? 'frag' : 'frags'}, ${world.offhand === 'flash' ? `${p.pouch.flash} flash` : `${p.pouch.smoke} smoke`}`);
    const blind = p.stun / this.tuning.units.flash.playerSeconds;
    this.white.style.opacity = String(Math.min(1, blind * 1.3) * (this.flashes ? 0.9 : 0.25));
    const covered = world.besideCover(p);
    this.text(this.stance, p.hug && !p.hug.low ? (p.hug.lean ? 'Leaning out' : 'In cover') : !p.crouched ? '' : covered && world.ducked(p) ? 'In cover' : 'Crouched');
    this.text(this.health, String(Math.ceil(p.health)));
    this.fill.style.transform = `scaleX(${p.health / p.maxHealth})`;
    // Being shot at shows as dust at the edges of the screen, and a hit as a red pulse.
    this.dust.style.opacity = String(p.suppression / this.tuning.units.suppression.max);
    if (p.health < this.lastHealth) this.sting = 1;
    this.lastHealth = p.health;
    this.sting = Math.max(0, this.sting - dt * 2.2);
    this.hurt.style.opacity = String(Math.max(this.sting, p.health <= 35 ? 0.35 : 0));
    this.root.classList.toggle('low-ammo', w.reload <= 0 && w.ammo <= s.magazine * 0.25);
    this.root.classList.toggle('low-health', p.health <= 35);

    const casualty = p.state === 'active' ? world.casualtyNear(p) : null, helper = world.squad.some((u) => u.state === 'active');
    const msg = p.state !== 'active' ? (p.revive > 0 ? `Hold on. ${Math.round(p.revive * 100)}%` : p.state === 'down' && helper ? (world.orders.revive?.patient === p.id ? `Help is coming. ${Math.ceil(p.bleed)}` : `You're down. ${label('interact')}: call for help. ${Math.ceil(p.bleed)}`) : "You're down") + (standUp ? `. ${label('interact')} also gets you straight up here` : '')
      : casualty ? (casualty.revive > 0 ? `Reviving. ${Math.round(casualty.revive * 100)}%` : p.dragging !== null ? `Let go of ${label('interact')} to stop dragging` : `Hold ${label('interact')}: revive ${casualty.role && casualty.role !== 'leader' ? this.tuning.squad.roles[casualty.role].name.toLowerCase() : 'Marine'}. Walk to drag`)
      : p.stocking ? { magazine: 'Loading magazines', frag: 'Taking frags', smoke: 'Taking smoke', flash: 'Taking flashbangs', charge: 'Taking supplies' }[p.stocking.item]
      : world.nearCache(p) && world.missing(p) ? `Hold ${label('interact')}: refill ammo and grenades`
      : covered && !p.crouched && p.sinceSuppressed < 2 && w.sinceShot > 1 ? `${label('crouch')}: crouch behind cover`
      : helper && !world.orders.revive && world.units.some((u) => u.state === 'down') ? `${label('sendHelp')}: send help`
      : w.ammo === 0 && w.reserve === 0 ? 'Out of ammo. Refill at the green crate' : extra ?? '';
    this.text(this.prompt, msg);
    this.prompt.hidden = !msg;

    this.age += dt;
    if (this.squad !== world.squad.length > 0 && !this.squad) { this.squad = !this.squad; this.drawKeys(); }
    if (this.offhand !== world.offhand) { this.offhand = world.offhand; this.drawKeys(); }
    if (this.device !== this.input.device) { this.device = this.input.device; this.age = 0; this.drawKeys(); }
    this.keys.classList.toggle('gone', this.age > 14);
    this.padHint.hidden = this.input.padSeen || this.age > 14;
  }

  private drawKeys(): void {
    const p = PROMPTS[this.input.device], pad = this.input.device === 'gamepad';
    const rows: [string, string][] = [[pad ? 'Left stick' : 'WASD', 'Move'], [pad ? 'Right stick' : 'Mouse', 'Aim'], [p.fire!, 'Fire'], [p.focus!, 'Focus aim'], [p.frag!, 'Frag, hold to throw further'], [p.smoke!, this.offhand === 'flash' ? 'Flashbang, hold to throw further' : 'Smoke, hold to throw further'], [p.reload!, 'Reload, or put a grenade away'], [p.crouch!, 'Crouch behind low cover'], [pad ? 'Left stick' : 'WASD', 'Take cover: let go, then push into a wall'], ...(this.squad ? [[p.holdHere!, 'Squad: hold there'], [p.follow!, 'Squad: follow me'], [p.focusFire!, 'Squad: focus fire'], [p.sendHelp!, 'Squad: send help to a casualty'], [p.squadSupply!, 'Squad: resupply, while aiming at a crate'], [p.ability!, pad ? 'Squad: abilities, pick with left stick' : 'Squad: abilities']] as [string, string][] : []), [p.sprint!, 'Sprint'], ...(this.panel ? [[p.panel!, 'Sandbox panel']] as [string, string][] : [])];
    this.keys.replaceChildren(...rows.map(([k, v]) => h('div', {}, h('kbd', {}, k), v)));
  }
  /** Shows the control list again. */
  remind(): void { this.age = 0; }
}
