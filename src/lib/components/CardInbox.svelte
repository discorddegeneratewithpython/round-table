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
	let done = false;
	let timer: ReturnType<typeof setTimeout>;
	// how many of the speech's pieces sit above it
	let at = 0;
	let dragging = false;
	let list: HTMLOListElement;
	function put(card: Incoming, after: string | null) {
		drop();
		placing = '';
		out('add', { card, after });
		done = true;
		clearTimeout(timer);
		timer = setTimeout(() => (done = false), 3500);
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
	<p class="done" role="status">In your speech. It's in the Speech tab.</p>
{/if}

{#if inbox.length}
	<div class="inbox" class:open>
		{#if open && held}
			<div class="place" role="group" aria-label="Where it goes">
				<div class="hand">
					<strong>Drag {held.name}'s card to where you'll read it</strong>
					<small>Hold the highlighted card and slide it up or down. The rest of your speech stays put.</small>
				</div>
				<ol bind:this={list} aria-label="Your speech">
					{#each rows as b (b ? b.key : 'new')}
						{#if b}
							<li class={b.kind}>
								<span class="mark" aria-hidden="true">{b.kind === 'card' ? '↳' : '•'}</span>
								<span class="text">{label(b)}</span>
								{#if matches(held, b)}<small>their answer</small>{/if}
							</li>
						{:else}
							<li class="new" class:dragging>
								<button
									type="button"
									aria-label="Drag {held.name}'s card. Arrow keys move it."
									on:pointerdown={grab}
									on:keydown={arrows}
								>
									<span class="mark" aria-hidden="true">⠿</span>
									<span class="text">{held.doc?.tag ?? held.text.split('\n')[0]}</span>
								</button>
							</li>
						{/if}
					{/each}
				</ol>
				<p class="says" aria-live="polite">
					{#if above}You'll read it right after <b>{label(above)}</b>{:else}You'll read it first{/if}
				</p>
				<button type="button" class="here" on:click={confirm}>Put it here</button>
			</div>
		{:else if open}
			<ul>
				<li class="how">Add, then drag it into your speech. Your opponents never see these.</li>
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
	ol {
		list-style: none;
		margin: 0;
		padding: 6px 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		overflow-y: auto;
		min-height: 0;
		overscroll-behavior: contain;
		border-top: 1px solid var(--background-active);
	}
	.place li {
		flex: none;
		flex-direction: row;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		padding: 0 10px;
		border: 1px solid var(--background-active);
		border-radius: 8px;
		background: var(--background);
		font-size: 0.9rem;
		user-select: none;
		-webkit-user-select: none;
	}
	.place li.card {
		background: var(--background-indent);
		margin-left: 14px;
	}
	.place li.answer {
		font-weight: 700;
	}
	.text {
		flex: 1;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		text-align: left;
	}
	.mark {
		width: 1.1em;
		flex: none;
		text-align: center;
		color: var(--table-text);
	}
	/* theirs is the one thing that moves */
	.place li.new {
		padding: 0;
		margin-left: 14px;
		border: 2px solid var(--table-text);
		background: var(--background-active);
	}
	li.new button {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-height: 48px;
		padding: 0 9px;
		background: transparent;
		font-weight: 700;
		cursor: grab;
		touch-action: none;
		-webkit-touch-callout: none;
	}
	li.new.dragging {
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
		scale: 1.02;
	}
	.says {
		margin: 0;
		padding: 6px 2px 2px;
		font-size: 0.85rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		flex: none;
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
		margin-top: 4px;
		background: var(--table-text);
		color: var(--background);
		font-weight: 700;
		min-height: 44px;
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
