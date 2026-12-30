<script lang="ts">
	import { revolution } from '$lib/beta/track';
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
		<p>
			{#if revolution}Safe if this browser is cleared, and on your other devices. No account. Locked
			on your device first, so we can't read them.{:else}Keeps your flows safe if this browser gets cleared, and brings them to your other devices. No
			account. They're locked on your device before they leave, so we can't read them.{/if}
		</p>
		<div class="row">
			<button
				type="button"
				disabled={working}
				on:click={() =>
					act(async () => {
						await turnOn();
						await reveal();
					})}>Turn on</button
			>
			<button type="button" on:click={() => (adding = !adding)}>I have a recovery key</button>
		</div>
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
	{:else}
		<p aria-live="polite">
			{$cloud.busy
				? 'Backing up...'
				: $cloud.at
				? `Backed up ${ago($cloud.at, Math.max(now, $cloud.at))}`
				: 'On, not backed up yet'}
		</p>
		<div class="row">
			<button type="button" disabled={$cloud.busy} on:click={() => act(syncNow)}>Back up now</button
			>
			<button type="button" on:click={() => (shown ? (shown = false) : reveal())}
				>{shown ? 'Hide' : 'Show'} recovery key</button
			>
		</div>
		{#if shown}
			<code>{key}</code>
			<button
				type="button"
				on:click={async () => {
					await navigator.clipboard.writeText(key);
					copied = true;
					setTimeout(() => (copied = false), 2000);
				}}>{copied ? 'Copied' : 'Copy key'}</button
			>
			<!-- made right here from the key, nothing from outside -->
			<div class="qr">{@html qr}</div>
			<p>
				<b>Save this key somewhere.</b> Scan the code or paste the key to add a phone or laptop. If you
				lose the key and every device, the backup can't be recovered. Anyone who has it can read and
				delete your backup, so keep it to yourself.
			</p>
		{/if}
		<div class="row">
			<button type="button" on:click={turnOff}>Turn off on this device</button>
			<button
				type="button"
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
	<p class="small">
		{#if revolution}Unused backups are deleted after a year. Block files and settings stay on this
		device.{:else}We store only the locked copy. A backup nobody uses for a year is deleted. Speech builder files
		and settings stay on this device.{/if}
	</p>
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
