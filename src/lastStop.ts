import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { defaults } from './data';
import { Session } from './game/session';
import { lastStop, places } from './levels/lastStop';
import { LastStop, type Loadout, type Save } from './sim/lastStop';
import { h } from './ui/dom';
import { MissionHud, writeSave } from './ui/missionHud';

const host = document.getElementById('app')!;
const asked = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);

// Signs are painted into textures, so the typeface has to be ready first.
await Promise.race([document.fonts.load('600 40px Saira'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

try {
  const session = new Session(host, lastStop, defaults.sandbox.seed), t = session.tuning;
  session.standUp = session.hud.panel = false;
  let run: LastStop | null = null, shown = false, tries = 0, wasRiding = false;

  const begin = (from: Loadout | Save) => {
    const w = session.restart(Number.isFinite(asked) ? asked : Math.floor(Math.random() * 2 ** 31));
    run = new LastStop(w, session.ai!, session.civilians!, from);
    session.hueys = session.view.hueys = run.hueys;
    session.view.farewell = places.farewell;
    session.ride = session.view.ride = run.ride;
    session.control.reset(w.player!.yaw);
    session.squadHud.mourn(run.lost, w);
    hud.briefing.hidden = hud.ended.hidden = true;
    session.hud.root.hidden = false;
    session.held = shown = false;
    session.hud.remind();
    (document.activeElement as HTMLElement | null)?.blur();
    restart.hidden = !run.save;
  };
  // The drive in needs the vehicle. If it cannot be fetched, the mission starts on foot.
  const helicopters = session.view.loadHelicopters().catch((e) => console.warn('The helicopters could not be loaded', e));
  const humvee = session.view.humvee.load().then(() => true, (e) => { console.warn('The Humvee could not be loaded', e); return false; });
  // Once both are here, everything is made ready for the graphics card, while the briefing still covers the street.
  void Promise.all([humvee, helicopters]).then(() => session.view.warm());
  const drive = async (l: Loadout) => {
    const ready = await Promise.race([humvee, new Promise<boolean>((r) => setTimeout(() => r(false), 4000))]);
    begin({ ...l, onFoot: !ready });
  };
  const retry = (s: Save) => { tries++; begin(s); };
  const hud = new MissionHud(host, session.hud.root, t, { start: (l) => { tries = 0; writeSave(null); void drive(l); }, resume: retry });
  const restart = h('button', { hidden: true, onclick: () => { if (run?.save) { session.setPaused(false); retry(run.save); } } }, 'Restart from checkpoint');
  session.pause.extra.append(restart, h('button', { onclick: () => hud.showBriefing() }, 'Restart mission'));

  // The street waits behind the briefing.
  session.world.spawnPlayer(lastStop.playerSpawn.x, lastStop.playerSpawn.z, lastStop.playerSpawn.yaw, 'carbine');
  session.world.spawnSquad(lastStop.playerSpawn, lastStop.playerSpawn.yaw);
  session.held = true;
  session.hud.root.hidden = true;

  session.onStep = () => run?.step();
  session.onInput = () => { if ((!hud.briefing.hidden || shown) && !session.pause.open) hud.input(session.input); };
  session.onEvent = (e) => {
    hud.event(e);
    if (e.type === 'checkpoint' && run?.save) { writeSave(run.save); restart.hidden = false; }
  };
  session.onFrame = (dt) => {
    if (!run) return;
    session.ride = session.view.ride = run.ride;
    session.view.signals = run.signals; session.view.glance = run.glance;
    const riding = session.world.player?.riding != null;
    if (session.hud.root.classList.toggle('riding', riding) !== wasRiding) { wasRiding = riding; if (!riding && run.phase === 'play') session.hud.remind(); }
    hud.update(run, dt);
    session.squadHud.mark(run.phase === 'play' ? run.target : null, run.beat === 'field' && run.target === places.landing ? 'Landing spot' : run.canCall ? 'Safe point' : 'Objective');
    session.seekAliens = run.phase === 'play' && run.beat !== 'field';
    session.notice = MissionHud.hint(run.canCall ? run.callPrompt : run.hint, session.input);
    if (run.phase === 'play' || shown || run.since < (run.phase === 'won' ? t.mission.huey.out.seconds : t.mission.endSeconds)) return;
    shown = session.held = true;
    if (run.phase === 'won') writeSave(null);
    session.input.clearPresses();
    session.hud.root.hidden = true;
    hud.end(run, tries, t.squad.roles);
  };
  session.start();
  Object.assign(window, { mission: { session, begin, get run() { return run; } } });
} catch (e) {
  console.error(e);
  host.innerHTML = '<section class="title"><h1>Last Stop</h1><p>The 3D view could not start. Check that hardware acceleration is on in your browser, then reload.</p></section>';
}
