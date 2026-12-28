<script lang="ts">
	// The paperwork of a tournament: opponent cases, judge notes and research at the
	// top, and a drop spot for the RFD inside each round. Only the text is kept.
	import { library, addDoc, removeDoc, type DocTag } from '$lib/models/library';
	import { documentText, KEPT_LIMITS } from '$lib/models/roundPrep';
	import { desktop } from '$lib/models/desktop';

	export let folder: string;

	const tags: Record<DocTag, string> = {
		rfd: 'RFD / ballot',
		opponent: 'Opponent case',
		judge: 'Judge notes',
		research: 'Research'
	};
	const MAX = desktop ? Infinity : 100_000;

	$: info = $library.folders[folder];
	$: round = info?.kind === 'round';
	$: docs = info?.docs ?? [];

	let tag: DocTag = 'opponent';
	let text = '';
	let problem = '';
	let busy = false;
	let over = false;
	let picker: HTMLInputElement;
	let open = '';
	// another round or tournament starts with an empty box
	$: folder, (text = problem = open = '');

	function save(name: string, body: string) {
		const clean = body.trim();
		if (!clean) return false;
		problem = '';
		const ok = addDoc(folder, {
			tag: round ? 'rfd' : tag,
			name: name.slice(0, 80),
			text: clean.slice(0, MAX)
		});
		if (!ok)
			problem = 'Not saved: this browser is out of space. Download your flows, then clear some.';
		else if (clean.length > MAX) problem = 'That was very long, so only the first part was kept.';
		return ok;
	}
	function addText() {
		if (save(text.trim().split('\n')[0], text)) text = '';
	}
	async function addFiles(files: FileList | null | undefined) {
		for (const file of Array.from(files ?? [])) {
			busy = true;
			problem = '';
			try {
				const body = await documentText(file, KEPT_LIMITS);
				if (!body) throw new Error('No readable text in that file.');
				save(file.name, body);
			} catch (e) {
				problem = `${file.name}: ${(e as Error).message}`;
			}
			busy = false;
		}
		if (picker) picker.value = '';
	}
</script>

<section
	class="panel"
	class:over
	aria-label={round ? 'RFD for this round' : 'Tournament files'}
	on:dragover|preventDefault|stopPropagation={() => (over = true)}
	on:dragleave={() => (over = false)}
	on:drop|preventDefault|stopPropagation={(e) => {
		over = false;
		void addFiles(e.dataTransfer?.files);
	}}
>
	<h2>{round ? 'RFD for this round' : 'Tournament files'}</h2>
	{#each docs as doc (doc.id)}
		<div class="doc">
			<button
				type="button"
				class="name"
				aria-expanded={open === doc.id}
				on:click={() => (open = open === doc.id ? '' : doc.id)}
				><strong>{doc.name}</strong><small>{tags[doc.tag]}</small></button
			>
			<button
				type="button"
				aria-label="Delete {doc.name}"
				on:click={() => confirm(`Delete "${doc.name}"?`) && removeDoc(folder, doc.id)}>×</button
			>
		</div>
		{#if open === doc.id}<pre>{doc.text}</pre>{/if}
	{/each}
	<textarea
		rows="3"
		aria-label={round ? 'Paste the RFD' : 'Paste text'}
		placeholder={round ? 'Paste the RFD or ballot here' : 'Paste a case, notes or research here'}
		bind:value={text}
	/>
	<div class="row">
		{#if !round}
			<select aria-label="Kind of file" bind:value={tag}>
				<option value="opponent">{tags.opponent}</option>
				<option value="judge">{tags.judge}</option>
				<option value="research">{tags.research}</option>
				<option value="rfd">{tags.rfd}</option>
			</select>
		{/if}
		<button type="button" disabled={!text.trim()} on:click={addText}
			>{round ? 'Save RFD' : 'Save text'}</button
		>
		<button type="button" disabled={busy} on:click={() => picker.click()}
			>{busy ? 'Reading…' : 'Upload file'}</button
		>
		<input
			bind:this={picker}
			type="file"
			accept=".pdf,.docx,.txt,.md"
			multiple
			hidden
			on:change={() => addFiles(picker.files)}
		/>
	</div>
	<small>PDF, .docx or text. The words are kept, not the original file.</small>
	{#if problem}<p role="alert">{problem}</p>{/if}
</section>

<style>
	.panel {
		grid-column: 1 / -1;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border: 1px dashed var(--background-active);
		border-radius: 12px;
		min-width: 0;
	}
	.panel.over {
		border-color: var(--table-text);
		background: var(--background-indent);
	}
	h2 {
		margin: 0;
		font-size: 0.95rem;
	}
	.doc,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.doc {
		flex-wrap: nowrap;
	}
	button,
	select,
	textarea {
		font: inherit;
		font-size: 0.9rem;
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 8px;
		padding: 6px 10px;
		min-height: 36px;
	}
	button {
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.name {
		flex: 1;
		min-width: 0;
		display: flex;
		justify-content: space-between;
		gap: 8px;
		text-align: left;
	}
	.name strong {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-weight: 500;
	}
	textarea {
		width: 100%;
		box-sizing: border-box;
		font-size: 16px;
		resize: vertical;
	}
	pre {
		margin: 0;
		max-height: 260px;
		overflow: auto;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		font: inherit;
		font-size: 0.85rem;
		user-select: text;
	}
	small {
		color: var(--text-weak);
		flex: none;
	}
	p {
		margin: 0;
		color: var(--text-accent-secondary);
	}
</style>
