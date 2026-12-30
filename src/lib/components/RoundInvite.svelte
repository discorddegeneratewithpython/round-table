<script lang="ts">
	import { revolution } from '$lib/beta/track';
	import { base } from '$app/paths';
	import { tick } from 'svelte';

	export let kind: 'round' | 'partner';
	export let code: string;
	export let ready = true;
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
	<h4>{title}</h4>
	<p>{kind === 'round' ? 'For opponents. See dropped speeches only.' : 'For your teammate only. See and edit each other’s flows.'}</p>
	<button class="raw" type="button" aria-label={`Copy ${kind} code`} title="Copy code only" on:click={() => copy(true)}><code class:fours={revolution}>{#if revolution}{#each code.match(/.{1,4}/g) ?? [] as four}<span>{four}</span>{/each}{:else}{code}{/if}</code>{#if rawCopied}<small role="status">Copied</small>{/if}</button>
	<div class="ways">
		<button type="button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${kind} QR code`}
			disabled={!ready} on:click={reveal}>{open ? 'Hide QR code' : 'Show QR code'}</button>
		<button type="button" aria-label={`Copy ${kind} invite text`} disabled={!ready} on:click={() => copy()}>{copied ? 'Copied' : 'Copy text'}</button>
	</div>
	{#if open}
		{#if qr}<div class="qr" role="img" aria-label={`${title} invite QR`}><span aria-hidden="true">{@html qr}</span></div>
		{:else if sharing}<small>Preparing the QR code…</small>
		{:else if qrError}<small>Couldn’t load the QR code. Use Copy text, or hide it and try again.</small>{/if}
	{/if}
	{#if manual}<textarea aria-label={`${title} invite text`} rows="3" bind:this={field} value={manual} readonly />{/if}
</section>

<style>
	.fours span:not(:last-child) {
		margin-right: 0.55em;
	}
	.invite { padding: 12px 0; }
	h4, p { margin: 0 0 4px; }
	p { color: var(--text-weak); font-size: .9rem; }
	.raw { display: block; margin: 4px 0 8px; padding: 0; min-height: 35px; text-align: left; border: 0; background: transparent; }
	.raw code { overflow-wrap: anywhere; }
	.raw small { margin-left: 6px; }
	.ways { display: flex; flex-wrap: wrap; gap: 8px; }
	button { color: var(--text); background: var(--background-indent); border: 1px solid var(--background-active);
		min-height: 40px; border-radius: 6px; padding: 6px 12px; font: inherit; cursor: pointer; }
	button:disabled { opacity: .5; cursor: default; }
	.qr { width: min(208px, 100%); aspect-ratio: 1; margin-top: 10px; background: #fff; color: #000; }
	.qr :global(svg) { display: block; width: 100%; height: 100%; }
	textarea { width: 100%; margin-top: 8px; box-sizing: border-box; font: inherit; }
</style>
