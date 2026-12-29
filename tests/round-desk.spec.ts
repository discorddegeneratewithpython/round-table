import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const BASE = process.env.BASE_URL ?? 'http://localhost:8888';

test('room exchanges docs, gates partner notes and respects prep markings', async ({
	browser,
	request
}) => {
	const pages = await Promise.all([
		browser.newPage(),
		browser.newPage(),
		browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
	]);
	const [host, partner, opponent] = pages;
	for (const page of pages) {
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'Round Table' }).click();
	}
	await host.getByLabel('Your display name').fill('Host');
	await host.getByRole('button', { name: 'Create round' }).click();
	await host.getByRole('button', { name: 'Speech drop' }).click();
	await expect(host.getByRole('button', { name: 'Copy partner code' })).toBeVisible();
	const code = await host.locator('dialog code').nth(0).innerText();
	const team = await host.locator('dialog code').nth(1).innerText();
	for (const [page, name] of [
		[partner, 'Partner'],
		[opponent, 'Opponent']
	] as const) {
		await page.getByLabel('Your display name').fill(name);
		await page.getByLabel('Code', { exact: true }).fill(name === 'Partner' ? code + team : code);
		await page.getByRole('button', { name: 'Join round' }).click();
		await page.getByRole('button', { name: 'Speech drop' }).click();
		await expect(page.getByRole('button', { name: 'Leave round' })).toBeVisible();
	}
	await expect(opponent.getByRole('button', { name: 'Copy partner code' })).toHaveCount(0);
	await opponent.getByLabel('Choose a speech file').setInputFiles('test-files/round-sample.docx');
	await expect(opponent.getByText('round-sample.docx', { exact: true }).first()).toBeVisible();
	await opponent.getByRole('button', { name: 'or drop text' }).click();
	await expect(opponent.getByLabel('Speech text')).toHaveValue('Transit: ridership rose.');
	await opponent.getByLabel('Title').fill('Rebuttal');
	await opponent.getByRole('button', { name: 'Share speech with room' }).click();
	await expect(host.getByText('Rebuttal', { exact: true })).toBeVisible();
	await host.getByRole('button', { name: 'Read speech' }).click();
	await expect(host.getByText('Transit: ridership rose.')).toBeVisible();
	await host.getByRole('button', { name: 'Close', exact: true }).click();
	await host.getByRole('button', { name: 'aff', exact: true }).click();
	const box = host.getByPlaceholder('type here');
	await box.fill('Our independent warrant');
	await box.click({ button: 'right' });
	await expect(host.getByRole('button', { name: 'Extend in speech' })).toBeVisible();
	if (process.env.FLOWER_SCREENSHOTS)
		await host.screenshot({ path: 'test-results/flower-box-prep.png' });
	await host.getByRole('button', { name: 'Extend in speech' }).click();
	await host.getByRole('button', { name: 'Round Table' }).click();
	await host.getByRole('button', { name: 'Speech builder' }).click();
	await host.getByLabel('Upload a block file').setInputFiles({
		name: 'blocks.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from('One block\n\nTwo block')
	});
	await host.getByLabel('Two block').check();
	await expect(host.getByRole('textbox', { name: 'Speech draft' })).toHaveValue(
		/Extend.*Our independent warrant[\s\S]*Two block/
	);
	await expect(host.getByRole('textbox', { name: 'Speech draft' })).not.toHaveValue(/One block/);
	if (process.env.FLOWER_SCREENSHOTS)
		await host.screenshot({ path: 'test-results/flower-speech-builder.png' });
	await host.getByRole('button', { name: 'Partner flow' }).click();
	await partner.getByRole('button', { name: 'Partner flow' }).click();
	await expect(partner.getByText('Our independent warrant', { exact: false })).toBeVisible({
		timeout: 10000
	});
	await expect(partner.getByText('Possible gap', { exact: true })).toBeVisible();
	await opponent.getByRole('button', { name: 'Partner flow' }).click();
	await expect(opponent.getByText('Our independent warrant', { exact: false })).toHaveCount(0);
	if (process.env.FLOWER_SCREENSHOTS)
		await opponent.screenshot({ path: 'test-results/flower-mobile.png' });
	const anonymous = await request.get(BASE + '/api/round', { headers: { 'x-round-code': code } });
	expect(anonymous.status()).toBe(401);
	const aiOff = await request.post(BASE + '/api/debate-ai', {
		headers: { origin: BASE },
		data: { task: 'analytics', text: 'synthetic argument' }
	});
	expect(aiOff.status()).toBe(503);
});

