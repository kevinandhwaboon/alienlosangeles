import * as T from 'three';
import { Pacing } from '../core/pacing';
import type { Tuning } from '../data';

/** Renderer, lights and haze. Knows nothing about the game. */
export class Stage {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera: T.PerspectiveCamera;
  readonly sun = new T.DirectionalLight(0xffe2bd, 3.3);
  autoResolution = true;
  /** Half the width of the ground that gets shadows, in metres. */
  private readonly reach: number;
  readonly pacing: Pacing;
  /** Share of full resolution being drawn. */
  resolution = 1;
  private drawn = false;

  constructor(readonly host: HTMLElement, tuning: Tuning) {
    this.pacing = new Pacing(tuning.sandbox.pacing);
    this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    host.prepend(this.renderer.domElement);

    const haze = new T.Color(0xd3c0a0);
    this.scene.background = haze;
    this.scene.fog = new T.Fog(haze, tuning.camera.hazeFrom, tuning.camera.hazeTo);
    this.scene.add(new T.HemisphereLight(0xdfe6ea, 0x6d675c, 1.7));
    // Low western sun, a little behind the camera, so shadows run long toward the top right.
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.reach = tuning.camera.shadowReach;
    Object.assign(this.sun.shadow.camera, { left: -this.reach, right: this.reach, top: this.reach, bottom: -this.reach, near: 1, far: 70 });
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
    const texel = (this.reach * 2) / 2048, sx = Math.round(x / texel) * texel, sz = Math.round(z / texel) * texel;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx - 22, 24, sz + 11);
  }

  /** Far enough to draw everything the haze lets through. */
  see(far: number): void {
    const f = Math.max(160, Math.ceil(far * 1.05));
    if (f === this.camera.far) return;
    this.camera.far = f;
    this.camera.updateProjectionMatrix();
  }

  /** Call on every screen refresh, before any work. False means skip this one. */
  due(ms: number): boolean { return !this.autoResolution || this.pacing.tick(ms); }

  /** Draws the 3D picture smaller when frames run late. The interface is HTML, so it stays sharp. */
  adapt(frameSeconds: number): void {
    if (!this.autoResolution) return;
    this.pacing.drew(frameSeconds * 1000);
    if (this.pacing.resolution !== this.resolution) this.setResolution(this.pacing.resolution);
  }

  setResolution(r: number): void {
    this.resolution = r;
    this.resize();
  }

  render(): void { this.renderer.render(this.scene, this.camera); this.drawn = true; }
}
