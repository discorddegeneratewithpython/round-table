// Folders and names for saved flows. Kept apart from the flows themselves, so
// autosave never has to know where a flow is filed.
import { get, writable } from 'svelte/store';

export type Folder = { name: string; parent: string | null };
export type Library = {
	folders: Record<string, Folder>;
	place: Record<string, string>;
	names: Record<string, string>;
};

const KEY = 'flowLibrary';
const empty = (): Library => ({ folders: {}, place: {}, names: {} });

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

export const library = writable<Library>(typeof localStorage === 'undefined' ? empty() : readLibrary());
// the folder on screen, where new and uploaded flows land
export const openFolder = writable<string | null>(null);

function change(edit: (l: Library) => void) {
	// another tab may have filed something since we last looked
	const next = readLibrary();
	edit(next);
	try {
		localStorage.setItem(KEY, JSON.stringify(next));
	} catch {
		// a full browser: the flows are safe, only the filing is lost
	}
	library.set(next);
}

export function addFolder(name: string, parent: string | null) {
	const id = crypto.randomUUID();
	change((l) => (l.folders[id] = { name, parent }));
	return id;
}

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

// Folders from a backup file, without touching anything already here.
export function mergeLibrary(theirs: Partial<Library> | undefined) {
	if (!theirs) return;
	change((l) => {
		for (const [id, f] of Object.entries(theirs.folders ?? {}))
			if (typeof f?.name === 'string') l.folders[id] ??= { name: f.name, parent: f.parent ?? null };
		for (const [key, id] of Object.entries(theirs.place ?? {})) l.place[key] ??= id;
		for (const [key, name] of Object.entries(theirs.names ?? {})) l.names[key] ??= name;
	});
}
