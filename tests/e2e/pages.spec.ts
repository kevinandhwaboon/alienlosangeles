import { expect, test, type Page } from '@playwright/test';

/** Collects anything the page complains about. Software rendering prints harmless driver notes. */
const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  return errors;
};
const read = <T>(page: Page, fn: (s: any) => T) => page.evaluate(`(${fn.toString()})(window.sandbox)`) as Promise<T>;
const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { sandbox?: { session: { frames: number } } }).sandbox?.session.frames! > 2, undefined, { timeout: 60_000 });

/** A pretend Xbox pad the test can press. */
const fakePad = (page: Page) => page.addInitScript(() => {
  const pad = { id: 'test', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })) };
  navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null];
  Object.assign(window, { pad, press: (i: number, on: boolean) => { pad.buttons[i] = { pressed: on, value: on ? 1 : 0, touched: on }; } });
});

test('the title page offers the tutorial first, then the missions, and opens the sandbox', async ({ page }) => {
  const errors = watch(page);
  await page.goto('');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Tutorial: Camp Pendleton' })).toBeFocused();
  // Once the course has been run, the first mission comes first.
  await page.evaluate(`localStorage.setItem('saltline.camp-pendleton.best', '52')`);
  await page.reload();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Play High Tide' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Last Stop' })).toBeVisible();
  await page.getByRole('link', { name: 'Sandbox' }).click();
  await expect(page).toHaveURL(/\/alienlosangeles\/sandbox\//);
  await ready(page);
  expect(errors).toEqual([]);
});

test('the sandbox loads the street, survives a refresh, and stays in the draw budget', async ({ page }) => {
  const errors = watch(page);
  await page.goto('sandbox/');
  await ready(page);
  await page.reload();
  await ready(page);
  const s = await read(page, (x) => ({ kinds: x.session.world.units.map((u: { kind: string }) => u.kind), ...x.panel.stats() }));
  expect(s.kinds).toEqual([...Array(4).fill('marine'), 'wader', 'wader', 'wader']);
  expect(s.calls).toBeLessThan(300);
  expect(s.triangles).toBeLessThan(500_000);
  expect(errors).toEqual([]);
});

test('the ground is drawn after what stands on it, so the screen is not shaded twice', async ({ page }) => {
  await page.goto('sandbox/');
  await ready(page);
  const drawn = await page.evaluate(`{
    const v = sandbox.session.view, st = v.stage, order = [];
    st.renderer.setAnimationLoop(null);
    v.level.root.children.forEach((o) => { o.onBeforeRender = () => order.push(o.geometry.type !== 'PlaneGeometry' || !o.rotation.x ? 'solid' : o.material.map ? 'street' : 'beyond'); });
    st.render();
    order.filter((k, i) => k !== order[i - 1]);
  }`);
  expect(drawn).toEqual(['solid', 'street', 'beyond']);
});

test('nothing new has to be prepared for the graphics card once play starts', async ({ page }) => {
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, link = P.linkProgram, w = window as unknown as { built: number };
    w.built = 0;
    P.linkProgram = function (x) { w.built++; return link.call(this, x); };
  });
  await page.goto('survival/?seed=5');
  await page.waitForFunction(() => (window as unknown as { survival?: { session: { frames: number } } }).survival?.session.frames! > 2, undefined, { timeout: 60_000 });
  // Every throwable, a blast, the first wave and a building that fades, stepped by hand.
  const late = await page.evaluate(`{
    const s = survival.session, w = s.world, before = built;
    s.view.stage.renderer.setAnimationLoop(null);
    for (const kind of ['frag', 'smoke', 'flash']) { const u = w.squad[['frag', 'smoke', 'flash'].indexOf(kind)]; u.pouch[kind] = 1; w.throwAt(u, kind, { x: u.x, z: u.z - 8 }); }
    for (let i = 0; i < 90; i++) { for (let k = 0; k < 6; k++) s.step(); s.last = performance.now() - 16; s.seen = s.last; s.frame(performance.now()); }
    ({ built: built - before, aliens: w.units.some((u) => u.kind === 'wader') });
  }`);
  expect(late).toEqual({ built: 0, aliens: true });
});

test('a change of resolution never shows an empty picture', async ({ page }) => {
  await page.goto('sandbox/');
  await ready(page);
  // Right after the change, before the next frame, the street still has to be there. The wiped canvas is see-through.
  const alpha = await page.evaluate(`{
    const st = sandbox.session.view.stage, gl = st.renderer.getContext(), px = new Uint8Array(4);
    st.autoResolution = false;
    st.setResolution(0.8);
    gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    px[3];
  }`);
  expect(alpha).toBe(255);
});

