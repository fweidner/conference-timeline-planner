import type { RequestEvent } from '@sveltejs/kit';

/**
 * Client address for the in-memory rate limiter only. Never stored or logged.
 * Behind a proxy without ADDRESS_HEADER every request comes from loopback; then
 * null is returned and only the per-username limit applies (a shared per-address
 * limit would lock everyone out at once).
 */
export function clientAddress(event: RequestEvent): string | null {
	let a: string;
	try {
		a = event.getClientAddress();
	} catch {
		return null;
	}
	return /^(::1|127\.|::ffff:127\.)/.test(a) && !process.env.ADDRESS_HEADER ? null : a;
}

export const str = (fd: FormData, k: string): string => {
	const v = fd.get(k);
	return typeof v === 'string' ? v : '';
};

/** Only paths inside this app are allowed as redirect targets. `base` is where the app is mounted ('' or '/gantt'). */
export function safeNext(next: string | null, base = ''): string {
	if (!next || !next.startsWith(`${base}/`) || next.startsWith('//') || next.startsWith('/\\')) return `${base}/`;
	return next;
}
