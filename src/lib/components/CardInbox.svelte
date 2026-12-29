<script lang="ts">
	// A quiet note that a partner sent cards. Nothing opens until it is tapped.
	import { cardBox, type Incoming } from '$lib/models/cards';
	import { createEventDispatcher } from 'svelte';

	const out = createEventDispatcher<{ add: Incoming; dismiss: Incoming }>();
	let open = false;
	$: inbox = $cardBox.inbox;
	$: if (!inbox.length) open = false;
	$: names = [...new Set(inbox.map((c) => c.name))].join(' and ');
</script>

{#if inbox.length}
	<div class="inbox" class:open>
		{#if open}
			<ul>
				{#each inbox as card (card.cid)}
					<li>
						<strong>{card.doc?.tag ?? card.text.split('\n')[0]}</strong>
						<small>{[card.doc?.short, `from ${card.name}`].filter(Boolean).join(' · ')}</small>
						<div>
							<button type="button" class="add" on:click={() => out('add', card)}>Add</button>
							<button type="button" on:click={() => out('dismiss', card)}>Dismiss</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		<button type="button" class="note" aria-expanded={open} on:click={() => (open = !open)}
			>{open
				? 'Later'
				: `${names} sent you ${inbox.length === 1 ? 'a card' : `${inbox.length} cards`}`}</button
		>
	</div>
{/if}

<style>
	.inbox {
		position: fixed;
		z-index: 70;
		left: 50%;
		bottom: calc(14px + env(safe-area-inset-bottom));
		transform: translateX(-50%);
		width: max-content;
		max-width: calc(100vw - 24px);
		display: flex;
		flex-direction: column;
		align-items: center;
		background: var(--background-indent);
		color: var(--text);
		border-radius: 18px;
		box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
	}
	.inbox.open {
		width: min(30rem, calc(100vw - 24px));
		align-items: stretch;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 6px 16px 0;
		max-height: 45vh;
		overflow-y: auto;
	}
	li {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 10px 0;
		border-bottom: 1px solid var(--background-active);
	}
	li div {
		display: flex;
		gap: 8px;
		margin-top: 4px;
	}
	small {
		opacity: 0.7;
	}
	button {
		border: 0;
		border-radius: 10px;
		background: var(--background-active);
		color: var(--text);
		font: inherit;
		min-height: 36px;
		padding: 0 16px;
		cursor: pointer;
	}
	.add {
		font-weight: 700;
	}
	.note {
		background: transparent;
		border-radius: 18px;
		font-weight: 600;
		min-height: 42px;
	}
</style>
