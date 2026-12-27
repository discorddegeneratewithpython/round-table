// State for the Mine / Partner switch on the main board. RoundDesk fills it
// from the room; the board reads it. A partner's flows are only ever rendered,
// never loaded into this device's own flows.
import { writable } from 'svelte/store';
import type { BoxId, Nodes } from './node';

export type BoardBox = {
	d: number; // depth, 1 is the first column
	t: string;
	e?: 1; // empty spacer
	x?: 1; // extension arrow
	c?: 1; // crossed
	b?: 1; // bold
	p?: 'extend' | 'read' | 'drop';
};
export type Board = { title: string; invert: boolean; columns: string[]; boxes: BoardBox[] };
export type Partner = { id?: string; name: string; boards?: Board[] | null; updated: number };

export const partnerKey = (p: Partner) => p.id ?? p.name;
export const inTeam = writable(false);
export const sharing = writable(false);
export const partners = writable<Partner[]>([]);
export const viewing = writable<{ key: string; name: string } | null>(null);

// Every box of every flow, parents before children, so depth alone rebuilds the tree.
export function boardsOf(nodes: Nodes): Board[] {
	let budget = 1500;
	return nodes.root.children.slice(0, 20).flatMap((id) => {
		const flow = nodes[id];
		if (!flow) return [];
		const boxes: BoardBox[] = [];
		const visit = (boxId: BoxId) => {
			const box = nodes[boxId];
			if (!box || budget-- <= 0) return;
			const v = box.value;
			boxes.push({
				d: box.level,
				t: v.content.slice(0, 2000),
				e: v.empty ? 1 : undefined,
				x: v.isExtension ? 1 : undefined,
				c: v.crossed ? 1 : undefined,
				b: v.bold ? 1 : undefined,
				p: v.prep
			});
			box.children.forEach(visit);
		};
		flow.children.forEach(visit);
		return [
			{
				title: flow.value.content.slice(0, 96),
				invert: flow.value.invert,
				columns: flow.value.columns.slice(0, 16).map((c) => c.slice(0, 40)),
				boxes
			}
		];
	});
}
