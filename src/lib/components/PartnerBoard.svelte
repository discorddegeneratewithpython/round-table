<script lang="ts">
	import PartnerBox, { type Tree } from './PartnerBox.svelte';
	import { sendEdit, type Board } from '$lib/models/partnerView';
	export let board: Board;
	export let to: string;
	let focusNext = '';
	// Adds a box on their flow and puts my cursor in it.
	function add(parent: string, after?: string) {
		const id = crypto.randomUUID();
		focusNext = id;
		sendEdit(to, { oid: crypto.randomUUID(), k: 'add', id, parent, after });
	}

	function grow(boxes: Board['boxes']) {
		const roots: Tree[] = [];
		const path: Tree[] = [];
		for (const box of boxes) {
			const node: Tree = { ...box, kids: [] };
			path.length = Math.min(path.length, box.d - 1);
			(path.length ? path[path.length - 1].kids : roots).push(node);
			path.push(node);
		}
		return roots;
	}
	$: tree = grow(board.boxes);
	$: palette = (i: number) => (!!(i % 2) === board.invert ? 'accent' : 'accent-secondary');
</script>

<div class="partner-board" style={`--column-count:${board.columns.length}`}>
	<div class="headers">
		{#each board.columns as column, i}
			<div
				class={`header speech-header palette-${palette(i)}`}
				class:alt={!!(i % 2) !== board.invert}
				style={`--speech-hue:var(--${palette(i)}-hue)`}
			>
				<div class="top"><div class="text">{column}</div></div>
			</div>
		{/each}
	</div>
	<div class="body">
		<div class="columns" aria-hidden="true">
			{#each board.columns as _, i}
				<div
					class="column speech-column"
					class:alt={!!(i % 2) !== board.invert}
					style={`--speech-hue:var(--${palette(i)}-hue)`}
				/>
			{/each}
		</div>
		<div class="tree">
			{#each tree as node (node.id)}
				<PartnerBox
					{node}
					invert={board.invert}
					{to}
					{add}
					{focusNext}
					parent={board.id ?? ''}
					columns={board.columns.length}
				/>
			{/each}
			{#if board.id}<button type="button" class="new-argument" on:click={() => add(board.id ?? '')}
					>+ argument</button
				>{/if}
		</div>
	</div>
</div>

<style>
	.partner-board {
		width: calc(var(--column-width) * var(--column-count));
		height: var(--view-height);
		margin: auto;
		display: flex;
		flex-direction: column;
	}
	.headers {
		display: flex;
		flex: none;
		height: 2.4em;
	}
	.header,
	.column {
		width: var(--column-width);
		flex: none;
		background-color: var(--background);
	}
	.alt {
		background-color: var(--background-secondary);
	}
	.header {
		border-radius: var(--border-radius) var(--border-radius) 0 0;
		display: grid;
		place-items: center;
	}
	.body {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.columns {
		position: absolute;
		inset: 0;
		display: flex;
	}
	.column {
		height: 100%;
	}
	.new-argument {
		width: var(--column-width);
		min-height: 40px;
		margin-top: 6px;
		background: transparent;
		border: 1px dashed var(--background-active);
		border-radius: var(--border-radius);
		color: var(--text);
		opacity: 0.7;
		cursor: pointer;
	}
	.tree {
		position: absolute;
		inset: 0;
		box-sizing: border-box;
		overflow-y: auto;
		overflow-x: hidden;
		padding: var(--padding) 0 calc(var(--view-height) * 0.6);
	}
</style>
