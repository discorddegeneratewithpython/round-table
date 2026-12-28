// The /beta flow screen: a card only redraws when its own argument changes, and
// arguments far off screen aren't built until you get near them.
import { writable } from 'svelte/store';
import { base } from '$app/paths';
import type { AnyId, BoxId, Nodes } from '$lib/models/node';

// VITE_ENGINE=1 turns it on without the /beta address, so the main tests can run against it
export const engine = base === '/beta' || !!import.meta.env.VITE_ENGINE;

// cards the other side (or yours) never answered
export const missed = writable<Set<string>>(new Set());

// building off-screen cards shifts things below them; that isn't a move to animate
export const quiet = { until: 0 };

/** Everything about an argument that its own card shows. */
export function stamp(nodes: Nodes, id: AnyId) {
	const node = nodes[id];
	if (!node) return null;
	return {
		value: node.value,
		shape: `${node.level}|${node.parent && nodes[node.parent]?.children[0] === id}|${node.children.join()}`
	};
}

/** Roughly how tall an argument and its answers will be, as [lines of text, rows]. */
export function size(nodes: Nodes, id: BoxId): [number, number] {
	const node = nodes[id];
	const text = node?.value.tag === 'box' ? node.value.content : '';
	// a card at the usual width fits about 24 letters a line
	const own = Math.max(1, Math.ceil(text.length / 24));
	let lines = 0;
	let rows = 0;
	for (const kid of (node?.children ?? []) as BoxId[]) {
		const [l, r] = size(nodes, kid);
		lines += l;
		rows += r;
	}
	return [Math.max(own, lines), Math.max(1, rows)];
}

/** Whether `id` is this argument or one of its answers. */
export function holds(nodes: Nodes, top: AnyId, id: AnyId | null) {
	for (let at = id; at && at !== 'root'; at = nodes[at]?.parent ?? null) if (at === top) return true;
	return false;
}
