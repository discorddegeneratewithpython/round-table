// The whole engine state: flat records, plus an index of who answers what.
// Every edit is a list of small ops. Undo, saving and partner sync all use them.
import { between } from './rank.ts';

export type Flow = {
	id: string;
	title: string;
	invert: boolean;
	columns: string[];
	rank: string;
	// which side the person flowing is on, once they say
	side?: 'aff' | 'neg';
};

export type Arg = {
	id: string;
	flow: string;
	// the speech it was made in: index into the flow's columns
	col: number;
	// the argument it answers or carries forward, null for a new one
	from: string | null;
	rank: string;
	text: string;
	ext?: boolean;
	bold?: boolean;
	crossed?: boolean;
	prep?: 'extend' | 'read' | 'drop';
	note?: string;
};

export type Op =
	| { t: 'flow'; id: string; value: Flow | null }
	| { t: 'arg'; id: string; value: Arg | null }
	| { t: 'set'; id: string; patch: Partial<Omit<Arg, 'id'>> };

export type Doc = {
	flows: Map<string, Flow>;
	args: Map<string, Arg>;
	// `flow id` for new arguments, `arg id` for answers, each in rank order
	kids: Map<string, string[]>;
};

export const newDoc = (): Doc => ({ flows: new Map(), args: new Map(), kids: new Map() });
export const newId = () => crypto.randomUUID();
const slot = (a: Arg) => a.from ?? a.flow;

export const kidsOf = (doc: Doc, key: string): readonly string[] => doc.kids.get(key) ?? [];

export const flowsOf = (doc: Doc): Flow[] =>
	[...doc.flows.values()].sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));

function unlink(doc: Doc, arg: Arg) {
	const list = doc.kids.get(slot(arg));
	const at = list?.indexOf(arg.id) ?? -1;
	if (at >= 0) list!.splice(at, 1);
}

function link(doc: Doc, arg: Arg) {
	const key = slot(arg);
	let list = doc.kids.get(key);
	if (!list) doc.kids.set(key, (list = []));
	// ties (two partners inserting at once) settle by id, so every device agrees
	const after = (id: string) => {
		const other = doc.args.get(id)!;
		return other.rank > arg.rank || (other.rank === arg.rank && id > arg.id);
	};
	let low = 0;
	let high = list.length;
	while (low < high) {
		const mid = (low + high) >> 1;
		if (after(list[mid])) high = mid;
		else low = mid + 1;
	}
	list.splice(low, 0, arg.id);
}

/** Applies ops and returns the ops that undo them. Ops on things that are gone do nothing. */
export function apply(doc: Doc, ops: Op[]): Op[] {
	const undo: Op[] = [];
	for (const op of ops) {
		if (op.t === 'flow') {
			const before = doc.flows.get(op.id) ?? null;
			if (!before && !op.value) continue;
			if (op.value) doc.flows.set(op.id, { ...op.value });
			else doc.flows.delete(op.id);
			undo.push({ t: 'flow', id: op.id, value: before });
		} else if (op.t === 'arg') {
			const before = doc.args.get(op.id) ?? null;
			if (!before && !op.value) continue;
			if (before) unlink(doc, before);
			if (op.value) {
				const next = { ...op.value };
				doc.args.set(op.id, next);
				link(doc, next);
			} else doc.args.delete(op.id);
			undo.push({ t: 'arg', id: op.id, value: before });
		} else {
			const arg = doc.args.get(op.id);
			if (!arg) continue;
			const back: Record<string, unknown> = {};
			const moves = 'from' in op.patch || 'rank' in op.patch || 'flow' in op.patch;
			if (moves) unlink(doc, arg);
			for (const key of Object.keys(op.patch) as (keyof Arg)[]) {
				back[key] = arg[key];
				(arg as Record<string, unknown>)[key] = (op.patch as Record<string, unknown>)[key];
			}
			if (moves) link(doc, arg);
			undo.push({ t: 'set', id: op.id, patch: back });
		}
	}
	return undo.reverse();
}

/** The rank for position `index` under a flow or argument. */
export function rankAt(doc: Doc, key: string, index: number): string {
	const list = kidsOf(doc, key);
	const i = Math.max(0, Math.min(index, list.length));
	const before = i > 0 ? doc.args.get(list[i - 1])!.rank : '';
	const next = i < list.length ? doc.args.get(list[i])!.rank : undefined;
	// two equal ranks can only come from a sync tie; go after both
	return next !== undefined && next <= before ? between(before) : between(before, next);
}

/** An argument and everything that hangs off it, parents first. */
export function subtree(doc: Doc, id: string): Arg[] {
	const out: Arg[] = [];
	const stack = [id];
	while (stack.length) {
		const arg = doc.args.get(stack.pop()!);
		if (!arg) continue;
		out.push(arg);
		const kids = kidsOf(doc, arg.id);
		for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
	}
	return out;
}

export const removeOps = (doc: Doc, id: string): Op[] =>
	subtree(doc, id)
		.reverse()
		.map((a) => ({ t: 'arg', id: a.id, value: null }));

/** Undo and redo for one device. Each entry is one thing the person did. */
export class History {
	private past: Op[][] = [];
	private future: Op[][] = [];
	private doc: Doc;
	constructor(doc: Doc) {
		this.doc = doc;
	}
	do(ops: Op[]): Op[] {
		const undo = apply(this.doc, ops);
		if (undo.length) {
			this.past.push(undo);
			this.future = [];
		}
		return ops;
	}
	// for edits already applied, like typing: one undo step for the whole visit to a box
	record(undo: Op[]) {
		this.past.push(undo);
		this.future = [];
	}
	// returns the ops that were applied, so they can be saved and sent
	undo(): Op[] {
		const ops = this.past.pop();
		if (!ops) return [];
		this.future.push(apply(this.doc, ops));
		return ops;
	}
	redo(): Op[] {
		const ops = this.future.pop();
		if (!ops) return [];
		this.past.push(apply(this.doc, ops));
		return ops;
	}
}
