import * as T from 'three';
import { send } from './upload';

const MAX = 24;

/** Ground rings under the Marines: health as an arc, or the time a casualty has left with the revive inside it. One draw call. */
export class StatusRings {
  readonly mesh: T.InstancedMesh;
  private readonly colors = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private readonly fills = new T.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  private readonly m = new T.Matrix4();
  private readonly c = new T.Color();
  private n = 0;

  constructor() {
    const g = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    g.setAttribute('tint', this.colors);
    g.setAttribute('fill', this.fills);
    this.mesh = new T.InstancedMesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `attribute vec3 tint; attribute vec2 fill; varying vec3 vTint; varying vec2 vFill; varying vec2 vUv;
        void main(){ vTint=tint; vFill=fill; vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vTint; varying vec2 vFill; varying vec2 vUv;
        float hoop(float r,float a,float b){ float p=fwidth(r); return smoothstep(a-p,a,r)*(1.-smoothstep(b,b+p,r)); }
        void main(){ float r=length(vUv), turn=fract(atan(vUv.x,vUv.y)/6.28318+1.);
          float outer=hoop(r,.86,.97)*(turn<=vFill.x?1.:.22), inner=vFill.y>0.?hoop(r,.62,.78)*(turn<=vFill.y?1.:.15):0.;
          float a=max(outer,inner); if(a<.01) discard;
          gl_FragColor=vec4(inner>outer?vec3(.88,.82,.7):vTint,1.);
          #include <colorspace_fragment>
          gl_FragColor.a=a;
        }`,
    }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  begin(): void { this.n = 0; }
  add(x: number, z: number, radius: number, color: number, fill: number, inner = 0): void {
    if (this.n >= MAX) return;
    this.mesh.setMatrixAt(this.n, this.m.makeScale(radius, 1, radius).setPosition(x, 0.02, z));
    this.c.set(color).toArray(this.colors.array, this.n * 3);
    this.fills.setXY(this.n++, fill, inner);
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    send(this.n, this.mesh.instanceMatrix, this.colors, this.fills);
  }
}
