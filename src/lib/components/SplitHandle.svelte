<script lang="ts">
	// phones: drag the little bar between the flow and the notes to share the screen differently
	import { onMount } from 'svelte';

	const KEY = 'notes-height';
	let bar: HTMLDivElement;
	let start: { y: number; height: number } | null = null;

	const notes = () => bar.parentElement?.querySelector<HTMLElement>(':scope > .side-doc');
	function set(height: number) {
		const most = Math.max(96, window.innerHeight - 360);
		const next = Math.round(Math.min(most, Math.max(96, height)));
		document.documentElement.style.setProperty('--notes-height', `${next}px`);
	}
	function save() {
		const height = notes()?.offsetHeight;
		if (height) localStorage.setItem(KEY, String(height));
	}
	function down(event: PointerEvent) {
		const height = notes()?.offsetHeight;
		if (!height) return;
		event.preventDefault();
		bar.setPointerCapture(event.pointerId);
		start = { y: event.clientY, height };
	}
	function move(event: PointerEvent) {
		if (start) set(start.height + start.y - event.clientY);
	}
	function up() {
		if (!start) return;
		start = null;
		save();
	}
	function key(event: KeyboardEvent) {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		event.stopPropagation();
		set((notes()?.offsetHeight ?? 0) + (event.key === 'ArrowUp' ? 24 : -24));
		save();
	}
	onMount(() => {
		const saved = Number(localStorage.getItem(KEY));
		if (saved) set(saved);
	});
</script>

<!-- svelte-ignore a11y-no-noninteractive-tabindex a11y-no-noninteractive-element-interactions -->
<div
	class="split"
	role="separator"
	aria-orientation="horizontal"
	aria-label="Resize flow and notes"
	tabindex="0"
	bind:this={bar}
	on:pointerdown={down}
	on:pointermove={move}
	on:pointerup={up}
	on:pointercancel={up}
	on:keydown={key}
></div>

<style>
	.split {
		display: none;
	}
	@media (max-width: 700px) {
		.split {
			display: block;
			grid-area: side-doc;
			align-self: start;
			justify-self: center;
			position: relative;
			z-index: 5;
			width: 120px;
			height: 24px;
			margin-top: -15px;
			touch-action: none;
			cursor: row-resize;
			user-select: none;
			-webkit-user-select: none;
			-webkit-touch-callout: none;
		}
		.split::after {
			content: '';
			position: absolute;
			left: 36px;
			top: 10px;
			width: 48px;
			height: 5px;
			border-radius: 99px;
			background: var(--text-weak);
			opacity: 0.7;
		}
		.split:active::after {
			background: var(--accent-text, #b794f4);
			opacity: 1;
		}
	}
</style>
