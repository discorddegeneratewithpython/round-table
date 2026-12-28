import { defineConfig } from '@playwright/test';
export default defineConfig({
	testDir: './test',
	testMatch: '*.spec.ts',
	use: { browserName: 'chromium', baseURL: 'http://localhost:8890' },
	webServer: {
		command: 'npx wrangler dev -c beta/wrangler.jsonc --port 8890 --host localhost',
		cwd: '..',
		url: 'http://localhost:8890/beta/app',
		reuseExistingServer: true,
		timeout: 150_000
	}
});
