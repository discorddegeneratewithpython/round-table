<script lang="ts">
	// A quiet note that a partner sent cards. Nothing opens until it is tapped.
	import { cardBox, type Incoming } from '$lib/models/cards';
	import { createEventDispatcher, onDestroy, tick } from 'svelte';
	import { speechBlocks, type Block } from '$lib/models/speechDoc';

	const out = createEventDispatcher<{
		add: { card: Incoming; after: string | null };
		dismiss: Incoming;
	}>();
	// the card waiting for me to drag it into the speech
	let placing = '';
	let done = '';
	let timer: ReturnType<typeof setTimeout>;
	// how many of the speech's pieces sit above it
	let at = 0;
	let dragging = false;
	let list: HTMLOListElement;
	function put(card: Incoming, after: string | null) {
		drop();
		placing = '';
		out('add', { card, after });
		done = `Done. ${card.name}'s card is in your speech.`;
		clearTimeout(timer);
		timer = setTimeout(() => (done = ''), 3500);
	}
	async function add(card: Incoming) {
		if (!$speechBlocks.length) return put(card, null);
		// it starts under the answer theirs was under, or at the end
		const same = $speechBlocks.findIndex((b) => matches(card, b));
		at = same < 0 ? $speechBlocks.length : same + 1;
		placing = card.cid;
		await tick();
		list?.querySelector('.new')?.scrollIntoView({ block: 'center' });
	}
	const confirm = () => held && put(held, at ? $speechBlocks[at - 1].key : '');
	const label = (b: Block) => (b.doc && !b.edited ? b.doc.tag : b.text.split('\n')[0]) || '(empty line)';

	// Pointer events, so a finger works like a mouse. Heard on the window: moving the
	// row in the page would drop a captured pointer.
	let y = 0;
	let frame = 0;
	function grab(event: PointerEvent) {
		event.preventDefault();
		const grip = event.currentTarget as HTMLElement;
		if (grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId);
		dragging = true;
		y = event.clientY;
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', drop);
		window.addEventListener('pointercancel', drop);
		roll();
	}
	function move(event: PointerEvent) {
		y = event.clientY;
		settle();
	}
	function settle() {
		if (!list) return;
		const rows = Array.from(list.querySelectorAll('li:not(.new)'));
		at = rows.filter((r) => {
			const box = r.getBoundingClientRect();
			return y > box.top + box.height / 2;
		}).length;
	}
	// held near an edge, the list keeps scrolling
	function roll() {
		if (!dragging || !list) return;
		const box = list.getBoundingClientRect();
		const step = y < box.top + 56 ? -9 : y > box.bottom - 56 ? 9 : 0;
		if (step) {
			list.scrollTop += step;
			settle();
		}
		frame = requestAnimationFrame(roll);
	}
	function drop() {
		if (!dragging) return;
		dragging = false;
		cancelAnimationFrame(frame);
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', drop);
		window.removeEventListener('pointercancel', drop);
	}
	onDestroy(() => {
		drop();
		clearTimeout(timer);
	});
	async function under(b: Block) {
		at = $speechBlocks.findIndex((o) => o.key === b.key) + 1;
		await tick();
		list.querySelector('.new')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}
	const title = (card: Incoming) => card.doc?.tag ?? card.text.split('\n')[0];
	async function arrows(event: KeyboardEvent) {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		at = Math.max(0, Math.min($speechBlocks.length, at + step));
		await tick();
		const row = list.querySelector<HTMLElement>('.new button');
		row?.focus();
		row?.scrollIntoView({ block: 'nearest' });
	}
	// said under the list, so letting go is never a guess
	$: above = at ? $speechBlocks[at - 1] : null;
	$: rows = [
		...$speechBlocks.slice(0, at),
		null,
		...$speechBlocks.slice(at)
	] as (Block | null)[];
	let open = false;
	$: inbox = $cardBox.inbox;
	$: if (!inbox.length) open = false;
	$: if (!open || !inbox.some((c) => c.cid === placing)) placing = '';
	$: held = inbox.find((c) => c.cid === placing);
	const matches = (card: Incoming, b: Block) =>
		!!card.under && b.kind === 'answer' && b.text.endsWith(card.under);
	$: names = [...new Set(inbox.map((c) => c.name))].join(' and ');
</script>

