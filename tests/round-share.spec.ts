import { test, expect } from '@playwright/test';
const BASE = process.env.ROUND_SHARE_TEST_BASE || 'http://localhost:8888';

test('separate room and partner QR invites with the same access as copied text', async ({ browser }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the beta client');
	test.setTimeout(60_000);
	const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true,
		hasTouch: true, colorScheme: 'dark' as const };
	const host = await browser.newContext({ ...phone, permissions: ['clipboard-read', 'clipboard-write'] });
	const page = await host.newPage();
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).tap();
	await page.getByLabel('Display name').fill('Alex');
	await page.getByRole('button', { name: 'Create round' }).tap();
	const round = page.getByRole('region', { name: 'Round code' });
	const partner = page.getByRole('region', { name: 'Partner code' });
	await expect(round).toContainText('See dropped speeches only.');
	await expect(partner).toContainText('edit each other');
	const code = await round.locator('code').innerText();
	const team = await partner.locator('code').innerText();
	const shots = process.env.SHOTS;
	if (shots) await page.screenshot({ path: `${shots}/share-rows.png` });
	const links: string[] = [];
	for (const [row, kind, key] of [[round, 'round', code], [partner, 'partner', team]] as const) {
		await row.getByRole('button', { name: `Copy ${kind} invite text` }).tap();
		const text = await page.evaluate(() => navigator.clipboard.readText());
		const link = text.split('\n').at(-1)!;
		const parsed = new URL(link);
		expect(parsed.hash).toBe(`#${kind}=${key}`);
		expect(parsed.search).toBe('');
		expect(text).not.toContain(kind === 'round' ? team : code);
		links.push(link);
		await row.getByRole('button', { name: `Show ${kind} QR code` }).tap();
		const qr = row.getByRole('img', { name: /code invite QR/ });
		await expect(qr).toBeVisible();
		if (shots) {
			await qr.screenshot({ path: `${shots}/${kind}-matrix.png` });
			await page.screenshot({ path: `${shots}/${kind}-qr.png` });
		}
		await row.getByRole('button', { name: `Hide ${kind} QR code` }).tap();
	}
	// Same two links carried by the QR images; joining still requires an explicit name and tap.
	for (const [i, kind] of ['round', 'partner'].entries()) {
		const ctx = await browser.newContext(phone);
		const guest = await ctx.newPage();
		await guest.goto(links[i]);
		await expect(guest.getByRole('dialog')).toBeVisible();
		await expect(guest.getByLabel('Round code', { exact: true })).toHaveValue(i ? '' : code);
		await expect(guest.getByLabel('Partner code', { exact: false })).toHaveValue(i ? team : '');
		expect(new URL(guest.url()).hash).toBe('');
		await guest.getByLabel('Display name').fill(i ? 'Sam' : 'Opponent');
		const join = guest.waitForResponse((r) => r.url().endsWith('/api/round') && r.request().method() === 'POST');
		await guest.getByRole('button', { name: 'Join round' }).tap();
		const result = await (await join).json();
		expect(result.code).toBe(code);
		expect(result.teamCode).toBe(kind === 'partner' ? team : '');
		if (kind === 'round') {
			expect(result.partners).toEqual([]);
			expect(result.notes).toBeUndefined();
			await expect(guest.getByRole('region', { name: 'Partner code' })).toHaveCount(0);
		} else await expect(guest.getByRole('region', { name: 'Partner code' })).toBeVisible();
		await ctx.close();
	}
	await host.close();
});

test('only a partner can prepare a code-only invite for an existing round', async ({ request }) => {
	const api = (data: object, token = '') => request.post(`${BASE}/api/round`, {
		headers: { 'x-round-token': token }, data
	});
	const made = await (await api({ action: 'create', name: 'Alex' })).json();
	const { code, teamCode, token } = made;
	const guest = await (await api({ action: 'join', code, name: 'Opponent' })).json();
	expect(guest.teamCode).toBe('');
	expect((await api({ action: 'partner-invite', code, teamCode }, guest.token)).status()).toBe(401);
	expect((await api({ action: 'partner-invite', code, teamCode }, token)).ok()).toBe(true);
	expect((await api({ action: 'join', teamCode: code, name: 'Sam', invite: true })).status()).toBe(410);
	const partner = await (await api({ action: 'join', teamCode, name: 'Sam', invite: true })).json();
	expect(partner.code).toBe(code);
	expect(partner.teamCode).toBe(teamCode);
});
