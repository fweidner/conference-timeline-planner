import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';
import { defineConfig } from 'vite';

/** BASE_PATH puts the app below the domain root, for example "gantt" for https://example.org/gantt. Fixed at build time. */
const basePath = (process.env.BASE_PATH ?? '').replace(/^\/+|\/+$/g, '');
if (basePath && !/^[\w-]+(\/[\w-]+)*$/.test(basePath)) throw new Error(`BASE_PATH must look like "gantt", not "${basePath}".`);

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({ out: 'build', precompress: true }),
			// absolute links: resolve() is also used in redirects, where relative paths would go wrong
			paths: { base: basePath ? `/${basePath}` : '', relative: false },
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		})
	]
});
