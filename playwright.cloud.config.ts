import { defineConfig } from '@playwright/test';

// VITE_ENGINE=1 npm run build first: the app, and the backup worker beside it.
export default defineConfig({
	testDir: 'tests',
	testMatch: '**/cloud.spec.ts',
	use: { browserName: 'chromium', actionTimeout: 6000 },
	webServer: [
		{
			command: 'npx wrangler dev --port 8888 --persist-to /tmp/flower-wrangler',
			url: 'http://localhost:8888',
			timeout: 90_000
		},
		{
			command:
				'npx wrangler dev -c backup/wrangler.jsonc --port 8891 --inspector-port 9331 --host localhost --persist-to /tmp/flower-backup',
			port: 8891,
			timeout: 90_000
		}
	]
});
