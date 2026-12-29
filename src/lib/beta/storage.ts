// The /beta and /revolution builds each keep saves of their own, the same way.
// The /beta build shares an address with the main site, so it keeps its own saves:
// everything it stores goes to its own database, and the main site's copies are only read.
// No 5 MB ceiling, and each save writes just the entry that changed.


const done = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

// looks like localStorage to the rest of the app, Object.keys included
export function facade(
	map: Map<string, string>,
	changed: (key: string, value: string | null) => void
): Storage {
	const api = {
		getItem: (key: string) => map.get(key) ?? null,
		setItem(key: string, value: string) {
			const text = String(value);
			if (map.get(key) === text) return;
			map.set(key, text);
			changed(key, text);
		},
		removeItem(key: string) {
			if (map.delete(key)) changed(key, null);
		},
		clear() {
			for (const key of [...map.keys()]) api.removeItem(key);
		},
		key: (i: number) => [...map.keys()][i] ?? null,
		get length() {
			return map.size;
		}
	};
	return new Proxy(api, {
		ownKeys: () => [...map.keys()],
		getOwnPropertyDescriptor: (_, key) =>
			map.has(key as string)
				? { value: map.get(key as string), enumerable: true, configurable: true }
				: undefined,
		get: (target, key) =>
			key in target ? Reflect.get(target, key) : map.get(key as string) ?? undefined
	}) as unknown as Storage;
}

// this tab's own memory, under its own names
function prefixed(real: Storage, prefix: string): Storage {
	return {
		getItem: (k) => real.getItem(prefix + k),
		setItem: (k, v) => real.setItem(prefix + k, v),
		removeItem: (k) => real.removeItem(prefix + k),
		clear: () => Object.keys(real).forEach((k) => k.startsWith(prefix) && real.removeItem(k)),
		key: (i) => Object.keys(real).filter((k) => k.startsWith(prefix))[i]?.slice(prefix.length) ?? null,
		get length() {
			return Object.keys(real).filter((k) => k.startsWith(prefix)).length;
		}
	};
}

const COPIED = 'beta:copied';

// Brings over flows made on the main site, once each. Settings come along the first time.
export function copyFromMain(mine: Storage, main: Storage) {
	const copied = new Set<string>(JSON.parse(mine.getItem(COPIED) || '[]'));
	const first = !mine.getItem(COPIED);
	const list = (from: Storage) => {
		try {
			return JSON.parse(from.getItem('savedFlows') || '{}') as Record<string, unknown>;
		} catch {
			return {};
		}
	};
	const theirs = list(main);
	const index = list(mine);
	let added = 0;
	for (let i = 0; i < main.length; i++) {
		const key = main.key(i) ?? '';
		const flow = key.startsWith('flow:');
		if (key === 'savedFlows' || key === 'round-device') continue;
		if (flow ? copied.has(key) : !first || key.startsWith('versions:')) continue;
		const value = main.getItem(key);
		if (value === null) continue;
		if (flow) {
			copied.add(key);
			if (mine.getItem(key) !== null) continue;
			if (theirs[key]) index[key] = theirs[key];
			added++;
		}
		mine.setItem(key, value);
	}
	if (added || first) mine.setItem('savedFlows', JSON.stringify(index));
	mine.setItem(COPIED, JSON.stringify([...copied]));
}

async function openStore(name: string) {
	const open = indexedDB.open(name, 1);
	open.onupgradeneeded = () => open.result.createObjectStore('kv');
	const db = await done(open);
	const all = db.transaction('kv').objectStore('kv');
	const [keys, values] = await Promise.all([done(all.getAllKeys()), done(all.getAll())]);
	const map = new Map<string, string>(keys.map((k, i) => [String(k), String(values[i])]));
	return { db, map };
}

export async function betaStorage(track: 'beta' | 'rev' = 'beta') {
	const DB = `rt-${track}-store`;
	const { db, map } = await openStore(DB);
	// Revolution starts from what is in the beta, then picks up anything only main has.
	const older = track === 'rev' ? (await openStore('rt-beta-store')).map : null;

	// other beta tabs hear about changes, like the storage event would tell them
	const tabs = new BroadcastChannel(DB);
	const storage = facade(map, (key, value) => {
		const tx = db.transaction('kv', 'readwrite');
		if (value === null) tx.objectStore('kv').delete(key);
		else tx.objectStore('kv').put(value, key);
		tx.commit?.();
		tabs.postMessage([key, value]);
	});
	tabs.onmessage = ({ data: [key, value] }) => {
		if (value === null) map.delete(key);
		else map.set(key, value);
		dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
	};

	const main = window.localStorage;
	const session = prefixed(window.sessionStorage, `${track}:`);
	Object.defineProperty(window, 'localStorage', { configurable: true, get: () => storage });
	Object.defineProperty(window, 'sessionStorage', { configurable: true, get: () => session });
	if (older?.size) copyFromMain(storage, facade(older, () => {}));
	copyFromMain(storage, main);

	// block files and backups have databases of their own; keep those apart too
	const openDb = indexedDB.open.bind(indexedDB);
	indexedDB.open = (name, version) =>
		openDb(name.startsWith('rt-') && !name.endsWith('-store') ? `${track}-${name}` : name, version);
}
