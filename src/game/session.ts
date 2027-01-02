import { CivilianAI } from '../ai/civilians';
import { SquadAI } from '../ai/squad';
import { WaderAI } from '../ai/wader';
import { Input } from '../core/input';
import { FixedClock } from '../core/loop';
import { createTuning, type Tuning } from '../data';
import type { Place } from '../audio/guns';
import { Sound } from '../audio/sound';
import { levelBoxes } from '../levels/collide';
import type { Level } from '../levels/types';
import { GameView } from '../render/gameView';
import type { Huey } from '../sim/huey';
import type { Ride } from '../sim/ride';
import type { Train } from '../sim/train';
import { idleCommand, type SimEvent } from '../sim/types';
import { World } from '../sim/world';
import { FrameRate } from '../ui/frameRate';
import { Hud } from '../ui/hud';
import { SquadHud } from '../ui/squadHud';
import { BreachHud } from '../ui/breachHud';
import { AbilityWheel } from '../ui/abilityWheel';
import { PauseMenu } from '../ui/pauseMenu';
import { PlayerControl } from './control';

/** One running level. Missions and the sandbox both use this and nothing else. */
export class Session {
  readonly tuning: Tuning = createTuning();
  readonly clock = new FixedClock();
  readonly input: Input;
  readonly view: GameView;
  readonly control: PlayerControl;
  readonly hud: Hud;
  readonly squadHud: SquadHud;
  readonly sound: Sound;
  readonly pause: PauseMenu;
  world: World;
  ai: WaderAI | undefined;
  squadAi: SquadAI | undefined;
  civilians: CivilianAI | undefined;
  readonly wheel: AbilityWheel;
  private readonly breach: BreachHud;
  /** Lets the player get up alone. For testing only. */
  standUp = true;
  /** Point arrows at the last few aliens when they are off screen. */
  seekAliens = false;
  /** The story has the controls for a moment: nobody moves, nobody shoots. */
  watching = false;
  train: Train | null = null;
  /** Something in the air that the picture and the sound follow. */
  hueys: readonly Huey[] = [];
  ride: Ride | null = null;
  /** Runs after every simulation step. */
  onStep: (() => void) | null = null;
  /** Real time per drawn frame, in seconds. */
  frameSeconds = 0;
  frames = 0;
  /** Set by the sandbox panel while it holds the game still. */
  held = false;
  /** Extra line for the prompt area. */
  notice: string | null = null;
  onEvent: ((e: SimEvent) => void) | null = null;
  /** Runs right after devices are read and before anything acts on them. */
  onInput: (() => void) | null = null;
  onFrame: ((dt: number) => void) | null = null;
  private last = 0;
  /** The last screen refresh, drawn or not. */
  private seen = 0;
  readonly rate: FrameRate;
  private readonly rateToggle: HTMLButtonElement;
  private snap = true;

