<script lang="ts">
	import { setLastChangelogVersion } from '$lib/models/version';
	import { onMount } from 'svelte';

	// Read from CHANGELOG.md, so this list can't fall behind the real one. The text is only
	// fetched when this opens, so it doesn't weigh down every first visit.
	let log = '';
	onMount(async () => (log = (await import('../../../CHANGELOG.md?raw')).default));
	$: sections = log
		.split(/^## /m)
		.slice(1)
		.map((part) => {
			const [heading, ...lines] = part.split('\n');
			// lead with the version, so it can be found at a glance
			const [, date, name] = heading.match(/^(.*?\d{4}): (.*)$/) ?? ['', '', heading];
			return {
				title: name,
				date,
				items: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2))
			};
		});

	export const closePopup: () => void = () => {};

	onMount(() => setLastChangelogVersion());
</script>

<div class="top palette-plain">
	<div class="scroll">
		{#each sections as section}
			<section>
				<div class="above">
					<h2>{section.title}</h2>
					<small>{section.date}</small>
				</div>
				<ul>
					{#each section.items as item}<li>{item}</li>{/each}
				</ul>
			</section>
		{/each}
	</div>
</div>

<style>
	.top {
		padding-top: calc(var(--button-size) + var(--padding) * 2);
		width: min(calc(100vw - var(--padding) * 2), 500px);
		height: min(calc(100vh - var(--padding) * 2), min-content);
		box-sizing: border-box;
		display: grid;
		grid-template-columns: 1fr;
		overflow: auto;
		background: var(--background);
	}

	.scroll {
		width: 100%;
		height: min(70vh, 36rem);
		overflow: auto;
	}
	section {
		width: 100%;
		padding: var(--padding-big);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--padding);
		color: var(--text);
		background: var(--background);
	}

	h2 {
		margin: 0;
	}
	small {
		color: var(--color-subtle);
	}

	ul {
		line-height: 1.6em;
		margin: 0;
		padding-left: var(--padding-big);
		color: var(--color-subtle);
		text-align: left;
		width: 100%;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--padding);
	}
</style>
