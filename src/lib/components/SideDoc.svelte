<script lang="ts">
	import { settings } from '$lib/models/settings';
	import { sideDocText } from '$lib/models/store';
	import { engine } from '$lib/beta/engine';
	import { teamNotes, MAX_TEAM_NOTES } from '$lib/models/teamNotes';
	import { follow } from '$lib/models/merge';

	let page: 'mine' | 'team' = 'mine';
	let seen = $teamNotes.text;
	let area: HTMLTextAreaElement;
	$: offered = engine && ($teamNotes.live || Boolean($teamNotes.text));
	$: if (!offered) page = 'mine';
	$: if (page === 'team') seen = $teamNotes.text;
	$: if (area) show($teamNotes.text);
	// A partner's typing lands without throwing my cursor to the end.
	function show(text: string) {
		const was = area.value;
		if (was === text) return;
		const start = follow(area.selectionStart, was, text);
		const end = follow(area.selectionEnd, was, text);
		area.value = text;
		if (document.activeElement === area) area.setSelectionRange(start, end);
	}
	function close() {
		settings.setValue('showSideDoc', false);
		settings.saveToLocalStorage();
	}
	function keep() {
		const join = $sideDocText && !$sideDocText.endsWith('\n') ? '\n' : '';
		$sideDocText += join + $teamNotes.text;
		page = 'mine';
	}
</script>

<div class="document">
	{#if offered && !$teamNotes.live}
		<div class="pages" role="tablist" aria-label="Which notes">
			<button
				type="button"
				role="tab"
				aria-selected={page === 'mine'}
				on:click={() => (page = 'mine')}>My notes</button
			>
			<button
				type="button"
				role="tab"
				aria-selected={page === 'team'}
				on:click={() => (page = 'team')}
				>Last team notes{#if page !== 'team' && seen !== $teamNotes.text}<i
						aria-label="new changes"
					/>{/if}</button
			>
			{#if page === 'team' && !$teamNotes.live}<button type="button" class="keep" on:click={keep}
					>Add to mine</button
				>{/if}
		</div>
	{:else}
		<div class="pages">
			<span class="name">{$teamNotes.live ? 'Team notes' : 'Notes'}</span>
			<button type="button" class="close" aria-label="Close notes" on:click={close}>✕</button>
		</div>
	{/if}
	{#if page === 'team'}
		<textarea
			class="text"
			aria-label="Team notes"
			placeholder={$teamNotes.live
				? 'you and your partner both type here'
				: 'saved from your last round'}
			maxlength={MAX_TEAM_NOTES}
			bind:this={area}
			on:input={() => teamNotes.update((n) => ({ ...n, text: area.value }))}
			class:customScrollbar={settings.data.customScrollbar.value}
		/>
	{:else}
		<textarea
			class="text"
			placeholder="type notes here"
			bind:value={$sideDocText}
			class:customScrollbar={settings.data.customScrollbar.value}
		/>
	{/if}
</div>

<style>
	.document {
		background: var(--background);
		width: 100%;
		height: 100%;
		border-radius: var(--border-radius);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
	}
	.pages {
		display: flex;
		gap: 4px;
		padding: 6px 6px 0;
	}
	.pages button {
		font: inherit;
		font-size: 0.85rem;
		min-height: 36px;
		padding: 4px 14px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--text-weak);
		cursor: pointer;
	}
	.pages button[aria-selected='true'] {
		background: var(--background-indent);
		color: var(--text);
		font-weight: 600;
	}
	.pages i {
		display: inline-block;
		width: 6px;
		height: 6px;
		margin-left: 5px;
		border-radius: 50%;
		vertical-align: middle;
		background: var(--brand);
	}
	.pages .keep {
		margin-left: auto;
		color: var(--table-text);
	}
	.pages .name {
		align-self: center;
		padding: 0 8px;
		font-size: 0.85rem;
		font-weight: 600;
	}
	.pages .close {
		margin-left: auto;
		min-width: 44px;
		font-size: 1.1rem;
	}
	.pages .keep + .close {
		margin-left: 0;
	}
	.text {
		flex: 1;
		min-height: 0;
		width: 100%;

		outline: none;
		margin: none;

		overflow-y: scroll;

		line-height: 1.5em;
		font-size: 0.9rem;

		background: none;
		border: none;
		color: inherit;
		text-decoration: inherit;
		box-sizing: border-box;

		resize: none;
		padding: var(--padding);
		padding-bottom: calc(var(--main-height) * 0.6);
	}

	.text::placeholder {
		color: var(--text-weak);
	}
</style>