test('mouse and keyboard: walk, and shoot the Wader that shows its back', async ({ page }) => {
  const errors = watch(page);
  await page.goto('sandbox/?preset=range&seed=123');
  await ready(page);
  const z = await read(page, (s) => s.session.world.player.z);
  await page.keyboard.down('KeyW');
  await expect.poll(() => read(page, (s) => s.session.world.player.z)).toBeLessThan(z - 1);
  await page.keyboard.up('KeyW');
  await page.mouse.down();
  await expect.poll(async () => {
    // Keep the pointer on it, as a player would, while the camera moves.
    const at = await read(page, (s) => { const u = s.session.world.units[3]; return u ? s.session.view.project(u.x, 1.2, u.z) : null; });
    if (at) await page.mouse.move(at.x, at.y);
    return read(page, (s) => s.session.world.units[3]?.state);
  }, { timeout: 40_000 }).toBe('dead');
  await page.mouse.up();
  // The brass stays on the ground, and a reload leaves the empty magazine there too.
  expect(await read(page, (s) => s.session.view.litter.counts.shells)).toBeGreaterThan(0);
  await page.evaluate('sandbox.session.world.player.weapon.ammo = 5');
  await page.keyboard.press('KeyR');
  await expect.poll(() => read(page, (s) => s.session.view.litter.counts.magazines), { timeout: 20_000 }).toBeGreaterThan(0);
  // A hit of the player's own shows its mark, which then goes away by itself.
  await page.evaluate(`{ const w = sandbox.session.world, p = w.player; w.emit({ type: 'mark', unit: p.id, x: p.x, z: p.z - 2, zone: 'core', kill: true }); window.marked = false; const look = () => { if (sandbox.session.view.marks.count) window.marked = true; else requestAnimationFrame(look); }; look(); }`);
  await page.waitForFunction('window.marked');
  await expect.poll(() => read(page, (s) => s.session.view.marks.count), { timeout: 20_000 }).toBe(0);
  expect(errors).toEqual([]);
});

