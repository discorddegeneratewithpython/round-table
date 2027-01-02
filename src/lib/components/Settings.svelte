<script lang="ts">
	import { revolution } from '$lib/beta/track';
	import Setting from './Setting.svelte';
	import CustomFormat from './CustomFormat.svelte';
	import { engine } from '$lib/beta/engine';
	import { debateStyleMap } from '$lib/models/debateStyle';
	import Button from './Button.svelte';
	import ButtonBar from './ButtonBar.svelte';
	import { settingsGroups, settings } from '$lib/models/settings';
	import { onDestroy } from 'svelte';
	import { settingScrollerIn, settingScrollerOut, settingTitleInOut } from '$lib/models/transition';
	import { downloadSettingsJson } from '$lib/models/file';

	export const closePopup: () => void = () => {};
	onDestroy(() => {
		settings.saveToLocalStorage();
	});

	let settingComponents: Setting[][] = [];
	let groupHeaderElements: HTMLElement[] = [];
	for (let i = 0; i < settingsGroups.length; i++) {
		settingComponents.push([]);
	}
	function scrollToSettingElement(groupIndex: number, index: number) {
		settingComponents[groupIndex][index].scrollToSelf();
	}
	function scrollToGroupHeader(groupIndex: number) {
		groupHeaderElements[groupIndex].scrollIntoView();
	}
	let groupVisibilities: boolean[];
	let settingVisibilities: boolean[][];
	let custom = false;
	function updateVisibilities() {
		custom = debateStyleMap[settings.data.debateStyle.value as number] === 'custom';
		settingVisibilities = settingsGroups.map((group, _groupIndex) => {
			return group.settings.map((key, _index) => {
				if (!settings.data[key]) {
					console.log(`Key: ${key} does not exist in settings.`);
					return false;
				}
				if (
					!settings.data[key].visibilityCondition ||
					(settings.data[key].visibilityCondition && settings.data[key].visibilityCondition())
				) {
					return true;
				}
				return false;
			});
		});
		groupVisibilities = settingVisibilities.map((group, _groupIndex) => {
			return group.some((vis) => vis);
		});
	}
	updateVisibilities();
	onDestroy(
		settings.subscribe(['any'], () => {
			updateVisibilities();
		})
	);

	function openUploadDialog() {
		(document.getElementById('uploadId') as HTMLElement).click();
		closePopup();
	}
</script>

