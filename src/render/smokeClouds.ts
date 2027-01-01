import * as T from 'three';
import { send } from './upload';
import type { Cloud } from '../sim/types';

const CLOUDS = 6, PUFFS = 34;

/** Smoke screens. Each is a fixed set of soft puffs that churn slowly, so a cloud costs the same all its life. */
export class SmokeClouds {
  readonly mesh: T.InstancedMesh;
  private readonly look = new T.InstancedBufferAttribute(new Float32Array(CLOUDS * PUFFS * 2), 2);
  private readonly m = new T.Matrix4();
  private readonly p = new T.Vector3();
  private readonly s = new T.Vector3();
  private readonly toCamera = new T.Vector3();
  /** Where each puff sits in a cloud one metre across, its size, and its shade. */
  private readonly seeds = Array.from({ length: PUFFS }, (_, i) => {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / PUFFS);
    return { a, r: r * 0.86, y: 0.5 + ((i * 0.618) % 1) * 1.7 * (1 - r * 0.45), size: 0.62 + ((i * 0.37) % 1) * 0.3, shade: (i * 0.73) % 1, turn: i % 2 ? 1 : -1 };
  });

  constructor() {
    const g = new T.PlaneGeometry(1, 1);
    g.setAttribute('look', this.look);
    this.mesh = new T.InstancedMesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 look; varying vec2 vLook; varying vec2 vUv;
        void main(){ vLook=look; vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 vLook; varying vec2 vUv;
        void main(){ float r=length(vUv), a=atan(vUv.y,vUv.x), f=smoothstep(1.,.2,r+.07*sin(a*5.+vLook.y*40.)); if(f<.004) discard;
          // Lit from the upper left, like everything else in the street.
          float lit=.5+.5*dot(vUv,vec2(-.6,.8))*.7;
          gl_FragColor=vec4(mix(vec3(.36,.35,.34),vec3(.86,.83,.77),lit*.75+vLook.y*.25),1.);
          #include <colorspace_fragment>
          gl_FragColor.a=f*vLook.x;
        }`,
    }), CLOUDS * PUFFS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
  }

  update(clouds: readonly Cloud[], radiusOf: (c: Cloud) => number, full: number, time: number, camera: T.Camera): void {
    let n = 0;
    camera.getWorldDirection(this.toCamera).negate();
    for (const c of clouds.slice(-CLOUDS)) {
      const radius = radiusOf(c), k = radius / full;
      for (const s of this.seeds) {
        const a = s.a + time * 0.12 * s.turn, size = s.size * full * 0.8 * (0.35 + 0.65 * k);
        this.p.set(c.x + Math.sin(a) * s.r * radius, c.floor + s.y * (0.4 + 0.6 * k) + Math.sin(time * 0.7 + s.a) * 0.12, c.z + Math.cos(a) * s.r * radius);
        // Toward the camera, so flat puffs do not slice into the ground.
        this.p.addScaledVector(this.toCamera, size * 0.35);
        this.mesh.setMatrixAt(n, this.m.compose(this.p, camera.quaternion, this.s.setScalar(size)));
        this.look.setXY(n++, 0.66 * Math.min(1, k * 1.2), s.shade);
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    send(n, this.mesh.instanceMatrix, this.look);
  }
}
