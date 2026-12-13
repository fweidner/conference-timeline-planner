import type { RequestEvent } from '@sveltejs/kit';

/** Client address for the in-memory rate limiter only. Never stored or logged. */
export function clientAddress(event: RequestEvent): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

export const str = (fd: FormData, k: string): string => {
	const v = fd.get(k);
	return typeof v === 'string' ? v : '';
};

/** Only same-site relative paths are allowed as redirect targets. */
export function safeNext(next: string | null): string {
	if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
	return next;
}
