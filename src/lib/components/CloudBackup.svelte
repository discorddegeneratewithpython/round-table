<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import {
		cloud,
		cloudKey,
		deleteBackup,
		join,
		startCloud,
		syncNow,
		turnOff,
		turnOn
	} from '$lib/models/cloud';

	let shown = false;
	let adding = false;
	let typed = '';
	let working = false;
	let problem = '';
	let copied = false;
	let qr = '';
	let key = '';
	let now = Date.now();

	onMount(() => {
		startCloud();
		const timer = setInterval(() => (now = Date.now()), 10_000);
		return () => clearInterval(timer);
	});

	async function act(what: () => unknown) {
		working = true;
		problem = '';
		try {
			await what();
		} catch (e) {
			problem = navigator.onLine ? (e as Error).message : "You're offline.";
		}
		working = false;
	}
	async function reveal() {
		key = cloudKey();
		shown = !!key;
		if (!shown) return;
		const { default: qrcode } = await import('qrcode-generator');
		const code = qrcode(0, 'M');
		code.addData(`${location.origin}${base}/app#backup=${key}`);
		code.make();
		qr = code.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
	}
	const ago = (at: number, from: number) => {
		const minutes = Math.floor((from - at) / 60_000);
		if (minutes < 1) return 'just now';
		if (minutes < 60) return `${minutes} min ago`;
		return new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
	};
</script>

<section class="cloud">
	<strong>Cloud backup</strong>
	{#if !$cloud.on}
		<p>Don't lose your flows. Get them on your phone and laptop too. No account.</p>
		<button
			type="button"
			class="main"
			disabled={working}
			on:click={() =>
				act(async () => {
					await turnOn();
					await reveal();
				})}>Turn on</button
		>
		<button type="button" class="link" on:click={() => (adding = !adding)}
			>I have a recovery key</button
		>
		{#if adding}
			<form
				on:submit|preventDefault={() =>
					act(async () => {
						await join(typed);
						typed = '';
						adding = false;
					})}
			>
				<input
					bind:value={typed}
					placeholder="paste your recovery key"
					aria-label="Recovery key"
					autocomplete="off"
					autocapitalize="characters"
					spellcheck="false"
				/>
				<button type="submit" disabled={working || !typed.trim()}>Add this device</button>
			</form>
		{/if}
		<p class="small">Locked on your device first, so we can't read them.</p>
	{:else}
		<p class="status" aria-live="polite">
			{$cloud.busy
				? 'Backing up...'
				: $cloud.at
				? `\u2713 Backed up ${ago($cloud.at, Math.max(now, $cloud.at))}`
				: 'On, not backed up yet'}
		</p>
		<div class="row">
			<button
				type="button"
				class="main"
				aria-expanded={shown}
				on:click={() => (shown ? (shown = false) : reveal())}
				>{shown ? 'Hide key' : 'Add another device'}</button
			>
			<button type="button" disabled={$cloud.busy} on:click={() => act(syncNow)}>Back up now</button
			>
		</div>
		{#if shown}
			<div class="key">
				<p><b>Scan this with your other device</b></p>
				<!-- made right here from the key, nothing from outside -->
				<div class="qr">{@html qr}</div>
				<p>or paste this key there, under File, "I have a recovery key":</p>
				<code>{key}</code>
				<button
					type="button"
					on:click={async () => {
						try {
							await navigator.clipboard.writeText(key);
						} catch {
							return; // the key is on screen to copy by hand
						}
						copied = true;
						setTimeout(() => (copied = false), 2000);
					}}>{copied ? 'Copied' : 'Copy key'}</button
				>
				<p>
					<b>Save this key somewhere safe.</b> Lose it and all your devices, and the backup is gone.
					Anyone who has it can read or delete your flows.
				</p>
			</div>
		{/if}
		<div class="row">
			<button type="button" class="link" on:click={turnOff}>Turn off on this device</button>
			<button
				type="button"
				class="link"
				disabled={working}
				on:click={() =>
					confirm(
						'Delete your backup from the server? The flows on your devices stay. This cannot be undone.'
					) && act(deleteBackup)}>Delete my backup</button
			>
		</div>
	{/if}
	{#if problem || $cloud.error}
		<p class="problem" role="alert">{problem || $cloud.error}</p>
	{/if}
	{#if $cloud.on}
		<p class="small">
			Unused backups are deleted after a year. Block files and settings stay on this device.
		</p>
	{/if}
</section>

<style>
	.cloud {
		grid-column: 1 / -1;
		width: 100%;
		box-sizing: border-box;
		padding: var(--padding-big);
		/* room for the popup's close button */
		padding-top: calc(var(--button-size) + var(--padding) * 2);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--padding);
		text-align: center;
	}
	p {
		margin: 0;
		color: var(--color-subtle);
		font-size: 0.85rem;
	}
	.small {
		font-size: 0.75rem;
	}
	.problem {
		color: var(--text);
		font-weight: bold;
	}
	strong {
		font-size: 1.05rem;
	}
	.status {
		color: var(--text);
		font-size: 1rem;
	}
	.key {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--padding);
		width: min(22rem, 100%);
		box-sizing: border-box;
		padding: var(--padding-big);
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
	}
	.cloud button.main {
		min-height: 40px;
		padding: 8px 20px;
		background: var(--background-active);
		font-weight: bold;
	}
	.cloud button.link {
		border: 0;
		background: none;
		color: var(--color-subtle);
		text-decoration: underline;
		font-size: 0.85rem;
	}
	.cloud {
		border-bottom: 1px solid var(--background-active);
	}
	.row,
	form {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--padding);
	}
	button,
	input {
		padding: 6px 12px;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		font: inherit;
	}
	button {
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.5;
	}
	input {
		/* 16px keeps iPhones from zooming in */
		font-size: 16px;
		width: min(20rem, 100%);
	}
	code {
		font-size: 1rem;
		user-select: all;
		word-break: break-all;
	}
	.qr {
		width: 11rem;
		background: white;
		border-radius: var(--border-radius);
		line-height: 0;
	}
</style>
