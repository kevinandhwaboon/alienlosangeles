import { PROMPTS, type Action, type Input } from '../core/input';
import type { Tuning, WeaponId } from '../data';
import type { LastStop, Loadout, Save } from '../sim/lastStop';
import type { SimEvent } from '../sim/types';
import { h } from './dom';
import { PadNav } from './padNav';

const KEY = 'saltline.last-stop';
export const readSave = (): Save | null => {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Save | null; return s && ['bus', 'walk', 'field'].includes(s.at) && s.player && Array.isArray(s.squad) ? s : null; } catch { return null; }
};
export const writeSave = (s: Save | null): void => {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* Private windows may refuse. */ }
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const PLACE: Record<Save['at'], string> = { bus: 'the church', walk: 'the bus', field: 'the school field' };

/** Objective, radio lines, the briefing before the mission and the sheet after it. */
export class MissionHud {
  readonly briefing: HTMLElement;
  readonly ended: HTMLElement;
  private readonly title = h('b');
  private readonly timer = h('span.clock');
  private readonly note = h('span');
  private readonly top = h('div.objective', {}, this.title, this.timer, this.note);
  private readonly who = h('b');
  private readonly words = h('span');
  private readonly radio = h('div.radio', { hidden: true }, this.who, this.words);
  private readonly toast = h('div.toast', { hidden: true }, 'Checkpoint reached');
  private readonly sheet = h('div.sheet');
  private readonly nav: PadNav;
  private readonly brief: PadNav;
  private fresh = 0;
  private toastLeft = 0;

  constructor(host: HTMLElement, hud: HTMLElement, tuning: Tuning, private readonly go: { start(l: Loadout): void; resume(s: Save): void }) {
    hud.append(this.top, this.radio, this.toast);
    const loadout: Loadout = { weapon: 'carbine', extra: 'frags' };
    const pick = <T extends string>(name: string, options: [T, string][], set: (v: T) => void, start: T) => {
      const buttons = options.map(([v, text]) => h('button', { type: 'button', ariaPressed: String(v === start), onclick: () => { set(v); buttons.forEach((b, i) => { b.ariaPressed = String(options[i]![0] === v); }); } }, text));
      return h('fieldset', {}, h('legend', {}, name), ...buttons);
    };
    const saved = readSave();
    this.briefing = h('section.briefing', {},
      h('h1', {}, 'Last Stop'),
      h('p', {}, 'Late afternoon, four blocks inside the evacuation line. A city bus is stranded with its driver and nine passengers. The things that walked out of the surf are in the streets around it. You are the Team Leader. Take your fire team in on foot, reach the bus, and get everyone to a helicopter.'),
      pick<WeaponId>('Weapon', (['carbine', 'rifle', 'shotgun'] as const).map((id) => [id, tuning.weapons[id].name]), (v) => { loadout.weapon = v; }, 'carbine'),
      pick<'frags' | 'ammo'>('Extra', [['frags', 'Two more frags'], ['ammo', 'Spare ammo pouch']], (v) => { loadout.extra = v; }, 'frags'),
      h('div.go', {},
        saved && h('button.primary', { onclick: () => go.resume(saved) }, `Continue from ${PLACE[saved.at]}`),
        h(saved ? 'button' : 'button.primary', { onclick: () => go.start({ ...loadout }) }, saved ? 'Start over' : 'Start mission'),
        h('a', { href: import.meta.env.BASE_URL }, 'Back to title')));
    this.ended = h('div.pause', { hidden: true }, this.sheet);
    host.append(this.briefing, this.ended);
    this.nav = new PadNav(this.ended);
    this.brief = new PadNav(this.briefing);
    this.briefing.querySelector<HTMLElement>('.primary')!.focus();
  }

  event(e: SimEvent): void {
    if (e.type === 'objective') this.fresh = 1.2;
    if (e.type === 'checkpoint') this.toastLeft = 3.5;
  }

  /** Swaps {action} for the button on the device in use. */
  static hint(text: string | null, input: Input): string | null {
    return text && text.replace(/\{(\w+)\}/g, (_, a: string) => PROMPTS[input.device][a as Action] ?? a);
  }

  update(m: LastStop, dt: number): void {
    const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
    this.fresh = Math.max(0, this.fresh - dt);
    this.toastLeft = Math.max(0, this.toastLeft - dt);
    this.toast.hidden = this.toastLeft <= 0;
    this.top.hidden = m.phase !== 'play' || !m.objective;
    this.top.classList.toggle('fresh', this.fresh > 0);
    set(this.title, m.objective);
    const holding = m.hold !== null && m.huey.phase !== 'down';
    this.timer.hidden = !holding;
    if (holding) set(this.timer, clock(Math.ceil(m.hold!)));
    const out = m.beat === 'walk' || m.beat === 'field';
    this.note.hidden = !out;
    if (out) set(this.note, m.aboard ? `Civilians: ${m.aboard} aboard, ${m.alive - m.aboard} to go` : `Civilians: ${m.alive} of 10`);
    this.radio.hidden = !m.radio || m.radio.left <= 0;
    if (m.radio) { set(this.who, m.radio.who); set(this.words, m.radio.text); }
  }

  end(m: LastStop, tries: number, names: Record<string, { name: string }>): void {
    const won = m.phase === 'won', all = m.alive === 10;
    const stat = (k: string, v: string) => [h('dt', {}, k), h('dd', {}, v)];
    const save = m.save;
    this.sheet.replaceChildren(
      h('h2', {}, won ? (all ? 'Everyone made it out' : `${m.alive} of 10 made it out`) : 'Mission failed'),
      h('p', {}, won ? (m.lost.length ? 'The bus is empty and the helicopter is away.' : 'The bus is empty, the helicopter is away, and your whole squad is on it.')
        : m.failure === 'civilians' ? 'Too many civilians were lost.' : 'You went down and there was no corpsman to reach you.'),
      h('dl.ended-stats', {}, ...stat('Civilians', `${m.alive} of 10`), ...stat('Squad lost', m.lost.length ? m.lost.map((r) => names[r]!.name).join(', ') : 'None'), ...stat('Waders killed', String(m.kills)), ...stat('Time', clock(m.seconds)), ...(tries ? stat('Retries', String(tries)) : [])),
      ...(won ? [] : [h('button', { onclick: () => { if (save) this.go.resume(save); else this.showBriefing(); } }, save ? `Retry from ${PLACE[save.at]}` : 'Try again')]),
      ...(won || save ? [h('button', { onclick: () => this.showBriefing() }, 'Play from the start')] : []),
      h('a', { href: import.meta.env.BASE_URL }, 'Quit to title'));
    this.ended.hidden = false;
    this.nav.focusFirst();
  }

  /** The briefing again, without the offer to continue. */
  showBriefing(): void {
    writeSave(null);
    location.reload();
  }

  input(i: Input): void { if (!this.briefing.hidden) this.brief.update(i); else if (!this.ended.hidden) this.nav.update(i); }
}
