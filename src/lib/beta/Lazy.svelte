<script lang="ts">
	import { onMount } from 'svelte';
	import { nodes } from '$lib/models/store';
	import { focusId } from '$lib/models/focus';
	import type { BoxId } from '$lib/models/node';
	import { holds, leaves, quiet } from './engine';

	export let id: BoxId;
	export let eager = false;

	let shown = eager;
	let space: HTMLElement;
	function show() {
		if (shown) return;
		quiet.until = performance.now() + 250;
		shown = true;
	}
	// the keyboard or a panel can jump to an argument that isn't built yet
	$: if (!shown && holds($nodes, id, $focusId)) show();

	onMount(() => {
		if (shown) return;
		const watch = new IntersectionObserver(
			(seen) => seen.some((s) => s.isIntersecting) && (show(), watch.disconnect()),
			{ root: space.closest('.content'), rootMargin: '900px 0px' }
		);
		watch.observe(space);
		return () => watch.disconnect();
	});
</script>

{#if shown}
	<slot />
{:else}
	<div bind:this={space} style={`height: calc(${leaves($nodes, id)} * (1.5em + var(--padding) * 2));`} />
{/if}
