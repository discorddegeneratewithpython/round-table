<script lang="ts">
	// Drop alerts and an argument's story, read from the flow by the engine core.
	import { onDestroy } from 'svelte';
	import { nodes } from '$lib/models/store';
	import { focusId, lastFocusIds } from '$lib/models/focus';
	import type { BoxId, FlowId, Nodes } from '$lib/models/node';
	import { fromOld } from '../../../beta/core/legacy';
	import { drops, latestCol, story, type Drop, type Side } from '../../../beta/core/status';
	import type { Doc } from '../../../beta/core/doc';
	import { missed } from './engine';
	import { settings } from '$lib/models/settings';

	export let flowId: FlowId;

	const SIDES: Side[] = ['aff', 'neg'];
	const sideKey = `rt-side:${flowId}`;
	let side = (localStorage.getItem(sideKey) || '') as Side | '';
	function pickSide(next: Side) {
		side = side === next ? '' : next;
		localStorage.setItem(sideKey, side);
	}

	// the Drops and Story buttons are off for now
	const buttons: boolean = false;
	let panel: 'drops' | 'story' | null = null;
	let marking = false;
	// the speech being given, once chosen; otherwise the latest one written in
	let speech: number | null = null;
	let doc: Doc | null = null;
	let timer = 0;
	let waiting: Nodes;
	const read = () => {
		timer = 0;
		const flow = waiting[flowId];
		if (!flow) return;
		// only this flow is read, however many are open
		const only = { ...waiting, root: { ...waiting.root, children: [flowId] } } as Nodes;
		const next = fromOld({ nodes: only as never, version: 1 });
		// words still being typed aren't saved into the flow yet, but they count
		const box = document.activeElement;
		const id = box?.closest<HTMLElement>('[data-box]')?.dataset.box;
		const arg = id ? next.args.get(id) : undefined;
		if (arg && box instanceof HTMLTextAreaElement) arg.text = box.value;
		doc = next;
	};
	// once typing pauses a moment, not on every change
	$: waiting = $nodes;
	// nothing shows drops unless asked for, so don't read the flow for them
	$: waiting, (marking || buttons) && (timer ||= window.setTimeout(read, doc ? 250 : 0));

	const later = () => (marking || buttons) && (timer ||= window.setTimeout(read, 250));
	onDestroy(
		settings.subscribe(['droppedMarks'], () => (marking = !!settings.data.droppedMarks.value))
	);

	// the panel keeps showing the last card you were on after you click into it
	$: at = ($focusId ?? $lastFocusIds[flowId] ?? null) as BoxId | null;

	$: flow = doc?.flows.get(flowId);
	$: now = speech ?? (doc ? latestCol(doc, flowId) : 0);
	$: list = doc ? drops(doc, flowId, now) : [];
	$: missed.set(new Set(marking ? list.map((d) => d.id) : []));
	$: owed = side ? list.filter((d) => d.by === side) : list;
	$: theirs = side ? list.filter((d) => d.by !== side) : [];
	$: told = panel === 'story' && doc && at ? story(doc, at, now) : null;

	const text = (id: string) => doc?.args.get(id)?.text ?? '';
	const jump = (id: string) => {
		$focusId = null;
		$focusId = id as BoxId;
	};
	const groups = (mine: Drop[], other: Drop[]) =>
		side
			? [
					{ title: 'You have not answered', items: mine },
					{ title: 'They have not answered', items: other }
			  ]
			: [{ title: 'Not answered', items: mine }];

	onDestroy(() => {
		clearTimeout(timer);
		missed.set(new Set());
	});
</script>

<svelte:window on:input={later} on:focusout={later} />

{#if buttons}
<div class="insights">
	<div class="buttons">
		<button
			type="button"
			class:on={panel === 'drops'}
			class:hot={owed.length > 0}
			aria-expanded={panel === 'drops'}
			on:click={() => (panel = panel === 'drops' ? null : 'drops')}
			>Drops{owed.length ? ` ${owed.length}` : ''}</button
		>
		<button
			type="button"
			class:on={panel === 'story'}
			aria-expanded={panel === 'story'}
			on:click={() => (panel = panel === 'story' ? null : 'story')}>Story</button
		>
	</div>
	{#if panel && flow}
		<aside aria-label={panel === 'drops' ? 'Drop alerts' : 'Argument story'}>
			{#if panel === 'drops'}
				<div class="row">
					I am
					{#each SIDES as s}
						<button type="button" class:on={side === s} aria-pressed={side === s} on:click={() => pickSide(s)}>{s}</button>
					{/each}
				</div>
				<label class="row">
					Speech now
					<select value={String(now)} on:change={(e) => (speech = Number(e.currentTarget.value))}>
						{#each flow.columns as column, i}
							<option value={String(i)}>{column}</option>
						{/each}
					</select>
				</label>
				{#each groups(owed, theirs) as group}
					<h3>{group.title}</h3>
					{#each group.items as d (d.id)}
						<button type="button" class="card" on:click={() => jump(d.id)}>
							<small>{flow.columns[d.col]}, missed in {flow.columns[d.due]}</small>
							{text(d.id)}
						</button>
					{:else}
						<p>Nothing.</p>
					{/each}
				{/each}
			{:else}
				<h3>Story of this argument</h3>
				{#if told}
					{#each told.steps.filter((s) => s.text.trim()) as s (s.id)}
						<button type="button" class="card" class:on={s.id === at} on:click={() => jump(s.id)}>
							<small>{s.speech} · {s.side} {s.what}</small>
							{s.text}
						</button>
					{/each}
					{#each told.dropped as d (d.id)}
						<p>Dropped by {d.by} in {flow.columns[d.due]}: {text(d.id)}</p>
					{/each}
				{:else}
					<p>Click an argument to see where it came from and where it went.</p>
				{/if}
			{/if}
		</aside>
	{/if}
</div>
{/if}

<style>
	.insights {
		position: fixed;
		right: var(--padding);
		bottom: calc(var(--padding) + env(safe-area-inset-bottom));
		z-index: 40;
		display: flex;
		flex-direction: column-reverse;
		align-items: flex-end;
		gap: var(--padding-small);
	}
	.buttons {
		display: flex;
		gap: var(--padding-small);
	}
	button {
		border: none;
		border-radius: var(--border-radius);
		padding: var(--padding-small) var(--padding);
		background: var(--background-indent);
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	button:hover,
	button.on {
		background: var(--background-active);
	}
	.hot {
		color: #e5484d;
		font-weight: var(--font-weight-bold);
	}
	aside {
		width: min(300px, calc(100vw - var(--padding) * 2));
		max-height: 60vh;
		overflow-y: auto;
		box-sizing: border-box;
		padding: var(--padding);
		background: var(--background);
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		box-shadow: 0 8px 28px #0003;
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--padding-small);
		margin-bottom: var(--padding-small);
	}
	select {
		font: inherit;
		color: inherit;
		background: var(--background-indent);
		border: none;
		border-radius: var(--border-radius-small);
		padding: 4px;
	}
	h3 {
		margin: var(--padding) 0 var(--padding-small);
		font-size: 0.85em;
	}
	p {
		margin: var(--padding-small) 0;
		color: var(--text-weak);
		font-size: 0.85em;
	}
	.card {
		display: block;
		width: 100%;
		margin-bottom: var(--padding-small);
		text-align: left;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		color: var(--text-weak);
	}
</style>
