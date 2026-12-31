// Its own worker, for the early beta at /beta (and old /revolution links), so putting it out can't touch the main site.
// Rooms and uploads are asked of /api, which stays with the main site.
// Cards sent between partners have a small box of their own, here.
export { CardBox } from './cards.js';

async function cards(request, env, url) {
	const no = (status, error) => Response.json({ error }, { status });
	const origin = request.headers.get('origin');
	if (request.headers.get('upgrade') === 'websocket') {
		const code = url.searchParams.get('code') ?? '';
		if (origin !== url.origin || !/^[0-9A-F]{20}$/.test(code)) return no(401, 'Join a round first.');
		return env.CARDS.get(env.CARDS.idFromName(code)).fetch(request);
	}
	if (request.method !== 'POST' || origin !== url.origin) return no(401, 'Send this from the app.');
	const body = await request.text();
	if (body.length > 700_000) return no(413, 'That is too much to send at once.');
	let data;
	try {
		data = JSON.parse(body);
	} catch {
		return no(400, 'Expected JSON.');
	}
	const code = String(data?.code ?? '');
	const token = request.headers.get('x-round-token') ?? '';
	if (!/^[0-9A-F]{20}$/.test(code) || !token || token.length > 200) return no(401, 'Join a round first.');
	const stub = env.CARDS.get(env.CARDS.idFromName(code));
	const result = await stub.handle(code, token, url.origin, data);
	return Response.json(result, {
		status: result.status ?? 200,
		headers: { 'cache-control': 'no-store' }
	});
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 301);
		}
		const path = url.pathname;
		const under = (root) => path === root || path.startsWith(root + '/');
		// only /beta and /revolution are routed here; anything else is the main site's
		if (!under('/beta') && !under('/revolution')) return env.MAIN.fetch(request);
		// tabs opened before the move still ask at the old address
		if (path === '/beta/api/cards' || path === '/revolution/api/cards') return cards(request, env, url);
		// an installed copy of /revolution keeps pages on the device: this makes it let go
		if (path === '/revolution/service-worker.js')
			return new Response(
				"self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil(self.registration.unregister()));",
				{ headers: { 'content-type': 'text/javascript', 'cache-control': 'no-store' } }
			);
		if (under('/revolution')) {
			// temporary (302), so going back doesn't fight a remembered redirect. The part after
			// # (invite codes) stays with the browser.
			url.pathname = '/beta' + path.slice('/revolution'.length);
			return Response.redirect(url.toString(), 302);
		}
		// the front page lives in the folder, and answers at /beta with or without the slash
		const front = path === '/beta';
		const file = await env.ASSETS.fetch(front ? new Request(new URL('/beta/', url), request) : request);
		const out = new Response(file.body, file);
		out.headers.set('x-robots-tag', 'noindex');
		return out;
	}
};
