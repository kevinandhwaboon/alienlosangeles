import type { Tuning, WeaponId } from '../data';

/** Where a sound comes from, in metres east and south of what the camera follows. */
export interface Place { mine: boolean; dx: number; dz: number }

const files = import.meta.glob<string>('../assets/guns/*.ogg', { query: '?url', import: 'default', eager: true });

/** Plays the recorded guns. Each method returns false if its recording is not ready. */
export class Guns {
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private readonly data: [string, Promise<ArrayBuffer>][];
  private clips = new Map<string, AudioBuffer>();
  /** The last shot of each unit, which fades when the next one starts so that tails do not pile up. */
  private ringing = new Map<number, GainNode>();
  /** Reload and bolt sounds still to come for each unit. */
  private handling = new Map<number, AudioBufferSourceNode[]>();

  constructor(private readonly tuning: Tuning['sound']) {
    this.data = Object.entries(files).map(([path, url]) => {
      const bytes = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); });
      bytes.catch(() => { /* The stand-in plays instead. */ });
      return [path.slice(path.lastIndexOf('/') + 1, -4), bytes];
    });
  }

  start(ctx: AudioContext, out: AudioNode): void {
    this.ctx = ctx; this.out = out;
    for (const [name, bytes] of this.data) void bytes.then((b) => ctx.decodeAudioData(b)).then((clip) => this.clips.set(name, clip)).catch(() => { /* As above. */ });
  }

  /** Distant guns are quieter, duller and off to their side. */
  private play(name: string, gain: number, speed: number, delay: number, p: Place): { source: AudioBufferSourceNode; gain: GainNode } | null {
    const clip = this.clips.get(name), c = this.ctx, g = this.tuning.guns;
    if (!clip || !c || !this.out) return null;
    const far = p.mine ? 0 : Math.min(1, Math.hypot(p.dx, p.dz) / g.farDistance);
    const source = new AudioBufferSourceNode(c, { buffer: clip, playbackRate: speed });
    const level = new GainNode(c, { gain: gain * (p.mine ? 1 : g.squadGain / (1 + far)) });
    let end: AudioNode = source.connect(level);
    if (!p.mine) {
      const pan = Math.max(-g.maxPan, Math.min(g.maxPan, p.dx / g.panDistance));
      end = end.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: g.nearCutoffHz * (g.farCutoffHz / g.nearCutoffHz) ** far })).connect(new StereoPannerNode(c, { pan }));
    }
    end.connect(this.out);
    source.start(c.currentTime + delay);
    return { source, gain: level };
  }

  private stopHandling(unit: number): void {
    for (const s of this.handling.get(unit) ?? []) s.stop();
    this.handling.delete(unit);
  }

  shot(id: WeaponId, unit: number, place: Place): boolean {
    const g = this.tuning.guns, w = g[id], vary = (by: number) => 1 + (Math.random() * 2 - 1) * by;
    const voice = this.play(`${id}-${1 + Math.floor(Math.random() * w.takes)}`, w.gain * vary(g.gainJitter), vary(g.pitchJitter), 0, place);
    if (!voice) return false;
    this.ringing.get(unit)?.gain.setTargetAtTime(0, this.ctx!.currentTime, g.cutSeconds);
    this.ringing.set(unit, voice.gain);
    this.stopHandling(unit);
    if ('action' in w) {
      const a = this.play(`${w.kit}-${w.action.clip}`, g.actionGain, w.kitSpeed, w.action.delay, place);
      if (a) this.handling.set(unit, [a.source]);
    }
    return true;
  }

  reload(id: WeaponId, seconds: number, unit: number, place: Place): boolean {
    const g = this.tuning.guns, w = g[id];
    if (w.reload.some(([clip]) => !this.clips.has(`${w.kit}-${clip}`))) return false;
    this.stopHandling(unit);
    this.handling.set(unit, w.reload.map(([clip, at]) => this.play(`${w.kit}-${clip}`, g.reloadGain, w.kitSpeed, Number(at) * seconds, place)!.source));
    return true;
  }

  empty(id: WeaponId, place: Place): boolean {
    const g = this.tuning.guns;
    return this.play(`${g[id].kit === 'sidearm' ? 'sidearm' : 'rifle'}-dry`, g.emptyGain, 1, 0, place) !== null;
  }
}
