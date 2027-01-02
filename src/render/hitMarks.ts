import * as T from 'three';
import type { Tuning } from '../data';
import type { ArmorZone } from '../sim/armor';
import { send } from './upload';

const MAX = 24, HEIGHT = 1.35;
const PALE = new T.Color(0xffffff), HOT = new T.Color(0xff5a2b);

interface Mark { unit: number; x: number; z: number; age: number; life: number; size: number; kill: boolean; faint: boolean }

/** Four short strokes around an open middle, where the player's own shot landed. Always the same size on screen and never hidden. One draw call. */
export class HitMarks {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  private readonly marks: Mark[] = [];
  private readonly at = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  /** Size as a share of half the screen height, then opacity. */
  private readonly look = new T.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  private readonly tint = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);

  constructor(private readonly tuning: Tuning) {
    const q = new T.PlaneGeometry(2, 2), g = new T.InstancedBufferGeometry();
    g.setIndex(q.index); g.setAttribute('position', q.attributes.position!);
    g.setAttribute('at', this.at); g.setAttribute('look', this.look); g.setAttribute('tint', this.tint);
    g.instanceCount = 0;
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, uniforms: { aspect: { value: 1 } },
      vertexShader: `attribute vec3 at; attribute vec2 look; attribute vec3 tint; uniform float aspect; varying vec2 vUv; varying vec3 vTint; varying float vA;
        void main(){ vUv=position.xy; vTint=tint; vA=look.y; gl_Position=projectionMatrix*viewMatrix*vec4(at,1.); gl_Position.xy+=position.xy*look.x*vec2(1./aspect,1.)*gl_Position.w; }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vTint; varying float vA;
        void main(){ vec2 p=abs(vUv); float along=(p.x+p.y)*.7071, side=abs(p.x-p.y)*.7071, f=fwidth(vUv.x);
          // A dark edge keeps it readable on pale concrete.
          float ends=smoothstep(.4-f,.4,along)*(1.-smoothstep(1.24,1.24+f,along)), core=ends*(1.-smoothstep(.1,.1+f,side));
          float rim=smoothstep(.33-f,.33,along)*(1.-smoothstep(1.31,1.31+f,along))*(1.-smoothstep(.19,.19+f,side));
          float a=max(core,rim*.7)*vA; if(a<.01) discard;
          gl_FragColor=vec4(vTint*core,a);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 20;
  }

  get count(): number { return this.marks.length; }

  clear(): void { this.marks.length = 0; }

  add(unit: number, x: number, z: number, zone: ArmorZone, kill: boolean): void {
    const t = this.tuning.units.hitMark;
    // One per target: the next hit moves it and makes it jump again.
    const i = this.marks.findIndex((m) => m.unit === unit);
    if (i >= 0) this.marks.splice(i, 1);
    else if (this.marks.length >= MAX) this.marks.shift();
    this.marks.push({ unit, x, z, age: 0, life: kill ? t.killSeconds : t.seconds, size: t.size * (kill ? t.kill : zone === 'core' ? t.core : zone === 'flank' ? 1 : t.armor), kill, faint: !kill && zone !== 'core' && zone !== 'flank' });
  }

  update(dt: number, aspect: number): void {
    for (const m of this.marks) m.age += dt;
    for (let i = this.marks.length; i--;) if (this.marks[i]!.age >= this.marks[i]!.life) this.marks.splice(i, 1);
    this.marks.forEach((m, i) => {
      // Snaps in wide, settles, then fades.
      const k = m.age / m.life, pop = 1 + 0.45 * Math.max(0, 1 - m.age / 0.07);
      this.at.setXYZ(i, m.x, HEIGHT, m.z);
      this.look.setXY(i, m.size * pop, (m.faint ? 0.85 : 1) * Math.min(1, (1 - k) * 2));
      (m.kill ? HOT : PALE).toArray(this.tint.array, i * 3);
    });
    const n = this.marks.length;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    this.mesh.material.uniforms.aspect!.value = aspect;
    send(n, this.at, this.look, this.tint);
  }
}
