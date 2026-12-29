<script lang="ts">
	// The speech as a document to read from, the way a Verbatim file looks in Word.
	import { speechBlocks, r2r, wpm, type Block, type Run } from '$lib/models/speechDoc';
	import { createEventDispatcher } from 'svelte';
	import { cardBox, standing } from '$lib/models/cards';
	import { partners } from '$lib/models/partnerView';

	const out = createEventDispatcher<{
		close: void;
		build: void;
		move: { key: string; step: -1 | 1 };
		remove: string;
		send: { to: string; keys: string[] };
	}>();

	$: names = new Map($partners.map((p) => [p.id ?? '', p.name]));
	$: reachable = $partners.filter((p) => p.id && $cardBox.here.includes(p.id));

	function setWpm(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const typed = Math.round(Number(input.value));
		if (typed >= 50 && typed <= 600) $wpm = typed;
		input.value = String($wpm);
	}

	const SIZES = [15, 17, 19, 22, 26];
	let size = 1;
	try {
		const held = Number(localStorage.getItem('rt-speech-size') ?? 1);
		if (held >= 0 && held < SIZES.length) size = held;
	} catch {}
	function resize(step: number) {
		size = Math.min(SIZES.length - 1, Math.max(0, size + step));
		try {
			localStorage.setItem('rt-speech-size', String(size));
		} catch {}
	}

	// tapping a block brings out its controls, so the page stays clean to read
	let picked = '';
	let limit = 60;

	// a flow's name is printed once, above the first of its answers
	$: headings = $speechBlocks.map((b, i) => {
		if (b.kind !== 'answer' || !b.flow) return '';
		const before = $speechBlocks.slice(0, i).reverse().find((x) => x.kind === 'answer');
		return before?.flow === b.flow ? '' : b.flow;
	});

	// only the highlighted words are said out loud
	$: said = $speechBlocks
		.map((b) => (b.doc && !b.edited ? `${b.doc.tag} ${b.doc.short} ${b.doc.analytic ?? b.doc.read}` : b.text))
		.join(' ')
		.split(/\s+/)
		.filter(Boolean).length;
	$: seconds = Math.round((said / $wpm) * 60);
	$: minutes = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

	const name = (b: Block) => (b.kind === 'card' ? 'card' : b.kind === 'answer' ? 'answer' : 'line');
	const classes = (r: Run) => `${r.h ? 'h ' : ''}${r.u ? 'u ' : ''}${r.b ? 'b' : ''}`;
</script>

<svelte:window on:keydown={(e) => e.key === 'Escape' && out('close')} />

