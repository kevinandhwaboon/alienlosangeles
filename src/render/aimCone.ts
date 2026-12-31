import * as T from 'three';
import { lerp, rad } from '../core/math';
import { rayWalls, type Box } from '../sim/collision';

const RAYS = 25, START = 0.95, FADE_END = 27, HALF_LINE = 0.022;
const PALE = new T.Color(0xf2eadb), HOT = new T.Color(0xff5a2b);

export interface ConeState {
  x: number; z: number; yaw: number;
  /** Half-angle of the real spread. No shot leaves the cone. */
  spreadDeg: number;
  /** 0 hides it, 1 is ready to fire. */
  strength: number;
  onTarget: boolean;
}

/** Where the next shots can go: a flat fan at muzzle height, cut off by walls and closing to a line in focus aim. */
export class AimCone {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  /** What is drawn now. It eases after the real value so the narrowing can be seen. */
  spreadDeg = 0;
  strength = 0;
  private readonly points = new T.BufferAttribute(new Float32Array(RAYS * 2 * 3), 3);
  /** Each corner as metres to the side and metres ahead, so the shader can work out its own angle. */
  private readonly local = new T.BufferAttribute(new Float32Array(RAYS * 2 * 2), 2);

  constructor() {
    const index: number[] = [];
    for (let i = 1; i < RAYS; i++) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    const g = new T.BufferGeometry();
    g.setAttribute('position', this.points.setUsage(T.DynamicDrawUsage));
    g.setAttribute('local', this.local.setUsage(T.DynamicDrawUsage));
    g.setIndex(index);
    // Rewritten every frame, so a size worked out once would only mislead.
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1e3);
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      uniforms: { color: { value: PALE.clone() }, strength: { value: 0 }, narrow: { value: 0 }, slope: { value: 0 } },
      vertexShader: `attribute vec2 local; varying vec2 vLocal;
        void main(){ vLocal=local; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      // Brightest down the middle, where most rounds go, with a fine edge at the limit.
      fragmentShader: `uniform vec3 color; uniform float strength; uniform float narrow; uniform float slope; varying vec2 vLocal;
        void main(){ float side=vLocal.x/(${HALF_LINE}+vLocal.y*slope), off=abs(side), px=max(fwidth(side),1e-4), reach=length(vLocal);
          float edge=smoothstep(1.-2.5*px,1.-px,off);
          float body=mix(.1+.28*(1.-off),.8,narrow);
          float a=max(body,edge*.55)*smoothstep(${START.toFixed(2)},${(START + 0.35).toFixed(2)},reach)*(1.-smoothstep(6.,${FADE_END.toFixed(1)},reach));
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
          gl_FragColor.a=a*strength;
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(s: ConeState, boxes: readonly Box[], height: number, dt: number): void {
    this.spreadDeg = lerp(this.spreadDeg, s.spreadDeg, 1 - Math.exp(-22 * dt));
    this.strength = lerp(this.strength, s.strength, 1 - Math.exp(-18 * dt));
    this.mesh.visible = this.strength > 0.02;
    if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms, half = rad(this.spreadDeg), rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    for (let i = 0; i < RAYS; i++) {
      const k = (i / (RAYS - 1)) * 2 - 1, yaw = s.yaw + k * half, dx = Math.sin(yaw), dz = Math.cos(yaw);
      // Never thinner than a line, however good the aim.
      const ox = s.x + rx * k * HALF_LINE, oz = s.z + rz * k * HALF_LINE;
      const far = rayWalls(s.x, s.z, dx, dz, boxes, height, FADE_END), near = Math.min(START, far);
      this.points.setXYZ(i * 2, ox + dx * near, height, oz + dz * near);
      this.points.setXYZ(i * 2 + 1, ox + dx * far, height, oz + dz * far);
      const across = k * HALF_LINE, sin = Math.sin(k * half), cos = Math.cos(k * half);
      this.local.setXY(i * 2, across + sin * near, cos * near);
      this.local.setXY(i * 2 + 1, across + sin * far, cos * far);
    }
    this.points.needsUpdate = this.local.needsUpdate = true;
    u.color!.value.copy(s.onTarget ? HOT : PALE);
    u.slope!.value = Math.tan(half);
    u.strength!.value = this.strength;
    u.narrow!.value = 1 - Math.min(1, Math.max(0, (this.spreadDeg - 0.4) / 1.2));
  }
}