test('AI UI reviews and imports a synthetic provider response without a real API call', async ({
	page
}) => {
	await page.route('**/api/debate-ai', async (route) => {
		const body = route.request().postDataJSON();
		await route.fulfill({
			json: {
				text:
					body.task === 'preflow'
						? 'TRANSIT: Ridership rose\nCOST: Grant funds the pilot'
						: 'Compare baseline ridership.'
			}
		});
	});
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByLabel('Your display name').fill('Host');
	await page.getByRole('button', { name: 'Create round' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	const transfer = await page.evaluateHandle(() => {
		const data = new DataTransfer();
		data.items.add(new File(['Dragged speech'], 'dragged.txt', { type: 'text/plain' }));
		return data;
	});
	await page.locator('.dropzone').dispatchEvent('drop', { dataTransfer: transfer });
	await expect(page.getByLabel('Title')).toHaveValue('dragged.txt');
	await page.getByRole('button', { name: 'or drop text' }).click();
	await expect(page.getByLabel('Speech text')).toHaveValue('Dragged speech');
	await page.getByLabel('Title').fill('Case');
	await page.getByLabel('Speech text').fill('Synthetic speech');
	await page.getByRole('button', { name: 'Share speech with room' }).click();
	await page.getByText('AI setup and privacy').click();
	await page.getByLabel('AI access code').fill('test-only');
	await page.getByLabel('Allow sending selected material').check();
	await page.getByRole('button', { name: 'AI pre-flow', exact: true }).click();
	await expect(page.getByLabel('One argument per line')).toHaveValue(/TRANSIT/);
	await page.getByRole('button', { name: 'Import as new flow tab' }).click();
	await expect(page.getByPlaceholder('type here')).toHaveValue('TRANSIT: Ridership rose');
	await page.getByPlaceholder('type here').click({ button: 'right' });
	await page.getByRole('button', { name: 'Generate analytics' }).click();
	await page.getByRole('button', { name: 'Generate responses' }).click();
	await expect(page.getByLabel('Generated analytics')).toHaveValue('Compare baseline ridership.');
});

test('unchanged rooms are not resent, and bad codes and full rooms are refused', async ({
	request
}) => {
	const post = (data: object, token = '') =>
		request.post(BASE + '/api/round', { headers: { origin: BASE, 'x-round-token': token }, data });
	const host = await (await post({ action: 'create', name: 'Host' })).json();
	const headers = { 'x-round-code': host.code, 'x-round-token': host.token };
	const room = await (await request.get(BASE + '/api/round', { headers })).json();
	const again = await request.get(BASE + '/api/round', {
		headers: { ...headers, 'x-round-version': room.version }
	});
	expect(await again.json()).toEqual({ unchanged: true });
	const unknown = await post({ action: 'join', name: 'P', code: '0'.repeat(20) });
	expect(unknown.status()).toBe(410);
	expect((await unknown.json()).error).toMatch(/not found/);
	for (let i = 0; i < 11; i++)
		expect((await post({ action: 'join', name: `P${i}`, code: host.code })).status()).toBe(200);
	expect((await post({ action: 'join', name: 'Extra', code: host.code })).status()).toBe(409);
});

test('simultaneous writes to one room are all kept', async ({ request }) => {
	const post = (data: object, token = '') =>
		request.post(BASE + '/api/round', { headers: { origin: BASE, 'x-round-token': token }, data });
	const host = await (await post({ action: 'create', name: 'Host' })).json();
	const joins = await Promise.all(
		Array.from({ length: 11 }, (_, i) => post({ action: 'join', name: `P${i}`, code: host.code }))
	);
	expect(joins.map((r) => r.status())).toEqual(Array(11).fill(200));
	const tokens = [
		host.token,
		...(await Promise.all(joins.map((r) => r.json()))).map((r) => r.token)
	];
	const drops = await Promise.all(
		tokens.map((token, i) =>
			post({ action: 'drop', code: host.code, name: `Doc ${i}`, text: 'x' }, token)
		)
	);
	expect(drops.map((r) => r.status())).toEqual(Array(12).fill(200));
	const headers = { 'x-round-code': host.code, 'x-round-token': host.token };
	const room = await (await request.get(BASE + '/api/round', { headers })).json();
	expect(room.docs).toHaveLength(12);
});

test('a reload keeps the flow and the seat, and an ended round says so', async ({
	page,
	request
}) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await page.getByPlaceholder('type here').fill('Survives a reload');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByLabel('Your display name').fill('Host');
	await page.getByRole('button', { name: 'Create round' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	const code = await page.locator('dialog code').nth(0).innerText();
	page.on('dialog', (dialog) => dialog.accept());
	await page.reload();
	await expect(page.getByPlaceholder('type here')).toHaveValue('Survives a reload');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	await expect(page.locator('dialog code').nth(0)).toHaveText(code);
	const seat = await page.evaluate(() => JSON.parse(sessionStorage.getItem('flower-round')!));
	await request.post(BASE + '/api/round', {
		headers: { origin: BASE, 'x-round-token': seat.token },
		data: { action: 'leave', code }
	});
	await expect(page.getByText('That round has ended')).toBeVisible({ timeout: 10000 });
	await expect(page.getByRole('button', { name: 'Create round' })).toBeVisible();
});

test('a partner flow can be viewed on the main board without touching my own', async ({
	browser
}) => {
	const [me, sam] = await Promise.all([browser.newPage(), browser.newPage()]);
	const type = async (page: typeof me, text: string) => page.locator('textarea:focus').fill(text);
	for (const page of [me, sam]) await page.goto(BASE + '/app');
	await me.getByRole('button', { name: 'aff', exact: true }).click();
	await me.locator('.flow textarea').first().click();
	await type(me, 'Mine only');
	await me.getByRole('button', { name: 'Round Table' }).click();
	await me.getByLabel('Your display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	await me.getByRole('button', { name: 'Speech drop' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	for (const [flow, text] of [
		['aff', 'Sam case'],
		['neg', 'Sam turn']
	]) {
		await sam.getByRole('button', { name: flow, exact: true }).click();
		await sam.locator('.flow textarea').first().click();
		await type(sam, text);
	}
	await sam.getByRole('button', { name: 'Round Table' }).click();
	await sam.getByLabel('Your display name').fill('Sam');
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
	await sam.getByRole('button', { name: 'Join round' }).click();
	await sam.getByRole('button', { name: 'Speech drop' }).click();
	await sam.getByRole('button', { name: 'Close', exact: true }).click();
	const sides = me.getByRole('group', { name: 'Whose flow' });
	await sides.getByRole('button', { name: 'Sam' }).click({ timeout: 10000 });
	await expect(me.locator('.partner-board textarea').first()).toHaveValue('Sam case');
	await me.getByRole('button', { name: 'Neg', exact: true }).click();
	await expect(me.locator('.partner-board textarea').first()).toHaveValue('Sam turn');
	await me.keyboard.press('Control+n');
	await sides.getByRole('button', { name: 'Alex' }).click();
	await expect(me.locator('.flow textarea')).toHaveValue('Mine only');
	await sides.getByRole('button', { name: 'Sam' }).click();
	await sam.getByRole('button', { name: 'Round Table' }).click();
	await sam.getByRole('button', { name: 'Leave round' }).click();
	await expect(me.locator('.flow textarea')).toHaveValue('Mine only', { timeout: 10000 });
	await me.reload();
	await expect(sides.getByRole('button', { name: 'Alex' })).toBeVisible();
	await expect(sides.getByRole('button', { name: 'Sam' })).toHaveCount(0);
});

test('partners can edit each other and neither side loses words', async ({ browser }) => {
	const [me, sam] = await Promise.all([browser.newPage(), browser.newPage()]);
	const errors: string[] = [];
	for (const page of [me, sam]) {
		page.on('pageerror', (e) => errors.push(e.message));
		// Keep this test on the pre-lock sync path. The beta lock has its own test.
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
		await page.locator('textarea:focus').fill(page === me ? 'Mine' : 'Sam case');
	}
	await me.getByRole('button', { name: 'Round Table' }).click();
	await me.getByLabel('Your display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	await me.getByRole('button', { name: 'Speech drop' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	await sam.getByRole('button', { name: 'Round Table' }).click();
	await sam.getByLabel('Your display name').fill('Sam');
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
	await sam.getByRole('button', { name: 'Join round' }).click();
	await sam.getByRole('button', { name: 'Speech drop' }).click();
	await sam.getByRole('button', { name: 'Close', exact: true }).click();
	await sam.locator('body').click({ position: { x: 3, y: 3 } });
	await me
		.getByRole('group', { name: 'Whose flow' })
		.getByRole('button', { name: 'Sam' })
		.click({ timeout: 10000 });
	const theirs = me.locator('.partner-board textarea');
	const samBoxes = sam.locator('.flow textarea');
	await theirs.first().fill('Sam case, edited');
	await theirs.first().blur();
	await expect(samBoxes.first()).toHaveValue('Sam case, edited', { timeout: 10000 });
	// reply, then argument below
	await theirs.first().click();
	await me.keyboard.press('Shift+Enter');
	await expect(theirs).toHaveCount(2);
	await me.keyboard.type('my response');
	await expect(samBoxes).toHaveCount(2, { timeout: 10000 });
	await expect(samBoxes.nth(1)).toHaveValue('my response', { timeout: 10000 });
	await theirs.first().click();
	await me.keyboard.press('Enter');
	await me.keyboard.type('second argument');
	await expect(samBoxes).toHaveCount(3, { timeout: 10000 });
	await expect(samBoxes.nth(2)).toHaveValue('second argument', { timeout: 10000 });
	// the owner changes a box while I have it open: both versions survive
	await theirs.nth(2).click();
	await samBoxes.nth(2).fill('owner words');
	await sam.locator('body').click({ position: { x: 3, y: 3 } });
	await me.keyboard.press('End');
	await me.keyboard.type(' plus mine');
	await me.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Sam' }).click();
	await theirs.nth(2).blur();
	await expect(samBoxes.nth(2)).toHaveValue(/owner words.*plus mine/, { timeout: 10000 });
	await expect(theirs.nth(2)).toHaveValue(/owner words.*plus mine/, { timeout: 10000 });
	await theirs.nth(2).click();
	await me.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(samBoxes).toHaveCount(2, { timeout: 10000 });
	// a comment pinned to their argument reaches them, and their answer to it comes back
	await theirs.nth(1).click();
	await me.getByRole('button', { name: 'Note', exact: true }).click();
	await me.getByLabel('Note on this argument').fill('read the card here');
	await me.getByLabel('Note on this argument').blur();
	await expect(sam.locator('.flow .note')).toHaveText('read the card here', { timeout: 10000 });
	await sam.locator('.flow .note').click();
	await sam.getByLabel('Note', { exact: true }).fill('read the card here. done');
	await sam.getByRole('button', { name: 'Done' }).click();
	await expect(me.locator('.partner-board .note')).toHaveText('read the card here. done', {
		timeout: 10000
	});
	await me.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Alex' }).click();
	await expect(me.locator('.flow textarea')).toHaveValue('Mine');
	expect(errors).toEqual([]);
});

test('speech drop reads PDFs and Word files', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByLabel('Your display name').fill('Alex');
	await page.getByRole('button', { name: 'Create round' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	const input = page.getByLabel('Choose a speech file');
	await input.setInputFiles('test-files/scan.pdf');
	await expect(page.getByText('No text in that PDF', { exact: false })).toBeVisible();
	for (const file of ['round-sample.pdf', 'round-sample.docx']) {
		await input.setInputFiles('test-files/' + file);
		await expect(page.getByLabel('Title')).toHaveValue(file);
		await page.getByRole('button', { name: 'Share speech with room' }).click();
		await expect(page.locator('article').getByText(file, { exact: true })).toBeVisible();
	}
	const pdf = page.locator('article', { hasText: 'round-sample.pdf' });
	await pdf.getByRole('button', { name: 'Read speech' }).click();
	await expect(pdf.locator('pre')).toContainText('Ridership rose 14 percent');
	await expect(pdf.locator('pre')).toContainText('Expansion creates construction');
	const download = page.waitForEvent('download');
	await pdf.getByRole('button', { name: 'Download text' }).click();
	expect((await download).suggestedFilename()).toBe('round-sample.txt');
	for (const [file, label] of [
		['round-sample.pdf', 'Download PDF'],
		['round-sample.docx', 'Download Word file']
	]) {
		const got = page.waitForEvent('download');
		await page.locator('article', { hasText: file }).getByRole('button', { name: label }).click();
		const saved = await got;
		expect(saved.suggestedFilename()).toBe(file);
		expect(readFileSync(await saved.path()).equals(readFileSync('test-files/' + file))).toBe(true);
	}
});

test('original files stay inside the round, survive chunking and have a room limit', async ({
	request
}) => {
	const post = async (data: object, headers: Record<string, string> = {}) =>
		(
			await request.post(BASE + '/api/round', { headers: { origin: BASE, ...headers }, data })
		).json();
	const host = await post({ action: 'create', name: 'Host' });
	const other = await post({ action: 'create', name: 'Other' });
	const drop = (name: string, content: Buffer) =>
		request.post(BASE + '/api/round', {
			headers: { origin: BASE, 'x-round-token': host.token },
			multipart: {
				data: JSON.stringify({ action: 'drop', code: host.code, name, text: 'words' }),
				file: { name, mimeType: 'application/pdf', buffer: content }
			}
		});
	const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(9_000_000)]);
	const first = await drop('big.pdf', big);
	expect(first.status()).toBe(200);
	const id = (await first.json()).ownId;
	const get = (room: { code: string; token: string }) =>
		request.get(BASE + '/api/round/file?id=' + id, {
			headers: { 'x-round-code': room.code, 'x-round-token': room.token }
		});
	const got = await get(host);
	expect(got.headers()['content-disposition']).toContain('big.pdf');
	expect((await got.body()).equals(big)).toBe(true);
	expect((await get({ code: host.code, token: other.token })).status()).toBe(401);
	expect((await get(other)).status()).toBe(404);
	expect((await drop('fake.pdf', Buffer.from('<html>'))).status()).toBe(400);
	expect((await drop('page.html', Buffer.from('%PDF'))).status()).toBe(400);
	expect(
		(await drop('huge.pdf', Buffer.concat([big, randomBytes(2_000_000)]))).status()
	).toBeGreaterThanOrEqual(400);
	expect((await drop('two.pdf', big)).status()).toBe(200);
	const third = await drop('three.pdf', big);
	expect((await third.json()).error).toContain('out of file space');
});

test('a speech can be up to 200,000 characters', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByLabel('Your display name').fill('Alex');
	await page.getByRole('button', { name: 'Create round' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	const input = page.getByLabel('Choose a speech file');
	const file = (length: number) => ({
		name: 'long.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from('a'.repeat(length))
	});
	await input.setInputFiles(file(200_001));
	await expect(page.getByText('200,001 of 200,000 characters', { exact: false })).toBeVisible();
	await input.setInputFiles(file(200_000));
	await page.getByRole('button', { name: 'Share speech with room' }).click();
	await expect(page.locator('article').getByText('long.txt', { exact: true })).toBeVisible();
});

test('deleting a written flow asks first and can be undone', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await page.locator('.flow textarea').first().click();
	await page.locator('textarea:focus').fill('whole aff case');
	const title = page.getByPlaceholder('type name here');
	const trash = async () => {
		const box = (await title.boundingBox())!;
		await page.mouse.click(box.x + box.width + 18, box.y + box.height / 2);
	};
	page.once('dialog', (d) => d.dismiss());
	await trash();
	await expect(page.locator('.flow textarea').first()).toHaveValue('whole aff case');
	page.once('dialog', (d) => d.accept());
	await trash();
	await expect(page.locator('.flow textarea')).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(page.locator('.flow textarea').first()).toHaveValue('whole aff case');
	page.once('dialog', (d) => d.accept());
	await trash();
	await expect(page.locator('.flow textarea')).toHaveCount(0);
	await page.keyboard.press('Control+z');
	await expect(page.locator('.flow textarea').first()).toHaveValue('whole aff case');
});

test('a wrong file leaves the flows alone, and blank names are refused', async ({
	page,
	request
}) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await page.locator('.flow textarea').first().click();
	await page.locator('textarea:focus').fill('keep me');
	page.on('dialog', (d) => d.accept());
	for (const content of [
		'not json',
		'{"x":1}',
		'{"nodes":null,"version":1}',
		'{"nodes":{},"version":1}',
		'[]'
	]) {
		await page.locator('#uploadId').setInputFiles({
			name: 'bad.json',
			mimeType: 'application/json',
			buffer: Buffer.from(content)
		});
		await expect(page.getByText("That file isn't a flow", { exact: false })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.locator('.flow textarea').first()).toHaveValue('keep me');
	}
	for (const name of ['\u200b\u200b', '\u3164', '  ']) {
		const res = await request.post(BASE + '/api/round', {
			headers: { origin: BASE },
			data: { action: 'create', name }
		});
		expect(res.status()).toBe(400);
	}
});

test('partners typing in one card do not double it', async ({ browser }) => {
	const [me, sam] = await Promise.all([browser.newPage(), browser.newPage()]);
	for (const page of [me, sam]) {
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).click();
		await page.locator('.flow textarea').first().click();
		await page.locator('textarea:focus').fill(page === me ? 'Mine' : 'Econ');
	}
	await me.getByRole('button', { name: 'Round Table' }).click();
	await me.getByLabel('Your display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	await me.getByRole('button', { name: 'Speech drop' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	await sam.getByRole('button', { name: 'Round Table' }).click();
	await sam.getByLabel('Your display name').fill('Sam');
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
	await sam.getByRole('button', { name: 'Join round' }).click();
	await sam.getByRole('button', { name: 'Speech drop' }).click();
	await sam.getByRole('button', { name: 'Close', exact: true }).click();
	await me
		.getByRole('group', { name: 'Whose flow' })
		.getByRole('button', { name: 'Sam' })
		.click({ timeout: 10000 });
	const theirs = me.locator('.partner-board textarea').first();
	const own = sam.locator('.flow textarea').first();
	await theirs.click();
	await me.keyboard.press('End');
	await me.keyboard.type(' jobs go up', { delay: 60 });
	// one person edits a card at a time: the owner is told, and can't type over it
	if (process.env.VITE_ENGINE)
		await expect(sam.locator('.flow').getByText('Alex', { exact: true })).toBeVisible();
	await me.locator('body').click({ position: { x: 3, y: 3 } });
	await expect(own).toHaveValue('Econ jobs go up', { timeout: 15000 });
	// wait for the card to be free again
	await expect(sam.locator('.flow').getByText('Alex', { exact: true })).toHaveCount(0, { timeout: 10000 });
	// typed straight away, before the saved copy may have landed: nothing is dropped
	await own.click();
	await sam.keyboard.press('End');
	await sam.keyboard.type(' is strong', { delay: 60 });
	await expect(own).toBeFocused();
	await expect(own).toHaveValue('Econ jobs go up is strong', { timeout: 15000 });
	await sam.locator('body').click({ position: { x: 3, y: 3 } });
	await me.waitForTimeout(9000);
	const final = await own.inputValue();
	expect(final.match(/Econ/g)).toHaveLength(1);
	for (const word of ['strong', 'jobs']) expect(final).toContain(word);
	await expect(theirs).toHaveValue(final);
});

test('one device cannot keep making rounds', async ({ request }) => {
	const make = async () =>
		(
			await request.post(BASE + '/api/round', {
				headers: { origin: BASE, 'x-device': 'spam-test' },
				data: { action: 'create', name: 'x' }
			})
		).status();
	const results = [];
	for (let i = 0; i < 7; i++) results.push(await make());
	expect(results).toEqual([200, 200, 200, 200, 200, 429, 429]);
});

test('saved flows are never auto-deleted, and a full browser says so', async ({ page }) => {
	await page.addInitScript(() => {
		if (sessionStorage.getItem('seeded')) return;
		sessionStorage.setItem('seeded', '1');
		const index: Record<string, unknown> = {};
		for (let i = 0; i < 30; i++) {
			index['flow:old' + i] = { created: '2026-01-01', modified: '2026-01-01', flowInfos: [] };
			localStorage.setItem('flow:old' + i, '{}');
		}
		localStorage.setItem('savedFlows', JSON.stringify(index));
	});
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: '+ New flow' }).click();
	await page.locator('.flow textarea').first().click();
	await page.locator('textarea:focus').fill('flow number 31');
	const count = () =>
		page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('savedFlows')!)).length);
	await page.waitForTimeout(5500);
	await page.locator('textarea:focus').fill('flow number 31, more');
	await page.keyboard.press('Enter'); // a new box, which is when the app saves
	await expect.poll(count).toBe(31);
	await page.evaluate(() => {
		let size = 1_000_000;
		for (let i = 0; size > 10; i++) {
			try {
				localStorage.setItem('filler' + i, 'x'.repeat(size));
			} catch {
				size = Math.floor(size / 2);
			}
		}
	});
	await page.waitForTimeout(5500);
	await page.locator('.flow textarea').first().fill('typed while the browser is full '.repeat(20));
	await page.keyboard.press('Enter');
	await expect(
		page.getByText('Not saved: this browser is out of space', { exact: false })
	).toBeVisible();
	page.on('dialog', (d) => d.accept());
	await page.reload();
	await expect(page.locator('.flow textarea').first()).toHaveValue(
		/typed while the browser is full/
	);
	expect(await count()).toBe(31);
});