test('a Wader takes aim and shoots back', async ({ page }) => {
  const errors = watch(page);
  await page.goto('sandbox/?preset=duel');
  await ready(page);
  await expect.poll(() => read(page, (s) => s.session.world.player.sinceSuppressed < 60 || s.session.world.bolts.length > 0), { timeout: 60_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('gamepad: move, aim, fire, and use the panel without a mouse', async ({ page }) => {
  const errors = watch(page);
  await fakePad(page);
  await page.goto('sandbox/?preset=range');
  await ready(page);
  const hold = (i: number, on: boolean) => page.evaluate(`press(${i}, ${on})`);
  const tap = async (i: number) => {
    const next = async () => { const f = await read(page, (s) => s.session.frames); await expect.poll(() => read(page, (s) => s.session.frames)).toBeGreaterThan(f + 1); };
    await hold(i, true); await next(); await hold(i, false); await next();
  };
  await page.evaluate('pad.axes = [-1, 0, 0, -1]');
  await hold(7, true);
  await expect.poll(() => read(page, (s) => s.session.world.player.weapon.ammo)).toBeLessThan(28);
  // The third round can leave one step before the turn to face up is over.
  await expect.poll(() => read(page, (s) => Math.abs(Math.abs(s.session.world.player.yaw) - Math.PI))).toBeLessThan(0.2);
  const p = await read(page, (s) => ({ x: s.session.world.player.x, device: s.session.input.device }));
  expect(p.x).toBeLessThan(14);
  expect(p.device).toBe('gamepad');
  await hold(7, false);
  await page.evaluate('pad.axes = [0, 0, 0, 0]');

  // The Menu button reaches the frame rate and the panel, for anyone whose View button does not get through.
  await tap(9);
  await tap(13); await tap(0);
  await expect(page.getByRole('button', { name: 'Frame rate: on' })).toBeVisible();
  await expect(page.locator('.frame-rate')).toContainText('fps');
  await page.screenshot({ path: 'test-results/frame-rate.png' });
  await tap(13); await tap(0);
  await expect(page.getByRole('heading', { name: 'Sandbox' })).toBeVisible();
  await tap(1);

  await tap(8);
  await expect(page.getByRole('heading', { name: 'Sandbox' })).toBeVisible();
  const time = await read(page, (s) => s.session.world.time);
  await tap(5);
  await tap(13); await tap(13);
  await tap(0);
  expect(await read(page, (s) => s.session.world.units.length)).toBe(5);
  expect(await read(page, (s) => s.session.world.time)).toBe(time);
  await tap(1);
  await expect(page.getByRole('heading', { name: 'Sandbox' })).toBeHidden();
  expect(await read(page, (s) => s.session.world.player.pouch.frag)).toBe(2);
  expect(errors).toEqual([]);
});

test('gamepad: hold a frag to throw it further, put it away, throw smoke, and crouch', async ({ page }) => {
  const errors = watch(page);
  await fakePad(page);
  await page.goto('sandbox/?preset=range');
  await ready(page);
  const hold = (i: number, on: boolean) => page.evaluate(`press(${i}, ${on})`);
  const state = () => read(page, (s) => { const p = s.session.world.player; return { throwing: p.throwing?.kind ?? null, frags: p.pouch.frag, smokes: p.pouch.smoke, crouched: p.crouched, arc: s.session.view.arc.mesh.visible }; });
  await hold(5, true);
  await expect.poll(async () => await state()).toMatchObject({ throwing: 'frag', frags: 2, arc: true });
  const reach = () => read(page, (s) => { const w = s.session.world, { to } = w.throwTarget(w.player); return Math.hypot(to.x - w.player.x, to.z - w.player.z); });
  const near = await reach();
  await expect.poll(reach).toBeGreaterThan(near + 1);
  await hold(5, false);
  await expect.poll(async () => (await state()).frags).toBe(1);
  await expect.poll(async () => (await state()).throwing).toBe(null);
  expect((await state()).arc).toBe(false);

  // A grenade held when the panel opens is put away, not thrown.
  await hold(5, true);
  await expect.poll(async () => (await state()).throwing).toBe('frag');
  await hold(8, true);
  await expect(page.getByRole('heading', { name: 'Sandbox' })).toBeVisible();
  await hold(8, false); await hold(5, false);
  await expect.poll(() => read(page, (s) => s.session.input.isHeld('frag'))).toBe(false);
  await hold(8, true);
  await expect(page.getByRole('heading', { name: 'Sandbox' })).toBeHidden();
  await hold(8, false);
  await expect.poll(async () => await state()).toMatchObject({ throwing: null, frags: 1 });

  await hold(4, true);
  await expect.poll(async () => (await state()).throwing).toBe('smoke');
  await hold(4, false);
  await expect.poll(() => read(page, (s) => s.session.world.clouds.length), { timeout: 20_000 }).toBe(1);
  expect(await state()).toMatchObject({ frags: 1, smokes: 1 });
  await expect.poll(async () => (await state()).throwing).toBe(null);

  await hold(1, true);
  await expect.poll(async () => (await state()).crouched).toBe(true);
  await hold(1, false);
  await expect.poll(() => read(page, (s) => s.session.input.isHeld('crouch'))).toBe(false);
  await hold(1, true);
  await expect.poll(async () => (await state()).crouched).toBe(false);
  await hold(1, false);
  expect(errors).toEqual([]);
});

test('gamepad: aiming at a crate lights it up, and the order there fills up the whole squad', async ({ page }) => {
  const errors = watch(page);
  await fakePad(page);
  await page.goto('sandbox/?seed=3');
  await ready(page);
  await page.evaluate(`{ const w = sandbox.session.world, c = w.caches[0], p = w.player; for (const u of w.units) if (u.kind === 'wader') w.remove(u);
    p.x = p.px = c.x - 5; p.z = p.pz = c.z; for (const u of w.squad) { u.x = u.px = c.x - 4; u.z = u.pz = c.z + 2; u.weapon.reserve *= 0.7; } }`);
  await page.evaluate('pad.axes[2] = 1');
  await expect(page.getByText('D-pad left: squad resupply')).toBeVisible({ timeout: 15_000 });
  expect(await read(page, (s) => s.session.view.crate.visible)).toBe(true);
  await page.evaluate('press(14, true)');
  await expect.poll(() => read(page, (s) => s.session.world.squad.every((u: any) => u.mate?.crate))).toBe(true);
  await page.evaluate('press(14, false)');
  await page.evaluate('for (let i = 0; i < 60 * 25; i++) sandbox.session.step()');
  expect(await read(page, (s) => s.session.world.squad.map((u: any) => s.session.world.supplies(u).ammo))).toEqual([1, 1, 1]);
  expect(errors).toEqual([]);
});

test('survival: the squad turns up, waves come, orders work, and a lost run can be started again', async ({ page }) => {
  const errors = watch(page);
  await page.goto('survival/?seed=5');
  await page.waitForFunction(() => (window as any).survival?.session.frames > 2, undefined, { timeout: 60_000 });
  const see = <T>(fn: (s: any) => T) => page.evaluate(`(${fn.toString()})(window.survival)`) as Promise<T>;
  expect(await see((s) => s.session.world.squad.length)).toBe(3);
  await page.keyboard.press('Space');
  await expect.poll(() => see((s) => s.session.world.orders.type)).toBe('hold');
  await page.keyboard.press('KeyF');
  await expect.poll(() => see((s) => s.session.world.orders.type)).toBe('follow');

  // Skip ahead, then lose the whole squad.
  await see((s) => { s.run.timer = 0; });
  await expect(page.getByText('Wave 1', { exact: true })).toBeVisible();
  await expect.poll(() => see((s) => s.session.world.units.filter((u: { kind: string }) => u.kind === 'wader').length)).toBeGreaterThan(0);
  await see((s) => { const w = s.session.world; for (const u of w.units) if (u.kind === 'marine') w.hurt(u, 1000); });
  await expect(page.getByRole('heading', { name: 'You reached wave 1' })).toBeVisible({ timeout: 20_000 });
  expect(await see(() => JSON.parse(localStorage.getItem('saltline.survival')!).wave)).toBe(1);
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('heading', { name: 'You reached wave 1' })).toBeHidden();
  expect(await see((s) => [s.run.wave, s.session.world.squad.length, s.session.world.player.state])).toEqual([0, 3, 'active']);
  expect(errors).toEqual([]);
});

const mission = <T>(page: Page, fn: (m: any) => T) => page.evaluate(`(${fn.toString()})(window.mission)`) as Promise<T>;
const missionReady = (page: Page) => page.waitForFunction(() => (window as any).mission?.session.frames > 2, undefined, { timeout: 60_000 });

test('Last Stop: briefing, orders to a specialist on the wheel, checkpoint, defeat, and carry on after a reload', async ({ page }) => {
  const errors = watch(page);
  await fakePad(page);
  await page.goto('last-stop/?seed=5');
  await missionReady(page);
  await page.getByRole('button', { name: 'Service rifle' }).click();
  await page.getByRole('button', { name: 'Start mission' }).click();
  // The Humvee brings them in, and Interact skips the ride.
  await page.waitForFunction('mission.run !== null');
  expect(await mission(page, (m) => [m.run.beat, m.session.world.player.weapon.id, m.session.world.squad.length, m.run.ride?.phase])).toEqual(['dropoff', 'rifle', 3, 'in']);
  await expect(page.locator('.prompt')).toContainText('skip the ride');
  await expect(page.locator('.objective')).toBeHidden();
  await page.keyboard.press('KeyE');
  await expect(page.locator('.objective')).toBeVisible();
  await expect.poll(() => mission(page, (m) => m.session.world.units.some((u: { riding: unknown }) => u.riding))).toBe(false);

  // Hold Y, push the stick up, let go: the first specialist on the wheel gets the order.
  await page.evaluate('press(3, true); pad.axes = [0, -1, 0, -1]');
  await expect.poll(() => mission(page, (m) => m.session.control.wheel.pick)).not.toBe(null);
  const pick = await mission(page, (m) => m.session.control.wheel.pick);
  await page.screenshot({ path: 'test-results/wheel.png' });
  await page.evaluate('press(3, false)');
  await page.evaluate('pad.axes = [0, 0, 0, 0]');
  expect(pick).toBe('gunner');
  await expect(page.locator('.bark:visible').filter({ hasText: /Suppressing!|No shot!/ })).toBeVisible();

  // Skip to the end of the ambush, which is the first checkpoint.
  for (const next of ['store', 'mandown']) {
    await mission(page, (m) => { const w = m.session.world; for (const u of w.units) if (u.kind === 'wader') w.hurt(u, 1e6); });
    await expect.poll(() => mission(page, (m) => m.run.beat)).toBe(next);
  }
  await mission(page, (m) => { const p = m.session.world.player; p.x = p.px = 0; p.z = p.pz = 20; });
  await expect.poll(() => mission(page, (m) => m.session.world.squad.some((u: { state: string }) => u.state === 'down'))).toBe(true);
  await expect.poll(() => mission(page, (m) => {
    const w = m.session.world;
    for (const u of [...w.units]) if (u.kind === 'wader' && u.state === 'active') w.hurt(u, 1e6); else if (u.kind === 'marine' && u.state === 'down') w.heal(u);
    return m.run.save?.at;
  })).toBe('bus');
  await expect(page.getByText('Checkpoint reached')).toBeVisible();

  await mission(page, (m) => { const w = m.session.world; for (const u of [...w.units]) if (u.kind === 'marine') w.hurt(u, 1e6); });
  await expect(page.getByRole('heading', { name: 'Mission failed' })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'test-results/failed.png' });
  await page.getByRole('button', { name: 'Retry from the church' }).click();
  await expect.poll(() => mission(page, (m) => [m.run.phase, m.run.beat, m.session.world.squad.length])).toEqual(['play', 'bus', 3]);

  await page.reload();
  await missionReady(page);
  await page.getByRole('button', { name: 'Continue from the church' }).click();
  expect(await mission(page, (m) => m.run.beat)).toBe('bus');
  expect(errors).toEqual([]);
});

test('Last Stop: the field stays in the draw budget and the helicopter takes everyone out', async ({ page }) => {
  const errors = watch(page);
  await page.goto('last-stop/?seed=5');
  await missionReady(page);
  await page.getByRole('button', { name: 'Start mission' }).click();
  await page.waitForFunction('mission.run !== null');
  // The ride in, held still halfway through the unloading, where the most is on screen at once.
  await page.evaluate(`{ const s = mission.session; s.held = true; for (let i = 0; i < 60 * 30 && !(mission.run.ride.phase === 'unload' && mission.run.ride.time > 1.6); i++) s.step(); }`);
  const rode = await mission(page, (m) => m.session.frames);
  await expect.poll(() => mission(page, (m) => m.session.frames), { timeout: 20_000 }).toBeGreaterThan(rode + 1);
  await page.screenshot({ path: 'test-results/ride.png' });
  const unloading = await mission(page, (m) => { const i = m.session.view.stage.renderer.info.render; return { calls: i.calls, triangles: i.triangles }; });
  expect(unloading.calls).toBeLessThan(300);
  expect(unloading.triangles).toBeLessThan(500_000);
  await mission(page, (m) => {
    const roles = ['corpsman', 'gunner', 'rifleman'];
    m.begin({ at: 'field', extra: null, lost: [], seconds: 300, kills: 12, player: { health: 100, weapon: 'carbine', ammo: 30, reserve: 90, frag: 2, smoke: 2 }, squad: roles.map((role) => ({ role, health: 100, uses: 2 })), civilians: Array(10).fill(60) });
    m.session.held = true;
  });
  // Hold the game still and step it by hand, so a slow machine plays the same mission as a fast one.
  // Everyone is kept on their feet: losing people is covered by the rule tests.
  const ahead = (seconds: number) => page.evaluate(`{
    const s = mission.session, w = s.world;
    for (let i = 0; i < ${seconds} * 60; i++) {
      for (const u of w.units) if (u.kind === 'civilian' || u.kind === 'marine') { if (u.state === 'down') w.heal(u); u.health = u.maxHealth; }
      s.step();
    }
  }`);
  const huey = () => mission(page, (m) => m.run.hueys[0].phase);
  const stand = (x: number, z: number) => page.evaluate(`{ const p = mission.session.world.player; p.x = p.px = ${x}; p.z = p.pz = ${z}; }`);
  const drawn = async () => { const f = await mission(page, (m) => m.session.frames); await expect.poll(() => mission(page, (m) => m.session.frames), { timeout: 20_000 }).toBeGreaterThan(f + 1); };
  await ahead(170);
  expect(await huey()).toBe('in');
  await drawn();
  await page.screenshot({ path: 'test-results/flying.png' });
  const seen = await mission(page, (m) => { const i = m.session.view.stage.renderer.info.render; return { calls: i.calls, triangles: i.triangles }; });
  expect(seen.calls).toBeLessThan(300);
  expect(seen.triangles).toBeLessThan(500_000);
  await ahead(12);
  expect(await huey()).toBe('down');
  await stand(2, -95);
  await ahead(0.1);
  await page.keyboard.press('KeyE');
  await ahead(20);
  expect(await mission(page, (m) => m.run.aboard)).toBe(10);
  // The squad climbs in once the last civilian has sat down. The player goes last.
  await ahead(12);
  expect(await mission(page, (m) => m.run.objective)).toBe('Get aboard');
  await stand(-7, -96.5);
  await ahead(4);
  await drawn();
  await page.screenshot({ path: 'test-results/leaving.png' });
  const full = await mission(page, (m) => { const i = m.session.view.stage.renderer.info.render; return { calls: i.calls, triangles: i.triangles }; });
  expect(full.calls).toBeLessThan(300);
  expect(full.triangles).toBeLessThan(500_000);
  await ahead(4);
  expect(await mission(page, (m) => m.run.phase)).toBe('won');
  await expect(page.getByRole('heading', { name: 'Everyone made it out' })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'test-results/won.png' });
  expect(errors).toEqual([]);
});

for (const preset of ['bounding', 'escort', 'stress']) test(`the ${preset} preset runs clean`, async ({ page }) => {
  const errors = watch(page);
  await page.goto(`sandbox/?preset=${preset}&seed=3`);
  await ready(page);
  await page.evaluate('for (let i = 0; i < 300; i++) sandbox.session.step()');
  const frames = await read(page, (s) => s.session.frames);
  await expect.poll(() => read(page, (s) => s.session.frames)).toBeGreaterThan(frames + 1);
  const s = await read(page, (x) => x.panel.stats());
  if (preset !== 'stress') { expect(s.calls).toBeLessThan(300); expect(s.triangles).toBeLessThan(500_000); }
  else console.log('stress', s.calls, s.triangles);
  await page.screenshot({ path: `test-results/${preset}.png` });
  expect(errors).toEqual([]);
});

test('guns play their recordings after the first press', async ({ page }) => {
  const errors = watch(page);
  await page.goto('sandbox/');
  await ready(page);
  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => (window as any).sandbox.session.sound.guns.clips.size === 28);
  const played = await read(page, (x) => Object.keys(x.session.tuning.weapons).map((id) => x.session.sound.guns.shot(id, 1, { mine: false, dx: 9, dz: 4 })));
  expect(played).toEqual(Array(6).fill(true));
  expect(errors).toEqual([]);
});

