<script lang="ts">
	// /revolution's opening: a flow turns once around and settles into a speech, a
	// partner's card slots into it, then the name. CSS only; any tap or key skips.
	import { createEventDispatcher } from 'svelte';
	const out = createEventDispatcher<{ skip: void }>();

	// each piece of the flow (column, row) and the line of the page it turns into
	const pieces = [
		{ x: -132, y: -92, neg: false, w: 172, to: -88 },
		{ x: -44, y: -92, neg: true, w: 196, to: -60 },
		{ x: -132, y: -34, neg: false, w: 150, to: -32 },
		{ x: 44, y: -62, neg: false, w: 188, to: -4 },
		{ x: -44, y: 18, neg: true, w: 204, to: 52 },
		{ x: 132, y: -36, neg: true, w: 164, to: 80 },
		{ x: -132, y: 56, neg: false, w: 198, to: 108 },
		{ x: 44, y: 44, neg: false, w: 128, to: 136 }
	];
	// which lines get highlighted, in the order they're swiped
	const lit: Record<number, number> = { 1: 0, 3: 1, 4: 2, 6: 3 };
	const name = 'revolution.'.split('');
</script>

<svelte:window on:keydown={() => out('skip')} />

<button type="button" class="stage" on:click={() => out('skip')} aria-label="Skip to the app">
	<span class="scene" aria-hidden="true">
		<span class="paper" />
		{#each pieces as p, i}
			<span
				class="piece"
				class:neg={p.neg}
				style="--x: {p.x}px; --y: {p.y}px; --to: {p.to}px; --w: {p.w}px; --d: {i * 0.07}s"
			>
				{#if lit[i] !== undefined}<span class="mark" style="animation-delay: {2.7 + lit[i] * 0.2}s" />{/if}
			</span>
		{/each}
		<span class="card"><span /><span class="mark" style="animation-delay: 4.3s" /></span>
	</span>
	<span class="says">
		<span style="animation-delay: 0.15s">your flow</span>
		<span style="animation-delay: 1.6s">becomes your speech.</span>
		<span style="animation-delay: 3.35s">your partner's in it.</span>
	</span>
	<span class="slogan" aria-label="flow the revolution.">
		<span class="lead" aria-hidden="true">flow the</span>
		<span class="name" aria-hidden="true">
			{#each name as letter, i}<span style="animation-delay: {5 + i * 0.045}s">{letter}</span>{/each}
		</span>
	</span>
	<span class="skip">tap to skip</span>
</button>

<style>
	.stage {
		position: fixed;
		inset: 0;
		z-index: 100;
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: #0c0a14;
		color: #f3f0fa;
		font: inherit;
		font-weight: var(--font-weight-bold);
		letter-spacing: -0.02em;
		overflow: hidden;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.scene {
		position: absolute;
		left: 50%;
		top: 44%;
		width: 0;
		height: 0;
		animation: leave 0.55s cubic-bezier(0.7, 0, 0.84, 0) 4.55s forwards;
	}
	.paper {
		position: absolute;
		left: -132px;
		top: -128px;
		width: 264px;
		height: 300px;
		border-radius: 14px;
		background: #f7f5fc;
		box-shadow: 0 30px 80px rgba(140, 90, 255, 0.35);
		animation: page 0.8s cubic-bezier(0.22, 1, 0.36, 1) 1.75s both;
	}
	.piece {
		position: absolute;
		left: -40px;
		top: -22px;
		width: 80px;
		height: 44px;
		border-radius: 9px;
		background: #9b6dff;
		transform: translate(var(--x), var(--y));
		animation:
			drop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) var(--d) backwards,
			turn 1.25s cubic-bezier(0.7, 0, 0.2, 1) calc(1.15s + var(--d) / 2) forwards;
	}
	.piece.neg {
		background: #ff9a4d;
	}
	.mark {
		position: absolute;
		inset: -4px 14% -4px 8%;
		z-index: -1;
		background: #ffe866;
		border-radius: 2px;
		transform-origin: left;
		animation: swipe 0.35s ease-out both;
	}
	.card {
		position: absolute;
		left: -112px;
		top: 12px;
		width: 224px;
		height: 30px;
		animation: arrive 0.75s cubic-bezier(0.34, 1.3, 0.64, 1) 3.5s both;
	}
	.card > span:first-child {
		position: absolute;
		inset: 0;
		border-radius: 8px;
		background: #5b2bd6;
		box-shadow: 0 10px 30px rgba(91, 43, 214, 0.55);
	}
	.card .mark {
		inset: 10px 36% 10px 10px;
		z-index: 0;
	}
	.says {
		position: absolute;
		left: 0;
		right: 0;
		top: calc(44% + 205px);
		font-size: clamp(1.3rem, 6vw, 1.9rem);
	}
	.says > span {
		position: absolute;
		left: 0;
		right: 0;
		animation: say 1.5s ease both;
	}
	.slogan {
		position: absolute;
		left: 0;
		right: 0;
		top: calc(50% - 1.1em);
		font-size: clamp(2.8rem, 13vw, 6.5rem);
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
	.lead {
		display: block;
		animation: rise 0.6s cubic-bezier(0.22, 1, 0.36, 1) 4.8s both;
	}
	.name {
		display: block;
		perspective: 600px;
		white-space: nowrap;
	}
	.name > span {
		display: inline-block;
		background: linear-gradient(#fff, #b794ff);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		transform-origin: 50% 60% -30px;
		animation: flip 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
	}
	.skip {
		position: absolute;
		left: 0;
		right: 0;
		bottom: calc(1.5rem + env(safe-area-inset-bottom));
		font-size: 0.8rem;
		font-weight: 400;
		opacity: 0.5;
	}
	/* short screens: everything a size down */
	@media (max-height: 640px) {
		.scene {
			scale: 0.75;
			top: 40%;
		}
		.says {
			top: calc(40% + 160px);
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(20px);
		}
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translate(var(--x), calc(var(--y) - 40px)) scale(0.6);
		}
	}
	/* one full revolution on the way from the column to the line */
	@keyframes turn {
		from {
			transform: translate(var(--x), var(--y)) rotate(0);
		}
		45% {
			transform: translate(calc(var(--y) * -1.1), calc(var(--x) * 0.9)) rotate(180deg) scale(0.8);
		}
		to {
			left: -108px;
			top: -5px;
			width: var(--w);
			height: 10px;
			border-radius: 3px;
			background: #2b2640;
			transform: translate(0, var(--to)) rotate(360deg);
		}
	}
	@keyframes page {
		from {
			opacity: 0;
			transform: scale(0.4) rotate(-90deg);
		}
	}
	@keyframes swipe {
		from {
			transform: scaleX(0);
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
			transform: translate(80vw, -60px) rotate(14deg) scale(1.1);
		}
		15% {
			opacity: 1;
		}
	}
	@keyframes say {
		0% {
			opacity: 0;
			transform: translateY(12px);
		}
		15%,
		85% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
			transform: translateY(-12px);
		}
	}
	@keyframes leave {
		to {
			opacity: 0;
			transform: rotate(120deg) scale(0.05);
		}
	}
	@keyframes flip {
		from {
			opacity: 0;
			transform: rotateX(-110deg);
		}
	}
	/* a still version: the name, nothing moving */
	@media (prefers-reduced-motion: reduce) {
		.stage * {
			animation: none !important;
		}
		.scene,
		.says {
			display: none;
		}
	}
</style>
