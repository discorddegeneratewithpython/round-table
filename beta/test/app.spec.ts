import { test, expect, type Page } from '@playwright/test';

const cards = (page: Page) => page.locator('#surface textarea');
const type = (page: Page, text: string) => page.keyboard.type(text);

test.beforeEach(async ({ page }) => {
	await page.goto('/beta/');
});

test('flowing, drop alerts, extensions, story, undo, and it all survives a reload', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.locator('#aff').click();
	await type(page, 'Trade lowers prices');
	await page.keyboard.press('Enter');
	await type(page, 'Exports bring jobs');
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('Home');
	await cards(page).nth(0).click();
	await page.keyboard.press('Shift+Enter');
	await type(page, 'No link');
	await page.keyboard.press('Shift+Enter');
	await type(page, 'The bill cuts them');
	// AR has started, so jobs was never answered in NC
	await expect(page.locator('.hole')).toHaveText('not answered in NC');
	await page.locator('#alerts').click();
	await expect(page.locator('#panel')).toContainText('Exports bring jobs');
	await page.getByRole('button', { name: 'neg', exact: true }).click();
	await expect(page.locator('#panel')).toContainText('You have not answered');
	await page.locator('#alerts').click();

	await cards(page).filter({ hasText: '' }).nth(2).click();
	await page.keyboard.press('Control+e');
	await expect(page.locator('.card.ext')).toHaveCount(1);
	await page.locator('#story').click();
	await expect(page.locator('#panel')).toContainText('NR · neg extended');
	await expect(page.locator('#panel')).toContainText('NC · neg answered');

	const count = await cards(page).count();
	await page.locator('#undo').click();
	await expect(cards(page)).toHaveCount(count - 1);
	await page.locator('#redo').click();
	await expect(cards(page)).toHaveCount(count);

	await page.waitForTimeout(500);
	await page.reload();
	await expect(cards(page)).toHaveCount(count);
	await expect(page.locator('.card.ext textarea')).toHaveValue('No link');
	expect(errors).toEqual([]);
});

test('long arguments are never cut off', async ({ page }) => {
	await page.locator('#aff').click();
	await type(page, 'C1: Trade. Tariffs raise prices for families, Smith 26 finds that the average household pays 1,300 dollars more');
	await page.keyboard.press('Shift+Enter');
	await type(page, 'supercalifragilisticexpialidocioussupercalifragilisticexpialidocious and WWWWWWWWWW MMMMMMMMMMMM iiiiiiiiiiii');
	await page.keyboard.press('Control+b');
	await page.waitForTimeout(100);
	const cut = await cards(page).evaluateAll((all) =>
		all.filter((a) => a.scrollHeight > a.clientHeight + 1 || a.getBoundingClientRect().bottom > a.parentElement!.getBoundingClientRect().bottom + 1).length
	);
	expect(cut).toBe(0);
});

test('flows from the main site are copied in and left as they were', async ({ page }) => {
	const before = await page.evaluate(() => {
		const save = JSON.stringify({
			version: 1,
			nodes: {
				root: { value: { tag: 'root' }, level: -1, parent: null, children: ['old'] },
				old: { value: { tag: 'flow', content: 'From main', invert: false, columns: ['AC', 'NC'] }, level: 0, parent: 'root', children: ['x'] },
				x: { value: { tag: 'box', content: 'kept argument', flowId: 'old' }, level: 1, parent: 'old', children: [] }
			}
		});
		localStorage.setItem('flow:1', save);
		return save;
	});
	await page.locator('#more').click();
	await page.locator('#bring').click();
	await expect(cards(page)).toHaveValue('kept argument');
	await cards(page).fill('changed in beta');
	await page.waitForTimeout(500);
	expect(await page.evaluate(() => localStorage.getItem('flow:1'))).toBe(before);
});

test('2,000 arguments open fast and only draw what is on screen', async ({ page }) => {
	await page.evaluate(() => {
		const nodes: any = {
			root: { value: { tag: 'root' }, level: -1, parent: null, children: ['big'] },
			big: { value: { tag: 'flow', content: 'big', invert: false, columns: ['AC', 'NC', 'AR', 'NR'] }, level: 0, parent: 'root', children: [] }
		};
		for (let r = 0; r < 500; r++) {
			let parent = 'big';
			for (let c = 0; c < 4; c++) {
				const id = `b${r}-${c}`;
				nodes[id] = { value: { tag: 'box', content: `argument ${r} answer ${c} with a few words`, flowId: 'big' }, level: c + 1, parent, children: [] };
				nodes[parent].children.push(id);
				parent = id;
			}
		}
		localStorage.setItem('flow:big', JSON.stringify({ version: 1, nodes }));
	});
	await page.locator('#more').click();
	await page.locator('#bring').click();
	await page.waitForTimeout(800);
	const start = Date.now();
	await page.reload();
	await expect(cards(page).first()).toBeVisible();
	console.log(`2,000 arguments open in ${Date.now() - start}ms, ${await cards(page).count()} cards drawn`);
	expect(Date.now() - start).toBeLessThan(2500);
	expect(await cards(page).count()).toBeLessThan(200);
});

test('works on a phone with buttons', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
	const page = await context.newPage();
	await page.goto('http://localhost:8890/beta/');
	await page.locator('#aff').tap();
	await type(page, 'first');
	await page.locator('#touch [data-do=answer]').tap();
	await type(page, 'reply');
	await expect(cards(page)).toHaveCount(2);
	await context.close();
});
