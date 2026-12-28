// Cloud backup without accounts. A random recovery key is made on the device; the
// backup's address, its password and its encryption key all come from it, and it
// never leaves. The server (backup/worker.js) only holds what was encrypted here.
//
// Each saved flow is one item, plus one for the folders. An item remembers the
// version and fingerprint it last agreed on with the backup, which is enough to
// tell who changed it. If both did, both copies are kept.
import { get, writable } from 'svelte/store';
import {
	getSavedNodesDatas,
	loadSavedNodes,
	openKey,
	refreshSaved,
	saveOpenWork,
	type SavedNodesData
} from './autoSave';
import { readLibrary, refreshLibrary, library, type Library } from './library';
import { addVersion } from './versions';
import { nodes, subscribeFlowsChange } from './store';
import { resolvePendingAction } from './nodePendingAction';

const STATE = 'cloudBackup';
const SHELF = 'shelf';
const WAIT = 60_000;

type Seen = { rev: number; hash: string; gone?: boolean };
type State = { key: string; device: string; seen: Record<string, Seen>; at?: number };
type Flow = {
	data: string;
	info: SavedNodesData;
	place?: string;
	name?: string;
	star?: boolean;
	trash?: number;
};
type Shelf = { folders: Library['folders'] };
type Item = Flow | Shelf;
type Plain = { k: string; from: string; at: number; v: Item };
type Listed = { i: string; rev: number; gone?: boolean; size: number };

export const cloud = writable<{ on: boolean; busy: boolean; at?: number; error: string }>({
	on: false,
	busy: false,
	error: ''
});

// ---- the key and what comes from it

const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function encodeKey(bytes: Uint8Array) {
	let n = 0n;
	for (const b of bytes) n = (n << 8n) | BigInt(b);
	let out = '';
	for (let i = 0; i < 26; i++, n >>= 5n) out = ABC[Number(n & 31n)] + out;
	return out.replace(/(.{5})(?=.{2})/g, '$1-');
}
// Forgiving about case, spaces and the letters people mix up.
export function readKey(text: string) {
	const s = text
		.toUpperCase()
		.replace(/.*#BACKUP=/, '')
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1')
		.replace(/[\s-]/g, '');
	if (s.length !== 26 || [...s].some((c) => !ABC.includes(c))) return null;
	let n = 0n;
	for (const c of s) n = (n << 5n) | BigInt(ABC.indexOf(c));
	if (n >> 128n) return null;
	const bytes = new Uint8Array(16);
	for (let i = 15; i >= 0; i--, n >>= 8n) bytes[i] = Number(n & 255n);
	return encodeKey(bytes);
}

const utf = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer) =>
	[...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', utf(s)));

type Keys = { id: string; token: string; lock: CryptoKey; names: CryptoKey };
let derived: { key: string; keys: Promise<Keys> } | null = null;
function keysFor(key: string) {
	if (derived?.key === key) return derived.keys;
	const make = async (): Promise<Keys> => {
		const base = await crypto.subtle.importKey('raw', utf(key), 'HKDF', false, ['deriveBits']);
		const part = (info: string) =>
			crypto.subtle.deriveBits(
				{ name: 'HKDF', hash: 'SHA-256', salt: utf('round-table backup 1'), info: utf(info) },
				base,
				256
			);
		return {
			id: hex(await part('id')).slice(0, 32),
			token: hex(await part('token')),
			lock: await crypto.subtle.importKey('raw', await part('lock'), 'AES-GCM', false, [
				'encrypt',
				'decrypt'
			]),
			names: await crypto.subtle.importKey(
				'raw',
				await part('names'),
				{ name: 'HMAC', hash: 'SHA-256' },
				false,
				['sign']
			)
		};
	};
	derived = { key, keys: make() };
	return derived.keys;
}
const nameOf = async (keys: Keys, k: string) =>
	hex(await crypto.subtle.sign('HMAC', keys.names, utf(k))).slice(0, 32);

const through = async (bytes: Uint8Array, stream: GenericTransformStream) =>
	new Uint8Array(
		await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer()
	);

// Packed, then encrypted. The item's scrambled name is bound in, so blobs can't be swapped.
async function seal(keys: Keys, i: string, plain: Plain) {
	const packed = await through(utf(JSON.stringify(plain)), new CompressionStream('gzip'));
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const sealed = new Uint8Array(
		await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf(i) }, keys.lock, packed)
	);
	let text = '';
	const all = new Uint8Array([...iv, ...sealed]);
	for (let at = 0; at < all.length; at += 0x8000)
		text += String.fromCharCode(...all.subarray(at, at + 0x8000));
	return btoa(text);
}
async function unseal(keys: Keys, i: string, data: string): Promise<Plain> {
	const all = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
	const packed = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: utf(i) },
		keys.lock,
		all.subarray(12)
	);
	const text = await through(new Uint8Array(packed), new DecompressionStream('gzip'));
	return JSON.parse(new TextDecoder().decode(text));
}

