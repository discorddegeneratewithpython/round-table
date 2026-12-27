<script lang="ts">
	import TableMark from './TableMark.svelte';
	import { inTeam, myName, partners, viewing, partnerKey } from '$lib/models/partnerView';
</script>

{#if $inTeam}
	<div class="sides">
		<div class="choices" role="group" aria-label="Whose flow">
			<button type="button" aria-pressed={!$viewing} on:click={() => ($viewing = null)}
				>{$myName || 'Mine'}</button
			>
			{#each $partners.filter((p) => p.boards) as p (partnerKey(p))}
				<button
					type="button"
					aria-pressed={$viewing?.key === partnerKey(p)}
					on:click={() => ($viewing = { key: partnerKey(p), name: p.name })}>{p.name}</button
				>
			{/each}
			{#if !$partners.some((p) => p.boards)}<span class="waiting"
					><TableMark spin size={18} /> Waiting for your partner to pull up a chair</span
				>{/if}
		</div>
	</div>
{/if}

<style>
	.sides {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-bottom: 8px;
		min-width: 0;
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	button {
		flex: 1 1 auto;
		min-height: 30px;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding: 3px 10px;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		background: var(--brand);
		color: white;
		border-color: transparent;
		font-weight: 700;
	}
	.waiting {
		font-size: 0.75rem;
		opacity: 0.75;
	}
	@media (max-width: 700px) {
		.sides {
			grid-column: 1 / -1;
			flex-direction: row;
			align-items: center;
			margin: 0;
			gap: 10px;
		}
		.choices {
			flex: 1;
			min-width: 0;
		}
		button {
			flex: 0 1 auto;
			min-height: 34px;
			min-width: 56px;
		}
	}
</style>
