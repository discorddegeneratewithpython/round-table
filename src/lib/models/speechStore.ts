// The speech builder's work, kept on this device so a reload loses nothing. It uses
// IndexedDB because a block file is too big for localStorage.
function store<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>) {
	return new Promise<T>((done, fail) => {
		const open = indexedDB.open('rt-speech', 1);
		open.onupgradeneeded = () => open.result.createObjectStore('kept');
		open.onerror = () => fail(open.error);
		open.onsuccess = () => {
			const db = open.result;
			const tx = db.transaction('kept', mode);
			const request = use(tx.objectStore('kept'));
			tx.oncomplete = () => (db.close(), done(request.result));
			tx.onerror = tx.onabort = () => (db.close(), fail(tx.error));
		};
	});
}

// Private browsing or a full disk just means nothing is kept.
export const keep = (key: string, value: unknown) =>
	store('readwrite', (s) => s.put(value, key)).catch(() => undefined);
export const recall = <T>(key: string) =>
	store<T>('readonly', (s) => s.get(key)).catch(() => undefined);
export const forget = () => store('readwrite', (s) => s.clear()).catch(() => undefined);
