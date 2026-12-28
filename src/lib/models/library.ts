// Folders and names for saved flows. Kept apart from the flows themselves, so
// autosave never has to know where a flow is filed.
import { get, writable } from 'svelte/store';

export type DocTag = 'rfd' | 'opponent' | 'judge' | 'research';
export type Doc = { id: string; tag: DocTag; name: string; text: string; added: number };
export type Folder = {
	name: string;
	parent: string | null;
	color?: string;
	trashed?: number;
	// a tournament holds rounds and its own paperwork; plain folders have neither
	kind?: 'tournament' | 'round';
	docs?: Doc[];
};
export type Library = {
	folders: Record<string, Folder>;
	place: Record<string, string>;
	names: Record<string, string>;
	stars: Record<string, boolean>;
	// flow keys, with when they were thrown out. Folders carry their own mark.
	trash: Record<string, number>;
};

const KEY = 'flowLibrary';
const empty = (): Library => ({ folders: {}, place: {}, names: {}, stars: {}, trash: {} });

export function readLibrary(): Library {
	try {
		return tidy({ ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') });
	} catch {
		return empty();
	}
}

// A folder pointing at a missing parent, or round in a circle, would vanish with
// everything in it. Bring it back to the top instead.
function tidy(l: Library) {
	l.folders ||= {};
	l.place ||= {};
	l.names ||= {};
	l.stars ||= {};
	l.trash ||= {};
	for (const [id, folder] of Object.entries(l.folders)) {
		if (typeof folder?.name !== 'string') {
			delete l.folders[id];
			continue;
		}
		const seen = new Set([id]);
		for (let up = folder.parent; up; up = l.folders[up].parent) {
			if (!l.folders[up] || seen.has(up)) {
				folder.parent = null;
				break;
			}
			seen.add(up);
		}
	}
	return l;
}

export const refreshLibrary = () => library.set(readLibrary());

export const library = writable<Library>(
	typeof localStorage === 'undefined' ? empty() : readLibrary()
);
// the folder on screen, where new and uploaded flows land
export const openFolder = writable<string | null>(null);

// false when the browser is too full to keep the change
function change(edit: (l: Library) => void) {
	// another tab may have filed something since we last looked
	const next = readLibrary();
	edit(next);
	let kept = true;
	try {
		localStorage.setItem(KEY, JSON.stringify(next));
	} catch {
		// a full browser: the flows are safe, only the filing is lost
		kept = false;
	}
	library.set(next);
	return kept;
}

export function addFolder(name: string, parent: string | null, kind?: Folder['kind']) {
	const id = crypto.randomUUID();
	change((l) => (l.folders[id] = { name, parent, ...(kind && { kind }) }));
	return id;
}

// "Round 3" after Round 2, even if Round 1 was thrown out
export function nextRound(l: Library, tournament: string) {
	const taken = Object.values(l.folders)
		.filter((f) => f.parent === tournament && f.kind === 'round')
		.map((f) => Number(f.name.match(/\d+/)?.[0]) || 0);
	return `Round ${Math.max(0, ...taken) + 1}`;
}

export function addDoc(folder: string, doc: Omit<Doc, 'id' | 'added'>) {
	const added = { ...doc, id: crypto.randomUUID(), added: Date.now() };
	const before = readLibrary().folders[folder]?.docs ?? [];
	const kept = change((l) => l.folders[folder] && (l.folders[folder].docs = [...before, added]));
	// do not show something that was never written
	if (!kept) refreshLibrary();
	return kept;
}

export const removeDoc = (folder: string, id: string) =>
	change((l) => {
		const docs = l.folders[folder]?.docs;
		if (docs) l.folders[folder].docs = docs.filter((d) => d.id !== id);
	});

export const renameFolder = (id: string, name: string) =>
	change((l) => l.folders[id] && (l.folders[id].name = name));

// Removing a folder never removes flows: everything in it moves up a level.
export function removeFolder(id: string) {
	let up: string | null = null;
	change((l) => {
		up = l.folders[id]?.parent ?? null;
		for (const folder of Object.values(l.folders)) if (folder.parent === id) folder.parent = up;
		for (const [key, at] of Object.entries(l.place))
			if (at === id) {
				if (up) l.place[key] = up;
				else delete l.place[key];
			}
		delete l.folders[id];
	});
	if (get(openFolder) === id) openFolder.set(up);
}

export const fileFlow = (key: string, folder: string | null) =>
	change((l) => (folder ? (l.place[key] = folder) : delete l.place[key]));

export const renameFlow = (key: string, name: string) =>
	change((l) => (name ? (l.names[key] = name) : delete l.names[key]));

export const forgetFlow = (key: string) =>
	change((l) => {
		delete l.place[key];
		delete l.names[key];
		delete l.stars[key];
		delete l.trash[key];
	});

// "Spring / Round 2", for lists
export function folderPath(l: Library, id: string | null): string {
	const parts: string[] = [];
	while (id && l.folders[id] && parts.length < 20) {
		parts.unshift(l.folders[id].name);
		id = l.folders[id].parent;
	}
	return parts.join(' / ');
}

// a folder is in the trash when it, or anything above it, was thrown out
export function inTrash(l: Library, folder: string | null | undefined) {
	for (let id = folder; id && l.folders[id]; id = l.folders[id].parent)
		if (l.folders[id].trashed) return true;
	return false;
}
export const flowInTrash = (l: Library, key: string) => !!l.trash[key] || inTrash(l, l.place[key]);

export function isWithin(l: Library, folder: string | null, id: string) {
	for (let at = folder; at && l.folders[at]; at = l.folders[at].parent) if (at === id) return true;
	return false;
}

// Ids are flow keys ("flow:…") or folder ids, so one list can hold both.
export function moveItems(ids: string[], to: string | null) {
	change((l) => {
		for (const id of ids) {
			if (l.folders[id]) {
				if (!isWithin(l, to, id)) l.folders[id].parent = to;
			} else if (to) l.place[id] = to;
			else delete l.place[id];
		}
	});
}

export function starItems(ids: string[], on: boolean) {
	change((l) => {
		for (const id of ids) {
			if (on) l.stars[id] = true;
			else delete l.stars[id];
		}
	});
}

export function trashItems(ids: string[]) {
	const now = Date.now();
	change((l) => {
		for (const id of ids) {
			if (l.folders[id]) l.folders[id].trashed = now;
			else l.trash[id] = now;
		}
	});
	if (inTrash(get(library), get(openFolder))) openFolder.set(null);
}

export function restoreItems(ids: string[]) {
	change((l) => {
		for (const id of ids) {
			const folder = l.folders[id];
			if (folder) {
				delete folder.trashed;
				// its old home may be gone or thrown out since
				if (inTrash(l, folder.parent)) folder.parent = null;
			} else {
				delete l.trash[id];
				if (inTrash(l, l.place[id])) delete l.place[id];
			}
		}
	});
}

export function colorFolder(id: string, color: string) {
	change((l) => {
		if (!l.folders[id]) return;
		if (color) l.folders[id].color = color;
		else delete l.folders[id].color;
	});
}

// Takes these folders out for good and says which flows went with them.
export function destroyFolders(ids: string[], flows: string[]) {
	const current = readLibrary();
	const doomed = Object.keys(current.folders).filter((f) =>
		ids.some((id) => isWithin(current, f, id))
	);
	const gone = flows.filter((key) => doomed.includes(current.place[key]));
	change((l) => {
		for (const id of doomed) {
			delete l.folders[id];
			delete l.stars[id];
		}
	});
	return gone;
}

// Folders from a backup file, without touching anything already here.
export function mergeLibrary(theirs: Partial<Library> | undefined) {
	if (!theirs) return;
	change((l) => {
		for (const [id, f] of Object.entries(theirs.folders ?? {}))
			if (typeof f?.name === 'string')
				l.folders[id] ??= { ...f, name: f.name, parent: f.parent ?? null };
		for (const [key, id] of Object.entries(theirs.place ?? {})) l.place[key] ??= id;
		for (const [key, name] of Object.entries(theirs.names ?? {})) l.names[key] ??= name;
		for (const id of Object.keys(theirs.stars ?? {})) l.stars[id] = true;
		for (const [key, at] of Object.entries(theirs.trash ?? {})) l.trash[key] ??= at;
		tidy(l);
	});
}
