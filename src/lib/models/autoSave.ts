import { nodes, sideDocText, subscribeFlowsChange } from '$lib/models/store';
import type { Writable } from 'svelte/store';
import { writable, derived } from 'svelte/store';
import { getJson, loadNodes, downloadString } from './file';
import { getNode, isNodesWorthSaving, type Nodes } from './node';
import { desktop } from './desktop';
import { replaceNodes } from './nodeDecorateAction';
import { addVersion, dropVersions, dropAllVersions, readVersions } from './versions';

let flowKey: NodeKey | null = null;
const savedNodesDatasMut: Writable<SavedNodesDatas> = writable(getSavedNodesDatas());
// export read-only version
export const savedNodesDatas = derived(savedNodesDatasMut, (value) => value);

// Saved flows are never deleted on their own. Browsers give a site about 5 MB,
// so say so before it runs out.
const NEARLY_FULL = 3_500_000;
export const storageWarning = writable('');

export type NodeKey = string;

export type SavedNodesData = {
	created: string;
	modified: string;
	flowInfos: { content: string; invert: boolean }[];
};

export type SavedNodesDatas = {
	[key: NodeKey]: SavedNodesData;
};

function newNodeKey(): NodeKey {
	const uuid = crypto.randomUUID();
	return `flow:${uuid}`;
}

let $nodes: Nodes;
nodes.subscribe((nodes) => {
	$nodes = nodes;
});

let $sideDocText: string;
sideDocText.subscribe((sideDocText) => {
	$sideDocText = sideDocText;
});

let $savedNodesDatasMut: SavedNodesDatas;
let reading = false;
savedNodesDatasMut.subscribe((value) => {
	$savedNodesDatasMut = value;
	// only reading what another tab wrote: writing it back could undo a newer change
	if (reading) return;
	try {
		localStorage.setItem('savedFlows', JSON.stringify(value));
	} catch {
		// saveNodes reports a full browser; nothing here should stop the editor
	}
});

let lastSaveTime: number = Date.now();
export function maybeSaveNodes() {
	if (!isNodesWorthSaving($nodes)) return;
	const now = Date.now();
	if (now - lastSaveTime < 5000) return;
	lastSaveTime = now;
	saveNodes($nodes, $sideDocText);
}

// A save is asked for just before a change lands. While one flow is being swapped for
// another, that would write the outgoing one under the wrong name, so hold off.
const holdAutoSave = () => (lastSaveTime = Date.now());

// Keeps the open work in this tab across a reload, which phones do on their own.
const OPEN_KEY = 'flower-open';
const OPEN_DATA_KEY = 'flower-open-data';
export function keepOpenWork() {
	if (!isNodesWorthSaving($nodes)) return sessionStorage.removeItem(OPEN_KEY);
	// If the browser is full, hold the work in the tab itself across the reload.
	if (saveNodes($nodes, $sideDocText)) {
		sessionStorage.removeItem(OPEN_DATA_KEY);
		if (flowKey) sessionStorage.setItem(OPEN_KEY, flowKey);
	} else {
		sessionStorage.removeItem(OPEN_KEY);
		try {
			sessionStorage.setItem(OPEN_DATA_KEY, getJson($nodes, $sideDocText));
		} catch {
			// the warning on screen already says to download it
		}
	}
}
export function restoreOpenWork() {
	if ($nodes.root.children.length) return false;
	const held = sessionStorage.getItem(OPEN_DATA_KEY);
	if (held) {
		const loaded = loadNodes(JSON.parse(held));
		sideDocText.set(loaded.sideDocText);
		replaceNodes(loaded.nodes);
		return true;
	}
	const key = sessionStorage.getItem(OPEN_KEY);
	if (!key) return false;
	loadSavedNodes(key, true);
	return true;
}

export const openKey = () => flowKey;
// an undone delete goes back to the saved copy it came from
export const setOpenKey = (key: NodeKey) => (flowKey = key);

// Saves what is open before something else takes its place. False means it
// couldn't be saved, so don't swap it out.
export function saveOpenWork() {
	if (!isNodesWorthSaving($nodes)) return true;
	return saveNodes($nodes, $sideDocText);
}

