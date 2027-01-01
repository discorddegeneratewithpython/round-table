/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// Keeps the whole app on the device so it opens and works with no signal.
// Pages come from the network when it answers, so new versions still arrive.
// Nothing under /api is ever stored: rooms are live or not at all.
import { base, build, files, prerendered, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
// /beta shares the address with the main site: each only ever clears its own
const FAMILY = base === '/revolution' ? 'rt-rev-app-' : base ? 'rt-beta-app-' : 'round-table-';
const CACHE = FAMILY + version;
// Only what the app needs with no signal is downloaded ahead. Old-format fonts, front-page and
// link-preview pictures and the download page would only slow a weak connection.
const EXTRA = ['/splash/', '/_', '/landing/', '/og.png', '/download.html', '/sitemap.xml', '/robots.txt'];
const ASSETS = [
	...build.filter((f) => !f.endsWith('.woff')),
	...files.filter((f) => !EXTRA.some((x) => f.startsWith(base + x)))
];
const PAGES = prerendered;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			// A down page or a broken download fails the install, and the last good copy stays.
			await cache.addAll([...ASSETS, ...PAGES]);
			await sw.skipWaiting();
		})()
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			// The last few versions stay, for tabs that are still running it.
			const old = (await caches.keys()).filter((k) => k.startsWith(FAMILY) && k !== CACHE);
			await Promise.all(old.slice(0, -3).map((k) => caches.delete(k)));
			await sw.clients.claim();
		})()
	);
});

async function page(request: Request, path: string) {
	const cache = await caches.open(CACHE);
	const saved = (await cache.match(path, { ignoreSearch: true })) ?? (await cache.match(`${base}/app`));
	const network = fetch(request);
	if (!saved) return network;
	// Tournament wifi often says "connected" and then never answers.
	const slow = new Promise<Response>((resolve) => setTimeout(() => resolve(saved.clone()), 1500));
	return Promise.race([network.catch(() => saved.clone()), slow]);
}

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== sw.location.origin) return;
	if (url.pathname.startsWith('/api/') || url.pathname === '/down') return;
	if (request.mode === 'navigate') {
		event.respondWith(page(request, url.pathname));
		return;
	}
	event.respondWith(
		caches.match(request, { ignoreSearch: true }).then((hit) => hit ?? fetch(request))
	);
});
