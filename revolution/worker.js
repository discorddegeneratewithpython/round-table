// Its own worker, only for /revolution, so putting it out can't touch the main site.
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
		// only /revolution is routed here; anything else (a local run) is the main site's
		if (url.pathname !== '/revolution' && !url.pathname.startsWith('/revolution/'))
			return env.MAIN.fetch(request);
		if (url.pathname === '/revolution/api/cards') return cards(request, env, url);
		// the front page lives in the folder, and answers at /revolution with or without the slash
		const front = url.pathname === '/revolution';
		const file = await env.ASSETS.fetch(front ? new Request(new URL('/revolution/', url), request) : request);
		const out = new Response(file.body, file);
		out.headers.set('x-robots-tag', 'noindex');
		return out;
	}
};