  /** What High Tide has and no other level does. Giving it makes ready for all of it. */
  constructor(readonly host: HTMLElement, public level: Level, seed: number, tide = false) {
    this.sound = new Sound(this.tuning);
    this.view = new GameView(host, level, this.tuning, tide);
    this.input = new Input(this.view.stage.renderer.domElement, this.tuning);
    this.control = new PlayerControl(this.input, this.view.stage.camera);
    this.hud = new Hud(host, this.input, this.tuning);
    this.squadHud = new SquadHud(host, this.hud.root, (x, y, z) => this.view.project(x, y, z), this.input);
    this.breach = new BreachHud(host, (x, y, z) => this.view.project(x, y, z), this.input);
    this.pause = new PauseMenu(host, this.tuning, {
      resume: () => this.setPaused(false), controls: () => this.hud.remind(),
      sound: (on) => { this.sound.enabled = on; }, shake: (on) => { this.view.rig.shakeEnabled = on; }, flashes: (on) => { this.hud.flashes = on; },
    });
    this.rate = new FrameRate(host, this.view.stage);
    this.rateToggle = this.pause.toggle('Frame rate', (on) => this.rate.show(on), this.rate.shown);
    this.pause.extra.append(this.rateToggle);
    this.wheel = new AbilityWheel(this.hud.root);
    this.world = this.createWorld(seed);
    for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => this.sound.start());
    window.addEventListener('blur', () => { if (!this.held) this.setPaused(true); });
  }

  private createWorld(seed: number): World {
    const w = new World({ boxes: levelBoxes(this.level), caches: this.level.caches, keepClear: this.level.keepClear, overheads: this.level.overheads, tuning: this.tuning, seed }), old = this.ai;
    const ai = (this.ai = new WaderAI(w, this.level.half));
    this.squadAi = new SquadAI(w, this.level.half);
    this.civilians = new CivilianAI(w, this.level.half);
    if (old) { ai.frozen = old.frozen; ai.holdFire = old.holdFire; }
    return w;
  }

  /** Throws the world away and starts clean. Cheats carry over. */
  restart(seed: number): World {
    const cheats = this.world.cheats;
    this.world = this.createWorld(seed);
    this.world.cheats = cheats;
    this.view.reset();
    this.squadHud.reset();
    this.control.reset(Math.PI);
    this.input.clearPresses();
    this.snap = true;
    return this.world;
  }

  /** Moves everyone to another place and starts clean there. Takes a moment, so cover the screen first. */
  enter(level: Level, seed: number): World {
    if (level !== this.level) { this.level = level; this.view.enter(level); }
    const w = this.restart(seed);
    this.view.warm();
    return w;
  }

  setPaused(on: boolean): void {
    this.pause.show(on);
    this.input.clearPresses();
  }

  start(): void { this.last = this.seen = performance.now(); this.view.stage.renderer.setAnimationLoop((t) => this.frame(t)); }

  private frame(now: number): void {
    const due = this.view.stage.due(now - this.seen);
    this.seen = now;
    if (!due) return;
    const dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000)), began = performance.now();
    this.last = now;
    this.frameSeconds = dt;
    this.input.poll();
    if (this.input.device === 'gamepad') this.sound.start();
    this.onInput?.();
    // The sandbox keeps this button for its panel.
    if (!this.hud.panel && this.input.take('panel')) this.rateToggle.click();
    if (this.input.take('pause')) this.setPaused(!this.pause.open);
    if (this.pause.open) this.pause.update(this.input);

    const still = this.pause.open || this.held, wasPaused = this.clock.paused, before = this.world.time;
    if (still) { this.control.dropThrow(); this.control.closeWheel(); }
    else this.control.update(Math.min(dt, 0.05), this.world);
    // Time slows while the wheel is open, so choosing does not cost a life.
    this.clock.slow = this.control.wheel.open ? this.tuning.input.wheel.slow : 1;
    this.clock.paused = still || wasPaused;
    this.clock.advance(dt, () => this.step());
    this.clock.paused = wasPaused;
    const simDt = this.world.time - before;

    const { look, onTarget, heading, wheel } = this.control, placing = this.control.placing || wheel.open, aim = wheel.open ? this.control.spot(this.world) : this.control.aim;
    this.view.render(this.world, { aim, look, heading, focusAim: this.input.isHeld('focus') && !still, onTarget, showAim: true, placing, crate: this.control.crate }, Math.min(dt, 0.05), this.clock.alpha, simDt, this.snap);
    this.snap = false;
    // After the pose, so tracers leave the muzzle where it is drawn.
    for (const e of this.world.takeEvents()) { this.view.handle(e, this.world); this.squadHud.event(e, this.world); this.hear(e); this.onEvent?.(e); }
    this.hud.update(this.world, dt, this.notice, this.standUp);
    this.wheel.update(this.world, wheel);
    this.breach.update(this.world, this.control.door, Boolean(this.hud.root.hidden) || wheel.open);
    this.squadHud.update(this.world, dt, this.seekAliens, this.control.crate);
    const f = this.view.rig.focus;
    this.sound.rotor(still ? 0 : Math.max(0, ...this.hueys.filter((h) => h.phase !== 'away').map((h) => Math.min(1, 22 / (12 + Math.hypot(h.x - f.x, h.y, h.z - f.z))))));
    const r = this.ride, engine = r && r.phase !== 'gone' && r.phase !== 'parked' && !still ? Math.min(1, 14 / (8 + Math.hypot(r.x - f.x, r.z - f.z))) : 0;
    this.sound.engine(engine, r?.moving ? Math.abs(r.speed) / 10 : 0);
    const t = this.train;
    this.sound.train(t && !still ? Math.min(1, 18 / (10 + Math.hypot(t.x - f.x, t.z - f.z))) : 0, t?.moving ? t.speed / this.tuning.hightide.train.cruise : 0);
    this.view.stage.adapt(dt);
    this.onFrame?.(dt);
    if (this.frames === 0) this.view.warm();
    this.rate.frame(dt, performance.now() - began);
    this.frames++;
  }

  private step(): void {
    const c = this.watching ? idleCommand() : this.control.command(), p = this.world.player;
    if (this.standUp && p && p.state !== 'active' && c.interact && p.stateTime > this.tuning.sandbox.standUpAfter) this.world.heal(p);
    this.world.step(c);
    this.onStep?.();
  }

  /** Where a unit is for the ear, measured from what the camera follows. */
  private place(id: number): Place {
    const u = this.world.byId(id), f = this.view.rig.focus;
    return u ? { mine: u === this.world.player, dx: u.x - f.x, dz: u.z - f.z } : { mine: false, dx: 0, dz: 0 };
  }

  private hear(e: SimEvent): void {
    const s = this.sound;
    switch (e.type) {
      case 'shot': return s.shot(e.weapon, e.unit, this.place(e.unit));
      case 'hit': return e.zone === 'core' ? s.core() : e.zone === 'flank' ? s.flank() : s.armor();
      case 'mark': return s.mark(e.kill);
      case 'popup': return s.popup();
      case 'plate': return s.plate(e.friendly);
      case 'wall': return s.wall();
      case 'explosion': return s.explosion();
      case 'doorHit': return s.doorHit(e.way === 'hammer', e.gave);
      case 'doorBlast': return s.doorBlast();
      case 'count': return s.count(e.left === 1);
      case 'death': return s.death();
      case 'reload': { const w = this.world.byId(e.unit)?.weapon; return w ? s.reload(w.id, this.tuning.weapons[w.id].reloadSeconds, e.unit, this.place(e.unit)) : undefined; }
      case 'empty': { const w = this.world.byId(e.unit)?.weapon; return w ? s.empty(w.id, this.place(e.unit)) : undefined; }
      case 'charge': return s.charge(this.tuning.units.wader.gun.warning);
      case 'bolt': return s.bolt();
      case 'boltHit': return s.boltHit();
      case 'pinned': return s.pinned();
      case 'pin': return s.pin();
      case 'bounce': return s.bounce(e.force);
      case 'smoke': return s.smoke();
      case 'flash': return s.flash();
      case 'throw': return s.throwFrag();
      // Only the player's own pouches. Three more would rustle without end.
      case 'stow': return this.place(e.unit).mine ? s.stow() : undefined;
      case 'resupply': return this.place(e.unit).mine ? s.resupply() : undefined;
      case 'revived': return s.resupply();
      case 'launch': return s.rocket();
      case 'say': return s.radio();
      case 'checkpoint': return s.waveClear();
      case 'lob': return s.lob();
      case 'lanceCharge': return s.lanceCharge(e.seconds);
      case 'lance': return s.lance();
      case 'splash': return s.splash();
      case 'slam': return s.slam();
      case 'breach': return s.breach();
      case 'wave': return s.wave();
      case 'waveClear': return s.waveClear();
      case 'down': case 'lost': return s.down();
      case 'damage': return e.unit === this.world.player?.id ? s.hurt() : undefined;
    }
  }
}