class Refused extends Error {
	constructor(message: string, public status: number) {
		super(message);
	}
}
async function ask<T>(keys: Keys, action: string, more: object = {}): Promise<T> {
	const res = await fetch('/api/backup', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		signal: AbortSignal.timeout(30_000),
		body: JSON.stringify({ id: keys.id, token: keys.token, action, ...more })
	});
	const value = await res.json().catch(() => ({}));
	if (!res.ok) throw new Refused(value.error || 'Backup is unavailable right now.', res.status);
	return value;
}

// ---- what is on this device

function readState(): State | null {
	try {
		const state = JSON.parse(localStorage.getItem(STATE) || 'null');
		return state?.key && state.seen ? state : null;
	} catch {
		return null;
	}
}
// Only while the same backup is still on: it may have been turned off meanwhile.
function keepState(state: State) {
	if (readState()?.key === state.key) localStorage.setItem(STATE, JSON.stringify(state));
}

function local(k: string): Item | undefined {
	const shelf = readLibrary();
	if (k === SHELF) return { folders: shelf.folders };
	const data = localStorage.getItem(k);
	const info = getSavedNodesDatas()[k];
	if (!data || !info) return;
	return {
		data,
		info,
		place: shelf.place[k],
		name: shelf.names[k],
		star: shelf.stars[k],
		trash: shelf.trash[k]
	};
}
// The dates in the list change on their own, so they are left out.
const mark = (v: Item) =>
	sha(
		JSON.stringify(
			'folders' in v ? v.folders : [v.data, v.place, v.name, v.star, v.trash].map((x) => x ?? null)
		)
	);

function file(k: string, v: Item) {
	const shelf = readLibrary();
	if ('folders' in v) shelf.folders = v.folders;
	else {
		const index = getSavedNodesDatas();
		const before = localStorage.getItem(k);
		if (before && before !== v.data) addVersion(k, before, true);
		localStorage.setItem(k, v.data);
		index[k] = v.info;
		localStorage.setItem('savedFlows', JSON.stringify(index));
		for (const [part, value] of [
			['place', v.place],
			['names', v.name],
			['stars', v.star],
			['trash', v.trash]
		] as const) {
			const map = shelf[part] as Record<string, unknown>;
			if (value) map[k] = value;
			else delete map[k];
		}
	}
	localStorage.setItem('flowLibrary', JSON.stringify(shelf));
}

// Mid-sentence is no time to have the card swapped from under you.
const typingIn = (k: string) =>
	openKey() === k &&
	!document.hidden &&
	!!document.activeElement?.closest('.flow') &&
	document.hasFocus();

function put(k: string, v: Item) {
	const open = openKey() === k;
	file(k, v);
	if (open) loadSavedNodes(k, true);
}

