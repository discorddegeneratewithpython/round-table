// Earlier states of a saved flow. They are a safety net, so they give way first
// when the browser runs low on room.
import { desktop } from './desktop';

export type Version = { at: string; data: string };

const slot = (key: string) => `versions:${key}`;
const KEEP = desktop ? 100 : 8;
// one flow's history never takes more than this
const MOST = desktop ? Infinity : 400_000;
// an edit this long after the last version keeps the state from before it
const GAP = 10 * 60_000;

export function readVersions(key: string): Version[] {
	try {
		const list = JSON.parse(localStorage.getItem(slot(key)) || '[]');
		return Array.isArray(list) ? list.filter((v) => typeof v?.data === 'string') : [];
	} catch {
		return [];
	}
}

export function addVersion(key: string, data: string, now = false) {
	const list = readVersions(key);
	if (list[0]?.data === data) return;
	if (!now && list[0] && Date.now() - new Date(list[0].at).getTime() < GAP) return;
	list.unshift({ at: new Date().toISOString(), data });
	list.length = Math.min(list.length, KEEP);
	while (list.length > 1 && list.reduce((n, v) => n + v.data.length, 0) > MOST) list.pop();
	try {
		localStorage.setItem(slot(key), JSON.stringify(list));
	} catch {
		// full: the flow itself matters more
	}
}

export const dropVersions = (key: string) => localStorage.removeItem(slot(key));

export function dropAllVersions() {
	for (const key of Object.keys(localStorage))
		if (key.startsWith('versions:')) localStorage.removeItem(key);
}
