import type { SessionUser } from './auth.ts';

/**
 * Routes a read-only account may still send changes to: they touch only its own account, never the plan.
 * Everything else that isn't a read is refused, so a new endpoint is closed to read-only accounts until it is listed here.
 */
const OWN = new Set(['/account', '/login', '/logout', '/invite/[token]', '/request-access', '/feeds', '/api/prefs', '/api/presence']);
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const READ_ONLY_MESSAGE = 'Your account is read-only. Ask an admin if you need to edit the plan.';

/** Whether a request is refused because the account is read-only. `routeId` is the matched route, not the URL text. */
export const refusedAsReadOnly = (user: Pick<SessionUser, 'readOnly'> | null, method: string, routeId: string | null): boolean =>
	!!user?.readOnly && !READS.has(method) && !OWN.has(routeId ?? '');
