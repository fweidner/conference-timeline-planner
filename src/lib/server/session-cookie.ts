import type { Cookies } from '@sveltejs/kit';
import { BASE } from '#lib/paths.ts';
import { SESSION_COOKIE } from './auth.ts';

/** Sent only to this app, not to others on the same domain. */
const path = BASE || '/';

/** The only cookie the app sets. */
export function setSessionCookie(cookies: Cookies, token: string, expires: Date): void {
	cookies.set(SESSION_COOKIE, token, { path, httpOnly: true, secure: true, sameSite: 'lax', expires });
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path });
}
