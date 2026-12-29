<script lang="ts">
	// The sender says where each card goes: their partner's speech as a list, with
	// the cards already in likely spots. Drag or tap to change, then send.
	import { placingCards, sendCards, theirSpeech, type Line, type Outgoing, type Placing } from '$lib/models/cards';
	import { onDestroy, tick } from 'svelte';

	let box: HTMLDialogElement;
	let list: HTMLOListElement;
	let job: Placing | null = null;
	// undefined while asking, null when their phone hasn't shared it
	let lines: Line[] | null | undefined;
	// their speech top to bottom as ids: l:<line>, with mine as c:<number> among them
	let order: string[] = [];
	let picked = '';
	let dragging = '';
	let sending = false;
	let note = '';
	let done = '';
	let timer: ReturnType<typeof setTimeout>;

	$: if ($placingCards !== job) void start($placingCards);
	$: left = order.filter((id) => id[0] === 'c');
	$: selected = order.includes(`c:${picked}`) ? picked : left[0]?.slice(2) ?? '';
	$: rows = order.map((id) => ({
		id,
		line: id[0] === 'l' ? lines?.find((l) => `l:${l.id}` === id) : undefined,
		n: id[0] === 'c' ? id.slice(2) : undefined,
		card: id[0] === 'c' ? job?.cards[Number(id.slice(2))] : undefined
	}));
	$: above = order
		.slice(0, order.indexOf(`c:${selected}`))
		.reverse()
		.map((id) =>
			id[0] === 'c'
				? title(job?.cards[Number(id.slice(2))])
				: lines?.find((l) => `l:${l.id}` === id)?.label
		)[0];

	const title = (card?: Outgoing) => card?.doc?.tag ?? card?.text.split('\n')[0] ?? '';
	const answers = (card: Outgoing, line: Line) =>
		!!card.under && line.kind === 'answer' && line.label.includes(card.under.slice(0, 60));

	async function start(next: Placing | null) {
		job = next;
		if (!next) return;
		lines = undefined;
		order = [];
		picked = note = done = '';
		sending = false;
		await tick();
		if (!box.open) box.showModal();
		const got = await theirSpeech(next.to).catch(() => null);
		if (job !== next) return;
		lines = got;
		const all = (got ?? []).map((l) => `l:${l.id}`);
		// each starts under the answer mine was under, or at the end
		next.cards.forEach((card, n) => {
			let at = all.findIndex((id) => (got ?? []).some((l) => `l:${l.id}` === id && answers(card, l)));
			if (at < 0) at = all.length;
			else {
				at++;
				while (all[at]?.[0] === 'c') at++;
			}
			all.splice(at, 0, `c:${n}`);
		});
		order = all;
		await tick();
		list?.querySelector('li.new')?.scrollIntoView({ block: 'center' });
	}
	function close() {
		drop();
		box.close();
		const was = job;
		placingCards.set(null);
		was?.close();
	}
	async function send() {
		const now = job;
		if (!now || sending) return;
		drop();
		sending = true;
		note = '';
		const batch = crypto.randomUUID();
		const out: Outgoing[] = [];
		let line: Line | undefined;
		for (const row of rows) {
			if (row.line) line = row.line;
			else if (row.card)
				out.push({
					...row.card,
					after: lines ? line?.id ?? '' : null,
					afterLabel: line?.label ?? '',
					batch,
					n: out.length
				});
		}
		try {
			await sendCards(now.to, now.from, out);
			done = `Sent. ${now.who} just has to accept.`;
			clearTimeout(timer);
			timer = setTimeout(() => (done = ''), 3000);
			close();
		} catch (e) {
			note = (e as Error).message;
		}
		sending = false;
	}
	/** Put a card so that `index` of the other rows are above it. */
	function move(card: string, index: number) {
		const rest = order.filter((id) => id !== `c:${card}`);
		rest.splice(Math.max(0, Math.min(rest.length, index)), 0, `c:${card}`);
		if (rest.join() !== order.join()) order = rest;
	}
	async function under(id: string) {
		const card = selected;
		move(card, order.filter((o) => o !== `c:${card}`).indexOf(id) + 1);
		await tick();
		list.querySelector(`[data-id="c:${card}"]`)?.scrollIntoView({ block: 'nearest' });
	}
	async function arrows(event: KeyboardEvent, card: string) {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		picked = card;
		move(card, order.indexOf(`c:${card}`) + step);
		await tick();
		const row = list.querySelector<HTMLElement>(`[data-id="c:${card}"] button`);
		row?.focus();
		row?.scrollIntoView({ block: 'nearest' });
	}
	function leave(card: string) {
		order = order.filter((id) => id !== `c:${card}`);
		if (!order.some((id) => id[0] === 'c')) close();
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

<dialog bind:this={box} aria-label="Where it goes in their speech" on:cancel|preventDefault={close}>
	{#if job}
		<div class="place">
			<div class="hand">
				<strong
					>Where should {job.who} say {left.length > 1 ? `these ${left.length}` : 'it'}?</strong
				>
				<small>
					{#if lines === undefined}Getting {job.who}'s speech…
					{:else if lines === null}{job.who}'s speech hasn't reached us (a reload on their phone
						fixes that). It'll go at the end.
					{:else if !lines.length}{job.who}'s speech is empty, so this opens it.
					{:else if left.length > 1}Drag each one. Or tap a card, then the line it should follow.
					{:else}Drag it, or tap the line it should follow.{/if}
				</small>
			</div>
			<ol bind:this={list} aria-label="{job.who}'s speech">
				{#each rows as r (r.id)}
					{#if r.line}
						<li class={r.line.kind} data-id={r.id}>
							<button type="button" class="row" on:click={() => under(r.id)}>
								<span class="text">{r.line.label}</span>
								{#if job.cards.some((c) => r.line && answers(c, r.line))}<small>you have something for this</small
									>{/if}
							</button>
						</li>
					{:else if r.card && r.n !== undefined}
						<li
							class="new"
							class:dragging={dragging === r.n}
							class:picked={left.length > 1 && selected === r.n}
							data-id={r.id}
						>
							<button
								type="button"
								class="card-in-hand"
								aria-label="Drag your card: {title(r.card)}. Arrow keys move it."
								on:pointerdown={(e) => r.n !== undefined && grab(e, r.n)}
								on:keydown={(e) => r.n !== undefined && arrows(e, r.n)}
								on:click={() => r.n !== undefined && (picked = r.n)}
							>
								<span class="grip" aria-hidden="true">⠿</span>
								<span class="words">
									<span class="who"
										>{['your card', r.card.doc?.short].filter(Boolean).join(' · ')}</span
									>
									<span class="text">{title(r.card)}</span>
								</span>
							</button>
							{#if left.length > 1}<button
									type="button"
									class="no"
									aria-label="Leave out: {title(r.card)}"
									on:click={() => r.n !== undefined && leave(r.n)}>×</button
								>{/if}
						</li>
					{/if}
				{/each}
			</ol>
			<p class="says" role="status">
				{#if note}{note}{:else if !lines?.length}&nbsp;{:else if above}{job.who} says it right after
					<b>“{above}”</b>{:else}{job.who} opens with it{/if}
			</p>
			<button type="button" class="here" disabled={lines === undefined || sending} on:click={send}
				>{sending
					? 'Sending…'
					: left.length > 1
					? `Send ${left.length} to ${job.who}`
					: `Send to ${job.who}`}</button
			>
			<button type="button" class="note" on:click={close}>Not now</button>
		</div>
	{/if}
</dialog>
{#if done}<p class="done" role="status">{done}</p>{/if}

<style>
	dialog {
		position: fixed;
		inset: auto auto calc(14px + env(safe-area-inset-bottom)) 50%;
		transform: translateX(-50%);
		width: min(30rem, calc(100vw - 24px));
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 18px;
		background: var(--background-indent);
		color: var(--text);
		box-shadow: 0 4px 30px rgba(0, 0, 0, 0.45);
	}
	dialog::backdrop {
		background: rgba(0, 0, 0, 0.5);
	}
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
		max-height: min(88vh, 88dvh);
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