export function copySaved(key: NodeKey) {
	const data = localStorage.getItem(key);
	const entry = getSavedNodesDatas()[key];
	if (!data || !entry) return null;
	const copy = newNodeKey();
	const now = new Date().toISOString();
	const index = { ...getSavedNodesDatas(), [copy]: { ...entry, created: now, modified: now } };
	try {
		localStorage.setItem(copy, data);
		localStorage.setItem('savedFlows', JSON.stringify(index));
	} catch {
		localStorage.removeItem(copy);
		storageWarning.set('Not copied: this browser is out of space.');
		return null;
	}
	savedNodesDatasMut.set(index);
	return copy;
}

// used to indicate that a new flow was created, it's should be put in different save
export function unsetFlowKey() {
	flowKey = null;
	holdAutoSave();
}

subscribeFlowsChange(maybeSaveNodes);

export function getSavedNodesDatas(): SavedNodesDatas {
	const raw = localStorage.getItem('savedFlows');
	if (raw === null) {
		localStorage.setItem('savedFlows', JSON.stringify({}));
		return {};
	}
	try {
		const index = JSON.parse(raw) as SavedNodesDatas;
		if (!index || typeof index !== 'object' || Array.isArray(index)) throw 0;
		for (const [key, entry] of Object.entries(index))
			if (!Array.isArray(entry?.flowInfos)) delete index[key];
		return index;
	} catch {
		return rebuildIndex(raw);
	}
}

// A damaged list must not take the flows with it: list them again from their own data.
function rebuildIndex(damaged: string): SavedNodesDatas {
	const index: SavedNodesDatas = {};
	const now = new Date().toISOString();
	for (let i = 0; i < localStorage.length; i++) {
		const key = localStorage.key(i) ?? '';
		if (!key.startsWith('flow:')) continue;
		try {
			const { nodes } = loadNodes(JSON.parse(localStorage.getItem(key) ?? ''));
			index[key] = {
				created: now,
				modified: now,
				flowInfos: nodes.root.children.map((id) => {
					const value = getNode(nodes, id).unwrap().value;
					return { content: value.content, invert: value.invert };
				})
			};
		} catch {}
	}
	try {
		localStorage.setItem('savedFlows-damaged', damaged);
		localStorage.setItem('savedFlows', JSON.stringify(index));
	} catch {
		// full: the rebuilt list still works for this visit
	}
	return index;
}

export const refreshSaved = () => {
	reading = true;
	savedNodesDatasMut.set(getSavedNodesDatas());
	reading = false;
};

export function loadSavedNodes(key: NodeKey, modifyOriginal = false) {
	const raw = localStorage.getItem(key);
	if (!raw) return false;
	const nodesObj = JSON.parse(raw);
	const loaded = loadNodes(nodesObj);
	const newNodes: Nodes = loaded.nodes;
	// set before replacing, so a save can't land on the flow that was open
	flowKey = modifyOriginal ? key : null;
	holdAutoSave();
	sideDocText.set(loaded.sideDocText);
	replaceNodes(newNodes);
	return true;
}

export function deleteNodes(key: NodeKey) {
	// update in case different tab
	savedNodesDatasMut.set(getSavedNodesDatas());

	localStorage.removeItem(key);
	dropVersions(key);
	if (Object.hasOwn($savedNodesDatasMut, key)) {
		delete $savedNodesDatasMut[key];
		savedNodesDatasMut.set($savedNodesDatasMut);
	}
}
function usedStorage() {
	let used = 0;
	for (let i = 0; i < localStorage.length; i++) {
		const key = localStorage.key(i) ?? '';
		used += key.length + (localStorage.getItem(key)?.length ?? 0);
	}
	return used;
}

let askedToKeep = false;
// Ask the browser not to clear saved flows when the device runs low on space.
// Firefox would show a permission popup, so it is left alone.
function askToKeep() {
	if (askedToKeep || /firefox/i.test(navigator.userAgent)) return;
	askedToKeep = true;
	void navigator.storage?.persist?.().catch(() => false);
}

