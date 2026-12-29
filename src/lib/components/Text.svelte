<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { settings } from '$lib/models/settings';
	import { runs, type Mark } from '$lib/models/marks';

	export let value: string;
	export let placeholder: string = '';
	export let nowrap: boolean = false;
	export let strikethrough: boolean = false;
	export let readonly: boolean = false;
	export let liveRead = false;
	$: if (liveRead) { value; void tick().then(() => autoHeight()); }
	export let bold: boolean | undefined = undefined;

	export let marks: Mark[] | undefined = undefined;
	export let textHeight = 0; // Should be readonly at higher levels
	let whiteSpaceCss: string;
	$: {
		if (nowrap) {
			whiteSpaceCss = 'nowrap';
		} else {
			whiteSpaceCss = 'auto';
		}
	}
	let textarea: HTMLTextAreaElement;

	let lastValue: string | undefined;
	let lastBold: boolean | undefined;
	export function autoHeight(force?: boolean) {
		if (textarea && (lastValue !== value || lastBold !== bold || force)) {
			textarea.value = textarea.value.replace(/\r?\n|\r/g, '');
			textarea.style.height = '0px';
			textHeight = textarea.scrollHeight;
			textarea.style.height = textHeight + 'px';

			lastValue = value;
			lastBold = bold;
		}
	}
	onDestroy(settings.subscribe(['fontSize'], () => autoHeight(true)));
	onMount(() => {
		requestAnimationFrame(() => autoHeight());
		const reflow = () => autoHeight(true);
		window.addEventListener('rt-reflow', reflow);
		return () => window.removeEventListener('rt-reflow', reflow);
	});
	export const focus = () => {
		// only focus if not already focused
		textarea.focus();
	};
</script>

<div class="wrap" class:marked={marks?.length}>
<textarea
	bind:value
	bind:this={textarea}
	on:load
	on:input={() => requestAnimationFrame(() => autoHeight())}
	on:input
	on:beforeinput
	on:keydown
	on:paste
	on:focus
	on:blur
	spellcheck="false"
	{placeholder}
	style={`--white-space:${whiteSpaceCss};`}
	class:strikethrough
	{readonly}
/>
{#if marks?.length}<div class="marks" aria-hidden="true">{#each runs(value ?? '', marks) as run}<span class:b={run.b} class:h={run.h}>{run.text}</span>{/each}</div>{/if}
</div>

<style>
	.wrap {
		position: relative;
	}
	/* the marked copy sits exactly over the textarea, which keeps the caret and the typing */
	.marked textarea {
		color: transparent;
		caret-color: var(--this-text, var(--text));
	}
	.marks {
		position: absolute;
		inset: 0;
		pointer-events: none;
		overflow: hidden;
		white-space: pre-wrap;
		overflow-wrap: break-word;
		line-height: 1.5em;
	}
	/* drawn heavier without getting wider, so lines wrap where the typing does */
	.marks .b {
		-webkit-text-stroke: 0.045em currentColor;
	}
	.marks .h {
		background: rgba(250, 204, 21, 0.38);
		border-radius: 3px;
	}
	textarea {
		box-sizing: border-box;
		resize: none;
		outline: none;
		display: block;
		overflow-y: hidden;
		margin: 0;
		line-height: 1.5em;

		width: 100%;
		height: calc(1em + var(--padding) * 2 + 6px);

		background: none;
		padding: 0;
		border: none;
		border-radius: 0;
		font-size: inherit;
		color: inherit;
		white-space: var(--white-space);
		text-decoration: inherit;
	}

	textarea::-webkit-scrollbar {
		display: none;
	}
	textarea {
		-ms-overflow-style: none; /* IE and Edge */
		scrollbar-width: none; /* Firefox */
	}
	textarea:focus {
		z-index: 10000;
	}
	textarea::placeholder {
		color: var(--this-text-weak);
	}
	textarea::selection {
		background: var(--this-text-select);
	}
</style>