test('a running timer shows while the clock is closed, and the beep is opt-in', async ({
	page
}) => {
	await page.addInitScript(() => {
		const w = window as unknown as { tones: number };
		w.tones = 0;
		const start = OscillatorNode.prototype.start;
		OscillatorNode.prototype.start = function (when?: number) {
			w.tones++;
			start.call(this, when);
		};
	});
	const tones = () => page.evaluate(() => (window as unknown as { tones: number }).tones);
	await page.clock.install();
	await page.goto(BASE + '/app');
	const open = page.locator('.timer .buttons button').first();
	await open.click();
	const beep = page.getByRole('button', { name: 'Annoying beep' });
	await expect(beep).toHaveAttribute('aria-pressed', 'false');
	const speech = page.locator('div.over + div.timer');
	const play = speech.locator('button').first();
	await play.click();
	await open.click();
	const mini = page.getByRole('button', { name: /timer, .* left/ });
	await page.clock.runFor(5000);
	await expect(mini).toContainText(/0[0-9]:5[0-9]/);
	// off by default: time runs out quietly
	await page.clock.fastForward('10:00');
	await page.clock.runFor(1000);
	await expect(mini).toContainText('00:00');
	expect(await tones()).toBe(0);
	await mini.click();
	await beep.click();
	await speech.locator('button').last().click();
	await play.click();
	await open.click();
	await page.clock.fastForward('10:00');
	await page.clock.runFor(1000);
	await expect.poll(tones).toBeGreaterThan(0);
	await mini.click();
	await speech.locator('button').last().click();
	const after = await tones();
	await page.clock.runFor(5000);
	expect(await tones()).toBe(after);
});

