import { expect, test, type Page, type BrowserContext } from '@playwright/test';
// Partner sync that sends only changes (the /beta app). Build with VITE_ENGINE=1.
const BASE = 'http://localhost:8888';

test('only changes travel, and an app that sends whole flows still pairs up', async ({
	browser
}) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	test.setTimeout(90_000);
	const log: { who: string; action: string; up: number; down: number }[] = [];
	const errors: string[] = [];
	const seat = async (who: string, old = false) => {
		const context: BrowserContext = await browser.newContext();
		// The main site's app never says what it holds.
		if (old)
			await context.route('**/api/round', (route) => {
				const headers = { ...route.request().headers() };
				delete headers['x-round-have'];
				delete headers['x-round-docs'];
				return route.continue({ headers });
			});
		const page = await context.newPage();
		page.on('pageerror', (e) => errors.push(e.message));
		page.on('requestfinished', async (r) => {
			if (!r.url().endsWith('/api/round')) return;
			const res = await r.response();
			const action = r.method() === 'GET' ? 'poll' : r.postDataJSON().action;
			log.push({
				who,
				action,
				up: r.postData()?.length ?? 0,
				down: (await res?.body().catch(() => null))?.length ?? 0
			});
		});
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).click();
		await page.locator('.flow textarea').first().click();
		await page.locator('textarea:focus').fill(`${who} 0`);
		for (let i = 1; i < 25; i++) {
			await page.keyboard.press('Enter');
			await page.locator('textarea:focus').fill(`${who} ${i} a reasonably long argument card`);
		}
		return page;
	};
	const me = await seat('Alex');
	const sam = await seat('Sam');
	const old = await seat('Kim', true);
	await me.getByRole('button', { name: 'Round Table' }).click();
	await me.getByLabel('Display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	for (const [page, name] of [
		[sam, 'Sam'],
		[old, 'Kim']
	] as const) {
		await page.getByRole('button', { name: 'Round Table' }).click();
		await page.getByLabel('Display name').fill(name);
		await page.getByLabel('Round code', { exact: true }).fill(code);
		await page.getByLabel('Partner code').fill(team);
		await page.getByRole('button', { name: 'Join round' }).click();
		await page.getByRole('button', { name: 'Close', exact: true }).click();
	}
	const board = async (page: Page, of: string) => {
		await page
			.getByRole('group', { name: 'Whose flow' })
			.getByRole('button', { name: of })
			.click({ timeout: 10_000 });
		return page.locator('.partner-board textarea');
	};
	const values = (page: Page, selector: string) =>
		page.locator(selector).evaluateAll((a) => (a as HTMLTextAreaElement[]).map((t) => t.value));
	const same = async (viewer: Page, owner: Page) =>
		expect(async () =>
			expect(await values(viewer, '.partner-board textarea')).toEqual(
				await values(owner, '.flow textarea')
			)
		).toPass({ timeout: 15_000 });
	await board(sam, 'Alex');
	await board(old, 'Alex');
	await same(sam, me);
	await same(old, me);

	// typing, adding in the middle, and deleting all arrive
	await me.locator('.flow textarea').nth(12).click();
	await me.keyboard.press('End');
	await me.keyboard.type(' edited', { delay: 60 });
	await me.keyboard.press('Enter');
	await me.keyboard.type('brand new', { delay: 60 });
	await me.locator('.flow textarea').nth(3).fill('');
	await me.locator('.flow textarea').nth(3).press('Backspace');
	await same(sam, me);
	await same(old, me);

	// each partner sees the other two, including the whole-flow one
	await me.locator('body').click({ position: { x: 3, y: 3 } });
	await old.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Kim' }).click();
	await board(me, 'Kim');
	await same(me, old);
	await board(old, 'Alex');
	const mark = log.length;
	const theirs = sam.locator('.partner-board textarea').nth(5);
	await theirs.click();
	await theirs.press('End');
	await sam.keyboard.type(' reply from sam', { delay: 50 });
	await me.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Alex' }).click();
	await expect(me.locator('.flow textarea').nth(5)).toHaveValue(/reply from sam$/, {
		timeout: 15_000
	});
	await same(sam, me);
	await same(old, me);

	// offline, then back
	await me.context().setOffline(true);
	await me.locator('.flow textarea').nth(1).fill('written with no signal');
	await me.waitForTimeout(3000);
	await me.context().setOffline(false);
	await same(sam, me);

	// a reload starts from a whole copy again
	await sam.reload();
	await board(sam, 'Alex');
	await same(sam, me);

	const sum = (who: string, action: string, key: 'up' | 'down') => {
		const list = log.slice(mark).filter((l) => l.who === who && l.action === action);
		return { n: list.length, biggest: Math.max(0, ...list.map((l) => l[key])) };
	};
	for (const who of ['Alex', 'Sam', 'Kim'])
		for (const action of ['snapshot', 'patch', 'poll'])
			console.log(who, action, 'up', sum(who, action, 'up'), 'down', sum(who, action, 'down'));
	const sizes = (who: string, action: string) =>
		log.filter((l) => l.who === who && l.action === action);
	expect(sizes('Alex', 'patch').length).toBeGreaterThanOrEqual(3);
	expect(sizes('Kim', 'patch').length).toBe(0);
	expect(errors).toEqual([]);
});

