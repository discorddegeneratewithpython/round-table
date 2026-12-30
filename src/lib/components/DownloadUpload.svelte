<script lang="ts">
	import { revolution } from '$lib/beta/track';
	import Button from './Button.svelte';
	import { downloadJson, downloadXlsx } from '$lib/models/file';
	import { nodes, sideDocText } from '$lib/models/store';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import {
		backupStatus,
		canPickFolder,
		chooseFolder,
		downloadEverything,
		stopBackup
	} from '$lib/models/backup';
	import CloudBackup from './CloudBackup.svelte';
	import { engine } from '$lib/beta/engine';
	const folders = canPickFolder();

	export let closePopup: () => void;

	function openUploadDialog() {
		(document.getElementById('uploadId') as HTMLElement).click();
		closePopup();
	}
</script>

<div class="top" class:tidy={revolution}>
	<section class="download">
		{#if revolution}<strong>This flow</strong>{/if}
		<Button
			icon="download"
			text={revolution ? 'Download (reopens here)' : engine ? 'Download a flow to reopen' : 'download as JSON'}
			tooltip="saves JSON file on your computer"
			tooltipLayout="top"
			on:click={() => {
				resolvePendingAction($nodes);
				downloadJson($nodes, $sideDocText);
				closePopup();
			}}
			disabled={$nodes.root.children.length == 0}
			disabledReason={'nothing to download'}
			palette="accent"
		/>
		{#if !revolution}<ul>
			{#if engine}
				<li>Opens back here exactly as you left it (JSON file)</li>
			{:else}
				<li>Can reopen file in this editor</li>
				<li>More data is saved (last focused cell etc.)</li>
			{/if}
		</ul>{/if}
		<Button
			icon="download"
			text={revolution ? 'Spreadsheet (anyone can view)' : engine ? 'Export to spreadsheet' : 'download as XLSX'}
			tooltip="saves XLSX file on your computer"
			tooltipLayout="top"
			on:click={() => {
				resolvePendingAction($nodes);
				downloadXlsx($nodes, $sideDocText);
				closePopup();
			}}
			disabled={$nodes.root.children.length == 0}
			disabledReason={'nothing to download'}
			palette="accent-secondary"
		/>
		{#if !revolution}<ul>
			<li>{engine ? 'Anyone can view it (XLSX file)' : 'Anyone can view it'}</li>
		</ul>{/if}
	</section>
	<section class="upload">
		<Button
			icon="upload"
			text={engine ? 'Open a downloaded flow' : 'choose file from computer'}
			tooltip="upload a JSON file from your computer"
			tooltipLayout="top"
			on:click={openUploadDialog}
			palette="accent"
		/>
		{#if !revolution}<p>{engine ? 'Or drag the file anywhere in this window' : 'Or drag and drop a JSON file anywhere in this window'}</p>{/if}
	</section>
	{#if engine}<div class="cloud"><CloudBackup /></div>{/if}
	<section class="backup">
		<strong>{revolution ? 'All your flows' : 'Backup'}</strong>
		{#if folders}
			{#if $backupStatus.state === 'off'}
				<button type="button" on:click={chooseFolder}>Back up to a folder...</button>
				{#if !revolution}<p>
					Saves the flow you are working on into a folder you pick, a few seconds after each change.
				</p>{/if}
			{:else}
				<p>
					Backing up to "{$backupStatus.folder}"{$backupStatus.at
						? `, last saved ${new Date($backupStatus.at).toLocaleTimeString()}`
						: ''}
				</p>
				<button type="button" on:click={chooseFolder}>Change folder</button>
				<button type="button" on:click={stopBackup}>Stop</button>
			{/if}
		{:else}
			{#if !revolution}<p>
				This browser does not let websites save into a folder. Use the button below after a round.
			</p>{/if}
		{/if}
		<button type="button" on:click={downloadEverything}>Download all saved flows</button>
		{#if !revolution}<p>One file with everything. Open it here to bring the flows back.</p>{/if}
	</section>
</div>

<style>
	.top {
		width: min(calc(100vw - var(--padding) * 2), 500px);
		/* taller than the screen scrolls inside, so the top is never out of reach */
		max-height: calc(100vh - var(--padding) * 6);
		max-height: calc(100dvh - var(--padding) * 6);
		box-sizing: border-box;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		overflow: auto;
	}
	/* two columns don't fit a phone */
	@media (max-width: 500px) {
		.top {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	ul {
		line-height: 1.6em;
		margin: 0;
		padding-left: var(--padding-big);
		color: var(--color-subtle);
		text-align: left;
		width: 100%;
		box-sizing: border-box;
	}
	p {
		margin: 0;
		padding: 0;
		color: var(--color-subtle);
		text-align: center;
	}

	section {
		width: 100%;
		padding: var(--padding-big);
		padding-top: calc(var(--button-size) + var(--padding) * 2);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--padding);
	}
	.upload {
		background: var(--background-secondary);
	}
	.cloud {
		grid-column: 1 / -1;
	}
	.tidy section,
	.tidy .cloud :global(.cloud) {
		padding-top: var(--padding);
		padding-bottom: var(--padding);
	}
	.tidy .download,
	.tidy .upload {
		grid-column: 1 / -1;
		background: none;
	}
	/* room for the popup's title and close button */
	.tidy .download {
		padding-top: calc(var(--button-size) + var(--padding) * 2);
	}
	.cloud :global(.cloud) {
		padding-top: var(--padding-big);
	}
	.backup {
		grid-column: 1 / -1;
		padding-top: var(--padding-big);
		text-align: center;
	}
	.backup button {
		padding: 6px 12px;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		cursor: pointer;
	}
	.backup p {
		font-size: 0.85rem;
	}
</style>
