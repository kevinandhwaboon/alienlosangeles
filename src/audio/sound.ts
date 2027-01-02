import type { Tuning, WeaponId } from '../data';
import { Guns, type Place } from './guns';

/** Stand-ins for the recorded shots, for the moment before those have loaded or if they cannot. */
const SHOTS: Record<WeaponId, { tone: number; tail: number; gain: number }> = {
  rifle: { tone: 1500, tail: 0.13, gain: 0.34 },
  carbine: { tone: 1900, tail: 0.11, gain: 0.3 },
  lmg: { tone: 1050, tail: 0.15, gain: 0.36 },
  scoped: { tone: 800, tail: 0.42, gain: 0.55 },
  sidearm: { tone: 2300, tail: 0.09, gain: 0.26 },
  shotgun: { tone: 620, tail: 0.34, gain: 0.6 },
};

/** The guns are recordings (see `guns.ts` and CREDITS.md). Every other sound is synthesised. */
export class Sound {
  enabled = true;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private blades: GainNode | null = null;
  private motor: { gain: GainNode; pitch: OscillatorNode; half: OscillatorNode; tone: BiquadFilterNode } | null = null;
  private rails: { gain: GainNode; pitch: OscillatorNode; roll: GainNode } | null = null;
  private last = new Map<string, number>();
  private readonly guns: Guns;

  constructor(private readonly tuning: Tuning) { this.guns = new Guns(tuning.sound); }

