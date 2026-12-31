import * as T from 'three';

const MAX = 900, TRACERS = 96;

interface Tracer { from: T.Vector3; dir: T.Vector3; length: number; age: number }
export interface Puff {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  size: number; grow: number; life: number; color: T.Color; alpha: number;
  /** 0 is ordinary smoke or grit, 1 is pure light. */
  glow: number; gravity: number; drag: number;
}

/** Every particle and tracer in the game, from two fixed pools and two draw calls. */
export class Effects {
  readonly root = new T.Group();
  readonly flash = new T.PointLight(0xffc98a, 0, 14, 1.6);
  private readonly quads: T.InstancedMesh;
  private readonly tints = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly puffs: (Puff & { age: number })[] = [];
  private readonly free: (Puff & { age: number })[] = [];
  private readonly streaks: T.InstancedMesh;
  private readonly tracers: Tracer[] = [];
  private readonly m = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly s = new T.Vector3();
  private readonly p = new T.Vector3();

  constructor() {
    const geo = new T.PlaneGeometry(1, 1);
    geo.setAttribute('tint', this.tints);
    // Premultiplied blending lets one material draw both dark smoke and bright sparks.
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 tint; varying vec4 vTint; varying vec2 vUv;
        void main(){ vTint=tint; vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec4 vTint; varying vec2 vUv;
        void main(){ float f=smoothstep(1.,.15,length(vUv)); if(f<=0.) discard;
          gl_FragColor=vec4(vTint.rgb*f,vTint.a*f);
          #include <colorspace_fragment>
        }`,
    });
    this.quads = new T.InstancedMesh(geo, mat, MAX);
    this.streaks = new T.InstancedMesh(new T.BoxGeometry(0.035, 0.035, 1).translate(0, 0, -0.5), new T.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.85, fog: false }), TRACERS);
    this.quads.frustumCulled = this.streaks.frustumCulled = false;
    this.quads.renderOrder = 5;
    this.flash.position.y = 2;
    this.root.add(this.quads, this.streaks, this.flash);
  }



  clear(): void { this.free.push(...this.puffs.splice(0)); this.tracers.length = 0; this.flash.intensity = 0; }

  tracer(from: T.Vector3, to: T.Vector3): void {
    if (this.tracers.length >= TRACERS) this.tracers.shift();
    const dir = to.clone().sub(from), length = dir.length();
    if (length > 0.05) this.tracers.push({ from: from.clone(), dir: dir.divideScalar(length), length, age: 0 });
  }

  private puff(o: Partial<Omit<Puff, 'color'>> & { x: number; y: number; z: number; color: number }): void {
    if (this.puffs.length >= MAX) this.free.push(this.puffs.shift()!);
    const p = this.free.pop() ?? ({ color: new T.Color() } as Puff & { age: number });
    const color = p.color.set(o.color);
    Object.assign(p, { vx: 0, vy: 0, vz: 0, size: 0.1, grow: 0, life: 0.3, alpha: 1, glow: 0, gravity: 0, drag: 0 }, o, { color, age: 0 });
    this.puffs.push(p);
  }

  /** Grit thrown back along the shot. */
  private spray(n: number, x: number, y: number, z: number, dx: number, dz: number, color: number, o: { speed: number; size: number; life: number; glow: number }): void {
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * 2, k = o.speed * (0.4 + Math.random() * 0.8);
      this.puff({ x, y, z, color, vx: (-dx + dz * a) * k, vz: (-dz - dx * a) * k, vy: (0.4 + Math.random()) * k * 0.7, size: o.size * (0.6 + Math.random() * 0.8), life: o.life * (0.6 + Math.random() * 0.7), glow: o.glow, gravity: 11, drag: 2 });
    }
  }

  armorHit(x: number, z: number, dx: number, dz: number): void {
    this.spray(6, x, 1.4, z, dx, dz, 0xc9d2d6, { speed: 5, size: 0.09, life: 0.22, glow: 0.8 });
    this.puff({ x, y: 1.4, z, color: 0x8b9194, size: 0.22, grow: 1.6, life: 0.3, alpha: 0.5 });
  }
  flankHit(x: number, z: number, dx: number, dz: number): void {
    this.spray(7, x, 1.3, z, dx, dz, 0x3c4449, { speed: 4, size: 0.13, life: 0.35, glow: 0 });
    this.spray(3, x, 1.3, z, dx, dz, 0xffb45a, { speed: 4, size: 0.09, life: 0.25, glow: 1 });
  }
  coreHit(x: number, z: number, dx: number, dz: number): void {
    this.puff({ x, y: 1.65, z, color: 0xffa03a, size: 0.9, grow: 5, life: 0.14, glow: 1 });
    this.spray(14, x, 1.65, z, dx, dz, 0xffa03a, { speed: 7, size: 0.13, life: 0.4, glow: 1 });
  }
  wallHit(x: number, z: number, dx: number, dz: number): void {
    this.spray(4, x, 1.35, z, dx, dz, 0x9c9282, { speed: 3.5, size: 0.08, life: 0.3, glow: 0 });
    this.puff({ x: x - dx * 0.1, y: 1.35, z: z - dz * 0.1, color: 0xcabfa9, size: 0.25, grow: 2, life: 0.45, alpha: 0.5, vy: 0.4 });
  }
  death(x: number, z: number): void {
    for (let i = 0; i < 10; i++) this.puff({ x, y: 0.2, z, color: 0xb7a88c, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, vy: 0.3, size: 0.6, grow: 1.2, life: 0.9, alpha: 0.35, drag: 3 });
  }
  footstep(x: number, z: number): void {
    this.puff({ x, y: 0.08, z, color: 0xc9b795, size: 0.25, grow: 0.8, life: 0.4, alpha: 0.28, vy: 0.2 });
  }
  explosion(x: number, z: number, radius: number): void {
    this.flash.position.set(x, 2, z);
    this.flash.intensity = 260;
    this.puff({ x, y: 0.8, z, color: 0xffe2b0, size: radius * 0.8, grow: 14, life: 0.12, glow: 1 });
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * 6.283, k = 3 + Math.random() * 9;
      this.puff({ x, y: 0.4, z, color: i % 3 ? 0x5d5448 : 0x8c7d66, vx: Math.cos(a) * k, vz: Math.sin(a) * k, vy: 1 + Math.random() * 4, size: 0.7 + Math.random() * 0.9, grow: 1.8, life: 0.8 + Math.random() * 1.1, alpha: 0.6, drag: 3.2, gravity: 0.5 });
    }
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.283, k = 6 + Math.random() * 10;
      this.puff({ x, y: 0.4, z, color: 0xffd9a0, vx: Math.cos(a) * k, vz: Math.sin(a) * k, vy: 3 + Math.random() * 7, size: 0.12, life: 0.5 + Math.random() * 0.3, glow: 1, gravity: 16 });
    }
  }

  update(dt: number, camera: T.Camera): void {
    this.flash.intensity = this.flash.intensity < 1 ? 0 : this.flash.intensity * Math.exp(-14 * dt);
    let n = 0;
    for (let i = 0; i < this.puffs.length;) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age >= p.life) { this.free.push(p); this.puffs.splice(i, 1); continue; }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      const k = 1 - p.age / p.life, a = p.alpha * Math.min(1, k * 1.8);
      this.m.compose(this.p.set(p.x, p.y, p.z), camera.quaternion, this.s.setScalar(p.size + p.grow * p.age));
      this.quads.setMatrixAt(n, this.m);
      this.tints.setXYZW(n, p.color.r * a, p.color.g * a, p.color.b * a, a * (1 - p.glow));
      n++; i++;
    }
    this.quads.count = n;
    this.quads.instanceMatrix.needsUpdate = this.tints.needsUpdate = true;

    n = 0;
    for (let i = 0; i < this.tracers.length;) {
      const t = this.tracers[i]!, head = Math.min(t.length, t.age * 130 + 0.8), tail = Math.max(0, t.age * 130 - 2.2);
      t.age += dt;
      if (tail >= t.length) { this.tracers.splice(i, 1); continue; }
      this.q.setFromUnitVectors(this.s.set(0, 0, 1), t.dir);
      this.p.copy(t.from).addScaledVector(t.dir, head);
      this.m.compose(this.p, this.q, this.s.set(1, 1, Math.max(0.05, head - tail)));
      this.streaks.setMatrixAt(n++, this.m);
      i++;
    }
    this.streaks.count = n;
    this.streaks.instanceMatrix.needsUpdate = true;
  }
}
