// Column widths set by dragging, remembered per kind of flow on this device.
import { writable } from 'svelte/store';

type Widths = { [shape: string]: (number | null)[] };
const KEY = 'rt-widths';
function load(): Widths {
	try {
		return JSON.parse(localStorage.getItem(KEY) || '{}');
	} catch {
		return {};
	}
}
export const widths = writable<Widths>(typeof localStorage === 'undefined' ? {} : load());

export function setWidth(shape: string, index: number, width: number | null) {
	widths.update((all) => {
		const row = [...(all[shape] ?? [])];
		row[index] = width == null ? null : Math.round(Math.max(100, Math.min(640, width)));
		const next = { ...all, [shape]: row };
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {}
		return next;
	});
	// cards measure their own height, so tell them the width changed
	requestAnimationFrame(() => window.dispatchEvent(new Event('rt-reflow')));
}
