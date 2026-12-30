// Drives the built Windows app through its debug port, the way a person would use it.
// Usage: node smoke.mjs write|read|offline
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const step = process.argv[2];
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts()[0].pages()[0];
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.waitForLoadState('load');
const note = (text) => console.log(`ok  ${text}`);
const home = () => page.getByRole('button', { name: 'Home', exact: true }).click();
const long = 'past the browser limit '.repeat(2000);

assert.equal(await page.evaluate(() => window.__ROUND_TABLE_DESKTOP__), true);
note('the page knows it is in the desktop app');

// what the app has on disk, printed so a lost save can be told apart from a slow page
const stored = async (when) => {
	const info = await page.evaluate(async () => {
		const out = { path: location.pathname, local: {}, db: {} };
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (!k.startsWith('filler')) out.local[k] = localStorage.getItem(k).length;
		}
		for (const { name } of await indexedDB.databases()) {
			const db = await new Promise((ok, no) => {
				const r = indexedDB.open(name);
				r.onsuccess = () => ok(r.result);
				r.onerror = () => no(r.error);
			});
			for (const table of db.objectStoreNames)
				out.db[`${name}/${table}`] = await new Promise((ok) => {
					const r = db.transaction(table).objectStore(table).getAllKeys();
					r.onsuccess = () => ok(r.result.map(String).filter((k) => !k.startsWith('filler')));
				});
			db.close();
		}
		out.library = document.querySelector('.library')?.innerText.slice(0, 600) ?? null;
		return out;
	});
	console.log(`stored ${when}: ${JSON.stringify(info)}`);
};

if (step === 'write') {
	await page.getByRole('button', { name: 'aff', exact: true }).first().click();
	// a fresh install is asked what it debates before its first flow
	await page.getByRole('button', { name: 'Public Forum' }).click();
	const box = page.locator('.flow textarea').first();
	const add = async (keys, text) => {
		await page.keyboard.press(keys);
		await page.waitForTimeout(400);
		await page.keyboard.type(text);
	};
	await box.click();
	await box.fill('C1: Trade lowers prices');
	await add('Shift+Enter', 'No link: the tariffs stay either way');
	await box.click();
	await add('Enter', 'C2: Exports bring jobs');
	await add('Shift+Enter', 'Turn: pricier imports cost more jobs');
	await page.waitForTimeout(1500);
	note('a new flow takes typing');
	const shot = await page.screenshot({ type: 'jpeg', quality: 80 });
	console.log(`FLOWSHOT:${shot.toString('base64')}:TOHS`);
	// fill what the browser engine allows, then keep writing
	await page.evaluate(() => {
		let chunk = 'x'.repeat(1 << 20);
		for (let i = 0; chunk.length > 16 && i < 100; )
			try {
				localStorage.setItem(`filler${i++}`, chunk);
			} catch {
				chunk = chunk.slice(0, chunk.length >> 1);
			}
	});
	await page.locator('.flow textarea').first().fill(long);
	await page.keyboard.press('Enter');
	await page.waitForTimeout(3000);
	assert.equal(await page.getByText('out of space', { exact: false }).count(), 0);
	note('saves past the browser storage limit');
	await home();
	const lib = page.locator('.library');
	await lib.getByRole('button', { name: '+ New tournament' }).click();
	await page.getByLabel('Tournament name').fill('Smoke Open');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await page.getByLabel('Paste text').fill('A very long case. '.repeat(20000));
	await page.getByRole('button', { name: 'Save text' }).click();
	await page.waitForTimeout(2000);
	assert.equal(await page.getByRole('alert').count(), 0);
	note('keeps a 360,000 character file on a tournament');
	assert.ok(await page.evaluate(() => typeof window.showSaveFilePicker === 'function'));
	note('the Save dialog for downloads is available (the dialog itself is not driven)');
	await stored('before closing');
}

if (step === 'read' || step === 'offline') {
	if (step === 'offline') {
		const reached = await page.evaluate(() =>
			fetch('/api/round', { method: 'POST' }).then(
				() => true,
				() => false
			)
		);
		assert.equal(reached, false, 'the site should be unreachable in this step');
		note('the app opened with the site blocked');
	}
	await page.locator('.flow textarea, .library').first().waitFor({ timeout: 20000 });
	if (!(await page.locator('.library').count())) await home();
	const lib = page.locator('.library');
	try {
		await lib.getByRole('button', { name: /^Smoke Open/ }).first().waitFor();
	} catch (e) {
		await stored('after restart');
		const shot = await page.screenshot({ type: 'jpeg', quality: 70 });
		console.log(`LOSTSHOT:${shot.toString('base64')}:TOHS`);
		throw e;
	}
	note('the tournament is still there after a restart');
	await lib.getByRole('searchbox').fill('past the browser limit');
	await lib.getByRole('group', { name: /^Flow / }).first().locator('button.main').click();
	assert.equal(await page.locator('.flow textarea').first().inputValue(), long);
	note('the flow saved past the limit is still whole after a restart');
}

assert.deepEqual(errors, []);
note('no page errors');
await browser.close();