/** A checkpoint partway through High Tide, as the browser keeps it. */
const tideSave = (at: string) => JSON.stringify({ at, extra: null, lost: [], seconds: 300, kills: 12, player: { health: 100, weapon: 'carbine', ammo: 30, reserve: 90, frag: 2, smoke: 2 }, squad: ['corpsman', 'gunner', 'rifleman'].map((role) => ({ role, health: 100, uses: 2 })) });

test('High Tide: briefing, the drive in, a checkpoint, and up the ramp to the next place', async ({ page }) => {
  const errors = watch(page);
  await page.goto('high-tide/?seed=5');
  await missionReady(page);
  await page.getByRole('button', { name: 'Start mission' }).click();
  await page.waitForFunction('mission.run !== null');
  expect(await mission(page, (m) => [m.run.beat, m.run.ground, m.session.world.units.filter((u: { ally: boolean }) => u.ally).length])).toEqual(['drive', 'beach', 4]);
  await page.keyboard.press('KeyE');
  await expect.poll(() => mission(page, (m) => m.run.beat), { timeout: 20_000 }).toBe('pods');
  await expect(page.locator('.objective')).toBeVisible();

  // Carry on from the retreat after a reload, and walk up the ramp.
  await page.evaluate(`localStorage.setItem('saltline.high-tide', ${JSON.stringify(tideSave('retreat'))})`);
  await page.reload();
  await missionReady(page);
  await page.getByRole('button', { name: 'Continue from the retreat' }).click();
  await expect.poll(() => mission(page, (m) => m.run.beat)).toBe('retreat');
  await expect.poll(() => mission(page, (m) => {
    const w = m.session.world, to = m.run.target, p = w.player;
    if (to && !m.run.next && m.run.ground === 'beach') for (const u of [p, ...w.squad]) { u.x = u.px = to.x; u.z = u.pz = to.z; }
    return m.run.ground;
  }), { timeout: 30_000 }).toBe('colorado');
  await expect(page.getByRole('heading', { name: 'Colorado Avenue' })).toBeVisible();
  await page.screenshot({ path: 'test-results/travel.png' });
  await expect(page.locator('.travel')).toBeHidden({ timeout: 20_000 });
  expect(await mission(page, (m) => [m.run.beat, m.session.held, m.session.world.squad.length, JSON.parse(localStorage.getItem('saltline.high-tide')!).at])).toEqual(['street', false, 3, 'street']);
  expect(errors).toEqual([]);
});

