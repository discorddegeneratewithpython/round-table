<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import RoundTable from '$lib/components/scenes/RoundTable.svelte';

	// A tab left open across an update can ask for files that are gone. Start
	// over with fresh ones. Saved flows are never touched.
	let trying = false;
	onMount(async () => {
		const last = Number(sessionStorage.getItem('rt-retry') || 0);
		if ($page.status < 500 || Date.now() - last < 30000) return;
		sessionStorage.setItem('rt-retry', String(Date.now()));
		trying = true;
		try {
			// offline, the stored copy is all there is, so keep it
			if (navigator.onLine) {
				for (const name of await caches.keys()) await caches.delete(name);
				for (const worker of await navigator.serviceWorker.getRegistrations())
					await worker.unregister();
			}
		} catch {
			// no worker or storage here: a plain reload still helps
		}
		location.reload();
	});
</script>

<main>
	<div class="table">
		<RoundTable size="11rem" />
	</div>
	<p class="brand">Round Table</p>
	{#if trying}
		<h1>Pulling up a fresh chair</h1>
		<p>One sec, grabbing the latest version.</p>
	{:else}
		<h1>{$page.status === 404 ? 'No seat there' : 'That chair wobbled'}</h1>
		<p>
			{$page.status === 404 ? "That page doesn't exist." : "The page didn't load."} Your saved flows
			are safe on this device.
		</p>
		<div class="actions">
			<button type="button" on:click={() => location.reload()}>Reload</button>
			<a href="/" data-sveltekit-reload>Front page</a>
		</div>
	{/if}
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		min-height: 90vh;
		padding: 24px;
		text-align: center;
		box-sizing: border-box;
	}
	.table {
		position: relative;
		width: 11rem;
		height: 11rem;
		margin-bottom: 8px;
	}
	.brand {
		margin: 0;
		font-size: 0.85rem;
		font-weight: 700;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: hsl(266, 60%, 62%);
	}
	h1 {
		margin: 0;
		font-size: 1.8rem;
		line-height: 1.2;
	}
	p {
		margin: 0;
		max-width: 24rem;
		color: var(--text-weak);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 10px;
		margin-top: 14px;
	}
	button,
	a {
		font: inherit;
		font-weight: 700;
		min-width: 9rem;
		padding: 12px 18px;
		box-sizing: border-box;
		border: 2px solid hsl(266, 52%, 50%);
		border-radius: 12px;
		text-decoration: none;
		cursor: pointer;
	}
	button {
		background: hsl(266, 52%, 50%);
		color: white;
	}
	a {
		background: none;
		color: inherit;
	}
</style>
