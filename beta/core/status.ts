// Reads the round: what has been answered, what got dropped, and each argument's story.
import { type Doc, type Arg, type Flow, kidsOf, subtree } from './doc.ts';

export type Side = 'aff' | 'neg';

export const sideOf = (flow: Flow, col: number): Side =>
	(col % 2 === 1) !== flow.invert ? 'neg' : 'aff';

/** The latest speech anything has been written in. */
export function latestCol(doc: Doc, flowId: string): number {
	let latest = 0;
	for (const id of kidsOf(doc, flowId))
		for (const a of subtree(doc, id)) if (a.text.trim() && a.col > latest) latest = a.col;
	return latest;
}

export type Drop = { id: string; col: number; side: Side; by: Side; due: number };

/**
 * Arguments the other side had a speech to answer and didn't. `now` is the speech
 * being given: a speech only counts as missed once a later one has started.
 */
export function drops(doc: Doc, flowId: string, now = latestCol(doc, flowId)): Drop[] {
	const flow = doc.flows.get(flowId);
	if (!flow) return [];
	const out: Drop[] = [];
	for (const rootId of kidsOf(doc, flowId))
		for (const arg of subtree(doc, rootId)) {
			const due = arg.col + 1;
			if (due >= flow.columns.length || now <= due) continue;
			if (!arg.text.trim() || arg.crossed) continue;
			const side = sideOf(flow, arg.col);
			// answered, or carried forward by its own side (the later copy is the live one)
			if (kidsOf(doc, arg.id).some((id) => doc.args.get(id)!.text.trim())) continue;
			out.push({ id: arg.id, col: arg.col, side, by: side === 'aff' ? 'neg' : 'aff', due });
		}
	return out;
}

export type Step = {
	id: string;
	col: number;
	speech: string;
	side: Side;
	what: 'introduced' | 'answered' | 'frontlined' | 'extended' | 'added';
	text: string;
};
export type Story = { root: string; steps: Step[]; dropped: Drop[] };

/** The whole life of the argument this one belongs to. */
export function story(doc: Doc, id: string, now?: number): Story | null {
	let root = doc.args.get(id);
	while (root?.from) root = doc.args.get(root.from);
	const flow = root && doc.flows.get(root.flow);
	if (!root || !flow) return null;
	const opener = sideOf(flow, root.col);
	const what = (a: Arg): Step['what'] => {
		if (!a.from) return 'introduced';
		const parent = doc.args.get(a.from)!;
		const side = sideOf(flow, a.col);
		if (a.ext) return 'extended';
		if (side === sideOf(flow, parent.col)) return 'added';
		return side === opener ? 'frontlined' : 'answered';
	};
	const all = subtree(doc, root.id);
	const ids = new Set(all.map((a) => a.id));
	return {
		root: root.id,
		steps: all
			.map((a) => ({
				id: a.id,
				col: a.col,
				speech: flow.columns[a.col] ?? '',
				side: sideOf(flow, a.col),
				what: what(a),
				text: a.text
			}))
			.sort((a, b) => a.col - b.col),
		dropped: drops(doc, flow.id, now).filter((d) => ids.has(d.id))
	};
}

/** A plain description of a flow, for anything that wants to read a round (export, later AI). */
export function describe(doc: Doc, flowId: string, now?: number) {
	const flow = doc.flows.get(flowId);
	if (!flow) return null;
	return {
		title: flow.title,
		speeches: flow.columns,
		side: flow.side ?? null,
		arguments: kidsOf(doc, flowId).map((id) => story(doc, id, now)!)
	};
}
