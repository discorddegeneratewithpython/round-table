<script lang="ts">
	import { nodes } from '$lib/models/store';
	import { summarize } from '$lib/models/roundPrep';
	import { composeSpeech, type Item } from '$lib/models/speechOrder';
	import { createEventDispatcher, onMount } from 'svelte';
	import Chair from './Chair.svelte';

	export let blocks: string[];
	export let cardInfo: { read: number }[];
	export let selected: Set<number>;
	export let blockName: string;
	export let speech: Item[];
	const out = createEventDispatcher<{ file: File }>();

	// Only builds a file and a text. Nothing is sent until you send it.
	const NUMBER = '+14158251025';
	let flow = 'all';
	let source: 'ticked' | 'highlighted' | 'none' = 'ticked';
	let preflow = true,
		draft = false,
		stats = false,
		vibe = false;
	let message = '';
	let canShare = false;
	let sent = '';
	onMount(() => {
		canShare = !!navigator.canShare?.({
			files: [new File(['x'], 'x.txt', { type: 'text/plain' })]
		});
	});

	$: flows = $nodes.root.children.flatMap((id) => {
		const f = $nodes[id];
		return f ? [f.value.content.trim() || (f.value.invert ? 'Neg' : 'Aff')] : [];
	});
	$: if (flow !== 'all' && !flows[Number(flow)]) flow = 'all';
	$: highlighted = cardInfo.flatMap((c, i) => (c.read && blocks[i] !== undefined ? [i] : []));
	$: chosen =
		source === 'ticked'
			? [...selected].filter((i) => blocks[i] !== undefined)
			: source === 'highlighted'
			? highlighted
			: [];
	$: notes = summarize(
		flow === 'all'
			? $nodes
			: { ...$nodes, root: { ...$nodes.root, children: [$nodes.root.children[Number(flow)]] } }
	);
	$: wanted = [
		preflow && 'preflow',
		draft && 'speech draft',
		stats && 'stats',
		vibe && 'vibe check'
	]
		.filter(Boolean)
		.join(' + ');
	$: flowName =
		flow === 'all' ? (flows.length ? 'all my flows' : 'no flow yet') : flows[Number(flow)];
	$: ready = Boolean(wanted || message.trim());

	function pack(..._changed: unknown[]) {
		const parts = [
			'ROUND TABLE: 13th chair request',
			`Wanted: ${wanted || 'see message'}`,
			`Flow: ${flowName}`,
			message.trim() && `Message:\n${message.trim()}`
		];
		if (notes.length)
			parts.push(
				'--- FLOW ---\n' +
					notes
						.map((n, i) => {
							const head = n.tab === notes[i - 1]?.tab ? '' : `\n# ${n.tab}\n`;
							return `${head}${'  '.repeat(Math.max(0, n.depth - 1))}[${n.speech}] ${n.text}${
								n.prep ? ` (${n.prep})` : ''
							}`;
						})
						.join('\n')
						.trim()
			);
		if (stats)
			parts.push(
				`--- COUNTS ---\nNotes: ${notes.length}\nMarked read: ${
					notes.filter((n) => n.prep === 'read').length
				}\nMarked extend: ${notes.filter((n) => n.prep === 'extend').length}\nMarked drop: ${
					notes.filter((n) => n.prep === 'drop').length
				}\nNo response yet: ${notes.filter((n) => n.gap).length}\nCards attached: ${chosen.length}`
			);
		const order = draft ? composeSpeech(speech) : '';
		if (order) parts.push(`--- MY SPEECH SO FAR ---\n${order}`);
		if (chosen.length)
			parts.push(
				`--- CARDS from ${blockName} (highlighted words only) ---\n${chosen
					.map((i) => blocks[i])
					.join('\n\n=====\n\n')}`
			);
		return parts.filter(Boolean).join('\n\n');
	}
	// recomputed whenever anything that goes into the file changes
	$: text = pack(notes, chosen, speech, wanted, message, flowName);
	// short requests fit in the text itself; long ones travel as the file
	$: whole = text.length <= 1200;
	$: body = whole
		? text
		: `13th chair: ${wanted || 'request'} for ${flowName}. ${
				chosen.length
		  } cards. File attached next.${message.trim() ? `\n${message.trim().slice(0, 600)}` : ''}`;
	$: sms = `sms:${NUMBER}?&body=${encodeURIComponent(body)}`;
	const file = () => new File([text], '13th-chair-request.txt', { type: 'text/plain' });

	async function share() {
		sent = '';
		try {
			await navigator.share({
				files: [file()],
				text: `13th chair: ${wanted || 'request'} for ${flowName}`
			});
			sent = 'Handed off. Look for the answer in Messages.';
		} catch (e) {
			if ((e as Error).name !== 'AbortError')
				sent = "Sharing didn't work here. Download the file and attach it to your text.";
		}
	}
	function download() {
		const url = URL.createObjectURL(file());
		const a = document.createElement('a');
		a.href = url;
		a.download = '13th-chair-request.txt';
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}
</script>

