<script lang="ts">
	import { toggleBoxMark, pickedText } from '$lib/models/nodeDecorateAction';
	import { engine } from '$lib/beta/engine';
	import ButtonBar from './ButtonBar.svelte';
	import { afterUpdate, onDestroy, tick, type ComponentProps } from 'svelte';
	import { type FlowId, type BoxId, checkIdBox, type Box, type Node } from '../models/node';
	import type Button from './Button.svelte';
	import { settings } from '$lib/models/settings';
	import { history } from '$lib/models/history';
	import { focusId, lastFocusIds, selectedFlowId } from '$lib/models/focus';
	import { nodes, pendingAction } from '$lib/models/store';
	import {
		addNewBox,
		addNewExtension,
		deleteBox,
		toggleBoxFormat
	} from '$lib/models/nodeDecorateAction';
	import { folded } from '$lib/models/fold';
	import { present } from '$lib/models/present';

	export let flowId: FlowId;

	let disabledReason: string = 'no cell selected';

	let more = false;
	let moreEl: HTMLElement;

	let targetId: BoxId | null = null;
	async function setValidTargetId() {
		// wait until its actually done updating
		await tick();
		if ($focusId == null) {
			targetId = null;
			return;
		}
		targetId = checkIdBox($nodes, $lastFocusIds[flowId]);
	}
	afterUpdate(function () {
		setValidTargetId();
	});

	function targetBox(): Node<Box> | null {
		if (targetId == null) return null;
		let target = $nodes[targetId];
		if (target == null) return null;
		return target;
	}

	async function deleteBoxAndFocus() {
		if (targetId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let parent = $nodes[target.parent];
		if (parent == null) return;
		// if target isn't only child of first level
		if (parent.children.length > 1 || parent.level >= 1) {
			// unfocus target
			$focusId = null;

			let targetIndex = parent.children.indexOf(targetId);
			await tick();

			// delete target
			deleteBox(targetId);
			// focus parent when empty
			if (target.children.length <= 0 && parent.level >= 1) {
				$focusId = target.parent;
			}
			// focus last child when last child deleted
			else if (targetIndex >= parent.children.length) {
				$focusId = parent.children[parent.children.length - 1];
			}
			// focus next child of deleted
			else {
				$focusId = parent.children[targetIndex];
			}
			history.setPrevAfterFocus($focusId);
		}
	}

	function addChild() {
		if (targetId == null) return;
		if ($selectedFlowId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let currentFlow = $nodes[$selectedFlowId];
		if (currentFlow == null) return;
		// if not at end of column

		let addIndex = 0;
		if (target.children[0] && $nodes[target.children[0] as BoxId]?.value.isExtension) {
			addIndex = 1; // Add new box at pos 1 if there is an extension in pos 0
		}
		if (target.level < currentFlow.value.columns.length) {
			addNewBox(targetId, addIndex);
		}
	}

	function addSibling(direction: number) {
		if (targetId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let parent = $nodes[target.parent];
		if (parent == null) return;

		let targetIndex = parent.children.indexOf(targetId);
		let newBoxIndex = targetIndex + direction;
		addNewBox(target.parent, newBoxIndex);
	}

	function extendArgument() {
		if (targetId == null) return;
		if ($selectedFlowId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let currentFlow = $nodes[$selectedFlowId];
		if (currentFlow == null) return;

		// Dont add extension if there already is one
		if (target.children.length >= 1 && $nodes[target.children[0]]?.value.isExtension) {
			return;
		}
		// if not at end of column
		if (target.level < currentFlow.value.columns.length - 1) {
			addNewExtension(targetId);
			const grandchildId = $nodes[target.children[0] as BoxId]?.children[0];
			$focusId = grandchildId ? (grandchildId as BoxId) : targetId;
			return;
		}
	}

	function toggleFormat(format: Parameters<typeof toggleBoxFormat>[1]) {
		if (targetId == null) return;
		if (engine && format === 'bold' && pickedText()) toggleBoxMark(targetId, 'b');
		else toggleBoxFormat(targetId, format);
	}
	function toggleFold() {
		if (targetId == null) return;
		if ($folded.get(targetId)) {
			$folded.delete(targetId);
		} else {
			$folded.set(targetId, true);
		}
		$folded = $folded;
	}
	function preventBlur(e: Event) {
		e.preventDefault();
	}

	let buttonGroups: { [key: string]: ComponentProps<Button>[] } = getButtonGroups();
	function getButtonGroups() {
		return {
			showUndoRedoButtons: [
				{
					icon: 'undo',
					disabled: !history.canUndo(flowId, $pendingAction),
					onclick: () => {
						history.undo(flowId, $pendingAction);
					},
					tooltip: 'undo',
					shortcut: ['commandControl', 'z'],
					disabledReason: 'nothing to undo'
				},
				{
					disabled: !history.canRedo(flowId, $pendingAction),
					icon: 'redo',
					onclick: () => {
						history.redo(flowId, $pendingAction);
					},
					tooltip: 'redo',
					shortcut: ['commandControl', 'shift', 'z'],
					disabledReason: 'nothing to redo'
				}
			],
			showBoxCreationButtons: [
				{
					icon: 'addRight',
					onclick: addChild,
					disabled: targetId == null,
					tooltip: 'add response',
					shortcut: ['shift', 'return'],
					disabledReason
				},
				{
					icon: 'addUp',
					onclick: () => addSibling(0),
					disabled: targetId == null || targetBox()?.value.isExtension,
					tooltip: 'add argument above',
					shortcut: ['option', 'return'],
					disabledReason: targetBox()?.value.isExtension
						? "can't add responses above extensions"
						: disabledReason
				},
				{
					icon: 'addDown',
					onclick: () => addSibling(1),
					disabled: targetId == null,
					tooltip: 'add argument below',
					shortcut: ['return'],
					disabledReason
				},
				{
					icon: 'trash',
					onclick: deleteBoxAndFocus,
					disabled: targetId == null,
					tooltip: 'delete selected',
					shortcut: ['commandControl', 'delete'],
					disabledReason
				}
			],
			showQuickExtensionButtons: [
				{
					icon: 'arrowRightThroughCircle',
					onclick: extendArgument,
					disabled:
						targetId == null ||
						(targetBox()?.children[0] &&
							$nodes[targetBox()?.children[0] as BoxId]?.value.isExtension) ||
						targetBox()?.value.isExtension,
					tooltip: 'extend selected',
					shortcut: ['commandControl', 'e'],
					disabledReason:
						targetBox()?.children[0] && $nodes[targetBox()?.children[0] as BoxId]?.value.isExtension
							? "can't extend an extended argument"
							: targetBox()?.value.isExtension
							? "can't extend an extension"
							: disabledReason
				}
			],
			showBoxFormatButtons: [
				{
					icon: 'cross',
					onclick: () => toggleFormat('crossed'),
					disabled: targetId == null || targetBox()?.value.isExtension,
					tooltip: 'toggle crossed out',
					shortcut: ['commandControl', 'shift', 'x'],
					toggled: targetBox()?.value?.crossed,
					disabledReason: targetBox()?.value.isExtension
						? "can't cross out an extension"
						: disabledReason
				},
				{
					icon: 'letterB',
					onclick: () => toggleFormat('bold'),
					disabled: targetId == null || targetBox()?.value.isExtension,
					tooltip: 'toggle bold',
					shortcut: ['commandControl', 'b'],
					toggled: targetBox()?.value?.bold,
					disabledReason: targetBox()?.value.isExtension
						? "can't bold an extension"
						: disabledReason
				},
				...(engine
					? [
							{
								icon: 'marker',
								onclick: () => targetId != null && toggleBoxMark(targetId, 'h'),
								disabled: targetId == null || targetBox()?.value.isExtension,
								tooltip: 'highlight the picked words',
								disabledReason
							}
					  ]
					: []),
				{
					icon: 'foldArrows',
					onclick: () => toggleFold(),
					disabled: targetId == null || targetBox()?.children?.length === 0,
					tooltip: 'toggle folded',
					shortcut: ['control', 'l'],
					toggled: targetId != null && $folded.get(targetId),
					disabledReason:
						targetBox()?.children?.length === 0 ? 'no children to fold' : disabledReason
				}
			]
		};
	}
	// one word under each tool on a phone
	const SHORT: Record<string, string> = {
		undo: 'undo',
		redo: 'redo',
		'add response': 'reply',
		'add argument above': 'above',
		'add argument below': 'below',
		'delete selected': 'delete',
		'extend selected': 'extend',
		'toggle crossed out': 'cross',
		'toggle bold': 'bold',
		'highlight the picked words': 'mark',
		'highlight': 'mark',
		'toggle folded': 'fold'
	};
	function updateButtonGroups() {
		buttonGroups = getButtonGroups();
	}
	$: targetId, $nodes, $pendingAction, $folded, updateButtonGroups();

	let buttonGroupsShow: { [key: string]: boolean } = {};
	for (let key of Object.keys(buttonGroups)) {
		buttonGroupsShow[key] = settings.data[key].value as boolean;
	}
	onDestroy(
		settings.subscribe(Object.keys(buttonGroups), (key: string) => {
			buttonGroupsShow[key] = settings.data[key].value as boolean;
			buttonGroupsShow = buttonGroupsShow;
		})
	);

	let showButtons: ComponentProps<Button>[];
	let hideButtons: ComponentProps<Button>[];
	let dividers: number[] = [];
	function updateButtonLists() {
		showButtons = [];
		hideButtons = [];
		dividers = [];
		for (let key of Object.keys(buttonGroups)) {
			if (buttonGroupsShow[key]) {
				if (showButtons.length) dividers = [...dividers, showButtons.length];
				showButtons = [...showButtons, ...buttonGroups[key]];
			} else {
				hideButtons = [...hideButtons, ...buttonGroups[key]];
			}
		}
	}
	$: buttonGroups, buttonGroupsShow, updateButtonLists();
</script>

<svelte:window
	on:click={(e) => more && !e.composedPath().includes(moreEl) && (more = false)}
	on:keydown={(e) => e.key === 'Escape' && (more = false)}
/>

<!-- svelte-ignore a11y-no-static-element-interactions -->
<!-- this isn't an actual interaction, its just preventing blur -->
<div class="top" on:mousedown={preventBlur}>
	<ButtonBar buttons={[...showButtons, ...hideButtons].map((b) => ({ ...b, caption: SHORT[b.tooltip ?? ''] ?? null }))} showCount={showButtons.length} {dividers} />
	<div class="more" bind:this={moreEl}>
		<button
			type="button"
			class="dots"
			title="More"
			aria-label="More"
			aria-expanded={more}
			on:click={() => (more = !more)}>⋯</button
		>
		{#if more}
			<button
				type="button"
				class="item"
				on:click={() => {
					more = false;
					present(true);
				}}>Presentation mode <small>Alt+P</small></button
			>
		{/if}
	</div>
</div>

<style>
	@media (max-width: 700px) {
		.top {
			height: auto;
			padding-left: 2px;
			padding-right: 2px;
		}
		.top :global(.showButtons) {
			justify-content: space-between;
			gap: 0;
		}
		.top :global(.showButtons .top) {
			padding-left: 1px;
			padding-right: 1px;
			min-width: 0;
			width: 32px;
		}
		.top :global(.divider) {
			display: none;
		}
	}
	.top {
		padding: var(--padding);
		display: flex;
		flex-direction: row;
		box-sizing: border-box;
		height: var(--title-height);
		width: auto;
		position: relative;
		align-items: center;
	}
	.more {
		display: none;
		position: relative;
		margin-left: 6px;
	}
	.dots,
	.item {
		border: 0;
		border-radius: var(--border-radius);
		color: var(--text);
		cursor: pointer;
	}
	.dots {
		padding: 4px 8px;
		background: none;
	}
	.dots:hover {
		background: var(--background-indent);
	}
	.item {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 20;
		padding: 8px 12px;
		border: 1px solid var(--background-active);
		background: var(--background-secondary);
		font-size: 0.85rem;
		white-space: nowrap;
	}
	.item small {
		margin-left: 10px;
		color: var(--text-weak);
	}
	@media (hover: hover) and (min-width: 701px) {
		.more {
			display: block;
		}
	}
	@media (min-width: 1300px) and (min-height: 640px) and (pointer: fine) {
		.top :global(.showButtons .top:has(> .caption)) {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 1px;
			height: auto;
			min-width: 34px;
			padding: 2px 1px;
		}
		.top :global(.showButtons .caption) {
			display: block;
			font-size: 10px;
			line-height: 11px;
			opacity: 0.75;
			white-space: nowrap;
		}
	}
	/* no room for the names while the round panel is open */
	@media (max-width: 1799px) {
		:global(html.rt-docked) .top :global(.showButtons .caption) {
			display: none;
		}
		:global(html.rt-docked) .top :global(.showButtons .top:has(> .caption)) {
			min-width: 0;
		}
	}
</style>
