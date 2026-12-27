<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';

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
				for (const worker of await navigator.serviceWorker.getRegistrations()) await worker.unregister();
			}
		} catch {
			// no worker or storage here: a plain reload still helps
		}
		location.reload();
	});
</script>

<main>
	{#if trying}
		<h1>One sec</h1>
		<p>Fetching a fresh copy.</p>
	{:else}
		<h1>{$page.status === 404 ? 'No seat there' : "That didn't load"}</h1>
		<p>Your saved flows are safe on this device.</p>
		<p><button type="button" on:click={() => location.reload()}>Reload</button> <a href="/" data-sveltekit-reload>Front page</a></p>
	{/if}
</main>

<style>
	main { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 80vh; padding: 24px; text-align: center; }
	button, a { font: inherit; color: inherit; margin: 0 8px; padding: 10px 18px; border: 1px solid currentColor; border-radius: 10px; background: none; text-decoration: none; }
</style>
