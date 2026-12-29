import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const BASE = process.env.ROUND_WINDOW_TEST_BASE || 'http://localhost:8888';

const makeBoard = (rows: number) => {
	const id = randomUUID();
	const boxes = Array.from({ length: rows }, (_, row) => ({
		id: randomUUID(), d: 1, t: `Argument ${row + 1}: ${'vary the wrapping width. '.repeat(1 + (row % 8))}`,
		...(row % 11 === 0 ? { n: `Note ${row + 1}` } : {})
	}));
	return { id, title: 'Large example', invert: false, columns: ['AC', 'NC', 'AR', 'NR'], boxes };
};

test('large partner flow mounts as you jump and tab, then accepts a saved edit at the end', async ({ browser, request }) => {
	test.skip(!process.env.VITE_ENGINE, 'needs the beta client');
	test.setTimeout(90_000);
	const api = async (data: object, token = '') => {
		const r = await request.post(BASE + '/api/round', { data, headers: { 'x-round-token': token } });
		expect(r.ok()).toBe(true);
		return r.json();
	};
	const host = await api({ action: 'create', name: 'Owner' });
	const board = makeBoard(365);
	await api({ action: 'snapshot', code: host.code, flow: [], boards: [board] }, host.token);
	const phone = await browser.newContext({ viewport: { width: 390, height: 750 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
	const page = await phone.newPage();
	const failures: string[] = [];
	let ready = false, legacy = false;
	page.on('websocket', (socket) => {
		if (!socket.url().includes('/api/round/live')) return;
		socket.on('framereceived', ({ payload }) => {
			try {
				const frame = JSON.parse(String(payload));
				if (frame.t === 'ready') ready = true;
				if (frame.t === 'cardLegacy') legacy = true;
			} catch { /* heartbeat */ }
		});
	});
	page.on('pageerror', e => failures.push(e.message));
	await page.goto(BASE + '/app');
	await page.getByRole('button', { name: 'Round Table' }).tap();
	await page.getByLabel('Display name').fill('Partner');
	await page.getByLabel('Round code', { exact: true }).fill(host.code);
	await page.getByLabel('Partner code').fill(host.teamCode);
	await page.getByRole('button', { name: 'Join round' }).tap();
	await page.getByRole('button', { name: 'Close', exact: true }).tap();
	await expect.poll(() => ready).toBe(true);
	await page.getByRole('group', { name: 'Whose flow' }).getByRole('button', { name: 'Owner' }).tap();
	const root = page.locator('.partner-board');
	const field = (id: string) => root.locator(`[data-box="${id}"] .text textarea`);
	const mounted = root.locator('.text textarea');
	await expect(field(board.boxes[0].id)).toBeVisible();
	await expect.poll(() => mounted.count()).toBeLessThan(60);
	const shot = process.env.SHOTS;
	if (shot) await page.screenshot({ path: `${shot}/partner-first.png` });
	// Tab enters the next unbuilt row through its keyboard-only entry point.
	const nav = root.getByRole('button', { name: 'Show argument', exact: true }).first();
	const nextIndex = await nav.evaluate((e) => Array.from(e.parentElement!.parentElement!.parentElement!.children).indexOf(e.parentElement!.parentElement!));
	const nextRow = root.locator('.window-row').nth(nextIndex);
	await nav.evaluate((e: HTMLElement) => e.focus({ preventScroll: true }));
	await expect(nextRow.locator('.text textarea')).toBeFocused();
	await page.locator(':focus').blur();
	const scroll = root.locator('.tree');
	await scroll.evaluate((e) => e.scrollTo(0, e.scrollHeight));
	const last = field(board.boxes.at(-1)!.id);
	await expect(last).toBeInViewport({ timeout: 6500 });
	if (shot) await page.screenshot({ path: `${shot}/partner-last.png` });
	await last.tap();
	// The synthetic owner uses the legacy HTTP sync path, without a live socket.
	await expect.poll(() => legacy).toBe(true);
	await last.fill('Saved from the last argument');
	await last.blur();
	await expect.poll(async () => {
		const r = await request.get(BASE + '/api/round', { headers: { 'x-round-code': host.code, 'x-round-token': host.token } });
		return (await r.json()).edits?.find((e: { id: string; k: string }) => e.id === board.boxes.at(-1)!.id && e.k === 'set')?.t;
	}, { timeout: 9000 }).toBe('Saved from the last argument');
	await scroll.evaluate((e) => e.scrollTo(0, 0));
	await expect(field(board.boxes[0].id)).toBeInViewport();
	await expect.poll(() => mounted.count()).toBeLessThan(100);
	expect(failures).toEqual([]);
	await api({ action: 'leave', code: host.code }, host.token);
	await phone.close();
});
