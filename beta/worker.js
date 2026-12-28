// Its own worker, only for /beta, so putting out a beta can't touch the main site.
// Rooms and uploads are asked of /api, which stays with the main site.
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
			url.protocol = 'https:';
			return Response.redirect(url.toString(), 301);
		}
		if (url.pathname === '/beta' || url.pathname === '/beta/')
			return Response.redirect(new URL('/beta/app', url).toString(), 302);
		if (!url.pathname.startsWith('/beta/')) return fetch(request);
		const file = await env.ASSETS.fetch(request);
		const out = new Response(file.body, file);
		out.headers.set('x-robots-tag', 'noindex');
		return out;
	}
};
