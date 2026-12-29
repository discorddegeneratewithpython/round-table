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
	await me.getByLabel('Your display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	await me.getByRole('button', { name: 'Speech drop' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	for (const [page, name] of [
		[sam, 'Sam'],
		[old, 'Kim']
	] as const) {
		await page.getByRole('button', { name: 'Round Table' }).click();
		await page.getByLabel('Your display name').fill(name);
		await page.getByLabel('Code', { exact: true }).fill(code + team);
		await page.getByRole('button', { name: 'Join round' }).click();
		await page.getByRole('button', { name: 'Speech drop' }).click();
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
	// with the line open the screens catch up before every save has gone, so count loosely
	expect(sizes('Alex', 'patch').length).toBeGreaterThanOrEqual(2);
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
		await page.getByLabel('Your display name').fill(name);
		return page;
	};
	const me = await seat('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	await me.getByRole('button', { name: 'Speech drop' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	const sam = await seat('Sam');
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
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
	await page.getByRole('button', { name: /download as XLSX|Export to spreadsheet/ }).click();
	expect((await saved).suggestedFilename()).toBe('flow.xlsx');
	await page.waitForTimeout(800);
	await page.reload();
	await expect(marked('h')).toHaveText(['magnitude']);
	expect(errors).toEqual([]);
});

