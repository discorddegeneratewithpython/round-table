import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
	preprocess: vitePreprocess(),
	kit: {
		// a new folder for built files, so nothing a browser cached under the old one is reused
		appDir: '_rt',
		adapter: adapter({
			config: 'wrangler.adapter.jsonc',
			platformProxy: { configPath: 'wrangler.adapter.jsonc' }
		}) }
};
