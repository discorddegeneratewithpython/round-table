// Converts to and from the flow files the current app saves. Reading never changes the original.
import { type Doc, type Arg, type Flow, apply, newDoc, newId, kidsOf, type Op } from './doc.ts';
import { between } from './rank.ts';

type OldNode = { value: Record<string, any>; level: number; parent: string | null; children: string[] };
export type OldSave = { nodes: Record<string, OldNode>; version: number; sideDocText?: string };

export function fromOld(save: OldSave, doc: Doc = newDoc()): Doc {
	const { nodes } = save;
	if (!nodes?.root) throw new Error('Not a flow file');
	const ops: Op[] = [];
	const last = new Map<string, string>();
	const nextRank = (key: string) => {
		const rank = between(last.get(key) ?? '');
		last.set(key, rank);
		return rank;
	};
	let flowRank = [...doc.flows.values()].reduce((max, f) => (f.rank > max ? f.rank : max), '');
	for (const flowId of nodes.root.children) {
		const flow = nodes[flowId];
		if (!flow) continue;
		flowRank = between(flowRank);
		const value: Flow = {
			id: flowId,
			title: flow.value.content ?? '',
			invert: !!flow.value.invert,
			columns: [...(flow.value.columns ?? [])],
			rank: flowRank
		};
		ops.push({ t: 'flow', id: flowId, value });
		const seen = new Set<string>();
		const visit = (id: string, from: string | null, carried: boolean) => {
			const node = nodes[id];
			if (!node || seen.has(id)) return;
			seen.add(id);
			const v = node.value;
			// spacers and extension arrows only existed to skip columns: drop them, keep the link
			if ((v.empty || v.isExtension) && !v.content && !v.note && node.children.length) {
				for (const child of node.children) visit(child, from, carried || !!v.isExtension);
				return;
			}
			if (v.empty && !v.content) return;
			const arg: Arg = {
				id,
				flow: flowId,
				col: Math.max(0, node.level - 1),
				from,
				rank: nextRank(from ?? flowId),
				text: v.content ?? ''
			};
			if (carried) arg.ext = true;
			if (v.bold) arg.bold = true;
			if (v.crossed) arg.crossed = true;
			if (v.prep) arg.prep = v.prep;
			if (v.note) arg.note = v.note;
			ops.push({ t: 'arg', id, value: arg });
			for (const child of node.children) visit(child, id, false);
		};
		for (const child of flow.children) visit(child, null, false);
	}
	apply(doc, ops);
	return doc;
}

export function toOld(doc: Doc, sideDocText = ''): OldSave {
	const nodes: Record<string, OldNode> = {
		root: { value: { tag: 'root' }, level: -1, parent: null, children: [] }
	};
	const add = (id: string, parent: string, value: Record<string, any>) => {
		nodes[id] = { value, level: nodes[parent].level + 1, parent, children: [] };
		nodes[parent].children.push(id);
	};
	for (const flow of [...doc.flows.values()].sort((a, b) => (a.rank < b.rank ? -1 : 1))) {
		add(flow.id, 'root', {
			tag: 'flow',
			content: flow.title,
			invert: flow.invert,
			columns: flow.columns
		});
		const visit = (id: string, parent: string) => {
			const a = doc.args.get(id)!;
			// the old format needs one box per column, so fill the gap back in
			while (nodes[parent].level < a.col) {
				const filler = newId();
				const carry = a.from !== null;
				add(filler, parent, {
					tag: 'box',
					content: '',
					flowId: flow.id,
					...(carry ? { isExtension: true } : { empty: true })
				});
				parent = filler;
			}
			add(id, parent, {
				tag: 'box',
				content: a.text,
				flowId: flow.id,
				...(a.bold && { bold: true }),
				...(a.crossed && { crossed: true }),
				...(a.prep && { prep: a.prep }),
				...(a.note && { note: a.note })
			});
			for (const child of kidsOf(doc, id)) visit(child, id);
		};
		for (const id of kidsOf(doc, flow.id)) visit(id, flow.id);
	}
	return { nodes, version: 1, sideDocText };
}
