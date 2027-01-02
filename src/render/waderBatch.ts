import * as T from 'three';
import type { UnitShadows } from './unitShadows';
import { send } from './upload';
import { haloTex, poseW, wader, type WaderState } from '../units/wader';

/** Per-alien animation memory. The model itself is shared. */
export interface WaderAnim { ph: number; y: number; rx: number; rz: number; yaw: number; state: WaderState }
export interface WaderPlacement { x: number; z: number; yaw: number; anim: WaderAnim; charge: number; since: number; crouch: boolean; moveX: number; moveZ: number; travel: number; /** Height of its feet. */ y: number; /** 1 for most of them. */ scale: number; /** Carries no gun of its own. */ unarmed: boolean; /** Swinging by its hands: how far, and how much of the weight is on them. */ tilt: number; grip: number }

interface Slot { mesh: T.InstancedMesh; sources: T.Object3D[]; light: T.MeshStandardMaterial | null; shadow: boolean }

/**
 * Draws every Wader from one posed model. For each alien the model is posed, then its part
 * matrices are copied out, so 24 cost the same number of draw calls as one.
 */
export class WaderBatch {
  readonly root = new T.Group();
  private readonly proto = wader(0);
  private readonly slots: Slot[] = [];
  private readonly halo: T.InstancedMesh;
  private readonly color = new T.Color();
  private readonly mat = new T.Matrix4();
  private readonly pos = new T.Vector3();
  private readonly size = new T.Vector3();
  private readonly view = new T.Frustum();
  /** Generous, because the camera still moves a little before the picture is drawn. */
  private readonly around = new T.Sphere(new T.Vector3(), 3);

  constructor(private readonly max: number) {
    const w = this.proto;
    w.up.remove(w.halo);
    w.gun.remove(w.bolt, w.flare);
    const lights = new Set<T.Material>([...w.glow, w.core]);
    const tendrils = new Set<T.Object3D>(w.tend.flatMap((d) => d.seg));
    const add = (src: T.Mesh, sources: T.Object3D[], shadow: boolean) => {
      const light = lights.has(src.material as T.Material) ? (src.material as T.MeshStandardMaterial) : null;
      const mesh = new T.InstancedMesh(src.geometry, light ? new T.MeshBasicMaterial() : (src.material as T.Material), max * sources.length);
      mesh.frustumCulled = false;
      mesh.receiveShadow = !light;
      if (light) mesh.setColorAt(0, this.color.set(0));
      this.root.add(mesh);
      this.slots.push({ mesh, sources, light, shadow: shadow && !light });
    };
    w.root.traverse((o) => {
      if (o instanceof T.Mesh && !tendrils.has(o.parent!)) add(o, [o], !w.arms.some((a) => a.h === o.parent));
    });
    // The hanging cords are the same shape four times over.
    w.tend[0]!.seg.forEach((g, i) => g.children.forEach((c, k) => add(c as T.Mesh, w.tend.map((d) => d.seg[i]!.children[k]!), false)));

    this.halo = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: haloTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false }), max * 2);
    this.halo.frustumCulled = false;
    this.halo.setColorAt(0, this.color.set(0));
    this.root.add(this.halo);
  }

  /** The parts that cast a shadow. */
  get casters(): T.BufferGeometry[] { return this.slots.filter((s) => s.shadow).flatMap((s) => s.sources.map((o) => (o as T.Mesh).geometry)); }

  static anim(id: number): WaderAnim { return { ph: id * 1.37, y: 1.13, rx: 0, rz: 0, yaw: -0.35, state: 'ready' }; }

  update(list: readonly WaderPlacement[], t: number, dt: number, camera: T.Camera, shadows: UnitShadows): void {
    const w = this.proto, all = Math.min(list.length, this.max);
    this.view.setFromProjectionMatrix(this.mat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Counts only the ones in the picture. The rest still animate, and still cast a shadow into it.
    let i = 0;
    for (let j = 0; j < all; j++) {
      const u = list[j]!, a = u.anim;
      w.ph = a.ph; w.y = a.y; w.rx = a.rx; w.rz = a.rz; w.yaw = a.yaw; w.state = a.state;
      w.charge = u.charge; w.since = u.since; w.crouch = u.crouch; w.moveX = u.moveX; w.moveZ = u.moveZ; w.travel = u.travel; w.grip = u.grip;
      poseW(w, t, dt);
      a.y = w.y; a.rx = w.rx; a.rz = w.rz; a.yaw = w.yaw;
      w.gun.scale.setScalar(u.unarmed ? 0.001 : 1);
      w.root.position.set(u.x, u.y, u.z);
      w.root.rotation.set(u.tilt, u.yaw, 0, 'YXZ');
      w.root.scale.setScalar(u.scale);
      w.root.updateMatrixWorld(true);
      for (const s of this.slots) if (s.shadow) for (const src of s.sources) shadows.add(src.matrixWorld, (src as T.Mesh).geometry);
      this.around.center.set(u.x, u.y + 1, u.z);
      if (!this.view.intersectsSphere(this.around)) continue;
      for (const s of this.slots) {
        s.sources.forEach((src, k) => s.mesh.setMatrixAt(i * s.sources.length + k, src.matrixWorld));
        if (s.light) s.mesh.setColorAt(i, this.color.copy(s.light.color).multiplyScalar(0.4).add(this.tint(s.light)));
      }
      this.pos.set(0, 0.55, -0.42).applyMatrix4(w.up.matrixWorld);
      this.mat.compose(this.pos, camera.quaternion, this.size.setScalar(0.9));
      this.halo.setMatrixAt(i * 2, this.mat);
      this.halo.setColorAt(i * 2, this.color.setScalar(w.halo.material.opacity));
      // The swelling muzzle is the cue to move, so it is drawn as light, not as a part of the gun.
      this.pos.set(0, 0.1, 0.95).applyMatrix4(w.gun.matrixWorld);
      this.mat.compose(this.pos, camera.quaternion, this.size.setScalar(Math.max(0.001, w.flare.scale.x * 1.9)));
      this.halo.setMatrixAt(i * 2 + 1, this.mat);
      this.halo.setColorAt(i * 2 + 1, this.color.setScalar(1.5));
      i++;
    }
    const n = i;
    for (const s of [...this.slots.map((x) => ({ m: x.mesh, k: x.sources.length })), { m: this.halo, k: 2 }]) {
      s.m.count = n * s.k;
      s.m.visible = n > 0;
      send(s.m.count, s.m.instanceMatrix, s.m.instanceColor);
    }
  }

  private readonly glow = new T.Color();
  private tint(m: T.MeshStandardMaterial): T.Color { return this.glow.copy(m.emissive).multiplyScalar(m.emissiveIntensity); }
}
