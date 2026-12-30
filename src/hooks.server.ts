import type { Handle } from '@sveltejs/kit';

// Pages are drawn in the browser, so the title, description and front page text are
// written into the built HTML for search engines and link previews.
const title = 'Round Table: free debate flowing app';
const description =
	'debate flow, upgraded. Free debate flowing app for Public Forum, Lincoln-Douglas, Policy, Congress and World Schools. Flow on a phone or laptop, drop speeches to the room and work live with your partner. No sign-up.';

const head = (path: string) =>
	`<title>${title}</title>
		<meta name="description" content="${description}" />
		<link rel="canonical" href="https://roundtabledebate.com${path}" />`;

const data = JSON.stringify({
	'@context': 'https://schema.org',
	'@type': 'WebApplication',
	name: 'Round Table',
	url: 'https://roundtabledebate.com/',
	description,
	applicationCategory: 'EducationalApplication',
	operatingSystem: 'Any',
	image: 'https://roundtabledebate.com/og.png',
	offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
});

const text = `<noscript>
			<h1>Round Table</h1>
			<p>${description}</p>
			<ul>
				<li>Flow with speech columns, keyboard shortcuts and timers</li>
				<li>Keep flows in folders, search them and go back to older versions</li>
				<li>Speech drop by round code, partner flow by partner code</li>
				<li>Team notes with your partner, and QR or text invites</li>
				<li>Cloud backup with a recovery key, no account</li>
				<li>Build a speech from your block file</li>
				<li>Tournament workspaces for rounds, RFDs and files</li>
				<li>Core, the new efficient engine, in beta</li>
				<li>Works with no signal after the first visit</li>
			</ul>
			<p><a href="/app">Open the app</a>. It needs JavaScript.</p>
		</noscript>`;

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) => {
			const path = event.url.pathname;
			if (path !== '/' && path !== '/app') return html;
			const front = path === '/';
			return html
				.replace(
					'<meta charset="utf-8" />',
					`<meta charset="utf-8" />\n\t\t${head(path)}` +
						(front ? `\n\t\t<script type="application/ld+json">${data}</script>` : '')
				)
				.replace(/(<body[^>]*>)/, front ? `$1\n\t\t${text}` : '$1');
		}
	});
