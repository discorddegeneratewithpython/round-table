<script lang="ts">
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

<div class="top">
	{#if engine}<CloudBackup />{/if}
	<section class="download">
		<Button
			icon="download"
			text="download as JSON"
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
		<ul>
			<li>Can reopen file in this editor</li>
			<li>More data is saved (last focused cell etc.)</li>
		</ul>
		<Button
			icon="download"
			text="download as XLSX"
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
		<ul>
			<li>Anyone can view it</li>
		</ul>
	</section>
	<section class="upload">
		<Button
			icon="upload"
			text="choose file from computer"
			tooltip="upload a JSON file from your computer"
			tooltipLayout="top"
			on:click={openUploadDialog}
			palette="accent"
		/>
		<p>Or drag and drop a JSON file anywhere in this window</p>
	</section>
	<section class="backup">
		<strong>Backup</strong>
		{#if folders}
			{#if $backupStatus.state === 'off'}
				<button type="button" on:click={chooseFolder}>Back up to a folder...</button>
				<p>
					Saves the flow you are working on into a folder you pick, a few seconds after each change.
				</p>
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
			<p>
				This browser does not let websites save into a folder. Use the button below after a round.
			</p>
		{/if}
		<button type="button" on:click={downloadEverything}>Download all saved flows</button>
		<p>One file with everything. Open it here to bring the flows back.</p>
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
