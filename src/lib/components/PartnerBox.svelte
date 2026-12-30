<script context="module" lang="ts">
	import type { BoardBox } from '$lib/models/partnerView';
	export type Tree = BoardBox & { kids: Tree[] };

	// Group layout writes before reads, including when the font or width affects
	// every card. For an ordinary keystroke only one textarea gets queued.
	const pending = new Set<HTMLTextAreaElement>();
	function fit(area?: HTMLTextAreaElement) {
		if (!area) return;
		if (!pending.size) queueMicrotask(() => {
			const areas = [...pending].filter((a) => a.isConnected);
			pending.clear();
			for (const a of areas) a.style.height = '0px';
			const heights = areas.map((a) => a.scrollHeight);
			areas.forEach((a, i) => (a.style.height = `${heights[i]}px`));
		});
		pending.add(area);
	}

</script>

<script lang="ts">
	import { runs, shift } from '$lib/models/marks';
	import Icon from './Icon.svelte';
	import CardNotice from './CardNotice.svelte';
	import { SHARED, liveOpen, sendDraft, requestCard, releaseCard, keepFirstKey, lineText, watchCard, type CardView } from '$lib/models/live';
	import { onDestroy, onMount, tick } from 'svelte';
	import { sendEdit, mergeText } from '$lib/models/partnerView';
	export let to: string;
	export let parent: string;
	export let columns: number;
	export let add: (parent: string, after?: string) => void;
	export let focusNext: string;
	export let node: Tree;
	export let invert: boolean;
	export let first = false;
	export let measure = 0;
	$: palette = !!((node.d - 1) % 2) === invert ? 'accent' : 'accent-secondary';

	let cardView: CardView | undefined;
	let blocked = false;
	let blockedTimer: ReturnType<typeof setTimeout>;
	function blockedTap() {
		blocked = true;
		clearTimeout(blockedTimer);
		blockedTimer = setTimeout(() => (blocked = false), 1200);
	}
	onDestroy(() => clearTimeout(blockedTimer));
	let lockNotice = '';
	$: locked = !!cardView?.until;
	// above the preview, which reads the draft this updates
	$: follow(node.t);
	$: if (!locked) blocked = false;
	$: shown = cardView?.preview
		? cardView.from === to ? cardView.preview.text : mergeText(draft, cardView.preview.was, cardView.preview.text)
		: draft;
	// Once their last words have arrived in the saved copy, the preview is done. Kept
	// around, the first key I typed here looked like a save still on its way: the box
	// went read-only under me and lost focus.
	function settle(view: CardView | undefined, caughtUp: boolean) {
		if (view?.preview && !view.until && caughtUp) cardView = { ...view, preview: undefined };
	}
	$: settle(cardView, cardView?.from === to ? draft === cardView?.preview?.text : shown === draft);
	onMount(() => { if (node.id) return watchCard(node.id, to, (view) => {
		cardView = view;
		if (view?.until) lockNotice = '';
	}); });
	function tryCard(show = true) {
		if (!node.id) return true;
		const state = requestCard(node.id, to);
		if (typeof state === 'object') {

			return false;
		}
		if (show) lockNotice = state === 'pending' ? 'Getting this card ready. Try again in a moment.' : '';
		return state !== 'pending';
	}
	function stopEdit() {
		commit();
		if (node.id) releaseCard(node.id, to);
		focused = false;
		lockNotice = '';
	}
	let area: HTMLTextAreaElement | undefined;
	let focused = false;
	let draft = node.t;
	let base = node.t; // the text my next change is measured against
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastSize: { area?: HTMLTextAreaElement; value: string; bold?: 1; measure: number };
	$: size(area, cardView?.preview ? shown : draft, node.b, measure);
	// Show their newest text unless I am in the middle of changing it.
	function follow(t: string) {
		if (!focused || draft === base) {
			base = t;
			if (draft !== t) draft = t;
		}
	}
	function size(area: HTMLTextAreaElement | undefined, value: string, bold: 1 | undefined, measure: number) {
		if (lastSize?.area === area && lastSize?.value === value && lastSize.bold === bold && lastSize.measure === measure) return;
		lastSize = { area, value, bold, measure };
		fit(area);
	}
	function commit() {
		clearTimeout(timer);
		clearTimeout(word);
		if (!node.id || draft === base) return;
		sendEdit(to, { oid: crypto.randomUUID(), k: 'set', id: node.id, was: base, t: draft });
		base = draft;
	}
	function typed() {
		draft = draft.replace(/[\r\n]/g, '');
		if (node.id && !composing && !lineText(node.id, draft, to, base)) sendDraft(to, node.id, base, draft);
		if (composing) return;
		clearTimeout(timer);
		clearTimeout(word);
		// With the line open, finished words go across without waiting for a pause.
		if ($liveOpen && /[\s.,;:!?]$/.test(draft)) word = setTimeout(commit, 250);
		timer = setTimeout(commit, $liveOpen ? 700 : 1200);
	}
	let word: ReturnType<typeof setTimeout> | undefined;
	let composing = false;
	onDestroy(stopEdit);
	const reply = () => {
		commit();
		if (node.id && node.d < columns) add(node.id);
	};
	const below = () => {
		commit();
		if (node.id) add(parent, node.id);
	};
	const cross = () => {
		if (node.id) sendEdit(to, { oid: crypto.randomUUID(), k: 'cross', id: node.id, v: !node.c });
	};
	let noting = false;
	let noteDraft = '';
	let noteBase = '';
	let noteArea: HTMLTextAreaElement;
	async function startNote() {
		noteBase = noteDraft = node.n ?? '';
		noting = true;
		await tick();
		noteArea?.focus();
	}
	function saveNote() {
		noting = false;
		const t = noteDraft.trim();
		if (node.id && t !== noteBase)
			sendEdit(to, { oid: crypto.randomUUID(), k: 'note', id: node.id, was: noteBase, t });
	}
	function remove() {
		clearTimeout(timer);
		if (!node.id || node.kids.length) return;
		sendEdit(to, { oid: crypto.randomUUID(), k: 'del', id: node.id, was: base });
		draft = base;
		area?.blur();
	}
	function keys(e: KeyboardEvent) {
		if (locked) {
			if (e.key !== 'Tab' && e.key !== 'Escape' && !((e.ctrlKey || e.metaKey) && ['a', 'c'].includes(e.key.toLowerCase()))) {
				e.preventDefault();
			}
			return;
		}
		if (e.key === 'Enter') {
			e.preventDefault();
			if (e.shiftKey) reply();
			else below();
		} else if (e.key === 'Backspace' && !draft && !node.kids.length && to !== SHARED) {
			if (!tryCard()) { e.preventDefault(); return; }
			e.preventDefault();
			// The box may still hold text on their side until my last change lands.
			commit();
			remove();
		} else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'x') {
			e.preventDefault();
			cross();
		}
	}
	function focusIfNew(el: HTMLTextAreaElement) {
		if (node.id === focusNext) el.focus();
	}
