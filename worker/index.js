// Worker entry: the SvelteKit build plus the room Durable Object, with a down page.
import app from '../.svelte-kit/cloudflare-worker/_worker.js';
import { downResponse } from './down.js';
export { RoomObject } from './rooms.ts';

export default {
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		const { pathname } = url;
		// A bare "roundtabledebate.com" can arrive as plain http, where parts of the app don't work.
		if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 301);
		}
		// A missing built file must never be remembered: the header for real ones says "keep for a year".
		if (pathname.startsWith('/_rt/immutable/')) {
			const file = await env.ASSETS.fetch(request);
			return file.status === 404
				? new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
				: file;
		}
		// Tabs from before the move to /_rt ask here whether there's a new version. Saying yes makes them load fresh.
		if (pathname === '/_app/version.json')
			return Response.json({ version: 'moved' }, { headers: { 'cache-control': 'no-store' } });
		if (pathname.startsWith('/_app/'))
			return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
		const api = pathname.startsWith('/api/');
		// /down is a preview of the page; MAINTENANCE=on puts it up for everyone.
		if (env.MAINTENANCE === 'on') return downResponse(api);
		if (pathname === '/down') return downResponse(false, 200);
		if (pathname === '/api/round/live') {
			const code = url.searchParams.get('code') ?? '';
			// Browsers always say where a socket comes from, so other sites can't open one.
			if (
				request.headers.get('upgrade') !== 'websocket' ||
				request.headers.get('origin') !== url.origin ||
				!/^[0-9A-F]{20}$/.test(code)
			)
				return new Response(null, { status: 400 });
			return env.ROOMS.getByName(code).fetch(request);
		}
		try {
			const response = await app.fetch(request, env, ctx);
			if (response.status >= 500 && !api) return downResponse(false);
			// The spare workers.dev address stays usable but out of search results.
			if (!url.hostname.endsWith('.workers.dev') || response.status === 101) return response;
			const copy = new Response(response.body, response);
			copy.headers.set('x-robots-tag', 'noindex');
			return copy;
		} catch (error) {
			console.error(error);
			return downResponse(api);
		}
	}
};
