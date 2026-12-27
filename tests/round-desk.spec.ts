import { test, expect } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:8888';

test('room exchanges docs, gates partner notes and respects prep markings', async ({ browser, request }) => {
	const pages = await Promise.all([browser.newPage(), browser.newPage(), browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })]);
	const [host, partner, opponent] = pages;
	for (const page of pages) {
		await page.goto(BASE + '/app');
		await page.getByRole('button', { name: 'Round Desk' }).click();
	}
	await host.getByLabel('Display name').fill('Host');
	await host.getByRole('button', { name: 'Create round' }).click();
	await expect(host.getByRole('button', { name: 'Copy partner code' })).toBeVisible();
	const code = await host.locator('dialog code').nth(0).innerText();
	const team = await host.locator('dialog code').nth(1).innerText();
	for (const [page, name] of [[partner, 'Partner'], [opponent, 'Opponent']] as const) {
		await page.getByLabel('Display name').fill(name);
		await page.getByLabel('Round code', { exact: true }).fill(code);
		if (name === 'Partner') await page.getByLabel('Partner code').fill(team);
		await page.getByRole('button', { name: 'Join round' }).click();
		await expect(page.getByRole('button', { name: 'Leave round' })).toBeVisible();
	}
	await expect(opponent.getByRole('button', { name: 'Copy partner code' })).toHaveCount(0);
	await opponent.getByLabel('Choose a speech file').setInputFiles('test-files/round-sample.docx');
	await expect(opponent.getByText('round-sample.docx', { exact: true })).toBeVisible();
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
	if (process.env.FLOWER_SCREENSHOTS) await host.screenshot({ path: '/downloads/flower-box-prep.png' });
	await host.getByRole('button', { name: 'Extend in speech' }).click();
	await host.getByRole('button', { name: 'Round Desk' }).click();
	await host.getByRole('button', { name: 'Speech builder' }).click();
	await host.getByLabel('Upload a block file').setInputFiles({ name: 'blocks.txt', mimeType: 'text/plain', buffer: Buffer.from('One block\n\nTwo block') });
	await host.getByLabel('Two block').check();
	await expect(host.getByRole('textbox', { name: 'Speech draft' })).toHaveValue(/Extend.*Our independent warrant[\s\S]*Two block/);
	await expect(host.getByRole('textbox', { name: 'Speech draft' })).not.toHaveValue(/One block/);
	if (process.env.FLOWER_SCREENSHOTS) await host.screenshot({ path: '/downloads/flower-speech-builder.png' });
	await host.getByRole('button', { name: 'Partner flow' }).click();
	await host.getByLabel('Share my flow with partners').check();
	await partner.getByRole('button', { name: 'Partner flow' }).click();
	await expect(partner.getByText('Our independent warrant', { exact: false })).toBeVisible({ timeout: 10000 });
	await expect(partner.getByText('Possible gap', { exact: true })).toBeVisible();
	await opponent.getByRole('button', { name: 'Partner flow' }).click();
	await expect(opponent.getByText('Our independent warrant', { exact: false })).toHaveCount(0);
	if (process.env.FLOWER_SCREENSHOTS) await opponent.screenshot({ path: '/downloads/flower-mobile.png' });
	await host.getByLabel('Share my flow with partners').uncheck();
	await expect(partner.getByText('Our independent warrant', { exact: false })).toHaveCount(0, { timeout: 10000 });
	const anonymous = await request.get(BASE + '/api/round', { headers: { 'x-round-code': code } });
	expect(anonymous.status()).toBe(401);
	const aiOff = await request.post(BASE + '/api/debate-ai', { headers: { origin: BASE }, data: { task: 'analytics', text: 'synthetic argument' } });
	expect(aiOff.status()).toBe(503);
});

