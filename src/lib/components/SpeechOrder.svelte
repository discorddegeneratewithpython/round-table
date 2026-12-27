<script lang="ts">
	import { move, type Item } from '$lib/models/speechOrder';
	import { createEventDispatcher, tick } from 'svelte';

	export let items: Item[];
	const out = createEventDispatcher<{ remove: Item }>();
	// A whole block file can be ticked, so the boxes are put on screen in batches.
	let limit = 60;
	let dragging = '';
	let list: HTMLOListElement;

	const name = (item: Item) =>
		item.kind === 'answer' ? 'Answer' : item.kind === 'card' ? 'Card' : 'Your line';

	function fit(node: HTMLTextAreaElement, _text: string) {
		const size = () => {
			node.style.height = 'auto';
			node.style.height = `${node.scrollHeight + 2}px`;
		};
		void tick().then(size);
		let width = 0;
		const watch = new ResizeObserver(() => {
			if (node.clientWidth !== width) {
				width = node.clientWidth;
				size();
			}
		});
		watch.observe(node);
		return { update: () => void tick().then(size), destroy: () => watch.disconnect() };
	}
	// Pointer events, so dragging works with a finger as well as a mouse. They are
	// heard on the window: moving a row in the page would drop a captured pointer.
	function grab(event: PointerEvent, key: string) {
		dragging = key;
		event.preventDefault();
		const grip = event.currentTarget as HTMLElement;
		if (grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId);
		const stop = () => {
			dragging = '';
			window.removeEventListener('pointermove', drag);
			window.removeEventListener('pointerup', stop);
			window.removeEventListener('pointercancel', stop);
		};
		window.addEventListener('pointermove', drag);
		window.addEventListener('pointerup', stop);
		window.addEventListener('pointercancel', stop);
	}
	function drag(event: PointerEvent) {
		if (!dragging) return;
		const rows = Array.from(list.children) as HTMLElement[];
		const from = items.findIndex((i) => i.key === dragging);
		let to = from;
		// swap once the pointer passes the middle of a neighbour
		const middle = (r: HTMLElement) =>
			r.getBoundingClientRect().top + Math.min(r.offsetHeight / 2, 40);
		while (to > 0 && event.clientY < middle(rows[to - 1])) to--;
		if (to === from) while (to < rows.length - 1 && event.clientY > middle(rows[to + 1])) to++;
		if (to !== from) items = move(items, from, to);
		const scroller = list.closest('dialog');
		if (scroller) {
			const box = scroller.getBoundingClientRect();
			if (event.clientY < box.top + 60) scroller.scrollTop -= 14;
			else if (event.clientY > box.bottom - 60) scroller.scrollTop += 14;
		}
	}
	function key(event: KeyboardEvent, i: number) {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		items = move(items, i, i + step);
		const target = event.currentTarget as HTMLElement;
		void tick().then(() => target.focus());
	}
</script>

<ol bind:this={list} aria-label="Speech order">
	{#each items.slice(0, limit) as item, i (item.key)}
		<li class={item.kind} class:dragging={dragging === item.key}>
			<div class="bar">
				<button
					type="button"
					class="grip"
					aria-label="Drag {name(item)} {i + 1}"
					on:pointerdown={(e) => grab(e, item.key)}
					on:keydown={(e) => key(e, i)}>⠿</button
				>
				<span class="mark" aria-hidden="true">{item.kind === 'card' ? '↳' : '•'}</span>
				<strong>{name(item)}</strong>
				<span class="space" />
				<button
					type="button"
					aria-label="Move {name(item)} {i + 1} up"
					disabled={i === 0}
					on:click={() => (items = move(items, i, i - 1))}>↑</button
				>
				<button
					type="button"
					aria-label="Move {name(item)} {i + 1} down"
					disabled={i === items.length - 1}
					on:click={() => (items = move(items, i, i + 1))}>↓</button
				>
				<button
					type="button"
					aria-label="Remove {name(item)} {i + 1}"
					on:click={() => out('remove', item)}>×</button
				>
			</div>
			<textarea
				aria-label="{name(item)} {i + 1} text"
				rows="1"
				bind:value={item.text}
				use:fit={item.text}
			/>
		</li>
	{/each}
</ol>
{#if items.length > limit}
	<button type="button" class="more" on:click={() => (limit += 100)}
		>Show more ({(items.length - limit).toLocaleString()} left). They're all in the draft.</button
	>
{/if}

<style>
	.more {
		width: 100%;
		border: 1px solid var(--background-active);
	}
	ol {
		list-style: none;
		margin: 6px 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	li {
		border: 1px solid var(--background-active);
		border-radius: 8px;
		padding: 2px 6px 6px;
		background: var(--background);
	}
	li.card {
		background: var(--background-indent);
	}
	.mark {
		display: inline-block;
		width: 1.2em;
		text-align: center;
		font-size: 1.1rem;
		line-height: 1;
		color: var(--table-text);
	}
	li.dragging {
		border-color: var(--table-text);
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 2px;
		font-size: 0.8rem;
	}
	.space {
		flex: 1;
	}
	button {
		border: 0;
		background: transparent;
		color: var(--text);
		min-width: 32px;
		min-height: 32px;
		border-radius: 6px;
		cursor: pointer;
	}
	button:hover:not(:disabled) {
		background: var(--background-active);
	}
	button:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.grip {
		cursor: grab;
		touch-action: none;
		font-size: 1.1rem;
	}
	textarea {
		display: block;
		box-sizing: border-box;
		width: 100%;
		resize: none;
		overflow: hidden;
		border: 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		line-height: 1.45;
		padding: 2px 4px;
	}
	textarea:focus {
		outline: 2px solid var(--table-text);
		border-radius: 4px;
	}
</style>
