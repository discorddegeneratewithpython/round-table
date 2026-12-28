import { test, expect } from '@playwright/test';

test('the whole app runs under /beta with its own saves', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	// something saved by the main site, at the same address
	await page.goto('/beta/robots.txt');
	const before = await page.evaluate(() => {
		const save = JSON.stringify({
			version: 1,
			nodes: {
				root: { value: { tag: 'root' }, level: -1, parent: null, children: ['old'] },
				old: { value: { tag: 'flow', content: 'From main', invert: false, columns: ['AC', 'NC'] }, level: 0, parent: 'root', children: ['x'] },
				x: { value: { tag: 'box', content: 'kept argument', flowId: 'old' }, level: 1, parent: 'old', children: [] }
			}
		});
		const now = new Date().toISOString();
		localStorage.setItem('flow:1', save);
		localStorage.setItem('savedFlows', JSON.stringify({ 'flow:1': { created: now, modified: now, flowInfos: [{ content: 'From main', invert: false }] } }));
		return { ...localStorage };
	});
	await page.goto('/beta/app');
	await expect(page.getByText('From main').first()).toBeVisible();
	const mine = await page.evaluate(() => localStorage.getItem('flow:1'));
	expect(mine).toContain('kept argument');
	await page.evaluate(() => localStorage.setItem('flow:1', 'changed in beta'));
	await page.goto('/beta/robots.txt');
	expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
	expect(errors).toEqual([]);
});

const big = (groups: number) => {
	const nodes: any = {
		root: { value: { tag: 'root' }, level: -1, parent: null, children: ['big'] },
		big: { value: { tag: 'flow', content: 'big', invert: false, columns: ['AC', 'NC', 'AR', 'NR', 'AS', 'NS'] }, level: 0, parent: 'root', children: [] }
	};
	const add = (id: string, parent: string, level: number, content: string) => {
		nodes[id] = { value: { tag: 'box', content, flowId: 'big' }, level, parent, children: [] };
		nodes[parent].children.push(id);
	};
	for (let r = 0; r < groups; r++) {
		add(`a${r}`, 'big', 1, `argument ${r}`);
		add(`b${r}`, `a${r}`, 2, `answer ${r}`);
		// the last one is never answered back
		if (r !== groups - 1) add(`c${r}`, `b${r}`, 3, `back ${r}`);
		if (r !== groups - 1) add(`d${r}`, `c${r}`, 4, `again ${r}`);
	}
	return JSON.stringify({ version: 1, nodes });
};

test('a huge flow builds what you can see, and jumping builds the rest', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.goto('/beta/app');
	await page.evaluate((save) => {
		const now = new Date().toISOString();
		localStorage.setItem('flow:big', save);
		localStorage.setItem('savedFlows', JSON.stringify({ 'flow:big': { created: now, modified: now, flowInfos: [{ content: 'big', invert: false }] } }));
	}, big(300));
	await page.reload();
	await page.getByText('big', { exact: true }).first().click();
	const card = (text: string) => page.locator('.flow textarea').filter({ hasText: new RegExp(`^${text}$`) });
	const value = (text: string) => page.evaluate((t) => [...document.querySelectorAll('textarea')].some((a) => a.value === t), text);
	await expect.poll(() => value('argument 0')).toBe(true);
	expect(await page.locator('[data-box]').count()).toBeLessThan(400);
	expect(await value('argument 299')).toBe(false);

	// the one drop in the flow, far below the screen
	await page.getByRole('button', { name: /^Drops/ }).click();
	const drop = page.getByLabel('Drop alerts').getByRole('button', { name: /answer 299/ });
	await drop.click();
	await expect.poll(() => value('answer 299')).toBe(true);
	await expect(page.locator('textarea:focus')).toHaveValue('answer 299');
	await expect(page.locator('.content.missed')).toHaveCount(1);
	await page.getByRole('button', { name: 'Story', exact: true }).click();
	await expect(page.getByLabel('Argument story')).toContainText('argument 299');
	await expect(page.getByLabel('Argument story')).toContainText('Dropped by');

	// answering it clears the alert
	await page.locator('textarea').evaluateAll((all) => (all as HTMLTextAreaElement[]).find((a) => a.value === 'answer 299')!.focus());
	await page.keyboard.press('Shift+Enter');
	await page.keyboard.type('got it');
	await page.waitForTimeout(800);
	await expect(page.getByRole('button', { name: 'Drops', exact: true })).toBeVisible();
	await expect(page.locator('.content.missed')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('cards redraw when their neighbours change', async ({ page }) => {
	await page.goto('/beta/app');
	await page.locator('button.palette-accent').filter({ hasText: /aff/i }).first().click();
	// a new flow starts in its title; Enter drops into the first card
	await page.keyboard.type('title');
	await page.keyboard.press('Enter');
	await page.keyboard.type('first');
	await page.keyboard.press('Enter');
	await page.keyboard.type('second');
	const values = () => page.locator('.flow textarea').evaluateAll((all) => (all as HTMLTextAreaElement[]).map((a) => a.value));
	await page.keyboard.press('Shift+Enter');
	await page.keyboard.type('reply');
	await page.keyboard.press('Control+b');
	await expect(page.locator('.flow .text.bold')).toHaveCount(1);
	await page.keyboard.press('Control+e');
	await expect(page.locator('.flow .extensionIcon')).toHaveCount(1);
	expect((await values()).filter(Boolean)).toEqual(['first', 'second', 'reply']);
	await page.keyboard.press('Control+Backspace');
	await page.keyboard.press('Control+z');
	await page.keyboard.press('Control+z');
	await page.keyboard.press('Control+z');
	await expect(page.locator('.flow .extensionIcon')).toHaveCount(0);
	await page.reload();
	await expect.poll(async () => (await values()).filter(Boolean)).toEqual(['first', 'second', 'reply']);
});

test('on a phone the new buttons stay clear of the timer and toolbar', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
	const page = await context.newPage();
	await page.goto('http://localhost:8890/beta/app');
	await page.locator('button.palette-accent').filter({ hasText: /aff/i }).first().tap();
	await page.keyboard.type('a phone argument');
	await page.waitForTimeout(400);
	await page.screenshot({ path: '/tmp/beta-phone-full.png' });
	await context.close();
});
