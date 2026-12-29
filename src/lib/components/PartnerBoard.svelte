<script lang="ts">
	import { onMount } from 'svelte';
	import { settings } from '$lib/models/settings';
	import PartnerWindow from '$lib/beta/PartnerWindow.svelte';
	import { engine } from '$lib/beta/engine';
	import PartnerBox, { type Tree } from './PartnerBox.svelte';
	import { sendEdit, type Board } from '$lib/models/partnerView';
	export let board: Board;
	export let to: string;
	let focusNext = '';
	// Adds a box on their flow and puts my cursor in it.
	function add(parent: string, after?: string) {
		const id = crypto.randomUUID();
		focusNext = id;
		sendEdit(to, { oid: crypto.randomUUID(), k: 'add', id, parent, after });
	}

	let previous = new Map<string, Tree>();
	function sameCard(a: Tree, b: Board['boxes'][number]) {
		return a.d === b.d && a.t === b.t && a.e === b.e && a.x === b.x && a.c === b.c &&
			a.b === b.b && a.p === b.p && a.n === b.n && (a.m === b.m ||
				(a.m?.length === b.m?.length && a.m?.every(([from, end, kind], i) => {
					const mark = b.m?.[i];
					return mark && mark[0] === from && mark[1] === end && mark[2] === kind;
				})));
	}
	function grow(boxes: Board['boxes']) {
		const next = new Map<string, Tree>();
		let i = 0;
		const branch = (box: Board['boxes'][number]): Tree => {
			const kids: Tree[] = [];
			while (i < boxes.length && boxes[i].d > box.d) kids.push(branch(boxes[i++]));
			const old = box.id ? previous.get(box.id) : undefined;
			const node = old && sameCard(old, box) && old.kids.length === kids.length &&
				kids.every((kid, at) => kid === old.kids[at]) ? old : { ...box, kids };
			if (box.id) next.set(box.id, node);
			return node;
		};
		const roots: Tree[] = [];
		while (i < boxes.length) roots.push(branch(boxes[i++]));
		previous = next;
		return roots;
	}
	$: tree = grow(board.boxes);

	let boardEl: HTMLElement;
	let treeEl: HTMLElement;
	let rowObserver: IntersectionObserver | undefined;
	// Decide on entry, not in the middle of an edit when a board crosses 80.
	const windowed = engine && typeof IntersectionObserver !== 'undefined' && board.boxes.length >= 80;
	const rows = new Map<HTMLElement, () => void>();
	function watch(row: HTMLElement, show: () => void) {
		rows.set(row, show);
		rowObserver?.observe(row);
		return () => { rowObserver?.unobserve(row); rows.delete(row); };
	}
	function includes(node: Tree, id: string): boolean {
		return node.id === id || node.kids.some((kid) => includes(kid, id));
	}
	let lineHeight = 24, padding = 6, columnWidth = 180, glyph = 8;
	function widthSample(width: number) {
		const style = getComputedStyle(boardEl);
		const px = parseFloat(style.fontSize) || 16;
		columnWidth = width / Math.max(1, board.columns.length);
		padding = parseFloat(style.paddingTop) || parseFloat(style.getPropertyValue('--padding')) || 6;
		lineHeight = Math.max(16, px) * 1.45;
		glyph = Math.max(16, px) * 0.52;
	}
	let geometry = '';
	let sizes = new WeakMap<Tree, { height: number; editable: boolean }>();
	function samples(roots: Tree[], width: number, font: number, pad: number, line: number) {
		const key = `${width}/${font}/${pad}/${line}`;
		if (key !== geometry) {
			geometry = key;
			sizes = new WeakMap();
		}
		const count = (text: string, chars: number) => text.split('\n').reduce((n, s) => n + Math.max(1, Math.ceil(s.length / chars)), 0);
		const walk = (node: Tree): { height: number; editable: boolean } => {
			const old = sizes.get(node);
			if (old) return old;
			const slots = Math.max(6, Math.floor((width - pad * 2 - (node.p ? 32 : 0)) / font));
			const kids = node.kids.map(walk);
			const own = node.e ? 10 : count(node.t, slots) * line + pad * 2 + 6 + (node.n ? count(node.n, slots) * line + 12 : 0);
			const result = {
				height: Math.max(own, kids.reduce((n, k) => n + k.height, 0)),
				editable: (!node.e && !node.x && !!node.id) || !!node.n || kids.some(k => k.editable)
			};
			sizes.set(node, result);
			return result;
		};
		return roots.map(walk);
	}
	$: estimates = windowed ? samples(tree, columnWidth, glyph, padding, lineHeight) : [];

	let measure = 0;
	onMount(() => {
		let width = 0;
		if (windowed) {
			rowObserver = new IntersectionObserver((entries) => {
				for (const entry of entries) if (entry.isIntersecting) rows.get(entry.target as HTMLElement)?.();
			}, { root: treeEl, rootMargin: '420px 0px' });
			for (const row of rows.keys()) rowObserver.observe(row);
		}
		const observer = new ResizeObserver(([entry]) => {
			const next = entry.contentRect.width;
			if (width === next) return;
			width = next;
			widthSample(width);
			measure++;
		});
		observer.observe(boardEl);
		const font = settings.subscribe(['fontSize'], () => { if (width) widthSample(width); measure++; });
		return () => { rowObserver?.disconnect(); observer.disconnect(); font(); };
	});
	$: palette = (i: number) => (!!(i % 2) === board.invert ? 'accent' : 'accent-secondary');
