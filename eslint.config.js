import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';

export default ts.config(
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } }
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] } }
	},
	{
		rules: {
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
			'svelte/no-at-html-tags': 'off',
			'svelte/require-each-key': 'error',
			// links need resolve() so they work below a base path (BASE_PATH)
			'svelte/no-navigation-without-resolve': 'error'
		}
	},
	{ ignores: ['.claude/', 'build/', '.svelte-kit/', 'node_modules/', 'docs/mockups/', 'test-results/', 'playwright-report/'] }
);
