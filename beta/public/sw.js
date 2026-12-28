// Network first, so a new beta shows up right away; the last good copy covers no signal.
const CACHE = 'rt-beta-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
	const { request } = e;
	if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
	e.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			try {
				const fresh = await fetch(request);
				if (fresh.ok) await cache.put(request, fresh.clone());
				return fresh;
			} catch {
				return (await cache.match(request, { ignoreSearch: true })) ?? Response.error();
			}
		})()
	);
});
