import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const env = {
	DATABASE_PATH: 'test-results/e2e.sqlite',
	PORT: String(PORT),
	ORIGIN: `http://localhost:${PORT}`
};

export default defineConfig({
	testDir: 'tests/e2e',
	timeout: 60_000,
	workers: 1,
	reporter: 'list',
	use: { baseURL: env.ORIGIN, ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
	webServer: {
		// a production build against a fresh, seeded database
		command: 'node --experimental-strip-types --no-warnings scripts/e2e-prepare.ts && node build/index.js',
		url: `${env.ORIGIN}/login`,
		env,
		reuseExistingServer: false,
		timeout: 60_000
	}
});
