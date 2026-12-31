<script lang="ts">
	import { engine } from '$lib/beta/engine';
	import {
		savedNodesDatas,
		loadSavedNodes,
		downloadSavedNodes,
		deleteNodes,
		openKey,
		saveOpenWork,
		unsetFlowKey,
		copySaved,
		saveNodes,
		refreshSaved,
		restoreVersion,
		importFlow,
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
		inTrash,
		flowInTrash,
		isWithin,
		moveItems,
		starItems,
		trashItems,
		restoreItems,
		colorFolder,
		destroyFolders,
		nextRound,
		type Library
	} from '$lib/models/library';
	import { downloadSelection } from '$lib/models/backup';
	import TournamentPanel from './TournamentPanel.svelte';
	import { desktop } from '$lib/models/desktop';
	import { readVersions, addVersion, type Version } from '$lib/models/versions';
	import { markOpened, readOpened } from '$lib/models/opened';
	import { nodes, newNodes, sideDocText } from '$lib/models/store';
	import { selectedFlowId, focusId } from '$lib/models/focus';
	import { addNewFlow, replaceNodes } from '$lib/models/nodeDecorateAction';
	import { getDebateStyleFlow, type DebateTemplateKey } from '$lib/models/debateStyle';
	import { get } from 'svelte/store';
	import { tick } from 'svelte';

	export let tutorial: () => void;
	const history_ = typeof window !== 'undefined' ? window.history : (undefined as unknown as History);

	const colors = ['#8b5cf6', '#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899'];
	const remembered = (key: string, fallback: string) =>
		(typeof localStorage !== 'undefined' && localStorage.getItem(key)) || fallback;

	let view: 'mine' | 'starred' | 'trash' = 'mine';
	let history = '';
	let versions: Version[] = [];
	let search = '';
	let sort = remembered('librarySort', 'recent');
	let layout = remembered('libraryLayout', 'grid');
	$: if (typeof localStorage !== 'undefined') {
		try {
			localStorage.setItem('librarySort', sort);
			localStorage.setItem('libraryLayout', layout);
		} catch {
			// a full browser only forgets the preference
		}
	}
	let menu = '';
	let details = '';
	let naming = '';
	let typed = '';
	let over = '';
	let selecting = false;
	let picked: string[] = [];
	let done: { text: string; undo: () => void } | null = null;
	let searchBox: HTMLInputElement;

	const nameOf = (l: Library, key: string, data: SavedNodesData) =>
		l.names[key] ||
		[...new Set(data.flowInfos.map((f) => f.content.trim()).filter(Boolean))].join(' · ') ||
		'Untitled flow';

	// everything typed in a flow, read once per edit, so search can look inside
	const cache = new Map<string, { modified: string; text: string }>();
	function textOf(key: string, modified: string) {
		const hit = cache.get(key);
		if (hit?.modified === modified) return hit.text;
		let text = '';
		try {
			const data = JSON.parse(localStorage.getItem(key) || '{}');
			const all = Object.values(
				(data.nodes ?? data) as Record<string, { value?: { content?: unknown } }>
			);
			text = all
				.map((n) => (typeof n?.value?.content === 'string' ? n.value.content : ''))
				.filter(Boolean)
				.join(' · ');
		} catch {}
		cache.set(key, { modified, text });
		return text;
	}
	function excerpt(text: string, q: string) {
		const at = text.toLowerCase().indexOf(q);
		return at < 0
			? ''
			: (at > 30 ? '…' : '') + text.slice(Math.max(0, at - 30), at + q.length + 40);
	}
	$: here =
		$openFolder && $library.folders[$openFolder] && !inTrash($library, $openFolder)
			? $openFolder
			: null;
	$: kind = here ? $library.folders[here]?.kind : undefined;
	$: query = search.trim().toLowerCase();
	$: searching = !!query;
	$: all = Object.entries($savedNodesDatas).map(([key, data]) => ({
		key,
		data,
		name: nameOf($library, key, data),
		at: $library.folders[$library.place[key]] ? $library.place[key] : null,
		gone: flowInTrash($library, key)
	}));
	$: files = all
		.filter((f) => {
			if (view === 'trash')
				return (
					!!$library.trash[f.key] &&
					!inTrash($library, f.at) &&
					f.name.toLowerCase().includes(query)
				);
			if (f.gone) return false;
			if (query) return `${f.name} ${textOf(f.key, f.data.modified)}`.toLowerCase().includes(query);
			if (view === 'starred') return !!$library.stars[f.key];
			return searching || f.at === here;
		})
		.sort((a, b) =>
			sort === 'name'
				? a.name.localeCompare(b.name, undefined, { numeric: true })
				: sort === 'opened'
				? lastOpened(b) - lastOpened(a)
				: sort === 'created'
				? new Date(b.data.created).getTime() - new Date(a.data.created).getTime()
				: new Date(b.data.modified).getTime() - new Date(a.data.modified).getTime()
		);
	$: listed = files;
	$: folders = Object.entries($library.folders)
		.filter(([id, f]) => {
			if (view === 'trash')
				return !!f.trashed && !inTrash($library, f.parent) && f.name.toLowerCase().includes(query);
			if (inTrash($library, id)) return false;
			if (query) return f.name.toLowerCase().includes(query);
			return view === 'starred' ? !!$library.stars[id] : f.parent === here;
		})
		.sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { numeric: true }));
	$: allFolders = Object.keys($library.folders)
		.filter((id) => !inTrash($library, id))
		.map((id) => ({ id, path: folderPath($library, id) }))
		.sort((a, b) => a.path.localeCompare(b.path));
	$: trail = (() => {
		const steps: { id: string; name: string }[] = [];
		for (
			let id = here;
			id && $library.folders[id] && steps.length < 40;
			id = $library.folders[id].parent
		)
			steps.unshift({ id, name: $library.folders[id].name });
		return steps;
	})();
	$: shown = [...folders.map(([id]) => id), ...listed.map((f) => f.key)];
	$: chosen = picked.filter((id) => shown.includes(id));
	$: used = all.reduce(
		(n, f) =>
			n + (typeof localStorage === 'undefined' ? 0 : localStorage.getItem(f.key)?.length ?? 0),
		0
	);
	const latest = (list: { key: string; at: string | null; gone: boolean; data: SavedNodesData }[], id: string) =>
		list
			.filter((f) => f.at === id && !f.gone)
			.sort((a, b) => new Date(b.data.modified).getTime() - new Date(a.data.modified).getTime())[0]?.key;
	const count = (l: Library, id: string, list: { at: string | null; gone: boolean }[]) =>
		list.filter((f) => f.at === id && (!f.gone || inTrash(l, id))).length +
		Object.values(l.folders).filter((f) => f.parent === id && (!f.trashed || inTrash(l, id)))
			.length;

	const when = (date: string) => {
		const d = new Date(date);
		return d.toDateString() === new Date().toDateString()
			? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	};
	const size = (chars: number) =>
		chars < 1024
			? `${chars} B`
			: chars < 1048576
			? `${Math.round(chars / 1024)} KB`
			: chars < 1073741824
			? `${(chars / 1048576).toFixed(1)} MB`
			: `${Math.round(chars / 1073741824)} GB`;
	// the beta saves in a database whose limit the browser decides
	let quota = 0;
	if (typeof navigator !== 'undefined')
		navigator.storage
			?.estimate?.()
			.then((e) => (quota = e.quota ?? 0))
			.catch(() => {});

	$: binned = typeof localStorage === 'undefined' ? 0 : trashed($library, all);
	const trashed = (l: Library, list: { key: string; at: string | null }[]) =>
		list.filter((f) => l.trash[f.key] && !inTrash(l, f.at)).length +
		Object.values(l.folders).filter((f) => f.trashed && !inTrash(l, f.parent)).length;
	const sorts = { recent: 'Edited', opened: 'Opened', created: 'Newest', name: 'Name' };
	// "Select" lives in each item's menu, so picking several starts with the one you meant
	function select(id: string) {
		menu = details = history = '';
		selecting = true;
		picked = [id];
	}
	function reset() {
		menu = naming = details = history = '';
		picked = [];
		selecting = false;
	}
	let viewEl: HTMLDivElement;
	const scrolls = new Map<string, number>();
	const depth = (id: string | null) => (id ? folderPath($library, id).split(' / ').length : 0);
	// Move to a folder. Going back up lands where you were scrolled to.
	async function land(id: string | null) {
		const from = here;
		const way = depth(id) < depth(from) ? -1 : 1;
		if (viewEl) scrolls.set(from ?? '', viewEl.scrollTop);
		view = 'mine';
		openFolder.set(id);
		search = '';
		reset();
		await tick();
		if (!viewEl || from === id) return;
		viewEl.scrollTop = way < 0 ? scrolls.get(id ?? '') ?? 0 : 0;
		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
			viewEl.animate?.(
				[{ opacity: 0.3, transform: `translateX(${way * 20}px)` }, { opacity: 1, transform: 'none' }],
				{ duration: 130, easing: 'ease-out' }
			);
	}
	// each step in is also a browser history step, so swiping back walks out
	function go(id: string | null) {
		if (id !== here) {
			history_.replaceState({ ...history_.state, rtFolder: here }, '');
			history_.pushState({ ...history_.state, rtFolder: id }, '');
		}
		void land(id);
	}
	function popped(event: PopStateEvent) {
		if (!event.state || !('rtFolder' in event.state)) return;
		const id = event.state.rtFolder;
		void land(id && $library.folders[id] && !inTrash($library, id) ? id : null);
	}
	$: parent = here ? $library.folders[here]?.parent ?? null : null;
	function show(which: typeof view) {
		view = which;
		search = '';
		reset();
	}
	function enter(type = true) {
		const first = get(nodes).root.children[0] ?? null;
		selectedFlowId.set(first);
		// the title is where typing should go
		focusId.set(type ? first : null);
	}
	const lastOpened = (f: { key: string; data: SavedNodesData }) =>
		opened[f.key] ?? new Date(f.data.modified).getTime();
	const opened = readOpened();
	function open(key: string) {
		// never swap away from work the browser couldn't save
		if (key !== openKey() && !saveOpenWork()) return;
		if (key !== openKey() || !get(nodes).root.children.length)
			if (!loadSavedNodes(key, true)) return refreshSaved();
		markOpened(key);
		// reading comes first on a phone: opening a saved flow doesn't raise the keyboard
		enter(!matchMedia('(pointer: coarse)').matches);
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
		if (key) markOpened(key);
		enter();
	}
	// a round is a folder in the tournament with its first flow already in it
	function newRound(tournament: string, which: DebateTemplateKey) {
		if (!saveOpenWork()) return;
		const name = nextRound($library, tournament);
		openFolder.set(addFolder(name, tournament, 'round'));
		here = $openFolder;
		create(which);
		const key = openKey();
		if (key) renameFlow(key, `${$library.folders[tournament].name}, ${name}`);
	}
	function duplicate(key: string, name: string) {
		const copy = copySaved(key);
		if (!copy) return;
		renameFlow(copy, `${name} (copy)`);
		fileFlow(copy, $library.place[key] ?? null);
		menu = '';
	}
	function showHistory(key: string) {
		history = history === key ? '' : key;
		details = '';
		if (history && saveOpenWork()) versions = readVersions(key);
	}
	function saveVersion(key: string) {
		if (!saveOpenWork()) return;
		const data = localStorage.getItem(key);
		if (data) addVersion(key, data, true);
		versions = readVersions(key);
	}
	function restore(key: string, at: string) {
		if (!saveOpenWork() || !restoreVersion(key, at)) return;
		versions = readVersions(key);
		done = {
			text: 'Restored. What you had is now the top version.',
			undo: () => restoreVersion(key, versions[0].at)
		};
		reset();
	}
	function copyVersion(key: string, name: string, data: string) {
		const copy = importFlow(data);
		if (!copy) return;
		renameFlow(copy, `${name} (old version)`);
		fileFlow(copy, $library.place[key] ?? null);
		reset();
	}
	// the board must not keep saving into something that was just thrown out
	function letGo(gone: (key: string) => boolean) {
		const key = openKey();
		if (!key || !gone(key)) return;
		unsetFlowKey();
		selectedFlowId.set(null);
		replaceNodes(newNodes());
	}
	const label = (ids: string[]) =>
		ids.length > 1
			? `${ids.length} items`
			: `"${$library.folders[ids[0]]?.name ?? all.find((f) => f.key === ids[0])?.name ?? 'Item'}"`;
	function trash(ids: string[]) {
		if (!ids.length || !saveOpenWork()) return;
		const what = label(ids);
		trashItems(ids);
		letGo((key) => flowInTrash(get(library), key));
		done = { text: `Moved ${what} to trash`, undo: () => restoreItems(ids) };
		reset();
	}
	function move(ids: string[], to: string | null) {
		const moving = ids.filter((id) => !$library.folders[id] || !isWithin($library, to, id));
		if (!moving.length) return;
		const what = label(moving);
		const before = moving.map((id) => ({
			id,
			from: ($library.folders[id] ? $library.folders[id].parent : $library.place[id]) ?? null
		}));
		moveItems(moving, to);
		done = {
			text: `Moved ${what} to ${to ? $library.folders[to]?.name : 'My flows'}`,
			undo: () => before.forEach((b) => moveItems([b.id], b.from))
		};
		reset();
	}
	function destroy(ids: string[]) {
		if (!ids.length || !confirm(`Delete ${label(ids)} for good? This can't be undone.`)) return;
		const inside = destroyFolders(
			ids.filter((id) => $library.folders[id]),
			Object.keys($savedNodesDatas)
		);
		const keys = [...ids.filter((id) => id.startsWith('flow:')), ...inside];
		letGo((key) => keys.includes(key));
		for (const key of keys) {
			deleteNodes(key);
			forgetFlow(key);
		}
		done = null;
		reset();
	}
	function download(ids: string[]) {
		if (!saveOpenWork()) return;
		const tops = ids.filter((id) => $library.folders[id]);
		if (!tops.length && ids.length === 1)
			return downloadSavedNodes(ids[0], all.find((f) => f.key === ids[0])?.name);
		const inside = Object.keys($library.folders).filter(
			(f) => !inTrash($library, f) && tops.some((id) => isWithin($library, f, id))
		);
		const keys = all
			.filter((f) => ids.includes(f.key) || (!f.gone && f.at && inside.includes(f.at)))
			.map((f) => f.key);
		downloadSelection(
			keys,
			inside,
			tops.length === 1 && ids.length === 1 ? $library.folders[tops[0]].name : 'round-table-flows'
		);
	}
	const toggle = (id: string) =>
		(picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
	function startNaming(id: string, current: string) {
		naming = id;
		typed = current;
		menu = '';
	}
	function saveName() {
		const name = typed.trim().slice(0, 80);
		if (naming === 'new') {
			if (name) addFolder(name, here);
		} else if (naming === 'new-tournament') {
			if (name) go(addFolder(name, here, 'tournament'));
		} else if ($library.folders[naming]) {
			if (name) renameFolder(naming, name);
		} else renameFlow(naming, name);
		naming = '';
	}
	const drag = (event: DragEvent, id: string) => {
		const ids = chosen.includes(id) ? chosen : [id];
		event.dataTransfer?.setData('text/x-flow', JSON.stringify(ids));
	};
	function drop(event: DragEvent, folder: string | null) {
		over = '';
		const data = event.dataTransfer?.getData('text/x-flow');
		if (!data) return;
		event.preventDefault();
		event.stopPropagation();
		move(JSON.parse(data), folder);
	}
	const holds = (e: DragEvent, id: string) => {
		if (view === 'trash' || !e.dataTransfer?.types.includes('text/x-flow')) return;
		e.preventDefault();
		over = id;
	};
	// Where the desktop menu should open: the pointer, or under the button that asked.
	let anchor: { x: number; y: number; right?: boolean } | null = null;
	function under(event: Event) {
		const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
		anchor = { x: r.right, y: r.bottom + 4, right: true };
	}
	function float(node: HTMLElement) {
		if (!window.matchMedia('(min-width: 701px)').matches) return;
		const card = node.closest('.card')?.getBoundingClientRect();
		const at = anchor ?? { x: card?.left ?? 8, y: card?.bottom ?? 8 };
		const settle = () => {
			const x = at.right ? at.x - node.offsetWidth : at.x;
			node.style.left = `${Math.max(8, Math.min(x, innerWidth - node.offsetWidth - 8))}px`;
			node.style.top = `${Math.max(8, Math.min(at.y, innerHeight - node.offsetHeight - 8))}px`;
		};
		settle();
		// details and version history make it taller
		const watch = new ResizeObserver(settle);
		watch.observe(node);
		window.addEventListener('resize', settle);
		node.querySelector<HTMLElement>(':scope > button')?.focus({ preventScroll: true });
		return {
			destroy() {
				watch.disconnect();
				window.removeEventListener('resize', settle);
			}
		};
	}
	function walk(event: KeyboardEvent): boolean {
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[event.key];
		if (!step || menu || event.metaKey || event.ctrlKey || event.altKey || !searchBox?.offsetParent)
			return false;
		const target = event.target as HTMLElement;
		const cards = [...document.querySelectorAll<HTMLElement>('.library .view .card .main')];
		const at = cards.indexOf(target);
		const fromSearch = target === searchBox && event.key === 'ArrowDown';
		if (!cards.length || (at < 0 && !fromSearch && target !== document.body)) return false;
		const across = cards.filter(
			(c) => Math.abs(c.getBoundingClientRect().top - cards[0].getBoundingClientRect().top) < 8
		).length;
		const next = at < 0 ? 0 : at + (Math.abs(step) === 2 ? (step / 2) * across : step);
		event.preventDefault();
		if (next < 0) searchBox.focus();
		else cards[Math.min(next, cards.length - 1)].focus();
		return true;
	}
	function context(event: MouseEvent, id: string) {
		if (event.target instanceof HTMLInputElement) return;
		event.preventDefault();
		anchor = { x: event.clientX, y: event.clientY };
		menu = id;
		details = history = '';
	}
	function keys(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			if (menu || naming || selecting) reset();
			else if (here && view === 'mine' && searchBox?.offsetParent) go(parent);
			return;
		}
		if (walk(event)) return;
		const target = event.target as HTMLElement;
		if (
			['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) ||
			target.isContentEditable ||
			!searchBox?.offsetParent
		)
			return;
		if (event.key === '/') {
			event.preventDefault();
			return searchBox.focus();
		}
		const id = target.closest<HTMLElement>('.card')?.dataset.id;
		if (selecting && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
			event.preventDefault();
			picked = [...shown];
		} else if (id && view !== 'trash' && event.key === 'F2')
			startNaming(id, $library.folders[id]?.name ?? all.find((f) => f.key === id)?.name ?? '');
		else if (
			(event.key === 'Delete' || (event.metaKey && event.key === 'Backspace')) &&
			(chosen.length || id)
		) {
			event.preventDefault();
			const ids = chosen.length ? chosen : [id as string];
			view === 'trash' ? destroy(ids) : trash(ids);
		}
	}
	const upload = () => document.getElementById('uploadId')?.click();
	const focus = (node: HTMLInputElement) => {
		node.focus();
		node.select();
	};

	function pinPage(node: HTMLElement) {
		const page = document.documentElement;
		page.classList.add('has-library');
		return {
			destroy() {
				if (![...document.querySelectorAll('.library')].some((other) => other !== node))
					page.classList.remove('has-library');
			}
		};
	}

</script>

<svelte:window
	on:popstate={popped}
	on:keydown={keys}
	on:click={(e) =>
		menu &&
		e.target instanceof Element &&
		e.target.isConnected &&
		!e.target.closest('.card') &&
		(menu = '')}
/>

<div class="library" use:pinPage>
	{#if menu}<button
			type="button"
			class="backdrop"
			tabindex="-1"
			aria-label="Close options"
			on:click|stopPropagation={() => (menu = history = details = '')}
		/>{/if}
	<header>
		<div class="title">
			{#if view !== 'mine'}<button type="button" class="back" on:click={() => go(here)}
					>‹ Flows</button
				>{/if}
			{#if view === 'mine' && here}
				<button
					type="button"
					class="up"
					aria-label="Back"
					title="Back"
					on:click={() => go(parent)}
					><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"
						><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" /></svg
					></button
				>
				<h1 class="here">{$library.folders[here]?.name}</h1>
			{:else}
				<h1>{view === 'mine' ? 'saved flows' : view}</h1>
			{/if}
		</div>
		{#if view === 'mine'}
			<div class="make">
				{#if kind === 'tournament' && here}
					<button type="button" class="new" on:click={() => here && newRound(here, 'primary')}
						>+ New round</button
					>
				{:else}
					<button type="button" class="new" on:click={() => create('primary')}>+ New flow</button>
				{/if}
				<button type="button" class="direct" on:click={() => startNaming('new', '')}
					>+ New folder</button
				>
				{#if !kind}<button
						type="button"
						class="direct"
						on:click={() => startNaming('new-tournament', '')}>+ New tournament</button
					>{/if}
				<button type="button" class="direct" on:click={upload}>Open file</button>
				<div class="card adder">
					<button
						type="button"
						aria-label="Add a folder, tournament or file"
						aria-expanded={menu === 'add'}
						on:click={(e) => {
							under(e);
							menu = menu === 'add' ? '' : 'add';
						}}>{engine ? 'Add folder or file' : 'Add…'}</button
					>
					{#if menu === 'add'}
						<div class="menu" use:float>
							<div class="sheet-head">
								<strong>Add</strong><button type="button" on:click={() => (menu = '')}>Done</button>
							</div>
							<button
								type="button"
								on:click={() => {
									menu = '';
									startNaming('new', '');
								}}>New folder</button
							>
							{#if !kind}<button
									type="button"
									on:click={() => {
										menu = '';
										startNaming('new-tournament', '');
									}}>New tournament</button
								>{/if}
							<button
								type="button"
								on:click={() => {
									menu = '';
									upload();
								}}>Open a file from this device</button
							>
						</div>
					{/if}
				</div>
			</div>
		{/if}
		<div class="find">
			<input
				type="search"
				aria-label="Search flows"
				placeholder="Search flows"
				bind:value={search}
				bind:this={searchBox}
			/>
			{#if view === 'trash' && shown.length && !selecting}<button
					type="button"
					class="danger empty-trash"
					on:click={() => destroy(shown)}>Empty trash</button
				>{/if}
			{#if view !== 'trash'}<button
					type="button"
					class="starred"
					aria-label="Starred only"
					aria-pressed={view === 'starred'}
					on:click={() => (view === 'starred' ? go(here) : show('starred'))}>★</button
				>{/if}
			{#if view !== 'trash'}
				<label class="sort">
					<span aria-hidden="true">⇅ {sorts[sort] ?? 'Edited'}</span>
					<select aria-label="Sort by" bind:value={sort}>
						{#each Object.entries(sorts) as [value, text]}<option {value}>{text}</option>{/each}
					</select>
				</label>
			{/if}
			<!-- a phone shows one column either way, so this is only for wide screens -->
			<button
				type="button"
				class="layout"
				aria-label={layout === 'grid' ? 'List view' : 'Grid view'}
				title={layout === 'grid' ? 'List view' : 'Grid view'}
				on:click={() => (layout = layout === 'grid' ? 'list' : 'grid')}
				>{layout === 'grid' ? '☰' : '▦'}</button
			>
		</div>
		{#if view === 'mine' && trail.length}
			<nav aria-label="Folder path">
				<button
					type="button"
					class:over={over === 'top'}
					on:click={() => go(null)}
					on:dragover={(e) => holds(e, 'top')}
					on:dragleave={() => (over = '')}
					on:drop={(e) => drop(e, null)}>My flows</button
				>
				{#each trail as step}
					<span aria-hidden="true">›</span>
					<button
						type="button"
						class:over={over === `p${step.id}`}
						on:click={() => go(step.id)}
						on:dragover={(e) => holds(e, `p${step.id}`)}
						on:dragleave={() => (over = '')}
						on:drop={(e) => drop(e, step.id)}>{step.name}</button
					>
				{/each}
			</nav>
		{/if}
	</header>

	{#if selecting}
		<div class="bulk" role="toolbar" aria-label="Selected items">
			<button type="button" class="icon" aria-label="Done" title="Done" on:click={reset}
				><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button
			>
			<strong>{chosen.length} selected</strong>
			<button
				type="button"
				class="all"
				on:click={() => (picked = chosen.length === shown.length ? [] : [...shown])}
				>{chosen.length === shown.length && shown.length ? 'None' : 'All'}</button
			>
			{#if view === 'trash'}
				<button
					type="button"
					disabled={!chosen.length}
					on:click={() => {
						restoreItems(chosen);
						reset();
					}}>Restore</button
				>
				<button
					type="button"
					class="danger"
					disabled={!chosen.length}
					on:click={() => destroy(chosen)}>Delete</button
				>
			{:else}
				<label class="icon" title="Move to" class:off={!chosen.length}>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M3 6h6l2 2h10v11H3zM9 13.5h6M12.5 11l2.5 2.5-2.5 2.5" /></svg
					>
					<select
						aria-label="Move selected to"
						disabled={!chosen.length}
						value="-"
						on:change={(e) => move(chosen, e.currentTarget.value || null)}
					>
						<option value="-" disabled>Move to…</option>
						<option value="">My flows</option>
						{#each allFolders.filter((f) => !chosen.some( (id) => isWithin($library, f.id, id) )) as f}<option
								value={f.id}>{f.path}</option
							>{/each}
					</select>
				</label>
				<button
					type="button"
					class="icon"
					aria-label="Star"
					title="Star"
					disabled={!chosen.length}
					on:click={() => {
						starItems(chosen, !chosen.every((id) => $library.stars[id]));
						reset();
					}}
					><svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M12 4l2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.8 5.4-.7z" /></svg
					></button
				>
				<button
					type="button"
					class="icon"
					aria-label="Download"
					title="Download"
					disabled={!chosen.length}
					on:click={() => download(chosen)}
					><svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M12 4v11M7.5 11l4.5 4.500 4.5-4.500M5 20h14" /></svg
					></button
				>
				<button
					type="button"
					class="icon danger"
					aria-label="Trash"
					title="Move to trash"
					disabled={!chosen.length}
					on:click={() => trash(chosen)}
					><svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg
					></button
				>
			{/if}
		</div>
	{/if}

	<div class="view" class:list={layout === 'list'} bind:this={viewEl}>
		{#if naming === 'new' || naming === 'new-tournament'}
			{@const what = naming === 'new' ? 'Folder name' : 'Tournament name'}
			<form class="card" on:submit|preventDefault={saveName}>
				<input aria-label={what} placeholder={what} bind:value={typed} use:focus />
				<button type="submit">Create</button><button type="button" on:click={() => (naming = '')}
					>Cancel</button
				>
			</form>
		{/if}
		{#each folders as [id, folder] (id)}
			<div
				class="card folder"
				class:over={over === id}
				class:chosen={chosen.includes(id)}
				data-id={id}
				role="group"
				aria-label="Folder {folder.name}"
				draggable={view !== 'trash' && naming !== id}
				on:dragstart={(e) => drag(e, id)}
				on:dragover={(e) => holds(e, id)}
				on:dragleave={() => (over = '')}
				on:drop={(e) => drop(e, id)}
				on:contextmenu={(e) => context(e, id)}
			>
				{#if naming === id}
					<form on:submit|preventDefault={saveName}>
						<input aria-label="New name" bind:value={typed} use:focus /><button type="submit"
							>Save</button
						>
					</form>
				{:else}
					<div class="line">
						{#if selecting}<input
								type="checkbox"
								aria-label="Select {folder.name}"
								checked={chosen.includes(id)}
								on:change={() => toggle(id)}
							/>{/if}
						<button
							type="button"
							class="main"
							on:click={(e) =>
								selecting
									? toggle(id)
									: e.metaKey || e.ctrlKey
									? select(id)
									: view === 'trash'
									? ((anchor = null), (menu = id))
									: go(id)}
						>
							<svg
								viewBox="0 0 24 24"
								width="22"
								height="22"
								aria-hidden="true"
								style={folder.color ? `color: ${folder.color}` : ''}
								><path fill="currentColor" d="M3 5h6l2 2h10v12H3z" /></svg
							>
							<strong>{folder.name}</strong>{#if folder.kind === 'tournament'}<span class="kind"
									>Tournament</span
								>{/if}{#if folder.docs?.some((d) => d.tag === 'rfd')}<span class="kind">RFD</span
								>{/if}{#if $library.stars[id]}<span class="star" aria-label="Starred">★</span
								>{/if}{#if folder.kind !== 'round'}<small>{count($library, id, all)} inside</small>{/if}
						</button>
						{#if folder.kind === 'round' && view !== 'trash' && !selecting && latest(all, id)}<button
								type="button"
								class="jump"
								aria-label="Open the flow for {folder.name}"
								on:click={() => open(latest(all, id) ?? '')}>Flow ›</button
							>{/if}
						<button
							type="button"
							class="more"
							aria-label="Options for {folder.name}"
							aria-expanded={menu === id}
							on:click={(e) => {
								under(e);
								menu = menu === id ? '' : id;
								details = '';
							}}>⋯</button
						>
					</div>
					{#if menu === id}
						<div class="menu" use:float>
							<div class="sheet-head">
								<strong>{folder.name}</strong><button type="button" on:click={() => (menu = '')}
									>Done</button
								>
							</div>
							{#if view === 'trash'}
								<button
									type="button"
									on:click={() => {
										restoreItems([id]);
										reset();
									}}>Restore</button
								>
								<button type="button" class="danger" on:click={() => destroy([id])}
									>Delete forever</button
								>
							{:else}
								<button type="button" on:click={() => startNaming(id, folder.name)}>Rename</button>
								<button type="button" on:click={() => select(id)}>Select several…</button>
								<button
									type="button"
									on:click={() => {
										starItems([id], !$library.stars[id]);
										menu = '';
									}}>{$library.stars[id] ? 'Unstar' : 'Star'}</button
								>
								<label
									>Move to
									<select
										value={folder.parent ?? ''}
										on:change={(e) => move([id], e.currentTarget.value || null)}
									>
										<option value="">My flows</option>
										{#each allFolders.filter((f) => !isWithin($library, f.id, id)) as f}<option
												value={f.id}>{f.path}</option
											>{/each}
									</select>
								</label>
								<div class="swatches" role="group" aria-label="Folder color">
									<button
										type="button"
										aria-label="Default color"
										class="swatch none"
										on:click={() => colorFolder(id, '')}
									/>
									{#each colors as color, i}<button
											type="button"
											aria-label="Color {i + 1}"
											class="swatch"
											style="background: {color}"
											on:click={() => colorFolder(id, color)}
										/>{/each}
								</div>
								<button type="button" on:click={() => download([id])}>Download folder</button>
								{#if !folder.kind}<button
										type="button"
										on:click={() => {
											removeFolder(id);
											menu = '';
										}}>Remove folder, keep flows</button
									>{/if}
								<button type="button" class="danger" on:click={() => trash([id])}
									>Move to trash</button
								>
							{/if}
						</div>
					{/if}
				{/if}
			</div>
		{/each}
		{#each listed as file (file.key)}
			<div
				class="card"
				class:chosen={chosen.includes(file.key)}
				data-id={file.key}
				role="group"
				aria-label="Flow {file.name}"
				draggable={view !== 'trash' && naming !== file.key}
				on:dragstart={(e) => drag(e, file.key)}
				on:contextmenu={(e) => context(e, file.key)}
			>
				{#if naming === file.key}
					<form on:submit|preventDefault={saveName}>
						<input aria-label="New name" bind:value={typed} use:focus /><button type="submit"
							>Save</button
						>
					</form>
				{:else}
					<div class="line">
						{#if selecting}<input
								type="checkbox"
								aria-label="Select {file.name}"
								checked={chosen.includes(file.key)}
								on:change={() => toggle(file.key)}
							/>{/if}
						<button
							type="button"
							class="main"
							on:click={(e) =>
								selecting
									? toggle(file.key)
									: e.metaKey || e.ctrlKey
									? select(file.key)
									: view === 'trash'
									? ((anchor = null), (menu = file.key))
									: open(file.key)}
						>
							<strong
								>{file.name}{#if $library.stars[file.key]}
									<span class="star" aria-label="Starred">★</span>{/if}</strong
							>
							<small
								>{when(file.data.modified)}{file.key === openKey() && $nodes.root.children.length
									? ' · open now'
									: ''}{(searching || view === 'starred') && file.at
									? ` · in ${folderPath($library, file.at)}`
									: ''}</small
							>
							{#if query && !file.name.toLowerCase().includes(query)}<small class="excerpt"
									>{excerpt(textOf(file.key, file.data.modified), query)}</small
								>{/if}
							<span class="tabs"
								>{#each file.data.flowInfos.slice(0, 6) as info}<span
										class:palette-accent={!info.invert}
										class:palette-accent-secondary={info.invert}
										>{info.content.trim() || (info.invert ? 'Neg' : 'Aff')}</span
									>{/each}{#if file.data.flowInfos.length > 6}<span
										>+{file.data.flowInfos.length - 6}</span
									>{/if}</span
							>
						</button>
						<button
							type="button"
							class="more"
							aria-label="Options for {file.name}"
							aria-expanded={menu === file.key}
							on:click={(e) => {
								under(e);
								menu = menu === file.key ? '' : file.key;
								details = history = '';
							}}>⋯</button
						>
					</div>
					{#if menu === file.key}
						<div class="menu" use:float class:drill={history === file.key}>
							<div class="sheet-head">
								{#if history === file.key}<button
										type="button"
										class="back"
										on:click={() => (history = '')}>‹ Back</button
									>{/if}
								<strong>{history === file.key ? 'Version history' : file.name}</strong>
								<button type="button" on:click={() => (menu = history = details = '')}>Done</button>
							</div>
							{#if view === 'trash'}
								<button
									type="button"
									on:click={() => {
										restoreItems([file.key]);
										reset();
									}}>Restore</button
								>
								<button type="button" class="danger" on:click={() => destroy([file.key])}
									>Delete forever</button
								>
							{:else}
								<button type="button" on:click={() => startNaming(file.key, file.name)}
									>Rename</button
								>
								<button
									type="button"
									on:click={() => {
										starItems([file.key], !$library.stars[file.key]);
										menu = '';
									}}>{$library.stars[file.key] ? 'Unstar' : 'Star'}</button
								>
								<label
									>Move to
									<select
										value={file.at ?? ''}
										on:change={(e) => move([file.key], e.currentTarget.value || null)}
									>
										<option value="">My flows</option>
										{#each allFolders as f}<option value={f.id}>{f.path}</option>{/each}
									</select>
								</label>
								<button type="button" on:click={() => select(file.key)}>Select several…</button>
								<button type="button" on:click={() => duplicate(file.key, file.name)}
									>Make a copy</button
								>
								<button type="button" on:click={() => download([file.key])}>Download</button>
								<button
									type="button"
									aria-expanded={details === file.key}
									on:click={() => {
										details = details ? '' : file.key;
										history = '';
									}}>Details</button
								>
								<button
									type="button"
									aria-expanded={history === file.key}
									on:click={() => showHistory(file.key)}>Version history</button
								>
								<button type="button" class="danger" on:click={() => trash([file.key])}
									>Move to trash</button
								>
								{#if history === file.key}
									<div class="history" role="group" aria-label="Versions of {file.name}">
										<button type="button" on:click={() => saveVersion(file.key)}
											>Save a version now</button
										>
										{#each versions as version (version.at)}
											<div class="version">
												<span
													>{new Date(version.at).toLocaleString('en-US', {
														month: 'short',
														day: 'numeric',
														hour: 'numeric',
														minute: '2-digit'
													})}</span
												><button type="button" on:click={() => restore(file.key, version.at)}
													>Restore</button
												><button
													type="button"
													on:click={() => copyVersion(file.key, file.name, version.data)}
													><span class="wide">Make a copy of this</span><span class="narrow"
														>Copy</span
													></button
												>
											</div>
										{:else}
											<small
												>No older versions yet. One is kept as you edit, about every 10 minutes.</small
											>
										{/each}
									</div>
								{/if}
								{#if details === file.key}
									<dl>
										<dt>Where</dt>
										<dd>{folderPath($library, file.at) || 'My flows'}</dd>
										<dt>Made</dt>
										<dd>{new Date(file.data.created).toLocaleString('en-US')}</dd>
										<dt>Last edit</dt>
										<dd>{new Date(file.data.modified).toLocaleString('en-US')}</dd>
										<dt>Sheets</dt>
										<dd>{file.data.flowInfos.length}</dd>
										<dt>Size</dt>
										<dd>{size(localStorage.getItem(file.key)?.length ?? 0)}</dd>
									</dl>
								{/if}
							{/if}
						</div>
					{/if}
				{/if}
			</div>
		{/each}
		{#if view === 'mine' && here && kind && !searching}
			<TournamentPanel folder={here} />
		{/if}
		{#if !folders.length && !listed.length && !naming}
			<p class="empty">
				{searching
					? 'Nothing matches that.'
					: view === 'trash'
					? 'Trash is empty.'
					: view === 'recent'
					? 'No flows yet.'
					: view === 'starred'
					? 'Nothing starred yet. Use ⋯ on a flow or folder.'
					: kind === 'tournament'
					? 'No rounds yet. Tap + New round when pairings drop.'
					: 'This folder is empty.'}
			</p>
		{/if}
	</div>
	<div class="bottom">
		{#if view === 'mine'}
			<div class="foot">
				<button type="button" on:click={() => show('trash')}
					>Trash{binned ? ` (${binned})` : ''}</button
				>
				<button type="button" on:click={tutorial}>Tutorial</button>
			</div>
		{/if}
		<p class="note">
			{#if view === 'trash'}
				Kept until you delete them for good.
			{:else}
				<span>Saved only in this browser</span>
				<span
					>{size(used)}{desktop
						? ' used'
						: !engine
						? ' of 5 MB used'
						: quota
						? ` of ${size(quota)} used`
						: ' used'}</span
				>
			{/if}
		</p>
	</div>
	{#if done}
		<div class="toast" role="status">
			<span>{done.text}</span>
			<button
				type="button"
				on:click={() => {
					done?.undo();
					done = null;
				}}>Undo</button
			>
			<button type="button" aria-label="Dismiss" on:click={() => (done = null)}>×</button>
		</div>
	{/if}
</div>

<style>
	.kind {
		font-size: 0.7rem;
		padding: 1px 6px;
		margin-left: 6px;
		border-radius: 6px;
		border: 1px solid var(--table-text);
		color: var(--table-text);
	}
	.library {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
		background: var(--background);
		border-radius: var(--border-radius);
		color: var(--text);
	}
	header {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px 12px 8px;
	}
	h1 {
		margin: 0;
		line-height: 1.1em;
		white-space: nowrap;
	}
	.actions,
	nav,
	.menu {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.find {
		display: flex;
		gap: 6px;
	}
	.find input {
		flex: 1;
		min-width: 0;
	}
	.empty-trash {
		flex: none;
		color: #ef4444;
	}
	.view {
		flex: 1;
		overflow-y: auto;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
		align-content: start;
		gap: 8px;
		padding: 4px 12px 12px;
	}
	button,
	input,
	select {
		font: inherit;
		font-size: 0.9rem;
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 8px;
		padding: 7px 10px;
		box-sizing: border-box;
	}
	button {
		cursor: pointer;
	}
	button:hover {
		border-color: var(--table-text);
	}
	.make .new {
		background: var(--brand);
		color: white;
		font-weight: 600;
	}
	nav button {
		background: none;
		padding: 3px 6px;
	}
	.card {
		border: 1px solid var(--background-active);
		border-radius: 10px;
		padding: 6px;
		min-width: 0;
	}
	.over {
		outline: 2px solid var(--table-text);
	}
	form {
		display: flex;
		gap: 6px;
	}
	form input {
		flex: 1;
		min-width: 0;
	}
	.line {
		display: flex;
		align-items: flex-start;
		gap: 4px;
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		text-align: left;
		background: none;
		overflow-wrap: anywhere;
	}
	.folder .main {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		color: var(--table-text);
	}
	.folder .main strong {
		color: var(--text);
		flex: 1;
		min-width: 0;
		overflow-wrap: break-word;
	}
	.folder .main small {
		white-space: nowrap;
	}
	.folder .main svg {
		flex: none;
	}
	.more {
		background: none;
	}
	small {
		color: var(--text-weak);
	}
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.tabs span {
		font-size: 0.75rem;
		padding: 1px 7px;
		border-radius: 6px;
		background: var(--this-background-indent, var(--background-indent));
		color: var(--this-text, var(--text));
	}
	.menu {
		padding: 8px 4px 2px;
		border-top: 1px solid var(--background-active);
		margin-top: 6px;
	}
	.title {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	/* just the chevron, lined up with the edge of the page like a phone's own back */
	.title .up {
		display: flex;
		align-items: center;
		flex: none;
		position: relative;
		width: 22px;
		height: 44px;
		margin: 0 -10px 0 -6px;
		justify-content: center;
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		color: var(--table-text);
	}
	/* a full-size thumb target without drawing one */
	.title .up::after {
		content: '';
		position: absolute;
		inset: 0 -12px;
	}
	.title .up:active {
		opacity: 0.5;
	}
	h1.here {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: 1.5rem;
	}
	.jump {
		flex: none;
		min-height: 40px;
		white-space: nowrap;
		color: var(--table-text);
		touch-action: manipulation;
	}

	.back {
		background: none;
		color: var(--table-text);
		padding: 4px 2px;
	}
	.make {
		display: flex;
		gap: 6px;
	}
	.make .new {
		flex: 1;
	}
	.adder {
		border: 0;
		padding: 0;
	}
	.adder > button {
		height: 100%;
		padding: 7px 18px;
	}
	.starred[aria-pressed='true'] {
		color: #f59e0b;
		border-color: #f59e0b;
	}
	/* the real picker sits invisibly over its label, so phones open their own */
	.sort {
		position: relative;
		display: flex;
		align-items: center;
		padding: 0 12px;
		font-size: 0.9rem;
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 8px;
		white-space: nowrap;
	}
	.sort:hover,
	.sort:focus-within {
		border-color: var(--table-text);
	}
	.sort select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
		font-size: 16px;
	}
	.bottom {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 4px 12px;
		border-top: 1px solid var(--background-indent);
	}
	.foot {
		display: flex;
		flex: none;
		gap: 2px;
	}
	.foot button {
		background: none;
		color: var(--table-text);
		padding: 6px 8px;
	}
	.note {
		display: flex;
		flex-direction: column;
		margin: 0 0 0 auto;
		text-align: right;
		font-size: 0.72em;
		line-height: 1.35;
		opacity: 0.7;
	}
	.direct {
		display: none;
	}
	@media (min-width: 701px) {
		.direct {
			display: block;
			flex: none;
			border: 1px solid var(--brand);
			padding: 7px 14px;
		}
		.make .adder {
			display: none;
		}
	}
	.view.list {
		grid-template-columns: 1fr;
		gap: 4px;
	}
	.view.list .tabs {
		display: none;
	}
	.view.list .main small.excerpt {
		flex-basis: 100%;
	}
	.chosen {
		border-color: var(--table-text);
		background: var(--background-indent);
	}
	input[type='checkbox'] {
		width: 20px;
		height: 20px;
		margin: 9px 2px 0;
		flex: none;
	}
	.star {
		color: #f59e0b;
	}
	.excerpt {
		font-style: italic;
	}
	.swatches {
		display: flex;
		gap: 6px;
		width: 100%;
	}
	.swatch {
		width: 28px;
		height: 28px;
		padding: 0;
		border-radius: 50%;
	}
	.swatch.none {
		background: var(--table-text);
		opacity: 0.4;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 2px 10px;
		width: 100%;
		margin: 4px 0;
		font-size: 0.8rem;
	}
	dt {
		color: var(--text-weak);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.toast {
		position: absolute;
		left: 12px;
		right: 12px;
		bottom: 60px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		background: var(--background-indent);
		border: 1px solid var(--table-text);
		border-radius: 10px;
		z-index: 5;
	}
	.toast span {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	/* one slim row, so picking things doesn't cover the things */
	.bulk {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 2px 12px 4px;
	}
	.bulk strong {
		flex: 1;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		font-size: 0.9rem;
		padding-left: 4px;
	}
	.bulk button,
	.bulk .icon {
		height: 40px;
		padding: 0 10px;
		background: none;
		white-space: nowrap;
	}
	.bulk .icon {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		flex: none;
		padding: 0;
		box-sizing: border-box;
		border: 1px solid transparent;
		border-radius: 8px;
		cursor: pointer;
	}
	.bulk .icon:hover {
		border-color: var(--table-text);
	}
	.bulk :disabled,
	.bulk .off {
		opacity: 0.35;
	}
	.bulk .danger {
		color: #ef4444;
	}
	.bulk svg {
		width: 21px;
		height: 21px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.bulk select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		font-size: 16px;
		cursor: pointer;
	}
	/* the header stays put and only the list scrolls, and only when it doesn't fit */
	.view {
		min-height: 0;
		overscroll-behavior: contain;
	}
	/* a class, not :has(): that made every change anywhere restyle the whole page */
	:global(html.has-library),
	:global(html.has-library body) {
		overflow: hidden;
		overscroll-behavior: none;
	}
	.library {
		min-height: 0;
		overflow: hidden;
	}
	header {
		flex: none;
	}
	@media (max-width: 700px) {
		header {
			padding-bottom: 4px;
		}
		.view {
			padding-bottom: 12px;
		}
		.toast {
			position: fixed;
			bottom: calc(60px + env(safe-area-inset-bottom));
		}
	}
	/* a sideways phone has no room to pin the header, so the whole panel scrolls there */
	@media (max-height: 520px) {
		.library {
			overflow-y: auto;
		}
		.view {
			flex: none;
			overflow: visible;
		}
	}
	.history {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
	}
	.version {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		font-size: 0.85rem;
	}
	.version > span {
		flex: 1;
		min-width: 8em;
	}
	.sheet-head,
	.backdrop,
	.version .narrow {
		display: none;
	}
	/* on a phone the options are a sheet from the bottom, like any app */
	@media (max-width: 700px) {
		.backdrop {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 19;
			border: 0;
			border-radius: 0;
			padding: 0;
			background: rgba(0, 0, 0, 0.55);
		}
		.backdrop:hover {
			border: 0;
		}
		.menu {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 20;
			max-height: 75vh;
			max-height: 75dvh;
			overflow-y: auto;
			overscroll-behavior: contain;
			display: flex;
			flex-direction: column;
			flex-wrap: nowrap;
			align-items: stretch;
			gap: 0;
			margin: 0;
			padding: 0 16px calc(16px + env(safe-area-inset-bottom));
			background: var(--background);
			border-top: 1px solid var(--background-active);
			border-radius: 18px 18px 0 0;
			box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.35);
			animation: rise 0.22s ease-out;
		}
		.menu > * {
			flex: none;
		}
		.sheet-head {
			display: flex;
			align-items: center;
			gap: 8px;
			position: sticky;
			top: 0;
			z-index: 1;
			padding: 14px 0 10px;
			background: var(--background);
		}
		.sheet-head strong {
			flex: 1;
			min-width: 0;
			font-size: 1.05rem;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.sheet-head button {
			background: none;
			border: 0;
			color: var(--table-text);
			font-weight: 600;
			font-size: 1rem;
			padding: 6px 2px;
		}
		.menu > button,
		.menu > label,
		.history > button {
			width: 100%;
			min-height: 50px;
			display: flex;
			align-items: center;
			justify-content: space-between;
			text-align: left;
			font-size: 1.05rem;
			padding: 0 4px;
			background: none;
			border: 0;
			border-bottom: 1px solid var(--background-active);
			border-radius: 0;
		}
		.menu > label {
			box-sizing: border-box;
		}
		.menu > label select {
			max-width: 60%;
			font-size: 1rem;
		}
		.menu > .danger {
			color: #ef4444;
		}
		.swatches {
			justify-content: space-between;
			width: auto;
			padding: 12px 2px;
			border-bottom: 1px solid var(--background-active);
		}
		.swatch {
			width: 34px;
			height: 34px;
		}
		.drill > :not(.history):not(.sheet-head) {
			display: none !important;
		}
		.history {
			gap: 0;
		}
		.history > button {
			color: var(--table-text);
		}
		.history > small {
			padding: 14px 4px;
		}
		.version {
			flex-wrap: nowrap;
			min-height: 56px;
			gap: 8px;
			font-size: 1rem;
			padding: 0 4px;
			border-bottom: 1px solid var(--background-active);
		}
		.version span.wide {
			display: none;
		}
		.version span.narrow {
			display: inline;
			flex: none;
			min-width: 0;
		}
		.version button {
			flex: none;
			border-radius: 999px;
			padding: 7px 14px;
			font-size: 0.9rem;
			color: var(--table-text);
		}
		dl {
			font-size: 0.95rem;
			gap: 8px 14px;
			margin: 14px 4px;
		}
	}
	/* phones: three rows of big targets: the name, make something, find something */
	@media (max-width: 700px) {
		header {
			gap: 8px;
		}
		header button,
		header input,
		.sort {
			min-height: 44px;
		}
		.title .back {
			min-height: 36px;
		}
		.adder .menu button {
			min-height: 50px;
		}
		header .starred {
			width: 44px;
			flex: none;
			padding: 0;
		}
		.layout {
			display: none;
		}
		/* the folder path reads as one line */
		header > nav {
			display: flex;
			gap: 2px;
		}
		header > nav button {
			width: auto;
			min-height: 36px;
		}
	}
	/* laptops: a floating menu by the mouse, cards that answer it, and a two-row toolbar */
	@media (min-width: 701px) {
		.backdrop {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 19;
			border: 0;
			border-radius: 0;
			padding: 0;
			background: transparent;
			cursor: default;
		}
		.backdrop:hover {
			border: 0;
		}
		.menu {
			position: fixed;
			z-index: 20;
			box-sizing: border-box;
			width: 248px;
			max-height: calc(100vh - 16px);
			overflow-y: auto;
			overscroll-behavior: contain;
			display: flex;
			flex-direction: column;
			flex-wrap: nowrap;
			align-items: stretch;
			gap: 1px;
			margin: 0;
			padding: 6px;
			background: var(--background);
			border: 1px solid var(--background-active);
			border-radius: 12px;
			box-shadow: 0 12px 36px rgba(0, 0, 0, 0.35);
			animation: pop 0.12s ease-out;
		}
		.menu > * {
			flex: none;
		}
		.menu > button,
		.menu > label,
		.history > button {
			width: 100%;
			box-sizing: border-box;
			display: flex;
			align-items: center;
			justify-content: space-between;
			text-align: left;
			background: none;
			border: 0;
			border-radius: 7px;
			padding: 7px 10px;
		}
		.menu > button:hover,
		.menu > button:focus-visible,
		.history > button:hover {
			background: var(--background-indent);
		}
		.menu > label select {
			max-width: 62%;
			padding: 3px 6px;
		}
		.menu > .danger {
			color: #ef4444;
		}
		.menu .sheet-head {
			display: flex;
			align-items: center;
			gap: 6px;
			padding: 4px 10px 6px;
			border-bottom: 1px solid var(--background-active);
		}
		.sheet-head strong {
			flex: 1;
			min-width: 0;
			font-size: 0.8rem;
			color: var(--text-weak);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.sheet-head button:not(.back) {
			display: none;
		}
		.sheet-head .back {
			padding: 0 4px;
			background: none;
		}
		.swatches {
			padding: 6px 10px;
			box-sizing: border-box;
		}
		.swatch {
			width: 22px;
			height: 22px;
		}
		.drill > :not(.history):not(.sheet-head) {
			display: none;
		}
		.version {
			padding: 2px 6px;
		}
		.card {
			transition: translate 0.12s ease-out, box-shadow 0.12s ease-out, border-color 0.12s;
		}
		:global(.library .view .card:not(:has(> .menu)):hover) {
			translate: 0 -2px;
			border-color: var(--table-text);
			box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
		}
		.main:hover {
			border-color: transparent;
		}
		header {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			column-gap: 16px;
		}
		.title {
			flex: 1;
		}
		.find {
			flex: 1 0 100%;
		}
	}
	@keyframes pop {
		from {
			opacity: 0;
			scale: 0.96;
		}
	}
	@keyframes rise {
		from {
			transform: translateY(100%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.menu {
			animation: none !important;
		}
	}
	.empty {
		grid-column: 1 / -1;
		color: var(--text-weak);
		margin: 4px 0;
	}
	/* on a phone the back arrow and title already say where you are */
	@media (max-width: 700px) {
		header > nav {
			display: none;
		}
	}
</style>