test('AI UI reviews and imports a synthetic provider response without a real API call', async ({ page }) => {
	await page.route('**/api/debate-ai', async (route) => {
		const body = route.request().postDataJSON();
		await route.fulfill({ json: { text: body.task === 'preflow' ? 'TRANSIT: Ridership rose\nCOST: Grant funds the pilot' : 'Compare baseline ridership.' } });
	});
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Desk' }).click();
	await page.getByLabel('Display name').fill('Host');
	await page.getByRole('button', { name: 'Create round' }).click();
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

test('unchanged rooms are not resent, and bad codes and full rooms are refused', async ({ request }) => {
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
	const tokens = [host.token, ...(await Promise.all(joins.map((r) => r.json()))).map((r) => r.token)];
	const drops = await Promise.all(
		tokens.map((token, i) => post({ action: 'drop', code: host.code, name: `Doc ${i}`, text: 'x' }, token))
	);
	expect(drops.map((r) => r.status())).toEqual(Array(12).fill(200));
	const headers = { 'x-round-code': host.code, 'x-round-token': host.token };
	const room = await (await request.get(BASE + '/api/round', { headers })).json();
	expect(room.docs).toHaveLength(12);
});

test('a reload keeps the flow and the seat, and an ended round says so', async ({ page, request }) => {
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'aff', exact: true }).click();
	await page.getByPlaceholder('type here').fill('Survives a reload');
	await page.getByRole('button', { name: 'Round Desk' }).click();
	await page.getByLabel('Display name').fill('Host');
	await page.getByRole('button', { name: 'Create round' }).click();
	const code = await page.locator('dialog code').nth(0).innerText();
	page.on('dialog', (dialog) => dialog.accept());
	await page.reload();
	await expect(page.getByPlaceholder('type here')).toHaveValue('Survives a reload');
	await page.getByRole('button', { name: 'Round Desk' }).click();
	await expect(page.locator('dialog code').nth(0)).toHaveText(code);
	const seat = await page.evaluate(() => JSON.parse(sessionStorage.getItem('flower-round')!));
	await request.post(BASE + '/api/round', {
		headers: { origin: BASE, 'x-round-token': seat.token },
		data: { action: 'leave', code }
	});
	await expect(page.getByText('That round has ended')).toBeVisible({ timeout: 10000 });
	await expect(page.getByRole('button', { name: 'Create round' })).toBeVisible();
});

test('a partner flow can be viewed on the main board without touching my own', async ({ browser }) => {
	const [me, sam] = await Promise.all([browser.newPage(), browser.newPage()]);
	const type = async (page: typeof me, text: string) => page.locator('textarea:focus').fill(text);
	for (const page of [me, sam]) await page.goto(BASE + '/app');
	await me.getByRole('button', { name: 'aff', exact: true }).click();
	await me.locator('.flow textarea').first().click();
	await type(me, 'Mine only');
	await me.getByRole('button', { name: 'Round Desk' }).click();
	await me.getByLabel('Display name').fill('Alex');
	await me.getByRole('button', { name: 'Create round' }).click();
	const code = await me.locator('dialog code').nth(0).innerText();
	const team = await me.locator('dialog code').nth(1).innerText();
	await me.getByRole('button', { name: 'Close', exact: true }).click();
	for (const [flow, text] of [['aff', 'Sam case'], ['neg', 'Sam turn']]) {
		await sam.getByRole('button', { name: flow, exact: true }).click();
		await sam.locator('.flow textarea').first().click();
		await type(sam, text);
	}
	await sam.getByRole('button', { name: 'Round Desk' }).click();
	await sam.getByLabel('Display name').fill('Sam');
	await sam.getByLabel('Round code', { exact: true }).fill(code);
	await sam.getByLabel('Partner code').fill(team);
	await sam.getByRole('button', { name: 'Join round' }).click();
	await sam.getByRole('button', { name: 'Close', exact: true }).click();
	await sam.getByLabel('Share mine').check();
	const sides = me.getByRole('group', { name: 'Whose flow' });
	await sides.getByRole('button', { name: 'Sam' }).click({ timeout: 10000 });
	await expect(me.locator('.partner-board')).toContainText('Sam case');
	await expect(me.locator('.partner-board textarea')).toHaveCount(0);
	await me.getByRole('button', { name: 'Neg', exact: true }).click();
	await expect(me.locator('.partner-board')).toContainText('Sam turn');
	await me.keyboard.press('Control+n');
	await sides.getByRole('button', { name: 'Mine' }).click();
	await expect(me.locator('.flow textarea')).toHaveValue('Mine only');
	await sides.getByRole('button', { name: 'Sam' }).click();
	await sam.getByLabel('Share mine').uncheck();
	await expect(me.locator('.flow textarea')).toHaveValue('Mine only', { timeout: 10000 });
	await expect(sides.getByRole('button', { name: 'Sam' })).toHaveCount(0);
});
