<script lang="ts">
	import { onMount } from 'svelte';
	import { nodes } from '$lib/models/store';
	import { selectedFlowId, focusId } from '$lib/models/focus';
	import { newBoxId, newFlowId } from '$lib/models/node';
	import { doActionBundle, type ActionBundle } from '$lib/models/nodeAction';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import { askPrep, documentText, makeOutline, splitBlocks, summarize, type Note } from '$lib/models/roundPrep';

	type Doc = { id: string; author: string; name: string; text: string };
	type Partner = { name: string; flow: Note[]; updated: number };
	type RoomState = { code?: string; token?: string; teamCode?: string; docs: Doc[]; partners: Partner[]; ownId?: string; error?: string; version?: string; unchanged?: boolean };
	let dialog: HTMLDialogElement;
	let tab: 'room' | 'partner' | 'prep' | 'analytics' = 'room';
	let code = '', token = '', team = '', joinCode = '', joinTeam = '', name = '';
	let docs: Doc[] = [], partners: Partner[] = [];
	let ownIds = new Set<string>();
	let seen = new Set<string>();
	let activeDoc = '';
	let dropName = '', dropText = '', roomError = '', roomStatus = '';
	let busy = false, polling = false, share = false, lastSnapshot = '';
	let version = '';
	let access = '', auto = false, aiStatus = '', aiBusy = false, aiAllowed = false;
	let preflow = '', preflowDoc = '';
	let analyticsText = '', analyticsTarget = '';
	let blocks: string[] = [], selected = new Set<number>(), blockName = '', draft = '', prepError = '', copied = false;
	let notes: Note[] = [];
	let scoped: Note[] = [];
	$: notes = summarize($nodes);
	$: scoped = notes.filter((n) => n.prep === 'extend' || n.prep === 'read');
	$: localOutline = makeOutline(notes, blocks, selected);

	export function open() {
		if (!dialog.open) dialog.showModal();
	}
	export function generateFor(text: string) {
		analyticsTarget = text;
		analyticsText = '';
		tab = 'analytics';
		open();
	}
	async function api(action?: string, data = {}): Promise<RoomState> {
		const res = await fetch('/api/round', {
			method: action ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
			headers: { 'content-type': 'application/json', 'x-round-code': code, 'x-round-token': token, 'x-round-version': version },
			body: action ? JSON.stringify({ code, ...data, action }) : undefined
		});
		const value = await res.json();
		if (!res.ok) throw new Error(value.error || 'Room request failed.');
		return value;
	}
	function apply(state: RoomState) {
		if (state.unchanged) return;
		version = state.version ?? '';
		docs = state.docs;
		partners = state.partners;
		if (state.ownId) ownIds.add(state.ownId);
	}
	async function join(create: boolean) {
		busy = true; roomError = ''; roomStatus = '';
		try {
			const result = await api(create ? 'create' : 'join', { name, code: joinCode, teamCode: joinTeam.replace(/[\s-]/g, '').toUpperCase() });
			code = result.code ?? ''; token = result.token ?? ''; team = result.teamCode ?? '';
			apply(result);
			for (const doc of docs) seen.add(doc.id);
		} catch (e) { roomError = (e as Error).message; } finally { busy = false; }
	}
	async function tickRoom() {
		if (!token || polling || busy) return;
		// A hidden page only calls the server if it has flow changes to publish.
		if (document.hidden && !share) return;
		const session = token;
		polling = true;
		try {
			if (share) resolvePendingAction($nodes);
			const flow = share ? summarize($nodes) : null;
			const snap = JSON.stringify(flow);
			if (share && new TextEncoder().encode(snap).byteLength > 165_000) throw new Error('This flow is too large to share live.');
			const update = Boolean(team && (share || lastSnapshot) && snap !== lastSnapshot);
			const state = await (update ? api('snapshot', { flow }) : api());
			if (session !== token) return;
			if (update) lastSnapshot = snap;
			apply(state); roomError = '';
			if (auto && aiAllowed && !aiBusy && access && !preflow) {
				const next = docs.find(d => !ownIds.has(d.id) && !seen.has(d.id));
				if (next) { seen.add(next.id); void flowDoc(next); }
			}
		} catch (e) { if (session === token) roomError = (e as Error).message; }
		finally { polling = false; }
	}
	onMount(() => {
		const timer = setInterval(tickRoom, 3000);
		return () => clearInterval(timer);
	});
	async function leave() {
		busy = true;
		try { await api('leave'); }
		catch (e) { roomError = (e as Error).message; return; }
		finally { busy = false; }
		code = ''; token = ''; version = ''; team = ''; docs = []; partners = []; share = false; auto = false;
		lastSnapshot = ''; roomError = ''; joinCode = ''; joinTeam = ''; preflow = ''; preflowDoc = ''; activeDoc = '';
		seen = new Set(); ownIds = new Set();
	}
	async function loadFile(event: Event, kind: 'drop' | 'blocks') {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			const text = await documentText(file);
			if (!text) throw new Error('No readable text in that file.');
			if (kind === 'drop') { dropName = file.name; dropText = text; roomError = ''; }
			else { blocks = splitBlocks(text); blockName = file.name; selected = new Set(); prepError = ''; draft = ''; }
		} catch (e) { if (kind === 'drop') roomError = (e as Error).message; else prepError = (e as Error).message; }
		finally { input.value = ''; }
	}
	async function drop() {
		busy = true; roomError = '';
		try { apply(await api('drop', { name: dropName, text: dropText })); dropName = ''; dropText = ''; roomStatus = 'Speech shared with the room.'; }
		catch (e) { roomError = (e as Error).message; }
		finally { busy = false; }
	}
	async function flowDoc(doc: Doc) {
		const session = token;
		aiBusy = true; aiStatus = `Pre-flowing ${doc.name}…`; preflow = ''; preflowDoc = doc.name;
		try { const text = await askPrep('preflow', doc.text, access); if (session === token) { preflow = text; aiStatus = 'Draft ready. Check it against the speech before importing.'; } }
		catch (e) { aiStatus = (e as Error).message; }
		finally { aiBusy = false; }
	}
	function importFlow() {
		const lines = preflow.split(/\n/).map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 25);
		if (!lines.length) return;
		resolvePendingAction($nodes);
		const existing = $selectedFlowId ? $nodes[$selectedFlowId]?.value : null;
		const id = newFlowId();
		const actions: ActionBundle = [{ tag: 'add', parent: 'root', id, index: $nodes.root.children.length, value: { tag: 'flow', content: `Pre-flow: ${preflowDoc}`.slice(0, 96), columns: existing?.columns ?? ['Case', 'Response', 'Reply', 'Summary', 'Final Focus'], invert: existing?.invert ?? false } }];
		lines.forEach((content, index) => actions.push({ tag: 'add', parent: id, id: newBoxId(), index, value: { tag: 'box', flowId: id, content: content.slice(0, 1000) } }));
		doActionBundle(actions, 'root');
		if (!$nodes[id]) return;
		$selectedFlowId = id;
		$focusId = null;
		preflow = '';
		dialog.close();
	}
	async function generateSpeech() {
		aiBusy = true; prepError = ''; draft = '';
		try { draft = await askPrep('speech', localOutline, access); }
		catch (e) { prepError = (e as Error).message; }
		finally { aiBusy = false; }
	}
	async function generateAnalytics() {
		const target = analyticsTarget;
		aiBusy = true; aiStatus = ''; analyticsText = '';
		try { const text = await askPrep('analytics', target, access); if (analyticsTarget === target) analyticsText = text; }
		catch (e) { aiStatus = (e as Error).message; }
		finally { aiBusy = false; }
	}
	function toggleBlock(index: number) {
		if (selected.has(index)) selected.delete(index);
		else selected.add(index);
		selected = new Set(selected); draft = '';
	}
	async function copy(text: string) {
		try { await navigator.clipboard.writeText(text); copied = true; setTimeout(() => copied = false, 2000); }
		catch { copied = false; }
	}
	function downloadText(doc: Doc) {
		const url = URL.createObjectURL(new Blob([doc.text], { type: 'text/plain' }));
		const a = document.createElement('a');
		a.href = url; a.download = doc.name.replace(/\.(docx|md|txt)$/i, '') + '.txt'; a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
</script>

<dialog bind:this={dialog} aria-labelledby="round-title">
	<header><div><p class="eyebrow">FLOWER / ROUND TOOLS</p><h2 id="round-title">Round Desk</h2></div><button class="quiet" type="button" on:click={() => dialog.close()}>Close</button></header>
	<nav aria-label="Round tools">
		<button class:active={tab === 'room'} on:click={() => tab = 'room'}>Speech drop</button>
		<button class:active={tab === 'partner'} on:click={() => tab = 'partner'}>Partner flow</button>
		<button class:active={tab === 'prep'} on:click={() => tab = 'prep'}>Speech builder</button>
		{#if analyticsTarget}<button class:active={tab === 'analytics'} on:click={() => tab = 'analytics'}>Analytics</button>{/if}
	</nav>
	<div class="body">
	{#if tab === 'room'}
		{#if !code}
			<p>Open one room for this round. Everyone with the round code can read dropped speeches. Only people with the separate partner code can see flows you choose to share.</p>
			<label>Display name <input bind:value={name} maxlength="30" placeholder="e.g. Alex" /></label>
			<button class="primary" disabled={busy || !name.trim()} on:click={() => join(true)}>Create round</button>
			<div class="card join"><label>Round code <input bind:value={joinCode} maxlength="28" /></label><label>Partner code <small>(team only)</small><input bind:value={joinTeam} maxlength="28" /></label><button disabled={busy || !name.trim() || !joinCode.trim()} on:click={() => join(false)}>Join round</button></div>
		{:else}
			<div class="card">
				<div class="row"><strong>Round code</strong><code>{code}</code><button on:click={() => copy(code)}>Copy round code</button></div>
				{#if team}<div class="row"><strong>Partner code</strong><code>{team}</code><button on:click={() => copy(team)}>Copy partner code</button></div><small>Keep the partner code within your team.</small>{/if}
				<button class="quiet" disabled={busy} on:click={leave}>Leave round</button>
			</div>
			<div class="card">
				<h3>Drop a speech</h3><label>Choose .docx, .txt or .md <input type="file" accept=".docx,.txt,.md" on:change={(e) => loadFile(e, 'drop')} /></label><label>Title <input bind:value={dropName} maxlength="100" /></label><label>Speech text <textarea bind:value={dropText} rows="4" maxlength="24000" placeholder="Paste or upload a speech"></textarea></label>
				<button class="primary" disabled={busy || !dropText.trim() || !dropName.trim() || dropText.length > 24000} on:click={drop}>Share speech with room</button>
			</div>
			<h3>Room speeches <small>({docs.length})</small></h3>
			{#if !docs.length}<p>No speeches have been dropped yet.</p>{/if}
			{#each docs as doc (doc.id)}
				<article class="card"><div class="row"><strong>{doc.name}</strong><small>by {doc.author}</small></div><div class="row"><button on:click={() => activeDoc = activeDoc === doc.id ? '' : doc.id}>{activeDoc === doc.id ? 'Hide speech' : 'Read speech'}</button><button on:click={() => downloadText(doc)}>Download text</button><button disabled={!access || !aiAllowed || aiBusy} on:click={() => flowDoc(doc)}>AI pre-flow</button></div>{#if activeDoc === doc.id}<pre>{doc.text}</pre>{/if}</article>
			{/each}
			<label class="check"><input type="checkbox" bind:checked={auto} on:change={() => { if (auto) for (const doc of docs) seen.add(doc.id); }} disabled={!aiAllowed || !access} /> Auto-draft a pre-flow for new speeches other people drop</label>
			{#if preflow}<div class="card"><h3>Review pre-flow: {preflowDoc}</h3><label>One argument per line <textarea rows="7" bind:value={preflow}></textarea></label><div class="row"><button class="primary" on:click={importFlow}>Import as new flow tab</button><button on:click={() => { preflow = ''; aiStatus = ''; }}>Dismiss draft</button></div></div>{/if}
		{/if}
		{#if roomError}<p class="error" role="alert">{roomError}</p>{/if}
		{#if roomStatus}<p role="status">{roomStatus}</p>{/if}
	{:else if tab === 'partner'}
		{#if !team}<p>Join your round with the partner code to see team-only notes. The round code alone only shares speech documents.</p>
		{:else}
			<label class="check"><input type="checkbox" bind:checked={share} /> Share my flow with partners in this round</label>
			<p class="muted">Read-only notes refresh about every three seconds while your partner's app is open. A possible gap means no response was entered in the next column, not that a speech dropped the argument.</p>
			{#if roomError}<p class="error" role="alert">{roomError}</p>{/if}
			{#if !partners.length}<p>No partner is sharing a flow yet.</p>{/if}
			{#each partners as partner}
				<article class="card partner"><h3>{partner.name}</h3><small>Last change: {new Date(partner.updated).toLocaleTimeString()}</small>
				{#if !partner.flow.length}<p>No notes yet.</p>{/if}
				{#each partner.flow as note}
					<p class="note" style:margin-left={`${Math.min(note.depth - 1, 4) * 0.7}rem`}><strong>{note.tab} / {note.speech}</strong> {note.text} {#if note.prep}<span class="chip">{note.prep}</span>{/if} {#if note.gap}<span class="chip gap">Possible gap</span>{/if}</p>
				{/each}</article>
			{/each}
		{/if}
	{:else if tab === 'prep'}
		<p>Right-click flow boxes to mark them <strong>Extend</strong>, <strong>Read</strong>, or <strong>Drop</strong>. Unmarked and dropped notes stay out of the draft.</p>
		<div class="card"><strong>{scoped.length} flow note{scoped.length === 1 ? '' : 's'} selected</strong><label>Upload a block file (.docx, .txt or .md)<input type="file" accept=".docx,.txt,.md" on:change={(e) => loadFile(e, 'blocks')} /></label>
		{#if blockName}<small>{blockName}. Blank lines or lines of three dashes separate blocks.</small>{/if}
		{#each blocks as block, i}
			<label class="check block"><input type="checkbox" checked={selected.has(i)} on:change={() => toggleBlock(i)} /> <span>{block}</span></label>
		{/each}</div>
		{#if localOutline}
			<div class="card"><h3>{draft ? 'AI speech draft' : 'Local speech outline'}</h3><textarea aria-label="Speech draft" rows="10" value={draft || localOutline} readonly></textarea><div class="row"><button on:click={() => copy(draft || localOutline)}>Copy draft</button><button disabled={aiBusy || !access || !aiAllowed} class="primary" on:click={generateSpeech}>Generate AI speech</button></div></div>
		{/if}
		{#if prepError}<p class="error" role="alert">{prepError}</p>{/if}
	{:else}
		<div class="card"><h3>Generate analytics</h3><p class="target">{analyticsTarget}</p><button class="primary" disabled={aiBusy || !access || !aiAllowed} on:click={generateAnalytics}>Generate responses</button></div>
		{#if analyticsText}<div class="card"><textarea aria-label="Generated analytics" rows="9" bind:value={analyticsText}></textarea><button on:click={() => copy(analyticsText)}>Copy responses</button></div>{/if}
	{/if}
	{#if tab !== 'partner'}
		<details class="card" open={tab === 'analytics' && !aiAllowed}>
			<summary>AI setup and privacy</summary>
			<p class="muted">Optional. An AI request sends the selected speech or prep text to OpenAI. Only turn this on for material you are allowed to share, and check your tournament's AI rules.</p>
			<label>AI access code from your server admin<input type="password" autocomplete="off" bind:value={access} /></label>
			<label class="check"><input type="checkbox" bind:checked={aiAllowed} on:change={() => { if (!aiAllowed) auto = false; }} /> Allow sending selected material to the AI provider</label>
		</details>
		{#if aiStatus}<p role="status">{aiStatus}</p>{/if}
	{/if}
	{#if copied}<p role="status">Copied.</p>{/if}
	</div>
</dialog>

<style>
	dialog { box-sizing:border-box; border:1px solid var(--background-active); background:var(--background); color:var(--text); border-radius:18px; width:min(720px, calc(100vw - 24px)); max-height:min(88dvh, 880px); padding:0; letter-spacing:.01em; }
	dialog::backdrop { background:rgba(15,18,34,.54); }
	header { padding:16px 20px 12px; display:flex; align-items:center; justify-content:space-between; gap:10px; background:var(--background); }
	header h2 { font-size:1.5rem; font-weight:700; }
	.eyebrow { margin:0 0 4px; font-size:.68rem; font-weight:700; letter-spacing:.16em; color:var(--text-accent); }
	nav { display:flex; flex-wrap:wrap; padding:0 20px 12px; gap:6px; border-bottom:1px solid var(--background-active); }
	.body { padding:4px 20px 20px; line-height:1.5; }
	button { color:var(--text); background:var(--background-indent); border:1px solid transparent; border-radius:8px; cursor:pointer; padding:6px 10px; line-height:1.5; }
	button:hover:not(:disabled) { border-color:var(--text-accent); }
	button:disabled { opacity:.45; cursor:not-allowed; }
	button.active, button.primary { background:var(--brand); color:white; font-weight:700; }
	button.quiet { background:transparent; border-color:var(--background-active); }
	input:not([type=checkbox]), textarea { display:block; box-sizing:border-box; width:100%; padding:7px 9px; border:1px solid var(--background-active); border-radius:7px; color:var(--text); background:var(--background); margin:3px 0 7px; }
	textarea { resize:vertical; }
	label { display:block; font-size:.88rem; margin:6px 0; }
	.check { display:flex; align-items:flex-start; gap:7px; }
	.check input { flex:none; margin-top:4px; accent-color:var(--brand); }
	.card { background:var(--background-secondary); border:1px solid var(--background-active); border-radius:11px; padding:10px 12px; margin:10px 0; }
	.join, .row { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
	.join label { flex:1 1 135px; }
	.row + .row { margin-top:6px; }
	.card > button.quiet { display:block; margin-top:8px; }
	h3 { margin:7px 0 4px; font-size:1rem; }
	small, .muted { color:var(--text); opacity:.75; }
	.error { color:#ad2043; font-weight:700; }
	pre, .target, .block span { white-space:pre-wrap; overflow-wrap:anywhere; }
	pre { max-height:235px; overflow:auto; padding:8px; border:1px solid var(--background-active); }
	.note { overflow-wrap:anywhere; border-left:2px solid var(--background-active); padding-left:8px; margin:7px 0; }
	.note strong { font-size:.75rem; }
	.chip { font-size:.72rem; padding:1px 5px; border-radius:6px; border:1px solid var(--background-active); }
	.gap { color:#7d440d; background:#ffebca; }
	.block { padding:6px; background:var(--background); border-radius:5px; }
	summary { cursor:pointer; }
	code { overflow-wrap:anywhere; }
	@media (max-width:700px) {
		/* Bottom sheet with the tabs under the thumb. */
		dialog { width:100vw; max-width:100vw; height:92dvh; max-height:92dvh; margin:auto 0 0; border-radius:20px 20px 0 0; border-bottom:0; }
		dialog[open] { display:flex; flex-direction:column; animation:rise var(--transition-speed) ease-out; }
		header { padding:12px 14px 8px; }
		.body { order:2; flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:4px 14px 16px; }
		nav { order:3; flex-wrap:nowrap; padding:8px 10px calc(8px + env(safe-area-inset-bottom)); border-top:1px solid var(--background-active); border-bottom:0; }
		nav button { flex:1; min-height:52px; font-size:.86rem; line-height:1.2; }
		button { min-height:46px; padding:10px 14px; }
		header button { min-height:44px; }
		.primary { width:100%; }
		input:not([type=checkbox]), textarea { font-size:16px; min-height:46px; }
		input[type=checkbox] { width:22px; height:22px; }
		.check { min-height:44px; align-items:center; }
		summary { min-height:44px; display:flex; align-items:center; }
		.join label { flex-basis:100%; }
	}
	@keyframes rise { from { transform:translateY(40px); opacity:0; } to { transform:none; opacity:1; } }
	@media (prefers-reduced-motion: reduce) { dialog[open] { animation:none; } }
</style>