{#if done && !inbox.length}
	<p class="done" role="status">{done}</p>
{/if}

{#if inbox.length}
	<div class="inbox" class:open>
		{#if open && held}
			<div class="place" role="group" aria-label="Where it goes">
				<div class="hand">
					<strong>Where should {held.name}'s card go?</strong>
					<small>Drag it there, or just tap the line you want it to follow.</small>
				</div>
				<ol bind:this={list} aria-label="Your speech">
					{#each rows as b (b ? b.key : 'new')}
						{#if b}
							<li class={b.kind}>
								<button type="button" class="row" on:click={() => b && under(b)}>
									<span class="text">{label(b)}</span>
									{#if matches(held, b)}<small>{held.name} answered this one too</small>
									{:else if b.doc?.short}<small>{b.doc.short}</small>{/if}
								</button>
							</li>
						{:else}
							<li class="new" class:dragging>
								<button
									type="button"
									class="card-in-hand"
									aria-label="Drag {held.name}'s card. Arrow keys move it."
									on:pointerdown={grab}
									on:keydown={arrows}
								>
									<span class="words">
										<span class="who">{held.name}'s card</span>
										<span class="text">{title(held)}</span>
									</span>
									<span class="grip" aria-hidden="true">⠿</span>
								</button>
							</li>
						{/if}
					{/each}
				</ol>
				<p class="says" aria-live="polite">
					{#if above}You'll say it right after <b>“{label(above)}”</b>{:else}You'll open with it{/if}
				</p>
				<button type="button" class="here" on:click={confirm}>Put it here</button>
			</div>
		{:else if open}
			<ul>
				<li class="how">You choose where it goes. Only your team can see this.</li>
				{#each inbox as card (card.cid)}
					<li>
						<strong>{card.doc?.tag ?? card.text.split('\n')[0]}</strong>
						<small>{[card.doc?.short, `from ${card.name}`].filter(Boolean).join(' · ')}</small>
						<div>
							<button type="button" class="add" on:click={() => add(card)}>Add to my speech</button>
							<button type="button" on:click={() => out('dismiss', card)}>No thanks</button>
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
				? 'Not yet, go back'
				: open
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
		max-height: min(80vh, 80dvh);
		padding: 16px 14px 0;
	}
	.hand {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 0 4px 10px;
	}
	.hand strong {
		font-size: 1.15rem;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 8px 4px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		overflow-y: auto;
		overflow-x: hidden;
		min-height: 0;
		overscroll-behavior: contain;
		border-top: 1px solid var(--background-active);
		border-bottom: 1px solid var(--background-active);
	}
	.place li {
		display: block;
		flex: none;
		padding: 0;
		border: 0;
		user-select: none;
		-webkit-user-select: none;
	}
	li.card,
	li.line {
		margin-left: 14px;
	}
	button.row,
	button.card-in-hand {
		display: flex;
		width: 100%;
		text-align: left;
		border-radius: 12px;
		padding: 9px 12px;
		line-height: 1.35;
	}
	button.row {
		flex-direction: column;
		justify-content: center;
		gap: 1px;
		min-height: 46px;
		background: var(--background);
		font-size: 0.9rem;
	}
	li.answer button.row {
		font-weight: 700;
	}
	.row small {
		font-size: 0.75rem;
		font-weight: 400;
	}
	/* two lines, so a tag can actually be recognised */
	.text {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}
	/* theirs is the one solid thing on the screen */
	li.new {
		margin-left: 14px;
	}
	button.card-in-hand {
		align-items: center;
		gap: 10px;
		min-height: 62px;
		background: var(--purple, #7340bf);
		color: #fff;
		cursor: grab;
		touch-action: none;
		-webkit-touch-callout: none;
		box-shadow: 0 3px 12px rgba(0, 0, 0, 0.3);
	}
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.who {
		font-size: 0.75rem;
		opacity: 0.85;
	}
	.words .text {
		font-weight: 700;
	}
	.grip {
		font-size: 1.5rem;
		flex: none;
	}
	li.new.dragging button {
		cursor: grabbing;
		box-shadow: 0 10px 26px rgba(0, 0, 0, 0.55);
		scale: 1.025;
	}
	.says {
		margin: 0;
		padding: 10px 4px 2px;
		font-size: 0.9rem;
		line-height: 1.4;
		flex: none;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}
	li.how {
		font-size: 0.85rem;
		opacity: 0.75;
		padding: 8px 0 6px;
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
	/* a small tug when the list opens: this one moves */
	li.new {
		animation: tug 1s ease-in-out 0.35s;
	}
	@keyframes tug {
		25% {
			translate: 0 -7px;
		}
		55% {
			translate: 0 5px;
		}
		80% {
			translate: 0 -2px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		li.new {
			animation: none;
		}
	}
	.here {
		flex: none;
		margin-top: 8px;
		background: var(--purple, #7340bf);
		color: #fff;
		font-weight: 700;
		font-size: 1rem;
		min-height: 50px;
		border-radius: 14px;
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
