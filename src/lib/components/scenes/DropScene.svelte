<script lang="ts">
	import { onMount } from 'svelte';
	import anime from 'animejs/lib/anime.es';

	export let timeline: anime.AnimeTimelineInstance;

	let list: HTMLElement;

	onMount(() => {
		const rows = Array.from(list.children);
		timeline = anime.timeline({ loop: true, autoplay: false });
		timeline.add({
			targets: rows,
			scale: [0, 1],
			opacity: [0, 1],
			delay: anime.stagger(180),
			duration: 600,
			easing: 'easeOutBack'
		});
		timeline.add({ duration: 2600 });
		timeline.add({
			targets: rows,
			scale: 0,
			opacity: 0,
			delay: anime.stagger(100),
			duration: 400,
			easing: 'easeInQuad'
		});
	});
</script>

<div class="scene" bind:this={list}>
	<div class="palette-accent">1NC.docx</div>
	<div class="palette-accent-secondary indent">partner has it</div>
	<div class="palette-accent-secondary indent">opponents have it</div>
	<div class="palette-accent-secondary indent">judge has it</div>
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