test('desktop shortcuts run the clocks, switch flows and save', async ({ page }) => {
	await page.goto(BASE + '/app');
	const add = page.locator('button.palette-accent').filter({ hasText: /aff/i }).first();
	await add.click();
	await page.keyboard.press('Enter');
	await page.keyboard.type('first');
	await add.click();
	await page.keyboard.press('Enter');
	await page.keyboard.type('second');
	await page.keyboard.press('Alt+Digit1');
	await expect(page.locator('.flow textarea')).toHaveValue('first');
	await page.keyboard.press('Alt+KeyS');
	await expect(page).toHaveTitle(/^0\d:\d\d AC - Round Table$/);
	// opening the menu shows the same clock still ticking, and pausing it works from the keys
	await page.locator('.timer .buttons button').first().click();
	const digits = page.locator('div.over + div.timer input.seconds');
	const before = await digits.inputValue();
	await expect.poll(() => digits.inputValue()).not.toBe(before);
	await page.keyboard.press('Alt+KeyS');
	const stopped = await digits.inputValue();
	await page.waitForTimeout(1300);
	await expect(digits).toHaveValue(stopped);
	await expect(page).not.toHaveTitle(/AC - /);
	await page.keyboard.press('Alt+KeyS');
	await expect.poll(() => digits.inputValue()).not.toBe(stopped);
	const saved = page.waitForEvent('download');
	await page.keyboard.press('ControlOrMeta+KeyS');
	expect((await saved).suggestedFilename()).toMatch(/json$/);
	await page.keyboard.press('ControlOrMeta+Slash');
	await expect(page.getByText('Start or pause the speech timer')).toBeVisible();
});

