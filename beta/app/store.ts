// Saves only the records that changed, in a database of its own. The main site's saves are only ever read.
import { apply, flowsOf, newDoc, type Doc, type Op } from '../core/doc.ts';
import { between } from '../core/rank.ts';
import { fromOld } from '../core/legacy.ts';

const open = new Promise<IDBDatabase>((resolve, reject) => {
	const req = indexedDB.open('rt-beta', 1);
	req.onupgradeneeded = () => {
		req.result.createObjectStore('flows', { keyPath: 'id' });
		req.result.createObjectStore('args', { keyPath: 'id' });
	};
	req.onsuccess = () => resolve(req.result);
	req.onerror = () => reject(req.error);
});
const done = <T>(req: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});

export async function load(): Promise<Doc> {
	const tx = (await open).transaction(['flows', 'args']);
	const [flows, args] = await Promise.all([
		done(tx.objectStore('flows').getAll()),
		done(tx.objectStore('args').getAll())
	]);
	const doc = newDoc();
	apply(doc, [
		...flows.map((value): Op => ({ t: 'flow', id: value.id, value })),
		...args.map((value): Op => ({ t: 'arg', id: value.id, value }))
	]);
	return doc;
}

const dirty = new Map<string, 'flows' | 'args'>();
let timer = 0;
let source: Doc;
export let onSaveError = () => {};
export const whenSaveFails = (fn: () => void) => (onSaveError = fn);

export function save(doc: Doc, ops: Op[]) {
	source = doc;
	for (const op of ops) dirty.set(op.id, op.t === 'flow' ? 'flows' : 'args');
	timer ||= window.setTimeout(flush, 250);
}

export async function flush() {
	clearTimeout(timer);
	timer = 0;
	if (!dirty.size) return;
	const batch = [...dirty];
	dirty.clear();
	try {
		const tx = (await open).transaction(['flows', 'args'], 'readwrite');
		for (const [id, where] of batch) {
			const value = source[where].get(id);
			if (value) tx.objectStore(where).put(value);
			else tx.objectStore(where).delete(id);
		}
		await new Promise<void>((resolve, reject) => {
			tx.oncomplete = () => resolve();
			tx.onerror = tx.onabort = () => reject(tx.error);
		});
	} catch {
		for (const [id, where] of batch) dirty.set(id, where);
		onSaveError();
	}
}
addEventListener('pagehide', () => void flush());
addEventListener('visibilitychange', () => document.hidden && void flush());

/** Copies flows saved by the main site. Flows already here are left as they are. */
export function bringIn(doc: Doc): Op[] {
	const ops: Op[] = [];
	const keys = Object.keys(localStorage).filter((k) => k.startsWith('flow:')).sort();
	let rank = flowsOf(doc).at(-1)?.rank ?? '';
	for (const key of keys) {
		try {
			const old = fromOld(JSON.parse(localStorage.getItem(key)!));
			const fresh = new Set([...old.flows.keys()].filter((id) => !doc.flows.has(id)));
			for (const id of fresh) {
				const value = old.flows.get(id)!;
				// an untouched empty flow isn't worth copying
				if (!value.title && ![...old.args.values()].some((a) => a.flow === id && a.text)) {
					fresh.delete(id);
					continue;
				}
				rank = between(rank);
				ops.push({ t: 'flow', id, value: { ...value, rank } });
			}
			for (const value of old.args.values())
				if (fresh.has(value.flow)) ops.push({ t: 'arg', id: value.id, value });
			apply(doc, ops.filter((o) => o.t !== 'set' && !doc[o.t === 'flow' ? 'flows' : 'args'].has(o.id)));
		} catch {
			// a damaged old save stays where it is
		}
	}
	return ops;
}