test('High Tide: every place stays in the draw budget and has all it needs before play', async ({ page }) => {
  test.slow();
  const errors = watch(page);
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, link = P.linkProgram, w = window as unknown as { built: number };
    w.built = 0;
    P.linkProgram = function (x) { w.built++; return link.call(this, x); };
  });
  await page.goto('high-tide/?seed=5');
  await missionReady(page);
  await page.waitForFunction('mission.session.view.humvee.gate');
  // Every place played by hand for a while, nobody dying, with a picture now and then.
  const play = (at: string, seconds: number) => page.evaluate(`{
    const s = mission.session, { info } = s.view.stage.renderer, worst = { calls: 0, triangles: 0 };
    s.view.stage.renderer.setAnimationLoop(null);
    mission.begin(${tideSave(at)}); s.held = true;
    const before = built;
    for (let i = 0; i < 60 * ${seconds}; i++) {
      for (const u of s.world.units) if (u.kind === 'marine') { if (u.state === 'down') s.world.heal(u); else if (u.state === 'active') u.health = u.maxHealth; }
      s.step();
      if (i % 240) continue;
      s.seen = s.last = performance.now() - 16; s.frame(performance.now());
      worst.calls = Math.max(worst.calls, info.render.calls); worst.triangles = Math.max(worst.triangles, info.render.triangles);
    }
    ({ ...worst, built: built - before });
  }`) as Promise<{ calls: number; triangles: number; built: number }>;
  for (const [at, seconds] of [['hold', 130], ['retreat', 8], ['street', 30], ['station', 20], ['bergamot', 40], ['culver', 40], ['usc', 30]] as const) {
    const r = await play(at, seconds);
    expect(r.calls, at).toBeLessThan(300);
    expect(r.triangles, at).toBeLessThan(500_000);
    expect(r.built, at).toBe(0);
  }
  expect(errors).toEqual([]);
});

