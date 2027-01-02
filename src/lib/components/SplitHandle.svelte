<script lang="ts">
	// drag the little bar between the flow and the notes: up and down on a phone, sideways on a computer
	import { settings } from '$lib/models/settings';
	import { onMount } from 'svelte';

	const KEY = 'notes-height';
	let bar: HTMLDivElement;
	let start: { y: number; height: number } | null = null;
	let from: { x: number; width: number } | null = null;
	let sideways = false;
	const WIDE = '(min-width: 701px) and (min-height: 501px)';

	const notes = () => bar.parentElement?.querySelector<HTMLElement>(':scope > .side-doc');
	function set(height: number) {
		const most = Math.max(96, window.innerHeight - 360);
		const next = Math.round(Math.min(most, Math.max(96, height)));
		document.documentElement.style.setProperty('--notes-height', `${next}px`);
	}
	// The width is the same setting as in Settings, so both stay in step.
	function widen(width: number) {
		const sidebar = bar.parentElement?.querySelector<HTMLElement>(':scope > .sidebar')?.offsetWidth ?? 220;
		const most = Math.max(220, Math.min(1000, window.innerWidth - sidebar - 420));
		settings.setValue('sideDocWidth', Math.round(Math.min(most, Math.max(220, width))));
	}
	function save() {
		if (sideways) return settings.saveToLocalStorage();
		const height = notes()?.offsetHeight;
		if (height) localStorage.setItem(KEY, String(height));
	}
	function down(event: PointerEvent) {
		const panel = notes();
		if (!panel?.offsetHeight) return;
		event.preventDefault();
		bar.setPointerCapture(event.pointerId);
		if (sideways) from = { x: event.clientX, width: panel.offsetWidth };
		else start = { y: event.clientY, height: panel.offsetHeight };
	}
	function move(event: PointerEvent) {
		if (from) widen(from.width + from.x - event.clientX);
		else if (start) set(start.height + start.y - event.clientY);
	}
	function up() {
		if (!start && !from) return;
		start = from = null;
		save();
	}
	function key(event: KeyboardEvent) {
		const [grow, shrink] = sideways ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
		if (event.key !== grow && event.key !== shrink) return;
		event.preventDefault();
		event.stopPropagation();
		const step = event.key === grow ? 24 : -24;
		if (sideways) widen((notes()?.offsetWidth ?? 0) + step);
		else set((notes()?.offsetHeight ?? 0) + step);
		save();
	}
	onMount(() => {
		const saved = Number(localStorage.getItem(KEY));
		if (saved) set(saved);
		const query = matchMedia(WIDE);
		const watch = () => (sideways = query.matches);
		watch();
		query.addEventListener('change', watch);
		return () => query.removeEventListener('change', watch);
	});
</script>

<!-- svelte-ignore a11y-no-noninteractive-tabindex a11y-no-noninteractive-element-interactions -->
<div
	class="split"
	role="separator"
	aria-orientation={sideways ? 'vertical' : 'horizontal'}
	aria-label="Resize flow and notes"
	title={sideways ? 'Drag to resize' : null}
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
	@media (min-width: 701px) and (min-height: 501px) {
		.split {
			display: block;
			grid-area: side-doc;
			justify-self: start;
			align-self: stretch;
			position: relative;
			z-index: 5;
			width: 16px;
			margin-left: calc(var(--gap) / -2 - 8px);
			touch-action: none;
			cursor: col-resize;
			user-select: none;
			-webkit-user-select: none;
		}
		.split::after {
			content: '';
			position: absolute;
			left: 5px;
			top: calc(50% - 28px);
			width: 5px;
			height: 56px;
			border-radius: 99px;
			background: var(--text-weak);
			opacity: 0.6;
		}
		.split:hover::after,
		.split:active::after,
		.split:focus-visible::after {
			background: var(--accent-text, #b794f4);
			opacity: 1;
		}
		:global(.presenting) .split {
			display: none;
		}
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