<section class="speech" aria-label="Speech">
	<header>
		<div class="switch" role="group" aria-label="View">
			<button type="button" on:click={() => out('close')}>Flow</button>
			<button type="button" aria-pressed="true">Speech</button>
		</div>
		<span class="space" />
		<button type="button" class="r2r" aria-pressed={$r2r} on:click={() => ($r2r = !$r2r)}>R2R</button>
		<button type="button" aria-label="Smaller text" disabled={size === 0} on:click={() => resize(-1)}
			>A−</button
		>
		<button
			type="button"
			class="bigger"
			aria-label="Bigger text"
			disabled={size === SIZES.length - 1}
			on:click={() => resize(1)}>A+</button
		>
	</header>

	<div class="scroll">
		<article style="font-size: {SIZES[size]}px">
			{#if !$speechBlocks.length}
				<div class="empty">
					<h2>Nothing to read yet</h2>
					<p>Mark answers Extend or Read on your flow, or pick cards from your block file.</p>
					<button type="button" on:click={() => out('build')}>Open the speech builder</button>
				</div>
			{:else}
				<p class="length">
					about {minutes} to read at <label
						><input
							type="number"
							inputmode="numeric"
							aria-label="Your words per minute"
							value={$wpm}
							on:change={setWpm}
							on:focus={(e) => e.currentTarget.select()}
						/> wpm</label
					>
				</p>
			{/if}
			{#each $speechBlocks.slice(0, limit) as block, i (block.key)}
				{#if headings[i]}<h2>{headings[i]}</h2>{/if}
				<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-noninteractive-element-interactions -->
				<div
					class="block {block.kind}"
					class:picked={picked === block.key}
					role="group"
					aria-label={name(block)}
					on:click={() => (picked = picked === block.key ? '' : block.key)}
				>
					{#if block.from}<p class="from">from {block.from}</p>{/if}
					{#if block.kind === 'card' && block.doc && !block.edited}
						<h4>{block.doc.tag}</h4>
						{#if $r2r || block.ready}
							{#if block.doc.short}<p class="cite"><b>{block.doc.short}</b></p>{/if}
							<p>{block.doc.analytic ?? (block.doc.read || '(nothing highlighted in this card)')}</p>
						{:else}
							{#if block.doc.cite.length}<p class="cite">
									{#each block.doc.cite as r}<span class={classes(r)}>{r.t}</span>{/each}
								</p>{/if}
							{#each block.doc.body as para}
								<p class="evidence">
									{#each para as r}<span class={classes(r)}>{r.t}</span>{/each}
								</p>
							{/each}
						{/if}
					{:else if block.kind === 'answer'}
						<h3>{block.text}</h3>
					{:else}
						<p class="own">{block.text || '(empty line)'}</p>
					{/if}
					{#if block.kind === 'card' && standing(block.key, names, $cardBox.sent)}
						<p class="from" role="status">{standing(block.key, names, $cardBox.sent)}</p>
					{/if}
					{#if picked === block.key}
						<div class="tools">
							<button
								type="button"
								aria-label="Move up"
								disabled={i === 0}
								on:click|stopPropagation={() => out('move', { key: block.key, step: -1 })}>↑</button
							>
							<button
								type="button"
								aria-label="Move down"
								disabled={i === $speechBlocks.length - 1}
								on:click|stopPropagation={() => out('move', { key: block.key, step: 1 })}>↓</button
							>
							<button type="button" on:click|stopPropagation={() => out('remove', block.key)}
								>Remove</button
							>
							{#if block.kind === 'card'}
								{#each reachable as p (p.id)}
									<button
										type="button"
										on:click|stopPropagation={() => out('send', { to: p.id ?? '', keys: [block.key] })}
										>Send to {p.name}</button
									>
								{/each}
							{/if}
						</div>
					{/if}
				</div>
			{/each}
			{#if $speechBlocks.length > limit}
				<button type="button" class="more" on:click={() => (limit += 60)}
					>Show more ({($speechBlocks.length - limit).toLocaleString()} left)</button
				>
			{/if}
		</article>
	</div>
</section>

<style>
	.speech {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: flex;
		flex-direction: column;
		background: var(--background);
		color: var(--text);
		padding-top: env(safe-area-inset-top);
	}
	header {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 8px 12px;
	}
	.space {
		flex: 1;
	}
	button {
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		min-height: 36px;
		min-width: 36px;
		padding: 0 10px;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.bigger {
		font-size: 1.1rem;
	}
	.switch {
		display: flex;
		background: var(--background-indent);
		border-radius: 10px;
		padding: 3px;
	}
	.switch button,
	.r2r {
		font-weight: 600;
		opacity: 0.6;
		min-height: 32px;
	}
	.switch button[aria-pressed='true'],
	.r2r[aria-pressed='true'] {
		opacity: 1;
		background: var(--background-active);
	}
	.scroll {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
		-webkit-overflow-scrolling: touch;
	}
	article {
		max-width: 44rem;
		margin: 0 auto;
		padding: 8px 18px calc(40vh + env(safe-area-inset-bottom));
		line-height: 1.55;
		font-family: Calibri, Carlito, 'Inter Variable', system-ui, sans-serif;
		overflow-wrap: break-word;
	}
	h2 {
		text-align: center;
		font-size: 1.35em;
		margin: 1.4em 0 0.6em;
		padding-bottom: 0.3em;
		border-bottom: 2px solid var(--background-active);
	}
	h3 {
		font-size: 1.15em;
		margin: 1.1em 0 0.3em;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	h4 {
		font-size: 1.08em;
		margin: 0.9em 0 0.2em;
	}
	p {
		margin: 0.2em 0 0.5em;
		white-space: pre-wrap;
	}
	.block {
		border-radius: 8px;
		margin: 0 -8px;
		padding: 1px 8px;
	}
	.block.picked {
		background: var(--background-indent);
	}
	.cite {
		font-size: 0.9em;
	}
	/* like the Word file: what isn't read is there, just quieter */
	.evidence {
		font-size: 0.85em;
		color: color-mix(in srgb, var(--text) 62%, transparent);
	}
	.evidence .u {
		color: var(--text);
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.h {
		background: #ffe866;
		color: #111;
		text-decoration-color: #111;
		-webkit-box-decoration-break: clone;
		box-decoration-break: clone;
	}
	.evidence .h {
		color: #111;
		font-size: 1.18em;
	}
	.b {
		font-weight: 700;
	}
	.u {
		text-decoration: underline;
	}
	.tools {
		display: flex;
		gap: 6px;
		padding: 4px 0 6px;
	}
	.tools button,
	.empty button,
	.more {
		background: var(--background-active);
	}
	.length,
	.from {
		font-size: 0.8rem;
		opacity: 0.6;
		margin: 0;
	}
	.length input {
		height: 1.4em;
		min-height: 0;
		margin: 0 1px;
		width: 3.2em;
		font: inherit;
		font-size: 16px;
		color: inherit;
		background: transparent;
		border: 0;
		border-bottom: 1px dashed currentColor;
		border-radius: 0;
		padding: 0;
		text-align: center;
		appearance: textfield;
		-moz-appearance: textfield;
	}
	.length input::-webkit-inner-spin-button {
		display: none;
	}
	.tools {
		flex-wrap: wrap;
	}
	.empty {
		text-align: center;
		padding-top: 18vh;
	}
	.empty h2 {
		border: 0;
		margin: 0;
	}
	.more {
		width: 100%;
		margin-top: 12px;
	}
</style>