/** A checkpoint partway through Extra Innings, as the browser keeps it. */
const inningsSave = (at: string) => JSON.stringify({ at, extra: null, lost: [], seconds: 300, kills: 12, player: { health: 100, weapon: 'carbine', ammo: 30, reserve: 150, frag: 2, smoke: 0, flash: 4 }, squad: ['breacher', 'rifleman', 'corpsman'].map((role) => ({ role, health: 100, uses: 3 })) });

test('Extra Innings: briefing, the drive in, and a door picked, set and opened with the gamepad', async ({ page }) => {
  const errors = watch(page);
  await fakePad(page);
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, link = P.linkProgram, w = window as unknown as { built: number };
    w.built = 0;
    P.linkProgram = function (x) { w.built++; return link.call(this, x); };
  });
  await page.goto('extra-innings/?seed=5');
  await missionReady(page);
  await page.getByRole('button', { name: 'Start mission' }).click();
  await page.waitForFunction('mission.run !== null');
  expect(await mission(page, (m) => [m.run.beat, m.session.world.squad.map((u: { role: string }) => u.role)])).toEqual(['lot', ['breacher', 'rifleman', 'corpsman']]);
  await page.keyboard.press('KeyE');
  await expect(page.locator('.objective')).toBeVisible({ timeout: 20_000 });

  await page.evaluate(`localStorage.setItem('saltline.extra-innings', ${JSON.stringify(inningsSave('concourse'))})`);
  await page.reload();
  await missionReady(page);
  await page.getByRole('button', { name: /^Continue from/ }).click();
  await page.waitForFunction('mission.run !== null');
  // The concourse is won, and the squad stands at the first door.
  await page.evaluate(`{
    window.before = built;
    const s = mission.session, w = s.world; s.held = true;
    const at = [w.player, ...w.squad]; at.forEach((u, i) => { u.x = u.px = -13 + (i % 2); u.z = u.pz = 68.6 + (i >> 1); });
    for (let i = 0; i < 60 * 60 && mission.run.beat !== 'office'; i++) { for (const u of [...w.units]) if (u.kind === 'wader' && u.state === 'active') w.hurt(u, 1e6); s.step(); }
    w.cheats.noDamage = true;
    s.held = false;
    pad.axes = [0, 0, 0, -1];
  }`);
  await expect(page.locator('.breach')).toContainText('How do we go in?', { timeout: 20_000 });
  await page.evaluate('press(14, true)');
  await expect.poll(() => mission(page, (m) => m.session.world.breach?.way)).toBe('charge');
  await page.evaluate('press(14, false)');
  await page.evaluate(`{ const s = mission.session; for (let i = 0; i < 60 * 20 && s.world.breach.phase !== 'ready'; i++) s.step(); }`);
  await expect(page.locator('.breach .state')).toHaveText('A: go');
  expect(await mission(page, (m) => m.session.world.units.some((u: { kind: string; state: string }) => u.kind === 'wader' && u.state === 'active'))).toBe(false);
  await page.evaluate('press(0, true)');
  await expect.poll(() => mission(page, (m) => m.session.world.doors[0].open), { timeout: 30_000 }).toBe(true);
  await page.evaluate('press(0, false)');
  const f = await mission(page, (m) => m.session.frames);
  await expect.poll(() => mission(page, (m) => m.session.frames), { timeout: 20_000 }).toBeGreaterThan(f + 3);
  const seen = await mission(page, (m) => { const i = m.session.view.stage.renderer.info.render; return { calls: i.calls, triangles: i.triangles, aliens: m.session.world.units.filter((u: { kind: string; state: string }) => u.kind === 'wader' && u.state === 'active').length }; });
  expect(seen.aliens).toBeGreaterThan(2);
  expect(seen.calls).toBeLessThan(300);
  expect(seen.triangles).toBeLessThan(500_000);
  expect(await page.evaluate('built - before')).toBe(0);
  expect(errors).toEqual([]);
});

