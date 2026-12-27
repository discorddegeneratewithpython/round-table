<script lang="ts">
	import type { FlowId } from '$lib/models/node';
	import {
		picked,
		moving,
		pickMessage,
		clearPicked,
		deletePicked,
		formatPicked
	} from '$lib/models/selection';

	export let flowId: FlowId;

	// Delete key works on the picks too
	function keys(e: KeyboardEvent) {
		if (!$picked.size || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
		if (e.target instanceof HTMLElement && e.target.closest('input, textarea, dialog')) return;
		e.preventDefault();
		deletePicked(flowId);
	}
</script>

<svelte:window on:keydown={keys} />
{#if $picked.size}
	<div class="bar" role="toolbar" aria-label="Picked cards">
		<span>
			{$pickMessage ||
				($moving
					? 'Click a card to move below it, or one to the left to answer it'
					: `${$picked.size} picked`)}
		</span>
		<button type="button" aria-pressed={$moving} on:click={() => ($moving = !$moving)}>Move</button>
		<button type="button" on:click={() => formatPicked(flowId, 'bold')}>Bold</button>
		<button type="button" on:click={() => formatPicked(flowId, 'crossed')}>Cross out</button>
		<button type="button" on:click={() => deletePicked(flowId)}>Delete</button>
		<button type="button" aria-label="Clear selection" on:click={clearPicked}>&times;</button>
	</div>
{/if}

<style>
	.bar {
		position: fixed;
		left: 50%;
		bottom: 16px;
		transform: translateX(-50%);
		z-index: 29;
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: calc(100vw - 24px);
		flex-wrap: wrap;
		justify-content: center;
		padding: 8px 8px 8px 14px;
		background: var(--background);
		color: var(--text);
		border: 1px solid var(--background-active);
		border-radius: 10px;
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.3);
	}
	button {
		min-height: 32px;
		min-width: 32px;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background: var(--background-indent);
		color: var(--text);
		cursor: pointer;
	}
	button:hover,
	button[aria-pressed='true'] {
		background: var(--brand);
		color: white;
	}
</style>