test('shift-click picks cards to move and delete, and one undo brings them back', async ({
	page
}) => {
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent').filter({ hasText: /aff/i }).first().click();
	await page.keyboard.press('Enter');
	for (const [i, word] of ['one', 'two', 'three'].entries()) {
		if (i) await page.keyboard.press('Enter');
		await page.keyboard.type(word);
	}
	const cards = page.locator('.flow textarea');
	const values = () => cards.evaluateAll((all) => all.map((a) => (a as HTMLTextAreaElement).value));
	await expect.poll(values).toEqual(['one', 'two', 'three']);
	await cards.nth(0).click({ modifiers: ['Shift'] });
	await expect(page.getByRole('toolbar', { name: 'Picked cards' })).toContainText('1 picked');
	await page.getByRole('button', { name: 'Move', exact: true }).click();
	await cards.nth(1).click();
	await expect.poll(values).toEqual(['two', 'one', 'three']);
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(values).toEqual(['one', 'two', 'three']);
	await cards.nth(0).click({ modifiers: ['Shift'] });
	await cards.nth(1).click({ modifiers: ['Shift'] });
	await page
		.getByRole('toolbar', { name: 'Picked cards' })
		.getByRole('button', { name: 'Delete' })
		.click();
	await expect.poll(values).toEqual(['three']);
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(values).toEqual(['one', 'two', 'three']);
});

test('columns resize, presentation hides the tools, backups restore, the timer pops out', async ({
	page
}) => {
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent').filter({ hasText: /aff/i }).first().click();
	await page.keyboard.type('Keep me');
	await page.keyboard.press('Enter');
	await page.keyboard.type('a card');
	const header = page.locator('.speech-header').first();
	const wide = (await header.boundingBox())!.width;
	const handle = (await header.locator('.resize').boundingBox())!;
	await page.mouse.move(handle.x + 4, handle.y + 10);
	await page.mouse.down();
	await page.mouse.move(handle.x + 124, handle.y + 10, { steps: 5 });
	await page.mouse.up();
	await expect.poll(async () => (await header.boundingBox())!.width).toBeGreaterThan(wide + 100);
	expect((await page.locator('.speech-column').first().boundingBox())!.width).toBeGreaterThan(
		wide + 100
	);
	expect((await page.locator('.flow textarea').boundingBox())!.width).toBeGreaterThan(wide + 60);
	await header.locator('.resize').dblclick();
	await expect.poll(async () => (await header.boundingBox())!.width).toBeLessThan(wide + 5);

	await page.getByRole('button', { name: 'More', exact: true }).click();
	await page.getByRole('button', { name: /^Presentation mode/ }).click();
	await expect(page.locator('.sidebar')).toBeHidden();
	await page.getByRole('button', { name: /Exit presentation/ }).click();
	await expect(page.locator('.sidebar')).toBeVisible();

	await page.locator('.timer .buttons button').first().click();
	const popup = page.waitForEvent('popup');
	await page.evaluate(() =>
		Object.defineProperty(window, 'documentPictureInPicture', { value: undefined })
	);
	await page.getByRole('button', { name: 'Pop out timer' }).click();
	const small = await popup;
	await small.getByRole('button', { name: /AC/ }).click();
	await expect(small.getByRole('button', { name: /AC/ })).toContainText(/0[34]:5\d/);
	await expect(page).toHaveTitle(/AC - Round Table/);
});

test('a folder backup is written, and a download of everything can be opened again', async ({
	page
}) => {
	// the browser's private file system stands in for the folder picker
	await page.addInitScript(() => {
		(window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = () =>
			navigator.storage.getDirectory();
	});
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent').filter({ hasText: /aff/i }).first().click();
	await page.keyboard.type('Backed up');
	await page.keyboard.press('Enter');
	await page.keyboard.type('a card');
	const file = page
		.locator('button')
		.filter({ has: page.locator('svg') })
		.nth(2);
	await file.click();
	await page.getByRole('button', { name: 'Back up to a folder...' }).click();
	const read = () =>
		page.evaluate(async () => {
			const root = await navigator.storage.getDirectory();
			const all: string[] = [];
			for await (const [name, handle] of (
				root as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }
			).entries())
				if (name.startsWith('round-table')) all.push(await (await handle.getFile()).text());
			return all.join();
		});
	await expect.poll(read, { timeout: 10000 }).toContain('a card');
	await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
	await page.reload();
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('savedFlows')))
		.toContain('Backed up');
	await file.click();
	const saved = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download all saved flows' }).click();
	const path = await (await saved).path();
	await page.evaluate(() => localStorage.clear());
	await page.locator('#uploadId').setInputFiles(path!);
	await expect(page.getByText(/Brought back 1 saved flow\./)).toBeVisible();
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('savedFlows')))
		.toContain('Backed up');
});

async function blockFile() {
	const { default: JSZip } = await import('jszip');
	const style = (id: number) =>
		`<w:style w:type="paragraph" w:styleId="Heading${id}"><w:name w:val="heading ${id}"/></w:style>`;
	const run = (text: string, lit = false) =>
		`<w:r>${
			lit ? '<w:rPr><w:highlight w:val="cyan"/></w:rPr>' : ''
		}<w:t xml:space="preserve">${text}</w:t></w:r>`;
	const para = (runs: string, level = 0) =>
		`<w:p>${level ? `<w:pPr><w:pStyle w:val="Heading${level}"/></w:pPr>` : ''}${runs}</w:p>`;
	const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
	const zip = new JSZip();
	zip.file('word/styles.xml', `<w:styles ${ns}>${[1, 2, 3, 4].map(style).join('')}</w:styles>`);
	zip.file(
		'word/document.xml',
		`<w:document ${ns}><w:body>${[
			para(run('Contention one'), 2),
			para(run('Trains cut traffic'), 4),
			para(run('Rivera 25, professor of planning, https://example.org/a')),
			para(
				run('A long study found that ') +
					run('ridership rose', true) +
					run(' in most cities and ') +
					run('roads cleared', true)
			),
			para(run('Buses are cheaper'), 1),
			para(run('Okafor 24, transit analyst, https://example.org/b')),
			para(run('Costs were ') + run('half as high', true) + run(' per rider.')),
			para(run('No link: the plan is narrow.'), 4)
		].join('')}</w:body></w:document>`
	);
	return {
		name: 'blocks.docx',
		mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		buffer: await zip.generateAsync({ type: 'nodebuffer' })
	};
}