</script>

<div
	class={`box palette-${palette}`}
	class:empty={node.e}
	style={`--speech-hue:var(--${palette}-hue)`}
>
	{#if node.e}
		<div class="content spacer" />
	{:else}
		<div
			class="content"
			data-box={node.id}
			data-edit-locked={locked ? '' : undefined}
			on:click={() => { if (locked) blockedTap(); }}
			class:left={node.kids.length > 0}
			class:right={first && node.d > 1}
		>
			<div class="barcontainer">
				<div class="line" />
				<div
					class="text"
					class:editable={!node.x && node.id}
					class:hasPrep={node.p}
					class:crossed={node.c}
					class:bold={node.b}
				>
					{#if node.x || !node.id}{node.t}
					{:else if locked || (cardView?.preview && shown !== draft)}
						<textarea rows="1" readonly aria-label="Partner's argument" bind:this={area}
							value={shown} on:keydown={keys} />
					{:else}
						<textarea
							rows="1"
							maxlength="4000"
							spellcheck="false"
							aria-label="Partner's argument"
							bind:this={area}
							bind:value={draft}
							on:input={typed}
							on:beforeinput={(e) => {
								if (tryCard(false)) lockNotice = '';
								else if (!node.id || !keepFirstKey(e, () => {}, node.id, to)) { tryCard(); e.preventDefault(); }
							}}
							on:compositionstart={() => { composing = true; clearTimeout(timer); clearTimeout(word); }}
							on:compositionend={() => { composing = false; typed(); }}
							on:keydown={keys}
							on:focus={() => { focused = true; tryCard(false); }}
							on:blur={stopEdit}
							use:focusIfNew
							class:under={node.m && !focused}
						/>
						{#if node.m && !focused}<div class="marks" aria-hidden="true">{#each runs(draft, shift(node.m, node.t, draft)) as run}<span class:b={run.b} class:h={run.h}>{run.text}</span>{/each}</div>{/if}
					{/if}
					{#if node.x}<span class="arrow"><Icon name="arrowRightThroughCircle" size="1.2em" /></span
						>{/if}
					{#if node.p}<span
							class="prep-button marked"
							data-prep={node.p}
							title={`Speech prep: ${node.p}`}>{node.p[0].toUpperCase()}</span
						>{/if}
				</div>
				{#if locked && cardView}<CardNotice name={cardView.name} attempted={blocked} />
				{:else if cardView?.preview && shown !== draft}<CardNotice text="Saving the last edit…" />
				{:else if lockNotice}<CardNotice text={lockNotice} attempted={true} />{/if}
				{#if noting}
					<textarea
						class="note"
						rows="2"
						maxlength="1000"
						aria-label="Note on this argument"
						bind:this={noteArea}
						bind:value={noteDraft}
						on:blur={saveNote}
						on:keydown|stopPropagation={(e) => e.key === 'Escape' && noteArea.blur()}
					/>
				{:else if node.n}
					<button type="button" class="note" title="Edit note" on:click={startNote}>{node.n}</button
					>
				{/if}
				<div class="line" />
			</div>
			{#if focused && !locked}
				<!-- pointerdown is cancelled so the box keeps focus and the keyboard stays up -->
				<div
					class="actions"
					role="toolbar"
					aria-label="Box actions"
					tabindex="-1"
					on:pointerdown|preventDefault
					on:mousedown|preventDefault
				>
					{#if node.d < columns}<button type="button" on:click={reply}>Reply</button>{/if}
					<button type="button" on:click={below}>Below</button>
					<button type="button" on:click={cross}>Cross</button>
					<button type="button" on:click={startNote}>Note</button>
					{#if !node.kids.length && to !== SHARED}<button type="button" on:click={remove}>Delete</button>{/if}
				</div>
			{/if}
		</div>
	{/if}
	<div class="children">
		{#each node.kids as kid, i (kid.id)}
			<svelte:self
				{measure}
				node={kid}
				{invert}
				first={i === 0 && !node.e}
				{to}
				{add}
				{focusNext}
				parent={node.id ?? ''}
				{columns}
			/>
		{/each}
	</div>
</div>

<style>
	.box {
		display: flex;
		align-items: flex-start;
	}
	.content {
		width: var(--column-width);
		flex: none;
		border-radius: var(--border-radius-small);
		position: relative;
		color: var(--text);
	}
	.spacer {
		height: 10px;
	}
	.content.left {
		border-radius: var(--border-radius-small) 0 var(--border-radius-small)
			var(--border-radius-small);
	}
	.content.right {
		border-radius: 0 var(--border-radius-small) var(--border-radius-small)
			var(--border-radius-small);
	}
	.barcontainer {
		width: var(--column-width);
	}
	.text {
		padding: var(--padding);
		position: relative;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		min-height: 1.45em;
	}
	.text.hasPrep {
		padding-right: 32px;
	}
	/* pre-wrap would turn the markup's own spaces into blank lines around the textarea */
	.editable {
		white-space: normal;
	}
	.crossed {
		text-decoration: line-through;
		opacity: 0.6;
	}
	.bold {
		font-weight: var(--font-weight-bold);
	}
	textarea.under {
		color: transparent;
	}
	.marks {
		position: absolute;
		inset: var(--padding);
		pointer-events: none;
		overflow: hidden;
		white-space: pre-wrap;
		overflow-wrap: break-word;
	}
	.hasPrep .marks {
		right: 32px;
	}
	.marks .b {
		-webkit-text-stroke: 0.045em currentColor;
	}
	.marks .h {
		background: rgba(250, 204, 21, 0.38);
		border-radius: 3px;
	}
	.note {
		display: block;
		width: calc(100% - var(--padding) * 2);
		box-sizing: border-box;
		margin: 0 var(--padding) 4px;
		padding: 2px 8px;
		border: 0;
		border-left: 3px solid var(--text-accent);
		border-radius: 3px;
		background: var(--background-indent);
		color: var(--text-weak);
		font: inherit;
		font-size: 0.85em;
		text-align: left;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	textarea.note {
		font-size: max(16px, 0.85em);
		color: var(--text);
		resize: vertical;
	}
	.arrow {
		display: inline-block;
		vertical-align: middle;
	}
	.prep-button {
		position: absolute;
		top: 4px;
		right: 3px;
		width: 24px;
		height: 24px;
		display: grid;
		place-items: center;
	}
	.line {
		height: var(--line-width);
		margin: 0 var(--padding);
		background: var(--background-indent);
		border-radius: var(--border-radius-small);
	}
	.children {
		width: max-content;
	}
	textarea {
		display: block;
		width: 100%;
		box-sizing: border-box;
		resize: none;
		overflow: hidden;
		border: 0;
		outline: 0;
		margin: 0;
		padding: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-decoration: inherit;
		line-height: 1.45em;
		min-height: 1.45em;
	}
	.actions {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 20;
		display: flex;
		gap: 2px;
		padding: 3px;
		background: var(--background);
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
	}
	.actions button {
		border: 0;
		background: var(--background-indent);
		color: var(--text);
		border-radius: var(--border-radius);
		padding: 6px 8px;
		font-size: 0.75rem;
		white-space: nowrap;
		cursor: pointer;
	}
	@media (max-width: 700px) {
		textarea {
			font-size: 16px;
		}
		.actions button {
			min-height: 36px;
		}
	}
</style>
