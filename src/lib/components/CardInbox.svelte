<script lang="ts">
	// A quiet note that a partner sent cards. They already chose where each one goes,
	// so all that's left is yes or no.
	import { cardBox, lineId, lineLabel, type Incoming } from '$lib/models/cards';
	import { createEventDispatcher, onDestroy } from 'svelte';
	import { speechBlocks } from '$lib/models/speechDoc';

	const out = createEventDispatcher<{
		add: Incoming;
		dismiss: Incoming;
	}>();
	let open = false;
	let done = '';
	let timer: ReturnType<typeof setTimeout>;
	$: inbox = $cardBox.inbox;
	$: if (!inbox.length) open = false;
	$: names = [...new Set(inbox.map((c) => c.name))].join(' and ');
	$: lines = $speechBlocks.map((b) => ({ id: lineId(b.key), label: lineLabel(b) }));

	const title = (card: Incoming) => card.doc?.tag ?? card.text.split('\n')[0];
	/** Where the sender put it, read against my speech as it is now. */
	function where(card: Incoming, mine: typeof lines) {
		if (card.after === '') return 'Goes first';
		const line =
			mine.find((l) => l.id === card.after) ?? mine.find((l) => l.label === card.afterLabel);
		if (line && card.after) return `Goes after “${line.label}”`;
		return card.after ? 'That spot changed, so it goes at the end' : 'Goes at the end';
	}
	function add(cards: Incoming[]) {
		const who = cards[0]?.name;
		const count = cards.length;
		for (const card of [...cards].sort((a, b) => (a.n ?? 0) - (b.n ?? 0))) out('add', card);
		say(count === 1 ? `Done. ${who}'s card is in your speech.` : `Done. ${count} cards are in your speech.`);
	}
	function say(text: string) {
		done = text;
		clearTimeout(timer);
		timer = setTimeout(() => (done = ''), 3000);
	}
	onDestroy(() => clearTimeout(timer));
</script>

{#if done && !open}
	<p class="done" class:raised={inbox.length} role="status">{done}</p>
{/if}

{#if inbox.length}
	<div class="inbox" class:open>
		{#if open}
			<ul>
				{#each inbox as card (card.cid)}
					<li>
						<strong>{title(card)}</strong>
						<small>{[card.doc?.short, `from ${card.name}`].filter(Boolean).join(' · ')}</small>
						<small class="where">{where(card, lines)}</small>
						<div>
							<button type="button" class="add" on:click={() => add([card])}>Add</button>
							<button type="button" on:click={() => out('dismiss', card)}>No thanks</button>
						</div>
					</li>
				{/each}
			</ul>
			{#if inbox.length > 1}<button type="button" class="here" on:click={() => add(inbox)}
					>Add all {inbox.length}</button
				>{/if}
		{/if}
		<button
			type="button"
			class="note"
			aria-expanded={open}
			on:click={() => (open = !open)}
			>{open
				? 'Decide later'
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
	small {
		opacity: 0.7;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 6px 16px 0;
		max-height: 55vh;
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
	.where {
		opacity: 1;
		color: var(--table-text);
		font-weight: 600;
	}
	.done {
		position: fixed;
		z-index: 70;
		left: 50%;
		bottom: calc(14px + env(safe-area-inset-bottom));
		transform: translateX(-50%);
		width: max-content;
		max-width: calc(100vw - 24px);
		box-sizing: border-box;
		margin: 0;
		padding: 11px 18px;
		border-radius: 18px;
		background: var(--background-indent);
		color: var(--text);
		font-weight: 600;
		font-size: 0.9rem;
		box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
		pointer-events: none;
	}
	.done.raised {
		bottom: calc(70px + env(safe-area-inset-bottom));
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
	.here {
		margin: 10px 14px 0;
		background: var(--purple, #7340bf);
		color: #fff;
		font-weight: 700;
		min-height: 48px;
		border-radius: 14px;
	}
</style>
