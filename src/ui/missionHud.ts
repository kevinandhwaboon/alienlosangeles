import { PROMPTS, type Action, type Input } from '../core/input';
import type { Tuning, WeaponId } from '../data';
import type { Loadout, SquadSave } from '../sim/checkpoint';
import type { Story } from '../sim/story';
import type { SimEvent } from '../sim/types';
import { h } from './dom';
import { PadNav } from './padNav';

/** How one mission is told: its words, where its save is kept, and what goes on the sheet at the end. */
export interface Telling<M> {
  key: string;
  title: string;
  intro: string;
  /** What each checkpoint is called. */
  places: Record<string, string>;
  /** What stands under the objective. */
  status(m: M): { clock: number | null; note: string | null; /** What is left of something big, 0 to 1. */ boss?: number | null };
  /** The heading and first line of the sheet at the end, and what is counted besides the usual. */
  report(m: M): { heading: string; text: string; stats: [string, string][] };
  /** A lesson rather than a fight: nobody picks a loadout, and the sheet counts only what `report` counts. */
  lesson?: {
    /** Offers to leave out the first part, before it starts. */
    skip: string; onSkip(): void;
    /** Offers to do the last part again, after it ends. */
    again: string;
    /** Where to go next. */
    next: { text: string; href: string };
  };
}
type Saved = SquadSave & { at: string };
type Told = Story & { save: Saved | null };

/** Keeps the last checkpoint between visits. */
export class SaveSlot<S extends Saved> {
  constructor(private readonly key: string, private readonly places: Record<string, string>) {}
  read(): S | null {
    try { const s = JSON.parse(localStorage.getItem(this.key) ?? 'null') as S | null; return s && s.at in this.places && s.player && Array.isArray(s.squad) ? s : null; } catch { return null; }
  }
  write(s: S | null): void {
    try { if (s) localStorage.setItem(this.key, JSON.stringify(s)); else localStorage.removeItem(this.key); } catch { /* Private windows may refuse. */ }
  }
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Objective, radio lines, the briefing before the mission and the sheet after it. */
export class MissionHud<M extends Told, S extends Saved> {
  readonly saves: SaveSlot<S>;
  readonly briefing: HTMLElement;
  readonly ended: HTMLElement;
  private readonly title = h('b');
  private readonly timer = h('span.clock');
  private readonly note = h('span');
  private readonly life = h('i');
  private readonly boss = h('div.boss', { hidden: true }, this.life);
  private readonly top = h('div.objective', {}, this.title, this.timer, this.note, this.boss);
  private readonly who = h('b');
  private readonly words = h('span');
  private readonly radio = h('div.radio', { hidden: true }, this.who, this.words);
  private readonly toast = h('div.toast', { hidden: true }, 'Checkpoint reached');
  private readonly sheet = h('div.sheet');
  private readonly nav: PadNav;
  private readonly brief: PadNav;
  private fresh = 0;
  private toastLeft = 0;

