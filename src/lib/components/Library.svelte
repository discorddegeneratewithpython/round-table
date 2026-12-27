<script lang="ts">
	import {
		savedNodesDatas,
		loadSavedNodes,
		downloadSavedNodes,
		deleteNodes,
		openKey,
		saveOpenWork,
		unsetFlowKey,
		copySaved,
		refreshSaved,
		saveNodes,
		type SavedNodesData
	} from '$lib/models/autoSave';
	import {
		library,
		openFolder,
		addFolder,
		renameFolder,
		removeFolder,
		fileFlow,
		renameFlow,
		forgetFlow,
		folderPath,
		type Library
	} from '$lib/models/library';
	import { nodes, newNodes, sideDocText } from '$lib/models/store';
	import { selectedFlowId, focusId } from '$lib/models/focus';
	import { addNewFlow, replaceNodes } from '$lib/models/nodeDecorateAction';
	import { getDebateStyleFlow, type DebateTemplateKey } from '$lib/models/debateStyle';
	import { get } from 'svelte/store';

	export let tutorial: () => void;

	let search = '';
	let sort: 'recent' | 'name' = 'recent';
	// the card or folder whose options are open, and the name being typed
	let menu = '';
	let naming = '';
	let typed = '';
	let over = '';

	const nameOf = (l: Library, key: string, data: SavedNodesData) =>
		l.names[key] ||
		[...new Set(data.flowInfos.map((f) => f.content.trim()).filter(Boolean))].join(' · ') ||
		'Untitled flow';

	$: here = $openFolder && $library.folders[$openFolder] ? $openFolder : null;
	$: query = search.trim().toLowerCase();
	$: files = Object.entries($savedNodesDatas)
		.map(([key, data]) => ({ key, data, name: nameOf($library, key, data), at: $library.folders[$library.place[key]] ? $library.place[key] : null }))
		.filter((f) =>
			// a search looks everywhere, not just in this folder
			query
				? [f.name, ...f.data.flowInfos.map((i) => i.content)].join(' ').toLowerCase().includes(query)
				: f.at === here
		)
		.sort((a, b) =>
			sort === 'name'
				? a.name.localeCompare(b.name, undefined, { numeric: true })
				: new Date(b.data.modified).getTime() - new Date(a.data.modified).getTime()
		);
	$: folders = Object.entries($library.folders)
		.filter(([, f]) => (query ? f.name.toLowerCase().includes(query) : f.parent === here))
		.sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { numeric: true }));
	$: allFolders = Object.keys($library.folders)
		.map((id) => ({ id, path: folderPath($library, id) }))
		.sort((a, b) => a.path.localeCompare(b.path));
	$: trail = (() => {
		const steps: { id: string; name: string }[] = [];
		for (let id = here; id && $library.folders[id] && steps.length < 20; id = $library.folders[id].parent)
			steps.unshift({ id, name: $library.folders[id].name });
		return steps;
	})();
	const count = (l: Library, id: string, saved: object) =>
		Object.keys(saved).filter((k) => l.place[k] === id).length +
		Object.values(l.folders).filter((f) => f.parent === id).length;

	const when = (date: string) => {
		const d = new Date(date);
		return d.toDateString() === new Date().toDateString()
			? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	};

	function go(id: string | null) {
		openFolder.set(id);
		search = '';
		menu = naming = '';
	}
	function enter() {
		const first = get(nodes).root.children[0] ?? null;
		selectedFlowId.set(first);
		// the title is where typing should go
		focusId.set(first);
	}
	function open(key: string) {
		// never swap away from work the browser couldn't save
		if (key !== openKey() && !saveOpenWork()) return;
		if (key !== openKey() || !get(nodes).root.children.length)
			if (!loadSavedNodes(key, true)) return refreshSaved();
		enter();
	}
	function create(which: DebateTemplateKey) {
		const style = getDebateStyleFlow(which);
		if (!style || !saveOpenWork()) return;
		unsetFlowKey();
		sideDocText.set('');
		focusId.set(null);
		replaceNodes(newNodes());
		addNewFlow(0, style, false);
		saveNodes(get(nodes), '');
		const key = openKey();
		if (key && here) fileFlow(key, here);
		enter();
	}
	function duplicate(key: string, name: string) {
		const copy = copySaved(key);
		if (!copy) return;
		renameFlow(copy, `${name} (copy)`);
		fileFlow(copy, $library.place[key] ?? null);
		menu = '';
	}
	function remove(key: string, name: string) {
		if (!confirm(`Delete "${name}" for good?`)) return;
		if (key === openKey()) {
			unsetFlowKey();
			selectedFlowId.set(null);
			replaceNodes(newNodes());
		}
		deleteNodes(key);
		forgetFlow(key);
		menu = '';
	}
	function startNaming(id: string, current: string) {
		naming = id;
		typed = current;
		menu = '';
	}
	function saveName() {
		const name = typed.trim().slice(0, 80);
		if (naming === 'new') {
			if (name) addFolder(name, here);
		} else if ($library.folders[naming]) {
			if (name) renameFolder(naming, name);
		} else renameFlow(naming, name);
		naming = '';
	}
	function drop(event: DragEvent, folder: string | null) {
		over = '';
		const key = event.dataTransfer?.getData('text/x-flow');
		if (!key) return;
		event.preventDefault();
		event.stopPropagation();
		fileFlow(key, folder);
	}
	const holds = (e: DragEvent, id: string) => {
		if (!e.dataTransfer?.types.includes('text/x-flow')) return;
		e.preventDefault();
		over = id;
	};
	const upload = () => document.getElementById('uploadId')?.click();
	const focus = (node: HTMLInputElement) => {
		node.focus();
		node.select();
	};
