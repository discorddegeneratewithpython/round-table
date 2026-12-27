// State for the Mine / Partner switch on the main board. RoundDesk fills it
// from the room; the board reads it. A partner's flows are only ever rendered,
// never loaded into this device's own flows.
import { writable } from 'svelte/store';
import type { BoxId, Nodes } from './node';

export type BoardBox = {
	id?: string;
	d: number; // depth, 1 is the first column
	t: string;
	e?: 1; // empty spacer
	x?: 1; // extension arrow
	c?: 1; // crossed
	b?: 1; // bold
	p?: 'extend' | 'read' | 'drop';
};
export type Board = { id?: string; title: string; invert: boolean; columns: string[]; boxes: BoardBox[] };
export type Partner = { id?: string; name: string; boards?: Board[] | null; updated: number; edits?: Edit[] };

export const partnerKey = (p: Partner) => p.id ?? p.name;
export const inTeam = writable(false);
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
				id: boxId,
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
				id,
				title: flow.value.content.slice(0, 96),
				invert: flow.value.invert,
				columns: flow.value.columns.slice(0, 16).map((c) => c.slice(0, 40)),
				boxes
			}
		];
	});
}

// A partner's change to my flow (or mine to theirs). The flow's owner applies it.
export type Edit =
	| { oid: string; k: 'set'; id: string; was: string; t: string }
	| { oid: string; k: 'add'; id: string; parent: string; after?: string }
	| { oid: string; k: 'del'; id: string; was: string }
	| { oid: string; k: 'cross'; id: string; v: boolean };

// Changes I have typed that the room has not confirmed yet.
export const outbox = writable<{ to: string; edit: Edit }[]>([]);
export const sendEdit = (to: string, edit: Edit) => outbox.update((list) => [...list, { to, edit }]);

const SEP = ' | ';
// Both people changed the same box: keep both, so nobody loses words.
export function mergeText(current: string, was: string, next: string) {
	if (current === was || current === next || current === '') return next;
	if (was && current.endsWith(SEP + was)) return current.slice(0, current.length - was.length) + next;
	if (next === '') return current;
	return current + SEP + next;
}

// How a board will look once its owner has applied the waiting changes.
export function previewEdits(board: Board, edits: Edit[]): Board {
	const boxes = board.boxes.map((b) => ({ ...b }));
	const at = (id: string) => boxes.findIndex((b) => b.id === id);
	const end = (i: number) => {
		let j = i + 1;
		while (j < boxes.length && boxes[j].d > boxes[i].d) j++;
		return j;
	};
	for (const edit of edits) {
		const i = at(edit.id);
		if (edit.k === 'add') {
			if (i >= 0) continue;
			const p = at(edit.parent);
			const a = edit.after ? at(edit.after) : -1;
			if (p < 0 && edit.parent !== board.id) continue;
			const d = p < 0 ? 1 : boxes[p].d + 1;
			if (d > board.columns.length) continue;
			const where = a >= 0 ? end(a) : p >= 0 ? end(p) : boxes.length;
			boxes.splice(where, 0, { id: edit.id, d, t: '' });
		} else if (i < 0) continue;
		else if (edit.k === 'set') boxes[i].t = mergeText(boxes[i].t, edit.was, edit.t);
		else if (edit.k === 'cross') boxes[i].c = edit.v ? 1 : undefined;
		else if (boxes[i].t === edit.was && end(i) === i + 1) boxes.splice(i, 1);
	}
	return { ...board, boxes };
}
