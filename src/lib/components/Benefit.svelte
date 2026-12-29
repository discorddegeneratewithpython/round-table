<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	export let title: string;
	export let detail: string;
	export let component: ConstructorOfATypedSvelteComponent;
	export let props: Record<string, unknown> = {};
	let timeline: anime.AnimeTimelineInstance;

	let element: HTMLElement;
	let show = false;
	let observer: IntersectionObserver;

	onMount(() => {
		observer = new IntersectionObserver(
			(entries) => {
				entries.forEach((entry) => {
					if (entry.isIntersecting) {
						show = true;
						setTimeout(() => {
							timeline.play();
						}, 1000);
					}
				});
			},
			{
				rootMargin: '0px',
				threshold: 0.35
			}
		);
		observer.observe(element);
	});
</script>

<div class="row" bind:this={element} class:show>
	<div class="visual">
		<div class="stage">
			<svelte:component this={component} bind:timeline {...props} />
		</div>
	</div>
	<div class="text">
		<h3>{title}</h3>
		<p>{detail}</p>
	</div>
</div>

<style>
	.row {
		--tint: hsl(266, 55%, 96%);
		--line: hsl(266, 30%, 89%);
		--ink: hsl(266, 55%, 42%);
		display: grid;
		grid-template-columns: 1fr 340px;
		grid-template-areas: 'text visual';
		overflow: hidden;
		border-radius: 24px;
		border: 1px solid var(--line);
		background: var(--background);
		box-shadow: 0 10px 30px hsl(266 40% 30% / 0.07);
		opacity: 0;
		transform: translateY(40px);
		transition: opacity 0.6s ease, transform 0.6s ease;
	}
	.row:nth-of-type(even) {
		grid-template-columns: 340px 1fr;
		grid-template-areas: 'visual text';
	}
	:global(body.dark) .row {
		--tint: hsl(266, 26%, 14%);
		--line: hsl(266, 18%, 21%);
		--ink: hsl(266, 80%, 78%);
		box-shadow: none;
	}
	.row.show {
		opacity: 1;
		transform: none;
	}
	.visual {
		grid-area: visual;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 260px;
		background: var(--tint);
		overflow: hidden;
	}
	/* the little scenes are drawn for a 320px square */
	.stage {
		width: 320px;
		height: 320px;
		flex: none;
		margin: -30px 0;
	}
	.text {
		grid-area: text;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: flex-start;
		gap: 0.75rem;
		padding: 2.5rem;
	}
	h3 {
		margin: 0;
		font-size: 1.6rem;
		line-height: 1.25;
		letter-spacing: -0.015em;
		font-weight: var(--font-weight-bold);
	}
	p {
		margin: 0;
		max-width: 30rem;
		font-size: 1.05rem;
		line-height: 1.7;
		color: var(--text-weak);
	}
	@media (max-width: 760px) {
		.row,
		.row:nth-of-type(even) {
			grid-template-columns: 100%;
			grid-template-areas: 'visual' 'text';
			border-radius: 20px;
		}
		.visual {
			min-height: 0;
			height: 220px;
		}
		.text {
			padding: 1.5rem 1.5rem 1.75rem;
		}
		h3 {
			font-size: 1.35rem;
		}
		p {
			font-size: 1rem;
		}
	}
</style>
