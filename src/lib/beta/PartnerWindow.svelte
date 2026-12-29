<script lang="ts">
	import { tick } from 'svelte';
	export let eager = false;
	export let height = 0;
	export let editable = false;
	export let watch: (row: HTMLElement, show: () => void) => () => void;

	let shown = eager;
	let row: HTMLElement;
	$: if (eager) shown = true;

	function visible(el: HTMLElement) {
		return { destroy: watch(el, () => (shown = true)) };
	}

	// A user tabbing past the rendered rows should enter the next argument,
	// not skip to the bottom. Expanded rows never get unmounted during editing.
	async function enter(event: FocusEvent) {
		const next = event.relatedTarget;
		const backward = next instanceof Node && !!(row.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
		shown = true;
		await tick();
		const cards = row.querySelectorAll<HTMLElement>('.text textarea, button.note');
		cards[backward ? cards.length - 1 : 0]?.focus();
	}
</script>

<div bind:this={row} class="window-row">
	{#if shown}
		<slot />
	{:else}
		<div use:visible class="space" style:height={`${height}px`}>
			{#if editable}<button type="button" class="entry" on:focus={enter}>Show argument</button>{/if}
		</div>
	{/if}
</div>

<style>
	.space { overflow-anchor: none; }
	.entry { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
