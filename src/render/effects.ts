import * as T from 'three';
import { send } from './upload';

const RING = new T.Color(0xff5a2b), CALM = new T.Color(0xf2eadb);
const MAX = 900, TRACERS = 96, DECALS = 32;

interface Decal { x: number; y: number; z: number; from: number; to: number; age: number; life: number; hold: number; color: T.Color; alpha: number; glow: number; ring: number }

interface Tracer { from: T.Vector3; dir: T.Vector3; length: number; age: number }
export interface Puff {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  size: number; grow: number; life: number; color: T.Color; alpha: number;
  /** 0 is ordinary smoke or grit, 1 is pure light. */
  glow: number; gravity: number; drag: number;
  /** Seconds before it appears. */
  delay: number;
}

/** Every particle and tracer in the game, from two fixed pools and two draw calls. */
export class Effects {
  readonly root = new T.Group();
  readonly flash = new T.PointLight(0xffc98a, 0, 14, 1.6);
  private readonly quads: T.InstancedMesh;
  private readonly tints = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly glows = new T.InstancedBufferAttribute(new Float32Array(MAX), 1);
  private readonly puffs: (Puff & { age: number })[] = [];
  private readonly free: (Puff & { age: number })[] = [];
  private readonly flats: T.InstancedMesh;
  private readonly flatTints = new T.InstancedBufferAttribute(new Float32Array(DECALS * 4), 4);
  private readonly flatGlows = new T.InstancedBufferAttribute(new Float32Array(DECALS), 1);
  private readonly flatRings = new T.InstancedBufferAttribute(new Float32Array(DECALS), 1);
  private readonly decals: Decal[] = [];
  private readonly flat = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2);
  /** Rings drawn for this frame only. */
  private readonly rings: { x: number; y: number; z: number; size: number; alpha: number; color: T.Color }[] = [];
  private readonly streaks: T.InstancedMesh;
  private readonly tracers: Tracer[] = [];
  private readonly m = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly s = new T.Vector3();
  private readonly p = new T.Vector3();

  constructor() {
    const geo = new T.PlaneGeometry(1, 1);
    geo.setAttribute('tint', this.tints);
    geo.setAttribute('glow', this.glows);
    // Premultiplied blending lets one material draw both dark smoke and bright sparks.
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 tint; attribute float glow; varying vec4 vTint; varying float vGlow; varying vec2 vUv;
        void main(){ vTint=tint; vGlow=glow; vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec4 vTint; varying float vGlow; varying vec2 vUv;
        void main(){ float f=smoothstep(1.,.15,length(vUv)); if(f<=0.) discard;
          gl_FragColor=vec4(vTint.rgb,1.);
          #include <colorspace_fragment>
          float cover=vTint.a*f; gl_FragColor=vec4(gl_FragColor.rgb*cover,cover*(1.-vGlow));
        }`,
    });
    this.quads = new T.InstancedMesh(geo, mat, MAX);
    this.streaks = new T.InstancedMesh(new T.BoxGeometry(0.035, 0.035, 1).translate(0, 0, -0.5), new T.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.85, fog: false }), TRACERS);
    // Marks that lie on the ground. ring = 0 is a soft blot, above 0 is a hoop of that thickness.
    const ground = new T.PlaneGeometry(1, 1);
    ground.setAttribute('tint', this.flatTints);
    ground.setAttribute('glow', this.flatGlows);
    ground.setAttribute('ring', this.flatRings);
    this.flats = new T.InstancedMesh(ground, new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 tint; attribute float glow; attribute float ring; varying float vGlow; varying vec4 vTint; varying vec2 vUv; varying float vRing;
        void main(){ vTint=tint; vGlow=glow; vRing=ring; vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec4 vTint; varying float vGlow; varying vec2 vUv; varying float vRing;
        void main(){ float r=length(vUv), a=atan(vUv.y,vUv.x);
          float blot=smoothstep(1.,.2,r+.09*sin(a*7.)+.06*sin(a*13.+2.)), hoop=smoothstep(1.-vRing,1.-vRing*.5,r)*smoothstep(1.,1.-vRing*.35,r);
          float f=vRing>0.?hoop:blot; if(f<=.003) discard;
          gl_FragColor=vec4(vTint.rgb,1.);
          #include <colorspace_fragment>
          float cover=vTint.a*f; gl_FragColor=vec4(gl_FragColor.rgb*cover,cover*(1.-vGlow));
        }`,
    }), DECALS);
    this.flats.frustumCulled = false;
    this.flats.renderOrder = 4;
    this.root.add(this.flats);
    this.quads.frustumCulled = this.streaks.frustumCulled = false;
    this.quads.renderOrder = 5;
    this.flash.position.y = 2;
    this.root.add(this.quads, this.streaks, this.flash);
  }



  clear(): void { this.free.push(...this.puffs.splice(0)); this.tracers.length = this.decals.length = 0; this.flash.intensity = 0; }

  tracer(from: T.Vector3, to: T.Vector3): void {
    if (this.tracers.length >= TRACERS) this.tracers.shift();
    const dir = to.clone().sub(from), length = dir.length();
    if (length > 0.05) this.tracers.push({ from: from.clone(), dir: dir.divideScalar(length), length, age: 0 });
  }

  private puff(o: Partial<Omit<Puff, 'color'>> & { x: number; y: number; z: number; color: number }): void {
    if (this.puffs.length >= MAX) this.free.push(this.puffs.shift()!);
    const p = this.free.pop() ?? ({ color: new T.Color() } as Puff & { age: number });
    const color = p.color.set(o.color);
    Object.assign(p, { vx: 0, vy: 0, vz: 0, size: 0.1, grow: 0, life: 0.3, alpha: 1, glow: 0, gravity: 0, drag: 0, delay: 0 }, o, { color, age: -(o.delay ?? 0) });
    this.puffs.push(p);
  }

  /** Grit thrown back along the shot. */
  private spray(n: number, x: number, y: number, z: number, dx: number, dz: number, color: number, o: { speed: number; size: number; life: number; glow: number }): void {
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * 2, k = o.speed * (0.4 + Math.random() * 0.8);
      this.puff({ x, y, z, color, vx: (-dx + dz * a) * k, vz: (-dz - dx * a) * k, vy: (0.4 + Math.random()) * k * 0.7, size: o.size * (0.6 + Math.random() * 0.8), life: o.life * (0.6 + Math.random() * 0.7), glow: o.glow, gravity: 11, drag: 2 });
    }
  }

  /** Thin smoke off something that burned a while ago. */
  smolder(x: number, z: number, dt: number): void {
    if (Math.random() > dt * 7) return;
    this.puff({ x: x + (Math.random() - 0.5) * 1.2, y: 1, z: z + (Math.random() - 0.5) * 2, color: 0x4a4743, vx: 0.35, vy: 0.9 + Math.random() * 0.5, vz: -0.15, size: 0.5, grow: 0.8, life: 2.6, alpha: 0.24 });
  }
  /**
   * Coloured smoke that marks a landing spot. The wind carries it toward the shed. Thin enough to see and aim through: it hides nobody.
   * `blown` is how hard a helicopter overhead pushes it flat, 0 to 1.
   */
  signal(x: number, z: number, blown: number, dt: number): void {
    for (let n = dt * (16 + blown * 14); n > 0; n--) {
      if (n < 1 && Math.random() > n) return;
      const a = Math.random() * Math.PI * 2, out = 0.25 + blown * (4 + Math.random() * 4), up = (1.5 + Math.random() * 0.6) * (1 - blown * 0.85);
      this.puff({
        x: x + Math.sin(a) * 0.15, y: 0.2, z: z + Math.cos(a) * 0.15, color: [0x8d3fc4, 0x9c55cf, 0x7a34ad][Math.floor(Math.random() * 3)]!,
        vx: Math.sin(a) * out + 0.9 * (1 - blown), vz: Math.cos(a) * out + 1.3 * (1 - blown), vy: up * 0.3, size: 0.5, grow: 0.5 + blown * 0.8, life: 5 - blown * 3.4, alpha: 0.32, drag: 0.06 + blown,
      });
    }
  }
  rocketTrail(x: number, y: number, z: number): void {
    this.puff({ x, y, z, color: 0xffd9a0, size: 0.35, life: 0.07, glow: 1 });
    this.puff({ x, y, z, color: 0xcfc9bd, vy: 0.3, size: 0.28, grow: 1.4, life: 0.8, alpha: 0.5 });
  }
  /** The kick of a launcher. A rocket also throws fire and dust out of the back. */
  backblast(x: number, y: number, z: number, yaw: number): void {
    this.puff({ x, y, z, color: 0xffdca8, size: 0.7, grow: 3, life: 0.08, glow: 1 });
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (let i = 0; i < 12; i++) {
      const k = -(1.5 + Math.random() * 5);
      this.puff({ x: x - s * 1.2, y: y - 0.1, z: z - c * 1.2, color: 0xcabfaa, vx: s * k + (Math.random() - 0.5), vz: c * k + (Math.random() - 0.5), vy: 0.3 + Math.random() * 0.4, size: 0.3, grow: 1.6, life: 0.9, alpha: 0.4, drag: 2.5 });
    }
  }
  /** Dust driven out along the ground by the blades. */
  wash(x: number, z: number, strength: number, dt: number): void {
    for (let n = dt * 70 * strength; n > 0; n--) {
      if (n < 1 && Math.random() > n) return;
      const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 2.5, k = 5 + Math.random() * 4;
      this.puff({ x: x + Math.sin(a) * r, y: 0.25, z: z + Math.cos(a) * r, color: 0xb9a680, vx: Math.sin(a) * k, vz: Math.cos(a) * k, vy: 0.4 + Math.random() * 0.6, size: 0.6, grow: 2, life: 1.1, alpha: 0.26 * strength, drag: 1.4 });
    }
  }

  /** White water thrown up by something that breaks the surface. */
  splash(x: number, z: number): void {
    for (let i = 0; i < 9; i++) this.puff({ x: x + (Math.random() - 0.5) * 0.8, y: 0.1, z: z + (Math.random() - 0.5) * 0.8, color: i % 3 ? 0xf2f6f2 : 0xbfd4d2, vx: (Math.random() - 0.5) * 2.6, vz: (Math.random() - 0.5) * 2.6, vy: 1.6 + Math.random() * 3, size: 0.2 + Math.random() * 0.25, grow: 0.7, life: 0.5 + Math.random() * 0.35, alpha: 0.6, gravity: 9 });
    this.decal({ x, z, y: 0.1, color: 0xf2f6f2, from: 0.6, to: 3, life: 0.9, alpha: 0.5, ring: 0.16 });
  }
  /** Something heavy comes down on the roof of the train, or goes in through a window. */
  slam(x: number, y: number, z: number, through: boolean): void {
    if (!through) {
      this.puff({ x, y: y + 0.3, z, color: 0xffa03a, size: 1.6, grow: 6, life: 0.16, glow: 1 });
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, k = 3 + Math.random() * 3; this.puff({ x, y: y + 0.15, z, color: i % 2 ? 0xfff0d0 : 0xffb45a, vx: Math.sin(a) * k, vz: Math.cos(a) * k, vy: 1 + Math.random() * 2, size: 0.1, life: 0.4, gravity: 9, glow: 1 }); }
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; this.puff({ x, y: y + 0.15, z, color: 0xb9b4a8, vx: Math.sin(a) * 2.6, vz: Math.cos(a) * 1.6, vy: 0.5, size: 0.5, grow: 1.5, life: 0.7, alpha: 0.35, drag: 2.4 }); }
      return;
    }
    for (let i = 0; i < 20; i++) this.puff({ x: x + (Math.random() - 0.5) * 1.2, y: y + (Math.random() - 0.5) * 0.9, z, color: [0xcfe2e6, 0xeaf4f4, 0x8fa4aa][i % 3]!, vx: (Math.random() - 0.5) * 4, vz: 0.5 + Math.random() * 3.5, vy: 0.6 + Math.random() * 2.4, size: 0.07 + Math.random() * 0.11, life: 0.5 + Math.random() * 0.4, gravity: 11 });
  }
  /** A mortar lets go: a cough of amber light and a ring of dust. */
  lob(x: number, z: number): void {
    this.puff({ x, y: 2.3, z, color: 0xffa03a, size: 1.1, grow: 6, life: 0.13, glow: 1 });
    for (let i = 0; i < 9; i++) this.puff({ x, y: 2.2, z, color: 0xb9ab92, vx: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 1.6, vy: 1.5 + Math.random() * 2.5, size: 0.4, grow: 1.2, life: 1 + Math.random() * 0.6, alpha: 0.4, drag: 1.2 });
    for (let i = 0; i < 8; i++) this.puff({ x, y: 0.2, z, color: 0xc9b795, vx: Math.cos(i * 0.785) * 3, vz: Math.sin(i * 0.785) * 3, vy: 0.3, size: 0.4, grow: 1.4, life: 0.6, alpha: 0.35, drag: 3 });
  }
  /** What a falling shell leaves behind it, seen from far off. */
  shellTrail(x: number, y: number, z: number): void {
    this.puff({ x, y, z, color: 0xff9a35, size: 0.75, grow: -1.2, life: 0.34, alpha: 0.55, glow: 1 });
    this.puff({ x, y, z, color: 0x8a7a66, size: 0.3, grow: 0.5, life: 0.9, alpha: 0.2 });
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
  /** Splinters off a board on the range. */
  plate(x: number, z: number, friendly: boolean): void {
    this.spray(12, x, 1.3, z, 0, -1, 0xd8b98a, { speed: 4.5, size: 0.11, life: 0.45, glow: 0 });
    this.puff({ x, y: 1.3, z: z + 0.1, color: friendly ? 0x6fa8e0 : 0xefe3c4, size: 0.5, grow: 3, life: 0.16, alpha: 0.9, glow: 0.5 });
  }
  wallHit(x: number, z: number, dx: number, dz: number): void {
    this.spray(4, x, 1.35, z, dx, dz, 0x9c9282, { speed: 3.5, size: 0.08, life: 0.3, glow: 0 });
    this.puff({ x: x - dx * 0.1, y: 1.35, z: z - dz * 0.1, color: 0xcabfa9, size: 0.25, grow: 2, life: 0.45, alpha: 0.5, vy: 0.4 });
  }
  boltTrail(x: number, y: number, z: number): void {
    this.puff({ x, y, z, color: 0xff9a35, size: 0.42, grow: -1, life: 0.16, alpha: 0.5, glow: 1 });
  }
  boltHit(x: number, z: number, dx: number, dz: number): void {
    this.puff({ x, y: 1.3, z, color: 0xffa03a, size: 0.8, grow: 4, life: 0.13, glow: 1 });
    this.spray(9, x, 1.3, z, dx, dz, 0xffa03a, { speed: 5, size: 0.1, life: 0.3, glow: 1 });
  }
  /** Dust knocked loose as it drops to its knees. */
  pinned(x: number, z: number): void {
    for (let i = 0; i < 8; i++) this.puff({ x, y: 0.2, z, color: 0xc9b795, vx: Math.cos(i * 0.785) * 2.4, vz: Math.sin(i * 0.785) * 2.4, vy: 0.3, size: 0.4, grow: 1.2, life: 0.5, alpha: 0.35, drag: 4 });
  }
  death(x: number, z: number): void {
    for (let i = 0; i < 10; i++) this.puff({ x, y: 0.2, z, color: 0xb7a88c, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, vy: 0.3, size: 0.6, grow: 1.2, life: 0.9, alpha: 0.35, drag: 3 });
  }
  /** Dust off a tyre. */
  roadDust(x: number, z: number, pace: number, dt: number): void {
    for (let n = dt * 26 * pace; n > 0; n--) {
      if (n < 1 && Math.random() > n) return;
      this.puff({ x: x + (Math.random() - 0.5) * 0.4, y: 0.15, z, color: 0xc4b08c, vx: (Math.random() - 0.5) * 1.2, vz: (Math.random() - 0.5) * 1.2, vy: 0.35 + Math.random() * 0.5, size: 0.35, grow: 1.5, life: 0.9, alpha: 0.24, drag: 1.6 });
    }
  }
  footstep(x: number, z: number): void {
    this.puff({ x, y: 0.08, z, color: 0xc9b795, size: 0.25, grow: 0.8, life: 0.4, alpha: 0.28, vy: 0.2 });
  }
  private decal(d: Partial<Omit<Decal, 'color'>> & { x: number; z: number; color: number }): void {
    if (this.decals.length >= DECALS - 14) this.decals.shift();
    this.decals.push({ y: 0.02, from: 1, to: 1, life: 1, hold: 0, alpha: 1, glow: 0, ring: 0, age: 0, ...d, color: new T.Color(d.color) });
  }

  /** A faint wisp so the eye can follow a small grenade. */
  trail(x: number, y: number, z: number): void {
    this.puff({ x, y, z, color: 0xe6dfd0, size: 0.16, grow: 0.5, life: 0.32, alpha: 0.3 });
  }
  /** Shows how far the blast reaches while the fuse burns. Call every frame. */
  dangerRing(x: number, y: number, z: number, radius: number, alpha: number, burned: number): void {
    const beat = 0.5 + 0.5 * Math.cos(burned * burned * 40);
    this.rings.push({ x, y, z, size: radius * 2, alpha: alpha * (0.35 + 0.4 * beat), color: RING });
  }
  /** A steady outline of something harmless, such as where smoke will spread. */
  paleRing(x: number, y: number, z: number, radius: number, alpha: number): void {
    this.rings.push({ x, y, z, size: radius * 2, alpha, color: CALM });
  }
  lever(x: number, y: number, z: number): void {
    this.puff({ x, y, z, color: 0xb9b8a8, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, vy: 3, size: 0.09, life: 0.7, gravity: 11 });
  }
  bounce(x: number, y: number, z: number, force: number): void {
    for (let i = 0; i < 5; i++) this.puff({ x, y: y + 0.06, z, color: 0xc9b795, vx: (Math.random() - 0.5) * 2 * force, vz: (Math.random() - 0.5) * 2 * force, vy: 0.4, size: 0.2, grow: 0.9, life: 0.4, alpha: 0.32 * force, drag: 3 });
  }

  /** A hard white pop with no debris: this one does not kill. */
  flashbang(x: number, z: number, radius: number): void {
    this.puff({ x, y: 0.9, z, color: 0xffffff, size: radius * 1.2, grow: radius * 3, life: 0.16, glow: 1 });
    this.puff({ x, y: 0.9, z, color: 0xdfe9ff, size: radius * 0.5, grow: radius, life: 0.4, alpha: 0.7, glow: 1 });
    for (let i = 0; i < 16; i++) this.puff({ x, y: 0.5, z, color: 0xffffff, vx: Math.cos(i * 0.393) * 9, vz: Math.sin(i * 0.393) * 9, vy: 1.5, size: 0.12, life: 0.35, glow: 1, drag: 3 });
    for (let i = 0; i < 6; i++) this.puff({ x, y: 0.4, z, color: 0xd8d4cb, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, vy: 0.8, size: 0.6, grow: 1.4, life: 0.9, alpha: 0.35, drag: 2, delay: 0.1 });
    this.decal({ x, z, color: 0xffffff, from: 1, to: radius * 2, life: 0.3, alpha: 0.8, glow: 1, ring: 0.08 });
  }
  /** Splinters and dust off a door. Once it gives, they go right through. */
  doorHit(x: number, z: number, nx: number, nz: number, gave: boolean): void {
    this.spray(gave ? 22 : 8, x, 1.1, z, gave ? -nx : nx, gave ? -nz : nz, 0x8a6b48, { speed: gave ? 7 : 3, size: 0.1, life: 0.5, glow: 0 });
    for (let i = 0; i < (gave ? 9 : 4); i++) this.puff({ x: x + (Math.random() - 0.5) * 1.6 * Math.abs(nz), y: 0.4 + Math.random() * 1.4, z: z + (Math.random() - 0.5) * 1.6 * Math.abs(nx), color: 0xcfc3ad, vx: nx * (gave ? 2.4 : -0.6), vz: nz * (gave ? 2.4 : -0.6), vy: 0.2, size: 0.3, grow: 1.5, life: 0.7, alpha: 0.4, drag: 2 });
  }
  /** A breaching charge: most of it goes into the room. */
  doorBlast(x: number, z: number, nx: number, nz: number): void {
    this.flash.position.set(x, 1.6, z);
    this.flash.intensity = 200;
    this.puff({ x, y: 1.2, z, color: 0xfff4dc, size: 2, grow: 24, life: 0.09, glow: 1 });
    for (let i = 0; i < 10; i++) this.puff({ x, y: 0.6 + Math.random(), z, color: i % 2 ? 0xffc48a : 0xff9566, vx: nx * (3 + Math.random() * 6) + (Math.random() - 0.5) * 4, vz: nz * (3 + Math.random() * 6) + (Math.random() - 0.5) * 4, vy: Math.random() * 1.5, size: 0.6, grow: 2.6, life: 0.24, alpha: 0.9, glow: 0.6, drag: 3 });
    for (const [s, n, k] of [[1, 22, 9], [-1, 10, 4]] as const) for (let i = 0; i < n; i++) this.puff({ x, y: 0.3 + Math.random() * 1.6, z, color: i % 3 ? 0xa79c8a : 0x7d7466, vx: s * nx * Math.random() * k + (Math.random() - 0.5) * 2.4, vz: s * nz * Math.random() * k + (Math.random() - 0.5) * 2.4, vy: 0.3 + Math.random() * 0.6, size: 0.6, grow: 1.9, life: 1 + Math.random() * 0.8, alpha: 0.4, drag: 2.4 });
    this.spray(30, x, 1.2, z, -nx, -nz, 0x6b5236, { speed: 11, size: 0.13, life: 0.6, glow: 0 });
    this.decal({ x, z, from: 2.6, to: 2.8, life: 20, hold: 0.8, color: 0x1d1a16, alpha: 0.5 });
  }
  explosion(x: number, z: number, radius: number): void {
    const any = (k: number) => (Math.random() - 0.5) * 2 * k;
    this.flash.position.set(x, 2, z);
    this.flash.intensity = 260;
    // White-hot core for a couple of frames, then a ball of burning dust.
    this.puff({ x, y: 2, z, color: 0xfff4dc, size: radius * 0.7, grow: 22, life: 0.09, glow: 1 });
    for (let i = 0; i < 12; i++) this.puff({ x: x + any(0.4), y: 0.5, z: z + any(0.4), color: i % 2 ? 0xffc48a : 0xff9566, vx: any(5), vz: any(5), vy: 1 + Math.random() * 4, size: 0.8 + Math.random() * 0.6, grow: 3, life: 0.24 + Math.random() * 0.2, alpha: 0.9, glow: 0.6, drag: 4 });
    // Shockwave out to the true blast radius, and dust dragged along behind it.
    this.decal({ x, z, y: 0.06, from: 0.6, to: radius * 2, life: 0.28, color: 0xfff1dc, alpha: 0.75, glow: 0.7, ring: 0.22 });
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + any(0.1), k = radius * (2.4 + Math.random() * 0.9);
      this.puff({ x, y: 0.2, z, color: 0xb9a88a, vx: Math.cos(a) * k, vz: Math.sin(a) * k, vy: 0.4, size: 0.5, grow: 2.2, life: 0.55 + Math.random() * 0.35, alpha: 0.38, drag: 3.4 });
    }
    // A column of dirt goes up and comes back down.
    for (let i = 0; i < 26; i++) this.puff({ x: x + any(0.3), y: 0.3, z: z + any(0.3), color: i % 3 ? 0x4d463c : 0x6f6250, vx: any(3), vz: any(3), vy: 5 + Math.random() * 7, size: 0.16 + Math.random() * 0.2, delay: 0.05, life: 0.8 + Math.random() * 0.5, gravity: 15 });
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, k = 7 + Math.random() * 11;
      this.puff({ x, y: 0.4, z, color: 0xffe3bd, vx: Math.cos(a) * k, vz: Math.sin(a) * k, vy: 3 + Math.random() * 7, size: 0.11, life: 0.35 + Math.random() * 0.3, glow: 1, gravity: 16 });
    }
    // Smoke rises last and hangs around.
    for (let i = 0; i < 18; i++) this.puff({ x: x + any(0.8), y: 0.6 + Math.random(), z: z + any(0.8), color: i % 3 ? 0x5d5850 : 0x857b6b, vx: 0.5 + any(1.6), vz: any(1.6), vy: 0.8 + Math.random() * 1.6, size: 0.9 + Math.random() * 0.8, grow: 1.1, delay: 0.1 + Math.random() * 0.22, life: 1.2 + Math.random() * 1.3, alpha: 0.42, drag: 1.4 });
    this.decal({ x, z, from: 3.4, to: 3.6, life: 14, hold: 0.7, color: 0x1d1a16, alpha: 0.62, age: -0.12 });
  }

  update(dt: number, camera: T.Camera): void {
    this.flash.intensity = this.flash.intensity < 1 ? 0 : this.flash.intensity * Math.exp(-14 * dt);
    let n = 0;
    for (let i = 0; i < this.puffs.length;) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age < 0) { i++; continue; }
      if (p.age >= p.life) { this.free.push(p); this.puffs.splice(i, 1); continue; }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      const k = 1 - p.age / p.life, a = p.alpha * Math.min(1, k * 1.8);
      this.m.compose(this.p.set(p.x, p.y, p.z), camera.quaternion, this.s.setScalar(p.size + p.grow * p.age));
      this.quads.setMatrixAt(n, this.m);
      this.tints.setXYZW(n, p.color.r, p.color.g, p.color.b, a);
      this.glows.setX(n, p.glow);
      n++; i++;
    }
    this.quads.count = n;
    send(n, this.quads.instanceMatrix, this.tints, this.glows);

    n = 0;
    const lay = (x: number, y: number, z: number, size: number, c: T.Color, a: number, glow: number, ring: number) => {
      if (n >= DECALS) return;
      this.flats.setMatrixAt(n, this.m.compose(this.p.set(x, y, z), this.flat, this.s.setScalar(size)));
      this.flatTints.setXYZW(n, c.r, c.g, c.b, a);
      this.flatGlows.setX(n, glow);
      this.flatRings.setX(n++, ring);
    };
    for (let i = 0; i < this.decals.length;) {
      const d = this.decals[i]!, k = (d.age += dt) / d.life;
      if (k < 0) { i++; continue; }
      if (k >= 1) { this.decals.splice(i, 1); continue; }
      const fade = k < d.hold ? 1 : 1 - (k - d.hold) / (1 - d.hold);
      lay(d.x, d.y, d.z, d.from + (d.to - d.from) * (1 - (1 - k) ** 2), d.color, d.alpha * fade, d.glow, d.ring);
      i++;
    }
    for (const r of this.rings) lay(r.x, r.y, r.z, r.size, r.color, r.alpha, 0, 0.035);
    this.rings.length = 0;
    this.flats.count = n;
    this.flats.visible = n > 0;
    send(n, this.flats.instanceMatrix, this.flatTints, this.flatGlows, this.flatRings);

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
    send(n, this.streaks.instanceMatrix);
  }
}
