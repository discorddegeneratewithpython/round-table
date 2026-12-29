import { defineConfig } from '@playwright/test';

// Runs the built app in Cloudflare's local runtime, with real Durable Objects.
export default defineConfig({
	testDir: 'tests',
	testMatch: ['**/round-desk.spec.ts', '**/round-delta.spec.ts', '**/round-share.spec.ts', '**/round-window.spec.ts'],
	use: { browserName: 'chromium' },
	webServer: {
		command: 'npm run build && npx wrangler dev --port 8888 --persist-to /tmp/flower-wrangler',
		url: 'http://localhost:8888',
		timeout: 180_000
	}
});
