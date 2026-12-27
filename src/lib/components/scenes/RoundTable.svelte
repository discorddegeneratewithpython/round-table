<script lang="ts">
	// The landing page table. Drawn as one SVG with a real size, moved only by CSS:
	// iPhone Safari never painted the old zero-size version that a script animated.
	// With no animation at all, the whole table is simply there.
	export let hover = false;
	export let size = '26rem';

	// eight chairs, rounder at the back than at the front
	const chair = 'M-2.3-10.6a1.4 1.4 0 0 1 1.4-1.4h1.8a1.4 1.4 0 0 1 1.4 1.4v0.1a0.5 0.5 0 0 1-0.5 0.5h-3.6a0.5 0.5 0 0 1-0.5-0.5z';
</script>

<svg class="top" style="--size: {size}" class:hover viewBox="0 0 26 26" role="img" aria-label="A purple round table">
	<g transform="translate(13 13)">
		<g class="spin">
			{#each [0, 45, 90, 135, 180, 225, 270, 315] as angle, i}
				<g transform="rotate({angle})">
					<g class="pop" style="animation-delay: {(7 - i) * 0.1}s"><path class="chair" d={chair} /></g>
				</g>
			{/each}
			<g class="pop">
				<path class="wood" d="M0 0L0.000 -9.300A9.3 9.3 0 0 1 6.576 -6.576ZM0 0L9.300 -0.000A9.3 9.3 0 0 1 6.576 6.576ZM0 0L0.000 9.300A9.3 9.3 0 0 1 -6.576 6.576ZM0 0L-9.300 0.000A9.3 9.3 0 0 1 -6.576 -6.576Z" />
				<path class="wood-dark" d="M0 0L6.576 -6.576A9.3 9.3 0 0 1 9.300 -0.000ZM0 0L6.576 6.576A9.3 9.3 0 0 1 0.000 9.300ZM0 0L-6.576 6.576A9.3 9.3 0 0 1 -9.300 0.000ZM0 0L-6.576 -6.576A9.3 9.3 0 0 1 -0.000 -9.300Z" />
				<circle class="rim" r="9.475" />
			</g>
		</g>
	</g>
</svg>

<style>
	.top {
		--wood: hsl(266, 52%, 58%);
		--wood-dark: hsl(266, 48%, 50%);
		--rim: hsl(266, 50%, 42%);
		--chair: hsl(266, 45%, 68%);
		position: absolute;
		top: 50%;
		left: 50%;
		width: var(--size);
		height: var(--size);
		margin: calc(var(--size) / -2) 0 0 calc(var(--size) / -2);
		overflow: visible;
		transition: transform var(--transition-speed) ease-in-out;
		pointer-events: none;
	}
	:global(body.dark) .top {
		--wood: hsl(266, 42%, 42%);
		--wood-dark: hsl(266, 42%, 36%);
		--rim: hsl(266, 45%, 56%);
		--chair: hsl(266, 35%, 32%);
	}
	.top.hover {
		transform: scale(1.06);
	}
	.chair {
		fill: var(--chair);
	}
	.wood {
		fill: var(--wood);
	}
	.wood-dark {
		fill: var(--wood-dark);
	}
	.rim {
		fill: none;
		stroke: var(--rim);
		stroke-width: 0.45;
	}
	.spin {
		animation: spin 40s linear infinite;
	}
	.pop {
		animation: pop 12.4s infinite both;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	/* pop in, sit for eight seconds, tuck away, repeat */
	@keyframes pop {
		0% {
			transform: scale(0);
			animation-timing-function: cubic-bezier(0.34, 1.56, 0.64, 1);
		}
		8%,
		78% {
			transform: scale(1);
			animation-timing-function: ease-in;
		}
		86%,
		100% {
			transform: scale(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin,
		.pop {
			animation: none;
		}
	}
</style>