// Both devices changed it: the other one's version is kept beside mine.
async function keepBoth(k: string, mine: Item, theirs: Plain) {
	if ('folders' in theirs.v) {
		const folders = { ...theirs.v.folders };
		for (const [id, folder] of Object.entries((mine as Shelf).folders)) {
			const docs = [...(folder.docs ?? [])];
			for (const doc of folders[id]?.docs ?? [])
				if (!docs.some((d) => d.id === doc.id)) docs.push(doc);
			folders[id] = docs.length ? { ...folder, docs } : folder;
		}
		file(k, { folders });
		return;
	}
	// named from its content, so trying again never makes a second copy
	const h = await mark(theirs.v);
	const copy = `flow:${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(
		16,
		20
	)}-${h.slice(20, 32)}`;
	const title =
		theirs.v.name || theirs.v.info.flowInfos.map((f) => f.content).find(Boolean) || 'flow';
	const when = new Date(theirs.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
	file(copy, { ...theirs.v, name: `${title} (from ${theirs.from}, ${when})` });
}

// ---- syncing

// One round. True means something moved underneath us, so go again.
async function round(state: State, keys: Keys) {
	const { items } = await ask<{ items: Listed[] }>(keys, 'list');
	const known = new Map<string, string>();
	for (const k of Object.keys(state.seen)) known.set(await nameOf(keys, k), k);
	const news = items.filter((item) => {
		const k = known.get(item.i);
		return !k || state.seen[k].rev !== item.rev;
	});

	// take in what changed elsewhere
	let wanted = news.map((item) => item.i);
	while (wanted.length) {
		const got = await ask<{ items: { i: string; rev: number; data: string }[] }>(keys, 'get', {
			ids: wanted.slice(0, 100)
		});
		if (!got.items.length) break;
		for (const item of got.items) {
			const theirs = await unseal(keys, item.i, item.data);
			const { k } = theirs;
			if ((k !== SHELF && !k.startsWith('flow:')) || (await nameOf(keys, k)) !== item.i) continue;
			const gone = news.find((n) => n.i === item.i)?.gone;
			const mine = local(k);
			const base = state.seen[k]?.hash;
			const here = mine && (await mark(mine));
			const there = await mark(theirs.v);
			let agreed: Seen = { rev: item.rev, hash: there };
			if (gone) {
				// Deleted elsewhere. Unchanged here: to the trash, never gone for good.
				// Changed here: the edit wins and goes back up.
				if (mine && here === base && !('folders' in mine)) {
					if (typingIn(k)) continue;
					put(k, { ...mine, trash: mine.trash || Date.now() });
					agreed.hash = (await mark(local(k)!)) as string;
				} else agreed.gone = !mine;
			} else if (!mine) {
				if (base !== there) put(k, theirs.v);
			} else if (here !== there) {
				if (here === base || (k === SHELF && !Object.keys((mine as Shelf).folders).length)) {
					if (typingIn(k)) continue;
					put(k, theirs.v);
				} else if (there !== base) await keepBoth(k, mine, theirs);
			}
			state.seen[k] = agreed;
			keepState(state);
		}
		const have = new Set(got.items.map((item) => item.i));
		wanted = wanted.filter((i) => !have.has(i));
	}

	// send up what changed here
	const flows = Object.keys(getSavedNodesDatas()).filter((k) => k.startsWith('flow:'));
	const changes: { k: string; i: string; base: number; data?: string; gone?: true; next: Seen }[] =
		[];
	for (const k of [SHELF, ...flows]) {
		const v = local(k);
		if (!v) continue;
		const hash = await mark(v);
		const seen = state.seen[k];
		if (seen && seen.hash === hash && !seen.gone) continue;
		if (!seen && 'folders' in v && !Object.keys(v.folders).length) continue;
		const i = await nameOf(keys, k);
		const base = seen?.rev ?? 0;
		const data = await seal(keys, i, { k, from: state.device, at: Date.now(), v });
		changes.push({ k, i, base, data, next: { rev: base + 1, hash } });
	}
	for (const [k, seen] of Object.entries(state.seen))
		if (k !== SHELF && !seen.gone && !local(k))
			changes.push({
				k,
				i: await nameOf(keys, k),
				base: seen.rev,
				gone: true,
				next: { rev: seen.rev + 1, hash: seen.hash, gone: true }
			});

	let again = false;
	let full = 0;
	while (changes.length) {
		let size = 0;
		let n = 0;
		while (n < changes.length && n < 50 && (!n || size + (changes[n].data?.length ?? 0) < 1e6))
			size += changes[n++].data?.length ?? 0;
		const batch = changes.splice(0, n);
		const result = await ask<{ saved: { i: string }[]; stale: string[]; full: string[] }>(
			keys,
			'put',
			{ items: batch.map(({ i, base, data, gone }) => ({ i, base, data, gone })) }
		);
		for (const { i } of result.saved) {
			const sent = batch.find((c) => c.i === i)!;
			state.seen[sent.k] = sent.next;
		}
		again ||= result.stale.length > 0;
		full += result.full.length;
		keepState(state);
	}
	if (full)
		throw new Refused(
			`${full} ${
				full === 1 ? 'flow is' : 'flows are'
			} not backed up: too big, or the backup is full.`,
			413
		);
	return again;
}

let running: Promise<void> | null = null;
let queued = false;
export function syncNow(): Promise<void> {
	if (running) {
		queued = true;
		return running;
	}
	const run = async () => {
		const state = readState();
		if (!state) return cloud.set({ on: false, busy: false, error: '' });
		cloud.update((c) => ({ ...c, on: true, busy: true }));
		try {
			const keys = await keysFor(state.key);
			resolvePendingAction(get(nodes));
			saveOpenWork();
			for (let tries = 0; tries < 3; tries++) if (!(await round(state, keys))) break;
			state.at = Date.now();
			keepState(state);
			if (readState()?.key === state.key)
				cloud.set({ on: true, busy: false, at: state.at, error: '' });
		} catch (e) {
			const status = e instanceof Refused ? e.status : 0;
			if (status === 404 && readState()?.key === state.key) {
				localStorage.removeItem(STATE);
				cloud.set({
					on: false,
					busy: false,
					error: 'That backup was deleted, so backup is off here. Your flows are still here.'
				});
			} else
				cloud.update((c) => ({
					...c,
					busy: false,
					error: status
						? (e as Error).message
						: (e as Error).name === 'QuotaExceededError'
						? 'This browser is out of space, so not everything could be brought in.'
						: 'Not backed up yet: no connection. It will try again.'
				}));
		} finally {
			refreshSaved();
			refreshLibrary();
		}
	};
	// two tabs take turns, so neither works from a stale list
	const locked = (): Promise<void> =>
		navigator.locks ? (navigator.locks.request('rt-cloud', run) as Promise<void>) : run();
	running = locked().finally(() => {
		running = null;
		if (queued) {
			queued = false;
			void syncNow();
		}
	});
	return running;
}

function deviceName() {
	const ua = navigator.userAgent;
	if (/iPhone/.test(ua)) return 'iPhone';
	if (/iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
	if (/Android/.test(ua)) return 'Android';
	if (/Mac/.test(ua)) return 'Mac';
	if (/Windows/.test(ua)) return 'Windows';
	return /CrOS/.test(ua) ? 'Chromebook' : 'another device';
}

export const cloudKey = () => readState()?.key ?? '';

export async function turnOn() {
	const key = encodeKey(crypto.getRandomValues(new Uint8Array(16)));
	await start(key, 'create');
}
export async function join(text: string) {
	const key = readKey(text);
	if (!key) throw new Error("That doesn't look like a recovery key.");
	await start(key, 'list');
}
async function start(key: string, action: 'create' | 'list') {
	await ask(await keysFor(key), action);
	const state: State = { key, device: deviceName(), seen: {} };
	localStorage.setItem(STATE, JSON.stringify(state));
	cloud.set({ on: true, busy: true, error: '' });
	await syncNow();
}
// This device forgets the key. The backup itself stays.
export function turnOff() {
	localStorage.removeItem(STATE);
	cloud.set({ on: false, busy: false, error: '' });
}
export async function deleteBackup() {
	const state = readState();
	if (!state) return;
	await running;
	await ask(await keysFor(state.key), 'delete');
	turnOff();
}

let started = false;
export function startCloud() {
	if (started) return;
	started = true;
	let waiting: ReturnType<typeof setTimeout> | null = null;
	let last = 0;
	const now = () => {
		if (!readState()) return;
		if (waiting) clearTimeout(waiting);
		waiting = null;
		last = Date.now();
		void syncNow();
	};
	// about a minute after a change, however long the typing goes on
	const soon = () => {
		if (!waiting && !running && readState()) waiting = setTimeout(now, WAIT);
	};
	const state = readState();
	cloud.set({ on: !!state, busy: false, at: state?.at, error: '' });
	subscribeFlowsChange(soon);
	nodes.subscribe(soon);
	library.subscribe(soon);
	const back = () => {
		if (document.hidden) now();
		else if (Date.now() - last > 30_000) now();
	};
	document.addEventListener('visibilitychange', back);
	window.addEventListener('focus', () => Date.now() - last > 30_000 && now());
	window.addEventListener('online', now);
	now();
}
