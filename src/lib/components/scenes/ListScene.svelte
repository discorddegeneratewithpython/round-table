<script lang="ts">
	import { onMount } from 'svelte';
	import anime from 'animejs/lib/anime.es';

	export let timeline: anime.AnimeTimelineInstance;

	export let rows: string[];

	let list: HTMLElement;

	onMount(() => {
		const shown = Array.from(list.children);
		timeline = anime.timeline({ loop: true, autoplay: false });
		timeline.add({
			targets: shown,
			scale: [0, 1],
			opacity: [0, 1],
			delay: anime.stagger(180),
			duration: 600,
			easing: 'easeOutBack'
		});
		timeline.add({ duration: 2600 });
		timeline.add({
			targets: shown,
			scale: 0,
			opacity: 0,
			delay: anime.stagger(100),
			duration: 400,
			easing: 'easeInQuad'
		});
	});
</script>

<div class="scene" bind:this={list}>
	{#each rows as row, i}
		<div class={i ? 'palette-accent-secondary indent' : 'palette-accent'}>{row}</div>
	{/each}
</div>

<style>
	.scene {
		height: 100%;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		gap: var(--padding);
	}
	.scene > div {
		width: 220px;
		padding: calc(var(--padding) * 1.5);
		box-sizing: border-box;
		background: var(--this-background-indent);
		color: var(--this-text);
		border-radius: var(--border-radius);
	}
	.scene > .indent {
		width: 190px;
		margin-left: 30px;
	}
</style>
