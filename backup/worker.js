// Cloud backup. Everything arrives already encrypted by the app (src/lib/models/cloud.ts):
// this holds scrambled blobs under scrambled names and cannot read any of them.
// One Durable Object per backup. The one called "gate" only counts new backups.
import { DurableObject } from 'cloudflare:workers';

export const LIMITS = { item: 2_000_000, total: 25_000_000, items: 2000, batch: 3_000_000 };
const YEAR = 365 * 86_400_000;
const DAY = 86_400_000;
// New backups per address. Loose, because a whole school can share one.
const PER_ADDRESS = 30;

const reply = (body, status = 200) =>
	Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const fail = (error, status = 400) => reply({ error }, status);
const hex = (s, n) => typeof s === 'string' && s.length === n && /^[0-9a-f]+$/.test(s);
const sha = async (text) =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (request.method !== 'POST' || url.pathname !== '/api/backup') return fail('Not found.', 404);
		const origin = request.headers.get('origin');
		if (origin && origin !== url.origin) return fail('This request must come from the app.', 401);
		if (Number(request.headers.get('content-length')) > 4_500_000) return fail('Too large.', 413);
		let data;
		try {
			const raw = await request.text();
			if (raw.length > 4_500_000) return fail('Too large.', 413);
			data = JSON.parse(raw);
		} catch {
			return fail('Expected JSON.');
		}
		const { id, token, action } = data ?? {};
		if (!hex(id, 32) || !hex(token, 64)) return fail('Invalid backup key.', 401);
		const box = env.BACKUPS.getByName(id);
		if (action === 'create') {
			const address = await sha(request.headers.get('cf-connecting-ip') ?? 'local');
			if (!(await env.BACKUPS.getByName('gate').allow(address.slice(0, 24))))
				return fail('Too many new backups from this network. Try again in an hour.', 429);
		}
		const result = await box.handle(await sha(token), data);
		return result.error ? fail(result.error, result.status) : reply(result);
	}
};

export class BackupObject extends DurableObject {
	async allow(address) {
		const now = Date.now();
		const seen = await this.ctx.storage.list({ prefix: 'rate:' });
		for (const [key, times] of seen)
			if (times.every((t) => now - t > 3_600_000)) await this.ctx.storage.delete(key);
		const recent = (seen.get(`rate:${address}`) ?? []).filter((t) => now - t < 3_600_000);
		if (recent.length >= PER_ADDRESS) return false;
		await this.ctx.storage.put(`rate:${address}`, [...recent, now]);
		await this.ctx.storage.setAlarm(now + 3_600_000);
		return true;
	}

	async handle(token, data) {
		const gone = { error: 'No backup found for that key.', status: 404 };
		let meta = await this.ctx.storage.get('meta');
		if (data.action === 'create') {
			if (meta && meta.token !== token) return gone;
			if (!meta) await this.ctx.storage.put('meta', (meta = { token, used: 0 }));
		}
		if (!meta || meta.token !== token) return gone;
		if (data.action === 'delete') {
			await this.ctx.storage.deleteAlarm();
			await this.ctx.storage.deleteAll();
			return { deleted: true };
		}
		// Any use keeps it for another year. Written at most once a day.
		if (Date.now() - meta.used > DAY) {
			meta.used = Date.now();
			await this.ctx.storage.put('meta', meta);
			await this.ctx.storage.setAlarm(meta.used + YEAR);
		}
		if (data.action === 'put') return this.put(data.items);
		if (data.action === 'get') return this.read(data.ids);
		if (data.action === 'list' || data.action === 'create')
			return { items: Object.entries(await this.index()).map(([i, e]) => ({ i, ...e })) };
		return { error: 'Unknown action.', status: 400 };
	}

	// Names, versions and sizes, so a look never has to load the blobs.
	async index() {
		return (await this.ctx.storage.get('index')) ?? {};
	}

	async read(ids) {
		if (!Array.isArray(ids)) return { error: 'Invalid request.', status: 400 };
		const index = await this.index();
		const items = [];
		let size = 0;
		// What doesn't fit in one reply is asked for again.
		for (const i of ids.slice(0, 100)) {
			if (!index[i]) continue;
			if (items.length && size + index[i].size > LIMITS.batch) break;
			size += index[i].size;
			items.push({ i, rev: index[i].rev, data: await this.ctx.storage.get(`b:${i}`) });
		}
		return { items };
	}

	// Each change names the version it was made from. One made from an old version
	// is turned back, so two devices can never write over each other.
	async put(items) {
		if (!Array.isArray(items) || items.length > 100)
			return { error: 'Invalid request.', status: 400 };
		const index = await this.index();
		const saved = [];
		const stale = [];
		const full = [];
		let total = Object.values(index).reduce((n, e) => n + e.size, 0);
		let count = Object.keys(index).length;
		const writes = {};
		for (const item of items) {
			const { i, base, data, gone } = item ?? {};
			if (!hex(i, 32) || !Number.isInteger(base)) return { error: 'Invalid request.', status: 400 };
			const have = index[i];
			if ((have?.rev ?? 0) !== base) {
				stale.push(i);
				continue;
			}
			// Deleted on a device: marked, and the last copy is kept.
			if (gone) {
				if (!have) continue;
				index[i] = { ...have, rev: base + 1, gone: true };
			} else {
				if (typeof data !== 'string') return { error: 'Invalid request.', status: 400 };
				const size = data.length;
				if (
					size > LIMITS.item ||
					total - (have?.size ?? 0) + size > LIMITS.total ||
					(!have && count >= LIMITS.items)
				) {
					full.push(i);
					continue;
				}
				total += size - (have?.size ?? 0);
				if (!have) count++;
				index[i] = { rev: base + 1, size };
				writes[`b:${i}`] = data;
			}
			saved.push({ i, rev: base + 1 });
		}
		// One write, so a blob and its version are saved together or not at all.
		if (saved.length) await this.ctx.storage.put({ ...writes, index });
		return { saved, stale, full };
	}

	async alarm() {
		const meta = await this.ctx.storage.get('meta');
		if (meta && Date.now() - meta.used < YEAR) return this.ctx.storage.setAlarm(meta.used + YEAR);
		await this.ctx.storage.deleteAll();
	}
}
