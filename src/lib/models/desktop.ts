// The desktop app is this same site in its own window (desktop/). A browser gives a
// site about 5 MB of localStorage; there, whatever no longer fits spills into
// IndexedDB, which is only limited by the disk.
export const desktop =
	typeof window !== 'undefined' &&
	!!(window as { __ROUND_TABLE_DESKTOP__?: boolean }).__ROUND_TABLE_DESKTOP__;

const spilled = new Map<string, string>();
let db: IDBDatabase | null = null;
let ready: Promise<void> | null = null;

const done = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
const store = (mode: IDBTransactionMode) =>
	db!.transaction('kv', mode, { durability: 'strict' }).objectStore('kv');

async function open() {
	const request = indexedDB.open('rt-desktop', 1);
	request.onupgradeneeded = () => request.result.createObjectStore('kv');
	db = await done(request);
	const all = store('readonly');
	const [keys, values] = await Promise.all([done(all.getAllKeys()), done(all.getAll())]);
	keys.forEach((key, i) => spilled.set(String(key), String(values[i])));
	patch();
}

function patch() {
	const proto = Storage.prototype;
	const { getItem, setItem, removeItem } = proto;
	proto.getItem = function (key) {
		if (this === localStorage && spilled.has(key)) return spilled.get(key)!;
		return getItem.call(this, key);
	};
	const spill = (key: string, value: string) => {
		spilled.set(key, value);
		const write = store('readwrite');
		write.put(value, key);
		// the old copy goes only once the new one is on disk
		write.transaction.oncomplete = () => removeItem.call(localStorage, key);
	};
	proto.setItem = function (key, value) {
		if (this !== localStorage) return setItem.call(this, key, value);
		if (spilled.has(key)) return spill(key, String(value));
		try {
			setItem.call(this, key, value);
		} catch {
			spill(key, String(value));
		}
	};
	proto.removeItem = function (key) {
		if (this === localStorage && spilled.delete(key)) store('readwrite').delete(key);
		removeItem.call(this, key);
	};
}

// Resolves once anything that spilled earlier can be read again.
export function openStorage() {
	// if it cannot open, the app still runs with the ordinary limit
	if (desktop) ready ??= open().catch(() => {});
	return ready ?? Promise.resolve();
}