test('Extra Innings: the beacon goes up and the helicopter takes everyone home', async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript((save) => localStorage.setItem('saltline.extra-innings', save), inningsSave('field'));
  await page.goto('extra-innings/?seed=5');
  await missionReady(page);
  await page.getByRole('button', { name: /^Continue from/ }).click();
  await page.waitForFunction('mission.run !== null');
  // Held still and stepped by hand, with everyone kept on their feet and the aliens put down.
  await page.evaluate(`{
    const s = mission.session, w = s.world, m = mission.run; s.held = true; w.cheats.noDamage = true;
    window.ahead = (seconds, done = () => false) => { for (let i = 0; i < seconds * 60 && !done(); i++) { for (const u of [...w.units]) if (u.kind === 'wader' && u.state === 'active') w.hurt(u, 1e6); s.step(); } };
    window.stand = (x, z) => { const p = w.player; p.x = p.px = x; p.z = p.pz = z; };
    stand(18.6, -8.2); ahead(20, () => m.beat === 'field');
    w.site.done = 0.999; stand(w.site.x, w.site.z + 1.7);
  }`);
  await page.keyboard.down('KeyE');
  await page.evaluate('mission.session.held = false');
  await page.waitForFunction('mission.run.fuse !== null', undefined, { timeout: 20_000 });
  await page.keyboard.up('KeyE');
  await page.evaluate(`{ mission.session.held = true; stand(0, -37); ahead(12, () => mission.run.beat === 'hold'); stand(0, -55); ahead(80, () => mission.run.hueys[0].phase === 'down'); }`);
  expect(await mission(page, (m) => [m.session.world.site.blown, m.run.hueys[0].phase])).toEqual([true, 'down']);
  const f = await mission(page, (m) => m.session.frames);
  await expect.poll(() => mission(page, (m) => m.session.frames), { timeout: 20_000 }).toBeGreaterThan(f + 1);
  const seen = await mission(page, (m) => { const i = m.session.view.stage.renderer.info.render; return { calls: i.calls, triangles: i.triangles }; });
  expect(seen.calls).toBeLessThan(300);
  expect(seen.triangles).toBeLessThan(500_000);
  await page.evaluate(`ahead(20, () => mission.run.objective === 'Get aboard'); stand(-1, -58.4); ahead(12, () => mission.run.phase === 'won')`);
  expect(await mission(page, (m) => m.run.phase)).toBe('won');
  await page.evaluate('mission.session.held = false');
  await expect(page.getByRole('heading', { name: 'Ball game' })).toBeVisible({ timeout: 40_000 });
  expect(errors).toEqual([]);
});

