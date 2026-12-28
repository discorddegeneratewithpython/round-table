import { shift } from './marks';
// Applies a partner's changes to my own flows. They go through the normal action
// path, so undo works and the change is saved like anything I typed.
import { get } from 'svelte/store';
import { focusId } from './focus';
import { getNode, getParentFlowId, type BoxId, type Nodes } from './node';
import { doActionBundle } from './nodeAction';
import { resolvePendingAction } from './nodePendingAction';
import { frozen, nodes } from './store';
import { mergeText, NOTE_MAX, type Edit } from './partnerView';

let typedAt = 0;
// A change that was applied but not yet confirmed comes round again; once is enough.
const applied = new Set<string>();
if (typeof document !== 'undefined')
	document.addEventListener(
		'input',
		(e) => {
			if (e.target instanceof HTMLTextAreaElement && !e.target.closest('.partner-board'))
				typedAt = Date.now();
		},
		true
	);

// Returns the ids of the changes that are finished with. A change to the box I am
// typing in right now waits until I pause.
export function applyPartnerEdits(edits: Edit[]): string[] {
	const done: string[] = [];
	if (get(frozen)) return done;
	const held = new Set<string>();
	for (const edit of edits) {
		if (applied.has(edit.oid)) {
			done.push(edit.oid);
			continue;
		}
		const busy = get(focusId) === edit.id && Date.now() - typedAt < 4000;
		if (busy || held.has(edit.id)) {
			held.add(edit.id);
			continue;
		}
		resolvePendingAction(get(nodes));
		apply(get(nodes), edit);
		applied.add(edit.oid);
		done.push(edit.oid);
	}
	return done;
}

function apply($nodes: Nodes, edit: Edit) {
	const id = edit.id as BoxId;
	if (edit.k === 'add') {
		const parent = $nodes[edit.parent as BoxId];
		if ($nodes[id] || !parent || parent.value.tag === ('root' as string)) return;
		const flowId = getParentFlowId($nodes, edit.parent as BoxId);
		if (!flowId.some) return;
		const flow = getNode($nodes, flowId.val);
		if (!flow.some || parent.level + 1 > flow.val.value.columns.length) return;
		const after = edit.after ? (parent.children as string[]).indexOf(edit.after) : -1;
		doActionBundle(
			{
				tag: 'add',
				parent: edit.parent as BoxId,
				id,
				index: after >= 0 ? after + 1 : parent.children.length,
				value: { tag: 'box', content: '', flowId: flowId.val }
			},
			flowId.val
		);
		return;
	}
	const box = $nodes[id];
	if (!box || box.value.tag !== 'box' || box.value.isExtension) return;
	const value = box.value;
	if (edit.k === 'set') {
		const content = mergeText(value.content, edit.was, edit.t);
		if (content !== value.content)
			doActionBundle(
				{ tag: 'update', id, newValue: { ...value, content, marks: shift(value.marks, value.content, content), empty: undefined } },
				value.flowId
			);
	} else if (edit.k === 'note') {
		const note = mergeText(value.note ?? '', edit.was, edit.t).slice(0, NOTE_MAX) || undefined;
		if (note !== value.note)
			doActionBundle({ tag: 'update', id, newValue: { ...value, note } }, value.flowId);
	} else if (edit.k === 'cross') {
		doActionBundle({ tag: 'update', id, newValue: { ...value, crossed: edit.v } }, value.flowId);
	} else {
		// Never delete something I changed since they saw it, anything with responses, or my last box.
		const parent = $nodes[box.parent as BoxId];
		const last = (parent?.value.tag as string) === 'flow' && parent!.children.length < 2;
		if (value.content !== edit.was || box.children.length || last) return;
		if (get(focusId) === id) focusId.set(null);
		doActionBundle({ tag: 'delete', id }, value.flowId);
	}
}
