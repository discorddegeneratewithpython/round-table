import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// BETA=1 builds the same app to live under /beta, in folders of its own
const beta = !!process.env.BETA;

export default {
	preprocess: vitePreprocess(),
	kit: {
		// a new folder for built files, so nothing a browser cached under the old one is reused
		appDir: '_rt',
		outDir: beta ? '.svelte-kit-beta' : '.svelte-kit',
		// small stylesheets ride inside the page, so the first paint doesn't wait for them
		inlineStyleThreshold: 40000,
		// absolute asset addresses, so fonts named in an inlined stylesheet still resolve
		paths: { relative: false, base: beta ? '/beta' : '' },
		adapter: adapter({
			config: beta ? 'beta/adapter.jsonc' : 'wrangler.adapter.jsonc',
			platformProxy: { configPath: beta ? 'beta/adapter.jsonc' : 'wrangler.adapter.jsonc' }
		})
	}
};