<div class="top palette-plain" class:roomy={engine}>
	<div class="outline">
		<div class="outlineScroll" class:customScrollbar={settings.data.customScrollbar.value}>
			<ul>
				{#each settingsGroups as group, groupIndex}
					{#if groupVisibilities[groupIndex]}
						<li
							class="title"
							in:settingTitleInOut={{ skip: false }}
							out:settingTitleInOut={{ skip: false }}
						>
							<button
								on:click={(e) => {
									scrollToGroupHeader(groupIndex);
								}}
							>
								{group.name}
							</button>
						</li>
					{/if}
					{#each group.settings as key, index}
						{#if settingVisibilities[groupIndex][index]}
							<li in:settingScrollerIn={{ skip: false }} out:settingScrollerOut={{ skip: false }}>
								<button on:click={() => scrollToSettingElement(groupIndex, index)}>
									{settings.data[key].name}
								</button>
							</li>
						{/if}
					{/each}
				{/each}
			</ul>
		</div>
	</div>
	<div class="content" class:late={revolution} class:customScrollbar={settings.data.customScrollbar.value}>
		<section class="controls">
			<Button
				icon="arrowRoundLeft"
				text="reset all settings"
				on:click={() => settings.resetToAuto()}
			/>
			<Button
				icon="dots"
				text="randomize settings"
				tooltip="why would you click this"
				on:click={() => settings.randomize()}
			/>
		</section>
		<section class="controls">
			<Button
				icon="upload"
				text="import settings"
				tooltip="import settings from file"
				on:click={() => openUploadDialog()}
			/>
			<Button
				icon="download"
				text="export settings"
				tooltip="export settings to file"
				on:click={() => downloadSettingsJson()}
			/>
		</section>
		<section class="settings">
			<ul>
				<!-- {#each Object.keys(settings.data) as key, index}
					<Setting {key} setting={settings.data[key]} bind:this={settingComponents[index]} />
				{/each} -->
				{#each settingsGroups as group, groupIndex}
					{#if groupVisibilities[groupIndex]}
						<li
							class="title"
							bind:this={groupHeaderElements[groupIndex]}
							in:settingTitleInOut={{ skip: false }}
							out:settingTitleInOut={{ skip: false }}
						>
							<h1>
								{group.name}
							</h1>
						</li>
					{/if}
					{#each group.settings as key, index}
						{#if settingVisibilities[groupIndex][index]}
							<Setting
								{key}
								setting={settings.data[key]}
								bind:this={settingComponents[groupIndex][index]}
							/>
							{#if engine && key === 'debateStyle' && custom}<CustomFormat />{/if}
						{/if}
					{/each}
				{/each}
			</ul>
		</section>
	</div>
</div>

<style>
	/* the settings first; reset, randomize and files at the end */
	.content.late {
		display: flex;
		flex-direction: column;
	}
	.late > :global(*) {
		flex: 0 0 auto;
	}
	.late > .controls {
		order: 1;
	}
	.top {
		width: min(calc(100vw - var(--padding) * 2), 1100px);
		height: min(calc(100vh - var(--padding) * 2), 700px);
		display: grid;
		grid-template-columns: calc(max(150px, 20%) + var(--padding-big)) 1fr;
	}
	/* a phone has no width to spare for the index, so the settings get all of it */
	@media (max-width: 700px) {
		.top.roomy {
			grid-template-columns: minmax(0, 1fr);
		}
		.roomy .outline {
			display: none;
		}
		.roomy .content {
			/* scrolls under the title row, not through it */
			margin-top: calc(var(--button-size) + var(--padding) * 2);
			padding-top: 0;
			min-height: 0;
			height: calc(100% - var(--button-size) - var(--padding) * 2);
			overflow-x: clip;
		}
		/* centred rows that are too wide would lose their left edge off screen */
		.roomy .settings ul {
			align-items: stretch;
			min-width: 0;
		}
		.roomy .settings :global(li) {
			min-width: 0;
			max-width: 100%;
		}
		.roomy .content :global(.titleReset) {
			box-sizing: border-box;
			width: 100%;
			max-width: 100%;
		}
	}
	.outline {
		width: 100%;
		padding-top: calc(var(--button-size) + var(--padding) * 2);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: left;
		gap: var(--padding);
		background-color: var(--background-secondary);
		overflow: hidden;
	}
	.outlineScroll {
		overflow: auto;
		height: 100%;
		padding: 0 var(--padding);
	}
	.outlineScroll ul {
		padding-bottom: 50vh;
	}

	.settings .title {
		width: 100%;
		max-width: 30rem;
		box-sizing: border-box;
		padding: calc(var(--padding-big) * 2) var(--padding) var(--padding) var(--padding);
	}
	.settings .title h1 {
		font-weight: var(--font-weight-bold);
	}
	.outline button {
		border: none;
		background: none;
		display: block;
		width: calc(100% - var(--padding));
		text-align: left;
		border-radius: var(--border-radius);
		color: var(--this-text);
		padding: var(--padding);
		overflow-wrap: break-word;
		transition: background var(--transition-speed);
		font-weight: var(--font-weight);
		margin-left: var(--padding);
	}
	.outline button:hover {
		background-color: var(--this-background-indent);
	}
	.outline button:active {
		transition: none;
		background-color: var(--this-background-active);
	}

	.outline .title button {
		font-weight: var(--font-weight-bold);
		margin-top: var(--padding);
		padding: var(--padding);
		margin-left: 0;
		width: 100%;
	}

	.content {
		box-sizing: border-box;
		width: 100%;
		padding-top: calc(var(--button-size) + var(--padding));
		overflow: auto;
		scroll-behavior: smooth;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--padding-big);
		height: inherit;
		position: relative;
	}
	.settings {
		width: 100%;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.settings ul {
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.content > .settings > ul {
		padding-bottom: 50vh;
	}
	.controls {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: var(--padding);
		justify-content: center;
	}
	@media (max-width: 800px) {
		.controls {
			flex-direction: column;
		}
	}
	@media (min-width: 1000px) {
		.content > .settings > ul {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			column-gap: 28px;
			align-items: start;
			justify-items: center;
			padding-left: 16px;
			padding-right: 16px;
			box-sizing: border-box;
		}
		.content > .settings > ul > .title {
			grid-column: 1 / -1;
			max-width: none;
		}
	}
</style>