</script>

<div class="partner-board" bind:this={boardEl} style={`--column-count:${board.columns.length}`}>
	<div class="headers">
		{#each board.columns as column, i}
			<div
				class={`header speech-header palette-${palette(i)}`}
				class:alt={!!(i % 2) !== board.invert}
				style={`--speech-hue:var(--${palette(i)}-hue)`}
			>
				<div class="top"><div class="text">{column}</div></div>
			</div>
		{/each}
	</div>
	<div class="body">
		<div class="columns" aria-hidden="true">
			{#each board.columns as _, i}
				<div
					class="column speech-column"
					class:alt={!!(i % 2) !== board.invert}
					style={`--speech-hue:var(--${palette(i)}-hue)`}
				/>
			{/each}
		</div>
		<div class="tree" bind:this={treeEl}>
			{#each tree as node, i (node.id)}
				{#if windowed}
					<PartnerWindow
						eager={i < 6 || (!!focusNext && includes(node, focusNext))}
						height={estimates[i]?.height ?? 0}
						editable={estimates[i]?.editable ?? false}
						{watch}
					>
						<PartnerBox
							{node}
							{measure}
							invert={board.invert}
							{to}
							{add}
							{focusNext}
							parent={board.id ?? ''}
							columns={board.columns.length}
						/>
					</PartnerWindow>
				{:else}
					<PartnerBox
						{node}
						{measure}
						invert={board.invert}
						{to}
						{add}
						{focusNext}
						parent={board.id ?? ''}
						columns={board.columns.length}
					/>
				{/if}
			{/each}
			{#if board.id}<button type="button" class="new-argument" on:click={() => add(board.id ?? '')}
					>+ argument</button
				>{/if}
		</div>
	</div>
</div>

<style>
	.partner-board {
		width: calc(var(--column-width) * var(--column-count));
		height: var(--view-height);
		margin: auto;
		display: flex;
		flex-direction: column;
	}
	.headers {
		display: flex;
		flex: none;
		height: 2.4em;
	}
	.header,
	.column {
		width: var(--column-width);
		flex: none;
		background-color: var(--background);
	}
	.alt {
		background-color: var(--background-secondary);
	}
	.header {
		border-radius: var(--border-radius) var(--border-radius) 0 0;
		display: grid;
		place-items: center;
	}
	.body {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.columns {
		position: absolute;
		inset: 0;
		display: flex;
	}
	.column {
		height: 100%;
	}
	.new-argument {
		width: var(--column-width);
		min-height: 40px;
		margin-top: 6px;
		background: transparent;
		border: 1px dashed var(--background-active);
		border-radius: var(--border-radius);
		color: var(--text);
		opacity: 0.7;
		cursor: pointer;
	}
	.tree {
		position: absolute;
		inset: 0;
		box-sizing: border-box;
		overflow-y: auto;
		overflow-x: hidden;
		padding: var(--padding) 0 calc(var(--view-height) * 0.6);
	}
</style>
