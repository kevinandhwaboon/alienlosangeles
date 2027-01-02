import type { WeaponId } from '../data';
import type { MateRole, Unit } from './types';
import type { Post } from '../levels/types';
import type { World } from './world';

/** The squad as a checkpoint keeps it. Plain data, so it can be stored. */
export interface SquadSave {
  player: { health: number; weapon: WeaponId; ammo: number; reserve: number; frag: number; smoke: number; flash?: number };
  extra: World['extra'];
  squad: { role: MateRole; health: number; uses: number; /** Missing from older saves. */ ammo?: number }[];
  lost: MateRole[];
  seconds: number; kills: number;
}
export interface Loadout { weapon: WeaponId; extra: World['extra']; /** Leaves out the drive in. */ onFoot?: boolean }

/** Writes down the player and whoever is left of the squad. */
export function pack(w: World, lost: MateRole[], seconds: number, kills: number): SquadSave {
  const p = w.player!, gun = (p.slung ?? p.weapon)!;
  return {
    extra: w.extra, lost: [...lost], seconds, kills,
    player: { health: p.health, weapon: gun.id, ammo: gun.ammo, reserve: gun.reserve, frag: p.pouch.frag, smoke: p.pouch.smoke, flash: p.pouch.flash },
    // JSON has no infinity. Jobs without a limit do not read this back.
    squad: w.squad.filter((u) => u.state !== 'dead' && u.role && u.role !== 'leader').map((u) => ({ role: u.role as MateRole, health: u.health, uses: Number.isFinite(u.skill!.uses) ? u.skill!.uses : 0, ammo: u.weapon!.ammo + u.weapon!.reserve })),
  };
}

/** Puts them back at a spot, with at least two magazines and a frag. Returns who is still lost. */
export function unpack(w: World, s: SquadSave, at: Post): MateRole[] {
  const t = w.tuning.mission.checkpoint, p = w.spawnPlayer(at.x, at.z, at.yaw, s.player.weapon), gun = p.weapon!;
  p.health = Math.max(t.health, s.player.health);
  const mag = w.tuning.weapons[gun.id].magazine;
  gun.ammo = Math.max(s.player.ammo, mag);
  gun.reserve = Math.max(s.player.reserve, mag * (t.magazines - 1));
  p.pouch.frag = Math.max(s.player.frag, t.frags);
  p.pouch.smoke = s.player.smoke;
  if (w.offhand === 'flash') p.pouch.flash = Math.max(s.player.flash ?? 0, w.tuning.breach.flash.checkpoint);
  for (const u of w.spawnSquad(at, at.yaw, s.squad.map((m) => m.role).filter((role) => role in w.tuning.squad.roles))) {
    const m = s.squad.find((o) => o.role === u.role)!;
    u.health = Math.max(t.health, m.health);
    if (Number.isFinite(u.skill!.uses)) u.skill!.uses = m.uses;
    const own = u.weapon!, clip = w.tuning.weapons[own.id].magazine;
    if (m.ammo !== undefined) own.reserve = Math.min(own.reserve, Math.max(m.ammo - clip, clip * (t.magazines - 1)));
  }
  // A save from when the squad was larger may name others.
  return s.lost.filter((role) => role in w.tuning.squad.roles);
}

/** A fresh start: full squad, chosen loadout. */
export function muster(w: World, l: Loadout, at: Post): Unit[] {
  w.spawnPlayer(at.x, at.z, at.yaw, l.weapon);
  const gun = w.player!.weapon!;
  if (l.extra === 'ammo') gun.reserve = Math.round(gun.reserve * w.tuning.units.loadout.extraAmmo);
  w.restock(w.player!);
  return w.spawnSquad(at, at.yaw);
}
