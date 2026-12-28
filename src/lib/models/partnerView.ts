import type { Mark } from './marks';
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
	m?: Mark[]; // bold or highlighted words
	p?: 'extend' | 'read' | 'drop';
	n?: string; // pinned note
};
export type Board = {
	id?: string;
	title: string;
	invert: boolean;
	columns: string[];
	boxes: BoardBox[];
};
export type Partner = {
	id?: string;
	name: string;
	boards?: Board[] | null;
	updated: number;
	edits?: Edit[];
};

export const partnerKey = (p: Partner) => p.id ?? p.name;
export const inTeam = writable(false);
// The name I sat down with, for my side of the switch.
export const myName = writable('');
export const partners = writable<Partner[]>([]);
export const viewing = writable<{ key: string; name: string } | null>(null);

export const NOTE_MAX = 1000;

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
				m: v.marks?.slice(0, 30),
				p: v.prep,
				n: v.note?.slice(0, NOTE_MAX)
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
	| { oid: string; k: 'cross'; id: string; v: boolean }
	| { oid: string; k: 'note'; id: string; was: string; t: string };

// Changes I have typed that the room has not confirmed yet.
export const outbox = writable<{ to: string; edit: Edit }[]>([]);
export const sendEdit = (to: string, edit: Edit) =>
	outbox.update((list) => [...list, { to, edit }]);

const SEP = ' | ';

// The part of `was` that `now` replaced, widened to whole words.
function change(was: string, now: string) {
	let start = 0;
	while (start < was.length && start < now.length && was[start] === now[start]) start++;
	let tail = 0;
	while (
		tail < was.length - start &&
		tail < now.length - start &&
		was[was.length - 1 - tail] === now[now.length - 1 - tail]
	)
		tail++;
	const edge = (p: number) => p <= 0 || p >= was.length || was[p - 1] === ' ' || was[p] === ' ';
	let end = was.length - tail;
	while (!edge(start)) start--;
	while (!edge(end)) end++;
	return { start, end, text: now.slice(start, now.length - (was.length - end)) };
}

// Both people changed the same box: combine what each of them changed, so nobody
// loses words and nothing gets written twice.
export function mergeText(current: string, was: string, next: string) {
	if (current === was || current === next || current === '') return next;
	if (next === was) return current;
	const mine = change(was, current);
	const theirs = change(was, next);
	const splice = (start: number, end: number, text: string) =>
		was.slice(0, start) + text + was.slice(end);
	const insertsTogether =
		mine.start === mine.end && theirs.start === theirs.end && mine.start === theirs.start;
	if (!insertsTogether && (mine.end <= theirs.start || theirs.end <= mine.start)) {
		const [a, b] = mine.start <= theirs.start ? [mine, theirs] : [theirs, mine];
		return was.slice(0, a.start) + a.text + was.slice(a.end, b.start) + b.text + was.slice(b.end);
	}
	const start = Math.min(mine.start, theirs.start);
	const end = Math.max(mine.end, theirs.end);
	// The same stretch changed both ways: show both versions of just that stretch.
	const a = was.slice(start, mine.start) + mine.text + was.slice(mine.end, end);
	const b = was.slice(start, theirs.start) + theirs.text + was.slice(theirs.end, end);
	if (a === b || a.startsWith(b)) return splice(start, end, a);
	if (b.startsWith(a)) return splice(start, end, b);
	const gap = insertsTogether ? (/\s$/.test(a) || /^\s/.test(b) ? '' : ' ') : SEP;
	return splice(start, end, a + gap + b);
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
		else if (edit.k === 'note')
			boxes[i].n = mergeText(boxes[i].n ?? '', edit.was, edit.t) || undefined;
		else if (boxes[i].t === edit.was && end(i) === i + 1) boxes.splice(i, 1);
	}
	return { ...board, boxes };
}
