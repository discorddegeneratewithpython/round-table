<script lang="ts">
	import Box from './Box.svelte';
	import Header from './Header.svelte';
	import type { FlowId, Node, Flow } from '../models/node';

	import { setContext, onDestroy, tick } from 'svelte';
	import { focusId } from '$lib/models/focus';
	import { nodes } from '$lib/models/store';
	import { addNewEmpty } from '$lib/models/nodeDecorateAction';
	import { settings } from '$lib/models/settings';
	import { onMount } from 'svelte';

	import { glide } from '$lib/models/glide';
	import { widths, setWidth } from '$lib/models/widths';

	export let flowId: FlowId;
	let node: Node<Flow>;
	$: {
		// hold onto node when it's deleted
		const deletedNode = $nodes[flowId];
		if (deletedNode != null) {
			node = deletedNode;
		}
	}
	$: flow = node.value;
	$: shape = flow.columns.join('|');
	$: mine = $widths[shape] ?? [];
	$: vars = flow.columns.map((_, i) => (mine[i] ? `--w${i}: ${mine[i]}px;` : '')).join('');
	$: total = flow.columns.map((_, i) => `var(--w${i}, var(--base-width))`).join(' + ');

	// Untouched column widths stretch to use a wide screen. Anyone who set their own keeps it.
	let autoWidth = settings.data.columnWidth.value === settings.data.columnWidth.auto;
	onDestroy(
		settings.subscribe(
			['columnWidth'],
			() => (autoWidth = settings.data.columnWidth.value === settings.data.columnWidth.auto)
		)
	);
	$: stretch = autoWidth && !mine.some(Boolean);
	// on a computer the column being typed in gets more room
	const desk = typeof matchMedia == 'undefined' ? null : matchMedia('(min-width: 1000px) and (min-height: 640px) and (pointer: fine)');
	let at = -1;
	$: {
		const focused = $focusId ? ($nodes[$focusId] as any) : null;
		if (focused?.value?.flowId === flowId) at = focused.level - 1;
	}
	$: focusing = !!desk?.matches && stretch && at >= 0 && flow.columns.length > 1;
	$: wide = focusing ? `--w${at}: var(--wide);` : '';
	$: wide, tick().then(() => window.dispatchEvent(new Event('rt-reflow')));

	let top: HTMLElement;
	onMount(() => {
		// cards measure their own height, so tell them when the screen changes their width
		let width = 0;
		const watch = new ResizeObserver(() => {
			if (top.offsetWidth === width) return;
			width = top.offsetWidth;
			requestAnimationFrame(() => window.dispatchEvent(new Event('rt-reflow')));
		});
		watch.observe(top);
		return () => watch.disconnect();
	});

	function drag(e: PointerEvent, index: number) {
		const handle = e.currentTarget as HTMLElement;
		const header = handle.parentElement as HTMLElement;
		const start = e.clientX;
		// zoomed (presenting) screens measure in bigger pixels than the style uses
		const scale = header.getBoundingClientRect().width / header.offsetWidth || 1;
		const from = header.offsetWidth;
		e.preventDefault();
		// keep the other columns where they are when a stretched one is grabbed
		if (stretch) {
			const all = [...(header.parentElement as HTMLElement).children] as HTMLElement[];
			all.forEach((h, i) => setWidth(shape, i, h.offsetWidth));
		}
		handle.setPointerCapture(e.pointerId);
		const move = (m: PointerEvent) => setWidth(shape, index, from + (m.clientX - start) / scale);
		const stop = () => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', stop);
			handle.removeEventListener('pointercancel', stop);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', stop);
		handle.addEventListener('pointercancel', stop);
	}

	setContext('invert', () => {
		return flow.invert;
	});
	setContext('columnCount', () => {
		return flow.columns.length;
	});

	function addEmpty(column: number) {
		let id = addNewEmpty(flowId, column);
		$focusId = id;
	}

	function fixScroll(event: Event) {
		const el = event.currentTarget as HTMLDivElement;
		if (el.scrollLeft !== 0) {
			el.scrollLeft = 0;
		}
	}
</script>

<div
	class="top"
	bind:this={top}
	on:scroll={fixScroll}
	class:stretch
	class:focusing
	class:invert={flow.invert}
	style={`--column-count: ${flow.columns.length}; ${vars} ${wide} --total: calc(${total});`}
