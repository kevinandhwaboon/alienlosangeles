import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { createTuning, defaults } from './data';
import { arena } from './levels/arena';
import { levelBoxes } from './levels/collide';
import { GameView } from './render/gameView';
import { World } from './sim/world';
import { h } from './ui/dom';
import { bestRun } from './ui/trainingBest';

const host = document.getElementById('app')!;
const go = (path: string, text: string) => h('a.second', { href: `${import.meta.env.BASE_URL}${path}/` }, text);
const tutorial = go('camp-pendleton', 'Tutorial: Camp Pendleton'), tide = go('high-tide', 'Play High Tide');
// New players start in training. Anyone who has run the course starts at the beach.
const link = bestRun() === null ? tutorial : tide;
link.className = '';
const choices = [tutorial, tide, go('last-stop', 'Last Stop'), go('extra-innings', 'Extra Innings'), go('survival', 'Survival'), go('sandbox', 'Sandbox')];
const links = h('div.links', { hidden: true }, ...choices);
const hint = h('p.hint', { hidden: true }, 'On a gamepad, use the D-pad to choose and A to open.');
const prompt = h('div.prompt-start', {}, 'Press any button');
host.append(h('section.title', {},
  h('h1', {}, 'SALTLINE'),
  h('p', {}, 'A Marine fire team and something walking out of the surf. Hold the beach at Santa Monica, ride the last train east, then go back in for a stranded city bus, or take the ballpark back one door at a time.'),
  prompt, links, hint));

let started = false;
const start = () => {
  if (started) return;
  started = true;
  prompt.hidden = true;
  links.hidden = hint.hidden = false;
  link.focus();
};
window.addEventListener('keydown', start);
window.addEventListener('pointerdown', start);

let armed = false;
const pad = () => {
  const down = [...(navigator.getGamepads?.() ?? [])].some((p) => p?.buttons.some((b) => b.pressed));
  const pressed = (...ids: number[]) => [...(navigator.getGamepads?.() ?? [])].some((p) => ids.some((i) => p?.buttons[i]?.pressed));
  const step = Number(pressed(13, 15)) - Number(pressed(12, 14)), at = Math.max(0, choices.indexOf(document.activeElement as HTMLAnchorElement));
  if (started && armed && step) { armed = false; choices[(at + step + choices.length) % choices.length]!.focus(); }
  const a = [...(navigator.getGamepads?.() ?? [])].some((p) => p?.buttons[0]?.pressed);
  if (down) start();
  // The press that starts the page must be let go before it can also choose.
  if (started && armed && a) { armed = false; choices[at]!.click(); }
  if (started && !down) armed = true;
};

/** The arena drifts past behind the title. If 3D fails here, the title still works. */
const backdrop = () => {
  const tuning = createTuning(), view = new GameView(host, arena, tuning);
  tuning.camera.distance = 24;
  tuning.camera.pitchDeg = 38;
  const world = new World({ boxes: levelBoxes(arena), tuning, seed: defaults.sandbox.seed });
  world.spawnPlayer(-1.2, 2.2, 2.6, 'carbine');
  world.spawn('wader', 2.6, -7.6, -0.3);
  world.spawn('wader', -3.2, -8.2, 0.4);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = performance.now(), seen = last;
  view.stage.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    pad();
    if (!view.stage.due(now - seen)) { seen = now; return; }
    seen = last = now;
    if (!calm) world.time += dt;
    const t = world.time * 0.12;
    view.render(world, { aim: { x: 0, z: 0 }, look: { x: Math.sin(t) * 0.5, z: -0.5 }, heading: 0, focusAim: false, onTarget: false, showAim: false, placing: false }, dt, 1, calm ? 0 : dt);
    view.stage.adapt(dt);
  });
};
try { backdrop(); } catch (e) { console.warn('Title backdrop unavailable', e); setInterval(pad, 50); }
