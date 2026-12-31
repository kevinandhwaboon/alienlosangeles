import { rad, yawOf } from '../core/math';
import type { WeaponId } from '../data';
import type { Session } from '../game/session';
import type { World } from '../sim/world';

export interface Preset { id: string; name: string; about: string; setup(w: World, weapon: WeaponId, s: Session): void }

const facing = (from: { x: number; z: number }, to: { x: number; z: number }, extraDeg = 0) => yawOf(to.x - from.x, to.z - from.z) + rad(extraDeg);

export const PRESETS: Preset[] = [
  {
    id: 'default', name: 'Street', about: 'You against three Waders, 18 m up the street',
    setup(w, weapon, s) {
      const p = s.level.playerSpawn;
      s.notice = 'Three Waders are up the street. Pin one with fire, then get behind it';
      w.spawnPlayer(p.x, p.z, p.yaw, weapon);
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
];
export const findPreset = (id: string | null): Preset | undefined => PRESETS.find((p) => p.id === id);
