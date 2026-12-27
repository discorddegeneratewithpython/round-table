// Worker entry: the SvelteKit build plus the room Durable Object, with a down page.
import app from '../.svelte-kit/cloudflare-worker/_worker.js';
import { downResponse } from './down.js';
export { RoomObject } from './rooms.ts';

export default {
	async fetch(request, env, ctx) {
		const { pathname } = new URL(request.url);
		const api = pathname.startsWith('/api/');
		// /down is a preview of the page; MAINTENANCE=on puts it up for everyone.
		if (env.MAINTENANCE === 'on') return downResponse(api);
		if (pathname === '/down') return downResponse(false, 200);
		try {
			const response = await app.fetch(request, env, ctx);
			return response.status >= 500 && !api ? downResponse(false) : response;
		} catch (error) {
			console.error(error);
			return downResponse(api);
		}
	}
};
