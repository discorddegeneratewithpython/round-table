<script lang="ts">
	import { inTeam, myName, partners, viewing, partnerKey, type Board } from '$lib/models/partnerView';
	import { lost, peers } from '$lib/models/presence';
	import { nodes } from '$lib/models/store';
	import type { BoxId } from '$lib/models/node';

	// The speech column a box sits in, on any teammate's flow or mine.
	function speechOf(at: string, boards: Board[]) {
		for (const b of boards) {
			const box = b.boxes.find((x) => x.id === at);
			if (box) return b.columns[box.d - 1] ?? '';
		}
		let node = $nodes[at as BoxId];
		const depth = node?.level ?? 0;
		while (node?.parent && node.value.tag !== 'flow') node = $nodes[node.parent as BoxId];
		return node?.value.tag === 'flow' ? node.value.columns[depth - 1] ?? '' : '';
	}
	// Who is where, by partner id.
	$: where = Object.fromEntries(
		$peers.map((c) => [
			c.id,
			speechOf(
				c.at,
				$partners.flatMap((p) => p.boards ?? [])
			)
		])
	);
</script>

{#if $inTeam}
	<div class="sides">
		<div class="choices" role="group" aria-label="Whose flow">
			{#if $partners.some((p) => p.boards)}<button type="button" aria-pressed={!$viewing} on:click={() => ($viewing = null)}
				>{$myName || 'Mine'}</button
			>{/if}
			{#each $partners.filter((p) => p.boards) as p (partnerKey(p))}
				<button
					type="button"
					aria-pressed={$viewing?.key === partnerKey(p)}
					on:click={() => ($viewing = { key: partnerKey(p), name: p.name })}
					>{p.name}{#if where[partnerKey(p)]}<small>{` in ${where[partnerKey(p)]}`}</small>{/if}</button
				>
			{/each}
			{#if !$partners.some((p) => p.boards)}<span class="waiting">Waiting for your partner</span>{/if}
			{#if $lost}<span class="lost" role="status">Reconnecting…</span>{/if}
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
	small {
		opacity: 0.75;
		font-weight: 400;
	}
	.lost {
		font-size: 0.75rem;
		padding: 2px 8px;
		border-radius: var(--border-radius);
		background: #b45309;
		color: white;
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
	/* phones: a small bar floating at the bottom, out of the top row's way */
	@media (max-width: 700px) {
		.sides {
			position: fixed;
			left: 50%;
			bottom: calc(8px + env(safe-area-inset-bottom));
			transform: translateX(-50%);
			z-index: 20;
			width: max-content;
			max-width: calc(100vw - 24px);
			box-sizing: border-box;
			padding: 4px;
			border: 1px solid var(--background-active);
			border-radius: 999px;
			background: var(--background);
			box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
		}
		.choices {
			flex-wrap: nowrap;
		}
		button {
			border-radius: 999px;
		}
		.waiting {
			padding: 4px 12px;
		}
		/* out of the way while the keyboard is up */
		:global(body:has(textarea:focus)) .sides,
		:global(body:has(input:focus)) .sides {
			display: none;
		}
		:global(.grid:has(.sides) .side-doc textarea) {
			padding-bottom: 60px;
		}
	}
</style>