  constructor(host: HTMLElement, hud: HTMLElement, tuning: Tuning, private readonly telling: Telling<M>, private readonly go: { start(l: Loadout): void; resume(s: S): void }) {
    this.saves = new SaveSlot(telling.key, telling.places);
    hud.append(this.top, this.radio, this.toast);
    const loadout: Loadout = { weapon: 'carbine', extra: 'frags' };
    const pick = <T extends string>(name: string, options: [T, string][], set: (v: T) => void, start: T) => {
      const buttons = options.map(([v, text]) => h('button', { type: 'button', ariaPressed: String(v === start), onclick: () => { set(v); buttons.forEach((b, i) => { b.ariaPressed = String(options[i]![0] === v); }); } }, text));
      return h('fieldset', {}, h('legend', {}, name), ...buttons);
    };
    const saved = this.saves.read();
    this.briefing = h('section.briefing', {},
      h('h1', {}, telling.title),
      h('p', {}, telling.intro),
      !telling.lesson && pick<WeaponId>('Weapon', (['carbine', 'rifle', 'shotgun'] as const).map((id) => [id, tuning.weapons[id].name]), (v) => { loadout.weapon = v; }, 'carbine'),
      !telling.lesson && pick<'frags' | 'ammo'>('Extra', [['frags', 'Two more frags'], ['ammo', 'Spare ammo pouch']], (v) => { loadout.extra = v; }, 'frags'),
      h('div.go', {},
        saved && h('button.primary', { onclick: () => go.resume(saved) }, `Continue from ${telling.places[saved.at]}`),
        h(saved ? 'button' : 'button.primary', { onclick: () => go.start({ ...loadout }) }, saved ? 'Start over' : telling.lesson ? 'Start training' : 'Start mission'),
        telling.lesson && !saved ? h('button', { onclick: telling.lesson.onSkip }, telling.lesson.skip) : null,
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

  /** Swaps {action} for the button on the device in use, and {keyboard|gamepad} for the words that fit it. */
  static hint(text: string | null, input: Input): string | null {
    return text && text.replace(/\{([^|{}]+)\|([^|{}]+)\}/g, (_, keys: string, pad: string) => (input.device === 'gamepad' ? pad : keys)).replace(/\{(\w+)\}/g, (_, a: string) => PROMPTS[input.device][a as Action] ?? a);
  }

  update(m: M, dt: number): void {
    const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
    this.fresh = Math.max(0, this.fresh - dt);
    this.toastLeft = Math.max(0, this.toastLeft - dt);
    this.toast.hidden = this.toastLeft <= 0;
    this.top.hidden = m.phase !== 'play' || !m.objective;
    this.top.classList.toggle('fresh', this.fresh > 0);
    set(this.title, m.objective);
    const { clock: left, note, boss = null } = this.telling.status(m);
    this.timer.hidden = left === null;
    if (left !== null) set(this.timer, clock(Math.ceil(left)));
    this.note.hidden = !note;
    if (note) set(this.note, note);
    this.boss.hidden = boss === null;
    if (boss !== null) this.life.style.transform = `scaleX(${boss})`;
    this.radio.hidden = !m.radio || m.radio.left <= 0;
    if (m.radio) { set(this.who, m.radio.who); set(this.words, m.radio.text); }
  }

  end(m: M, tries: number, names: Record<string, { name: string }>): void {
    const won = m.phase === 'won', { heading, text, stats } = this.telling.report(m), save = m.save as S | null;
    const stat = ([k, v]: [string, string]) => [h('dt', {}, k), h('dd', {}, v)];
    const lesson = this.telling.lesson, all: [string, string][] = lesson ? stats : [...stats, ['Squad lost', m.lost.length ? m.lost.map((r) => names[r]!.name).join(', ') : 'None'], ['Waders killed', String(m.kills)], ['Time', clock(m.seconds)], ...(tries ? [['Retries', String(tries)] as [string, string]] : [])];
    this.sheet.replaceChildren(
      h('h2', {}, heading), h('p', {}, text), h('dl.ended-stats', {}, ...all.flatMap(stat)),
      ...(won ? [] : [h('button', { onclick: () => { if (save) this.go.resume(save); else this.showBriefing(); } }, save ? `Retry from ${this.telling.places[save.at]}` : 'Try again')]),
      ...(won && save && lesson ? [h('button', { onclick: () => this.go.resume(save) }, lesson.again), h('a', { href: lesson.next.href }, lesson.next.text)] : []),
      ...(won || save ? [h('button', { onclick: () => this.showBriefing() }, 'Play from the start')] : []),
      h('a', { href: import.meta.env.BASE_URL }, 'Quit to title'));
    this.ended.hidden = false;
    this.nav.focusFirst();
  }

  /** The briefing again, without the offer to continue. */
  showBriefing(): void {
    this.saves.write(null);
    location.reload();
  }

  input(i: Input): void { if (!this.briefing.hidden) this.brief.update(i); else if (!this.ended.hidden) this.nav.update(i); }
}
