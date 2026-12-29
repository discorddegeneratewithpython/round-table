<script lang="ts">
	// A quiet note that a partner sent cards. Nothing opens until it is tapped.
	import { cardBox, type Incoming } from '$lib/models/cards';
	import { createEventDispatcher } from 'svelte';
	import { speechBlocks, type Block } from '$lib/models/speechDoc';

	const out = createEventDispatcher<{
		add: { card: Incoming; after: string | null };
		dismiss: Incoming;
	}>();
	// the card waiting for me to pick its spot
	let placing = '';
	// '' is the top of the speech, null the end
	function put(card: Incoming, after: string | null) {
		placing = '';
		out('add', { card, after });
	}
	function add(card: Incoming) {
		if ($speechBlocks.length) placing = card.cid;
		else put(card, null);
	}
	const label = (b: Block) => (b.doc && !b.edited ? b.doc.tag : b.text.split('\n')[0]) || '(empty line)';
	let open = false;
	$: inbox = $cardBox.inbox;
	$: if (!inbox.length) open = false;
	$: if (!open || !inbox.some((c) => c.cid === placing)) placing = '';
	$: held = inbox.find((c) => c.cid === placing);
	const matches = (card: Incoming, b: Block) =>
		!!card.under && b.kind === 'answer' && b.text.endsWith(card.under);
	$: names = [...new Set(inbox.map((c) => c.name))].join(' and ');
</script>

{#if inbox.length}
	<div class="inbox" class:open>
		{#if open && held}
			<div class="place" role="group" aria-label="Where it goes">
				<div class="hand">
					<small>Placing {held.name}'s card</small>
					<strong>{held.doc?.tag ?? held.text.split('\n')[0]}</strong>
				</div>
				<div class="speech">
					<button type="button" class="gap" aria-label="Put it at the top" on:click={() => held && put(held, '')}
						><span>here</span></button
					>
					{#each $speechBlocks as b (b.key)}
						<p class={b.kind}>{label(b)}</p>
						<button
							type="button"
							class="gap"
							class:theirs={matches(held, b)}
							aria-label="Put it under {label(b)}"
							on:click={() => held && put(held, b.key)}
							><span>{matches(held, b) ? 'here, same answer as theirs' : 'here'}</span></button
						>
					{/each}
				</div>
			</div>
		{:else if open}
			<ul>
				{#each inbox as card (card.cid)}
					<li>
						<strong>{card.doc?.tag ?? card.text.split('\n')[0]}</strong>
						<small>{[card.doc?.short, `from ${card.name}`].filter(Boolean).join(' · ')}</small>
						<div>
							<button type="button" class="add" on:click={() => add(card)}>Add</button>
							<button type="button" on:click={() => out('dismiss', card)}>Dismiss</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		<button
			type="button"
			class="note"
			aria-expanded={open}
			on:click={() => (held ? (placing = '') : (open = !open))}
			>{held
				? 'Back'
				: open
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
		max-height: 60vh;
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
	.place {
		display: flex;
		flex-direction: column;
		max-height: 70vh;
		padding: 12px 16px 0;
	}
	.hand {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-bottom: 6px;
	}
	.speech {
		overflow-y: auto;
		border-top: 1px solid var(--background-active);
		padding: 4px 0;
	}
	.speech p {
		margin: 0;
		padding: 2px 4px;
		font-size: 0.9rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		opacity: 0.75;
	}
	.speech p.answer {
		font-weight: 700;
	}
	.speech p.card {
		padding-left: 18px;
	}
	/* the space between two blocks is the thing to tap */
	button.gap {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 34px;
		padding: 0 4px;
		background: none;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--table-text);
	}
	.gap::before,
	.gap::after {
		content: '';
		flex: 1;
		border-top: 1px dashed currentColor;
		opacity: 0.45;
	}
	.gap:hover::before,
	.gap:hover::after,
	.gap:focus-visible::before,
	.gap:focus-visible::after,
	.gap.theirs::before,
	.gap.theirs::after {
		border-top: 2px solid currentColor;
		opacity: 1;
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
