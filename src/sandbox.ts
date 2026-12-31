import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';
import './ui/game.css';
import { defaults } from './data';
import { Overlays } from './debug/overlays';
import { Panel } from './debug/panel';
import { ESCORT, findPreset, PRESETS } from './debug/presets';
import { Session } from './game/session';
import { arena } from './levels/arena';

const host = document.getElementById('app')!;
const query = new URLSearchParams(location.search);
const asked = query.get('preset'), preset = findPreset(asked);
const seed = Number.parseInt(query.get('seed') ?? '', 10);

// The range marks are painted into a texture, so the typeface has to be ready first.
await Promise.race([document.fonts.load('600 40px Saira'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

try {
  const session = new Session(host, arena, defaults.sandbox.seed);
  const overlays = new Overlays(session);
  const panel = new Panel(session, overlays, preset ?? PRESETS[0]!, Number.isFinite(seed) ? seed : defaults.sandbox.seed);
  panel.load(preset ?? PRESETS[0]!);
  if (asked && !preset) session.notice = `There is no "${asked}" preset yet, so this is the street`;
  session.onInput = () => panel.input();
  session.onStep = () => {
    const w = session.world, civ = session.civilians!;
    if (w.called && w.units.some((u) => u.kind === 'civilian')) civ.send(w, civ.post?.x === ESCORT[0].x ? ESCORT[1] : ESCORT[0]);
  };
  session.onEvent = (e) => { overlays.event(e); if (e.type === 'pinned') session.notice = null; if (e.type === 'death' && !session.world.units.some((u) => u.kind === 'wader' && u.state === 'active')) session.notice = 'Street clear. Open the sandbox panel for more'; };
  session.onFrame = (dt) => { overlays.update(dt); panel.frame(dt); };
  session.start();
  Object.assign(window, { sandbox: { session, panel, overlays } });
} catch (e) {
  console.error(e);
  host.innerHTML = '<section class="title"><h1>Sandbox</h1><p>The 3D view could not start. Check that hardware acceleration is on in your browser, then reload.</p></section>';
}
