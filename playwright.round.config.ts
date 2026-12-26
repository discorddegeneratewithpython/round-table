import { defineConfig } from '@playwright/test';

// Runs the built app on the Netlify CLI, with its local Functions and Blobs.
export default defineConfig({
	testDir: 'tests',
	testMatch: '**/round-desk.spec.ts',
	use: { browserName: 'chromium' },
	webServer: {
		command: 'netlify serve --offline --port 8888',
		url: 'http://localhost:8888',
		timeout: 180_000
	}
});
