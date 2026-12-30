<script lang="ts">
	import Text from './Text.svelte';
	import Button from './Button.svelte';
	import type { FlowId, Node, Flow } from '../models/node';
	import { onMount, tick } from 'svelte';
	import { createKeyDownHandler } from '$lib/models/key';
	import { focusId } from '$lib/models/focus';
	import { history } from '$lib/models/history';
	import { nodes, pendingAction } from '$lib/models/store';
	import { newUpdateAction } from '$lib/models/nodeDecorateAction';

	export let flowId: FlowId;
	export let deleteSelf: () => void = () => {};
	let menu = false;
	$: flowId, (menu = false);

	let node: Node<Flow>;
	$: {
		// hold onto node when it's deleted
		let newNode = $nodes[flowId];
		if (newNode != null) {
			node = newNode;
		}
	}
	$: flow = node.value;

	let textarea: Text;
	function handleBlur() {
		if ($focusId == flowId) {
			$focusId = null;
		}
	}
	async function handleFocus() {
		await tick();
		if ($focusId != flowId) {
			$focusId = flowId;
		}
	}

	function focusFirstChild() {
		let childId = node.children.find((childId) => {
			const child = $nodes[childId];
			return child && !child.value.empty;
		});
		if (childId) {
			$focusId = childId;
		}
	}

	const handleKeydown = createKeyDownHandler({
		none: {
			Enter: {
				handle: focusFirstChild
			},
			ArrowDown: {
				handle: focusFirstChild
			},
			ArrowRight: {
				handle: focusFirstChild
			}
		}
	});

	function focusChange() {
		if ($focusId == flowId) {
			textarea && textarea.focus();
		}
	}
	onMount(focusChange);
	$: $focusId, focusChange();

	$: flow, syncNodesToContent();
	let content: string;
	function syncNodesToContent() {
		if (content != flow.content) {
			content = flow.content;
		}
	}

	let editAlreadyPending: boolean = false;
	function handleBeforeInput() {
		if (editAlreadyPending) return;
		editAlreadyPending = true;
		$pendingAction = {
			beforeFocusId: flowId,
			afterFocusId: flowId,
			ownerId: flowId,
			action: function () {
				editAlreadyPending = false;
				return newUpdateAction(flowId, { ...flow, content });
			}
		};
	}

	let palette: string = 'plain';
	$: {
		if (flow.invert) {
			palette = 'accent-secondary';
		} else {
			palette = 'accent';
		}
	}
</script>

<svelte:window
	on:click={() => (menu = false)}
	on:keydown={(e) => e.key === 'Escape' && (menu = false)}
/>

<div class={`top`} class:invert={flow.invert}>
	<div class={`content palette-${palette}`}>
		<div class="text" class:focus={flowId == $focusId}>
			<Text
				on:blur={handleBlur}
				on:focus={handleFocus}
				on:keydown={handleKeydown}
				on:beforeinput={handleBeforeInput}
				bind:value={content}
				bind:this={textarea}
				nowrap
				placeholder="Untitled flow"
			/>
		</div>
		<div class="button">
			<button type="button" class="flow-more" aria-label="Flow options" aria-expanded={menu}
				on:click|stopPropagation={() => (menu = !menu)}>⋯</button>
			{#if menu}<button type="button" class="flow-delete"
					on:click={() => {
						menu = false;
						deleteSelf();
					}}>Delete this flow</button
				>{/if}
		</div>
	</div>
</div>

<style>
	.button {
		position: relative;
		display: flex;
		align-items: center;
	}
	.flow-more,
	.flow-delete {
		font: inherit;
		border: 0;
		border-radius: var(--border-radius);
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.flow-more {
		min-width: 44px;
		min-height: 40px;
	}
	.flow-delete {
		position: absolute;
		top: calc(100% + 2px);
		right: 0;
		z-index: 30;
		padding: 12px 14px;
		font-size: 0.95rem;
		white-space: nowrap;
		color: var(--text);
		background: var(--background-secondary);
		border: 1px solid var(--background-active);
	}
	.top {
		font-size: 1.5rem;
		display: flex;
		flex-direction: row;
		box-sizing: border-box;
		height: var(--title-height);
		min-width: 15ch;
	}
	.content {
		width: 100%;
		color: var(--this-text);
		display: flex;
		flex-direction: row;
		gap: var(--padding);
		padding-right: var(--padding);
	}
	.text {
		padding: var(--padding) var(--padding);
		border-radius: var(--border-radius);

		width: 100%;
		/* the name sits level with the trash can */
		display: flex;
		flex-direction: column;
		justify-content: center;
		transition: background var(--transition-speed);
	}
	.text.focus {
		background-color: var(--this-background-active);
	}
	.button {
		display: flex;
		align-items: center;
	}
</style>
