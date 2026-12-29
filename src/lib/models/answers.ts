// Answers that skip a speech, and long numbered answers to one card.
import { getNode, type BoxId, type FlowId, type Nodes } from './node';
import { doActionBundle, type Action } from './nodeAction';
import type { Box, Flow } from './node';
import { frozen, nodes } from './store';
import { resolvePendingAction } from './nodePendingAction';
import { newBoxAction, newUpdateAction } from './nodeDecorateAction';
import { get } from 'svelte/store';

// An empty spacer holds the column being skipped, the same way the app already stores one.
export function answerTwoOver(card: BoxId): BoxId | null {
	resolvePendingAction(get(nodes));
	const all: Nodes = get(nodes);
	const node = getNode(all, card).unwrap();
	const flowId = (node.value as Box).flowId;
	const last = node.children[node.children.length - 1] as BoxId | undefined;
	const spacer = last && (all[last]?.value as Box | undefined)?.empty ? last : null;
	const actions: Action<Flow | Box>[] = [];
	let parent = spacer;
	if (!parent) {
		const add = newBoxAction(card, flowId, node.children.length);
		add.value.empty = true;
		parent = add.id as BoxId;
		actions.push(add);
	}
	const answer = newBoxAction(
		parent,
		flowId,
		spacer ? getNode(all, spacer).unwrap().children.length : 0
	);
	actions.push(answer);
	doActionBundle(actions, flowId);
	return answer.id as BoxId;
}

// "1. turn  2. no link" pasted from a block file becomes one card per point.
export function points(text: string): { numbered: boolean; parts: string[] } | null {
	const lines = text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	const mark = /^(\(?\d{1,2}[.)\]:]|[-•*·])\s+/;
	if (lines.length < 2 || lines.length > 40 || !mark.test(lines[0])) return null;
	const parts: string[] = [];
	for (const line of lines) {
		if (mark.test(line)) parts.push(line.replace(mark, ''));
		else parts[parts.length - 1] += ` ${line}`;
	}
	return parts.length < 2 ? null : { numbered: /^\(?\d/.test(lines[0]), parts };
}

// Treat a list marker as that group's numbering, not as part of the answer.
// Leave other cards and already-numbered groups alone.
export function startNumbering(card: BoxId, rest: string): boolean {
	if (get(frozen)) return false;
	const all = get(nodes);
	const answer = all[card];
	if (!answer || answer.value.empty || answer.value.isExtension) return false;
	const parent = all[answer.parent];
	if (
		!parent ||
		parent.value.tag !== 'box' ||
		parent.value.numbered ||
		parent.value.empty ||
		parent.value.isExtension
	)
		return false;
	const first = (parent.children as BoxId[]).find((id) => {
		const value = all[id]?.value;
		return value && !value.empty && !value.isExtension;
	});
	if (first !== card) return false;
	resolvePendingAction(all);
	const current = all[card]?.value;
	if (!current) return false;
	doActionBundle(
		[
			newUpdateAction(card, { ...current, content: rest, marks: undefined }),
			newUpdateAction(answer.parent as BoxId, { ...parent.value, numbered: true })
		],
		current.flowId
	);
	return true;
}

// Fills the empty card with the first point and lays the rest out under it, as one undo step.
export function splitInto(card: BoxId, parts: string[], numbered: boolean) {
	resolvePendingAction(get(nodes));
	const all: Nodes = get(nodes);
	const node = getNode(all, card).unwrap();
	const value = node.value as Box;
	const parent = node.parent as BoxId | FlowId;
	const at = (getNode(all, parent).unwrap().children as BoxId[]).indexOf(card);
	const actions: Action<Flow | Box>[] = [newUpdateAction(card, { ...value, content: parts[0] })];
	parts.slice(1).forEach((part, i) => {
		const add = newBoxAction(parent, value.flowId, at + 1 + i);
		add.value.content = part;
		actions.push(add);
	});
	const above = all[parent]?.value;
	if (numbered && above?.tag === 'box')
		actions.push(newUpdateAction(parent as BoxId, { ...above, numbered: true }));
	doActionBundle(actions, value.flowId);
}
