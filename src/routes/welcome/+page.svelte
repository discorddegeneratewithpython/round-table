<script lang="ts">
	// /beta/welcome: a short opening between the front page and the app, paced to be read.
	// Everything moves with CSS only, and any tap or key skips it.
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { early, revolution } from '$lib/beta/track';
	import RevolutionOpening from '$lib/components/RevolutionOpening.svelte';

	const angles = [0, 45, 90, 135, 180, 225, 270, 315];
	const lines = ['big flows, quick.', 'partners, live.', 'notes, shared.'];
	const chair =
		'M-2.3-10.6a1.4 1.4 0 0 1 1.4-1.4h1.8a1.4 1.4 0 0 1 1.4 1.4v0.1a0.5 0.5 0 0 1-0.5 0.5h-3.6a0.5 0.5 0 0 1-0.5-0.5z';
	// chairs get pulled out one at a time, never quite evenly
	const pulls = [0.35, 0.47, 0.56, 0.69, 0.76, 0.89, 0.96, 1.1];
	let go = () => {};

	onMount(() => {
		let left = false;
		// replace, so the back button returns to the front page and not to this
		go = () => {
			if (left) return;
			left = true;
			location.replace(`${base}/app`);
		};
		if (!early) return go();
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const timer = setTimeout(go, calm ? 1600 : revolution ? 7200 : 6800);
		return () => clearTimeout(timer);
	});
</script>

<svelte:window on:keydown={() => !revolution && go()} />
<svelte:head><title>Welcome to Round Table {base === '/revolution' ? 'revolution' : 'beta'}</title></svelte:head>

{#if revolution}
	<RevolutionOpening on:skip={() => go()} />
{:else}
<button type="button" class="stage" on:click={() => go()} aria-label="Skip to the app">
	<span class="glow" />
	<span class="table">
		<svg viewBox="-13 -13 26 26" aria-hidden="true">
			{#each angles as angle, i}
				<g transform="rotate({angle})">
					<path class="chair" style="animation-delay: {pulls[i]}s" d={chair} />
				</g>
			{/each}
			{#each angles as angle, i}
				<path
					class={i % 2 ? 'wedge dark' : 'wedge'}
					style="animation-delay: {i * 0.055}s"
					transform="rotate({angle})"
					d="M0 0L0-9.3A9.3 9.3 0 0 1 6.576-6.576Z"
				/>
			{/each}
			<circle class="rim" r="9.475" pathLength="1" />
		</svg>
	</span>
	<span class="words">
		{#each lines as line, i}
			<span class="line" style="animation-delay: {0.85 + i * 1.35}s">{line}</span>
		{/each}
		<span class="last">flow the <em>future.</em></span>
	</span>
	<span class="skip">tap to skip</span>
</button>
{/if}

<style>
	.stage {
		position: fixed;
		inset: 0;
		z-index: 100;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2.5rem;
		margin: 0;
		padding: 0;
		border: 0;
		background: var(--background);
		color: var(--text);
		font: inherit;
		overflow: hidden;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.glow {
		position: absolute;
		width: 120vmax;
		height: 120vmax;
		background: radial-gradient(circle, hsl(266 70% 55% / 0.4), transparent 55%);
		animation: glow 6.8s ease-in-out both;
	}
	.table {
		position: relative;
		width: min(17rem, 56vw, 34vh);
		aspect-ratio: 1;
		animation: leap 0.7s cubic-bezier(0.6, 0, 0.85, 0.4) 6.1s forwards;
	}
	svg {
		width: 100%;
		height: 100%;
		overflow: visible;
		animation: land 1.5s cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	.wedge {
		fill: hsl(266, 48%, 52%);
		animation: deal 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both;
	}
	.wedge.dark {
		fill: hsl(266, 46%, 42%);
	}
	.chair {
		fill: hsl(266, 45%, 62%);
		animation: pull 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;
	}
	.rim {
		fill: none;
		stroke: hsl(266, 60%, 66%);
		stroke-width: 0.45;
		stroke-dasharray: 1;
		animation: draw 1s ease-in-out 0.2s both;
	}
	.words {
		position: relative;
		display: grid;
		justify-items: center;
		font-weight: var(--font-weight-bold);
		letter-spacing: -0.02em;
		animation: away 0.4s ease-in 6.2s forwards;
	}
	.words > span {
		grid-area: 1 / 1;
		white-space: nowrap;
	}
	.line {
		font-size: clamp(1.7rem, 7vw, 2.8rem);
		animation: word 1.35s ease-in-out both;
	}
	.last {
		font-size: clamp(2rem, 9.5vw, 4.6rem);
		animation: slam 0.7s cubic-bezier(0.22, 1, 0.36, 1) 4.9s both;
	}
	.last em {
		font-style: normal;
		color: hsl(266, 70%, 66%);
	}
	.skip {
		position: absolute;
		bottom: calc(1.5rem + env(safe-area-inset-bottom));
		font-size: 0.8rem;
		color: var(--text-weak);
	}
	@keyframes land {
		from {
			transform: rotate(-200deg) scale(0.2);
			opacity: 0;
		}
		30% {
			opacity: 1;
		}
		to {
			transform: none;
		}
	}
	@keyframes leap {
		to {
			transform: scale(9) rotate(60deg);
			opacity: 0;
		}
	}
	@keyframes deal {
		from {
			opacity: 0;
			scale: 0;
		}
	}
	@keyframes pull {
		from {
			opacity: 0;
			translate: 0 -9px;
		}
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}
	@keyframes word {
		0% {
			opacity: 0;
			transform: translateY(0.6em);
		}
		18%,
		84% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
			transform: translateY(-0.6em);
		}
	}
	@keyframes slam {
		from {
			opacity: 0;
			transform: scale(1.25);
		}
	}
	@keyframes away {
		to {
			opacity: 0;
		}
	}
	@keyframes glow {
		0% {
			opacity: 0;
			transform: scale(0.5);
		}
		75% {
			opacity: 1;
			transform: scale(1);
		}
		90% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: scale(1.6);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.stage * {
			animation: none !important;
		}
		.line {
			display: none;
		}
	}
</style>
