// Shift-click picks up several cards, then they move or go away together. Every
// change is one bundle, so a single undo brings it all back.
import { writable, get } from 'svelte/store';
import type { BoxId, FlowId, Nodes } from './node';
import { doActionBundle, type ActionBundle } from './nodeAction';
import { newBoxAction } from './nodeDecorateAction';
import { resolvePendingAction } from './nodePendingAction';
import { nodes } from './store';
import { focusId } from './focus';

export const picked = writable<Set<BoxId>>(new Set());
export const moving = writable(false);
export const pickMessage = writable('');

export function clearPicked() {
	picked.set(new Set());
	moving.set(false);
	pickMessage.set('');
}

export function togglePick(id: BoxId) {
	const next = new Set(get(picked));
	if (next.has(id)) next.delete(id);
	else next.add(id);
	(document.activeElement as HTMLElement | null)?.blur();
	focusId.set(null);
	pickMessage.set('');
	picked.set(next);
}

const kids = (all: Nodes, id: BoxId | FlowId) => (all[id]?.children ?? []) as BoxId[];
const under = (all: Nodes, id: BoxId): BoxId[] => [
	id,
	...kids(all, id).flatMap((c) => under(all, c))
];

// Picked cards in reading order, leaving out ones already inside another pick.
function tops(all: Nodes, flowId: FlowId, chosen: Set<BoxId>) {
	const found: BoxId[] = [];
	const walk = (id: BoxId) => {
		if (chosen.has(id)) found.push(id);
		else kids(all, id).forEach(walk);
	};
	kids(all, flowId).forEach(walk);
	// a blank spacer or extension mark left with nothing under it goes too
	for (let i = 0; i < found.length; i++) {
		const parent = all[found[i]]!.parent as BoxId;
		const value = all[parent]?.value;
		if (value?.tag !== 'box' || !(value.empty || value.isExtension)) continue;
		if (kids(all, parent).every((c) => found.includes(c))) {
			const inside = new Set(under(all, parent));
			found.splice(0, found.length, parent, ...found.filter((f) => !inside.has(f)));
			i = -1;
		}
	}
	return found;
}

const removal = (all: Nodes, ids: BoxId[]): ActionBundle =>
	ids.flatMap((id) => under(all, id).reverse()).map((id) => ({ tag: 'delete', id }));

export function deletePicked(flowId: FlowId) {
	resolvePendingAction(get(nodes));
	const all = get(nodes);
	const chosen = get(picked);
	const roots = tops(all, flowId, chosen);
	if (!roots.length) return clearPicked();
	const extra = roots
		.flatMap((id) => under(all, id))
		.filter((id) => !chosen.has(id) && all[id]!.value.content.trim()).length;
	if (
		extra &&
		!confirm(`This also deletes ${extra} response${extra === 1 ? '' : 's'} under them. Delete?`)
	)
		return;
	const bundle = removal(all, roots);
	if (kids(all, flowId).every((c) => roots.includes(c)))
		bundle.push(newBoxAction(flowId, flowId, 0));
	doActionBundle(bundle, flowId);
	clearPicked();
}

// Click a card in the same column to drop the picks right below it, or one in
// the column to the left to make them its responses.
export function movePickedTo(flowId: FlowId, target: BoxId) {
	resolvePendingAction(get(nodes));
	const all = get(nodes);
	const roots = tops(all, flowId, get(picked));
	const goal = all[target];
	if (!roots.length || !goal) return clearPicked();
	const level = all[roots[0]]!.level;
	if (roots.some((id) => all[id]!.level !== level))
		return pickMessage.set('To move cards, pick them all from one column.');
	if (roots.some((id) => under(all, id).includes(target)))
		return pickMessage.set('Pick a card that is not one of the ones moving.');
	let parent: BoxId | FlowId;
	let index: number;
	if (goal.level === level) {
		parent = goal.parent as BoxId;
		index =
			kids(all, parent)
				.filter((c) => !roots.includes(c))
				.indexOf(target) + 1;
	} else if (goal.level === level - 1) {
		parent = target;
		index = kids(all, parent).filter((c) => !roots.includes(c)).length;
	} else {
		return pickMessage.set('Click a card in the same column, or one column to the left.');
	}
	const bundle = removal(all, roots);
	const add = (id: BoxId, to: BoxId | FlowId, at: number) => {
		bundle.push({
			tag: 'add',
			parent: to,
			id,
			index: at,
			value: structuredClone(all[id]!.value) as never
		});
		kids(all, id).forEach((c, i) => add(c, id, i));
	};
	roots.forEach((id, i) => add(id, parent, index + i));
	doActionBundle(bundle, flowId);
	clearPicked();
}

export function formatPicked(flowId: FlowId, format: 'bold' | 'crossed') {
	resolvePendingAction(get(nodes));
	const all = get(nodes);
	const ids = [...get(picked)].filter((id) => all[id]);
	const on = !ids.every((id) => (all[id]!.value as { [k: string]: unknown })[format]);
	doActionBundle(
		ids.map((id) => ({
			tag: 'update',
			id,
			newValue: { ...all[id]!.value, [format]: on } as never
		})),
		flowId
	);
}
