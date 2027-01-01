import type { Stage } from '../render/stage';
import { h } from './dom';

const KEY = 'saltline.frame-rate', KEEP = 300;

/** Measures frames in every mode, and shows the result in a corner for whoever asks. */
export class FrameRate {
  readonly root = h('dl.frame-rate', { hidden: true });
  private readonly times: number[] = [];
  private readonly work: number[] = [];
  private since = 0;
  private readonly chip: string;

  constructor(host: HTMLElement, private readonly stage: Stage) {
    const gl = stage.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    // Browsers wrap the name, as in "ANGLE (AMD, AMD Radeon Graphics (0x15bf) Direct3D11 ...)".
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.chip = name.replace(/^ANGLE \([^,]*, /, '').replace(/ (\(0x|Direct3D|vs_).*$/, '').slice(0, 48);
    host.append(this.root);
    try { this.root.hidden = localStorage.getItem(KEY) !== 'on'; } catch { /* Private windows may refuse. */ }
  }

  get shown(): boolean { return !this.root.hidden; }
  show(on: boolean): void {
    this.root.hidden = !on;
    this.since = 1;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* Private windows may refuse. */ }
  }

  /** `dt` is the time since the last frame, and `work` is how long the game itself took over this one, in milliseconds. */
  frame(dt: number, work: number): void {
    this.times.push(dt * 1000); this.work.push(work);
    if (this.times.length > KEEP) { this.times.shift(); this.work.shift(); }
    this.since += dt;
    if (!this.shown || this.since < 0.5) return;
    this.since = 0;
    const s = this.stats(), c = this.stage.renderer.domElement;
    const rows = [['Frame rate', `${s.fps.toFixed(0)} fps`], ['Worst 1%', `${s.worst.toFixed(0)} ms`], ['Game work', `${s.work.toFixed(1)} ms`], ['Screen', `${(1000 / (this.stage.pacing.refresh || 1000)).toFixed(0)} Hz`], ['Picture', `${c.width} x ${c.height}`], ['Graphics', this.chip]];
    this.root.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k!), h('dd', {}, v!)]));
  }

  stats() {
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length), sorted = [...this.times].sort((a, b) => b - a), average = mean(sorted);
    return { fps: average ? 1000 / average : 0, average, worst: sorted[Math.floor(sorted.length / 100)] ?? 0, work: mean(this.work) };
  }
}
