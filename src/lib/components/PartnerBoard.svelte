<script lang="ts">
	import PartnerBox, { type Tree } from './PartnerBox.svelte';
	import type { Board } from '$lib/models/partnerView';
	export let board: Board;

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
			<div class={`header speech-header palette-${palette(i)}`} class:alt={!!(i % 2) !== board.invert} style={`--speech-hue:var(--${palette(i)}-hue)`}>
				<div class="top"><div class="text">{column}</div></div>
			</div>
		{/each}
	</div>
	<div class="body">
		<div class="columns" aria-hidden="true">
			{#each board.columns as _, i}
				<div class="column speech-column" class:alt={!!(i % 2) !== board.invert} style={`--speech-hue:var(--${palette(i)}-hue)`} />
			{/each}
		</div>
		<div class="tree">
			{#each tree as node}
				<PartnerBox {node} invert={board.invert} />
			{/each}
		</div>
	</div>
</div>

<style>
	.partner-board { width: calc(var(--column-width) * var(--column-count)); height: var(--view-height); margin: auto; display: flex; flex-direction: column; }
	.headers { display: flex; flex: none; height: 2.4em; }
	.header, .column { width: var(--column-width); flex: none; background-color: var(--background); }
	.alt { background-color: var(--background-secondary); }
	.header { border-radius: var(--border-radius) var(--border-radius) 0 0; display: grid; place-items: center; }
	.body { position: relative; flex: 1; min-height: 0; }
	.columns { position: absolute; inset: 0; display: flex; }
	.column { height: 100%; }
	.tree { position: absolute; inset: 0; box-sizing: border-box; overflow-y: auto; overflow-x: hidden; padding: var(--padding) 0 calc(var(--view-height) * 0.6); }
</style>