export function saveNodes(nodes: Nodes, sideDocText: string) {
	// update in case different tab
	savedNodesDatasMut.set(getSavedNodesDatas());
	const data: string = getJson(nodes, sideDocText);
	const isNew = flowKey === null;
	const key = flowKey ?? newNodeKey();
	const unchanged = !isNew && localStorage.getItem(key) === data;
	const index: SavedNodesDatas = {
		...$savedNodesDatasMut,
		[key]: {
			created: $savedNodesDatasMut[key]?.created ?? new Date().toISOString(),
			modified: (unchanged && $savedNodesDatasMut[key]?.modified) || new Date().toISOString(),
			flowInfos: nodes.root.children.map((flowId) => {
				return {
					content: getNode(nodes, flowId).unwrap().value.content,
					invert: getNode(nodes, flowId).unwrap().value.invert
				};
			})
		}
	};
	const before = isNew || unchanged ? null : localStorage.getItem(key);
	if (before) addVersion(key, before);
	const write = () => {
		localStorage.setItem(key, data);
		localStorage.setItem('savedFlows', JSON.stringify(index));
	};
	try {
		try {
			write();
		} catch {
			// old versions are the first thing to give up for room
			dropAllVersions();
			write();
		}
	} catch {
		if (isNew) localStorage.removeItem(key);
		storageWarning.set(
			'Not saved: this browser is out of space. Download this flow, then delete some old saved flows.'
		);
		return false;
	}
	flowKey = key;
	savedNodesDatasMut.set(index);
	storageWarning.set(
		!desktop && usedStorage() > NEARLY_FULL
			? 'Saved flows are filling up this browser. Download the ones you care about and delete some old ones.'
			: ''
	);
	askToKeep();
	return true;
}

export const fileName = (name: string) =>
	`${
		name
			.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, 80) || 'flow'
	}.json`;

// Puts an earlier state back. What was there becomes a version too, so this can
// be undone.
export function restoreVersion(key: NodeKey, at: string) {
	const version = readVersions(key).find((v) => v.at === at);
	const current = localStorage.getItem(key);
	const index = getSavedNodesDatas();
	if (!version || !current || !index[key]) return false;
	try {
		const { nodes } = loadNodes(JSON.parse(version.data));
		addVersion(key, current, true);
		localStorage.setItem(key, version.data);
		index[key] = {
			...index[key],
			modified: new Date().toISOString(),
			flowInfos: nodes.root.children.map((id) => {
				const value = getNode(nodes, id).unwrap().value;
				return { content: value.content, invert: value.invert };
			})
		};
		localStorage.setItem('savedFlows', JSON.stringify(index));
	} catch {
		return false;
	}
	savedNodesDatasMut.set(index);
	// the board is showing what was just replaced
	if (flowKey === key) loadSavedNodes(key, true);
	return true;
}

// Files a flow from a file without putting it on the board.
export function importFlow(data: string) {
	const { nodes, sideDocText } = loadNodes(JSON.parse(data));
	const key = newNodeKey();
	const now = new Date().toISOString();
	const index: SavedNodesDatas = {
		...getSavedNodesDatas(),
		[key]: {
			created: now,
			modified: now,
			flowInfos: nodes.root.children.map((id) => {
				const value = getNode(nodes, id).unwrap().value;
				return { content: value.content, invert: value.invert };
			})
		}
	};
	try {
		localStorage.setItem(key, getJson(nodes, sideDocText));
		localStorage.setItem('savedFlows', JSON.stringify(index));
	} catch {
		localStorage.removeItem(key);
		return null;
	}
	savedNodesDatasMut.set(index);
	return key;
}

export function downloadSavedNodes(key: NodeKey, name = '') {
	const raw = localStorage.getItem(key);
	if (raw === null) return;
	// the name travels with the file, so opening it again keeps it
	const data = JSON.parse(raw);
	downloadString(JSON.stringify(name ? { ...data, name } : data), fileName(name));
}
