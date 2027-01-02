import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { SquadAI } from './ai/squad';
import { defaults } from './data';
import { Session } from './game/session';
import { grounds } from './levels/highTide';
import type { Loadout } from './sim/checkpoint';
import { groundOf, HighTide, type Save } from './sim/highTide';
import { h } from './ui/dom';
import { MissionHud, type Telling } from './ui/missionHud';
import { TravelCard } from './ui/travelCard';

const telling: Telling<HighTide> = {
  key: 'saltline.high-tide',
  title: 'High Tide',
  intro: 'The day before the evacuation. Three objects from orbit have come down on the sand at Santa Monica. Bravo, a second fire team, is already dug in below the pier. You are the Team Leader of Alpha. Drive down to the beach, find out what landed, and be ready to hold.',
  places: { hold: 'the sandbags', retreat: 'the retreat', street: 'Colorado Avenue', station: 'Downtown Santa Monica', bergamot: '26th Street/Bergamot', culver: 'Culver City', usc: 'Expo Park/SCU' },
  status: (m) => ({ clock: m.hold, note: m.note || null }),
  report: (m) => ({
    heading: m.phase === 'won' ? 'The end of the line' : 'Mission failed',
    text: m.phase !== 'won' ? 'You went down and there was no corpsman to reach you.'
      : m.lost.length ? 'The beach is gone, and so is Bravo. You made it to the base at Expo Park.' : 'The beach is gone, and so is Bravo. Your whole fire team made it to the base at Expo Park.',
    stats: [],
  }),
};

const host = document.getElementById('app')!;
const asked = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);

// Signs are painted into textures, so the typeface has to be ready first.
await Promise.race([document.fonts.load('600 40px Saira'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

try {
  const session = new Session(host, grounds.beach, defaults.sandbox.seed, true), t = session.tuning, card = new TravelCard(host);
  session.standUp = session.hud.panel = false;
  let run: HighTide | null = null, shown = false, tries = 0, wasRiding = false, entered = false;

  const begin = (from: Loadout | Save) => {
    const level = grounds[groundOf(from)], w = session.enter(level, Number.isFinite(asked) ? asked : Math.floor(Math.random() * 2 ** 31));
    run = new HighTide(w, {
      horde: session.ai!, walker: session.civilians!,
      lead: (team) => { new SquadAI(w, level.half, { nav: session.squadAi!.nav, ...team }); },
    }, from);
    session.view.tide = run;
    session.view.humvee.park(run.parked);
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
  const humvee = session.view.humvee.load().then(() => true, (e) => { console.warn('The Humvee could not be loaded', e); return false; });
  void humvee.then(() => session.view.warm());
  const drive = async (l: Loadout) => {
    const ready = await Promise.race([humvee, new Promise<boolean>((r) => setTimeout(() => r(false), 4000))]);
    begin({ ...l, onFoot: !ready });
  };
  const retry = (s: Save) => { tries++; card.hide(); begin(s); };
  const hud = new MissionHud<HighTide, Save>(host, session.hud.root, t, telling, { start: (l) => { tries = 0; hud.saves.write(null); void drive(l); }, resume: retry });
  const restart = h('button', { hidden: true, onclick: () => { if (run?.save) { session.setPaused(false); retry(run.save); } } }, 'Restart from checkpoint');
  session.pause.extra.append(restart, h('button', { onclick: () => hud.showBriefing() }, 'Restart mission'));

  // The pier waits behind the briefing.
  session.view.tide = { mortars: [], breakwater: null, train: null, lit: false, power: 0, root: null, jammed: false, shot: { ...t.hightide.opening.from, distance: t.hightide.opening.distance, pitchDeg: t.hightide.opening.fromPitchDeg, haze: t.hightide.opening.haze } };
  const { playerSpawn } = grounds.beach;
  session.world.spawnPlayer(playerSpawn.x, playerSpawn.z, playerSpawn.yaw, 'carbine');
  session.world.spawnSquad(playerSpawn, playerSpawn.yaw);
  session.held = true;
  session.hud.root.hidden = true;

  /** From one place to the next, behind the card. */
  const travel = (dt: number): void => {
    if (!run) return;
    const c = t.hightide.card;
    if (run.next && card.root.hidden) { card.show(run.ground, groundOf(run.next)); entered = false; }
    if (card.root.hidden) return;
    const from = run.next, short = run.ground === 'beach' || (entered && run.ground === 'colorado'), up = short ? c.short : c.seconds;
    // Loading the next place is one long frame. It must not count as time the card was up.
    card.shown += Math.min(dt, 0.05);
    if (from && card.shown > c.cover) { begin(from); entered = true; session.held = true; return; }
    if (!entered || card.shown < up) return;
    if (card.shown < up + c.clear) { session.held = false; card.clear(); } else card.hide();
  };

  session.onStep = () => run?.step();
  session.onInput = () => { if ((!hud.briefing.hidden || shown) && !session.pause.open) hud.input(session.input); };
  session.onEvent = (e) => {
    hud.event(e);
    if (e.type === 'checkpoint' && run?.save) { hud.saves.write(run.save); restart.hidden = false; }
  };
  session.onFrame = (dt) => {
    if (!run) return;
    travel(dt);
    session.ride = session.view.ride = run.ride;
    session.train = run.train;
    session.watching = run.watching;
    const riding = session.world.player?.riding != null || run.watching;
    if (session.hud.root.classList.toggle('riding', riding) !== wasRiding) { wasRiding = riding; if (!riding && run.phase === 'play') session.hud.remind(); }
    hud.update(run, dt);
    session.squadHud.mark(run.phase === 'play' ? run.target : null, 'Objective');
    session.seekAliens = run.phase === 'play' && run.seek;
    session.notice = MissionHud.hint(run.hint, session.input);
    if (run.phase === 'play' || shown || run.since < (run.phase === 'won' ? t.hightide.wonSeconds : t.hightide.endSeconds)) return;
    shown = session.held = true;
    if (run.phase === 'won') hud.saves.write(null);
    session.input.clearPresses();
    session.hud.root.hidden = true;
    hud.end(run, tries, t.squad.roles);
  };
  session.start();
  Object.assign(window, { mission: { session, begin, card, get run() { return run; } } });
} catch (e) {
  console.error(e);
  host.innerHTML = '<section class="title"><h1>High Tide</h1><p>The 3D view could not start. Check that hardware acceleration is on in your browser, then reload.</p></section>';
}
