import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, lerpAngle, wrap, yawOf, type Vec2 } from '../core/math';
import { STEP } from '../core/loop';
import type { Tuning } from '../data';
import type { Level } from '../levels/types';
import type { Huey } from '../sim/huey';
import type { Frag, Role, SimEvent, ThrowKind, Unit, Work } from '../sim/types';
import type { World } from '../sim/world';
import { FRAG_MATERIAL, grenadeGeometry } from '../units/frag';
import { armFor, equip, handProps, marine, pose, ROLE_COLORS, type MarineAnim, type MarineModel } from '../units/marine';
import { AimCone } from './aimCone';
import { BoardView } from './boardView';
import type { Board } from '../sim/boards';
import { BeaconView } from './beaconView';
import { BreachView } from './breachView';
import { CameraRig } from './cameraRig';
import { Effects } from './effects';
import { LevelView } from './levelView';
import { SeaView } from './seaView';
import { TideView, type TideScene } from './tideView';
import { HitMarks } from './hitMarks';
import { Litter } from './litter';
import { SmokeClouds } from './smokeClouds';
import { CivilianBatch } from './civilianBatch';
import { HueyView } from './hueyView';
import { MarineBatch } from './marineBatch';
import { HumveeView } from './humveeView';
import type { Ride } from '../sim/ride';
import { StatusRings } from './statusRings';
import { Stage } from './stage';
import { ThrowArc } from './throwArc';
import { UnitShadows } from './unitShadows';
import { send } from './upload';
import { WaderBatch, type WaderAnim, type WaderPlacement } from './waderBatch';

export interface ViewState {
  aim: Vec2; look: Vec2; heading: number; focusAim: boolean; onTarget: boolean; showAim: boolean;
  /** Show the aimed spot on the ground, for putting something there. */
  placing: boolean;
  /** An ammo crate to light up. */
  crate?: Vec2 | null;
}

/** The twelve edges of a box as thin bars, since lines are only a pixel wide. */
function outline(w: number, h: number, d: number, thick: number): T.Mesh {
  const parts: T.BufferGeometry[] = [], bar = (a: number, b: number, c: number, x: number, y: number, z: number) => parts.push(new T.BoxGeometry(a, b, c).translate(x, y, z));
  for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) { bar(w + thick, thick, thick, 0, i * h, j * d); bar(thick, h, thick, i * w, 0, j * d); bar(thick, thick, d, i * w, j * h, 0); }
  return new T.Mesh(mergeGeometries(parts), new T.MeshBasicMaterial({ color: 0xfff6dc, fog: false, depthTest: false, transparent: true, opacity: 0.95 }));
}

/** Maps the throw clock onto the pose: 0 pouch, 1 pin, 2 coil, 3 waiting fully coiled, 4 release, 5 done. */
function throwPhase(u: Unit, tuning: Tuning): number | null {
  const t = u.throwing, f = tuning.units.throwing;
  if (!t) return null;
  if (t.swing >= 0) return t.swing < f.swing ? 3 + t.swing / f.swing : Math.min(5, 4 + (t.swing - f.swing) / f.follow);
  if (t.time < f.draw) return t.time / f.draw;
  if (t.time < f.draw + f.pin) return 1 + (t.time - f.draw) / f.pin;
  return Math.min(3, 2 + (t.time - f.draw - f.pin) / f.coil);
}