  /** Browsers only allow sound after a press, so call this from one. */
  start(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const squash = c.createDynamicsCompressor();
    this.out = c.createGain();
    this.out.gain.value = 0.7;
    // Guns skip the squash, which would flatten the punch out of them. Both share a safety limit.
    const l = this.tuning.sound.limiter, limit = new DynamicsCompressorNode(c, { threshold: l.threshold, ratio: l.ratio, knee: l.knee, attack: l.attack, release: l.release });
    limit.connect(c.destination);
    this.out.connect(squash).connect(limit);
    this.guns.start(c, limit);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** Limits a sound to one per `gap` seconds, so pellets do not stack into a roar. */
  private ready(key: string, gap: number): boolean {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(key) ?? -1) < gap) return false;
    this.last.set(key, now);
    return true;
  }

  private hiss(freq: number, q: number, gain: number, tail: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
    const c = this.ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + tail);
    s.connect(f).connect(g).connect(this.out!);
    s.start(t, Math.random() * 0.4, tail + 0.05);
  }
  private tone(from: number, to: number, gain: number, tail: number, type: OscillatorType = 'sine', delay = 0): void {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + tail);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + tail);
    o.connect(g).connect(this.out!);
    o.start(t); o.stop(t + tail + 0.02);
  }

  shot(id: WeaponId, unit: number, place: Place): void {
    if (!this.ready(`shot${unit}`, 0.02) || this.guns.shot(id, unit, place)) return;
    const s = SHOTS[id];
    this.hiss(s.tone * (0.94 + Math.random() * 0.12), 0.6, s.gain, s.tail);
    this.hiss(4200, 0.8, s.gain * 0.5, 0.03, 'highpass');
    this.tone(190, 48, s.gain * 0.9, s.tail * 0.8);
  }
  /** A dull knock: this is not working. */
  armor(): void { if (this.ready('armor', 0.04)) { this.tone(310, 170, 0.2, 0.07, 'triangle'); this.hiss(700, 2, 0.12, 0.05); } }
  flank(): void { if (this.ready('flank', 0.04)) { this.hiss(1300, 1.2, 0.25, 0.07); this.tone(420, 150, 0.16, 0.09, 'triangle'); } }
  /** A bright crack: this is the spot. */
  core(): void { if (this.ready('core', 0.04)) { this.tone(1900, 520, 0.24, 0.13, 'square'); this.hiss(5200, 1.5, 0.3, 0.09); this.tone(2850, 1900, 0.13, 0.3); } }
  /** The player's own hit: a small dry tick, lower and longer when it kills. */
  mark(kill: boolean): void { if (this.ready(kill ? 'markKill' : 'mark', 0.05)) { this.hiss(4200, 7, 0.3, 0.025); if (kill) this.tone(880, 440, 0.13, 0.12, 'triangle', 0.03); } }
  /** A board swings up on its spring. */
  popup(): void { if (this.ready('popup', 0.06)) { this.tone(240, 130, 0.22, 0.07, 'triangle'); this.hiss(1900, 3, 0.16, 0.05, 'bandpass', 0.05); } }
  /** A round through the board rings the steel behind it. The wrong board gets a buzzer. */
  plate(friendly: boolean): void { if (this.ready('plate', 0.03)) { this.hiss(2100, 1.4, 0.26, 0.05); if (friendly) this.tone(150, 140, 0.3, 0.45, 'sawtooth'); else { this.tone(1680, 1640, 0.2, 0.4, 'triangle'); this.tone(2630, 2590, 0.08, 0.25); } } }
  wall(): void { if (this.ready('wall', 0.05)) this.hiss(2300, 1.5, 0.07, 0.05); }
  death(): void { if (this.ready('death', 0.1)) { this.tone(240, 32, 0.4, 0.9, 'sawtooth'); this.hiss(500, 0.7, 0.2, 0.6); this.tone(900, 60, 0.12, 0.7); } }
  explosion(): void { if (this.ready('boom', 0.05)) { this.tone(110, 24, 1, 1); this.hiss(380, 0.4, 0.95, 1.1, 'lowpass'); this.hiss(2200, 0.5, 0.35, 0.25); } }
  /** A boot or a hammer on a steel door, and the frame going if it gives. */
  doorHit(heavy: boolean, gave: boolean): void { if (this.ready('door', 0.1)) { this.tone(heavy ? 210 : 130, 42, 0.7, 0.2, 'triangle'); this.hiss(heavy ? 1500 : 600, 1.2, 0.5, 0.12); if (heavy) this.tone(980, 760, 0.12, 0.35, 'triangle'); if (gave) { this.hiss(900, 0.6, 0.6, 0.35, 'bandpass', 0.03); this.tone(90, 38, 0.6, 0.35, 'sine', 0.05); } } }
  doorBlast(): void { if (this.ready('doorBlast', 0.1)) { this.tone(150, 30, 1, 0.6); this.hiss(900, 0.4, 0.95, 0.5, 'lowpass'); this.hiss(3600, 0.6, 0.5, 0.18); this.hiss(1400, 2, 0.16, 0.9, 'bandpass', 0.25); } }
  count(last: boolean): void { if (this.ready('count', 0.1)) this.tone(last ? 1180 : 790, last ? 1180 : 790, 0.16, 0.12, 'square'); }
  reload(id: WeaponId, seconds: number, unit: number, place: Place): void {
    if (!this.ready(`reload${unit}`, 0.2) || this.guns.reload(id, seconds, unit, place)) return;
    this.hiss(2600, 4, 0.16, 0.05); this.hiss(1700, 4, 0.2, 0.07, 'bandpass', seconds * 0.55); this.hiss(3100, 4, 0.22, 0.05, 'bandpass', seconds * 0.9);
  }
  empty(id: WeaponId, place: Place): void { if (this.ready('empty', 0.15) && !this.guns.empty(id, place)) this.hiss(3400, 6, 0.2, 0.03); }
  throwFrag(): void { if (this.ready('throw', 0.1)) this.hiss(900, 1, 0.12, 0.18); }
  smoke(): void { if (this.ready('smoke', 0.2)) { this.tone(180, 70, 0.3, 0.12, 'triangle'); this.hiss(3200, 0.7, 0.22, 2.2); } }
  flash(): void { if (this.ready('flash', 0.1)) { this.tone(260, 40, 0.8, 0.35); this.hiss(4200, 0.5, 0.8, 0.35); this.tone(3400, 3300, 0.05, 1.4, 'sine', 0.1); } }
  pin(): void { if (this.ready('pin', 0.1)) { this.tone(3100, 2500, 0.07, 0.06, 'triangle'); this.hiss(5200, 5, 0.12, 0.03, 'bandpass', 0.05); } }
  /** A low hum that climbs for exactly as long as the muzzle glows. */
  charge(seconds: number): void { if (this.ready('charge', 0.08)) { const c = this.ctx!, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(330, t + seconds); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.085, t + seconds); g.gain.linearRampToValueAtTime(0.0008, t + seconds + 0.03); o.connect(g).connect(this.out!); o.start(t); o.stop(t + seconds + 0.05); } }
  bolt(): void { if (this.ready('bolt', 0.04)) { this.tone(520, 90, 0.32, 0.22, 'square'); this.hiss(900, 1, 0.3, 0.12); } }
  boltHit(): void { if (this.ready('boltHit', 0.05)) { this.hiss(1500, 0.8, 0.3, 0.12); this.tone(260, 70, 0.22, 0.12); } }
  /** Falling clicks: it has lost its nerve. */
  pinned(): void { if (this.ready('pinned', 0.15)) for (const [d, f] of [[0, 1400], [0.07, 1100], [0.15, 800], [0.25, 560]] as const) this.tone(f, f * 0.7, 0.16, 0.05, 'square', d); }
  bounce(force: number): void { if (this.ready('bounce', 0.05)) { this.tone(900, 420, 0.16 * force, 0.06, 'triangle'); this.hiss(1800, 3, 0.16 * force, 0.04); } }
  stow(): void { if (this.ready('stow', 0.1)) { this.hiss(1500, 3, 0.16, 0.05, 'bandpass'); this.hiss(2600, 5, 0.14, 0.03, 'bandpass', 0.07); } }
  resupply(): void { if (this.ready('supply', 0.2)) for (const d of [0, 0.09, 0.2]) this.hiss(2000, 4, 0.2, 0.05, 'bandpass', d); }
  /** A low swell from out past the houses. */
  wave(): void { if (this.ready('wave', 1)) for (const [d, f] of [[0, 62], [0.35, 58], [0.8, 49]] as const) this.tone(f, f * 0.8, 0.5, 1.1, 'sawtooth', d); }
  waveClear(): void { if (this.ready('clear', 1)) for (const [d, f] of [[0, 392], [0.16, 494], [0.32, 587]] as const) this.tone(f, f, 0.14, 0.3, 'triangle', d); }
  down(): void { if (this.ready('down', 0.3)) for (const d of [0, 0.22]) this.tone(740, 520, 0.2, 0.16, 'triangle', d); }
  rocket(): void { if (this.ready('rocket', 0.1)) { this.hiss(900, 0.5, 0.8, 0.7); this.tone(160, 40, 0.6, 0.4); this.hiss(3000, 0.7, 0.3, 0.5); } }
  /** The click before someone speaks. */
  radio(): void { if (this.ready('radio', 0.3)) { this.hiss(2400, 3, 0.14, 0.05); this.tone(1250, 1250, 0.05, 0.05, 'square', 0.05); } }
  /** Blades beating the air, for as long as `level` stays above 0. */
  rotor(level: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, on = this.enabled ? level : 0;
    if (!this.blades) {
      if (on <= 0) return;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), beat = c.createGain(), lfo = c.createOscillator(), depth = c.createGain(), g = c.createGain();
      s.buffer = this.noise; s.loop = true;
      f.type = 'lowpass'; f.frequency.value = 210;
      beat.gain.value = 0.5; lfo.type = 'sawtooth'; lfo.frequency.value = 10.6; depth.gain.value = -0.5;
      g.gain.value = 0;
      lfo.connect(depth).connect(beat.gain);
      s.connect(f).connect(beat).connect(g).connect(this.out!);
      s.start(); lfo.start();
      this.blades = g;
    }
    this.blades.gain.setTargetAtTime(on * 1.5, c.currentTime, 0.15);
  }
  /** A diesel idling at 0 revs and working at 1, for as long as `level` stays above 0. */
  engine(level: number, revs: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, on = this.enabled ? level : 0;
    if (!this.motor) {
      if (on <= 0) return;
      const gain = c.createGain(), pitch = c.createOscillator(), half = c.createOscillator(), tone = c.createBiquadFilter(), rattle = c.createBufferSource(), band = c.createBiquadFilter(), low = c.createGain();
      pitch.type = 'sawtooth'; half.type = 'square';
      tone.type = 'lowpass'; tone.Q.value = 1.2;
      rattle.buffer = this.noise; rattle.loop = true;
      band.type = 'bandpass'; band.frequency.value = 480; low.gain.value = 0.22;
      gain.gain.value = 0;
      pitch.connect(tone); half.connect(tone); rattle.connect(band).connect(low).connect(gain);
      tone.connect(gain).connect(this.out!);
      pitch.start(); half.start(); rattle.start();
      this.motor = { gain, pitch, half, tone };
    }
    const m = this.motor, t = c.currentTime, f = 34 + revs * 46;
    m.pitch.frequency.setTargetAtTime(f, t, 0.12); m.half.frequency.setTargetAtTime(f / 2, t, 0.12);
    m.tone.frequency.setTargetAtTime(190 + revs * 260, t, 0.12);
    m.gain.gain.setTargetAtTime(on * (0.16 + revs * 0.12), t, 0.12);
  }
  /** A hollow cough, and a whistle that falls with the shell. */
  lob(): void { if (this.ready('lob', 0.1)) { this.tone(210, 46, 0.7, 0.32); this.hiss(520, 0.8, 0.4, 0.22); this.tone(1500, 420, 0.06, 1.1, 'sine', 1.5); } }
  /** It draws breath: a long climb that cannot be mistaken for a small gun. */
  lanceCharge(seconds: number): void { if (this.ready('lanceCharge', 0.5)) { const c = this.ctx!, t = c.currentTime; for (const [f, v] of [[38, 0.2], [57, 0.12], [152, 0.05]] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 3.2, t + seconds); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(v, t + seconds * 0.95); g.gain.linearRampToValueAtTime(0.0008, t + seconds + 0.05); o.connect(g).connect(this.out!); o.start(t); o.stop(t + seconds + 0.1); } } }
  lance(): void { if (this.ready('lance', 0.06)) { this.tone(1400, 60, 0.4, 0.5, 'sawtooth'); this.hiss(3200, 0.5, 0.5, 0.4); } }
  /** A heavy body against sheet metal, and then the whole back of a car giving way. */
  slam(): void { if (this.ready('slam', 0.1)) { this.tone(120, 48, 0.6, 0.28, 'triangle'); this.hiss(900, 2.5, 0.35, 0.12); this.tone(610, 560, 0.08, 0.5, 'triangle', 0.02); } }
  breach(): void { if (this.ready('breach', 0.5)) { this.slam(); this.hiss(5200, 0.8, 0.5, 0.5); this.tone(90, 30, 0.8, 0.6); for (const d of [0.08, 0.17, 0.29, 0.44]) this.hiss(6400, 6, 0.22, 0.06, 'bandpass', d); } }
  splash(): void { if (this.ready('splash', 0.09)) this.hiss(1100 + Math.random() * 500, 0.6, 0.16, 0.35); }
  /** Electric motors and steel wheels. `pace` is 0 standing and 1 at full speed. */
  train(level: number, pace: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, on = this.enabled ? level : 0;
    if (!this.rails) {
      if (on <= 0) return;
      const gain = c.createGain(), pitch = c.createOscillator(), tone = c.createBiquadFilter(), hum = c.createGain(), noise = c.createBufferSource(), band = c.createBiquadFilter(), roll = c.createGain();
      pitch.type = 'triangle'; tone.type = 'lowpass'; tone.frequency.value = 900; hum.gain.value = 0.3;
      noise.buffer = this.noise; noise.loop = true; band.type = 'lowpass'; band.frequency.value = 340; roll.gain.value = 0;
      gain.gain.value = 0;
      pitch.connect(tone).connect(hum).connect(gain); noise.connect(band).connect(roll).connect(gain); gain.connect(this.out!);
      pitch.start(); noise.start();
      this.rails = { gain, pitch, roll };
    }
    const t = c.currentTime;
    this.rails.pitch.frequency.setTargetAtTime(96 + pace * 420, t, 0.1);
    this.rails.roll.gain.setTargetAtTime(pace * 0.8, t, 0.15);
    this.rails.gain.gain.setTargetAtTime(on * (0.05 + pace * 0.3), t, 0.15);
  }
  hurt(): void { if (this.ready('hurt', 0.1)) this.tone(150, 60, 0.4, 0.2, 'triangle'); }
}
