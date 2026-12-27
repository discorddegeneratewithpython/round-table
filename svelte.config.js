import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
	preprocess: vitePreprocess(),
	kit: {
		// a new folder for built files, so nothing a browser cached under the old one is reused
		appDir: '_rt',
		// small stylesheets ride inside the page, so the first paint doesn't wait for them
		inlineStyleThreshold: 40000,
		// absolute asset addresses, so fonts named in an inlined stylesheet still resolve
		paths: { relative: false },
		adapter: adapter({
			config: 'wrangler.adapter.jsonc',
			platformProxy: { configPath: 'wrangler.adapter.jsonc' }
		})
	}
};