test('the room refuses stale or oversized changes, and old apps see the same replies', async ({
	request
}) => {
	const post = async (data: object, headers: Record<string, string> = {}) =>
		(await request.post(BASE + '/api/round', { data, headers })).json();
	const made = await post({ action: 'create', name: 'A' }, { 'x-device': crypto.randomUUID() });
	const mate = await post({
		action: 'join',
		name: 'B',
		code: made.code,
		teamCode: made.teamCode
	});
	const as = (t: string, more = {}) => ({
		'x-round-code': made.code,
		'x-round-token': t,
		...more
	});
	const asA = as(made.token, { 'x-round-have': '', 'x-round-docs': '' });
	const board = (t: string) => ({
		id: 'f',
		title: 'aff',
		invert: false,
		columns: ['1', '2'],
		boxes: [{ id: 'x', d: 1, t }]
	});
	const first = await post(
		{ action: 'snapshot', code: made.code, flow: [], boards: [board('one')] },
		asA
	);
	expect(first.mine).toBe(1);
	const patch = (t: string) => ({
		flow: null,
		boards: [
			{
				id: 'f',
				head: { title: 'aff', invert: false, columns: ['1', '2'] },
				cut: [0, 1, { id: 'x', d: 1, t }]
			}
		]
	});
	const stale = await post({ action: 'patch', code: made.code, base: 7, patch: patch('no') }, asA);
	expect(stale.resend).toBe(true);
	const bad = await post(
		{ action: 'patch', code: made.code, base: 1, patch: patch({ not: 'text' } as never) },
		asA
	);
	expect(bad.error).toBe('Invalid flow.');
	const good = await post({ action: 'patch', code: made.code, base: 1, patch: patch('two') }, asA);
	expect(good.mine).toBe(2);
	const view = async (headers: Record<string, string>) =>
		(await request.get(BASE + '/api/round', { headers })).json();
	const old = await view(as(mate.token));
	expect(Object.keys(old.partners[0]).sort()).toEqual([
		'boards',
		'edits',
		'flow',
		'id',
		'name',
		'updated'
	]);
	expect(old.mine).toBeUndefined();
	expect(old.partners[0].boards[0].boxes[0].t).toBe('two');
	const id = old.partners[0].id;
	const behind = await view(as(mate.token, { 'x-round-have': `${id}:1` }));
	expect(behind.partners[0].patch.boards[0].cut[2].t).toBe('two');
	const current = await view(as(mate.token, { 'x-round-have': `${id}:2` }));
	expect(current.partners[0].same).toBe(true);
	expect(current.partners[0].boards).toBeUndefined();
});

test('partners type on the same notes page, and private notes stay private', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	test.setTimeout(90_000);
	const shots = process.env.SHOTS;
	const seat = async (name: string) => {
		const context = await browser.newContext(
			shots
				? {
						viewport: { width: 390, height: 664 },
						deviceScaleFactor: 2,
						isMobile: true,
						hasTouch: true,
						colorScheme: 'dark'
					}
				: {}
		);
		const page = await context.newPage();
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).click();
		await page.getByRole('button', { name: 'Round Table' }).click();
		await page.getByLabel('Display name').fill(name);
		return page;
	};
	const me = await seat('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	const sam = await seat('Sam');
	await sam.getByLabel('Round code', { exact: true }).fill(code);
	await sam.getByLabel('Partner code').fill(team);
	await sam.getByRole('button', { name: 'Join' }).click();
	for (const page of [me, sam]) {
		await page.getByRole('button', { name: /^Partner/ }).click();
		if (shots && page === me) await page.screenshot({ path: `${shots}/notes-button.png` });
		await page.getByRole('button', { name: 'Open team notes' }).click();
	}
	const mine = (p: Page) => p.getByPlaceholder('type notes here');
	await mine(me).fill('private to Alex');
	for (const page of [me, sam]) await page.getByRole('tab', { name: /Team/ }).click();
	const shared = (p: Page) => p.getByLabel('Team notes');
	await shared(me).fill('judge likes weighing\n');
	await expect(shared(sam)).toHaveValue('judge likes weighing\n', { timeout: 15_000 });
	// both type at once, in different places
	await Promise.all([
		shared(me).press('Control+Home').then(() => shared(me).pressSequentially('ALEX. ')),
		shared(sam).press('Control+End').then(() => shared(sam).pressSequentially('turn the DA'))
	]);
	for (const page of [me, sam])
		await expect(shared(page)).toHaveValue('ALEX. judge likes weighing\nturn the DA', {
			timeout: 15_000
		});
	if (shots) await me.screenshot({ path: `${shots}/notes-team.png` });
	await sam.getByRole('tab', { name: 'Mine' }).click();
	await expect(mine(sam)).toHaveValue('');
	await me.reload();
	await me.getByRole('tab', { name: /Team/ }).click();
	await expect(shared(me)).toHaveValue('ALEX. judge likes weighing\nturn the DA');
});