test('a Verbatim block file is read by its cards and highlighting', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await page.getByLabel(/Upload a block file/).setInputFiles(await blockFile());
	await expect(page.getByText('Read as Verbatim: 3 cards.')).toBeVisible();
	await page.getByRole('button', { name: 'Tick every highlighted card' }).click();
	await expect(page.getByLabel('Speech draft')).toHaveValue(
		/Trains cut traffic\nRivera 25\n\nridership rose roads cleared\n\n\nBuses are cheaper\nOkafor 24\n\nhalf as high/
	);
	// an analytic has no evidence under it: the tag is the whole thing
	await page.getByLabel(/No link/).check();
	await expect(page.getByLabel('Speech draft')).toHaveValue(/No link: the plan is narrow\./);
	await expect(page.getByLabel('Speech draft')).not.toHaveValue(/nothing highlighted/);
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download draft' }).click();
	expect((await download).suggestedFilename()).toMatch(/\.txt$/);
});

test('cards sit under the answer they back, and the order and wording are mine to change', async ({
	page
}) => {
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent-secondary').filter({ hasText: /neg/i }).first().click();
	await page.keyboard.type('Their case');
	await page.keyboard.press('Enter');
	const answers = ['Ridership proves trains work', 'Buses cost far less per rider'];
	for (const [i, text] of answers.entries()) {
		if (i) await page.keyboard.press('Enter');
		await page.keyboard.type(text);
		await page.waitForTimeout(150);
	}
	for (const text of answers) {
		const at = await page
			.locator('.flow textarea')
			.evaluateAll((all, v) => all.findIndex((t) => (t as HTMLTextAreaElement).value === v), text);
		await page.locator('.flow textarea').nth(at).click({ button: 'right' });
		await page.getByRole('button', { name: 'Read in speech' }).click();
		await expect(page.locator('dialog.prep-menu')).toHaveCount(0);
	}
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await page.getByLabel(/Upload a block file/).setInputFiles(await blockFile());
	await page.getByRole('button', { name: 'Tick every highlighted card' }).click();
	const draft = page.getByRole('textbox', { name: 'Speech draft' });
	await expect(draft).toHaveValue(
		/Ridership proves trains work\n+Trains cut traffic\nRivera 25\n\nridership rose roads cleared\n+Buses cost far less per rider\n+Buses are cheaper/
	);
	await expect(draft).not.toHaveValue(/EVIDENCE|SELECTED BLOCKS|A long study/);
	await page.getByLabel('Answer 1 text').fill('First, ridership.');
	// drag the second answer's card to the top
	const grip = page.getByRole('button', { name: 'Drag Card 4' });
	await grip.scrollIntoViewIfNeeded();
	await page.setViewportSize({ width: 1280, height: 1100 });
	const from = (await grip.boundingBox())!;
	const top = (await page
		.getByRole('list', { name: 'Speech order' })
		.locator('li')
		.first()
		.boundingBox())!;
	await page.mouse.move(from.x + 8, from.y + 8);
	await page.mouse.down();
	await page.mouse.move(from.x + 8, top.y + 5, { steps: 25 });
	await page.mouse.up();
	await expect(draft).toHaveValue(
		/review before reading\n+Buses are cheaper[^]*First, ridership\./
	);
	await page.getByRole('button', { name: 'Move Card 1 down' }).click();
	await expect(draft).toHaveValue(/review before reading\n+First, ridership\.\n+Buses are cheaper/);
	await page.getByRole('button', { name: 'Remove Card 2' }).click();
	await expect(draft).not.toHaveValue(/Buses are cheaper/);
	// flow answers, their order and wording all come back after a reload
	await page.waitForTimeout(1000);
	const before = await draft.inputValue();
	page.on('dialog', (d) => d.accept());
	await page.reload();
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await expect(draft).toHaveValue(before);
});

test('the question mark opens a help center', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.locator('.header').getByRole('button').first().click();
	await page.getByText('How do I use the Speech builder?').click();
	await expect(page.getByText('No AI writes anything.', { exact: false })).toBeVisible();
	if (process.env.HELP_SHOT) {
		await page.screenshot({ path: '/tmp/sp/help-desk.png' });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.waitForTimeout(1200);
		await page.screenshot({ path: '/tmp/sp/help-phone.png' });
	}
});

