import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { defaults, type WeaponId } from './data';
import { Session } from './game/session';
import { arena } from './levels/arena';
import { Survival } from './sim/survival';
import { SurvivalHud } from './ui/survivalHud';

const host = document.getElementById('app')!;
const asked = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);

try {
  const session = new Session(host, arena, defaults.sandbox.seed);
  session.standUp = session.hud.panel = false;
  const t = session.tuning.survival, ENDED_AFTER = t.endSeconds;
  let run!: Survival, shown = false;

  /** A new run starts clean: full squad, wave one. */
  const start = () => {
    const w = session.restart(Number.isFinite(asked) ? asked : Math.floor(Math.random() * 2 ** 31)), at = arena.survivalSpawn;
    w.spawnPlayer(at.x, at.z, at.yaw, t.weapon as WeaponId);
    w.spawnSquad(at, at.yaw);
    run = new Survival(w, session.ai!, arena.entries);
    session.control.reset(at.yaw);
    hud.ended.hidden = true;
    session.held = shown = false;
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const hud = new SurvivalHud(host, session.hud.root, start);
  start();

  session.onStep = () => run.step();
  session.onInput = () => { if (shown && !session.pause.open) hud.input(session.input); };
  session.onFrame = () => {
    hud.update(run, t.countdown);
    session.seekAliens = run.phase === 'fight' && run.left <= 3;
    if (run.phase === 'over' && run.since > ENDED_AFTER && !shown) { shown = session.held = true; session.input.clearPresses(); hud.end(run); }
  };
  session.start();
  Object.assign(window, { survival: { session, get run() { return run; } } });
} catch (e) {
  console.error(e);
  host.innerHTML = '<section class="title"><h1>Survival</h1><p>The 3D view could not start. Check that hardware acceleration is on in your browser, then reload.</p></section>';
}
