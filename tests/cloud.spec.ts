import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
// Cloud backup. Build with VITE_ENGINE=1; playwright.cloud.config.ts starts both servers.
const APP = 'http://localhost:8888';
const BOX = 'http://localhost:8891/api/backup';

async function device(browser: Browser, seen: string[] = []) {
	const context: BrowserContext = await browser.newContext({
		viewport: { width: 1280, height: 800 }
	});
	// on the real site the backup worker sits at this same address
	await context.route('**/api/backup', async (route) => {
		const headers = { ...route.request().headers() };
		delete headers.origin;
		seen.push(route.request().postData() ?? '');
		const response = await route.fetch({ url: BOX, headers });
		seen.push(await response.text());
		await route.fulfill({ response });
	});
	const page = await context.newPage();
	page.on('pageerror', (e) => {
		throw e;
	});
	page.on('dialog', (d) => d.accept());
	await page.goto(APP + '/app');
	return page;
}
const card = (p: Page) => p.locator('.flow textarea').first();
async function write(p: Page, text: string) {
	await p.getByRole('button', { name: 'aff', exact: true }).click();
	await card(p).click();
	await card(p).fill(text);
}
const panel = async (p: Page) => {
	// the file button, third in the top bar
	if (!(await p.locator('.cloud').isVisible())) await p.locator('button.top').nth(2).click();
	await expect(p.locator('.cloud')).toBeVisible();
	return p.locator('.cloud');
};
const close = async (p: Page) => {
	await p.keyboard.press('Escape');
	await expect(p.locator('.cloud')).toHaveCount(0);
};
const flows = (p: Page) =>
	p.evaluate(() => {
		const lib = JSON.parse(localStorage.getItem('flowLibrary') || '{}');
		return Object.keys(JSON.parse(localStorage.getItem('savedFlows') || '{}'))
			.map((key) => ({
				key,
				name: lib.names?.[key] as string | undefined,
				trash: !!lib.trash?.[key],
				text: Object.values(
					JSON.parse(localStorage.getItem(key)!).nodes as Record<string, { value: any }>
				)
					.filter((n) => n.value.tag === 'box')
					.map((n) => n.value.content)
					.join('|')
			}))
			.sort((a, b) => a.text.localeCompare(b.text));
	});
const state = (p: Page) =>
	p.evaluate(() => JSON.parse(localStorage.getItem('cloudBackup') || 'null'));
const sync = async (p: Page) => {
	const box = await panel(p);
	await box.getByRole('button', { name: 'Back up now' }).click();
	await expect(box).toContainText('Backed up just now');
	await close(p);
};
// Change what is saved while the app is closed, as an earlier sitting would have.
async function away(p: Page, change: (args: string[]) => void, args: string[]) {
	await p.goto(APP + '/robots.txt');
	await p.evaluate(change, args);
	await p.evaluate(() => sessionStorage.clear());
	await p.goto(APP + '/app');
}
const edit = (p: Page, key: string, from: string, to: string) =>
	away(
		p,
		([key, from, to]) => localStorage.setItem(key, localStorage.getItem(key)!.replace(from, to)),
		[key, from, to]
	);
const drop = (p: Page, key: string) =>
	away(
		p,
		([key]) => {
			const index = JSON.parse(localStorage.getItem('savedFlows')!);
			delete index[key];
			localStorage.removeItem(key);
			localStorage.setItem('savedFlows', JSON.stringify(index));
		},
		[key]
	);