test('Camp Pendleton: lessons with the gamepad, the course, the result, and another run', async ({ page }) => {
  const errors = watch(page);
  await fakePad(page);
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, link = P.linkProgram, w = window as unknown as { built: number };
    w.built = 0;
    P.linkProgram = function (x) { w.built++; return link.call(this, x); };
  });
  await page.goto('camp-pendleton/?seed=5');
  await missionReady(page);
  await page.evaluate('window.before = built');
  await page.getByRole('button', { name: 'Start training' }).click();
  await expect(page.locator('.objective')).toContainText('Walk to mark 1');
  await page.evaluate('pad.axes = [-1, -0.6, 0, 0]');
  await expect(page.locator('.prompt')).toHaveText('Left stick: move');
  await expect.poll(() => mission(page, (m) => m.session.world.player.x), { timeout: 30_000 }).toBeLessThan(-0.5);
  await page.evaluate('pad.axes = [0, 0, 0, 0]');
  // Put on the firing line, then aim and fire with the pad. Boards take one hit.
  await page.evaluate(`{ const p = mission.session.world.player; p.x = p.px = 10; p.z = p.pz = 58; mission.run.enter('shoot'); pad.axes = [0, 0, 0, -1]; press(7, true); }`);
  await expect.poll(() => mission(page, (m) => m.run.boards.filter((b: { hit: boolean }) => b.hit).length), { timeout: 40_000 }).toBeGreaterThan(0);
  await page.evaluate('press(7, false); pad.axes = [0, 0, 0, 0];');
  // The order button sends the squad.
  await page.evaluate(`{ const p = mission.session.world.player; p.x = p.px = 5; p.z = p.pz = 30; mission.run.enter('hold'); pad.axes = [0, 0, 0, -1]; }`);
  await expect(page.locator('.prompt')).toHaveText('Aim at mark 6. D-pad up: hold there');
  await page.evaluate('press(12, true)');
  await expect.poll(() => mission(page, (m) => m.session.world.orders.type), { timeout: 20_000 }).toBe('hold');
  await page.evaluate('press(12, false); pad.axes = [0, 0, 0, 0];');

  // On the course, with boards up, it stays in budget. Nothing had to be prepared on the way.
  await page.evaluate(`{ const s = mission.session, w = s.world, p = w.player; s.held = true; mission.run.enter('ready'); s.step(); p.x = p.px = 0; p.z = p.pz = 4.02; p.vz = -4; s.held = false; pad.axes = [0, -1, 0, -1]; }`);
  await expect.poll(() => mission(page, (m) => m.run.beat), { timeout: 20_000 }).toBe('course');
  await page.evaluate('pad.axes = [0, 0, 0, 0]');
  await page.evaluate(`{ const p = mission.session.world.player; p.x = p.px = -2; p.z = p.pz = -18; }`);
  const f = await mission(page, (m) => m.session.frames);
  await expect.poll(() => mission(page, (m) => m.session.frames), { timeout: 20_000 }).toBeGreaterThan(f + 3);
  const seen = await mission(page, (m) => { const i = m.session.view.stage.renderer.info.render; return { calls: i.calls, triangles: i.triangles }; });
  expect(seen.calls).toBeLessThan(300);
  expect(seen.triangles).toBeLessThan(500_000);
  expect(await page.evaluate('built - before')).toBe(0);
  await page.evaluate(`{ const p = mission.session.world.player; p.x = p.px = 0; p.z = p.pz = -75; }`);
  await expect(page.getByText('Final time')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('link', { name: 'Next: High Tide' })).toBeVisible();
  await page.getByRole('button', { name: 'Run the course again' }).click();
  await expect.poll(() => mission(page, (m) => [m.run.beat, m.run.phase, m.run.clock])).toEqual(['ready', 'play', 0]);
  expect(errors).toEqual([]);
});
