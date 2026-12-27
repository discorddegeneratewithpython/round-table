<script lang="ts">
	import { onMount } from 'svelte';
	import anime from 'animejs/lib/anime.es';

	let timeline: anime.AnimeTimelineInstance;

	let chairsEl: HTMLElement;
	let table: HTMLElement;

	onMount(() => {
		// let height = addedResponse.clientHeight;
		timeline = anime.timeline({
			loop: true
		});
		let chairs = Array.from(chairsEl.children);
		chairs.reverse();
		timeline.add({
			targets: chairs,
			easing: 'easeOutBack',
			delay: anime.stagger(100),
			scale: [0, 1],
			duration: 1000
		});
		timeline.add(
			{
				targets: table,
				easing: 'easeOutBack',
				scale: [0, 1],
				duration: 1000
			},
			'-=1000'
		);
		timeline.add({ duration: 8000 });
		// undo animation
		timeline.add({
			targets: table,
			easing: 'easeInSine',
			scale: [1, 0],
			duration: 1000
		});
		chairs.reverse();
		timeline.add(
			{
				targets: chairs,
				easing: 'easeInSine',
				delay: anime.stagger(100),
				scale: [1, 0],
				duration: 1000
			},
			'-=1000'
		);
		timeline.add({ duration: 1000 });
	});
	export let hover = false;

	$: if (timeline) {
		if (hover) {
		} else {
		}
	}
</script>

<div class="top" class:hover role="img" aria-label="A purple round table">
	<div class="chairs" bind:this={chairsEl}>
		{#each [0, 45, 90, 135, 180, 225, 270, 315] as angle}
			<div class="seat" style="transform: rotate({angle}deg)"><div class="chair" /></div>
		{/each}
	</div>
	<div class="table" bind:this={table}><div class="top-surface" /></div>
</div>

<style>
	.top {
		--wood: hsl(266, 52%, 58%);
		--wood-dark: hsl(266, 48%, 50%);
		--rim: hsl(266, 50%, 42%);
		--chair: hsl(266, 45%, 68%);
		width: 0;
		height: 0;
		transform-origin: 0 0;
		position: absolute;
		z-index: -1;
		animation: rotate 40s linear infinite;
		scale: 1;
		transition: scale var(--transition-speed) ease-in-out;
		pointer-events: none;
	}
	:global(body.dark) .top {
		--wood: hsl(266, 42%, 42%);
		--wood-dark: hsl(266, 42%, 36%);
		--rim: hsl(266, 45%, 56%);
		--chair: hsl(266, 35%, 32%);
	}
	@keyframes rotate {
		from {
			rotate: 0deg;
		}
		to {
			rotate: 360deg;
		}
	}
	.top.hover {
		scale: 1.06;
	}

	.chairs,
	.seat,
	.table {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
		transform-origin: 0 0;
	}
	.chair {
		position: absolute;
		width: 4.6rem;
		height: 2rem;
		left: -2.3rem;
		top: -12rem;
		border-radius: 1.4rem 1.4rem 0.5rem 0.5rem;
		background: var(--chair);
	}
	.top-surface {
		--size: 19.4rem;
		position: absolute;
		width: var(--size);
		height: var(--size);
		top: calc(-0.5 * var(--size));
		left: calc(-0.5 * var(--size));
		border-radius: 50%;
		box-sizing: border-box;
		border: 0.45rem solid var(--rim);
		background: repeating-conic-gradient(var(--wood) 0deg 45deg, var(--wood-dark) 45deg 90deg);
	}
</style>
