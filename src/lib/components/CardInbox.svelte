<script lang="ts">
	// A quiet note that a partner sent cards. Tapping it shows the speech with every
	// card already in a likely spot: drag or tap to change, then put them all in.
	import { cardBox, type Incoming } from '$lib/models/cards';
	import { createEventDispatcher, onDestroy, tick } from 'svelte';
	import { speechBlocks, type Block } from '$lib/models/speechDoc';

	const out = createEventDispatcher<{
		add: { card: Incoming; after: string | null };
		dismiss: Incoming;
	}>();
	let open = false;
	let done = '';
	let timer: ReturnType<typeof setTimeout>;
	// the speech top to bottom as ids: b:<block> for mine, c:<card> for theirs
	let order: string[] = [];
	// the card a tapped line moves
	let picked = '';
	let dragging = '';
	let list: HTMLOListElement;

	$: inbox = $cardBox.inbox;
	$: blocks = new Map($speechBlocks.map((b) => [b.key, b]));
	$: cards = new Map(inbox.map((c) => [c.cid, c]));
	$: if (!inbox.length) open = false;
	$: if (open) keep(blocks, cards);
	$: names = [...new Set(inbox.map((c) => c.name))].join(' and ');
	$: rows = order.map((id) => ({
		id,
		block: id[0] === 'b' ? blocks.get(id.slice(2)) : undefined,
		card: id[0] === 'c' ? cards.get(id.slice(2)) : undefined
	}));
	$: selected = order.includes(`c:${picked}`) ? picked : inbox[0]?.cid ?? '';
	$: above = order
		.slice(0, order.indexOf(`c:${selected}`))
		.reverse()
		.map((id) => (id[0] === 'b' ? label(blocks.get(id.slice(2))) : title(cards.get(id.slice(2)))))[0];

	const matches = (card: Incoming, b?: Block) =>
		!!card.under && b?.kind === 'answer' && b.text.endsWith(card.under);
	const label = (b?: Block) =>
		b ? (b.doc && !b.edited ? b.doc.tag : b.text.split('\n')[0]) || '(empty line)' : '';
	const title = (card?: Incoming) => card?.doc?.tag ?? card?.text.split('\n')[0] ?? '';

	/** Drop what's gone; a new card starts under the answer theirs was under, or at the end. */
	function keep(mine: Map<string, Block>, theirs: Map<string, Incoming>) {
		const next = order.filter((id) => (id[0] === 'b' ? mine : theirs).has(id.slice(2)));
		for (const key of mine.keys()) if (!next.includes(`b:${key}`)) next.push(`b:${key}`);
		for (const card of theirs.values()) {
			if (next.includes(`c:${card.cid}`)) continue;
			let at = next.findIndex((id) => id[0] === 'b' && matches(card, mine.get(id.slice(2))));
			if (at < 0) at = next.length;
			else {
				at++;
				while (next[at]?.[0] === 'c') at++;
			}
			next.splice(at, 0, `c:${card.cid}`);
		}
		if (next.join() !== order.join()) order = next;
	}
	async function show() {
		order = [];
		picked = '';
		keep(blocks, cards);
		open = true;
		await tick();
		list?.querySelector('li.new')?.scrollIntoView({ block: 'center' });
	}
	function confirm() {
		drop();
		// top down, so each card can go right under the one before it
		let after = '';
		let count = 0;
		let who = '';
		for (const { block, card } of rows) {
			if (block) after = block.key;
			else if (card) {
				out('add', { card, after });
				after = `r:${card.cid}`;
				who = card.name;
				count++;
			}
		}
		open = false;
		say(count === 1 ? `Done. ${who}'s card is in your speech.` : `Done. ${count} cards are in your speech.`);
	}
	function say(text: string) {
		done = text;
		clearTimeout(timer);
		timer = setTimeout(() => (done = ''), 3000);
	}
	/** Put a card so that `index` of the other rows are above it. */
	function move(cid: string, index: number) {
		const rest = order.filter((id) => id !== `c:${cid}`);
		rest.splice(Math.max(0, Math.min(rest.length, index)), 0, `c:${cid}`);
		if (rest.join() !== order.join()) order = rest;
	}
	async function under(id: string) {
		const cid = selected;
		move(cid, order.filter((o) => o !== `c:${cid}`).indexOf(id) + 1);
		await tick();
		list.querySelector(`[data-id="c:${cid}"]`)?.scrollIntoView({ block: 'nearest' });
	}
	async function arrows(event: KeyboardEvent, cid: string) {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		picked = cid;
		move(cid, order.indexOf(`c:${cid}`) + step);
		await tick();
		const row = list.querySelector<HTMLElement>(`[data-id="c:${cid}"] button`);
		row?.focus();
		row?.scrollIntoView({ block: 'nearest' });
	}

	// Pointer events, so a finger works like a mouse. The row stays under the finger
	// and the rest make room. Heard on the window: moving a row in the page would
	// drop a captured pointer.
	let y = 0;
	let hold = 0;
	let frame = 0;
	const row = () => list?.querySelector<HTMLElement>(`[data-id="c:${dragging}"]`);
	function grab(event: PointerEvent, cid: string) {
		if (dragging) return;
		event.preventDefault();
		const grip = event.currentTarget as HTMLElement;
		if (grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId);
		picked = dragging = cid;
		y = event.clientY;
		hold = y - grip.getBoundingClientRect().top;
		window.addEventListener('pointermove', drag);
		window.addEventListener('pointerup', drop);
		window.addEventListener('pointercancel', drop);
		roll();
	}
	function follow() {
		const node = row();
		if (!node || !dragging) return;
		const home = list.getBoundingClientRect().top + list.clientTop + node.offsetTop - list.scrollTop;
		node.style.transform = `translateY(${y - hold - home}px)`;
	}
	function drag(event: PointerEvent) {
		y = event.clientY;
		settle();
		follow();
	}
	function settle() {
		if (!list || !dragging) return;
		const others = Array.from(list.children).filter(
			(r) => (r as HTMLElement).dataset.id !== `c:${dragging}`
		) as HTMLElement[];
		const top = list.getBoundingClientRect().top + list.clientTop - list.scrollTop;
		const before = order.join();
		move(dragging, others.filter((r) => y > top + r.offsetTop + r.offsetHeight / 2).length);
		if (order.join() !== before) void tick().then(follow);
	}
	// held near an edge, the list keeps scrolling, faster the closer to it
	function roll() {
		if (!dragging || !list) return;
		const box = list.getBoundingClientRect();
		const near = Math.max(box.top + 70 - y, 0) || -Math.max(y - (box.bottom - 70), 0);
		if (near) {
			list.scrollTop -= Math.sign(near) * Math.min(26, 4 + Math.abs(near) / 3);
			settle();
			follow();
		}
		frame = requestAnimationFrame(roll);
	}
	function drop() {
		if (!dragging) return;
		const node = row();
		if (node) node.style.transform = '';
		dragging = '';
		cancelAnimationFrame(frame);
		window.removeEventListener('pointermove', drag);
		window.removeEventListener('pointerup', drop);
		window.removeEventListener('pointercancel', drop);
	}
	onDestroy(() => {
		drop();
		clearTimeout(timer);
	});
