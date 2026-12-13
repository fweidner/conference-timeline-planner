import { defineConfig } from 'vitest/config';

// Unit tests cover plain TypeScript modules (core + server); they don't need the SvelteKit plugin.
export default defineConfig({
	test: {
		include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts'],
		environment: 'node'
	}
});
