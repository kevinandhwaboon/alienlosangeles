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

test('the title page opens the sandbox', async ({ page }) => {
  const errors = watch(page);
  await page.goto('');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Play survival' })).toBeFocused();
  await page.getByRole('link', { name: 'Open the sandbox' }).click();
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
  expect(s.kinds).toEqual([...Array(6).fill('marine'), 'wader', 'wader', 'wader']);
  expect(s.calls).toBeLessThan(300);
  expect(s.triangles).toBeLessThan(500_000);
  expect(errors).toEqual([]);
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
  const p = await read(page, (s) => ({ x: s.session.world.player.x, yaw: s.session.world.player.yaw, device: s.session.input.device }));
  expect(p.x).toBeLessThan(14);
  expect(Math.abs(Math.abs(p.yaw) - Math.PI)).toBeLessThan(0.2);
  expect(p.device).toBe('gamepad');
  await hold(7, false);
  await page.evaluate('pad.axes = [0, 0, 0, 0]');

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

test('survival: the squad turns up, waves come, orders work, and a lost run can be started again', async ({ page }) => {
  const errors = watch(page);
  await page.goto('survival/?seed=5');
  await page.waitForFunction(() => (window as any).survival?.session.frames > 2, undefined, { timeout: 60_000 });
  const see = <T>(fn: (s: any) => T) => page.evaluate(`(${fn.toString()})(window.survival)`) as Promise<T>;
  expect(await see((s) => s.session.world.squad.length)).toBe(5);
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
  expect(await see((s) => [s.run.wave, s.session.world.squad.length, s.session.world.player.state])).toEqual([0, 5, 'active']);
  expect(errors).toEqual([]);
});
