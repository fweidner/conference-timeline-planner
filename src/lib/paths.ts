import { resolve } from '$app/paths';

/** The planner's source code. A plain link: nothing is loaded from there. */
export const SOURCE_URL = 'https://github.com/fweidner/conference-timeline-planner';

/** Where the app is mounted: '' at the domain root, or for example '/gantt' (BASE_PATH at build time, see vite.config.ts). */
export const BASE = resolve('/').replace(/\/$/, '');

/** The path inside the app: '/gantt/timeline' → '/timeline'. */
export const withoutBase = (pathname: string): string =>
	BASE && (pathname === BASE || pathname.startsWith(`${BASE}/`)) ? pathname.slice(BASE.length) || '/' : pathname;