test('your own format sets the columns of new flows', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	const shots = process.env.SHOTS;
	const context = await browser.newContext(
		shots
			? {
					viewport: { width: 390, height: 664 },
					deviceScaleFactor: 2,
					isMobile: true,
					hasTouch: true,
					colorScheme: 'dark'
				}
			: {}
	);
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.goto(BASE + '/app');
	await page.locator('.top button').nth(1).click();
	await page.getByText('My own format', { exact: true }).click();
	await page.getByLabel('Columns when aff speaks first').fill('PMC, LOC, MG, MO, PMR');
	await page.getByLabel('Columns when aff speaks first').blur();
	await page.getByLabel('Speeches and minutes').fill('PMC 7, LOC 8, MG 8');
	await page.getByLabel('Speeches and minutes').blur();
	if (shots) {
		await page.getByLabel('Columns when aff speaks first').evaluate((e) => e.scrollIntoView());
		await page.screenshot({ path: `${shots}/format-settings.png` });
	}
	await page.reload();
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await expect(page.locator('.flow').getByText('PMC', { exact: true })).toBeVisible();
	await expect(page.locator('.flow').getByText('PMR', { exact: true })).toBeAttached();
	await page.getByRole('button', { name: 'neg', exact: true }).first().click();
	await expect(page.locator('.flow').getByText('LOC', { exact: true })).toBeVisible();
	await expect(page.locator('.flow').getByText('PMC', { exact: true })).toHaveCount(0);
	if (shots) await page.screenshot({ path: `${shots}/format-flow.png` });
	expect(errors).toEqual([]);
});

test('part of a card can be highlighted and bolded, and the marks follow edits', async ({
	browser
}) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	const shots = process.env.SHOTS;
	const context = await browser.newContext(
		shots
			? {
					viewport: { width: 390, height: 664 },
					deviceScaleFactor: 2,
					isMobile: true,
					hasTouch: true,
					colorScheme: 'dark'
				}
			: {}
	);
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	const card = page.locator('.flow textarea').first();
	await card.click();
	await card.fill('nuclear war outweighs on magnitude and timeframe');
	const pick = (word: string) =>
		card.evaluate((el: HTMLTextAreaElement, word) => {
			const at = el.value.indexOf(word);
			el.focus();
			el.setSelectionRange(at, at + word.length);
		}, word);
	const marked = (cls: string) => page.locator(`.flow .marks span.${cls}`);
	await pick('magnitude');
	await page.keyboard.press('Control+Shift+H');
	await expect(marked('h')).toHaveText(['magnitude']);
	await pick('outweighs');
	await page.keyboard.press('Control+b');
	await expect(marked('b')).toHaveText(['outweighs']);
	// typing before the marked words carries the marks along
	await card.press('Home');
	await card.pressSequentially('2AR: ');
	await expect(marked('h')).toHaveText(['magnitude']);
	await expect(marked('b')).toHaveText(['outweighs']);
	// the copy that shows the marks sits exactly on the typing
	const [a, b] = await Promise.all([card.boundingBox(), page.locator('.flow .marks').boundingBox()]);
	expect(Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y) + Math.abs(a!.height - b!.height)).toBeLessThan(2);
	await page.locator('.flow .marks').evaluate(() => (document.activeElement as HTMLElement).blur());
	if (shots) await page.screenshot({ path: `${shots}/marks.png` });
	// the toolbar button works on picked words too, and pressing it again takes the mark off
	await card.click();
	await pick('timeframe');
	const button = page.locator('.box-control button').filter({ has: page.locator('path[d^="M38 62"]') });
	await (shots ? button.tap() : button.click());
	await expect(marked('h')).toHaveText(['magnitude', 'timeframe']);
	await (shots ? button.tap() : button.click());
	await expect(marked('h')).toHaveText(['magnitude']);
	await page.locator('.top button').nth(2).click();
	const saved = page.waitForEvent('download');
	await page.getByRole('button', { name: 'download as XLSX' }).click();
	expect((await saved).suggestedFilename()).toBe('flow.xlsx');
	await page.waitForTimeout(800);
	await page.reload();
	await expect(marked('h')).toHaveText(['magnitude']);
	expect(errors).toEqual([]);
});
