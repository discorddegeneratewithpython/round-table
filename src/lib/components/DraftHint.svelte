<script lang="ts">
	import { onMount } from 'svelte';
	import { showDrafts } from '$lib/models/live';
	export let box: string;
	let drafts: { from: string; name: string; text: string; cut: boolean }[] = [];
	onMount(() => showDrafts(box, (updates) => (drafts = updates)));
</script>

{#if drafts.length}
	<div class="draft-hints" aria-hidden="true">
		{#each drafts.slice(0, 2) as draft (draft.from)}
			<div><b>{draft.name}:</b> {draft.text || (draft.cut ? 'Deleting…' : '')}</div>
		{/each}
	</div>
{/if}

<style>
	.draft-hints {
		position: absolute;
		z-index: 4;
		inset: 100% 3px auto;
		border-radius: 4px;
		padding: 2px 6px;
		background: var(--brand);
		color: #fff;
		font-size: 11px;
		line-height: 1.35;
		pointer-events: none;
	}
	.draft-hints div {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: pre;
	}
</style>
