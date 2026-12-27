<script context="module" lang="ts">
	import type { BoardBox } from '$lib/models/partnerView';
	export type Tree = BoardBox & { kids: Tree[] };
</script>

<script lang="ts">
	import Icon from './Icon.svelte';
	export let node: Tree;
	export let invert: boolean;
	export let first = false;
	$: palette = !!((node.d - 1) % 2) === invert ? 'accent' : 'accent-secondary';
</script>

<div class={`box palette-${palette}`} class:empty={node.e} style={`--speech-hue:var(--${palette}-hue)`}>
	{#if node.e}
		<div class="content spacer" />
	{:else}
		<div class="content" class:left={node.kids.length > 0} class:right={first && node.d > 1}>
			<div class="barcontainer">
				<div class="line" />
				<div class="text" class:hasPrep={node.p} class:crossed={node.c} class:bold={node.b}>
					{node.t}
					{#if node.x}<span class="arrow"><Icon name="arrowRightThroughCircle" size="1.2em" /></span>{/if}
					{#if node.p}<span class="prep-button marked" data-prep={node.p} title={`Speech prep: ${node.p}`}>{node.p[0].toUpperCase()}</span>{/if}
				</div>
				<div class="line" />
			</div>
		</div>
	{/if}
	<div class="children">
		{#each node.kids as kid, i}
			<svelte:self node={kid} {invert} first={i === 0 && !node.e} />
		{/each}
	</div>
</div>

<style>
	.box { display: flex; align-items: flex-start; }
	.content { width: var(--column-width); flex: none; border-radius: var(--border-radius-small); position: relative; color: var(--text); }
	.spacer { height: 10px; }
	.content.left { border-radius: var(--border-radius-small) 0 var(--border-radius-small) var(--border-radius-small); }
	.content.right { border-radius: 0 var(--border-radius-small) var(--border-radius-small) var(--border-radius-small); }
	.barcontainer { width: var(--column-width); }
	.text { padding: var(--padding); position: relative; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 1.45em; }
	.text.hasPrep { padding-right: 32px; }
	.crossed { text-decoration: line-through; opacity: 0.6; }
	.bold { font-weight: var(--font-weight-bold); }
	.arrow { display: inline-block; vertical-align: middle; }
	.prep-button { position: absolute; top: 4px; right: 3px; width: 24px; height: 24px; display: grid; place-items: center; }
	.line { height: var(--line-width); margin: 0 var(--padding); background: var(--background-indent); border-radius: var(--border-radius-small); }
	.children { width: max-content; }
</style>