>
	<div class="viewer">
		<div
			class="content"
			class:customScrollbar={settings.data.customScrollbar.value}
			on:scroll={fixScroll}
			use:glide
		>
			<Box id={flowId} />
		</div>
		<div class="headers">
			{#each flow.columns as column, index}
				<div
					style={`--speech-hue:var(--${
						!!(index % 2) == flow.invert ? 'accent' : 'accent-secondary'
					}-hue); --column-width: var(--w${index}, var(--base-width))`}
					class={`header speech-header palette-${
						!!(index % 2) == flow.invert ? 'accent' : 'accent-secondary'
					}`}
				>
					<Header {column} on:focusFlow addEmpty={() => addEmpty(index)} />
					<!-- svelte-ignore a11y-no-static-element-interactions -->
					<div
						class="resize"
						title="Drag to resize. Double-click to reset."
						on:pointerdown={(e) => drag(e, index)}
						on:dblclick={() => setWidth(shape, index, null)}
					/>
				</div>
			{/each}
		</div>
		<div class="columns">
			{#each flow.columns as col, index}
				<div
					style={`--speech-hue:var(--${
						!!(index % 2) == flow.invert ? 'accent' : 'accent-secondary'
					}-hue); --column-width: var(--w${index}, var(--base-width))`}
					class={`column speech-column palette-${
						!!(index % 2) == flow.invert ? 'plain' : 'plain-secondary'
					}`}
				/>
			{/each}
		</div>
	</div>
</div>

<style>
	.top {
		--base-width: var(--column-width);
		width: var(--total);
		overflow: hidden;
	}
	.top {
		--this-background: var(--background-secondary);
		--this-background-secondary: var(--background);
		--this-accent-text: var(--accent-secondary-text);
		--this-accent-secondary-text: var(--accent-text);
	}
	.top.invert {
		--this-background: var(--background);
		--this-background-secondary: var(--background-secondary);
		--this-accent-text: var(--accent-text);
		--this-accent-secondary-text: var(--accent-secondary-text);
	}
	@media (min-width: 701px) and (pointer: fine) {
		.top.stretch {
			--base-width: clamp(var(--column-width), calc((100cqw - 2px) / var(--column-count)), 340px);
		}
		:global(.grid > .flow) {
			container-type: inline-size;
		}
	}
	.viewer {
		position: relative;
		width: max-content;
		margin: auto;
		height: var(--view-height);
		overflow: hidden;
		display: flex;
		flex-direction: row;
	}
	.headers {
		position: relative;
		display: flex;
		flex-direction: row;
		width: auto;
		z-index: 3;
		height: 2.4em;
		transform: translateX(-100%);
		background: var(--background);
	}
	.resize {
		position: absolute;
		top: 0;
		right: -4px;
		width: 9px;
		height: 100%;
		cursor: col-resize;
		touch-action: none;
		z-index: 4;
	}
	.resize:hover,
	.resize:active {
		background: linear-gradient(to right, transparent 3px, var(--brand) 3px 6px, transparent 6px);
	}
	@media (hover: none) {
		.resize {
			display: none;
		}
	}
	.header {
		position: relative;
		border-radius: var(--border-radius) var(--border-radius) 0 0;
		background: var(--this-background);
		color: var(--this-text);
	}

	.columns {
		position: relative;
		display: flex;
		flex-direction: row;
		width: max-content;
		height: var(--view-height);
		transform: translateX(-200%);
		pointer-events: none;
		z-index: -2;
	}
	.column {
		height: 100%;
		width: var(--column-width);
		border-radius: var(--border-radius);
		background-color: var(--this-background);
	}

	.content {
		padding-bottom: calc(var(--view-height) * 0.6);
		padding-top: calc(2.4em + var(--padding));
		width: var(--total);
		height: var(--view-height);
		overflow-x: clip;
		overflow-y: auto;
		box-sizing: border-box;
	}
	/* holding marks a card, so a finger on the flow selects nothing around it either */
	@media (pointer: coarse) {
		.top {
			-webkit-touch-callout: none;
			-webkit-user-select: none;
			user-select: none;
		}
		.top :global(.text:not(.holdable) textarea) {
			-webkit-user-select: text;
			user-select: text;
		}
	}
	@media (min-width: 1000px) and (pointer: fine) {
		.top.stretch.focusing {
			--wide: clamp(290px, calc(100cqw / var(--column-count) * 1.5), 460px);
			--base-width: clamp(
				150px,
				calc((100cqw - 2px - var(--wide)) / (var(--column-count) - 1)),
				340px
			);
		}
	}
</style>
