import weapons from './weapons.json';
import units from './units.json';
import camera from './camera.json';
import input from './input.json';
import squad from './squad.json';
import mission from './mission.json';
import hightide from './hightide.json';
import survival from './survival.json';
import breach from './breach.json';
import extrainnings from './extrainnings.json';
import training from './training.json';
import sandbox from './sandbox.json';
import sound from './sound.json';

/** The shipped values. Never mutated. */
export const defaults = { weapons, units, camera, input, squad, mission, hightide, survival, breach, extrainnings, training, sandbox, sound };
export type Tuning = typeof defaults;
export type WeaponId = keyof typeof weapons;
export type WeaponStats = (typeof weapons)[WeaponId];

/** A private copy that the sandbox sliders can change while the game runs. */
export const createTuning = (): Tuning => structuredClone(defaults);
