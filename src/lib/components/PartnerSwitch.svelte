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
			{#if !$partners.some((p) => p.boards)}<span class="loader" aria-hidden="true"></span>{/if}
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
	.loader {
		display: none;
	}
	/* phones: a thin strip docked along the bottom. The flow ends above it, so nothing is covered */
	@media (max-width: 700px) {
		:global(body.app .grid:has(.sides)) {
			padding-bottom: calc(40px + env(safe-area-inset-bottom)) !important;
		}
		/* the flow's own scroller stops at the strip too */
		:global(body.app .grid:has(.sides) > .flow > *) {
			height: 100% !important;
		}
		.sides {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 20;
			height: calc(40px + env(safe-area-inset-bottom));
			box-sizing: border-box;
			padding: 3px 6px env(safe-area-inset-bottom);
			border-top: 1px solid var(--background-active);
			background: var(--background);
			overflow: hidden;
		}
		.choices {
			flex-wrap: nowrap;
			justify-content: center;
		}
		.choices button {
			flex: 1 1 0;
			height: 33px !important;
			min-height: 33px !important;
			padding-top: 0;
			padding-bottom: 0;
		}
		.waiting {
			padding-bottom: 3px;
		}
		/* quiet names: only mine-or-theirs gets a faint tint, the rest is plain text */
		.choices button {
			flex: 0 1 140px;
			background: transparent !important;
			border-color: transparent !important;
			color: var(--text-weak) !important;
			font-weight: 500 !important;
			font-size: 0.85rem;
		}
		.choices button[aria-pressed='true'] {
			background: color-mix(in srgb, var(--brand) 22%, transparent) !important;
			color: var(--text) !important;
			font-weight: 700 !important;
		}
		/* two streaks glide left to right, speeding up, inside a faint track. Each one
		   leaves the track before it starts over, so the loop has no jump */
		.loader {
			display: block;
			position: absolute;
			left: 16px;
			right: 16px;
			bottom: calc(env(safe-area-inset-bottom) + 4px);
			height: 4px;
			overflow: hidden;
			border-radius: 4px;
			background: color-mix(in srgb, var(--brand) 22%, transparent);
		}
		.loader::before,
		.loader::after {
			content: '';
			position: absolute;
			inset: 0;
			transform: translateX(-100%);
			will-change: transform;
			animation: sweep 3.6s cubic-bezier(0.45, 0.05, 0.75, 0.6) infinite;
		}
		/* one line at a time */
		.loader::after {
			display: none;
		}
		/* the streak is the middle of a full-width layer, soft at both ends */
		@keyframes sweep {
			from {
				transform: translateX(-75%);
			}
			to {
				transform: translateX(75%);
			}
		}
		.loader::before,
		.loader::after {
			background: linear-gradient(
				90deg,
				transparent 25%,
				color-mix(in srgb, var(--brand), white 25%) 68%,
				transparent 75%
			);
		}
	}
</style>