</script>

<svelte:window
	on:keydown={(e) => e.key === 'Escape' && (menu || naming) && (menu = naming = '')}
	on:click={(e) => menu && e.target instanceof Element && e.target.isConnected && !e.target.closest('.card') && (menu = '')}
/>

<div class="library">
	<header>
		<h1>saved flows</h1>
		<div class="actions">
			<button type="button" class="neg" on:click={() => create('secondary')}>+ Neg flow</button>
			<button type="button" class="aff" on:click={() => create('primary')}>+ Aff flow</button>
			<button type="button" on:click={() => startNaming('new', '')}>+ Folder</button>
			<button type="button" on:click={upload}>Upload</button>
			<button type="button" on:click={tutorial}>Tutorial</button>
		</div>
		<div class="find">
			<input type="search" aria-label="Search flows" placeholder="Search all flows" bind:value={search} />
			<select aria-label="Sort by" bind:value={sort}><option value="recent">Recent</option><option value="name">Name</option></select>
		</div>
		<nav aria-label="Folder path">
			<button type="button" class:over={over === 'top'} on:click={() => go(null)} on:dragover={(e) => holds(e, 'top')} on:dragleave={() => (over = '')} on:drop={(e) => drop(e, null)}>My flows</button>
			{#each trail as step}
				<span aria-hidden="true">›</span>
				<button type="button" class:over={over === `p${step.id}`} on:click={() => go(step.id)} on:dragover={(e) => holds(e, `p${step.id}`)} on:dragleave={() => (over = '')} on:drop={(e) => drop(e, step.id)}>{step.name}</button>
			{/each}
		</nav>
	</header>

	<div class="view">
		{#if naming === 'new'}
			<form class="card" on:submit|preventDefault={saveName}>
				<input aria-label="Folder name" placeholder="Folder name" bind:value={typed} use:focus />
				<button type="submit">Create</button><button type="button" on:click={() => (naming = '')}>Cancel</button>
			</form>
		{/if}
		{#each folders as [id, folder] (id)}
			<div class="card folder" class:over={over === id} role="group" aria-label="Folder {folder.name}" on:dragover={(e) => holds(e, id)} on:dragleave={() => (over = '')} on:drop={(e) => drop(e, id)}>
				{#if naming === id}
					<form on:submit|preventDefault={saveName}><input aria-label="New name" bind:value={typed} use:focus /><button type="submit">Save</button></form>
				{:else}
					<div class="line">
						<button type="button" class="main" on:click={() => go(id)}>
							<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M3 5h6l2 2h10v12H3z" /></svg>
							<strong>{folder.name}</strong><small>{count($library, id, $savedNodesDatas)} inside</small>
						</button>
						<button type="button" class="more" aria-label="Options for {folder.name}" aria-expanded={menu === id} on:click={() => (menu = menu === id ? '' : id)}>⋯</button>
					</div>
					{#if menu === id}
						<div class="menu">
							<button type="button" on:click={() => startNaming(id, folder.name)}>Rename</button>
							<button type="button" on:click={() => { removeFolder(id); menu = ''; }}>Remove folder, keep flows</button>
						</div>
					{/if}
				{/if}
			</div>
		{/each}
		{#each files as file (file.key)}
			<div class="card" role="group" aria-label="Flow {file.name}" draggable={naming !== file.key} on:dragstart={(e) => e.dataTransfer?.setData('text/x-flow', file.key)}>
				{#if naming === file.key}
					<form on:submit|preventDefault={saveName}><input aria-label="New name" bind:value={typed} use:focus /><button type="submit">Save</button></form>
				{:else}
					<div class="line">
						<button type="button" class="main" on:click={() => open(file.key)}>
							<strong>{file.name}</strong>
							<small>{when(file.data.modified)}{file.key === openKey() && $nodes.root.children.length ? ' · open now' : ''}{query && file.at ? ` · in ${folderPath($library, file.at)}` : ''}</small>
							<span class="tabs">{#each file.data.flowInfos.slice(0, 6) as info}<span class:palette-accent={!info.invert} class:palette-accent-secondary={info.invert}>{info.content.trim() || (info.invert ? 'Neg' : 'Aff')}</span>{/each}{#if file.data.flowInfos.length > 6}<span>+{file.data.flowInfos.length - 6}</span>{/if}</span>
						</button>
						<button type="button" class="more" aria-label="Options for {file.name}" aria-expanded={menu === file.key} on:click={() => (menu = menu === file.key ? '' : file.key)}>⋯</button>
					</div>
					{#if menu === file.key}
						<div class="menu">
							<button type="button" on:click={() => startNaming(file.key, file.name)}>Rename</button>
							<label>Move to
								<select value={file.at ?? ''} on:change={(e) => { fileFlow(file.key, e.currentTarget.value || null); menu = ''; }}>
									<option value="">My flows</option>
									{#each allFolders as f}<option value={f.id}>{f.path}</option>{/each}
								</select>
							</label>
							<button type="button" on:click={() => duplicate(file.key, file.name)}>Make a copy</button>
							<button type="button" on:click={() => downloadSavedNodes(file.key, file.name)}>Download</button>
							<button type="button" on:click={() => remove(file.key, file.name)}>Delete</button>
						</div>
					{/if}
				{/if}
			</div>
		{/each}
		{#if !folders.length && !files.length && naming !== 'new'}
			<p class="empty">{query ? 'Nothing matches that.' : 'This folder is empty.'}</p>
		{/if}
		<p class="note">Kept in this browser until you delete them. Clearing site data erases them, so download the ones that matter.</p>
	</div>
</div>

<style>
	.library { display: flex; flex-direction: column; height: 100%; width: 100%; min-width: 0; box-sizing: border-box; background: var(--background); border-radius: var(--border-radius); color: var(--text); }
	header { display: flex; flex-direction: column; gap: 8px; padding: 12px 12px 8px; }
	h1 { margin: 0; line-height: 1.1em; }
	.actions, nav, .menu { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
	.find { display: flex; gap: 6px; }
	.find input { flex: 1; min-width: 0; }
	.view { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); align-content: start; gap: 8px; padding: 4px 12px 40vh; }
	button, input, select { font: inherit; font-size: 0.9rem; color: var(--text); background: var(--background-indent); border: 1px solid transparent; border-radius: 8px; padding: 7px 10px; box-sizing: border-box; }
	button { cursor: pointer; }
	button:hover { border-color: var(--table-text); }
	.actions .aff { color: var(--text-accent); }
	.actions .neg { color: var(--text-accent-secondary); }
	nav button { background: none; padding: 3px 6px; }
	.card { border: 1px solid var(--background-active); border-radius: 10px; padding: 6px; min-width: 0; }
	.over { outline: 2px solid var(--table-text); }
	form { display: flex; gap: 6px; }
	form input { flex: 1; min-width: 0; }
	.line { display: flex; align-items: flex-start; gap: 4px; }
	.main { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; text-align: left; background: none; overflow-wrap: anywhere; }
	.folder .main { flex-direction: row; align-items: center; gap: 8px; color: var(--table-text); }
	.folder .main strong { color: var(--text); }
	.more { background: none; }
	small { color: var(--text-weak); }
	.tabs { display: flex; flex-wrap: wrap; gap: 4px; }
	.tabs span { font-size: 0.75rem; padding: 1px 7px; border-radius: 6px; background: var(--this-background-indent, var(--background-indent)); color: var(--this-text, var(--text)); }
	.menu { padding: 8px 4px 2px; border-top: 1px solid var(--background-active); margin-top: 6px; }
	.empty, .note { grid-column: 1 / -1; color: var(--text-weak); margin: 4px 0; }
	.note { font-size: 0.8rem; }
</style>
