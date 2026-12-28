<script lang="ts">
	import { settings } from '$lib/models/settings';
	import { columnsOf, readFormat, speechesOf, writeFormat } from '$lib/models/customFormat';

	const format = readFormat();
	$: columns = columnsOf(format);
	$: speeches = speechesOf(format);

	function save() {
		writeFormat(format);
		// flip away and back so the timer and the add buttons read the new layout
		const mine = settings.data.debateStyle.value as number;
		settings.setValue('debateStyle', 0);
		settings.setValue('debateStyle', mine);
		settings.saveToLocalStorage();
	}
</script>

<li class="format">
	<label>
		<span>Columns when aff speaks first</span>
		<input bind:value={format.aff} on:change={save} placeholder="AC, NC, AR, NR" />
	</label>
	<p class="chips" aria-label="Aff columns">
		{#each columns.aff as name}<b>{name}</b>{/each}
	</p>
	<label>
		<span>Columns for a neg flow</span>
		<input bind:value={format.neg} on:change={save} placeholder="blank = skip the first one" />
	</label>
	<p class="chips neg" aria-label="Neg columns">
		{#each columns.neg as name}<b>{name}</b>{/each}
	</p>
	<label>
		<span>Speeches and minutes, for the timer</span>
		<input bind:value={format.times} on:change={save} placeholder="AC 6, CX 3, NC 7" />
	</label>
	<p class="times">{speeches.map((s) => `${s.name} ${s.time / 60000}m`).join(' · ')}</p>
	<label class="prep">
		<span>Prep minutes</span>
		<input bind:value={format.prep} on:change={save} inputmode="decimal" />
	</label>
	<small>Separate names with commas. Flows you already made keep their columns.</small>
</li>

<style>
	.format {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		min-width: 0;
		max-width: 30rem;
		box-sizing: border-box;
		padding: var(--padding);
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	input {
		font: inherit;
		/* 16px keeps iPhones from zooming in on focus */
		font-size: 16px;
		min-height: 40px;
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
		padding: 6px 10px;
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 8px;
	}
	input:focus {
		border-color: var(--table-text);
		outline: none;
	}
	.prep {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
	}
	.prep input {
		width: 5rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: 0 0 6px;
	}
	.chips b {
		font-size: 0.8rem;
		padding: 2px 8px;
		border-radius: 6px;
		border: 1px solid var(--table-text);
		color: var(--table-text);
	}
	.times,
	small {
		margin: 0 0 6px;
		font-size: 0.8rem;
		color: var(--text-weak);
	}
</style>
