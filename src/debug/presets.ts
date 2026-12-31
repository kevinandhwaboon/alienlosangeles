import { rad, yawOf } from '../core/math';
import type { WeaponId } from '../data';
import type { Session } from '../game/session';
import type { World } from '../sim/world';

export interface Preset { id: string; name: string; about: string; setup(w: World, weapon: WeaponId, s: Session): void }

const facing = (from: { x: number; z: number }, to: { x: number; z: number }, extraDeg = 0) => yawOf(to.x - from.x, to.z - from.z) + rad(extraDeg);

/** The two safe points of the escort preset. */
export const ESCORT = [{ x: -1.5, z: 14.5 }, { x: 14, z: -6 }] as const;

export const PRESETS: Preset[] = [
  {
    id: 'default', name: 'Street', about: 'You and the squad against three Waders, 18 m up the street',
    setup(w, weapon, s) {
      const p = s.level.playerSpawn;
      s.notice = 'Three Waders are up the street. Pin one with fire, then get behind it';
      w.spawnPlayer(p.x, p.z, p.yaw, weapon);
      w.spawnSquad(p, p.yaw);
      for (const x of [-3, 0, 3.2]) {
        const at = { x, z: p.z - Math.sqrt(18 ** 2 - x * x) };
        w.spawn('wader', at.x, at.z, facing(at, p));
      }
    },
  },
  {
    id: 'duel', name: 'Duel', about: 'One Wader behind a barrier. Pin it, then flank it',
    setup(w, weapon, s) {
      const p = { x: 0, z: 7.6 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      w.spawn('wader', -1.8, -1.5, 0);
      s.notice = 'Keep shooting until it drops to its knees, then run round behind it';
    },
  },
  {
    id: 'flank', name: 'Flank', about: 'The squad holds and pins one Wader. You go round',
    setup(w, weapon, s) {
      const p = { x: 0, z: 7.6 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      w.spawnSquad(p, Math.PI);
      w.spawn('wader', -1.8, -1.5, 0);
      w.orders = { type: 'hold', at: { x: 1, z: 7.4 }, focus: null, revive: null, number: 1 };
      s.notice = 'The squad will keep its head down. Go round and finish it';
    },
  },
  {
    id: 'casualty', name: 'Casualty', about: 'The rifleman is down in the open and two Waders are firing',
    setup(w, weapon, s) {
      const p = { x: 1.6, z: 8 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      const rifleman = w.spawnSquad(p, Math.PI).find((u) => u.role === 'rifleman')!;
      rifleman.x = rifleman.px = -1; rifleman.z = rifleman.pz = 3.6;
      w.hurt(rifleman, 1000);
      w.spawn('wader', -2.6, -10.6, 0);
      w.spawn('wader', 2.4, -9.6, 0);
      s.notice = 'The rifleman is bleeding out. Cover them with smoke, then go or send help';
    },
  },
  {
    id: 'range', name: 'Range', about: 'Three frozen Waders showing you their front, right side and back',
    setup(w, weapon) {
      const p = { x: 14.2, z: 17 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      ([[11, 0], [14.2, 90], [17.4, 180]] as const).forEach(([x, turn]) => {
        const at = { x, z: 9.5 };
        w.spawn('wader', x, at.z, facing(at, p, turn)).frozen = true;
      });
    },
  },
  {
    id: 'bounding', name: 'Bounding', about: 'Four Waders come at you in two pairs. One pair fires while the other moves',
    setup(w, weapon, s) {
      const p = { x: 1.6, z: 8 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      w.spawnSquad(p, Math.PI);
      for (const x of [-3, -1, 1.4, 3.6]) s.ai!.alert(w.spawn('wader', x, -17, 0), p);
      s.notice = 'Pin the pair that is firing and the other pair has to stop';
    },
  },
  {
    id: 'escort', name: 'Escort', about: 'Ten civilians, two safe points and two Waders',
    setup(w, weapon, s) {
      const p = { x: 1.6, z: 9 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      w.spawnSquad(p, Math.PI);
      for (let i = 0; i < w.tuning.mission.civilians.count; i++) w.spawnCivilian(ESCORT[0].x - 1.6 + (i % 5) * 0.8, ESCORT[0].z + Math.floor(i / 5) * 0.8, Math.PI);
      s.civilians!.send(w, ESCORT[0]);
      for (const x of [-2.5, 3]) s.ai!.alert(w.spawn('wader', x, -16, 0), p);
      s.notice = 'Interact sends the civilians to the other safe point';
    },
  },
  {
    id: 'stress', name: 'Stress', about: '24 Waders, the squad, smoke and grenades. For checking the frame rate',
    setup(w, weapon, s) {
      const p = { x: 1.6, z: 8 };
      w.spawnPlayer(p.x, p.z, Math.PI, weapon);
      w.spawnSquad(p, Math.PI);
      for (let i = 0; i < 24; i++) s.ai!.alert(w.spawn('wader', -5 + (i % 6) * 2, -9 - Math.floor(i / 6) * 2.4, 0), p);
      w.clouds.push({ x: -3, z: -3, floor: 0, age: 0 }, { x: 3, z: 1, floor: 0, age: 0 });
      w.cheats.noDamage = w.cheats.unlimitedAmmo = true;
    },
  },
];
export const findPreset = (id: string | null): Preset | undefined => PRESETS.find((p) => p.id === id);
