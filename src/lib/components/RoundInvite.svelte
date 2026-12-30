<script lang="ts">
	import { revolution } from '$lib/beta/track';
	import { base } from '$app/paths';
	import { tick } from 'svelte';

	export let kind: 'round' | 'partner';
	export let code: string;
	export let ready = true;
	// inside a card that already says whose code this is
	export let bare = false;
	export let active: '' | 'round' | 'partner' = '';
	$: open = active === kind;
	$: title = kind === 'round' ? 'Round code' : 'Partner code';
	$: message = kind === 'round' ? 'Join my Round Table round to see dropped speeches:'
		: 'Join me as a partner in Round Table to see and edit our flows:';
	let qr = '';
	let sharing = false;
	let copied = false;
	let manual = '';
	let rawCopied = false;
	let qrError = false;
	let field: HTMLTextAreaElement;

	function link() {
		const url = new URL(`${base}/app`, location.origin);
		url.hash = new URLSearchParams({ [kind]: code }).toString();
		return url.href;
	}
	async function reveal() {
		active = open ? '' : kind;
		if (!active || qr) return;
		sharing = true;
		qrError = false;
		try {
			const { default: qrcode } = await import('qrcode-generator');
			const matrix = qrcode(0, 'M');
			matrix.addData(link());
			matrix.make();
			qr = matrix.createSvgTag({ cellSize: 5, margin: 20, scalable: true });
		} catch {
			qrError = true;
		} finally {
			sharing = false;
		}
	}
	async function copy(raw = false) {
		const text = raw ? code : `${message}\n${link()}`;
		try {
			await navigator.clipboard.writeText(text);
			if (raw) rawCopied = true;
			else copied = true;
			setTimeout(() => { copied = false; rawCopied = false; }, 2000);
		} catch {
			manual = text;
			await tick();
			field.focus();
			field.select();
		}
	}
</script>

<section class="invite" aria-label={title}>
	{#if !bare}<h4>{title}</h4>
	<p>{kind === 'round' ? 'For opponents. See dropped speeches only.' : 'For your teammate only. See and edit each other’s flows.'}</p>
	{/if}
	<button class="raw" type="button" aria-label={`Copy ${kind} code`} title="Copy code only" on:click={() => copy(true)}><code class:fours={revolution}>{#if revolution}{#each code.match(/.{1,4}/g) ?? [] as four}<span>{four}</span>{/each}{:else}{code}{/if}</code>{#if rawCopied}<small role="status">Copied</small>{/if}</button>
	<div class="ways">
		<button type="button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${kind} QR code`}
			disabled={!ready} on:click={reveal}>{open ? 'Hide QR code' : 'Show QR code'}</button>
		<button type="button" aria-label={`Copy ${kind} invite text`} class="send" disabled={!ready} on:click={() => copy()}>{copied ? 'Copied' : 'Copy text'}</button>
	</div>
	{#if open}
		{#if qr}<div class="qr" role="img" aria-label={`${title} invite QR`}><span aria-hidden="true">{@html qr}</span></div>
		{:else if sharing}<small>Preparing the QR code…</small>
		{:else if qrError}<small>Couldn’t load the QR code. Use Copy text, or hide it and try again.</small>{/if}
	{/if}
	{#if manual}<textarea aria-label={`${title} invite text`} rows="3" bind:this={field} value={manual} readonly />{/if}
</section>

<style>
	.invite {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		width: 100%;
		max-width: 22rem;
		margin: 0 auto;
		padding: 12px 0;
		text-align: center;
	}
	h4,
	p {
		margin: 0;
	}
	h4 {
		font-size: 1.05rem;
	}
	p {
		color: var(--text-weak);
		font-size: 0.86rem;
	}
	button {
		color: var(--text);
		min-height: 48px;
		border-radius: 14px;
		padding: 6px 12px;
		font-family: var(--font-family);
		font-weight: 700;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.raw {
		width: 100%;
		background: var(--background-indent);
		border: 1px solid var(--background-active);
	}
	.raw code {
		display: block;
		overflow-wrap: anywhere;
		font-size: 0.95rem;
	}
	.fours span:not(:last-child) {
		margin-right: 0.55em;
	}
	.raw small {
		display: block;
	}
	.ways {
		display: flex;
		gap: 8px;
		width: 100%;
	}
	.ways button {
		flex: 1 1 0;
		background: transparent;
		border: 1px solid var(--brand);
	}
	.ways button.send {
		background: var(--brand);
		color: white;
	}
	.qr {
		width: min(208px, 100%);
		aspect-ratio: 1;
		background: #fff;
		color: #000;
		border-radius: 14px;
		overflow: hidden;
	}
	.qr :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
	}
	textarea {
		width: 100%;
		box-sizing: border-box;
		font: inherit;
	}
</style>
