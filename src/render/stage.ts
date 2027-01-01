import * as T from 'three';
import type { Tuning } from '../data';

/** Renderer, lights and haze. Knows nothing about the game. */
export class Stage {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera: T.PerspectiveCamera;
  readonly sun = new T.DirectionalLight(0xffe2bd, 3.3);
  autoResolution = true;
  /** Share of full resolution being drawn, 0.7 to 1. */
  resolution = 1;
  private drawn = false;
  private slowFor = 0;
  private fastFor = 0;

  constructor(readonly host: HTMLElement, private readonly tuning: Tuning) {
    this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    host.prepend(this.renderer.domElement);

    const haze = new T.Color(0xd3c0a0);
    this.scene.background = haze;
    this.scene.fog = new T.Fog(haze, 30, 78);
    this.scene.add(new T.HemisphereLight(0xdfe6ea, 0x6d675c, 1.7));
    // Low western sun, a little behind the camera, so shadows run long toward the top right.
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 70 });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    const rim = new T.DirectionalLight(0xffb98a, 0.8);
    rim.position.set(6, 5, -8);
    this.scene.add(rim);

    this.camera = new T.PerspectiveCamera(tuning.camera.fovDeg, 16 / 9, 1, 160);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.resolution);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // A new size wipes the canvas. Both callers run after the frame is drawn, so without this the page shows through for a frame.
    if (this.drawn) this.render();
  }

  /** Keeps the shadow box on the action, moved in whole texels so edges do not crawl. */
  aimSun(x: number, z: number): void {
    const texel = 38 / 2048, sx = Math.round(x / texel) * texel, sz = Math.round(z / texel) * texel;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx - 22, 24, sz + 11);
  }

  /** Drops the 3D resolution when frames run slow. The interface is HTML, so it stays sharp. */
  adapt(frameSeconds: number): void {
    const a = this.tuning.sandbox.autoResolution, ms = frameSeconds * 1000;
    if (!this.autoResolution || ms > 250) return;
    this.slowFor = ms > a.slowFrameMs ? this.slowFor + frameSeconds : Math.max(0, this.slowFor - frameSeconds * 2);
    this.fastFor = ms < a.fastFrameMs ? this.fastFor + frameSeconds : 0;
    if (this.slowFor > a.checkSeconds && this.resolution > a.min) this.setResolution(Math.max(a.min, this.resolution - a.step));
    // Climb back far more slowly than it dropped, so it does not flicker between two sizes.
    else if (this.fastFor > a.checkSeconds * 6 && this.resolution < 1) this.setResolution(Math.min(1, this.resolution + a.step));
  }

  setResolution(r: number): void {
    this.resolution = r;
    this.slowFor = this.fastFor = 0;
    this.resize();
  }

  render(): void { this.renderer.render(this.scene, this.camera); this.drawn = true; }
}