test('partners see each other type live, and fall back when the line is blocked', async ({
	browser
}) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	test.setTimeout(90_000);
	const shots = process.env.SHOTS;
	const baseline = process.env.LIVE_BASELINE === '1';
	const phone = {
		viewport: { width: 390, height: 664 },
		deviceScaleFactor: 2,
		isMobile: true,
		hasTouch: true,
		colorScheme: 'dark' as const
	};
	const errors: string[] = [];
	const seat = async (options = {}) => {
		const page = await (await browser.newContext(options)).newPage();
		page.on('pageerror', (e) => errors.push(e.message));
		// Use the pre-lock wire protocol for this fallback regression.
		await page.addInitScript(() => {
			const send = WebSocket.prototype.send;
			WebSocket.prototype.send = function (data) {
				if (typeof data === 'string' && data.startsWith('{')) {
					const frame = JSON.parse(data);
					if (frame.t === 'hello') { delete frame.lock; data = JSON.stringify(frame); }
				}
				return send.call(this, data);
			};
		});
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).click();
		await page.locator('.flow textarea').first().click();
		return page;
	};
	// going offline leaves an open socket running here, so the line gets its own switch
	let dead = false;
	const line = async (page: Awaited<ReturnType<typeof seat>>) =>
		page.routeWebSocket(/api\/round\/live/, (ws) => {
			const server = ws.connectToServer();
			ws.onMessage((m) => !dead && server.send(m));
			server.onMessage((m) => !dead && ws.send(m));
		});
	const [alex, sam] = [await seat(), await seat(phone)];
	await line(sam);
	await alex.locator('textarea:focus').fill('Alex case');
	await sam.locator('textarea:focus').fill('Sam case');
	const desk = async (page: typeof alex, name: string) => {
		await page.getByRole('button', { name: 'Round Table' }).click();
		await page.getByLabel('Your display name').fill(name);
	};
	await desk(alex, 'Alex');
	await alex.getByRole('button', { name: 'Create round' }).click();
	await alex.getByRole('button', { name: 'Speech drop' }).click();
	const code = await alex.locator('dialog code').nth(0).innerText();
	const team = await alex.locator('dialog code').nth(1).innerText();
	await alex.getByRole('button', { name: 'Close', exact: true }).click();
	const join = async (page: typeof alex, name: string) => {
		await desk(page, name);
		await page.getByLabel('Code', { exact: true }).fill(code + team);
		await page.getByRole('button', { name: 'Join round' }).click();
		await page.getByRole('button', { name: 'Speech drop' }).click();
		await page.getByRole('button', { name: 'Close', exact: true }).click();
	};
	await join(sam, 'Sam');
	const watch = (page: typeof alex, who: string) =>
		page
			.getByRole('group', { name: 'Whose flow' })
			.getByRole('button', { name: who })
			.click({ timeout: 10000 });
	await watch(sam, 'Alex');
	const theirs = sam.locator('.partner-board textarea');
	await expect(theirs.first()).toHaveValue('Alex case');

	// each letter lands well before the 1.5 second check could have carried it
	const mine = alex.locator('.flow textarea').first();
	await mine.click();
	await mine.press('End');
	const lags: number[] = [];
	let text = 'Alex case';
	for (const letter of ' is live now') {
		text += letter;
		const from = Date.now();
		await alex.keyboard.type(letter);
		await expect(theirs.first()).toHaveValue(text, { timeout: 2000 });
		lags.push(Date.now() - from);
		await alex.waitForTimeout(90);
	}
	console.log('live letter lag ms', lags.join(' '));
	expect(Math.max(...lags)).toBeLessThan(700);
	await expect(sam.locator('.partner-board [data-box]').first()).toBeVisible();
	if (shots) await sam.screenshot({ path: `${shots}/live-watching.png` });

	// a new card and its words
	let from = Date.now();
	await alex.keyboard.press('Shift+Enter');
	await alex.keyboard.type('new reply');
	await expect(theirs).toHaveCount(2, { timeout: 3000 });
	await expect(theirs.nth(1)).toHaveValue('new reply', { timeout: 3000 });
	console.log('new card ms', Date.now() - from);

	// someone who joins mid round gets everything, then goes live too
	const kim = await seat();
	const kimsDrafts: string[] = [];
	kim.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
		if (typeof payload === 'string' && JSON.parse(payload === 'pong' ? '{}' : payload).t === 'draft') kimsDrafts.push(payload);
	}));
	await join(kim, 'Kim');
	await watch(kim, 'Alex');
	const kims = kim.locator('.partner-board textarea');
	await expect(kims.nth(1)).toHaveValue('new reply');
	const noResize = await kims.first().evaluateHandle((card) => {
		const result = { changes: 0, dispose: () => observer.disconnect() };
		const observer = new MutationObserver((records) => (result.changes += records.length));
		observer.observe(card, { attributes: true, attributeFilter: ['style'] });
		return result;
	});
	await alex.keyboard.type(' for both');
	await expect(kims.nth(1)).toHaveValue('new reply for both', { timeout: 1500 });
	await expect(theirs.nth(1)).toHaveValue('new reply for both', { timeout: 1500 });
	await expect(kims.nth(1)).toBeVisible();
	await expect.poll(() => kims.nth(1).evaluate((a) => a.clientHeight >= a.scrollHeight - 1)).toBe(true);
	expect(await noResize.evaluate((o) => { o.dispose(); return o.changes; })).toBe(0);

	// both type in one card
	// cards wrap, where Home and End only mean the line, so place both cursors by hand
	const caret = (card: typeof mine, end: boolean) =>
		card.evaluate((el: HTMLTextAreaElement, end) => {
			el.focus();
			el.setSelectionRange(end ? el.value.length : 0, end ? el.value.length : 0);
		}, end);
	// Same timing method on old and new builds: first non-space partner keystroke
	// to the first visible echo on the owner's device, without blurring.
	const hint = alex.locator('.flow .draft-hints');
	const alexSecond = alex.locator('.flow textarea').nth(1);
	await caret(theirs.nth(1), true);
	const echoStart = Date.now();
	await sam.keyboard.type('q');
	await alex.waitForFunction((baseline) => baseline
		? (document.querySelectorAll<HTMLTextAreaElement>('.flow textarea')[1]?.value.endsWith('q'))
		: document.querySelector('.flow .draft-hints')?.textContent?.includes('q'), baseline, { timeout: 2500 });
	const echoLag = Date.now() - echoStart;
	console.log('partner first-key echo ms', echoLag);
	if (!baseline) {
		expect(echoLag).toBeLessThan(500);
		await expect(alexSecond).toHaveValue('new reply for both');
		if (shots) {
			await alex.setViewportSize({ width: 390, height: 664 });
			await alex.screenshot({ path: `${shots}/typing-into-your-card.png` });
		}
	}
	await theirs.nth(1).blur();
	await expect(alexSecond).toHaveValue('new reply for bothq', { timeout: 5000 });
	await caret(theirs.first(), true);
	await caret(mine, false);
	const concurrent = Promise.all([
		alex.keyboard.type('AFF: ', { delay: 120 }),
		sam.keyboard.type(' says Sam.', { delay: 90 })
	]);
	if (!baseline) await expect(hint.filter({ hasText: 'says' })).toBeVisible({ timeout: 1600 });
	await concurrent;
	expect(kimsDrafts).toEqual([]);
	await sam.locator('body').click({ position: { x: 3, y: 3 } });
	await mine.blur();
	await expect(mine).toHaveValue('AFF: Alex case is live now says Sam.', { timeout: 15000 });
	await expect(theirs.first()).toHaveValue('AFF: Alex case is live now says Sam.', {
		timeout: 10000
	});
	await expect(kims.first()).toHaveValue('AFF: Alex case is live now says Sam.', {
		timeout: 10000
	});

	// undo reaches them, and so does taking a card away
	const second = alex.locator('.flow textarea').nth(1);
	await second.click();
	await second.fill('');
	await alex.keyboard.press('Backspace');
	await expect(theirs).toHaveCount(1, { timeout: 3000 });
	await expect(kims).toHaveCount(1, { timeout: 3000 });

	// a dead spot: nothing is lost, and it catches up when the signal is back
	await sam.context().setOffline(true);
	dead = true;
	await caret(mine, true);
	await alex.keyboard.type(' offline words');
	await sam.waitForTimeout(2500);
	await expect(theirs.first()).not.toHaveValue(/offline words/);
	await sam.context().setOffline(false);
	await expect(theirs.first()).toHaveValue(/offline words$/, { timeout: 20000 });
	// and the line comes back by itself
	dead = false;
	await sam.waitForTimeout(16_000);
	await mine.click();
	await caret(mine, true);
	const again = Date.now();
	await alex.keyboard.type('!');
	await expect(theirs.first()).toHaveValue(/offline words!$/, { timeout: 2000 });
	console.log('after the dead spot, lag ms', Date.now() - again);

	// wifi that blocks the open line: the ordinary checks still carry it
	const blocked = await (await browser.newContext()).newPage();
	await blocked.addInitScript(() => {
		window.WebSocket = class {
			constructor() {
				throw new Error('blocked');
			}
		} as unknown as typeof WebSocket;
	});
	await blocked.goto(BASE + '/app');
	await join(blocked, 'Lee');
	await watch(blocked, 'Alex');
	await alex.keyboard.type(' for lee');
	await expect(blocked.locator('.partner-board textarea').first()).toHaveValue(/for lee$/, {
		timeout: 8000
	});
	if (!baseline) {
		// Their connection can't send previews, but their edits must still save normally.
		const lees = blocked.locator('.partner-board textarea').first();
		await caret(lees, true);
		await blocked.keyboard.type(' from Lee');
		await lees.blur();
		await expect(mine).toHaveValue(/from Lee$/, { timeout: 8000 });
	}
	if (shots) await sam.screenshot({ path: `${shots}/live-after.png` });
	expect(errors).toEqual([]);
});