<div class="seat">
	<h3><Chair /> The 13th chair</h3>
	<p class="muted">You found it. The master seat is reserved for Instinct.</p>
	<label
		>Flow
		<select bind:value={flow}>
			<option value="all">All flows ({flows.length})</option>
			{#each flows as name, i}<option value={String(i)}>{name}</option>{/each}
		</select>
	</label>
	<label
		>Cards to bring
		<select bind:value={source}>
			<option value="ticked">Ticked in Speech builder ({[...selected].length})</option>
			<option value="highlighted"
				>Every highlighted card ({highlighted.length.toLocaleString()})</option
			>
			<option value="none">No cards</option>
		</select>
	</label>
	<label class="upload"
		>{blockName ? `Block file: ${blockName}. Choose another` : 'Add a block file'}
		<input
			type="file"
			accept=".pdf,.docx,.txt,.md"
			on:change={(e) => {
				const f = e.currentTarget.files?.[0];
				if (f) out('file', f);
				e.currentTarget.value = '';
			}}
		/>
	</label>
	<small>Needs a .docx with Verbatim formatting (headings and highlighting). Without it, cards and highlighting won't work: the file is only split at blank lines. PDFs don't work at all.</small>
	<fieldset>
		<legend>I want</legend>
		<label><input type="checkbox" bind:checked={preflow} /> Preflow</label>
		<label><input type="checkbox" bind:checked={draft} /> Speech draft</label>
		<label><input type="checkbox" bind:checked={stats} /> Stats</label>
		<label><input type="checkbox" bind:checked={vibe} /> Vibe check</label>
	</fieldset>
	<label
		>Message Instinct
		<textarea
			rows="4"
			bind:value={message}
			placeholder="e.g. answer their economy contention. Paste their case here too."
		/>
	</label>
	<p class="bubble" aria-label="Text preview">{body}</p>
	{#if ready}
		<div class="go">
			{#if canShare && !whole}<button type="button" class="primary" on:click={share}
					>Send the file to Instinct</button
				>{/if}
			<a class="button" class:primary={whole || !canShare} href={sms}>Open a text to Instinct</a>
			<button type="button" on:click={download}>Download the file</button>
		</div>
		<p class="muted">
			{#if whole}It all fits in the text. Just hit send.
			{:else if canShare}"Send the file" opens your share sheet: pick Messages, then your Instinct
				chat.
			{:else}Download the file, open the text, and attach it.{/if}
			Replies land in Messages, not here.
		</p>
	{:else}<p class="muted">Tick something or type a message.</p>{/if}
	{#if sent}<p role="status">{sent}</p>{/if}
</div>

<style>
	h3 {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.muted {
		opacity: 0.75;
		font-size: 0.86rem;
	}
	label {
		display: block;
		margin: 8px 0;
	}
	select,
	textarea {
		display: block;
		box-sizing: border-box;
		width: 100%;
		margin-top: 3px;
		padding: 7px 9px;
		border: 1px solid var(--background-active);
		border-radius: 7px;
		background: var(--background);
		color: var(--text);
		font: inherit;
	}
	.upload input {
		display: block;
		margin-top: 4px;
		max-width: 100%;
	}
	fieldset {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		border: 1px solid var(--background-active);
		border-radius: 8px;
		margin: 8px 0;
	}
	fieldset label {
		margin: 2px 0;
	}
	.bubble {
		margin: 10px 0 10px auto;
		width: fit-content;
		max-width: 90%;
		max-height: 11rem;
		overflow: auto;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		background: var(--brand);
		color: white;
		border-radius: 16px 16px 4px 16px;
		padding: 8px 12px;
		font-size: 0.86rem;
	}
	.go {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	button,
	a.button {
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid var(--background-active);
		border-radius: 8px;
		cursor: pointer;
		padding: 9px 12px;
		font: inherit;
		text-decoration: none;
	}
	button.primary,
	a.button.primary {
		background: var(--brand);
		color: white;
		font-weight: 700;
		border-color: transparent;
	}
</style>
