import { readLibrary, mergeLibrary, type Library } from './library';
// Backups outside the browser's own storage. Chrome and Edge can write into a
// folder the person picks. Safari and Firefox do not allow that, so there the
// best we can do is one download holding every saved flow.
import { get, writable } from 'svelte/store';
import { downloadString, getJson } from './file';
import { fileName as safeName, saveOpenWork } from './autoSave';
import { isNodesWorthSaving } from './node';
import { nodes, sideDocText, subscribeFlowsChange } from './store';

type Folder = FileSystemDirectoryHandle & {
	queryPermission(o: object): Promise<string>;
	requestPermission(o: object): Promise<string>;
};
type Status = { state: 'off' | 'on' | 'paused' | 'error'; folder?: string; at?: number };

export const canPickFolder = () => 'showDirectoryPicker' in window;
export const backupStatus = writable<Status>({ state: 'off' });

let folder: Folder | null = null;
let file = '';
let waiting: ReturnType<typeof setTimeout> | null = null;

function db(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open('rt-backup', 1);
		open.onupgradeneeded = () => open.result.createObjectStore('kept');
		open.onsuccess = () => resolve(open.result);
		open.onerror = () => reject(open.error);
	});
}
async function kept(value?: Folder | null): Promise<Folder | null> {
	const store = (await db()).transaction('kept', 'readwrite').objectStore('kept');
	return new Promise((resolve, reject) => {
		const request =
			value === undefined
				? store.get('folder')
				: value
				? store.put(value, 'folder')
				: store.delete('folder');
		request.onsuccess = () => resolve((value === undefined ? request.result : value) ?? null);
		request.onerror = () => reject(request.error);
	});
}

// one file per sitting, so an emptied or new board never writes over old work
function fileName() {
	const stored = sessionStorage.getItem('rt-backup-file');
	if (stored) return stored;
	const d = new Date();
	const two = (n: number) => String(n).padStart(2, '0');
	const name = `round-table ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(
		d.getHours()
	)}.${two(d.getMinutes())}.${two(d.getSeconds())}.json`;
	sessionStorage.setItem('rt-backup-file', name);
	return name;
}

async function write() {
	if (!folder || !isNodesWorthSaving(get(nodes))) return;
	try {
		if ((await folder.queryPermission({ mode: 'readwrite' })) !== 'granted')
			return backupStatus.set({ state: 'paused', folder: folder.name });
		file ||= fileName();
		const handle = await folder.getFileHandle(file, { create: true });
		const out = await handle.createWritable();
		await out.write(getJson(get(nodes), get(sideDocText)));
		await out.close();
		backupStatus.set({ state: 'on', folder: folder.name, at: Date.now() });
	} catch {
		backupStatus.set({ state: 'error', folder: folder.name });
	}
}
function soon() {
	if (!folder || waiting) return;
	waiting = setTimeout(() => {
		waiting = null;
		void write();
	}, 3000);
}

export async function chooseFolder() {
	const picker = (window as unknown as { showDirectoryPicker(o: object): Promise<Folder> })
		.showDirectoryPicker;
	try {
		folder = await picker.call(window, { mode: 'readwrite', id: 'round-table' });
	} catch {
		return; // closed the picker
	}
	await kept(folder).catch(() => null);
	backupStatus.set({ state: 'on', folder: folder.name });
	await write();
}
export async function resumeBackup() {
	if (!folder) return;
	if ((await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') return;
	backupStatus.set({ state: 'on', folder: folder.name });
	await write();
}
export async function stopBackup() {
	folder = null;
	await kept(null).catch(() => null);
	backupStatus.set({ state: 'off' });
}

export async function startBackup() {
	subscribeFlowsChange(soon);
	nodes.subscribe(soon);
	window.addEventListener('pagehide', () => void write());
	if (!canPickFolder()) return;
	folder = await kept().catch(() => null);
	if (!folder) return;
	const granted = (await folder.queryPermission({ mode: 'readwrite' })) === 'granted';
	backupStatus.set({ state: granted ? 'on' : 'paused', folder: folder.name });
}

// Some flows, and the folders they sit in, as one file that Open can read back.
export function downloadSelection(keys: string[], folders: string[], name: string) {
	const all = readLibrary();
	const index = JSON.parse(localStorage.getItem('savedFlows') || '{}');
	const part = {
		folders: {} as Library['folders'],
		place: {} as Library['place'],
		names: {} as Library['names']
	};
	// the top of what was picked becomes the top of the file
	for (const id of folders)
		if (all.folders[id])
			part.folders[id] = {
				...all.folders[id],
				parent: folders.includes(all.folders[id].parent ?? '') ? all.folders[id].parent : null
			};
	const flows: { [key: string]: string } = {};
	const picked: { [key: string]: unknown } = {};
	for (const key of keys) {
		const data = localStorage.getItem(key);
		if (!data || !index[key]) continue;
		flows[key] = data;
		picked[key] = index[key];
		if (part.folders[all.place[key]]) part.place[key] = all.place[key];
		if (all.names[key]) part.names[key] = all.names[key];
	}
	downloadString(
		JSON.stringify({ isBackup: true, index: picked, flows, library: part }),
		safeName(name)
	);
}

// Everything saved in this browser, as one file that Open can read back.
export function downloadEverything() {
	// the open flow may hold changes that aren't saved yet
	saveOpenWork();
	const flows: { [key: string]: string } = {};
	const index = JSON.parse(localStorage.getItem('savedFlows') || '{}');
	for (const key of Object.keys(index)) {
		const data = localStorage.getItem(key);
		if (data) flows[key] = data;
	}
	const day = new Date().toISOString().slice(0, 10);
	downloadString(
		JSON.stringify({ isBackup: true, index, flows, library: readLibrary() }),
		`round-table-backup-${day}.json`
	);
}
export function restoreEverything(data: {
	index?: object;
	flows?: { [key: string]: string };
	library?: Partial<Library>;
}) {
	const index = JSON.parse(localStorage.getItem('savedFlows') || '{}');
	const theirs = (data.index ?? {}) as { [key: string]: unknown };
	let added = 0;
	for (const [key, flow] of Object.entries(data.flows ?? {})) {
		// only our own keys, and never over something already here
		if (
			!key.startsWith('flow:') ||
			typeof flow !== 'string' ||
			!Array.isArray((theirs[key] as { flowInfos?: unknown })?.flowInfos) ||
			index[key]
		)
			continue;
		try {
			localStorage.setItem(key, flow);
			index[key] = theirs[key];
			// saved one at a time, so running out of room keeps what fitted
			localStorage.setItem('savedFlows', JSON.stringify(index));
		} catch {
			localStorage.removeItem(key);
			delete index[key];
			break;
		}
		added++;
	}
	mergeLibrary(data.library);
	return added;
}
