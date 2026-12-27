// The "we're shuffling some chairs" page. Everything is inline so it still shows
// when the rest of the site is broken.
const chairs = [0, 45, 90, 135, 180, 225, 270, 315]
	.map(
		(a) =>
			`<rect class="chair" x="-15" y="-49" width="30" height="12" rx="6" transform="rotate(${a})" style="animation-delay:${
				(a / 45) * 0.3
			}s"/>`
	)
	.join('');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="refresh" content="30">
<title>Round Table: back in a sec</title>
<link rel="icon" href="/favicon.png?v=3">
<style>
	body { margin:0; min-height:100vh; min-height:100dvh; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:20px; padding:24px; box-sizing:border-box; background:#0e0e18; color:#e4e5ee; font-family:Inter,-apple-system,system-ui,sans-serif; text-align:center; }
	h1 { margin:0; font-size:2.6rem; }
	h2 { margin:0; font-size:1.35rem; font-weight:600; max-width:20ch; }
	p { margin:0; opacity:.7; max-width:30ch; line-height:1.5; }
	svg { width:min(280px,72vw); height:auto; margin:12px 0; }
	.chair { fill:#4f3570; animation:shuffle 2.4s ease-in-out infinite; }
	@keyframes shuffle { 0%,70%,100% { translate:0 0; fill:#4f3570; } 35% { translate:0 0; fill:#a47be0; } }
	.spin { animation:spin 40s linear infinite; }
	@keyframes spin { to { rotate:360deg; } }
	@media (prefers-reduced-motion:reduce) { .chair,.spin { animation:none; } }
</style>
</head>
<body>
	<h1>Round Table</h1>
	<svg viewBox="-52 -52 104 104" role="img" aria-label="A purple round table">
		<g class="spin">${chairs}
			<circle r="32" fill="#643d98"/>
			<path d="M0 0L0-32A32 32 0 0 1 22.6-22.6ZM0 0L32 0A32 32 0 0 1 22.6 22.6ZM0 0L0 32A32 32 0 0 1-22.6 22.6ZM0 0L-32 0A32 32 0 0 1-22.6-22.6Z" fill="#573583"/>
			<circle r="32" fill="none" stroke="#8a5fc4" stroke-width="2"/>
			<circle r="17" fill="#484c55"/>
		</g>
	</svg>
	<h2>We're shuffling some chairs.</h2>
	<p>Back in a few. This page checks again on its own.</p>
</body>
</html>`;

export function downResponse(api, status = 503) {
	const headers = { 'cache-control': 'no-store', 'retry-after': '60' };
	if (api)
		return Response.json(
			{ error: "We're shuffling some chairs. Try again in a few minutes." },
			{ status, headers }
		);
	return new Response(html, {
		status,
		headers: { ...headers, 'content-type': 'text/html; charset=utf-8' }
	});
}
