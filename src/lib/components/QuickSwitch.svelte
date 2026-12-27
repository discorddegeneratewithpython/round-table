<script lang="ts">
	// Cmd/Ctrl+K: type a few letters of any saved flow and hit Enter.
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { savedNodesDatas, saveOpenWork, loadSavedNodes, openKey } from '$lib/models/autoSave';
	import { library, flowInTrash } from '$lib/models/library';
	import { nodes } from '$lib/models/store';
	import { selectedFlowId, focusId } from '$lib/models/focus';
	import { viewing } from '$lib/models/partnerView';
	import { markOpened } from '$lib/models/opened';

	export let close: () => void;

	let typed = '';
	let pick = 0;
	let box: HTMLInputElement;
	$: all = Object.entries($savedNodesDatas)
		.filter(([key]) => !flowInTrash($library, key))
		.map(([key, data]) => ({
			key,
			modified: new Date(data.modified).getTime(),
			name:
				$library.names[key] ||
				[...new Set(data.flowInfos.map((f) => f.content.trim()).filter(Boolean))].join(' · ') ||
				'Untitled flow'
		}))
		.sort((a, b) => b.modified - a.modified);
	$: found = all
		.filter((f) => f.name.toLowerCase().includes(typed.trim().toLowerCase()))
		.slice(0, 8);

	function open(key: string) {
		// never swap away from work the browser couldn't save
		if (key !== openKey() && !saveOpenWork()) return;
		if (key !== openKey() || !get(nodes).root.children.length)
			if (!loadSavedNodes(key, true)) return close();
		markOpened(key);
		viewing.set(null);
		const first = get(nodes).root.children[0] ?? null;
		selectedFlowId.set(first);
		focusId.set(first);
		close();
	}
	function keys(e: KeyboardEvent) {
		if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.key === 'Escape') return close();
		if (e.key === 'Enter') return found[pick] && open(found[pick].key);
		if (found.length) pick = (pick + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
	}
	onMount(() => {
		const back = document.activeElement as HTMLElement | null;
		box.focus();
		return () => back?.isConnected && back.focus();
	});
</script>

<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
<div class="shade" on:click|self={close}>
	<div class="switcher" role="dialog" aria-label="Jump to a flow">
		<input
			bind:this={box}
			bind:value={typed}
			on:input={() => (pick = 0)}
			on:keydown={keys}
			aria-label="Flow name"
			placeholder="Jump to a flow..."
			autocomplete="off"
			spellcheck="false"
		/>
		{#each found as flow, i (flow.key)}
			<button
				type="button"
				class:on={i === pick}
				on:pointermove={() => (pick = i)}
				on:click={() => open(flow.key)}
				>{flow.name}{#if flow.key === openKey() && $nodes.root.children.length}<small
						>open now</small
					>{/if}</button
			>
		{:else}
			<p>{all.length ? 'No flow by that name.' : 'No saved flows yet.'}</p>
		{/each}
	</div>
</div>

<style>
	.shade {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: flex;
		justify-content: center;
		align-items: flex-start;
		padding: 14vh 16px 0;
		background: rgba(0, 0, 0, 0.45);
	}
	.switcher {
		width: min(520px, 100%);
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px;
		background: var(--background);
		color: var(--text);
		border: 1px solid var(--background-active);
		border-radius: 14px;
		box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
		animation: pop 0.12s ease-out;
	}
	input {
		font: inherit;
		font-size: 1.05rem;
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 9px;
		padding: 10px 12px;
		margin-bottom: 4px;
	}
	button {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		font: inherit;
		text-align: left;
		color: var(--text);
		background: none;
		border: 0;
		border-radius: 8px;
		padding: 9px 12px;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	button.on {
		background: var(--background-indent);
		box-shadow: inset 3px 0 var(--brand);
	}
	small,
	p {
		color: var(--text-weak);
	}
	p {
		margin: 6px 12px;
	}
	@keyframes pop {
		from {
			opacity: 0;
			scale: 0.97;
		}
	}
</style>