test('the open line refuses strangers and opponents', async ({ page, request }) => {
	const make = await request.post(BASE + '/api/round', { data: { action: 'create', name: 'A' } });
	const room = await make.json();
	const join = await request.post(BASE + '/api/round', {
		data: { action: 'join', name: 'Them', code: room.code }
	});
	const opponent = await join.json();
	await page.goto(BASE + '/app');
	const closed = (token: string) =>
		page.evaluate(
			([code, token]) =>
				new Promise((done) => {
					const ws = new WebSocket(`ws://${location.host}/api/round/live?code=${code}`);
					ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token }));
					ws.onmessage = (e) => done(JSON.parse(e.data).t);
					ws.onclose = (e) => done(e.code);
				}),
			[room.code, token]
		);
	expect(await closed(room.token)).toBe('ready');
	expect(await closed(opponent.token)).toBe(4001);
	expect(await closed('guess')).toBe(4001);
	const elsewhere = await request.get(`${BASE}/api/round/live?code=${room.code}`);
	expect(elsewhere.status()).toBe(400);
});

test('an answer can skip a column, and a pasted list becomes numbered answers', async ({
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
	const cards = page.locator('.flow textarea');
	const values = () => cards.evaluateAll((all) => all.map((a) => (a as HTMLTextAreaElement).value));
	await cards.first().click();
	await cards.first().fill('econ adv');
	await page.getByRole('button', { name: 'Speech prep options' }).click();
	await page.getByRole('button', { name: 'Answer two columns over' }).click();
	await page.keyboard.type('still true in final focus');
	await expect.poll(values).toEqual(['econ adv', 'still true in final focus']);
	// the answer sits two columns to the right of the card
	const x = async (i: number) => (await cards.nth(i).boundingBox())!.x;
	const width = (await cards.first().boundingBox())!.width;
	expect((await x(1)) - (await x(0))).toBeGreaterThan(width * 1.8);
	// removing the answer takes its spacer with it, and undo brings both back
	await page.keyboard.press('Control+Backspace');
	await expect.poll(values).toEqual(['econ adv']);
	await page.keyboard.press('Control+z');
	await expect.poll(values).toEqual(['econ adv', 'still true in final focus']);
	if (shots) await page.screenshot({ path: `${shots}/skip.png` });

	await page.getByRole('button', { name: 'aff', exact: true }).first().click();
	const card = page.locator('.flow textarea').first();
	await card.click();
	await card.fill('their DA');
	await page.keyboard.press('Shift+Enter');
	await page.locator('textarea:focus').evaluate((el) => {
		const data = new DataTransfer();
		data.setData('text/plain', '1. no link\n2. non unique\n3) turn, it helps\n4. no impact');
		el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
	});
	await expect.poll(values).toEqual(['their DA', 'no link', 'non unique', 'turn, it helps', 'no impact']);
	await expect(page.locator('.flow .point')).toHaveText(['1', '2', '3', '4']);
	await page.locator('.flow textarea').last().evaluate((e) => (e as HTMLElement).blur());
	if (shots) await page.screenshot({ path: `${shots}/points.png` });
	await page.waitForTimeout(800);
	await page.reload();
	// the app opens on the first flow, so go back to the second
	await expect(cards.first()).toHaveValue('econ adv');
	await page.getByRole('button', { name: 'no name' }).nth(1).click();
	await expect(page.locator('.flow .point')).toHaveText(['1', '2', '3', '4']);
	expect(errors).toEqual([]);
});

test('typing 1. starts numbering the first answer, without changing other cards', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	const page = await browser.newPage({ viewport: { width: 390, height: 664 }, colorScheme: 'dark', hasTouch: true });
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	const cards = page.locator('.flow textarea');
	const ranks = page.locator('.flow .point');
	await cards.first().pressSequentially('1. their DA');
	await expect(cards.first()).toHaveValue('1. their DA');
	await expect(ranks).toHaveCount(0);
	await cards.first().press('Shift+Enter');
	const first = cards.nth(1);
	await first.pressSequentially('1.');
	await expect(first).toHaveValue('1.');
	await expect(ranks).toHaveCount(0);
	await first.pressSequentially(' turn');
	await expect(first).toHaveValue('turn');
	await expect(ranks).toHaveText(['1']);
	await first.press('Enter');
	await cards.nth(2).pressSequentially('no link');
	await cards.nth(2).press('Enter');
	await cards.nth(3).pressSequentially('no impact');
	await cards.nth(3).blur();
	await expect(ranks).toHaveText(['1', '2', '3']);
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/auto-number.png` });
	await cards.first().click();
	await page.getByRole('button', { name: 'Speech prep options' }).first().click();
	await page.getByRole('button', { name: 'Number the answers' }).click();
	await expect(ranks).toHaveCount(0);
	await expect(first).toHaveValue('turn');
	await cards.nth(3).press('Enter');
	await cards.nth(4).pressSequentially('1. stays literal here');
	await expect(cards.nth(4)).toHaveValue('1. stays literal here');
	await expect(ranks).toHaveCount(0);
});

test('a phone tap in the blank third column adds a skipped answer without a menu', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	const phone = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, colorScheme: 'dark', deviceScaleFactor: 2 });
	const page = await phone.newPage();
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).tap();
	const cards = page.locator('.flow textarea');
	await cards.first().tap();
	await cards.first().fill('Their constructive');
	const spot = page.getByRole('button', { name: 'Add a skipped answer', exact: true });
	const header = page.locator('.flow .speech-header').nth(2);
	const [hit, target] = await Promise.all([spot.boundingBox(), header.boundingBox()]);
	expect(hit!.x + hit!.width / 2).toBeGreaterThan(target!.x);
	expect(hit!.x + hit!.width / 2).toBeLessThan(target!.x + target!.width);
	// without any sideways scrolling, the + itself is on screen and takes the tap
	for (const width of [375, 390]) {
		await page.setViewportSize({ width, height: 664 });
		await expect
			.poll(() =>
				spot.evaluate((button) => {
					const icon = button.querySelector('svg')!.getBoundingClientRect();
					const at = document.elementFromPoint(icon.x + icon.width / 2, icon.y + icon.height / 2);
					return button.contains(at) && icon.right <= button.closest('.flow')!.getBoundingClientRect().right;
				})
			)
			.toBe(true);
	}
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/skip-tap-target.png` });
	const icon = await spot.locator('svg').boundingBox();
	await page.touchscreen.tap(icon!.x + icon!.width / 2, icon!.y + icon!.height / 2);
	await expect(cards).toHaveCount(2);
	await expect(cards.nth(1)).toBeFocused();
	await page.keyboard.type('Here is the answer');
	await expect(cards.nth(1)).toHaveValue('Here is the answer');
	const [start, end] = await Promise.all([cards.first().boundingBox(), cards.nth(1).boundingBox()]);
	expect(end!.x - start!.x).toBeGreaterThan(start!.width * 1.8);
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/skip-tap-done.png` });
	await phone.close();
});

test('only one live beta editor holds a card, with an inline update and a quiet-line timeout', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	test.setTimeout(60_000);
	const phone = { viewport: { width: 390, height: 700 }, deviceScaleFactor: 2,
		isMobile: true, hasTouch: true, colorScheme: 'dark' as const };
	const ctx = await browser.newContext(phone);
	const ac = await browser.newContext(phone);
	const sam = await ctx.newPage();
	const alex = await ac.newPage();
	let cut = false;
	await sam.routeWebSocket(/api\/round\/live/, (ws) => {
		const server = ws.connectToServer();
		ws.onMessage((m) => { if (!cut) server.send(m); });
		server.onMessage((m) => { if (!cut) ws.send(m); });
	});
	for (const [page, name] of [[alex, 'Alex'], [sam, 'Sam']] as const) {
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).tap();
		await page.locator('.flow textarea').first().fill(`${name} case`);
		await page.getByRole('button', { name: 'Round Table' }).tap();
		await page.getByLabel('Your display name').fill(name);
	}
	await alex.getByRole('button', { name: 'Create round' }).tap();
	await alex.getByRole('button', { name: 'Speech drop' }).tap();
	const code = await alex.locator('dialog code').nth(0).innerText();
	const team = await alex.locator('dialog code').nth(1).innerText();
	await alex.getByRole('button', { name: 'Close', exact: true }).tap();
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
	await sam.getByRole('button', { name: 'Join round' }).tap();
	await sam.getByRole('button', { name: 'Close', exact: true }).tap();
	await sam.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Alex' }).tap();
	const mine = alex.locator('.flow textarea').first();
	const theirs = sam.locator('.partner-board textarea').first();
	const notice = (p: typeof alex) => p.locator('.card-edit-notice').first();
	await theirs.tap();
	await expect(notice(alex)).toHaveText('Sam');
	if (process.env.SHOTS) await alex.screenshot({ path: `${process.env.SHOTS}/lock-tag.png` });
	await sam.locator('.partner-board .speech-header').first().tap();
	await expect(notice(alex)).toHaveCount(0, { timeout: 700 });
	await theirs.tap();
	await expect(notice(alex)).toHaveText('Sam');
	await mine.tap();
	await alex.keyboard.type(' BLOCKED');
	await expect(notice(alex)).toHaveText('Sam is editing');
	if (process.env.SHOTS) await alex.screenshot({ path: `${process.env.SHOTS}/lock-tapped.png` });
	await expect(notice(alex)).toHaveText('Sam', { timeout: 3600 });
	await expect(mine).toHaveValue('Alex case');
	await theirs.press('End');
	await sam.keyboard.type(' with Sam');
	await expect(mine).toHaveValue('Alex case with Sam', { timeout: 650 });
	await expect.poll(() => mine.evaluate((el) => el.scrollHeight <= el.clientHeight + 2)).toBe(true);
	await expect(alex.locator('.draft-hints')).toHaveCount(0);
	if (process.env.SHOTS) await alex.screenshot({ path: `${process.env.SHOTS}/lock-denied.png` });
	// A half-open socket stops delivering frames, but doesn't fire its close handler.
	cut = true;
	await expect(notice(alex)).toHaveCount(0, { timeout: 10000 });
	await expect(mine).toHaveValue('Alex case with Sam');
	await mine.tap();
	await mine.press('End');
	await alex.keyboard.type(' then Alex');
	await expect(mine).toHaveValue('Alex case with Sam then Alex');
	await ctx.close();
	await ac.close();
});

test('typing right after your partner in the same card keeps you in it', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the app built with VITE_ENGINE=1');
	test.setTimeout(60_000);
	const seat = async (name: string) => {
		const page = await (await browser.newContext()).newPage();
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).click();
		await page.locator('.flow textarea').first().click();
		await page.locator('textarea:focus').fill(`${name} case`);
		await page.getByRole('button', { name: 'Round Table' }).click();
		await page.getByLabel('Your display name').fill(name);
		return page;
	};
	const [alex, sam] = [await seat('Alex'), await seat('Sam')];
	await alex.getByRole('button', { name: 'Create round' }).click();
	await alex.getByRole('button', { name: 'Speech drop' }).click();
	const code = await alex.locator('dialog code').nth(0).innerText();
	const team = await alex.locator('dialog code').nth(1).innerText();
	await alex.getByRole('button', { name: 'Close', exact: true }).click();
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
	await sam.getByRole('button', { name: 'Join round' }).click();
	await sam.getByRole('button', { name: 'Speech drop' }).click();
	await sam.getByRole('button', { name: 'Close', exact: true }).click();
	await alex.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Sam' }).click();

	const own = sam.locator('.flow textarea').first();
	const theirs = alex.locator('.partner-board textarea').first();
	await expect(theirs).toHaveValue('Sam case');
	const takeOver = async (from: typeof own, to: typeof own, first: string, next: string) => {
		await from.click();
		await from.press('End');
		await from.pressSequentially(first);
		await expect(to).toHaveValue(new RegExp(first + '$'));
		await from.blur();
		await to.page().waitForTimeout(700); // saved, but their live preview is still around
		await to.page().evaluate(() => {
			(window as any).ev = [];
			for (const n of ['focusin', 'focusout', 'keydown'])
				document.addEventListener(n, (e: any) => (window as any).ev.push([n, e.key, e.target.tagName, e.target.value, e.target.readOnly, Math.round(performance.now()), document.querySelector('.draft-hints, [role=status]')?.textContent]), true);
		});
		await to.click();
		await to.press('End');
		console.log('before', first, await to.evaluate((e: HTMLTextAreaElement) => [e.value, e.readOnly, document.activeElement === e]));
		setTimeout(async () => console.log('ev', JSON.stringify(await to.page().evaluate(() => (window as any).ev))), 700);
		await to.page().waitForTimeout(0);
		// one key at a time, so a box that drops focus cannot be refocused for us
		for (const key of next) {
			await to.page().keyboard.press(key);
			await to.page().waitForTimeout(80);
			await to.page().waitForTimeout(400); await expect(to).toBeFocused({ timeout: 50 });
		}
		await expect(from).toHaveValue(new RegExp(first + next + '$'), { timeout: 3000 });
		// and the box goes back to being mine quickly, not stuck on "saving"
		await expect(to).not.toHaveAttribute('readonly', '', { timeout: 4000 });
		await to.blur();
		await to.page().waitForTimeout(600);
	};
	await takeOver(own, theirs, 'zz', 'ab');
	await takeOver(theirs, own, 'yy', 'cd');
});
