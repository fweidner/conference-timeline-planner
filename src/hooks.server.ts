import { error, redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, validateSession } from '#lib/server/auth.ts';
import { clearSessionCookie, setSessionCookie } from '#lib/server/session-cookie.ts';
import { BASE, withoutBase } from '#lib/paths.ts';
import { db } from '#lib/server/db.ts';
import { purgeStalePending } from '#lib/server/users.ts';
import { loginByAddress, loginByUser, signupByAddress } from '#lib/server/ratelimit.ts';
import { logError } from '#lib/server/log.ts';
import { READ_ONLY_MESSAGE, refusedAsReadOnly } from '#lib/server/access.ts';

// Open the database (and run migrations) at startup, then housekeeping every hour.
db();
function housekeeping() {
	try {
		purgeStalePending();
		db().prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
	} catch (e) {
		logError('housekeeping', '-', e);
	}
}
/** IP addresses live only in the limiters' memory; dropping them every 5 minutes keeps the privacy notice true. */
function sweepLimiters() {
	loginByUser.sweep();
	loginByAddress.sweep();
	signupByAddress.sweep();
}
housekeeping();
setInterval(housekeeping, 60 * 60_000).unref();
setInterval(sweepLimiters, 5 * 60_000).unref();

/** Routes that work without a session. */
const PUBLIC = [/^\/login\/?$/, /^\/invite\//, /^\/request-access\/?$/, /^\/privacy\/?$/, /^\/feeds\//];

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	event.locals.sessionId = null;
	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const s = validateSession(token);
		if (s) {
			event.locals.user = s.user;
			event.locals.sessionId = token;
			if (s.expires) setSessionCookie(event.cookies, token, s.expires);
		} else {
			clearSessionCookie(event.cookies);
		}
	}

	const path = withoutBase(event.url.pathname);
	const isPublic = PUBLIC.some((re) => re.test(path));
	if (!isPublic && !event.locals.user) {
		if (event.request.method === 'GET' && !path.startsWith('/api/')) {
			const next = path === '/' ? '' : `?next=${encodeURIComponent(event.url.pathname + event.url.search)}`;
			redirect(303, `${BASE}/login${next}`);
		}
		error(401, 'Please sign in.');
	}
	// by matched route, not by URL text: /%61dmin reaches the same pages
	if (event.route.id?.startsWith('/admin') && !event.locals.user?.isAdmin) error(403, 'Admins only.');
	if (refusedAsReadOnly(event.locals.user, event.request.method, event.route.id)) error(403, READ_ONLY_MESSAGE);

	const theme = event.locals.user?.prefs.theme ?? 'system';
	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%theme%', theme)
	});
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'no-referrer');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	if (event.locals.user) response.headers.set('Cache-Control', 'private, no-store');
	return response;
};

export const handleError: HandleServerError = (input) => {
	// Only unexpected errors are logged (with secret-bearing paths redacted); app and framework
	// errors (404, 403, …) keep SvelteKit's defaults.
	if (input.kind === 'unknown') {
		logError('error', input.event.url.pathname, input.error);
		return { message: 'Something went wrong on our side.' };
	}
};
