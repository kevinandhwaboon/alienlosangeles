import type { WaderBrain } from './types';

/** An alien that knows nothing yet. */
export const freshBrain = (): WaderBrain => ({
  state: 'ready', time: 0, forced: null, target: null, known: null, sinceSeen: Infinity, sees: false,
  path: [], goal: null, cover: null, hold: 0, cycle: 0, boltsLeft: 0, bursts: 0, blocked: 0, stuck: 0, asleep: false, team: null, element: 0,
});
