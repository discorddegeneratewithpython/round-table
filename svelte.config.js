import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// BETA=1 builds the same app to live under /beta, and REVOLUTION=1 under /revolution,
// each in folders of its own
const track = process.env.REVOLUTION ? 'revolution' : process.env.BETA ? 'beta' : '';

export default {
	preprocess: vitePreprocess(),
	kit: {
		// a new folder for built files, so nothing a browser cached under the old one is reused
		appDir: '_rt',
		outDir: track ? `.svelte-kit-${track}` : '.svelte-kit',
		// small stylesheets ride inside the page, so the first paint doesn't wait for them
		inlineStyleThreshold: 40000,
		// absolute asset addresses, so fonts named in an inlined stylesheet still resolve
		paths: { relative: false, base: track ? `/${track}` : '' },
		adapter: adapter({
			config: track ? `${track}/adapter.jsonc` : 'wrangler.adapter.jsonc',
			platformProxy: { configPath: track ? `${track}/adapter.jsonc` : 'wrangler.adapter.jsonc' }
		})
	}
};
