<script lang="ts">
	import Icon from './Icon.svelte';
	import { onDestroy } from 'svelte';
	import { tutorialStep } from '$lib/models/store';
	import TableMark from './TableMark.svelte';

	export let showTutorial: boolean;
	export let savedFlowsExist: boolean;

	// Steps 1 to 6 light up a real button: 1 to 4 in the top row, 5 and 6 the new flow pair.
	type Step = {
		icon: 'question' | 'gear' | 'file' | 'people' | 'add' | 'undo';
		title: string;
		text: string;
	};
	const steps: Step[] = [
		{ icon: 'question', title: 'Help', text: "How everything works, and what's new." },
		{ icon: 'gear', title: 'Settings', text: 'Colors, debate format and text size.' },
		{ icon: 'file', title: 'Files', text: 'Download your flow, or upload one you saved.' },
		{ icon: 'people', title: 'Share', text: 'Put this flow on another screen, live.' },
		{
			icon: 'add',
			title: 'New aff flow',
			text: 'The + aff button starts a flow for the aff case.'
		},
		{ icon: 'add', title: 'New neg flow', text: 'And + neg starts one for the neg.' },
		{
			icon: 'undo',
			title: 'While you flow',
			text: 'The bar above the flow adds an argument or an answer, deletes, undoes and redoes.'
		},
		{
			icon: 'people',
			title: 'Round Table and Home',
			text: 'The purple table up top seats you with your partner and the room. Home holds your saved flows.'
		}
	];
	$: step = steps[$tutorialStep - 1];

	tutorialStep.set(0);
	onDestroy(() => tutorialStep.set(0));

	function leave() {
		tutorialStep.set(0);
		showTutorial = false;
	}
</script>

<div class="top">
	{#if !step}
		<div class="welcome">
			<TableMark size={88} />
			<strong>Pull up a chair</strong>
			<span>Tap + aff or + neg to start a new flow.</span>
			<button type="button" class="go" on:click={() => tutorialStep.set(1)}
				>Start the tutorial</button
			>
			{#if savedFlowsExist}
				<button type="button" class="quiet" on:click={leave}>Back to saved flows</button>
			{/if}
		</div>
	{:else}
		<section class="card" aria-live="polite">
			<div class="count">
				<span>{$tutorialStep} of {steps.length}</span>
				<button type="button" class="quiet" on:click={leave}>Skip</button>
			</div>
			<div class="dots" aria-hidden="true">
				{#each steps as _, i}<i class:on={i < $tutorialStep} />{/each}
			</div>
			<h2><span class="mark"><Icon name={step.icon} /></span>{step.title}</h2>
			<p>{step.text}</p>
			<div class="moves">
				<button type="button" class="back" on:click={() => ($tutorialStep -= 1)}>Back</button>
				<button
					type="button"
					class="go"
					on:click={() => ($tutorialStep === steps.length ? leave() : ($tutorialStep += 1))}
					>{$tutorialStep === steps.length ? 'Done' : 'Next'}</button
				>
			</div>
		</section>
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
	}
	button {
		font: inherit;
		cursor: pointer;
		border: 1px solid transparent;
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		min-height: 44px;
		padding: 8px 18px;
	}
	.go {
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
	.welcome .go {
		margin-top: 8px;
	}
	/* one card near the top, so the lit button above it stays in view */
	.card {
		width: 100%;
		max-width: 380px;
		margin: 0 auto;
		padding: 12px 16px 16px;
		box-sizing: border-box;
		background: var(--background-indent);
		border-radius: 14px;
	}
	.count {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 0.8rem;
		color: var(--text-weak);
	}
	.dots {
		display: flex;
		gap: 4px;
	}
	.dots i {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: var(--background-active);
	}
	.dots i.on {
		background: var(--brand);
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 16px 0 6px;
		font-size: 1.2rem;
	}
	.mark {
		flex: 0 0 1.2rem;
		display: flex;
	}
	p {
		margin: 0 0 16px;
		line-height: 1.45;
	}
	.moves {
		display: flex;
		gap: 8px;
	}
	.moves button {
		flex: 1;
	}
	.back {
		background: var(--background);
	}
</style>