/** Draws a World. Reads the simulation, never changes it. */
export class GameView {
  readonly stage: Stage;
  readonly rig: CameraRig;
  readonly effects = new Effects();
  level: LevelView;
  /** Open water, where the level has any. */
  private sea: SeaView | null = null;
  /** The mortars, the heavy vehicle and the train of High Tide. */
  tide: TideScene | null = null;
  private readonly tideView: TideView | null;
  private readonly shells: T.InstancedMesh;
  readonly waders = new WaderBatch(48);
  readonly civilians = new CivilianBatch();
  private readonly helis = [new HueyView(), new HueyView()];
  /** The helicopters, when the level has any. */
  hueys: readonly Huey[] = [];
  /** Spots marked with coloured smoke. */
  signals: readonly (Vec2 & { blown: number })[] = [];
  /** Somewhere to show the player for a moment. They keep control, and the camera leans far enough to take it in. */
  glance: Vec2 | null = null;
  /** What to watch once the player has climbed into one. */
  farewell: Vec2 = { x: 0, z: 0 };
  private readonly eye = { x: 0, z: 0 };
  readonly humvee = new HumveeView();
  /** The vehicle that brings the squad in, when there is one. */
  ride: Ride | null = null;
  private smolder: Vec2[] = [];
  private readonly marines = new Map<number, MarineModel>();
  private readonly troops = new MarineBatch();
  private readonly spare: MarineModel[] = [];
  private readonly anims = new Map<number, WaderAnim>();
  private readonly grenades: Record<ThrowKind, T.InstancedMesh>;
  private readonly arc = new ThrowArc();
  private readonly smoke = new SmokeClouds();
  private readonly marker = new T.Group();
  readonly cone = new AimCone();
  private readonly rings = new StatusRings();
  private readonly shadows = new UnitShadows();
  /** Body parts that cast a shadow, worked out once per model. */
  private readonly casters = new WeakMap<MarineModel, T.Mesh[]>();
  private readonly from = new T.Vector3();
  private readonly to = new T.Vector3();
  private readonly m = new T.Matrix4();
  private readonly handGap = new WeakMap<Frag, T.Vector3>();
  private readonly spin = new T.Quaternion();
  private readonly euler = new T.Euler();
  private readonly one = new T.Vector3(1, 1, 1);
  private readonly fired = new Map<number, number>();
  private readonly bolts: T.InstancedMesh;
  private readonly crouch = new WeakMap<MarineModel, number>();
  private readonly sight = new WeakMap<MarineModel, number>();
  /** How far each weapon is tucked away from a wall, and each back pressed to one. */
  private readonly jobs = new WeakMap<MarineModel, { on: number; kind: Work['kind']; k: number }>();
  private readonly near = new WeakMap<MarineModel, { up: number; down: number; back: number; aid: number; done: number; reach: number; bag: number; item: number; count: number; reload: number }>();
  private heading = 0;
  /** Doors, and the dark over rooms nobody has looked into. */
  doors: BreachView | null = null;
  private beacon: BeaconView | null = null;
  /** The range, when the level has one: the boards to draw, and what draws them. */
  boards: readonly Board[] = [];
  private boardView: BoardView | null = null;
  readonly litter: Litter;
  readonly marks: HitMarks;
  /** Bright edges round the crate the player points at. */
  readonly crate = outline(1.3, 0.62, 0.82, 0.045);
  private lastStep = 0;

