import { defineConfig } from '@playwright/test';

// Runs the built app in Cloudflare's local runtime, with real Durable Objects.
export default defineConfig({
	testDir: '../tests',
	testMatch: '**/round-desk.spec.ts',
	use: { browserName: 'chromium' },
	webServer: {
		command: 'npx wrangler dev --port 8888 --persist-to /tmp/flower-wrangler',
		url: 'http://localhost:8888',
		cwd: '..',
		timeout: 180_000
	}
});
