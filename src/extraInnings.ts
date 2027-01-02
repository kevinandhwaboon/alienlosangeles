import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { defaults } from './data';
import { Session } from './game/session';
import { extraInnings, places } from './levels/extraInnings';
import type { Loadout } from './sim/checkpoint';
import { ExtraInnings, type Save } from './sim/extraInnings';
import type { MateRole } from './sim/types';
import { h } from './ui/dom';
import { MissionHud, type Telling } from './ui/missionHud';

const telling: Telling<ExtraInnings> = {
  key: 'saltline.extra-innings',
  title: 'Extra Innings',
  intro: 'Early evening in the hills above downtown. Avoiders Stadium went quiet in the third inning. The thing that gives the others their orders has shut itself in the visitors\' locker room. You are the Team Leader. Your breacher opens the doors, and you time the flashbang. Nobody can tell you what is behind them.',
  places: { concourse: 'the gates', hall: 'the trophy hall', tunnel: 'the service tunnel', field: 'the dugout' },
  status: (m) => ({
    clock: m.fuse ?? (m.hold !== null && m.hueys[0]!.phase !== 'down' ? m.hold : null),
    note: m.beat === 'office' || m.beat === 'cage' || m.beat === 'locker' ? `Breach ${{ office: 1, cage: 2, locker: 3 }[m.beat]} of 3` : null,
    boss: m.commander?.state === 'active' && !m.commander.brain?.asleep ? m.commander.health / m.commander.maxHealth : null,
  }),
  report: (m) => ({
    heading: m.phase === 'won' ? 'Ball game' : 'Mission failed',
    text: m.phase === 'won' ? (m.lost.length ? 'The commander is dead, the beacon is scrap and the field is empty.' : 'The commander is dead, the beacon is scrap, and your whole squad is on the helicopter.') : 'You went down and there was no corpsman to reach you.',
    stats: [['Doors breached', `${m.breached} of 3`]],
  }),
};

const host = document.getElementById('app')!;
const asked = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);

// Signs are painted into textures, so the typeface has to be ready first.
await Promise.race([document.fonts.load('600 40px Saira'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

try {
  const session = new Session(host, extraInnings, defaults.sandbox.seed), t = session.tuning;
  session.standUp = session.hud.panel = false;
  let run: ExtraInnings | null = null, shown = false, tries = 0, wasRiding = false;

  const begin = (from: Loadout | Save) => {
    const w = session.restart(Number.isFinite(asked) ? asked : Math.floor(Math.random() * 2 ** 31));
    run = new ExtraInnings(w, session.ai!, from);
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
  // Once both are here, everything is made ready for the graphics card, while the briefing still covers it.
  void Promise.all([humvee, helicopters]).then(() => session.view.warm());
  const drive = async (l: Loadout) => {
    const ready = await Promise.race([humvee, new Promise<boolean>((r) => setTimeout(() => r(false), 4000))]);
    begin({ ...l, onFoot: !ready });
  };
  const retry = (s: Save) => { tries++; begin(s); };
  const hud = new MissionHud<ExtraInnings, Save>(host, session.hud.root, t, telling, { start: (l) => { tries = 0; hud.saves.write(null); void drive(l); }, resume: retry });
  const restart = h('button', { hidden: true, onclick: () => { if (run?.save) { session.setPaused(false); retry(run.save); } } }, 'Restart from checkpoint');
  session.pause.extra.append(restart, h('button', { onclick: () => hud.showBriefing() }, 'Restart mission'));

  // The car park waits behind the briefing, with the squad this mission brings.
  session.world.roster = [...t.extrainnings.roster] as MateRole[];
  session.world.spawnPlayer(extraInnings.playerSpawn.x, extraInnings.playerSpawn.z, extraInnings.playerSpawn.yaw, 'carbine');
  for (const plan of extraInnings.doors!) session.world.addDoor(plan);
  session.world.spawnSquad(extraInnings.playerSpawn, extraInnings.playerSpawn.yaw);
  session.held = true;
  session.hud.root.hidden = true;

  session.onStep = () => run?.step();
  session.onInput = () => { if ((!hud.briefing.hidden || shown) && !session.pause.open) hud.input(session.input); };
  session.onEvent = (e) => {
    hud.event(e);
    if (e.type === 'checkpoint' && run?.save) { hud.saves.write(run.save); restart.hidden = false; }
  };
  session.onFrame = (dt) => {
    if (!run) return;
    session.ride = session.view.ride = run.ride;
    session.view.signals = run.signals; session.view.glance = run.glance;
    const riding = session.world.player?.riding != null;
    if (session.hud.root.classList.toggle('riding', riding) !== wasRiding) { wasRiding = riding; if (!riding && run.phase === 'play') session.hud.remind(); }
    hud.update(run, dt);
    session.squadHud.mark(run.phase === 'play' ? run.target : null, run.target === places.landing ? 'Landing spot' : run.commander?.state === 'active' && run.target === run.commander ? 'Commander' : 'Objective');
    session.seekAliens = run.phase === 'play' && run.beat !== 'hold';
    session.notice = MissionHud.hint(run.hint, session.input);
    if (run.phase === 'play' || shown || run.since < (run.phase === 'won' ? t.mission.huey.out.seconds : t.mission.endSeconds)) return;
    shown = session.held = true;
    if (run.phase === 'won') hud.saves.write(null);
    session.input.clearPresses();
    session.hud.root.hidden = true;
    hud.end(run, tries, t.squad.roles);
  };
  session.start();
  Object.assign(window, { mission: { session, begin, get run() { return run; } } });
} catch (e) {
  console.error(e);
  host.innerHTML = '<section class="title"><h1>Extra Innings</h1><p>The 3D view could not start. Check that hardware acceleration is on in your browser, then reload.</p></section>';
}