  /** `tide` also makes what only High Tide has. */
  constructor(host: HTMLElement, level: Level, private readonly tuning: Tuning, tide = false) {
    this.stage = new Stage(host, tuning);
    this.rig = new CameraRig(this.stage.camera, tuning);
    this.level = new LevelView(level, tuning);
    this.tideView = tide ? new TideView(tuning) : null;
    this.shells = new T.InstancedMesh(new T.CapsuleGeometry(0.2, 0.55, 3, 10).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(0xffa03a).multiplyScalar(2.2), fog: false }), 16);
    this.shells.frustumCulled = false;
    this.litter = new Litter(tuning);
    this.marks = new HitMarks(tuning);
    const thrown = (kind: ThrowKind) => { const m = new T.InstancedMesh(grenadeGeometry(kind), FRAG_MATERIAL, 12); m.castShadow = true; m.frustumCulled = false; return m; };
    this.grenades = { frag: thrown('frag'), smoke: thrown('smoke'), flash: thrown('flash') };
    // Bolts glow hard and trail light. Amber belongs to the aliens alone.
    this.bolts = new T.InstancedMesh(new T.CapsuleGeometry(0.07, 0.7, 3, 8).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(0xffa03a).multiplyScalar(2.4), fog: false }), 64);
    this.bolts.frustumCulled = false;

    const flat = (g: T.BufferGeometry) => g.rotateX(-Math.PI / 2);
    const ring = new T.Mesh(flat(new T.RingGeometry(0.26, 0.31, 32)), new T.MeshBasicMaterial({ color: 0xf2eadb, transparent: true, opacity: 0.85, depthTest: false, fog: false }));
    const dot = new T.Mesh(flat(new T.CircleGeometry(0.06, 12)), ring.material);
    this.marker.add(ring, dot);
    this.marker.renderOrder = ring.renderOrder = dot.renderOrder = 6;
    this.stage.scene.add(this.level.root, this.troops.root, this.waders.root, this.civilians.root, ...this.helis.map((o) => o.root), this.humvee.root, this.effects.root, ...Object.values(this.grenades), this.arc.mesh, this.smoke.mesh, this.bolts, this.marker, this.cone.mesh, this.rings.mesh, this.shadows.mesh, this.litter.root, this.marks.mesh, this.crate);
    this.stage.scene.add(this.shells, this.humvee.yard);
    if (this.tideView) this.stage.scene.add(this.tideView.root);
    this.crate.visible = false;
    this.crate.renderOrder = 19;
    this.furnish(level);
  }

  private furnish(level: Level): void {
    this.smolder = level.props.filter((q) => q.kind === 'wreck' && !level.sea);
    this.sea = level.sea ? new SeaView(level.sea.x) : null;
    if (this.sea) this.stage.scene.add(this.sea.root);
    this.doors?.root.removeFromParent();
    this.doors = level.doors ? new BreachView(level, this.tuning) : null;
    if (this.doors) this.stage.scene.add(this.doors.root);
    this.boardView?.root.removeFromParent();
    this.boardView = level.boards ? new BoardView(level.boards) : null;
    if (this.boardView) this.stage.scene.add(this.boardView.root);
    this.beacon?.root.removeFromParent();
    const spire = level.props.find((q) => q.kind === 'beacon');
    this.beacon = spire ? new BeaconView(spire) : null;
    if (this.beacon) this.stage.scene.add(this.beacon.root);
  }
  /** Swaps the place for another one. Everyone and everything else stays ready. */
  enter(level: Level): void {
    this.level.dispose();
    this.sea?.root.removeFromParent();
    this.level = new LevelView(level, this.tuning);
    this.stage.scene.add(this.level.root);
    this.furnish(level);
  }

  /**
   * Draws one of everything, seen or not, so the graphics card has all it needs before play.
   * Left to the first time something appears, that work freezes the game for a moment.
   */
  warm(): void {
    this.shadows.prepare([...this.waders.casters, ...this.civilians.casters]);
    for (const m of this.marines.values()) this.troops.prepare(m);
    const { scene } = this.stage, back: (() => void)[] = [];
    scene.traverse((o) => {
      // Lights stay as they are: a different set of lights would prepare the wrong thing.
      if (o instanceof T.Light) return;
      const { visible, frustumCulled } = o, count = o instanceof T.InstancedMesh ? o.count : 0;
      back.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; if (o instanceof T.InstancedMesh) o.count = count; });
      o.visible = true; o.frustumCulled = false;
      if (o instanceof T.InstancedMesh) o.count = Math.max(1, count);
    });
    this.level.setFaded(true); this.tideView?.setFaded(true); this.stage.render();
    this.level.setFaded(false); this.tideView?.setFaded(false); this.stage.render();
    for (const f of back) f();
    this.stage.render();
  }

  async loadHelicopters(): Promise<void> { await Promise.all(this.helis.map((o) => o.load())); }

  /** Drops everything tied to the old world. */
  reset(): void {
    this.spare.push(...this.marines.values());
    this.marines.clear();
    this.anims.clear();
    this.fired.clear();
    this.effects.clear();
    this.litter.clear();
    this.marks.clear();
    this.civilians.reset();
    this.tideView?.reset();
  }

  private marineFor(u: Unit): MarineModel {
    let m = this.marines.get(u.id);
    if (!m) {
      const role: Role = u.role ?? 'leader', old = this.spare.findIndex((o) => o.role === role);
      m = old >= 0 ? this.spare.splice(old, 1)[0]! : marine(role);
      m.ring.visible = false;
      this.marines.set(u.id, m);
    }
    return m;
  }

  render(world: World, s: ViewState, dt: number, alpha: number, simDt: number, snap = false): void {
    this.heading = s.heading;
    const p = world.player, at = (u: Unit) => ({ x: lerp(u.px, u.x, alpha), z: lerp(u.pz, u.z, alpha) });
    const riding = p !== null && p.riding !== null && this.ride !== null, onTrain = p !== null && p.riding !== null && this.tide?.train != null, leaving = p !== null && p.riding !== null && !riding && !onTrain;
    // Aboard a helicopter, the camera drifts to where both can be seen leaving.
    if (leaving) { const k = 1 - Math.exp(-1.2 * dt); this.eye.x += (this.farewell.x - this.eye.x) * k; this.eye.z += (this.farewell.z - this.eye.z) * k; }
    else if (p) Object.assign(this.eye, at(p));
    // A passenger looks where the road goes.
    this.rig.shot = this.tide?.shot ?? null;
    this.rig.update(dt, p && this.eye, onTrain ? { x: this.tuning.camera.trainLook * (this.tide!.train!.moving ? 1 : 0.3), z: 0 } : riding ? { x: 0, z: -this.tuning.camera.rideLook } : leaving ? { x: 0, z: 0 } : s.look, s.focusAim && !riding && !leaving && !onTrain, snap, p?.throwing && !p.throwing.released ? world.throwTarget(p).to : this.glance, riding ? this.tuning.camera.rideZoom : leaving ? this.tuning.camera.leaveZoom : onTrain ? this.tuning.camera.trainZoom : 1);
    const haze = this.stage.scene.fog as T.Fog, clear = this.rig.clear;
    haze.near = this.tuning.camera.hazeFrom * clear; haze.far = this.tuning.camera.hazeTo * clear;
    this.stage.see(haze.far);
    this.level.see(haze.far, this.stage.camera.position.z);

    const aliens: WaderPlacement[] = [], watched: Vec2[] = [];
    this.rings.begin();
    this.shadows.begin();
    this.civilians.begin();
    for (const u of world.units) {
      const pos = at(u), yaw = lerpAngle(u.pyaw, u.yaw, alpha);
      // Drawn with the rest of the range. Walls in front of it still have to fade.
      if (u.kind === 'target') { watched.push(pos); continue; }
      if (u.kind === 'marine') { this.drawMarine(world, u, pos, yaw, dt, alpha); if (!u.riding) this.drawRing(u, pos); if (u.state !== 'dead') watched.push(pos); continue; }
      if (u.kind === 'civilian') { this.civilians.add(u, pos, yaw, world.time, dt, this.shadows, u.riding ? lerp(u.riding.py, u.riding.y, alpha) : 0); if (u.state === 'active' && !u.riding) { watched.push(pos); this.rings.add(pos.x, pos.z, 0.42, 0xffffff, u.health / u.maxHealth); } continue; }
      let anim = this.anims.get(u.id);
      if (!anim) this.anims.set(u.id, (anim = WaderBatch.anim(u.id)));
      const b = u.brain, g = this.tuning.units.wader.gun, wait = (b?.state === 'pinned' ? g.pinnedInterval : g.interval) - g.warning;
      anim.state = u.state === 'dead' ? 'dead' : u.stun > 0 ? 'cut' : b?.forced ?? (u.frozen ? 'ready' : b?.state ?? 'ready');
      const speed = Math.hypot(u.vx, u.vz), k = speed > 0.1 ? Math.min(1, speed / 2) / speed : 0, s = Math.sin(yaw), c = Math.cos(yaw);
      aliens.push({
        ...pos, y: u.riding ? lerp(u.riding.py, u.riding.y, alpha) : 0, tilt: u.riding?.tilt ?? 0, grip: u.riding?.grip ?? 0, unarmed: u.serving, scale: u.boss ? this.tuning.units.commander.scale : 1, yaw, anim, crouch: u.crouched, travel: u.travel, moveX: (u.vx * c - u.vz * s) * k, moveZ: (u.vx * s + u.vz * c) * k,
        charge: b && u.state === 'active' ? Math.min(1, Math.max(0, (b.cycle - wait) / g.warning)) : 0, since: world.time - (this.fired.get(u.id) ?? -9),
      });
      if (u.state === 'active') watched.push(pos);
      // Still up in the sky: it burns on the way down.
      if (u.riding && u.riding.y > 4 && u.riding.y < u.riding.py && simDt > 0) this.effects.shellTrail(pos.x, lerp(u.riding.py, u.riding.y, alpha) + 1, pos.z);
    }
    for (const [id, m] of this.marines) if (!world.byId(id)) { this.spare.push(m); this.marines.delete(id); }
    for (const id of this.anims.keys()) if (!world.byId(id)) this.anims.delete(id);
    this.waders.update(aliens, world.time - (1 - alpha) * STEP, simDt, this.stage.camera, this.shadows);
    this.civilians.end();
    this.shadows.end();
    this.helis.forEach((o, i) => o.update(this.hueys[i] ?? null, alpha, simDt, this.effects, this.rig));
    this.humvee.update(this.ride, alpha, simDt, this.effects, this.rig);
    this.tideView?.update(this.tide, alpha, world.time, dt, simDt, this.effects, this.rig);
    this.sea?.update(world.time);
    this.doors?.update(world, dt, simDt, this.effects, this.rig);
    this.beacon?.update(world, simDt, this.effects);
    this.boardView?.update(this.boards, alpha);
    if (this.level.late) this.level.late.visible = this.tide?.jammed ?? false;
    if (simDt > 0) for (const s of this.signals) this.effects.signal(s.x, s.z, s.blown, simDt);
    if (simDt > 0) for (const s of this.smolder) if (Math.hypot(s.x - this.rig.focus.x, s.z - this.rig.focus.z) < 31) this.effects.smolder(s.x, s.z, simDt);

    this.drawFrags(world, alpha, simDt);
    this.drawBolts(world, alpha, simDt);

    this.rings.end();
    this.drawAim(world, s, p && at(p), dt);
    this.crate.visible = s.crate != null;
    if (s.crate) { this.crate.position.set(s.crate.x, 0.26, s.crate.z); this.crate.scale.setScalar(1 + 0.05 * Math.sin(performance.now() / 130)); }
    this.smoke.update(world.clouds, (c) => world.cloudRadius(c), this.tuning.units.smoke.radius, world.time, this.stage.camera);
    this.level.updateFades(dt, this.stage.camera.position, this.sea && this.rig.lean > 0.5 ? [] : watched);
    this.litter.update(simDt, world.boxes);
    this.marks.update(dt, this.stage.camera.aspect);
    this.effects.update(simDt, this.stage.camera);
    this.troops.flush(this.stage.camera);
    this.stage.aimSun(this.rig.focus.x, this.rig.focus.z);
    this.stage.render();
  }

  private drawRing(u: Unit, pos: Vec2): void {
    if (u.state === 'dead') return;
    if (u.state === 'down') this.rings.add(pos.x, pos.z, 1.05, 0xff5a2b, u.bleed / this.tuning.squad.bleedSeconds, u.revive);
    else this.rings.add(pos.x, pos.z, 0.58, u.ally ? 0x9fb58a : ROLE_COLORS[u.role ?? 'leader'], u.health / u.maxHealth);
  }

  private drawAim(world: World, s: ViewState, pos: Vec2 | null | undefined, dt: number): void {
    const p = world.player, { muzzleHeight, throwing: f } = this.tuning.units;
    if (!p || !pos || !s.showAim || p.riding || p.state !== 'active') { this.marker.visible = this.cone.mesh.visible = false; this.cone.strength = 0; this.arc.hide(); return; }

    const busy = (!p.aiming && !p.hug) || p.sprinting || p.throwing !== null;
    this.cone.update({
      ...pos, yaw: s.heading, spreadDeg: world.spreadDeg(p, s.focusAim), onTarget: s.onTarget,
      strength: busy ? 0 : (p.weapon?.reload ?? 0) > 0 || p.tucked ? 0.35 : 1,
    }, world.boxes, muzzleHeight, dt);

    const t = p.throwing && !p.throwing.released ? p.throwing : null, land = t && world.throwTarget(p);
    // Where the squad has been told to hold stays marked.
    const post = world.orders.type === 'hold' ? world.orders.at : null;
    if (!land) this.arc.hide();
    this.marker.visible = s.placing || land !== null || post !== null;
    if (land) {
      this.marker.position.set(land.to.x, land.floor + 0.04, land.to.z);
      const { radius } = this.tuning.units[t!.kind];
      if (t!.kind === 'smoke') this.effects.paleRing(land.to.x, land.floor + 0.05, land.to.z, radius, 0.6);
      else this.effects.dangerRing(land.to.x, land.floor + 0.05, land.to.z, radius, 0.8, 0);
      // From where the hand lets go, not from wherever it is while it fetches the grenade.
      const s1 = Math.sin(t!.yaw), c1 = Math.cos(t!.yaw), out = this.from.set(pos.x - c1 * 0.25 + s1 * 0.3, f.releaseHeight, pos.z + s1 * 0.25 + c1 * 0.3);
      this.arc.show(pos, land.land, land.floor, out, f.releaseHeight, f.arcHeight, world.time);
    } else if (post && !s.placing) this.marker.position.set(post.x, 0.04, post.z);
    else this.marker.position.set(s.aim.x, 0.04, s.aim.z);
  }

  private drawBolts(world: World, alpha: number, simDt: number): void {
    const n = Math.min(64, world.bolts.length), y = this.tuning.units.muzzleHeight;
    for (let i = 0; i < n; i++) {
      const b = world.bolts[i]!, p = this.from.set(lerp(b.px, b.x, alpha), y, lerp(b.pz, b.z, alpha));
      this.bolts.setMatrixAt(i, this.m.compose(p, this.spin.setFromEuler(this.euler.set(0, yawOf(b.dx, b.dz), 0, 'YXZ')), this.one));
      if (simDt > 0) this.effects.boltTrail(p.x, y, p.z);
    }
    this.bolts.count = n;
    this.bolts.visible = n > 0;
    send(n, this.bolts.instanceMatrix);
  }

  private drawFrags(world: World, alpha: number, simDt: number): void {
    const count: Record<ThrowKind, number> = { frag: 0, smoke: 0, flash: 0 };
    let shells = 0;
    for (const f of world.frags) {
      if (f.blast === 'shell' || f.blast === 'lance') {
        const t = f.age - (1 - alpha) * STEP, { radius } = this.tuning.units[f.blast];
        this.effects.dangerRing(f.to.x, 0.06, f.to.z, radius, Math.min(1, t / 0.2), t / f.flight);
        // A second ring closes in, so the moment it lands can be read from the ground alone.
        this.effects.paleRing(f.to.x, 0.07, f.to.z, Math.max(0.15, radius * (1 - t / f.flight)), 0.7);
        if (f.blast === 'lance' || shells >= 16) continue;
        const p = this.from.set(lerp(f.px, f.x, alpha), lerp(f.py, f.y, alpha), lerp(f.pz, f.z, alpha)), flatWay = Math.hypot(f.x - f.px, f.z - f.pz);
        this.shells.setMatrixAt(shells++, this.m.compose(p, this.spin.setFromEuler(this.euler.set(-Math.atan2(f.y - f.py, flatWay), yawOf(f.to.x - f.from.x, f.to.z - f.from.z), 0, 'YXZ')), this.one));
        if (simDt > 0) this.effects.shellTrail(p.x, p.y, p.z);
        continue;
      }
      if (count[f.kind] >= 12) continue;
      const { fuse } = f, { radius } = this.tuning.units[f.kind === 'frag' ? f.blast : f.kind];
      const t = f.age - (1 - alpha) * STEP, air = Math.min(1, Math.max(0, t / f.flight)), p = this.from.set(lerp(f.px, f.x, alpha), lerp(f.py, f.y, alpha), lerp(f.pz, f.z, alpha));
      if (f.flat) {
        if (simDt > 0) this.effects.rocketTrail(p.x, p.y, p.z);
        this.effects.dangerRing(f.to.x, 0.05, f.to.z, radius, 1, air);
        this.grenades.frag.setMatrixAt(count.frag++, this.m.compose(p, this.spin.setFromEuler(this.euler.set(Math.PI / 2, yawOf(f.to.x - f.from.x, f.to.z - f.from.z), 0, 'YXZ')), this.one));
        continue;
      }
      let gap = this.handGap.get(f);
      if (!gap) {
        // The rules throw from the body's centre. The picture starts at the hand and eases onto that path.
        const hand = this.marines.get(f.ownerId)?.frag;
        gap = hand ? hand.getWorldPosition(new T.Vector3()).sub(p) : new T.Vector3();
        this.handGap.set(f, gap);
      }
      p.addScaledVector(gap, (1 - air) ** 2);
      // End over end in the air, then rolling to a stop.
      const rolled = 1 - (1 - Math.min(1, Math.max(0, (t - f.flight) / Math.max(fuse, 1e-3)))) ** 2;
      this.spin.setFromEuler(this.euler.set(Math.min(t, f.flight) * 17 + rolled * 9, yawOf(f.to.x - f.from.x, f.to.z - f.from.z), Math.PI / 2 * rolled, 'YXZ'));
      this.grenades[f.kind].setMatrixAt(count[f.kind]++, this.m.compose(p, this.spin, this.one));
      if (simDt > 0 && air < 1) this.effects.trail(p.x, p.y, p.z);
      if (f.kind === 'smoke') this.effects.paleRing(f.to.x, f.floor + 0.05, f.to.z, radius, 0.35);
      else this.effects.dangerRing(f.to.x, f.floor + 0.05, f.to.z, radius, Math.min(1, t / 0.15), t / (f.flight + fuse));
    }
    this.shells.count = shells;
    this.shells.visible = shells > 0;
    send(shells, this.shells.instanceMatrix);
    for (const kind of ['frag', 'smoke', 'flash'] as const) {
      const m = this.grenades[kind];
      m.count = count[kind];
      m.visible = m.count > 0;
      send(m.count, m.instanceMatrix);
    }
  }

  /** Works out which parts of a Marine cast a shadow. */
  private sortCasters(m: MarineModel): void {
    const parts: T.Mesh[] = [], bare = handProps(m);
    m.root.traverse((o) => { if (o instanceof T.Mesh) { o.castShadow = false; parts.push(o); } });
    const skip = (o: T.Object3D | null): boolean => o !== null && (bare.includes(o) || skip(o.parent));
    this.casters.set(m, parts.filter((o) => !skip(o)));
  }

  private drawMarine(world: World, u: Unit, pos: Vec2, yaw: number, dt: number, alpha: number): void {
    const m = this.marineFor(u), w = u.weapon, stats = w && this.tuning.weapons[w.id];
    if ((w && equip(m, armFor(w.id))) || !this.casters.has(m)) this.sortCasters(m);
    const speed = Math.hypot(u.vx, u.vz), k = speed > 0.1 ? Math.min(1, speed / 2.2) / speed : 0;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    // To shoot from a crouch they rise just enough, weapon at the eye, for the muzzle to clear low cover.
    const over = u.crouched && (u.sighted || !world.ducked(u));
    const was = this.crouch.get(m) ?? 0, dip = was + ((over ? 0.7 : u.crouched ? 1 : 0) - was) * (1 - Math.exp(-14 * dt));
    this.crouch.set(m, dip);
    const up = this.sight.get(m) ?? 0, sight = up + ((u.sighted || over ? 1 : 0) - up) * (1 - Math.exp(-16 * dt));
    this.sight.set(m, sight);
    const near = this.near.get(m) ?? { up: 0, down: 0, back: 0, aid: 0, done: 0, reach: 1, bag: 0, item: 0, count: 0, reload: 0 }, patient = u.tending === null ? undefined : world.byId(u.tending), q = 1 - Math.exp(-15 * dt), braced = u.hug !== null && !u.aiming;
    near.up += ((u.tucked === 'up' ? 1 : 0) - near.up) * q; near.down += ((u.tucked === 'down' ? 1 : 0) - near.down) * q; near.back += ((braced ? 1 : 0) - near.back) * (1 - Math.exp(-28 * dt));
    // However fast they turn or run at a wall, the weapon is out of the way before the muzzle gets there.
    if (w && stats && u.state === 'active' && !u.rising && !u.throwing && !u.riding && !u.hug && u.dragging === null && !(u.tucked === null && w.sinceShot < 0.3)) {
      const room = world.muzzleRoom(u, yaw, stats.length), need = room < stats.length ? clamp((stats.length - room) / (stats.length - 0.45), 0, 1) ** 0.6 : 0, way = world.tuckWay(u);
      near[way] = Math.max(near[way], need - near[way === 'up' ? 'down' : 'up']);
    }
    near.aid += ((patient ? 1 : 0) - near.aid) * (1 - Math.exp(-9 * dt));
    if (patient) { near.done = patient.revive; near.reach = Math.hypot(patient.x - u.x, patient.z - u.z); }
    near.bag += ((u.stocking ? 1 : 0) - near.bag) * (1 - Math.exp(-11 * dt));
    if (u.stocking) { near.item = u.stocking.time / u.stocking.seconds; near.count = u.stocking.count; m.frag.geometry = grenadeGeometry(u.stocking.item === 'smoke' || u.stocking.item === 'flash' ? u.stocking.item : 'frag'); }
    this.near.set(m, near);
    const job = this.jobs.get(m) ?? { on: 0, kind: 'kick', k: 0 };
    if (u.work) { job.kind = u.work.kind; job.k = u.work.k; }
    job.on += ((u.work ? 1 : 0) - job.on) * (1 - Math.exp(-(job.kind === 'kick' ? 30 : 14) * dt));
    this.jobs.set(m, job);
    const a: MarineAnim = {
      work: job.on, workKind: job.kind, workDone: job.k,
      bag: near.bag, bagDone: near.item, bagCount: near.count, bagGrenade: u.stocking != null && u.stocking.item !== 'magazine', aid: near.aid, aidDone: near.done, aidReach: near.reach, bandaged: u.state === 'down' ? u.revive : u.rising > 0 ? 1 : 0, rise: u.rising > 0 && !u.riding ? 1 - u.rising / this.tuning.squad.riseSeconds : 1,
      tuckUp: near.up, tuckDown: near.down, back: near.back, glance: braced ? clamp(wrap(this.heading - yaw), -1.25, 1.25) : 0,
      crouch: dip, sit: u.riding?.sit ?? 0,
      down: u.state !== 'active', aiming: u.aiming, sight, sprinting: u.sprinting,
      moveX: (u.vx * c - u.vz * s) * k, moveZ: (u.vx * s + u.vz * c) * k, travel: u.travel,
      sinceShot: w?.sinceShot ?? 9, shotGap: stats ? 1 / stats.roundsPerSecond : 1, shots: w?.shots ?? 0,
      reload: w && stats && w.reload > 0 ? 1 - w.reload / stats.reloadSeconds : 0,
      throwing: throwPhase(u, this.tuning), dragging: u.dragging !== null, stunned: Math.min(1, u.stun * 2),
    };
    if (u.throwing) m.frag.geometry = grenadeGeometry(u.throwing.kind);
    m.root.position.set(pos.x, u.riding ? lerp(u.riding.py, u.riding.y, alpha) : 0, pos.z);
    m.root.rotation.y = yaw;
    pose(m, world.time, a);
    m.root.updateMatrixWorld(true);
    this.troops.add(m);
    if (a.reload >= 0.18 && near.reload < 0.18 && near.reload > 0 && m.w.kind !== 'shotgun') this.litter.magazine(m.w.kind === 'lmg' ? 'belt' : 'box', m.w.kind === 'scoped' ? 0.7 : 1, m.w.mag, u.vx, u.vz);
    near.reload = a.reload;
    for (const part of this.casters.get(m)!) this.shadows.add(part.matrixWorld, part.geometry);
    if (u !== world.player) return;
    if (u.sprinting && u.travel - this.lastStep > 1.1) { this.lastStep = u.travel; this.effects.footstep(pos.x, pos.z); }
    if (u.travel < this.lastStep) this.lastStep = 0;
  }

  /** Turns what just happened into sparks, tracers and shake. */
  handle(e: SimEvent, world: World): void {
    const fx = this.effects;
    switch (e.type) {
      case 'shot':
        if (e.unit === world.player?.id) this.rig.addShake(this.tuning.weapons[e.weapon].shake);
        {
          const u = world.byId(e.unit), m = u && this.marines.get(u.id);
          if (u && m) this.litter.shell(e.weapon === 'shotgun' ? 'hull' : 'brass', e.weapon === 'scoped' ? 1.3 : e.weapon === 'sidearm' ? 0.7 : 1, u.dragging === null ? m.w.port : m.pistol, u.yaw);
        }
        return;
      case 'tracer': {
        const u = world.byId(e.unit), m = u && this.marines.get(u.id);
        if (!u) return;
        if (!m) {
          if (!this.helis.some((o, i) => o.muzzle(this.hueys[i] ?? null, u.id, this.from))) return;
          this.to.set(u.x + Math.sin(e.yaw) * e.distance, world.tuning.units.muzzleHeight, u.z + Math.cos(e.yaw) * e.distance);
          return fx.tracer(this.from, this.to);
        }
        (u.dragging === null ? m.w.flash : m.pistol).getWorldPosition(this.from);
        this.to.set(u.x + Math.sin(e.yaw) * e.distance, world.tuning.units.muzzleHeight, u.z + Math.cos(e.yaw) * e.distance);
        // At arm's length the muzzle is already past the target.
        if (Math.abs(wrap(Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z) - e.yaw)) < 1) fx.tracer(this.from, this.to);
        return;
      }
      case 'hit':
        if (e.zone === 'core') fx.coreHit(e.x, e.z, e.dirX, e.dirZ);
        else if (e.zone === 'flank') fx.flankHit(e.x, e.z, e.dirX, e.dirZ);
        else fx.armorHit(e.x, e.z, e.dirX, e.dirZ);
        return;
      case 'plate': return fx.plate(e.x, e.z, e.friendly);
      case 'mark': return this.marks.add(e.unit, e.x, e.z, e.zone, e.kill);
      case 'wall': return fx.wallHit(e.x, e.z, e.dirX, e.dirZ);
      case 'launch': {
        const u = world.byId(e.unit), m = this.marines.get(e.unit);
        if (u && m) { m.w.flash.getWorldPosition(this.from); fx.backblast(this.from.x, this.from.y, this.from.z, u.yaw); }
        return;
      }
      case 'throw': {
        // The safety lever springs off as it leaves the hand.
        const m = this.marines.get(e.unit);
        if (m) { m.frag.getWorldPosition(this.from); fx.lever(this.from.x, this.from.y, this.from.z); }
        return;
      }
      case 'bolt': this.fired.set(e.unit, world.time); return;
      case 'boltHit':
        fx.boltHit(e.x, e.z, e.dirX, e.dirZ);
        if (e.unit === world.player?.id) this.rig.addShake(0.45);
        return;
      case 'pinned': { const u = world.byId(e.unit); if (u) fx.pinned(u.x, u.z); return; }
      case 'bounce': return fx.bounce(e.x, e.y, e.z, e.force);
      case 'splash': return fx.splash(e.x, e.z);
      case 'slam': this.rig.addShake(0.4); return fx.slam(e.x, e.y, e.z, false);
      case 'breach': this.rig.addShake(0.3); return fx.slam(e.x, e.y, e.z, true);
      case 'lob': return fx.lob(e.x, e.z);
      case 'lance': this.rig.addShake(0.5); return this.tideView?.lance(e.x, e.y, e.z, e.toX, e.toZ);
      case 'flash':
        this.rig.addShake(this.tuning.units.flash.shake * (world.player?.stun ? 1 : 0.4));
        return fx.flashbang(e.x, e.z, this.tuning.units.flash.radius);
      case 'doorHit': this.rig.addShake(this.tuning.breach[e.way === 'hammer' ? 'hammer' : 'kick'].shake * (e.gave ? 1.6 : 1)); return fx.doorHit(e.x, e.z, e.nx, e.nz, e.gave);
      case 'doorBlast': this.rig.addShake(this.tuning.breach.charge.shake); return fx.doorBlast(e.x, e.z, e.nx, e.nz);
      case 'explosion':
        this.rig.addShake(this.tuning.units[e.blast].shake);
        return fx.explosion(e.x, e.z, this.tuning.units[e.blast].radius);
      case 'death': case 'down': {
        const u = world.byId(e.unit);
        if (u) fx.death(u.x, u.z);
      }
    }
  }

  /** Screen position of a world point, in CSS pixels. */
  project(x: number, y: number, z: number): { x: number; y: number } {
    this.to.set(x, y, z).project(this.stage.camera);
    return { x: ((this.to.x + 1) / 2) * this.stage.host.clientWidth, y: ((1 - this.to.y) / 2) * this.stage.host.clientHeight };
  }
}
