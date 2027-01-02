import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { defaults } from './data';
import { Session } from './game/session';
import { places, training } from './levels/training';
import type { Loadout } from './sim/checkpoint';
import { Training, type Save } from './sim/training';
import { h } from './ui/dom';
import { MissionHud, type Telling } from './ui/missionHud';
import { bestRun, saveRun } from './ui/trainingBest';

const exact = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const host = document.getElementById('app')!;
const asked = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);

// Signs are painted into textures, so the typeface has to be ready first.
await Promise.race([document.fonts.load('600 40px Saira'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

try {
  const session = new Session(host, training, defaults.sandbox.seed), t = session.tuning;
  session.standUp = session.hud.panel = false;
  let run: Training | null = null, shown = false, best = { time: bestRun(), beaten: false };
  let asking = false;
  const loadout: Loadout = { weapon: 'carbine', extra: null };

  const begin = (from: (Loadout & { course?: boolean }) | Save) => {
    const w = session.restart(Number.isFinite(asked) ? asked : Math.floor(Math.random() * 2 ** 31));
    run = new Training(w, session.ai!, from);
    session.view.boards = run.boards;
    session.control.reset(w.player!.yaw);
    hud.briefing.hidden = hud.ended.hidden = true;
    session.hud.root.hidden = false;
    session.held = shown = false;
    (document.activeElement as HTMLElement | null)?.blur();
    restart.hidden = !run.save;
  };

  const telling: Telling<Training> = {
    key: 'saltline.camp-pendleton',
    title: 'Camp Pendleton',
    intro: 'The day before the landings, in the dry hills north of San Diego. You have just been made Team Leader. Learn to move, shoot, take cover and give orders, then run the obstacle course against the clock. It takes about five minutes.',
    places: { course: 'the obstacle course' },
    status: (m) => ({ clock: m.beat === 'course' ? Math.floor(m.clock) : null, note: m.beat === 'course' ? `${m.downed} of ${m.foesAll.length} targets` : null }),
    report: (m) => {
      const r = m.result!, next = [...t.training.ranks].reverse().find((k) => k.within < r.total);
      return {
        heading: r.rank ? `You qualified as ${r.rank}` : 'Course complete',
        text: r.rank ? (next ? `${next.name} takes ${next.within} seconds or less. You are ready for the beach either way.` : 'Nobody here does it faster. You are ready for the beach.') : `${next!.name} takes ${next!.within} seconds or less. Run it again, or head for the beach.`,
        stats: [
          ['Time on the course', exact(r.time)],
          ['Targets hit', `${m.foesAll.length - r.missed} of ${m.foesAll.length}`],
          ...(r.missed ? [['Missed targets', `+${r.missed * t.training.missSeconds} s`] as [string, string]] : []),
          ...(r.friendly ? [['Friendlies hit', `+${r.friendly * t.training.friendlySeconds} s`] as [string, string]] : []),
          ['Final time', exact(r.total)],
          [best.beaten ? 'New best time' : 'Best time', exact(best.time ?? r.total)],
        ],
      };
    },
    lesson: { skip: 'Skip to the obstacle course', onSkip: () => begin({ ...loadout, course: true }), again: 'Run the course again', next: { text: 'Next: High Tide', href: `${import.meta.env.BASE_URL}high-tide/` } },
  };
  const hud = new MissionHud<Training, Save>(host, session.hud.root, t, telling, { start: () => { hud.saves.write(null); begin(loadout); }, resume: begin });
  const restart = h('button', { hidden: true, onclick: () => { if (run?.save) { session.setPaused(false); begin(run.save); } } }, 'Restart the obstacle course');
  session.pause.extra.append(restart, h('button', { onclick: () => hud.showBriefing() }, 'Restart training'));

  // The camp waits behind the briefing.
  session.world.spawnPlayer(places.start.x, places.start.z, places.start.yaw, 'carbine');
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
    // One thing at a time: the full list of controls stays away unless it is asked for.
    session.hud.root.classList.toggle('lesson', !asking);
    hud.update(run, dt);
    session.squadHud.mark(run.phase === 'play' ? run.target : null, run.beat === 'ready' ? 'Start' : 'Here');
    session.notice = MissionHud.hint(run.hint, session.input);
    if (run.phase === 'play' || shown || run.since < t.training.endSeconds) return;
    shown = session.held = true;
    best = saveRun(run.result!.total);
    session.input.clearPresses();
    session.hud.root.hidden = true;
    hud.end(run, 0, t.squad.roles);
  };
  const remind = session.hud.remind.bind(session.hud);
  session.hud.remind = () => { asking = true; remind(); };
  session.start();
  Object.assign(window, { mission: { session, begin, get run() { return run; } } });
} catch (e) {
  console.error(e);
  host.innerHTML = '<section class="title"><h1>Camp Pendleton</h1><p>The 3D view could not start. Check that hardware acceleration is on in your browser, then reload.</p></section>';
}
