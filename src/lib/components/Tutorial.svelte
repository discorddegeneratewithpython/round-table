<script lang="ts">
	import { onDestroy } from 'svelte';
	import { tutorialStep } from '$lib/models/store';
	import TableMark from './TableMark.svelte';
	import TutorialShow from './TutorialShow.svelte';

	export let showTutorial: boolean;
	export let savedFlowsExist: boolean;
	let running = false;

	// the tour acts things out itself, so no real button gets lit up
	tutorialStep.set(0);
	onDestroy(() => tutorialStep.set(0));

	function leave() {
		running = false;
		showTutorial = false;
	}
</script>

<div class="top">
	{#if running}
		<TutorialShow on:done={leave} />
	{:else}
		<div class="welcome">
			<TableMark size={88} />
			<strong>Pull up a chair</strong>
			<span>Tap + aff or + neg to start a new flow.</span>
			<span class="keys-hint">On a computer, press Ctrl or Cmd + / for keyboard shortcuts.</span>
			<button type="button" class="go" on:click={() => (running = true)}>Start the tutorial</button>
			{#if savedFlowsExist}
				<button type="button" class="quiet" on:click={leave}>Back to saved flows</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.top {
		height: 100%;
		width: 100%;
		min-width: min(38ch, 100%);
		box-sizing: border-box;
		padding: var(--padding);
		border-radius: var(--border-radius);
		background-color: var(--background);
		color: var(--text);
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		overflow-x: hidden;
		container: tourbox / inline-size;
	}
	button {
		font: inherit;
		cursor: pointer;
		border: 0;
		border-radius: var(--border-radius);
		min-height: 44px;
		padding: 8px 18px;
	}
	.go {
		margin-top: 8px;
		background: var(--brand);
		color: white;
		font-weight: 600;
	}
	.quiet {
		background: none;
		color: var(--text-weak);
		padding: 8px;
	}
	.welcome {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		text-align: center;
		margin: auto;
		padding: 16px;
	}
	.welcome strong {
		font-size: 1.4rem;
	}
	.welcome span {
		opacity: 0.8;
	}
	@media (min-width: 900px) and (min-height: 640px) {
		.welcome {
			zoom: 1.35;
		}
	}
	.keys-hint {
		display: none;
		font-size: 0.8rem;
		opacity: 0.6;
	}
	@media (hover: hover) and (min-width: 701px) {
		.keys-hint {
			display: block;
		}
	}
</style>