</script>

{#if done && !open}
	<p class="done" class:raised={inbox.length} role="status">{done}</p>
{/if}

{#if inbox.length}
	<div class="inbox" class:open>
		{#if open}
			<div class="place" role="group" aria-label="Where they go">
				<div class="hand">
					{#if inbox.length === 1}
						<strong>Where should {names}'s card go?</strong>
						<small>Drag it, or tap the line it should follow.</small>
					{:else}
						<strong>Where should these {inbox.length} cards go?</strong>
						<small>Drag each one. Or tap a card, then the line it should follow.</small>
					{/if}
				</div>
				<ol bind:this={list} aria-label="Your speech">
					{#each rows as r (r.id)}
						{#if r.block}
							<li class={r.block.kind} data-id={r.id}>
								<button type="button" class="row" on:click={() => under(r.id)}>
									<span class="text">{label(r.block)}</span>
									{#if inbox.some((c) => matches(c, r.block))}<small>{names} answered this one too</small>
									{:else if r.block.doc?.short}<small>{r.block.doc.short}</small>{/if}
								</button>
							</li>
						{:else if r.card}
							<li
								class="new"
								class:dragging={dragging === r.card.cid}
								class:picked={inbox.length > 1 && selected === r.card.cid}
								data-id={r.id}
							>
								<button
									type="button"
									class="card-in-hand"
									aria-label="Drag {r.card.name}'s card: {title(r.card)}. Arrow keys move it."
									on:pointerdown={(e) => r.card && grab(e, r.card.cid)}
									on:keydown={(e) => r.card && arrows(e, r.card.cid)}
									on:click={() => r.card && (picked = r.card.cid)}
								>
									<span class="grip" aria-hidden="true">⠿</span>
									<span class="words">
										<span class="who"
											>{[`${r.card.name}'s card`, r.card.doc?.short].filter(Boolean).join(' · ')}</span
										>
										<span class="text">{title(r.card)}</span>
									</span>
								</button>
								<button
									type="button"
									class="no"
									aria-label="No thanks: {title(r.card)}"
									on:click={() => r.card && out('dismiss', r.card)}>×</button
								>
							</li>
						{/if}
					{/each}
				</ol>
				<p class="says" aria-live="polite">
					{#if above}You'll say it right after <b>“{above}”</b>{:else}You'll open with it{/if}
				</p>
				<button type="button" class="here" on:click={confirm}
					>{inbox.length === 1 ? 'Put it here' : `Put all ${inbox.length} in`}</button
				>
			</div>
		{/if}
		<button
			type="button"
			class="note"
			aria-expanded={open}
			on:click={() => (open ? ((open = false), drop()) : show())}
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
		position: relative;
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
	/* theirs are the solid things on the screen */
	.place li.new {
		display: flex;
		align-items: stretch;
		margin-left: 14px;
		border-radius: 12px;
		background: var(--purple, #7340bf);
		color: #fff;
		box-shadow: 0 3px 12px rgba(0, 0, 0, 0.3);
	}
	li.new.picked {
		outline: 2px solid #fff;
		outline-offset: -2px;
	}
	button.no {
		flex: none;
		width: 44px;
		padding: 0;
		background: transparent;
		color: #fff;
		font-size: 1.3rem;
	}
	button.card-in-hand {
		flex: 1;
		min-width: 0;
		align-items: center;
		gap: 10px;
		min-height: 62px;
		background: transparent;
		color: #fff;
		cursor: grab;
		touch-action: none;
		-webkit-touch-callout: none;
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
	.place li.new.dragging {
		position: relative;
		z-index: 2;
		box-shadow: 0 12px 28px rgba(0, 0, 0, 0.6);
		will-change: transform;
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