test('back up, restore on a new device, merge, conflicts, trash and delete', async ({
	browser
}) => {
	test.setTimeout(80_000);
	const wire: string[] = [];
	const a = await device(browser, wire);
	await write(a, 'SECRETCASE wages');
	await (await panel(a)).getByRole('button', { name: 'Turn on' }).click();
	await expect(a.locator('.cloud code')).toBeVisible();
	const key = (await a.locator('.cloud code').textContent())!.trim();
	expect(key).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}-?[0-9A-Z]?$/);
	await expect(a.locator('.cloud .qr svg')).toBeVisible();
	await a.screenshot({ path: '/downloads/cloud-key.png' });
	await close(a);
	// nothing readable ever left
	expect(wire.join('')).not.toContain('SECRETCASE');
	expect(wire.join('')).not.toContain(key.replace(/-/g, ''));

	// a second device with its own flow gets both, and so does the first
	const b = await device(browser);
	await write(b, 'phone flow');
	const box = await panel(b);
	await box.getByRole('button', { name: 'I have a recovery key' }).click();
	await box.getByLabel('Recovery key').fill(' ' + key.toLowerCase() + ' ');
	await box.getByRole('button', { name: 'Add this device' }).click();
	await expect(box).toContainText('Backed up just now');
	await close(b);
	expect((await flows(b)).map((f) => f.text)).toEqual(['phone flow', 'SECRETCASE wages']);
	await sync(a);
	expect((await flows(a)).map((f) => f.text)).toEqual(['phone flow', 'SECRETCASE wages']);
	await expect(card(a)).toHaveValue('SECRETCASE wages');

	// one side edits: the other takes it, including on the board that is open
	const shared = (await flows(a)).find((f) => f.text.startsWith('SECRET'))!.key;
	await card(a).fill('SECRETCASE wages fall');
	await sync(a);
	await sync(b);
	expect((await flows(b)).find((f) => f.key === shared)!.text).toBe('SECRETCASE wages fall');

	// both edit the same flow: both versions survive on both devices, once
	await edit(a, shared, 'wages fall', 'wages fall (laptop)');
	await edit(b, shared, 'wages fall', 'wages fall (phone)');
	await sync(a);
	await sync(b);
	await sync(a);
	await sync(b);
	const both = ['phone flow', 'SECRETCASE wages fall (laptop)', 'SECRETCASE wages fall (phone)'];
	expect((await flows(a)).map((f) => f.text).sort()).toEqual([...both].sort());
	expect((await flows(b)).map((f) => f.text).sort()).toEqual([...both].sort());
	expect((await flows(a)).some((f) => /\(from .+\)/.test(f.name ?? ''))).toBe(true);

	// deleted for good on one device: only goes to the trash on the other
	const lone = (await flows(a)).find((f) => f.text === 'phone flow')!.key;
	await drop(a, lone);
	await sync(a);
	await sync(b);
	expect((await flows(b)).find((f) => f.key === lone)!.trash).toBe(true);
	await sync(a);
	expect((await flows(a)).some((f) => f.key === lone)).toBe(false);

	// edit beats delete
	const fought = (await flows(a)).find((f) => f.text.includes('(laptop)'))!.key;
	await drop(a, fought);
	await edit(b, fought, '(laptop)', '(kept)');
	await sync(b);
	await sync(a);
	expect((await flows(a)).find((f) => f.key === fought)!.text).toContain('(kept)');

	// a cleared browser gets everything back from the key alone, by link
	const c = await device(browser);
	await c.goto(APP + '/app#backup=' + key);
	await c.reload();
	await expect.poll(async () => (await flows(c)).length, { timeout: 15_000 }).toBeGreaterThan(1);
	expect(c.url()).not.toContain('backup=');

	// offline says so and catches up
	const cut = (route: import('@playwright/test').Route) => route.abort('internetdisconnected');
	await a.context().route('**/api/backup', cut);
	const off = await panel(a);
	await off.getByRole('button', { name: 'Back up now' }).click();
	await expect(off).toContainText('no connection');
	await a.context().unroute('**/api/backup', cut);
	await off.getByRole('button', { name: 'Back up now' }).click();
	await expect(off).toContainText('Backed up just now');

	// delete: the server forgets, flows stay, the other device switches off by itself
	const count = (await flows(a)).length;
	await off.getByRole('button', { name: 'Delete my backup' }).click();
	await expect(off.getByRole('button', { name: 'Turn on' })).toBeVisible();
	expect(await state(a)).toBeNull();
	expect((await flows(a)).length).toBe(count);
	const late = await panel(b);
	await late.getByRole('button', { name: 'Back up now' }).click();
	await expect(late).toContainText('That backup was deleted');
	expect((await flows(b)).length).toBeGreaterThan(1);
	const d = await device(browser);
	const try_ = await panel(d);
	await try_.getByRole('button', { name: 'I have a recovery key' }).click();
	await try_.getByLabel('Recovery key').fill(key);
	await try_.getByRole('button', { name: 'Add this device' }).click();
	await expect(try_).toContainText('No backup found');
});

test('the server refuses strangers, stale writes and anything too big', async ({ request }) => {
	const id = 'a'.repeat(31) + Math.floor(Math.random() * 10);
	const token = 'b'.repeat(64);
	const post = async (data: object) => {
		const res = await request.post(BOX, { data: { id, token, ...data } });
		return { status: res.status(), ...(await res.json()) };
	};
	await post({ action: 'create' });
	await post({ action: 'delete' });
	expect((await post({ action: 'list' })).status).toBe(404);
	await post({ action: 'create' });
	const i = 'c'.repeat(32);
	expect((await post({ action: 'put', items: [{ i, base: 0, data: 'one' }] })).saved).toHaveLength(
		1
	);
	expect((await post({ action: 'put', items: [{ i, base: 0, data: 'two' }] })).stale).toEqual([i]);
	expect((await post({ action: 'get', ids: [i] })).items[0].data).toBe('one');
	const big = 'x'.repeat(2_000_001);
	expect((await post({ action: 'put', items: [{ i, base: 1, data: big }] })).full).toEqual([i]);
	for (const action of ['list', 'delete', 'create'])
		expect((await post({ action, token: 'd'.repeat(64) })).status).toBe(404);
	expect((await post({ action: 'get', ids: [i] })).items[0].data).toBe('one');
	await post({ action: 'delete' });
});