test('the app opens and works with no signal, and catches up afterwards', async ({ browser }) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(BASE + '/app');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByLabel('Your display name').fill('Alex');
	await page.getByRole('button', { name: 'Create round' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	await expect(page.getByRole('button', { name: 'Leave round' })).toBeVisible();
	await context.setOffline(true);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Offline' })).toBeVisible();
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	// the seat is kept, and a speech shared now waits its turn
	await page.getByRole('button', { name: 'or drop text' }).click();
	await page.getByLabel('Title').fill('Offline speech');
	await page.getByLabel('Speech text').fill('Written with no signal.');
	await page.getByRole('button', { name: 'Share speech with room' }).click();
	await expect(page.getByText('will send when you', { exact: false })).toBeVisible();
	// readers that load on demand are already on the device
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await page.getByLabel(/Upload a block file/).setInputFiles('test-files/round-sample.docx');
	await expect(page.getByText('round-sample.docx.', { exact: false })).toBeVisible();
	await page.getByRole('button', { name: 'Speech drop' }).click();
	await context.setOffline(false);
	await expect(page.locator('article').getByText('Offline speech', { exact: true })).toBeVisible({
		timeout: 15000
	});
	await context.close();
});

async function docx(body: string[]) {
	const { default: JSZip } = await import('jszip');
	const zip = new JSZip();
	zip.file(
		'word/document.xml',
		`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join(
			''
		)}</w:body></w:document>`
	);
	zip.file(
		'word/styles.xml',
		`<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${[1, 2, 3, 4]
			.map((n) => `<w:style w:styleId="Heading${n}"><w:name w:val="heading ${n}"/></w:style>`)
			.join('')}</w:styles>`
	);
	return {
		name: 'big.docx',
		mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		buffer: await zip.generateAsync({ type: 'nodebuffer' })
	};
}
const r = (text: string, lit = false) =>
	`<w:r>${
		lit ? '<w:rPr><w:highlight w:val="yellow"/></w:rPr>' : ''
	}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const par = (runs: string, level = 0) =>
	`<w:p>${level ? `<w:pPr><w:pStyle w:val="Heading${level}"/></w:pPr>` : ''}${runs}</w:p>`;

test('a big block file ticks in full, reads cut words whole, skips the front page and survives a reload', async ({
	page
}) => {
	const body = [par(r('INTERNAL USE ONLY')), par(r('AT: Economy---2NC 35')), par(r('Block'), 1)];
	for (let i = 1; i <= 250; i++)
		body.push(
			par(r(`Point ${i}`), 4),
			par(r('Rivera 25, professor, https://example.org/a')),
			par(
				r('The ') +
					r('U', true) +
					r('nited ') +
					r('S', true) +
					r('tates ') +
					r('econ', true) +
					r('omy ') +
					r('grew', true) +
					r(` in 20`) +
					r('26', true)
			)
		);
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await page.getByLabel(/Upload a block file/).setInputFiles(await docx(body));
	await expect(page.getByText('Read as Verbatim: 250 cards.')).toBeVisible();
	await page.getByRole('button', { name: 'Tick every highlighted card (250)' }).click();
	const draft = page.getByRole('textbox', { name: 'Speech draft' });
	await expect(draft).toHaveValue(/Point 250\nRivera 25\n\nUS economy grew 26/);
	await expect(draft).not.toHaveValue(/INTERNAL USE/);
	await expect(page.getByRole('list', { name: 'Speech order' }).locator('li')).toHaveCount(60);
	await page.getByRole('button', { name: /Show more/ }).click();
	await expect(page.getByRole('list', { name: 'Speech order' }).locator('li')).toHaveCount(160);
	await page.getByLabel('Card 1 text').fill('My own words');
	await page.getByRole('button', { name: 'Move Card 1 down' }).click();
	await page.waitForTimeout(600);
	await page.reload();
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await expect(page.getByLabel('Card 2 text')).toHaveValue('My own words');
	await expect(draft).toHaveValue(/Point 250/);
	page.once('dialog', (d) => d.accept());
	await page.getByRole('button', { name: 'Clear builder' }).click();
	await page.reload();
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'Speech builder' }).click();
	await expect(draft).toHaveCount(0);
});

test('the 13th chair opens with its code and packs a request', async ({ page }) => {
	// the word itself stays out of the repo: SEAT_CODE=... npm run test:round
	test.skip(!process.env.SEAT_CODE, 'set SEAT_CODE to run');
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent-secondary').filter({ hasText: /neg/i }).first().click();
	await page.keyboard.type('Their case');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Trains cut traffic');
	await page.getByRole('button', { name: 'Round Table' }).click();
	await page.getByRole('button', { name: 'An empty chair' }).click();
	await page.getByLabel('Secret code').fill('nope');
	await expect(page.getByText('The master seat')).toHaveCount(0);
	await page.getByLabel('Secret code').fill(process.env.SEAT_CODE!.toUpperCase());
	await expect(page.getByText('The master seat')).toBeVisible();
	await expect(page.getByText('Generate analytics')).toHaveCount(0);
	const link = page.getByRole('link', { name: 'Open a text to Instinct' });
	await expect(link).toHaveAttribute('href', /^sms:\+14158251025\?&body=.*Trains%20cut%20traffic/);
	// a long one goes as a file, with a short text beside it
	await page.getByLabel('Add a block file').setInputFiles(await blockFile());
	await expect(page.getByLabel(/Cards to bring/)).toBeVisible();
	await page.getByLabel(/Cards to bring/).selectOption('highlighted');
	await page.getByLabel('Message Instinct').fill('answer this. '.repeat(100));
	await expect(link).toHaveAttribute('href', /File%20attached/);
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download the file' }).click();
	const { readFile } = await import('fs/promises');
	const text = await readFile(await (await download).path(), 'utf8');
	expect(text).toContain('Wanted: preflow');
	expect(text).toContain('Trains cut traffic');
	expect(text).toContain('ridership rose');
});

test('home goes to the start screen and keeps the flows', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent-secondary').filter({ hasText: /neg/i }).first().click();
	await page.keyboard.type('Keep me');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Still here');
	await page.getByRole('button', { name: 'Home', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'saved flows' })).toBeVisible();
	// the tab brings it straight back
	await page.locator('.sidebar').getByRole('button', { name: 'Keep me', exact: true }).click();
	await expect(page.getByPlaceholder('type here')).toHaveValue('Still here');
	// and so does the saved list
	await page.getByRole('button', { name: 'Home', exact: true }).click();
	await page
		.locator('.prelude')
		.getByRole('button', { name: /^Keep me/ })
		.click();
	await expect(page.getByPlaceholder('type here')).toHaveValue('Still here');
	// opening a file leaves the old flow in the saved list
	const file = {
		nodes: {
			root: { value: { tag: 'root' }, level: -1, parent: null, children: ['f'] },
			f: {
				value: { tag: 'flow', content: 'From a file', invert: false, columns: ['AC', 'NC'] },
				level: 0,
				parent: 'root',
				children: []
			}
		},
		version: 1
	};
	page.on('dialog', (d) => d.accept());
	await page.waitForTimeout(5500);
	await page.locator('#uploadId').setInputFiles({
		name: 'flow.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify(file))
	});
	await expect(
		page.locator('.sidebar').getByRole('button', { name: 'From a file', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: 'Home', exact: true }).click();
	await expect(page.locator('.prelude').getByRole('button', { name: /^Keep me \d/ })).toBeVisible();
	await expect(
		page.locator('.prelude').getByRole('button', { name: /^From a file \d/ })
	).toBeVisible();
});

test('the home screen files flows into folders without losing any', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.locator('button.palette-accent-secondary').filter({ hasText: /neg/i }).first().click();
	await page.keyboard.type('Round one');
	await page.keyboard.press('Enter');
	await page.keyboard.type('First words');
	const home = page.getByRole('button', { name: 'Home', exact: true });
	const lib = page.locator('.prelude');
	await home.click();
	await lib.getByRole('button', { name: 'New folder' }).click();
	await lib.getByLabel('Folder name').fill('Spring');
	await lib.getByLabel('Folder name').press('Enter');
	await lib.getByRole('button', { name: 'Options for Round one' }).click();
	await lib.getByLabel('Move to').selectOption({ label: 'Spring' });
	await expect(lib.getByRole('group', { name: 'Flow Round one' })).toHaveCount(0);
	await lib.getByRole('button', { name: /^Spring/ }).click();
	await lib.getByRole('button', { name: 'Options for Round one' }).click();
	await lib.getByRole('button', { name: 'Rename' }).click();
	await lib.getByLabel('New name').fill('Quarterfinal');
	await lib.getByLabel('New name').press('Enter');
	await lib.getByRole('button', { name: 'Options for Quarterfinal' }).click();
	await lib.getByRole('button', { name: 'Make a copy' }).click();
	await expect(lib.getByRole('group', { name: 'Flow Quarterfinal (copy)' })).toBeVisible();
	// a new flow lands in this folder and leaves the others alone
	await lib.getByRole('button', { name: '+ New flow' }).click();
	await page.keyboard.type('Second set');
	await page.keyboard.press('Enter');
	await home.click();
	await expect(lib.getByRole('group', { name: 'Flow Second set' })).toBeVisible();
	await lib.getByRole('button', { name: /^Quarterfinal 9|^Quarterfinal \d/ }).click();
	await expect(page.getByPlaceholder('type here')).toHaveValue('First words');
	await page.reload();
	await home.click();
	await lib.getByRole('button', { name: /^Spring/ }).click();
	await lib.getByRole('button', { name: 'Options for Spring' }).count();
	await lib.getByRole('button', { name: 'My flows' }).click();
	await lib.getByRole('button', { name: 'Options for Spring' }).click();
	await lib.getByRole('button', { name: 'Remove folder, keep flows' }).click();
	for (const name of ['Quarterfinal', 'Quarterfinal (copy)', 'Second set'])
		await expect(lib.getByRole('group', { name: `Flow ${name}`, exact: true })).toBeVisible();
	await lib.getByRole('button', { name: 'Options for Quarterfinal (copy)' }).click();
	await lib.getByRole('button', { name: 'Move to trash' }).click();
	await expect(lib.getByRole('group', { name: 'Flow Quarterfinal (copy)' })).toHaveCount(0);
	// search looks inside flows too
	await lib.getByLabel('Search flows').fill('zzz');
	await expect(lib.getByText('Nothing matches that.')).toBeVisible();
	await lib.getByLabel('Search flows').fill('quarter');
	await expect(lib.getByRole('group', { name: 'Flow Quarterfinal' })).toBeVisible();
});

test('a partner cursor shows on the box they are in, and losing signal says so', async ({
	browser
}) => {
	const [me, sam] = await Promise.all([browser.newPage(), browser.newPage()]);
	for (const page of [me, sam]) await page.goto(BASE + '/app');
	await me.getByRole('button', { name: 'aff', exact: true }).click();
	await me.locator('.flow textarea').first().fill('Mine');
	await me.getByRole('button', { name: 'Round Table' }).click();
	await me.getByLabel('Your display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	await me.getByRole('button', { name: 'Speech drop' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	await sam.getByRole('button', { name: 'Round Table' }).click();
	await sam.getByLabel('Your display name').fill('Sam');
	await sam.getByLabel('Code', { exact: true }).fill(code + team);
	await sam.getByRole('button', { name: 'Join round' }).click();
	await sam.getByRole('button', { name: 'Speech drop' }).click();
	await sam.getByRole('button', { name: 'Close', exact: true }).click();
	await sam
		.getByRole('group', { name: 'Whose flow' })
		.getByRole('button', { name: /^Alex/ })
		.click({ timeout: 10000 });
	await sam.locator('.partner-board textarea').first().click();
	const mine = me.locator('.flow [data-box]').filter({ has: me.locator('textarea') });
	await expect
		.poll(() => mine.first().evaluate((el) => getComputedStyle(el, '::after').content), {
			timeout: 10000
		})
		.toContain('Sam');
	await expect(me.getByRole('group', { name: 'Whose flow' })).toContainText('Sam in AC');
	await me.screenshot({ path: 'test-results/presence.png' });
	await me.context().setOffline(true);
	await expect(me.getByText('Reconnecting…')).toBeVisible({ timeout: 10000 });
	await me.context().setOffline(false);
	await expect(me.getByText('Reconnecting…')).toBeHidden({ timeout: 15000 });
});

test('lock in hides what the round does not need, and survives a reload', async ({ browser }) => {
	const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).first().click();
	const lock = page.getByRole('button', { name: 'Lock in' });
	await lock.click();
	await page.reload();
	await expect(lock).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'Home' })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Round Table' })).toBeVisible();
	// phones have no arrow, and a locked window narrowed to phone size shows everything
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(lock).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Home' })).toBeVisible();
	await page.close();
});

test('the flow toolbar fits a phone without scrolling', async ({ browser }) => {
	for (const width of [320, 390]) {
		const page = await browser.newPage({ viewport: { width, height: 780 }, hasTouch: true });
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'aff', exact: true }).first().click();
		const bar = page.locator('.box-control');
		// the beta adds a highlighter
		await expect(bar.locator('button:visible')).toHaveCount(process.env.VITE_ENGINE ? 11 : 10);
		const right = await bar.evaluate((el) => ({
			scroll: el.scrollWidth - el.clientWidth,
			last: Math.max(
				...[...el.querySelectorAll('.showButtons button')].map(
					(b) => b.getBoundingClientRect().right
				)
			)
		}));
		expect(right.scroll).toBeLessThanOrEqual(0);
		expect(right.last).toBeLessThanOrEqual(width);
		await page.close();
	}
});

test('a note pinned to an argument survives a reload and can be removed', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await page.locator('.flow textarea').first().click();
	await page.locator('textarea:focus').fill('Economy advantage');
	await page.getByRole('button', { name: 'Speech prep options' }).click();
	await page.getByLabel('Note', { exact: true }).fill('judge liked this one');
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.locator('.flow .note')).toHaveText('judge liked this one');
	await page.waitForTimeout(1500);
	await page.reload();
	await expect(page.locator('.flow .note')).toHaveText('judge liked this one');
	await page.locator('.flow .note').click();
	await page.getByLabel('Note', { exact: true }).fill('');
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.locator('.flow .note')).toHaveCount(0);
});

test('a tournament keeps rounds, their RFDs and its own files', async ({ page }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await page.locator('.flow textarea').first().fill('seed');
	await page.getByRole('button', { name: 'Home' }).click();
	const lib = page.locator('.library');
	await lib.getByRole('button', { name: 'New tournament' }).click();
	await page.getByLabel('Tournament name').fill('Harvard');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await page.getByLabel('Paste text').fill('Neg reads a spending DA\nfirst contention');
	await page.getByRole('button', { name: 'Save text' }).click();
	await expect(lib.getByRole('button', { name: /Neg reads a spending DA/ }).first()).toBeVisible();
	await lib.getByRole('button', { name: '+ New round' }).click();
	await expect(page.locator('.flow textarea').first()).toBeVisible();
	await page.locator('.flow textarea').first().fill('round one flow');
	await page.getByRole('button', { name: 'Home' }).click();
	// Tabroom has no PDF export, so pasting the RFD is the main way in
	await page.getByLabel('Paste the RFD').fill('2-1 aff. Weigh sooner.');
	await page.getByRole('button', { name: 'Save RFD' }).click();
	await page.locator('input[type=file][accept=".pdf,.docx,.txt,.md"]').setInputFiles({
		name: 'ballot.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from('Vote aff on solvency')
	});
	await expect(lib.getByRole('button', { name: /ballot.txt/ }).first()).toBeVisible();
	await expect(lib.getByRole('button', { name: /Harvard, Round 1/ }).first()).toBeVisible();
	await page.reload();
	// a reload reopens the flow that was on screen
	await page.getByRole('button', { name: 'Home' }).click();
	await lib
		.getByRole('button', { name: /^Harvard/ })
		.first()
		.click();
	await lib
		.getByRole('button', { name: /^Round 1/ })
		.first()
		.click();
	await lib
		.getByRole('button', { name: /ballot.txt/ })
		.first()
		.click();
	await expect(lib.locator('pre')).toHaveText('Vote aff on solvency');
});

test('the desktop app keeps saving past the browser limit', async ({ page }) => {
	await page.addInitScript(() => {
		(window as unknown as Record<string, boolean>).__ROUND_TABLE_DESKTOP__ = true;
	});
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	const box = page.locator('.flow textarea').first();
	await box.fill('first');
	// fill what the browser allows, to the last few characters
	await page.evaluate(() => {
		let chunk = 'x'.repeat(1 << 20);
		for (let i = 0; chunk.length > 16; )
			try {
				localStorage.setItem(`filler${i++}`, chunk);
				if (i > 100) break;
			} catch {
				chunk = chunk.slice(0, chunk.length >> 1);
			}
	});
	const long = 'past the limit '.repeat(3000);
	await box.fill(long);
	await page.keyboard.press('Enter');
	await page.waitForTimeout(2000);
	await expect(page.getByText('out of space', { exact: false })).toHaveCount(0);
	await page.reload();
	await expect(page.locator('.flow textarea').first()).toHaveValue(long);
});

test('flows that share a name still download as a spreadsheet', async ({ page }) => {
	await page.goto(BASE + '/app');
	for (const name of ['Mystery Neg', 'mystery neg']) {
		await page.getByRole('button', { name: 'aff', exact: true }).click();
		await page.getByPlaceholder('type name here').fill(name);
	}
	await page.locator('.top button').nth(2).click();
	const saved = page.waitForEvent('download');
	await page.getByRole('button', { name: /download as XLSX|Export to spreadsheet/ }).click();
	expect((await saved).suggestedFilename()).toBe('flow.xlsx');
});
