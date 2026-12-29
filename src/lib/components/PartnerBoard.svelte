<script lang="ts">
	import { onMount } from 'svelte';
	import { settings } from '$lib/models/settings';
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

	let previous = new Map<string, Tree>();
	function sameCard(a: Tree, b: Board['boxes'][number]) {
		return a.d === b.d && a.t === b.t && a.e === b.e && a.x === b.x && a.c === b.c &&
			a.b === b.b && a.p === b.p && a.n === b.n && (a.m === b.m ||
				(a.m?.length === b.m?.length && a.m?.every(([from, end, kind], i) => {
					const mark = b.m?.[i];
					return mark && mark[0] === from && mark[1] === end && mark[2] === kind;
				})));
	}
	function grow(boxes: Board['boxes']) {
		const next = new Map<string, Tree>();
		let i = 0;
		const branch = (box: Board['boxes'][number]): Tree => {
			const kids: Tree[] = [];
			while (i < boxes.length && boxes[i].d > box.d) kids.push(branch(boxes[i++]));
			const old = box.id ? previous.get(box.id) : undefined;
			const node = old && sameCard(old, box) && old.kids.length === kids.length &&
				kids.every((kid, at) => kid === old.kids[at]) ? old : { ...box, kids };
			if (box.id) next.set(box.id, node);
			return node;
		};
		const roots: Tree[] = [];
		while (i < boxes.length) roots.push(branch(boxes[i++]));
		previous = next;
		return roots;
	}
	$: tree = grow(board.boxes);

	let boardEl: HTMLElement;
	let measure = 0;
	onMount(() => {
		let width = 0;
		const observer = new ResizeObserver(([entry]) => {
			const next = entry.contentRect.width;
			if (width === next) return;
			width = next;
			measure++;
		});
		observer.observe(boardEl);
		const font = settings.subscribe(['fontSize'], () => measure++);
		return () => { observer.disconnect(); font(); };
	});
	$: palette = (i: number) => (!!(i % 2) === board.invert ? 'accent' : 'accent-secondary');
</script>

<div class="partner-board" bind:this={boardEl} style={`--column-count:${board.columns.length}`}>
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
					{measure}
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
